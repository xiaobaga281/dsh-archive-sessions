window.__ModuleLoader__.load({
  id: 'dsh-archive-sessions',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PLUGIN_ID = 'dsh-archive-sessions';
    const NS = 'dsh-archive-sessions';
    const SECTION_ID = 'session-manager';

    const dicts = {
      zh: {
        nav: '会话管理',
        desc: '搜索已归档的会话，恢复或永久删除。',
        refresh: '刷新',
        searchPlaceholder: '搜索已归档会话…',
        colSession: '会话',
        colWorkspace: '工作目录',
        colCreated: '创建时间',
        colSize: '大小',
        sortHint: '点击切换排序',
        badgeRunning: '驻留内存',
        badgePinned: '已固定',
        selectAll: '全选',
        selected: '已选择 {n} 条',
        selectedHidden: '（{n} 条未在当前列表显示）',
        totalLine: '共 {n} 条，占用 {size}',
        restore: '恢复',
        remove: '删除',
        confirmTitle: '确认永久删除 {n} 条会话记录（{size}）？此操作不可恢复。',
        confirm: '确认删除',
        cancel: '取消',
        empty: '没有已归档的会话记录',
        noMatch: '没有匹配的记录',
        loading: '加载中…',
        loadFailed: '加载失败：',
        busy: '处理中…',
        summary: '成功 {ok} 项，失败 {fail} 项',
        freed: '，释放 {size}',
        queued: '{n} 条已删除并释放磁盘：会话仍驻留内存，侧栏那一行将在下次启动应用时清除',
        pendingLine: '{n} 条已删除，侧栏记录将在下次启动应用时清除',
        warningsLine: '{n} 处清理未完成（日志已删除，不影响结果）：',
        stepUnpin: '取消固定',
        stepMembership: '移出工作区列表',
        stepProjection: '清理投影缓存',
        stepArchive: '清除归档记录',
        stepLog: '删除日志文件',
        reasonLive: '会话正在运行，请先停止后再删除',
        reasonNotArchived: '该会话未归档，本页不处理',
        reasonInvalid: '无效的会话 ID',
      },
      en: {
        nav: 'Session Manager',
        desc: 'Search archived sessions, then restore or permanently delete them.',
        refresh: 'Refresh',
        searchPlaceholder: 'Search archived sessions…',
        colSession: 'Session',
        colWorkspace: 'Workspace',
        colCreated: 'Created',
        colSize: 'Size',
        sortHint: 'Click to sort',
        badgeRunning: 'In memory',
        badgePinned: 'Pinned',
        selectAll: 'Select all',
        selected: '{n} selected',
        selectedHidden: ' ({n} not shown in the current list)',
        totalLine: '{n} records, {size}',
        restore: 'Restore',
        remove: 'Delete',
        confirmTitle: 'Permanently delete {n} session records ({size})? This cannot be undone.',
        confirm: 'Delete',
        cancel: 'Cancel',
        empty: 'No archived sessions',
        noMatch: 'No matching records',
        loading: 'Loading…',
        loadFailed: 'Failed to load: ',
        busy: 'Working…',
        summary: '{ok} succeeded, {fail} failed',
        freed: ', freed {size}',
        queued: '{n} deleted, disk freed: the Session is still held in memory, so its sidebar row clears on the next app start',
        pendingLine: '{n} deleted — their sidebar rows clear on the next app start',
        warningsLine: '{n} cleanup step(s) did not finish (the log is gone; the result stands):',
        stepUnpin: 'unpin',
        stepMembership: 'workspace membership',
        stepProjection: 'projection cache',
        stepArchive: 'archive entry',
        stepLog: 'log file',
        reasonLive: 'session is running — stop it first',
        reasonNotArchived: 'session is not archived — this page does not manage it',
        reasonInvalid: 'invalid session id',
      },
    };

    const css = `
.sm-page { display: flex; flex-direction: column; gap: 14px; padding: 4px 2px 24px; color: var(--dsw-alias-label-primary); }
.sm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sm-title { font-size: 20px; line-height: 1.25; font-weight: 600; letter-spacing: 0; }
.sm-desc { margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.5; }
.sm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sm-search { flex: 1 1 260px; min-width: 180px; height: 32px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; outline: none; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sm-search::placeholder { color: var(--dsw-alias-label-tertiary); }
.sm-search:focus { border-color: var(--dsw-alias-border-l3); }
.sm-btn { height: 32px; padding: 0 13px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; white-space: nowrap; }
.sm-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-bg-layer-3), var(--dsw-alias-label-primary) 8%); }
.sm-btn:disabled { opacity: .42; cursor: default; }
.sm-btn:focus-visible, .sm-sort:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sm-btn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-2); }
.sm-btn-danger:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3); }
.sm-btn-danger-fill { border-color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-inverted, #fff); font-weight: 600; }
.sm-btn-danger-fill:hover:not(:disabled) { background: var(--dsw-alias-state-error-secondary); border-color: var(--dsw-alias-state-error-secondary); }
.sm-status { min-height: 18px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sm-status-error { color: var(--dsw-alias-state-error-primary); }
.sm-status-warn { color: var(--dsw-alias-state-warn-primary); }
.sm-status-ok { color: var(--dsw-alias-state-success-primary); }
.sm-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--dsw-radius-md, 12px); border: 1px solid var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sm-confirm > span { flex: 1 1 280px; line-height: 1.5; }
.sm-table { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md, 12px) !important; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.sm-row { display: grid; grid-template-columns: 30px minmax(0, 2fr) minmax(0, 1.55fr) minmax(112px, max-content) minmax(72px, max-content); align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 13px; }
.sm-row-head { border-top: 0; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); font-size: 12px; border-radius: var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px) 0 0; }
.sm-row-body:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sm-row-body[data-selected] { background: var(--dsw-alias-bg-layer-3); }
.sm-row-body:last-child { border-radius: 0 0 var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px); }
.sm-cell-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sm-session-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sm-session-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.sm-session-id { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-family: ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-badges { display: inline-flex; flex: none; gap: 6px; }
.sm-cell-path { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-date { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-num { text-align: right; font-variant-numeric: tabular-nums; }
.sm-badges { display: inline-flex; gap: 6px; margin-left: 8px; vertical-align: middle; }
.sm-badge { font-size: 10px; line-height: 16px; padding: 0 6px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.sm-badge-running { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.sm-sort { display: inline-flex; align-items: center; justify-content: flex-start; gap: 5px; width: 100%; box-sizing: border-box; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.sm-sort:hover { color: var(--dsw-alias-label-primary); }
.sm-sort-end { justify-content: flex-end; }
.sm-sort-icon { flex: none; width: 12px; height: 12px; color: var(--dsw-alias-label-tertiary); opacity: .38; transition: transform .15s ease, opacity .15s ease, color .15s ease; }
.sm-sort[data-active='true'] .sm-sort-icon { opacity: .9; color: var(--dsw-alias-label-primary); }
.sm-sort[data-dir='asc'] .sm-sort-icon { transform: rotate(180deg); }
.sm-result-detail { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-all; }
.sm-empty { padding: 28px 16px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; border-radius: 0 0 var(--dsw-radius-md, 12px) var(--dsw-radius-md, 12px); }
.sm-checkbox { appearance: none; -webkit-appearance: none; display: inline-grid; place-content: center; width: 16px; height: 16px; margin: 0; padding: 0; flex: none; vertical-align: middle; border: 1px solid var(--dsw-alias-border-l3); border-radius: 4px; background: transparent; color: var(--dsw-alias-bg-base); cursor: pointer; transition: background-color .12s ease, border-color .12s ease, opacity .12s ease; }
.sm-checkbox:hover:not(:disabled) { border-color: var(--dsw-alias-label-tertiary); }
.sm-checkbox:checked, .sm-checkbox:indeterminate { background: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-label-primary); }
.sm-checkbox::after { content: ''; width: 8px; height: 4px; border-left: 1.8px solid currentColor; border-bottom: 1.8px solid currentColor; transform: translateY(-1px) rotate(-45deg) scale(0); transition: transform .1s ease; }
.sm-checkbox:checked::after { transform: translateY(-1px) rotate(-45deg) scale(1); }
.sm-checkbox:indeterminate::after { width: 8px; height: 1.8px; border: 0; border-radius: 99px; background: currentColor; transform: translateY(0) scale(1); }
.sm-checkbox:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.sm-checkbox:disabled { opacity: .35; cursor: default; }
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
      // A per-id outcome list is the only shape this page can report; anything
      // else means the request failed before it reached the ids, and reading it
      // as "0 succeeded, 0 failed" would show a failed call as a clean no-op.
      if (!Array.isArray(body.results)) throw new Error(body.error ?? 'malformed-response');
      return body;
    }

    /** `locale` is the DSH language id, so dates follow the UI, not the browser. */
    function fmtDate(value, locale) {
      if (value === null || value === undefined) return '—';
      const date = new Date(typeof value === 'number' ? value : String(value));
      if (Number.isNaN(date.getTime())) return String(value);
      const tag = locale === 'zh' ? 'zh-CN' : locale;
      try {
        return date.toLocaleString(tag, {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit',
        });
      } catch {
        return date.toLocaleString();
      }
    }

    function fmtBytes(value) {
      const bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0;
      if (bytes <= 0) return '—';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }

    function badge(kind, label) {
      return h('span', { className: `sm-badge sm-badge-${kind}` }, label);
    }

    function num(value) {
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    }

    /**
     * Last list result and the chosen sort, kept across mounts of the settings
     * section. Re-entering the page paints this immediately and refreshes in the
     * background, so the archived list never flashes an empty frame first.
     */
    const listCache = { items: [], at: 0 };
    const viewState = { sort: { key: 'created', dir: 'desc' } };

    function SessionManagerPage({ t, localeId, refreshSessions }) {
      const [items, setItems] = React.useState(() => listCache.items);
      const [loading, setLoading] = React.useState(listCache.at === 0);
      const [loaded, setLoaded] = React.useState(listCache.at > 0);
      const [loadError, setLoadError] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [selected, setSelected] = React.useState(() => new Set());
      const [busy, setBusy] = React.useState(false);
      const [confirming, setConfirming] = React.useState(false);
      const [result, setResult] = React.useState(null);
      const [sort, setSort] = React.useState(() => viewState.sort);
      const selectAllRef = React.useRef(null);
      const cancelRef = React.useRef(null);

      React.useEffect(() => {
        viewState.sort = sort;
      }, [sort]);

      const refresh = React.useCallback(async (options = {}) => {
        // A silent refresh repaints from data already on screen, so returning to
        // this page never shows an empty frame before the response lands.
        const silent = options.silent === true;
        if (!silent) setLoading(true);
        setLoadError(null);
        try {
          const body = await getJson('/session-manager/list');
          const next = Array.isArray(body.items) ? body.items : [];
          listCache.items = next;
          listCache.at = Date.now();
          setItems(next);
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

      /** Rows in the chosen order; the largest or newest is what people come for. */
      const sorted = React.useMemo(() => {
        const rows = [...visible];
        const direction = sort.dir === 'asc' ? 1 : -1;
        rows.sort((left, right) => {
          const a = sort.key === 'size' ? num(left.bytes) : num(left.createdAt);
          const b = sort.key === 'size' ? num(right.bytes) : num(right.createdAt);
          if (a === b) return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
          return (a - b) * direction;
        });
        return rows;
      }, [visible, sort]);

      const visibleBytes = React.useMemo(
        () => sorted.reduce((sum, item) => sum + num(item.bytes), 0),
        [sorted],
      );

      const selectedCount = selected.size;
      const allVisibleSelected = sorted.length > 0 && sorted.every((item) => selected.has(item.id));
      // A selection survives a search change on purpose (pick rows, narrow the
      // list, pick more), so the count and the listed rows can legitimately
      // disagree. Saying how many are not on screen is what keeps the confirm
      // sentence honest about what the button will delete.
      const hiddenSelected = Math.max(0, selectedCount - sorted.reduce(
        (count, item) => count + (selected.has(item.id) ? 1 : 0),
        0,
      ));
      const selectedBytes = items.reduce(
        (sum, item) => (selected.has(item.id) ? sum + num(item.bytes) : sum),
        0,
      );

      React.useEffect(() => {
        const box = selectAllRef.current;
        if (box) box.indeterminate = selectedCount > 0 && !allVisibleSelected;
      }, [selectedCount, allVisibleSelected]);

      React.useEffect(() => {
        if (!confirming) return;
        // Focus the safe answer: a destructive confirm must not be one Enter away
        // from the click that opened the bar.
        cancelRef.current?.focus?.();
      }, [confirming]);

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
          if (sorted.length > 0 && sorted.every((item) => prev.has(item.id))) {
            const next = new Set(prev);
            for (const item of sorted) next.delete(item.id);
            return next;
          }
          const next = new Set(prev);
          for (const item of sorted) next.add(item.id);
          return next;
        });
      };

      /** A fresh key starts descending: the largest or newest is what people look for. */
      const toggleSort = (key) => {
        setSort((prev) => prev.key === key
          ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
          : { key, dir: 'desc' });
      };

      const reasonText = (reason) => {
        if (reason === 'session-running') return t('reasonLive');
        if (reason === 'not-archived') return t('reasonNotArchived');
        if (reason === 'invalid-session-id') return t('reasonInvalid');
        return reason;
      };

      const stepText = (step) => {
        if (step === 'unpin') return t('stepUnpin');
        if (step === 'membership') return t('stepMembership');
        if (step === 'projection-cache') return t('stepProjection');
        if (step === 'archive-entry') return t('stepArchive');
        if (step === 'log') return t('stepLog');
        return step;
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
            const warnings = Array.isArray(body.warnings) ? body.warnings : [];
            const doneCount = results.length - failed.length - queued.length;
            const lines = [];
            if (queued.length > 0) lines.push(t('queued').replace('{n}', String(queued.length)));
            for (const entry of failed) lines.push(`${entry.id}: ${reasonText(entry.reason)}`);
            if (warnings.length > 0) {
              lines.push(t('warningsLine').replace('{n}', String(warnings.length)));
              for (const warning of warnings) {
                lines.push(`  ${warning.id}: ${stepText(warning.step)} — ${reasonText(warning.reason)}`);
              }
            }
            const clean = failed.length === 0 && warnings.length === 0;
            setResult({
              tone: clean ? 'ok' : 'warn',
              text: t('summary')
                .replace('{ok}', String(doneCount + queued.length))
                .replace('{fail}', String(failed.length))
                + (typeof body.freedBytes === 'number' && body.freedBytes > 0
                  ? t('freed').replace('{size}', fmtBytes(body.freedBytes))
                  : ''),
              detail: lines.join('\n'),
            });
          } catch (error) {
            setResult({ tone: 'error', text: `${t('loadFailed')}${String(error?.message ?? error)}`, detail: '' });
          } finally {
            setBusy(false);
            // The sidebar reads the Client session catalog, not this page's
            // list response. After a successful Host-side delete, refresh that
            // catalog too; otherwise its old summary survives and gets rendered
            // in Ungrouped (membership is gone) until the next app start.
            if (route === 'delete') {
              try {
                await refreshSessions();
              } catch (error) {
                console.warn('dsh-archive-sessions: sidebar refresh failed', error);
              }
            }
            // Repaint from the response that is already on screen: a normal
            // refresh would swap the list for a loading state and back.
            await refresh({ silent: true });
          }
        },
        [busy, refresh, refreshSessions, t],
      );

      const selectionNote = hiddenSelected > 0
        ? t('selectedHidden').replace('{n}', String(hiddenSelected))
        : '';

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
        selectedCount > 0
          ? h('span', { className: 'sm-status' },
            t('selected').replace('{n}', String(selectedCount)) + selectionNote)
          : null,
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
            {
              className: 'sm-confirm',
              role: 'alertdialog',
              'aria-label': t('remove'),
              onKeyDown: (event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                setConfirming(false);
              },
            },
            h('span', {}, t('confirmTitle')
              .replace('{n}', String(selectedCount))
              .replace('{size}', fmtBytes(selectedBytes)) + selectionNote),
            h(
              'button',
              {
                type: 'button',
                className: 'sm-btn sm-btn-danger-fill',
                disabled: busy,
                onClick: () => runAction('delete', [...selected]),
              },
              t('confirm'),
            ),
            h(
              'button',
              { type: 'button', className: 'sm-btn', ref: cancelRef, onClick: () => setConfirming(false) },
              t('cancel'),
            ),
          )
        : null;

      const sortCell = (key, label, alignRight = false) => h(
        'div',
        {
          role: 'columnheader',
          className: alignRight ? 'sm-cell-num' : undefined,
          'aria-sort': sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none',
        },
        h(
          'button',
          {
            type: 'button',
            className: alignRight ? 'sm-sort sm-sort-end' : 'sm-sort',
            title: t('sortHint'),
            'data-active': sort.key === key ? 'true' : 'false',
            'data-dir': sort.key === key ? sort.dir : undefined,
            onClick: () => toggleSort(key),
          },
          label,
          h('svg', {
            className: 'sm-sort-icon',
            width: 12,
            height: 12,
            viewBox: '0 0 12 12',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.4,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true,
          }, h('path', { d: 'M2.5 4.5 6 8l3.5-3.5' })),
        ),
      );

      const headerRow = h(
        'div',
        { className: 'sm-row sm-row-head', role: 'row' },
        h(
          'div',
          { role: 'columnheader' },
          h('input', {
            className: 'sm-checkbox',
            type: 'checkbox',
            ref: selectAllRef,
            'aria-label': t('selectAll'),
            checked: allVisibleSelected,
            disabled: sorted.length === 0,
            onChange: toggleAll,
          }),
        ),
        h('div', { role: 'columnheader' }, t('colSession')),
        h('div', { role: 'columnheader' }, t('colWorkspace')),
        sortCell('created', t('colCreated')),
        sortCell('size', t('colSize'), true),
      );

      const rows = sorted.map((item) =>
        h(
          'div',
          {
            key: item.id,
            className: 'sm-row sm-row-body',
            role: 'row',
            'data-selected': selected.has(item.id) ? '' : undefined,
          },
          h(
            'div',
            { role: 'cell' },
            h('input', {
              className: 'sm-checkbox',
              type: 'checkbox',
              'aria-label': item.title ?? item.id,
              checked: selected.has(item.id),
              onChange: () => toggle(item.id),
            }),
          ),
          h(
            'div',
            { role: 'cell', className: 'sm-cell-main' },
            h('div', { className: 'sm-session-title', title: item.title ?? item.id }, item.title ?? item.id),
            h(
              'div',
              { className: 'sm-session-line' },
              h('span', { className: 'sm-session-id', title: item.id }, item.id),
              h(
                'span',
                { className: 'sm-badges' },
                item.live ? badge('running', t('badgeRunning')) : null,
                item.pinned ? badge('pinned', t('badgePinned')) : null,
              ),
            ),
          ),
          h('div', { role: 'cell', className: 'sm-cell-path', title: item.cwd ?? undefined }, item.cwd ?? '—'),
          h(
            'div',
            { role: 'cell', className: 'sm-cell-date', title: fmtDate(item.createdAt, localeId?.()) },
            fmtDate(item.createdAt, localeId?.()),
          ),
          h('div', { role: 'cell', className: 'sm-cell-date sm-cell-num' }, fmtBytes(item.bytes)),
        ),
      );

      // Inline geometry is the safety net: it survives any global CSS that
      // flattens class-based radii, so the container always reads rounded.
      const tableStyle = { borderRadius: 'var(--dsw-radius-md, 12px)' };
      // Nothing is painted before the first response (or the cached paint):
      // rendering the empty state here is exactly what flashed on entry.
      const ready = loaded || items.length > 0;
      // One box, no scroll container: the columns shrink and truncate instead, so
      // the panel never shows a horizontal scrollbar and never hides a column.
      const table = (content) => h(
        'div',
        {
          className: 'sm-table',
          style: tableStyle,
          role: 'table',
          'aria-label': t('nav'),
          'aria-rowcount': String(sorted.length),
        },
        headerRow,
        ...content,
      );
      const body = !ready
        ? null
        : sorted.length === 0
          ? table([h('div', { className: 'sm-empty' }, query.trim().length > 0 ? t('noMatch') : t('empty'))])
          : table(rows);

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
        sorted.length > 0
          ? h('div', { className: 'sm-status' }, t('totalLine')
            .replace('{n}', String(sorted.length))
            .replace('{size}', fmtBytes(visibleBytes)))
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
              {
                className: `sm-status ${result.tone === 'error'
                  ? 'sm-status-error'
                  : result.tone === 'ok' ? 'sm-status-ok' : 'sm-status-warn'}`,
              },
              h('div', {}, result.text),
              result.detail.length > 0 ? h('div', { className: 'sm-result-detail' }, result.detail) : null,
            )
          : null,
        body,
      );
    }

    /**
     * The settings nav glyph for this section.
     *
     * `settings.section.icon` is the registrant's own seat: the shell matches it
     * by section id, paints the row, and passes `{ size, active }`. Inheriting
     * `currentColor` keeps the mark on the shell's own text color in both themes.
     */
    function NavIcon({ size = 16, active = false }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 1.5 : 1.25,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M2.8 2h10.4a1.4 1.4 0 0 1 1.4 1.4v6.2a1.4 1.4 0 0 1-1.4 1.4H7.7L4.5 13.8V11H2.8a1.4 1.4 0 0 1-1.4-1.4V3.4A1.4 1.4 0 0 1 2.8 2z' }),
        h('path', { d: 'M4.5 5.6h7M4.5 8h4.2' }),
      );
    }

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dicts), 'dsh-archive-sessions: dictionaries');
        ctx.effect(() => {
          const style = document.createElement('style');
          style.dataset.plugin = PLUGIN_ID;
          style.dataset.pluginCss = 'dsh-archive-sessions/main';
          style.textContent = css;
          document.head.appendChild(style);
          return () => style.remove();
        }, 'dsh-archive-sessions: styles');
        const t = ctx.locale.bind(NS);
        const refreshSessions = () => ctx.sessions.refresh();
        // Read at render time: the settings shell re-renders outlets on a locale
        // revision bump, so a thunk follows a language switch without re-registering.
        const localeId = () => {
          try {
            return ctx.locale.getLocale().active;
          } catch {
            return undefined;
          }
        };
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SECTION_ID,
          order: 50,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({ t, localeId, refreshSessions }),
        }, () => h(SessionManagerPage, { t, localeId, refreshSessions }))), 'dsh-archive-sessions: settings section');
        // Registered beside the page and disposed with it: a nav row without its
        // own glyph is exactly the state this exists to avoid. The shell matches
        // by section id and renders this instead of its default glyph.
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: SECTION_ID,
          order: 50,
        }, NavIcon)), 'dsh-archive-sessions: settings nav icon');
      },
    };
  },
});