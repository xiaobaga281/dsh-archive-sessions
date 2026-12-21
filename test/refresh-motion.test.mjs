import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

// Exercise the settings slot's real onClick, request handler and SVG without a
// DSH account or desktop sessions. Only the hooks, transport and clock are inert.
function fixture(reduced = false, options = {}) {
  let factory, page, pos = 0, effects = [];
  const cells = [], cleanups = [], requests = [], animations = [];
  const storage = options.storage ?? {};
  const localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null; },
    setItem(key, value) { storage[key] = String(value); },
    removeItem(key) { delete storage[key]; },
  };
  const window = { __ModuleLoader__: { load: v => { factory = v.factory; } }, matchMedia: () => ({ matches: reduced }), localStorage };
  if (options.prefetch) window.requestIdleCallback = (run) => { run(); return 1; };
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState(initial) {
      const i = pos++;
      if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], v => { cells[i] = typeof v === 'function' ? v(cells[i]) : v; }];
    },
    useRef(v) { return cells[pos++] ??= { current: v }; },
    useMemo: f => f(), useCallback: f => f,
    useEffect(f) { const i = pos++; if (!(i in cells)) { cells[i] = true; effects.push(f); } },
  };
  vm.runInNewContext(source, {
    window,
    fetch(path, options) {
      if (path === '/session-manager/delete-animation') return Promise.resolve({ ok: true, json: async () => ({ ok: true, motion: 'stardust' }) });
      assert.equal(path, '/session-manager/list');
      assert.equal(options.cache, 'no-store');
      const request = deferred(); requests.push(request); return request.promise;
    }, console,
  });
  factory(() => react).apply({
    locale: { bind: () => key => key, getLocale: () => ({ active: 'en' }) },
    effect: (f, label) => {
      if (label.endsWith(': settings section') || (options.prefetch && label.endsWith(': list prefetch'))) f();
    },
    slots: { inject: (_, f) => f(), register: (_, render) => { page = render(); } },
  });
  function render() {
    pos = 0; const tree = page.type(page.props);
    const nodes = [];
    const walk = n => { if (!n || typeof n !== 'object') return; nodes.push(n); n.children?.forEach(walk); };
    walk(tree);
    const button = nodes.find(n => n.props['data-sm-refresh']);
    button.props.ref.current ??= buttonTarget(button);
    for (const f of effects) { const cleanup = f(); if (cleanup) cleanups.push(cleanup); }
    effects = [];
    return { nodes, button };
  }
  const frames = (tag, k, opts) => {
    const end = deferred(); end.promise.catch(() => {});
    const animation = { tag, k, opts, effect: { updateTiming(v) { Object.assign(opts, v); } },
      currentTime: 0, finished: end.promise, done: end.resolve, cancel() { this.cancelled = true; end.reject({ name: 'AbortError' }); } };
    animations.push(animation); return animation;
  };
  const answer = (i, success = true, items = []) => requests[i].resolve({
    ok: success, status: success ? 200 : 503, json: async () => success ? { ok: true, items } : { ok: false, error: 'test-offline' },
  });
  const buttonTarget = button => {
    const glyph = button.children[0].children[0];
    const svgNode = glyph.type(glyph.props);
    const paths = svgNode.children.map(n => ({ getAttribute: () => n.props.d, animate: (k, o) => frames('path', k, o) }));
    const svg = { querySelectorAll: () => paths, animate: (k, o) => frames('svg', k, o) };
    return { querySelector: () => svg };
  };
  const click = (button) => button.props.onClick({ currentTarget: button.props.ref.current });
  const unmount = () => { cleanups.splice(0).forEach(f => f()); cells.length = 0; };
  return { render, answer, click, requests, animations, unmount, storage };
}

async function finishRefresh(f) {
  for (const spin of f.animations.filter(a => a.tag === 'svg')) spin.done();
  await tick();
  for (const morph of f.animations.filter(a => a.tag === 'path')) morph.done();
  await tick();
  f.animations.length = 0;
}

async function boot(f) {
  f.render(); f.answer(0); await tick();
  await finishRefresh(f);
}


for (const ok of [true, false]) test('manual refresh: spin, morph ' + (ok ? 'check' : 'exclamation') + ', hold, return', async () => {
  const f = fixture(); await boot(f);
  const b = f.render().button;
  const run = f.click(b);
  await f.click(b); // Repeated call before a React paint.
  assert.equal(f.requests.length, 2);
  const [spin] = f.animations;
  assert.equal(spin.tag, 'svg'); assert.equal(spin.opts.iterations, Infinity);
  assert.equal(f.render().button.props['aria-busy'], true);
  spin.currentTime = ok ? 20 : 1170;
  f.answer(1, ok); await run;
  assert.equal(spin.opts.iterations, ok ? 1 : 3); // settle at an upright frame, never mid-turn
  const afterData = f.render();
  assert.equal(afterData.button.props['aria-busy'], false);
  assert.equal(afterData.button.props.disabled, true);
  assert.equal(afterData.nodes.some(n => n.props.className === 'sm-status sm-status-error'), !ok);
  assert.equal(f.animations.length, 1);
  spin.done(); await tick();
  assert.equal(f.animations.length, 3);
  for (const morph of f.animations.slice(1)) {
    const [arrow, arrival, hold, back] = morph.k;
    assert.equal(arrow.d, back.d); assert.equal(arrival.d, hold.d); assert.notEqual(arrow.d, arrival.d);
    assert.ok(hold.offset > arrival.offset);
    assert.deepEqual(arrow.d.match(/[MCL]/g), arrival.d.match(/[MCL]/g));
    morph.done();
  }
  assert.equal(f.animations[2].k[1].d.includes(ok ? '6.6 11.5' : '8 12.6'), true);
  await tick(); assert.equal(f.render().button.props.disabled, false);
});

test('reduced motion shows a still result on both first load and manual refresh', async () => {
  const f = fixture(true); f.render();
  assert.equal(f.animations.length, 0);
  f.answer(0); await tick();
  assert.equal(f.animations.length, 2);
  await finishRefresh(f);
  assert.equal(f.animations.length, 0);
  const run = f.click(f.render().button);
  assert.equal(f.animations.length, 0);
  f.answer(1); await run;
  assert.equal(f.animations.length, 2);
  for (const a of f.animations) { assert.equal(a.k[0].d, a.k[1].d); a.done(); }
  await tick(); assert.equal(f.render().button.props.disabled, false);
});

test('leaving settings invalidates late responses and cancels the visual clock', async () => {
  const f = fixture(); await boot(f);
  const run = f.click(f.render().button);
  f.unmount(); f.answer(1); await run; await tick();
  assert.equal(f.animations.length, 1); assert.equal(f.animations[0].cancelled, true);
});


const fakeItem = { id: 'session-demo-load', title: 'Synthetic archive', createdAt: 1700000000000, bytes: 6, archived: true };

test('first read uses the sole refresh spinner, with no loading text in the header and no premature empty state', async () => {
  const f = fixture();
  let showing = f.render();
  assert.equal(f.requests.length, 1);
  assert.equal(f.animations.length, 1);
  assert.equal(f.animations[0].opts.iterations, Infinity);
  assert.equal(showing.button.props['aria-busy'], true);
  assert.equal(showing.button.props.disabled, true);
  assert.equal(showing.nodes.some(n => n.props.className === 'sm-refresh-announcement' && n.children.includes('loading')), true);
  assert.equal(showing.nodes.some(n => n.props.className === 'sm-status' && n.children.includes('loading')), false);
  assert.equal(showing.nodes.some(n => n.props.role === 'table'), false);
  await f.click(showing.button);
  assert.equal(f.requests.length, 1, 'a click during the slow initial read cannot start another request');
  f.answer(0, true, [fakeItem]); await tick();
  showing = f.render();
  assert.equal(showing.nodes.some(n => n.props['data-session-id'] === fakeItem.id), true);
  assert.equal(showing.button.props['aria-busy'], false, 'the response is usable immediately, before the glyph settles');
  assert.equal(showing.button.props.disabled, true);
  await finishRefresh(f);
  assert.equal(f.render().button.props.disabled, false);
});

test('failed initial read uses the same exclamation, shows the error, and does not paint an empty table', async () => {
  const f = fixture(); f.render();
  f.answer(0, false); await tick();
  const failed = f.render();
  assert.equal(failed.nodes.some(n => n.props.role === 'table'), false);
  assert.equal(failed.nodes.some(n => n.props.className === 'sm-status sm-status-error' && n.props.role === 'status'), true);
  f.animations[0].done(); await tick();
  assert.equal(f.animations[2].k[1].d.includes('8 12.6'), true);
  await finishRefresh(f);
  assert.equal(f.render().button.props.disabled, false);
  const run = f.click(f.render().button); f.answer(1, true, []); await run;
  assert.equal(f.render().nodes.some(n => n.props.className === 'sm-empty'), true, 'an empty result appears after a valid response');
  await finishRefresh(f);
});

test('reopening reuses cached rows while the same button handles a fresh read', async () => {
  const f = fixture(); f.render(); f.answer(0, true, [fakeItem]); await tick();
  await finishRefresh(f);
  f.unmount();
  const reopened = f.render();
  assert.equal(f.requests.length, 2);
  assert.equal(f.animations.length, 1);
  assert.equal(reopened.nodes.some(n => n.props['data-session-id'] === fakeItem.id), true);
  assert.equal(reopened.nodes.find(n => n.props.role === 'table').props['aria-busy'], true);
  f.answer(1, true, []); await tick();
  assert.equal(f.render().nodes.some(n => n.props.className === 'sm-empty'), true);
  await finishRefresh(f);
});

test('a stored list cache paints rows on the first frame before any response', async () => {
  const storage = { 'dsh-archive-sessions:list-cache:v1': JSON.stringify({ v: 1, at: 1700000000000, items: [fakeItem] }) };
  const f = fixture(false, { storage });
  const opening = f.render();
  assert.equal(f.requests.length, 1, 'entry still asks for a fresh list');
  assert.equal(opening.nodes.some(n => n.props['data-session-id'] === fakeItem.id), true, 'cached rows are already in the first paint');
  assert.equal(opening.nodes.find(n => n.props.role === 'table').props['aria-busy'], true);
  const fresh = { ...fakeItem, title: 'Fresh title' };
  f.answer(0, true, [fresh]); await tick();
  assert.equal(f.render().nodes.some(n => n.props['data-session-id'] === fakeItem.id), true);
  assert.equal(JSON.parse(f.storage['dsh-archive-sessions:list-cache:v1']).items[0].title, 'Fresh title');
  await finishRefresh(f);
});

test('the startup prefetch shares its in-flight list read with the page and fills the stored cache', async () => {
  const storage = {};
  const f = fixture(false, { prefetch: true, storage });
  assert.equal(f.requests.length, 1, 'prefetch starts one list read');
  const opening = f.render();
  assert.equal(f.requests.length, 1, 'the page entry shares the in-flight prefetch instead of starting another');
  assert.equal(opening.nodes.some(n => n.props.role === 'table'), false, 'nothing invented before the first response');
  f.answer(0, true, [fakeItem]); await tick();
  assert.equal(f.render().nodes.some(n => n.props['data-session-id'] === fakeItem.id), true);
  assert.equal(JSON.parse(f.storage['dsh-archive-sessions:list-cache:v1']).items[0].id, fakeItem.id);
  await finishRefresh(f);
});

test('a malformed successful envelope does not render a misleading empty state', async () => {
  const f = fixture(); f.render();
  f.answer(0, true, null); await tick();
  const rejected = f.render();
  assert.equal(rejected.nodes.some(n => n.props.role === 'table'), false);
  assert.equal(rejected.nodes.some(n => n.children.includes('loadFailedinvalidList')), true);
  await finishRefresh(f);
});
