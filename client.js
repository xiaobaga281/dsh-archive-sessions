window.__ModuleLoader__.load({
  id: 'dsh-archive-sessions',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PLUGIN_ID = 'dsh-archive-sessions';
    const NS = 'dsh-archive-sessions';
    const SECTION_ID = 'session-manager';

    const DELETE_MOTIONS = Object.freeze(['stardust', 'shred', 'none']);
    const DELETE_MOTION_URL = '/session-manager/delete-animation';

    function createDeleteMotionPreference() {
      const listeners = new Set();
      let current = { value: 'stardust', status: 'loading' };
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
            publish({ value: DELETE_MOTIONS.includes(result.motion) ? result.motion : 'stardust', status: 'ready' });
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
              t(choice === 'shred' ? 'deleteMotionShred' : choice === 'none' ? 'deleteMotionNone' : 'deleteMotionStardust'),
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
      },
    };

    const css = `
/* The page header copies the shipped Models and Agent-preset settings pages
   (ModelsSection.module.css / AgentPresetSection.module.css): a 16/24 weight-500
   title, a 14/22 tertiary intro 4px under it, and the title flush to the options
   column's content origin. The shell already pads that column
   (SettingsRoot.module.css .options: 0 24px 24px), so the page adds no padding
   of its own and the title lands on the same pixel as the official pages. Blocks
   are 24px apart, the same section gap those pages use. */
.sm-page { display: flex; flex-direction: column; gap: 24px; padding: 0; color: var(--dsw-alias-label-primary); }
/* The sticky toast dock is a zero-height flex child; without this its flex gap
   would push the title one gap below the official origin. */
.sm-page > .sm-feedback-dock { margin-bottom: -24px; }
.sm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.sm-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.sm-desc { margin-top: 4px; color: var(--dsw-alias-label-tertiary); font-size: 14px; line-height: 22px; }
.sm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
/* The toolbar filters and acts on the table directly under it, so the two read as
   one group rather than two page blocks: 12px instead of the 24px block gap
   (close to the official 10px group gap, but the toolbar is a 32px control row,
   not a caption). */
.sm-page > .sm-table { margin-top: -12px; }
/* Replicated from the shipped Input atom (primitives/src/client/Input.module.css):
   32px, 0.5px border-l4, radius-md, bg-layer-1, 14/22 input, business focus border. */
.sm-search-field { box-sizing: border-box; flex: 1 1 260px; min-width: 180px; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.sm-search-field:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.sm-search-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; color: var(--dsw-alias-label-tertiary); }
.sm-search { flex: 1; width: 0; min-width: 0; height: 100%; padding: 0; border: 0; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; }
.sm-search::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.sm-search::-webkit-search-cancel-button { -webkit-appearance: none; display: none; }
.sm-search-clear { flex: none; width: 28px; height: 28px; margin-right: -6px; padding: 0; color: var(--dsw-alias-label-tertiary); }
.sm-search-clear svg { width: 14px; height: 14px; }
@media (pointer: coarse) { .sm-search { font-size: 16px; } }
/* Replicated from the shipped Button atom, size sm (Button.module.css):
   28px, 12/18, padding 0 10px, radius-sm, ghost/outline/primary fills. */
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
@media (hover: hover) {
  .sm-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
}
.sm-btn-danger:not(:disabled) { color: var(--dsw-alias-state-error-primary); }
.sm-btn-icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; }
.sm-btn-icon svg { width: 13px; height: 13px; }
.sm-page [data-sm-refresh] .sm-btn-icon svg { transform-origin: center; transform-box: view-box; }
.sm-btn:focus-visible, .sm-sort:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.sm-status { min-height: 18px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.sm-status-error { color: var(--dsw-alias-state-error-primary); }
.sm-refresh-announcement { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Short-lived feedback styled like the shipped Toast: same gap, padding, dark
   surface and tinted icon. Every outcome auto-dismisses after the hold; failed
   rows remain in the table. */
.sm-feedback-toast { box-sizing: border-box; display: flex; align-items: flex-start; gap: 10px; width: max-content; padding: 12px 16px; border-radius: var(--dsw-radius-lg, 10px); background: var(--dsw-alias-toast-bg); color: var(--dsw-alias-toast-label); box-shadow: var(--dsw-elevation-prominent); font-size: 14px; line-height: 22px; text-align: left; white-space: normal; overflow-wrap: anywhere; pointer-events: none; animation: sm-feedback-in .16s ease-out, sm-feedback-out 1s ease 2.4s forwards; }
/* The settings page lives inside DSH's portalled settings panel (z-index 1000),
   so its Toast is rendered inside the page in a sticky zero-height dock, never
   behind that panel. The dock is right-aligned so it floats over the header's
   empty trailing space instead of covering the title or shifting the layout. */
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
/* A Toast dismissed by a newer action or replacement leaves the same way it
   arrived instead of vanishing between frames: a short ease-in fade back up,
   matching the shipped menu dismiss curve. */
.sm-feedback-toast[data-state='leaving'] { animation: sm-feedback-leave .16s ease-in forwards; }
@keyframes sm-feedback-leave { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) { .sm-feedback-toast { animation: none; } }
/* Mirrors the shipped Modal used by the Workspace delete dialog: same box,
   header, description rhythm and footer buttons, so both dialogs read as one
   family. Only the copy differs. */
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
/* Mirrors the entrance: while the dialog fades out (shipped Modal duration and
   curve) the layer stops taking input. Reduced motion unmounts it at once. */
.sm-modal-root[data-state='closing'] { pointer-events: none; }
.sm-modal-root[data-state='closing'] .sm-modal-mask::after,
.sm-modal-root[data-state='closing'] .sm-modal { animation-name: sm-modal-exit; animation-fill-mode: forwards; }
@keyframes sm-modal-exit { from { opacity: 1 } to { opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .sm-modal, .sm-modal-mask::after { animation: none; } }
/* Replicated from DSH's native settings cards (GeneralSection / ModelsSection):
   .card { border: 0.5px solid var(--dsw-alias-settings-card-stroke);
   border-radius: var(--dsw-radius-xl); background: var(--dsw-alias-settings-card-fill); }
   Inside, rows follow the native settings list: 0.5px border-l2 hairlines and
   13/20 text, with the native interactive surface on hover and selection. */
.sm-table { border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4)); border-radius: var(--dsw-radius-xl) !important; background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2)); overflow: hidden; }
/* The list fades in once when it first mounts (after the first read or from
   the cached paint); later row edits inside the mounted table keep the
   delete exit as their only motion. */
.sm-table { animation: sm-table-in .16s ease-out; }
@keyframes sm-table-in { from { opacity: 0 } to { opacity: 1 } }
.sm-row { display: grid; grid-template-columns: 24px minmax(0, 2fr) minmax(0, 1.55fr) minmax(112px, max-content) minmax(72px, max-content); align-items: center; gap: 10px; padding: 10px 8px; border-top: 0.5px solid var(--dsw-alias-border-l2); font-size: 13px; line-height: 20px; }
.sm-row-head { border-top: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; border-radius: 0; padding-top: 4px; padding-bottom: 6px; }
.sm-row-body { background: transparent; color: var(--dsw-alias-label-primary); }
.sm-row-body:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sm-row-body[data-selected] { background: var(--dsw-alias-interactive-bg-hover); }
.sm-exit-reserve { position: relative; height: 0; pointer-events: none; }
.sm-exit-reserve > .sm-empty { position: absolute; left: 0; right: 0; top: 0; opacity: 0; }
.sm-cell-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.sm-session-title { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sm-session-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.sm-session-id { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-family: ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-path { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-date { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.sm-cell-num { text-align: right; font-variant-numeric: tabular-nums; }
.sm-sort { display: inline-flex; align-items: center; justify-content: flex-start; gap: 5px; width: 100%; box-sizing: border-box; padding: 4px 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.sm-sort:hover { color: var(--dsw-alias-label-primary); }
.sm-sort-end { justify-content: flex-end; }
.sm-sort-icon { flex: none; width: 12px; height: 12px; color: var(--dsw-alias-label-tertiary); opacity: .38; transition: transform .15s ease, opacity .15s ease, color .15s ease; }
.sm-sort[data-active='true'] .sm-sort-icon { opacity: .9; color: var(--dsw-alias-label-primary); }
.sm-sort[data-dir='asc'] .sm-sort-icon { transform: rotate(180deg); }
/* Replicated from DSH's native list empty state: quiet, centred, caption color.
   The hairline above it is the same border-l2 rule the first body row carries,
   so the header keeps its divider even when the list is empty (and while the
   last rows collapse, the divider rides down with the message instead of
   vanishing). */
.sm-empty { padding: 28px 16px; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px; border-top: 0.5px solid var(--dsw-alias-border-l2); border-radius: 0; }
/* Replicated from the shipped Checkbox atom (Checkbox.module.css): 16px,
   0.5px border-l4, radius-xs, bg-layer-1; checked uses button-primary-fill
   with a foreground check mark, mixed uses a 8x2 dash. */
.sm-checkbox { appearance: none; -webkit-appearance: none; box-sizing: border-box; display: grid; place-items: center; flex: none; width: 16px; height: 16px; margin: 0; padding: 0; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary-foreground); cursor: pointer; transition: background-color .12s ease, border-color .12s ease, opacity .12s ease; }
.sm-checkbox:hover:not(:disabled) { border-color: var(--dsw-alias-label-tertiary); }
.sm-checkbox:checked, .sm-checkbox:indeterminate { background: var(--dsw-alias-button-primary-fill); border-color: var(--dsw-alias-button-primary-fill); }
/* The tick and the dash share one grid cell and only change opacity/scale, so
   both checking and unchecking animate with the same .12s beat as the box
   color above instead of popping between frames. */
.sm-checkbox::before, .sm-checkbox::after { content: ''; grid-area: 1 / 1; opacity: 0; scale: .6; transition: opacity .12s ease, scale .12s ease; pointer-events: none; }
.sm-checkbox::before { width: 8px; height: 2px; border-radius: 1px; background: currentColor; }
.sm-checkbox::after { width: 8px; height: 4px; border-left: 1.6px solid currentColor; border-bottom: 1.6px solid currentColor; transform: translateY(-1px) rotate(-45deg); }
.sm-checkbox:checked:not(:indeterminate)::after, .sm-checkbox:indeterminate::before { opacity: 1; scale: 1; }
.sm-checkbox:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.sm-checkbox:disabled { opacity: 0.5; cursor: default; }
@media (forced-colors: active) { .sm-checkbox { appearance: auto; } .sm-checkbox::before, .sm-checkbox::after { display: none !important; } }
@media (prefers-reduced-motion: reduce) { .sm-checkbox, .sm-checkbox::before, .sm-checkbox::after, .sm-sort-icon { transition: none; } .sm-table { animation: none; } }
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

    async function postBody(routePath, payload) {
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

    async function postJson(routePath, payload) {
      const body = await postBody(routePath, payload);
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

    /** DSH's shipped search-outline artwork (regular 1px stroke, 16px box). */
    function SearchIcon({ size = 14 }) {
      const path = (d) => h('path', { d, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' });
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        path('M6.58727 11.8586C9.55061 11.8586 11.9529 9.45637 11.9529 6.49304C11.9529 3.5297 9.55061 1.12744 6.58727 1.12744C3.62394 1.12744 1.22168 3.5297 1.22168 6.49304C1.22168 9.45637 3.62394 11.8586 6.58727 11.8586Z'),
        path('M10.2991 10.3933L14.7783 14.8725'));
    }

    /** DSH's shipped close-outline artwork. */
    function CloseIcon({ size = 14 }) {
      const path = (d) => h('path', { d, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' });
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        path('M2.5 2.5L13.5 13.5'),
        path('M13.5 2.5L2.5 13.5'));
    }

    // Match the nine cubics and closing line of the stock arrow. Matching path
    // commands lets Chromium interpolate the actual strokes, not swap two icons.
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
            // Stop at the next neutral angle, even on a cache-fast response.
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

    /** DSH's shipped refresh-outline artwork. */
    function RefreshIcon({ size = 13 }) {
      const path = (d) => h('path', { d, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' });
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        path('M14.5001 8C14.5 9.28552 14.1188 10.5422 13.4045 11.611C12.6903 12.6799 11.6752 13.5129 10.4875 14.0049C9.29982 14.4968 7.99295 14.6255 6.73212 14.3747C5.4713 14.124 4.31314 13.505 3.4041 12.596C2.49514 11.687 1.87614 10.5288 1.62537 9.26798C1.37459 8.00716 1.50331 6.70028 1.99525 5.51261C2.48719 4.32494 3.32025 3.30981 4.3891 2.59557C5.45795 1.88134 6.71458 1.50008 8.0001 1.5C9.9001 1.5 11.7001 2.3 13.0001 3.6L14.5001 5.1'),
        path('M14.4999 1.5L14.4999 5.1L10.8999 5.1'));
    }

    // "星尘轻散": the selected rows dissolve into the pixels that were already
    // painted in them, then the remaining rows close the gap. Hold, dissolve
    // and settle are the approved timings; the dust layer uses 200 motes.
    const STARDUST = { hold: 100, dissolve: 840, settle: 220, seed: 0x51a9d0 };
    const STARDUST_TAU = Math.PI * 2;

    function starClamp01(value) {
      return value < 0 ? 0 : (value > 1 ? 1 : value);
    }

    function starSmoothstep(edge0, edge1, value) {
      const t = starClamp01((value - edge0) / (edge1 - edge0));
      return t * t * (3 - 2 * t);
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
      // getComputedStyle serializes ordinary theme colors as rgb()/rgba().
      // Opaque rgb and fully transparent colors can be read directly; anything
      // else (alpha, color(), named colors) keeps the canvas parser so the
      // bytes stay identical.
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

    function starComposite(top, bottom) {
      const a = top[3];
      return [
        top[0] * a + bottom[0] * (1 - a),
        top[1] * a + bottom[1] * (1 - a),
        top[2] * a + bottom[2] * (1 - a),
        1,
      ];
    }

    function starResolveBackground(element) {
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const color = starColor(getComputedStyle(node).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 0.999) break;
      }
      let result = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) result = starComposite(layers[i], result);
      return result;
    }

    function starPalette(background) {
      // Pale white dust would disappear on the light theme; use a cool slate
      // dust and accent there instead.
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

    /**
     * Redraw one row's content into a 1x canvas so its ink can be sampled.
     * The DSH page CSP does not allow SVG documents as images, so a DOM
     * snapshot via foreignObject is not available; this text walk is. The
     * live row is not modified.
     */
    function starCaptureRow(row, originX, originY, width, height, background) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const g = canvas.getContext('2d', { willReadFrequently: true });
      if (!g) return null;
      g.fillStyle = 'rgb(' + Math.round(background[0]) + ',' + Math.round(background[1]) + ',' + Math.round(background[2]) + ')';
      g.fillRect(0, 0, canvas.width, canvas.height);

      // The selection checkbox is appearance:none with a pseudo-element tick.
      const box = row.querySelector('.sm-checkbox');
      if (box) {
        const r = box.getBoundingClientRect();
        const cs = getComputedStyle(box);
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
      }

      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let node;
      while ((node = walker.nextNode())) {
        const text = node.nodeValue;
        if (!text || !text.trim()) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest('script, style')) continue;
        const cs = getComputedStyle(parent);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

        let clipLeft = originX;
        let clipTop = originY;
        let clipRight = originX + width;
        let clipBottom = originY + height;
        for (let ancestor = parent; ancestor && ancestor !== row; ancestor = ancestor.parentElement) {
          const acs = getComputedStyle(ancestor);
          if (acs.overflowX !== 'visible' || acs.overflowY !== 'visible') {
            const ar = ancestor.getBoundingClientRect();
            clipLeft = Math.max(clipLeft, ar.left);
            clipTop = Math.max(clipTop, ar.top);
            clipRight = Math.min(clipRight, ar.right);
            clipBottom = Math.min(clipBottom, ar.bottom);
          }
        }
        if (clipRight <= clipLeft || clipBottom <= clipTop) continue;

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
        const metrics = g.measureText('Hg');
        const ascent = Number.isFinite(metrics.fontBoundingBoxAscent) ? metrics.fontBoundingBoxAscent : parseFloat(cs.fontSize) * 0.8;
        const descent = Number.isFinite(metrics.fontBoundingBoxDescent) ? metrics.fontBoundingBoxDescent : parseFloat(cs.fontSize) * 0.2;
        let lastBaseline = null;
        for (let i = 0; i < text.length;) {
          const step = text.codePointAt(i) > 0xFFFF ? 2 : 1;
          const ch = text.slice(i, i + step);
          if (/\s/.test(ch)) { i += step; continue; }
          range.setStart(node, i);
          range.setEnd(node, i + step);
          const r = range.getBoundingClientRect();
          i += step;
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.right <= clipLeft || r.left >= clipRight || r.bottom <= clipTop || r.top >= clipBottom) continue;
          const baseline = r.top - originY + (r.height - (ascent + descent)) / 2 + ascent;
          g.fillText(ch, r.left - originX, baseline);
          lastBaseline = baseline;
        }

        // text-overflow: ellipsis is drawn by the browser, not by a text node.
        // Add its ink when the element is actually truncated.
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

      const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
      const bgR = Math.round(background[0]);
      const bgG = Math.round(background[1]);
      const bgB = Math.round(background[2]);
      const ink = [];
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const gg = data[i + 1];
        const b = data[i + 2];
        const diff = Math.max(Math.abs(r - bgR), Math.abs(gg - bgG), Math.abs(b - bgB));
        if (diff >= 13) ink.push(i >> 2);
      }
      return { ink: Int32Array.from(ink), pixels: data, width: canvas.width, height: canvas.height };
    }

    function starBuildParticles(sampleData) {
      const ink = sampleData.ink;
      const pixels = sampleData.pixels;
      const sw = sampleData.width;
      const sh = sampleData.height;
      const count = ink.length;
      // Keep double precision here. WebGL converts to float32 when it packs
      // its vertex buffer; the Canvas2D fallback does JS math on these values
      // and must reproduce the original particle positions bit for bit.
      const core = new Float64Array(count * 13);
      const dust = new Float64Array(200 * 13);
      if (count === 0) return { core, dust, coreCount: 0, dustCount: 0 };
      const rng = starRng(STARDUST.seed);
      const hold = STARDUST.hold;
      const dissolve = STARDUST.dissolve;
      for (let i = 0; i < count; i++) {
        const pixel = ink[i];
        const x = pixel % sw;
        const y = (pixel - x) / sw;
        const p4 = pixel * 4;
        const xNorm = (x + 0.5) / sw;
        const yNorm = (y + 0.5) / sh;
        const q0 = rng();
        const q1 = rng();
        const q2 = rng();
        const q3 = rng();
        const q4 = rng();
        const q5 = rng();
        const q6 = rng();
        const q7 = rng();
        const dn = starClamp01((1 - xNorm) * 0.82 + (1 - yNorm) * 0.16 + (q0 - 0.5) * 0.20);
        const delay = hold + dn * dissolve * 0.62;
        const life = Math.min(360 + q1 * 220, hold + dissolve - delay - 6);
        const o = i * 13;
        // Stored as doubles: the 2D fallback does its own JS math on these
        // values, while WebGL rounds them to float32 when packing vertices.
        core[o] = x + 0.5;
        core[o + 1] = y + 0.5;
        core[o + 2] = pixels[p4] / 255;
        core[o + 3] = pixels[p4 + 1] / 255;
        core[o + 4] = pixels[p4 + 2] / 255;
        core[o + 5] = delay;
        core[o + 6] = life;
        core[o + 7] = 22 + q2 * 68 + (1 - xNorm) * 34;
        core[o + 8] = 8 + q3 * 46 + (1 - yNorm) * 9;
        core[o + 9] = 4 + q4 * 14;
        core[o + 10] = q5 * STARDUST_TAU;
        core[o + 11] = 3.4 + q6 * 2.8;
        core[o + 12] = 0.18 + q7 * 0.36;
      }
      for (let i = 0; i < 200; i++) {
        const pixel = ink[Math.floor(rng() * count)];
        const x = pixel % sw;
        const y = (pixel - x) / sw;
        const xNorm = (x + 0.5) / sw;
        const q0 = rng();
        const q1 = rng();
        const q2 = rng();
        const q3 = rng();
        const q4 = rng();
        const q5 = rng();
        const q6 = rng();
        const q7 = rng();
        const q8 = rng();
        const dn = starClamp01((1 - xNorm) * 0.8 + (q0 - 0.5) * 0.42);
        const delay = hold + dn * dissolve * 0.56;
        const life = Math.min(420 + q1 * 260, hold + dissolve - delay - 6);
        const o = i * 13;
        dust[o] = x + 0.5 + (q2 - 0.5) * 4;
        dust[o + 1] = y + 0.5 + (q3 - 0.5) * 3;
        dust[o + 2] = 0.072 + q4 * 0.10;
        dust[o + 3] = 0;
        dust[o + 4] = 0;
        dust[o + 5] = delay;
        dust[o + 6] = life;
        dust[o + 7] = 32 + q4 * 96 + (1 - xNorm) * 30;
        dust[o + 8] = 12 + q5 * 52;
        dust[o + 9] = 6 + q6 * 18;
        dust[o + 10] = q7 * STARDUST_TAU;
        dust[o + 11] = 3.1 + q8 * 2.6;
        dust[o + 12] = 3.2 + q2 * 7.4;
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
      // Shared locations for both particle programs: the interleaved buffer is
      // bound once and serves both draws without re-reading attributes.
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

    function starGlRenderer(canvas, rows, width, height, scale, palette) {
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
      const maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
      if (!maxPoint || maxPoint[1] < 64) {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return null;
      }
      const coreProgram = starProgram(gl, STARDUST_CORE_VERTEX, STARDUST_CORE_FRAGMENT);
      const dustProgram = starProgram(gl, STARDUST_DUST_VERTEX, STARDUST_DUST_FRAGMENT);
      if (!coreProgram || !dustProgram) {
        if (coreProgram) gl.deleteProgram(coreProgram);
        if (dustProgram) gl.deleteProgram(dustProgram);
        return null;
      }

      let coreCount = 0;
      let dustCount = 0;
      for (const row of rows) {
        coreCount += row.particles.coreCount;
        dustCount += row.particles.dustCount;
      }
      // Dust vertices first so the draw order (additive dust, then core ink)
      // is unchanged. Both programs share the same attribute locations, so one
      // interleaved buffer and one attribute setup serve both draws.
      const data = new Float32Array((dustCount + coreCount) * 13);
      let offset = 0;
      // Particles are kept in row-local double precision (shared with 2D).
      // Apply each row's viewport offset only while packing float32 vertices.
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
          for (let k = 3; k < 13; k++) data[offset++] = dust[src + k];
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
          for (let k = 2; k < 13; k++) data[offset++] = core[src + k];
        }
      }
      const buffer = gl.createBuffer();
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

      const coreTime = gl.getUniformLocation(coreProgram, 'uTime');
      const dustTime = gl.getUniformLocation(dustProgram, 'uTime');
      gl.useProgram(coreProgram);
      gl.uniform2f(gl.getUniformLocation(coreProgram, 'uRes'), width, height);
      gl.uniform1f(gl.getUniformLocation(coreProgram, 'uDpr'), scale);
      gl.uniform3f(gl.getUniformLocation(coreProgram, 'uAccent'), palette.accent[0] / 255, palette.accent[1] / 255, palette.accent[2] / 255);
      gl.useProgram(dustProgram);
      gl.uniform2f(gl.getUniformLocation(dustProgram, 'uRes'), width, height);
      gl.uniform1f(gl.getUniformLocation(dustProgram, 'uDpr'), scale);
      gl.uniform3f(gl.getUniformLocation(dustProgram, 'uColor'), palette.dust[0] / 255, palette.dust[1] / 255, palette.dust[2] / 255);

      let lost = false;
      const onLost = (event) => { event.preventDefault(); lost = true; };
      canvas.addEventListener('webglcontextlost', onLost, false);

      return {
        get lost() { return lost; },
        render(time) {
          if (lost || gl.isContextLost()) return;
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
          try {
            canvas.removeEventListener('webglcontextlost', onLost, false);
            gl.deleteBuffer(buffer);
            gl.deleteProgram(coreProgram);
            gl.deleteProgram(dustProgram);
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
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
      const r = Math.round(row.background[0] * a + row.tableBackground[0] * (1 - a));
      const g = Math.round(row.background[1] * a + row.tableBackground[1] * (1 - a));
      const b = Math.round(row.background[2] * a + row.tableBackground[2] * (1 - a));
      const bg = 'rgb(' + r + ',' + g + ',' + b + ')';
      if (row.lastBackground !== bg) {
        row.node.style.backgroundColor = bg;
        row.lastBackground = bg;
      }
      const br = Math.round(row.border[0] * a + row.tableBackground[0] * (1 - a));
      const bgc = Math.round(row.border[1] * a + row.tableBackground[1] * (1 - a));
      const bb = Math.round(row.border[2] * a + row.tableBackground[2] * (1 - a));
      const border = 'rgb(' + br + ',' + bgc + ',' + bb + ')';
      if (row.lastBorder !== border) {
        row.node.style.borderTopColor = border;
        row.lastBorder = border;
      }
    }

    /**
     * Play the "星尘轻散" exit on the rows whose ids are given. Resolves after
     * the particles and row collapse finish, or immediately for reduced
     * motion, a hidden page, or a missing table. It never mutates the items:
     * the caller removes the ids from its list when the promise settles.
     * An aborted signal stops the exit and restores the rows it touched.
     */
    function runStardustExit(table, ids, signal) {
      return new Promise((resolve) => {
        if (!table || !table.isConnected || ids.length === 0 || signal?.aborted) {
          resolve();
          return;
        }
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          resolve();
          return;
        }
        if (document.hidden) {
          resolve();
          return;
        }
        const wanted = new Set(ids);
        const rowNodes = Array.from(table.querySelectorAll('.sm-row-body'))
          .filter((node) => wanted.has(node.getAttribute('data-session-id')));
        if (rowNodes.length === 0) {
          resolve();
          return;
        }
        const lastBatch = rowNodes.length === table.querySelectorAll('.sm-row-body').length;
        const reserve = lastBatch ? table.querySelector('.sm-exit-reserve') : null;
        const reserveMessage = reserve ? reserve.firstElementChild : null;
        const reserveSavedStyle = reserve ? reserve.style.cssText : '';
        const reserveMessageSavedStyle = reserveMessage ? reserveMessage.style.cssText : '';
        // Measure the message at its final styles (not the translated or faded
        // animation frame). The table is still in its unmodified state here.
        const reserveHeight = reserveMessage ? reserveMessage.getBoundingClientRect().height : 0;
        const tableRect = table.getBoundingClientRect();
        const tableHead = table.querySelector('.sm-row-head');
        const tableHeadHeight = tableHead ? tableHead.getBoundingClientRect().height : 0;
        // Total height the body rows occupy before collapsing. While they
        // shrink, the empty-state message is offset against that travel so it
        // stays exactly where the final React empty state will put it.
        const tableRowsHeight = Math.max(0, table.clientHeight - tableHeadHeight);
        const tableBackground = starResolveBackground(table);
        const palette = starPalette(tableBackground);
        // Particles drift right and up. The overlay is a viewport-fixed layer
        // (not inside the table's overflow:hidden) with room for the dust.
        const padLeft = 28;
        const padTop = 96;
        const padRight = 180;
        const padBottom = 24;
        const canvasLeft = Math.floor(tableRect.left - padLeft);
        const canvasTop = Math.floor(tableRect.top - padTop);
        const width = Math.ceil(tableRect.width + padLeft + padRight);
        const height = Math.ceil(tableRect.height + padTop + padBottom);
        // Resolve every row's geometry and colors before painting. Reading a
        // row after drawing another one's capture canvas would interleave
        // writes with reads and force repeated style/layout recalculation.
        const geometry = [];
        for (const node of rowNodes) {
          const rect = node.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          geometry.push({ node, rect });
        }
        const styles = geometry.map((item) => getComputedStyle(item.node));
        const rows = [];
        for (let gi = 0; gi < geometry.length; gi++) {
          const node = geometry[gi].node;
          const rect = geometry[gi].rect;
          const style = styles[gi];
          const rawBackground = starColor(style.backgroundColor);
          const background = starComposite(rawBackground, tableBackground);
          const borderRaw = starColor(style.borderTopColor);
          const border = starComposite(borderRaw, background);
          const originX = Math.floor(rect.left);
          const originY = Math.floor(rect.top);
          const sampleWidth = Math.ceil(rect.right) - originX;
          const sampleHeight = Math.ceil(rect.bottom) - originY;
          const sampleData = starCaptureRow(node, originX, originY, sampleWidth, sampleHeight, background);
          if (!sampleData || sampleData.ink.length === 0) continue;
          rows.push({
            node: node,
            height: rect.height,
            localX: originX - canvasLeft,
            localY: originY - canvasTop,
            background: background,
            border: border,
            tableBackground: tableBackground,
            paddingTop: parseFloat(style.paddingTop) || 0,
            paddingBottom: parseFloat(style.paddingBottom) || 0,
            borderWidth: parseFloat(style.borderTopWidth) || 0,
            savedStyle: node.style.cssText,
            particles: starBuildParticles(sampleData),
          });
        }
        if (rows.length === 0) {
          resolve();
          return;
        }

        const pixels = width * height;
        const scale = Math.min(2, Math.max(1, Math.sqrt(4500000 / Math.max(1, pixels))));
        let canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:fixed;left:' + canvasLeft + 'px;top:' + canvasTop + 'px;width:' + width + 'px;height:' + height + 'px;pointer-events:none;z-index:2147483000;display:block;opacity:0;';
        document.body.appendChild(canvas);

        let renderer = null;
        try {
          renderer = starGlRenderer(canvas, rows, width, height, scale, palette);
        } catch (error) {
          renderer = null;
        }
        if (!renderer) {
          // A canvas that ever returned a WebGL context can never return a 2D
          // context. Replace it before falling back to the 2D renderer, so a
          // shader/point-size failure does not silently skip the exit.
          const fallbackCanvas = canvas.cloneNode(false);
          if (canvas.parentNode) canvas.parentNode.replaceChild(fallbackCanvas, canvas);
          canvas = fallbackCanvas;
          try {
            renderer = star2dRenderer(canvas, rows, width, height, scale, palette);
          } catch (error) {
            renderer = null;
          }
        }
        if (!renderer) {
          canvas.remove();
          resolve();
          return;
        }
        // Prime the renderer while the overlay is invisible: shader compile,
        // buffer upload and the first draw happen during the hold instead of
        // landing on the first visible dissolve frame.
        try { renderer.render(0); } catch (error) {}

        let raf = 0;
        let started = 0;
        let activated = false;
        let collapsed = false;
        let finished = false;
        let fallback = 0;
        let elapsed = 0;
        let lastTimestamp = 0;
        let safety = 0;
        let layoutObserver = null;
        let resizeObserver = null;

        function restoreRows() {
          for (const row of rows) {
            row.node.style.cssText = row.savedStyle;
            for (const child of row.node.children) child.style.visibility = '';
          }
          if (reserve) reserve.style.cssText = reserveSavedStyle;
          if (reserveMessage) reserveMessage.style.cssText = reserveMessageSavedStyle;
        }

        // A delete that fails after the exit has already played still gets its
        // rows back: the caller aborts the signal once the response is known.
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
          else signal?.addEventListener('abort', onLateAbort, { once: true });
          // On success the row is already collapsed to zero height with its
          // children hidden. The caller removes it from React state right
          // after this promise settles, so there is no visible flash back.
          resolve();
          if (!restore) {
            // Safety net if the caller cannot unmount the rows: put them back
            // rather than leave an invisible zero-height row in the table.
            // The wait leaves room for a delete request whose response lands
            // after the exit has already played.
            safety = setTimeout(() => {
              for (const row of rows) {
                if (row.node.isConnected) { restoreRows(); break; }
              }
            }, 3000);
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
            // The dissolve canvas holds its last particle frame. Drop it the
            // moment the row starts collapsing, otherwise late dust stays
            // frozen over the table while the row shrinks.
            canvas.style.display = 'none';
            // These three never change during the collapse; set them once.
            for (const row of rows) {
              row.node.style.overflow = 'hidden';
              row.node.style.boxSizing = 'border-box';
            }
          }
          if (reserve && reserveHeight > 0) {
            // Last batch: the empty state's height grows at the same rate the
            // last rows give theirs up. The table bottom therefore moves
            // monotonically to its final position, and the message never
            // appears only after the boundary has already gone too far.
            reserve.style.height = (reserveHeight * progress).toFixed(3) + 'px';
            if (reserveMessage) {
              // The reserve grows up from the bottom with the rows shrinking
              // above it. Offset the message by the remaining row travel so
              // its viewport position is the final one on every frame: the
              // boundary closes around it instead of dragging it, and the
              // handoff to React's real empty state moves nothing.
              reserveMessage.style.top = (-tableRowsHeight * (1 - progress)).toFixed(3) + 'px';
              reserveMessage.style.opacity = String(starSmoothstep(0.16, 0.94, progress));
            }
          }
          for (const row of rows) {
            const remain = 1 - progress;
            row.node.style.height = (row.height * remain).toFixed(3) + 'px';
            row.node.style.paddingTop = (row.paddingTop * remain).toFixed(3) + 'px';
            row.node.style.paddingBottom = (row.paddingBottom * remain).toFixed(3) + 'px';
            if (row.borderWidth > 0) row.node.style.borderTopWidth = (row.borderWidth * remain).toFixed(3) + 'px';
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
          // rAF can resume after a stall with one huge timestamp jump. Advance
          // the clock by at most 64 ms per frame so a long pause cannot skip
          // the entire dissolve in one frame.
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
          const collapseProgress = starClamp01((t - STARDUST.hold - STARDUST.dissolve) / STARDUST.settle);
          collapse(collapseProgress);
          if (collapseProgress >= 1) {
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
        // A fixed overlay is pinned to the rows' viewport position. Instead of
        // reading every row's bounding rect on every animation frame (which
        // forces a synchronous layout), watch for the changes that can move a
        // row: a table child-list edit, a table resize, scrolling, a window
        // resize or the page hiding. Any of those aborts without the effect
        // rather than draw dust at stale coordinates.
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
        // A last-resort guard: never leave the page busy if rAF is throttled.
        fallback = setTimeout(() => finish(true), STARDUST.hold + STARDUST.dissolve + STARDUST.settle + 1200);
        raf = requestAnimationFrame(frame);
      });
    }
    // Rounded cross-cut exit. This renderer receives only confirmed, visible
    // removals; it does not know how to delete, refresh, or mutate session data.
    const SHRED = { hold: 360, feed: 1560, settle: 470, moveFrom: 260, move: 430, stride: 2360, linger: 540, close: 370 };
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

    // Clip and slit both use this rounded rectangle. s is arc length from
    // the upper right tangent; the arc and straight rail meet tangentially.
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
      // Feather both tips into the existing stroke. Along a convex corner
      // the chord projection follows its order, so this also softens the arc.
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
          // Invert the same feed curve that drives the actual DOM row.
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
          chips.push({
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
          });
        }
      }
      return chips;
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
        const grey = Math.round(chip.color.reduce((a, b) => a + b, 0) / 3);
        const color = roll < 0 ? rgbMix([grey, grey, grey], row.background, 0.44) : chip.color;
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        g.globalAlpha = alpha;
        g.fillStyle = rgbString(color);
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
      if (!table?.isConnected || !ids.length || signal?.aborted || reduced?.matches) return Promise.resolve();
      if (document.hidden) return Promise.resolve();
      const bounds = table.getBoundingClientRect();
      const head = table.querySelector('.sm-row-head');
      const nodes = Array.from(table.querySelectorAll('.sm-row-body'));
      const wanted = new Set(ids);
      if (bounds.width <= 0 || bounds.height <= 0 || !head) return Promise.resolve();
      const theme = getComputedStyle(table);
      const appBackground = starResolveBackground(table);
      const isLight = appBackground[0] * 0.2126 + appBackground[1] * 0.7152 + appBackground[2] * 0.0722 > 145;
      const palette = isLight ? [100, 105, 114] : [148, 152, 163];
      const cssRadius = parseFloat(theme.borderBottomRightRadius) || 0;
      const rows = nodes.flatMap((node, order) => {
        if (!wanted.has(node.dataset.sessionId)) return [];
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        if (rect.height <= 0 || rect.width <= 0) return [];
        return [{ node, order, rect, startTop: rect.top, width: rect.width, height: rect.height, cutTop: rect.top,
          progress: 0, inline: node.style.cssText,
          paddingTop: parseFloat(style.paddingTop) || 0, paddingBottom: parseFloat(style.paddingBottom) || 0,
          borderTop: parseFloat(style.borderTopWidth) || 0, background: starComposite(starColor(style.backgroundColor), appBackground) }];
      });
      if (!rows.length) return Promise.resolve();
      let viewTop = Math.max(bounds.top, 0);
      let viewBottom = window.innerHeight;
      let viewRight = window.innerWidth;
      let viewLeft = Math.max(0, bounds.left);
      for (let node = table.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (!/^(auto|scroll|hidden|clip)$/.test(style.overflowX) && !/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) continue;
        const rect = node.getBoundingClientRect();
        if (/^(auto|scroll|hidden|clip)$/.test(style.overflowY)) {
          viewTop = Math.max(viewTop, rect.top);
          viewBottom = Math.min(viewBottom, rect.bottom);
        }
        if (/^(auto|scroll|hidden|clip)$/.test(style.overflowX)) {
          viewRight = Math.min(viewRight, rect.right);
          viewLeft = Math.max(viewLeft, rect.left);
        }
      }
      if (viewBottom <= viewTop || viewRight <= Math.max(viewLeft, bounds.right - 9)) return Promise.resolve();
      // Long or scrolled lists must never hold the UI busy for dozens of
      // seconds. Animate an ordered visible prefix; remaining confirmed rows
      // collapse with the final beat. Off-screen operations stay off-screen.
      const features = rows.filter((row) => row.rect.bottom > viewTop && row.rect.top < viewBottom).slice(0, 6);
      if (!features.length) return Promise.resolve();
      const animatedSet = new Set(features);
      const remainder = rows.filter((row) => !animatedSet.has(row));
      const rate = Math.min(1, 6500 / (SHRED.hold + SHRED.stride * (features.length - 1) + SHRED.feed + SHRED.linger + SHRED.close));
      features.forEach((row, i) => {
        row.at = (SHRED.hold + i * SHRED.stride) * rate;
        row.collapseAt = row.at + (SHRED.feed + 30) * rate;
        const clip = starCaptureRow(row.node, row.rect.left, row.rect.top, Math.ceil(row.width), Math.ceil(row.height), row.background);
        row.chips = shredChips(row, clip, palette);
      });
      const last = features[features.length - 1];
      const lastFeedEnd = last.at + SHRED.feed * rate;
      const end = lastFeedEnd + (SHRED.linger + SHRED.close) * rate;
      const reserve = rows.length === nodes.length ? table.querySelector('.sm-exit-reserve') : null;
      const message = reserve?.firstElementChild;
      const reserveInline = reserve?.style.cssText;
      const messageInline = message?.style.cssText;
      const reserveHeight = message?.getBoundingClientRect().height || 0;
      const bodyHeight = Math.max(1, bounds.bottom - head.getBoundingClientRect().bottom - (parseFloat(theme.borderBottomWidth) || 0));

      const overlay = document.createElement('canvas');
      const left = Math.max(viewLeft, Math.floor(bounds.right - cssRadius - 10));
      const top = Math.floor(viewTop);
      const width = Math.ceil(Math.min(bounds.right + 54, viewRight) - left);
      const height = Math.ceil(Math.min(bounds.bottom + 120, viewBottom) - top);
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
        let raf;
        let timer;
        let previous;
        let elapsed = 0;
        let done = false;
        let safety;
        let resizeObserver;
        let contentObserver;
        const reducedChanged = () => { if (reduced?.matches) abort(); };
        const visibility = () => { if (document.hidden) abort(); };
        function abort() { finish(true); }
        function restore() {
          for (const row of rows) row.node.style.cssText = row.inline;
          if (reserve) reserve.style.cssText = reserveInline;
          if (message) message.style.cssText = messageInline;
        }
        // A delete that fails after the exit has already played still gets its
        // rows back: the caller aborts the signal once the response is known.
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
          window.removeEventListener('scroll', abort, true);
          overlay.remove();
          if (aborted) restore();
          else signal?.addEventListener('abort', lateAbort, { once: true });
          resolve();
          if (!aborted) safety = setTimeout(() => { if (rows.some((row) => row.node.isConnected)) restore(); }, 3000);
        }

        const collapseBefore = (order) => rows.reduce((sum, row) => sum + (row.order < order ? row.height * row.progress : 0), 0);
        function collapse(row, progress) {
          if (progress === row.progress) return;
          row.progress = progress;
          const keep = 1 - progress;
          const style = row.node.style;
          style.boxSizing = 'border-box';
          style.overflow = 'hidden';
          style.minHeight = '0';
          style.height = (row.height * keep).toFixed(3) + 'px';
          style.paddingTop = (row.paddingTop * keep).toFixed(3) + 'px';
          style.paddingBottom = (row.paddingBottom * keep).toFixed(3) + 'px';
          style.borderTopWidth = (row.borderTop * keep).toFixed(3) + 'px';
          style.visibility = 'hidden';
          style.pointerEvents = 'none';
        }

        function draw(time) {
          // Calculate geometry without reading layout each frame. Only selected
          // rows translate; normal flow moves other rows vertically on collapse.
          for (const row of features) {
            if (time < row.at) continue;
            const feed = shredFeed(time - row.at, SHRED.feed * rate);
            const progress = starSmoothstep(row.collapseAt, row.collapseAt + SHRED.settle * rate, time);
            if (row.progress === 0) {
              const translation = 'translate3d(' + ((row.width + 2) * feed).toFixed(3) + 'px,0,0)';
              if (row.node.style.transform !== translation) row.node.style.transform = translation;
              row.node.style.pointerEvents = 'none';
            }
            if (progress > 0) collapse(row, progress);
          }
          if (time >= last.collapseAt) {
            const together = starSmoothstep(last.collapseAt, last.collapseAt + SHRED.settle * rate, time);
            for (const row of remainder) collapse(row, together);
          }
          const removedHeight = rows.reduce((sum, row) => sum + row.height * row.progress, 0);
          const emptyProgress = Math.min(1, removedHeight / bodyHeight);
          const addedHeight = reserveHeight * emptyProgress;
          if (reserve && message) {
            reserve.style.height = addedHeight.toFixed(3) + 'px';
            message.style.top = (-bodyHeight * (1 - emptyProgress)).toFixed(3) + 'px';
            message.style.opacity = String(starSmoothstep(0.68, 0.98, emptyProgress));
          }
          let rowIndex = 0;
          while (rowIndex + 1 < features.length && time >= features[rowIndex + 1].at) rowIndex++;
          const row = features[rowIndex];
          const next = features[rowIndex + 1];
          const rowY = row.startTop - collapseBefore(row.order) + row.height / 2;
          const nextY = next ? next.startTop - collapseBefore(next.order) + next.height / 2 : rowY;
          const moveAt = row.at + (SHRED.feed + SHRED.moveFrom) * rate;
          const travelling = next ? starSmoothstep(moveAt, moveAt + SHRED.move * rate, time) : 0;
          const center = rowY + (nextY - rowY) * travelling;
          const open = starSmoothstep(40 * rate, (SHRED.hold + 15) * rate, time) *
            (1 - starSmoothstep(lastFeedEnd + SHRED.linger * rate, end, time)) *
            (1 - 0.24 * Math.sin(Math.PI * travelling));
          const liveBox = { left: bounds.left, right: bounds.right - 0.32, top: bounds.top, bottom: bounds.bottom - removedHeight + addedHeight - 0.32 };
          const r = Math.max(0, Math.min(cssRadius, (liveBox.bottom - liveBox.top) / 2, bounds.width / 2));
          g.clearRect(left, top, width, height);
          g.save();
          g.beginPath();
          g.rect(bounds.right, top, width, height);
          g.clip();
          for (const fed of features) {
            if (time < fed.at) break;
            if (fed.cutTop === fed.startTop && fed.order !== features[0].order) fed.cutTop = fed.startTop - collapseBefore(fed.order);
            paintShredChips(g, fed, time - fed.at, bounds.right, rate);
          }
          g.restore();
          if (open <= 0.001) return;
          const s = shredContourPosition(liveBox, r, center);
          const half = Math.max(5, row.height * 0.43) * open;
          const borderTone = starComposite(starColor(theme.borderRightColor), appBackground);
          const inside = rgbMix(borderTone, isLight ? [79, 81, 86] : [17, 19, 23], 0.52 * open);
          const softEdge = rgbMix(borderTone, isLight ? [103, 105, 112] : [122, 126, 135], open * (0.25 + 0.07 * Math.sin(Math.PI * travelling)));
          shredLip(g, liveBox, r, s - half, s + half, -1.34 * open, 1.65 * open, inside);
          shredLip(g, liveBox, r, s - half * 0.92, s + half * 0.92, -2.45 * open, 0.29 * open, softEdge);
        }

        function frame(now) {
          if (done) return;
          if (signal?.aborted || !table.isConnected || rows.some((row) => !row.node.isConnected)) return abort();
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
        window.addEventListener('scroll', abort, { capture: true, passive: true });
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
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

    /**
     * Last list result and the chosen sort, kept across mounts of the settings
     * section. Reopening shows cached rows while the toolbar refreshes them.
     */
    const listCache = { items: [], at: 0 };
    const viewState = { sort: { key: 'created', dir: 'desc' } };

    function reasonText(t, reason) {
      if (reason === 'session-running') return t('reasonLive');
      if (reason === 'session-deleted') return t('reasonDeleted');
      if (reason === 'not-archived') return t('reasonNotArchived');
      if (reason === 'invalid-session-id') return t('reasonInvalid');
      return reason;
    }

    function stepText(t, step) {
      if (step === 'unpin') return t('stepUnpin');
      if (step === 'membership') return t('stepMembership');
      if (step === 'projection-cache') return t('stepProjection');
      if (step === 'archive-entry') return t('stepArchive');
      if (step === 'log') return t('stepLog');
      return step;
    }

    /** Turn one delete/restore response into the one feedback record both surfaces show. */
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
        // The summary is the one line. Failures and cleanup warnings add their
        // details to the same toast; a clean delete has no pending/sidebar footnote.
        detail: clean ? '' : lines.join('\n'),
        removed: new Set(results.filter((entry) => entry.ok === true).map((entry) => entry.id)),
      };
    }

    // DSH's theme defines --ds-transition-duration as .2s; the exit timer matches
    // the CSS fade so the dialog never unmounts before the fade completes.
    const MODAL_EXIT_MS = 200;

    function prefersReducedMotion() {
      try {
        return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      } catch {
        return false;
      }
    }

    /**
     * Keeps a dialog in the tree for its fade-out before unmounting it, so the
     * box leaves the same way it arrived. Reduced motion removes it at once.
     */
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

    /**
     * One dialog used by Settings and the Sidebar. It reproduces the shipped
     * Modal (same 380px box, 22/24px header, 14/22px description, footer with
     * an outline Cancel and a red-text destructive action), so the delete
     * confirmation reads exactly like the Workspace delete dialog.
     * `open` drives both edges: while closing, the last description, busy and
     * error stay frozen so a cleared selection cannot rewrite the text mid-fade.
     */
    function DeleteDialog({ open = true, t, description, busy, error, onConfirm, onCancel, cancelRef }) {
      const last = React.useRef(null);
      React.useEffect(() => {
        // Snapshot the resting dialog (never the busy confirm frame) so the
        // fade shows the same copy and buttons the user just approved.
        if (open && !busy) last.current = { description, busy, error };
      }, [open, busy, description, error]);
      const presence = useDialogPresence(open);
      if (!presence.mounted) return null;
      const closing = presence.closing;
      const view = closing && last.current ? last.current : { description, busy, error };
      return h(
        'div',
        { className: 'sm-modal-root', role: 'presentation', 'data-state': closing ? 'closing' : 'open' },
        h('div', {
          className: 'sm-modal-mask',
          'aria-hidden': 'true',
          onClick: () => { if (!view.busy && !closing) onCancel(); },
        }),
        h(
          'div',
          {
            className: 'sm-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': t('confirmDeleteTitle'),
            tabIndex: -1,
            onKeyDown: (event) => {
              if (event.key !== 'Escape' || view.busy || closing) return;
              event.preventDefault();
              event.stopPropagation();
              onCancel();
            },
          },
          h(
            'div',
            { className: 'sm-modal-content' },
            h(
              'div',
              { className: 'sm-modal-header' },
              h('h2', { className: 'sm-modal-title' }, t('confirmDeleteTitle')),
              h(
                'button',
                { type: 'button', className: 'sm-modal-close', 'aria-label': t('cancel'), onClick: () => { if (!closing) onCancel(); } },
                h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', 'aria-hidden': true },
                  h('path', { d: 'M3.2 3.2l9.6 9.6M12.8 3.2l-9.6 9.6' })),
              ),
            ),
            h('p', { className: 'sm-modal-description' }, view.description),
            view.error ? h('div', { className: 'sm-modal-body' }, h('div', { className: 'sm-modal-error', role: 'alert' }, view.error)) : null,
          ),
          h(
            'div',
            { className: 'sm-modal-footer' },
            h(
              'button',
              { type: 'button', className: 'sm-modal-btn sm-modal-btn-outline', ref: cancelRef, disabled: view.busy, onClick: () => { if (!closing) onCancel(); } },
              t('cancel'),
            ),
            h(
              'button',
              { type: 'button', className: 'sm-modal-btn sm-modal-btn-outline sm-modal-btn-danger', disabled: view.busy, onClick: () => { if (!closing) onConfirm(); } },
              t('confirm'),
            ),
          ),
        ),
      );
    }

    function createDeletePrompt() {
      let current = null;
      const listeners = new Set();
      const emit = () => { for (const listener of [...listeners]) listener(); };
      return {
        get: () => current,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        open: (request) => { current = request; emit(); },
        close: () => { if (current === null) return; current = null; emit(); },
      };
    }

    function FeedbackIcon({ tone }) {
      if (tone === 'ok') {
        return h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          h('circle', { cx: 8, cy: 8, r: 6.2 }),
          h('path', { d: 'M5.2 8.2l1.9 1.9 3.7-3.9' }));
      }
      return h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M8 2.3l6 10.8H2z' }),
        h('path', { d: 'M8 6.2v3.2M8 11.3v.2' }));
    }

    function createFeedback() {
      let current = null;
      let nextId = 0;
      const listeners = new Set();
      const emit = () => { for (const listener of [...listeners]) listener(); };
      return {
        get: () => current,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
        // placement decides which host renders it: the settings page itself
        // ('page') or the frame overlay for Sidebar actions ('frame').
        show: (tone, text, detail, placement = 'frame') => { current = { id: ++nextId, tone, text, detail: detail || '', placement }; emit(); },
        dismiss: (id) => {
          if (current === null || (id !== undefined && current.id !== id)) return;
          current = null;
          emit();
        },
        dismissPlacement: (placement) => {
          if (current === null || current.placement !== placement) return;
          current = null;
          emit();
        },
      };
    }

    const TOAST_EXIT_MS = 160;

    /** A short-lived Toast for delete/restore outcomes. Every tone fades out
        after about 3.4s; failed rows stay in the table as the durable record.
        placement 'page' renders in the page's sticky top-right dock, inside the
        portalled settings panel; 'frame' is the fallback for the Sidebar entry.
        A Toast replaced or dismissed early keeps its node for one short
        ease-in fade (data-state 'leaving') instead of vanishing mid-frame. */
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
        // The auto-fade already brought the Toast to rest; no second exit.
        if (held.id === fadedRef.current || prefersReducedMotion()) {
          setHeld(null);
          return undefined;
        }
        const id = setTimeout(() => setHeld(null), TOAST_EXIT_MS);
        return () => clearTimeout(id);
      }, [owned, held]);
      React.useEffect(() => {
        if (!current || current.placement !== placement) return undefined;
        // Every outcome (success, warning, error) clears itself; failed rows stay
        // in the table, so the list remains the durable record of what happened.
        // The CSS fade starts at 2.4s and takes 1s; remove after the hold so
        // reduced-motion users also see it disappear.
        const id = setTimeout(() => {
          fadedRef.current = current.id;
          feedback.dismiss(current.id);
        }, 3400);
        return () => clearTimeout(id);
      }, [feedback, current, placement]);
      const leaving = !owned && held !== null && held.id !== fadedRef.current && !prefersReducedMotion();
      const toast = owned || (leaving ? held : null);
      if (!toast) return null;
      return h(
        'div',
        {
          key: toast.id,
          className: 'sm-feedback-toast sm-feedback-toast-' + placement,
          'data-tone': toast.tone,
          'data-state': leaving ? 'leaving' : 'shown',
          role: toast.tone === 'error' ? 'alert' : 'status',
          'aria-live': toast.tone === 'error' ? 'assertive' : 'polite',
        },
        h('span', { className: 'sm-feedback-icon' }, h(FeedbackIcon, { tone: toast.tone })),
        h('div', {}, h('div', {}, toast.text), toast.detail ? h('div', { className: 'sm-feedback-detail' }, toast.detail) : null),
      );
    }

    /** Sidebar deletion confirmation, rendered in the frame overlay like the Workspace dialogs. */
    function SessionDeleteDialog({ t, prompt, performDelete, notify }) {
      const [request, setRequest] = React.useState(() => prompt.get());
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const cancelRef = React.useRef(null);

      React.useEffect(() => prompt.subscribe(() => {
        setRequest(prompt.get());
        setBusy(false);
        setError('');
      }), [prompt]);

      React.useEffect(() => {
        if (request) cancelRef.current?.focus?.();
      }, [request]);

      const cancel = () => { if (!busy) prompt.close(); };
      const confirm = async () => {
        if (busy) return;
        setBusy(true);
        setError('');
        const outcome = await performDelete(request);
        if (!outcome.ok) {
          setBusy(false);
          setError(outcome.error || t('loadFailed'));
          notify('error', outcome.error || t('loadFailed'), '');
          return;
        }
        prompt.close();
        const notice = outcome.notice;
        notify(notice.tone, notice.text, notice.detail);
      };

      return h(DeleteDialog, {
        open: request !== null,
        t,
        description: t('confirmSingleTitle').replace('{title}', request?.title || request?.id || ''),
        busy,
        error,
        cancelRef,
        onConfirm: confirm,
        onCancel: cancel,
      });
    }

    /**
     * DSH's own `trash-outline` artwork at the regular weight (1px stroke,
     * 16px box), so the entry matches every neighbouring menu glyph exactly.
     * The path data is copied from the installed UI primitives; it is not a
     * hand-drawn approximation.
     */
    function TrashIcon({ size = 16 }) {
      const path = (d) => h('path', {
        d,
        stroke: 'currentColor',
        vectorEffect: 'non-scaling-stroke',
      });
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          strokeWidth: 1,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        path('M1.28149 3.88831H14.7187'),
        path('M5.41602 3.88833V2.47962C5.41602 2.29282 5.52492 2.11366 5.71876 1.98157C5.9126 1.84948 6.17551 1.77527 6.44964 1.77527H9.55053C9.82466 1.77527 10.0876 1.84948 10.2814 1.98157C10.4753 2.11366 10.5842 2.29282 10.5842 2.47962V3.88833'),
        path('M2.57349 3.88831L3.19366 13.2943C3.21937 13.5502 3.33952 13.7872 3.53065 13.9593C3.72178 14.1313 3.97016 14.2259 4.22729 14.2246H11.7728C12.0299 14.2259 12.2783 14.1313 12.4694 13.9593C12.6605 13.7872 12.7807 13.5502 12.8064 13.2943L13.4266 3.88831'),
        path('M6.44946 6.98926V11.1238'),
        path('M9.55054 6.98926V11.1238'),
      );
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
      const [refreshFeedback, setRefreshFeedback] = React.useState(false);

      React.useEffect(() => {
        viewState.sort = sort;
      }, [sort]);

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
        // A newer background refresh wins; a superseded request cannot show a
        // stale result or write to the cache after the settings page unmounts.
        refreshMotion.current?.cancel();
        const motion = options.button ? startRefreshMotion(options.button.querySelector('svg')) : null;
        refreshMotion.current = motion;
        setRefreshFeedback(Boolean(motion));
        let ok = false;
        if (!silent) setLoading(true);
        setLoadError(null);
        try {
          const body = await getJson('/session-manager/list');
          if (!current()) return;
          if (!Array.isArray(body.items)) throw new Error(t('invalidList'));
          const next = body.items;
          listCache.items = next;
          listCache.at = Date.now();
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
            // Publish the data/error immediately. Only the button's visual
            // feedback waits for the full turn and the result glyph to finish.
            if (motion) void motion.finish(ok).finally(() => {
              if (!current()) return;
              refreshMotion.current = null;
              setRefreshFeedback(false);
            });
          }
        }
      }, [t]);

      React.useEffect(() => {
        // The toolbar is already mounted. Reuse its normal feedback even
        // when cached rows are available for a subsequent entry.
        void refresh({ button: refreshButtonRef.current });
      }, [refresh]);

      const visible = React.useMemo(() => {
        const needle = query.trim().toLowerCase();
        return items.filter((item) => {
          // The page manages archived sessions only: unarchived records never
          // show. A record whose delete is still queued is hidden too — its
          // archive entry is cleared at the next start, and showing it as a live
          // row would imply this page could still act on it.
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

      const runAction = React.useCallback(
        async (route, ids) => {
          if (ids.length === 0 || busy || actionRef.current) return;
          actionRef.current = route;
          setBusy(true);
          feedback.dismiss();
          setConfirming(false);
          // Start the delete exit as soon as the user confirms instead of
          // waiting for the server to answer. The request goes out first, then
          // the exit prepares and plays while the request is still in flight;
          // its timing constants and rendering are untouched. Only visible
          // rows can be animated, and the response decides which of them
          // really leave: if any animated row did not, aborting restores every
          // row the exit touched before only the confirmed ids are removed.
          let exitController = null;
          let exitPromise = null;
          let exitIds = [];
          try {
            const request = postJson(`/session-manager/${route}`, { ids });
            if (route === 'delete' && aliveRef.current) {
              const table = tableRef.current;
              const motion = deleteMotionPreference.getSnapshot().value;
              // "无" skips the exit altogether: the rows are simply removed below.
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
                    .finally(() => { if (exitRef.current === controller) exitRef.current = null; });
                } else if (exitRef.current === controller) {
                  exitRef.current = null;
                }
              }
            }
            const body = await request;
            const resultNotice = buildResultNotice(t, body);
            // A resident session's delete is confirmed as ok + pending: its log
            // and membership are gone now, and its archive entry is dropped at
            // the next start. The page hides the row immediately, so it takes
            // part in the exit too; otherwise a mixed batch would animate only
            // the cold rows and silently vanish the resident ones.
            const removed = resultNotice.removed;
            if (route === 'delete' && removed.size > 0) {
              for (const id of removed) forgetRemovedSession(id);
            }
            if (exitController && exitIds.some((id) => !removed.has(id))) exitController.abort();
            if (exitPromise) await exitPromise;
            if (!aliveRef.current) return;
            if (route === 'delete' && removed.size > 0) {
              setItems((prev) => prev.filter((item) => !removed.has(item.id)));
              listCache.items = listCache.items.filter((item) => !removed.has(item.id));
              setSelected((prev) => {
                const next = new Set([...prev].filter((id) => !removed.has(id)));
                return next.size === prev.size ? prev : next;
              });
            }
            feedback.show(resultNotice.tone, resultNotice.text, resultNotice.detail, 'page');
          } catch (error) {
            if (exitController) exitController.abort();
            if (exitPromise) await exitPromise;
            feedback.show('error', `${t('loadFailed')}${String(error?.message ?? error)}`, '', 'page');
          } finally {
            // The sidebar reads the Client session catalog, not this page's
            // list response. Refresh that catalog after a delete so its cached
            // summary disappears too instead of lingering under Ungrouped.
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
            actionRef.current = null;
            if (aliveRef.current) setBusy(false);
          }
        },
        [busy, feedback, refresh, refreshSessions, forgetRemovedSession, t, deleteMotionPreference],
      );

      const selectionNote = hiddenSelected > 0
        ? t('selectedHidden').replace('{n}', String(hiddenSelected))
        : '';

      const toolbar = h(
        'div',
        { className: 'sm-toolbar' },
        h(
          'div',
          { className: 'sm-search-field' },
          h('span', { className: 'sm-search-icon', 'aria-hidden': 'true' }, h(SearchIcon)),
          h('input', {
            className: 'sm-search',
            type: 'search',
            placeholder: t('searchPlaceholder'),
            'aria-label': t('searchPlaceholder'),
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          query !== ''
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'sm-btn sm-search-clear',
                  'aria-label': t('clearSearch'),
                  onClick: () => setQuery(''),
                },
                h(CloseIcon),
              )
            : null,
        ),
        selectedCount > 0
          ? h('span', { className: 'sm-status' },
            t('selected').replace('{n}', String(selectedCount)) + selectionNote)
          : null,
        h(
          'button',
          {
            type: 'button',
            className: 'sm-btn sm-btn-outline',
            disabled: selectedCount === 0 || busy,
            onClick: () => runAction('restore', [...selected]),
          },
          t('restore'),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'sm-btn sm-btn-outline sm-btn-danger',
            disabled: selectedCount === 0 || busy,
            onClick: () => setConfirming(true),
          },
          t('remove'),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'sm-btn sm-btn-outline',
            'data-sm-refresh': true,
            ref: refreshButtonRef,
            'aria-busy': loading,
            disabled: loading || busy || refreshFeedback,
            onClick: (event) => refresh({ button: event.currentTarget }),
          },
          h('span', { className: 'sm-btn-icon', 'aria-hidden': 'true' }, h(RefreshIcon)),
          t('refresh'),
        ),
      );

      // Always rendered: `open` lets the dialog stay for its fade-out before it
      // unmounts, and it keeps the last copy frozen while closing.
      const confirmBar = h(DeleteDialog, {
        open: confirming,
        t,
        description: t('confirmTitle')
          .replace('{n}', String(selectedCount))
          .replace('{size}', fmtBytes(selectedBytes)) + selectionNote,
        busy,
        cancelRef,
        onConfirm: () => runAction('delete', [...selected]),
        onCancel: () => setConfirming(false),
      });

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
            viewBox: '1 1 14 14',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': true,
          }, h('path', { d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6', vectorEffect: 'non-scaling-stroke' })),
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

      // Format the workspace language once for this render and each row's date
      // once; the same string fills both the title hint and the cell text.
      const locale = localeId?.();
      const rows = sorted.map((item) => {
        const created = fmtDate(item.createdAt, locale);
        const title = item.title ?? item.id;
        return h(
          'div',
          {
            key: item.id,
            className: 'sm-row sm-row-body',
            role: 'row',
            'data-session-id': item.id,
            'data-selected': selected.has(item.id) ? '' : undefined,
          },
          h(
            'div',
            { role: 'cell' },
            h('input', {
              className: 'sm-checkbox',
              type: 'checkbox',
              'aria-label': title,
              checked: selected.has(item.id),
              onChange: () => toggle(item.id),
            }),
          ),
          h(
            'div',
            { role: 'cell', className: 'sm-cell-main' },
            h('div', { className: 'sm-session-title', title }, title),
            h(
              'div',
              { className: 'sm-session-line' },
              h('span', { className: 'sm-session-id', title: item.id }, item.id),
            ),
          ),
          h('div', { role: 'cell', className: 'sm-cell-path', title: item.cwd ?? undefined }, item.cwd ?? '—'),
          h('div', { role: 'cell', className: 'sm-cell-date', title: created }, created),
          h('div', { role: 'cell', className: 'sm-cell-date sm-cell-num' }, fmtBytes(item.bytes)),
        );
      });

      // Inline geometry is the safety net: it survives any global CSS that
      // flattens class-based radii, so the container always reads rounded at
      // the native settings-card radius (radius-xl, 20px).
      const tableStyle = { borderRadius: 'var(--dsw-radius-xl, 20px)' };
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
          ref: tableRef,
          role: 'table',
          'aria-label': t('nav'),
          'aria-rowcount': String(sorted.length),
          'aria-busy': busy || loading,
        },
        headerRow,
        ...content,
      );
      const emptyText = query.trim().length > 0 ? t('noMatch') : t('empty');
      // Kept in the non-empty table at zero height so the exit can measure the
      // real empty state and reveal that same message while the last rows
      // collapse. aria-hidden: assistive tech sees only the final empty state.
      const emptyReserve = h(
        'div',
        { className: 'sm-exit-reserve', 'aria-hidden': 'true' },
        h('div', { className: 'sm-empty' }, emptyText),
      );
      const body = !ready
        ? null
        : sorted.length === 0
          ? table([h('div', { className: 'sm-empty' }, emptyText)])
          : table([...rows, emptyReserve]);

      return h(
        'div',
        { className: 'sm-page' },
        h('div', { className: 'sm-feedback-dock' }, h(FeedbackToast, { feedback, placement: 'page' })),
        h(
          'div',
          { className: 'sm-head' },
          h(
            'div',
            {},
            h('div', { className: 'sm-title' }, t('nav')),
            h('div', { className: 'sm-desc' }, t('desc')),
          ),
        ),
        h('span', { className: 'sm-refresh-announcement', role: 'status' }, loading ? t('loading') : ''),
        loadError ? h('div', { className: 'sm-status sm-status-error', role: 'status' }, `${t('loadFailed')}${loadError}`) : null,
        toolbar,
        confirmBar,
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
        // Remove one deleted id from the official client-side list cache right
        // away. The Host also broadcasts api-session/removed and filters the
        // corpus, so this is the immediate local update, not the only guard.
        const forgetRemovedSession = (id) => {
          try { ctx.sessions.handleSessionRemoved?.(id); } catch {}
        };
        const deletePrompt = createDeletePrompt();
        const feedback = createFeedback();
        const toast = (tone, text, detail) => feedback.show(tone, text, detail, 'frame');
        const deleteFromSidebar = async (request) => {
          const id = request.sessionId;
          const before = ctx.sessions.list.getSnapshot().byId[id];
          const wasMain = (before?.retainedBy?.mainView ?? 0) > 0;
          try {
            const body = await postJson('/session-manager/delete', { ids: [id] });
            const notice = buildResultNotice(t, body);
            if (!notice.removed.has(id)) return { ok: false, error: notice.detail || notice.text };
            // The Host hides tombstoned ids from the native corpus, and its
            // client-side list refresh follows that filtered baseline. Remove
            // the row from this client's cached list immediately too, so even
            // a failed/slow refresh cannot leave the deleted row on screen.
            forgetRemovedSession(id);
            try { await refreshSessions(); } catch (error) {
              console.warn('dsh-archive-sessions: session refresh failed', error);
            }
            // DSH clears an archived current view by itself. A cold unarchived
            // row disappears from the list without changing the main reference,
            // so explicitly open a fresh blank in the same workspace after it.
            if (wasMain) {
              try { ctx.uiWorkspace.startSession(); } catch (error) {
                console.warn('dsh-archive-sessions: new session after delete failed', error);
              }
            }
            return { ok: true, notice };
          } catch (error) {
            return { ok: false, error: `${t('loadFailed')}${String(error?.message ?? error)}` };
          }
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
        // Read at render time: the settings shell re-renders outlets on a locale
        // revision bump, so a thunk follows a language switch without re-registering.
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
        // A package-level config suppresses the host's bundle projection of
        // settings.section. Its row has a separate policy: give that host
        // component detail a non-navigation note, not a copied archive list.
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
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SECTION_ID,
          order: 50,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({ t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference }),
        }, () => h(SessionManagerPage, { t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference }))), 'dsh-archive-sessions: settings section');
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