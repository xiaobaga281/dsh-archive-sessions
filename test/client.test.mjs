import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('the client injects the session catalog and refreshes it after delete', async () => {
  const manifest = JSON.parse(await fs.readFile(new URL('package.json', root), 'utf8'));
  assert.ok(
    manifest.dsh.client.inject.includes('@deepseek-ai/dsh-api-session-controller'),
    'the Client bundle must load the official Session Controller before this page',
  );

  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /inject: \['contextMenus', 'slots', 'locale', 'sessions', 'uiWorkspace'\]/, 'the menu and workspace services are injected for the sidebar entry');
  assert.ok(
    manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-context-menu'),
    'the Client bundle must load the context-menu service before this plugin',
  );
  assert.match(source, /const refreshSessions = \(\) => ctx\.sessions\.refresh\(\);/);
  assert.match(
    source,
    /if \(route === 'delete'\) \{[\s\S]*?await refreshSessions\(\);/,
    'a delete must refresh the sidebar session catalog, not just this page',
  );
});

test('the delete exit animation starts at confirm and only confirmed removals leave', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /const removed = resultNotice\.removed;/, 'the shared notice builder marks every confirmed successful id for the exit');
  assert.match(source, /const request = postJson\(`\/session-manager\/\$\{route\}`, \{ ids \}\);\s*if \(route === 'delete' && aliveRef\.current\)/, 'the request goes out before the exit prepares');
  assert.match(source, /if \(table && motion !== 'none'\) \{\s*const chosen = new Set\(ids\);\s*exitIds = Array\.from\(table\.querySelectorAll\('\.sm-row-body'\)\)\s*\.map\(\(node\) => node\.getAttribute\('data-session-id'\)\)\s*\.filter\(\(id\) => id !== null && chosen\.has\(id\)\);/, 'only visible selected rows are animated');
  assert.match(source, /runStardustExit\(table, exitIds, controller\.signal\)/, 'the stardust exit is started with the confirm click, before the response is awaited');
  assert.match(source, /if \(exitController && exitIds\.some\(\(id\) => !removed\.has\(id\)\)\) exitController\.abort\(\);\s*if \(exitPromise\) await exitPromise;/, 'an unconfirmed row aborts the exit and restores the rows');
  assert.match(source, /setItems\(\(prev\) => prev\.filter\(\(item\) => !removed\.has\(item\.id\)\)\)/, 'successful ids leave after the exit');
  assert.match(source, /'data-session-id': item\.id/, 'rows are addressable by their stable session id');
  assert.match(source, /prefers-reduced-motion: reduce/, 'reduced motion skips the effect');
  assert.match(source, /if \(document\.hidden\)/, 'hidden tabs skip the effect');
  assert.match(source, /STARDUST = \{ hold: 100, dissolve: 840, settle: 220, seed: 0x51a9d0 \}/, 'timing matches the approved proposal');
  assert.match(source, /for \(let i = 0; i < 200; i\+\+\)/, 'the 200-mote dust layer is kept');
});
test('the Stardust runtime keeps its look while sharing compact, allocation-light buffers', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /new Float64Array\(count \* 13\)/, 'core particles stay in double precision for the 2D renderer');
  assert.match(source, /new Float64Array\(200 \* 13\)/, '200 dust motes are still built per row');
  assert.match(source, /new Float32Array\(\(dustCount \+ coreCount\) \* 13\)/, 'WebGL packs both layers into one interleaved float buffer');
  assert.match(source, /gl\.bindAttribLocation\(program, 0, 'aPos'\)/, 'both programs share attribute locations');
  assert.match(source, /data\[offset\+\+\] = dust\[src\] \+ localX;/, 'GL vertices receive their row offset when packed');
  assert.match(source, /gl\.uniform1f\(dustTime, time\)/, 'only the animated uniform changes per frame');
  assert.match(source, /if \(row\.lastBackground !== bg\)/, 'unchanged row colors are not rewritten');
  assert.match(source, /new MutationObserver\(\(\) => \{ if \(!collapsed\) finish\(true\); \}\)/, 'table edits abort without per-frame layout reads');
  assert.match(source, /resizeObserver\.disconnect\(\)/, 'observers are released on every finish path');
  assert.match(source, /const starColorCache = new Map\(\)/, 'computed theme colors are parsed once');
  assert.doesNotMatch(source, /for \(const row of rows\) \{\s*const live = row\.node\.getBoundingClientRect\(\);/, 'no row rect is read inside the animation loop');
});

test('the last batch reserves the empty state and keeps its message in place', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /\.sm-exit-reserve \{ position: relative; height: 0; pointer-events: none; \}/, 'the reserve contributes no height until the exit starts');
  assert.match(source, /\.sm-exit-reserve > \.sm-empty \{ position: absolute; left: 0; right: 0; top: 0; opacity: 0; \}/, 'the pre-rendered message is hidden and does not affect layout');
  assert.doesNotMatch(source, /sm-row-last/, 'rows carry no dead rounding class while the reserve is present');
  assert.match(source, /className: 'sm-exit-reserve', 'aria-hidden': 'true'/, 'the reserve is hidden from assistive technology');
  assert.match(source, /sorted\.length === 0\s*\? table\(\[h\('div', \{ className: 'sm-empty' \}, emptyText\)\]\)\s*: table\(\[\.\.\.rows, emptyReserve\]\)/, 'only the non-empty table carries the reserve');
  assert.match(source, /const lastBatch = rowNodes\.length === table\.querySelectorAll\('\.sm-row-body'\)\.length;/, 'only deleting the last batch reserves the empty state');
  assert.match(source, /const reserve = lastBatch \? table\.querySelector\('\.sm-exit-reserve'\) : null;/, 'earlier batches never touch the reserve');
  assert.match(source, /const reserveHeight = reserveMessage \? reserveMessage\.getBoundingClientRect\(\)\.height : 0;/, 'the real final empty state is measured before any style changes');
  assert.match(source, /reserve\.style\.height = \(reserveHeight \* progress\)\.toFixed\(3\) \+ 'px';/, 'the reserve grows with collapse progress');
  assert.match(source, /reserveMessage\.style\.top = \(-tableRowsHeight \* \(1 - progress\)\)\.toFixed\(3\) \+ 'px';/, 'the message stays at its final viewport position while the boundary closes');
  assert.match(source, /reserveMessage\.style\.opacity = String\(starSmoothstep\(0\.16, 0\.94, progress\)\);/, 'the message fades in during the same collapse');
  assert.match(source, /if \(reserve\) reserve\.style\.cssText = reserveSavedStyle;\s*if \(reserveMessage\) reserveMessage\.style\.cssText = reserveMessageSavedStyle;/, 'an aborted exit restores the reserve styles');
  assert.match(source, /const tableRowsHeight = Math\.max\(0, table\.clientHeight - tableHeadHeight\);/, 'the travel uses layout geometry read once before the animation');
});


test('delete result markup has one status line, optional details, and no stale notices', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.doesNotMatch(source, /pendingItems|pendingLine|queued:|下次启动应用时清除|clear on the next app start/, 'obsolete resident/sidebar notices are not rendered');
  assert.match(source, /const pending = results\.filter\(\(entry\) => entry\.ok === true && entry\.pending === true\);/, 'pending rows still count as successful');
  assert.match(source, /\.replace\('\{ok\}', String\(doneCount \+ pending\.length\)\)/, 'pending rows stay in the success count');
  assert.match(source, /detail: clean \? '' : lines\.join\('\\n'\)/, 'clean success has no detail; failures and warnings keep theirs');
  assert.match(source, /if \(warnings\.length > 0\) \{/, 'cleanup warnings are still collected');
  assert.match(source, /for \(const entry of failed\) lines\.push/, 'failed entries keep their reasons');
  assert.match(source, /toast\.detail \? h\('div', \{ className: 'sm-feedback-detail' \}, toast\.detail\) : null/, 'warning/failed details are shown inside the Toast only when present');
  assert.match(source, /\.sm-feedback-detail \{ white-space: pre-wrap; overflow-wrap: anywhere; \}/, 'Toast details wrap inside the panel width');
  assert.match(source, /pointer-events: none; animation: sm-feedback-in \.16s ease-out, sm-feedback-out 1s ease 2\.4s forwards; \}/, 'every Toast tone fades out after the same hold');
  assert.match(source, /\.sm-feedback-toast\[data-tone='ok'\] \.sm-feedback-icon \{ color: var\(--dsw-alias-state-success-primary\); \}/, 'success uses only the green icon in the Toast');
  assert.match(source, /\.sm-feedback-toast\[data-tone='warn'\] \.sm-feedback-icon \{ color: var\(--dsw-alias-state-warn-primary\); \}/, 'warnings use the warning icon tone');
  assert.match(source, /\.sm-feedback-toast\[data-tone='error'\] \.sm-feedback-icon \{ color: var\(--dsw-alias-state-error-primary\); \}/, 'errors use the error icon tone');
  assert.doesNotMatch(source, /\.sm-status-ok|\.sm-status-warn|sm-result-detail|setResult\(|result\.tone/, 'the old inline result paragraph is gone');
  assert.match(source, /const onlyFailure = failed\.length > 0 && warnings\.length === 0;\s*return \{\s*tone: clean \? 'ok' : onlyFailure \? 'error' : 'warn'/, 'clean, failed and warned outcomes map to distinct Toast tones');
  assert.match(source, /feedback\.show\(resultNotice\.tone, resultNotice\.text, resultNotice\.detail, 'page'\)/, 'Settings outcomes publish to the page-local Toast');
  assert.match(source, /feedback\.show\('error', [^\n]+, '', 'page'\)/, 'Settings request failures also go to the page-local Toast');
  assert.match(source, /notify\(notice\.tone, notice\.text, notice\.detail\)/, 'Sidebar outcomes publish the frame Toast');
  assert.match(source, /const toast = \(tone, text, detail\) => feedback\.show\(tone, text, detail, 'frame'\);/, 'Sidebar results are explicitly tagged for the frame');
  assert.match(source, /h\('div', \{ className: 'sm-feedback-dock' \}, h\(FeedbackToast, \{ feedback, placement: 'page' \}\)\)/, 'the Settings page renders its own Toast inside its own tree, in the page dock');
  assert.match(source, /\.sm-feedback-dock \{ position: sticky; top: 8px; z-index: 6; display: flex; align-items: flex-start; justify-content: flex-end; height: 0;/, 'the page Toast floats in the page at the top-right without taking layout space');
  assert.match(source, /\.sm-feedback-toast-page \{ max-width: 100%; padding: 8px 12px; gap: 8px; font-size: 12px; line-height: 18px; \}/, 'the page Toast is compact enough to fit beside the title');
  assert.match(source, /\.sm-feedback-dock \{ position: sticky; top: 8px; z-index: 6;/, 'the page Toast is inside the portalled settings panel rather than the frame overlay');
  assert.match(source, /\.sm-feedback-toast-frame \{ position: fixed; top: 40px;/, 'only the Sidebar fallback uses a fixed frame position');
  assert.match(source, /const owned = current && current\.placement === placement \? current : null;/, 'a Toast is rendered only by its owning surface');
  assert.match(source, /const leaving = !owned && held !== null && held\.id !== fadedRef\.current && !prefersReducedMotion\(\);/, 'a dismissed or replaced Toast keeps its node for the exit fade unless it already auto-faded');
  assert.match(source, /if \(!current \|\| current\.placement !== placement\) return undefined;[\s\S]{0,700}?setTimeout\(\(\) => \{\s*fadedRef\.current = current\.id;\s*feedback\.dismiss\(current\.id\);\s*\}, 3400\)/, 'success, warning and error all auto-dismiss after the hold');
  assert.match(source, /if \(current === null \|\| \(id !== undefined && current\.id !== id\)\) return;/, 'an old timer cannot dismiss a newer Toast');
  assert.match(source, /role: toast\.tone === 'error' \? 'alert' : 'status'/, 'errors are announced assertively; other outcomes are status');
  assert.doesNotMatch(source, /badgeRunning|badgePinned|sm-badge|badge\('running'|badge\('pinned'/, 'no badge, resident or pinned, is rendered on rows');
});

test('the Settings page forgets a deleted session through an injected callback, not an out-of-scope ctx', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /function SessionManagerPage\(\{ t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference \}\)/, 'the page receives the removal callback as a prop');
  assert.match(source, /const forgetRemovedSession = \(id\) => \{[\s\S]{0,220}?ctx\.sessions\.handleSessionRemoved\?\.\(id\)/, 'the plugin scope wraps the public client-side removal API');
  assert.match(source, /inject: \(\) => \(\{ t, localeId, refreshSessions, forgetRemovedSession, feedback, deleteMotionPreference \}\)/, 'the slot injection passes the callback');
  const page = source.slice(source.indexOf('function SessionManagerPage('), source.indexOf('function createDeletePrompt'));
  assert.doesNotMatch(page, /\bctx\./, 'the settings page itself must not reference the plugin apply closure ctx');
  assert.match(source, /if \(route === 'delete' && removed\.size > 0\) \{\s*for \(const id of removed\) forgetRemovedSession\(id\);/, 'every confirmed delete clears the local client cache immediately');
});

test('the sidebar session menu deletes through the plugin route and reuses one modal', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /ctx\.contextMenus\.register\(\{[\s\S]{0,200}?target: 'session'/, 'the entry is contributed to the native session menu');
  assert.match(source, /label: t\('menuDelete'\)/, 'the menu entry uses a localized label');
  assert.match(source, /icon: \{ key: 'dsh-archive-sessions\.delete' \}/, 'the entry carries a menu icon');
  assert.match(source, /name: 'contextMenu\.icon',[\s\S]{0,120}?key: 'dsh-archive-sessions\.delete'/, 'the icon slot registers that key');
  assert.match(source, /M1\.28149 3\.88831H14\.7187/, 'the glyph uses the shipped trash artwork rather than an approximation');
  assert.match(source, /strokeWidth: 1,/, 'the glyph keeps the regular 1px stroke of its neighbours');
  assert.match(source, /postJson\('\/session-manager\/delete', \{ ids: \[id\] \}\)/, 'the sidebar action uses the same delete route');
  assert.match(source, /function DeleteDialog\(/, 'one modal component serves both surfaces');
  assert.match(source, /h\(DeleteDialog, \{[\s\S]{0,200}?description: t\('confirmSingleTitle'\)/, 'the sidebar confirmation is the shared modal');
  assert.match(source, /\.sm-modal \{[^}]*width: min\(380px, 100%\)/, 'the dialog uses the shipped Modal width');
  assert.match(source, /\.sm-modal-header \{ display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 22px 24px 12px; \}/, 'header rhythm matches the shipped Modal');
  assert.match(source, /\.sm-modal-title \{ margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; \}/, 'title typography matches the shipped Modal');
  assert.match(source, /\.sm-modal-description \{ margin: 0; padding: 0 24px; font-size: 14px; font-weight: 400; line-height: 22px;/, 'description typography matches the shipped Modal');
  assert.match(source, /className: 'sm-modal-btn sm-modal-btn-outline sm-modal-btn-danger'/, 'the confirm action is an outline button with red text');
  assert.match(source, /className: 'sm-modal-close'/, 'the header carries a close control');
  assert.doesNotMatch(source, /sm-confirm-wrap|sm-confirm-dialog|className: 'sm-confirm'/, 'the old inline confirmation card is gone');
  assert.match(source, /ctx\.uiWorkspace\.startSession\(\)/, 'deleting the open session opens a fresh blank instead of a dead view');
});

test('the summary count and size line is removed', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.doesNotMatch(source, /TotalSummary|FlipText|totalLine|fmtBytesParts|sm-total|sm-flip|sm-sr-only/, 'the summary block, its flip animation and its styles are gone');
});

test('search, buttons and table replicate the shipped DSH primitives and native lists', async () => {
  const source = await fs.readFile(new URL('client.js', root), 'utf8');
  assert.match(source, /\.sm-search-field \{[^}]*height: 32px; padding: 0 8px; border: 0\.5px solid var\(--dsw-alias-border-l4\); border-radius: var\(--dsw-radius-md\); background: var\(--dsw-alias-bg-layer-1\); \}/, 'search field copies the official Input box');
  assert.match(source, /\.sm-search-field:focus-within \{ border-color: var\(--dsw-alias-state-business-primary\); \}/, 'search focus uses the official business border');
  assert.match(source, /\.sm-search \{[^}]*font-size: 14px; line-height: 22px;/, 'search input text uses the official 14/22 typography');
  assert.match(source, /className: 'sm-search-field'/, 'the field is wrapped like the official Input atom');
  assert.match(source, /className: 'sm-btn sm-search-clear'/, 'the clear control reuses the official sm ghost button');
  assert.match(source, /\.sm-btn \{[^}]*height: 28px; padding: 0 10px;[^}]*border-radius: var\(--dsw-radius-sm\);[^}]*font-size: 12px; line-height: 18px;/, 'buttons copy the official Button size sm metrics');
  assert.match(source, /\.sm-btn-outline \{ border: 0\.5px solid transparent; background: transparent; box-shadow: inset 0 0 0 var\(--dsh-hairline-width, 0\.5px\) var\(--dsh-button-outline-color, var\(--dsw-alias-border-l3\)\); \}/, 'outline buttons copy the official inset hairline');
  assert.match(source, /className: 'sm-btn sm-btn-outline'/, 'restore and refresh use the official outline variant');
  assert.match(source, /className: 'sm-btn sm-btn-outline sm-btn-danger'/, 'delete keeps the outline shape with the native error color');
  assert.match(source, /h\('span', \{ className: 'sm-btn-icon', 'aria-hidden': 'true' \}, h\(RefreshIcon\)\)/, 'refresh carries the official 13px refresh glyph');
  assert.match(source, /M14\.5001 8C14\.5 9\.28552/, 'refresh uses the shipped refresh-outline artwork');
  assert.match(source, /\.sm-table \{ border: 0\.5px solid var\(--dsw-alias-settings-card-stroke, var\(--dsw-alias-border-l4\)\); border-radius: var\(--dsw-radius-xl\) !important; background: var\(--dsw-alias-settings-card-fill, var\(--dsw-alias-bg-layer-2\)\); overflow: hidden; animation: sm-table-in \.16s ease-out; \}/, 'the table frame copies the native settings card stroke, radius-xl and fill');
  assert.match(source, /const tableStyle = \{ borderRadius: 'var\(--dsw-radius-xl, 20px\)' \};/, 'the inline fallback geometry uses the native radius-xl too');
  assert.match(source, /\.sm-row \{[^}]*border-top: 0\.5px solid var\(--dsw-alias-border-l2\);[^}]*font-size: 13px; line-height: 20px;/, 'rows use the native 0.5px hairline and 13/20 text');
  assert.match(source, /\.sm-row \{[^}]*padding: 10px 16px;/, 'rows keep the native settings-card 16px horizontal inset');
  assert.match(source, /\.sm-row-body:hover, \.sm-row-body\[data-selected\] \{ background: var\(--dsw-alias-interactive-bg-hover\); \}/, 'row hover and selected rows use the native interactive surface');
  assert.match(source, /\.sm-row-body \{ background: transparent; color: var\(--dsw-alias-label-primary\); \}/, 'body rows sit transparent inside the rounded frame');
  assert.doesNotMatch(source, /\.sm-row-body:last-child, \.sm-row-body\.sm-row-last \{ border-radius: var\(--dsw-radius-md\); \}/, 'body rows no longer carry their own inner rounding');
  assert.match(source, /\.sm-checkbox \{[^}]*width: 16px; height: 16px;[^}]*border: 0\.5px solid var\(--dsw-alias-border-l4\); border-radius: var\(--dsw-radius-xs\); background: var\(--dsw-alias-bg-layer-1\);/, 'checkbox copies the official 16px control');
  assert.match(source, /\.sm-checkbox \{[^}]*display: grid; place-items: center;/, 'checkbox uses block grid layout so baseline alignment cannot shift it between unchecked and checked');
  assert.doesNotMatch(source, /\.sm-checkbox \{[^}]*display: inline-grid;/, 'checkbox is not an inline box');
  assert.match(source, /\.sm-checkbox:checked, \.sm-checkbox:indeterminate \{ background: var\(--dsw-alias-button-primary-fill\); border-color: var\(--dsw-alias-button-primary-fill\); \}/, 'checked checkbox uses the native primary fill');
  assert.match(source, /M6\.58727 11\.8586/, 'search uses the shipped search-outline artwork');
  assert.match(source, /M2\.5 2\.5L13\.5 13\.5/, 'clear uses the shipped close-outline artwork');
  assert.match(source, /M4 6L7\.29289 9\.29289/, 'sort chevron uses the shipped chevron artwork');
});