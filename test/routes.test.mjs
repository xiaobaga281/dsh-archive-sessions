import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';

import { apply, addTombstone, readTombstones, removeTombstones, writeTombstones } from '../index.js';

const scratch = [];

after(async () => {
  for (const root of scratch) await fs.rm(root, { recursive: true, force: true });
});

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-archive-routes-'));
  scratch.push(root);
  const sessionsRoot = path.join(root, 'sessions');
  const storageRoot = path.join(root, 'storages');
  await fs.mkdir(sessionsRoot, { recursive: true });
  await fs.mkdir(storageRoot, { recursive: true });

  const state = {
    archivedSessionIds: [],
    pinnedSessionIds: [],
  };
  const control = {
    records: [],
    titles: [],
    listError: undefined,
    liveSessions: new Set(),
    liveAgents: new Set(),
    workspaces: new Map(),
  };
  const workspaceTable = {
    entries: () => control.workspaces.entries(),
    update: async (key, updater) => {
      const current = control.workspaces.get(key);
      const next = updater(current);
      control.workspaces.set(key, next);
      return next;
    },
  };
  // Public Workspace entities: detachSession writes the durable table and the
  // entity's own cached record together, which is what the registry.list()
  // baseline reads. Keep a stale-table mirror to prove direct table edits are
  // not what membership removal uses.
  const workspaceEntities = [];
  const registry = {
    archiveSession: async (id) => {
      calls.archive.push(id);
      if (!state.archivedSessionIds.includes(id)) state.archivedSessionIds = [...state.archivedSessionIds, id];
    },
    unarchiveSession: async (id) => {
      calls.unarchive.push(id);
      state.archivedSessionIds = state.archivedSessionIds.filter((entry) => entry !== id);
    },
    unpinSession: async (id) => {
      calls.unpin.push(id);
      state.pinnedSessionIds = state.pinnedSessionIds.filter((entry) => entry !== id);
    },
    // Lazily build public Workspace entities for whatever the test seeds.
    list: () => {
      for (const [workspaceId, record] of control.workspaces.entries()) {
        if (workspaceEntities.some((entity) => entity.id === workspaceId)) continue;
        // The entity's own cache is what registry.list() returns and what a
        // reconnect baseline projects. A direct table edit below would NOT
        // update it, reproducing the stale-cache resurrection bug.
        let cached = [...record.sessionIds];
        workspaceEntities.push({
          id: workspaceId,
          get sessionIds() { return [...cached]; },
          async detachSession(id) {
            calls.detach.push([workspaceId, id]);
            const next = await workspaceTable.update(workspaceId, (current) => current.sessionIds.includes(id)
              ? { ...current, sessionIds: current.sessionIds.filter((entry) => entry !== id) }
              : current);
            cached = [...next.sessionIds];
          },
        });
      }
      return workspaceEntities;
    },
  };
  const routes = new Map();
  const calls = { archive: [], unarchive: [], unpin: [], detach: [], emitted: [], listSessions: 0, titleReads: 0, titleArgs: [] };
  const listeners = new Map();
  const cleanups = [];
  // The activation sweep starts asynchronously. Wait until its first state
  // read has finished before a test seeds archived ids, otherwise that sweep
  // could see the seeded id with no log yet and legitimately reconcile it.
  let resolveStartupRead;
  const startupRead = new Promise((resolve) => { resolveStartupRead = resolve; });
  let stateReads = 0;
  const ctx = {
    // DSH 0.3's host connection service has no requestRejection method. The
    // route must rely on the admitted Peer instead of calling that old API.
    get(name) {
      if (name === 'storageDomain') {
        return {
          get: (domain) => (domain === 'workspace' ? {
            global: {
              get: () => {
                stateReads += 1;
                if (stateReads === 1) resolveStartupRead();
                return state;
              },
            },
            table: (name) => (name === 'workspaces' ? workspaceTable : undefined),
          } : undefined),
        };
      }
      if (name === 'connection') return { admit() { return { rejection: 401 }; } };
      if (name === 'sessions') {
        return { get: (id) => (control.liveSessions.has(id) ? { id } : undefined) };
      }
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
    sessionQuery: {
      listSessions: async () => {
        calls.listSessions += 1;
        if (control.listError !== undefined) throw control.listError;
        return control.records;
      },
      readTitleSnapshots: async (ids) => {
        calls.titleReads += 1;
        calls.titleArgs.push(ids);
        return control.titles;
      },
    },
    workspaceRegistry: registry,
    on(event, listener) {
      listeners.set(event, listener);
      return () => listeners.delete(event);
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

  // The unarchive guard must behave like the real registry: a rejecting
  // workspace/session-unarchiving listener keeps the archive entry in place.
  registry.unarchiveSession = async (id) => {
    const listener = listeners.get('workspace/session-unarchiving');
    if (listener) await listener({ sessionId: id });
    calls.unarchive.push(id);
    state.archivedSessionIds = state.archivedSessionIds.filter((entry) => entry !== id);
  };

  apply(ctx, { sessionsRoot, storageRoot });
  await startupRead;
  await new Promise((resolve) => setImmediate(resolve));
  return { routes, state, control, calls, listeners, cleanups, workspaceEntities, registry, ctx, sessionsRoot, storageRoot, sessionQuery: ctx.sessionQuery };
}

/** Call one registered node:http handler and capture its complete response. */
async function invoke(route, peer, method = 'GET', body) {
  assert.ok(route, 'route must be registered');
  const request = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  request.method = method;
  request.headers = { host: '127.0.0.1:60086' };
  const response = {
    statusCode: undefined,
    headers: undefined,
    body: '',
    writeHead(statusCode, headers) {
      this.statusCode = statusCode;
      this.headers = headers;
    },
    end(chunk = '') { this.body += String(chunk); },
  };
  await route.handler(request, response, peer);
  return { status: response.statusCode, headers: response.headers, body: JSON.parse(response.body) };
}

const owner = { principal: { kind: 'owner' } };

async function waitFor(check, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out waiting for cleanup');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test('registered routes declare required authentication', async () => {
  const { routes } = await fixture();
  assert.deepEqual([...routes.keys()].sort(), [
    '/session-manager/delete',
    '/session-manager/delete-animation',
    '/session-manager/list',
    '/session-manager/preview',
    '/session-manager/restore',
  ]);
  for (const route of routes.values()) {
    assert.equal(route.kind, 'exact');
    assert.equal(route.auth, 'required');
  }
});

test('the list route serves an owner Peer under the current WebServer contract', async () => {
  const fx = await fixture();
  const sessionDir = path.join(fx.sessionsRoot, '--D-work--', 'session-a');
  await fs.mkdir(sessionDir, { recursive: true });
  await fs.writeFile(path.join(sessionDir, 'session.log'), Buffer.alloc(7, 0x61));
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.titles = [{
    sessionId: 'session-a',
    status: 'fulfilled',
    value: { title: { title: '归档会话' } },
  }];
  fx.state.archivedSessionIds = ['session-a'];

  const response = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.body.ok, true);
  // The payload carries per-row sizes only; the page derives its visible total
  // from the rows it actually renders (a search can hide rows).
  assert.equal('totalBytes' in response.body, false);
  assert.deepEqual(response.body.items, [{
    id: 'session-a',
    title: '归档会话',
    cwd: 'D:\\work',
    createdAt: 1730000000000,
    archived: true,
    pendingDelete: false,
    bytes: 7,
  }]);
});

test('archived titles are cached by session file revision until the log changes', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.titles = [{ sessionId: 'session-a', status: 'fulfilled', value: { title: { title: 'First title' } } }];

  const first = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(first.status, 200);
  assert.equal(first.body.items[0].title, 'First title');
  assert.equal(fx.calls.titleReads, 1);
  assert.deepEqual(fx.calls.titleArgs[0], ['session-a']);
  const cacheFile = path.join(fx.storageRoot, 'session-manager', 'title-cache.json');
  assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).entries['session-a'].title, 'First title');

  // Same files, different service answer: the cached title is reused without a
  // whole-log title fold on every open.
  fx.control.titles = [{ sessionId: 'session-a', status: 'fulfilled', value: { title: { title: 'Second title' } } }];
  const second = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(second.body.items[0].title, 'First title');
  assert.equal(fx.calls.titleReads, 1, 'a cached title must not trigger another log body read');

  // Touching the log changes the directory revision signature and folds again.
  const later = new Date(Date.now() + 5000);
  await fs.utimes(path.join(directory, 'session.log'), later, later);
  const third = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(third.body.items[0].title, 'Second title');
  assert.equal(fx.calls.titleReads, 2);
  assert.deepEqual(fx.calls.titleArgs[1], ['session-a']);
  assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).entries['session-a'].title, 'Second title');
});

test('one list request lists the corpus once and reuses that snapshot for the sweep and the payload', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.state.archivedSessionIds = ['session-a'];
  const before = fx.calls.listSessions;
  const response = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(response.status, 200);
  assert.equal(response.body.items.length, 1);
  assert.equal(fx.calls.listSessions - before, 1, 'reconcile and the page payload share one corpus listing');
});

test('list, restore and delete refuse a missing or non-owner Peer', async () => {
  const fx = await fixture();
  fx.state.archivedSessionIds = ['session-a'];
  for (const route of fx.routes.values()) {
    for (const peer of [undefined, { principal: { kind: 'api' } }]) {
      const response = await invoke(route, peer);
      assert.equal(response.status, 403, route.path);
      assert.deepEqual(response.body, { ok: false, error: 'forbidden' });
    }
  }
  assert.deepEqual(fx.state.archivedSessionIds, ['session-a']);
  assert.deepEqual(fx.calls.unarchive, []);
});

test('the list route maps an unexpected failure to HTTP 500', async () => {
  const fx = await fixture();
  fx.control.listError = new Error('query unavailable');
  const response = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { ok: false, error: 'query unavailable' });
});

test('the list route keeps its method guard', async () => {
  const fx = await fixture();
  const response = await invoke(fx.routes.get('/session-manager/list'), owner, 'POST');
  assert.equal(response.status, 405);
  assert.equal(response.headers.allow, 'GET');
  assert.deepEqual(response.body, { ok: false, error: 'method-not-allowed' });
});

function archivedRecord(id = 'session-a') {
  return {
    header: { id, cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: true,
  };
}

async function seedLog(fx, id = 'session-a') {
  const directory = path.join(fx.sessionsRoot, '--D-work--', id);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, 'session.log'), Buffer.alloc(7, 0x61));
  return directory;
}

test('deleting a resident archived session keeps it hidden through the next list refresh', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.control.liveSessions.add('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  fx.state.pinnedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });

  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true, pending: true }]);
  assert.equal(deleted.body.freedBytes, 7);
  await assert.rejects(fs.stat(directory), { code: 'ENOENT' });
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'the archive entry hides the live Session');
  assert.equal(fx.state.pinnedSessionIds.includes('session-a'), false);
  assert.deepEqual(fx.control.workspaces.get('workspace-a').sessionIds, ['session-b']);
  assert.deepEqual(fx.calls.detach, [['workspace-a', 'session-a']], 'membership goes through the public Workspace.detachSession, not a raw table edit');
  assert.deepEqual(fx.workspaceEntities.find((w) => w.id === 'workspace-a').sessionIds, ['session-b'], 'the registry entity cache no longer accounts the deleted id, so a reconnect baseline cannot return it');

  // The page refreshes immediately after a delete. Reconciliation must not
  // unarchive the still-live ghost: losing the archive entry plus workspace
  // membership is what moves it to the sidebar's Ungrouped group.
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'refresh must keep the live session archived');
  assert.deepEqual(fx.calls.unarchive, []);
  assert.equal(listed.body.items.length, 1);
  assert.equal(listed.body.items[0].pendingDelete, true);
});

test('deleting an unarchived resident session archives it as a shield, then frees its log', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: true,
  }];
  fx.control.liveSessions.add('session-a');
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });

  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true, pending: true }], 'the row is confirmed and queued like any resident delete');
  assert.equal(deleted.body.freedBytes, 7, 'the log is removed immediately');
  assert.deepEqual(fx.calls.archive, ['session-a'], 'the live row is archived before its log disappears');
  await assert.rejects(fs.stat(directory), { code: 'ENOENT' });
  assert.ok(fx.state.archivedSessionIds.includes('session-a'));
  assert.deepEqual(fx.control.workspaces.get('workspace-a').sessionIds, ['session-b']);

  // The refresh after the delete must not expose the ghost under Ungrouped.
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'the shield survives the refresh');
  assert.equal(listed.body.items.length, 1);
  assert.equal(listed.body.items[0].pendingDelete, true);
});

test('a cold unarchived session is shielded while its log is removed, then left unarchived and unqueued', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });

  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  assert.deepEqual(fx.calls.archive, ['session-a'], 'the cold row is archived as a shield before the destructive step');
  assert.deepEqual(fx.calls.unarchive, ['session-a'], 'a fully verified delete clears that shield again');
  assert.deepEqual(fx.state.archivedSessionIds, [], 'a cold deleted id leaves no archive entry behind');
  await assert.rejects(fs.stat(directory), { code: 'ENOENT' });
  assert.deepEqual(fx.control.workspaces.get('workspace-a').sessionIds, ['session-b']);
  assert.deepEqual(fx.calls.detach, [['workspace-a', 'session-a']], 'cold delete also detaches through the public Workspace entity');
  assert.deepEqual(fx.workspaceEntities.find((w) => w.id === 'workspace-a').sessionIds, ['session-b']);
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await assert.rejects(fs.stat(tombstones), { code: 'ENOENT' }, 'a verified cold delete removes its write-ahead tombstone');
});

test('a cold archived session is fully removed from the Host list immediately', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });

  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  await assert.rejects(fs.stat(directory), { code: 'ENOENT' });
  assert.deepEqual(fx.state.archivedSessionIds, []);
  assert.deepEqual(fx.control.workspaces.get('workspace-a').sessionIds, ['session-b']);
  fx.control.records = [];
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.items, []);
  assert.deepEqual(fx.calls.unarchive, ['session-a']);
});
test('a queued session whose log is still present stays archived during reconciliation', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.state.archivedSessionIds = ['session-a'];
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await fs.mkdir(path.dirname(tombstones), { recursive: true });
  await fs.writeFile(tombstones, JSON.stringify(['session-a']), 'utf8');

  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'));
  assert.deepEqual(fx.calls.unarchive, []);
  assert.equal(listed.body.items[0].pendingDelete, true);
});

test('a deleted resident session cannot be unarchived through the native path or restored by this page', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.control.liveSessions.add('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });

  assert.equal(typeof fx.listeners.get('workspace/session-unarchiving'), 'function', 'the guard is registered for native unarchive');
  await assert.rejects(
    fx.registry.unarchiveSession('session-a'),
    (error) => error.code === 'session-deleted',
    'the native unarchive path is refused while the tombstone exists',
  );
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'the deleted resident session stays hidden in the Sidebar');

  const restored = await invoke(fx.routes.get('/session-manager/restore'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body.results, [{ id: 'session-a', ok: false, reason: 'session-deleted' }]);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'restore refuses a deleted session');
});

test('explicit restore still returns a real archived session to the Sidebar', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.state.archivedSessionIds = ['session-a'];
  const restored = await invoke(fx.routes.get('/session-manager/restore'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body.results, [{ id: 'session-a', ok: true }]);
  assert.deepEqual(fx.state.archivedSessionIds, []);
  assert.deepEqual(fx.calls.unarchive, ['session-a']);
});

test('plugin teardown drain leaves a still-resident deleted session queued and hidden', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.control.liveSessions.add('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  assert.deepEqual(JSON.parse(await fs.readFile(tombstones, 'utf8')), ['session-a']);

  // Simulate plugin unload: its effect disposer calls drainTombstones while
  // the deleted Session is still resident in the Host process.
  for (const cleanup of fx.cleanups) await cleanup();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(JSON.parse(await fs.readFile(tombstones, 'utf8')), ['session-a'], 'the id remains queued for the next start');
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'the archive shield is not dropped during teardown');
  assert.deepEqual(fx.calls.unarchive, [], 'no unarchive happens while the deleted Session is still resident');
});

test('internal cleanup unarchive is allowed through the guard', async () => {
  const fx = await fixture();
  fx.control.liveSessions.delete('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await fs.mkdir(path.dirname(tombstones), { recursive: true });
  await fs.writeFile(tombstones, JSON.stringify(['session-a']), 'utf8');
  // A cold tombstoned id is exactly what startup drain clears: it calls
  // dropArchiveEntry, which must bypass its own native-unarchive guard.
  fx.control.records = [archivedRecord()];
  fx.control.records[0].live = false;
  fx.control.liveSessions.delete('session-a');
  const { dropArchiveEntry } = await import('../index.js');
  assert.equal(await dropArchiveEntry(fx.ctx, 'session-a'), true);
  assert.deepEqual(fx.state.archivedSessionIds, []);
});

test('archive residue with no live session and no log is still reconciled', async () => {
  const fx = await fixture();
  fx.state.archivedSessionIds = ['session-a'];
  fx.state.pinnedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });

  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.deepEqual(fx.state.archivedSessionIds, []);
  assert.deepEqual(fx.state.pinnedSessionIds, []);
  assert.deepEqual(fx.calls.unarchive, ['session-a']);
  assert.deepEqual(fx.control.workspaces.get('workspace-a').sessionIds, ['session-b']);
  assert.deepEqual(listed.body.items, []);
});
test('native corpus listing hides tombstoned sessions in every sidebar mode until cleanup finishes', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord(), {
    header: { id: 'session-b', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.liveSessions.add('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });

  // The native Sidebar, its archived filter, search, and reconnects all read
  // the public corpus listing. A deleted resident id must be absent there even
  // though it is still in the live store and its archive shield remains.
  const visible = await fx.sessionQuery.listSessions();
  assert.deepEqual(visible.map((record) => record.header.id), ['session-b'], 'the native corpus no longer lists the deleted resident id');
  // The plugin page uses the unfiltered reader, so its pending row and cleanup
  // still see the residue until the process that holds the Session exits.
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.body.items.length, 1);
  assert.equal(listed.body.items[0].pendingDelete, true);

  // Once the resident object is gone, the startup drain finishes cleanup and
  // the tombstone (plus filter) is removed. A real archived session remains.
  fx.control.liveSessions.delete('session-a');
  fx.control.liveAgents.delete('session-a');
  fx.state.archivedSessionIds = ['session-a', 'session-b'];
  for (const cleanup of fx.cleanups) await cleanup();
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await waitFor(async () => (await readTombstones(tombstones)).length === 0);
  // In the real host the removed log is no longer listed; mirror that here so
  // the assertion is about the remaining archived session, not stale fixtures.
  fx.control.records = [fx.control.records[1]];
  const visibleAfter = await fx.sessionQuery.listSessions();
  assert.deepEqual(visibleAfter.map((record) => record.header.id), ['session-b'], 'the other archived session is untouched');
  assert.deepEqual(fx.state.archivedSessionIds, ['session-b']);
  await assert.rejects(fs.stat(tombstones), { code: 'ENOENT' });
});

test('plugin unload restores the original corpus listing method', async () => {
  const fx = await fixture();
  const wrapped = fx.sessionQuery.listSessions;
  assert.equal(typeof wrapped.unfiltered, 'function');
  for (const cleanup of fx.cleanups) await cleanup();
  assert.equal(fx.sessionQuery.listSessions, wrapped.unfiltered, 'the original public method is restored on unload');
});

test('concurrent tombstone updates never lose a deleted id', async () => {
  const fx = await fixture();
  const file = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await Promise.all([
    addTombstone(file, 'session-a'),
    addTombstone(file, 'session-b'),
    addTombstone(file, 'session-c'),
  ]);
  assert.deepEqual((await readTombstones(file)).sort(), ['session-a', 'session-b', 'session-c']);
  await removeTombstones(file, ['session-b']);
  assert.deepEqual((await readTombstones(file)).sort(), ['session-a', 'session-c']);
  await writeTombstones(file, ['session-a', 'session-c', 'session-a']);
  assert.deepEqual(await readTombstones(file), ['session-a', 'session-c']);
});

test('a queue write failure aborts the delete before any destructive step', async () => {
  const fx = await fixture();
  const directory = await seedLog(fx);
  fx.state.archivedSessionIds = ['session-a'];
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await fs.mkdir(tombstones, { recursive: true });
  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: false, reason: 'delete-state-write-failed' }]);
  assert.equal((await fs.stat(directory)).isDirectory(), true, 'the log survives a failed queue write');
  assert.deepEqual(fx.calls.archive, [], 'no archive shield was written before the queue failure');
  assert.deepEqual(fx.state.archivedSessionIds, ['session-a']);
});

test('a cold log held by storage keeps its archive shield and a retryable tombstone', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  // Simulate Windows holding the log open for the whole retry window.
  const rm = fs.rm;
  let busy = true;
  fs.rm = async (target, options) => {
    if (busy && String(target).endsWith('session-a')) {
      throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    }
    return rm(target, options);
  };
  let deleted;
  try {
    deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  } finally {
    fs.rm = rm;
  }
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true, pending: true }]);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'a busy cold row is archived so it cannot be listed while pending');
  assert.equal(fx.control.workspaces.get('workspace-a').sessionIds.includes('session-a'), true, 'membership is untouched before a verified delete');
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  assert.deepEqual(await readTombstones(tombstones), ['session-a']);
  const visible = await fx.sessionQuery.listSessions();
  assert.deepEqual(visible, [], 'even a busy cold row is hidden from the native corpus while queued');
});

test('a cleanup warning keeps the tombstone so startup retries and the deleted id stays hidden', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.state.archivedSessionIds = ['session-a'];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  const originalList = fx.registry.list;
  fx.registry.list = () => [{
    id: 'workspace-a',
    get sessionIds() { return [...fx.control.workspaces.get('workspace-a').sessionIds]; },
    async detachSession() { throw Object.assign(new Error('membership write failed'), { code: 'EIO' }); },
  }];
  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  assert.equal(deleted.body.warnings[0].step, 'membership');
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  assert.deepEqual(await readTombstones(tombstones), ['session-a'], 'a warned delete stays queued for retry');
  assert.ok(fx.state.archivedSessionIds.includes('session-a'), 'the archive entry is kept when cleanup was incomplete');
  const visible = await fx.sessionQuery.listSessions();
  assert.deepEqual(visible, [], 'the tombstoned id is hidden from the native list');
  // A later startup drain finishes the membership cleanup. The queued id must
  // stay hidden until that retry has actually succeeded.
  fx.registry.list = originalList;
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.equal(listed.status, 200);
  assert.ok(fx.state.archivedSessionIds.includes('session-a'));
  assert.deepEqual(await readTombstones(tombstones), ['session-a']);
  fx.control.liveSessions.delete('session-a');
  for (const cleanup of fx.cleanups) await cleanup();
  await waitFor(async () => (await readTombstones(tombstones)).length === 0);
  assert.deepEqual(await readTombstones(tombstones), []);
  assert.deepEqual(fx.state.archivedSessionIds, []);
});

test('a verified cold delete clears its tombstone and shield so only explicit restore can bring a real archive back', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.control.workspaces.set('workspace-a', { sessionIds: ['session-a', 'session-b'] });
  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  assert.deepEqual(deleted.body.warnings, []);
  const tombstones = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  assert.deepEqual(await readTombstones(tombstones), [], 'the completed delete is no longer pending');
  assert.deepEqual(fx.state.archivedSessionIds, []);
  // The deleted record is gone from the corpus; there is nothing to unarchive
  // and no membership left to restore, so an explicit restore of the deleted id
  // cannot bring a row back.
  fx.control.records = [];
  const listed = await invoke(fx.routes.get('/session-manager/list'), owner);
  assert.deepEqual(listed.body.items, []);
  assert.deepEqual(fx.workspaceEntities.find((w) => w.id === 'workspace-a').sessionIds, ['session-b']);
  assert.deepEqual(await fx.sessionQuery.listSessions(), []);
});
test('a confirmed delete broadcasts api-session/removed so other open clients drop the row at once', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.control.liveSessions.add('session-a');
  fx.state.archivedSessionIds = ['session-a'];
  await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.deepEqual(fx.calls.emitted, [['api-session/removed', 'session-a']], 'the forwarded event is the same one DSH emits on native Session disposal');

  // A failed delete (nothing was queued or removed) must not make other
  // windows hide a session that is still alive.
  const fx2 = await fixture();
  const failed = await invoke(fx2.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['../not-a-session'] });
  assert.equal(failed.status, 200);
  assert.equal(failed.body.ok, false);
  assert.deepEqual(fx2.calls.emitted, [], 'a request that removed nothing sends no removal event');
});

test('a busy session is refused without hiding it from other clients', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.liveAgents.add('session-a');
  // The fixture reports idle; make the agent report running through a tiny
  // override so the pre-write refusal path is exercised.
  const originalGet = fx.ctx.get;
  fx.ctx.get = (name) => name === 'agents'
    ? { get: (id) => (id === 'session-a' ? { status: 'running' } : undefined), turnBoundaryOf: () => undefined }
    : originalGet.call(fx.ctx, name);
  const refused = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  fx.ctx.get = originalGet;
  assert.deepEqual(refused.body.results, [{ id: 'session-a', ok: false, reason: 'session-running' }]);
  assert.deepEqual(fx.calls.emitted, [], 'refused sessions get no removal event');
  assert.deepEqual(await readTombstones(path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json')), []);
});
test('a restore racing a delete waits for it, then refuses the deleted id', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [{
    header: { id: 'session-a', cwd: 'D:\\work', createdAt: 1730000000000 },
    persisted: true,
    live: false,
  }];
  fx.state.archivedSessionIds = ['session-a'];
  const rm = fs.rm;
  let entered = false;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  fs.rm = async (target, options) => {
    if (String(target).endsWith('session-a')) {
      entered = true;
      await gate;
    }
    return rm(target, options);
  };
  let deleting;
  let restoring;
  try {
    deleting = invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
    await waitFor(() => entered);
    let restoreSettled = false;
    restoring = invoke(fx.routes.get('/session-manager/restore'), owner, 'POST', { ids: ['session-a'] });
    restoring.then(() => { restoreSettled = true; });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(restoreSettled, false, 'restore is serialized behind the in-flight delete');
    release();
  } finally {
    fs.rm = rm;
  }
  const [deleted, restored] = await Promise.all([deleting, restoring]);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  assert.deepEqual(restored.body.results, [{ id: 'session-a', ok: false, reason: 'session-deleted' }]);
  assert.deepEqual(fx.state.archivedSessionIds, [], 'the deleted id was never re-archived or exposed');
});

test('an unreadable tombstone queue fails closed: known deleted ids stay hidden and unrestorable', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.control.records = [archivedRecord()];
  fx.state.archivedSessionIds = ['session-a'];
  const file = path.join(fx.storageRoot, 'session-manager', 'pending-deletions.json');
  await addTombstone(file, 'session-a');
  // First listing through the native wrapper remembers the deleted id.
  assert.deepEqual(await fx.sessionQuery.listSessions(), []);
  await fs.writeFile(file, 'not json', 'utf8');
  // Even if the queue file is damaged, the native corpus keeps hiding the id
  // this process already saw tombstoned instead of treating it as absent state.
  assert.deepEqual(await fx.sessionQuery.listSessions(), []);
  const restored = await invoke(fx.routes.get('/session-manager/restore'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body.results, [{ id: 'session-a', ok: false, reason: 'session-deleted' }]);
  assert.deepEqual(fx.state.archivedSessionIds, ['session-a']);
});

test('the animation preference is owner-only, validated, and persisted independently of sessions', async () => {
  const fx = await fixture();
  const route = fx.routes.get('/session-manager/delete-animation');
  const file = path.join(fx.storageRoot, 'session-manager', 'delete-animation.json');
  assert.deepEqual((await invoke(route, owner)).body, { ok: true, motion: 'none' });
  await assert.rejects(fs.stat(file), { code: 'ENOENT' });
  assert.equal((await invoke(route, { principal: { kind: 'api' } }, 'POST', { motion: 'shred' })).status, 403);
  assert.equal((await invoke(route, owner, 'PUT', { motion: 'shred' })).status, 405);
  for (const body of [{ motion: 'wrong' }, { motion: 'shred', ids: ['session-a'] }, null, ['shred'], { motion: 'x'.repeat(1100) }]) {
    assert.equal((await invoke(route, owner, 'POST', body)).status, 400);
  }
  assert.deepEqual((await invoke(route, owner, 'POST', { motion: 'shred' })).body, { ok: true, motion: 'shred' });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { motion: 'shred' });
  assert.deepEqual((await invoke(route, owner)).body, { ok: true, motion: 'shred' });
  assert.deepEqual((await invoke(route, owner, 'POST', { motion: 'none' })).body, { ok: true, motion: 'none' });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { motion: 'none' });
  assert.deepEqual((await invoke(route, owner)).body, { ok: true, motion: 'none' });
  assert.equal((await invoke(route, owner, 'POST', { motion: 'stardust' })).status, 200);
  assert.deepEqual((await invoke(route, owner)).body, { ok: true, motion: 'stardust' });
  await fs.writeFile(file, '[broken preference');
  assert.deepEqual((await invoke(route, owner)).body, { ok: true, motion: 'none' });
  assert.deepEqual(fx.calls.detach, []);
  assert.deepEqual(fx.calls.unarchive, []);
});

test('deleting a session skips detachSession writes on workspaces that do not contain it', async () => {
  const fx = await fixture();
  await seedLog(fx);
  fx.state.archivedSessionIds = ['session-a'];
  for (let i = 0; i < 12; i += 1) {
    fx.control.workspaces.set(`workspace-${i}`, { sessionIds: [`other-${i}`] });
  }
  fx.control.workspaces.set('workspace-owner', { sessionIds: ['session-a', 'session-b'] });
  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: ['session-a'] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: 'session-a', ok: true }]);
  assert.deepEqual(fx.calls.detach, [['workspace-owner', 'session-a']], 'only the owning workspace runs a detach write');
  assert.deepEqual(fx.control.workspaces.get('workspace-owner').sessionIds, ['session-b']);
});

test('a session log inside the last of many workspace folders is found and removed', async () => {
  const fx = await fixture();
  const wanted = 'session-deep';
  const target = path.join(fx.sessionsRoot, '--proj-39--', wanted);
  for (let i = 0; i < 40; i += 1) {
    const dir = path.join(fx.sessionsRoot, `--proj-${i}--`);
    await fs.mkdir(dir, { recursive: true });
    if (i !== 39) await fs.mkdir(path.join(dir, `other-${i}`));
  }
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(path.join(target, 'session.log'), Buffer.alloc(11, 0x62));
  fx.control.records = [{ header: { id: wanted, cwd: 'D:\\work', createdAt: 1730000000000 }, persisted: true, live: false }];
  fx.state.archivedSessionIds = [wanted];
  const deleted = await invoke(fx.routes.get('/session-manager/delete'), owner, 'POST', { ids: [wanted] });
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.results, [{ id: wanted, ok: true }]);
  assert.equal(deleted.body.freedBytes, 11);
  await assert.rejects(fs.stat(target), { code: 'ENOENT' });
});

