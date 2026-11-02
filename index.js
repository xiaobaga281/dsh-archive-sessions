/**
 * dsh-session-manager Host half.
 *
 * Registers exact JSON routes on the host webServer that the plugin's Client
 * page fetches: the archived-session listing (title, size, workspace, flags),
 * restore, and permanent deletion.
 *
 * Delete is a capability the shipped harness deliberately leaves absent (see
 * @deepseek-ai/dsh-workspace "Removal never deletes data"). This half removes
 * the session's durable log directory under the persistence root, its
 * projection-cache checkpoint, and its Workspace membership entry.
 *
 * Two harness facts shape the flow:
 * - A Session opened in this process stays resident with no public unload API,
 *   so the archive entry is kept while it lives: that entry is what keeps the
 *   leftover out of the conversation list. The entry is dropped later by the
 *   startup drain, once the process that held the Session is gone.
 * - The Web UI groups sessions by Workspace record, which has no per-session
 *   removal API; membership is therefore edited through the live `workspace`
 *   domain the registry already has open (same durable write chain).
 */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Session ids are `session-<hex|uuid>`; block traversal outright. */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const MAX_BODY_BYTES = 256 * 1024;

export function apply(ctx, config) {
  const settings = config ?? {};
  ctx.inject(['webServer', 'sessionQuery', 'workspaceRegistry', 'sessions'], (hctx) => {
    hctx.effect(() => {
      const disposeRoutes = mountRoutes(hctx, settings);
      // A previous run may have queued deletions whose log files were still held
      // open by that process. Those handles are gone by now, so finish the job.
      drainTombstones(hctx, settings).catch(() => {});
      return () => {
        disposeRoutes();
        // Best-effort pass while this process is on its way out.
        drainTombstones(hctx, settings).catch(() => {});
      };
    }, 'dsh-session-manager: http routes');
  });
}

function mountRoutes(ctx, config) {
  const endpoints = [
    { method: 'GET', path: '/session-manager/list', run: () => handleList(ctx, config) },
    { method: 'POST', path: '/session-manager/restore', run: (ids) => handleBatch(ids, (id) => ctx.workspaceRegistry.unarchiveSession(id)) },
    { method: 'POST', path: '/session-manager/delete', run: (ids) => handleDelete(ctx, config, ids) },
  ];
  const disposers = endpoints.map(({ method, path: routePath, run }) =>
    ctx.webServer.register({
      kind: 'exact',
      path: routePath,
      handler: async (request, response) => {
        const rejection = requestRejection(ctx, request);
        if (rejection !== undefined) {
          sendJson(response, rejection, { ok: false, error: 'forbidden' });
          return;
        }
        if (request.method !== method) {
          sendJson(response, 405, { ok: false, error: 'method-not-allowed' });
          return;
        }
        try {
          const ids = method === 'GET' ? [] : await readIds(request);
          sendJson(response, 200, await run(ids));
        } catch (error) {
          sendJson(response, 200, { ok: false, error: errorMessage(error) });
        }
      },
    }),
  );
  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}

/** The host's own request gate, when the composition publishes one. */
function requestRejection(ctx, request) {
  try {
    const connection = ctx.get?.('connection');
    const rejection = connection?.requestRejection?.(request);
    return typeof rejection === 'number' ? rejection : undefined;
  } catch {
    return 403;
  }
}

async function handleList(ctx, config) {
  const records = await ctx.sessionQuery.listSessions();
  const { archived, pinned } = await readWorkspaceFlags(workspaceStorageRoot(ctx, config));
  const pending = new Set(await readTombstones(tombstonePath(ctx, config)));
  // One directory scan replaces a per-Session stat, and it also supplies the
  // size and last-write time the page shows.
  const index = await sessionDirectoryIndex(persistenceSessionsRoot(ctx, config));
  // The page manages archived records only. Filtering here (rather than in the
  // browser) means titles are folded for the handful of archived Sessions
  // instead of every Session in the corpus — each title read is a log body read.
  const selected = records.filter((record) => archived.has(record.header.id));
  const titles = await readTitles(ctx, selected.map((record) => record.header.id));
  const items = [];
  let totalBytes = 0;
  for (const record of selected) {
    const id = record.header.id;
    const entry = index.get(id);
    // A Session can stay resident in `ctx.sessions` after its durable log was
    // removed. Such a ghost has nothing this page could act on, so it is skipped.
    if (entry === undefined && record.persisted !== true) continue;
    const bytes = entry?.bytes ?? 0;
    totalBytes += bytes;
    items.push({
      id,
      title: titles.get(id) ?? null,
      cwd: record.header.cwd ?? null,
      createdAt: record.header.createdAt ?? null,
      updatedAt: entry?.mtime ?? null,
      parentSession: record.header.parentSession ?? null,
      live: record.live === true,
      persisted: record.persisted === true,
      archived: true,
      pinned: pinned.has(id),
      pendingDelete: pending.has(id),
      bytes,
    });
  }
  return { ok: true, items, totalBytes };
}

/**
 * Index every session-owned directory under the persistence root.
 *
 * Layouts handled: `<root>/<project-dir>/<session-id>/` (current) and a flat
 * `<root>/<session-id>/`. Values carry the directory path, its total file bytes,
 * and the newest write time.
 */
async function sessionDirectoryIndex(root) {
  const index = new Map();
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return index;
  }
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    // A flat layout puts session directories directly under the root.
    if (SAFE_ID.test(entry.name)) projects.push({ dir: root, base: root });
    else projects.push({ dir: path.join(root, entry.name), base: root });
  }
  for (const project of projects) {
    let children;
    try {
      children = await fs.readdir(project.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      if (!child.isDirectory() || !SAFE_ID.test(child.name)) continue;
      if (index.has(child.name)) continue;
      const dir = path.join(project.dir, child.name);
      let bytes = 0;
      let mtime = 0;
      try {
        for (const file of await fs.readdir(dir, { withFileTypes: true })) {
          if (!file.isFile()) continue;
          const info = await fs.stat(path.join(dir, file.name));
          bytes += info.size;
          if (info.mtimeMs > mtime) mtime = info.mtimeMs;
        }
      } catch {
        continue;
      }
      index.set(child.name, { dir, bytes, mtime });
    }
  }
  return index;
}

/** Total bytes of the files inside one session directory. */
async function directoryBytes(dir) {
  let bytes = 0;
  try {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      try {
        bytes += (await fs.stat(path.join(dir, entry.name))).size;
      } catch {}
    }
  } catch {}
  return bytes;
}

async function readTitles(ctx, ids) {
  const titles = new Map();
  if (ids.length === 0) return titles;
  try {
    for (const result of await ctx.sessionQuery.readTitleSnapshots(ids)) {
      const text = result?.status === 'fulfilled' ? result.value?.title?.title : undefined;
      if (typeof text === 'string' && text.length > 0) titles.set(result.sessionId, text);
    }
  } catch {}
  return titles;
}

async function readWorkspaceFlags(storageRoot) {
  const archived = new Set();
  const pinned = new Set();
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(storageRoot, 'workspace.json'), 'utf8'));
    for (const id of parsed?.global?.archivedSessionIds ?? []) if (typeof id === 'string') archived.add(id);
    for (const id of parsed?.global?.pinnedSessionIds ?? []) if (typeof id === 'string') pinned.add(id);
  } catch {}
  return { archived, pinned };
}

async function handleBatch(ids, operation) {
  return handleEach(ids, async (id) => {
    await operation(id);
  });
}

async function handleDelete(ctx, config, ids) {
  const sessionsRoot = persistenceSessionsRoot(ctx, config);
  const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
  const tombstones = tombstonePath(ctx, config);
  let freedBytes = 0;
  const result = await handleEach(ids, async (id) => {
    // Only a turn that is actually running blocks deletion. A Session that was
    // merely opened (and still resident in `ctx.sessions`) is idle: archiving it
    // already ended its work, so its log is safe to remove.
    const agent = ctx.get?.('agents')?.get?.(id);
    if (agent?.status === 'running') throw fail('session-running');
    // Keep the archive entry for the whole operation: it is what hides the
    // Session from the sidebar. Unarchiving first would surface the record again
    // in the conversation list whenever the log itself cannot be removed yet.
    // Archive again only to stop leftover activity; it tolerates an archived id.
    try { await ctx.workspaceRegistry.archiveSession(id, { stopActivity: true }); } catch {}
    const directory = await findSessionDirectory(sessionsRoot, id);
    if (directory === undefined) {
      // Nothing durable is left: either an earlier delete already removed the log
      // while this Session stayed resident, or the record never materialized.
      // The operation succeeds, but the archive entry STAYS: it is the only thing
      // that keeps a resident Session out of the conversation list. Clearing it
      // resurfaced the ghost until the user re-archived it by hand.
      try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
      return;
    }
    try {
      const bytes = await directoryBytes(directory);
      await removeDirectory(directory);
      freedBytes += bytes;
    } catch (error) {
      if (error?.code !== 'storage-busy') throw error;
      // Windows keeps a logged-in Session's write handle open until the process
      // that owns it exits. Queue the removal for the next start instead of
      // failing the request the user already confirmed — and leave the archive
      // entry in place so the record stays hidden until it is really gone.
      await addTombstone(tombstones, id);
      throw fail('delete-queued');
    }
    // The log is gone. Keep the archive entry while the Session may still be
    // resident in `ctx.sessions` (the harness has no API to unload one): the
    // archive set is the only thing hiding it from the conversation list.
    // The startup drain clears the bookkeeping once the process holding the
    // Session is gone, so the sets do not grow unbounded.
    try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
    await addTombstone(tombstones, id);
    // Drop the Workspace membership too. The sidebar groups by workspace record,
    // so a leftover `sessionIds` entry keeps listing a Session whose log no
    // longer exists — which read as "the delete restored my conversation".
    await dropWorkspaceMembership(ctx, id);
    // Projection checkpoints and stale cache rows are derived data: best effort.
    try { await fs.rm(path.join(projectionDir, `${id}.json`), { force: true }); } catch {}
  });
  return {
    ...result,
    freedBytes,
    results: result.results.map((entry) => entry.reason === 'delete-queued' ? { id: entry.id, ok: true, pending: true } : entry),
  };
}

/**
 * Remove one Session id from every Workspace's ordered membership.
 *
 * `WorkspaceRegistry` has no per-session removal API (session deletion is not a
 * capability it owns), so this updates the live `workspace` domain the registry
 * already has open: the write goes through the same durable chain and the
 * registry's cached view follows it.
 */
async function dropWorkspaceMembership(ctx, id) {
  try {
    const domain = ctx.get?.('storageDomain')?.get?.('workspace');
    const table = domain?.table?.('workspaces');
    if (!table || typeof table.entries !== 'function' || typeof table.update !== 'function') return;
    for (const [key, record] of table.entries()) {
      const sessionIds = Array.isArray(record?.sessionIds) ? record.sessionIds : [];
      if (!sessionIds.includes(id)) continue;
      await table.update(key, (current) => {
        const ids = Array.isArray(current?.sessionIds) ? current.sessionIds : [];
        if (!ids.includes(id)) return current;
        return { ...current, sessionIds: ids.filter((entry) => entry !== id) };
      });
    }
  } catch {}
}

/** Remove a directory tree, retrying briefly while a Windows write handle drains. */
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
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
  const error = new Error(lastError?.message ?? 'storage-busy');
  error.code = 'storage-busy';
  throw error;
}

/** Where deletions that could not run yet are remembered between processes. */
function tombstonePath(ctx, config) {
  return path.join(workspaceStorageRoot(ctx, config), 'session-manager', 'pending-deletions.json');
}

async function readTombstones(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && SAFE_ID.test(id)) : [];
  } catch {
    return [];
  }
}

async function writeTombstones(file, ids) {
  try {
    if (ids.length === 0) {
      await fs.rm(file, { force: true });
      return;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(ids, null, 2), 'utf8');
  } catch {}
}

async function addTombstone(file, id) {
  const ids = await readTombstones(file);
  if (!ids.includes(id)) ids.push(id);
  await writeTombstones(file, ids);
}

/**
 * Retry queued deletions. Runs at activation and on teardown, where the process
 * that held the log handle is gone (or going), so the files are removable.
 */
async function drainTombstones(ctx, config) {
  const file = tombstonePath(ctx, config);
  const ids = await readTombstones(file);
  if (ids.length === 0) return;
  const sessionsRoot = persistenceSessionsRoot(ctx, config);
  const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
  const remaining = [];
  for (const id of ids) {
    try {
      const directory = await findSessionDirectory(sessionsRoot, id);
      if (directory !== undefined) {
        await fs.rm(directory, { recursive: true, force: true });
      }
      // Only after the log is really gone: drop the bookkeeping that hid it.
      // Clearing the archive entry would resurface a still-resident Session in
      // the conversation list, so it is removed only when nothing holds it.
      const resident = ctx.get?.('agents')?.get?.(id) !== undefined
        || ctx.get?.('sessions')?.get?.(id) !== undefined;
      if (!resident) {
        try { await ctx.workspaceRegistry.unarchiveSession(id); } catch {}
        try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
      }
      await dropWorkspaceMembership(ctx, id);
      try { await fs.rm(path.join(projectionDir, `${id}.json`), { force: true }); } catch {}
    } catch {
      // Still locked: keep it archived so the record never resurfaces in the
      // conversation list while it is waiting for a later drain.
      try { await ctx.workspaceRegistry.archiveSession(id, { stopActivity: true }); } catch {}
      remaining.push(id);
    }
  }
  await writeTombstones(file, remaining);
}

async function handleEach(ids, operation) {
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
  return { ok: results.every((result) => result.ok), results };
}

function fail(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

/** Locate the session-owned directory: <root>/<project-dir>/<id>. */
async function findSessionDirectory(root, id) {
  const candidates = [path.join(root, id)];
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    entries = [];
  }
  for (const entry of entries) {
    if (entry.isDirectory()) candidates.push(path.join(root, entry.name, id));
  }
  for (const candidate of candidates) {
    try {
      if ((await fs.stat(candidate)).isDirectory()) return candidate;
    } catch {}
  }
  return undefined;
}

function persistenceSessionsRoot(ctx, config) {
  if (typeof config.sessionsRoot === 'string' && config.sessionsRoot.length > 0) return config.sessionsRoot;
  const fromRow = rowConfig(ctx, 'dsh-session-persistence-jsonl').root;
  if (typeof fromRow === 'string' && fromRow.length > 0) return fromRow;
  return path.join(dshHome(), 'sessions');
}

function workspaceStorageRoot(ctx, config) {
  if (typeof config.storageRoot === 'string' && config.storageRoot.length > 0) return config.storageRoot;
  const fromRow = rowConfig(ctx, 'dsh-storage-json').root;
  if (typeof fromRow === 'string' && fromRow.length > 0) return fromRow;
  return path.join(dshHome(), 'storages');
}

/** Resolved config of the named package's Loader row, if the editor is mounted. */
function rowConfig(ctx, packageName) {
  try {
    const editor = ctx.get?.('configEditor');
    if (!editor) return {};
    let merged = {};
    for (const item of editor.configuration() ?? []) {
      const name = item?.entry?.name ?? item?.entry?.id ?? '';
      if (typeof name === 'string' && name.includes(packageName)) {
        merged = { ...item.inherited, ...item.override, ...merged };
      }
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

async function readIds(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('request-body-too-large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return [];
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return Array.isArray(parsed?.ids) ? parsed.ids : [];
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
