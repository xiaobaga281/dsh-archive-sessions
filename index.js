import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const zstdDecompressAsync = typeof zlib.zstdDecompress === 'function' ? promisify(zlib.zstdDecompress) : null;
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const MAX_PREVIEW_FILE_BYTES = 32 * 1024 * 1024;
const MAX_PREVIEW_CHARS = 360;

export const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const MAX_BODY_BYTES = 256 * 1024;

const internalUnarchives = new Map();

const knownDeletedIds = new Map();

function knownDeletedFor(file) {
  let ids = knownDeletedIds.get(file);
  if (ids === undefined) { ids = new Set(); knownDeletedIds.set(file, ids); }
  return ids;
}

function rememberDeletedIds(file, ids) {
  const known = knownDeletedFor(file);
  for (const id of ids) known.add(id);
}

async function tombstonesForVisibility(file) {
  try {
    const ids = await readTombstonesStrict(file);
    rememberDeletedIds(file, ids);
    return new Set(ids);
  } catch {
    return new Set(knownDeletedFor(file));
  }
}

function serializeWork(locks, file, operation) {
  const previous = locks.get(file) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(operation);
  const tail = run.catch(() => {});
  locks.set(file, tail);
  tail.then(() => { if (locks.get(file) === tail) locks.delete(file); });
  return run;
}

const deleteWorkLocks = new Map();
const serializeDeleteWork = (file, operation) => serializeWork(deleteWorkLocks, file, operation);

const removedPacers = new WeakMap();

function createRemovedPacer(ctx) {
  const queue = [];
  let timer = null;
  const emitOne = (id) => { try { ctx.emit?.('api-session/removed', id); } catch {} };
  const pump = () => {
    timer = null;
    if (queue.length === 0) return;
    for (const id of queue.splice(0, 8)) emitOne(id);
    if (queue.length > 0) {
      timer = setTimeout(pump, 50);
      timer.unref?.();
    }
  };
  return {
    emitBatch(ids, options = {}) {
      const list = Array.isArray(ids) ? ids : [];
      if (list.length === 0) return;
      const deferMs = typeof options.deferMs === 'number' && options.deferMs > 0 ? options.deferMs : 0;
      if (deferMs > 0 && list.length > 4) {
        queue.push(...list);
        if (!timer) {
          timer = setTimeout(pump, deferMs);
          timer.unref?.();
        }
        return;
      }
      for (let i = 0; i < list.length && i < 4; i++) emitOne(list[i]);
      if (list.length > 4) {
        queue.push(...list.slice(4));
        if (!timer) {
          timer = setTimeout(pump, 50);
          timer.unref?.();
        }
      }
    },
    dispose() {
      if (timer) clearTimeout(timer);
      timer = null;
      queue.length = 0;
    },
  };
}

function removedPacerFor(ctx) {
  let pacer = removedPacers.get(ctx);
  if (!pacer) { pacer = createRemovedPacer(ctx); removedPacers.set(ctx, pacer); }
  return pacer;
}

function beginInternalUnarchive(id) {
  internalUnarchives.set(id, (internalUnarchives.get(id) ?? 0) + 1);
}

function endInternalUnarchive(id) {
  const count = (internalUnarchives.get(id) ?? 0) - 1;
  if (count <= 0) internalUnarchives.delete(id);
  else internalUnarchives.set(id, count);
}

export function apply(ctx, config) {
  const settings = config ?? {};
  ctx.inject(['webServer', 'sessionQuery', 'workspaceRegistry', 'sessions'], (hctx) => {
    hctx.effect(() => {
      const query = hctx.sessionQuery;
      const originalListSessions = query?.listSessions;
      let filteredListSessions;
      if (typeof originalListSessions === 'function') {
        filteredListSessions = async function (signal) {
          const records = await originalListSessions.call(this, signal);
          const pending = await tombstonesForVisibility(tombstonePath(hctx, settings));
          return pending.size === 0 ? records : records.filter((record) => !pending.has(record?.header?.id));
        };
        filteredListSessions.unfiltered = originalListSessions;
        try { query.listSessions = filteredListSessions; } catch {}
      }
      const retryTimers = new Set();
      const scheduleDrainRetry = () => {
        for (const delay of [1200, 4000]) {
          const timer = setTimeout(() => {
            retryTimers.delete(timer);
            drainTombstones(hctx, settings).catch(() => {});
          }, delay);
          retryTimers.add(timer);
          timer.unref?.();
        }
      };
      const disposeRoutes = mountRoutes(hctx, settings, { onPendingDeletes: scheduleDrainRetry });
      drainTombstones(hctx, settings)
        .then(() => reconcileArchived(hctx, settings, true))
        .then((snapshot) => (snapshot ? warmArchiveTitles(hctx, settings, snapshot) : undefined))
        .catch(() => {});
      if (typeof hctx.on === 'function') {
        hctx.effect(() => hctx.on('workspace/session-unarchiving', async ({ sessionId }) => {
          if (internalUnarchives.has(sessionId)) return;
          const file = tombstonePath(hctx, settings);
          if (knownDeletedFor(file).has(sessionId)) throw fail('session-deleted');
          let pending;
          try {
            pending = await readTombstonesStrict(file);
            rememberDeletedIds(file, pending);
          } catch {
            pending = [...knownDeletedFor(file)];
            if (!pending.includes(sessionId)) throw fail('session-deleted');
          }
          if (pending.includes(sessionId)) throw fail('session-deleted');
        }), 'dsh-archive-sessions: deleted session unarchive guard');
        hctx.effect(() => hctx.on('session/disposed', () => {
          drainTombstones(hctx, settings).catch(() => {});
        }), 'dsh-archive-sessions: deleted session disposal drain');
      }
      return () => {
        const removedPacer = removedPacers.get(hctx);
        if (removedPacer) { removedPacer.dispose(); removedPacers.delete(hctx); }
        for (const timer of retryTimers) clearTimeout(timer);
        retryTimers.clear();
        disposeRoutes();
        if (filteredListSessions !== undefined && query.listSessions === filteredListSessions) {
          try { query.listSessions = originalListSessions; } catch {}
        }
        drainTombstones(hctx, settings).catch(() => {});
      };
    }, 'dsh-archive-sessions: http routes');
  });
}

const DELETE_MOTIONS = new Set(['stardust', 'shred', 'none']);

function deleteMotionPath(ctx, config) {
  return storagePath(ctx, config, 'delete-animation.json');
}

function storagePath(ctx, config, name) {
  return path.join(workspaceStorageRoot(ctx, config), 'session-manager', name);
}

async function writeAtomic(file, text, options) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await fs.writeFile(temp, text, options);
    await fs.rename(temp, file);
  } catch (error) {
    try { await fs.rm(temp, { force: true }); } catch {}
    throw error;
  }
}

async function readOptionalText(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function readDeleteMotion(file) {
  const text = await readOptionalText(file);
  if (text === undefined) return 'none';
  try {
    const saved = JSON.parse(text);
    return DELETE_MOTIONS.has(saved?.motion) ? saved.motion : 'none';
  } catch {
    return 'none';
  }
}

async function saveDeleteMotion(file, motion) {
  await writeAtomic(file, JSON.stringify({ motion }) + '\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
}

const INVALID_DELETE_MOTION = { status: 400, payload: { ok: false, error: 'invalid-delete-animation' } };

async function routeDeleteMotion(ctx, config, request) {
  const file = deleteMotionPath(ctx, config);
  if (request.method === 'GET') return { payload: { ok: true, motion: await readDeleteMotion(file) } };
  let body;
  try {
    body = await readJsonBody(request, 1024);
  } catch {
    return INVALID_DELETE_MOTION;
  }
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || !DELETE_MOTIONS.has(body.motion)) return INVALID_DELETE_MOTION;
  await saveDeleteMotion(file, body.motion);
  return { payload: { ok: true, motion: body.motion } };
}

const MAX_EXIT_GATE_MS = 8000;
const RELEASED_GATE_TTL_MS = 15000;

function validGateToken(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

function mountRoutes(ctx, config, options = {}) {
  const exitGates = new Map();
  const releasedGates = new Map();
  let disposed = false;

  function releaseExitGate(token) {
    if (disposed || !validGateToken(token)) return;
    const entry = exitGates.get(token);
    if (entry) {
      clearTimeout(entry.timer);
      exitGates.delete(token);
      entry.resolve();
      return;
    }
    if (!releasedGates.has(token)) {
      const timer = setTimeout(() => { releasedGates.delete(token); }, RELEASED_GATE_TTL_MS);
      timer.unref?.();
      releasedGates.set(token, timer);
    }
  }

  function createExitGate(token, waitMs) {
    if (disposed || !validGateToken(token)) return null;
    const bounded = Number.isFinite(waitMs) ? Math.max(0, Math.min(MAX_EXIT_GATE_MS, waitMs)) : 0;
    let waiting = false;
    let done = false;
    return {
      wait() {
        if (disposed || done) return Promise.resolve();
        const early = releasedGates.get(token);
        if (early !== undefined) {
          clearTimeout(early);
          releasedGates.delete(token);
          done = true;
          return Promise.resolve();
        }
        if (bounded <= 0) {
          done = true;
          return Promise.resolve();
        }
        waiting = true;
        return new Promise((resolve) => {
          const finish = () => {
            if (done) return;
            done = true;
            waiting = false;
            clearTimeout(timer);
            if (exitGates.get(token)?.resolve === finish) exitGates.delete(token);
            resolve();
          };
          const timer = setTimeout(finish, bounded);
          timer.unref?.();
          exitGates.set(token, { resolve: finish, timer });
        });
      },
      cancel() {
        if (done) return;
        done = true;
        const early = releasedGates.get(token);
        if (early !== undefined) {
          clearTimeout(early);
          releasedGates.delete(token);
        }
        if (waiting) {
          const entry = exitGates.get(token);
          if (entry) {
            clearTimeout(entry.timer);
            exitGates.delete(token);
            entry.resolve();
          }
        }
      },
    };
  }

  const endpoints = [
    { method: 'GET', path: '/session-manager/list', run: () => handleList(ctx, config) },
    { method: ['GET', 'POST'], path: '/session-manager/delete-animation', raw: (request) => routeDeleteMotion(ctx, config, request) },
    { method: 'POST', path: '/session-manager/preview', raw: (request) => routePreview(ctx, config, request) },
    { method: 'POST', path: '/session-manager/restore', run: (ids) => handleRestore(ctx, config, ids) },
    { method: 'POST', path: '/session-manager/delete', raw: async (request) => {
      const releaseToken = request.headers?.['x-session-manager-gate-release'];
      if (typeof releaseToken === 'string' && releaseToken.length > 0) {
        releaseExitGate(releaseToken);
        return { payload: { ok: true, released: true } };
      }
      const ids = await readIds(request);
      const gateToken = request.headers?.['x-session-manager-exit-gate'];
      const waitHeader = Number(request.headers?.['x-session-manager-exit-wait']);
      const exitGate = createExitGate(gateToken, waitHeader);
      try {
        const result = await handleDelete(ctx, config, ids, { exitGate });
        if (Array.isArray(result?.results) && result.results.some((entry) => entry?.pending)) options.onPendingDeletes?.();
        return { payload: result };
      } finally {
        exitGate?.cancel();
      }
    } },
  ];
  const disposers = endpoints.map(({ method, path: routePath, run, raw }) =>
    ctx.webServer.register({
      kind: 'exact',
      path: routePath,
      auth: 'required',
      handler: async (request, response, peer) => {
        if (peer?.principal?.kind !== 'owner') {
          sendJson(response, 403, { ok: false, error: 'forbidden' });
          return;
        }
        const allowed = Array.isArray(method) ? method : [method];
        if (!allowed.includes(request.method)) {
          sendJson(response, 405, { ok: false, error: 'method-not-allowed' }, { allow: allowed.join(', ') });
          return;
        }
        try {
          if (raw) {
            const { status = 200, payload } = await raw(request);
            sendJson(response, status, payload);
            return;
          }
          const ids = method === 'GET' ? [] : await readIds(request);
          sendJson(response, 200, await run(ids));
        } catch (error) {
          sendJson(response, 500, { ok: false, error: errorMessage(error) });
        }
      },
    }),
  );
  return () => {
    disposed = true;
    for (const entry of [...exitGates.values()]) {
      clearTimeout(entry.timer);
      entry.resolve();
    }
    exitGates.clear();
    for (const timer of releasedGates.values()) clearTimeout(timer);
    releasedGates.clear();
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}

async function allSessions(ctx, config) {
  const query = ctx.sessionQuery;
  const reader = query?.listSessions?.unfiltered ?? query?.listSessions;
  return reader.call(query);
}

async function handleList(ctx, config) {
  let snapshot;
  try { snapshot = await reconcileArchived(ctx, config, true); } catch {}
  const records = snapshot?.records ?? await allSessions(ctx, config);
  const archived = snapshot?.archived ?? (await readArchivedState(ctx, config)).archived;
  const pending = new Set(await readTombstones(tombstonePath(ctx, config)));
  const selected = records.filter((record) => archived.has(record.header.id));
  const wanted = new Set(selected.map((record) => record.header.id));
  let index = snapshot?.index;
  if (index === undefined) {
    index = wanted.size === 0 ? new Map() : await sessionDirectoryIndex(persistenceSessionsRoot(ctx, config), wanted);
  }
  const titles = await readTitles(ctx, selected.map((record) => record.header.id), index, titleCachePath(ctx, config));
  const items = [];
  for (const record of selected) {
    const id = record.header.id;
    const entry = index.get(id);
    if (entry === undefined && record.persisted !== true) continue;
    const bytes = entry?.bytes ?? 0;
    items.push({
      id,
      title: titles.get(id) ?? null,
      cwd: record.header.cwd ?? null,
      createdAt: record.header.createdAt ?? null,
      archived: true,
      pendingDelete: pending.has(id),
      bytes,
    });
  }
  return { ok: true, items };
}

// Same reversible path-segment encoding used by DSH JSONL persistence (~XXXX escapes).
export function encodeSegment(raw) {
  if (raw.length === 0) throw new Error('cannot encode an empty path segment');
  if (raw === '.') return '~002E';
  if (raw === '..') return '~002E~002E';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    const ch = String.fromCharCode(code);
    if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) out += ch;
    else out += `~${code.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return out;
}

export function decodeSegment(raw) {
  return raw.replace(/~([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export async function sessionDirectoryIndex(root, wanted) {
  const index = new Map();
  if (!(wanted instanceof Set) || wanted.size === 0) return index;
  const add = async (dir, id) => {
    if (index.has(id) || !wanted.has(id)) return;
    const measured = await measureDirectory(dir);
    if (measured !== undefined) index.set(id, { dir, bytes: measured.bytes, sig: measured.sig });
  };
  const projects = [];
  for (const entry of await listDirectory(root)) {
    if (!entry.isDirectory()) continue;
    if (SAFE_ID.test(entry.name)) {
      await add(path.join(root, entry.name), entry.name);
      continue;
    }
    projects.push(path.join(root, entry.name));
  }
  await Promise.all(projects.map(async (project) => {
    for (const child of await listDirectory(project)) {
      if (child.isDirectory()) await add(path.join(project, child.name), decodeSegment(child.name));
    }
  }));
  return index;
}

async function sessionDirectoryMap(root, wanted) {
  const map = new Map();
  if (wanted.size === 0) return map;
  const projects = [];
  for (const entry of await listDirectory(root)) {
    if (!entry.isDirectory()) continue;
    if (SAFE_ID.test(entry.name)) {
      if (wanted.has(entry.name) && !map.has(entry.name)) map.set(entry.name, path.join(root, entry.name));
      continue;
    }
    projects.push(path.join(root, entry.name));
  }
  let next = 0;
  const workers = Array.from({ length: Math.min(8, projects.length) }, async () => {
    while (next < projects.length) {
      const project = projects[next++];
      for (const child of await listDirectory(project)) {
        if (!child.isDirectory()) continue;
        const id = decodeSegment(child.name);
        if (wanted.has(id) && !map.has(id)) map.set(id, path.join(project, child.name));
      }
    }
  });
  await Promise.all(workers);
  return map;
}

async function measureDirectory(dir) {
  let bytes = 0;
  const parts = [];
  try {
    for (const file of await fs.readdir(dir, { withFileTypes: true })) {
      if (!file.isFile()) continue;
      const info = await fs.stat(path.join(dir, file.name));
      bytes += info.size;
      parts.push(`${file.name}:${info.size}:${info.mtimeMs}`);
    }
  } catch {
    return undefined;
  }
  parts.sort();
  return { bytes, sig: parts.join('|') };
}

async function listDirectory(dir) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function directoryBytes(dir) {
  let bytes = 0;
  try {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      try { bytes += (await fs.stat(path.join(dir, entry.name))).size; } catch {}
    }
  } catch {}
  return bytes;
}

function titleCachePath(ctx, config) {
  return storagePath(ctx, config, 'title-cache.json');
}

const titleCacheFiles = new Map();

async function loadTitleCache(file) {
  let cache = titleCacheFiles.get(file);
  if (cache !== undefined) return cache;
  cache = new Map();
  titleCacheFiles.set(file, cache);
  try {
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    if (saved?.version === 1 && saved.entries !== null && typeof saved.entries === 'object') {
      for (const [id, entry] of Object.entries(saved.entries)) {
        if (!SAFE_ID.test(id) || entry === null || typeof entry !== 'object' || typeof entry.sig !== 'string') continue;
        if (typeof entry.title === 'string' || entry.title === null) cache.set(id, { sig: entry.sig, title: entry.title });
      }
    }
  } catch {}
  return cache;
}

async function saveTitleCache(file, cache) {
  const entries = {};
  for (const [id, entry] of cache) entries[id] = entry;
  try { await writeAtomic(file, JSON.stringify({ version: 1, entries }) + '\n', { encoding: 'utf8', mode: 0o600 }); } catch {}
}

async function readTitles(ctx, ids, index, cacheFile) {
  const titles = new Map();
  if (ids.length === 0) return titles;
  const cache = await loadTitleCache(cacheFile);
  const missing = [];
  for (const id of ids) {
    const sig = index.get(id)?.sig;
    const hit = sig === undefined ? undefined : cache.get(id);
    if (hit !== undefined && hit.sig === sig) {
      if (typeof hit.title === 'string' && hit.title.length > 0) titles.set(id, hit.title);
      continue;
    }
    missing.push(id);
  }
  if (missing.length === 0) return titles;
  let results;
  try {
    results = await ctx.sessionQuery.readTitleSnapshots(missing);
  } catch {}
  if (!Array.isArray(results)) return titles;
  const missingSet = new Set(missing);
  let changed = false;
  for (const result of results) {
    const id = result?.sessionId;
    if (typeof id !== 'string' || !missingSet.has(id) || result.status !== 'fulfilled') continue;
    const text = result.value?.title?.title;
    const title = typeof text === 'string' && text.length > 0 ? text : null;
    if (title !== null) titles.set(id, title);
    const sig = index.get(id)?.sig;
    if (sig === undefined) continue;
    const previous = cache.get(id);
    if (previous === undefined || previous.sig !== sig || previous.title !== title) {
      cache.set(id, { sig, title });
      changed = true;
    }
  }
  if (changed) await saveTitleCache(cacheFile, cache);
  return titles;
}

async function warmArchiveTitles(ctx, config, snapshot) {
  const archived = snapshot?.archived;
  const index = snapshot?.index;
  if (!(archived instanceof Set) || archived.size === 0 || !(index instanceof Map) || index.size === 0) return;
  const ids = [...archived].filter((id) => index.has(id));
  if (ids.length === 0) return;
  await readTitles(ctx, ids, index, titleCachePath(ctx, config));
}

async function readArchivedState(ctx, config) {
  const archived = new Set();
  const pinned = new Set();
  const collect = (global) => {
    for (const id of global?.archivedSessionIds ?? []) if (typeof id === 'string') archived.add(id);
    for (const id of global?.pinnedSessionIds ?? []) if (typeof id === 'string') pinned.add(id);
  };
  try {
    const registry = ctx.workspaceRegistry;
    if (Array.isArray(registry?.archivedSessionIds) && Array.isArray(registry?.pinnedSessionIds)) {
      collect({ archivedSessionIds: registry.archivedSessionIds, pinnedSessionIds: registry.pinnedSessionIds });
      return { archived, pinned };
    }
  } catch {}
  try {
    const global = ctx.get?.('storageDomain')?.get?.('workspace')?.global?.get?.();
    if (global !== undefined && global !== null) {
      collect(global);
      return { archived, pinned };
    }
  } catch {}
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(workspaceStorageRoot(ctx, config), 'workspace.json'), 'utf8'));
    collect(parsed?.global);
  } catch {}
  return { archived, pinned };
}

async function handleDelete(ctx, config, ids, options = {}) {
  const tombstones = tombstonePath(ctx, config);
  return serializeDeleteWork(tombstones, () => performDelete(ctx, config, ids, options));
}

async function performDelete(ctx, config, ids, options = {}) {
  const exitGate = options?.exitGate ?? null;
  const sessionsRoot = persistenceSessionsRoot(ctx, config);
  const tombstones = tombstonePath(ctx, config);
  const { archived, pinned } = await readArchivedState(ctx, config);
  const input = Array.isArray(ids) ? ids : [];
  const slots = input.map((raw) => ({ id: typeof raw === 'string' ? raw : '', result: null }));
  const candidateIds = [];
  const candidateSet = new Set();
  for (const slot of slots) {
    if (!SAFE_ID.test(slot.id)) slot.result = { id: slot.id, ok: false, reason: 'invalid-session-id' };
    else if (sessionIsBusy(ctx, slot.id)) slot.result = { id: slot.id, ok: false, reason: 'session-running' };
    else if (!candidateSet.has(slot.id)) {
      candidateSet.add(slot.id);
      candidateIds.push(slot.id);
    }
  }
  const hasEarlyFailure = slots.some((slot) => slot.result !== null);

  let freedBytes = 0;
  const itemResults = new Map();
  const toRemove = [];
  const rollbackCreated = [];
  let stillQueued = new Set();
  let shouldGate = false;

  if (candidateIds.length > 0) {
    const wanted = new Set(candidateIds);
    const [dirMap, preAdd] = await Promise.all([
      sessionDirectoryMap(sessionsRoot, wanted),
      addTombstonesBatch(tombstones, candidateIds).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error }),
      ),
    ]);
    if (!preAdd.ok) {
      exitGate?.cancel();
      const reason = preAdd.error?.code === 'delete-state-unreadable' ? preAdd.error.code : 'delete-state-write-failed';
      for (const id of candidateIds) itemResults.set(id, { result: { id, ok: false, reason }, warnings: [] });
    } else {
      const addedSet = new Set(preAdd.value.added);
      const phase1Entries = [];
      let hasPhase1Failure = false;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(6, candidateIds.length) }, async () => {
        while (cursor < candidateIds.length) {
          const id = candidateIds[cursor++];
          const entryWarnings = [];
          try {
            if (sessionIsBusy(ctx, id)) {
              if (addedSet.has(id)) rollbackCreated.push(id);
              throw fail('session-running');
            }
            const resident = sessionAttached(ctx, id);
            let directory = dirMap.get(id);
            if (directory === undefined) directory = await findSessionDirectory(sessionsRoot, id);
            if ((resident || directory !== undefined) && !archived.has(id)) {
              try {
                await ctx.workspaceRegistry.archiveSession(id);
                archived.add(id);
              } catch (error) {
                if (addedSet.has(id)) rollbackCreated.push(id);
                if (isActiveSessionError(error)) throw fail('session-running');
                throw fail('delete-failed');
              }
            }
            if (directory !== undefined) {
              let bytes;
              try {
                bytes = await directoryBytes(directory);
                await removeDirectory(directory);
              } catch (error) {
                if (error?.code !== 'storage-busy') throw error;
                throw fail('delete-queued');
              }
              freedBytes += bytes;
            }
            await bestEffort(id, 'projection-cache', entryWarnings, () => fs.rm(projectionCachePath(ctx, config, id), { force: true }));
            phase1Entries.push({ id, resident, entryWarnings });
          } catch (error) {
            if (error?.code !== 'delete-queued') hasPhase1Failure = true;
            itemResults.set(id, { result: { id, ok: false, reason: error?.code ?? errorMessage(error) }, warnings: entryWarnings });
          }
        }
      });
      await Promise.all(workers);

      shouldGate = Boolean(exitGate) && candidateIds.length > 4 && !hasEarlyFailure && !hasPhase1Failure && phase1Entries.length > 0;
      if (shouldGate) await exitGate.wait();
      else exitGate?.cancel();

      if (phase1Entries.length > 0) {
        const membershipIndex = buildWorkspaceMembershipIndex(ctx);
        let phase2Cursor = 0;
        const phase2Workers = Array.from({ length: Math.min(6, phase1Entries.length) }, async () => {
          while (phase2Cursor < phase1Entries.length) {
            const { id, resident, entryWarnings } = phase1Entries[phase2Cursor++];
            let result = { id, ok: true };
            try {
              await Promise.all([
                pinned.has(id) ? bestEffort(id, 'unpin', entryWarnings, () => ctx.workspaceRegistry.unpinSession?.(id)) : Promise.resolve(),
                bestEffort(id, 'membership', entryWarnings, () => dropWorkspaceMembership(ctx, id, membershipIndex)),
              ]);
              if (resident) throw fail('delete-queued');
              if (entryWarnings.length === 0) {
                if (archived.has(id)) await bestEffort(id, 'archive-entry', entryWarnings, () => dropArchiveEntry(ctx, id));
                if (entryWarnings.length === 0) toRemove.push(id);
              }
            } catch (error) {
              result = { id, ok: false, reason: error?.code ?? errorMessage(error) };
            }
            itemResults.set(id, { result, warnings: entryWarnings });
          }
        });
        await Promise.all(phase2Workers);
      }
    }

    const removeIds = [...new Set([...toRemove, ...rollbackCreated])];
    if (removeIds.length > 0) await removeTombstones(tombstones, removeIds).catch(() => {});
    try { stillQueued = new Set(await readTombstones(tombstones)); } catch {}
    for (const id of rollbackCreated) {
      if (!stillQueued.has(id)) knownDeletedFor(tombstones).delete(id);
    }
  } else {
    exitGate?.cancel();
  }

  const orderedResults = [];
  const orderedWarnings = [];
  for (const slot of slots) {
    if (slot.result) { orderedResults.push(slot.result); continue; }
    const got = itemResults.get(slot.id) ?? { result: { id: slot.id, ok: false, reason: 'delete-failed' }, warnings: [] };
    orderedResults.push(got.result);
    orderedWarnings.push(...got.warnings);
  }
  const mapped = orderedResults.map((entry) => entry.reason === 'delete-queued' ? { id: entry.id, ok: true, pending: true } : entry);
  const emitList = [];
  for (const entry of mapped) {
    if (!entry.ok && !stillQueued.has(entry.id)) continue;
    emitList.push(entry.id);
  }
  removedPacerFor(ctx).emitBatch(emitList, { deferMs: emitList.length > 4 ? 220 : 0 });
  return {
    ok: mapped.every((entry) => entry.ok),
    freedBytes,
    warnings: orderedWarnings,
    results: mapped,
  };
}

function isActiveSessionError(error) {
  return error?.name === 'WorkspaceActiveSessionError'
    || error?.name === 'WorkspaceActiveSessionsError'
    || String(error?.code ?? '').includes('session-active')
    || Array.isArray(error?.activity);
}

function sessionIsBusy(ctx, id) {
  const agents = ctx.get?.('agents');
  const agent = agents?.get?.(id);
  if (agent !== undefined) {
    const status = agent?.status;
    if (typeof status === 'string' && status !== 'idle') return true;
  }
  const session = ctx.get?.('sessions')?.get?.(id);
  if (session !== undefined && typeof agents?.turnBoundaryOf === 'function') {
    try {
      const open = agents.turnBoundaryOf(session)?.openTurnStartSeq;
      if (open !== null && open !== undefined) return true;
    } catch {}
  }
  return false;
}

function workspaceTracksSession(workspace, id) {
  try {
    const raw = workspace?.record?.sessionIds;
    if (Array.isArray(raw)) return raw.includes(id);
    const ids = workspace?.sessionIds;
    if (Array.isArray(ids)) return ids.includes(id);
  } catch {}
  return true;
}

function buildWorkspaceMembershipIndex(ctx) {
  const registry = ctx.workspaceRegistry;
  if (!registry || typeof registry.list !== 'function') return null;
  let hasDetach = false;
  const bySession = new Map();
  const alwaysCheck = [];
  for (const workspace of registry.list()) {
    if (!workspace || typeof workspace.detachSession !== 'function') continue;
    hasDetach = true;
    let ids;
    try {
      const raw = workspace?.record?.sessionIds;
      ids = Array.isArray(raw) ? raw : (Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : null);
    } catch {
      ids = null;
    }
    if (ids === null) {
      alwaysCheck.push(workspace);
      continue;
    }
    for (const sessionId of ids) {
      let list = bySession.get(sessionId);
      if (!list) { list = []; bySession.set(sessionId, list); }
      if (list[list.length - 1] !== workspace) list.push(workspace);
    }
  }
  return hasDetach ? { bySession, alwaysCheck } : null;
}

async function dropWorkspaceMembership(ctx, id, membershipIndex) {
  let touched = 0;
  if (membershipIndex) {
    const matches = membershipIndex.bySession.get(id);
    if (matches) {
      for (const workspace of matches) {
        await workspace.detachSession(id);
        touched += 1;
      }
    }
    for (const workspace of membershipIndex.alwaysCheck) {
      await workspace.detachSession(id);
      touched += 1;
    }
    return touched;
  }
  if (membershipIndex === undefined) {
    const registry = ctx.workspaceRegistry;
    if (registry && typeof registry.list === 'function') {
      let hasDetach = false;
      for (const workspace of registry.list()) {
        if (!workspace || typeof workspace.detachSession !== 'function') continue;
        hasDetach = true;
        if (!workspaceTracksSession(workspace, id)) continue;
        await workspace.detachSession(id);
        touched += 1;
      }
      if (hasDetach) return touched;
    }
  }
  const domain = ctx.get?.('storageDomain')?.get?.('workspace');
  const table = domain?.table?.('workspaces');
  if (!table || typeof table.entries !== 'function' || typeof table.update !== 'function') return 0;
  for (const [key, record] of table.entries()) {
    if (record === null || typeof record !== 'object') continue;
    const sessionIds = record.sessionIds;
    if (!Array.isArray(sessionIds) || !sessionIds.includes(id)) continue;
    await table.update(key, (current) => {
      const ids = Array.isArray(current?.sessionIds) ? current.sessionIds : [];
      if (!ids.includes(id)) return current;
      return { ...current, sessionIds: ids.filter((entry) => entry !== id) };
    });
    touched += 1;
  }
  return touched;
}

export function sessionAttached(ctx, id) {
  try {
    return ctx.get?.('sessions')?.get?.(id) !== undefined;
  } catch {
    return false;
  }
}

export async function dropArchiveEntry(ctx, id) {
  beginInternalUnarchive(id);
  try {
    await ctx.workspaceRegistry.unarchiveSession(id);
  } finally {
    endInternalUnarchive(id);
  }
  return true;
}

function extractContentText(content) {
  if (typeof content === 'string') return { text: content, hasImage: false };
  if (!Array.isArray(content)) return { text: '', hasImage: false };
  const parts = [];
  let hasImage = false;
  for (const part of content) {
    if (part === null || typeof part !== 'object') continue;
    if (part.type === 'text' && typeof part.text === 'string' && part.text.trim().length > 0) {
      parts.push(part.text);
    } else if (part.type === 'image') {
      hasImage = true;
    }
  }
  return { text: parts.join('\n'), hasImage };
}

function trimPreviewText(text) {
  const normalized = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (normalized.length <= MAX_PREVIEW_CHARS) return normalized;
  return normalized.slice(0, MAX_PREVIEW_CHARS - 1).trimEnd() + '…';
}

export function parseSessionPreviewLines(lines) {
  let messageCount = 0;
  let firstUser = null;
  let firstUserSeq = -1;
  let lastMessage = null;
  let lastSeq = -1;
  for (const line of lines) {
    if (!line || (!line.includes('"user/message"') && !line.includes('"assistant/message"') && !line.includes('"role"'))) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry === null || typeof entry !== 'object') continue;
    let role = null;
    let content;
    if (entry.type === 'user/message') {
      const kind = entry.data?.source?.kind;
      if (kind !== undefined && kind !== 'user') continue;
      role = 'user';
      content = entry.data?.content;
    } else if (entry.type === 'assistant/message') {
      role = 'assistant';
      content = entry.data?.message?.content;
    } else if (entry.role === 'user' || entry.role === 'assistant') {
      role = entry.role;
      content = entry.content;
    } else if (entry.message?.role === 'user' || entry.message?.role === 'assistant') {
      role = entry.message.role;
      content = entry.message.content;
    }
    if (role === null) continue;
    const { text: rawText, hasImage } = extractContentText(content);
    const text = trimPreviewText(rawText);
    if (text.length === 0 && !hasImage) continue;
    const seq = messageCount++;
    const message = { role, text, hasImage };
    if (role === 'user' && firstUser === null) {
      firstUser = message;
      firstUserSeq = seq;
    }
    lastMessage = message;
    lastSeq = seq;
  }
  if (messageCount <= 1 || lastSeq === firstUserSeq) lastMessage = null;
  return { messageCount, firstUser, lastMessage };
}

async function decompressMultiFrameZstd(buf) {
  if (!zstdDecompressAsync || buf.length === 0) return '';
  const offsets = [];
  let cursor = 0;
  while ((cursor = buf.indexOf(ZSTD_MAGIC, cursor)) !== -1) {
    offsets.push(cursor);
    cursor += ZSTD_MAGIC.length;
  }
  if (offsets.length === 0) {
    try { return (await zstdDecompressAsync(buf)).toString('utf8'); } catch { return ''; }
  }
  const chunks = [];
  let startIdx = 0;
  while (startIdx < offsets.length) {
    const start = offsets[startIdx];
    let decompressed = null;
    let nextIdx = startIdx + 1;
    while (nextIdx <= offsets.length) {
      const end = nextIdx < offsets.length ? offsets[nextIdx] : buf.length;
      try {
        decompressed = await zstdDecompressAsync(buf.subarray(start, end));
        break;
      } catch {
        nextIdx += 1;
      }
    }
    if (decompressed !== null) chunks.push(decompressed.toString('utf8'));
    startIdx = decompressed !== null ? nextIdx : startIdx + 1;
  }
  return chunks.join('\n');
}

async function findSessionLogFile(dir) {
  const entries = (await listDirectory(dir)).filter((entry) => entry.isFile()).map((entry) => entry.name);
  if (entries.includes('session.v4.jsonl.zstd')) return path.join(dir, 'session.v4.jsonl.zstd');
  const zstd = entries.find((name) => name.endsWith('.jsonl.zstd'));
  if (zstd) return path.join(dir, zstd);
  const jsonl = entries.find((name) => name.endsWith('.jsonl'));
  if (jsonl) return path.join(dir, jsonl);
  if (entries.includes('session.log')) return path.join(dir, 'session.log');
  const log = entries.find((name) => name.endsWith('.log'));
  return log ? path.join(dir, log) : undefined;
}

export async function extractSessionPreview(filePath) {
  const empty = { messageCount: 0, firstUser: null, lastMessage: null };
  let info;
  try { info = await fs.stat(filePath); } catch { return empty; }
  if (!info.isFile() || info.size === 0 || info.size > MAX_PREVIEW_FILE_BYTES) return empty;
  let buf;
  try { buf = await fs.readFile(filePath); } catch { return empty; }
  const text = filePath.endsWith('.zstd')
    ? await decompressMultiFrameZstd(buf)
    : buf.toString('utf8');
  if (text.length === 0) return empty;
  return parseSessionPreviewLines(text.split(/\r?\n/));
}

async function routePreview(ctx, config, request) {
  let body;
  try { body = await readJsonBody(request, 1024); } catch {
    return { status: 400, payload: { ok: false, error: 'invalid-session-id' } };
  }
  if (!body || typeof body !== 'object' || typeof body.id !== 'string' || !SAFE_ID.test(body.id)) {
    return { status: 400, payload: { ok: false, error: 'invalid-session-id' } };
  }
  const file = tombstonePath(ctx, config);
  const pending = new Set(await readTombstones(file));
  if (pending.has(body.id) || knownDeletedFor(file).has(body.id)) {
    return { status: 404, payload: { ok: false, error: 'session-not-found' } };
  }
  const dir = await findSessionDirectory(persistenceSessionsRoot(ctx, config), body.id);
  const logFile = dir === undefined ? undefined : await findSessionLogFile(dir);
  if (logFile === undefined) {
    return { payload: { ok: true, id: body.id, messageCount: 0, firstUser: null, lastMessage: null } };
  }
  const preview = await extractSessionPreview(logFile);
  return { payload: { ok: true, id: body.id, ...preview } };
}

export async function handleRestore(ctx, config, ids) {
  const file = tombstonePath(ctx, config);
  return serializeDeleteWork(file, async () => {
    let pending;
    try {
      pending = new Set(await readTombstonesStrict(file));
      rememberDeletedIds(file, pending);
    } catch {
      pending = new Set(knownDeletedFor(file));
    }
    const input = Array.isArray(ids) ? ids : [];
    const results = new Array(input.length);
    const work = [];
    for (let i = 0; i < input.length; i += 1) {
      const id = typeof input[i] === 'string' ? input[i] : '';
      if (!SAFE_ID.test(id)) {
        results[i] = { id, ok: false, reason: 'invalid-session-id' };
        continue;
      }
      if (pending.has(id) || knownDeletedFor(file).has(id)) {
        results[i] = { id, ok: false, reason: 'session-deleted' };
        continue;
      }
      work.push({ index: i, id });
    }
    let next = 0;
    const workers = Array.from({ length: Math.min(6, work.length) }, async () => {
      while (next < work.length) {
        const { index, id } = work[next++];
        try {
          await ctx.workspaceRegistry.unarchiveSession(id);
          results[index] = { id, ok: true };
        } catch (error) {
          results[index] = { id, ok: false, reason: error?.code ?? errorMessage(error) };
        }
      }
    });
    await Promise.all(workers);
    return { ok: results.every((entry) => entry.ok), results };
  });
}

async function bestEffort(id, step, warnings, operation) {
  try {
    await operation();
  } catch (error) {
    warnings.push({ id, step, reason: errorMessage(error) });
  }
}

async function removeDirectory(directory) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await fs.rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
      const code = error?.code;
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'ENOTEMPTY') break;
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  const error = new Error(lastError?.message ?? 'storage-busy');
  error.code = 'storage-busy';
  throw error;
}

function tombstonePath(ctx, config) {
  return storagePath(ctx, config, 'pending-deletions.json');
}

async function readTombstonesStrict(file) {
  const text = await readOptionalText(file);
  if (text === undefined) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw fail('delete-state-unreadable');
  }
  if (!Array.isArray(parsed)) throw fail('delete-state-unreadable');
  return parsed.filter((id) => typeof id === 'string' && SAFE_ID.test(id));
}

export async function readTombstones(file) {
  try {
    return await readTombstonesStrict(file);
  } catch {
    return [];
  }
}

const tombstoneLocks = new Map();
const withTombstoneLock = (file, operation) => serializeWork(tombstoneLocks, file, operation);

async function persistTombstones(file, ids) {
  if (ids.length === 0) {
    await fs.rm(file, { force: true });
    return;
  }
  await writeAtomic(file, JSON.stringify(ids, null, 2), 'utf8');
}

export async function writeTombstones(file, ids) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && SAFE_ID.test(id)))];
  return withTombstoneLock(file, () => persistTombstones(file, unique));
}

export async function addTombstone(file, id) {
  return withTombstoneLock(file, async () => {
    const ids = await readTombstonesStrict(file);
    if (ids.includes(id)) {
      rememberDeletedIds(file, [id]);
      return false;
    }
    ids.push(id);
    await persistTombstones(file, ids);
    rememberDeletedIds(file, [id]);
    return true;
  });
}

async function addTombstonesBatch(file, ids) {
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && SAFE_ID.test(id)))];
  if (unique.length === 0) return { added: [] };
  return withTombstoneLock(file, async () => {
    const current = await readTombstonesStrict(file);
    const present = new Set(current);
    const added = [];
    for (const id of unique) {
      if (!present.has(id)) {
        present.add(id);
        current.push(id);
        added.push(id);
      }
    }
    if (added.length > 0) await persistTombstones(file, current);
    rememberDeletedIds(file, unique);
    return { added };
  });
}

export async function removeTombstones(file, ids) {
  const done = new Set(ids);
  return withTombstoneLock(file, async () => {
    const current = await readTombstonesStrict(file);
    const next = current.filter((id) => !done.has(id));
    if (next.length === current.length) return;
    await persistTombstones(file, next);
  });
}

async function drainTombstones(ctx, config) {
  const file = tombstonePath(ctx, config);
  return serializeDeleteWork(file, async () => {
    let ids;
    try {
      ids = await readTombstonesStrict(file);
    } catch {
      return;
    }
    rememberDeletedIds(file, ids);
    if (ids.length === 0) return;
    const sessionsRoot = persistenceSessionsRoot(ctx, config);
    const finished = [];
    for (const id of ids) {
      const warnings = [];
      if (sessionAttached(ctx, id)) continue;
      try {
        const directory = await findSessionDirectory(sessionsRoot, id);
        if (directory !== undefined) {
          await fs.rm(directory, { recursive: true, force: true });
        }
        await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
        await bestEffort(id, 'projection-cache', warnings, () => fs.rm(projectionCachePath(ctx, config, id), { force: true }));
        if (warnings.length === 0) {
          await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
          if (warnings.length === 0) {
            try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
          }
        }
      } catch {
        warnings.push({ id, step: 'log', reason: 'locked' });
      }
      if (warnings.length === 0) finished.push(id);
    }
    await removeTombstones(file, finished);
  });
}

async function reconcileArchived(ctx, config, collectSnapshot = false) {
  const file = tombstonePath(ctx, config);
  return serializeDeleteWork(file, async () => {
    const { archived } = await readArchivedState(ctx, config);
    if (archived.size === 0) {
      if (!collectSnapshot) return undefined;
      try {
        const records = await allSessions(ctx, config);
        return { records, archived, index: new Map() };
      } catch {
        return undefined;
      }
    }
    let pendingDeletes;
    try {
      pendingDeletes = new Set(await readTombstonesStrict(file));
      rememberDeletedIds(file, pendingDeletes);
    } catch {
      pendingDeletes = knownDeletedFor(file);
    }
    let records;
    try {
      records = await allSessions(ctx, config);
    } catch {
      return undefined;
    }
    const corpus = new Set(records.map((record) => record.header.id));
    const index = await sessionDirectoryIndex(persistenceSessionsRoot(ctx, config), archived);
    for (const id of archived) {
      if (pendingDeletes.has(id)) continue;
      const live = ctx.get?.('sessions')?.get?.(id) !== undefined
        || ctx.get?.('agents')?.get?.(id) !== undefined;
      if (live) continue;
      if (corpus.has(id)) continue;
      let residueClean = true;
      try { await dropWorkspaceMembership(ctx, id); } catch { residueClean = false; }
      try { await fs.rm(projectionCachePath(ctx, config, id), { force: true }); } catch { residueClean = false; }
      if (!residueClean) continue;
      try { await dropArchiveEntry(ctx, id); } catch { continue; }
      archived.delete(id);
      try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
    }
    return collectSnapshot ? { records, archived, index } : undefined;
  });
}

export async function handleEach(ids, operation) {
  const results = [];
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = typeof raw === 'string' ? raw : '';
    if (!SAFE_ID.test(id)) {
      results.push({ id, ok: false, reason: 'invalid-session-id' });
      continue;
    }
    try {
      await operation(id);
      results.push({ id, ok: true });
    } catch (error) {
      results.push({ id, ok: false, reason: error?.code ?? errorMessage(error) });
    }
  }
  return { results };
}

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

async function isDirectoryPath(candidate) {
  try {
    return (await fs.stat(candidate)).isDirectory();
  } catch {
    return false;
  }
}

async function findSessionDirectory(root, id) {
  const encoded = encodeSegment(id);
  const names = encoded === id ? [id] : [encoded, id];
  const directPaths = names.map((name) => path.join(root, name));
  const directHits = await Promise.all(directPaths.map(isDirectoryPath));
  const directIndex = directHits.indexOf(true);
  if (directIndex !== -1) return directPaths[directIndex];
  const candidates = [];
  for (const entry of await listDirectory(root)) {
    if (!entry.isDirectory()) continue;
    for (const name of names) candidates.push(path.join(root, entry.name, name));
  }
  for (let offset = 0; offset < candidates.length; offset += 64) {
    const hits = await Promise.all(candidates.slice(offset, offset + 64).map(async (candidate) => (await isDirectoryPath(candidate) ? candidate : null)));
    const found = hits.find((candidate) => candidate !== null);
    if (found) return found;
  }
  return undefined;
}

function configRoot(ctx, config, key, packageName, fallback) {
  if (typeof config[key] === 'string' && config[key].length > 0) return config[key];
  const fromRow = rowConfig(ctx, packageName).root;
  if (typeof fromRow === 'string' && fromRow.length > 0) return fromRow;
  return path.join(dshHome(), fallback);
}

function persistenceSessionsRoot(ctx, config) {
  if (typeof config.sessionsRoot !== 'string' || config.sessionsRoot.length === 0) {
    try {
      const runtimeRoot = ctx.get?.('sessionPersistence')?.root;
      if (typeof runtimeRoot === 'string' && runtimeRoot.length > 0) return runtimeRoot;
    } catch {}
  }
  return configRoot(ctx, config, 'sessionsRoot', 'dsh-session-persistence-jsonl', 'sessions');
}

function projectionCachePath(ctx, config, id) {
  return path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions', `${id}.json`);
}

function workspaceStorageRoot(ctx, config) {
  return configRoot(ctx, config, 'storageRoot', 'dsh-storage-json', 'storages');
}

function rowConfig(ctx, packageName) {
  try {
    const editor = ctx.get?.('configEditor');
    if (!editor) return {};
    let merged = {};
    for (const item of editor.configuration() ?? []) {
      const name = item?.entry?.name ?? item?.entry?.id ?? '';
      if (typeof name !== 'string' || !name.includes(packageName)) continue;
      merged = { ...merged, ...item.entry?.config, ...item.inherited, ...item.override };
    }
    return merged;
  } catch {
    return {};
  }
}

function dshHome() {
  const fromEnv = process.env.DSH_HOME;
  if (typeof fromEnv === 'string' && fromEnv.length > 0) return fromEnv;
  return path.join(os.homedir(), '.dsh');
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('request-body-too-large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return null;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function readIds(request) {
  const parsed = await readJsonBody(request);
  return Array.isArray(parsed?.ids) ? parsed.ids : [];
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(payload));
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}