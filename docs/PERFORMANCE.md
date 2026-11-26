# Typing latency and the cost of a save (v0.9.98, v0.9.100)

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

## Still on the list

- The Anki collection is one record set (`anki-v1`, ~1.5 MB): a save of one card re-encodes its
  3,000 records (~150 ms laptop). It is off the typing path (Anki batches writes 120 ms after an
  answer), so it waits.
- The single 1.6 MB HTML file parses every workspace at start; lazy-loading Spirit, Anki,
  Companions and Review would cut startup and memory on the phone.
- `tests/typing-latency.cjs` measures the main fields and idle jank; run it with `ANKI_COLPKG`
  set to a real export for the fuller picture. `tests/sync-latency.cjs` measures a save with cloud
  sync attached, at laptop speed and with the CPU 4x slower.
- What remains of a save at phone speed (about 100 ms in the click, three tasks under 90 ms in the
  pass) is the schedule's own redraw, the two full validations in `validateTransition`, and the
  IndexedDB transaction. Moving the sync engine and IndexedDB into a Worker would take the pass off
  the main thread entirely; validating only the changed keys would trim the click.
