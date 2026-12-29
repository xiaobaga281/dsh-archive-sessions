import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { after, test } from 'node:test';

import { addTombstone, apply, extractSessionPreview, handleRestore, parseSessionPreviewLines } from '../index.js';

const scratch = [];
const owner = { principal: { kind: 'owner' } };
const tick = () => new Promise((resolve) => setImmediate(resolve));

after(async () => {
  for (const root of scratch) await fs.rm(root, { recursive: true, force: true });
});

async function makeHostFixture({ unarchiveImpl } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-archive-prm-'));
  scratch.push(root);
  const sessionsRoot = path.join(root, 'sessions');
  const storageRoot = path.join(root, 'storages');
  await fs.mkdir(sessionsRoot, { recursive: true });
  await fs.mkdir(storageRoot, { recursive: true });

  const state = { archivedSessionIds: [], pinnedSessionIds: [] };
  const routes = new Map();
  const cleanups = [];
  const calls = { unarchive: [] };

  const ctx = {
    get(name) {
      if (name === 'sessionPersistence') return { root: sessionsRoot };
      if (name === 'storageDomain') {
        return {
          get: (domain) => (domain === 'workspace' ? {
            global: { get: () => state },
            table: () => undefined,
          } : undefined),
        };
      }
      if (name === 'sessions') return { get: () => undefined };
      if (name === 'agents') return { get: () => undefined, turnBoundaryOf: () => undefined };
      return undefined;
    },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    sessionQuery: {
      listSessions: async () => [],
      readTitleSnapshots: async () => [],
    },
    workspaceRegistry: {
      list: () => [],
      unarchiveSession: async (id) => {
        calls.unarchive.push(id);
        if (unarchiveImpl) return unarchiveImpl(id);
        state.archivedSessionIds = state.archivedSessionIds.filter((entry) => entry !== id);
      },
    },
    on: () => () => {},
    emit() {},
    inject(_names, callback) { callback(ctx); },
    effect(callback) {
      const cleanup = callback();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
  };

  apply(ctx, { sessionsRoot, storageRoot });
  await new Promise((resolve) => setTimeout(resolve, 25));
  return {
    root,
    sessionsRoot,
    storageRoot,
    state,
    routes,
    calls,
    ctx,
    dispose: () => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); },
  };
}

async function invokeRoute(fx, routePath, { peer = owner, method = 'POST', body } = {}) {
  const route = fx.routes.get(routePath);
  assert.ok(route, `route ${routePath} must exist`);
  const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  request.method = method;
  request.headers = { host: '127.0.0.1:60086' };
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

test('handleRestore runs with bounded concurrency (<= 6), keeps exact input order, and isolates invalid/deleted ids', async () => {
  let active = 0;
  let peak = 0;
  const fx = await makeHostFixture({
    unarchiveImpl: async (id) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, id === 's-02' ? 60 : 20));
      active -= 1;
      if (id === 's-05') throw Object.assign(new Error('boom'), { code: 'restore-boom' });
    },
  });
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await addTombstone(tombstones, 's-deleted');

  const ids = [
    '../bad',
    's-00', 's-01', 's-02', 's-03', 's-04',
    's-05', 's-deleted',
    's-06', 's-07', 's-08', 's-09', 's-10', 's-11',
  ];
  const res = await handleRestore(fx.ctx, { sessionsRoot: fx.sessionsRoot, storageRoot: fx.storageRoot }, ids);
  assert.ok(peak > 1, `expected concurrent unarchive calls, got peak=${peak}`);
  assert.ok(peak <= 6, `expected bounded concurrency <= 6, got peak=${peak}`);
  assert.equal(res.ok, false);
  assert.equal(res.results.length, ids.length);
  assert.deepEqual(res.results[0], { id: '../bad', ok: false, reason: 'invalid-session-id' });
  assert.deepEqual(res.results[6], { id: 's-05', ok: false, reason: 'restore-boom' });
  assert.deepEqual(res.results[7], { id: 's-deleted', ok: false, reason: 'session-deleted' });
  for (const idx of [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13]) {
    assert.deepEqual(res.results[idx], { id: ids[idx], ok: true });
  }
  const nonArray = await handleRestore(fx.ctx, { sessionsRoot: fx.sessionsRoot, storageRoot: fx.storageRoot }, null);
  assert.deepEqual(nonArray, { ok: true, results: [] });
  fx.dispose();
});

test('parseSessionPreviewLines filters DSH v4 non-user sources, reasoning, tool calls, deduplicates single messages, and truncates long text', () => {
  const lines = [
    JSON.stringify({ type: 'session', version: 4, id: 's1' }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'runtime-context' }, role: 'user', content: [{ type: 'text', text: 'RUNTIME NOISE' }] } }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'skill-catalog' }, role: 'user', content: [{ type: 'text', text: 'SKILL NOISE' }] } }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'time-context' }, role: 'user', content: [{ type: 'text', text: 'TIME NOISE' }] } }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'agent-message' }, role: 'user', content: [{ type: 'text', text: 'AGENT NOISE' }] } }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'ptc-mode' }, role: 'user', content: [{ type: 'text', text: 'PTC NOISE' }] } }),
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'user' }, role: 'user', content: [{ type: 'text', text: 'First question' }, { type: 'image', attachment: {} }] } }),
    JSON.stringify({ type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: 'SECRET THINK' }, { type: 'tool-call', id: 'c1', name: 'read', arguments: '{}' }] } } }),
    JSON.stringify({ type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: 'THINK' }, { type: 'text', text: 'Final answer\n\n\n\n' + 'x'.repeat(500) }] } } }),
  ];
  const parsed = parseSessionPreviewLines(lines);
  assert.equal(parsed.messageCount, 2);
  assert.deepEqual(parsed.firstUser, { role: 'user', text: 'First question', hasImage: true });
  assert.equal(parsed.lastMessage.role, 'assistant');
  assert.equal(parsed.lastMessage.hasImage, false);
  assert.ok(parsed.lastMessage.text.startsWith('Final answer\n\n'));
  assert.ok(parsed.lastMessage.text.endsWith('…'));
  assert.ok(parsed.lastMessage.text.length <= 360);

  // Single message deduplication + image-only user prompt
  const single = parseSessionPreviewLines([
    JSON.stringify({ type: 'user/message', data: { source: { kind: 'user' }, role: 'user', content: [{ type: 'image', attachment: {} }] } }),
  ]);
  assert.deepEqual(single, {
    messageCount: 1,
    firstUser: { role: 'user', text: '', hasImage: true },
    lastMessage: null,
  });
});

test('POST /session-manager/preview guards auth/method/id/tombstone and reads multi-frame zstd & plain jsonl logs', async () => {
  const fx = await makeHostFixture();
  assert.equal((await invokeRoute(fx, '/session-manager/preview', { peer: { principal: { kind: 'api' } }, body: { id: 's-1' } })).status, 403);
  assert.equal((await invokeRoute(fx, '/session-manager/preview', { method: 'GET' })).status, 405);
  assert.equal((await invokeRoute(fx, '/session-manager/preview', { body: { id: '../evil' } })).status, 400);

  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await addTombstone(tombstones, 's-dead');
  assert.equal((await invokeRoute(fx, '/session-manager/preview', { body: { id: 's-dead' } })).status, 404);

  // Missing log -> graceful empty preview
  const emptyRes = await invokeRoute(fx, '/session-manager/preview', { body: { id: 's-missing' } });
  assert.equal(emptyRes.status, 200);
  assert.deepEqual(emptyRes.body, { ok: true, id: 's-missing', messageCount: 0, firstUser: null, lastMessage: null });

  // Multi-frame zstd v4 session log
  if (typeof zlib.zstdCompressSync === 'function') {
    const dirZstd = path.join(fx.sessionsRoot, '--proj--', 's-zstd');
    await fs.mkdir(dirZstd, { recursive: true });
    const frame1 = zlib.zstdCompressSync(Buffer.from([
      JSON.stringify({ type: 'session', version: 4, id: 's-zstd' }),
      JSON.stringify({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello zstd' }] } }),
    ].join('\n') + '\n'));
    const frame2 = zlib.zstdCompressSync(Buffer.from([
      JSON.stringify({ type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'text', text: 'Reply zstd' }] } } }),
    ].join('\n') + '\n'));
    await fs.writeFile(path.join(dirZstd, 'session.v4.jsonl.zstd'), Buffer.concat([frame1, frame2]));

    const resZstd = await invokeRoute(fx, '/session-manager/preview', { body: { id: 's-zstd' } });
    assert.equal(resZstd.status, 200);
    assert.deepEqual(resZstd.body, {
      ok: true,
      id: 's-zstd',
      messageCount: 2,
      firstUser: { role: 'user', text: 'Hello zstd', hasImage: false },
      lastMessage: { role: 'assistant', text: 'Reply zstd', hasImage: false },
    });
  }

  // Plain jsonl fallback
  const dirJsonl = path.join(fx.sessionsRoot, '--proj--', 's-plain');
  await fs.mkdir(dirJsonl, { recursive: true });
  const plainFile = path.join(dirJsonl, 'session.jsonl');
  await fs.writeFile(plainFile, [
    JSON.stringify({ role: 'user', content: 'Plain question' }),
    JSON.stringify({ message: { role: 'assistant', content: 'Plain answer' } }),
  ].join('\n'));
  const extracted = await extractSessionPreview(plainFile);
  assert.deepEqual(extracted, {
    messageCount: 2,
    firstUser: { role: 'user', text: 'Plain question', hasImage: false },
    lastMessage: { role: 'assistant', text: 'Plain answer', hasImage: false },
  });
  fx.dispose();
});

function createClientHarness({ reducedMotion = false, fetchImpl } = {}) {
  const sourcePromise = createClientHarness._sourcePromise
    || (createClientHarness._sourcePromise = fs.readFile(new URL('../client.js', import.meta.url), 'utf8'));
  return sourcePromise.then((source) => {
    const storage = {};
    const stateCells = [];
    const mockRefs = [];
    let cursor = 0;
    let refCursor = 0;
    const calls = { refreshSessions: 0, fetch: [] };
    const localStorage = {
      getItem: (k) => storage[k] ?? null,
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; },
    };
    const react = {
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
    const window = {
      __ModuleLoader__: { load(def) { window._def = def; } },
      matchMedia: () => ({ matches: reducedMotion, addEventListener() {}, removeEventListener() {} }),
      localStorage,
      requestIdleCallback: () => 1,
      cancelIdleCallback() {},
    };
    const injected = source.replace(
      '    function fetchList() {',
      '    window.exercise = { startTitleMarquee, stopTitleMarquee, buildSessionRow, PreviewDialog, listCache };\n    function fetchList() {',
    );
    vm.runInNewContext(injected, {
      window,
      document: { baseURI: 'http://example.invalid/', hidden: false, createElement: () => ({ dataset: {} }), head: { appendChild() {} } },
      URL,
      AbortController,
      console,
      setTimeout,
      clearTimeout,
      fetch: async (url, init) => {
        calls.fetch.push({ url, init });
        return fetchImpl ? fetchImpl(url, init) : { ok: true, json: async () => ({ ok: true }) };
      },
    });
    let pageSlot;
    const plugin = window._def.factory(() => react);
    plugin.apply({
      effect: (fn, label) => (label.endsWith(': styles') || label.endsWith(': list prefetch') ? undefined : fn()),
      locale: { register() {}, bind: () => (k) => (k === 'previewMessages' ? '{n} 条消息' : k), getLocale: () => ({ active: 'zh' }) },
      contextMenus: { register() {} },
      uiWorkspace: { startSession() {} },
      sessions: {
        list: { getSnapshot: () => ({ byId: {} }) },
        refresh: async () => { calls.refreshSessions += 1; },
        handleSessionRemoved() {},
      },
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
        if (!n || typeof n !== 'object') return;
        nodes.push(n);
        for (const c of n.children || []) walk(c);
      };
      walk(tree);
      return { tree, nodes };
    };
    const renderPreview = (props) => {
      const savedCursor = cursor;
      const savedRefCursor = refCursor;
      const savedCells = stateCells.splice(0, stateCells.length);
      const savedRefs = mockRefs.splice(0, mockRefs.length);
      try {
        cursor = 0; refCursor = 0;
        const tree = window.exercise.PreviewDialog(props);
        const nodes = [];
        const walk = (n) => {
          if (Array.isArray(n)) { for (const c of n) walk(c); return; }
          if (!n || typeof n !== 'object') return;
          nodes.push(n);
          for (const c of n.children || []) walk(c);
        };
        walk(tree);
        return { tree, nodes };
      } finally {
        stateCells.splice(0, stateCells.length, ...savedCells);
        mockRefs.splice(0, mockRefs.length, ...savedRefs);
        cursor = savedCursor;
        refCursor = savedRefCursor;
      }
    };
    return { api: window.exercise, stateCells, mockRefs, calls, storage, renderPage, renderPreview };
  });
}

test('client restore action immediately drops restored rows from items, listCache, and selected, and refreshes sidebar', async () => {
  let snapshotBeforeRefresh = null;
  let h;
  h = await createClientHarness({
    fetchImpl: async (url, init) => {
      if (url === '/session-manager/restore') {
        const body = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            ok: false,
            results: body.ids.map((id) => (id === 'r-fail' ? { id, ok: false, reason: 'session-deleted' } : { id, ok: true })),
          }),
        };
      }
      if (url === '/session-manager/list') {
        snapshotBeforeRefresh = {
          items: h.stateCells[0].map((i) => i.id),
          cache: h.api.listCache.items.map((i) => i.id),
          selected: [...h.stateCells[5]],
        };
      }
      return { ok: true, json: async () => ({ ok: true, items: [{ id: 'r-fail', title: 'Fail', archived: true, bytes: 30 }, { id: 'r-keep', title: 'Keep', archived: true, bytes: 40 }] }) };
    },
  });
  const seed = [
    { id: 'r-1', title: 'One', archived: true, bytes: 10 },
    { id: 'r-2', title: 'Two', archived: true, bytes: 20 },
    { id: 'r-fail', title: 'Fail', archived: true, bytes: 30 },
    { id: 'r-keep', title: 'Keep', archived: true, bytes: 40 },
  ];
  h.renderPage();
  h.stateCells[0] = seed;
  h.api.listCache.items = [...seed];
  h.stateCells[5] = new Set(['r-1', 'r-2', 'r-fail']);

  const { nodes } = h.renderPage();
  const restoreBtn = nodes.find((n) => n.type === 'button' && n.children?.includes('restore'));
  assert.ok(restoreBtn, 'restore button exists');
  await restoreBtn.props.onClick();

  assert.deepEqual(snapshotBeforeRefresh, {
    items: ['r-fail', 'r-keep'],
    cache: ['r-fail', 'r-keep'],
    selected: ['r-fail'],
  }, 'confirmed restored rows, cache, and selection update immediately before silent refresh');
  assert.equal(h.calls.refreshSessions, 1, 'restore refreshes the sidebar session catalog');
});

test('title hover marquee activates only for overflowing titles and respects prefers-reduced-motion', async () => {
  const makeEl = (scrollWidth, clientWidth) => {
    const vars = new Map();
    return {
      scrollWidth,
      clientWidth,
      dataset: {},
      style: {
        setProperty: (k, v) => vars.set(k, v),
        removeProperty: (k) => vars.delete(k),
      },
      vars,
    };
  };

  const h = await createClientHarness({ reducedMotion: false });
  const longEl = makeEl(320, 180);
  h.api.startTitleMarquee({ currentTarget: longEl });
  assert.equal(longEl.dataset.marquee, 'true');
  assert.equal(longEl.vars.get('--sm-marquee-shift'), '-148px');
  const dur = parseFloat(longEl.vars.get('--sm-marquee-dur'));
  assert.ok(dur >= 2.2 && dur <= 14, `expected bounded duration, got ${dur}`);
  h.api.stopTitleMarquee({ currentTarget: longEl });
  assert.equal(longEl.dataset.marquee, undefined);
  assert.equal(longEl.vars.size, 0);

  const shortEl = makeEl(120, 180);
  h.api.startTitleMarquee({ currentTarget: shortEl });
  assert.equal(shortEl.dataset.marquee, undefined);
  assert.equal(shortEl.vars.size, 0);

  const reduced = await createClientHarness({ reducedMotion: true });
  const reducedEl = makeEl(400, 180);
  reduced.api.startTitleMarquee({ currentTarget: reducedEl });
  assert.equal(reducedEl.dataset.marquee, undefined);
  assert.equal(reducedEl.vars.size, 0);
});

test('clicking a row title fetches concise preview data and reuses previewCache on repeat click', async () => {
  const h = await createClientHarness({
    fetchImpl: async (url) => {
      if (url === '/session-manager/preview') {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            id: 'p-1',
            messageCount: 6,
            firstUser: { role: 'user', text: '帮我重构一下模块', hasImage: false },
            lastMessage: { role: 'assistant', text: '已经完成重构并测试通过', hasImage: false },
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true, items: [] }) };
    },
  });
  h.renderPage();
  h.stateCells[0] = [{ id: 'p-1', title: '重构任务', cwd: 'D:\\work', createdAt: 1730000000000, archived: true, bytes: 128 }];
  const { nodes } = h.renderPage();
  const titleBtn = nodes.find((n) => n.type === 'button' && n.props?.className === 'sm-session-title');
  assert.ok(titleBtn, 'title renders as clickable preview button');
  assert.equal(titleBtn.children[0].props.className, 'sm-session-title-track');

  // First click fetches /session-manager/preview
  titleBtn.props.onClick();
  await tick();
  await tick();
  const previewCalls1 = h.calls.fetch.filter((c) => c.url === '/session-manager/preview').length;
  assert.equal(previewCalls1, 1);

  const afterOpen = h.renderPage().nodes;
  const dlg = afterOpen.find((n) => n.type?.name === 'PreviewDialog');
  assert.ok(dlg && dlg.props.open === true);
  assert.equal(dlg.props.preview.status, 'ready');
  const rendered = h.renderPreview(dlg.props);
  assert.ok(rendered.nodes.some((n) => n.props?.className === 'sm-preview-meta' && String(n.children[0]).includes('6')));
  const cards = rendered.nodes.filter((n) => n.props?.className === 'sm-preview-card');
  assert.equal(cards.length, 2);

  // Close and reopen -> uses previewCache (no second fetch)
  dlg.props.onClose();
  titleBtn.props.onClick();
  await tick();
  const previewCalls2 = h.calls.fetch.filter((c) => c.url === '/session-manager/preview').length;
  assert.equal(previewCalls2, 1, 'repeat click reuses previewCache without refetching');
});

test('HTTP 404 on /session-manager/preview shows restart hint in PreviewDialog', async () => {
  const h = await createClientHarness({
    fetchImpl: async (url) => {
      if (url === '/session-manager/preview') {
        return { ok: false, status: 404, json: async () => null };
      }
      return { ok: true, json: async () => ({ ok: true, items: [] }) };
    },
  });
  h.renderPage();
  h.stateCells[0] = [{ id: 'p-404', title: 'Missing route', cwd: 'D:\\work', createdAt: 1730000000000, archived: true, bytes: 100 }];
  const titleBtn = h.renderPage().nodes.find((n) => n.type === 'button' && n.props?.className === 'sm-session-title');
  titleBtn.props.onClick();
  await tick();
  await tick();
  const dlg = h.renderPage().nodes.find((n) => n.type?.name === 'PreviewDialog');
  assert.equal(dlg.props.preview.status, 'error');
  assert.equal(dlg.props.preview.error, 'HTTP 404');
  const rendered = h.renderPreview(dlg.props);
  assert.ok(rendered.nodes.some((n) => n.props?.role === 'alert' && n.children?.includes('previewRestart')), '404 shows restart DSH hint');
});

test('WebGL context warming is deferred until delete motion preference is ready and set to stardust', async () => {
  const source = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
  let webglCalls = 0;
  let timers = [];
  let nextTimer = 1;
  let motionReply = { ok: true, motion: 'none' };
  const window = {
    __ModuleLoader__: { load(def) { window._def = def; } },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {} },
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
  };
  const fakeCanvas = () => ({
    width: 0,
    height: 0,
    style: {},
    dataset: {},
    addEventListener() {},
    getContext: (type) => {
      if (type === 'webgl') { webglCalls += 1; return null; }
      return null;
    },
  });
  vm.runInNewContext(source, {
    window,
    document: { baseURI: 'http://example.invalid/', hidden: false, createElement: (tag) => (tag === 'canvas' ? fakeCanvas() : { dataset: {} }), head: { appendChild() {} } },
    URL,
    AbortController,
    console,
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.push({ id, fn, ms }); return id; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
    fetch: async (url, init) => {
      if (url === '/session-manager/delete-animation' && init?.method === 'POST') {
        const body = JSON.parse(init.body);
        return { ok: true, json: async () => ({ ok: true, motion: body.motion }) };
      }
      if (url === '/session-manager/delete-animation') {
        return { ok: true, json: async () => motionReply };
      }
      return { ok: true, json: async () => ({ ok: true, items: [] }) };
    },
  });

  let pageSlot;
  const plugin = window._def.factory(() => ({ createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }));
  const cleanups = [];
  plugin.apply({
    effect: (fn, label) => {
      if (label.endsWith(': styles')) return undefined;
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
    locale: { register() {}, bind: () => (k) => k, getLocale: () => ({ active: 'zh' }) },
    contextMenus: { register() {} },
    uiWorkspace: { startSession() {} },
    sessions: { list: { getSnapshot: () => ({ byId: {} }) }, refresh: async () => {}, handleSessionRemoved() {} },
    slots: {
      inject: (_n, fn) => fn(),
      register: (spec, render) => { if (spec.name === 'settings.section') pageSlot = render; },
    },
  });

  const pref = pageSlot().props.deleteMotionPreference;
  const flushTimers = () => {
    const batch = timers.splice(0, timers.length);
    for (const t of batch) t.fn();
  };

  // Startup + loading 'none' -> 0 WebGL context attempts
  flushTimers();
  await pref.load();
  flushTimers();
  assert.equal(webglCalls, 0, 'no WebGL context created for default none preference');

  // Switching to 'shred' -> still 0 WebGL context attempts
  await pref.set('shred');
  flushTimers();
  assert.equal(webglCalls, 0, 'no WebGL context created for shred preference');

  // Switching to 'stardust' -> schedules 50ms warm timer and initializes once
  await pref.set('stardust');
  assert.equal(webglCalls, 0, 'warming is deferred by 50ms off the click path');
  flushTimers();
  assert.equal(webglCalls, 2, 'starPrepareGl probes WebGL once (primary + fallback when null)');

  // Subsequent preference updates do not warm a second time
  await pref.set('none');
  await pref.set('stardust');
  flushTimers();
  assert.equal(webglCalls, 2, 'warming runs only once per plugin lifetime');

  for (const cleanup of cleanups) cleanup();
});
