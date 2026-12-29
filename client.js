window.__ModuleLoader__.load({
  id: 'dsh-archive-sessions',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PLUGIN_ID = 'dsh-archive-sessions';
    const NS = 'dsh-archive-sessions';
    const SECTION_ID = 'session-manager';

    const DELETE_MOTIONS = Object.freeze(['stardust', 'shred', 'none']);
    const DELETE_MOTION_LABELS = { stardust: 'deleteMotionStardust', shred: 'deleteMotionShred', none: 'deleteMotionNone' };
    const DELETE_MOTION_URL = '/session-manager/delete-animation';

    function createDeleteMotionPreference() {
      const listeners = new Set();
      let current = { value: 'none', status: 'loading' };
      let sequence = 0;

      function publish(next) {
        current = next;
        for (const listener of listeners) listener();
      }
      return {
        getSnapshot: () => current,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        async load() {
          if (current.status === 'saving') return;
          const request = ++sequence;
          try {
            const result = await getJson(DELETE_MOTION_URL);
            if (request !== sequence) return;
            publish({ value: DELETE_MOTIONS.includes(result.motion) ? result.motion : 'none', status: 'ready' });
          } catch {
            if (request !== sequence) return;
            publish({ value: current.value, status: 'load-error' });
          }
        },
        async set(value) {
          if (!DELETE_MOTIONS.includes(value) || current.status === 'loading' || current.status === 'saving' ||
              current.status === 'load-error' || value === current.value) return;
          const request = ++sequence;
          publish({ value: current.value, status: 'saving' });
          try {
            const result = await postBody(DELETE_MOTION_URL, { motion: value });
            if (request !== sequence) return;
            if (result.ok !== true || result.motion !== value) throw new Error('delete-motion-not-saved');
            publish({ value, status: 'ready' });
          } catch {
            if (request === sequence) publish({ value: current.value, status: 'save-error' });
          }
        },
      };
    }

    function DeleteMotionSettings({ preference, t }) {
      const { value, status } = React.useSyncExternalStore(preference.subscribe, preference.getSnapshot);
      React.useEffect(() => { void preference.load(); }, [preference]);
      const disabled = status === 'saving' || status === 'loading' || status === 'load-error';
      return h('div', { className: 'sm-delete-motion' },
        h('fieldset', { className: 'sm-motion-field', disabled },
          h('legend', { className: 'sm-motion-title' }, t('deleteMotionTitle')),
          h('div', { className: 'sm-motion-options' },
            ...DELETE_MOTIONS.map((choice) => h('label', { className: 'sm-motion-choice', key: choice },
              h('input', {
                type: 'radio', name: 'dsh-archive-sessions-delete-motion', value: choice,
                checked: value === choice, onChange: () => { void preference.set(choice); },
              }),
              t(DELETE_MOTION_LABELS[choice]),
            )),
          ),
        ),
        h('div', { className: 'sm-motion-caption' }, t('deleteMotionScope')),
        status === 'load-error'
          ? h('div', { className: 'sm-motion-status', role: 'status' },
              t('deleteMotionLoadError'), ' ',
              h('button', { type: 'button', className: 'sm-btn sm-btn-outline', onClick: () => { void preference.load(); } }, t('refresh')))
          : status === 'save-error'
            ? h('div', { className: 'sm-motion-status', role: 'status' }, t('deleteMotionSaveError'))
            : status === 'saving'
              ? h('div', { className: 'sm-status', role: 'status' }, t('deleteMotionSaving'))
              : null,
      );
    }

    const dicts = {
      zh: {
        deleteMotionTitle: '删除动效',
        deleteMotionStardust: '星尘轻散',
        deleteMotionShred: '柔切',
        deleteMotionNone: '无',
        deleteMotionScope: '仅用于「设置 → 会话管理」的归档列表。',
        deleteMotionLoadError: '未能读取动效设置。',
        deleteMotionSaveError: '未能保存动效，仍使用原选项。',
        deleteMotionSaving: '正在保存…',
        archiveListLocation: '归档会话在「设置 → 会话管理」中查看、恢复和删除。',
        nav: '会话管理',
        desc: '搜索已归档的会话，恢复或永久删除。',
        refresh: '刷新',
        searchPlaceholder: '搜索已归档会话…',
        clearSearch: '清除搜索',
        colSession: '会话',
        colWorkspace: '工作目录',
        colCreated: '创建时间',
        colSize: '大小',
        sortHint: '点击切换排序',
        selectAll: '全选',
        selected: '已选择 {n} 条',
        selectedHidden: '（{n} 条未在当前列表显示）',
        restore: '恢复',
        remove: '删除',
        menuDelete: '删除会话',
        confirmDeleteTitle: '删除会话',
        confirmTitle: '将永久删除选中的 {n} 条会话记录（{size}）。会话日志与工作区记录会被移除，此操作不可恢复。',
        confirmSingleTitle: '将永久删除「{title}」。会话日志与工作区记录会被移除，此操作不可恢复。',
        confirm: '删除会话',
        cancel: '取消',
        empty: '没有已归档的会话记录',
        noMatch: '没有匹配的记录',
        loading: '加载中…',
        loadFailed: '加载失败：',
        invalidList: '归档列表响应无效。',
        summary: '成功 {ok} 项，失败 {fail} 项',
        freed: '，释放 {size}',
        warningsLine: '{n} 处清理未完成（不影响删除结果）：',
        stepUnpin: '取消固定',
        stepMembership: '移出工作区列表',
        stepProjection: '清理投影缓存',
        stepArchive: '清除归档记录',
        stepLog: '删除日志文件',
        reasonLive: '会话正在运行，请先停止后再删除',
        reasonDeleted: '该会话已删除，不能恢复',
        reasonNotArchived: '该会话未归档，本页不处理',
        reasonInvalid: '无效的会话 ID',
        reasonDeleteFailed: '删除未完成，文件可能被占用，请稍后重试',
        reasonStateFailed: '删除记录读写失败，请检查磁盘权限后重试',
        previewMessages: '{n} 条消息',
        previewFirst: '首条',
        previewLast: '最新',
        previewImage: '[图片]',
        previewEmpty: '无消息内容',
        previewLoading: '加载中…',
        previewFailed: '读取失败',
        previewRestart: '请重启 DSH 后重试',
        previewClose: '关闭',
      },
      en: {
        deleteMotionTitle: 'Delete animation',
        deleteMotionStardust: 'Stardust Drift',
        deleteMotionShred: 'Soft Shred',
        deleteMotionNone: 'None',
        deleteMotionScope: 'Applies only to the archive list in Settings → Session Manager.',
        deleteMotionLoadError: 'Could not read the animation setting.',
        deleteMotionSaveError: 'Could not save the animation. The previous choice is still active.',
        deleteMotionSaving: 'Saving…',
        archiveListLocation: 'View, restore, or delete archived sessions in Settings → Session Manager.',
        nav: 'Session Manager',
        desc: 'Search archived sessions, then restore or permanently delete them.',
        refresh: 'Refresh',
        searchPlaceholder: 'Search archived sessions…',
        clearSearch: 'Clear search',
        colSession: 'Session',
        colWorkspace: 'Workspace',
        colCreated: 'Created',
        colSize: 'Size',
        sortHint: 'Click to sort',
        selectAll: 'Select all',
        selected: '{n} selected',
        selectedHidden: ' ({n} not shown in the current list)',
        restore: 'Restore',
        remove: 'Delete',
        menuDelete: 'Delete session',
        confirmDeleteTitle: 'Delete session',
        confirmTitle: 'Permanently delete {n} selected session records ({size})? The session logs and workspace entries are removed; this cannot be undone.',
        confirmSingleTitle: 'Permanently delete “{title}”? The session log and workspace entry are removed; this cannot be undone.',
        confirm: 'Delete session',
        cancel: 'Cancel',
        empty: 'No archived sessions',
        noMatch: 'No matching records',
        loading: 'Loading…',
        loadFailed: 'Failed to load: ',
        invalidList: 'The archive list response is invalid.',
        summary: '{ok} succeeded, {fail} failed',
        freed: ', freed {size}',
        warningsLine: '{n} cleanup step(s) did not finish (the deletion still stands):',
        stepUnpin: 'unpin',
        stepMembership: 'workspace membership',
        stepProjection: 'projection cache',
        stepArchive: 'archive entry',
        stepLog: 'log file',
        reasonLive: 'session is running — stop it first',
        reasonDeleted: 'this session was deleted and cannot be restored',
        reasonNotArchived: 'session is not archived — this page does not manage it',
        reasonInvalid: 'invalid session id',
        reasonDeleteFailed: 'delete did not finish; files may be in use — retry shortly',
        reasonStateFailed: 'could not write deletion state — check disk permissions and retry',
        previewMessages: '{n} messages',
        previewFirst: 'First',
        previewLast: 'Latest',
        previewImage: '[Image]',
        previewEmpty: 'No messages',
        previewLoading: 'Loading…',
        previewFailed: 'Load failed',
        previewRestart: 'Restart DSH to load preview',
        previewClose: 'Close',
      },
    };

    const css = `
.sm-page { display: flex; flex-direction: column; gap: 24px; padding: 0; color: var(--dsw-alias-label-primary); }
.sm-page > .sm-feedback-dock { margin-bottom: -24px; }
.sm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sm-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.sm-desc { margin-top: 4px; color: var(--dsw-alias-label-tertiary); font-size: 14px; line-height: 22px; }
.sm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sm-page > .sm-table { margin-top: -12px; }
.sm-search-field { box-sizing: border-box; flex: 1 1 260px; min-width: 180px; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.sm-search-field:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.sm-search-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; color: var(--dsw-alias-label-tertiary); }
.sm-search { flex: 1; width: 0; min-width: 0; height: 100%; padding: 0; border: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; }
.sm-search::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.sm-search::-webkit-search-cancel-button { -webkit-appearance: none; display: none; }
.sm-search-clear { flex: none; width: 28px; height: 28px; margin-right: -6px; padding: 0; color: var(--dsw-alias-label-tertiary); }
.sm-search-clear svg { width: 14px; height: 14px; }
@media (pointer: coarse) { .sm-search { font-size: 16px; } }
.sm-btn { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 28px; padding: 0 10px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; white-space: nowrap; }
.sm-delete-motion { color: var(--dsw-alias-label-primary); }
.sm-motion-field { border: 0; margin: 0; padding: 0; min-width: 0; }
.sm-motion-title { padding: 0; font-size: 14px; font-weight: 500; line-height: 22px; }
.sm-motion-options { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 9px; }
.sm-motion-choice { display: inline-flex; align-items: center; gap: 6px; min-height: 25px; font-size: 13px; }
.sm-motion-choice input { margin: 0; accent-color: var(--dsw-alias-button-primary-fill); }
.sm-motion-caption { margin-top: 6px; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.sm-motion-status { margin-top: 8px; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.sm-btn:disabled { cursor: not-allowed; opacity: 0.4; }
@media (hover: hover) {
  .sm-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
  .sm-btn:not(.sm-btn-outline):active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
}
.sm-btn-outline { border: 0.5px solid transparent; background: transparent; box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3)); }
.sm-btn-danger:not(:disabled) { color: var(--dsw-alias-state-error-primary); }
.sm-btn-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; }
.sm-btn-icon svg { width: 13px; height: 13px; }
.sm-page [data-sm-refresh] .sm-btn-icon svg { transform-origin: center; transform-box: view-box; }
.sm-btn:focus-visible, .sm-sort:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.sm-status { min-height: 18px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sm-status-error { color: var(--dsw-alias-state-error-primary); }
.sm-refresh-announcement { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.sm-feedback-toast { box-sizing: border-box; display: flex; align-items: flex-start; gap: 10px; width: max-content; padding: 12px 16px; border-radius: var(--dsw-radius-lg, 10px); background: var(--dsw-alias-toast-bg); color: var(--dsw-alias-toast-label); box-shadow: var(--dsw-elevation-prominent); font-size: 14px; line-height: 22px; text-align: left; white-space: normal; overflow-wrap: anywhere; pointer-events: none; animation: sm-feedback-in .16s ease-out, sm-feedback-out 1s ease 2.4s forwards; }
.sm-feedback-toast-page { max-width: 100%; padding: 8px 12px; gap: 8px; font-size: 12px; line-height: 18px; }
.sm-feedback-toast-page .sm-feedback-icon { height: 18px; }
.sm-feedback-toast-page .sm-feedback-icon svg { width: 14px; height: 14px; }
.sm-feedback-detail { white-space: pre-wrap; overflow-wrap: anywhere; }
.sm-feedback-toast-page .sm-feedback-detail { font-size: 11px; line-height: 16px; }
.sm-feedback-dock { position: sticky; top: 8px; z-index: 6; display: flex; align-items: flex-start; justify-content: flex-end; height: 0; overflow: visible; pointer-events: none; }
.sm-feedback-toast-frame { position: fixed; top: 40px; left: 0; right: 0; z-index: 2147483000; margin-inline: auto; max-width: min(640px, calc(100vw - 48px)); }
.sm-feedback-icon { display: grid; place-items: center; flex: none; height: 22px; }
.sm-feedback-toast[data-tone='ok'] .sm-feedback-icon { color: var(--dsw-alias-state-success-primary); }
.sm-feedback-toast[data-tone='warn'] .sm-feedback-icon { color: var(--dsw-alias-state-warn-primary); }
.sm-feedback-toast[data-tone='error'] .sm-feedback-icon { color: var(--dsw-alias-state-error-primary); }
@keyframes sm-feedback-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
@keyframes sm-feedback-out { to { opacity: 0; } }
.sm-feedback-toast[data-state='leaving'] { animation: sm-feedback-leave .16s ease-in forwards; }
@keyframes sm-feedback-leave { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) { .sm-feedback-toast { animation: none; } }
.sm-modal-root { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px; pointer-events: auto; }
.sm-modal-mask { position: absolute; inset: var(--dsh-frame-chrome-top, 0px) 0 0; backdrop-filter: var(--dsw-mask-blur); }
.sm-modal-mask::after { content: ''; position: absolute; inset: 0; background: var(--dsw-alias-bg-mask-1); animation: sm-modal-enter var(--ds-transition-duration, .2s) var(--ds-ease-in-out, ease); }
.sm-modal { position: relative; z-index: 1; box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; width: min(380px, 100%); padding: 0 0 24px; border: 0; border-radius: var(--dsw-radius-panel, 12px); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent); overflow: hidden; animation: sm-modal-enter var(--ds-transition-duration, .2s) var(--ds-ease-in-out, ease); }
.sm-modal:focus { outline: none; }
.sm-modal-content { display: flex; flex-direction: column; width: 100%; }
.sm-modal-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 22px 24px 12px; }
.sm-modal-title { margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; }
.sm-modal-close { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 28px; height: 28px; padding: 0; border: none; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sm-modal-close:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sm-modal-description { margin: 0; padding: 0 24px; font-size: 14px; font-weight: 400; line-height: 22px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.sm-modal-body { display: flex; flex-direction: column; min-width: 0; margin-top: 8px; padding: 0 24px; }
.sm-modal-error { margin-top: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.sm-modal-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 0 24px; }
.sm-modal-btn { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border: .5px solid transparent; border-radius: var(--dsw-radius-md, 8px); background: transparent; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; cursor: pointer; }
.sm-modal-btn:disabled { cursor: not-allowed; opacity: .4; }
.sm-modal-btn-outline { box-shadow: inset 0 0 0 var(--dsh-hairline-width, .5px) var(--dsw-alias-border-l3); }
.sm-modal-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.sm-modal-btn-danger:not(:disabled) { color: var(--dsw-alias-state-error-primary); }
@keyframes sm-modal-enter { from { opacity: 0 } to { opacity: 1 } }
.sm-modal-root[data-state='closing'] { pointer-events: none; }
.sm-modal-root[data-state='closing'] .sm-modal-mask::after,
.sm-modal-root[data-state='closing'] .sm-modal { animation-name: sm-modal-exit; animation-fill-mode: forwards; }
.sm-modal-root[data-state='closing'] .sm-modal-mask::after,
.sm-modal-root[data-state='closing'] .sm-modal { will-change: opacity; }
.sm-modal-mask { animation: sm-modal-enter var(--ds-transition-duration, .2s) var(--ds-ease-in-out, ease); }
.sm-modal-root[data-state='closing'] .sm-modal-mask { animation-name: sm-modal-exit; animation-fill-mode: forwards; will-change: opacity; }
@keyframes sm-modal-exit { from { opacity: 1 } to { opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .sm-modal, .sm-modal-mask::after { animation: none; } }
@media (prefers-reduced-motion: reduce) { .sm-modal-mask { animation: none; } }
.sm-table { border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4)); border-radius: var(--dsw-radius-xl) !important; background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2)); overflow: hidden; animation: sm-table-in .16s ease-out; }
@keyframes sm-table-in { from { opacity: 0 } to { opacity: 1 } }
.sm-row { display: grid; grid-template-columns: 24px minmax(0, 2fr) minmax(0, 1.55fr) minmax(112px, max-content) minmax(72px, max-content); align-items: center; gap: 10px; padding: 10px 16px; border-top: 0.5px solid var(--dsw-alias-border-l2); font-size: 13px; line-height: 20px; }
.sm-row-head { border-top: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; border-radius: 0; padding-top: 4px; padding-bottom: 6px; }
.sm-row-body { background: transparent; color: var(--dsw-alias-label-primary); }
.sm-row-body { contain: layout style; }
.sm-row-body:hover, .sm-row-body[data-selected] { background: var(--dsw-alias-interactive-bg-hover); }
.sm-exit-reserve { position: relative; height: 0; pointer-events: none; }
.sm-exit-reserve > .sm-empty { position: absolute; left: 0; right: 0; top: 0; opacity: 0; }
.sm-cell-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sm-session-title { display: block; width: 100%; max-width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 500; line-height: 20px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.sm-session-title:hover { color: var(--dsw-alias-state-business-primary); background: transparent; }
.sm-session-title:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; border-radius: 3px; }
.sm-session-title-track { display: inline; }
.sm-session-title[data-marquee='true'] { text-overflow: clip; -webkit-mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 16px), transparent); mask-image: linear-gradient(90deg, #000 0, #000 calc(100% - 16px), transparent); }
.sm-session-title[data-marquee='true'] .sm-session-title-track { display: inline-block; will-change: transform; animation: sm-title-marquee var(--sm-marquee-dur, 4s) ease-in-out .18s infinite alternate; }
@keyframes sm-title-marquee {
  0%, 14% { transform: translate3d(0, 0, 0); }
  86%, 100% { transform: translate3d(var(--sm-marquee-shift, 0px), 0, 0); }
}
.sm-modal-preview { width: min(520px, 100%); gap: 12px; padding-bottom: 20px; }
.sm-modal-preview .sm-modal-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-preview-meta { padding: 0 24px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.sm-preview-body { display: flex; flex-direction: column; gap: 10px; max-height: 52vh; overflow-y: auto; padding: 0 24px; }
.sm-preview-card { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: var(--dsw-radius-md, 8px); border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
.sm-preview-tag { font-size: 11px; font-weight: 500; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.sm-preview-text { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.sm-preview-empty { padding: 16px 0; text-align: center; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }
.sm-session-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.sm-session-id { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-family: ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-path, .sm-cell-date { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-num { text-align: left; font-variant-numeric: tabular-nums; }
.sm-sort { display: inline-flex; align-items: center; justify-content: flex-start; gap: 5px; width: 100%; box-sizing: border-box; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.sm-sort:hover { color: var(--dsw-alias-label-primary); }
.sm-sort-icon { flex: none; width: 12px; height: 12px; color: var(--dsw-alias-label-tertiary); opacity: .38; transition: transform .15s ease, opacity .15s ease, color .15s ease; }
.sm-sort[data-active='true'] .sm-sort-icon { opacity: .9; color: var(--dsw-alias-label-primary); }
.sm-sort[data-dir='asc'] .sm-sort-icon { transform: rotate(180deg); }
.sm-empty { padding: 20px 16px; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px; border-top: 0.5px solid var(--dsw-alias-border-l2); border-radius: 0; }
.sm-checkbox { appearance: none; -webkit-appearance: none; box-sizing: border-box; display: grid; place-items: center; flex: none; width: 16px; height: 16px; margin: 0; padding: 0; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary-foreground); cursor: pointer; transition: background-color .12s ease, border-color .12s ease, opacity .12s ease; }
.sm-checkbox:hover:not(:disabled) { border-color: var(--dsw-alias-label-tertiary); }
.sm-checkbox:checked, .sm-checkbox:indeterminate { background: var(--dsw-alias-button-primary-fill); border-color: var(--dsw-alias-button-primary-fill); }
.sm-checkbox::before, .sm-checkbox::after { content: ''; grid-area: 1 / 1; opacity: 0; scale: .6; transition: opacity .12s ease, scale .12s ease; pointer-events: none; }
.sm-checkbox::before { width: 8px; height: 2px; border-radius: 1px; background: currentColor; }
.sm-checkbox::after { width: 8px; height: 4px; border-left: 1.6px solid currentColor; border-bottom: 1.6px solid currentColor; transform: translateY(-1px) rotate(-45deg); }
.sm-checkbox:checked:not(:indeterminate)::after, .sm-checkbox:indeterminate::before { opacity: 1; scale: 1; }
.sm-checkbox:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.sm-checkbox:disabled { opacity: 0.5; cursor: default; }
@media (forced-colors: active) { .sm-checkbox { appearance: auto; } .sm-checkbox::before, .sm-checkbox::after { display: none !important; } }
@media (prefers-reduced-motion: reduce) { .sm-checkbox, .sm-checkbox::before, .sm-checkbox::after, .sm-sort-icon { transition: none; } .sm-table { animation: none; } }
@media (prefers-reduced-motion: reduce) { .sm-session-title[data-marquee='true'] { text-overflow: ellipsis; -webkit-mask-image: none; mask-image: none; } .sm-session-title[data-marquee='true'] .sm-session-title-track { animation: none; } }
`;

    function apiUrl(routePath) {
      const relative = routePath.replace(/^\/+/, '');
      if (typeof document === 'undefined') return `/${relative}`;
      return new URL(relative, document.baseURI).pathname;
    }

    async function requestJson(routePath, init) {
      const response = await fetch(apiUrl(routePath), { cache: 'no-store', ...init });
      const body = await response.json().catch(() => null);
      return { response, body };
    }

    async function getJson(routePath) {
      const { response, body } = await requestJson(routePath);
      if (!response.ok || !body || body.ok !== true) throw new Error(body?.error ?? `HTTP ${response.status}`);
      return body;
    }

    let pendingDeleteGate = null;

    async function postBody(routePath, payload) {
      const headers = { 'content-type': 'application/json' };
      if (routePath === '/session-manager/delete' && pendingDeleteGate) {
        const gate = pendingDeleteGate;
        pendingDeleteGate = null;
        headers['x-session-manager-exit-gate'] = gate.id;
        headers['x-session-manager-exit-wait'] = String(gate.waitMs);
      }
      const { response, body } = await requestJson(routePath, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!response.ok || !body) throw new Error(body?.error ?? `HTTP ${response.status}`);
      return body;
    }

    async function postJson(routePath, payload) {
      const body = await postBody(routePath, payload);
      if (!Array.isArray(body.results)) throw new Error(body.error ?? 'malformed-response');
      return body;
    }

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

    function strokeIcon(size, paths) {
      const path = (d) => h('path', { d, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' });
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        ...paths.map(path));
    }

    function SearchIcon({ size = 14 }) {
      return strokeIcon(size, [
        'M6.58727 11.8586C9.55061 11.8586 11.9529 9.45637 11.9529 6.49304C11.9529 3.5297 9.55061 1.12744 6.58727 1.12744C3.62394 1.12744 1.22168 3.5297 1.22168 6.49304C1.22168 9.45637 3.62394 11.8586 6.58727 11.8586Z',
        'M10.2991 10.3933L14.7783 14.8725',
      ]);
    }

    function CloseIcon({ size = 14 }) {
      return strokeIcon(size, ['M2.5 2.5L13.5 13.5', 'M13.5 2.5L2.5 13.5']);
    }

    function refreshStem(x1, y1, x2, y2) {
      const point = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t].map(n => n.toFixed(3)).join(' ');
      let d = 'M' + point(0);
      for (let i = 0; i < 9; i++) d += 'C' + [1 / 3, 2 / 3, 1].map(f => point((i + f) / 9)).join(' ');
      return d + 'L' + point(1);
    }

    function startRefreshMotion(svg) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      const animations = [];
      let active = true;
      const turnMs = 520;
      const turn = !reduced && svg?.animate
        ? svg.animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }],
          { duration: turnMs, iterations: Infinity })
        : null;
      if (turn) animations.push(turn);
      function cancel() {
        active = false;
        for (const animation of animations) animation.cancel();
      }
      async function finish(ok) {
        try {
          if (turn && active) {
            turn.effect.updateTiming({ iterations: Math.floor((turn.currentTime ?? 0) / turnMs) + 1 });
            await turn.finished;
          }
          if (!active || !svg?.animate) return;
          const mark = ok
            ? [refreshStem(13.4, 4.7, 6.6, 11.5), 'M6.6 11.5L6.6 11.5L2.8 7.7']
            : [refreshStem(8, 2.6, 8, 9.6), 'M8 12.6L8 12.8L8 13.0'];
          await Promise.all(Array.from(svg.querySelectorAll('path'), (path, i) => {
            const arrow = `path("${path.getAttribute('d')}")`;
            const result = `path("${mark[i]}")`;
            const frames = reduced ? [{ d: result }, { d: result }] : [
              { d: arrow, offset: 0, easing: 'ease-in-out' },
              { d: result, offset: 0.24 },
              { d: result, offset: 0.73, easing: 'ease-in-out' },
              { d: arrow, offset: 1 },
            ];
            const animation = path.animate(frames, { duration: reduced ? 460 : 780 });
            animations.push(animation);
            return animation.finished;
          }));
        } catch (error) {
          if (active && error?.name !== 'AbortError') console.warn('dsh-archive-sessions: refresh feedback', error);
        } finally {
          cancel();
        }
      }
      return { finish, cancel };
    }

    function RefreshIcon({ size = 13 }) {
      return strokeIcon(size, [
        'M14.5001 8C14.5 9.28552 14.1188 10.5422 13.4045 11.611C12.6903 12.6799 11.6752 13.5129 10.4875 14.0049C9.29982 14.4968 7.99295 14.6255 6.73212 14.3747C5.4713 14.124 4.31314 13.505 3.4041 12.596C2.49514 11.687 1.87614 10.5288 1.62537 9.26798C1.37459 8.00716 1.50331 6.70028 1.99525 5.51261C2.48719 4.32494 3.32025 3.30981 4.3891 2.59557C5.45795 1.88134 6.71458 1.50008 8.0001 1.5C9.9001 1.5 11.7001 2.3 13.0001 3.6L14.5001 5.1',
        'M14.4999 1.5L14.4999 5.1L10.8999 5.1',
      ]);
    }

    const STARDUST = { hold: 100, dissolve: 840, settle: 220, seed: 0x51a9d0 };
    const STARDUST_TAU = Math.PI * 2;

    function starClamp01(value) {
      return value < 0 ? 0 : (value > 1 ? 1 : value);
    }

    function starSmoothstep(edge0, edge1, value) {
      const t = starClamp01((value - edge0) / (edge1 - edge0));
      return t * t * (3 - 2 * t);
    }

    function starEaseInOutCubic(value) {
      const t = starClamp01(value);
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function starRng(seed) {
      let state = seed | 0;
      return function next() {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    const starColorCache = new Map();
    let starColorContext = null;

    function starColor(value) {
      const key = String(value);
      const cached = starColorCache.get(key);
      if (cached !== undefined) return cached;
      let color;
      const opaque = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(key);
      const clear = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)$/.test(key);
      if (opaque) {
        color = [Number(opaque[1]), Number(opaque[2]), Number(opaque[3]), 1];
      } else if (clear) {
        color = [0, 0, 0, 0];
      } else {
        if (!starColorContext) {
          const canvas = document.createElement('canvas');
          canvas.width = 1;
          canvas.height = 1;
          starColorContext = canvas.getContext('2d');
        }
        const g = starColorContext;
        if (!g) return [0, 0, 0, 0];
        g.clearRect(0, 0, 1, 1);
        g.fillStyle = '#000';
        g.fillStyle = key;
        g.fillRect(0, 0, 1, 1);
        const data = g.getImageData(0, 0, 1, 1).data;
        color = [data[0], data[1], data[2], data[3] / 255];
      }
      if (starColorCache.size < 512) starColorCache.set(key, color);
      return color;
    }

    function starWarmColor() {
      if (starColorContext) return;
      const probe = 'rgba(1, 2, 3, 0.5)';
      starColor(probe);
      starColorCache.delete(probe);
    }

    function starComposite(top, bottom) {
      const a = top[3];
      return [
        top[0] * a + bottom[0] * (1 - a),
        top[1] * a + bottom[1] * (1 - a),
        top[2] * a + bottom[2] * (1 - a),
        1,
      ];
    }

    function starResolveBackground(element, styleCache) {
      const layers = [];
      let opaque = false;
      for (let node = element; node; node = node.parentElement) {
        const cs = styleFor(styleCache, node);
        const color = starColor(cs.backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 0.999) { opaque = true; break; }
      }
      let result = [255, 255, 255, 1];
      if (!opaque && element) {
        const fg = starColor(styleFor(styleCache, element).color);
        const fgLum = 0.2126 * fg[0] + 0.7152 * fg[1] + 0.0722 * fg[2];
        if (fg[3] > 0 && fgLum > 145) result = [18, 20, 26, 1];
      }
      for (let i = layers.length - 1; i >= 0; i--) result = starComposite(layers[i], result);
      return result;
    }

    function starPalette(background) {
      const luminance = 0.2126 * background[0] + 0.7152 * background[1] + 0.0722 * background[2];
      if (luminance > 145) {
        return { dust: [92, 116, 150], accent: [98, 122, 158], dustAlpha: 1.12 };
      }
      return { dust: [214, 231, 255], accent: [220, 234, 255], dustAlpha: 1.18 };
    }

    function starRoundedRect(g, x, y, width, height, radius) {
      const r = Math.max(0, Math.min(radius, width / 2, height / 2));
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + width, y, x + width, y + height, r);
      g.arcTo(x + width, y + height, x, y + height, r);
      g.arcTo(x, y + height, x, y, r);
      g.arcTo(x, y, x + width, y, r);
      g.closePath();
    }

    function starIsTransparent(value) {
      return !value || value === 'transparent' || /^rgba?\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(value);
    }

    function styleFor(cache, node) {
      if (!cache) return getComputedStyle(node);
      let style = cache.get(node);
      if (!style) {
        style = getComputedStyle(node);
        cache.set(node, style);
      }
      return style;
    }

    let starCaptureCanvas = null;
    let starCaptureCtx = null;
    let starCaptureDoc = null;
    let starInkScratch = null;
    const starFontMetrics = new Map();

    function starCaptureRow(row, originX, originY, width, height, background, view, styleCache) {
      const visLeft = view ? Math.max(originX, Math.ceil(view.left)) : originX;
      const visTop = view ? Math.max(originY, Math.ceil(view.top)) : originY;
      const visRight = view ? Math.min(originX + width, Math.floor(view.right)) : originX + width;
      const visBottom = view ? Math.min(originY + height, Math.floor(view.bottom)) : originY + height;
      if (visRight <= visLeft || visBottom <= visTop) return null;
      const w = Math.max(1, width);
      const h = Math.max(1, height);
      if (!starCaptureCanvas || starCaptureDoc !== document) {
        starCaptureCanvas = document.createElement('canvas');
        starCaptureCanvas.width = w;
        starCaptureCanvas.height = h;
        starCaptureCtx = starCaptureCanvas.getContext('2d', { willReadFrequently: true });
        starCaptureDoc = document;
      } else {
        if (starCaptureCanvas.width < w) starCaptureCanvas.width = w;
        if (starCaptureCanvas.height < h) starCaptureCanvas.height = h;
      }
      const canvas = starCaptureCanvas;
      const g = starCaptureCtx;
      if (!g) return null;
      const cache = styleCache || view?.styles;
      const styleOf = (element) => {
        if (!cache) return getComputedStyle(element);
        let style = cache.get(element);
        if (!style) {
          style = getComputedStyle(element);
          cache.set(element, style);
        }
        return style;
      };
      g.fillStyle = 'rgb(' + Math.round(background[0]) + ',' + Math.round(background[1]) + ',' + Math.round(background[2]) + ')';
      g.fillRect(0, 0, w, h);

      const box = row.querySelector('.sm-checkbox');
      if (box) {
        g.save();
        g.beginPath();
        g.rect(visLeft - originX, visTop - originY, visRight - visLeft, visBottom - visTop);
        g.clip();
        const r = box.getBoundingClientRect();
        const cs = styleOf(box);
        const bx = r.left - originX;
        const by = r.top - originY;
        const radius = parseFloat(cs.borderTopLeftRadius) || 4;
        if (!starIsTransparent(cs.backgroundColor)) {
          g.fillStyle = cs.backgroundColor;
          starRoundedRect(g, bx, by, r.width, r.height, radius);
          g.fill();
        }
        const bw = parseFloat(cs.borderTopWidth) || 0;
        if (bw > 0 && !starIsTransparent(cs.borderTopColor)) {
          g.strokeStyle = cs.borderTopColor;
          g.lineWidth = bw;
          starRoundedRect(g, bx + bw / 2, by + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2));
          g.stroke();
        }
        if (box.checked || box.indeterminate) {
          g.save();
          g.strokeStyle = cs.color;
          g.lineWidth = Math.max(1.5, r.height * 0.11);
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.beginPath();
          if (box.indeterminate) {
            g.moveTo(bx + r.width * 0.28, by + r.height * 0.5);
            g.lineTo(bx + r.width * 0.72, by + r.height * 0.5);
          } else {
            g.moveTo(bx + r.width * 0.26, by + r.height * 0.54);
            g.lineTo(bx + r.width * 0.44, by + r.height * 0.72);
            g.lineTo(bx + r.width * 0.75, by + r.height * 0.31);
          }
          g.stroke();
          g.restore();
        }
        g.restore();
      }

      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let node;
      while ((node = walker.nextNode())) {
        const text = node.nodeValue;
        if (!text || !text.trim()) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest('script, style')) continue;
        const cs = styleOf(parent);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

        let clipLeft = visLeft;
        let clipTop = visTop;
        let clipRight = visRight;
        let clipBottom = visBottom;
        for (let ancestor = parent; ancestor && ancestor !== row; ancestor = ancestor.parentElement) {
          const acs = styleOf(ancestor);
          if (acs.overflowX !== 'visible' || acs.overflowY !== 'visible') {
            const ar = ancestor.getBoundingClientRect();
            clipLeft = Math.max(clipLeft, ar.left);
            clipTop = Math.max(clipTop, ar.top);
            clipRight = Math.min(clipRight, ar.right);
            clipBottom = Math.min(clipBottom, ar.bottom);
          }
        }
        if (clipRight <= clipLeft || clipBottom <= clipTop) continue;
        if (typeof range.selectNodeContents === 'function') {
          range.selectNodeContents(node);
          const nr = range.getBoundingClientRect();
          if (nr.width <= 0 || nr.height <= 0 || nr.right <= clipLeft || nr.left >= clipRight || nr.bottom <= clipTop || nr.top >= clipBottom) continue;
        }

        g.save();
        g.beginPath();
        g.rect(clipLeft - originX, clipTop - originY, clipRight - clipLeft, clipBottom - clipTop);
        g.clip();
        g.font = cs.font;
        const inkColor = cs.webkitTextFillColor && !starIsTransparent(cs.webkitTextFillColor)
          ? cs.webkitTextFillColor
          : cs.color;
        g.fillStyle = inkColor;
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        let fm = starFontMetrics.get(cs.font);
        if (!fm) {
          const metrics = g.measureText('Hg');
          fm = {
            ascent: Number.isFinite(metrics.fontBoundingBoxAscent) ? metrics.fontBoundingBoxAscent : parseFloat(cs.fontSize) * 0.8,
            descent: Number.isFinite(metrics.fontBoundingBoxDescent) ? metrics.fontBoundingBoxDescent : parseFloat(cs.fontSize) * 0.2,
          };
          if (starFontMetrics.size < 64) starFontMetrics.set(cs.font, fm);
        }
        const { ascent, descent } = fm;
        let lastBaseline = null;
        const oneWay = cs.whiteSpace === 'nowrap' && !/[\u0590-\u08FF\u202A-\u202E]/.test(text);
        for (let i = 0; i < text.length;) {
          const step = text.codePointAt(i) > 0xFFFF ? 2 : 1;
          const ch = text.slice(i, i + step);
          if (/\s/.test(ch)) { i += step; continue; }
          range.setStart(node, i);
          range.setEnd(node, i + step);
          const r = range.getBoundingClientRect();
          i += step;
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.left >= clipRight && oneWay && lastBaseline !== null) break;
          if (r.right <= clipLeft || r.left >= clipRight || r.bottom <= clipTop || r.top >= clipBottom) continue;
          const baseline = r.top - originY + (r.height - (ascent + descent)) / 2 + ascent;
          g.fillText(ch, r.left - originX, baseline);
          lastBaseline = baseline;
        }

        if (cs.textOverflow === 'ellipsis' && parent.scrollWidth > parent.clientWidth + 1 && lastBaseline !== null) {
          const ellipsis = g.measureText('…').width;
          const ex = clipRight - originX - ellipsis;
          g.fillStyle = 'rgb(' + Math.round(background[0]) + ',' + Math.round(background[1]) + ',' + Math.round(background[2]) + ')';
          g.fillRect(ex - 1, clipTop - originY, ellipsis + 2, clipBottom - clipTop);
          g.fillStyle = inkColor;
          g.fillText('…', ex, lastBaseline);
        }
        g.restore();
      }

      const data = g.getImageData(0, 0, w, h).data;
      const bgR = Math.round(background[0]);
      const bgG = Math.round(background[1]);
      const bgB = Math.round(background[2]);
      const total = w * h;
      if (total === 0) return { ink: new Int32Array(0), pixels: data, width: w, height: h };
      if (!starInkScratch || starInkScratch.length < total) starInkScratch = new Int32Array(total);
      const ink = starInkScratch;
      const scanLeft = Math.max(0, Math.floor(visLeft - originX));
      const scanTop = Math.max(0, Math.floor(visTop - originY));
      const scanRight = Math.min(w, Math.ceil(visRight - originX));
      const scanBottom = Math.min(h, Math.ceil(visBottom - originY));
      const bgU32 = new Uint32Array(new Uint8ClampedArray([bgR, bgG, bgB, 255]).buffer)[0];
      const words = (data.byteOffset & 3) === 0 ? new Uint32Array(data.buffer, data.byteOffset, total) : null;
      let inkCount = 0;
      for (let y = scanTop; y < scanBottom; y++) {
        const rowOffset = y * w;
        for (let x = scanLeft; x < scanRight; x++) {
          const pixel = rowOffset + x;
          if (words && words[pixel] === bgU32) continue;
          const i = pixel << 2;
          const diff = Math.max(Math.abs(data[i] - bgR), Math.abs(data[i + 1] - bgG), Math.abs(data[i + 2] - bgB));
          if (diff >= 13) ink[inkCount++] = pixel;
        }
      }
      return { ink: ink.slice(0, inkCount), pixels: data, width: w, height: h };
    }

    const STAR_UNIT = new Float64Array(256);
    for (let i = 0; i < 256; i++) STAR_UNIT[i] = i / 255;

    function starBuildParticles(sampleData) {
      const ink = sampleData.ink;
      const pixels = sampleData.pixels;
      const sw = sampleData.width;
      const sh = sampleData.height;
      const count = ink.length;
      const core = new Float64Array(count * 13);
      const dust = new Float64Array(200 * 13);
      if (count === 0) return { core, dust, coreCount: 0, dustCount: 0 };
      let state = STARDUST.seed | 0;
      let t = 0;
      const hold = STARDUST.hold;
      const dissolve = STARDUST.dissolve;
      for (let i = 0; i < count; i++) {
        const pixel = ink[i], x = pixel % sw, y = (pixel - x) / sw, p4 = pixel << 2;
        const xNorm = (x + 0.5) / sw, yNorm = (y + 0.5) / sh;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q0 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q1 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q2 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q3 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q4 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q5 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q6 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q7 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        const dn = starClamp01((1 - xNorm) * 0.82 + (1 - yNorm) * 0.16 + (q0 - 0.5) * 0.20);
        const delay = hold + dn * dissolve * 0.62;
        const life = Math.min(360 + q1 * 220, hold + dissolve - delay - 6);
        const o = i * 13;
        core[o] = x + 0.5; core[o + 1] = y + 0.5;
        core[o + 2] = STAR_UNIT[pixels[p4]]; core[o + 3] = STAR_UNIT[pixels[p4 + 1]]; core[o + 4] = STAR_UNIT[pixels[p4 + 2]];
        core[o + 5] = delay; core[o + 6] = life;
        core[o + 7] = 22 + q2 * 68 + (1 - xNorm) * 34; core[o + 8] = 8 + q3 * 46 + (1 - yNorm) * 9;
        core[o + 9] = 4 + q4 * 14; core[o + 10] = q5 * STARDUST_TAU; core[o + 11] = 3.4 + q6 * 2.8; core[o + 12] = 0.18 + q7 * 0.36;
      }
      for (let i = 0; i < 200; i++) {
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const pixel = ink[Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * count)];
        const x = pixel % sw, y = (pixel - x) / sw, xNorm = (x + 0.5) / sw;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q0 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q1 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q2 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q3 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q4 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q5 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q6 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q7 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        state = (state + 0x6D2B79F5) | 0; t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; const q8 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        const dn = starClamp01((1 - xNorm) * 0.8 + (q0 - 0.5) * 0.42);
        const delay = hold + dn * dissolve * 0.56;
        const life = Math.min(420 + q1 * 260, hold + dissolve - delay - 6);
        const o = i * 13;
        dust[o] = x + 0.5 + (q2 - 0.5) * 4; dust[o + 1] = y + 0.5 + (q3 - 0.5) * 3;
        dust[o + 2] = 0.072 + q4 * 0.10; dust[o + 3] = 0; dust[o + 4] = 0; dust[o + 5] = delay; dust[o + 6] = life;
        dust[o + 7] = 32 + q4 * 96 + (1 - xNorm) * 30; dust[o + 8] = 12 + q5 * 52; dust[o + 9] = 6 + q6 * 18;
        dust[o + 10] = q7 * STARDUST_TAU; dust[o + 11] = 3.1 + q8 * 2.6; dust[o + 12] = 3.2 + q2 * 7.4;
      }
      return { core, dust, coreCount: count, dustCount: 200 };
    }

    const STARDUST_CORE_VERTEX = [
      'precision highp float;',
      'attribute vec2 aPos;',
      'attribute vec3 aColor;',
      'attribute vec4 aParams;',
      'attribute vec4 aMotion;',
      'uniform float uTime;',
      'uniform vec2 uRes;',
      'uniform float uDpr;',
      'uniform vec3 uAccent;',
      'varying vec4 vColor;',
      'const float PI = 3.141592653589793;',
      'void main() {',
      '  float age = uTime - aParams.x;',
      '  if (age < 0.0) {',
      '    gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);',
      '    gl_PointSize = uDpr;',
      '    vColor = vec4(aColor, 1.0);',
      '    return;',
      '  }',
      '  float u = age / aParams.y;',
      '  if (u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }',
      '  float e = 1.0 - pow(1.0 - u, 2.2);',
      '  float q = pow(u, 0.8);',
      '  float x = aPos.x + aParams.z * e + sin(aMotion.y + u * aMotion.z) * aMotion.x * q;',
      '  float y = aPos.y - aParams.w * e + cos(aMotion.y * 0.88 + u * aMotion.z * 0.8) * aMotion.x * 0.55 * q;',
      '  float fade = 1.0 - smoothstep(0.38, 1.0, u);',
      '  float twinkle = 1.0 - 0.1 * smoothstep(0.35, 1.0, u) * (0.5 + 0.5 * sin(aMotion.y + u * 18.0));',
      '  float alpha = fade * twinkle;',
      '  float size = 1.04 * (1.0 + 0.55 * sin(PI * min(1.0, u * 1.3))) * (1.0 - 0.32 * u);',
      '  float mixv = aMotion.w * smoothstep(0.0, 0.28, u) * (1.0 - pow(u, 1.4));',
      '  vec3 col = mix(aColor, uAccent, mixv);',
      '  gl_Position = vec4(x / uRes.x * 2.0 - 1.0, 1.0 - y / uRes.y * 2.0, 0.0, 1.0);',
      '  gl_PointSize = size * uDpr;',
      '  vColor = vec4(col, alpha);',
      '}',
    ].join('\n');

    const STARDUST_DUST_VERTEX = [
      'precision highp float;',
      'attribute vec2 aPos;',
      'attribute vec4 aParams;',
      'attribute vec4 aMotion;',
      'attribute vec3 aColor;',
      'uniform float uTime;',
      'uniform vec2 uRes;',
      'uniform float uDpr;',
      'uniform vec3 uColor;',
      'varying vec4 vColor;',
      'const float PI = 3.141592653589793;',
      'void main() {',
      '  float age = uTime - aParams.x;',
      '  if (age < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }',
      '  float u = age / aParams.y;',
      '  if (u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }',
      '  float e = 1.0 - pow(1.0 - u, 2.2);',
      '  float q = pow(u, 0.8);',
      '  float x = aPos.x + aParams.z * e + sin(aMotion.y + u * aMotion.z) * aMotion.x * q;',
      '  float y = aPos.y - aParams.w * e + cos(aMotion.y * 0.88 + u * aMotion.z * 0.8) * aMotion.x * 0.55 * q;',
      '  float fade = min(1.0, u * 7.0) * pow(1.0 - u, 1.3);',
      '  float size = aMotion.w * (0.62 + 0.52 * sin(PI * min(1.0, u * 1.15)));',
      '  gl_Position = vec4(x / uRes.x * 2.0 - 1.0, 1.0 - y / uRes.y * 2.0, 0.0, 1.0);',
      '  gl_PointSize = size * 2.0 * uDpr;',
      '  vColor = vec4(uColor, aColor.x * fade);',
      '}',
    ].join('\n');

    const STARDUST_CORE_FRAGMENT = 'precision mediump float; varying vec4 vColor; void main() { gl_FragColor = vColor; }';
    const STARDUST_DUST_FRAGMENT = [
      'precision mediump float;',
      'varying vec4 vColor;',
      'void main() {',
      '  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;',
      '  float g = 0.0;',
      '  if (d < 0.16) g = mix(0.95, 0.5, d / 0.16);',
      '  else if (d < 0.42) g = mix(0.5, 0.13, (d - 0.16) / 0.26);',
      '  else if (d < 1.0) g = mix(0.13, 0.0, (d - 0.42) / 0.58);',
      '  if (g <= 0.0) discard;',
      '  gl_FragColor = vec4(vColor.rgb, vColor.a * g);',
      '}',
    ].join('\n');

    function starShader(gl, type, source) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    function starProgram(gl, vertex, fragment) {
      const vs = starShader(gl, gl.VERTEX_SHADER, vertex);
      const fs = starShader(gl, gl.FRAGMENT_SHADER, fragment);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
      }
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.bindAttribLocation(program, 0, 'aPos');
      gl.bindAttribLocation(program, 1, 'aColor');
      gl.bindAttribLocation(program, 2, 'aParams');
      gl.bindAttribLocation(program, 3, 'aMotion');
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
      }
      return program;
    }

    let starGlPool = null;

    function starCreateGlEngine() {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      let gl = null;
      try {
        gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
      } catch (error) {
        gl = null;
      }
      if (!gl) {
        try { gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true }); } catch (error) { gl = null; }
      }
      if (!gl) return null;
      let maxPoint = null;
      try { maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE); } catch (error) { maxPoint = null; }
      if (!maxPoint || maxPoint[1] < 64) {
        try {
          const lose = gl.getExtension('WEBGL_lose_context');
          if (lose) lose.loseContext();
        } catch (error) {}
        return null;
      }
      let coreProgram = null;
      let dustProgram = null;
      try {
        coreProgram = starProgram(gl, STARDUST_CORE_VERTEX, STARDUST_CORE_FRAGMENT);
        dustProgram = starProgram(gl, STARDUST_DUST_VERTEX, STARDUST_DUST_FRAGMENT);
      } catch (error) {
        coreProgram = null;
        dustProgram = null;
      }
      if (!coreProgram || !dustProgram) {
        try {
          if (coreProgram) gl.deleteProgram(coreProgram);
          if (dustProgram) gl.deleteProgram(dustProgram);
        } catch (error) {}
        return null;
      }
      const engine = {
        canvas, gl, coreProgram, dustProgram,
        buffer: gl.createBuffer(),
        coreTime: gl.getUniformLocation(coreProgram, 'uTime'),
        coreRes: gl.getUniformLocation(coreProgram, 'uRes'),
        coreDpr: gl.getUniformLocation(coreProgram, 'uDpr'),
        coreAccent: gl.getUniformLocation(coreProgram, 'uAccent'),
        dustTime: gl.getUniformLocation(dustProgram, 'uTime'),
        dustRes: gl.getUniformLocation(dustProgram, 'uRes'),
        dustDpr: gl.getUniformLocation(dustProgram, 'uDpr'),
        dustColor: gl.getUniformLocation(dustProgram, 'uColor'),
        lost: false,
        pooled: false,
        busy: false,
      };
      canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); engine.lost = true; }, false);
      return engine;
    }

    function starDropGl(engine) {
      if (!engine) return;
      if (starGlPool === engine) starGlPool = null;
      engine.pooled = false;
      try {
        engine.busy = false;
        if (engine.buffer) engine.gl.deleteBuffer(engine.buffer);
        if (engine.coreProgram) engine.gl.deleteProgram(engine.coreProgram);
        if (engine.dustProgram) engine.gl.deleteProgram(engine.dustProgram);
        const lose = engine.gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch (error) {}
    }

    function starPrepareGl() {
      if (typeof document === 'undefined') return;
      if (starGlPool && !starGlPool.lost && !starGlPool.busy) return;
      if (starGlPool && starGlPool.lost) starDropGl(starGlPool);
      if (starGlPool) return;
      const engine = starCreateGlEngine();
      if (engine) {
        engine.pooled = true;
        starGlPool = engine;
      }
    }

    function starAcquireGl() {
      if (starGlPool && !starGlPool.lost && !starGlPool.busy) {
        starGlPool.busy = true;
        return starGlPool;
      }
      if (starGlPool && starGlPool.lost) starDropGl(starGlPool);
      const extra = starCreateGlEngine();
      if (!extra) return null;
      extra.busy = true;
      if (!starGlPool) {
        extra.pooled = true;
        starGlPool = extra;
      }
      return extra;
    }

    function starGlRenderer(engine, rows, width, height, scale, palette) {
      const canvas = engine.canvas;
      const gl = engine.gl;
      if (engine.lost || gl.isContextLost()) return null;
      const coreProgram = engine.coreProgram;
      const dustProgram = engine.dustProgram;

      let coreCount = 0;
      let dustCount = 0;
      for (const row of rows) {
        coreCount += row.particles.coreCount;
        dustCount += row.particles.dustCount;
      }
      const data = new Float32Array((dustCount + coreCount) * 13);
      let offset = 0;
      for (const row of rows) {
        const dust = row.particles.dust;
        const count = row.particles.dustCount;
        const localX = row.localX;
        const localY = row.localY;
        for (let i = 0; i < count; i++) {
          const src = i * 13;
          data[offset++] = dust[src] + localX;
          data[offset++] = dust[src + 1] + localY;
          data[offset++] = Math.min(1, dust[src + 2] * palette.dustAlpha);
          data[offset++] = dust[src + 3];
          data[offset++] = dust[src + 4];
          data[offset++] = dust[src + 5];
          data[offset++] = dust[src + 6];
          data[offset++] = dust[src + 7];
          data[offset++] = dust[src + 8];
          data[offset++] = dust[src + 9];
          data[offset++] = dust[src + 10];
          data[offset++] = dust[src + 11];
          data[offset++] = dust[src + 12];
        }
      }
      for (const row of rows) {
        const core = row.particles.core;
        const count = row.particles.coreCount;
        const localX = row.localX;
        const localY = row.localY;
        for (let i = 0; i < count; i++) {
          const src = i * 13;
          data[offset++] = core[src] + localX;
          data[offset++] = core[src + 1] + localY;
          data[offset++] = core[src + 2];
          data[offset++] = core[src + 3];
          data[offset++] = core[src + 4];
          data[offset++] = core[src + 5];
          data[offset++] = core[src + 6];
          data[offset++] = core[src + 7];
          data[offset++] = core[src + 8];
          data[offset++] = core[src + 9];
          data[offset++] = core[src + 10];
          data[offset++] = core[src + 11];
          data[offset++] = core[src + 12];
        }
      }
      const buffer = engine.buffer || gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 52, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 52, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 52, 20);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 52, 36);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.enable(gl.BLEND);

      const coreTime = engine.coreTime;
      const dustTime = engine.dustTime;
      gl.useProgram(coreProgram);
      gl.uniform2f(engine.coreRes, width, height);
      gl.uniform1f(engine.coreDpr, scale);
      gl.uniform3f(engine.coreAccent, palette.accent[0] / 255, palette.accent[1] / 255, palette.accent[2] / 255);
      gl.useProgram(dustProgram);
      gl.uniform2f(engine.dustRes, width, height);
      gl.uniform1f(engine.dustDpr, scale);
      gl.uniform3f(engine.dustColor, palette.dust[0] / 255, palette.dust[1] / 255, palette.dust[2] / 255);

      let released = false;
      return {
        get lost() { return engine.lost; },
        render(time) {
          if (engine.lost || gl.isContextLost()) return;
          gl.clear(gl.COLOR_BUFFER_BIT);
          if (dustCount > 0) {
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
            gl.useProgram(dustProgram);
            gl.uniform1f(dustTime, time);
            gl.drawArrays(gl.POINTS, 0, dustCount);
          }
          if (coreCount > 0) {
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(coreProgram);
            gl.uniform1f(coreTime, time);
            gl.drawArrays(gl.POINTS, dustCount, coreCount);
          }
        },
        dispose() {
          if (released) return;
          released = true;
          try {
            engine.busy = false;
            if (!engine.pooled) starDropGl(engine);
          } catch (error) {}
        },
      };
    }

    function star2dRenderer(canvas, rows, width, height, scale, palette) {
      const g = canvas.getContext('2d');
      if (!g) return null;
      let glow = null;
      function makeGlow() {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const gg = c.getContext('2d');
        if (!gg) return c;
        const grad = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(' + palette.dust[0] + ',' + palette.dust[1] + ',' + palette.dust[2] + ',.95)');
        grad.addColorStop(0.16, 'rgba(' + palette.dust[0] + ',' + palette.dust[1] + ',' + palette.dust[2] + ',.5)');
        grad.addColorStop(0.42, 'rgba(' + palette.dust[0] + ',' + palette.dust[1] + ',' + palette.dust[2] + ',.13)');
        grad.addColorStop(1, 'rgba(' + palette.dust[0] + ',' + palette.dust[1] + ',' + palette.dust[2] + ',0)');
        gg.fillStyle = grad;
        gg.fillRect(0, 0, 128, 128);
        return c;
      }
      return {
        get lost() { return false; },
        render(time) {
          if (!glow) glow = makeGlow();
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, canvas.width, canvas.height);
          g.setTransform(scale, 0, 0, scale, 0, 0);
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = 1;
          for (const row of rows) {
            const data = row.particles.dust;
            const count = row.particles.dustCount;
            const localX = row.localX;
            const localY = row.localY;
            for (let i = 0; i < count; i++) {
              const o = i * 13;
              const age = time - data[o + 5];
              if (age < 0) continue;
              const u = age / data[o + 6];
              if (u >= 1) continue;
              const e = 1 - Math.pow(1 - u, 2.2);
              const q = Math.pow(u, 0.8);
              const x = data[o] + localX + data[o + 7] * e + Math.sin(data[o + 10] + u * data[o + 11]) * data[o + 9] * q;
              const y = data[o + 1] + localY - data[o + 8] * e + Math.cos(data[o + 10] * 0.88 + u * data[o + 11] * 0.8) * data[o + 9] * 0.55 * q;
              const fade = Math.min(1, u * 7) * Math.pow(1 - u, 1.3);
              const size = data[o + 12] * (0.62 + 0.52 * Math.sin(Math.PI * Math.min(1, u * 1.15)));
              g.globalAlpha = Math.min(1, data[o + 2] * palette.dustAlpha) * fade;
              g.drawImage(glow, x - size, y - size, size * 2, size * 2);
            }
          }
          g.globalCompositeOperation = 'source-over';
          for (const row of rows) {
            const data = row.particles.core;
            const count = row.particles.coreCount;
            const localX = row.localX;
            const localY = row.localY;
            for (let i = 0; i < count; i++) {
              const o = i * 13;
              const age = time - data[o + 5];
              if (age < 0) {
                g.globalAlpha = 1;
                g.fillStyle = 'rgb(' + Math.round(data[o + 2] * 255) + ',' + Math.round(data[o + 3] * 255) + ',' + Math.round(data[o + 4] * 255) + ')';
                g.fillRect(data[o] + localX - 0.5, data[o + 1] + localY - 0.5, 1, 1);
                continue;
              }
              const u = age / data[o + 6];
              if (u >= 1) continue;
              const e = 1 - Math.pow(1 - u, 2.2);
              const q = Math.pow(u, 0.8);
              const x = data[o] + localX + data[o + 7] * e + Math.sin(data[o + 10] + u * data[o + 11]) * data[o + 9] * q;
              const y = data[o + 1] + localY - data[o + 8] * e + Math.cos(data[o + 10] * 0.88 + u * data[o + 11] * 0.8) * data[o + 9] * 0.55 * q;
              const fade = 1 - starSmoothstep(0.38, 1, u);
              const twinkle = 1 - 0.1 * starSmoothstep(0.35, 1, u) * (0.5 + 0.5 * Math.sin(data[o + 10] + u * 18));
              const alpha = fade * twinkle;
              if (alpha <= 0.004) continue;
              const size = 1.04 * (1 + 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.3))) * (1 - 0.32 * u);
              const mixv = data[o + 12] * starSmoothstep(0, 0.28, u) * (1 - Math.pow(u, 1.4));
              const r = Math.round(data[o + 2] * 255);
              const gg = Math.round(data[o + 3] * 255);
              const b = Math.round(data[o + 4] * 255);
              const cr = Math.round(r + (palette.accent[0] - r) * mixv);
              const cg = Math.round(gg + (palette.accent[1] - gg) * mixv);
              const cb = Math.round(b + (palette.accent[2] - b) * mixv);
              g.globalAlpha = alpha;
              g.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
              g.fillRect(x - size / 2, y - size / 2, size, size);
            }
          }
          g.globalAlpha = 1;
        },
        dispose() {},
      };
    }

    function starRowBackground(row, bgAlpha) {
      const a = starClamp01(bgAlpha);
      const rawBg = row.rawBackground;
      const bg = rawBg && rawBg[3] > 0
        ? 'rgba(' + Math.round(rawBg[0]) + ',' + Math.round(rawBg[1]) + ',' + Math.round(rawBg[2]) + ',' + (rawBg[3] * a).toFixed(4) + ')'
        : 'transparent';
      if (row.lastBackground !== bg) {
        row.node.style.backgroundColor = bg;
        row.lastBackground = bg;
      }
      const rawBorder = row.rawBorder;
      const border = rawBorder && rawBorder[3] > 0
        ? 'rgba(' + Math.round(rawBorder[0]) + ',' + Math.round(rawBorder[1]) + ',' + Math.round(rawBorder[2]) + ',' + (rawBorder[3] * a).toFixed(4) + ')'
        : 'transparent';
      if (row.lastBorder !== border) {
        row.node.style.borderTopColor = border;
        row.lastBorder = border;
      }
    }

    // An aborted signal stops the exit and restores the rows it touched.
    const CLIP_OVERFLOW = /^(auto|scroll|hidden|clip)$/;

    function viewClip(table, left, top, right, bottom) {
      const view = { left, top, right, bottom };
      for (let node = table.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        const clipX = CLIP_OVERFLOW.test(style.overflowX);
        const clipY = CLIP_OVERFLOW.test(style.overflowY);
        if (!clipX && !clipY) continue;
        const rect = node.getBoundingClientRect();
        if (clipX) { view.left = Math.max(view.left, rect.left); view.right = Math.min(view.right, rect.right); }
        if (clipY) { view.top = Math.max(view.top, rect.top); view.bottom = Math.min(view.bottom, rect.bottom); }
      }
      return view;
    }

    function findScrollContainer(table) {
      for (let node = table.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (!CLIP_OVERFLOW.test(style.overflowY)) continue;
        if (typeof node.scrollTop === 'number' && typeof node.scrollHeight === 'number'
          && typeof node.clientHeight === 'number' && node.scrollHeight > node.clientHeight + 1) {
          return node;
        }
      }
      return null;
    }

    function initCollapsedProxy(proxy) {
      const style = proxy.style;
      style.boxSizing = 'border-box';
      style.overflow = 'hidden';
      style.minHeight = '0';
      style.visibility = 'hidden';
      style.pointerEvents = 'none';
      style.paddingTop = '0px';
      style.paddingBottom = '0px';
      style.borderTopWidth = '0px';
    }

    function classifyExitRows(bodyNodes, wanted, animatedSet, animatedEntries, view, baseCollapsingHeight) {
      const bodyCount = bodyNodes.length;
      const rawRuns = [];
      let lastAnimatedIndex = -1;
      let totalSelectedCount = animatedSet.size;
      const isWanted = (node) => wanted.has(node.dataset?.sessionId ?? node.getAttribute('data-session-id'));
      for (let i = 0; i < bodyCount; i++) {
        const node = bodyNodes[i];
        if (animatedSet.has(node)) {
          lastAnimatedIndex = i;
          continue;
        }
        if (!isWanted(node)) continue;
        totalSelectedCount++;
        const lastRun = rawRuns[rawRuns.length - 1];
        if (lastRun && lastRun.end === i - 1) lastRun.end = i;
        else rawRuns.push({ start: i, end: i });
      }
      const trimmedRuns = [];
      const extraVisibleRuns = [];
      const belowTrimmedRuns = [];
      let removedAbove = 0;
      let extraVisibleHeight = 0;
      let lastVisibleSelectedIndex = lastAnimatedIndex;
      const nodeRect = (idx) => bodyNodes[idx].getBoundingClientRect();
      const saveRange = (start, end) => {
        const saved = [];
        for (let i = start; i <= end; i++) saved.push(bodyNodes[i].style.cssText);
        return saved;
      };
      const pushTrimmed = (start, end, startRect, endRect, above) => {
        const height = Math.max(0, endRect.bottom - startRect.top);
        const run = { start, end, height, startTop: startRect.top, saved: saveRange(start, end) };
        trimmedRuns.push(run);
        if (above) removedAbove += height;
        else belowTrimmedRuns.push(run);
      };
      const pushExtraVisible = (start, end, startRect, endRect) => {
        const height = endRect.bottom - startRect.top;
        if (height <= 0) return;
        extraVisibleRuns.push({ start, end, height, proxy: bodyNodes[start], saved: saveRange(start, end) });
        extraVisibleHeight += height;
        if (end > lastVisibleSelectedIndex) lastVisibleSelectedIndex = end;
      };
      for (let r = 0; r < rawRuns.length; r++) {
        const raw = rawRuns[r];
        const startRect = nodeRect(raw.start);
        if (startRect.width <= 0 || startRect.height <= 0) continue;
        const endRect = raw.end === raw.start ? startRect : nodeRect(raw.end);
        if (Math.ceil(endRect.bottom) <= view.top) {
          pushTrimmed(raw.start, raw.end, startRect, endRect, true);
          continue;
        }
        if (Math.floor(startRect.top) >= view.bottom) {
          pushTrimmed(raw.start, raw.end, startRect, endRect, false);
          continue;
        }
        let curStart = raw.start;
        let curStartRect = startRect;
        if (Math.ceil(curStartRect.bottom) <= view.top) {
          let lo = curStart;
          let hi = raw.end;
          while (lo < hi) {
            const mid = (lo + hi + 1) >>> 1;
            if (Math.ceil(nodeRect(mid).bottom) <= view.top) lo = mid;
            else hi = mid - 1;
          }
          const aboveEndRect = nodeRect(lo);
          if (Math.ceil(aboveEndRect.bottom) <= view.top) {
            pushTrimmed(curStart, lo, curStartRect, aboveEndRect, true);
            curStart = lo + 1;
            if (curStart <= raw.end) curStartRect = nodeRect(curStart);
          }
        }
        if (curStart <= raw.end) {
          if (Math.floor(endRect.top) >= view.bottom) {
            let lo = curStart;
            let hi = raw.end;
            while (lo < hi) {
              const mid = (lo + hi) >>> 1;
              if (Math.floor(nodeRect(mid).top) >= view.bottom) hi = mid;
              else lo = mid + 1;
            }
            const belowStartRect = nodeRect(lo);
            if (Math.floor(belowStartRect.top) >= view.bottom) {
              if (lo > curStart) pushExtraVisible(curStart, lo - 1, curStartRect, nodeRect(lo - 1));
              pushTrimmed(lo, raw.end, belowStartRect, endRect, false);
            } else {
              pushExtraVisible(curStart, raw.end, curStartRect, endRect);
            }
          } else {
            pushExtraVisible(curStart, raw.end, curStartRect, endRect);
          }
        }
      }
      const collapsingHeight = baseCollapsingHeight + extraVisibleHeight;
      let farTail = null;
      const searchStart = Math.max(0, lastVisibleSelectedIndex + 1);
      if (totalSelectedCount < bodyCount && bodyCount - searchStart >= 16) {
        const farThreshold = view.bottom + collapsingHeight + 64;
        const belowTrimmedPrefix = new Float64Array(belowTrimmedRuns.length + 1);
        for (let i = 0; i < belowTrimmedRuns.length; i++) {
          belowTrimmedPrefix[i + 1] = belowTrimmedPrefix[i] + belowTrimmedRuns[i].height;
        }
        const selectedBelowBefore = (idx) => {
          let lo = 0;
          let hi = belowTrimmedRuns.length;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (belowTrimmedRuns[mid].end < idx) lo = mid + 1;
            else hi = mid;
          }
          let sum = belowTrimmedPrefix[lo];
          if (lo < belowTrimmedRuns.length && belowTrimmedRuns[lo].start < idx) {
            sum += Math.max(0, nodeRect(idx).top - belowTrimmedRuns[lo].startTop);
          }
          return sum;
        };
        const unselectedTop = (idx) => nodeRect(idx).top - selectedBelowBefore(idx);
        const lastBodyRect = nodeRect(bodyCount - 1);
        const firstSearchTop = unselectedTop(searchStart);
        const lastSearchTop = unselectedTop(bodyCount - 1);
        if (firstSearchTop <= lastSearchTop && lastSearchTop >= farThreshold) {
          let lo = searchStart;
          let hi = bodyCount - 1;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (unselectedTop(mid) < farThreshold) lo = mid + 1;
            else hi = mid;
          }
          while (lo < bodyCount && isWanted(bodyNodes[lo])) lo++;
          if (bodyCount - lo >= 16) {
            const tailNodes = [];
            const tailSaved = [];
            for (let i = lo; i < bodyCount; i++) {
              const node = bodyNodes[i];
              if (isWanted(node)) continue;
              tailNodes.push(node);
              tailSaved.push(node.style.cssText);
            }
            if (tailNodes.length >= 16) {
              const tailStartRect = nodeRect(lo);
              const farTotalHeight = lastBodyRect.bottom - tailStartRect.top;
              let farSelectedHeight = 0;
              for (let i = 0; i < belowTrimmedRuns.length; i++) {
                if (belowTrimmedRuns[i].start > lo) farSelectedHeight += belowTrimmedRuns[i].height;
              }
              const farUnselectedHeight = Math.max(0, farTotalHeight - farSelectedHeight);
              if (farUnselectedHeight > 0) {
                farTail = {
                  start: lo,
                  proxy: tailNodes[0],
                  nodes: tailNodes,
                  saved: tailSaved,
                  farUnselectedHeight,
                };
              }
            }
          }
        }
      }
      return {
        trimmedRuns,
        extraVisibleRuns,
        farTail,
        removedAbove,
        collapsingHeight,
        totalSelectedCount,
      };
    }

    let starPrepared = null;

    function stopPrepared(prep) {
      if (!prep) return;
      prep.cancelled = true;
      if (prep.raf && typeof cancelAnimationFrame === 'function') {
        try { cancelAnimationFrame(prep.raf); } catch (error) {}
      }
      if (prep.timer && typeof clearTimeout === 'function') clearTimeout(prep.timer);
    }

    function starCancelPrepared(owner) {
      if (owner && starPrepared !== owner) return;
      stopPrepared(starPrepared);
      starPrepared = null;
    }

    function visibleRowRange(rowNodes, viewTop, viewBottom) {
      const len = rowNodes.length;
      if (len === 0) return [];
      const result = [];
      if (len <= 24) {
        for (let i = 0; i < len; i++) {
          const node = rowNodes[i];
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          if (Math.ceil(rect.bottom) <= viewTop || Math.floor(rect.top) >= viewBottom) continue;
          result.push({ node, rect, index: i });
        }
        return result;
      }
      const firstRect = rowNodes[0].getBoundingClientRect();
      const lastRect = rowNodes[len - 1].getBoundingClientRect();
      if (firstRect.top > lastRect.top) {
        for (let i = 0; i < len; i++) {
          const node = rowNodes[i];
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          if (Math.ceil(rect.bottom) <= viewTop || Math.floor(rect.top) >= viewBottom) continue;
          result.push({ node, rect, index: i });
        }
        return result;
      }
      if (Math.ceil(lastRect.bottom) <= viewTop || Math.floor(firstRect.top) >= viewBottom) return result;
      let lo = 0;
      let hi = len - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const rect = mid === 0 ? firstRect : mid === len - 1 ? lastRect : rowNodes[mid].getBoundingClientRect();
        if (Math.ceil(rect.bottom) <= viewTop) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < len; i++) {
        const node = rowNodes[i];
        const rect = i === 0 ? firstRect : i === len - 1 ? lastRect : node.getBoundingClientRect();
        if (Math.floor(rect.top) >= viewBottom) break;
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (Math.ceil(rect.bottom) <= viewTop) continue;
        result.push({ node, rect, index: i });
      }
      return result;
    }

    function schedulePrepared(get, cancel, prep, entryAt) {
      const schedule = () => {
        if (get() !== prep || prep.cancelled || prep.complete) return;
        const step = () => {
          prep.raf = 0;
          prep.timer = 0;
          if (get() !== prep || prep.cancelled) return;
          try {
            const sliceStart = performance.now();
            while (prep.next < prep.entries.length) {
              entryAt(prep, prep.next++);
              if (performance.now() - sliceStart >= 6) break;
            }
            prep.complete = prep.next >= prep.entries.length;
          } catch (error) {
            cancel(prep);
            return;
          }
          if (!prep.complete) schedule();
        };
        if (typeof window.requestAnimationFrame === 'function') prep.raf = window.requestAnimationFrame(step);
        else if (typeof setTimeout === 'function') prep.timer = setTimeout(step, 16);
      };
      schedule();
    }

    function beginPrepared(get, cancel, set, create, entryAt, table, ids) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;
      if (!table || !table.isConnected || ids.length === 0) return;
      const key = ids.join('\u0001');
      const current = get();
      if (current && !current.cancelled && current.table === table && current.key === key) return;
      cancel();
      let prep = null;
      try { prep = create(table, ids); } catch (error) { return; }
      if (!prep) return;
      set(prep);
      schedulePrepared(get, cancel, prep, entryAt);
    }

    function starCreatePreparation(table, ids) {
      const wanted = new Set(ids);
      const rowNodes = Array.from(table.querySelectorAll('.sm-row-body'))
        .filter((node) => wanted.has(node.getAttribute('data-session-id')));
      if (rowNodes.length === 0) return null;
      const tableRect = table.getBoundingClientRect();
      const styleCache = new Map();
      const tableBackground = starResolveBackground(table, styleCache);
      const palette = starPalette(tableBackground);
      const padLeft = 28;
      const padTop = 96;
      const padRight = 180;
      const padBottom = 24;
      const rawView = viewClip(table, 0, 0, window.innerWidth, window.innerHeight);
      const view = {
        left: Math.ceil(rawView.left), top: Math.ceil(rawView.top),
        right: Math.floor(rawView.right), bottom: Math.floor(rawView.bottom),
      };
      view.styles = styleCache;
      const canvasLeft = Math.max(Math.floor(tableRect.left - padLeft), view.left);
      const canvasTop = Math.max(Math.floor(tableRect.top - padTop), view.top);
      const width = Math.min(Math.ceil(tableRect.right + padRight), view.right) - canvasLeft;
      const height = Math.min(Math.ceil(tableRect.bottom + padBottom), view.bottom) - canvasTop;
      if (width <= 0 || height <= 0) return null;
      const visible = visibleRowRange(rowNodes, view.top, view.bottom);
      const entries = [];
      for (const { node, rect } of visible) {
        if (Math.min(Math.ceil(rect.right), view.right) <= Math.max(Math.floor(rect.left), view.left)) continue;
        entries.push(starEntryFromRow(node, rect, styleCache, tableBackground));
      }
      return {
        table: table,
        key: ids.join('\u0001'),
        rowNodes: rowNodes,
        tableRect: { left: tableRect.left, top: tableRect.top, right: tableRect.right, bottom: tableRect.bottom },
        view: view,
        tableBackground: tableBackground,
        palette: palette,
        canvasLeft: canvasLeft,
        canvasTop: canvasTop,
        width: width,
        height: height,
        entries: entries,
        next: 0,
        complete: false,
        cancelled: false,
        raf: 0,
        timer: 0,
      };
    }

    function starPrepareEntry(prep, index) {
      const entry = prep.entries[index];
      entry.done = true;
      if (!entry.node.isConnected) return;
      const { node, originX, originY, sampleWidth, sampleHeight, background } = entry;
      const view = prep.view;
      const sampleData = starCaptureRow(node, originX, originY, sampleWidth, sampleHeight, background, view);
      if (!sampleData || sampleData.ink.length === 0) return;
      entry.particles = starBuildParticles(sampleData);
    }

    function starPreparedUsable(prep, table, ids) {
      if (!prep || prep.cancelled || prep.table !== table || prep.key !== ids.join('\u0001') || !table.isConnected) return false;
      const rect = table.getBoundingClientRect(), t = prep.tableRect;
      if (rect.left !== t.left || rect.top !== t.top) return false;
      const rawView = viewClip(table, 0, 0, window.innerWidth, window.innerHeight), v = prep.view;
      if (Math.ceil(rawView.left) !== v.left || Math.ceil(rawView.top) !== v.top
        || Math.floor(rawView.right) !== v.right || Math.floor(rawView.bottom) !== v.bottom) return false;
      for (const node of prep.rowNodes) if (!node.isConnected || (node.parentNode !== table && !table.contains(node))) return false;
      return true;
    }

    function starEntryFromRow(node, rect, styleCache, tableBackground) {
      const style = styleFor(styleCache, node);
      const rawBackground = starColor(style.backgroundColor);
      const rawBorder = starColor(style.borderTopColor);
      const background = starComposite(rawBackground, tableBackground);
      const border = starComposite(rawBorder, background);
      const originX = Math.floor(rect.left);
      const originY = Math.floor(rect.top);
      return {
        node: node,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
        originX: originX,
        originY: originY,
        sampleWidth: Math.ceil(rect.right) - originX,
        sampleHeight: Math.ceil(rect.bottom) - originY,
        rawBackground: rawBackground,
        rawBorder: rawBorder,
        background: background,
        border: border,
        paddingTop: parseFloat(style.paddingTop) || 0,
        paddingBottom: parseFloat(style.paddingBottom) || 0,
        borderWidth: parseFloat(style.borderTopWidth) || 0,
        savedStyle: node.style.cssText,
        done: false,
        particles: null,
      };
    }

    function starTakePreparation(table, ids) {
      const cached = starPrepared;
      if (starPreparedUsable(cached, table, ids)) {
        const tableRect = table.getBoundingClientRect();
        const view = cached.view;
        view.styles = new Map();
        const currentBg = starResolveBackground(table, view.styles);
        const canvasLeft = Math.max(Math.floor(tableRect.left - 28), view.left);
        const canvasTop = Math.max(Math.floor(tableRect.top - 96), view.top);
        const width = Math.min(Math.ceil(tableRect.right + 180), view.right) - canvasLeft;
        const height = Math.min(Math.ceil(tableRect.bottom + 24), view.bottom) - canvasTop;
        if (width > 0 && height > 0 && String(currentBg) === String(cached.tableBackground)) {
          starPrepared = null;
          stopPrepared(cached);
          const previous = new Map(cached.entries.map((entry) => [entry.node, entry]));
          const visible = visibleRowRange(cached.rowNodes, view.top, view.bottom);
          const entries = [];
          for (const { node, rect } of visible) {
            if (Math.min(Math.ceil(rect.right), view.right) <= Math.max(Math.floor(rect.left), view.left)) continue;
            const next = starEntryFromRow(node, rect, view.styles, cached.tableBackground);
            const old = previous.get(node);
            if (old && old.done && next.background.every((v, i) => v === old.background[i])
              && next.border.every((v, i) => v === old.border[i])
              && next.originX === old.originX && next.originY === old.originY
              && next.sampleWidth === old.sampleWidth && next.sampleHeight === old.sampleHeight
              && next.paddingTop === old.paddingTop && next.paddingBottom === old.paddingBottom
              && next.borderWidth === old.borderWidth
              && next.rect.left === old.rect.left && next.rect.top === old.rect.top && next.rect.width === old.rect.width
              && next.rect.height === old.rect.height && next.savedStyle === old.savedStyle) {
              entries.push(old);
            } else {
              entries.push(next);
            }
          }
          cached.entries = entries;
          cached.tableRect = { left: tableRect.left, top: tableRect.top, right: tableRect.right, bottom: tableRect.bottom };
          cached.canvasLeft = canvasLeft;
          cached.canvasTop = canvasTop;
          cached.width = width;
          cached.height = height;
          for (let i = 0; i < entries.length; i++) if (!entries[i].done) starPrepareEntry(cached, i);
          cached.next = entries.length;
          cached.complete = true;
          return cached;
        }
      }
      starCancelPrepared();
      const prep = starCreatePreparation(table, ids);
      if (!prep) return null;
      for (let i = 0; i < prep.entries.length; i++) starPrepareEntry(prep, i);
      prep.next = prep.entries.length;
      prep.complete = true;
      return prep;
    }

    function starPrepareStardust(table, ids) {
      beginPrepared(() => starPrepared, starCancelPrepared, (prep) => { starPrepared = prep; }, starCreatePreparation, starPrepareEntry, table, ids);
    }

    function runStardustExit(table, ids, signal) {
      return new Promise((resolve) => {
        if (!table || !table.isConnected || ids.length === 0 || signal?.aborted) return resolve();
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return resolve();
        if (document.hidden) return resolve();
        const wanted = new Set(ids);
        const bodyNodes = table.querySelectorAll('.sm-row-body');
        const rowNodes = Array.from(bodyNodes)
          .filter((node) => wanted.has(node.getAttribute('data-session-id')));
        if (rowNodes.length === 0) return resolve();
        const lastBatch = rowNodes.length === table.querySelectorAll('.sm-row-body').length;
        const reserve = lastBatch ? table.querySelector('.sm-exit-reserve') : null;
        const reserveMessage = reserve ? reserve.firstElementChild : null;
        const reserveSavedStyle = reserve ? reserve.style.cssText : '';
        const reserveMessageSavedStyle = reserveMessage ? reserveMessage.style.cssText : '';
        const reserveHeight = reserveMessage ? reserveMessage.getBoundingClientRect().height : 0;
        const tableHead = table.querySelector('.sm-row-head');
        const tableHeadHeight = tableHead ? tableHead.getBoundingClientRect().height : 0;
        const tableRowsHeight = Math.max(0, table.clientHeight - tableHeadHeight);
        const prep = starTakePreparation(table, ids);
        if (!prep) return resolve();
        const { view, tableBackground, palette, canvasLeft, canvasTop, width, height } = prep;
        const rows = prep.entries.filter((entry) => entry.particles).map((entry) => ({
          node: entry.node, height: entry.rect.height, localX: entry.originX - canvasLeft, localY: entry.originY - canvasTop,
          rawBackground: entry.rawBackground, rawBorder: entry.rawBorder,
          background: entry.background, border: entry.border, tableBackground,
          paddingTop: entry.paddingTop, paddingBottom: entry.paddingBottom, borderWidth: entry.borderWidth,
          savedStyle: entry.savedStyle, particles: entry.particles,
        }));
        if (rows.length === 0) return resolve();
        const animatedNodeSet = new Set(rows.map((r) => r.node));
        let baseCollapsingHeight = 0;
        for (const r of rows) baseCollapsingHeight += r.height;
        const {
          trimmedRuns,
          extraVisibleRuns,
          farTail,
          removedAbove,
          collapsingHeight,
        } = classifyExitRows(bodyNodes, wanted, animatedNodeSet, null, view, baseCollapsingHeight);
        const trimmedSelected = trimmedRuns.length > 0;
        const scroller = removedAbove > 0 ? findScrollContainer(table) : null;
        let offscreenCompacted = false;
        let savedScrollTop = 0;
        let scrollShifted = false;
        const pixels = width * height;
        const scale = Math.min(2, Math.max(1, Math.sqrt(4500000 / Math.max(1, pixels))));
        let canvas = null, renderer = null, engine = null;
        const overlayCss = 'position:fixed;left:' + canvasLeft + 'px;top:' + canvasTop + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:2147483000;display:block;opacity:0;';
        const attach = (node) => {
          const tw = Math.max(1, Math.round(width * scale));
          const th = Math.max(1, Math.round(height * scale));
          if (node.width !== tw) node.width = tw;
          if (node.height !== th) node.height = th;
          node.setAttribute('aria-hidden', 'true');
          node.style.cssText = overlayCss;
          document.body.appendChild(node);
        };
        try {
          engine = starAcquireGl();
          if (engine) {
            canvas = engine.canvas;
            attach(canvas);
            renderer = starGlRenderer(engine, rows, width, height, scale, palette);
          }
        } catch (error) {
          renderer = null;
        }
        if (engine && !renderer) {
          starDropGl(engine);
          if (canvas?.parentNode) canvas.remove();
          canvas = null;
          engine = null;
        }
        if (!renderer) {
          canvas = document.createElement('canvas');
          attach(canvas);
          try { renderer = star2dRenderer(canvas, rows, width, height, scale, palette); } catch (error) { renderer = null; }
        }
        if (!renderer) {
          if (canvas) canvas.remove();
          return resolve();
        }
        try { renderer.render(0); } catch (error) {}

        let raf = 0, started = 0, fallback = 0, elapsed = 0, lastTimestamp = 0, safety = 0, layoutObserver = null, resizeObserver = null;
        let activated = false, collapsed = false, finished = false;

        function restoreRows() {
          for (const row of rows) {
            row.node.style.cssText = row.savedStyle;
            for (const child of row.node.children) child.style.visibility = '';
          }
          if (offscreenCompacted) {
            offscreenCompacted = false;
            for (const run of trimmedRuns) {
              for (let i = run.start; i <= run.end; i++) bodyNodes[i].style.cssText = run.saved[i - run.start];
            }
            for (const run of extraVisibleRuns) {
              for (let i = run.start; i <= run.end; i++) bodyNodes[i].style.cssText = run.saved[i - run.start];
            }
            if (farTail) {
              for (let i = 0; i < farTail.nodes.length; i++) farTail.nodes[i].style.cssText = farTail.saved[i];
            }
            if (scrollShifted && scroller) {
              scroller.scrollTop = savedScrollTop;
              scrollShifted = false;
            }
          }
          if (reserve) reserve.style.cssText = reserveSavedStyle;
          if (reserveMessage) reserveMessage.style.cssText = reserveMessageSavedStyle;
        }

        function onLateAbort() {
          if (safety) clearTimeout(safety);
          safety = 0;
          restoreRows();
        }

        function finish(restore) {
          if (finished) return;
          finished = true;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          if (fallback) clearTimeout(fallback);
          window.removeEventListener('resize', onAbort);
          window.removeEventListener('pagehide', onAbort);
          window.removeEventListener('scroll', onScroll, { capture: true });
          document.removeEventListener('visibilitychange', onVisibility);
          signal?.removeEventListener('abort', onAbort);
          if (layoutObserver) layoutObserver.disconnect();
          if (resizeObserver) resizeObserver.disconnect();
          if (canvas.parentNode) canvas.remove();
          try { renderer.dispose(); } catch (error) {}
          if (restore) restoreRows();
          else {
            if (offscreenCompacted && farTail) {
              for (let i = 0; i < farTail.nodes.length; i++) farTail.nodes[i].style.cssText = farTail.saved[i];
            }
            signal?.addEventListener('abort', onLateAbort, { once: true });
          }
          resolve();
          const safetyMs = ids.length > 200 ? Math.min(30000, ids.length * 15) : 3000;
          if (!restore) {
            safety = setTimeout(() => {
              if (rows.some((row) => row.node.isConnected)
                || (offscreenCompacted && (trimmedRuns.some((run) => bodyNodes[run.start].isConnected)
                  || extraVisibleRuns.some((run) => run.proxy.isConnected)))) {
                restoreRows();
              }
            }, safetyMs);
          }
        }

        function onAbort() { finish(true); }
        function onScroll() { if (!collapsed) finish(true); }
        function onVisibility() { if (document.hidden) finish(true); }

        function activate() {
          if (activated) return;
          activated = true;
          for (const row of rows) {
            for (const child of row.node.children) child.style.visibility = 'hidden';
            row.node.style.pointerEvents = 'none';
            starRowBackground(row, 1);
          }
          canvas.style.opacity = '1';
        }

        function collapse(progress) {
          if (!collapsed) {
            collapsed = true;
            canvas.style.display = 'none';
            for (const row of rows) {
              row.node.style.overflow = 'hidden';
              row.node.style.boxSizing = 'border-box';
            }
            if (trimmedRuns.length > 0 || extraVisibleRuns.length > 0 || farTail !== null) {
              offscreenCompacted = true;
              for (const run of trimmedRuns) {
                for (let i = run.start; i <= run.end; i++) bodyNodes[i].style.display = 'none';
              }
              if (removedAbove > 0 && scroller) {
                savedScrollTop = scroller.scrollTop;
                scrollShifted = true;
                scroller.scrollTop = Math.max(0, savedScrollTop - removedAbove);
              }
              for (const run of extraVisibleRuns) {
                initCollapsedProxy(run.proxy);
                for (let i = run.start + 1; i <= run.end; i++) bodyNodes[i].style.display = 'none';
              }
              if (farTail) {
                initCollapsedProxy(farTail.proxy);
                farTail.proxy.style.height = farTail.farUnselectedHeight.toFixed(3) + 'px';
                for (let i = 1; i < farTail.nodes.length; i++) farTail.nodes[i].style.display = 'none';
              }
            }
          }
          if (reserve && reserveHeight > 0) {
            reserve.style.height = (reserveHeight * progress).toFixed(3) + 'px';
            if (reserveMessage) {
              reserveMessage.style.top = (-tableRowsHeight * (1 - progress)).toFixed(3) + 'px';
              if (trimmedSelected) reserveMessage.style.top = (-collapsingHeight * (1 - progress)).toFixed(3) + 'px';
              reserveMessage.style.opacity = String(starSmoothstep(0.16, 0.94, progress));
            }
          }
          const remain = 1 - progress;
          for (const row of rows) {
            row.node.style.height = (row.height * remain).toFixed(3) + 'px';
            row.node.style.paddingTop = (row.paddingTop * remain).toFixed(3) + 'px';
            row.node.style.paddingBottom = (row.paddingBottom * remain).toFixed(3) + 'px';
            if (row.borderWidth > 0) row.node.style.borderTopWidth = (row.borderWidth * remain).toFixed(3) + 'px';
          }
          for (const run of extraVisibleRuns) {
            run.proxy.style.height = (run.height * remain).toFixed(3) + 'px';
          }
        }

        function frame(timestamp) {
          if (finished) return;
          if (!table.isConnected || rows.some((row) => !row.node.isConnected)) {
            finish(true);
            return;
          }
          if (!started) {
            started = timestamp;
            lastTimestamp = timestamp;
          }
          elapsed += Math.min(64, Math.max(0, timestamp - lastTimestamp));
          lastTimestamp = timestamp;
          const t = elapsed;
          if (t < STARDUST.hold) {
            raf = requestAnimationFrame(frame);
            return;
          }
          if (t < STARDUST.hold + STARDUST.dissolve) {
            activate();
            const progress = starClamp01((t - STARDUST.hold) / STARDUST.dissolve);
            const bgAlpha = 1 - starSmoothstep(0.02, 0.78, progress);
            for (const row of rows) starRowBackground(row, bgAlpha);
            if (renderer.lost) {
              try { renderer.dispose(); } catch (error) {}
              const next = canvas.cloneNode(false);
              canvas.parentNode.insertBefore(next, canvas);
              canvas.remove();
              canvas = next;
              renderer = star2dRenderer(canvas, rows, width, height, scale, palette);
            }
            if (renderer) renderer.render(t);
            raf = requestAnimationFrame(frame);
            return;
          }
          const rawCollapse = starClamp01((t - STARDUST.hold - STARDUST.dissolve) / STARDUST.settle);
          collapse(starEaseInOutCubic(rawCollapse));
          if (rawCollapse >= 1) {
            finish(false);
            return;
          }
          raf = requestAnimationFrame(frame);
        }

        window.addEventListener('resize', onAbort);
        window.addEventListener('pagehide', onAbort);
        window.addEventListener('scroll', onScroll, { capture: true, passive: true });
        document.addEventListener('visibilitychange', onVisibility);
        signal?.addEventListener('abort', onAbort, { once: true });
        // A fixed overlay never reads row rects per frame; layout changes abort instead.
        if (typeof MutationObserver !== 'undefined') {
          layoutObserver = new MutationObserver(() => { if (!collapsed) finish(true); });
          layoutObserver.observe(table, { childList: true });
        }
        if (typeof ResizeObserver !== 'undefined') {
          let base = null;
          resizeObserver = new ResizeObserver((entries) => {
            if (collapsed || finished) return;
            const rect = entries[0].contentRect;
            if (base === null) { base = { width: rect.width, height: rect.height }; return; }
            if (Math.abs(rect.width - base.width) > 1 || Math.abs(rect.height - base.height) > 1) finish(true);
          });
          resizeObserver.observe(table);
        }
        fallback = setTimeout(() => finish(true), STARDUST.hold + STARDUST.dissolve + STARDUST.settle + 1200);
        raf = requestAnimationFrame(frame);
      });
    }
    const SHRED = { feed: 1560 };
    const rgbMix = (a, b, p) => a.slice(0, 3).map((v, i) => Math.round(v + (b[i] - v) * p));
    const rgbString = (a) => 'rgb(' + a.slice(0, 3).join(',') + ')';

    function shredFeed(time, duration) {
      const t = starClamp01(time / duration);
      const ramp = 0.087;
      if (t < ramp) {
        const u = t / ramp;
        return ramp * (u ** 3 - 0.5 * u ** 4) / (1 - ramp);
      }
      if (t > 1 - ramp) return 1 - shredFeed(duration - time, duration);
      return (t - ramp / 2) / (1 - ramp);
    }

    function shredContour(box, radius, s) {
      const { right, top, bottom } = box;
      const upper = top + radius;
      const lower = bottom - radius;
      const line = lower - upper;
      const corner = Math.PI * radius / 2;
      if (s < -corner || (radius === 0 && s < 0)) return [right - radius + s + corner, top, 0, -1];
      if (s > line + corner || (radius === 0 && s > line)) return [right - radius - (s - line - corner), bottom, 0, 1];
      if (s >= 0 && s <= line) return [right, upper + s, 1, 0];
      const start = s < 0;
      const a = (start ? s : s - line) / radius;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      return [right - radius + nx * radius, (start ? upper : lower) + ny * radius, nx, ny];
    }

    function shredContourPosition(box, radius, y) {
      const top = box.top + radius;
      const bottom = box.bottom - radius;
      if (radius > 0 && y < top) return radius * Math.asin(Math.max(-1, (y - top) / radius));
      if (radius > 0 && y > bottom) return bottom - top + radius * Math.asin(Math.min(1, (y - bottom) / radius));
      return Math.max(0, Math.min(bottom - top, y - top));
    }

    function shredLip(g, box, r, begin, end, offset, width, color) {
      if (end <= begin) return;
      const length = end - begin;
      const steps = Math.max(16, Math.ceil(length * 1.6));
      const feather = Math.min(10, length * 0.29);
      const lower = [];
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const span = length * i / steps;
        const [x, y, nx, ny] = shredContour(box, r, begin + span);
        const taper = starSmoothstep(0, feather, Math.min(span, length - span));
        const half = width * taper;
        const dx = offset * taper;
        const px = x + nx * (dx + half);
        const py = y + ny * (dx + half);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        lower.push([x + nx * (dx - half), y + ny * (dx - half)]);
      }
      for (let i = lower.length - 1; i >= 0; i--) g.lineTo(...lower[i]);
      g.closePath();
      const [ax, ay] = shredContour(box, r, begin);
      const [bx, by] = shredContour(box, r, end);
      const tone = g.createLinearGradient(ax, ay, bx, by);
      for (const [position, alpha] of [[0, 0], [0.07, 0.13], [0.16, 0.68], [0.24, 1], [0.76, 1], [0.84, 0.68], [0.93, 0.13], [1, 0]]) {
        tone.addColorStop(position, 'rgba(' + color.slice(0, 3).join(',') + ',' + alpha + ')');
      }
      g.fillStyle = tone;
      g.fill();
    }

    function shredChips(row, clip, palette) {
      const seed = starRng(0xf2a910 + row.order * 119);
      const chips = [];
      const laneCount = Math.max(6, Math.min(11, Math.round(row.height / 5)));
      const advance = Math.max(56, Math.round(row.width / 18));
      for (let lane = 0; lane < laneCount; lane++) {
        const phase = lane * 31 % advance;
        const y = (lane + 0.5) / laneCount * row.height;
        for (let n = 0; phase + n * advance < row.width; n++) {
          if ((lane * 3 + n * 2 + row.order) % 7 !== 1 && (lane * 3 + n * 2 + row.order) % 7 !== 4) continue;
          const travelled = Math.max(0, Math.min(row.width, phase + n * advance + seed() * 9));
          const at = Math.min(1, (travelled + 8 + seed() * 7) / row.width);
          let lo = 0;
          let hi = SHRED.feed;
          for (let i = 0; i < 13; i++) {
            const mid = (lo + hi) / 2;
            if (shredFeed(mid, SHRED.feed) < at) lo = mid; else hi = mid;
          }
          const x = Math.max(0, Math.min((clip?.width ?? row.width) - 1, Math.floor(row.width - travelled - 6)));
          const py = Math.max(0, Math.min((clip?.height ?? row.height) - 1, Math.floor(y)));
          const i = (py * (clip?.width ?? 0) + x) * 4;
          const ink = clip?.pixels?.subarray(i, i + 3);
          const tint = ink?.length === 3 ? rgbMix(palette, Array.from(ink), 0.24) : palette;
          const chip = {
            at: (lo + hi) / 2 + 26,
            y,
            width: 2.8 + seed() * 1.8,
            length: 8.5 + seed() * 5.8,
            velocity: [18, 39, 67, 94][(lane + n * 3) % 4] + seed() * 5,
            fall: 16 + seed() * 17,
            sway: (seed() - 0.5) * 10.5,
            turn: (seed() - 0.5) * 21,
            shadow: 52 + seed() * 27 - y * 0.15,
            color: rgbMix(tint, row.background, 0.08 + seed() * 0.37),
          };
          chip.colorFront = rgbString(chip.color);
          const grey = Math.round(chip.color.reduce((a, b) => a + b, 0) / 3);
          chip.colorBack = rgbString(rgbMix([grey, grey, grey], row.background, 0.44));
          chips.push(chip);
        }
      }
      return chips;
    }

    let shredPrepared = null;

    function shredCancelPrepared(owner) {
      if (owner && shredPrepared !== owner) return;
      stopPrepared(shredPrepared);
      shredPrepared = null;
    }

    function shredCreatePreparation(table, ids) {
      if (!table || !table.isConnected || ids.length === 0) return null;
      const bounds = table.getBoundingClientRect();
      const head = table.querySelector('.sm-row-head');
      if (bounds.width <= 0 || bounds.height <= 0 || !head) return null;
      const styleCache = new Map();
      const theme = getComputedStyle(table);
      styleCache.set(table, theme);
      const appBackground = starResolveBackground(table, styleCache);
      const view = viewClip(table, Math.max(0, bounds.left), Math.max(bounds.top, 0), window.innerWidth, window.innerHeight);
      if (view.bottom <= view.top || view.right <= Math.max(view.left, bounds.right - 9)) return null;
      const wanted = new Set(ids);
      const nodes = Array.from(table.querySelectorAll('.sm-row-body'));
      const visible = visibleRowRange(nodes, Math.floor(view.top), Math.ceil(view.bottom));
      const features = [];
      for (const { node, rect } of visible) {
        if (!wanted.has(node.dataset.sessionId)) continue;
        if (rect.bottom <= view.top || rect.top >= view.bottom) continue;
        const style = styleFor(styleCache, node);
        features.push({
          node,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
          background: starComposite(starColor(style.backgroundColor), appBackground),
          clip: null,
          done: false,
        });
        if (features.length >= 24) break;
      }
      if (!features.length) return null;
      return {
        table: table,
        key: ids.join('\u0001'),
        bounds: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom },
        view: { left: view.left, top: view.top, right: view.right, bottom: view.bottom },
        entries: features,
        styleCache: styleCache,
        next: 0,
        complete: false,
        cancelled: false,
        raf: 0,
        timer: 0,
      };
    }

    function shredPrepareEntry(prep, index) {
      const entry = prep.entries[index];
      entry.done = true;
      if (!entry.node.isConnected) return;
      const { rect, background } = entry;
      entry.clip = starCaptureRow(entry.node, rect.left, rect.top, Math.ceil(rect.width), Math.ceil(rect.height), background, undefined, prep.styleCache);
    }

    function shredPrepareShred(table, ids) {
      beginPrepared(() => shredPrepared, shredCancelPrepared, (prep) => { shredPrepared = prep; }, shredCreatePreparation, shredPrepareEntry, table, ids);
    }

    function shredTakePreparation(table, ids) {
      const prep = shredPrepared;
      if (!prep) return null;
      let usable = !prep.cancelled && prep.table === table && prep.key === ids.join('\u0001') && table.isConnected;
      if (usable) {
        const bounds = table.getBoundingClientRect();
        const view = viewClip(table, Math.max(0, bounds.left), Math.max(bounds.top, 0), window.innerWidth, window.innerHeight);
        usable = bounds.left === prep.bounds.left && bounds.top === prep.bounds.top && bounds.right === prep.bounds.right && bounds.bottom === prep.bounds.bottom
          && view.left === prep.view.left && view.top === prep.view.top && view.right === prep.view.right && view.bottom === prep.view.bottom;
      }
      shredCancelPrepared(prep);
      if (!usable) return null;
      const map = new Map();
      for (const entry of prep.entries) if (entry.done && entry.clip && entry.node.isConnected) map.set(entry.node, entry);
      return map;
    }

    function paintShredChips(g, row, time, right, cutRate) {
      if (time < 0 || time > (SHRED.feed * cutRate + 450)) return;
      for (const chip of row.chips) {
        const age = (time - chip.at * cutRate) / 1000;
        if (age <= 0 || age > 0.44) continue;
        const fall = chip.fall * age + 335 * age * age;
        const alpha = starSmoothstep(0, 0.038, age) * (1 - starSmoothstep(chip.shadow - 8, chip.shadow + 7, fall));
        if (alpha <= 0) continue;
        const x = right + 2.8 + chip.velocity * (1 - Math.exp(-age * 3.4)) / 3.4;
        const y = row.cutTop + chip.y + fall;
        const angle = 0.12 + chip.sway * age + 0.83 * starSmoothstep(0.04, 0.3, age);
        const roll = Math.cos(chip.turn * age);
        const length = chip.length * (0.18 + 0.82 * starSmoothstep(0, 0.049, age));
        const width = chip.width * (0.18 + 0.82 * Math.abs(roll));
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        g.globalAlpha = alpha;
        g.fillStyle = roll < 0 ? chip.colorBack : chip.colorFront;
        g.beginPath();
        g.moveTo(-length / 2, -width * 0.51);
        g.lineTo(length * 0.48, -width * 0.44);
        g.lineTo(length * 0.49, width * 0.47);
        g.lineTo(-length * 0.47, width * 0.49);
        g.closePath();
        g.fill();
        g.restore();
      }
    }

    function runShredExit(table, ids, signal) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (!table?.isConnected || !ids.length || signal?.aborted || reduced?.matches || document.hidden) return Promise.resolve();
      const bounds = table.getBoundingClientRect();
      const head = table.querySelector('.sm-row-head');
      const nodes = Array.from(table.querySelectorAll('.sm-row-body'));
      const wanted = new Set(ids);
      if (bounds.width <= 0 || bounds.height <= 0 || !head) return Promise.resolve();
      const styleCache = new Map();
      const theme = getComputedStyle(table);
      styleCache.set(table, theme);
      const appBackground = starResolveBackground(table, styleCache);
      const isLight = appBackground[0] * 0.2126 + appBackground[1] * 0.7152 + appBackground[2] * 0.0722 > 145;
      const palette = isLight ? [100, 105, 114] : [148, 152, 163];
      const cssRadius = parseFloat(theme.borderBottomRightRadius) || 0;
      const view = viewClip(table, Math.max(0, bounds.left), Math.max(bounds.top, 0), window.innerWidth, window.innerHeight);
      if (view.bottom <= view.top || view.right <= Math.max(view.left, bounds.right - 9)) return Promise.resolve();
      const visible = visibleRowRange(nodes, Math.floor(view.top), Math.ceil(view.bottom));
      const features = [];
      for (const { node, rect, index: order } of visible) {
        if (!wanted.has(node.dataset.sessionId)) continue;
        if (rect.bottom <= view.top || rect.top >= view.bottom) continue;
        const style = styleFor(styleCache, node);
        features.push({
          node, order, rect, startTop: rect.top, width: rect.width, height: rect.height, cutTop: rect.top,
          progress: 0, inline: node.style.cssText,
          paddingTop: parseFloat(style.paddingTop) || 0, paddingBottom: parseFloat(style.paddingBottom) || 0,
          borderTop: parseFloat(style.borderTopWidth) || 0, background: starComposite(starColor(style.backgroundColor), appBackground),
        });
        if (features.length >= 24) break;
      }
      if (!features.length) return Promise.resolve();
      const preparedClips = shredTakePreparation(table, ids);
      const hold = 120;
      const stagger = Math.min(82, Math.max(54, 580 / Math.max(1, features.length)));
      const feedDur = 640;
      const cutRate = feedDur / SHRED.feed;
      features.forEach((row, i) => {
        row.at = hold + i * stagger;
        row.feedDur = feedDur;
        const cached = preparedClips?.get(row.node);
        let clip = null;
        if (cached && cached.clip) {
          const sameRect = Math.abs(cached.rect.left - row.rect.left) <= 0.01 && Math.abs(cached.rect.top - row.rect.top) <= 0.01
            && Math.abs(cached.rect.width - row.width) <= 0.01 && Math.abs(cached.rect.height - row.height) <= 0.01;
          const sameColor = cached.background.every((value, index) => Math.abs(value - row.background[index]) <= 0.001);
          if (sameRect && sameColor) clip = cached.clip;
        }
        if (!clip) clip = starCaptureRow(row.node, row.rect.left, row.rect.top, Math.ceil(row.width), Math.ceil(row.height), row.background, undefined, styleCache);
        row.chips = shredChips(row, clip, palette);
      });
      const featureNodeSet = new Set(features.map((f) => f.node));
      let featuresTotalHeight = 0;
      for (const f of features) featuresTotalHeight += f.height;
      const {
        trimmedRuns,
        extraVisibleRuns,
        farTail,
        removedAbove,
        collapsingHeight,
        totalSelectedCount,
      } = classifyExitRows(nodes, wanted, featureNodeSet, null, view, featuresTotalHeight);
      const last = features[features.length - 1];
      const lastFeedEnd = last.at + feedDur;
      const collapseStart = lastFeedEnd;
      const collapseDur = 300;
      const end = collapseStart + collapseDur + 140;
      const reserve = totalSelectedCount === nodes.length ? table.querySelector('.sm-exit-reserve') : null;
      const message = reserve?.firstElementChild;
      const reserveInline = reserve?.style.cssText;
      const messageInline = message?.style.cssText;
      const reserveHeight = message?.getBoundingClientRect().height || 0;
      const headBottom = head.getBoundingClientRect().bottom;
      const scroller = removedAbove > 0 ? findScrollContainer(table) : null;
      const overlay = document.createElement('canvas');
      const left = Math.max(view.left, Math.floor(bounds.right - cssRadius - 10));
      const top = Math.floor(view.top);
      const width = Math.ceil(Math.min(bounds.right + 54, view.right) - left);
      const height = Math.ceil(Math.min(bounds.bottom + 120, view.bottom) - top);
      if (width <= 0 || height <= 0) return Promise.resolve();
      const pixelRatio = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
      overlay.setAttribute('aria-hidden', 'true');
      overlay.dataset.archiveDeleteOverlay = 'shred';
      overlay.width = Math.ceil(width * pixelRatio);
      overlay.height = Math.ceil(height * pixelRatio);
      overlay.style.cssText = 'position:fixed;left:' + left + 'px;top:' + top + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:2147483000;';
      const g = overlay.getContext('2d');
      if (!g) return Promise.resolve();
      g.setTransform(pixelRatio, 0, 0, pixelRatio, -left * pixelRatio, -top * pixelRatio);
      document.body.appendChild(overlay);

      return new Promise((resolve) => {
        let raf, timer, previous, safety, resizeObserver, contentObserver;
        let elapsed = 0, done = false, trimmed = false;
        let savedScrollTop = 0, scrollShifted = false;
        let startCardBottom = Math.min(bounds.bottom, view.bottom);
        const reducedChanged = () => { if (reduced?.matches) abort(); };
        const visibility = () => { if (document.hidden) abort(); };
        const onScroll = () => { if (!trimmed) abort(); };
        function abort() { finish(true); }
        function restore() {
          for (const row of features) row.node.style.cssText = row.inline;
          if (trimmed) {
            for (const run of trimmedRuns) {
              for (let i = run.start; i <= run.end; i++) nodes[i].style.cssText = run.saved[i - run.start];
            }
            for (const run of extraVisibleRuns) {
              for (let i = run.start; i <= run.end; i++) nodes[i].style.cssText = run.saved[i - run.start];
            }
            if (farTail) {
              for (let i = 0; i < farTail.nodes.length; i++) farTail.nodes[i].style.cssText = farTail.saved[i];
            }
            if (scrollShifted && scroller) {
              scroller.scrollTop = savedScrollTop;
              scrollShifted = false;
            }
            trimmed = false;
          }
          if (reserve) reserve.style.cssText = reserveInline;
          if (message) message.style.cssText = messageInline;
        }
        function lateAbort() {
          clearTimeout(safety);
          restore();
        }
        function finish(aborted) {
          if (done) return;
          done = true;
          cancelAnimationFrame(raf);
          clearTimeout(timer);
          resizeObserver?.disconnect();
          contentObserver?.disconnect();
          signal?.removeEventListener('abort', abort);
          reduced?.removeEventListener?.('change', reducedChanged);
          document.removeEventListener('visibilitychange', visibility);
          window.removeEventListener('resize', abort);
          window.removeEventListener('pagehide', abort);
          window.removeEventListener('scroll', onScroll, true);
          overlay.remove();
          if (aborted) restore();
          else {
            if (trimmed && farTail) {
              for (let i = 0; i < farTail.nodes.length; i++) farTail.nodes[i].style.cssText = farTail.saved[i];
            }
            signal?.addEventListener('abort', lateAbort, { once: true });
          }
          resolve();
          const safetyMs = ids.length > 200 ? Math.min(30000, ids.length * 15) : 3000;
          if (!aborted) safety = setTimeout(() => {
            if (features.some((row) => row.node.isConnected)
              || (trimmed && (trimmedRuns.some((run) => nodes[run.start].isConnected)
                || extraVisibleRuns.some((run) => run.proxy.isConnected)))) {
              restore();
            }
          }, safetyMs);
        }

        function trimOffscreenBeforeCollapse() {
          if (trimmed) return;
          trimmed = true;
          for (const run of trimmedRuns) {
            for (let i = run.start; i <= run.end; i++) nodes[i].style.display = 'none';
          }
          if (removedAbove > 0 && scroller) {
            savedScrollTop = scroller.scrollTop;
            scrollShifted = true;
            scroller.scrollTop = Math.max(0, savedScrollTop - removedAbove);
          }
          for (const run of extraVisibleRuns) {
            initCollapsedProxy(run.proxy);
            for (let i = run.start + 1; i <= run.end; i++) nodes[i].style.display = 'none';
          }
          if (farTail) {
            initCollapsedProxy(farTail.proxy);
            farTail.proxy.style.height = farTail.farUnselectedHeight.toFixed(3) + 'px';
            for (let i = 1; i < farTail.nodes.length; i++) farTail.nodes[i].style.display = 'none';
          }
          for (const row of features) {
            initCollapsedProxy(row.node);
          }
          startCardBottom = Math.min(table.getBoundingClientRect().bottom, view.bottom);
        }

        function draw(time) {
          for (const row of features) {
            if (time < row.at) continue;
            if (!trimmed) {
              const feed = shredFeed(time - row.at, row.feedDur);
              const translation = 'translate3d(' + ((row.width + 2) * feed).toFixed(3) + 'px,0,0)';
              if (row.node.style.transform !== translation) row.node.style.transform = translation;
              row.node.style.pointerEvents = 'none';
            }
          }
          let cp = 0;
          let removedVisible = 0;
          let addedReserve = 0;
          if (time >= collapseStart) {
            trimOffscreenBeforeCollapse();
            cp = starEaseInOutCubic((time - collapseStart) / collapseDur);
            const keep = 1 - cp;
            for (const row of features) {
              row.node.style.height = (row.height * keep).toFixed(3) + 'px';
              row.node.style.paddingTop = (row.paddingTop * keep).toFixed(3) + 'px';
              row.node.style.paddingBottom = (row.paddingBottom * keep).toFixed(3) + 'px';
              row.node.style.borderTopWidth = (row.borderTop * keep).toFixed(3) + 'px';
            }
            for (const run of extraVisibleRuns) {
              run.proxy.style.height = (run.height * keep).toFixed(3) + 'px';
            }
            removedVisible = collapsingHeight * cp;
            if (reserve && message && reserveHeight > 0) {
              addedReserve = reserveHeight * cp;
              reserve.style.height = addedReserve.toFixed(3) + 'px';
              message.style.top = (-collapsingHeight * keep).toFixed(3) + 'px';
              message.style.opacity = String(starSmoothstep(0.18, 0.92, cp));
            }
          }
          const firstV = features[0];
          const lastV = features[features.length - 1];
          let center = firstV.startTop + firstV.height / 2;
          let half = firstV.height * 0.44;
          const open = starSmoothstep(20, hold, time) * (1 - starSmoothstep(collapseStart + collapseDur * 0.55, end, time));
          let wSum = 0;
          let cSum = 0;
          let minT = Infinity;
          let maxB = -Infinity;
          for (const row of features) {
            const u = (time - row.at) / row.feedDur;
            const w = starSmoothstep(-0.18, 0.08, u) * (1 - starSmoothstep(0.84, 1.08, u));
            if (w <= 0.001) continue;
            const cy = row.startTop + row.height / 2;
            wSum += w;
            cSum += w * cy;
            minT = Math.min(minT, row.startTop + row.height * 0.06);
            maxB = Math.max(maxB, row.startTop + row.height * 0.94);
          }
          if (wSum > 0.001) {
            center = cSum / wSum;
            half = Math.max(firstV.height * 0.44, (maxB - minT) * 0.5 * Math.min(1, wSum * 0.85));
          } else if (time >= collapseStart) {
            center = lastV.startTop + lastV.height / 2;
            half = firstV.height * 0.44;
          }
          if (trimmed) {
            const liveBottom = Math.max(headBottom + reserveHeight, startCardBottom - removedVisible + addedReserve);
            center = Math.min(center, Math.max(headBottom + 8, liveBottom - 10));
            half *= (1 - cp * 0.85);
          }
          const liveBoxBottom = trimmed
            ? Math.max(headBottom + 8, startCardBottom - removedVisible + addedReserve - 0.32)
            : bounds.bottom - 0.32;
          const liveBox = { left: bounds.left, right: bounds.right - 0.32, top: bounds.top, bottom: liveBoxBottom };
          const r = Math.max(0, Math.min(cssRadius, (liveBox.bottom - liveBox.top) / 2, bounds.width / 2));
          g.clearRect(left, top, width, height);
          g.save();
          g.beginPath();
          g.rect(bounds.right, top, width, height);
          g.clip();
          for (let fi = 0; fi < features.length; fi++) {
            const fed = features[fi];
            if (time < fed.at) break;
            paintShredChips(g, fed, time - fed.at, bounds.right, cutRate);
          }
          g.restore();
          if (open <= 0.001) return;
          const s = shredContourPosition(liveBox, r, center);
          const hSpan = half * open;
          const borderTone = starComposite(starColor(theme.borderRightColor), appBackground);
          const inside = rgbMix(borderTone, isLight ? [79, 81, 86] : [17, 19, 23], 0.52 * open);
          const softEdge = rgbMix(borderTone, isLight ? [103, 105, 112] : [122, 126, 135], open * 0.28);
          shredLip(g, liveBox, r, s - hSpan, s + hSpan, -1.34 * open, 1.65 * open, inside);
          shredLip(g, liveBox, r, s - hSpan * 0.92, s + hSpan * 0.92, -2.45 * open, 0.29 * open, softEdge);
        }

        function frame(now) {
          if (done) return;
          if (signal?.aborted || !table.isConnected || features.some((row) => !row.node.isConnected)) return abort();
          if (previous !== undefined) elapsed += Math.min(64, Math.max(0, now - previous));
          previous = now;
          try { draw(Math.min(end, elapsed)); } catch { return abort(); }
          if (elapsed >= end) finish(false);
          else raf = requestAnimationFrame(frame);
        }

        signal?.addEventListener('abort', abort, { once: true });
        reduced?.addEventListener?.('change', reducedChanged);
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('resize', abort);
        window.addEventListener('pagehide', abort);
        window.addEventListener('scroll', onScroll, { capture: true, passive: true });
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (trimmed || done) return;
            const live = table.getBoundingClientRect();
            if (Math.abs(live.width - bounds.width) > 0.75 ||
                Math.abs(live.top - bounds.top) > 0.75 || Math.abs(live.left - bounds.left) > 0.75) abort();
          });
          resizeObserver.observe(table);
        }
        if (typeof MutationObserver !== 'undefined') {
          contentObserver = new MutationObserver(abort);
          contentObserver.observe(table, { childList: true, subtree: true, characterData: true });
        }
        timer = setTimeout(abort, end + 1200);
        raf = requestAnimationFrame(frame);
      });
    }

    function num(value) {
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
    }

    const LIST_CACHE_KEY = 'dsh-archive-sessions:list-cache:v1';

    function readStoredListCache() {
      try {
        const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
        const raw = storage?.getItem?.(LIST_CACHE_KEY);
        if (typeof raw !== 'string' || raw.length === 0) return null;
        const saved = JSON.parse(raw);
        if (!saved || saved.v !== 1 || typeof saved.at !== 'number' || !Array.isArray(saved.items)) return null;
        const items = saved.items.filter((item) => item !== null && typeof item === 'object' && typeof item.id === 'string');
        return { items, at: saved.at };
      } catch {
        return null;
      }
    }

    function persistListCache() {
      try {
        const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
        storage?.setItem?.(LIST_CACHE_KEY, JSON.stringify({ v: 1, at: listCache.at, items: listCache.items }));
      } catch {}
    }

    let persistCacheIdle = 0;

    function persistListCacheLater() {
      if (listCache.items.length <= 32 || typeof window === 'undefined' || typeof window.requestIdleCallback !== 'function') {
        persistListCache();
        return;
      }
      if (persistCacheIdle) {
        try { window.cancelIdleCallback?.(persistCacheIdle); } catch {}
      }
      persistCacheIdle = window.requestIdleCallback(() => {
        persistCacheIdle = 0;
        persistListCache();
      }, { timeout: 600 });
    }

    function waitSmoothFrame(minDelayMs = 0) {
      if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function'
        || typeof document === 'undefined' || document.hidden || prefersReducedMotion()) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        const finishFrame = () => { window.requestAnimationFrame(() => resolve()); };
        if (minDelayMs > 0 && typeof setTimeout === 'function') setTimeout(finishFrame, minDelayMs);
        else finishFrame();
      });
    }

    const storedList = readStoredListCache();
    const listCache = storedList ? { items: storedList.items, at: storedList.at } : { items: [], at: 0 };
    const viewState = { sort: { key: 'created', dir: 'desc' } };
    const externalRemovals = new Set();
    const emitExternalRemoval = (id) => { for (const listener of [...externalRemovals]) listener(id); };

    let listRequest = null;

    function fetchList() {
      if (listRequest === null) {
        listRequest = getJson('/session-manager/list').finally(() => { listRequest = null; });
      }
      return listRequest;
    }

    function prefetchList() {
      return fetchList().then((body) => {
        if (!Array.isArray(body.items)) return;
        listCache.items = body.items;
        listCache.at = Date.now();
        persistListCache();
      }).catch(() => {});
    }

    function reasonText(t, reason) {
      if (reason === 'session-running') return t('reasonLive');
      if (reason === 'session-deleted') return t('reasonDeleted');
      if (reason === 'not-archived') return t('reasonNotArchived');
      if (reason === 'invalid-session-id') return t('reasonInvalid');
      if (reason === 'delete-state-unreadable' || reason === 'delete-state-write-failed') return t('reasonStateFailed');
      return t('reasonDeleteFailed');
    }

    function stepText(t, step) {
      if (step === 'unpin') return t('stepUnpin');
      if (step === 'membership') return t('stepMembership');
      if (step === 'projection-cache') return t('stepProjection');
      if (step === 'archive-entry') return t('stepArchive');
      if (step === 'log') return t('stepLog');
      return step;
    }

    function buildResultNotice(t, body) {
      const results = Array.isArray(body.results) ? body.results : [];
      const failed = results.filter((entry) => entry.ok !== true);
      const pending = results.filter((entry) => entry.ok === true && entry.pending === true);
      const warnings = Array.isArray(body.warnings) ? body.warnings : [];
      const doneCount = results.length - failed.length - pending.length;
      const lines = [];
      for (const entry of failed) lines.push(`${entry.id}: ${reasonText(t, entry.reason)}`);
      if (warnings.length > 0) {
        lines.push(t('warningsLine').replace('{n}', String(warnings.length)));
        for (const warning of warnings) {
          lines.push(`  ${warning.id}: ${stepText(t, warning.step)} — ${reasonText(t, warning.reason)}`);
        }
      }
      const clean = failed.length === 0 && warnings.length === 0;
      const onlyFailure = failed.length > 0 && warnings.length === 0;
      return {
        tone: clean ? 'ok' : onlyFailure ? 'error' : 'warn',
        text: t('summary')
          .replace('{ok}', String(doneCount + pending.length))
          .replace('{fail}', String(failed.length))
          + (typeof body.freedBytes === 'number' && body.freedBytes > 0
            ? t('freed').replace('{size}', fmtBytes(body.freedBytes))
            : ''),
        detail: clean ? '' : lines.join('\n'),
        removed: new Set(results.filter((entry) => entry.ok === true).map((entry) => entry.id)),
      };
    }

    const MODAL_EXIT_MS = 200;

    function prefersReducedMotion() {
      try {
        return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      } catch {
        return false;
      }
    }

    function useDialogPresence(open) {
      const [mounted, setMounted] = React.useState(open);
      React.useEffect(() => {
        if (open) {
          setMounted(true);
          return undefined;
        }
        if (!mounted) return undefined;
        if (prefersReducedMotion()) {
          setMounted(false);
          return undefined;
        }
        const id = setTimeout(() => setMounted(false), MODAL_EXIT_MS);
        return () => clearTimeout(id);
      }, [open, mounted]);
      if (prefersReducedMotion()) return { mounted: open, closing: false };
      return { mounted: mounted || open, closing: mounted && !open };
    }

    function DeleteDialog({ open = true, t, description, busy, error, onConfirm, onCancel, cancelRef }) {
      const last = React.useRef(null);
      React.useEffect(() => {
        if (open && !busy) last.current = { description, busy, error };
      }, [open, busy, description, error]);
      const presence = useDialogPresence(open);
      if (!presence.mounted) return null;
      const closing = presence.closing;
      const view = closing && last.current ? last.current : { description, busy, error };
      return h('div', { className: 'sm-modal-root', role: 'presentation', 'data-state': closing ? 'closing' : 'open' },
        h('div', {
          className: 'sm-modal-mask', 'aria-hidden': 'true',
          onClick: () => { if (!view.busy && !closing) onCancel(); },
        }),
        h('div', {
          className: 'sm-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('confirmDeleteTitle'), tabIndex: -1,
          onKeyDown: (event) => {
            if (event.key !== 'Escape' || view.busy || closing) return;
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          },
        },
          h('div', { className: 'sm-modal-content' },
            h('div', { className: 'sm-modal-header' },
              h('h2', { className: 'sm-modal-title' }, t('confirmDeleteTitle')),
              h('button', { type: 'button', className: 'sm-modal-close', 'aria-label': t('cancel'), onClick: () => { if (!closing) onCancel(); } },
                h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', 'aria-hidden': true },
                  h('path', { d: 'M3.2 3.2l9.6 9.6M12.8 3.2l-9.6 9.6' })))),
            h('p', { className: 'sm-modal-description' }, view.description),
            view.error ? h('div', { className: 'sm-modal-body' }, h('div', { className: 'sm-modal-error', role: 'alert' }, view.error)) : null),
          h('div', { className: 'sm-modal-footer' },
            h('button', { type: 'button', className: 'sm-modal-btn sm-modal-btn-outline', ref: cancelRef, disabled: view.busy, onClick: () => { if (!closing) onCancel(); } }, t('cancel')),
            h('button', { type: 'button', className: 'sm-modal-btn sm-modal-btn-outline sm-modal-btn-danger', disabled: view.busy, onClick: () => { if (!closing) onConfirm(); } }, t('confirm')))));
    }

    function PreviewDialog({ open = true, t, preview, onClose }) {
      const last = React.useRef(null);
      React.useEffect(() => {
        if (open && preview) last.current = preview;
      }, [open, preview]);
      React.useEffect(() => {
        if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [open, onClose]);
      const presence = useDialogPresence(open);
      if (!presence.mounted) return null;
      const closing = presence.closing;
      const view = closing && last.current ? last.current : preview;
      if (!view) return null;
      const data = view.data;
      const metaParts = [];
      if (view.status === 'ready' && data && data.messageCount > 0) {
        metaParts.push(t('previewMessages').replace('{n}', String(data.messageCount)));
      }
      if (view.size) metaParts.push(view.size);
      if (view.created) metaParts.push(view.created);
      const formatMessage = (msg) => {
        if (!msg) return '';
        if (msg.text && msg.hasImage) return `${msg.text}\n${t('previewImage')}`;
        if (msg.hasImage) return t('previewImage');
        return msg.text || '';
      };
      const cards = [];
      if (view.status === 'ready' && data) {
        if (data.firstUser) {
          cards.push(h('div', { className: 'sm-preview-card', key: 'first' },
            h('div', { className: 'sm-preview-tag' }, t('previewFirst')),
            h('p', { className: 'sm-preview-text' }, formatMessage(data.firstUser))));
        }
        if (data.lastMessage) {
          cards.push(h('div', { className: 'sm-preview-card', key: 'last' },
            h('div', { className: 'sm-preview-tag' }, t('previewLast')),
            h('p', { className: 'sm-preview-text' }, formatMessage(data.lastMessage))));
        }
      }
      return h('div', { className: 'sm-modal-root', role: 'presentation', 'data-state': closing ? 'closing' : 'open' },
        h('div', {
          className: 'sm-modal-mask', 'aria-hidden': 'true',
          onClick: () => { if (!closing) onClose(); },
        }),
        h('div', {
          className: 'sm-modal sm-modal-preview', role: 'dialog', 'aria-modal': 'true', 'aria-label': view.title, tabIndex: -1,
        },
          h('div', { className: 'sm-modal-content' },
            h('div', { className: 'sm-modal-header' },
              h('h2', { className: 'sm-modal-title', title: view.title }, view.title),
              h('button', { type: 'button', className: 'sm-modal-close', 'aria-label': t('previewClose'), onClick: () => { if (!closing) onClose(); } },
                h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', 'aria-hidden': true },
                  h('path', { d: 'M3.2 3.2l9.6 9.6M12.8 3.2l-9.6 9.6' })))),
            metaParts.length > 0 ? h('div', { className: 'sm-preview-meta' }, metaParts.join(' · ')) : null),
          h('div', { className: 'sm-preview-body' },
            view.status === 'loading'
              ? h('div', { className: 'sm-preview-empty', role: 'status' }, t('previewLoading'))
              : view.status === 'error'
                ? h('div', { className: 'sm-preview-empty', role: 'alert' },
                    view.error === 'HTTP 404'
                      ? t('previewRestart')
                      : (view.error ? `${t('previewFailed')} (${view.error})` : t('previewFailed')))
                : cards.length > 0
                  ? cards
                  : h('div', { className: 'sm-preview-empty' }, t('previewEmpty')))));
    }

    function createStore(initial) {
      let current = initial;
      const listeners = new Set();
      const emit = () => { for (const listener of [...listeners]) listener(); };
      return {
        get: () => current,
        set: (next) => { current = next; emit(); },
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
      };
    }

    function createDeletePrompt() {
      const store = createStore(null);
      return { get: store.get, subscribe: store.subscribe, open: (request) => store.set(request), close: () => { if (store.get() !== null) store.set(null); } };
    }

    function FeedbackIcon({ tone }) {
      const props = { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
      return tone === 'ok'
        ? h('svg', props, h('circle', { cx: 8, cy: 8, r: 6.2 }), h('path', { d: 'M5.2 8.2l1.9 1.9 3.7-3.9' }))
        : h('svg', props, h('path', { d: 'M8 2.3l6 10.8H2z' }), h('path', { d: 'M8 6.2v3.2M8 11.3v.2' }));
    }

    function createFeedback() {
      const store = createStore(null);
      let nextId = 0;
      return {
        get: store.get,
        subscribe: store.subscribe,
        show: (tone, text, detail, placement = 'frame') => store.set({ id: ++nextId, tone, text, detail: detail || '', placement }),
        dismiss: (id) => {
          const current = store.get();
          if (current === null || (id !== undefined && current.id !== id)) return;
          store.set(null);
        },
        dismissPlacement: (placement) => {
          const current = store.get();
          if (current === null || current.placement !== placement) return;
          store.set(null);
        },
      };
    }

    const TOAST_EXIT_MS = 160;

    function FeedbackToast({ feedback, placement = 'page' }) {
      const [current, setCurrent] = React.useState(() => feedback.get());
      const [held, setHeld] = React.useState(null);
      const fadedRef = React.useRef(null);
      React.useEffect(() => feedback.subscribe(() => setCurrent(feedback.get())), [feedback]);
      React.useEffect(() => () => feedback.dismissPlacement(placement), [feedback, placement]);
      const owned = current && current.placement === placement ? current : null;
      React.useEffect(() => {
        if (owned) {
          setHeld(owned);
          return undefined;
        }
        if (!held) return undefined;
        if (held.id === fadedRef.current || prefersReducedMotion()) {
          setHeld(null);
          return undefined;
        }
        const id = setTimeout(() => setHeld(null), TOAST_EXIT_MS);
        return () => clearTimeout(id);
      }, [owned, held]);
      React.useEffect(() => {
        if (!current || current.placement !== placement) return undefined;
        const id = setTimeout(() => {
          fadedRef.current = current.id;
          feedback.dismiss(current.id);
        }, 3400);
        return () => clearTimeout(id);
      }, [feedback, current, placement]);
      const leaving = !owned && held !== null && held.id !== fadedRef.current && !prefersReducedMotion();
      const toast = owned || (leaving ? held : null);
      if (!toast) return null;
      return h('div', {
        key: toast.id,
        className: 'sm-feedback-toast sm-feedback-toast-' + placement,
        'data-tone': toast.tone,
        'data-state': leaving ? 'leaving' : 'shown',
        role: toast.tone === 'error' ? 'alert' : 'status',
        'aria-live': toast.tone === 'error' ? 'assertive' : 'polite',
      },
        h('span', { className: 'sm-feedback-icon' }, h(FeedbackIcon, { tone: toast.tone })),
        h('div', {}, h('div', {}, toast.text), toast.detail ? h('div', { className: 'sm-feedback-detail' }, toast.detail) : null));
    }

    function SessionDeleteDialog({ t, prompt, performDelete, notify }) {
      const [request, setRequest] = React.useState(() => prompt.get());
      const cancelRef = React.useRef(null);
      React.useEffect(() => prompt.subscribe(() => setRequest(prompt.get())), [prompt]);
      React.useEffect(() => { if (request) cancelRef.current?.focus?.(); }, [request]);
      const confirm = () => {
        const current = prompt.get();
        if (!current) return;
        prompt.close();
        void performDelete(current, notify).catch((error) => {
          notify('error', `${t('loadFailed')}${String(error?.message ?? error)}`, '');
        });
      };
      return h(DeleteDialog, {
        open: request !== null,
        t,
        description: t('confirmSingleTitle').replace('{title}', request?.title || request?.id || ''),
        cancelRef, onConfirm: confirm, onCancel: () => prompt.close(),
      });
    }

    function TrashIcon({ size = 16 }) {
      return strokeIcon(size, [
        'M1.28149 3.88831H14.7187',
        'M5.41602 3.88833V2.47962C5.41602 2.29282 5.52492 2.11366 5.71876 1.98157C5.9126 1.84948 6.17551 1.77527 6.44964 1.77527H9.55053C9.82466 1.77527 10.0876 1.84948 10.2814 1.98157C10.4753 2.11366 10.5842 2.29282 10.5842 2.47962V3.88833',
        'M2.57349 3.88831L3.19366 13.2943C3.21937 13.5502 3.33952 13.7872 3.53065 13.9593C3.72178 14.1313 3.97016 14.2259 4.22729 14.2246H11.7728C12.0299 14.2259 12.2783 14.1313 12.4694 13.9593C12.6605 13.7872 12.7807 13.5502 12.8064 13.2943L13.4266 3.88831',
        'M6.44946 6.98926V11.1238',
        'M9.55054 6.98926V11.1238',
      ]);
    }

    const previewCache = new Map();

    function startTitleMarquee(event) {
      if (prefersReducedMotion()) return;
      const el = event?.currentTarget;
      if (!el || typeof el.scrollWidth !== 'number' || typeof el.clientWidth !== 'number') return;
      const overflow = Math.ceil(el.scrollWidth - el.clientWidth);
      if (overflow <= 2) return;
      const duration = Math.min(12, Math.max(2.2, (overflow + 40) / 38));
      el.style?.setProperty?.('--sm-marquee-shift', `-${overflow + 8}px`);
      el.style?.setProperty?.('--sm-marquee-dur', `${duration.toFixed(2)}s`);
      if (el.dataset) el.dataset.marquee = 'true';
    }

    function stopTitleMarquee(event) {
      const el = event?.currentTarget;
      if (!el) return;
      if (el.dataset) delete el.dataset.marquee;
      el.style?.removeProperty?.('--sm-marquee-shift');
      el.style?.removeProperty?.('--sm-marquee-dur');
    }

    function buildSessionRow(item, checked, title, created, size, onToggle, onPreview) {
      return h('div', {
        key: item.id, className: 'sm-row sm-row-body', role: 'row',
        'data-session-id': item.id, 'data-selected': checked ? '' : undefined,
      },
        h('div', { role: 'cell' },
          h('input', { className: 'sm-checkbox', type: 'checkbox', 'aria-label': title, checked, onChange: () => onToggle(item.id) })),
        h('div', { role: 'cell', className: 'sm-cell-main' },
          h('button', {
            type: 'button', className: 'sm-session-title',
            onMouseEnter: startTitleMarquee, onMouseLeave: stopTitleMarquee, onBlur: stopTitleMarquee,
            onClick: () => onPreview?.(item, title, created, size),
          }, h('span', { className: 'sm-session-title-track' }, title)),
          h('div', { className: 'sm-session-line' }, h('span', { className: 'sm-session-id', title: item.id }, item.id))),
        h('div', { role: 'cell', className: 'sm-cell-path', title: item.cwd ?? undefined }, item.cwd ?? '—'),
        h('div', { role: 'cell', className: 'sm-cell-date', title: created }, created),
        h('div', { role: 'cell', className: 'sm-cell-date sm-cell-num' }, size));
    }

    function SessionManagerPage({ t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference }) {
      const [items, setItems] = React.useState(() => listCache.items);
      const [loading, setLoading] = React.useState(true);
      const [loaded, setLoaded] = React.useState(listCache.at > 0);
      const [loadError, setLoadError] = React.useState(null);
      const [query, setQuery] = React.useState('');
      const [selected, setSelected] = React.useState(() => new Set());
      const [busy, setBusy] = React.useState(false);
      const [confirming, setConfirming] = React.useState(false);
      const [sort, setSort] = React.useState(() => viewState.sort);
      const selectAllRef = React.useRef(null);
      const cancelRef = React.useRef(null);
      const tableRef = React.useRef(null);
      const aliveRef = React.useRef(true);
      const actionRef = React.useRef(null);
      const exitRef = React.useRef(null);
      const refreshSeq = React.useRef(0);
      const refreshButtonRef = React.useRef(null);
      const refreshMotion = React.useRef(null);
      const rowCacheRef = React.useRef(null);
      if (!rowCacheRef.current) rowCacheRef.current = new Map();
      const [refreshFeedback, setRefreshFeedback] = React.useState(false);
      const [preview, setPreview] = React.useState(null);
      const previewSeq = React.useRef(0);

      const closePreview = React.useCallback(() => {
        previewSeq.current += 1;
        setPreview(null);
      }, []);

      const openPreview = React.useCallback((item, title, created, size) => {
        const key = `${item.id}:${item.bytes ?? 0}`;
        const cached = previewCache.get(key);
        const seq = ++previewSeq.current;
        if (cached) {
          setPreview({ id: item.id, title, created, size, status: 'ready', data: cached });
          return;
        }
        setPreview({ id: item.id, title, created, size, status: 'loading', data: null });
        postBody('/session-manager/preview', { id: item.id }).then((data) => {
          if (previewCache.size >= 64) previewCache.delete(previewCache.keys().next().value);
          previewCache.set(key, data);
          if (!aliveRef.current || previewSeq.current !== seq) return;
          setPreview({ id: item.id, title, created, size, status: 'ready', data });
        }).catch((error) => {
          console.warn('dsh-archive-sessions: preview failed', error);
          if (!aliveRef.current || previewSeq.current !== seq) return;
          setPreview({ id: item.id, title, created, size, status: 'error', error: String(error?.message ?? ''), data: null });
        });
      }, []);

      React.useEffect(() => {
        viewState.sort = sort;
      }, [sort]);

      React.useEffect(() => {
        const onRemoved = (id) => {
          setItems((prev) => prev.some((item) => item.id === id) ? prev.filter((item) => item.id !== id) : prev);
          setSelected((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        };
        externalRemovals.add(onRemoved);
        return () => { externalRemovals.delete(onRemoved); };
      }, []);

      React.useEffect(() => {
        aliveRef.current = true;
        void deleteMotionPreference.load();
        return () => {
          aliveRef.current = false;
          refreshSeq.current++;
          refreshMotion.current?.cancel();
          refreshMotion.current = null;
          exitRef.current?.abort();
        };
      }, [deleteMotionPreference]);

      const refresh = React.useCallback(async (options = {}) => {
        const silent = options.silent === true;
        if (!aliveRef.current || (options.button && refreshMotion.current)) return;
        const request = ++refreshSeq.current;
        const current = () => aliveRef.current && refreshSeq.current === request;
        refreshMotion.current?.cancel();
        const motion = options.button ? startRefreshMotion(options.button.querySelector('svg')) : null;
        refreshMotion.current = motion;
        setRefreshFeedback(Boolean(motion));
        let ok = false;
        if (!silent) setLoading(true);
        setLoadError(null);
        try {
          const body = await fetchList();
          if (!current()) return;
          if (!Array.isArray(body.items)) throw new Error(t('invalidList'));
          const next = body.items;
          listCache.items = next;
          listCache.at = Date.now();
          persistListCache();
          setItems(next);
          setLoaded(true);
          const alive = new Set(next.map((item) => item.id));
          setSelected((prev) => {
            const kept = new Set([...prev].filter((id) => alive.has(id)));
            return kept.size === prev.size ? prev : kept;
          });
          ok = true;
        } catch (error) {
          if (current()) setLoadError(String(error?.message ?? error));
        } finally {
          if (current()) {
            setLoading(false);
            if (motion) void motion.finish(ok).finally(() => {
              if (!current()) return;
              refreshMotion.current = null;
              setRefreshFeedback(false);
            });
          }
        }
      }, [t]);

      React.useEffect(() => {
        void refresh({ button: refreshButtonRef.current });
      }, [refresh]);

      const locale = localeId?.();
      const formatted = React.useMemo(() => items.map((item) => ({
        item,
        title: item.title ?? item.id,
        created: fmtDate(item.createdAt, locale),
        size: fmtBytes(item.bytes),
        search: [item.title, item.cwd, item.id]
          .filter((value) => typeof value === 'string' && value.length > 0)
          .map((value) => value.toLowerCase()),
      })), [items, locale]);

      const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase();
        return formatted.filter((entry) => {
          if (entry.item.archived !== true) return false;
          if (entry.item.pendingDelete === true) return false;
          if (needle.length === 0) return true;
          return entry.search.some((value) => value.includes(needle));
        });
      }, [formatted, query]);

      const sorted = React.useMemo(() => {
        const rows = [...visible];
        const direction = sort.dir === 'asc' ? 1 : -1;
        rows.sort((left, right) => {
          const a = sort.key === 'size' ? num(left.item.bytes) : num(left.item.createdAt);
          const b = sort.key === 'size' ? num(right.item.bytes) : num(right.item.createdAt);
          if (a === b) return left.item.id < right.item.id ? -1 : left.item.id > right.item.id ? 1 : 0;
          return (a - b) * direction;
        });
        return rows;
      }, [visible, sort]);

      const selectedCount = selected.size;
      const allVisibleSelected = sorted.length > 0 && sorted.every((entry) => selected.has(entry.item.id));
      const hiddenSelected = Math.max(0, selectedCount - sorted.reduce(
        (count, entry) => count + (selected.has(entry.item.id) ? 1 : 0),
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
        cancelRef.current?.focus?.();
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        const motion = deleteMotionPreference.getSnapshot().value;
        if (motion !== 'stardust' && motion !== 'shred') return;
        const table = tableRef.current;
        if (!table) return;
        const chosen = new Set(selected);
        const ids = Array.from(table.querySelectorAll('.sm-row-body'))
          .map((node) => node.getAttribute('data-session-id'))
          .filter((id) => id !== null && chosen.has(id));
        if (ids.length === 0) return;
        const key = ids.join('\u0001');
        const timer = setTimeout(() => {
          try {
            if (motion === 'stardust') starPrepareStardust(table, ids);
            else shredPrepareShred(table, ids);
          } catch (error) {}
        }, 60);
        return () => {
          clearTimeout(timer);
          if (starPrepared && starPrepared.table === table && starPrepared.key === key) starCancelPrepared();
          if (shredPrepared && shredPrepared.table === table && shredPrepared.key === key) shredCancelPrepared();
        };
      }, [confirming]);

      const toggle = React.useCallback((id) => {
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }, []);

      const toggleAll = () => {
        setSelected((prev) => {
          const next = new Set(prev);
          const all = sorted.length > 0 && sorted.every((entry) => prev.has(entry.item.id));
          for (const entry of sorted) {
            if (all) next.delete(entry.item.id);
            else next.add(entry.item.id);
          }
          return next;
        });
      };

      const toggleSort = (key) => {
        setSort((prev) => prev.key === key
          ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
          : { key, dir: 'desc' });
      };

      const runAction = React.useCallback(
        async (route, ids) => {
          if (ids.length === 0 || busy || actionRef.current) return;
          actionRef.current = route;
          setBusy(true);
          feedback.dismiss();
          setConfirming(false);
          const actionStart = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0;
          let exitController = null;
          let exitPromise = null;
          let exitIds = [];
          let gateId = null;
          let gateReleased = false;
          const releaseGate = () => {
            if (!gateId || gateReleased) return;
            gateReleased = true;
            const token = gateId;
            gateId = null;
            fetch(apiUrl('/session-manager/delete'), {
              method: 'POST',
              cache: 'no-store',
              headers: { 'x-session-manager-gate-release': token },
              keepalive: true,
            }).catch(() => {});
          };
          try {
            if (route === 'delete' && ids.length > 4 && aliveRef.current && tableRef.current
              && typeof document !== 'undefined' && !document.hidden && !prefersReducedMotion()) {
              const gateMotion = deleteMotionPreference.getSnapshot().value;
              if (gateMotion === 'stardust' || gateMotion === 'shred') {
                gateId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
                pendingDeleteGate = { id: gateId, waitMs: gateMotion === 'shred' ? 7000 : 1500 };
              }
            }
            const request = postJson(`/session-manager/${route}`, { ids });
            if (route === 'delete' && aliveRef.current) {
              const table = tableRef.current;
              const motion = deleteMotionPreference.getSnapshot().value;
              if (table && motion !== 'none') {
                const chosen = new Set(ids);
                exitIds = Array.from(table.querySelectorAll('.sm-row-body'))
                  .map((node) => node.getAttribute('data-session-id'))
                  .filter((id) => id !== null && chosen.has(id));
              }
              if (exitIds.length > 0) {
                const controller = new AbortController();
                exitController = controller;
                exitRef.current = controller;
                let exit = null;
                try {
                  exit = motion === 'shred'
                    ? runShredExit(table, exitIds, controller.signal)
                    : runStardustExit(table, exitIds, controller.signal);
                } catch (error) {
                  console.warn('dsh-archive-sessions: exit animation skipped', error);
                }
                if (exit) {
                  exitPromise = exit
                    .catch((error) => { console.warn('dsh-archive-sessions: exit animation skipped', error); })
                    .finally(() => {
                      releaseGate();
                      if (exitRef.current === controller) exitRef.current = null;
                    });
                } else {
                  releaseGate();
                  if (exitRef.current === controller) exitRef.current = null;
                }
              } else {
                releaseGate();
              }
            }
            const body = await request;
            const resultNotice = buildResultNotice(t, body);
            const removed = resultNotice.removed;
            if (exitController && exitIds.some((id) => !removed.has(id))) exitController.abort();
            if (exitPromise) await exitPromise;
            else if (route === 'delete' && removed.size > 4 && actionStart > 0) {
              const remainModal = Math.max(0, MODAL_EXIT_MS + 16 - (performance.now() - actionStart));
              await waitSmoothFrame(remainModal);
            }
            if (route === 'delete' && removed.size > 0) {
              for (const id of removed) forgetRemovedSession(id);
            }
            if (!aliveRef.current) return;
            if (route === 'delete' && removed.size > 0) {
              setItems((prev) => prev.filter((item) => !removed.has(item.id)));
              listCache.items = listCache.items.filter((item) => !removed.has(item.id));
              persistListCacheLater();
              setSelected((prev) => {
                const next = new Set([...prev].filter((id) => !removed.has(id)));
                return next.size === prev.size ? prev : next;
              });
            } else if (route === 'restore' && removed.size > 0) {
              setItems((prev) => prev.filter((item) => !removed.has(item.id)));
              listCache.items = listCache.items.filter((item) => !removed.has(item.id));
              persistListCacheLater();
              setSelected((prev) => {
                const next = new Set([...prev].filter((id) => !removed.has(id)));
                return next.size === prev.size ? prev : next;
              });
            }
            feedback.show(resultNotice.tone, resultNotice.text, resultNotice.detail, 'page');
          } catch (error) {
            pendingDeleteGate = null;
            releaseGate();
            if (exitController) exitController.abort();
            if (exitPromise) await exitPromise;
            feedback.show('error', `${t('loadFailed')}${String(error?.message ?? error)}`, '', 'page');
          } finally {
            pendingDeleteGate = null;
            releaseGate();
            if ((route === 'delete' || route === 'restore') && ids.length > 4 && aliveRef.current) {
              await waitSmoothFrame(180);
            }
            const pageRefresh = refresh({ silent: true });
            if (route === 'delete') {
              try {
                await refreshSessions();
              } catch (error) {
                console.warn('dsh-archive-sessions: sidebar refresh failed', error);
              }
            } else if (route === 'restore') {
              try {
                await refreshSessions();
              } catch (error) {
                console.warn('dsh-archive-sessions: sidebar refresh failed', error);
              }
            }
            try { await pageRefresh; } catch {}
            actionRef.current = null;
            if (aliveRef.current) setBusy(false);
          }
        },
        [busy, feedback, refresh, refreshSessions, forgetRemovedSession, t, deleteMotionPreference],
      );

      const selectionNote = hiddenSelected > 0
        ? t('selectedHidden').replace('{n}', String(hiddenSelected))
        : '';

      const toolbar = h('div', { className: 'sm-toolbar' },
        h('div', { className: 'sm-search-field' },
          h('span', { className: 'sm-search-icon', 'aria-hidden': 'true' }, h(SearchIcon)),
          h('input', {
            className: 'sm-search', type: 'search', placeholder: t('searchPlaceholder'), 'aria-label': t('searchPlaceholder'),
            value: query, onChange: (event) => setQuery(event.target.value),
          }),
          query !== ''
            ? h('button', { type: 'button', className: 'sm-btn sm-search-clear', 'aria-label': t('clearSearch'), onClick: () => setQuery('') }, h(CloseIcon))
            : null),
        selectedCount > 0 ? h('span', { className: 'sm-status' }, t('selected').replace('{n}', String(selectedCount)) + selectionNote) : null,
        h('button', { type: 'button', className: 'sm-btn sm-btn-outline', disabled: selectedCount === 0 || busy, onClick: () => runAction('restore', [...selected]) }, t('restore')),
        h('button', { type: 'button', className: 'sm-btn sm-btn-outline sm-btn-danger', disabled: selectedCount === 0 || busy, onClick: () => setConfirming(true) }, t('remove')),
        h('button', {
          type: 'button', className: 'sm-btn sm-btn-outline', 'data-sm-refresh': true, ref: refreshButtonRef,
          'aria-busy': loading, disabled: loading || busy || refreshFeedback,
          onClick: (event) => refresh({ button: event.currentTarget }),
        },
          h('span', { className: 'sm-btn-icon', 'aria-hidden': 'true' }, h(RefreshIcon)),
          t('refresh')),
      );

      const confirmBar = h(DeleteDialog, {
        open: confirming,
        t,
        description: t('confirmTitle')
          .replace('{n}', String(selectedCount))
          .replace('{size}', fmtBytes(selectedBytes)) + selectionNote,
        busy, cancelRef,
        onConfirm: () => runAction('delete', [...selected]),
        onCancel: () => setConfirming(false),
      });

      const sortCell = (key, label) => h('div', {
        role: 'columnheader',
        'aria-sort': sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none',
      },
        h('button', {
          type: 'button', className: 'sm-sort', title: t('sortHint'),
          'data-active': sort.key === key ? 'true' : 'false', 'data-dir': sort.key === key ? sort.dir : undefined,
          onClick: () => toggleSort(key),
        },
          label,
          h('svg', {
            className: 'sm-sort-icon', width: 12, height: 12, viewBox: '1 1 14 14', fill: 'none', stroke: 'currentColor',
            strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
          }, h('path', { d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6', vectorEffect: 'non-scaling-stroke' }))));

      const headerRow = h('div', { className: 'sm-row sm-row-head', role: 'row' },
        h('div', { role: 'columnheader' },
          h('input', {
            className: 'sm-checkbox', type: 'checkbox', ref: selectAllRef, 'aria-label': t('selectAll'),
            checked: allVisibleSelected, disabled: sorted.length === 0, onChange: toggleAll,
          })),
        h('div', { role: 'columnheader' }, t('colSession')),
        h('div', { role: 'columnheader' }, t('colWorkspace')),
        sortCell('created', t('colCreated')),
        sortCell('size', t('colSize')));

      const rowCache = rowCacheRef.current;
      const liveRows = new Set();
      const rows = sorted.map((entry) => {
        const item = entry.item;
        const checked = selected.has(item.id);
        liveRows.add(item.id);
        let cached = rowCache.get(item.id);
        if (!cached || cached.item !== item || cached.checked !== checked ||
            cached.created !== entry.created || cached.title !== entry.title || cached.size !== entry.size) {
          cached = { item, checked, title: entry.title, created: entry.created, size: entry.size,
            node: buildSessionRow(item, checked, entry.title, entry.created, entry.size, toggle, openPreview) };
          rowCache.set(item.id, cached);
        }
        return cached.node;
      });
      for (const id of rowCache.keys()) if (!liveRows.has(id)) rowCache.delete(id);

      const tableStyle = { borderRadius: 'var(--dsw-radius-xl, 20px)' };
      const ready = loaded || items.length > 0;
      const table = (content) => h('div', {
        className: 'sm-table', style: tableStyle, ref: tableRef, role: 'table',
        'aria-label': t('nav'), 'aria-rowcount': String(sorted.length), 'aria-busy': busy || loading,
      }, headerRow, ...content);
      const emptyText = query.trim().length > 0 ? t('noMatch') : t('empty');
      const emptyReserve = h('div', { className: 'sm-exit-reserve', 'aria-hidden': 'true' }, h('div', { className: 'sm-empty' }, emptyText));
      const body = !ready
        ? null
        : sorted.length === 0
          ? table([h('div', { className: 'sm-empty' }, emptyText)])
          : table([...rows, emptyReserve]);

      return h('div', { className: 'sm-page' },
        h('div', { className: 'sm-feedback-dock' }, h(FeedbackToast, { feedback, placement: 'page' })),
        h('div', { className: 'sm-head' },
          h('div', {}, h('div', { className: 'sm-title' }, t('nav')), h('div', { className: 'sm-desc' }, t('desc')))),
        h('span', { className: 'sm-refresh-announcement', role: 'status' }, loading ? t('loading') : ''),
        loadError ? h('div', { className: 'sm-status sm-status-error', role: 'status' }, `${t('loadFailed')}${loadError}`) : null,
        toolbar, confirmBar,
        h(PreviewDialog, { open: preview !== null, t, preview, onClose: closePreview }),
        body);
    }

    function NavIcon({ size = 16, active = false }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: active ? 1.5 : 1.25, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M2.8 2h10.4a1.4 1.4 0 0 1 1.4 1.4v6.2a1.4 1.4 0 0 1-1.4 1.4H7.7L4.5 13.8V11H2.8a1.4 1.4 0 0 1-1.4-1.4V3.4A1.4 1.4 0 0 1 2.8 2z' }),
        h('path', { d: 'M4.5 5.6h7M4.5 8h4.2' }));
    }

    return {
      inject: ['contextMenus', 'slots', 'locale', 'sessions', 'uiWorkspace'],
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
        const forgetQueue = [];
        let forgetBurst = 0;
        let forgetBurstQueued = false;
        let forgetRaf = 0;
        let forgetTimer = 0;
        const resetForgetBurst = () => {
          if (forgetBurstQueued) return;
          forgetBurstQueued = true;
          Promise.resolve().then(() => { forgetBurst = 0; forgetBurstQueued = false; });
        };
        const pumpForgetQueue = () => {
          forgetRaf = 0;
          forgetTimer = 0;
          for (const id of forgetQueue.splice(0, 8)) {
            try { ctx.sessions.handleSessionRemoved?.(id); } catch {}
          }
          if (forgetQueue.length > 0) enqueueForgetPump();
        };
        const enqueueForgetPump = () => {
          if (forgetRaf || forgetTimer) return;
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            forgetRaf = window.requestAnimationFrame(pumpForgetQueue);
          } else if (typeof setTimeout === 'function') {
            forgetTimer = setTimeout(pumpForgetQueue, 16);
          } else {
            pumpForgetQueue();
          }
        };
        ctx.effect(() => () => {
          if (forgetRaf && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            try { window.cancelAnimationFrame(forgetRaf); } catch {}
          }
          if (forgetTimer && typeof clearTimeout === 'function') clearTimeout(forgetTimer);
          forgetRaf = 0;
          forgetTimer = 0;
          forgetQueue.length = 0;
        }, 'dsh-archive-sessions: removal pacer');
        const forgetRemovedSession = (id) => {
          resetForgetBurst();
          if (forgetBurst < 8 && forgetQueue.length === 0) {
            forgetBurst += 1;
            try { ctx.sessions.handleSessionRemoved?.(id); } catch {}
            return;
          }
          forgetQueue.push(id);
          enqueueForgetPump();
        };
        const deletePrompt = createDeletePrompt();
        const feedback = createFeedback();
        const toast = (tone, text, detail) => feedback.show(tone, text, detail, 'frame');
        const sidebarDeleting = new Set();
        const deleteFromSidebar = (request, notify) => {
          const id = request.sessionId;
          if (!id || sidebarDeleting.has(id)) return Promise.resolve();
          sidebarDeleting.add(id);
          const before = ctx.sessions.list.getSnapshot().byId[id];
          const wasMain = (before?.retainedBy?.mainView ?? 0) > 0;
          if (wasMain) {
            try { ctx.uiWorkspace.startSession(); } catch (error) {
              console.warn('dsh-archive-sessions: new session after delete failed', error);
            }
          }
          forgetRemovedSession(id);
          emitExternalRemoval(id);
          if (listCache.items.some((item) => item.id === id)) {
            listCache.items = listCache.items.filter((item) => item.id !== id);
            persistListCache();
          }
          return (async () => {
            try {
              const body = await postJson('/session-manager/delete', { ids: [id] });
              const notice = buildResultNotice(t, body);
              if (!notice.removed.has(id)) {
                try { await refreshSessions(); } catch {}
                notify(notice.tone, notice.text, notice.detail);
                return;
              }
              notify(notice.tone, notice.text, notice.detail);
              try { await refreshSessions(); } catch (error) {
                console.warn('dsh-archive-sessions: session refresh failed', error);
              }
            } catch (error) {
              try { await refreshSessions(); } catch {}
              notify('error', `${t('loadFailed')}${String(error?.message ?? error)}`, '');
            } finally {
              sidebarDeleting.delete(id);
            }
          })();
        };
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-archive-sessions.delete-confirm',
          order: 80,
        }, () => h(SessionDeleteDialog, {
          t,
          prompt: deletePrompt,
          performDelete: deleteFromSidebar,
          notify: toast,
        }))), 'dsh-archive-sessions: delete confirmation');
        ctx.effect(() => ctx.contextMenus.register({
          id: 'dsh-archive-sessions.delete',
          target: 'session',
          order: 700,
          resolve: (target) => [{
            id: 'delete-session',
            label: t('menuDelete'),
            icon: { key: 'dsh-archive-sessions.delete' },
            danger: true,
            separatorBefore: true,
            afterContent: true,
            run: () => { deletePrompt.open({ sessionId: target.sessionId, title: target.displayTitle }); },
          }],
        }), 'dsh-archive-sessions: session menu delete');
        ctx.effect(() => ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
          name: 'contextMenu.icon',
          key: 'dsh-archive-sessions.delete',
        }, TrashIcon)), 'dsh-archive-sessions: session menu icon');
        const localeId = () => {
          try {
            return ctx.locale.getLocale().active;
          } catch {
            return undefined;
          }
        };
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-archive-sessions.feedback-toast',
          order: 90,
        }, () => h(FeedbackToast, { feedback, placement: 'frame' }))), 'dsh-archive-sessions: feedback toast');
        const deleteMotionPreference = createDeleteMotionPreference();
        ctx.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: PLUGIN_ID,
        }, () => h(DeleteMotionSettings, { preference: deleteMotionPreference, t }))), 'dsh-archive-sessions: bundle preferences');
        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: PLUGIN_ID + '#' + SECTION_ID,
        }, ({ view } = {}) => view === 'page'
          ? h('div', { className: 'sm-motion-caption' }, t('archiveListLocation'))
          : null)), 'dsh-archive-sessions: component detail');
        ctx.effect(() => {
          const run = () => { void prefetchList(); };
          if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
            const id = window.requestIdleCallback(run, { timeout: 2000 });
            return () => { try { window.cancelIdleCallback?.(id); } catch {} };
          }
          if (typeof setTimeout !== 'function') return undefined;
          const id = setTimeout(run, 150);
          return () => clearTimeout(id);
        }, 'dsh-archive-sessions: list prefetch');
        ctx.effect(() => {
          let warmTimer = 0;
          let warmed = false;
          const maybeWarm = () => {
            if (warmed || warmTimer || typeof document === 'undefined' || prefersReducedMotion()) return;
            const snap = deleteMotionPreference.getSnapshot();
            if (snap.status !== 'ready' || snap.value !== 'stardust') return;
            warmTimer = setTimeout(() => {
              warmTimer = 0;
              if (warmed) return;
              warmed = true;
              try { starWarmColor(); starPrepareGl(); } catch (error) {}
            }, 50);
          };
          maybeWarm();
          const unsubscribe = deleteMotionPreference.subscribe(maybeWarm);
          return () => {
            unsubscribe();
            if (warmTimer) clearTimeout(warmTimer);
            warmTimer = 0;
          };
        }, 'dsh-archive-sessions: stardust warm');
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SECTION_ID,
          order: 50,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({ t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference }),
        }, () => h(SessionManagerPage, { t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference }))), 'dsh-archive-sessions: settings section');
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: SECTION_ID,
          order: 50,
        }, NavIcon)), 'dsh-archive-sessions: settings nav icon');
      },
    };
  },
});