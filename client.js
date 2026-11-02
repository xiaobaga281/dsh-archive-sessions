window.__ModuleLoader__.load({
  id: '@local/dsh-session-manager',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PLUGIN_ID = '@local/dsh-session-manager';
    const NS = 'dsh-session-manager';

    const dicts = {
      zh: {
        nav: '会话管理',
        desc: '搜索、多选已归档的会话记录，并恢复或永久删除。未归档的会话不显示。',
        refresh: '刷新',
        searchPlaceholder: '在已归档会话中搜索标题、工作目录或会话 ID…',
        colSession: '会话',
        colWorkspace: '工作目录',
        colCreated: '创建时间',
        colSize: '大小',
        badgeArchived: '已归档',
        badgeRunning: '驻留内存',
        badgePinned: '已固定',
        selectAll: '全选',
        selected: '已选择 {n} 条',
        totalLine: '共 {n} 条，占用 {size}',
        restore: '恢复',
        remove: '删除',
        confirmTitle: '确认永久删除 {n} 条会话记录（{size}）？此操作不可恢复。',
        confirm: '确认删除',
        cancel: '取消',
        empty: '没有已归档的会话记录',
        loading: '加载中…',
        loadFailed: '加载失败：',
        busy: '处理中…',
        summary: '成功 {ok} 项，失败 {fail} 项',
        freed: '，释放 {size}',
        queued: '{n} 条已删除；界面残留将在下次启动应用时自动清除',
        pendingLine: '{n} 条记录已删除，残留的空列表项将在下次启动应用时自动清除',
        reasonLive: '会话正在运行，请先停止后再删除',
        reasonAgent: '智能体正在运行',
        reasonNoStorage: '记录不存在（可能已被删除）',
        reasonInvalid: '无效的会话 ID',
        reasonBusy: '删除失败，请重试',
      },
      en: {
        nav: 'Session Manager',
        desc: 'Search and multi-select archived session records, then restore or permanently delete them. Unarchived sessions are not shown.',
        refresh: 'Refresh',
        searchPlaceholder: 'Search archived sessions by title, workspace, or session id…',
        colSession: 'Session',
        colWorkspace: 'Workspace',
        colCreated: 'Created',
        colSize: 'Size',
        badgeArchived: 'Archived',
        badgeRunning: 'In memory',
        badgePinned: 'Pinned',
        selectAll: 'Select all',
        selected: '{n} selected',
        totalLine: '{n} records, {size}',
        restore: 'Restore',
        remove: 'Delete',
        confirmTitle: 'Permanently delete {n} session records ({size})? This cannot be undone.',
        confirm: 'Delete',
        cancel: 'Cancel',
        empty: 'No archived sessions',
        loading: 'Loading…',
        loadFailed: 'Failed to load: ',
        busy: 'Working…',
        summary: '{ok} succeeded, {fail} failed',
        freed: ', freed {size}',
        queued: '{n} deleted; leftover empty list entries clear themselves on the next app start',
        pendingLine: '{n} deleted — leftover empty list entries clear themselves the next time the app starts',
        reasonLive: 'session is running — stop it first',
        reasonAgent: 'agent is running',
        reasonNoStorage: 'record does not exist (possibly already deleted)',
        reasonInvalid: 'invalid session id',
        reasonBusy: 'delete failed — please retry',
      },
    };

    const css = `
.sm-page { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 24px; color: var(--dsw-alias-label-primary); }
.sm-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.sm-title { font-size: 15px; font-weight: 600; }
.sm-desc { font-size: 12px; color: var(--dsw-alias-label-secondary); margin-top: 4px; }
.sm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sm-search { flex: 1 1 220px; min-width: 180px; height: 30px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sm-search:focus { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.sm-btn { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.sm-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.sm-btn:disabled { opacity: 0.45; cursor: default; }
.sm-btn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sm-btn-primary { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }
.sm-status { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sm-status-error { color: var(--dsw-alias-state-error-primary); }
.sm-status-ok { color: var(--dsw-alias-state-success-primary); }
.sm-confirm { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--dsw-radius-md, 12px); border: 1px solid var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); font-size: 13px; }
.sm-table { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md, 12px) !important; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.sm-row { display: grid; grid-template-columns: 34px minmax(200px, 2fr) minmax(150px, 2fr) 140px 84px; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 13px; }
.sm-row:first-child { border-top: 0; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; border-radius: var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px) 0 0; }
.sm-row:last-child { border-radius: 0 0 var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px); }
.sm-cell-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sm-session-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sm-session-id { font-size: 11px; color: var(--dsw-alias-label-secondary); font-family: ui-monospace, Consolas, monospace; }
.sm-cell-path { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-family: ui-monospace, Consolas, monospace; }
.sm-cell-date { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sm-badges { display: inline-flex; gap: 6px; margin-left: 8px; vertical-align: middle; }
.sm-badge { font-size: 10px; line-height: 16px; padding: 0 6px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.sm-badge-archived { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
.sm-badge-running { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.sm-result-detail { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-all; }
.sm-empty { padding: 22px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; border-radius: 0 0 var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px); }
.sm-checkbox { width: 15px; height: 15px; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
`;

    function apiUrl(routePath) {
      const relative = routePath.replace(/^\/+/, '');
      if (typeof document === 'undefined') return `/${relative}`;
      return new URL(relative, document.baseURI).pathname;
    }

    async function getJson(routePath) {
      const response = await fetch(apiUrl(routePath), { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body || body.ok !== true) throw new Error(body?.error ?? `HTTP ${response.status}`);
      return body;
    }

    async function postJson(routePath, payload) {
      const response = await fetch(apiUrl(routePath), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw new Error(body?.error ?? `HTTP ${response.status}`);
      return body;
    }

    function fmtDate(value) {
      if (value === null || value === undefined) return '—';
      const date = new Date(typeof value === 'number' ? value : String(value));
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
    }

    function fmtBytes(value) {
      const bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0;
      if (bytes <= 0) return '—';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function badge(t, kind, label) {
      return h('span', { className: `sm-badge sm-badge-${kind}` }, label);
    }

    /**
     * Last list result, kept across mounts of the settings section. Re-entering
     * the page paints this immediately and refreshes in the background, so the
     * archived list never flashes an empty frame first.
     */
    const listCache = { items: [], totalBytes: 0, at: 0 };

    function SessionManagerPage({ t }) {
      const [items, setItems] = React.useState(() => listCache.items);
      const [loading, setLoading] = React.useState(listCache.at === 0);
      const [loaded, setLoaded] = React.useState(listCache.at > 0);
      const [loadError, setLoadError] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [selected, setSelected] = React.useState(() => new Set());
      const [busy, setBusy] = React.useState(false);
      const [confirming, setConfirming] = React.useState(false);
      const [result, setResult] = React.useState(null);
      const [totalBytes, setTotalBytes] = React.useState(listCache.totalBytes);

      const refresh = React.useCallback(async (options = {}) => {
        // A silent refresh repaints from data already on screen, so returning to
        // this page never shows an empty frame before the response lands.
        const silent = options.silent === true;
        if (!silent) setLoading(true);
        setLoadError(null);
        try {
          const body = await getJson('/session-manager/list');
          const next = Array.isArray(body.items) ? body.items : [];
          const bytes = typeof body.totalBytes === 'number' ? body.totalBytes : 0;
          listCache.items = next;
          listCache.totalBytes = bytes;
          listCache.at = Date.now();
          setItems(next);
          setTotalBytes(bytes);
          setLoaded(true);
          const alive = new Set(next.map((item) => item.id));
          setSelected((prev) => {
            const kept = new Set([...prev].filter((id) => alive.has(id)));
            return kept.size === prev.size ? prev : kept;
          });
        } catch (error) {
          setLoadError(String(error?.message ?? error));
        } finally {
          setLoading(false);
        }
      }, []);

      React.useEffect(() => {
        refresh({ silent: listCache.at > 0 });
      }, [refresh]);

      const pendingItems = React.useMemo(
        () => items.filter((item) => item.archived === true && item.pendingDelete === true),
        [items],
      );

      const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase();
        return items.filter((item) => {
          // The page manages archived sessions only: unarchived records never
          // show. A record already queued for deletion is hidden too — it will
          // disappear from disk once the app exits, and showing it as a live row
          // would imply this page could still act on it.
          if (item.archived !== true) return false;
          if (item.pendingDelete === true) return false;
          if (needle.length === 0) return true;
          return [item.title, item.cwd, item.id]
            .filter((value) => typeof value === 'string' && value.length > 0)
            .some((value) => value.toLowerCase().includes(needle));
        });
      }, [items, query]);

      const selectedCount = selected.size;
      const allVisibleSelected = visible.length > 0 && visible.every((item) => selected.has(item.id));
      const selectedBytes = items.reduce(
        (sum, item) => (selected.has(item.id) ? sum + (typeof item.bytes === 'number' ? item.bytes : 0) : sum),
        0,
      );

      const toggle = (id) => {
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      };

      const toggleAll = () => {
        setSelected((prev) => {
          if (visible.length > 0 && visible.every((item) => prev.has(item.id))) {
            const next = new Set(prev);
            for (const item of visible) next.delete(item.id);
            return next;
          }
          const next = new Set(prev);
          for (const item of visible) next.add(item.id);
          return next;
        });
      };

      const reasonText = (reason) => {
        if (reason === 'session-running' || reason === 'session-live') return t('reasonLive');
        if (reason === 'agent-running') return t('reasonAgent');
        if (reason === 'storage-not-found') return t('reasonNoStorage');
        if (reason === 'storage-busy') return t('reasonBusy');
        if (reason === 'invalid-session-id') return t('reasonInvalid');
        return reason;
      };

      const runAction = React.useCallback(
        async (route, ids) => {
          if (ids.length === 0 || busy) return;
          setBusy(true);
          setResult(null);
          setConfirming(false);
          try {
            const body = await postJson(`/session-manager/${route}`, { ids });
            const results = Array.isArray(body.results) ? body.results : [];
            const failed = results.filter((entry) => entry.ok !== true);
            const queued = results.filter((entry) => entry.ok === true && entry.pending === true);
            const doneCount = results.length - failed.length - queued.length;
            const lines = [];
            if (queued.length > 0) lines.push(t('queued').replace('{n}', String(queued.length)));
            for (const entry of failed) lines.push(`${entry.id}: ${reasonText(entry.reason)}`);
            setResult({
              tone: failed.length === 0 ? 'ok' : 'warn',
              text: t('summary').replace('{ok}', String(doneCount + queued.length)).replace('{fail}', String(failed.length))
                + (typeof body.freedBytes === 'number' && body.freedBytes > 0
                  ? t('freed').replace('{size}', fmtBytes(body.freedBytes))
                  : ''),
              detail: lines.join('\n'),
            });
          } catch (error) {
            setResult({ tone: 'error', text: `${t('loadFailed')}${String(error?.message ?? error)}`, detail: '' });
          } finally {
            setBusy(false);
            // Repaint from the response that is already on screen: a normal
            // refresh would swap the list for a loading state and back.
            await refresh({ silent: true });
          }
        },
        [busy, refresh, t],
      );

      const toolbar = h(
        'div',
        { className: 'sm-toolbar' },
        h('input', {
          className: 'sm-search',
          type: 'search',
          placeholder: t('searchPlaceholder'),
          value: query,
          onChange: (event) => setQuery(event.target.value),
        }),
        h('span', { className: 'sm-status' }, selectedCount > 0 ? t('selected').replace('{n}', String(selectedCount)) : ''),
        h(
          'button',
          {
            type: 'button',
            className: 'sm-btn',
            disabled: selectedCount === 0 || busy,
            onClick: () => runAction('restore', [...selected]),
          },
          t('restore'),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'sm-btn sm-btn-danger',
            disabled: selectedCount === 0 || busy,
            onClick: () => setConfirming(true),
          },
          t('remove'),
        ),
        h(
          'button',
          { type: 'button', className: 'sm-btn', disabled: loading || busy, onClick: () => refresh() },
          t('refresh'),
        ),
      );

      const confirmBar = confirming
        ? h(
            'div',
            { className: 'sm-confirm', role: 'alert' },
            h('span', {}, t('confirmTitle')
              .replace('{n}', String(selectedCount))
              .replace('{size}', fmtBytes(selectedBytes))),
            h(
              'button',
              {
                type: 'button',
                className: 'sm-btn sm-btn-primary sm-btn-danger',
                disabled: busy,
                onClick: () => runAction('delete', [...selected]),
              },
              t('confirm'),
            ),
            h('button', { type: 'button', className: 'sm-btn', onClick: () => setConfirming(false) }, t('cancel')),
          )
        : null;

      const headerRow = h(
        'div',
        { className: 'sm-row' },
        h('input', {
          className: 'sm-checkbox',
          type: 'checkbox',
          'aria-label': t('selectAll'),
          checked: allVisibleSelected,
          onChange: toggleAll,
        }),
        h('div', {}, t('colSession')),
        h('div', {}, t('colWorkspace')),
        h('div', {}, t('colCreated')),
        h('div', {}, t('colSize')),
      );

      const rows = visible.map((item) =>
        h(
          'div',
          { key: item.id, className: 'sm-row' },
          h('input', {
            className: 'sm-checkbox',
            type: 'checkbox',
            'aria-label': item.title ?? item.id,
            checked: selected.has(item.id),
            onChange: () => toggle(item.id),
          }),
          h(
            'div',
            { className: 'sm-cell-main' },
            h('div', { className: 'sm-session-title' }, item.title ?? item.id),
            h(
              'div',
              {},
              h('span', { className: 'sm-session-id' }, item.id),
              h(
                'span',
                { className: 'sm-badges' },
                item.archived ? badge(t, 'archived', t('badgeArchived')) : null,
                item.live ? badge(t, 'running', t('badgeRunning')) : null,
                item.pinned ? badge(t, 'pinned', t('badgePinned')) : null,
              ),
            ),
          ),
          h('div', { className: 'sm-cell-path', title: item.cwd ?? undefined }, item.cwd ?? '—'),
          h('div', { className: 'sm-cell-date' }, fmtDate(item.createdAt)),
          h('div', { className: 'sm-cell-date' }, fmtBytes(item.bytes)),
        ),
      );

      // Inline geometry is the safety net: it survives any global CSS that
      // flattens class-based radii, so the container always reads rounded.
      const tableStyle = { borderRadius: 'var(--dsw-radius-md, 12px)', overflow: 'hidden' };
      // Nothing is painted before the first response (or the cached paint):
      // rendering the empty state here is exactly what flashed on entry.
      const ready = loaded || items.length > 0;
      const body = !ready
        ? null
        : visible.length === 0
          ? h('div', { className: 'sm-table', style: tableStyle }, headerRow, h('div', { className: 'sm-empty' }, t('empty')))
          : h('div', { className: 'sm-table', style: tableStyle }, headerRow, ...rows);

      const statusLine = !ready && loading
        ? h('span', { className: 'sm-status' }, t('loading'))
        : busy
          ? h('span', { className: 'sm-status' }, t('busy'))
          : null;

      return h(
        'div',
        { className: 'sm-page' },
        h(
          'div',
          { className: 'sm-head' },
          h(
            'div',
            {},
            h('div', { className: 'sm-title' }, t('nav')),
            h('div', { className: 'sm-desc' }, t('desc')),
          ),
          statusLine,
        ),
        loadError ? h('div', { className: 'sm-status sm-status-error' }, `${t('loadFailed')}${loadError}`) : null,
        toolbar,
        visible.length > 0
          ? h('div', { className: 'sm-status' }, t('totalLine')
            .replace('{n}', String(visible.length))
            .replace('{size}', fmtBytes(totalBytes)))
          : null,
        pendingItems.length > 0
          ? h(
              'div',
              { className: 'sm-status' },
              t('pendingLine').replace('{n}', String(pendingItems.length)),
            )
          : null,
        confirmBar,
        result
          ? h(
              'div',
              { className: `sm-status ${result.tone === 'error' ? 'sm-status-error' : result.tone === 'ok' ? 'sm-status-ok' : ''}` },
              h('div', {}, result.text),
              result.detail.length > 0 ? h('div', { className: 'sm-result-detail' }, result.detail) : null,
            )
          : null,
        body,
      );
    }

    /**
     * The settings shell picks nav glyphs from a closed list of section ids and
     * falls back to its gear for every other section, so a third-party section
     * cannot pass an icon through `settings.section`. Claim the nav row whose
     * visible text equals this plugin's current label and swap the fallback
     * gear for the plugin's own line-style chat-list mark (the same mask
     * technique the market and other settings plugins use). Re-read on every
     * sync so a locale switch keeps label and glyph consistent.
     */
    const NAV_ICON_MARKER = 'data-dsh-session-manager-nav-icon';
    const NAV_ROW_SELECTOR = '[role="dialog"] nav button';

    function navIconSvg() {
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">'
        + '<path d="M2.2 2.8h11.6a1.2 1.2 0 0 1 1.2 1.2v6.4a1.2 1.2 0 0 1-1.2 1.2H7.6L4.4 14.6v-3H2.2A1.2 1.2 0 0 1 1 10.4V4a1.2 1.2 0 0 1 1.2-1.2z" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/>'
        + '<path d="M4.4 6.1h7.2M4.4 8.5h4.4" stroke="#000" stroke-width="1.4" stroke-linecap="round"/>'
        + '</svg>';
    }

    function navIconCss(maskUrl) {
      return [
        `[${NAV_ICON_MARKER}] > svg { display: none; }`,
        `[${NAV_ICON_MARKER}]::before {`,
        "  content: '';",
        '  flex: none;',
        '  width: 16px;',
        '  height: 16px;',
        '  background-color: currentColor;',
        `  -webkit-mask-image: url("${maskUrl}");`,
        `  mask-image: url("${maskUrl}");`,
        '  -webkit-mask-repeat: no-repeat;',
        '  mask-repeat: no-repeat;',
        '  -webkit-mask-position: center;',
        '  mask-position: center;',
        '  -webkit-mask-size: 16px 16px;',
        '}',
      ].join('\n');
    }

    function installSettingsNavIcon(ctx, resolveLabel) {
      if (typeof document === 'undefined') return;
      ctx.effect(() => {
        const tag = document.createElement('style');
        tag.dataset.plugin = PLUGIN_ID;
        tag.dataset.pluginCss = 'dsh-session-manager/nav-icon';
        tag.textContent = navIconCss(`data:image/svg+xml,${encodeURIComponent(navIconSvg())}`);
        document.head.appendChild(tag);
        let disposed = false;
        let scheduled = false;
        const sync = () => {
          scheduled = false;
          if (disposed) return;
          const wanted = String(resolveLabel() ?? '').trim();
          for (const row of document.querySelectorAll(NAV_ROW_SELECTOR)) {
            const own = wanted.length > 0 && String(row.textContent ?? '').trim() === wanted;
            if (own) row.setAttribute(NAV_ICON_MARKER, '');
            else row.removeAttribute(NAV_ICON_MARKER);
          }
        };
        const schedule = () => {
          if (scheduled || disposed) return;
          scheduled = true;
          queueMicrotask(sync);
        };
        sync();
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        return () => {
          disposed = true;
          observer.disconnect();
          for (const row of document.querySelectorAll(`[${NAV_ICON_MARKER}]`)) row.removeAttribute(NAV_ICON_MARKER);
          tag.remove();
        };
      }, 'dsh-session-manager: settings nav icon');
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dicts), 'dsh-session-manager: dictionaries');
        ctx.effect(() => {
          const style = document.createElement('style');
          style.dataset.plugin = PLUGIN_ID;
          style.dataset.pluginCss = 'dsh-session-manager/main';
          style.textContent = css;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'dsh-session-manager: styles');
        const t = ctx.locale.bind(NS);
        installSettingsNavIcon(ctx, () => t('nav'));
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'session-manager',
          order: 50,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({ t }),
        }, () => h(SessionManagerPage, { t })));
      },
    };
  },
});
