import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';

import { apply, encodeSegment, decodeSegment, readTombstones } from '../index.js';

const scratch = [];
const owner = { principal: { kind: 'owner' } };

after(async () => {
  for (const root of scratch) await fs.rm(root, { recursive: true, force: true });
});

async function makeFixture(overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-archive-040-'));
  scratch.push(root);
  const runtimeSessionsRoot = path.join(root, 'custom-runtime-sessions');
  const storageRoot = path.join(root, 'storages');
  await fs.mkdir(runtimeSessionsRoot, { recursive: true });
  await fs.mkdir(storageRoot, { recursive: true });

  const state = { archivedSessionIds: [], pinnedSessionIds: [] };
  const control = {
    records: [],
    titles: [],
    liveSessions: new Set(),
    liveAgents: new Set(),
    workspaces: new Map(),
    archiveImpl: undefined,
  };
  const calls = { archive: [], unarchive: [], detach: [], emitted: [], unfilteredList: 0 };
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

  // Model DSH 0.4.0: listSessions lives on SessionQueryEngine.prototype.
  class SessionQueryEngineLike {
    async listSessions() {
      calls.unfilteredList += 1;
      return control.records;
    }
    async readTitleSnapshots(ids) {
      return control.titles.filter((entry) => ids.includes(entry.sessionId));
    }
  }
  const sessionQuery = new SessionQueryEngineLike();
  const prototypeListSessions = Object.getPrototypeOf(sessionQuery).listSessions;

  const registry = {
    archiveSession: async (id) => {
      calls.archive.push(id);
      if (typeof control.archiveImpl === 'function') await control.archiveImpl(id);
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
      if (name === 'sessionPersistence') return { root: runtimeSessionsRoot };
      if (name === 'storageDomain') {
        return {
          get: (domain) => (domain === 'workspace' ? {
            global: { get: () => state },
            table: (name) => (name === 'workspaces' ? workspaceTable : undefined),
          } : undefined),
        };
      }
      if (name === 'sessions') return { get: (id) => (control.liveSessions.has(id) ? { id } : undefined) };
      if (name === 'agents') {
        return {
          get: (id) => (control.liveAgents.has(id) ? { status: 'idle' } : undefined),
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
    sessionQuery,
    workspaceRegistry: registry,
    on(event, listener) {
      listeners.set(event, listener);
      return () => { if (listeners.get(event) === listener) listeners.delete(event); };
    },
    emit(event, ...args) {
      calls.emitted.push([event, ...args]);
    },
    inject(_names, callback) { callback(ctx); },
    effect(callback) {
      const cleanup = callback();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      return cleanup;
    },
  };

  apply(ctx, { storageRoot, ...overrides });
  // Let startup drain + reconcile settle before seeding per-test state.
  await new Promise((resolve) => setTimeout(resolve, 30));

  const disposeAll = () => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  return {
    root, runtimeSessionsRoot, storageRoot, state, control, calls, listeners, cleanups, routes,
    registry, sessionQuery, prototypeListSessions, disposeAll,
  };
}

async function callRoute(fx, routePath, method = 'GET', body) {
  const route = fx.routes.get(routePath);
  assert.ok(route, `route ${routePath} must be mounted`);
  const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  request.method = method;
  request.headers = { host: '127.0.0.1:60086' };
  const response = {
    statusCode: 0,
    headers: undefined,
    body: '',
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(chunk = '') { this.body += String(chunk); },
  };
  await route.handler(request, response, owner);
  return { status: response.statusCode, body: JSON.parse(response.body) };
}

async function waitFor(check, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

test('encodeSegment / decodeSegment match DSH 0.4.0 JSONL segment encoding and round-trip', () => {
  assert.equal(encodeSegment('session-abc-123_4.5'), 'session-abc-123_4.5');
  assert.equal(encodeSegment('.'), '~002E');
  assert.equal(encodeSegment('..'), '~002E~002E');
  assert.equal(encodeSegment('a/b:c~中'), 'a~002Fb~003Ac~007E~4E2D');
  for (const raw of ['session-x', '.', '..', 'a/b:c~中', 'plain.name-1']) {
    assert.equal(decodeSegment(encodeSegment(raw)), raw);
  }
});

test('list indexes sessions under the runtime sessionPersistence root via decoded segment names', async () => {
  const fx = await makeFixture();
  // Directory uses the DSH encoded segment name; decodeSegment maps it back to the id key.
  const dir = path.join(fx.runtimeSessionsRoot, '--D-work--', encodeSegment('session-040-a'));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.alloc(1234, 1));
  fx.control.records = [{
    header: { id: 'session-040-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.titles = [{ sessionId: 'session-040-a', status: 'fulfilled', value: { title: { title: '归档 040' } } }];
  fx.state.archivedSessionIds = ['session-040-a'];
  fx.state.pinnedSessionIds = ['session-040-a'];

  const res = await callRoute(fx, '/session-manager/list');
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 1);
  assert.equal(res.body.items[0].id, 'session-040-a');
  assert.equal(res.body.items[0].bytes, 1234);
  assert.equal(res.body.items[0].title, '归档 040');
  assert.equal(fx.state.archivedSessionIds.includes('session-040-a'), true, 'live corpus session must keep its archive entry');

  // Non-archived sibling on disk is never touched.
  const otherDir = path.join(fx.runtimeSessionsRoot, '--D-work--', 'session-040-other');
  await fs.mkdir(otherDir, { recursive: true });
  await fs.writeFile(path.join(otherDir, 'session.v4.jsonl.zstd'), Buffer.alloc(50, 1));
  assert.equal((await fs.stat(otherDir)).isDirectory(), true);
  fx.disposeAll();
  assert.equal(fx.sessionQuery.listSessions, fx.prototypeListSessions, 'unarchive restores prototype method on dispose');
});

test('DSH 0.4.0 WorkspaceActiveSessionError without .code maps to session-running and rolls back', async () => {
  const fx = await makeFixture();
  const dir = path.join(fx.runtimeSessionsRoot, '--D-work--', 'session-040-sched');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.alloc(77, 2));
  fx.control.records = [{ header: { id: 'session-040-sched', cwd: 'D:\\work', createdAt: 1730000000000 }, persisted: true }];
  // Idle agent status passes sessionIsBusy, then DSH 0.4.0 schedule/job activity gate rejects archiveSession.
  fx.control.liveAgents.add('session-040-sched');
  controlSetArchiveError(fx, 'session-040-sched');

  const res = await callRoute(fx, '/session-manager/delete', 'POST', { ids: ['session-040-sched'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.results, [{ id: 'session-040-sched', ok: false, reason: 'session-running' }]);
  assert.equal(fx.state.archivedSessionIds.includes('session-040-sched'), false);
  assert.equal((await fs.stat(dir)).isDirectory(), true, 'active session directory must not be deleted');
  const tombstones = JSON.parse(await fs.readFile(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json'), 'utf8').catch(() => '{"ids":[]}'));
  assert.deepEqual(tombstones.ids ?? tombstones, []);
  fx.disposeAll();
});

function controlSetArchiveError(fx, id) {
  fx.control.archiveImpl = async (sessionId) => {
    if (sessionId !== id) return;
    const error = new Error(`cannot archive session '${id}': the session is active (schedule)`);
    error.name = 'WorkspaceActiveSessionError';
    throw error;
  };
}

test('deleting a resident session frees its log at once and session/disposed retires the tombstone and archive shield', async () => {
  const fx = await makeFixture();
  const dir = path.join(fx.runtimeSessionsRoot, '--D-work--', 'session-040-live');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.alloc(900, 3));
  fx.control.records = [{ header: { id: 'session-040-live', cwd: 'D:\\work', createdAt: 1730000000000 }, persisted: true, live: true }];
  // Session was opened earlier (resident in SessionStore) and is currently viewed or idle, not archived.
  fx.control.liveSessions.add('session-040-live');
  fx.control.workspaces.set('ws-1', { sessionIds: ['session-040-live', 'session-other'] });

  const res = await callRoute(fx, '/session-manager/delete', 'POST', { ids: ['session-040-live'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.results, [{ id: 'session-040-live', ok: true, pending: true }]);
  assert.equal(res.body.freedBytes, 900, 'disk space is freed immediately');
  await assert.rejects(fs.stat(dir), { code: 'ENOENT' });
  assert.equal(fx.state.archivedSessionIds.includes('session-040-live'), true, 'archived shield hides the still-live session');
  assert.equal(fx.state.archivedSessionIds.includes('session-other'), false);
  assert.deepEqual(fx.control.workspaces.get('ws-1').sessionIds, ['session-other'], 'removed from workspace membership');
  assert.ok(fx.calls.emitted.some(([event, id]) => event === 'api-session/removed' && id === 'session-040-live'));

  // Sidebar unarchive guard blocks restoring the pending deletion meanwhile.
  await assert.rejects(() => fx.registry.unarchiveSession('session-040-live'));
  // List refresh while resident keeps the shield and tombstone (never leaks to Ungrouped).
  const listed = await callRoute(fx, '/session-manager/list');
  assert.equal(listed.status, 200);
  assert.equal(fx.state.archivedSessionIds.includes('session-040-live'), true);

  // Host releases the session: SessionStore removes it from store BEFORE emitting session/disposed.
  fx.control.liveSessions.delete('session-040-live');
  assert.ok(fx.listeners.has('session/disposed'), 'session/disposed listener is registered');
  await fx.listeners.get('session/disposed')({ id: 'session-040-live' });

  await waitFor(() => !fx.state.archivedSessionIds.includes('session-040-live'));
  await waitFor(async () => (await readTombstones(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json'))).includes('session-040-live') === false);

  const tombstoneRaw = await fs.readFile(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json'), 'utf8').catch(() => null);
  if (tombstoneRaw !== null) {
    const parsed = JSON.parse(tombstoneRaw);
    assert.equal((Array.isArray(parsed) ? parsed : parsed.ids ?? []).includes('session-040-live'), false);
  }

  fx.disposeAll();
  assert.equal(fx.listeners.has('session/disposed'), false, 'effect cleanup removes session/disposed listener');
  assert.equal(fx.listeners.has('workspace/session-unarchiving'), false, 'effect cleanup removes unarchive guard');
});

test('a locked cold log drains automatically via background retry once unlocked, without restarting DSH', async () => {
  const fx = await makeFixture();
  const dir = path.join(fx.runtimeSessionsRoot, '--D-work--', 'session-040-locked');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.alloc(640, 4));
  fx.control.records = [{ header: { id: 'session-040-locked', cwd: 'D:\\work', createdAt: 1730000000000 }, persisted: true, live: false }];
  fx.state.archivedSessionIds = ['session-040-locked'];

  let locked = true;
  const realRm = fs.rm;
  fs.rm = async (target, options) => {
    if (locked && String(target).endsWith('session-040-locked')) {
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    }
    return realRm(target, options);
  };
  try {
    const res = await callRoute(fx, '/session-manager/delete', 'POST', { ids: ['session-040-locked'] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.results, [{ id: 'session-040-locked', ok: true, pending: true }]);
    assert.equal((await fs.stat(dir)).isDirectory(), true, 'locked directory remains on disk while queued');
    assert.equal(fx.state.archivedSessionIds.includes('session-040-locked'), true, 'archive shield stays active while queued');
    assert.deepEqual(await fx.sessionQuery.listSessions(), [], 'queued cold session is hidden from native listing');

    // Once the transient lock clears, the scheduled retry (1.2s) removes the log and retires tombstone + shield.
    locked = false;
    await waitFor(async () => !(await fs.stat(dir).catch(() => undefined)), 3000);
    await waitFor(() => !fx.state.archivedSessionIds.includes('session-040-locked'));
    await waitFor(async () => (await readTombstones(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json'))).includes('session-040-locked') === false);
    const tombstoneRaw = await fs.readFile(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json'), 'utf8').catch(() => null);
    const parsed = tombstoneRaw ? JSON.parse(tombstoneRaw) : [];
    assert.equal((Array.isArray(parsed) ? parsed : parsed.ids ?? []).includes('session-040-locked'), false);
  } finally {
    fs.rm = realRm;
  }
  fx.disposeAll();
});

test('a locked resident log is removed automatically by drain as soon as session/disposed fires', async () => {
  const fx = await makeFixture();
  const dir = path.join(fx.runtimeSessionsRoot, '--D-work--', 'session-040-rlocked');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'session.v4.jsonl.zstd'), Buffer.alloc(500, 5));
  fx.control.records = [{ header: { id: 'session-040-rlocked', cwd: 'D:\\work', createdAt: 1730000000000 }, persisted: true, live: true }];
  fx.control.liveSessions.add('session-040-rlocked');
  fx.state.archivedSessionIds = ['session-040-rlocked'];

  let locked = true;
  const realRm = fs.rm;
  fs.rm = async (target, options) => {
    if (locked && String(target).endsWith('session-040-rlocked')) {
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    }
    return realRm(target, options);
  };
  try {
    const res = await callRoute(fx, '/session-manager/delete', 'POST', { ids: ['session-040-rlocked'] });
    assert.deepEqual(res.body.results, [{ id: 'session-040-rlocked', ok: true, pending: true }]);
    assert.equal((await fs.stat(dir)).isDirectory(), true, 'while resident, drain leaves the live log untouched');

    // File lock released, then Host disposes the resident session -> session/disposed drain finishes the job.
    locked = false;
    fx.control.liveSessions.delete('session-040-rlocked');
    await fx.listeners.get('session/disposed')({ id: 'session-040-rlocked' });
    await waitFor(async () => !(await fs.stat(dir).catch(() => undefined)));
    await waitFor(() => !fx.state.archivedSessionIds.includes('session-040-rlocked'));
  } finally {
    fs.rm = realRm;
  }
  fx.disposeAll();
});

test('orphan archive entries are only reconciled away when absent from sessionQuery corpus', async () => {
  const fx = await makeFixture();
  // session-corpus-only exists in persistence (e.g. SQLite backend / non-JSONL artifact) with no directory under runtimeSessionsRoot.
  fx.state.archivedSessionIds = ['session-corpus-only', 'session-real-ghost'];
  fx.control.records = [{ header: { id: 'session-corpus-only', cwd: null, createdAt: 1730000000000 }, persisted: true }];

  const res = await callRoute(fx, '/session-manager/list');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items.map((item) => item.id), ['session-corpus-only']);
  assert.equal(fx.state.archivedSessionIds.includes('session-corpus-only'), true);
  assert.equal(fx.state.archivedSessionIds.includes('session-real-ghost'), false, 'true orphan entry still reconciled away');
  fx.disposeAll();
});

test('workspaceRegistry in-memory archived/pinned getters are used when available', async () => {
  const fx = await makeFixture();
  fx.registry.archivedSessionIds = ['session-mem'];
  fx.registry.pinnedSessionIds = [];
  fx.state.archivedSessionIds = ['session-stale-from-domain'];
  fx.control.records = [
    { header: { id: 'session-mem', cwd: null, createdAt: 1730000000000 }, persisted: true },
    { header: { id: 'session-stale-from-domain', cwd: null, createdAt: 1730000000000 }, persisted: true },
  ];
  const res = await callRoute(fx, '/session-manager/list');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items.map((item) => item.id), ['session-mem']);
  fx.disposeAll();
});
