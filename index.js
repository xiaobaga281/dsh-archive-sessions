/**
 * dsh-archive-sessions Host half.
 *
 * Registers exact JSON routes for the archive list, restore, permanent
 * deletion, and the saved delete-animation preference.
 *
 * Delete is a capability the shipped harness deliberately leaves absent (see
 * @deepseek-ai/dsh-workspace "Removal never deletes data"). This half removes
 * the session's durable log directory under the persistence root, its
 * projection-cache checkpoint, and its Workspace membership entry.
 *
 * Four harness facts shape the flow:
 * - A Session opened in this process stays resident with no public unload API,
 *   so the archive entry is kept while it lives: that entry is what keeps the
 *   leftover out of the conversation list. The entry is dropped later by the
 *   startup drain, once the process that held the Session is gone.
 * - The Web UI groups sessions by Workspace record. Membership is removed
 *   through each Workspace's public `detachSession` API so the registry's own
 *   entity cache and the durable record stay in step; editing the storage
 *   domain table directly would leave a stale cache that returns the deleted
 *   Session to the Sidebar on the next baseline/reconnect.
 * - A deleted Session stays tombstoned. While a tombstone exists, the native
 *   unarchive path is refused, so only the explicit restore route for a
 *   non-deleted archived Session can return it to the Sidebar.
 * - WebServer owns route admission. These routes declare `auth: 'required'`
 *   and receive the admitted Peer; only an owner Peer may manage archives.
 */
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Session ids are `session-<hex|uuid>`; block traversal outright. */
export const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Ids this plugin is unarchiving as part of its own cleanup. The native
 * `workspace/session-unarchiving` guard lets these through even though the id
 * is still tombstoned.
 */
const internalUnarchives = new Map();

/**
 * Ids this process has seen tombstoned, keyed by tombstone file. Kept after a
 * tombstone is removed: a completed delete is permanent for this process too,
 * so a late request or a corrupt queue file cannot make it restorable.
 */
const knownDeletedIds = new Map();

function knownDeletedFor(file) {
  let ids = knownDeletedIds.get(file);
  if (ids === undefined) {
    ids = new Set();
    knownDeletedIds.set(file, ids);
  }
  return ids;
}

function rememberDeletedIds(file, ids) {
  const known = knownDeletedFor(file);
  for (const id of ids) known.add(id);
}

/**
 * Ids to hide from the native corpus. Reads the durable queue; if that read
 * fails, falls back to every id this process has already seen deleted rather
 * than to an empty set (which would let a ghost reappear).
 */
async function tombstonesForVisibility(file) {
  try {
    const ids = await readTombstonesStrict(file);
    rememberDeletedIds(file, ids);
    return new Set(ids);
  } catch {
    return new Set(knownDeletedFor(file));
  }
}

/** Serialize delete lifecycle work (delete, restore, drain, reconcile) per queue file. */
const deleteWorkLocks = new Map();

function serializeDeleteWork(file, operation) {
  const previous = deleteWorkLocks.get(file) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(operation);
  const tail = run.catch(() => {});
  deleteWorkLocks.set(file, tail);
  tail.then(() => {
    if (deleteWorkLocks.get(file) === tail) deleteWorkLocks.delete(file);
  });
  return run;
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
      // Hide tombstoned ids from every consumer of the public corpus listing —
      // including the native Session list and its archived/show-archived modes.
      // A resident deleted Session is still in ctx.sessions, so without this a
      // native list refresh or reconnect would bring the ghost back into the
      // Sidebar even though its log and workspace membership are gone. The
      // plugin's own page and cleanup read the unfiltered listing.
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
      const disposeRoutes = mountRoutes(hctx, settings);
      // Finish any queued deletion work (leftover logs or archive entries),
      // then sweep archive entries that no longer have a Session behind them.
      drainTombstones(hctx, settings)
        .then(() => reconcileArchived(hctx, settings))
        .catch(() => {});
      // A deleted Session must stay hidden while this process still holds its
      // live object: a native unarchive (Sidebar menu, archived filter, or a
      // restore route) must not expose the tombstoned ghost. Cleanup itself
      // calls dropArchiveEntry, which marks the id as an internal unarchive.
      if (typeof hctx.on === 'function') {
        hctx.effect(() => hctx.on('workspace/session-unarchiving', async ({ sessionId }) => {
          if (internalUnarchives.has(sessionId)) return;
          const file = tombstonePath(hctx, settings);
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
      }
      return () => {
        disposeRoutes();
        if (filteredListSessions !== undefined && query.listSessions === filteredListSessions) {
          try { query.listSessions = originalListSessions; } catch {}
        }
        // Best-effort pass while this process is on its way out. drainTombstones
        // itself skips ids that are still live, so a plugin reload cannot drop
        // the archive shield of a resident deleted Session.
        drainTombstones(hctx, settings).catch(() => {});
      };
    }, 'dsh-archive-sessions: http routes');
  });
}


const DELETE_MOTIONS = new Set(['stardust', 'shred', 'none']);

function deleteMotionPath(ctx, config) {
  return path.join(workspaceStorageRoot(ctx, config), 'session-manager', 'delete-animation.json');
}

async function readDeleteMotion(file) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return 'stardust';
    throw error;
  }
  try {
    const saved = JSON.parse(text);
    return DELETE_MOTIONS.has(saved?.motion) ? saved.motion : 'stardust';
  } catch {
    return 'stardust';
  }
}

async function saveDeleteMotion(file, motion) {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  const temp = file + '.' + process.pid + '.' + Date.now() + '.' + Math.random().toString(36).slice(2) + '.tmp';
  try {
    await fs.writeFile(temp, JSON.stringify({ motion }) + '\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await fs.rename(temp, file);
  } catch (error) {
    try { await fs.rm(temp, { force: true }); } catch {}
    throw error;
  }
}

async function routeDeleteMotion(ctx, config, request) {
  const file = deleteMotionPath(ctx, config);
  if (request.method === 'GET') return { payload: { ok: true, motion: await readDeleteMotion(file) } };
  let body;
  try {
    body = await readJsonBody(request, 1024);
  } catch {
    return { status: 400, payload: { ok: false, error: 'invalid-delete-animation' } };
  }
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 1 || !DELETE_MOTIONS.has(body.motion)) {
    return { status: 400, payload: { ok: false, error: 'invalid-delete-animation' } };
  }
  await saveDeleteMotion(file, body.motion);
  return { payload: { ok: true, motion: body.motion } };
}

function mountRoutes(ctx, config) {
  const endpoints = [
    { method: 'GET', path: '/session-manager/list', run: () => handleList(ctx, config) },
    { method: ['GET', 'POST'], path: '/session-manager/delete-animation', raw: (request) => routeDeleteMotion(ctx, config, request) },
    { method: 'POST', path: '/session-manager/restore', run: (ids) => handleRestore(ctx, config, ids) },
    { method: 'POST', path: '/session-manager/delete', run: (ids) => handleDelete(ctx, config, ids) },
  ];
  const disposers = endpoints.map(({ method, path: routePath, run, raw }) =>
    ctx.webServer.register({
      kind: 'exact',
      path: routePath,
      auth: 'required',
      handler: async (request, response, peer) => {
        // WebServer has already run the Host/Origin fence and credential
        // verification. These administrative routes are for the local owner
        // only: an authenticated API Peer must not list or destroy archives.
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

async function allSessions(ctx, config) {
  const query = ctx.sessionQuery;
  const reader = query?.listSessions?.unfiltered ?? query?.listSessions;
  return reader.call(query);
}

async function handleList(ctx, config) {
  // Sweep archive entries whose Session is gone before listing. A delete removes
  // its own entry (dropArchiveEntry), but residue from an interrupted queue, a
  // log removed by something else, or an older build is otherwise invisible here
  // and stays clickable in the sidebar's archived group. The corpus is the
  // authority, so a failed listing leaves the set alone.
  try { await reconcileArchived(ctx, config); } catch {}
  const records = await allSessions(ctx, config);
  const { archived } = await readArchivedState(ctx, config);
  const pending = new Set(await readTombstones(tombstonePath(ctx, config)));
  // The page manages archived records only. Filtering here (rather than in the
  // browser) means titles are folded for the handful of archived Sessions
  // instead of every Session in the corpus — each title read is a log body read.
  const selected = records.filter((record) => archived.has(record.header.id));
  // One directory scan, narrowed to the archived ids, replaces a per-Session
  // stat and supplies the size the page shows.
  const index = await sessionDirectoryIndex(
    persistenceSessionsRoot(ctx, config),
    new Set(selected.map((record) => record.header.id)),
  );
  const titles = await readTitles(ctx, selected.map((record) => record.header.id));
  const items = [];
  for (const record of selected) {
    const id = record.header.id;
    const entry = index.get(id);
    // Skip a ghost with neither a directory nor persisted state. A persisted
    // Session whose log was already removed is still returned so the client can
    // hide its pendingDelete row until the queued archive cleanup completes.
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
    const bytes = await measureDirectory(dir);
    if (bytes !== undefined) index.set(id, { dir, bytes });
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

/** Total file bytes in one session directory. */
async function measureDirectory(dir) {
  let bytes = 0;
  try {
    for (const file of await fs.readdir(dir, { withFileTypes: true })) {
      if (!file.isFile()) continue;
      bytes += (await fs.stat(path.join(dir, file.name))).size;
    }
  } catch {
    return undefined;
  }
  return bytes;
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
 * so it is never behind an in-flight mutation the way the JSON file can be.
 * Fallback: a storage backend that is not JSON keeps no `workspace.json`, so
 * the file read is a best-effort fallback only and returns empty sets when the
 * domain is not open and no JSON file exists.
 */
async function readArchivedState(ctx, config) {
  const archived = new Set();
  const pinned = new Set();
  const collect = (global) => {
    for (const id of global?.archivedSessionIds ?? []) if (typeof id === 'string') archived.add(id);
    for (const id of global?.pinnedSessionIds ?? []) if (typeof id === 'string') pinned.add(id);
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

async function handleDelete(ctx, config, ids) {
  const tombstones = tombstonePath(ctx, config);
  return serializeDeleteWork(tombstones, () => performDelete(ctx, config, ids));
}

async function performDelete(ctx, config, ids) {
  const sessionsRoot = persistenceSessionsRoot(ctx, config);
  const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
  const tombstones = tombstonePath(ctx, config);
  // Read once per request: the guard below must not re-read the corpus per id.
  const { archived, pinned } = await readArchivedState(ctx, config);
  let freedBytes = 0;
  const warnings = [];
  const { results } = await handleEach(ids, async (id) => {
    if (sessionIsBusy(ctx, id)) throw fail('session-running');
    const resident = sessionAttached(ctx, id);
    const directory = await findSessionDirectory(sessionsRoot, id);
    // Record the intent first. From this point until the delete is verified the
    // id is tombstoned, so the native corpus filter hides it even when the
    // process still holds a resident Session or a native list refresh runs.
    let createdTombstone = false;
    try {
      createdTombstone = await addTombstone(tombstones, id);
    } catch (error) {
      throw fail(error?.code === 'delete-state-unreadable' ? error.code : 'delete-state-write-failed');
    }
    // Once a delete has been admitted it is permanent for this process even if
    // its queue entry is later cleared after verified cleanup. A restore that
    // arrives after the delete must still be refused.
    rememberDeletedIds(tombstones, [id]);
    const undoNewTombstone = async () => {
      if (!createdTombstone) return;
      await removeTombstones(tombstones, [id]).catch(() => {});
      // Only a delete that never started may become visible again. If the
      // tombstone could not be removed, keep the in-memory memory too.
      if (!(await readTombstones(tombstones)).includes(id)) knownDeletedFor(tombstones).delete(id);
    };
    // Shield the row before touching storage. A resident Session stays hidden
    // even if the request is interrupted here; a cold row that is still listed
    // from disk is hidden too until the delete has fully finished.
    if ((resident || directory !== undefined) && !archived.has(id)) {
      try {
        await ctx.workspaceRegistry.archiveSession(id);
        archived.add(id);
      } catch (error) {
        await undoNewTombstone();
        const code = error?.code ?? errorMessage(error);
        if (resident) throw fail(String(code).includes('session-active') ? 'session-running' : code);
        throw fail('delete-failed');
      }
    }
    if (directory === undefined) {
      // Nothing durable is left: either an earlier delete already removed the log
      // while this Session stayed resident, or the record never materialized.
      if (pinned.has(id)) await bestEffort(id, 'unpin', warnings, () => ctx.workspaceRegistry.unpinSession?.(id));
      if (resident) {
        // The live Session object cannot be unloaded through a public API. Keep
        // the archive shield and tombstone for the next start; drop only the
        // membership and checkpoint that could otherwise return it to a list.
        await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
        await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
        throw fail('delete-queued');
      }
      // The operation succeeds; the leftover bookkeeping is dropped here too, or
      // the row would sit in the archived group forever with nothing behind it.
      // Membership and the projection checkpoint go before the archive shield:
      // if either fails, the shield and tombstone stay so no stale row returns.
      await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
      await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
      if (warnings.length === 0) {
        if (archived.has(id)) {
          await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
        }
        if (warnings.length === 0) await removeTombstones(tombstones, [id]).catch(() => {});
      }
      return;
    }
    let bytes;
    try {
      bytes = await directoryBytes(directory);
      await removeDirectory(directory);
    } catch (error) {
      if (error?.code !== 'storage-busy') throw error;
      // Windows keeps a logged-in Session's write handle open until the process
      // that owns it exits. The tombstone and archive shield are already in
      // place, so the record stays hidden and the next start finishes cleanup.
      throw fail('delete-queued');
    }
    freedBytes += bytes;
    if (pinned.has(id)) await bestEffort(id, 'unpin', warnings, () => ctx.workspaceRegistry.unpinSession?.(id));
    if (resident) {
      // The Session object still lives in this process; drop its membership and
      // checkpoint but keep the archive shield until a start without it. The
      // tombstone written above stays in the queue for the startup drain.
      await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
      await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
      throw fail('delete-queued');
    }
    // Drop the Workspace membership too. The sidebar groups by workspace record,
    // so a leftover `sessionIds` entry keeps listing a Session whose log no
    // longer exists — which read as "the delete restored my conversation".
    await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
    // Projection checkpoints are derived data: a failure is reported but must
    // not fail the delete. A warning here keeps the tombstone and archive shield
    // so the next drain can finish cleanup without exposing the record.
    await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
    if (warnings.length === 0) {
      // Only a fully verified cold delete clears the archive shield and leaves
      // the queue. If clearing the shield fails, keep both the shield and the
      // tombstone; startup reconciliation will finish the cleanup.
      if (archived.has(id)) {
        await bestEffort(id, 'archive-entry', warnings, () => dropArchiveEntry(ctx, id));
      }
      if (warnings.length === 0) await removeTombstones(tombstones, [id]).catch(() => {});
    }
  });
  // Queued deletions are outcomes the user asked for, not failures; remap them
  // before the aggregate verdict, or a fully queued batch reports ok: false.
  const mapped = results.map((entry) => entry.reason === 'delete-queued' ? { id: entry.id, ok: true, pending: true } : entry);
  // Notify every open Client through DSH's public forwarded event, exactly as a
  // native Session disposal does. This removes the cached row immediately from
  // other windows and from every Sidebar mode (show-archived / archived-only),
  // while the corpus filter above keeps any later refresh or reconnect clean.
  let stillQueued = new Set();
  try { stillQueued = new Set(await readTombstones(tombstones)); } catch {}
  for (const entry of mapped) {
    if (!entry.ok && !stillQueued.has(entry.id)) continue;
    try { ctx.emit?.('api-session/removed', entry.id); } catch {}
  }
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
 * Prefer the registry's public `detachSession` so its own entity cache is
 * updated along with the durable record; this is what keeps the deleted row
 * out of the next Sidebar baseline/reconnect. A storage-table edit is only a
 * last-resort fallback for a registry without that method (older DSH or a
 * minimal test double). The shape is checked before writing, so a future
 * domain revision fails here instead of corrupting a record.
 */
async function dropWorkspaceMembership(ctx, id) {
  const registry = ctx.workspaceRegistry;
  let touched = 0;
  if (registry && typeof registry.list === 'function') {
    let hasDetach = false;
    for (const workspace of registry.list()) {
      if (!workspace || typeof workspace.detachSession !== 'function') continue;
      hasDetach = true;
      // Call detach on every workspace unconditionally: the public sessionIds
      // getter is header-filtered, so a stale durable member may not be listed
      // even though it still needs removal. detachSession is idempotent.
      await workspace.detachSession(id);
      touched += 1;
    }
    // A registry with the public API is authoritative; do not fall through to
    // the storage table and bypass its entity cache.
    if (hasDetach) return touched;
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
 * Drop an archive entry as part of final cleanup.
 *
 * Called for a cold Session after its log is removed, or by the queued drain
 * and residue reconciliation once no live Session should keep the entry.
 * Callers must not call it for a live Session that still needs the entry as a
 * shield; this helper itself only unarchives and reports completion.
 *
 * @returns {Promise<boolean>} whether the entry is gone (always true).
 */
export async function dropArchiveEntry(ctx, id) {
  beginInternalUnarchive(id);
  try {
    await ctx.workspaceRegistry.unarchiveSession(id);
  } finally {
    endInternalUnarchive(id);
  }
  return true;
}

/**
 * Explicit restore from the Settings page. A tombstoned id is deleted or
 * queued for deletion and must not be resurrected; only a real archived
 * Session the user asked to restore may be unarchived.
 */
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
    const { results } = await handleEach(ids, async (id) => {
      if (pending.has(id) || knownDeletedFor(file).has(id)) throw fail('session-deleted');
      await ctx.workspaceRegistry.unarchiveSession(id);
    });
    return { ok: results.every((entry) => entry.ok), results };
  });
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

/** Where unfinished deletion work (log removal or archive cleanup) is queued. */
function tombstonePath(ctx, config) {
  return path.join(workspaceStorageRoot(ctx, config), 'session-manager', 'pending-deletions.json');
}

async function readTombstonesStrict(file) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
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

/** Per-file serialization for tombstone read-modify-write updates. */
const tombstoneLocks = new Map();

function withTombstoneLock(file, operation) {
  const previous = tombstoneLocks.get(file) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(operation);
  const tail = run.catch(() => {});
  tombstoneLocks.set(file, tail);
  tail.then(() => {
    if (tombstoneLocks.get(file) === tail) tombstoneLocks.delete(file);
  });
  return run;
}

/** Write the queue through a temp file + rename so a crash cannot tear it. */
async function persistTombstones(file, ids) {
  if (ids.length === 0) {
    await fs.rm(file, { force: true });
    return;
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(ids, null, 2), 'utf8');
    await fs.rename(temp, file);
  } catch (error) {
    try { await fs.rm(temp, { force: true }); } catch {}
    throw error;
  }
}

export async function writeTombstones(file, ids) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && SAFE_ID.test(id)))];
  return withTombstoneLock(file, () => persistTombstones(file, unique));
}

/**
 * Add one id ahead of a destructive step. Unlike writeTombstones this throws
 * when the queue cannot be recorded: a delete must not start when its retry
 * marker could not be made durable.
 */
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

/**
 * Remove only the ids a drain actually finished. Re-reading under the lock
 * preserves ids another request queued while this drain was running.
 */
export async function removeTombstones(file, ids) {
  const done = new Set(ids);
  return withTombstoneLock(file, async () => {
    const current = await readTombstonesStrict(file);
    const next = current.filter((id) => !done.has(id));
    if (next.length === current.length) return;
    await persistTombstones(file, next);
  });
}

/**
 * Finish queued deletion work. Runs at activation and teardown and is idempotent:
 * an id can need a leftover log removed or an archive entry dropped (or both).
 */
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
    const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
    const finished = [];
    for (const id of ids) {
      // A cleanup step that fails keeps the id queued, so the next start retries
      // instead of leaving a membership entry pointing at a removed log.
      const warnings = [];
      // Never drop the archive shield while this process still holds the Session
      // object: it would immediately reappear in the Sidebar (Ungrouped) until
      // the next start. This matters on a plugin reload/teardown, where the
      // effect disposer calls drainTombstones while the deleted Session is still
      // resident. Leave the id queued for the next start instead.
      if (sessionAttached(ctx, id)) continue;
      try {
        const directory = await findSessionDirectory(sessionsRoot, id);
        if (directory !== undefined) {
          await fs.rm(directory, { recursive: true, force: true });
        }
        // Only after any leftover log is really gone, clear the archive entry,
        // membership and projection checkpoint that kept the row hidden. Any
        // warning leaves the id queued (and its shield intact) for the next pass.
        await bestEffort(id, 'membership', warnings, () => dropWorkspaceMembership(ctx, id));
        await bestEffort(id, 'projection-cache', warnings, () => fs.rm(path.join(projectionDir, `${id}.json`), { force: true }));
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
      // Otherwise leave it queued for the next drain. Re-archiving here would put
      // the entry back and make the still-deleted row listed and unarchivable.
    }
    // Remove only what this pass finished: an id queued concurrently by a new
    // delete must survive this drain's queue update.
    await removeTombstones(file, finished);
  });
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
 * need a restart to disappear. A deletion tombstone does not bypass the
 * liveness/disk checks: it means cleanup is queued, not that a still-live
 * record may be unarchived and exposed in the sidebar.
 */
async function reconcileArchived(ctx, config) {
  const file = tombstonePath(ctx, config);
  return serializeDeleteWork(file, async () => {
    const { archived } = await readArchivedState(ctx, config);
    if (archived.size === 0) return;
    // A tombstoned id is owned by the deletion drain, not by archive residue
    // reconciliation. Do not drop its shield here while cleanup (membership,
    // projection cache) may still be pending; the drain removes the tombstone
    // only after every step has been verified. An unreadable queue hides all
    // known deleted ids instead of treating them as ordinary archive residue.
    let pendingDeletes;
    try {
      pendingDeletes = new Set(await readTombstonesStrict(file));
      rememberDeletedIds(file, pendingDeletes);
    } catch {
      pendingDeletes = knownDeletedFor(file);
    }
    // A failed listing must never be read as "nothing exists": that would unarchive
    // every record the corpus failed to mention.
    let corpus;
    try {
      const records = await allSessions(ctx, config);
      corpus = new Set(records.map((record) => record.header.id));
    } catch {
      return;
    }
    // The corpus listing alone cannot settle this: a Session held in the live store
    // stays listed after its log is deleted. The directory on disk is the durable
    // truth for whether anything remains to be cleaned up.
    const index = await sessionDirectoryIndex(persistenceSessionsRoot(ctx, config), archived);
    const projectionDir = path.join(workspaceStorageRoot(ctx, config), 'session_projcache', 'sessions');
    for (const id of archived) {
      if (pendingDeletes.has(id)) continue;
      const live = ctx.get?.('sessions')?.get?.(id) !== undefined
        || ctx.get?.('agents')?.get?.(id) !== undefined;
      // Deleting a resident Session removes its log now, but the process still
      // holds the Session object. Keeping the archive entry is what hides that
      // live row; unarchiving it here would move the deleted conversation into
      // the sidebar's Ungrouped group until restart.
      if (live) continue;
      // A queued cold deletion can also still have its log after a failed
      // remove. It is pending, not residue: keep it hidden until a later drain
      // succeeds. A just-created Session has no directory until its first
      // append; only a log that is gone, or a record the corpus dropped, is safe
      // to reconcile.
      if (corpus.has(id) && index.has(id)) continue;
      // Use the internal cleanup path: this is residue with nothing live or
      // durable behind it, not a user restore. Membership and cache are cleared
      // before the archive entry so the final unarchive cannot expose a stale row.
      let residueClean = true;
      try { await dropWorkspaceMembership(ctx, id); } catch { residueClean = false; }
      try { await fs.rm(path.join(projectionDir, `${id}.json`), { force: true }); } catch { residueClean = false; }
      if (!residueClean) continue;
      try { await dropArchiveEntry(ctx, id); } catch { continue; }
      try { await ctx.workspaceRegistry.unpinSession?.(id); } catch {}
    }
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