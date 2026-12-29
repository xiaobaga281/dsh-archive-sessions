import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import vm from 'node:vm';
import { after, test } from 'node:test';

import { apply, readTombstones } from '../index.js';

const scratch = [];
const owner = { principal: { kind: 'owner' } };
const tick = () => new Promise((resolve) => setImmediate(resolve));

after(async () => {
  for (const root of scratch) await fs.rm(root, { recursive: true, force: true });
});

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

async function waitFor(check, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function makeHostFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-archive-batch-perf-'));
  scratch.push(root);
  const sessionsRoot = path.join(root, 'sessions');
  const storageRoot = path.join(root, 'storages');
  await fs.mkdir(sessionsRoot, { recursive: true });
  await fs.mkdir(storageRoot, { recursive: true });

  const state = { archivedSessionIds: [], pinnedSessionIds: [] };
  const control = {
    records: [],
    workspaces: new Map(),
    liveSessions: new Set(),
    liveAgents: new Set(),
    busyIds: new Set(),
  };
  const calls = { list: 0, detach: [], unarchive: [], archive: [], emitted: [], emittedAt: [] };
  const listeners = new Map();
  const cleanups = [];
  const routes = new Map();

  const workspaceTable = {
    entries: () => control.workspaces.entries(),
    update: async (key, updater) => {
      const next = updater(control.workspaces.get(key));
      control.workspaces.set(key, next);
      return next;
    },
  };

  const registry = {
    archiveSession: async (id) => {
      calls.archive.push(id);
      if (!state.archivedSessionIds.includes(id)) state.archivedSessionIds = [...state.archivedSessionIds, id];
    },
    unarchiveSession: async (id) => {
      const listener = listeners.get('workspace/session-unarchiving');
      if (listener) await listener({ sessionId: id });
      calls.unarchive.push(id);
      state.archivedSessionIds = state.archivedSessionIds.filter((entry) => entry !== id);
    },
    unpinSession: async (id) => {
      state.pinnedSessionIds = state.pinnedSessionIds.filter((entry) => entry !== id);
    },
    list: () => {
      calls.list += 1;
      const entities = [];
      for (const [id, record] of control.workspaces.entries()) {
        entities.push({
          id,
          record: { sessionIds: [...record.sessionIds] },
          async detachSession(sessionId) {
            calls.detach.push([id, sessionId]);
            record.sessionIds = record.sessionIds.filter((entry) => entry !== sessionId);
          },
        });
      }
      return entities;
    },
  };

  const ctx = {
    get(name) {
      if (name === 'sessionPersistence') return { root: sessionsRoot };
      if (name === 'storageDomain') {
        return {
          get: (domain) => (domain === 'workspace' ? {
            global: { get: () => state },
            table: (tableName) => (tableName === 'workspaces' ? workspaceTable : undefined),
          } : undefined),
        };
      }
      if (name === 'sessions') return { get: (id) => (control.liveSessions.has(id) ? { id } : undefined) };
      if (name === 'agents') {
        return {
          get: (id) => {
            if (control.busyIds.has(id)) return { status: 'running' };
            if (control.liveAgents.has(id)) return { status: 'idle' };
            return undefined;
          },
          turnBoundaryOf: () => undefined,
        };
      }
      return undefined;
    },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    sessionQuery: {
      listSessions: async () => control.records,
      readTitleSnapshots: async () => [],
    },
    workspaceRegistry: registry,
    on(event, listener) {
      listeners.set(event, listener);
      return () => { if (listeners.get(event) === listener) listeners.delete(event); };
    },
    emit(event, ...args) {
      calls.emitted.push([event, ...args]);
      calls.emittedAt.push(Date.now());
    },
    inject(_names, callback) { callback(ctx); },
    effect(callback) {
      const cleanup = callback();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
  };

  apply(ctx, { sessionsRoot, storageRoot });
  await new Promise((resolve) => setTimeout(resolve, 25));

  const disposeAll = () => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  return { root, sessionsRoot, storageRoot, state, control, calls, routes, disposeAll };
}

async function seedSessions(fx, count, prefix = 'session-p-') {
  const ids = [];
  const projectDir = path.join(fx.sessionsRoot, '--proj--');
  await fs.mkdir(projectDir, { recursive: true });
  for (let i = 0; i < count; i += 1) {
    const id = `${prefix}${String(i).padStart(3, '0')}`;
    const dir = path.join(projectDir, id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'session.log'), Buffer.alloc(16, 0x61));
    ids.push(id);
    fx.control.records.push({ header: { id, cwd: 'D:\\work', createdAt: 1730000000000 + i }, persisted: true, live: false });
    fx.state.archivedSessionIds.push(id);
  }
  return ids;
}

async function invokeRoute(fx, routePath, { peer = owner, method = 'POST', body, headers = {} } = {}) {
  const route = fx.routes.get(routePath);
  assert.ok(route, `route ${routePath} must exist`);
  const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  request.method = method;
  request.headers = { host: '127.0.0.1:60086', ...headers };
  const response = {
    statusCode: 0,
    headers: undefined,
    body: '',
    writeHead(status, resHeaders) { this.statusCode = status; this.headers = resHeaders; },
    end(chunk = '') { this.body += String(chunk); },
  };
  await route.handler(request, response, peer);
  return { status: response.statusCode, body: JSON.parse(response.body) };
}

test('exit gate pauses phase 2 and api-session/removed until release, then defers removed events by ~220ms', async () => {
  const fx = await makeHostFixture();
  const ids = await seedSessions(fx, 50);
  fx.control.workspaces.set('ws-0', { sessionIds: [...ids, 'keep-me'] });
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  const gateId = 'gate-batch-50';

  let settled = false;
  const deletePromise = invokeRoute(fx, '/session-manager/delete', {
    body: { ids },
    headers: { 'x-session-manager-exit-gate': gateId, 'x-session-manager-exit-wait': '5000' },
  }).then((res) => { settled = true; return res; });

  await waitFor(async () => {
    const stat = await fs.stat(path.join(fx.sessionsRoot, '--proj--', ids[49])).catch(() => null);
    return stat === null;
  });
  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(settled, false, 'delete response waits at exit gate after phase 1');
  assert.equal(fx.calls.detach.length, 0, 'zero detachSession calls while gated');
  assert.equal(fx.calls.unarchive.length, 0, 'zero unarchiveSession calls while gated');
  assert.equal(fx.calls.emitted.length, 0, 'zero api-session/removed events while gated');
  assert.equal((await readTombstones(tombstones)).length, 50, 'tombstones stay intact until phase 2 finishes');

  const releaseAt = Date.now();
  const releaseRes = await invokeRoute(fx, '/session-manager/delete', {
    headers: { 'x-session-manager-gate-release': gateId },
  });
  assert.equal(releaseRes.status, 200);
  assert.deepEqual(releaseRes.body, { ok: true, released: true });

  const deleteRes = await deletePromise;
  assert.equal(deleteRes.status, 200);
  assert.equal(deleteRes.body.ok, true);
  assert.equal(deleteRes.body.freedBytes, 50 * 16);
  assert.equal(deleteRes.body.results.length, 50);
  assert.equal(fx.calls.detach.length, 50);
  assert.equal(fx.calls.unarchive.length, 50);
  assert.deepEqual(fx.control.workspaces.get('ws-0').sessionIds, ['keep-me']);
  assert.equal((await readTombstones(tombstones)).length, 0, 'tombstones are removed after phase 2');
  assert.equal(fx.calls.emitted.length, 0, 'api-session/removed is deferred right after gated batch response');

  await waitFor(() => fx.calls.emitted.length >= 8, 1500);
  assert.ok(fx.calls.emittedAt[0] - releaseAt >= 180, 'first paced api-session/removed waits for the defer window');
  fx.disposeAll();
});

test('early gate release before delete request bypasses waiting immediately', async () => {
  const fx = await makeHostFixture();
  const ids = await seedSessions(fx, 8, 'session-early-');
  const gateId = 'gate-early-release';

  const rel = await invokeRoute(fx, '/session-manager/delete', {
    headers: { 'x-session-manager-gate-release': gateId },
  });
  assert.equal(rel.status, 200);
  assert.deepEqual(rel.body, { ok: true, released: true });

  const start = Date.now();
  const res = await invokeRoute(fx, '/session-manager/delete', {
    body: { ids },
    headers: { 'x-session-manager-exit-gate': gateId, 'x-session-manager-exit-wait': '4000' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.ok(Date.now() - start < 1000, 'early release prevents blocking on the gate timeout');
  fx.disposeAll();
});

test('phase 1 failure short-circuits exit gate and responds immediately', async () => {
  const fx = await makeHostFixture();
  const ids = await seedSessions(fx, 8, 'session-busy-');
  fx.control.busyIds.add(ids[3]);
  const gateId = 'gate-short-circuit';

  const start = Date.now();
  const res = await invokeRoute(fx, '/session-manager/delete', {
    body: { ids },
    headers: { 'x-session-manager-exit-gate': gateId, 'x-session-manager-exit-wait': '4000' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, false);
  assert.deepEqual(res.body.results[3], { id: ids[3], ok: false, reason: 'session-running' });
  assert.ok(Date.now() - start < 1000, 'busy session failure skips gate wait');
  fx.disposeAll();
});

test('missing gate release falls back to timeout and teardown resolves pending gates', async () => {
  const keepAlive = setInterval(() => {}, 1000);
  try {
    const fx1 = await makeHostFixture();
    const ids1 = await seedSessions(fx1, 6, 'session-to-');
    const start = Date.now();
    const res1 = await invokeRoute(fx1, '/session-manager/delete', {
      body: { ids: ids1 },
      headers: { 'x-session-manager-exit-gate': 'gate-timeout', 'x-session-manager-exit-wait': '120' },
    });
    assert.equal(res1.status, 200);
    assert.equal(res1.body.ok, true);
    assert.ok(Date.now() - start >= 100, 'gate waited roughly for bounded timeout');
    fx1.disposeAll();

    const fx2 = await makeHostFixture();
    const ids2 = await seedSessions(fx2, 6, 'session-teardown-');
    const gatePromise = invokeRoute(fx2, '/session-manager/delete', {
      body: { ids: ids2 },
      headers: { 'x-session-manager-exit-gate': 'gate-dispose', 'x-session-manager-exit-wait': '5000' },
    });
    await waitFor(async () => (await fs.stat(path.join(fx2.sessionsRoot, '--proj--', ids2[5])).catch(() => null)) === null);
    const disposeStart = Date.now();
    fx2.disposeAll();
    const res2 = await gatePromise;
    assert.equal(res2.status, 200);
    assert.equal(res2.body.ok, true);
    assert.ok(Date.now() - disposeStart < 1000, 'dispose resolves pending exit gate immediately');
  } finally {
    clearInterval(keepAlive);
  }
});

test('non-owner gate release is rejected with 403', async () => {
  const fx = await makeHostFixture();
  const res = await invokeRoute(fx, '/session-manager/delete', {
    peer: { principal: { kind: 'api' } },
    headers: { 'x-session-manager-gate-release': 'gate-unauth' },
  });
  assert.equal(res.status, 403);
  assert.deepEqual(res.body, { ok: false, error: 'forbidden' });
  fx.disposeAll();
});

test('workspace membership pre-indexing calls registry.list() once for 40 deletes across 15 workspaces', async () => {
  const fx = await makeHostFixture();
  const ids = await seedSessions(fx, 40, 'session-idx-');
  for (let w = 0; w < 15; w += 1) {
    fx.control.workspaces.set(`ws-${w}`, { sessionIds: [`keep-${w}`] });
  }
  for (let i = 0; i < ids.length; i += 1) {
    const ws = fx.control.workspaces.get(`ws-${i % 15}`);
    ws.sessionIds.push(ids[i]);
  }
  fx.calls.list = 0;
  const res = await invokeRoute(fx, '/session-manager/delete', { body: { ids } });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(fx.calls.list, 1, 'registry.list() must be called exactly once for the whole batch');
  assert.equal(fx.calls.detach.length, 40, 'each deleted session detaches from its owning workspace');
  for (let w = 0; w < 15; w += 1) {
    assert.deepEqual(fx.control.workspaces.get(`ws-${w}`).sessionIds, [`keep-${w}`]);
  }
  fx.disposeAll();
});

function createClientDomSandbox(options = {}) {
  let sourcePromise = createClientDomSandbox._sourcePromise;
  if (!sourcePromise) {
    sourcePromise = fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    createClientDomSandbox._sourcePromise = sourcePromise;
  }
  return sourcePromise.then((source) => {
    const counters = { getComputedStyle: 0, getBoundingClientRect: 0, styleWrites: new Set(), totalStyleWrites: 0, canvasCreates: 0 };
    let rafId = 1;
    let rafQueue = new Map();
    const timers = new Map();
    let timerId = 1;
    let nowMs = 0;
    const listeners = new Map();

    const makeStyle = (initial = {}, onWrite) => {
      const store = new Map();
      const applyCss = (cssText) => {
        store.clear();
        if (!cssText) return;
        for (const part of String(cssText).split(';')) {
          const idx = part.indexOf(':');
          if (idx === -1) continue;
          const k = part.slice(0, idx).trim();
          const v = part.slice(idx + 1).trim();
          if (k) store.set(k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v);
        }
      };
      applyCss(initial.cssText || '');
      return new Proxy({}, {
        get(_t, prop) {
          if (prop === 'cssText') {
            return [...store.entries()].map(([k, v]) => `${k}:${v}`).join(';');
          }
          return store.get(prop) ?? '';
        },
        set(_t, prop, value) {
          if (prop === 'cssText') applyCss(value);
          else if (value === '' || value === undefined || value === null) store.delete(prop);
          else store.set(prop, String(value));
          onWrite?.(prop, value);
          return true;
        },
      });
    };

    const makeContext2d = (canvas) => {
      const pixels = () => {
        const len = Math.max(1, canvas.width) * Math.max(1, canvas.height) * 4;
        if (!canvas._buf || canvas._buf.length !== len) canvas._buf = new Uint8ClampedArray(len);
        return canvas._buf;
      };
      let fillRgb = [0, 0, 0, 255];
      const parseRgb = (s) => {
        const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(String(s));
        return m ? [Number(m[1]), Number(m[2]), Number(m[3]), 255] : [0, 0, 0, 255];
      };
      return {
        save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, closePath() {},
        moveTo() {}, lineTo() {}, arcTo() {},
        fill() { options.onDraw?.(canvas, pixels()); },
        stroke() { options.onDraw?.(canvas, pixels()); },
        translate() {}, rotate() {}, setTransform() {}, clearRect() {},
        fillText() {}, drawImage() {},
        measureText: (txt) => ({ width: String(txt).length * 7, fontBoundingBoxAscent: 10, fontBoundingBoxDescent: 3 }),
        createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }),
        set fillStyle(v) { fillRgb = parseRgb(v); canvas._lastFill = v; },
        get fillStyle() { return canvas._lastFill || '#000'; },
        fillRect(x, y, w, h) {
          const buf = pixels();
          const x0 = Math.max(0, Math.floor(x));
          const y0 = Math.max(0, Math.floor(y));
          const x1 = Math.min(canvas.width, Math.ceil(x + w));
          const y1 = Math.min(canvas.height, Math.ceil(y + h));
          for (let py = y0; py < y1; py += 1) {
            for (let px = x0; px < x1; px += 1) {
              const o = (py * canvas.width + px) * 4;
              buf[o] = fillRgb[0]; buf[o + 1] = fillRgb[1]; buf[o + 2] = fillRgb[2]; buf[o + 3] = fillRgb[3];
            }
          }
          options.onFillRect?.(canvas, buf, x0, y0, x1, y1);
        },
        getImageData(sx, sy, sw, sh) {
          const buf = pixels();
          const out = new Uint8ClampedArray(sw * sh * 4);
          for (let y = 0; y < sh; y += 1) {
            const srcStart = ((sy + y) * canvas.width + sx) * 4;
            out.set(buf.subarray(srcStart, srcStart + sw * 4), y * sw * 4);
          }
          return { data: out, width: sw, height: sh };
        },
      };
    };

    const makeCanvas = () => {
      counters.canvasCreates += 1;
      const canvas = {
        width: 300,
        height: 150,
        dataset: {},
        parentNode: null,
        style: makeStyle(),
        setAttribute() {},
        addEventListener() {},
        remove() { if (canvas.parentNode) canvas.parentNode = null; },
        getContext: (type) => (type === '2d' ? makeContext2d(canvas) : null),
      };
      return canvas;
    };

    const body = {
      appendChild(node) { node.parentNode = body; return node; },
      removeChild(node) { node.parentNode = null; return node; },
    };

    const document = {
      baseURI: 'http://example.invalid/',
      hidden: false,
      body,
      head: { appendChild() {} },
      createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { dataset: {}, style: makeStyle(), setAttribute() {}, remove() {} }),
      createTreeWalker: (root) => {
        const texts = root._textNodes || [];
        let i = -1;
        return { nextNode: () => (++i < texts.length ? texts[i] : null) };
      },
      createRange: () => ({
        selectNodeContents(n) { this._node = n; },
        setStart(n, a) { this._node = n; this._a = a; },
        setEnd(_n, b) { this._b = b; },
        getBoundingClientRect() {
          counters.getBoundingClientRect += 1;
          return this._node?._rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        },
      }),
      addEventListener() {},
      removeEventListener() {},
    };

    const window = {
      innerWidth: options.innerWidth ?? 1200,
      innerHeight: options.innerHeight ?? 400,
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      requestAnimationFrame: (cb) => { const id = rafId++; rafQueue.set(id, cb); return id; },
      cancelAnimationFrame: (id) => { rafQueue.delete(id); },
      addEventListener(type, fn) { listeners.set(type, fn); },
      removeEventListener(type) { listeners.delete(type); },
      __ModuleLoader__: { load(def) { window._def = def; } },
    };

    const makeTable = (rowCount, { rowHeight = 40, headHeight = 32, tableTop = 0, width = 800, scrollOffset = 0, withScroller = false, reserveHeight = 76 } = {}) => {
      const bodyHeight = rowCount * rowHeight;
      const scrollBox = withScroller ? {
        parentElement: body,
        scrollTop: scrollOffset,
        scrollHeight: headHeight + bodyHeight,
        clientHeight: options.innerHeight ?? 400,
        _computed: { overflowX: 'hidden', overflowY: 'auto' },
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          right: width,
          bottom: options.innerHeight ?? 400,
          width,
          height: options.innerHeight ?? 400,
        }),
      } : null;
      const currentTop = () => tableTop - (scrollBox ? scrollBox.scrollTop : scrollOffset);
      const reserveMessage = {
        style: makeStyle(),
        getBoundingClientRect: () => ({ left: 0, top: 0, right: width, bottom: reserveHeight, width, height: reserveHeight }),
      };
      const reserve = { firstElementChild: reserveMessage, style: makeStyle() };
      const head = {
        getBoundingClientRect: () => {
          const top = currentTop();
          return { left: 0, top, right: width, bottom: top + headHeight, width, height: headHeight };
        },
      };
      const rowNodes = [];
      const table = {
        isConnected: true,
        parentElement: scrollBox || body,
        clientHeight: headHeight + bodyHeight,
        style: makeStyle(),
        _computed: {
          backgroundColor: 'rgb(245, 245, 245)',
          borderBottomRightRadius: '20px',
          borderBottomWidth: '0px',
          borderRightColor: 'rgb(200, 200, 200)',
          overflowX: 'visible',
          overflowY: 'visible',
        },
        getBoundingClientRect: () => {
          counters.getBoundingClientRect += 1;
          const top = currentTop();
          return { left: 0, top, right: width, bottom: top + headHeight + bodyHeight, width, height: headHeight + bodyHeight };
        },
        querySelector: (sel) => (sel === '.sm-row-head' ? head : sel === '.sm-exit-reserve' ? reserve : null),
        querySelectorAll: (sel) => (sel === '.sm-row-body' ? rowNodes : []),
        contains: (node) => rowNodes.includes(node),
      };
      for (let i = 0; i < rowCount; i += 1) {
        const id = `row-${String(i).padStart(3, '0')}`;
        const row = {
          isConnected: true,
          parentNode: table,
          parentElement: table,
          dataset: { sessionId: id },
          children: [{ style: makeStyle() }],
          _textNodes: [],
          _computed: {
            backgroundColor: 'rgb(255, 255, 255)',
            borderTopColor: 'rgb(230, 230, 230)',
            borderTopWidth: '1px',
            paddingTop: '10px',
            paddingBottom: '10px',
          },
          style: makeStyle({}, () => { counters.styleWrites.add(id); counters.totalStyleWrites += 1; }),
          getAttribute: (name) => (name === 'data-session-id' ? id : null),
          querySelector: () => null,
          getBoundingClientRect: () => {
            counters.getBoundingClientRect += 1;
            const rowTop = currentTop() + headHeight + i * rowHeight;
            return { left: 0, top: rowTop, right: width, bottom: rowTop + rowHeight, width, height: rowHeight };
          },
        };
        rowNodes.push(row);
      }
      return { table, rowNodes, head, reserve, reserveMessage, scrollBox, bodyHeight, rowHeight, width };
    };

    const injected = source.replace(
      '    function num(value) {',
      '    window.exercise = { starCaptureRow, starCreatePreparation, starTakePreparation, starCancelPrepared, runStardustExit, shredCreatePreparation, shredTakePreparation, shredCancelPrepared, runShredExit, SHRED, STARDUST, starSmoothstep, starEaseInOutCubic, starRowBackground, starResolveBackground, shredFeed };\n    function num(value) {',
    );
    const context = vm.createContext({
      URL,
      console,
      document,
      window,
      performance: { now: () => nowMs },
      NodeFilter: { SHOW_TEXT: 4 },
      requestAnimationFrame: window.requestAnimationFrame,
      cancelAnimationFrame: window.cancelAnimationFrame,
      getComputedStyle: (node) => {
        counters.getComputedStyle += 1;
        return node?._computed || {
          backgroundColor: 'rgb(255, 255, 255)',
          overflowX: 'visible',
          overflowY: 'visible',
        };
      },
      setTimeout: (fn, ms) => { const id = timerId++; timers.set(id, { fn, ms }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
      fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }),
    });
    vm.runInContext(injected, context);
    const plugin = window._def.factory(() => ({ createElement: (type, props, ...children) => ({ type, props, children }) }));
    plugin.apply({
      effect: (cb) => cb(),
      locale: { register() {}, bind: () => (id) => id },
      slots: { inject: (_name, cb) => cb(), register() {} },
      contextMenus: { register() {} },
    });

    const stepRaf = (dt) => {
      nowMs += dt;
      const batch = [...rafQueue.values()];
      rafQueue.clear();
      for (const cb of batch) cb(nowMs);
    };
    const advanceBy = (totalMs) => {
      let remaining = totalMs;
      while (remaining > 0 && rafQueue.size > 0) {
        const dt = Math.min(64, remaining);
        stepRaf(dt);
        remaining -= dt;
      }
    };

    return { api: window.exercise, counters, makeTable, stepRaf, advanceBy, timers, document, body, window };
  });
}

test('runShredExit and shredCreatePreparation stay O(1) in getComputedStyle and style writes for 300 rows (wave feed + viewport-clamped easeInOutCubic collapse)', async () => {
  const sb = await createClientDomSandbox({ innerHeight: 352 });
  const { table, rowNodes, reserve, reserveMessage, rowHeight } = sb.makeTable(300, { rowHeight: 40, headHeight: 32, tableTop: 0 });
  const ids = rowNodes.map((n) => n.dataset.sessionId);

  // shredCreatePreparation prepares all 8 visible rows (not capped at 6)
  sb.counters.getComputedStyle = 0;
  sb.counters.getBoundingClientRect = 0;
  const prep = sb.api.shredCreatePreparation(table, ids);
  assert.ok(prep);
  assert.equal(prep.entries.length, 8);
  assert.ok(sb.counters.getComputedStyle <= 14, `expected O(1) getComputedStyle in shredCreatePreparation, got ${sb.counters.getComputedStyle}`);
  assert.ok(sb.counters.getBoundingClientRect <= 40, `expected O(log N + visible) rects in shredCreatePreparation, got ${sb.counters.getBoundingClientRect}`);

  // Run Shred Select All (shred-wave: hold=120, stagger=72.5, feedDur=640, collapseStart=1207.5, collapseDur=300)
  sb.counters.getComputedStyle = 0;
  sb.counters.styleWrites.clear();
  sb.counters.totalStyleWrites = 0;
  const controller = new AbortController();
  const exitPromise = sb.api.runShredExit(table, ids, controller.signal);
  assert.ok(sb.counters.getComputedStyle <= 14, `expected O(1) getComputedStyle in runShredExit, got ${sb.counters.getComputedStyle}`);

  const stagger = Math.min(82, Math.max(54, 580 / 8));
  const collapseStart = 120 + 7 * stagger + 640;
  const collapseDur = 300;

  // During feed wave (no vertical collapse, off-screen rows remain untouched)
  sb.stepRaf(0);
  sb.advanceBy(400);
  assert.ok(rowNodes[0].style.transform.startsWith('translate3d('), 'visible row translates right during feed wave');
  assert.equal(rowNodes[0].style.height, '', 'visible row must not collapse vertically during feed wave');
  assert.equal(rowNodes[8].style.display, '', 'off-screen rows must remain untouched during feed wave');

  // At collapse midpoint (easeInOutCubic(0.5) === 0.5)
  sb.advanceBy(collapseStart + collapseDur * 0.5 - 400);
  for (let i = 0; i < 8; i += 1) {
    assert.equal(rowNodes[i].style.height, (rowHeight * 0.5).toFixed(3) + 'px', `visible row ${i} at 50% collapse`);
    assert.equal(rowNodes[i].style.visibility, 'hidden');
  }
  for (let i = 8; i < 300; i += 1) {
    assert.equal(rowNodes[i].style.display, 'none', `off-screen row ${i} trimmed at collapse start`);
  }
  assert.equal(reserve.style.height, '38.000px');
  assert.equal(reserveMessage.style.top, (-8 * rowHeight * 0.5).toFixed(3) + 'px');

  // Next frame inside collapse touches only O(1) visible nodes
  sb.counters.styleWrites.clear();
  sb.counters.totalStyleWrites = 0;
  sb.stepRaf(16);
  assert.ok(sb.counters.styleWrites.size <= 16, `expected O(1) nodes mutated per frame during wave collapse, got ${sb.counters.styleWrites.size}`);

  // Abort restores every trimmed/collapsed row
  controller.abort();
  await exitPromise;
  assert.ok(rowNodes.every((n) => n.style.display === '' && n.style.height === '' && n.style.visibility === ''), 'abort restores all 300 rows');
  assert.equal(reserve.style.cssText, '');
  assert.equal(reserveMessage.style.cssText, '');
});

test('runShredExit handles alternating 300-row partial selection with untouched feed wave, constant far-tail spacer, and survivor restore on finish', async () => {
  const sb = await createClientDomSandbox({ innerHeight: 352 });
  const { table, rowNodes, rowHeight } = sb.makeTable(300, { rowHeight: 40, headHeight: 32, tableTop: 0 });
  const selectedIds = rowNodes.filter((_, i) => i % 2 === 0).map((n) => n.dataset.sessionId);

  const exitPromise = sb.api.runShredExit(table, selectedIds, new AbortController().signal);
  const stagger = Math.min(82, Math.max(54, 580 / 4));
  const collapseStart = 120 + 3 * stagger + 640;
  const collapseDur = 300;
  const end = collapseStart + collapseDur + 140;

  // During feed wave, off-screen rows and far tail stay untouched
  sb.stepRaf(0);
  sb.advanceBy(300);
  assert.equal(rowNodes[8].style.display, '', 'off-screen selected row untouched during feed wave');
  assert.equal(rowNodes[299].style.display, '', 'far-tail row untouched during feed wave');

  // Advance into collapse midpoint
  sb.advanceBy(collapseStart + collapseDur * 0.5 - 300);
  assert.equal(rowNodes[8].style.display, 'none', 'off-screen selected row trimmed on collapse');
  assert.equal(rowNodes[9].style.display, '', 'surviving row right below viewport stays visible');
  assert.equal(rowNodes[9].style.visibility, '', 'surviving row right below viewport stays visible');

  const farSpacer = rowNodes.find((n, i) => i >= 8 && i % 2 === 1 && n.style.visibility === 'hidden' && n.style.height !== '');
  assert.ok(farSpacer, 'far-below surviving rows are compacted into a single spacer');
  const tailStartIdx = rowNodes.indexOf(farSpacer);
  const expectedTailUnselected = rowNodes.slice(tailStartIdx).filter((_, k) => (tailStartIdx + k) % 2 === 1).length * rowHeight;
  assert.ok(Math.abs(parseFloat(farSpacer.style.height) - expectedTailUnselected) < 0.05, `far spacer height mismatch: ${farSpacer.style.height} vs ${expectedTailUnselected}`);

  // Advance to finish
  sb.advanceBy(end - (collapseStart + collapseDur * 0.5) + 64);
  await exitPromise;

  const selectedSet = new Set(selectedIds);
  for (const node of rowNodes.slice(tailStartIdx)) {
    if (!selectedSet.has(node.dataset.sessionId)) {
      assert.equal(node.style.display, '', `surviving row ${node.dataset.sessionId} must be visible after finish`);
      assert.equal(node.style.height, '', `surviving row ${node.dataset.sessionId} must have restored height after finish`);
    }
  }
});

test('starCreatePreparation, starTakePreparation, and runStardustExit scale with 300 rows and compact far-below survivors with easeInOutCubic', async () => {
  const sb = await createClientDomSandbox({
    innerHeight: 352,
    onDraw(canvas, buf) {
      const o = (4 * canvas.width + 4) * 4;
      if (o + 3 < buf.length) { buf[o] = 10; buf[o + 1] = 10; buf[o + 2] = 10; buf[o + 3] = 255; }
    },
  });
  const { table, rowNodes, rowHeight } = sb.makeTable(300, { rowHeight: 40, headHeight: 32, tableTop: 0 });
  const ids = rowNodes.map((n) => n.dataset.sessionId);

  sb.counters.getBoundingClientRect = 0;
  const prep = sb.api.starCreatePreparation(table, ids);
  assert.ok(prep);
  assert.ok(prep.entries.length > 0 && prep.entries.length <= 10);
  assert.ok(sb.counters.getBoundingClientRect < 60, `expected O(log N + visible) rects in starCreatePreparation, got ${sb.counters.getBoundingClientRect}`);

  // Reuse path via starTakePreparation must also stay O(log N + visible)
  sb.api.starCancelPrepared();
  sb.counters.getBoundingClientRect = 0;
  const taken = sb.api.starTakePreparation(table, ids);
  assert.ok(taken);
  assert.ok(sb.counters.getBoundingClientRect < 60, `expected O(log N + visible) rects in starTakePreparation, got ${sb.counters.getBoundingClientRect}`);

  rowNodes[0].querySelector = (sel) => (sel === '.sm-checkbox' ? {
    checked: true,
    indeterminate: false,
    _computed: { backgroundColor: 'rgb(10, 10, 10)', borderTopColor: 'rgb(10, 10, 10)', borderTopWidth: '1px', borderTopLeftRadius: '4px', color: 'rgb(255, 255, 255)' },
    getBoundingClientRect: () => ({ left: 4, top: 44, right: 20, bottom: 60, width: 16, height: 16 }),
  } : null);

  const partialIds = ids.filter((_, i) => i % 2 === 0);
  const controller = new AbortController();
  const exitPromise = sb.api.runStardustExit(table, partialIds, controller.signal);
  sb.stepRaf(1);
  sb.advanceBy(sb.api.STARDUST.hold + sb.api.STARDUST.dissolve + 64);

  const eased = sb.api.starEaseInOutCubic(64 / sb.api.STARDUST.settle);
  assert.equal(rowNodes[0].style.height, (rowHeight * (1 - eased)).toFixed(3) + 'px');
  assert.equal(rowNodes[8].style.display, 'none', 'off-screen selected row trimmed during stardust collapse');
  assert.equal(rowNodes[298].style.display, 'none', 'deep off-screen selected row trimmed during stardust collapse');

  const farSpacer = rowNodes.find((n, i) => i >= 8 && i % 2 === 1 && n.style.visibility === 'hidden' && n.style.height !== '' && parseFloat(n.style.height) > rowHeight * 10);
  assert.ok(farSpacer, 'far-below surviving rows are compacted into a single spacer during stardust collapse');
  const spacerIdx = rowNodes.indexOf(farSpacer);
  const selectedSet = new Set(partialIds);
  const farUnselectedHeight = rowNodes.slice(spacerIdx).filter((n) => !selectedSet.has(n.dataset.sessionId)).length * rowHeight;
  assert.ok(
    Math.abs(parseFloat(farSpacer.style.height) - farUnselectedHeight) < 0.05,
    `spacer height mismatch: ${farSpacer.style.height} vs ${farUnselectedHeight}`,
  );

  // Abort restores every row
  controller.abort();
  await exitPromise;
  assert.ok(rowNodes.every((n) => n.style.display === '' && n.style.height === '' && n.style.visibility === ''), 'abort restores all stardust-compacted rows');

  // Run to completion and verify survivors in farTail are restored
  const exitDone = sb.api.runStardustExit(table, partialIds, new AbortController().signal);
  for (let i = 0; i < 30; i += 1) sb.stepRaf(64);
  await exitDone;
  for (const node of rowNodes.slice(spacerIdx)) {
    if (!selectedSet.has(node.dataset.sessionId)) {
      assert.equal(node.style.display, '', `surviving row ${node.dataset.sessionId} restored after stardust finish`);
      assert.equal(node.style.height, '', `surviving row ${node.dataset.sessionId} height restored after stardust finish`);
    }
  }
});

test('runStardustExit uses viewport-clamped easeInOutCubic collapse in 14-row and 300-row scrolling lists (top, mid-scroll with scroller, and 0-ink edge row)', async () => {
  const attachInkCheckbox = (row, top) => {
    row.querySelector = (sel) => (sel === '.sm-checkbox' ? {
      checked: true,
      indeterminate: false,
      _computed: { backgroundColor: 'rgb(10, 10, 10)', borderTopColor: 'rgb(10, 10, 10)', borderTopWidth: '1px', borderTopLeftRadius: '4px', color: 'rgb(255, 255, 255)' },
      getBoundingClientRect: () => ({ left: 4, top: top + 12, right: 20, bottom: top + 28, width: 16, height: 16 }),
    } : null);
  };
  const sumRemainingHeight = (nodes) => nodes.reduce((sum, n) => {
    if (n.style.display === 'none') return sum;
    if (n.style.height !== '') return sum + parseFloat(n.style.height);
    return sum + 40;
  }, 0);

  // 1) 14-row Select All (8 visible + 6 below viewport)
  {
    const sb = await createClientDomSandbox({
      innerHeight: 352,
      onDraw(canvas, buf) {
        const o = (4 * canvas.width + 4) * 4;
        if (o + 3 < buf.length) { buf[o] = 10; buf[o + 1] = 10; buf[o + 2] = 10; buf[o + 3] = 255; }
      },
    });
    const { table, rowNodes, reserve, reserveMessage, rowHeight } = sb.makeTable(14, { rowHeight: 40, headHeight: 32, tableTop: 0 });
    for (let i = 0; i < 8; i += 1) attachInkCheckbox(rowNodes[i], 32 + i * rowHeight);
    const ids = rowNodes.map((n) => n.dataset.sessionId);

    const controller = new AbortController();
    const exitPromise = sb.api.runStardustExit(table, ids, controller.signal);
    sb.stepRaf(1);
    const visibleHeight = 8 * rowHeight;

    // 25% raw -> easeInOutCubic(0.25) = 0.0625
    sb.advanceBy(sb.api.STARDUST.hold + sb.api.STARDUST.dissolve + sb.api.STARDUST.settle * 0.25);
    for (let i = 8; i < 14; i += 1) assert.equal(rowNodes[i].style.display, 'none', `off-screen row ${i} must be hidden`);
    const rem25 = sumRemainingHeight(rowNodes);
    const exp25 = visibleHeight * (1 - 0.0625);
    assert.ok(Math.abs(rem25 - exp25) < 0.05, `25% remaining height ${rem25} vs ${exp25}`);
    assert.equal(reserveMessage.style.top, (-exp25).toFixed(3) + 'px');
    assert.ok(Math.abs(rem25 + parseFloat(reserveMessage.style.top)) < 0.05);

    // 50% raw -> easeInOutCubic(0.5) = 0.5
    sb.advanceBy(sb.api.STARDUST.settle * 0.25);
    const rem50 = sumRemainingHeight(rowNodes);
    const exp50 = visibleHeight * 0.5;
    assert.ok(Math.abs(rem50 - exp50) < 0.05, `50% remaining height ${rem50} vs ${exp50}`);
    assert.equal(reserveMessage.style.top, (-exp50).toFixed(3) + 'px');
    assert.ok(Math.abs(rem50 + parseFloat(reserveMessage.style.top)) < 0.05);

    // 100% raw -> 1.0
    sb.advanceBy(sb.api.STARDUST.settle * 0.5);
    for (let i = 0; i < 8; i += 1) assert.equal(rowNodes[i].style.height, '0.000px');
    assert.equal(reserve.style.height, '76.000px');
    assert.equal(reserveMessage.style.top, '0.000px');

    controller.abort();
    await exitPromise;
    assert.ok(rowNodes.every((n) => n.style.display === '' && n.style.height === '' && n.style.visibility === ''), 'abort restores all 14 rows');
  }

  // 2) 300-row mid-scroll Select All with scroll container (rows above AND below viewport)
  {
    const sb = await createClientDomSandbox({
      innerHeight: 352,
      onDraw(canvas, buf) {
        const o = (4 * canvas.width + 4) * 4;
        if (o + 3 < buf.length) { buf[o] = 10; buf[o + 1] = 10; buf[o + 2] = 10; buf[o + 3] = 255; }
      },
    });
    const scrollOffset = 4000;
    const { table, rowNodes, reserveMessage, scrollBox, rowHeight } = sb.makeTable(300, { rowHeight: 40, headHeight: 32, tableTop: 0, scrollOffset, withScroller: true });
    for (let i = 0; i < 300; i += 1) {
      const top = -scrollOffset + 32 + i * rowHeight;
      if (top + rowHeight > 0 && top < 352) attachInkCheckbox(rowNodes[i], top);
    }
    const ids = rowNodes.map((n) => n.dataset.sessionId);

    const controller = new AbortController();
    const exitPromise = sb.api.runStardustExit(table, ids, controller.signal);
    sb.stepRaf(1);
    sb.advanceBy(sb.api.STARDUST.hold + sb.api.STARDUST.dissolve + sb.api.STARDUST.settle * 0.5);

    // 99 rows strictly above viewport (99 * 40 = 3960), 9 rows visible (99..107), 192 strictly below (108..299)
    assert.equal(scrollBox.scrollTop, scrollOffset - 99 * rowHeight, 'scrollTop shifted by -removedAbove without aborting');
    for (let i = 0; i < 99; i += 1) assert.equal(rowNodes[i].style.display, 'none', `above-viewport row ${i} trimmed`);
    for (let i = 108; i < 300; i += 1) assert.equal(rowNodes[i].style.display, 'none', `below-viewport row ${i} trimmed`);

    sb.counters.styleWrites.clear();
    sb.counters.totalStyleWrites = 0;
    sb.stepRaf(16);
    assert.ok(sb.counters.styleWrites.size <= 20, `expected O(1) style mutations per frame in mid-scroll 300-row collapse, got ${sb.counters.styleWrites.size}`);

    const midRaw = (sb.api.STARDUST.settle * 0.5 + 16) / sb.api.STARDUST.settle;
    const midEased = sb.api.starEaseInOutCubic(midRaw);
    const expectedRemaining = 9 * rowHeight * (1 - midEased);
    const actualRemaining = sumRemainingHeight(rowNodes);
    assert.ok(Math.abs(actualRemaining - expectedRemaining) < 0.05, `mid-scroll remaining height ${actualRemaining} vs ${expectedRemaining}`);
    assert.ok(Math.abs(actualRemaining + parseFloat(reserveMessage.style.top)) < 0.05);

    controller.abort();
    await exitPromise;
    assert.equal(scrollBox.scrollTop, scrollOffset, 'abort restores original scrollTop');
    assert.ok(rowNodes.every((n) => n.style.display === '' && n.style.height === '' && n.style.visibility === ''), 'abort restores all 300 rows');
  }

  // 3) 0-ink edge row excluded from `rows` still collapses to 0.000px with visibility: hidden
  {
    const sb = await createClientDomSandbox({
      innerHeight: 352,
      onDraw(canvas, buf) {
        const o = (4 * canvas.width + 4) * 4;
        if (o + 3 < buf.length) { buf[o] = 10; buf[o + 1] = 10; buf[o + 2] = 10; buf[o + 3] = 255; }
      },
    });
    const { table, rowNodes, rowHeight } = sb.makeTable(6, { rowHeight: 40, headHeight: 32, tableTop: 0 });
    for (let i = 0; i < 5; i += 1) attachInkCheckbox(rowNodes[i], 32 + i * rowHeight);
    const ids = rowNodes.map((n) => n.dataset.sessionId);

    const exitPromise = sb.api.runStardustExit(table, ids, new AbortController().signal);
    sb.stepRaf(1);
    sb.advanceBy(sb.api.STARDUST.hold + sb.api.STARDUST.dissolve + sb.api.STARDUST.settle + 64);
    await exitPromise;
    assert.equal(rowNodes[5].style.visibility, 'hidden', '0-ink edge row must be hidden during collapse');
    assert.equal(rowNodes[5].style.height, '0.000px', '0-ink edge row must collapse to 0.000px');
  }
});

test('starCaptureRow Uint32 fast ink scan matches naive diff>=13 bit-for-bit and reuses scratch canvas', async () => {
  const bg = [240, 240, 240, 255];
  let pass = 0;
  const sb = await createClientDomSandbox({
    onFillRect(canvas, buf) {
      if (pass === 1) {
        // Plant edge pixels: diff=12 (ignored), diff=13 (ink), and corners
        const setPx = (x, y, r, g, b, a = 255) => {
          const o = (y * canvas.width + x) * 4;
          buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
        };
        setPx(10, 5, 228, 240, 240); // diff = 12 -> NOT ink
        setPx(11, 5, 227, 240, 240); // diff = 13 -> ink
        setPx(15, 10, 240, 253, 240); // diff = 13 -> ink
        setPx(19, 14, 240, 240, 227); // diff = 13 -> ink
        setPx(2, 2, 0, 0, 0); // outside partial view clip -> NOT ink
        setPx(12, 5, 240, 240, 240, 128); // alpha!=255 but rgb diff=0 -> NOT ink
      } else {
        const setPx = (x, y, r, g, b) => {
          const o = (y * canvas.width + x) * 4;
          buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = 255;
        };
        setPx(5, 5, 100, 100, 100);
        setPx(180, 12, 227, 240, 240);
      }
    },
  });
  const emptyRow = { _textNodes: [], querySelector: () => null };
  const naiveInk = (pixels, width, height, background) => {
    const bgR = Math.round(background[0]);
    const bgG = Math.round(background[1]);
    const bgB = Math.round(background[2]);
    const out = [];
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      if (Math.max(Math.abs(pixels[i] - bgR), Math.abs(pixels[i + 1] - bgG), Math.abs(pixels[i + 2] - bgB)) >= 13) out.push(p);
    }
    return out;
  };

  pass = 1;
  const view = { left: 10, top: 5, right: 20, bottom: 15 };
  const res1 = sb.api.starCaptureRow(emptyRow, 0, 0, 100, 40, bg, view);
  assert.deepEqual([...res1.ink], [5 * 100 + 11, 10 * 100 + 15, 14 * 100 + 19]);
  assert.equal(sb.counters.canvasCreates, 1);

  // Larger row grows scratch canvas without creating a second one
  pass = 2;
  const res2 = sb.api.starCaptureRow(emptyRow, 0, 0, 200, 50, bg, undefined);
  assert.deepEqual([...res2.ink], naiveInk(res2.pixels, 200, 50, bg));
  assert.equal(sb.counters.canvasCreates, 1, 'scratch canvas is reused across calls');

  // Smaller row after larger row still reads exact width x height
  pass = 1;
  const res3 = sb.api.starCaptureRow(emptyRow, 0, 0, 40, 20, bg, { left: 10, top: 5, right: 20, bottom: 15 });
  assert.deepEqual([...res3.ink], [5 * 40 + 11, 10 * 40 + 15, 14 * 40 + 19]);
  assert.equal(res3.width, 40);
  assert.equal(res3.height, 20);
  assert.equal(sb.counters.canvasCreates, 1);
});

test('runAction defers forgetRemovedSession until after exitPromise and sends/releases exit gate only for large animated deletes', async () => {
  const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
  const fetchCalls = [];
  const forgotten = [];
  const exitDef = deferred();
  const deleteDef = deferred();
  let currentMotion = 'stardust';
  let currentExit = exitDef;
  let currentDelete = deleteDef;

  const react = (() => {
    const cells = [];
    let pos = 0;
    const refs = new Map();
    return {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useState(initial) {
        const i = pos++;
        if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
        return [cells[i], (v) => { cells[i] = typeof v === 'function' ? v(cells[i]) : v; }];
      },
      useRef(initial) {
        const i = pos++;
        if (!refs.has(i)) refs.set(i, { current: initial });
        return refs.get(i);
      },
      useMemo: (f) => f(),
      useCallback: (f) => f,
      useEffect() {},
      useSyncExternalStore: (_sub, get) => get(),
      reset: () => { pos = 0; },
    };
  })();

  const window = {
    __ModuleLoader__: { load(def) { window._def = def; } },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} },
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
  };
  const patched = source
    .replace('function runStardustExit(table, ids, signal) {', 'function runStardustExit(table, ids, signal) { return window.__mockExit(table, ids, signal); }\nfunction _origRunStardustExit(table, ids, signal) {')
    .replace('function runShredExit(table, ids, signal) {', 'function runShredExit(table, ids, signal) { return window.__mockExit(table, ids, signal); }\nfunction _origRunShredExit(table, ids, signal) {');
  window.__mockExit = (_t, _ids, signal) => {
    signal?.addEventListener('abort', () => currentExit.resolve(), { once: true });
    return currentExit.promise;
  };
  vm.runInNewContext(patched, {
    window,
    document: { baseURI: 'http://example.invalid/', hidden: false, createElement: () => ({ dataset: {} }), head: { appendChild() {} } },
    URL,
    AbortController,
    console,
    setTimeout,
    clearTimeout,
    fetch: (url, init) => {
      fetchCalls.push({ url, init });
      if (init?.headers?.['x-session-manager-gate-release']) {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, released: true }) });
      }
      return currentDelete.promise;
    },
  });

  let pageSlot;
  const plugin = window._def.factory(() => react);
  const ctx = {
    effect: (fn, label) => (label.endsWith(': styles') || label.endsWith(': list prefetch') ? undefined : fn()),
    locale: { register() {}, bind: () => (k) => k, getLocale: () => ({ active: 'en' }) },
    contextMenus: { register() {} },
    uiWorkspace: { startSession() {} },
    sessions: {
      list: { getSnapshot: () => ({ byId: {} }) },
      refresh: async () => {},
      handleSessionRemoved: (id) => { forgotten.push(id); },
    },
    slots: {
      inject: (_n, fn) => fn(),
      register: (spec, render) => { if (spec.name === 'settings.section') pageSlot = render; },
    },
  };
  plugin.apply(ctx);
  const pageNode = pageSlot();
  pageNode.props.deleteMotionPreference.getSnapshot = () => ({ value: currentMotion, status: 'ready' });
  const ids6 = ['s1', 's2', 's3', 's4', 's5', 's6'];
  const rowEls = ids6.map((id) => ({ getAttribute: (name) => (name === 'data-session-id' ? id : null) }));
  const tableEl = { querySelectorAll: () => rowEls };

  const renderPage = () => {
    react.reset();
    const tree = pageNode.type(pageNode.props);
    const nodes = [];
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      nodes.push(n);
      for (const c of n.children || []) walk(c);
    };
    walk(tree);
    const dialog = nodes.find((n) => n.type?.name === 'DeleteDialog');
    // Attach tableRef and select ids6
    const allRefs = [];
    react.reset();
    return { nodes, dialog };
  };

  // Inject tableRef + selected directly via calling component hooks cleanly:
  const { dialog: d0 } = renderPage();
  // Select ids6 by toggling isn't needed if we invoke runAction via DeleteDialog's onConfirm after setting state;
  // simpler: verify with a tiny direct hook wrapper for SessionManagerPage!
  assert.ok(d0);
  // Reset and run SessionManagerPage with a deterministic ref hook to attach tableEl and 6 selected ids
  const stateCells = [];
  let cursor = 0;
  const mockRefs = [];
  let refCursor = 0;
  const react2 = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++;
      if (!(i in stateCells)) stateCells[i] = typeof initial === 'function' ? initial() : initial;
      return [stateCells[i], (v) => { stateCells[i] = typeof v === 'function' ? v(stateCells[i]) : v; }];
    },
    useRef(initial) {
      const i = refCursor++;
      if (!mockRefs[i]) mockRefs[i] = { current: initial };
      return mockRefs[i];
    },
    useMemo: (f) => f(),
    useCallback: (f) => f,
    useEffect() {},
    useSyncExternalStore: (_sub, get) => get(),
  };
  const plugin2 = window._def.factory(() => react2);
  let pageSlot2;
  ctx.slots.register = (spec, render) => { if (spec.name === 'settings.section') pageSlot2 = render; };
  plugin2.apply(ctx);
  const pageNode2 = pageSlot2();
  pageNode2.props.deleteMotionPreference.getSnapshot = () => ({ value: currentMotion, status: 'ready' });
  const render2 = () => {
    cursor = 0; refCursor = 0;
    const tree = pageNode2.type(pageNode2.props);
    const nodes = [];
    const walk = (n) => { if (!n || typeof n !== 'object') return; nodes.push(n); for (const c of n.children || []) walk(c); };
    walk(tree);
    return nodes.find((n) => n.type?.name === 'DeleteDialog');
  };
  render2();
  // mockRefs[2] is tableRef, stateCells[5] is selected Set
  mockRefs[2].current = tableEl;
  stateCells[5] = new Set(ids6);

  // Case 1: Large animated delete (6 ids, stardust)
  const dlg1 = render2();
  const action1 = dlg1.props.onConfirm();
  assert.equal(fetchCalls.length, 1);
  const gateToken = fetchCalls[0].init.headers['x-session-manager-exit-gate'];
  assert.ok(gateToken, 'large animated delete sends exit gate header');
  assert.equal(fetchCalls[0].init.headers['x-session-manager-exit-wait'], '1500');

  // Resolve backend while exit animation is still playing
  currentDelete.resolve({ ok: true, json: async () => ({ ok: true, freedBytes: 60, warnings: [], results: ids6.map((id) => ({ id, ok: true })) }) });
  await tick();
  await tick();
  assert.equal(forgotten.length, 0, 'forgetRemovedSession MUST wait until exitPromise resolves');

  // Finish exit animation -> releases gate & calls forgetRemovedSession
  currentExit.resolve();
  await action1;
  assert.equal(forgotten.length, 6, 'forgetRemovedSession runs after exitPromise resolves');
  assert.ok(fetchCalls.some((c) => c.init?.headers?.['x-session-manager-gate-release'] === gateToken), 'exit completion releases gate');

  // Case 2: Small delete (4 ids) sends NO gate header
  fetchCalls.length = 0;
  currentDelete = deferred();
  currentExit = deferred();
  stateCells[5] = new Set(ids6.slice(0, 4));
  const dlg2 = render2();
  const action2 = dlg2.props.onConfirm();
  assert.equal(fetchCalls[0].init.headers['x-session-manager-exit-gate'], undefined, 'small delete (<=4 ids) sends no gate header');
  currentDelete.resolve({ ok: true, json: async () => ({ ok: true, freedBytes: 40, warnings: [], results: ids6.slice(0, 4).map((id) => ({ id, ok: true })) }) });
  currentExit.resolve();
  await action2;

  // Case 3: Motion 'none' (6 ids) sends NO gate header
  fetchCalls.length = 0;
  currentMotion = 'none';
  currentDelete = deferred();
  currentExit = deferred();
  stateCells[5] = new Set(ids6);
  const dlg3 = render2();
  const action3 = dlg3.props.onConfirm();
  assert.equal(fetchCalls[0].init.headers['x-session-manager-exit-gate'], undefined, 'none motion sends no gate header');
  currentDelete.resolve({ ok: true, json: async () => ({ ok: true, freedBytes: 60, warnings: [], results: ids6.map((id) => ({ id, ok: true })) }) });
  await action3;
});

test('ungated batch delete (> 4 ids, motion none) also defers api-session/removed broadcasts by ~220ms', async () => {
  const fx = await makeHostFixture();
  const ids = await seedSessions(fx, 12, 'session-none-');
  const res = await invokeRoute(fx, '/session-manager/delete', { body: { ids } });
  const doneAt = Date.now();
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(fx.calls.emitted.length, 0, 'ungated batch delete must defer api-session/removed past response');

  await waitFor(() => fx.calls.emitted.length >= 8, 1500);
  assert.ok(fx.calls.emittedAt[0] - doneAt >= 170, `expected first broadcast deferred ~220ms, got ${fx.calls.emittedAt[0] - doneAt}ms`);
  fx.disposeAll();
});

test('motion none batch delete waits for modal exit frame before setItems and paces forgetRemovedSession across rAF frames', async () => {
  const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
  const forgotten = [];
  const deleteDef = deferred();
  const timers = new Map();
  let nextTimer = 1;
  let rafQueue = [];
  let nowMs = 1000;
  let setItemsCalls = 0;

  const stateCells = [];
  let cursor = 0;
  const mockRefs = [];
  let refCursor = 0;
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++;
      if (!(i in stateCells)) stateCells[i] = typeof initial === 'function' ? initial() : initial;
      return [stateCells[i], (v) => {
        if (i === 0) setItemsCalls += 1;
        stateCells[i] = typeof v === 'function' ? v(stateCells[i]) : v;
      }];
    },
    useRef(initial) {
      const i = refCursor++;
      if (!mockRefs[i]) mockRefs[i] = { current: initial };
      return mockRefs[i];
    },
    useMemo: (f) => f(),
    useCallback: (f) => f,
    useEffect() {},
    useSyncExternalStore: (_sub, get) => get(),
  };

  const window = {
    __ModuleLoader__: { load(def) { window._def = def; } },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} },
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
    requestAnimationFrame: (cb) => { rafQueue.push(cb); return rafQueue.length; },
    cancelAnimationFrame() {},
  };
  vm.runInNewContext(source, {
    window,
    document: { baseURI: 'http://example.invalid/', hidden: false, createElement: () => ({ dataset: {} }), head: { appendChild() {} } },
    URL,
    AbortController,
    console,
    performance: { now: () => nowMs },
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    fetch: () => deleteDef.promise,
  });

  let pageSlot;
  const plugin = window._def.factory(() => react);
  plugin.apply({
    effect: (fn, label) => (label.endsWith(': styles') || label.endsWith(': list prefetch') ? undefined : fn()),
    locale: { register() {}, bind: () => (k) => k, getLocale: () => ({ active: 'en' }) },
    contextMenus: { register() {} },
    uiWorkspace: { startSession() {} },
    sessions: {
      list: { getSnapshot: () => ({ byId: {} }) },
      refresh: async () => {},
      handleSessionRemoved: (id) => { forgotten.push(id); },
    },
    slots: {
      inject: (_n, fn) => fn(),
      register: (spec, render) => { if (spec.name === 'settings.section') pageSlot = render; },
    },
  });

  const pageNode = pageSlot();
  assert.equal(pageNode.props.deleteMotionPreference.getSnapshot().value, 'none', 'client default delete motion must be none');

  const ids24 = Array.from({ length: 24 }, (_, i) => `none-${String(i).padStart(2, '0')}`);
  const renderPage = () => {
    cursor = 0; refCursor = 0;
    const tree = pageNode.type(pageNode.props);
    const nodes = [];
    const walk = (n) => { if (!n || typeof n !== 'object') return; nodes.push(n); for (const c of n.children || []) walk(c); };
    walk(tree);
    return nodes.find((n) => n.type?.name === 'DeleteDialog');
  };
  renderPage();
  stateCells[0] = ids24.map((id) => ({ id, archived: true, bytes: 10 }));
  stateCells[5] = new Set(ids24);
  mockRefs[2].current = { querySelectorAll: () => [] };

  const flushRaf = () => {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const cb of batch) cb(nowMs);
  };
  const flushTimers = (minMs = 0) => {
    for (const [id, entry] of [...timers.entries()]) {
      if (entry.ms >= minMs) {
        timers.delete(id);
        entry.fn();
      }
    }
  };

  const dlg = renderPage();
  const action = dlg.props.onConfirm();
  deleteDef.resolve({ ok: true, json: async () => ({ ok: true, freedBytes: 240, warnings: [], results: ids24.map((id) => ({ id, ok: true })) }) });
  await tick();
  await tick();

  assert.equal(setItemsCalls, 0, 'setItems waits for modal exit fade before committing row removal');
  assert.equal(forgotten.length, 0, 'forgetRemovedSession waits until after modal exit frame');
  const modalTimer = [...timers.values()].find((entry) => entry.ms >= 200);
  assert.ok(modalTimer, 'modal exit delay timer (>= 200ms) is scheduled');

  nowMs += 216;
  flushTimers(200);
  flushRaf();
  await tick();
  await tick();

  assert.equal(setItemsCalls, 1, 'setItems commits after modal exit rAF');
  assert.equal(stateCells[0].length, 0, 'all 24 removed rows are dropped from items');
  assert.equal(forgotten.length, 8, 'only first 8 handleSessionRemoved calls run immediately');

  flushRaf();
  assert.equal(forgotten.length, 16, 'next rAF drains 8 more removals');
  flushRaf();
  assert.equal(forgotten.length, 24, 'final rAF drains remaining 8 removals');

  // Complete the post-Toast 180ms yield timer + rAF inside finally
  flushTimers(150);
  flushRaf();
  await action;
});

test('sole archived session deletion never expands table body height downward (.sm-empty <= single .sm-row-body)', async () => {
  const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
  const emptyRule = /\.sm-empty \{[^}]*padding:\s*(\d+(?:\.\d+)?)px\s+\d+px;[^}]*line-height:\s*(\d+(?:\.\d+)?)px;[^}]*border-top:\s*(\d+(?:\.\d+)?)px/.exec(source);
  const rowRule = /\.sm-row \{[^}]*padding:\s*(\d+(?:\.\d+)?)px\s+\d+px;[^}]*border-top:\s*(\d+(?:\.\d+)?)px[^}]*line-height:\s*(\d+(?:\.\d+)?)px;/.exec(source);
  const mainGapRule = /\.sm-cell-main \{[^}]*gap:\s*(\d+(?:\.\d+)?)px;/.exec(source);
  assert.ok(emptyRule, '.sm-empty CSS metrics must exist');
  assert.ok(rowRule, '.sm-row CSS metrics must exist');
  assert.ok(mainGapRule, '.sm-cell-main gap metric must exist');

  const emptyHeight = Number(emptyRule[3]) + 2 * Number(emptyRule[1]) + Number(emptyRule[2]);
  const singleRowHeight = Number(rowRule[2]) + 2 * Number(rowRule[1]) + 2 * Number(rowRule[3]) + Number(mainGapRule[1]);
  assert.ok(emptyHeight <= singleRowHeight, `expected .sm-empty (${emptyHeight}px) <= single row (${singleRowHeight}px)`);

  // Check both runStardustExit and runShredExit never exceed initial single-row height during collapse
  const attachInkCheckbox = (row, top) => {
    row.querySelector = (sel) => (sel === '.sm-checkbox' ? {
      checked: true,
      indeterminate: false,
      _computed: { backgroundColor: 'rgb(10, 10, 10)', borderTopColor: 'rgb(10, 10, 10)', borderTopWidth: '1px', borderTopLeftRadius: '4px', color: 'rgb(255, 255, 255)' },
      getBoundingClientRect: () => ({ left: 4, top: top + 12, right: 20, bottom: top + 28, width: 16, height: 16 }),
    } : null);
  };
  const bodyHeightOf = (row, reserve) => (row.style.height === '' ? singleRowHeight : parseFloat(row.style.height))
    + (reserve.style.height === '' ? 0 : parseFloat(reserve.style.height));

  // Stardust
  {
    const sb = await createClientDomSandbox({
      innerHeight: 352,
      onDraw(canvas, buf) {
        const o = (4 * canvas.width + 4) * 4;
        if (o + 3 < buf.length) { buf[o] = 10; buf[o + 1] = 10; buf[o + 2] = 10; buf[o + 3] = 255; }
      },
    });
    const { table, rowNodes, reserve } = sb.makeTable(1, { rowHeight: singleRowHeight, headHeight: 32, tableTop: 0, reserveHeight: emptyHeight });
    attachInkCheckbox(rowNodes[0], 32);
    const exitPromise = sb.api.runStardustExit(table, [rowNodes[0].dataset.sessionId], new AbortController().signal);
    sb.stepRaf(1);
    sb.advanceBy(sb.api.STARDUST.hold + sb.api.STARDUST.dissolve);
    let prevHeight = singleRowHeight;
    for (let i = 0; i < 12; i += 1) {
      sb.stepRaf(24);
      const liveHeight = bodyHeightOf(rowNodes[0], reserve);
      assert.ok(liveHeight <= singleRowHeight + 0.01, `stardust frame ${i} expanded downward: ${liveHeight} > ${singleRowHeight}`);
      assert.ok(liveHeight <= prevHeight + 0.01, `stardust frame ${i} bounced upward: ${liveHeight} > ${prevHeight}`);
      prevHeight = liveHeight;
    }
    await exitPromise;
    assert.ok(Math.abs(parseFloat(reserve.style.height) - emptyHeight) < 0.05);
  }

  // Soft Shred
  {
    const sb = await createClientDomSandbox({ innerHeight: 352 });
    const { table, rowNodes, reserve } = sb.makeTable(1, { rowHeight: singleRowHeight, headHeight: 32, tableTop: 0, reserveHeight: emptyHeight });
    const exitPromise = sb.api.runShredExit(table, [rowNodes[0].dataset.sessionId], new AbortController().signal);
    const collapseStart = 120 + 640;
    sb.stepRaf(0);
    sb.advanceBy(collapseStart - 30);
    assert.equal(rowNodes[0].style.visibility, '', 'single row stays visible until slide finishes');
    sb.advanceBy(30);
    let prevHeight = singleRowHeight;
    for (let i = 0; i < 16; i += 1) {
      sb.stepRaf(24);
      const liveHeight = bodyHeightOf(rowNodes[0], reserve);
      assert.ok(liveHeight <= singleRowHeight + 0.01, `shred frame ${i} expanded downward: ${liveHeight} > ${singleRowHeight}`);
      assert.ok(liveHeight <= prevHeight + 0.01, `shred frame ${i} bounced upward: ${liveHeight} > ${prevHeight}`);
      prevHeight = liveHeight;
    }
    sb.advanceBy(300);
    await exitPromise;
    assert.ok(Math.abs(parseFloat(reserve.style.height) - emptyHeight) < 0.05);
  }
});

test('starRowBackground fades translucent rows by alpha and starResolveBackground avoids white fallback on dark glass', async () => {
  const sb = await createClientDomSandbox();
  const makeNode = (styleObj = {}) => ({
    style: { backgroundColor: '', borderTopColor: '' },
    parentElement: null,
    _computed: styleObj,
  });
  // Translucent dark-glass table with light foreground text -> dark base [18, 20, 26, 1]
  const darkTable = makeNode({ backgroundColor: 'rgba(0, 0, 0, 0)', color: 'rgb(230, 235, 245)' });
  const resolvedDark = sb.api.starResolveBackground(darkTable);
  assert.deepEqual([...resolvedDark], [18, 20, 26, 1], 'translucent dark glass with light text resolves against dark base');

  // Translucent row fades smoothly via rgba alpha to 0, never painting opaque rgb(tableBackground)
  const rowNode = makeNode();
  const row = {
    node: rowNode,
    rawBackground: [255, 255, 255, 0.08],
    rawBorder: [255, 255, 255, 0.12],
    background: [37, 39, 44, 1],
    border: [47, 48, 54, 1],
    tableBackground: [18, 20, 26, 1],
    lastBackground: '',
    lastBorder: '',
  };
  sb.api.starRowBackground(row, 1);
  assert.equal(rowNode.style.backgroundColor, 'rgba(255,255,255,0.0800)');
  assert.equal(rowNode.style.borderTopColor, 'rgba(255,255,255,0.1200)');
  sb.api.starRowBackground(row, 0.5);
  assert.equal(rowNode.style.backgroundColor, 'rgba(255,255,255,0.0400)');
  assert.equal(rowNode.style.borderTopColor, 'rgba(255,255,255,0.0600)');
  sb.api.starRowBackground(row, 0);
  assert.equal(rowNode.style.backgroundColor, 'rgba(255,255,255,0.0000)');
  assert.equal(rowNode.style.borderTopColor, 'rgba(255,255,255,0.0000)');
});

test('single-row motion none delete commits setItems immediately without waiting for MODAL_EXIT_MS', async () => {
  const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
  const timers = new Map();
  let nextTimer = 1;
  let setItemsCalls = 0;
  const deleteDef = deferred();

  const stateCells = [];
  let cursor = 0;
  const mockRefs = [];
  let refCursor = 0;
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = cursor++;
      if (!(i in stateCells)) stateCells[i] = typeof initial === 'function' ? initial() : initial;
      return [stateCells[i], (v) => {
        if (i === 0) setItemsCalls += 1;
        stateCells[i] = typeof v === 'function' ? v(stateCells[i]) : v;
      }];
    },
    useRef(initial) {
      const i = refCursor++;
      if (!mockRefs[i]) mockRefs[i] = { current: initial };
      return mockRefs[i];
    },
    useMemo: (f) => f(),
    useCallback: (f) => f,
    useEffect() {},
    useSyncExternalStore: (_sub, get) => get(),
  };
  const window = {
    __ModuleLoader__: { load(def) { window._def = def; } },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} },
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  vm.runInNewContext(source, {
    window,
    document: { baseURI: 'http://example.invalid/', hidden: false, createElement: () => ({ dataset: {} }), head: { appendChild() {} } },
    URL,
    AbortController,
    console,
    performance: { now: () => 1000 },
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    fetch: () => deleteDef.promise,
  });

  let pageSlot;
  const plugin = window._def.factory(() => react);
  plugin.apply({
    effect: (fn, label) => (label.endsWith(': styles') || label.endsWith(': list prefetch') ? undefined : fn()),
    locale: { register() {}, bind: () => (k) => k, getLocale: () => ({ active: 'zh' }) },
    contextMenus: { register() {} },
    uiWorkspace: { startSession() {} },
    sessions: { list: { getSnapshot: () => ({ byId: {} }) }, refresh: async () => {}, handleSessionRemoved() {} },
    slots: {
      inject: (_n, fn) => fn(),
      register: (spec, render) => { if (spec.name === 'settings.section') pageSlot = render; },
    },
  });
  const pageNode = pageSlot();
  const renderPage = () => {
    cursor = 0; refCursor = 0;
    const tree = pageNode.type(pageNode.props);
    const nodes = [];
    const walk = (n) => {
      if (Array.isArray(n)) { for (const c of n) walk(c); return; }
      if (!n || typeof n !== 'object') return;
      nodes.push(n);
      for (const c of n.children || []) walk(c);
    };
    walk(tree);
    return nodes.find((n) => n.type?.name === 'DeleteDialog');
  };
  renderPage();
  stateCells[0] = [{ id: 'solo', archived: true, bytes: 10 }];
  stateCells[5] = new Set(['solo']);
  mockRefs[2].current = { querySelectorAll: () => [] };

  const dlg = renderPage();
  const action = dlg.props.onConfirm();
  deleteDef.resolve({ ok: true, json: async () => ({ ok: true, freedBytes: 10, warnings: [], results: [{ id: 'solo', ok: true }] }) });
  await tick();
  await tick();

  assert.equal(setItemsCalls, 1, 'single-row none delete commits setItems immediately behind fading modal');
  assert.equal(stateCells[0].length, 0);
  assert.equal([...timers.values()].filter((t) => t.ms >= 150).length, 0, 'no post-modal hold timer scheduled for <= 4 rows');
  await action;
});
