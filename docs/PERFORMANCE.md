# Typing latency and the cost of a save (v0.9.98)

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

## Still on the list

- The Anki collection is one record set (`anki-v1`, ~1.5 MB): a save of one card re-encodes its
  3,000 records (~150 ms laptop). It is off the typing path (Anki batches writes 120 ms after an
  answer), so it waits.
- The single 1.6 MB HTML file parses every workspace at start; lazy-loading Spirit, Anki,
  Companions and Review would cut startup and memory on the phone.
- `tests/typing-latency.cjs` measures the main fields and idle jank; run it with `ANKI_COLPKG`
  set to a real export for the fuller picture.
