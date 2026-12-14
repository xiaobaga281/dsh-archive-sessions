import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';

import { apply } from '../index.js';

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
  const routes = new Map();
  const calls = { unarchive: [], unpin: [] };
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
        if (control.listError !== undefined) throw control.listError;
        return control.records;
      },
      readTitleSnapshots: async () => control.titles,
    },
    workspaceRegistry: {
      unarchiveSession: async (id) => {
        calls.unarchive.push(id);
        state.archivedSessionIds = state.archivedSessionIds.filter((entry) => entry !== id);
      },
      unpinSession: async (id) => {
        calls.unpin.push(id);
        state.pinnedSessionIds = state.pinnedSessionIds.filter((entry) => entry !== id);
      },
    },
    inject(_names, callback) { callback(ctx); },
    effect(callback) { return callback(); },
  };

  apply(ctx, { sessionsRoot, storageRoot });
  await startupRead;
  await new Promise((resolve) => setImmediate(resolve));
  return { routes, state, control, calls, sessionsRoot, storageRoot };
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

test('registered routes declare required authentication', async () => {
  const { routes } = await fixture();
  assert.deepEqual([...routes.keys()].sort(), [
    '/session-manager/delete',
    '/session-manager/list',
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
  fx.state.pinnedSessionIds = ['session-a'];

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
    updatedAt: response.body.items[0].updatedAt,
    parentSession: null,
    live: false,
    persisted: true,
    archived: true,
    pinned: true,
    pendingDelete: false,
    bytes: 7,
  }]);
  assert.equal(typeof response.body.items[0].updatedAt, 'number');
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


