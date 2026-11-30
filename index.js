/**
 * dsh-archive-sessions Host half.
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
 * Three harness facts shape the flow:
 * - A Session opened in this process stays resident with no public unload API,
 *   so the archive entry is kept while it lives: that entry is what keeps the
 *   leftover out of the conversation list. The entry is dropped later by the
 *   startup drain, once the process that held the Session is gone.
 * - The Web UI groups sessions by Workspace record, which has no per-session
 *   removal API; membership is therefore edited through the live `workspace`
 *   domain the registry already has open (same durable file).
 * - `connection` is the only authenticator these routes have, so its absence
 *   fails closed rather than opening a data-destroying endpoint.
 */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Session ids are `session-<hex|uuid>`; block traversal outright. */
export const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const MAX_BODY_BYTES = 256 * 1024;

export function apply(ctx, config) {
  const settings = config ?? {};
  ctx.inject(['webServer', 'sessionQuery', 'workspaceRegistry', 'sessions'], (hctx) => {
    hctx.effect(() => {
      const disposeRoutes = mountRoutes(hctx, settings);
      // A previous run may have queued deletions whose log files were still held
      // open by that process. Those handles are gone by now, so finish the job —
      // then drop the archive entries that no longer have a Session behind them.
      drainTombstones(hctx, settings)
        .then(() => reconcileArchived(hctx, settings))
        .catch(() => {});
      return () => {
        disposeRoutes();
        // Best-effort pass while this process is on its way out.
        drainTombstones(hctx, settings).catch(() => {});
      };
    }, 'dsh-archive-sessions: http routes');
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
          sendJson(response, 405, { ok: false, error: 'method-not-allowed' }, { allow: method });
          return;
        }
        try {
          const ids = method === 'GET' ? [] : await readIds(request);
          sendJson(response, 200, await run(ids));
        } catch (error) {
          // An unexpected failure is not a per-id outcome: answering 200 would
          // let a client read a failed call as a completed one with no results.
          sendJson(response, 500, { ok: false, error: errorMessage(error) });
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

/**
 * The host's own request gate.
 *
 * `ctx.connection.requestRejection` applies Connection's Host/Origin checks and
 * browser authentication. A composition that mounts no Connection service has
 * no way to authenticate the call, and these routes destroy durable data, so a
 * missing gate is a rejection: an absent service must never read as "allowed".
 */
function requestRejection(ctx, request) {
  let connection;
  try {
    connection = ctx.get?.('connection');
  } catch {
    return 403;
  }
  if (connection === undefined || typeof connection?.requestRejection !== 'function') return 403;
  try {
    const rejection = connection.requestRejection(request);
    return typeof rejection === 'number' ? rejection : undefined;
  } catch {
    return 403;
  }
}

async function handleList(ctx, config) {
  // Sweep archive entries whose Session is gone before listing. A delete removes
  // its own entry (dropArchiveEntry), but residue from an interrupted queue, a
  // log removed by something else, or an older build is otherwise invisible here
  // and stays clickable in the sidebar's archived group. The corpus is the
  // authority, so a failed listing leaves the set alone.
  try { await reconcileArchived(ctx, config); } catch {}
  const records = await ctx.sessionQuery.listSessions();
  const { archived, pinned } = await readArchivedState(ctx, config);
  const pending = new Set(await readTombstones(tombstonePath(ctx, config)));
  // The page manages archived records only. Filtering here (rather than in the
  // browser) means titles are folded for the handful of archived Sessions
  // instead of every Session in the corpus — each title read is a log body read.
  const selected = records.filter((record) => archived.has(record.header.id));
  // One directory scan, narrowed to the archived ids, replaces a per-Session
  // stat and also supplies the size and last-write time the page shows.
  const index = await sessionDirectoryIndex(
    persistenceSessionsRoot(ctx, config),
    new Set(selected.map((record) => record.header.id)),
  );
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
 * Index session-owned directories under the persistence root, for `wanted` ids
 * only.
 *
 * Layouts handled: `<root>/<project-dir>/<session-id>/` (current) and a flat
 * `<root>/<session-id>/`. Restricting the walk to the ids the caller will render
 * keeps a page open at O(archived) instead of O(every Session in the corpus):
 * the shipped store grows without bound, and every candidate would otherwise be
 * a directory read plus one stat per file.
 */
export async function sessionDirectoryIndex(root, wanted) {
  const index = new Map();
  if (!(wanted instanceof Set) || wanted.size === 0) return index;
  const add = async (dir, id) => {
    if (index.has(id) || !wanted.has(id)) return;
    const measured = await measureDirectory(dir);
    if (measured !== undefined) index.set(id, { dir, ...measured });
  };
  const projects = [];
  for (const entry of await listDirectory(root)) {
    if (!entry.isDirectory()) continue;
    // A session directory sitting directly under the root means the flat layout.
    if (SAFE_ID.test(entry.name)) {
      await add(path.join(root, entry.name), entry.name);
      continue;
    }
    projects.push(path.join(root, entry.name));
  }
  for (const project of projects) {
    for (const child of await listDirectory(project)) {
      if (child.isDirectory()) await add(path.join(project, child.name), child.name);
    }
  }
  return index;
}

/** Total file bytes and newest write time of one session directory. */
async function measureDirectory(dir) {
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
    return undefined;
  }
  return { bytes, mtime };
}

async function listDirectory(dir) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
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

/**
 * The archived and pinned id sets.
 *
 * The live `workspace` domain is authoritative: the registry writes through it,
 * so it is never behind an in-flight mutation the way the JSON file can be. The
 * file read stays as the fallback for a composition where the domain is not
 * open to this plugin.
 */
async function readArchivedState(ctx, config) {
  const archived = new Set();
  const pinned = new Set();
  const collect = (global) => {
    for (const id of global?.archivedSessionIds ?? []) if (typeof id === 'string') archived.add(id);
    for (const id of global?.pinnedSessionIds ?? []) if (typeof id === 'string') pinned.add(id);
    return true;
  };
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

async function handleBatch(ids, operation) {
  const { results } = await handleEach(ids, operation);
  return { ok: results.every((result) => result.ok), results };
}

async function handleDelete(ctx, config, ids) {
  const sessionsRoot = persistenceSessionsRoot(ctx, config);
  const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
  const tombstones = tombstonePath(ctx, config);
  // Read once per request: the guard below must not re-read the corpus per id.
  const { archived, pinned } = await readArchivedState(ctx, config);
  let freedBytes = 0;
  const warnings = [];
  const { results } = await handleEach(ids, async (id) => {
    // This page is the archived-record manager. An unarchived Session is not
    // this endpoint's to destroy, even when the id is otherwise well formed:
    // deleting one would erase a conversation the user still has in the list.
    if (!archived.has(id)) throw fail('not-archived');
    if (sessionIsBusy(ctx, id)) throw fail('session-running');
    // A Session this process still holds in memory cannot be fully removed here:
    // the harness keeps the live object and renders its list row from memory, and
    // it exposes no public unload API (only the AgentHandle's owner can dispose
    // it). Deleting the log alone is still worth doing — the bytes go now — but
    // the archive entry has to stay, or the empty ghost falls back into the
    // conversation list, which is the "deleted conversation came back" report.
    // The final bookkeeping (entry, membership) is queued for the next start,
    // where no Session holds the id.
    if (sessionAttached(ctx, id)) {
      const directory = await findSessionDirectory(sessionsRoot, id);
      if (directory !== undefined) {
        try {
          freedBytes += await directoryBytes(directory);
          await removeDirectory(directory);
        } catch (error) {
          if (error?.code !== 'storage-busy') throw error;
          // Still held: leave everything intact (entry included) and retry at start.
          await addTombstone(tombstones, id);
          throw fail('delete-queued');
        }
      }
      if (pinned.has(id)) await bestEffort(id, 'unpin', warnings, () => ctx.workspaceRegistry.unpinSession?.(id));
      await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
      await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
      await addTombstone(tombstones, id);
      throw fail('delete-queued');
    }
    const directory = await findSessionDirectory(sessionsRoot, id);
    if (directory === undefined) {
      // Nothing durable is left: either an earlier delete already removed the log
      // while this Session stayed resident, or the record never materialized.
      // The operation succeeds; the leftover bookkeeping is dropped here too, or
      // the row would sit in the archived group forever with nothing behind it.
      if (pinned.has(id)) await bestEffort(id, 'unpin', warnings, () => ctx.workspaceRegistry.unpinSession?.(id));
      await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
      return;
    }
    let bytes;
    try {
      bytes = await directoryBytes(directory);
      await removeDirectory(directory);
    } catch (error) {
      if (error?.code !== 'storage-busy') throw error;
      // Windows keeps a logged-in Session's write handle open until the process
      // that owns it exits. Queue the removal for the next start instead of
      // failing the request the user already confirmed — and leave the archive
      // entry in place so the record stays hidden until it is really gone.
      await addTombstone(tombstones, id);
      throw fail('delete-queued');
    }
    freedBytes += bytes;
    if (pinned.has(id)) await bestEffort(id, 'unpin', warnings, () => ctx.workspaceRegistry.unpinSession?.(id));
    await addTombstone(tombstones, id);
    // Drop the Workspace membership too. The sidebar groups by workspace record,
    // so a leftover `sessionIds` entry keeps listing a Session whose log no
    // longer exists — which read as "the delete restored my conversation".
    await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
    // Then the archive entry itself. It is a listing source of its own (the
    // archived group and "unarchive" both read it), so a leftover entry keeps a
    // data-less row alive after the log is gone. Membership is dropped first, so
    // the ghost cannot fall back into the conversation list on the way out.
    await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
    // Projection checkpoints are derived data: a failure must not fail the delete.
    await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
  });
  // Queued deletions are outcomes the user asked for, not failures; remap them
  // before the aggregate verdict, or a fully queued batch reports ok: false.
  const mapped = results.map((entry) => entry.reason === 'delete-queued' ? { id: entry.id, ok: true, pending: true } : entry);
  return {
    ok: mapped.every((entry) => entry.ok),
    freedBytes,
    warnings,
    results: mapped,
  };
}

/**
 * Whether a Session still has work that owns its log.
 *
 * Two records are consulted, because neither is sufficient alone: the live
 * Agent's `status` (the driver reports `idle` between turns), and the recorded
 * turn boundary, which also covers a turn parked on an approval or a question.
 * Only a resident Session is asked — an on-disk-only log cannot have work in
 * flight, so a log left open by a crash stays deletable.
 */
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

/**
 * Remove one Session id from every Workspace's ordered membership.
 *
 * `WorkspaceRegistry` has no per-session removal API (session deletion is not a
 * capability it owns), so this updates the live `workspace` domain the registry
 * already has open: the write goes through the same durable chain and the
 * registry's cached view follows it. The shape is checked before writing, so a
 * future domain revision fails here instead of corrupting a record.
 */
async function dropWorkspaceMembership(ctx, id) {
  const domain = ctx.get?.('storageDomain')?.get?.('workspace');
  const table = domain?.table?.('workspaces');
  if (!table || typeof table.entries !== 'function' || typeof table.update !== 'function') return 0;
  let touched = 0;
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

/**
 * Whether this process still holds the Session in its live store.
 *
 * Such a Session cannot be deleted for real: the log is removable, but the
 * harness keeps the live object (and its list row) and has no public unload API,
 * so the only honest outcome is to queue the work for the next start.
 */
export function sessionAttached(ctx, id) {
  try {
    return ctx.get?.('sessions')?.get?.(id) !== undefined;
  } catch {
    return false;
  }
}

/**
 * Drop the archive entry that keeps a deleted Session in the archived group.
 *
 * The archive set is a listing source in its own right: an id in it shows up
 * under "show archived" and answers "unarchive", even with no log behind it.
 * Once the log is gone and the Workspace membership is dropped, that entry is
 * the last thing keeping a data-less row alive, so a delete removes it — always.
 *
 * An earlier build skipped this while the Session was still resident in the
 * process, reasoning that the entry was the only thing hiding the Session. That
 * was wrong: the archived group reads the same entry, so the "hidden" Session
 * stayed listed as an archived row and could be restored from memory, which is
 * exactly the report that the delete "did not stick until a restart". With the
 * membership already removed there is nothing left to render the row from, so
 * the entry goes unconditionally.
 *
 * @returns {Promise<boolean>} whether the entry is gone (always true).
 */
export async function dropArchiveEntry(ctx, id) {
  await ctx.workspaceRegistry.unarchiveSession(id);
  return true;
}

/** Run one cleanup step whose failure must be reported but not fail the delete. */
async function bestEffort(id, step, warnings, operation) {
  try {
    await operation();
  } catch (error) {
    warnings.push({ id, step, reason: errorMessage(error) });
  }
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

export async function readTombstones(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && SAFE_ID.test(id)) : [];
  } catch {
    return [];
  }
}

export async function writeTombstones(file, ids) {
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
    // A cleanup step that fails keeps the id queued, so the next start retries
    // instead of leaving a membership entry pointing at a removed log.
    const warnings = [];
    try {
      const directory = await findSessionDirectory(sessionsRoot, id);
      if (directory !== undefined) {
        await fs.rm(directory, { recursive: true, force: true });
      }
      // Only after the log is really gone: drop the bookkeeping that hid it.
      // The entry always goes: keeping it for a resident Session is what left
      // deleted rows listed under "show archived" and restorable by unarchiving.
      await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
      try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
      await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
      await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
    } catch {
      warnings.push({ id, step: 'log', reason: 'locked' });
    }
    if (warnings.length === 0) continue;
    // Leave it queued for the next drain. Re-archiving here would put the entry
    // back and make the still-deleted row listed and unarchivable again.
    remaining.push(id);
  }
  await writeTombstones(file, remaining);
}

/**
 * Drop archive entries that no longer have a Session behind them.
 *
 * A Session deleted while it was resident keeps its archive entry — that entry
 * is what hid it — and a log removed by anything else (an uninstall, a crash
 * mid-queue) leaves the same residue. The archived group lists that id and
 * answers "unarchive" for it, which is how a deleted record could still appear
 * in the sidebar under "show archived". The corpus listing is the authority: an
 * id absent from it, and not resident in this process, has nothing left to hide.
 *
 * The sweep runs at activation and before every listing, so residue does not
 * need a restart to disappear.
 */
async function reconcileArchived(ctx, config) {
  const { archived } = await readArchivedState(ctx, config);
  if (archived.size === 0) return;
  // A failed listing must never be read as "nothing exists": that would unarchive
  // every record the corpus failed to mention.
  let corpus;
  try {
    const records = await ctx.sessionQuery.listSessions();
    corpus = new Set(records.map((record) => record.header.id));
  } catch {
    return;
  }
  // The corpus listing alone cannot settle this: a Session held in the live store
  // stays listed after its log is deleted, so the corpus keeps reporting it. The
  // directory on disk is the durable truth, and the deletion queue names ids that
  // were already deleted by this plugin.
  const index = await sessionDirectoryIndex(persistenceSessionsRoot(ctx, config), archived);
  const tombstoned = new Set(await readTombstones(tombstonePath(ctx, config)));
  const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
  const warnings = [];
  for (const id of archived) {
    const queued = tombstoned.has(id);
    if (!queued) {
      const live = ctx.get?.('sessions')?.get?.(id) !== undefined
        || ctx.get?.('agents')?.get?.(id) !== undefined;
      // A just-created Session has no directory until its first append; only a
      // log that is gone, or a record the corpus dropped, is residue.
      if (live) continue;
      if (corpus.has(id) && index.has(id)) continue;
    }
    try { await ctx.workspaceRegistry.unarchiveSession(id); } catch {}
    try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
    await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
    await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
  }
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

/** Locate the session-owned directory: <root>/<project-dir>/<id>. */
async function findSessionDirectory(root, id) {
  const candidates = [path.join(root, id)];
  for (const entry of await listDirectory(root)) {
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

/**
 * Resolved config of the named package's Loader row, if the editor is mounted.
 *
 * Layers apply in the editor's own order: the row's own `config`, then what the
 * composition inherited, then the user's override. A later matching row wins,
 * which is what a user changing the path expects.
 */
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