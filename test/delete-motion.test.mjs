import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

async function sandbox() {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  let descriptor;
  const replies = [];
  const calls = [];
  const slots = [];
  const document = {
    baseURI: 'http://example.invalid/',
    createElement: () => ({ dataset: {} }),
    head: { appendChild() {} },
  };
  const global = vm.createContext({
    URL, console, document,
    fetch: async (url, init) => {
      calls.push({ url, init });
      const reply = replies.shift();
      if (!reply) throw new Error('fixture has no reply for this fetch');
      return { ok: reply.ok, json: async () => reply };
    },
    window: { __ModuleLoader__: { load(def) { descriptor = def; } } },
  });
  vm.runInContext(source.replace('    function num(value) {',
    '    window.exercise = { createDeleteMotionPreference, shredFeed, shredContour, shredContourPosition, runShredExit };\n    function num(value) {'), global);
  const plugin = descriptor.factory(() => ({ createElement: (type, props, ...children) => ({ type, props, children }) }));
  plugin.apply({
    effect: (callback) => callback(),
    locale: { register() {}, bind: () => (id) => id },
    slots: {
      inject(_name, callback) { return callback(); },
      register(spec, render) { slots.push({ spec, render }); },
    },
    contextMenus: { register() {} },
  });
  return { api: global.window.exercise, slots, replies, calls, source };
}

test('plugin detail chooses animation; management renders in one settings registration only', async () => {
  const { slots } = await sandbox();
  const settings = slots.filter(({ spec }) => spec.name === 'settings.section');
  assert.equal(settings.length, 1);
  assert.equal(settings[0].spec.id, 'session-manager');
  assert.equal(settings[0].render().type.name, 'SessionManagerPage');
  const bundle = slots.filter(({ spec }) => spec.name === 'plugins.bundle.config');
  assert.equal(bundle.length, 1);
  assert.equal(bundle[0].spec.key, 'dsh-archive-sessions');
  assert.equal(bundle[0].render().type.name, 'DeleteMotionSettings');
  const row = slots.filter(({ spec }) => spec.name === 'plugins.row.config');
  assert.equal(row.length, 1);
  assert.equal(row[0].spec.key, 'dsh-archive-sessions#session-manager');
  const page = row[0].render({ view: 'page' });
  assert.deepEqual(page.children, ['archiveListLocation']);
  assert.equal(page.type, 'div');
  assert.equal(row[0].render({ view: 'summary' }), null);
});

test('animation preference defaults to None, updates only on a confirmed valid save', async () => {
  const { api, replies, calls } = await sandbox();
  const pref = api.createDeleteMotionPreference();
  assert.equal(pref.getSnapshot().value, 'none');
  replies.push({ ok: true, motion: 'unknown' });
  await pref.load();
  assert.equal(pref.getSnapshot().value, 'none');
  await pref.set('unvalidated');
  assert.equal(calls.length, 1);
  replies.push({ ok: false });
  await pref.set('shred');
  assert.equal(pref.getSnapshot().value, 'none');
  assert.equal(pref.getSnapshot().status, 'save-error');
  replies.push({ ok: true, motion: 'shred' });
  await pref.set('shred');
  assert.equal(pref.getSnapshot().value, 'shred');
  assert.equal(pref.getSnapshot().status, 'ready');
  replies.push({ ok: true, motion: 'stardust' });
  await pref.set('stardust');
  assert.equal(pref.getSnapshot().value, 'stardust');
  assert.equal(pref.getSnapshot().status, 'ready');
  replies.push({ ok: true, motion: 'none' });
  await pref.set('none');
  assert.equal(pref.getSnapshot().value, 'none');
  assert.equal(pref.getSnapshot().status, 'ready');
  assert.ok(calls.every((call) => call.url === '/session-manager/delete-animation'));
});

test('the None choice skips both exit animations and removes the rows directly', async () => {
  const { source } = await sandbox();
  assert.match(source, /const DELETE_MOTIONS = Object\.freeze\(\['stardust', 'shred', 'none'\]\)/);
  assert.match(source, /deleteMotionNone: '无'/);
  assert.match(source, /deleteMotionNone: 'None'/);
  assert.match(source, /const motion = deleteMotionPreference\.getSnapshot\(\)\.value;[\s\S]*?if \(table && motion !== 'none'\) \{[\s\S]*?if \(exitIds\.length > 0\) \{[\s\S]*?exit = motion === 'shred'\s*\? runShredExit\(table, exitIds, controller\.signal\)\s*: runStardustExit\(table, exitIds, controller\.signal\);[\s\S]*?console\.warn\('dsh-archive-sessions: exit animation skipped', error\)/);
});

test('shred edge has the exact list radius and a tangent-continuous join', async () => {
  const { api } = await sandbox();
  const box = { right: 300, top: 20, bottom: 245 };
  const radius = 20;
  const lowerTangent = box.bottom - box.top - radius * 2;
  const eps = 0.0001;
  const before = api.shredContour(box, radius, lowerTangent - eps);
  const after = api.shredContour(box, radius, lowerTangent + eps);
  assert.ok(Math.abs(after[0] - before[0]) < eps);
  assert.ok(Math.abs(after[1] - before[1]) < 3 * eps);
  assert.ok(after[3] - before[3] < eps);
  const s = api.shredContourPosition(box, radius, 239);
  const [x, y, nx, ny] = api.shredContour(box, radius, s);
  assert.ok(Math.abs(y - 239) < eps);
  assert.ok(x < box.right - 5 && nx > 0 && ny > 0);
  assert.ok(Math.abs(Math.hypot(x - 280, y - 225) - radius) < eps);
  assert.equal(api.shredFeed(-1, 1560), 0);
  assert.equal(api.shredFeed(1561, 1560), 1);
  for (let t = 1; t < 1559; t += 7) assert.ok(api.shredFeed(t, 1560) <= api.shredFeed(t + 1, 1560));
});

test('the archive exit starts at confirm in parallel with the delete request and restores rows on failure', async () => {
  const { source } = await sandbox();
  const start = source.indexOf('const runAction = React.useCallback(');
  assert.ok(start > 0, 'the archive action exists');
  const action = source.slice(start, source.indexOf('const selectionNote', start));
  assert.match(action, /const request = postJson\(`\/session-manager\/\$\{route\}`, \{ ids \}\);\s*if \(route === 'delete' && aliveRef\.current\)/, 'the request is dispatched before the exit prepares');
  assert.ok(action.indexOf('const request = postJson(') < action.indexOf('runStardustExit(table, exitIds, controller.signal)'), 'the exit starts before the response is awaited');
  assert.ok(action.indexOf('runStardustExit(table, exitIds, controller.signal)') < action.indexOf('const body = await request;'), 'the exit runs while the request is in flight');
  assert.match(action, /if \(exitController && exitIds\.some\(\(id\) => !removed\.has\(id\)\)\) exitController\.abort\(\);\s*if \(exitPromise\) await exitPromise;/, 'a failed row aborts the exit so its row is restored');
  assert.match(action, /if \(exitController\) exitController\.abort\(\);\s*if \(exitPromise\) await exitPromise;/, 'a request error also restores every animated row');
  assert.match(action, /if \(route === 'delete' && removed\.size > 0\) \{\s*setItems\(\(prev\) => prev\.filter\(\(item\) => !removed\.has\(item\.id\)\)\);/, 'only confirmed ids leave after the exit');
  assert.match(source, /An aborted signal stops the exit and restores the rows it touched\./, 'the stardust exit documents its abort contract');
  assert.match(source, /signal\?\.addEventListener\('abort', onAbort, \{ once: true \}\);\s*\/\/ A fixed overlay/, 'the stardust exit listens for an abort');
  assert.match(source, /signal\?\.addEventListener\('abort', onLateAbort, \{ once: true \}\);/, 'an abort after the exit played still restores the rows');
  assert.match(source, /function lateAbort\(\) \{\s*clearTimeout\(safety\);\s*restore\(\);/, 'the shred exit restores rows when aborted after it played');
});

test('the archive exit retains the linear success and removal path for both motion choices', async () => {
  const { source } = await sandbox();
  assert.match(source, /const request = postJson\(`\/session-manager\/\$\{route\}`, \{ ids \}\);[\s\S]*?runShredExit\(table, exitIds, controller\.signal\)[\s\S]*?runStardustExit\(table, exitIds, controller\.signal\)[\s\S]*?const removed = resultNotice\.removed;[\s\S]*?if \(exitController && exitIds\.some\(\(id\) => !removed\.has\(id\)\)\) exitController\.abort\(\);[\s\S]*?if \(exitPromise\) await exitPromise;[\s\S]*?setItems\(\(prev\) => prev\.filter\(/);
  assert.equal((source.match(/postJson\('\/session-manager\/delete',/g) ?? []).length, 1, 'the pre-existing sidebar command remains unchanged');
  assert.equal((source.match(/postJson\(\x60\/session-manager\/\$\{route\}\x60/g) ?? []).length, 1, 'the archive commands share one dispatch');
});

test('busy archive operations do not draw overlapping header text, while remaining accessible', async () => {
  const { source } = await sandbox();
  assert.doesNotMatch(source, /t\('busy'\)/, 'the top-right text is removed');
  assert.match(source, /className: 'sm-refresh-announcement', role: 'status' \}, loading \? t\('loading'\) : ''/);
  assert.match(source, /'aria-rowcount': String\(sorted\.length\),\s*'aria-busy': busy \|\| loading,/);
  assert.match(source, /disabled: selectedCount === 0 \|\| busy/);
});
