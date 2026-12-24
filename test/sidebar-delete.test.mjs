import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function createHarness(options = {}) {
  const sessionId = 'session-slow-1';
  const byId = { [sessionId]: { id: sessionId, title: 'Slow row', retainedBy: { mainView: options.wasMain ? 1 : 0 } } };
  const deleteRequests = [];
  const refreshCalls = [];
  const toasts = [];
  const startedSessions = [];
  let registeredMenu;
  const overlays = [];

  const react = (() => {
    const instances = new Map();
    let current, cursor = 0, pending = [];
    const api = {
      createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children: children.flat(Infinity) } }),
      useState(initial) {
        const inst = current.inst, i = cursor++;
        if (!(i in inst.cells)) inst.cells[i] = typeof initial === 'function' ? initial() : initial;
        return [inst.cells[i], (value) => {
          const next = typeof value === 'function' ? value(inst.cells[i]) : value;
          if (!Object.is(next, inst.cells[i])) { inst.cells[i] = next; inst.render(); }
        }];
      },
      useRef(initial) {
        const i = cursor++;
        if (!(i in current.inst.cells)) current.inst.cells[i] = { current: initial };
        return current.inst.cells[i];
      },
      useMemo(f) { cursor++; return f(); },
      useCallback(f) { cursor++; return f(); },
      useEffect(f, deps) {
        const inst = current.inst, i = cursor++;
        const prev = inst.cells[i];
        const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => !Object.is(d, prev.deps[k]));
        if (changed) {
          inst.cells[i] = { deps };
          pending.push({ inst, i, f });
        }
      },
    };
    function mount(type, props, key) {
      let inst = instances.get(key);
      if (!inst) {
        inst = { cells: [], render: null };
        instances.set(key, inst);
      }
      const prev = current;
      const prevCursor = cursor;
      current = { inst };
      cursor = 0;
      const out = type(props);
      current = prev;
      cursor = prevCursor;
      return out;
    }
    function resolve(node, key) {
      if (node === null || node === undefined || node === false || node === true) return null;
      if (Array.isArray(node)) return node.map((child, i) => resolve(child, `${key}.${i}`)).filter(Boolean);
      if (typeof node !== 'object') return node;
      if (typeof node.type === 'function') {
        const instanceKey = `${key}:${node.type.name || 'component'}`;
        let currentInstKey = instanceKey;
        const inst = instances.get(instanceKey) || { cells: [], render: null };
        instances.set(instanceKey, inst);
        inst.render = () => {};
        const rendered = mount(node.type, node.props, instanceKey);
        return resolve(rendered, `${instanceKey}>`);
      }
      return {
        type: node.type,
        props: {
          ...node.props,
          children: (node.props.children || []).map((child, i) => resolve(child, `${key}/${String(node.type)}.${i}`)).filter(Boolean),
        },
      };
    }
    function flushEffects() {
      const batch = pending;
      pending = [];
      for (const item of batch) {
        const cleanup = item.f();
        if (typeof cleanup === 'function') {
          item.inst.cleanups ??= new Map();
          item.inst.cleanups.set(item.i, cleanup);
        }
      }
    }
    return { api, resolve, flushEffects };
  })();

  const window = {
    __ModuleLoader__: { load: (value) => { window.__factory = value.factory; } },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
  };
  const timers = [];
  vm.runInNewContext(source, {
    window,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    console,
    fetch(path, opts) {
      if (path === '/session-manager/delete-animation') {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, motion: 'none' }) });
      }
      assert.equal(path, '/session-manager/delete');
      assert.equal(opts.method, 'POST');
      const req = deferred();
      deleteRequests.push(req);
      return req.promise;
    },
  });

  const ctx = {
    locale: { bind: () => (key) => key, getLocale: () => ({ active: 'zh' }), register: () => {} },
    effect(f, label) {
      if (label === 'dsh-archive-sessions: styles' || label === 'dsh-archive-sessions: list prefetch') return;
      return f();
    },
    on() { return () => {}; },
    slots: {
      inject: (_, f) => f(),
      register: (spec, render) => {
        if (spec.name === 'shell.overlay') overlays.push(render);
        return () => {};
      },
    },
    contextMenus: {
      register(menu) {
        if (menu.id === 'dsh-archive-sessions.delete') registeredMenu = menu;
        return () => {};
      },
    },
    sessions: {
      list: { getSnapshot: () => ({ byId }) },
      handleSessionRemoved(id) { delete byId[id]; },
      refresh() {
        const d = deferred();
        refreshCalls.push(d);
        return d.promise.then(() => {
          if (options.restoreOnRefresh) byId[sessionId] = { id: sessionId, title: 'Slow row', retainedBy: { mainView: 0 } };
        });
      },
    },
    uiWorkspace: { startSession() { startedSessions.push(Date.now()); } },
  };

  const instance = window.__factory((name) => {
    assert.equal(name, 'react');
    return react.api;
  });
  instance.apply(ctx);

  function renderOverlay() {
    const tree = react.resolve({ type: 'div', props: { children: overlays.map((render) => render()) } }, 'shell');
    react.flushEffects();
    return tree;
  }

  function findAll(node, predicate, out = []) {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) { for (const item of node) findAll(item, predicate, out); return out; }
    if (predicate(node)) out.push(node);
    for (const child of node.props?.children || []) findAll(child, predicate, out);
    return out;
  }

  const openPrompt = () => {
    const items = registeredMenu.resolve({ sessionId, displayTitle: 'Slow row' });
    items[0].run();
  };
  const confirmButton = () => {
    const tree = renderOverlay();
    const buttons = findAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sm-modal-btn-danger'));
    return { tree, button: buttons[0] };
  };

  return {
    sessionId, byId, deleteRequests, refreshCalls, startedSessions, timers,
    openPrompt, confirmButton, renderOverlay, findAll, react,
    answerDelete(index, body, status = 200) {
      deleteRequests[index].resolve({ ok: status >= 200 && status < 300, status, json: async () => body });
    },
  };
}

test('sidebar confirm closes the dialog and removes the row immediately, without waiting for delete or refresh', async () => {
  const h = createHarness({ wasMain: true });
  h.openPrompt();
  const { tree: before, button } = h.confirmButton();
  assert.ok(button, 'confirm button renders');
  assert.equal(h.findAll(before, (n) => n.props['data-state'] === 'open').length > 0, true);

  const start = performance.now();
  button.props.onClick();

  // Synchronously, before a single network tick:
  assert.equal(h.byId[h.sessionId], undefined, 'row is removed from the sidebar list on the confirm click itself');
  assert.equal(h.startedSessions.length, 1, 'open main session switches to a fresh draft immediately');
  const { tree: after, button: closingBtn } = h.confirmButton();
  assert.equal(h.findAll(after, (n) => n.props['data-state'] === 'closing').length > 0, true, 'dialog enters its normal closing fade immediately');
  assert.equal(closingBtn.props.disabled, undefined, 'dialog is not stuck in a busy state while the backend works');
  assert.equal(h.deleteRequests.length, 1, 'delete request is sent in the background');
  assert.equal(h.refreshCalls.length, 0, 'no full session-list refresh blocks the close');
  assert.ok(performance.now() - start < 50, 'confirm handling itself is milliseconds, not backend-bound');

  // Backend is still slow (500 ms+): closing fade timer fires while delete is in flight.
  for (const timer of h.timers.splice(0)) timer.fn();
  const { tree: gone } = h.confirmButton();
  assert.equal(h.findAll(gone, (n) => n.props['data-state']).length, 0, 'dialog unmounts after its 200 ms fade without needing the delete response');

  // Now the backend finishes, but refresh is still pending: the success toast must not wait for refresh.
  h.answerDelete(0, { ok: true, freedBytes: 2048, warnings: [], results: [{ id: h.sessionId, ok: true }] });
  await tick();
  await tick();
  assert.equal(h.refreshCalls.length, 1, 'background catalog refresh starts after confirmed delete');
  const toasts = h.findAll(h.renderOverlay(), (n) => typeof n.props.className === 'string' && n.props.className.includes('sm-feedback-toast'));
  assert.equal(toasts.length, 1, 'success toast renders before the slow refresh resolves');
  assert.equal(toasts[0].props['data-tone'], 'ok');
  for (const req of h.refreshCalls) req.resolve();
  await tick();
});

test('a refused sidebar delete restores the row in the background and reports the error toast', async () => {
  const h = createHarness({ wasMain: false, restoreOnRefresh: true });
  h.openPrompt();
  h.confirmButton().button.props.onClick();
  assert.equal(h.byId[h.sessionId], undefined, 'row leaves optimistically');

  h.answerDelete(0, { ok: false, warnings: [], results: [{ id: h.sessionId, ok: false, reason: 'session-running' }] });
  await tick();
  await tick();
  assert.equal(h.refreshCalls.length, 1, 'failed delete triggers a catalog refresh to restore the row');
  assert.equal(h.byId[h.sessionId] === undefined, true, 'row stays hidden until the refresh responds');
  h.refreshCalls[0].resolve();
  await tick();
  assert.ok(h.byId[h.sessionId], 'row reappears once the refresh confirms it still exists');
  const errors = h.findAll(h.renderOverlay(), (n) => n.props?.['data-tone'] === 'error');
  assert.equal(errors.length, 1, 'error toast is shown to explain why the row came back');
});

test('repeated clicks on confirm never send duplicate delete requests', async () => {
  const h = createHarness({ wasMain: false });
  h.openPrompt();
  const btn = h.confirmButton().button;
  btn.props.onClick();
  btn.props.onClick();
  assert.equal(h.deleteRequests.length, 1);
});