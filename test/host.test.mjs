import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import {
  SAFE_ID,
  dropArchiveEntry,
  handleEach,
  readTombstones,
  sessionAttached,
  sessionDirectoryIndex,
  writeTombstones,
} from '../index.js';

/** Every case builds its own tree under one temp root, removed at the end. */
const scratch = [];

async function tempRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-archive-sessions-'));
  scratch.push(root);
  return root;
}

async function plantFile(file, bytes) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, Buffer.alloc(bytes, 0x61));
}

after(async () => {
  for (const root of scratch) await fs.rm(root, { recursive: true, force: true });
});

test('SAFE_ID accepts session ids and blocks traversal', () => {
  for (const id of ['session-0f35c404-c658-4d55-b06f-a03e770af923', '0c598aed-4379-4cef-aa6f-e0100ab56f86']) {
    assert.equal(SAFE_ID.test(id), true, id);
  }
  for (const id of ['', '../escape', 'a/b', 'a\\b', '-leading', '.hidden', 'x'.repeat(129)]) {
    assert.equal(SAFE_ID.test(id), false, id);
  }
});

test('sessionDirectoryIndex measures only the ids the page will render', async () => {
  const root = await tempRoot();
  const sessions = path.join(root, 'sessions');
  await plantFile(path.join(sessions, '--D-1--', 'session-a', 'session.v4.jsonl.zstd'), 10);
  await plantFile(path.join(sessions, '--D-1--', 'session-b', 'session.v4.jsonl.zstd'), 5);
  // A session directory sitting directly under the root: the flat layout.
  await plantFile(path.join(sessions, 'session-c', 'session.v4.jsonl.zstd'), 3);

  const onlyA = await sessionDirectoryIndex(sessions, new Set(['session-a']));
  assert.deepEqual([...onlyA.keys()], ['session-a']);
  assert.equal(onlyA.get('session-a').bytes, 10);
  assert.ok(onlyA.get('session-a').mtime > 0, 'newest write time is recorded');

  const flat = await sessionDirectoryIndex(sessions, new Set(['session-c']));
  assert.equal(flat.get('session-c')?.bytes, 3);

  const missing = await sessionDirectoryIndex(sessions, new Set(['session-absent']));
  assert.equal(missing.size, 0, 'an id with no directory is simply absent');

  assert.equal((await sessionDirectoryIndex(sessions, new Set())).size, 0);
  assert.equal((await sessionDirectoryIndex(path.join(root, 'nope'), new Set(['session-a']))).size, 0);
});

test('tombstones round-trip and drop anything that is not a session id', async () => {
  const root = await tempRoot();
  const file = path.join(root, 'storages', 'session-manager', 'pending-deletions.json');

  assert.deepEqual(await readTombstones(file), [], 'a missing file reads as empty');

  await writeTombstones(file, ['session-a', 'session-b']);
  assert.deepEqual(await readTombstones(file), ['session-a', 'session-b']);

  await fs.writeFile(file, JSON.stringify(['session-a', '../evil', 7, null]), 'utf8');
  assert.deepEqual(await readTombstones(file), ['session-a']);

  await fs.writeFile(file, 'not json', 'utf8');
  assert.deepEqual(await readTombstones(file), []);

  await writeTombstones(file, []);
  assert.deepEqual(await readTombstones(file), [], 'an empty queue removes the file');
});

test('handleEach isolates invalid ids and per-id failures', async () => {
  const seen = [];
  const { results } = await handleEach(['session-a', '../evil', 42, 'session-b'], async (id) => {
    seen.push(id);
    if (id === 'session-b') throw Object.assign(new Error('locked'), { code: 'storage-busy' });
  });

  assert.deepEqual(seen, ['session-a', 'session-b'], 'the operation never sees an invalid id');
  assert.deepEqual(results[0], { id: 'session-a', ok: true });
  assert.deepEqual(results[1], { id: '../evil', ok: false, reason: 'invalid-session-id' });
  assert.deepEqual(results[2], { id: '', ok: false, reason: 'invalid-session-id' });
  assert.deepEqual(results[3], { id: 'session-b', ok: false, reason: 'storage-busy' });
});

test('sessionAttached tells a live Session from a cold one', () => {
  const live = { get: (name) => (name === 'sessions' ? { get: (id) => (id === 'session-a' ? {} : undefined) } : undefined) };
  const cold = { get: (name) => (name === 'sessions' ? { get: () => undefined } : undefined) };
  const broken = { get: () => { throw new Error('no sessions service'); } };

  assert.equal(sessionAttached(live, 'session-a'), true);
  assert.equal(sessionAttached(live, 'session-b'), false);
  assert.equal(sessionAttached(cold, 'session-a'), false);
  assert.equal(sessionAttached(broken, 'session-a'), false);
});

test('dropArchiveEntry clears an id once nothing holds the Session', async () => {
  const unarchived = [];
  const ctx = {
    // No resident Session and no live Agent: the entry is residue, not a shield.
    get: (name) => (name === 'sessions' || name === 'agents' ? { get: () => undefined } : undefined),
    workspaceRegistry: { unarchiveSession: async (id) => { unarchived.push(id); } },
  };

  assert.equal(await dropArchiveEntry(ctx, 'session-a'), true);
  assert.deepEqual(unarchived, ['session-a']);
});

test('dropArchiveEntry clears the entry even for a stale resident Session', async () => {
  const unarchived = [];
  const ctx = {
    // A leftover Session object must not keep a data-less archived row alive:
    // the archived group lists it and "unarchive" would restore it from memory.
    get: (name) => (name === 'sessions' ? { get: (id) => ({ id }) } : undefined),
    workspaceRegistry: { unarchiveSession: async (id) => { unarchived.push(id); } },
  };

  assert.equal(await dropArchiveEntry(ctx, 'session-a'), true);
  assert.deepEqual(unarchived, ['session-a']);
});

test('handleEach tolerates a body that is not a list', async () => {
  assert.deepEqual((await handleEach(undefined, async () => {})).results, []);
  assert.deepEqual((await handleEach({ ids: ['session-a'] }, async () => {})).results, []);
});
