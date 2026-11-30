# Changelog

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
