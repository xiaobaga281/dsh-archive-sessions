# Changelog

## 1.2.36

### Added

- 删除动效新增「无」选项：选择后，删除成功的归档行直接消失，不播放任何离场动画（星尘轻散、柔切仍可照常选择）。

### Changed

- 确认删除后动效立即开始：「星尘轻散」和「柔切」现在点下确认就播放，不再等删除请求返回后才启动，响应更快；动效本身的表现和时长完全不变。删除失败的行不会消失，会原样留在列表里。
- 其它过渡补齐了出现和消失动画：删除确认框在取消、点遮罩、按 Esc 或确认删除后会像打开时一样淡出，不再瞬间消失；操作提示被新操作替换或提前收起时会向上淡出；勾选框的对勾和横杠与底色一起渐变出现、消失；归档列表首次显示时轻微淡入。系统开启「减少动态效果」时这些过渡会直接跳过。

## 1.2.35

### Added

- 插件详情新增「柔切」删除动效选项。「星尘轻散」保持原样，仍为默认；失败的归档行不播放离场动效。

### Changed

- 完整归档管理仅在「设置 → 会话管理」显示。DSH 的组件标题仍可点开，但只显示入口说明，不再嵌入第二张管理表。
- 首次进入和手动刷新共用刷新按钮的转圈、对勾与感叹号；重新进入时保留缓存列表。移除标题右侧的「加载中」和「处理中」文字，保留读屏状态和错误提示。

## 1.2.34

### Fixed

- **没有已归档会话时，表头下也有分隔线了。** 之前空列表时表头下方直接空着，现在和有数据时一样有一条分隔线；而且分隔线两端不再带小拐角（之前空态自带的圆角让只有上边框的线顺着圆角向下弯）。
- **页面标题和说明文字对齐官方设置页。** 「会话管理」标题和下方说明的大小、粗细、颜色、位置，现在与官方「模型」「Agent 预设」两页完全一致（标题 16px、说明 14px 灰字、间距 4px），不再比官方页面偏大偏低。
- **板块间距向官方看齐。** 标题块到工具栏 24px（官方页面间距）；工具栏和表格收紧为 12px 一组，视觉上不再松散。

## 1.2.33

### Changed

- Re-released the 1.2.32 content as 1.2.33: the npm upload for 1.2.32 was interrupted and left staged by the registry. No functional changes.

## 1.2.32

### Changed

- **README banner now uses the Gcore jsDelivr host.** Switched the promo image URL to `https://gcore.jsdelivr.net/gh/xiaobaga281/dsh-archive-sessions@main/assets/promo.png`, which loads reliably on both npm and GitHub in networks where `raw.githubusercontent.com` and the default jsDelivr edge are unavailable.

## 1.2.31

### Changed

- **README banner now uses a jsDelivr CDN URL** so the image does not depend on the GitHub raw host.

## 1.2.30

### Changed

- **README banner and contact line.** Added a promo banner at the top of the README together with a Star request and the feedback QQ channel (2121038621). The image uses an absolute URL so it renders on both GitHub and npm.

## 1.2.29

### Fixed

- **The checkbox no longer jumps when it is checked.** The 16px checkbox was laid out as an inline box, so before checking it sat a couple of pixels higher than after checking. It now uses block layout and stays vertically centred in the row and header at all times.

## 1.2.28

### Changed

- **Removed the summary line above the table.** The "共 N 条，占用 X" row — along with its flip-counter animation, styles, locale strings and tests — is gone. Row sizes and the delete confirmation total are unchanged.

## 1.2.27

### Changed

- **The delete animation runs smoother with no visible change.** The stardust overlay finishes its drawing setup while it is still invisible, during the existing 100 ms hold, and unchanged digits in the summary counter are no longer rebuilt. Timing, particle count, motion, colors, output resolution and the visible frames are unchanged.
- **Folder tidy-up.** Removed the outdated delete-feedback design draft, an unused button style, an unused row class, two unused list-response fields (`live`, `pinned`) and stale comments. The offline preview in `designs/session-delete-ending/` now embeds the current client.

## 1.2.26

### Fixed

- **A deleted Session no longer comes back into the left Sidebar — in any view.** Deletion is now protected in depth, all inside the plugin: a write-ahead tombstone is recorded before any storage is touched; the public `sessionQuery.listSessions` corpus is filtered for tombstoned ids, so the native Sidebar, its “show archived” / “archived only” views, reconnect baselines and content search cannot list a deleted id; and a successful delete broadcasts DSH's own `api-session/removed` event so other open windows drop the cached row immediately. The page also forgets the row in its local client cache on confirmed success.
- **Workspace membership now uses the public `Workspace.detachSession` API.** The previous direct table edit bypassed the registry entity cache; a reconnect could project the old membership back into the Sidebar. The fallback table path remains only for a registry without that API.
- **A deleted id cannot be unarchived or restored while it is known to be deleted.** The `workspace/session-unarchiving` path (native unarchive button, archived filter, any other caller) is refused for tombstoned ids; the explicit restore route refuses both queued and already-completed deletions (an in-process memory remembers the latter). Only restoring a real, non-deleted archived Session can return it to the Sidebar. Restore, delete, startup drain and archive-residue reconciliation are serialized per queue file, so a restore racing a delete cannot overtake it.
- **Cleanup is no longer reported as done before it is done.** Tombstone writes are serialized, written atomically (temp file + rename) and strict: a corrupt or unwritable queue aborts the delete before anything is removed instead of silently losing the marker. A delete is removed from the queue only after the log, membership, projection checkpoint and archive shield have all been cleaned. Any warning leaves the tombstone and archive shield in place for a retry; the drain and the per-list reconciliation never drop a shield for a still-resident or still-tombstoned Session. If the queue becomes unreadable, the plugin hides every id it already saw deleted rather than treating the queue as empty. A resident Session still cannot be unloaded through a public API, so it stays resident and hidden until restart; its tombstone keeps it out of every native list in the meantime.

## 1.2.25

### Fixed

- **The table frame now uses DSH's native settings-card stroke, radius and fill.** The previous restore used a 1px `border-l1` with `radius-md`, which is not how DSH draws its rounded containers. The frame now matches the native `GeneralSection` / `ModelsSection` card: 0.5px solid `--dsw-alias-settings-card-stroke` (alias of `border-l4`), `--dsw-radius-xl` (20px) and `--dsw-alias-settings-card-fill`, with the inline fallback radius updated to 20px as well. Inner rows drop their own radius so only the card owns the rounded corners.

## 1.2.24

### Fixed

- **The table's rounded outer frame is back.** The native-style pass had flattened the table onto the page ground and removed its border; the 会话管理 table again sits in its own rounded rectangle (`radius-md`, 1px `border-l1` hairline, `bg-layer-2` surface, `overflow: hidden`). Inside the frame the native DSH row styling stays: 0.5px `border-l2` hairlines, 13/20 text, interactive hover/selected surface, rounded body rows, native checkbox, sort chevron and quiet empty state.

## 1.2.23

### Changed

- **Search, buttons and the table now replicate DSH's own components instead of using bespoke styling.** The search box copies the shipped `Input` atom: 32px, 0.5px `border-l4` hairline, `radius-md`, `bg-layer-1`, 14/22 input text and the business-primary focus border, with the shipped search-outline and close-outline glyphs and a clear control that appears once a query is typed. The toolbar buttons copy the shipped `Button` size `sm`: 28px, 12/18 text, `radius-sm`, outline inset hairline from `border-l3`, native hover/active surfaces and primary fill tokens; 恢复/删除/刷新 are outline buttons, 删除 keeps the error-colored label, and 刷新 carries the shipped refresh-outline icon. Checkboxes copy the shipped 16px `Checkbox` (border-l4, radius-xs, bg-layer-1, primary fill when checked, 8px dash when mixed). The table keeps its rounded frame (radius-md, hairline border-l1, layer-2 surface); inside it follows DSH's native settings/workspace lists: 0.5px `border-l2` row hairlines, 13/20 text, native interactive hover/selected surface, radius-md body rows, quiet caption-colored empty state and the shipped chevron for sort. These are local replications inside the plugin — no new dependency, no import from DSH packages, and nothing from the plugin market.

## 1.2.22

### Changed

- **The "共 N 条，占用 X" summary now changes like a split-flap counter.** Only characters that differ between the old and new value rotate around their horizontal axis: the outgoing glyph flips away (220ms) and the incoming glyph flips in (280ms, 60ms delay) on the same right-aligned slot. Unchanged digits, punctuation and the unit stay still; a number that grows or shrinks a leading digit keeps its remaining digits in place. Outgoing glyphs are removed after the flip so shrinking numbers leave no empty slot. The line keeps the same height and width budget, assistive tech reads the complete sentence once (the animated copy is aria-hidden), and prefers-reduced-motion shows the final value immediately.

## 1.2.21

### Fixed

- **The Settings-page Toast now appears inside the 会话管理 page, not behind DSH's settings panel.** DSH portals the settings panel at `z-index: 1000`; the frame-level `shell.overlay` sits at a lower layer, so the Toast was drawn underneath the panel. Settings outcomes now render a compact Toast in a sticky, zero-height dock at the page's top-right: inside the portalled panel, above the list, without moving the title, toolbar or table. Success uses a green outline check; failure and cleanup warnings show their details in the same Toast. All tones still auto-dismiss after about 3.4s and failed rows stay in the table. The Sidebar delete entry, which has no settings page open, keeps the frame-level Toast at the top of the window.

## 1.2.20

### Changed

- **Delete feedback is now a short-lived top Toast, not a status line under the toolbar.** Both the Settings page and the Sidebar delete entry publish to one frame-level Toast: a 18px outline icon plus the summary, on DSH's toast surface with the shipped 12px/16px padding and 14px/22px text. Success is green-icon only and stays about 3.4s, then fades; errors and cleanup warnings use the warning/error icon tone, include their details in the same Toast, and fade on the same 3.4s timer. Failed rows remain in the table, so the list is the durable record. A newer outcome replaces the previous Toast; an old timer cannot dismiss it. Error and failure Toasts are announced assertively, success and warnings politely. The old inline colored status paragraph is gone.
- **The pinned badge is gone too.** Rows now show neither 驻留内存 nor 已固定; only the session title and id remain in that cell. The now-unreachable badge paint path was removed from the exit capture too.

## 1.2.19

### Changed

- **The delete dialog now copies DSH's own Workspace delete dialog.** It uses the shipped `Modal` metrics: a 380px panel on `--dsw-alias-bg-layer-2` with `--dsw-radius-panel` and `--dsw-elevation-prominent`, a 22px/24px header with a 16px medium title and a close button, a 14px/22px description indented 24px, and a right-aligned footer with an outline **取消** and a red-text outline **删除会话**. The mask uses `--dsw-alias-bg-mask-1` with the frame's overlay inset, and the panel fades in with the same transition. Only the copy differs.
- **The resident-memory badge is gone.** Rows no longer show **驻留内存**; a session held in memory is not something this page needs to advertise. The pinned badge stays.

## 1.2.18

### Added

- **Delete a Session from the Sidebar row menu.** The native Session menu now carries **删除会话 / Delete session**, drawn with DSH's own `trash-outline` artwork at the regular 1px weight so it matches the neighbouring entries. Selecting it opens the same destructive confirmation the Settings page uses, and the same plugin route performs the delete. It works for archived and unarchived conversations; a running Session is still refused.

### Changed

- **One modal confirmation instead of an inline bar.** Both the Sidebar entry and the Settings page now open a centered dialog over a mask: title, the record being deleted, Cancel and the destructive confirm button. Escape, the mask, or Cancel dismisses it; a failed call keeps the dialog open with the reason. The dialog is 400px wide rather than the full content width.
- **The plugin may now delete unarchived Sessions.** The delete route no longer refuses ids outside the archived set. A resident unarchived Session is archived first as a shield so its live row cannot fall back into the Sidebar, then its log, workspace membership and projection checkpoint are removed, and the queued drain clears the shield at the next start. Cold unarchived Sessions are removed in one request and never touch the archive set.

## 1.2.17

### Changed

- **Repository hygiene.** Removed the ignored 1.2.12 release staging folder, superseded interface and particle proposal folders, and duplicate/obsolete preview assets; the remaining design reference is the current ending preview. In the client, removed an unused status class, duplicate badge CSS, a never-styled animation class, and unread row metadata. In the host, dropped unused list fields (`updatedAt`, `parentSession`, `persisted`), the associated mtime scan, and an unused sweep warnings array. Updated stale comments and README file/version notes, refreshed the preview's embedded client, and removed dead ignore rules.
- **Clean delete results now show only the status summary.** A successful resident delete used to add a secondary line saying the session was still in memory and its sidebar row would clear on the next start, and a page-level banner repeated that the sidebar record would clear on restart. Both notices are removed. A clean delete now shows only the colored summary (for example “成功 3 项，失败 0 项，释放 7.30 MB”); pending results still count as successful for the summary, local list removal, sidebar refresh, and the Stardust exit. Failure and cleanup-warning details are still shown when there is something to report.

## 1.2.16

### Fixed

- **Deleting all remaining archived sessions now ends in one continuous motion.** Previously the rows collapsed to zero height, leaving only the table header, and the empty state appeared afterwards and pushed the bottom of the table back down. On the last batch the table now reserves the real empty state's measured height in advance, grows that space as the rows shrink, and fades the message in at the position it will occupy after the handoff. The table boundary therefore moves monotonically to its final height, the message stays still once visible, and React's real empty state replaces it in place with no second entrance. Non-last batches, timing, particle rendering and the reduced-motion/abort paths are unchanged.

## 1.2.15

### Changed

- **The 星尘轻散 exit costs less to start and animate, with the same look.** The delete path now uses compact typed particle buffers instead of tens of thousands of temporary objects, shares parsed theme colors and static WebGL setup (one interleaved buffer, shared attribute locations, uniforms uploaded once), skips unchanged row background/border writes, and replaces the per-frame row geometry reads with a MutationObserver and ResizeObserver. During the collapse, invariant styles are set once. Hold/dissolve/settle timing, ink sampling, the 200 dust motes per row, motion, colors and output resolution are unchanged: the WebGL and Canvas2D renderers each produced pixel-identical frames to the previous build at every sampled moment of a deterministic eight-row animation.

## 1.2.14

### Fixed

- **Multi-select delete now animates every row that leaves.** When a batch mixes a cold session (fully removed) with resident sessions (`ok: true, pending: true`, log freed now and archive entry dropped next start), only the cold row used to dissolve; the resident rows disappeared without the exit. The animation now runs for every confirmed successful id in the batch, and all of them collapse together. Failed rows still stay put and never animate.

## 1.2.13

### Added

- **“星尘轻散” delete exit.** After a permanent delete succeeds, the successful rows dissolve into the pixels they were already showing: a 100 ms hold, an 840 ms stardust dissolve (one core particle per ink sample plus 200 soft dust motes per row) and a 220 ms collapse of the freed space. Timing, particle counts, drift and glow match the approved `designs/session-delete-particles` proposal. The renderer is WebGL with a Canvas2D fallback; both use the same palette logic (cool white dust on dark, slate dust on light).
- **The animation never hides an outcome.** It only plays for ids the delete route confirmed removed (`ok: true`, not `pending`); failed and queued ids keep their existing rows and selection. Cleanup warnings do not suppress the exit because the delete result still stands. Multi-select dissolves all successful rows together. Reduced motion and hidden tabs skip straight to removal, a scroll, resize, sort or unmount aborts cleanly, and the particle layer is viewport-fixed so it cannot add scrollbars or be clipped by the settings dialog. The rest of the page (confirmation, busy guard, sidebar refresh, list refresh, error reporting) is unchanged.

## 1.2.12

### Changed

- **Housekeeping before the public release.** Removed the dead Client `totalBytes` state and the unused Host `totalBytes` payload field (the page sums the rows it renders), dropped an empty leftover `dist/` directory and the two superseded design explorations, and aligned README, locale metadata and the design note with the concise UI copy.
- **Verification.** `npm run check` passes and all 18 tests pass, including the list-route contract updated for the trimmed payload. This release exists so the feature set of >=1.2.6 ships on GitHub Releases and npm.

## 1.2.11

### Fixed

- **The table header no longer merges into DSH's Settings background.** DSH renders the Settings dialog on `--dsw-alias-bg-layer-2`; the header used that same token, so it disappeared into the container. Content surfaces now map the approved mock's layer hierarchy onto the real dialog: header, normal buttons, selected rows and the delete confirmation sit on layer 3, the table body follows the dialog's layer 2, and the outline Delete button uses layer 2. The full approved typography and spacing (title 20px, 13px description, 32px controls, 2fr/1.55fr columns) has also been synced to the actual plugin CSS.

## 1.2.10

### Changed

- **Shorter search placeholder.** “在已归档会话中搜索标题、工作目录或会话 ID…” is now “搜索已归档会话…” (“Search archived sessions…” in English); the page is already archived-only, so the placeholder no longer repeats the title/workspace/ID list.

## 1.2.9

### Changed

- **The Session Manager uses the approved plain DSH-default styling.** The page description is now “搜索已归档的会话，恢复或永久删除。” / “Search archived sessions, then restore or permanently delete them.”, native checkboxes were replaced by a compact neutral custom control with checked/indeterminate/disabled states, the text sort triangles became SVG chevrons that rotate with sort direction, and the empty table stays at content height instead of stretching.

## 1.2.8

### Fixed

- **Deleted archived sessions leave the sidebar immediately, without restarting DSH.** The Host cleanup was not enough: the sidebar reads the Client session catalog, which still held the deleted Session's summary. With workspace membership removed, that stale summary rendered under “未分组” until the app restarted. The Settings page now injects `ctx.sessions` and calls `ctx.sessions.refresh()` after a delete; the manifest lists `@deepseek-ai/dsh-api-session-controller` in `dsh.client.inject`. Cold sessions vanish in the same action, while resident queued sessions stay hidden as archived until their final cleanup at startup.
- **Coverage for both halves of the fix.** Added a Host regression for immediate cold-session deletion and a Client manifest/source guard for the session-catalog injection and refresh call. The full suite now has 18 tests.

## 1.2.7

### Fixed

- **A pending-deleted resident conversation no longer moves into the sidebar's “未分组” group.** The page refreshes its list immediately after a delete; that sweep treated a queued tombstone as proof the Session was gone and unarchived it while the live Session was still in memory. With its workspace membership removed, the still-listed Session appeared under Ungrouped until restart. Reconciliation now never clears the archive entry for a live Session, and also keeps a queued Session whose log still exists on disk. Genuine residue without a live Session or directory is still cleared.
- **Regression coverage for the delete → refresh path.** `test/routes.test.mjs` now drives an actual resident delete followed by the list refresh and asserts the archive entry remains, membership and pin are cleared, the log is removed, and the pending row stays hidden. It also covers queued sessions with an existing log and ordinary residue cleanup.

## 1.2.6

### Fixed

- **Session Manager loads again on current DSH.** DSH removed
  `connection.requestRejection` in favor of WebServer route admission. The plugin
  kept calling that removed method, so every authenticated request to
  `/session-manager/*` was answered `403` with `{"ok":false,"error":"forbidden"}`.
  The routes now declare `auth: 'required'`, use the admitted Peer passed to the
  handler, and require an owner Peer. Missing or non-owner Peers are still
  refused; listing, restore, and delete respond normally again.
- **Route regressions are covered.** The new `test/routes.test.mjs` exercises the
  current WebServer contract: owner list response, missing/non-owner refusal,
  route admission policy, failure status mapping, and method handling.

## 1.2.5

### Changed

- **Deleting a Session the process still holds frees its disk immediately.** 1.2.4
  queued such a Session whole, leaving the log on disk until a restart. The log,
  the projection checkpoint and the workspace membership are now removed at once;
  only the archive entry stays, because the harness keeps the live Session and
  would render the empty ghost back into the conversation list without it. The
  queued id drops that last entry at the next start.
- Messages say what actually happened: deleted and disk freed now, sidebar row
  cleared on the next start.

## 1.2.4

### Fixed

- **A deleted conversation no longer comes back into the list.** 1.2.3 dropped the
  archive entry unconditionally, which is wrong for a Session this process still
  holds in memory: the harness lists it from memory, so removing the entry put
  the ghost back in the conversation list until a restart. A resident Session is
  now queued instead of half-deleted — its log and archive entry stay intact, the
  page shows it as queued, and the next start performs the actual removal. Cold
  sessions are still deleted immediately.
- **The queue message says what will happen.** "Deleted" is now "queued until the
  next app start", in both locales.

## 1.2.3

### Fixed

- **A deleted session can no longer be unarchived back into existence.** 1.2.1
  still skipped dropping the archive entry while the Session was resident in the
  process, on the theory that the entry was the only thing hiding it. The
  archived group reads that same entry, so the "hidden" Session stayed listed as
  an archived row, and "unarchive" pulled it back out of memory — the delete
  only looked real after a restart. The entry is now dropped unconditionally
  once the log is gone; the Workspace membership is removed first, so nothing
  renders the row afterwards. The per-list sweep applies the same rule, so
  leftovers from earlier deletes disappear without a restart.

## 1.2.2

### Changed

- **The GitHub repository now carries the package name.** `xiaobaga281/dsh-session-manager`
  was renamed to `xiaobaga281/dsh-archive-sessions` so the repository, the npm
  package and the plugin's own id all read the same; GitHub redirects the old
  URLs. `repository`, `homepage` and `bugs` in the manifest point at the new name.

## 1.2.1

### Fixed

- **A deleted session no longer stays in the archived group.** The archive set is
  a listing source of its own: the sidebar's "show archived" list and its
  "unarchive" action both read it directly. The delete path dropped the log, the
  workspace membership and the projection checkpoint but kept the entry on
  purpose (it was what hid a resident Session), so a deleted record kept showing
  up under "show archived" and could still be unarchived. The entry is now
  removed with the log — after membership, so the ghost cannot fall back into the
  conversation list — and only kept when the Session is still resident in the
  running process, where the entry is the only thing hiding it.
- **Residue is swept on listing, not only at startup.** `list` reconciles archive
  entries whose Session no longer exists before answering, so leftovers from an
  interrupted queue, an older build, or a log removed elsewhere disappear the
  next time the page is opened instead of waiting for an app restart.
- **A repeated delete of an already-removed log clears the bookkeeping** instead
  of reporting success while leaving an unclickable-but-listed entry behind.

## 1.2.0

A review pass over safety, structure, and the page itself. Every item is enforced
or rendered in the shipped code, not described in advance.

### Security

- **The HTTP routes fail closed.** A composition that mounts no `connection`
  service previously read as "allowed" (the optional lookup returned `undefined`,
  the same value the caller used for "no rejection"). These routes delete durable
  data, so a missing gate is now a `403`.
- **Delete refuses unarchived sessions.** The endpoint re-reads the archived set
  and answers `not-archived` for any id outside it, so a well-formed id can no
  longer destroy a conversation the user still sees in the sidebar.

### Correctness

- **The running guard covers parked turns.** It reads the recorded turn boundary
  in addition to `agent.status`, so a turn waiting on an approval or a question is
  no longer deletable underneath the user. Sessions that are not resident are not
  asked, so a log left by a crash stays deletable.
- **The dead archive call is gone.** `archiveSession(id, { stopActivity: true })`
  never ran its activity check or stop dispatch for an already-archived id — the
  whole set this page handles — so the comment claiming it stopped leftover
  activity was wrong. The honest refusal above replaces it.
- **Queued deletions no longer report `ok: false`.** The per-id results are
  remapped before the aggregate verdict, so a fully queued batch reads as what it
  is: accepted.
- **A failed call can no longer read as a clean no-op.** An unexpected handler
  failure answers `500` instead of `200 { ok: false }`, and the page rejects a
  response without a per-id result list — before, either path rendered as
  "0 succeeded, 0 failed" in the success color.
- **A custom root is honoured.** `rowConfig` now reads the row's own `config` and
  lets the last matching row win; before, a `root` set on the persistence row was
  ignored and the plugin worked on `~/.dsh` anyway.

### Structure

- **The nav glyph uses `settings.section.icon`.** ~150 lines of DOM surgery — a
  `document.body` `MutationObserver` with `characterData: true`, matching nav rows
  by their visible label and hiding the shell's gear — are replaced by one slot
  registration that the settings shell addresses by section id. The observer also
  fired on every streamed token in the app; that cost is gone.
- **Listing is O(archived).** The directory index is scoped to the ids the page
  will render instead of statting every session directory in the corpus on every
  open.
- **The table no longer scrolls or clips.** The columns shrink and truncate with
  ellipsis instead; full values stay reachable through the row's own tooltips.
- **The startup drain also sweeps residue.** After the queued deletions, archive
  entries with no Session behind them (the corpus is the authority) lose their
  workspace membership and projection checkpoint, so a deleted session cannot
  survive as invisible bookkeeping.
- **Silent failures are surfaced.** Pin, membership, and projection-cache cleanup
  still cannot fail a delete, but each failure is returned as a `warnings` entry
  and listed on the page. The startup drain keeps an id queued when a cleanup step
  fails, instead of forgetting it.
- **The live archived set is authoritative.** The set is read from the open
  `workspace` domain first and from `workspace.json` only as a fallback, so an
  in-flight mutation cannot make a just-archived session look undeletable.
- **Exported pure helpers + `test/host.test.mjs`** (`npm test`, no dependencies).

### Interface

- **The confirm button is actually red.** `.sm-btn-primary`/`.sm-btn-danger` had
  equal specificity with the danger rule first, so the destructive confirm painted
  as a brand-colored primary button. The filled variant now uses the inverted label
  token, so its text stays legible on the fill in both themes.
- **The confirm bar is keyboard-safe.** It is an `alertdialog` with an accessible
  name, focus lands on Cancel (never on the destructive button), and Escape
  dismisses it.
- **Selection is visible and honest.** Selected rows carry a background, the
  select-all box reports the mixed state, and a selection that survives a search
  change states how many selected records are not on screen — the confirm sentence
  used to name 12 records beside a "3 listed" total with no explanation.
- **Totals match what is on screen.** The count and bytes above the table describe
  the current filter instead of pairing a filtered count with the archived total.
- **Sortable headers.** `Created` and `Size` sort on the whole header cell (not
  just the label), expose `aria-sort`, and the choice survives a remount.
- **The table scrolls instead of clipping, for real.** The column floor is above
  the grid's own minimum width, so the size column can no longer be cut off with
  no scrollbar able to reach it.
- **Table semantics.** The grid is a `table` with `row`/`columnheader`/`cell`
  roles; rows have a hover state.
- **Warnings are styled as warnings.** A cleanup that did not finish renders in
  the warn color, its steps are localized instead of leaking host ids
  (`membership`, `projection-cache`), and a still-locked file has its own message
  instead of reusing "delete failed, please retry".
- **Dates follow the DSH locale** instead of the browser locale.
- **Smaller things.** A GB tier for large sessions, no repeated "Archived" badge
  on an archived-only page, select-all disabled when the list is empty, and no
  layout jump from an empty selection label.
- **Locale metadata no longer claims archiving**, which this page cannot do.

## 1.1.0

- Restore and permanent delete for archived sessions, search, multi-select, per-row
  sizes and a total.
- Queued deletions for logs still held open by the running process, retried at the
  next start.
- Original nav glyph, icon, and bilingual metadata.

## 1.0.0

- First release: the archived-session list page.