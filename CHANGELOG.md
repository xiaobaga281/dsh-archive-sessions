# Changelog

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
