# Typing latency and the cost of a save (v0.9.98, v0.9.100, v0.9.111)

The complaint: typing anywhere in the OS lagged, on the laptop and more on the phone. The
keystroke handlers were never the cost (0–7 ms each). The cost was everything that ran whenever
anything was saved, all on the main thread, and all proportional to the size of the whole
workspace rather than to the change.

## Premises

1. Work per save scales with the size of the change, not of the workspace.
2. Nothing heavy sits between a keystroke and its paint; persistence and sync run a beat later.
3. A listener wakes only for the collections it reads. The store says which ones changed.

## Measured (lab: a year of entries plus the owner's Anki collection, 2.3 MB; "phone" = CPU 4× slower)

| One save of a single entry | Before, laptop | Before, phone | After, laptop | After, phone |
|---|---|---|---|---|
| commit (equality, validation, listeners) | 159 ms | 1,572 ms | 36 ms | 180 ms |
| pump (encode, IndexedDB write) | 474 ms | 917 ms | 37 ms | 215 ms |
| store alone, no listeners | | | 4 + 20 ms | |

An idle sync pass used to decode, validate, re-encode and rewrite every record (about 0.5 s on the
laptop, 2 s on the phone) after every save and every minute; it now writes one small row.

## What changed

- **`Stage2Store.commit`** compares and copies only the keys being written; the rest of the
  workspace is shared by reference (values are never mutated in place: `read()` and `snapshot()`
  hand out copies). The changed keys are kept as a dirty set and passed to listeners as
  `{changed:[names]}`; persistence events pass `{changed:[],persisted:true}`.
- **`Stage2Store.encodeChanged`**: encoding is separable by collection (every record, layout and
  ordering group belongs to one collection), so the pump re-encodes only the dirty collections and
  reuses the rest from a cache that mirrors what is persisted; `load()` and sync applies drop it.
  Rows are compared, written and diffed for the outbox only within the touched collections.
  Equivalence with a full encode is checked over the lab workspace (6,201 rows, 396 layouts).
- **Sync**: `Stage2SyncStore.touch` records an idle pass (state and acknowledged journals) without
  touching records; the base (what the server last acknowledged) stays in memory between passes.
- **Legacy screen**: the stored-state hook used to clone the whole workspace per hook instance per
  event to test whether a key existed, and `@entries` cloned it again; now `has()` tests without
  cloning, `@entries`/`@metrics` are memoized per revision, and a hook ignores events that do not
  touch its key.
- **Spirit** ignores persistence events and Anki/companion changes; refreshes memory only when its
  own records changed; re-runs the brief, the to-do scan and the day marks only when days, notes or
  rules changed; the to-do scan no longer clones the workspace to see whether anything changed.
  **Anki** redraws only when its collection changed.
- **Editors** (activity notes, reviews) save 2 s after typing pauses, in idle time, and on blur,
  hide and close, instead of 500 ms after every pause.
- **In-browser model** (phone): WebLLM runs in a Web Worker when the browser allows WebGPU there,
  so its tokenizing and sampling no longer freeze the page; otherwise it runs on the page as
  before, and Spirit › Settings says which ("In this browser (worker)" or "(page)").

## The sync pass and the entry save (v0.9.100)

The complaint after v0.9.98: still not fluid; the Update entry button sometimes did nothing for a
moment; scrolling stuttered. Measured with cloud sync attached this time (`tests/sync-latency.cjs`:
the real sync server in an in-memory Postgres, a year of entries, 3,000 Anki records, 6,340 rows).

### Premises

1. One main thread: a task of 200 ms freezes typing, taps and scroll painting for 200 ms. What
   matters is the longest task and how often one runs, not the average handler time.
2. v0.9.98 made the *commit* scale with the change. The *sync pass* that follows every save (within
   2 s) and runs every minute still did whole-workspace work on the main thread.
3. The legacy schedule saves an entry by handing back every day of the year (`set('@entries')`).

### Measured

| | before, laptop | before, phone (4x) | after, laptop | after, phone (4x) |
|---|---|---|---|---|
| Click Update entry: handler / paint | 239 / 312 ms | 1,023 / 1,072 ms | 32 / 48 ms | 100 / 144 ms |
| Main thread blocked in the 6 s after the click (the sync pass) | 1.7 s in 9 tasks (max 351 ms) | 6.0 s in 11 tasks (max 1,042 ms) | 0 | 0.2 s in 3 tasks (max 86 ms) |
| Idle 30 s (the per-minute pass and the pull of one's own upload) | 1.5 s in 10 tasks | 6.8 s in 13 tasks | 0 | 76 ms in 1 task |
| Typing handlers | 0–7 ms | 0–7 ms | 0–7 ms | 0–7 ms |
| Scroll (80 steps, no pass running) | 0 dropped frames | 0 dropped frames | 0 | 0 |

Inside one pass before the change (laptop): 96,106 `structuredClone` calls (757 ms), 31,601 row
clones, 36,506 per-row stringify comparisons, 4 full decodes, 3 full re-encodes, 10 workspace
snapshots, and two 9-store IndexedDB transactions rewriting every base record and layout (1.26 s).

### What changed

- **`Stage2BStore.atomic`** (applying an upload receipt or a downloaded transaction) now projects
  only the collections whose rows changed (decoding is separable by collection, like encoding),
  re-encodes only their layouts through `encodeChanged`, writes only changed records, layouts and
  base envelopes, keeps the encode cache (so the next save is not a full encode), shares the data
  between `active` and `durable` instead of cloning it, and tells listeners `{changed:[names]}`.
- **`mergeRemote`** returns after recording the cursor (`touch`) when nothing newer than the base
  arrived: the pull that echoes this device's own upload used to cost a full apply.
- **`differences`** compares cached per-object strings (rows and base envelopes are never mutated in
  place) and answers from a cache while neither the rows nor the base changed within a pass.
  `blocked()` returns at once when there are no conflicts.
- **Automatic passes wait for a quiet moment** (`SyncCoordinator.quiet`): nothing typed, tapped or
  scrolled for 1.5 s, then idle time; at most 10 s of continuous input, then the pass runs anyway.
  Sync now and sign-in still run at once.
- **Legacy `set('@entries')`** validates and commits only the days whose value differs from what is
  stored; no workspace snapshots; the store's `validateTransition` is the one validation. The
  `@entries` projection is rebuilt by cloning only changed days, so the stored-state hook compares
  unchanged days by reference. The invalid-duration banner validates without cloning and only when a
  day changed. `set` no longer notifies a second time (the store's event already does).
- **Session capture** (after every scroll pause, on blur and hide) writes only when something it
  records changed, and re-sanitizes an open editor's HTML only when that HTML changed.
- **Spirit**: the day start and each day's planned-but-unconfirmed rows are memoized on an opaque
  store token (`repository.ref(key)`, which changes exactly when the stored value changes); the
  to-do scan walks a collection only when its value changed and skips the Anki collection; the
  corpus, open notes, continuation slots and settle-writing scans read collection by collection
  instead of cloning the whole workspace.
- `seed` starts a fresh pass after any pass already running (`next()`), so a pass that began before
  the link was written cannot stand in for the first synced pass.

Equivalence is checked by `tests/sync-incremental-browser.cjs` after an own edit, an echo pull, a
change from a second device and a day-collection save: the in-memory data equals a full decode of
the persisted rows, the re-encoding equals the persisted rows, and IndexedDB holds exactly the rows,
layouts and base envelopes kept in memory.

## Typing while the clock runs, and Spirit while you write (v0.9.111)

The complaint: typing in an entry's notes still lagged, more while the clock was ticking; Notion and
Claude in the same browser do not. Measured with `tests/editor-typing-latency.cjs` (a year of entries
with notes, 3,000 Anki records, the clock running for an entry happening now, 75 keys typed 80 ms
apart into an existing entry) and a CPU profile of the idle page.

### Premises

1. A keystroke should cost work proportional to the keystroke: no step may copy, scan or serialize
   the workspace, or the whole document being written, per key.
2. Something that changes once a second redraws only what shows it.
3. Work that can wait, waits while the owner writes; whatever is already running is left to finish.

### Measured

| Phone (CPU 4x) | before | after |
|---|---|---|
| Long notes, key to paint p50 / p95 / max | 64 / 96–104 / 120 ms | 16 / 24 / 24 ms |
| Long notes, long tasks while typing 75 keys | 51 (3.1 s) | 0 |
| Long notes, workspace copies (`repository.snapshot`) | 75 (3.3 s) | 0 |
| Entry note, key to paint p50 / p95 / max | 24 / 40 / 56–72 ms | 16 / 16–24 / 24–32 ms |
| Recovery-draft writes for 75 keys | 75–77 | 8–9 |
| Idle 40 s with the clock running (a year of entries, no Anki): main thread busy | 1,037 ms (whole app redrawn each second, ~17 ms) | 345 ms (the tick sound and the test's clock) |

On the laptop the long notes' copies were 660–756 ms over 75 keys (p95 24–32 ms); now none (p95 16 ms).

### What changed

- **The clock's second** (`legacy/stage1-patched-before.js`): the interval in the app (`Fr`) used to
  bump a state of the whole app every 0.5–1 s, so the day, the budget bar and Spirit's pill (which
  reads the day) redrew every second, behind an open editor too. The interval now only plays the tick
  and ends the clock; the timer bar (`er`) keeps its own second, timed just after the shown second
  changes, and nothing else redraws.
- **Long notes** (`src/activity-notes.js`): each keystroke ran the "changed elsewhere" check, which
  located the activity through `repository.snapshot()` (a copy of the whole workspace, Anki included).
  A keystroke now only updates the label. The check runs when the repository says the activity's day
  changed, and only if `repository.ref(day)` moved since the last check; `ActivityNotes.locate` reads
  that one day first and scans every day only when the activity has moved. Saving reads one day too.
- **Recovery drafts** (`src/session.js`): every keystroke in an entry form, long notes or a review
  serialized the editing session into localStorage and IndexedDB before the paint, and sanitized the
  whole HTML of an open editor. The draft is now kept in memory at once and written by `writeSoon` at
  most every 0.8 s, in idle time; blur, hide, pagehide, closing and any immediate write flush it.
  Sanitizing happens when writing (cached), not per key.
- **Spirit waits while you write** (`src/writing.js`, `src/spirit.js`): `PersonalOSWriting` knows when
  the owner is writing: a key or input in a text field, textarea or rich editor outside Spirit's own
  window and pill, until the focus leaves the field or a minute passes without typing (the owner's
  choice, 2026-12-02). Meanwhile no Spirit job starts (`Agenda.pump`, the tick, the brief, the to-do
  scan, the companions' check) and the pill does not redraw for Spirit's own changes; each waits with
  `PersonalOSWriting.hold(fn)` and runs once, in idle time, when writing ends. A job already under way
  finishes (also the owner's choice), and a job starting or ending still redraws the pill.
- **The halo** (`src/spirit.css`): the working halo animated `box-shadow`, which repaints the page every
  frame while Spirit works. It is now a ring of its own that only scales and fades (drawn by the
  compositor), and it holds still while the owner writes.

Test: `tests/writing-quiet-browser.cjs`.

## Still on the list

- The Anki collection is one record set (`anki-v1`, ~1.5 MB): a save of one card re-encodes its
  3,000 records (~150 ms laptop). It is off the typing path (Anki batches writes 120 ms after an
  answer), so it waits.
- The single 1.6 MB HTML file parses every workspace at start; lazy-loading Spirit, Anki,
  Companions and Review would cut startup and memory on the phone.
- `tests/editor-typing-latency.cjs` measures an entry's note and long notes with the clock running;
  `tests/typing-latency.cjs` measures the main fields and idle jank; run it with `ANKI_COLPKG`
  set to a real export for the fuller picture. `tests/sync-latency.cjs` measures a save with cloud
  sync attached, at laptop speed and with the CPU 4x slower.
- What remains of a save at phone speed (about 100 ms in the click, three tasks under 90 ms in the
  pass) is the schedule's own redraw, the two full validations in `validateTransition`, and the
  IndexedDB transaction. Moving the sync engine and IndexedDB into a Worker would take the pass off
  the main thread entirely; validating only the changed keys would trim the click.
