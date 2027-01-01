# Personal OS Architecture

**Owner:** Juste Mehou
**Revision:** 6.88, December 7, 2026 (the seam beside locked and pinned entries, v0.9.136)
**Starting point:** Personal OS v0.9.19, backend migrations through 024
**Purpose:** the target design of the whole system, why it is shaped this way, and every remaining step from v0.9.19 to an app that meets its principles.

Revision 5.0 described what had been built. This revision describes what the system should become and how to get there without ever stopping daily use. Where 6.0 and 5.0 disagree, 6.0 is the intended direction; 5.0 remains in version history as the record of the v0.9.19 implementation.

**Status words used throughout.** *Exists* means supplied code with local checks. *Partial* means some of it exists. *Planned* means designed here, not built. Nothing here claims that something is installed or working in the live project unless the owner has confirmed it.

---

## 1. What the system is

Personal OS is three products sharing one body:

1. **A personal record of life**: time, activities, goals, notes, reflections, money and places, kept by the owner and owned by the owner.
2. **A runtime for companions**: AI workers (Legal first, Content next) that live the same kind of structured life (goals, a taxonomy, dated activities, reflections, work products), do bounded work, and propose changes.
3. **A daily tool**: the place the owner opens every morning, which must be calm, fast, consistent and trustworthy.

Each needs a different discipline, and this architecture borrows from the people who did each best:

| Concern | Lens | What we take |
|---|---|---|
| Owning data | Martin Kleppmann and Ink & Switch ("local-first software") | Every device holds the data, works offline, and sync is a background detail |
| Data over time | Rich Hickey (Clojure, Datomic) | Records accumulate facts instead of being overwritten; one representation per concept |
| Agent work | Maxim Fateev and Samar Abbas (Temporal) | Durable execution: work as recorded steps that can pause, resume and retry without doing anything twice |
| Consistency | Karri Saarinen (Linear) | One design system, one way to do each thing, speed as a feature |
| Calm | Werner Jainek (Things 3) | Nothing on screen that is not about your day; machinery stays out of sight |

## 2. Principles

The eight principles of revision 5.0 remain. Seven more make them enforceable.

**Kept from 5.0**

1. **One representation per concept.** Goals replace "matters." Taxonomy activities and their dated entries replace separate task systems. Different wording does not justify another entity.
2. **Taxonomy supplies the activity name.** Every activity references an existing category. Assignment details belong in notes. A dated occurrence keeps its identity and history.
3. **Continuity belongs to the OS.** Goals, notes, questions, reflections, results and outputs persist across model calls and providers.
4. **Iteration produces useful work.** First pass, critique, revision, judgment against a completion criterion.
5. **Owner changes matter.** Manual edits, rationale, protected constraints and previous versions are preserved. Stale AI results become candidates, never overwrites.
6. **Evidence and completion must be honest.** A filename is not a read document, a planned hour is not an hour of work, a successful model call is not a completed goal. An inference may be offered, but only labelled as one, with what it is inferred from; it is never presented as something recorded (v0.9.74).
7. **Reusable foundations, independent companions.** Domains share contracts and differ in goals, taxonomy children and authorized sources.
8. **Authority is explicit.** Nothing (a taxonomy link, a model instruction) authorizes access to unrelated records, outward messages, publication, submissions, payments or device control.

**Added in 6.0**

9. **Local first.** Every device holds a full copy of the owner's and all companions' records. The app opens, reads and edits offline. The server is for sync, execution and file bytes, not for being able to see your own life.
10. **Facts, not overwrites.** Changes are recorded as events or new versions. Current state is derived. History is never reconstructed after the fact.
11. **One path for change.** Anything that is not a direct owner edit (an AI result, a Spirit suggestion, a plan, a taxonomy change, a sync conflict) arrives as a **proposal**, governed by an explicit delegation policy.
12. **Work is durable.** Every side effect (model call, file write, notification) is a recorded step with a retry identity. Nothing paid or outward happens twice; an uncertain outcome is a visible state, not a guess.
13. **One interface language.** One set of design tokens and components, one vocabulary that names intentions rather than machinery, undo instead of interruption.
14. **Everything lands in the taxonomy.** Every lasting piece of information hangs from the owner's existing structure: an activity and its dated entries, a goal, or a review period. Nothing important lives in a side channel (a chat, a log, a tool's own memory) that the owner does not normally look at. Side channels are scratchpads; what is worth keeping is saved into the structure, with a link back to where it came from.
15. **Spirit is the owner's delegate.** Spirit may act on the owner's behalf (bring in calendar commitments, gather what a companion needs, propose handoffs, draft answers to companions' questions) but always labeled as Spirit, never disguised as the owner, never with more authority than the owner granted, and never outward. It turns facts only the owner knows into questions instead of guessing them.

## 3. Where v0.9.19 stands

| Area | State in v0.9.19 | Gap against the principles |
|---|---|---|
| Personal data | IndexedDB records, operation sync to Supabase with cursor, conflicts store, local drafts and backups (exists) | Good foundation; becomes the substrate for everything (section 5) |
| Companion data | One JSON document per companion with a single revision, saved whole about every 900 ms; server-authoritative; localStorage draft (exists) | Violates 9 (needs network to open) and coarsens conflicts: any concurrent change turns the whole document into a candidate |
| Spirit | Local module; settings, conversation, dismissals and ledger in localStorage; local-server or browser model (exists) | Memory not synced, not in backups; Send writes legacy task/memory records |
| AI execution | Server worker, cron dispatch, leases, budget reservations, provider profiles, run history (exists) | No step-level record of side effects; uncertain charges are not a first-class state; no pause/resume |
| Proposals | Tomorrow drafts, weekly review proposals, version proposals, text taxonomy suggestions (partial, each separate) | Violates 1 and 11: several mechanisms for one concept |
| File reading | UTF-8 TXT/MD/CSV/JSON; 256 KB source, 12,000 characters per excerpt (exists) | **Owner test: the file loaded but was truncated.** A cap was hit and the rest of the document was unavailable to the model. Violates 6 when a truncated read is used as if complete |
| Interface | 88 distinct hex colors, 18 font sizes (most common 11 px, some below 9 px), 30 border radii, 14 z-index levels, about 1,140 inline style objects, five CSS families, 26 blocking confirm dialogs, 12 polling timers | Violates 13; small type hurts phone use |
| Code | Compiled Stage 1 bundle plus readable modules plus guarded patches; build.py emits one HTML file | Domain logic duplicated between browser and worker; patching a compiled bundle is fragile |
| Source of truth | Until November 9, GitHub `main` held only v0.9.7 and migrations 012 to 016; the original Stage 1 reference file and most patch scripts had never been committed. The v0.9.19 source has now been reconstructed from the released file (branch `release/v0.9.19-source`): readable modules in `src/`, the patched Stage 1 bundle frozen in `legacy/`, migrations 017 to 024 added; `build.py --check` rebuilds the release byte-identically | Still missing from the repository: migrations 001 to 011, the companion-notify function source, and the backend test harness |
| Hosting | Cloudflare Pages project `personal-os-8a1.pages.dev`, custom domain **os.jmsquared.work** (CNAME at Porkbun), publishing only the `public/` folder, which holds a "Coming soon" placeholder (merged in pull request #22). Netlify paused (credits); its last deployment may still serve an old build containing personal defaults | The real app is not yet deployed anywhere current; the old Netlify address must be checked and taken down (step 0.4) |

## 4. The system in one view

```
 Devices (laptop, phone)                         Server (Supabase)                     Elsewhere
 ┌──────────────────────────────┐               ┌──────────────────────────────┐     ┌─────────────────────┐
 │ Web app (installable PWA)    │   sync ops    │ Postgres: records, ops log,  │     │ Static host         │
 │  UI (design system)          │◀────────────▶│  proposals, runs, run steps  │     │ (Cloudflare Pages)  │
 │  Kernel (shared logic)       │               │ Auth + row-level security    │     │ serves the app only │
 │  Local replica (IndexedDB)   │   file bytes  │ Storage: private file bytes  │     └─────────────────────┘
 │  Spirit (local model, rules) │◀────────────▶│ Workers (Edge Functions):    │     ┌─────────────────────┐
 │  Notification service worker │               │  executor, extractor,        │────▶│ Model providers     │
 └──────────────┬───────────────┘               │  notifier                    │     │ GitHub output repos │
                │ optional                      └──────────────────────────────┘     │ Email / Web Push    │
         ┌──────▼──────┐                                                              └─────────────────────┘
         │ Ollama /    │  local model server on the owner's computer (or reached over Tailscale)
         │ LM Studio   │
         └─────────────┘
```

Three rules hold the picture together:

- **The kernel is the same code everywhere.** Day start, logical days, the schedule planner, taxonomy, pattern counting, schemas and validation are one module, used by the web app, Spirit and every server worker.
- **All writes are operations on records.** The owner's UI, Spirit, a sync from another device and a companion run all change data the same way, with a base revision.
- **The static host only serves files.** It never holds data or secrets, so changing host changes nothing about the data (with one browser caveat, section 13.4).

## 5. Data: one record substrate

### 5.1 The record envelope

Every piece of data is a record with the same envelope:

| Field | Meaning |
|---|---|
| `id` | Stable identifier (UUID) |
| `type` | One of the types in 5.2 |
| `scope` | `account` (the owner's personal life), `companion:<id>`, or `device:<id>` |
| `rev` | Revision of this record, incremented by the server on each accepted change |
| `body` | Type-specific content, validated by the type's schema |
| `origin` | Who caused the current revision: owner, spirit, companion run (with run id), sync merge, migration |
| `created_at`, `updated_at` | Server-assigned times |
| `deleted` | Soft-delete marker (tombstone); hard deletion is a separate retention process |

The personal store in v0.9.19 already works this way for personal records (records, base records, operation queue, conflicts). Revision 6.0 extends the same envelope to companions and Spirit instead of building anything parallel.

### 5.2 Record types

Each concept has exactly one type.

| Group | Types |
|---|---|
| Direction | `compass`, `goal` (annual, quarterly, monthly, weekly, daily; bucket, status, parent) |
| Structure | `activity` (taxonomy node: name, parent, bucket, color, archived) |
| Life | `entry` (dated occurrence of an activity: requested time, duration, lock, goal links, brief note), `entry_event` (section 5.3), `note` (long writing attached to an entry), `reflection`, `metric_def`, `metric_obs`, `expense` (nested in entry), `place`, `stay`, `visit`, `recurrence_rule`, `anchor_rule`, `focus_item`, `review` |
| Inquiry | `question` (owner-only or investigable, proposed answer, validation state, blocking scope) |
| Work | `work_product`, `version` (immutable text or file version with predecessor and critique links) |
| Sources | `file` (metadata, checksum, storage path), `extraction` (text produced from a file by a named extractor), `chunk` (a span of an extraction with provenance), `excerpt_grant` (owner approval for a chunk set to enter a context) |
| Change | `proposal`, `policy` (delegation rules), `grant` (what a companion may read) |
| Execution | `run`, `run_step`, `reservation` |
| Communication | `notification` |
| Spirit | `spirit_pattern_state` (dismissals, mutes, ledger), `spirit_setting`, `spirit_message` (device scope by default) |
| Calendars | `calendar_source` (name, private iCal address, default activity, lock default), `calendar_event` (normalized event with its calendar ID, recurrence ID, last seen) |
| Settings | `setting` (account or device scope) |

Legacy companion records (matters, tasks, memories) stay readable as `legacy_*` types until reviewed into the types above (section 16, step 2.6).

**Visible origin.** Entries not created by the owner's own hand carry their origin twice: structurally (`origin` in the envelope, which the app relies on) and visibly, as a short prefix on the brief note so it is obvious in every view and export: `[Calendar · <calendar name>]` for calendar copies, `[Spirit · usual]` for pattern preloads, `[Spirit · for <companion>]` for the personal side of an approved handoff, `[From <companion>]` for results returned by a companion. The owner can edit or remove the prefix; the structural origin remains.

### 5.3 Time as facts

An entry has four kinds of time, and they are never mixed:

| Kind | Where it lives |
|---|---|
| Planned window | `entry.body.requested_start`, `duration`, `locked` |
| Lifecycle | `entry_event` records: `planned`, `started`, `paused`, `resumed`, `blocked`, `unblocked`, `completed`, `cancelled`, `skipped`, each with an actor and timestamp |
| Execution | `run_step` records: when each model or tool call started and ended |
| Waiting | Derived from `blocked` to `unblocked` events and question records |

Displayed facts ("worked 40 minutes", "blocked since Tuesday", "completed") are computed from events by kernel functions. A personal entry with no events behaves as today (its logged duration is the fact). Events are append-only; a correction is a new event that supersedes an earlier one, keeping both.

### 5.4 The companion's life

A companion's life uses the same record types as the owner's, in its own scope.

**Four required taxonomy roots**

| Exact root | Meaning | Daily requirement |
|---|---|---|
| Work | Advance entrusted responsibilities and goals | At least one meaningful completed activity |
| Relationships / Others | Understand relevant people, organizations, communities and their work | At least one meaningful completed activity |
| Self | Learn, reflect and improve the companion's methods and understanding | At least one meaningful completed activity |
| Overhead & transitions & Mess | Preparation, maintenance, waiting and interruptions | Record when needed |

- The daily requirement is a target, never permission to invent work or mark unperformed activity complete. Failures, blockers, pauses, unavailable sources and budget limits explain gaps. Multiple runs do not create multiple activities; cross-links do not double-count time.
- Children grow from actual work: reuse a fitting node, and when concrete work does not fit, propose the smallest useful distinction (a `taxonomy` proposal that names the triggering work, the closest category and why it was inadequate). New categories and reclassification of history always require the owner.
- Researching an organization under Relationships is not proof of a relationship or authorization to contact it. Human categories such as sleep are not copied to simulate AI needs.

**Goals and periods**

- Each companion owns its goals, even when they start as copies of personal goals; a copy keeps its source id and revision (phase 9).
- Compass and annual direction are owner-controlled; AI may only propose there.
- A new period contains unfinished work still worth doing plus appropriate new work, minus completed, superseded or dropped work. The previous period's intention and reflection are preserved; its backlog is not mechanically duplicated.
- Review windows run "since the previous reflection," so Saturday, Sunday, Monday and missed weeks all work; they are derived from reflection records, not assumed calendar boundaries.
- A companion's configured day start defines its logical day (05:00 means earlier clock times belong to the previous day). Work hours are a scheduling window, not the definition of the day and not a requirement to fill every minute.

### 5.5 Derived views

Calendars, analytics, activity history, review statistics, "since the previous reflection" windows, Spirit patterns and bucket coverage are **derived** from records and events by kernel functions. They are recomputed, never stored as a second truth. When a view is cached for speed it is marked as a cache and can be rebuilt.

## 6. Sync and conflicts

### 6.1 How a change travels

1. A change is applied to the local replica immediately and queued as an operation: `{record id, base rev, patch, origin, op id}`.
2. The sync coordinator sends queued operations when online. The server applies an operation only if `base rev` matches the current revision, then assigns a new `rev` and a sequence number.
3. Devices pull operations after their last sequence number (cursor) and apply them.
4. Server workers write through the same operation API. A companion run is just another origin.

The `op id` makes sending idempotent: a retried operation is recognized and not applied twice.

### 6.2 When two changes collide

- **Different fields of the same record** are merged automatically (field-level merge), and the merge is recorded with origin `sync merge`.
- **The same field** changed by the owner on two devices: last writer wins only for simple settings; for content fields the losing value becomes a `proposal` of kind `conflict`, shown in Needs you.
- **An AI result based on an old revision** never overwrites. It becomes a proposal against the current revision (principle 5).
- **Long text** (notes, reflections) is saved as a whole value per revision. Simultaneous editing of the same note on two devices produces a conflict proposal with both texts. Character-level merging (a CRDT such as Automerge or Yjs) is deferred until real use shows it is needed.

### 6.3 Every device holds everything

All account and companion scopes replicate to every signed-in device. File bytes do not: they download on demand and are cached with a size limit. Device scope records stay on their device and are included in that device's backup.

## 7. Proposals and delegation

### 7.1 One proposal type

| Field | Meaning |
|---|---|
| `kind` | `create`, `update`, `delete`, `plan` (a set of entries), `version`, `taxonomy`, `goal`, `conflict`, `calendar` (entries from calendar events), `handoff` (work given to a companion), `answer` (a drafted answer to a companion's question) |
| `targets` | Records affected, each with the base revision it assumes |
| `changes` | The exact patches or new records |
| `rationale` | Why, in plain words, with evidence references |
| `provenance` | Origin (Spirit, run id, sync), model and context manifest |
| `state` | `open`, `accepted`, `edited and accepted`, `rejected`, `superseded`, `expired`, `applied automatically` |
| `review` | Who decided, when, and any edits |

Tomorrow drafts, weekly reviews, work product versions, taxonomy and goal suggestions, Spirit preloads and graduations, calendar copies, conflicts and handoffs to companions are all proposals. One review screen handles them all; per-kind renderers show the change in the clearest way (a day preview for plans, a diff for text).

### 7.2 Delegation policy

A `policy` record decides, per actor and proposal kind and scope, one of:

- **Ask** (wait for the owner),
- **Apply and tell** (apply now, show in Needs you with Undo),
- **Apply silently** (apply, keep in history).

Defaults:

| Proposal | Default |
|---|---|
| Compass, annual goals, new taxonomy categories, reclassifying history | Ask (cannot be changed to automatic) |
| Weekly and monthly goals | Ask |
| Spirit preloads into free time | Apply and tell |
| Calendar events copied into the schedule (up to one week ahead) | Apply and tell |
| Handoffs from Spirit to a companion | Ask (decided by the owner) |
| Spirit's drafted answers to companions' questions | Ask; the owner edits, approves and allows sharing (decided by the owner) |
| Companion routine plans within an approved weekly plan | Apply and tell |
| Work product versions | Ask; readiness is always the owner's decision |
| Anything outward (messages, publication, submissions, payments) | Not available in this architecture |

Applying a proposal is itself a recorded operation, so Undo means "apply the inverse and mark the proposal reverted."

### 7.3 Needs you

One inbox, ordered by urgency: blocking questions, open proposals, conflicts, failed or uncertain runs, notification-worthy events. Each item links to the exact record. Opening an item acknowledges it; only an explicit action approves it.

## 8. Execution: durable runs

### 8.1 Runs and steps

A **run** is one piece of companion work (an entry run, a daily plan, a weekly review, an extraction). It is a sequence of numbered **steps**:

| Step field | Meaning |
|---|---|
| `run_id`, `seq` | Position in the run |
| `kind` | `assemble_context`, `model_call`, `tool_call`, `write_records`, `upload`, `notify`, `wait` |
| `idempotency_key` | Derived from run id and seq; sent to providers that support it and used to detect replays |
| `state` | `pending`, `running`, `succeeded`, `failed`, `unknown`, `skipped` |
| `input_ref`, `output_ref` | Stored inputs and outputs (or their hashes for large ones) |
| `cost` | Reserved and actual usage |
| `started_at`, `ended_at` | Execution time (one of the four kinds of time) |

Rules:

- A step is recorded as `running` **before** its side effect and resolved **after**. If the worker dies in between, the step is `unknown`.
- An `unknown` model call is never silently retried. Reconciliation checks the provider (where possible) or asks the owner in Needs you: retry, treat as failed, or accept the charge.
- Completed steps are never replayed on resume. Resume starts at the first unresolved step.
- Reservations are made per step and released only when the step outcome is known.

### 8.2 Triggers

Runs start from: a schedule (cron), an owner action, or an **event** (an answered question, an accepted proposal, a completed run, an owner edit to a linked record). Event triggers are what make planning respond to reality (section 8.4).

### 8.3 Pause, resume and preemption

A run checks for signals between steps. A competing **locked** commitment that needs the same execution capacity sends `pause`; the run finishes its current step (an in-flight provider request is not assumed to be cancellable), records a checkpoint, and yields. The locked work runs. The paused run resumes from its checkpoint after rechecking permissions, owner edits, dependencies and budget.

### 8.4 Event-driven planning

After a triggering event, the planner (a kernel function, deterministic, no model needed for the arithmetic) recomputes the affected day:

- Useful work that overruns its estimate extends in bounded steps; later **unlocked** activities move with a recorded reason; locked commitments do not move.
- Blocked entries yield their window to independent work.
- Changes beyond the current policy become proposals.

These companion rules are deliberately different from the personal schedule, where unlocked entries shorten to fit before the next locked entry. Both rules live in the kernel side by side so the difference is explicit.

### 8.5 Questions while working

Questions block only their linked entry or goal subtree. Independent work continues. Only after useful independent work for the day is exhausted may a clearly labeled provisional answer support reversible internal work. Owner-only facts are never guessed.

## 9. Context, authority and memory

### 9.1 The context builder

Every model call (cloud or Spirit) gets its input from one function, the context builder, which:

1. Reads the companion's **grants** (which scopes, record types, personal buckets or specific writings it may read).
2. Selects records by relevance: the entry, linked goals, open questions, recent reflections, prior entries of the same activity, the current work product version and its critique, and approved excerpt grants.
3. Fits them to the model's budget, preferring summaries of older material over silent omission.
4. Produces a **manifest**: every record and chunk included, everything relevant that was left out and why ("over budget", "not granted").

The manifest is saved with the run step. The interface shows it as "What it saw." Principle 6 then becomes checkable: no output can claim to have reviewed what its manifest omits.

### 9.2 Memory is the record

There is no separate memory store. Continuity comes from records plus retrieval. Fine-tuning is not part of this design. Connecting a provider does not import any outside conversation history.

## 10. Sources: reading, retrieval and artifacts

### 10.1 Reading without truncation

The v0.9.19 failure (a file loaded but truncated) comes from treating a document as one excerpt with a fixed character cap. The replacement:

1. **Upload**: bytes go to private storage with a checksum (exists; currently 6 MiB per file and 500 files per companion, to be raised once chunked reading exists). A GitHub commit permalink can stand in for an upload; its bytes stay in GitHub under GitHub's permissions.
2. **Extract**: an extractor (in the browser for text formats; in a server worker for heavier formats) produces an `extraction`: the full text plus structure (pages, headings, table cells) and a list of anything it could not read.
3. **Chunk**: the extraction is split into `chunk` records of bounded size, each with provenance (file checksum, page, character offsets, heading path).
4. **Index**: chunks are searchable by full text (Postgres full-text search) first; semantic search (embeddings, pgvector) later, only if full text proves insufficient.
5. **Use**: a model reads a document in one of two ways, both recorded in the manifest:
   - **Retrieval**: the chunks relevant to the question.
   - **Full pass**: every chunk in order, in as many calls as needed, with notes carried between calls, then a final synthesis. This is how a long document is read completely instead of being cut off.
6. **Show**: the reader shows the whole extraction with page navigation, highlights which chunks a model used, and states plainly when anything was not read.

Owner-edited excerpts remain possible but are labeled as edited selections, distinct from verbatim chunks.

### 10.2 Formats, in order

| Order | Formats | Where extracted |
|---|---|---|
| 1 | TXT, MD, CSV, JSON of any size (no more 12,000-character ceiling) | Browser |
| 2 | PDF with a text layer | Browser (PDF.js) or worker |
| 3 | Word, PowerPoint, Excel (as text and tables; spreadsheet formulas are not evaluated) | Worker |
| 4 | Scanned PDFs and images (OCR) | Worker, or a vision-capable model with page images, labeled as interpretation |

Each extractor declares its name and version in the extraction record, so a re-extraction with a better tool is a new extraction, not a silent replacement.

### 10.3 Producing artifacts

A model returning text is not a file. Generated deliverables (documents, workbooks, images) are produced by bounded **tools** inside a run:

1. A tool step creates the bytes in a sandbox and validates them (opens, parses, checks size and type).
2. An upload step stores them privately with a checksum.
3. A write step commits a `version` record linking the file, the producing run, the model and tool identities, and the inputs.
4. Optional publication to the companion's private GitHub output repository is a separate step with its own idempotency key (staged: upload, then commit, then record the commit).

Generated files never execute inside the OS page. Repository credentials live only in server secrets, scoped to that companion's repository.

## 11. Spirit

Spirit is the owner's local intelligence: it runs on the device, uses the kernel for patterns, and talks to a local model (Ollama or LM Studio on the owner's computer, reachable from the phone over Tailscale) or a small in-browser model (WebLLM). It works without any model for patterns, preloading and the manual.

Changes in 6.0:

| Part | 6.0 design |
|---|---|
| Pattern engine | Moves into the kernel (pure functions with tests). Companions can use the same "what usually happens" analysis for their own planning |
| Preloads and graduations | Become proposals with the "apply and tell" policy, so they appear in Needs you with Undo and share history with everything else |
| Learned state (dismissals, mutes, ledger) | `spirit_pattern_state` records in account scope: synced across devices, included in backups. This also removes the cross-device double-preload problem |
| Settings | `spirit_setting` records: model choices in device scope (each device has its own runtime), thresholds in account scope |
| Conversation | **Decided:** stays on the device (device scope, in that device's backup), never synced by default. It is a scratchpad (principle 14). A per-conversation "sync this one" switch may be added later if needed |
| Standing instructions | **Decided:** the notes on *Relationships › With Spirit* are Spirit's standing instructions (tone, what to always check, what never to share with which companion), so Spirit's long-term guidance also lives in the taxonomy |
| Save to… | Any Spirit answer can be saved, with the question that produced it, as: a **note on an entry**, a **reflection** on a goal or period, a **question** on an entry or goal, or a **new entry** under a chosen activity. Spirit pre-selects the target from the records it read to answer; the owner confirms or changes it and can edit the text first. The saved record carries provenance ("from a Spirit conversation, date and time") and stands on its own if the conversation is later deleted |
| Conversation time | **Decided:** time spent with Spirit is logged as an entry with at least its date and start time, under **Relationships › With Spirit**, a category the owner creates, with its own notes. A conversation starts an entry at the first message and closes it after a period of inactivity; it follows the normal entry rules (editable, deletable, counts in Analytics) |
| Send to companion | Replaced by **handoffs** (section 11.2): Spirit prepares, the owner approves |
| Reading files | Uses chunks and retrieval (section 10.1); the local model never sees the cloud manifest unless the owner sends it |
| Presence | A command bar available from every screen (keyboard shortcut on the laptop, a button on the phone) for asking, navigating and acting, instead of a separate tab |

### 11.0 Day rules (v0.9.25 and migration 026)

Owner decisions of November 9: Spirit plans **only from rules**; patterns become *suggested* rules the owner accepts, edits, rejects or discusses. Proposals reach **7 days** ahead. Rejecting is one tap with an optional reason. There is no Today section: Spirit's tab holds **Chat, Rules and Settings**, and everything about a day appears **in the Daily schedule**.

- **A rule** is the owner's sentence plus, when it can be structured, a form the owner confirms: activity, weekdays, start, duration, optional dates. The local model can fill the form from the sentence ("Fill in from my sentence"), and plain code checks its answer; anything the fields cannot capture is shown, not dropped silently. Rules that cannot be structured are kept as **judgment** rules ("keep in mind"); only a model weighs them.
- **Applying rules is plain code** (`src/kernel/rules.js`), so it works on the phone without a model. Proposals are computed, never stored: every device derives the same ones from the synced rules and the synced day. A proposal never moves or shortens anything; if its slot is taken, the day shows a *conflict* notice instead. A rule whose time has passed with nothing logged shows a *missed* notice (for the last 7 days). Three rejections of one rule in two weeks raise a "should the rule change?" notice.
- **The day strip** at the top of each day in the Daily schedule shows a count and, when opened, the proposals (✓ Add makes an ordinary planned entry; ✕ asks "Not today / Wrong time / The rule is wrong", all optional), the notices (Ignore, Edit rule, Discuss) and the day's comment (the morning brief; Ask about this).
- **Sync**: one record per rule (`spirit-v1` › `rule:<id>`, newest edit wins, deletions kept as dated tombstones) and one record per device for the owner's answers (`decisions:<device>`), so devices never overwrite each other. Migration 026 lets the server accept these names. "Forget what Spirit has learned" keeps the rules.
- **Retired**: automatic preloading (entries inserted without asking) no longer runs. Its code remains only for the sync test of v0.9.22 records and is to be removed.
- **Release 2 (v0.9.26)**: time with Spirit is logged. On each device, use of the Spirit tab (while open and touched within the last 5 minutes) and any touch of a day strip make a session; it ends 5 minutes after the last sign of use or on leaving, and becomes a *Relationships › With Spirit* entry if it lasted 2 minutes or more, merging with a session that ended less than 5 minutes before. `src/kernel/sessions.js` carves the session out of the day: an entry running through it is split (the note stays on the first part, the second records `continuedFrom`), entries overlapping one end are shortened, and nothing else moves (tested on 2,909 random days). Session entries are drawn with a dashed purple edge and "✦ with Spirit". Without a *With Spirit* category nothing is logged and Settings says so.
- **v0.9.27**: the strip is a small rounded pill (count, chevron) that stays at the top of the day while it scrolls; opening it drops a floating panel that scrolls on its own and closes on a click elsewhere or Escape. The planner's yellow "Adjusted to fit" notices were removed at the owner's request; each entry's time pill already shows its effective time.
- **v0.9.28, ↻ Recurring events become rules**: each recurring event is copied into a Spirit rule with the same repeat pattern (every N days, weeks on weekdays, months on dates or on e.g. the last Friday, quarters on days of the quarter, with start and end dates and exceptions). `recurrenceCovers` in `src/kernel/rules.js` matches the app's own recurring function on 120,000 random checks. The copy's id is derived from the event's, so devices never duplicate it. While the event still exists in ↻ Recurring, the app keeps adding its entries and the Spirit rule stays quiet (labelled as such in Rules); once the owner deletes the event there, the rule takes over from that day. Entries already in the calendar are never changed. A copy the owner deletes is not copied again. Copies of events without a start time wait for one before they propose anything.
- **v0.9.28, drag Spirit anywhere**: the day pill and the orb can be dragged to any spot; each device keeps its own places (as a share of the window, so they survive resizing, always kept fully on screen). A press that moves less than 6 pixels is a click. A placed pill stays fixed on screen and opens its panel toward the middle of the window, nudged back inside it if needed. Settings › Presence puts both back. The pill and calendar marks now also redraw as soon as Spirit has started (they could stay hidden after a reload until something else changed).
- **v0.9.28, toolbar**: the Undo/Redo bar above the day (Undo, Redo, "Sync & finish", Settings) is removed. Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) still undo and redo, Cloud sync › Sync now replaces "Sync & finish", and ⚙️ Settings sits beside ↻ Recurring. Phones have no undo control now.
- **v0.9.29, reconciling**: a planned entry is unreconciled until confirmed. Two hours after a planned entry ends, its day's pill asks "Did it happen?" (Yes confirms it as planned, No deletes it, Edit opens it); planned entries from earlier days (last 60) are gathered in one notice on today's pill that opens a review list (ticked = confirmed, unticked = deleted). In Chat, "reconcile everything from last week" acts and then reports (owner decision): with a model server through the `reconcile_entries` action, which can leave out entries that did not happen; without one, directly for common phrasings (today, yesterday, this week, last week, everything). Every batch can be undone from the chat answer or from Activity (Spirit's changes are outside the app's Ctrl+Z history, so Spirit keeps its own undo, on the device, 30 days).
- **v0.9.29, journal and Activity**: Spirit's journal records every action it takes (rules, proposals, reconciliations, sessions, recurring copies, notes) and a summary of every model call (model, purpose, lookups, time). It is a synced collection `spirit-journal-v1`, one record per day and device, kept like the owner's own entries (migration 027). Conversation words are not synced: they stay on the device where they happened for 30 days and appear only there. The Spirit tab gains **Activity** (Chat, Rules, Activity, Settings): a timeline by day with filters (everything, what Spirit did, model, conversations) and Undo buttons. The corner orb was removed at the owner's request.
- **v0.9.31, competing demands and slow models** (after rule translations failed at the 180-second limit on the owner's laptop):
  - *Rules are read first, without a model*: `src/kernel/ruleparse.js` reads days, times, durations, the activity by name and conditions ("unless…") instantly; "at 7" without am/pm is read as 07:00 (and "at 1" to "at 6" as afternoon) and flagged for checking. The model is asked only for what is missing, with a short prompt (only activities sharing a word with the sentence, at most 25), at most 250 output tokens, within 60 seconds, with a Stop button; on stop or timeout what was read is kept.
  - *One model request at a time, the owner's first*: a queue in front of the model. The owner's requests go before background work (morning brief, keep-in-mind notes); a background request still running when the owner asks is stopped, waiting ones are dropped, and new background work is postponed until a minute after the owner's last request. Every request keeps the model loaded for 30 minutes with the same context size, so it is not reloaded in between.
  - *One regular check at a time*: a check that starts while another runs is skipped. Background work runs only in the tab that holds the device's lock (the app already refuses a second tab).
  - *Now line*: the Spirit tab shows live what is running (and for how long), what is waiting, and a calendar being read, each model request with Stop.
- **Marks on days**: the Calendar shows ✦ (with a count) on days that have something to see; Upcoming shows a ✦ button beside the day that opens it in the Daily schedule with the strip already open. Upcoming lists only days with watched entries, so its marks follow the watch list.
- **"Keep in mind" rules** are weighed by the model on a device with a model server, for today and tomorrow, when the rules or the day change (not on every check). The model returns at most three short notes in JSON; they are synced in the device's decisions record, appear in the strip as notices with *Discuss* and *Dismiss*, and a dismissal syncs too.

### 11.1 Calendars, one week ahead

The owner adds external calendars (school, work, family) and sometimes forgets to look at them. Spirit keeps the schedule ahead of them.

1. **Source.** Each calendar is a `calendar_source` with its **private iCal address** (the embedded view used today cannot be read by the app; browsers forbid reading another site's framed page). The embed can remain for viewing.
2. **Fetch.** A small server job (no AI) downloads each feed on a schedule and when Spirit asks, and stores normalized `calendar_event` records. It has to run on the server because calendar providers do not allow browsers to fetch these feeds directly. The private addresses are owner-only, never sent to any model, and revocable by resetting them at the calendar provider.
3. **Copy.** When a device is open, Spirit turns events for **today through seven days ahead** into `calendar` proposals, applied with the "apply and tell" policy:
   - Each entry uses an **existing** taxonomy activity: the calendar's default activity at first, then whatever Spirit has learned from the owner's corrections (title patterns, locations). Spirit never creates categories; if nothing fits, the entry uses the calendar's default and Needs you asks for a better place.
   - Entries are **locked** by default (they are commitments; other entries flow around them). The owner can unlock any one, or set a calendar's default.
   - The brief note starts with `[Calendar · <calendar name>]` followed by the event title and location.
   - Unlike pattern preloads, calendar entries may overlap existing unlocked entries, because the commitment is real; the schedule's normal rules then shorten or flag the unlocked work, and Needs you lists any clash with another locked entry.
4. **Follow changes.** Each copied entry keeps the event's calendar ID and recurrence ID. A moved event moves its entry, a cancelled event removes it (unless the owner has edited or logged it, in which case Needs you asks), and nothing is copied twice.


**Built in v0.9.30 (migration 028, function `calendar-feed`).** Each calendar is a Spirit rule of kind "calendar" (name, private iCal address, the activity its events go under, locked or not; set up in Spirit › Rules › Calendars, which offers every calendar already in "Other calendars"). Its settings are not stored in "Other calendars" because that list's editor rebuilds each calendar from its name and display address only. Each device fetches the feeds through the owner's Supabase function `calendar-feed` (owner only, via `public.pos_calendar_owner`; https and public host names only; redirects checked; 5 MB and 15 seconds at most) at most every 30 minutes, and keeps only the coming days' events on the device. `src/kernel/ics.js` reads the feed: repeats (daily, weekly, monthly, yearly, with BYDAY including "last Friday", BYMONTHDAY, COUNT, UNTIL), excluded dates, moved and cancelled occurrences, whole-day events, UTC, named and Outlook (Windows) time zones, daylight-saving changes. Timed events of the next 7 days become proposals in the day pill ("From calendar … as …, locked, overlaps …"); accepting adds a planned entry, locked by default, with the note "[Calendar · name] title" and the event's identity, so a moved event offers *Update* and a cancelled one *Remove* (or *Keep*). Whole-day events are not proposed. The private address is stored only in the synced rule, never in the journal. **v0.9.32:** the activity is chosen per event, not per calendar: Spirit uses the activity the owner chose before for the same title in that calendar (remembered in the calendar's synced rule, numbers in titles ignored), else an activity named in the title, else the calendar's optional default; otherwise the proposal shows an activity menu and waits for a choice. When a calendar in "Other calendars" is an Outlook published web link (`…/calendar.html`), its ICS address (`…/calendar.ics`) is filled in. The open day panel has a grip, so the window can be moved while working in it. When an event's time is already taken, the proposal lists what is there and offers **Same event** (links the existing entry to the event, so later moves or cancellations are followed; nothing is added), **Replace it** (deletes what overlaps and adds the event), **Move it after** (adds the event; what overlaps starts when it ends) and **Other time…** (adds the event at a chosen time); plain Add keeps both. Moves are judged against the event's time when it was added or linked, not the entry's current place. **Comments stay true (v0.9.32):** the day's comment (morning brief) is tied to the facts it was written from (proposals, entries to confirm, notices). When they change, the comment is hidden at once and rewritten within seconds after any change to the data, not only on the 10-minute check; a model-written version is kept only if the facts are still the same when it arrives. Comments can be dismissed.
**v0.9.33 additions.**
- *Added without asking.* A schedule rule can carry the tag `auto`. On each regular check (leader tab) and when such a rule is saved, Spirit accepts that rule's proposals for the next 7 days itself, marking each `decisions.auto[date][ruleId]` (synced with the device's decisions, pruned after 7 days). A day is filled once: an entry deleted afterwards is not put back but shows as an ordinary proposal, and a proposal that would not fit without moving something stays a proposal. Meant for fixed things such as sleep.
- *Reading is not saving.* "Fill in from my sentence" only fills the form; the journal and the form say so, the Save button is highlighted, and the draft survives switching Spirit tabs. The sentence reader also takes "every night", "go to bed at 10:30pm and wake up at 6:30" (the end without am/pm is the next one after the start) and matches activity names without word endings ("sleep" finds "Sleeping").
- *What was sent to the model.* Each model call (messages, reply, time, error) is kept on the device for 30 days, at most the last 60 calls, each message cut at 6,000 characters, and attached by id to the journal line that summarises it. Activity is one list (no filters); the calls open under their line. Only the ids sync.
- *↻ Recurring retired.* Its button is gone; once an event is copied into a rule (or the copy deleted), Spirit takes it out of `recur-rules`, keeping the removed events in the journal entry's data so they can be restored. Entries it already placed stay.
- *Interface.* The ⚙️ panel, the ↻ Recurring button and the Other calendars bar are gone from the schedule toolbar; the top bar has one Settings button (day start, Cloud sync, Data & migration, sound test). Spirit's Rules tab folds: day rules, calendars and suggestions are sections, and each rule opens to show its details and buttons.

**v0.9.34 additions.**
- *A rule's time is taken.* The conflict notice lists what is there and offers the same choices as calendar events:
  - **Already there:** the entry is tagged `spiritRule`, and a linked entry satisfies the rule wherever it sits in the day (kernel `evaluateDay`).
  - **Replace it**, **Move it after**, **Other time…**, **Not today**.
  - **Edit rule** stays as a quiet last option.

  Calendar events and rules share one placement routine, `placeEntry`.
- *The pill stays.* It shows "all clear" when nothing is left, instead of disappearing under the hand after the last item is handled.

**v0.9.35: first version of 4.8 (answers to companions' questions).** Built ahead of 4.4 and 4.5, so for now the owner's review of each send is the only safeguard on what is shared.
- *Reading.* When signed in, the leader tab reads each companion's plan (`plan_get`, read only) on the regular check and when Questions opens. Open and proposed questions are listed, blocking first, and counted in today's pill.
- *Evidence.* Passages come from:
  - the owner's entry notes, goals, reflections and activity notes;
  - other companions' answers, goals, entries and work product versions ("material the companion does not have");
  - this companion's earlier validated answers.

  Ranking is by matched question words weighted by rarity, with at least two distinct words. Each passage is labelled, and personal passages are marked "not visible to <companion>".
- *Draft.* The local model gets only the numbered passages and must cite them, or reply NOT FOUND. With no passages there is no model call and no draft. Drafts stay on the device for 30 days.
- *Send.* Only on Share:
  - fresh `plan_get`, then only that question is changed, then `plan_save` with the expected revision (retried once after a conflict);
  - refused if the question changed meanwhile;
  - `status: validated`, `answer`, and `basis` recording "validated by the owner", what Spirit drafted from, and, only with *Share answer and sources*, the cited excerpts;
  - journal entry with Undo, which restores the question if the companion has not changed it since.

  Other options: Not now (hidden for 20 hours) and Decline.
- *Still to do from the plan.* Share grants (4.5), the manifest and context builder (4.4), an in-app restore of earlier plan versions, companions in the backup, and reading companions' files (phase 5).

**v0.9.36: Spirit as the owner's way into the companions.** The owner rarely opens a companion, so Spirit brings what they need.
- *Companions tab* (was Questions) gathers:
  - **To review:** a drafted plan for tomorrow or later, or a weekly review and priorities. A drafted plan counts as reviewed once an activity or reflection carries its run id. AI versions proposed for entries in a critique or revision stage are also listed. **Review** opens the companion and its review dialog, and **Not now** hides an item for 20 hours.
  - **Questions:** shown in full, with the title, the body, and what the companion knows so far (its basis). The basis is also used to find evidence.
- *Background drafting.* On the regular check, a minute after the owner last used Spirit and only with the model server, waiting questions without a recent draft are drafted at background priority. Nothing is sent.
- *The companion workspace*, simplified like the daily schedule:
  - **Header:** the name (a picker when there are several) and one menu holding taxonomy, the planning drafts, Refresh AI results, Instructions, Work routine, Notifications, Work history, Change history and New companion.
  - **Views:** Today, Upcoming, Calendar and Goals, plus a Questions link into Spirit.
  - **Rows:** ordered by time from the day start. Each opens to its activity, date, start, minutes, locked, status, goal, note, result, files and links, and More (duplicate, delete).
  - **One AI button:** the work product's next step (start it, critique the current version, revise from its critique), then "Review the AI's critique or revision".
  - **Removed from the screen:** the backend line (shown only on problems), the Stage notice, Refresh companions, the legacy records, Run AI on this entry, Activity history, Move up and down, the long-notes editor and Link GitHub version (Read with AI stays inside Files & links, since it is how a file reaches the companion's AI). The data stays on the server.

**v0.9.37: notes to be continued.** The text lives in one place: the original entry.
- *Finding notes.* Spirit looks at the last 120 days of entries whose quick note or longer notes contain `[to be continued]`, `[tbc]` or `to be continued…`.
- *Adding a slot.* Each such note without a planned slot gets one, added directly and tagged:
  - placed in the first free gap of at least 15 minutes in the next 7 days, at most two new slots a day;
  - only between the writing hours (Settings › Notes to be continued, default 08:00 to 22:00), with the slot length from the same settings (default 15 minutes);
  - logged under the same activity as the note, or under one chosen in Settings;
  - the entry carries `spiritAdded: true` and `continues: {id, date}`. Rows with `spiritAdded` (and rule entries added without asking) show "✦ added by Spirit".
- *Moving the text.* Once a slot is confirmed (no longer planned), what was written in its note or longer notes is moved into the original:
  - it replaces the marker, under "(continued <date>)", in the longer notes, or in the quick note when the marker is there and there are no longer notes;
  - the slot keeps "Continued the note on <activity> from <date>.";
  - Undo restores both entries and marks the slot `kept`, so the move is not repeated.
- *Finishing directly.* An empty planned slot is removed once the original no longer has the marker.
- *In Chat.* "Add 2 of my writing between 7pm and 9pm, 20 minutes each" (or "tomorrow") places slots in that window for the oldest notes waiting, without the model.
- *Companions' needs* now show in the pill on today and the days either side, including how many answers are drafted and waiting for review.

**v0.9.38: documents and links with an answer.**
- *Documents.* Uploaded on Share, before the plan is written, to the companion's private files (`files_register` and the private bucket, verified by size and SHA-256) on the first entry the question is linked to. A question with no linked entry refuses documents and offers links instead.
- *Reading.* TXT, Markdown, CSV and JSON files of up to 12,000 characters also go into that entry's `aiSources` (whole file, provenance noted), within the existing limit of four sources and 16,000 characters, oldest dropped first. That is how the companion's AI reads them on its next run. Other files are kept and marked "not readable by the AI yet" until PDF and spreadsheet extraction (phase 5).
- *Links.* Given in the answer text. The companion can open them once web lookup exists.
- *Recording.* The answer lists the documents and links, and the journal line counts them.

**v0.9.39: web lookup for companions** (from phase 7, brought forward).
- *Switching it on.* Web lookup belongs to a provider profile, so any provider can join through an adapter. A profile turns it on with `webSearch: {"maxCalls": 1-5}`, or the secret `COMPANION_WEB_SEARCH_MAX_CALLS` does it for every profile whose provider supports it and that does not set its own (worker `web-lookup-2`). Each provider adds its own tool and reports what was read through an adapter in `webAdapters`.
- *Providers.* Only OpenAI has an adapter now: the Responses API `web_search` tool, `max_tool_calls`, and `include: web_search_call.action.sources`, with the structured reply kept. A profile asking for web lookup on a provider without an adapter is refused when the worker starts (`WEB_SEARCH_UNSUPPORTED_FOR_PROVIDER`). Claude, needing a search step before the structured reply, and local models, needing a search service, come later.
- *Scope.* Entry work only: activity runs, including work-product critiques and revisions. Planning drafts never search.
- *Safety.* The model is told that web pages are information and never instructions, and that private details from the input must not go into search queries.
- *Sources.* Written by the worker, not the model, under the run's summary: "Read on the web (date, n searches)", cited ones first, at most 12, always within the output limits. Usage records `web_search_calls` and `web_sources`.
- *Cost.* Each search is charged at 1 cent. The run's reservation and input-token bound grow by `maxCalls × (1 cent + 25,000 input tokens)`, so daily and monthly limits still hold. More searches than allowed fails the run.
- *Visibility.* The work routine's provider list shows "web lookup" on profiles that have it.

**v0.9.40: idle companions.** Companions are meant to work around the clock, nights included.
- *Detection.* On each check of the companions (the regular check, or opening Companions), Spirit finds a companion idle when nothing of its is queued or generating, no planned entry's window is open now (in the companion's own time zone and day start), and its last run ended at least `companionIdleMinutes` ago (Spirit › Settings › Idle companions, 5 to 720 minutes, default 15; v0.9.43).
- *Reasons,* read from the plan and work status, first match wins:
  1. a finished run not yet saved;
  2. the worker has not checked in for 10 minutes;
  3. the companion is paused;
  4. its work routine is off;
  5. today's spending limit is reached;
  6. planned entries later this week. The first *ready* one is offered: not blocked by a question, not locked, and its note does not name a condition or a date. Locked or conditional entries are offered, with their note quoted, only when nothing else is ready;
  7. everything is blocked by questions;
  8. nothing planned for 7 days, so it offers to have it draft its plan.
- *Acting.* Spirit always asks first:
  - **Start it now** loads the plan, moves the entry's date and start to now (rounded up to five minutes), saves with the version check, then requests the run (`work_run` with the new revision). The plan therefore shows what was done when, and the journal records the move from the original time.
  - **Not now** hides that companion's idle notice for 2 hours.
- *Visibility.* Idle companions are counted in the pill (today ±1) and listed first in Spirit › Companions.

**v0.9.41: no clock running.**
- *The check.* Every minute Spirit reads the schedule's timer (`timer-live`). A clock counts as running when it is running and its end is still ahead. Without one for `clockIdleMinutes` (Spirit › Settings, default 15, 0 turns it off), today's pill asks: "No clock has been running for N min (since T). Is that on purpose?" The time is measured from the last moment a clock was seen running, a finished timer's end, or when the app was opened.
- *Answers.*
  - **Run current entry** (v0.9.49; first called Start the clock) times the entry scheduled now until its end. When nothing is scheduled at that moment, **Run next entry now** times today's next entry from now, for its length. It writes `timer-live` and `timer-signal` the way the schedule's own play button does.
  - **Yes, on purpose** is remembered for that stretch, until a clock runs again.
  - Both are written to the journal.

**v0.9.102: the clock starts by itself.** The timer bar has a ⏳▶ switch (per device, `timer-auto`). With it on, saving an entry on today that is happening now, or starts within 10 minutes (its scheduled start to its end, as the ⏳ on the entry does), starts the clock for it; saving such an entry again moves the clock to it; a plan for later today, a past entry, another day, or a gap filler inserted before the saved entry leaves the clock alone.

**v0.9.42: each companion's sign.** Spirit's check of the companions also gives each one a state, shown as a small sign in the Companions menu and in the companion's own header. Hovering it shows the reason. The states are:
- **Working:** a run is queued or generating, with the entry or draft named;
- **Active:** worked in the last 15 minutes, or an entry's window is open;
- **Idle:** for the reasons above, including when the idle notice was put off with "Not now";
- **Waiting on you:** everything is blocked by questions, or a finished run is unsaved;
- **Limit reached**, **Paused** (also when the routine is off), **Offline** (worker not checking in);
- **Unknown:** the work status could not be read.

Opening the menu or a companion asks Spirit for a fresh check (at most every 5 minutes), and the signs update when it ends (`pos-companion-status`).

**v0.9.44 fixes.**
- *Start it now.* An entry counts as ready only when the server would run it: planned or doing, its activity in the companion's taxonomy (`activity_scope`), and no open blocking question. Entries without such an activity are reported as their own idle reason. When the run is refused, the move is undone (if nothing changed it since), and the server's reason is shown and journaled. Entries are described by their activity and the first line of their note, since a companion entry's title is its activity.
- *Web lookup* (worker `web-lookup-3`). The activity instructions said "You have no web or messaging tools", which contradicted the web tool. With web lookup on, that line now says the model has a web search tool.

**v0.9.45: reading companions' work.**
- *Where things live.* A companion's work lives in its plan in the owner's Supabase database (`pos_companion.planning`, with every revision kept in `planning_versions`): entry results, work-product versions, questions. Files and shared documents live in the private storage bucket `pos-companion-files`. Nothing goes to GitHub.
- *The reader* (`markdown-reader.js`):
  - Markdown and plain text are built from DOM nodes, never HTML from the text: headings, paragraphs, lists and task lists, tables with alignment, quotes, code, bold, italic, inline code, and http(s) links only.
  - It has Show source and Download .md.
  - **Get a link (24 h)** saves the document into the companion's private files on its entry (or version) and makes a storage signed URL valid 86,400 seconds. The bucket stays private.
  - It opens from an entry's result ("Read the result"), from each work-product version ("Read"), and from Spirit.
- *Why companions stopped asking.* Since the day plan, entry work is told to return no records, so a companion can only flag `waitingForOwner`. The run then ends in state `waiting_for_owner`, but what it needs stays in its summary and handover.
- *Waiting on you* (bridge until questions are structured). Spirit lists those runs, showing the handover formatted. **Send reply** adds an answered, validated, **non-blocking** question linked to that entry, so the companion reads it on its next run. **Nothing to add** dismisses it.
- *New results.* Entry runs completed in the last 3 days, with Read (and a link) and Seen.
- *Visibility.* Both are counted in the pill (today ±1).
- *Next, needing a migration.* Structured questions from entry work (non-blocking until the owner says so), and documents as work-product versions.

**v0.9.46: companions ask and write again.**
- *Worker* (`questions-documents-1`). Entry work returns, besides the summary:
  - `questions`, at most 3, each with `question`, `why` and `canInvestigate`;
  - `document`, a `title` and `markdown`, empty when none.

  Critiques and revisions return `questions` too. The instructions ask for exact questions only, never ones answerable from the input or already recorded, and for documents when the entry asks for one (tables welcome, at most 9,000 characters). A document that would push the output past the server's 20,000-byte limit is shortened, with a note, rather than failing the run.
- *Spirit makes them records* (no migration). On each check, for runs that are completed, partial or waiting for the owner, and only while none of that companion's runs is queued or generating (so a running entry's result is never dropped by a plan change), Spirit writes into the plan with the version check:
  - questions as **open, non-blocking** (`owner`, or `investigable` when it could find out itself), linked to the entry, with `why` and the run in `basis`. Open duplicates are skipped;
  - the document as a `draft` version of the work product with that title (made if needed, made current), linked to the entry when it has no product.

  Both are marked with the run (`sourceRunId`) so they are added once, and journaled. Questions then appear in Spirit › Companions like any other, documents under New results ("Read the document").
- *Replies carry attachments* (v0.9.47). A reply to a run waiting on you takes documents and links the same way as an answer: uploaded to the entry, text files put in its AI context, and listed in the reply.
- *Splitting by sessions.* When a Spirit session splits an entry, both parts now keep the note and longer notes, and the cost stays on the first part only (`carveSession`).

**v0.9.48: PDFs are read.**
- *How.* pdf.js (`pdfjs-dist`, a development dependency) is copied at build time to `vendor/pdfjs/` next to the app, both in the hosted site and in `dist/` for the tests. It is loaded only on first use, so it is not part of the single-file app. PDFs are opened with evaluation off and no embedded fonts.
- *Text.* `PersonalOSPdf.text` gives the text page by page ("[Page n]"). A PDF without a text layer is reported as a scan rather than guessed (reading scans would need OCR; not now). A downloaded single-file copy has no vendor folder and says PDF reading works in the hosted app.
- *Where.*
  - Attachments to answers and replies in Spirit: the text goes into the entry's AI context, up to 12,000 characters, the length noted.
  - Read with AI on a companion's files, alongside TXT, Markdown, CSV and JSON.

**v0.9.50: entries that should have started.**
- *Migration 029.* `pos_companion.automatic_window` no longer requires `sourcePlanningRunId`. Any entry ticked **Runs on its own** starts in its window. That tick now sits next to Locked, and new entries have it on by default. The other conditions are unchanged: planned, a note, no result yet, its activity in the taxonomy, no blocking question, the routine on, within the limits, one run at a time. The worker's dispatcher still checks every minute.
- *Due entries.* When a planned entry's time has come and no run of it has started within 2 minutes, Spirit names the first reason that applies:
  - a finished run not yet saved;
  - the worker offline;
  - paused, or the routine off;
  - the spending limit reached;
  - a blocking question;
  - no activity from the taxonomy;
  - no note;
  - not set to run on its own.

  It offers the matching action: **Start it, and let it run on its own** (ticks it and starts it, without moving it), **Start it now**, open the companion, or see the questions. The check runs again 2 minutes after each of today's entries, not only every 10 minutes. These come before the idle threshold, so they are not held back by it.

**v0.9.51: follow-ups and drafted tasks.**
- *Follow-ups.* After entry work, the companion's AI says whether a concrete next step toward the same goal remains that it can do without the owner (`followUp`: needed, note, minutes; worker `follow-ups-1`). Spirit adds it to the companion's plan at the first free time of at least that length in the next 7 days, ticked **Runs on its own**, tagged "added by Spirit", and leaves a note in Spirit › Companions (counted in the pill until marked OK; kept 3 days). Once per run (`followUpOf`). Limits: 3 in a row from one entry (`followUpOfEntry` chain; past that the owner gets a note instead) and 6 a day per companion.
- *Drafted tasks.* In Spirit › Companions, **Give a task** takes one line. Spirit saves an entry whose note begins "Draft this task:" (`taskDraft`, not running on its own) and starts it; the companion's AI, seeing that prefix, writes the full assignment instead of doing the work (`taskDraft`: note, done when, minutes) and says what it understood. The draft comes back in Spirit for review: edit the assignment, done when, date, start and minutes, then **Approve** (the entry becomes the assignment, its result cleared, ticked to run on its own) or **Discard** (removed from the plan). A drafting run is not a finished result and adds no follow-up. In the companion's plan these entries carry "draft, waiting for your review in Spirit" or "added by Spirit".
- *Deploy.* Redeploy the worker (`dashboard.ts`); no migration.

**v0.9.52: one queue, and the companion's view stays current.**
- *Why entries did not show.* The companion's view read its plan once per page load and kept it, so entries Spirit added afterwards (tasks to draft, follow-ups) stayed hidden until a reload. An older unsaved local draft could also replace the newer cloud plan when the view opened.
- *Now.* Opening the view reads the cloud plan again. Any plan read or saved in the app (Spirit's included) updates an open view, unless the owner has unsaved edits in it (those save first and meet the version check). A local draft older than the cloud plan is set aside (kept on the device) and the cloud plan is shown.
- *One queue.* Tasks given through Spirit and follow-ups it adds (`spiritQueued`, `taskDraft`, `followUpOf`; planned, no result) form one queue. Each new one goes right after the last of them, or at the first free time from now, never on top of another entry. When an approved draft gets a longer duration, the ones after it move later so none overlap.

**v0.9.53: Coming up, and jobs that take turns.**
- *Why the companions were starved.* Spirit's background work ran as one sequence every 10 minutes, and a run did not start while the previous one was still going. Drafting answers with the local model could take many minutes, so checking the companions, reading calendars and the rest waited behind it.
- *Now.* Each job has its own period. Jobs that do not use the model (check the companions, read calendars, apply rules, writing slots, no clock running) run as soon as they are due, each on its own, so they never wait on the model. Jobs that use the model (draft answers, weigh "keep in mind" rules, morning brief) share one line and run one at a time, taking turns: of the due ones, the one that has waited longest since its last turn goes first, and the owner's order settles ties. Once a job has run, every other due job runs before it runs again. Drafting answers does 3 questions per turn. Checking the companions no longer waits for the app to be in view.
- *Coming up* (a Spirit tab) lists the jobs in the owner's order: what each does, whether it is running, its place in the line or its next time, and how its last run went. ↑ ↓ reorder; each can be turned off and on, run now, and given its own period (synced in Spirit's settings). Below, the companion entries of today and tomorrow that Spirit will check 2 minutes after their start; each check can be skipped.

**v0.9.54: what a companion is working on.** The companion's schedule shows a "Working now on" line: the entry's time and the first line of its note, and for how long (or "Starting" while queued). The entry itself is highlighted with "working on it now", and **Show it** opens it on its day when another day is shown. The view reads the work status every 30 seconds while open and in view; any work status read in the app (Spirit's included) updates it. The companion's sign says the same in its tooltip.

*Also in v0.9.54, the brief and keep-in-mind notes.* The brief no longer copies a notice into its own text (the notice showed twice, the copy labelled "From your rules" although your local model wrote it); it says how many notices are below. A keep-in-mind note now carries a verdict ("breaks" or "at risk"), and a note saying the day meets the guidance ("meets the minimum but…", a small model's habit) is dropped.

**v0.9.55: follow-through on 0.9.54.**
- *Between AI steps.* An AI step takes a minute or two, so "Working now on" was rarely visible. When no step is running, the companion's schedule now names the entry its schedule has under way by the clock (marked with a dashed outline; "done", "not started yet" or "does not run on its own") and the last entry it finished, with the time. The line is refreshed every 30 seconds while open.
- *The odd brief, already saved.* Notes and briefs saved before 0.9.54 stayed until something changed the day. Saved keep-in-mind notes now pass the same check before being shown, the day is weighed again with the new prompt, and briefs in the old format are rewritten.
- *Drafted tasks that never come back.* Each one says where it stands: drafting, could not draft (with the error), ran but sent no draft back (with what it wrote), or never reached its AI. **Ask again**, **Send now**, **Use my line as is** and **Discard** are offered as they fit. The worker reports its generation in its status line ("… · g55"); a worker without it (deployed before 0.9.55) is reported in Spirit › Companions as needing redeploying.
- *Deploy.* Redeploy the worker (`dashboard.ts`); no migration.

**v0.9.56: companions work through a list, not a calendar.**
- *Why.* An AI step takes minutes, not the hour blocked on a calendar, so time slots mostly produced idle time ("Start it now" existed to work around it). What the owner needs from a companion is what it is doing, what is next, what it finished and when, and what it needs from him.
- *The list.* Each companion keeps one ordered list of tasks (planned, not done). Whenever nothing is running, the worker takes the first task that is ready: not held, not a task still being drafted, not waiting on a blocking question, with a note and an activity, and past its optional **not before** ("YYYY-MM-DDTHH:MM", companion's time). The next starts within a minute of the last finishing, day and night, up to the daily budget. The list's order is kept in each task's date and start (00:00, 00:01, …), which the server already sorts by; they are no longer times (migration 030 removes the time window from `automatic_window`).
- *When.* Each finished task records when it began and ended (from its run), shown in Done. A run whose result could not be saved because the plan changed while it ran has its summary written to the task by Spirit, so the task leaves the list.
- *The companion's screen.* **Now** (working on what, for how long; or what is next, or why nothing is ready), **Next** (the list: ↑ ↓, Run now / Run next, Hold / Resume, Remove; a task opens to its note, not before, files, and More: activity, goal, delete; at the bottom, add a task in a line, as written or drafted by its AI), **Done** (today and yesterday: began–ended, what it did, Read). Gone: Today, Upcoming and Calendar for companions, times and minutes, "Runs on its own", Locked, the status field, the work-product buttons, Duplicate, and the menu's plan-draft items, Refresh AI results and Notifications.
- *Spirit.* Follow-ups go first in the list; tasks given through Spirit go last; approving a draft keeps its place. Idle now means nothing is ready: on hold, waiting on an answer, not before a later time, the budget, or an empty list. An empty list asks the companion, once a day, to propose its next tasks (its plan draft, now worded as an ordered list), reviewed in Spirit. Ready work that has not started 3 minutes after Spirit saw it is reported as stuck. The due-time checks and "Start it now" are gone, and so is the list of time checks in Coming up.
- *Switching.* Migration 030 puts every planned, not-done task that ran on its own on hold (new revision and saved version); the owner resumes or removes them.
- *Deploy.* Apply migration 030, then redeploy the worker (`dashboard.ts`, `queue-1`, generation 56).

**v0.9.57: the pill acts in place; open editors close by themselves.**
- *Did it happen?* Besides Yes and No, **Adjust** opens start, end and note in the pill; **Save, it happened** writes them (the entry moves to its place by time) and confirms it, undoable from Activity. **Edit** now opens the entry's own editor (it was finding the wrong button).
- *Keep-in-mind notes suggest an entry.* The model may add `add: {activity, start, minutes}` when one entry would fix the note; it must be a listed activity and a time not yet passed. The pill shows **✓ Add <activity> <start>–<end>**, **Adjust** (start, end, note, then Add, into free time only) and **Not now**. A note without a suggestion, or whose time has passed, is only noted (**OK**); a missed rule entry is noted the same way. Discuss and Dismiss are gone from these notes.
- *Open entry editors.* Editing recovery kept an entry's editor open across reloads indefinitely. Now an editor restored by a reload, or left untouched for 10 minutes while the owner is elsewhere, is saved with its own Update button and closes (`entry-forms.js`). The editor being typed in is never touched. One that cannot be saved (something required is missing) stays open and shows in today's pill with **Show it**.
- *Companion worker offline.* The message says when the worker last checked in and the error it reported, with **How to check** (deployment and logs, `worker_health`, the cron runs, the HTTP responses). The "needs redeploying" banner appears only for a worker that is checking in.

**v0.9.59: tasks tried before can run again (migration 031).** In a list, the server still started a task on its own only if the task had never had any run. A task whose run had failed, or that 030 cancelled when it put it on hold, therefore stayed first in line forever and the companion showed **Stuck**. Now a task is tried once per *attempt*: its automatic run is keyed `activity-auto:<id>:<attempt>`. **Resume** and **Try again** raise the attempt (with `attemptAt`); a run that fails is not retried by itself, and the task shows **last try failed** with **Try again** (its error in the tooltip); a run waiting on the owner still holds it. 031 gives every planned, not-done task attempt 1, so today's list is tried once more. Spirit names a failed next task and its error instead of calling the companion stuck, and the stuck message points to migrations 030 and 031 and Run now. Apply 031; no worker change.
**v0.9.58: a web-lookup setting never stops the worker.** The worker refused to start when `COMPANION_WEB_SEARCH_MAX_CALLS` (or a profile's `webSearch`) was not a whole number from 1 to 5, so every companion went offline with `INVALID_WEB_SEARCH_CONFIGURATION`. It now reads "2", " 2 " and '"2"' as 2, caps values above 5 at 5, and turns web lookup off for that profile (with a warning) when it cannot read the value or the provider has no web lookup. Warnings are in the worker's status, and Spirit › Companions shows them ("The companion worker is running, with a warning"). Worker `queue-2`; redeploy it.

**v0.9.60: a taken time, and drafts in a list.**
- *When a proposed entry's time is taken* (a rule's entry or a calendar event), the pill offers **Replace it** (removes what overlaps, whatever its status, locked or confirmed), **Move it after** (puts it there and pushes what overlaps and what follows later, as far as needed, locked entries too, keeping their lock at the new time), **Add then** (splits the entry it lands in into two around it, notes on both parts, cost on the first; anything else it overlaps is pushed) and **Other time…**. For another time, the pill first says what is already there ("At 1 PM there is already Reading …; the choices below apply at 1 PM"), and the same three choices then apply at that time; a free time gets a plain **Add at …**. Before, choosing another time that was also taken failed, and the remaining buttons acted at the original time.
- *Drafts in a list.* Proposed tasks (the daily draft, or the proposals asked for when a list is empty) are approved into the end of the list, in order, running on their own; their times are not asked for. A plan changed since the draft no longer blocks approval (Spirit's own saves changed it constantly, so drafts could never be approved); the review says the list has changed and that approving adds to it as it is now. The weekly review is approved the same way.

**v0.9.63: the companion drive (migration 038).** A companion is never idle while it has work it can do on its own. Design: `docs/COMPANION_DRIVE.md`.
- *Brief.* `document.brief` holds the role, what it may do alone, what always needs the owner, and a status (none, draft, approved). Objectives (achieve, with "done when" and priority) and duties (watch, study, upkeep, with an interval) are stored in `goals` with `kind`, so existing links (`goalId`, `goalIds`, context) still work. Old goals are marked `legacy` and hidden. The Goals tab is replaced by **Brief & reflections**.
- *Server loop,* on every worker tick:
  - due duties get a check task, first in the list, even while the companion works;
  - a companion with nothing ready gets a **Brief run** (until its Brief is approved) or a **next-step run**;
  - a next-step run is asked once per state of the plan per day (fingerprint of tasks, questions, objectives and Brief), at most 48 a day, with 3 tries on failure.
- *Next-step output,* applied by the server:
  - up to 5 tasks (objective or duty, model level, "done when", why no owner input is needed);
  - up to 3 owner questions, which do not block;
  - "objective reached" and Brief proposals, which the owner accepts or declines;
  - the daily reflection;
  - or "waiting on you" with the questions that block everything.
- *Task outputs at commit.* Start and end, questions, the document (a draft version) and the follow-up (first in the list) are applied by the server, not by Spirit. A duty check reports `found`: nothing new doubles the duty's interval (up to 8x); something new resets it and adds a deep analysis task.
- *Spirit.* No longer adds follow-ups or asks for proposals. It shows a drafted Brief and proposals to review, and the states Waiting on you (Brief, or waiting with the reason), Done (no open objectives or duties), and a failed or missing next step.
- *Retired:* the server no longer starts daily review drafts.

**v0.9.64: model levels and paced caps (migration 039, worker drive-2).**
- Each task has a level (`tier`): routine (duty checks, tidying, summaries) or deep (planning, analysis, documents). Routine tasks run on the companion's routine model (`work_settings.routine_profile`); deep tasks and the drive's own runs run on its main model.
- Every OpenAI profile is also offered as `<id>-flex`, the same model on OpenAI Flex processing (half price, slower). A Flex request that is turned away (429, 503), unsupported (400) or slower than 60 seconds is sent once more at standard processing. The charge follows the tier OpenAI reports.
- Each level may have a daily cap per companion. It accrues through the companion's day (one hour's share at once), so work spreads over 24 hours. Only self-started work (drive tasks, follow-ups, duty checks, next-step runs) waits for it; the owner's tasks need only the account caps.
- Nothing is queued that the account caps cannot pay for, so runs no longer fail for the budget.
- `work_status` reports each level's cap, spending, room and resume time. Spirit shows **Capped** with when it resumes.

**v0.9.65: fewer paid searches (migration 040, worker drive-3).**
- Due watch duties are checked together, up to 4 per check task (one search session); study and upkeep duties each get their own task.
- A check lists its duties' source addresses (`readPages`). The worker reads them itself, which costs nothing: public https only, no IP addresses or private names, redirects checked, 5 pages, 15 seconds and 2 MB each. It gives their text to the model as untrusted data. When every duty in the check has sources and they could be read (`pagesCover`), the paid search is left off.
- The worker says per duty where it found something new (`found.dutyIds`), so each duty backs off on its own; one analysis task follows for those with news.
- Provider `compatible`: any OpenAI-compatible chat-completions service over https (open models from DeepSeek, Qwen and others), with its own key, rates and endpoint, so cheaper models can be compared on real work.

**v0.9.66: the buckets (migration 041, worker drive-4).** Design: `docs/COMPANION_BUCKETS.md`.
- `brief.mix` holds the companion's balance:
  - shares of daily spending for Work, Self and Relationships (default 70, 15, 15);
  - the routine share within each bucket (default 25, 50, 75);
  - a daily floor of one meaningful task per bucket;
  - the records it keeps.

**v0.9.68: owner to-dos (no migration; Spirit).** Design: `docs/OWNER_TODOS.md`.
- A line starting with `[]` anywhere the owner writes (every place the review index covers, relationship notes, and "todo: ..." in Spirit chat) becomes a to-do once the note is saved; lines written before to-dos were turned on are left alone (fingerprints only).
- `kernel/todos.js` reads the line without a model (effort, deadline, `!` hard, not before, time of day, fixed time, `@person`, `#goal`, whole or split, parts by indentation) and plans open to-dos across 28 days: tightest deadline first, goal importance next, hard deadlines aimed a day early, a daily to-do limit per weekday, blocks in the owner's usual hours for the activity, suggestions kept when still valid.
- The day strip suggests blocks (Add, Adjust with effort, deadline and activity, Not now) and two times to offer for a to-do with someone (picked, then confirmed). It asks for a missing activity (choose or create), whether logged time was for a to-do, how a finished block went, and what to do with overdue, slipping or removed to-dos.
- A hard deadline that does not fit suggests swaps: Spirit preloads and flexible activities first, never locked entries, calendar events or protected activities; declining the same activity three times in four weeks offers to protect it.
- Done anywhere ticks `[]` to `[x]` in the note (and in an open editor). Estimates are multiplied by how long similar to-dos really took; a missing estimate is guessed from them.
- To-dos sync in Spirit's store as one record per to-do (`todo:<id>`, newest edit wins), with their bookkeeping in `todos-meta`. Each has a `who` field (the owner) for delegation to companions later.

**v0.9.69: adjusting a to-do block.** The day strip's Adjust has a Day field (the next two weeks), one Add that says where the block goes (the row's own buttons hide while adjusting), the to-do's effort prefilled, and a message when the block lands on another day. The To-dos tab's Edit can plan a block on any day too.
- Time order: a day is read in order, so an entry listed after a later one is pushed past it. Spirit now reads free time from the entries' own times (`kernel/schedule.js` `timeOrder`), checks that everything it adds lands exactly at its time (refusing, with the reason, when a day out of order would push it), and never reorders the owner's entries by itself: a day out of order is named on its strip (`orderProblems`), locked and anchored entries that would move in the list included, with Put in time order (undoable) or Leave it.
- Everything Spirit adds carries `spiritAdded` and shows "added by Spirit": rule proposals, preloaded habits, note suggestions, calendar copies, to-do blocks, swaps and writing slots (rules added without asking also carry `spiritAuto`).

**v0.9.70: phone layout.** At 600 px and below: day rows give the text (time, activity, note) the whole first line, with the time and buttons below, so the activity name is readable; the top is compact (title and Settings on one line, launchers scroll sideways); to-do buttons sit under their text; the to-do Adjust form is a two-column grid; Spirit's tabs scroll sideways. Desktop is unchanged. Test: `phone-layout-browser`.

**v0.9.71: adjusting what Spirit suggests.** Every adjust form shows why it was refused inside the form and, when the time is taken, offers Replace it, Move it after and Add then (to-do blocks, keep-in-mind suggestions; the row's own buttons hide while its form is open). An end at or before the start is the next morning (21:00 to 05:00); past the end of the logical day is refused with the reason. A keep-in-mind suggestion whose activity is already in the day moves that entry, keeping its length ("Move Sleep to 21:00"), instead of adding a second one; the owner's moved entry keeps its origin. Spirit's day panel has Larger/Smaller (remembered on the device) and can be resized by its corner. Test: `spirit-adjust-browser`.

**v0.9.72: your answer is never erased; keep-in-mind notes read times as written.** Drafting an answer to a companion's question no longer replaces what the owner typed: a draft goes into the box only when it is empty, otherwise it waits beside it (Use it instead, Insert, Dismiss), and the owner's text is kept on the device as it is typed, across reloads, until it is sent. Keep-in-mind notes: the model sees the day on a 12-hour clock and reads guidance times the same way (AM or PM from context when left out); an entry at the very start of the logical day that continues the night before (sleep past the day's start) is marked as last night's and is never moved as tonight's; a suggestion is kept only when it is about what the note is about (an activity the note names, or under one), and the model may leave it out instead of being made to suggest something. Plan for the rest of answer drafting: `docs/ANSWER_DRAFTING.md`.

**v0.9.73: Improve with the companion.** Under the answer box, **Improve with <companion>** saves the box's text on the question (`ownerDraft`) and asks for an improvement (`work_refine`, migration 042). An `answer` run on the companion's deep model (worker generation 62) runs beside its other work, one at a time per companion, and sees the question, why it asked, the work waiting on it, its role, its recent results, earlier answers and its documents. It returns edits to the draft rather than a rewrite: each quotes a passage of the draft (or adds at the end), says why, and is tagged from its records, from its field, wording, or needs you (a gap written as [? …]); it never invents facts about the owner and puts disagreement in its concerns. The edits come back on the question (`companionDraft`), which stays open: improving is not answering. Spirit checks every 15 seconds while one is on its way and redraws only when it arrives; the owner takes the ticked edits into their own text (an edit whose passage they have since changed is skipped), sees what is still needed and the concerns, and can ask again. The shared answer records how many edits were taken. Spirit's own draft from the owner's records is now the **Check my notes** button. Deploy: apply migration 042 and redeploy the companion worker.

**v0.9.74: Spirit pre-drafts and learns.** Every waiting question gets a draft in the owner's voice from their validated answers to all companions and from what Spirit has learned about them, with each sentence marked: `[A1]` said before, `[≈A1]`/`[≈P1]` inferred, `[? …]` a gap (a sentence citing a source that does not exist becomes `[? check this]`; with nothing to go on, the draft is the gap). Entries, notes and reflections are read only through **Check my notes**. The marks are removed when sending; an answer with gaps left is asked about first. Each answer sent is recorded (Spirit's draft, what went to the companion, edits taken, final answer, share of Spirit's draft kept) and, with the local model, gives 0 to 3 notes about the owner and confirms or contradicts earlier ones; two contradictions retire a note; an answer taken back is not learned from. Notes (`pref:`) and records (`arec:`, the newest 300) sync between devices as records of Spirit's memory, with dated tombstones for forgotten notes and withdrawn answers. **What I've learned** in the Companions tab: each note with where it came from, Edit, Forget, the retired ones, and the share of Spirit's drafts kept over the last ten answers against the ten before. Principle 6 now says how inference is allowed.

**v0.9.75: the companion says which limit holds it back; improvements queue.** Migration 043. A run refused at the start for budget (no model call) frees its trigger key, so its task starts by itself once there is room instead of staying "last try failed" until Try again; refused planning runs no longer count toward the three tries. The tick no longer queues work the per-session maximum would refuse. `work_status` reports what one run reserves on each model, the per-session maximum and the account's daily and monthly use, and level caps say when there is room for a whole run (not just above zero). The app names the limit, with the numbers and when it clears: the per-session maximum, the daily or monthly cap for all companions (resets at midnight UTC or the 1st), a level cap, or a last try refused that will start again by itself. Any number of Improve requests queue per companion (one run per question), done one at a time in the order asked; each card shows its place in line.

**v0.9.76: one line each in Spirit's Companions tab.** Questions and the items to review (waiting on you, drafted tasks, new results, plans and proposals to review) show as one line: the companion, what it is, and "your draft" when an answer is started. One opens at a time, so the one being written in has the room; which one is open is kept while working, and a single item opens by itself. **Open all** (remembered on the device) shows everything open, as before.

  All are adjustable in the Brief, next to 7 days of spending by bucket and level.
- Among the companion's own ready tasks, the server starts the one from the bucket furthest behind its share today (stride scheduling). The owner's tasks and continuations come first, in list order. Runs record their bucket; planning runs count as Overhead.
- Objectives and duties have a bucket. Duty checks are filed under it, by default watch under Relationships, study under Self and upkeep under Overhead.
- Records are work products marked with `record`: playbook, knowledge (one per topic), errors, calibration, exemplars, counterparts, people, colleagues, communities. A task that keeps one creates it the first time, and later works from its current version and returns the whole updated record.
- The planning input carries the balance (settings, deficits, today's spending and completed tasks by bucket), the records and the playbook in full. Daily reflections report each bucket.
- People: public figures and organizations may be researched; private individuals only from what the owner shared, never searched; contact is always drafted, never sent.

### 11.2 Handoffs: Spirit as your delegate

Companions work while the owner is away. Spirit lets the owner's own tasks reach them without the owner having to assemble everything.

1. **Spot.** While a device is open, Spirit looks at the owner's upcoming week for tasks a companion could help with: matches between the task's activity and goals and a companion's domain and taxonomy, earlier handoffs the owner approved, open questions.
2. **Gather.** For a candidate, Spirit assembles what the companion needs through the context builder: the task, its notes, linked goals, related past entries, relevant files (as chunks), and open questions. It only includes what that companion is allowed to receive (per-companion **share grants**, for example Legal receives immigration-related records and never relationship notes). Facts only the owner knows become questions, not guesses.
3. **Propose.** A `handoff` proposal appears in Needs you: which companion, the task as the companion would receive it, and exactly what would be shared (the manifest).
4. **Approve** (decided: always asked). On approval, the companion gets a properly classified entry in its own schedule, linked to the owner's original; the owner's entry gets the note prefix `[Spirit · for <companion>]`.
5. **Return.** The companion's results come back as notes, versions or questions on the owner's original entry (`[From <companion>]`), so they land in the owner's taxonomy (principle 14).
6. **Limits.** Handoffs stay inside the OS; companions still cannot send, submit, publish or pay. Spirit's handoff work runs **only while one of the owner's devices is open** (decided); nothing is gathered or handed off while all devices are closed, though companions continue their own approved work on the server.

### 11.3 Drafting answers to companions' questions

Companions ask questions when they need information or a decision (section 8.5). Many of the answers already exist somewhere in the owner's records. Spirit drafts them so the owner only has to check, correct and allow.

1. **Notice.** While a device is open, Spirit reads open questions from all companions, blocking ones first.
2. **Draft in the owner's voice, honestly marked (v0.9.74).** For each question, Spirit drafts the owner's answer from their validated answers to all companions and from what it has learned about them (step 6), with the local model, in the background while a device is open. Each sentence says where it comes from: `[A2]` said in an earlier answer, `[≈A2]` or `[≈P1]` inferred, `[? …]` a gap only the owner can fill (a sentence citing a source that does not exist becomes `[? check this]`). With nothing to go on, the draft is the gap itself. Spirit does not read entries, notes, reflections or goals for this; that is **Check my notes**, on request, which drafts from them with cited sources beside the owner's text. The owner can then ask the companion that asked to improve the draft (**Improve with <companion>**, v0.9.73). The marks are removed when the answer is sent, and an answer with gaps left is asked about first. Design: `docs/ANSWER_DRAFTING.md`.
3. **Propose.** An `answer` proposal appears in Needs you, attached to the companion's question:
   - the question and why the companion is blocked;
   - Spirit's draft, editable;
   - the sources it drew on, each openable;
   - **what sharing would reveal**, compared with that companion's share grants. If the answer draws on records the companion is not normally allowed to see, this is stated plainly.
4. **Owner decides.** The owner edits the draft, then chooses one of:
   - **Share this answer**: the companion receives the answer text only.
   - **Share answer and sources**: the companion also receives the cited records (as excerpts), as a one-time grant for this answer only; it does not widen the companion's standing grants.
   - **Answer myself** (start from blank), or **Not now**.
5. **Validate and resume.** An answer approved by the owner is recorded as *validated by the owner* (not by Spirit), keeps the draft and the edits in history, and unblocks the linked entry or goal. The companion's dependent work resumes through the normal event trigger (section 8.2).
6. **Learn (v0.9.74).** Each answer sent is kept as a record (Spirit's draft, what went to the companion, the edits taken, the final answer, and how much of Spirit's draft was kept). With the local model, Spirit then writes 0 to 3 short notes about the owner from it, preferring notes that explain what the owner changed, and marks which earlier notes it confirms or contradicts (learning latent preferences from user edits: Gao et al., 2024, CIPHER). A note contradicted twice is retired; an answer taken back with Undo is not learned from. Notes and records sync between the owner's devices and are never sent to companions. **What I've learned** (Companions tab) lists every note with where it came from, Edit and Forget, and how much of Spirit's drafts the owner kept over the last ten answers against the ten before: the measure of whether the learning works.

"Local" is precise: Spirit's reasoning runs on the owner's device or the owner's own computer. Its learned state syncs through the owner's own Supabase project like all other personal data. Nothing goes to a third party through Spirit unless the owner sends it.

### 11.4 Anki (v0.9.95)

Spaced repetition lives in the OS as an **Anki tab** (docs/ANKI.md): the owner's decks, imported from an Anki export with every card's schedule and review history, reviewed with Anki's own v3 scheduler transcribed into the kernel (`src/kernel/anki.js`). Two note kinds, cloze and image occlusion, cover every Anki note type. The records (`anki-v1`: meta, decks, presets, notes, cards with history) follow the record substrate and sync through migration 046; media bytes stay on the device that imported them until a bucket is added. Spirit's lookups over these records (what is due, what keeps failing, what was reviewed) are a later step, once the tab has been used.

The tab scrolls (v0.9.114): its panel, like every workspace panel, was `overflow:hidden`, and only the daily, Goals and Spirit panels set their own scrolling, so anything taller than the window was out of reach. `#pos-panel-anki` now scrolls like Spirit's. Test: `tests/anki-browser.cjs`.

Notes can also come from text (v0.9.119): **Import text** reads Anki's own text format (headers such as `#separator:tab`, `#notetype:Cloze`, `#deck:…`; one note per line), from a file or pasted, and converts as the package import does (Basic becomes a cloze). A note with the same text is updated, not added twice; the import applies at once and its result offers Undo. Parser and records: `src/kernel/ankitext.js`; the rules in docs/ANKI.md. Choices (the owner's, 2026-12-03): a file or pasted text, into a deck chosen in the panel unless the text names one. Tests: `tests/kernel-anki-text.mjs`, `tests/anki-text-import-browser.cjs`.

### 11.5 Cost of a save (v0.9.98)

A commit compares and copies only the keys written and tells listeners which collections changed; the pump re-encodes only those collections (encoding is separable by collection) and writes only their rows; an idle sync pass touches one row. Listeners (the legacy screen's stored-state hook, Spirit, Anki) return early for events that do not touch what they read. Measurements and the remaining list: docs/PERFORMANCE.md.

**v0.9.100.** Applying what the server sends (a receipt for an upload, a downloaded transaction) projects only the collections whose rows changed (decoding is separable by collection), re-encodes only their layouts, writes only changed records, layouts and base envelopes, and tells listeners which collections changed; a pull that brings nothing newer only records its cursor; the working-versus-base comparison uses cached per-object strings. Automatic passes wait for 1.5 s without input (at most 10 s) and for idle time. The legacy schedule's day-collection save commits only the days that differ. `repository.ref(key)` is an opaque token that changes exactly when a key's value changes, for memoization without cloning.

### 11.6 Several cloud workspaces, and following one (v0.9.102)

Every restore or import that is then given cloud sync becomes its own cloud workspace: a restore is deliberately a new local workspace (so a bad import never overwrites the live data), and "Enable cloud sync for this copy" seeds a new cloud workspace from it rather than replacing an older one. There is no limit on how many a device or an account can hold; the owner's account held six on November 29, 2026 (the original, a recovery, the November 8 copy, a before-import copy, and the two after-update copies of November 24 and 25). Each device syncs the one its active local workspace is linked to, so two devices can each be "Up to date" with different workspaces. Migration 047 gives workspaces `last_change_at` and `last_device_id` (set on every accepted change) and devices `last_seen_at`; `status` returns `lastChangeAt` and, when another of the owner's workspaces changed more recently, `elsewhere` (its id, label and time); `list` carries each workspace's head and last change. The client shows "another device moved" in the status pill and, in the Cloud sync panel, a notice with a one-tap **Open … on this device**, the list of other cloud workspaces (openable from a synced device too; `SyncCoordinator.open` activates the local copy already linked to that workspace or joins it, never duplicating a copy), and a per-device switch **Always follow the most recently changed cloud workspace**: with it on, the device opens that workspace by itself at the end of a clean pass (nothing left to upload), at most once per workspace per page load.

### 11.7 Since you last looked (v0.9.103)

Spirit works while the app is closed or open on another device: calendars are read, rules and dated to-dos add entries, companions finish work. When the owner comes back after a few hours away (4 by default in Settings › Since you last looked; 0 turns it off), the first card in today's pill sums up what Spirit's journal recorded meanwhile, from every device: the newest four lines and a count of the rest, with **Open Activity** and **Got it**. "Looked" means touched the app (a pointer or key event): a tab left open all night counts as away. The moment is kept on the device only, so each device has its own time away; nothing is journaled, sent or changed by the card itself (principles 6, 14, 15: it is a doorway into the record, not a side channel). Inspired by how Meta's Muse "spaces" keep themselves up to date in the background so changes "show up without you having to ask" (docs/muse/log.md, 2026-11-29).

### 11.8 To-do squares in the rich editors (v0.9.104)

A line that starts with `[]` in Activity notes or in Review writing (reflections, the Compass, goal writing: every `.pr-editor`) shows a square before its text instead of the brackets. A click on the square cycles it: empty (to do) → half filled (in progress) → full, with the line crossed (done) → empty again. Typing `[] ` at the start of a line makes a square; Enter at the end of a to-do line starts another; Enter on an empty square leaves the list. The square is only a `<span>` around the mark (`src/todo-boxes.js`), so the saved HTML still reads `[]`, `[~]` or `[x]`, the plain text Spirit reads is the same line it always read, and the sanitizer keeps it without knowing about it: every attribute is put back by `decorate()` each time the writing is shown (the editors, the past-notes panel). `[~]` is the new mark for in progress; the kernel reads it (`todoLine(...).state`, `setTodoState`), Spirit shows the to-do as "in progress" and plans it as open. When Spirit ticks a to-do done or reopens it, the square in the note's stored HTML is set along with the text (before, only the text changed, and the editor's next save undid the tick); when that writing is open in an editor, the square is set there and the editor's own save writes it. Quick notes and other plain textareas keep the marks as text. Test: `tests/todo-boxes-browser.cjs`.

### 11.9 One plan for adding (v0.9.105)

What Spirit adds without asking comes from four places, each on its own 10-minute job: calendar events whose activity is known, rules marked "add without asking", to-dos written with a day, and writing slots for notes to be continued. Until now each saw only the entries already written, first come first served: a dated to-do could take 17:00 before the gym rule's proposal was accepted, and a to-do placed at 9:00 left a calendar event read later at 9:00 as a proposal. Two things now join them (`pendingClaims`, `withRoom` in `spirit.js`):

- **Claimed times.** A rule's proposal, a calendar event not added yet, a keep-in-mind note's suggested entry and a to-do written with its own time ("at 14:00") count as taken for what can go anywhere: dated to-dos (`daySlot`, which names the claim when it is what blocks: "Gym 17:00–18:00 (your rule, not added yet)") and writing slots (`scheduleWriting`). Turning a proposal down for the day frees its time.
- **Fixed time wins over Spirit's own untouched blocks.** A calendar event or a rule added without asking may take the place of a dated to-do's block or a writing slot that Spirit added without asking and nobody touched since (`spiritMade` records what it wrote; a writing slot must also still be empty; older to-do blocks cannot be told from accepted ones and never move). The event goes in; each block goes to the next free time that day, claimed times kept clear (a to-do where `daySlot` would have put it, a writing slot inside the writing hours), or comes off when there is none: the to-do is then proposed on its day, a writing slot finds another day. A rule whose time is taken (a conflict, not a proposal) goes through the same path. Each move is journaled. Whatever the owner added, edited, confirmed or locked is never moved: the event stays a proposal, as before.

When several dated to-dos want the same day, one in progress (`[~]`, §11.8) is placed first, then a hard deadline, the nearest deadline, the oldest. Not changed: the suggestions for to-dos without a day (the plan, §3 of `docs/OWNER_TODOS.md`), adding from Chat, and what the owner adds by hand. Test: `tests/spirit-one-plan-browser.cjs`.

### 11.10 The pill shows when Spirit is working (v0.9.106)

While Spirit's model is on a job (the morning brief, a to-do scan, reading a note, drafting for a companion) or a calendar is being read, the ✦ on the day's pill wears a soft halo that swells and settles; it is still the rest of the time. The pill's tooltip and a screen-reader line name the job ("Working on: Reading calendar \"Family\""), the same label the Spirit window's live view shows (v0.9.31), from the same queue: the halo is a fact about what is running now, never a mood. Jobs waiting their turn do not light it. With reduced motion the halo is still. The old orb's unused ripple keyframe was removed with it. Inspired by Meta's Muse, whose avatar is the working indicator (it "reacts while you talk", docs/muse/log.md, 2026-11-30), translated to the OS's one accent and one glyph (principle 13). Test: `tests/spirit-working-glyph-browser.cjs`.

### 11.11 The Calendar tab shows the days: Month and Week (v0.9.107)

The Daily schedule's Calendar tab coloured each day by how full it was (Fullness, Buckets) and showed nothing of what was in it. It now opens on **Month**, a desk calendar, Monday first: each day lists every entry at its effective time (the kernel's `plan`, as every screen does), in time order, as many as the cell holds (measured, so it follows the screen); the rest are behind **+N**, which unfolds the whole day over the cells below it (Escape or a click elsewhere folds it). **Week** places the seven days on a time axis from the day start, with a line at the current time, opening scrolled to the morning. An entry takes its activity's colour: solid once it happened, light while planned; what Spirit would add but has not (a rule's proposal, a calendar event not added yet, a keep-in-mind suggestion, a to-do at its own time: `pendingClaims`, §11.9) is hatched, like a tentative event. A calendar event or a to-do shows its own title (its note, less a leading tag such as `[Calendar · Work]`). A click on an entry or a day's number opens that day in Today. On a phone entries become colour bars and a tapped day unfolds across the grid. Fullness and Buckets are still there, with a Month and a Week button to come back.

The choice is the synced `cal-color-mode` (`events`, `week`, `fullness`, `buckets`); new workspaces start on `events`, and `places`, which earlier workspaces were seeded with and no button sets, counts as never chosen, so it opens Month too. The legacy component (`pr` in `legacy/stage1-patched-before.js`) hands the two new modes to `Stage2Calendar` (`src/calendar-view.js`, `src/calendar-view.css`) after all its hooks have run. Nothing in the view writes. Test: `tests/calendar-view-browser.cjs`.

### 11.12 Adding from the Calendar tab (v0.9.108)

Month: a **+** on a day (shown when pointing at it), a double click on the day, or **+ Add** in an unfolded day (on a phone, tapping a day unfolds it, empty or not) opens a small form in place: the activity (the same search as everywhere, which takes the keyboard), start, end (moving the start keeps the length), an optional note. Week: a click on empty time opens it for an hour from that quarter hour; a drag chooses the length, drawn while dragging. The default time is the next quarter hour today, 9:00 another day. **Add** writes through `PersonalOSSpirit.addEntry` (`spirit.js`): your own entry (no `spiritAdded`, no journal line), planned, or happened when its whole time has passed, placed by `placeEntry`, so a taken time says what is there and offers **Replace it**, **Move it after** or **Add then**, as Spirit's pill does. Locked entries are protected the same way. No activity, or an end before the start, is said in the form; Escape, Cancel or a click elsewhere closes it without writing. Test: `tests/calendar-add-browser.cjs`.

### 11.13 Landing on an entry from the calendar (v0.9.109)

A click on an entry in the Calendar tab (a chip in Month, in an unfolded day, or a block in Week) opens its day in Today and lands on it (`stage2LandOnEntry`, `src/calendar-view.js`): once its row (`#entryrow-<id>`) renders, it is scrolled to the middle of the screen, ringed for a moment (`.pc-landed`; a steady ring with reduced motion) and focused, so the keyboard starts there; if something rendered after it pushed it out of view, it is put back once. A click on a day's number still opens the day without landing. A click on a proposal (hatched) opens the day with Spirit's strip open (`PersonalOSSpirit.openStrip`), where proposals are. Test: `tests/calendar-land-browser.cjs`.

### 11.14 Dragging Spirit's suggestions into the day, and the pin switch (v0.9.110)

Every suggestion in a day's pill that would add an entry has a ⠿ grip: a rule's proposal, a rule whose time is taken, a calendar event not added yet, a keep-in-mind note's entry (or the move of one already in the day), a to-do's block, the times to offer for one, a swap for a hard to-do. Dragged into the Today list, it lands by the rules for dragging an entry (v0.9.82, v0.9.93): released on an entry, or in the gap above it, it goes above that entry and starts where the entry above ends; below the last entry, or anywhere on an empty day, it goes at the end; held on an entry for a moment, it goes inside it and the entry is cut around it (`Stage2Split`; a locked entry too, since the owner picked it, as when an entry is dragged onto it). It never pushes a pinned or locked entry later; before a locked entry it is shortened to fit, never to nothing; a locked suggestion (a calendar event) may not run into another locked entry. Wherever it lands it is pinned at that time and keeps its own lock (the owner's choice, December 2: Spirit's follow-ups, such as a to-do block's "how is it going?", read an entry's time). The rest is what ✓ Add does for that suggestion: the rule, calendar or to-do link, the ledger, the dismissed note, and the journal line, which says where it was dropped. One function decides and writes (`dropEntry` in `spirit.js`, reached through `placeEntry`'s `drop` option by every accept path); its dry run (`previewDrop`) feeds the drag.

While a suggestion is carried (`src/spirit-drop.js`, pointer events: mouse, touch and pen alike), the pill's panel fades out so the day shows (on a phone it covers the list), a chip under the pointer (above a finger) says where it would land or why it cannot, a green line marks the place, and the day scrolls near the edges of its pane. A release anywhere else, or Escape, changes nothing and brings the panel back; a refusal shows its reason in the pill; a drop closes the pill and a note says what went where. A suggestion whose activity is not chosen yet cannot be dragged and says so; a click on a grip says how to drag.

The 📌 beside an entry's time is now a switch (`Stage2PinToggle` in `reorder.js`): faint while the entry is not pinned. A click pins it at the time it shows, or unpins it so it follows the entry above, which can only move it earlier; the note that follows says where it is now, with Undo while the day is unchanged. A locked entry keeps its time anyway: its pin is shown, not a switch. Test: `tests/spirit-drop-browser.cjs`.

### 11.15 The app opens without a jump (v0.9.111)

The page paints before the script that builds the header runs, and the header used to stay hidden until the workspace was open (database, sync, backup check): the schedule painted first, then dropped about 130 px when the header arrived (a layout shift of 0.15 on a phone; 0.1 is the usual limit for "good"). Now the header takes its place from its first build (its shape needs no data): the name shows at once, the buttons keep their space but stay invisible until the workspace is ready, so a visible button is one that works; and while the shell's header is still empty, CSS holds exactly the built header's place and the fold toggle's at each width (`src/workspaces.css`; the numbers are checked against the built header by the test). A header folded on this device is folded from its first build, read from the editing session's mirror on the device (`src/session.js`), and `ready()` applies the session's own value. Nothing in `legacy/` changed. Remaining at open: the Spirit pill arriving a second later moves the empty state by one line (shift 0.007). Inspired by Meta's Muse opening on its avatar at once (docs/muse/log.md, 2026-12-02); here the point is that the first frame is the frame that stays. Test: `tests/first-paint-browser.cjs`.

### 11.16 Quiet while you write (v0.9.111)

Typing in an entry's note or its long notes lagged, more while the clock ticked. Three costs sat on every keystroke or every second, and are gone: the running clock redrew the whole app each second (now only the timer bar redraws); the long-notes editor copied the whole workspace on each key to see whether the notes changed elsewhere (now it reads the one day, and only when that day changed); and every key rewrote the recovery draft on the device before the paint (now kept in memory at once, written at most every 0.8 s in idle time and at once on blur, hide or close). And Spirit waits while you write: `PersonalOSWriting` (`src/writing.js`) is on from a key or an input in a text field, textarea or rich editor outside Spirit's own window and pill, until the focus leaves the field or a minute passes without typing; meanwhile no Spirit job starts and the pill does not redraw for Spirit's own changes, and what waited runs once, in idle time, when writing ends (`hold(fn)`). A job already under way finishes. The working halo is drawn by the compositor (it repainted the page every frame) and holds still while you write. Both choices (resume on leaving the field or after a minute; let a running job finish) are the owner's, 2026-12-02. Measurements: docs/PERFORMANCE.md. Test: `tests/writing-quiet-browser.cjs`.

### 11.17 The time stub, and "now" before the day start (v0.9.112)

Each day row shows its times on a tinted strip at its left edge, cut off from the rest of the card by a perforation with a small notch at each edge, like a ticket stub (`Stage2TimeStub`, `src/time-stub.js`, `src/time-stub.css`): the start at the top with its 📌, the duration in the middle, the end at the bottom (+1 when it is past midnight of the start's day); AM and PM are set smaller than the digits. It replaces the start beside the name, the start–end and duration pill on the right, and the thin progress bar on top: while an entry is happening its strip fills from the top down to now, with a dot on the perforation where the fill ends. On a phone the strip is narrower and stays full height while the buttons go under the text.

A click on a value opens a small editor in place, and saving it is the same as changing that field in the entry's editor and pressing Update entry: it calls the day's `onEdit` (the short form: duration, note, planned, start), so validation, undo, the question about recurring entries and the auto-start clock apply unchanged. Start: the entry is pinned at the new start and keeps its length (the owner's choice, 2026-12-03), so the end moves. End: the start stays, so an entry that follows the one above keeps following it, and the duration changes; an end at or before the start is the next day. Duration: the editor's chips (15m to 9h) save at once, or a typed length in min or hr; the start stays and the end moves. The editor shows where the entry will land, from the day's real plan with only that entry changed, and says why when the plan moves or shortens it. Enter or a click elsewhere saves, Esc or Cancel leaves it as it was, and opening and leaving without a change saves nothing. A locked entry's times are plain text: a click asks to type "unlock", as a click anywhere on it does.

Since v0.9.139 (§11.39), Start and End of the entry happening now open on the time now, and keep it on Enter or Save.

Fixed with it: an entry happening after midnight but before the day start (4:40 to 5:10 AM, seen at 4:50) never showed NOW or its progress. The day's minutes run from the day start past 1440 (4:40 AM is minute 1720 after a 6:30 day start), but "now" was the plain clock minute (290). It is now `PersonalOSKernel.minuteOfLogicalDay`. Tests: `tests/time-stub-browser.cjs`; `tests/drag-drop-start-browser.cjs` and `tests/phone-layout-browser.cjs` read the new layout.

### 11.18 Removing an entry can be undone from the note that follows (v0.9.113)

Since the Undo/Redo bar went (v0.9.28), the day list's 🗑 removed an entry at once and could only be taken back with Ctrl+Z: nothing on a phone, and nothing said. Now a note at the bottom follows: "Removed Gym, 7 AM – 8 AM.", with **Undo** (§12.4: undo instead of confirm), which puts the day back exactly as it was while it has not changed since (otherwise the note says so and nothing changes). The button is in the compiled bundle and untouched: `src/day-undo.js` watches from outside. The owner's press on 🗑 arms it for that entry; when the store then reports that the entry left its day, the note shows. Spirit's removals keep their own undo in Activity, and sync applies show nothing. Ctrl+Z still works. 📅 (move to another day) is unchanged: it is two deliberate steps, already says where the entry went, and can be moved back by hand. The note (`.pos-split-note`, also the pin's and a split's) now takes its own width instead of wrapping at half the screen, and on a phone sits above the Timer bar. Test: `tests/day-undo-browser.cjs` (laptop and phone by touch).

### 11.19 Notes beside the writing (v0.9.115)

The activity notes editor (a day row's "Open editor") has a **Notes** button in its header that opens a side panel: a right column on a laptop, a sheet over the editor on a phone. It is closed at first and closes again with the same button or Escape, so the writing space holds only the writing; the "Past notes for this activity" fold that sat under the editor moved into it. An empty search lists this activity's past notes; words (all of them, any order) search every writing that Review reads (entry and long notes, people notes, reflections, goals, places, budget notes), any date, most recent first, without the entry being written; a result opens in place to be read, a long note with its formatting. The list of writing is built when the panel opens and the first word is typed, never on a keystroke in the editor. Open or closed is remembered on a laptop (`pos:activity-notes-panel` in the device's storage); on a phone it always starts closed, since it would cover the writing. Choices (the owner's, 2026-12-03): this editor only; read, no quote or jump; all writing. Test: `tests/activity-notes-search-browser.cjs` (laptop and phone).

### 11.20 Where the day is (v0.9.116)

One rule, so the owner sees at a glance whether this is today and how far the day has gone: **grey is what already happened, pale is a day not yet come, full color is today from now on.** On today's schedule each row whose end has passed is grey (no color, a little faded), and a row turns grey when its end passes, with the day list's own 30-second tick; the current row (NOW) and those after it keep full color. Any earlier day is grey throughout; any later day is pale (its colors kept, washed out). The day list marks this itself, with the same today and now it uses for NOW: `data-pos-when` on the day (past, today, future) and `data-pos-past` on an ended row of today. The Calendar does the same: in Month a past day's chips are grey, in Week a past day's blocks and today's blocks that have ended (above the red now line) are grey, from its own minute tick. All styling is in `src/day-dim.css`. Gentle on purpose: text stays readable, and a dimmed row or block is in full color while pointed at, focused or edited. Choices (the owner's, 2026-12-03): grey rather than faded or folded; past grey and future pale rather than one dim for both or a tinted page; gentle; the Calendar too; no now line in gaps and no setting. Test: `tests/day-dim-browser.cjs` (laptop and phone).

### 11.21 The status line settles once (v0.9.120)

A save takes 10 to 50 ms, yet every one of them turned the status line yellow ("Saving locally… Keep this tab open.", the dot with it) and the active tab's badge to "Saving…" before anything could be read: four changes in the first second after opening, and a flash after each edit. One rule now, for the three places that show a save under way (the status line, the drafts' "Saving drafts on this device…" beside it, and a workspace tab's "Saving…" badge): **a pending state shows only once it has lasted half a second** (`STAGE2_PENDING_SHOWN_AFTER` in `src/session.js`). Saved and errors show at once, as before. What is shown stays true (§12.4, honest states): until the wait is over the line keeps the last settled state, which is also what it will show next, and the browser's unload guard protects the save meanwhile. A save that does last half a second shows with the same words as before and clears the moment it lands. `src/integration.js` (`stage2Status` gates, `stage2StatusRender` draws), `src/session.js` (`renderStatus`), `src/workspaces.js` (`update`). Choices: the routine's, after Q5 went unanswered by its date (2026-12-04); nothing new on the screen, nothing removed. Test: `tests/status-calm-browser.cjs` (laptop, and a phone with the CPU 4× slower: nothing flashes at open or after a routine save; a held-back save and a held-back draft write show after 0.5 s and clear at once).

### 11.22 Speak instead of typing (v0.9.121)

Every text field gets one microphone (`PersonalOSDictation`, `src/dictation.js`, `src/dictation.css`): a small round button in the corner of the field that has the cursor (single-line fields: at the right end; text areas and the long-notes editor: bottom right), kept above the phone's keyboard, never in number, time, address or password fields. Pressing it keeps the cursor where it was (the phone's keyboard stays up); it records until **Done** (✕ or Escape stop without writing), then writes what was said where the cursor was, with a space where needed, through the browser's own text insertion, so React fields (an entry's note) and the rich long-notes editor save it as typed text. Inside a modal dialog the microphone is placed in the dialog, which otherwise covers the page.

Nothing said leaves the owner's devices (the owner's choice, 2026-12-04, "even if that sacrifices accuracy"). The words are written by **Whisper large on the owner's computer** when it answers (whisper.cpp's `whisper-server` with `large-v3-turbo`, the OpenAI-style `/v1/audio/transcriptions`, reached from the phone through `tailscale serve` as Spirit reaches Ollama), otherwise by **Whisper base inside the page** (transformers.js 4.3.2 from jsDelivr, `onnx-community/whisper-base`: WebGPU with an fp32 encoder and q4 decoder, else WASM q8; about 120 MB, downloaded once only after the owner says yes, then offline; in a worker, freed two minutes after its last use, since phones close pages that hold too much). The computer gets a 16 kHz mono WAV made in the page, so it needs no ffmpeg. transformers.js assumes English when no language is given, so the page asks Whisper which language it hears first (its first decoding step, over all 99 language tokens) and then transcribes in that language. Whisper's silence and music markers are dropped; silence is not sent at all.

A recording is kept on the device (IndexedDB `personal-os-dictation`) from **Done** until its words are in the field: if the computer cannot be reached, the model is not downloaded, or the page is closed, it waits (**Try again**; after a reload the microphone carries a dot and offers **Write it here** in any field), and if the field closed meanwhile the words are offered to copy. While the microphone records or writes, Spirit waits as it does for typing (`PersonalOSWriting.speaking`). On an iPhone a page records only in a play-and-record audio session, and the app's sounds (`src/audio.js`) set 'playback' on every tap: while recording the session is held at play-and-record and given back after. Settings are per device: Spirit › Settings › **Voice to text** (Automatic: the computer first, this device otherwise; only the computer; only this device; off), the computer's address with Test connection, the page model's download, and the computer's setup.

Tests: `tests/dictation-browser.cjs` (a fake microphone, a stand-in computer; laptop and phone). `tests/dictation-model-lab.cjs`, outside the suite, runs the real page model from local files on a recorded speech sample (Whisper tiny wrote JFK's "ask not what your country can do for you" in 5 s, language found: English). Typing is unchanged: `tests/editor-typing-latency.cjs` (its row selector updated for the time stub) gives 16 to 40 ms from key to paint with and without the microphone, laptop and phone speed; at phone speed both builds sometimes show a 450 to 900 ms stall in single-line fields with no task on the main thread (7 of 10 runs before this change, 4 of 10 after), a headless Chrome effect. Not yet tried on the owner's iPhone 14 Pro Max (iOS 26 has WebGPU; WebGPU in a worker there is untested) nor with whisper.cpp itself.

**The microphone on an iPhone (v0.9.123).** Safari refuses the microphone while the page's audio session is `'playback'` ("AudioSession category is not compatible with audio capture"), and every tap sets `'playback'` (`src/audio.js`, so the timer's sounds play with the silent switch on), the ✓ that ends a recording included. v0.9.121 switched the session to `'play-and-record'` only after the microphone had started, so on the owner's iPhone a second recording in a row failed with that message (2026-12-04). The session is now switched before the microphone is asked for, and given back when the recording ends or cannot start. `tests/dictation-browser.cjs` stands in Safari's refusal and records twice in a row (it fails on v0.9.122).

### 11.23 Read aloud (v0.9.122)

The corner of an editor holds a **🔊** beside the microphone (`PersonalOSSpeech`, `src/speech.js`; the corner itself stays `src/dictation.js`, which now hosts both). Editors are where there are paragraphs to hear: the long-notes editor, text areas, any rich text box; one-line fields keep the microphone alone. The 🔊 reads what is selected in the editor (its label then says "Read the selection aloud"), otherwise all of it. While it reads, the corner shows **Reading** with **■** (Escape also stops); the corner comes back when it ends. Pressing it keeps the cursor, as the microphone does. Spirit waits while the OS reads (`PersonalOSWriting.speaking`), so its jobs do not compete with the voice on a phone.

Nothing read leaves the owner's devices, as for the microphone. The voice is **Kokoro** (82M parameters, Apache 2.0; chosen by the owner on 2026-12-04 among the open models: the best-rated model under 300M parameters on the open-weight Speech Arena, with a permissive licence for code and weights), run inside the page by the same transformers.js 4.3.2 as the microphone's Whisper (one library and one ONNX Runtime for both), in a worker (on the page if a worker cannot start), downloaded once only after the owner says yes, then offline, and freed five minutes after its last use. On a computer with a graphics chip the full model runs there (fp32, about 326 MB); elsewhere, phones included, the 8-bit model runs on the processor (q8, about 92 MB); the question before the download says which. The page turns text into speech in three steps: kokoro-js's English normalisation (numbers, times, years, money, titles), eSpeak NG's phonemes through phonemizer.js (1.2.1, from jsDelivr, loaded with the model), and Kokoro's own vocabulary from its config, then the model with the chosen voice's style. kokoro-js itself is not used: it pins transformers.js 3.

What is read is the text without its marks (Markdown, cloze braces, links, emoji), cut into sentences ("Dr." and "3.5" do not end one; a long one is cut at a comma), the first piece kept short so the first sound comes sooner; each piece is made while the one before plays (at most 12 s ahead) and scheduled back to back in Web Audio. Until Kokoro is downloaded (**Not now**), or if the owner chooses it, the device's **own built-in voice** reads, only a voice that is on the device (some browsers' voices are a cloud service). Settings per device: Spirit › Settings › **Read aloud** (Kokoro, the built-in voice, or off; eight of Kokoro's English voices, Heart by default; speed 0.8× to 1.5×; Hear it).

Measured (`tests/speech-model-lab.cjs`, outside the suite: the real model from local files, and Whisper tiny writing back what Kokoro said): 9/10, 13/13 and 12/13 words heard back on three sentences with a time, a title, a year and a price. On the sandbox's 2.3 GHz cloud processor, one thread (the hosted app is not cross-origin isolated, so ONNX Runtime has no threads), Kokoro q8 makes speech at about half real time, and the first sound of a short sentence comes after about 3.4 s: reading pauses between sentences on a processor that slow. A recent phone or laptop core is probably about twice as fast (an estimate from benchmark scores, not a measurement), so near real time there; a graphics chip is far faster. Not yet tried on the owner's iPhone 14 Pro Max or laptop. If the phone pauses, the levers are cross-origin isolation (threads; needs care with the cross-origin requests the app makes) or a smaller model. Tests: `tests/read-aloud-browser.cjs` (Kokoro stood in; laptop and phone). Typing is unchanged: `tests/editor-typing-latency.cjs` gives 16 to 48 ms from key to paint, laptop and phone speed.

**Ready ahead (v0.9.124).** The owner found the wait after 🔊 long and asked that the voice load when an editor opens (2026-12-05). Measured with the real model on the sandbox: the first sound came 9.3 s after 🔊 with nothing loaded (2.3 s loading Kokoro from the browser's storage, the rest making the first sentence; making speech takes about 2.3 s of work per second of speech on that processor). Now, when an editor gets the cursor, the corner calls `PersonalOSSpeech.warm`, which loads Kokoro into its worker, only if it was downloaded before and is still in the browser's storage (`transformers-cache`; if Safari cleared it, the next 🔊 asks again before downloading: never a download ahead). When the owner pauses (1.5 s after the last key or selection change), the first piece of what the 🔊 would read (the selection, or all) is made, keyed by its text, the voice and the speed; typing further on does not remake it, another voice does. The 🔊 then plays it at once: 0 ms to the first sound in the same measurement. Model runs go one at a time (a queue), and a piece made ahead that is no longer wanted when its turn comes is skipped. Kokoro stays loaded five minutes after its last use or load. Spirit › Settings › Read aloud now says how long the last reading took to start, whether its first sentence was made ahead, and how fast speech is made on that device (below 1× real time a reading pauses between sentences); this is how the owner's devices will be measured. Tests: `tests/read-aloud-browser.cjs` (section 9), `tests/speech-model-lab.cjs`.

The same `speak()` is the voice of review by voice in the Anki tab (§11.25). From the cursor, and the rest made ahead: §11.41.

### 11.24 An entry Spirit placed says where it came from (v0.9.123)

The row of an entry Spirit put in the day by itself used to say only "✦ added by Spirit": true, but not where it came from, so the owner had to open Activity to know. It now says in one phrase which recorded fact it came from, read from the entry's own record (`PersonalOSSpirit.placedFrom`): *from your rule "deep work after lunch"*, *from your calendar "Family"*, *from your to-do in Deep work · 2026-11-09 (note)*, *to continue your note of 2026-11-09*, *usual on Tuesdays: 5 of the last 8* (the habit's count from the day's ledger), *as you asked in Chat*, *from your note "…"* (a keep-in-mind note's guidance). A rule, calendar or to-do since removed is said so; a record that names nothing keeps "added by Spirit" and no more (principle 6: an inference labelled with what it is inferred from, never dressed up). The phrase follows the record: a renamed rule renames it. A long rule is cut to 48 characters in the phrase. `src/spirit-from.js` watches the day list from outside (no edit to `legacy/`), sets `data-spirit-from` on each marked row when rows arrive or days, rules or to-dos change, and the stylesheet shows it. The mark is now at the type scale's floor (12 px, 13 on a phone; it was 9.5 px) on a line of its own under the row's content, so on a phone it no longer sits over the 🗑 and 📝 buttons. Lesson from Muse (Inc., 2026-09-23): an explanation found later in a log is not the same as seeing the source where the thing happens. Test: `tests/spirit-from-browser.cjs` (laptop and phone).

### 11.25 Review by voice (v0.9.125)

Asked for by the owner on 2026-12-04: "Instead of me looking at the anki cards, I start the mode and it asks me questions in my deck and I answer, and it checks my answer, and tells me the answer, and I can tell whether it's good, hard, easy." Since v0.9.140 nothing is checked: the owner thinks, says the code word or taps, hears the answer and rates (§11.40). The phone, the thumb and "read again": §11.50. The owner's choices: an answer ends with a **code word**, never a pause ("I could be thinking about my answer"); image occlusion cards are said to be image cards and answered by hand; what is read after the answer is a setting. Use: docs/ANKI.md, "Review by voice".

Premises:
1. **The rating is the owner's.** A program can say whether the words matched the card; only the owner knows how hard recall was, and that is what Again, Hard, Good and Easy record. So the check is said and shown, never applied: a word Whisper got wrong cannot reach the schedule, and what the owner says or taps does exactly what the button does (`Session.answer`).
2. **Errors multiply** (Whisper's, then the check's), so every step expects something specific: the answer step knows the deletion it asked for; the rating step knows about twenty words; anything else is asked about, not guessed.
3. **The owner's cards are clozes with atomic deletions**, so the check is keyword verification with no language model: each word of the deletion is looked for among the words heard, by spelling (edit distance) or by sound (the consonants in order, voiced and unvoiced pairs folded: Whisper tiny heard "My Decaundria" for mitochondria, which counts as right), also across two or three heard words run together; extra words do not count against; at 85% alike on average right, at 50% close (half of a two-word answer), below not it, nothing heard unclear. Short words must sound exactly alike and count for less, so "praise" is not Paris.
4. **Whisper is never told the answer.** A prompt with the deletion would make it hear the answer whether or not it was said.
5. **One side talks at a time.** The microphone stays open for the session (opening it per answer costs a prompt and a delay on an iPhone), but what it hears while the OS speaks, and 350 ms after, is dropped, so the OS never answers itself.
6. **The iPhone's audio session** is set to `'play-and-record'` before the microphone is asked for and held for the whole session (`src/audio.js` leaves it alone meanwhile; Safari refuses the microphone in `'playback'`, §11.22), and given back at the end. The screen is kept awake (`navigator.wakeLock`), since a locked screen stops both the microphone and the sound. Untested on the owner's iPhone: with the microphone open, iOS may play through the earpiece (WebKit bugs 196539, 230902); AirPods avoid it.
7. **Waiting is the cost.** While the owner answers, the three verdicts ("Right.", "Close.", "Not quite."), this card's read-back and the likely next question (`ankiNextCard` on the queue without this card) are made ahead (`PersonalOSSpeech.warm`, which now keeps up to eight pieces), so the replies start at once.

The parts. `src/kernel/voice.js` (pure, `tests/kernel-voice.mjs`): `voiceCard` (what is said for card n: the front with "blank" and its hint, a deletion alone on its line not said; the answers, every place the deletion appears; the sentence with everything filled in; the extra), `voiceMatch`, `voiceCommand` (ratings and commands: repeat, more, previous, stop, pass; whole phrases first, then a single word alike by spelling; only pieces of four words or fewer), `voiceEnd` (the code word at the end, heard a little off), `voiceSegmenter` (speech starts after 80 ms above three times the noise floor, ends after 800 ms below it, 300 ms before the start kept, cut at 25 s; the floor follows the room while nobody speaks), `voiceResample`. `src/voice-review.js`: the microphone (a `ScriptProcessorNode` on the shared audio context, muted to the speakers), the pieces written by Whisper in order (`PersonalOSDictation.transcribe`, new: the computer when it answers, checked once a minute, else this device's model, asked for before its first download; English by default, a setting can detect the language of each answer, which is less sure for one word), the loop, and the strip under the review bar (what it is doing, what it heard, the verdict, Done, Pass, Stop, and its questions). A change the loop did not make (a tap, a key, an edit) is seen within 250 ms, and the loop follows it.

Measured (`tests/voice-review-lab.cjs`, outside the suite: real Kokoro saying answers and ratings, the sound through the segmenter and resampler, real Whisper **tiny**, the smallest; the phone uses base and the computer large): every answer was one piece; of five right answers three were checked right and two close, none not it ("Accidentative Fast Relations" for oxidative phosphorylation, "Tagali" for Kigali); three wrong answers were all not it; the four ratings were all understood; the code word was heard. Tests: `tests/voice-review-browser.cjs` (a real deck; Kokoro and Whisper stood in; sound fed to the segmenter; laptop and phone).

### 11.26 Adding saves at once; planned/unplanned gone; the lock on the row (v0.9.126)

The first of four steps that move everything an entry has onto its closed row, so the entry editor can go (the owner's plan, 2026-12-05: `claude/OS_entry_row_everything_outside_2026-12-05.md` in the project). The row control's small popover (`Stage2RowPop`, `src/row-pop.js`) is the time stub's editor look, placed under its button; `stage2PatchEntry` changes one entry of a day directly with a note that can undo it while the day is as it left it, the pin's way (§11.14).

**Adding saves at once** (`Stage2QuickAdd`, `src/quick-add.js`). Picking an activity for a new entry, with + Add entry or the + between two entries, saves it there and then through the form's own save (same checks, draft and closing as Save entry): it follows the entry above, with the length the activity had the last time it was logged (the nearest day on or before this one, the last entry of it that day; else the nearest later day; its requested length), or 30 minutes if it never was. Its times are then changed on its stub. **+ with…** beside the search keeps the form for several activities logged together: pick the first, then the others (Cancel there leaves the form with the first). An entry brought back from a carried-over timer still opens the form, since nothing is picked. A person's activity saves at once too; its row's 📝 stays red until the note is written.

**Planned/unplanned is gone**: the editor's ✓ Planned / ⚡ Unplanned, the ⚡ on a row and in Analytics' notes, and Analytics' Show: All / Planned / Unplanned (its three views always get all). Old entries keep `planned: false`; nothing is migrated, and new entries are saved planned. The ⏳︎ "not yet reconciled" mark (`pending`) is a different thing and stays.

**The lock** (`Stage2LockToggle`, `src/entry-lock.js`). A locked entry's stub shows 🔒 where an entry shows its 📌 (it always keeps its time, so its pin was never a switch). Among the row's buttons a faint 🔓 locks the entry where it is, pinning it at the start it shows; a 🔒 opens the small popover that asks for "unlock" to be typed, then unlocks it, and it stays pinned (the 📌 unpins it). Escape or a click elsewhere leaves it locked; the note that follows can undo either. A click on a locked entry still asks for "unlock" before its editor opens. Test: `tests/row-quick-add-lock-browser.cjs` (laptop and phone); the tests that added entries through the form use + with… (`activity-search`, `insert-start`, `timer-auto`, `entry-close-ask`, `dictation`, `read-aloud`, `writing-quiet`).

### 11.27 The note and the price, on the row (v0.9.127)

Step two of four (§11.26).

**The note** (`Stage2RowNote`, `src/row-note.js`). A click on an entry's row, anywhere but its stub, its name and its buttons, or Enter on the focused row, writes its note in place under the name: Enter or a click elsewhere saves, Escape leaves it as it was, nothing changed saves nothing, and a click on the same row that ends the writing does not start it again. Saving calls the day's `onEdit` in its short form, as the stub's editors do, so validation, Ctrl+Z, the question about recurring entries and the auto-start clock apply. A locked entry's note is written without unlocking, so the locked rows' "✎ note" and the panel it opened under the row are gone; its times still ask for "unlock". With a mouse, an empty note line says "Add a note" while the pointer is on the row. The field is one line for dictation (`data-one-line`: the 🎙 alone, no 🔊) and leaves room at its end for the 🎙. The long notes' editor opens from a small ⤢ at the end of the note line (`Stage2ActivityNoteButton`, solid when long notes are written; its label still begins "Open editor"). Until the activity's own popover (step three), the entry's editor opens from its name (`[data-pos-name]`, "Edit entry: …"); Spirit's "Edit" and `openEntry` click it, and the phone layout keys on `.pos-entry-row` instead of the row's old "Edit entry" label.

**The price** (`Stage2Price`, `Stage2PriceButton`, `src/row-price.js`). A price is for the budget: the row never shows an amount, not in a tooltip or to a screen reader. Among the row's buttons a "$" is faint without a price and solid with one ("Add a price" / "Price set: open it"). Its popover (`Stage2RowPop`) holds, per expense, an amount, a budget category (the leaves of `expense-tax`, "Parent › Child") and an optional item note, "+ item" for several, and their total when there are several. A new price's category is the one this activity's last price had (the nearest day on or before, then later), else `expense-default`. Enter or a click elsewhere saves, Escape does not; an amount that is not a number cannot be saved. It is written to the entry's own fields (`expenses`, `cost` as their total, `categoryId` when there is one item), the editor's and the budget's, directly with `stage2PatchEntry`, so the note that follows ("Price saved to Food › Restaurants.", "2 expenses saved to …", "Price removed from Lunch.") names where it went, never how much, and can undo it. Clearing every amount removes the price (`expenses` deleted, `cost` and `categoryId` null). A locked entry's price is set without unlocking. Test: `tests/row-note-price-browser.cjs` (laptop and phone); `timer-auto` and `writing-quiet` write the note on the row.

### 11.28 The activity, on the row (v0.9.128)

Step three of four (§11.26). A click on an entry's name, or Enter on it, opens a small popover (`Stage2RowActivity`, `Stage2ActivityPop`, `src/row-activity.js`; the row says its name was pressed with a `pos-row-activity` event): the activity's place in the taxonomy, a search to change it, and the activities logged together with it. A locked entry's name asks for "unlock" first, as its times do.

Changing the activity saves at once through the day's `onEdit` (long form, everything else unchanged), so validation, Ctrl+Z and the question about recurring entries apply.

**Logged together** (`Stage2Together`). Entries that share a `groupId` split one block of time, the first holding its start, as "+ Log together with…" has always saved them. The popover lists the parts with their share in fifths of the block (each later part rounded, at least 1/5; the first has the rest). "+ with…" adds an activity to the block with 1/5, taken from the largest part (at most five parts); − and + move a fifth between a part and the first one; ✕ gives a part's time back to the first, and a block left with one part is no longer a block. The block's length never changes, so nothing else in the day moves. An entry that was alone becomes the first part of a new block, so any entry can now be logged together, not only a new one. These changes go to the day directly (`stage2PatchDay`) with a note that can undo them. The popover's "All fields…" opens the entry's editor until it goes (step four); Spirit's "Edit" and `openEntry` open it through a `pos-row-editor` event. A row popover now also closes with Escape when the button that had the focus was removed. Test: `tests/row-activity-browser.cjs` (laptop and phone); `entry-close-ask`, `split-insert`, `pill-adjust` and `row-note-price` reach the editor through "All fields…".

### 11.29 The entry editor is retired (v0.9.129)

Step four of four (§11.26): everything an entry has is on its row, so no click opens an editor any more. The row writes the note (§11.27), the name opens the activity and the activities logged with it (§11.28), the stub the times and the pin (§11.17, §11.14), the buttons the price, the lock, the timer, duplicate, split, move and remove, and the ⤢ the long notes.

- The day no longer opens or restores an entry's editor: `We` only brings the entry into view, and the day's session starts with no open editors or duplicate drafts (ones saved by an older version are not restored).
- **Unlocking unlocks.** A click on a locked entry's times or name still asks for "unlock" ("Type “unlock” to unlock it."); typing it now unlocks the entry (`Stage2LockToggle.unlock`, the 🔒's own path) instead of opening its editor once. It stays pinned, and the note that follows can undo it.
- **Logging together is on the name only.** The "+ with…" beside the Add search (v0.9.126) is gone: add the entry (it saves on pick), then "+ with…" in its name's popover.
- **Carried-over time** ("1h 30m carried over from the previous day · Log it →") is logged at the start of the day at once, as the form's Save entry did, instead of opening a filled form.
- **Duplicate** has no draft form: a copy that cannot be placed is said in the day's toast ("Duplicate not saved: …") and nothing is saved.
- **Spirit**: `openEntry` opens a to-do's note on its row (`pos-row-note`), or the long notes as before; "Edit" on a "Did it happen?" card brings the entry's row to the keyboard (`pos-row-editor`).
- The row's note field is as tall as the 🎙 that sits inside it (30 px, 38 by touch), and is made anew for each writing (`Stage2RowNoteField`), so it always starts from the saved note.
- On a phone the row's buttons take 4 px less padding each, so a row logged together keeps its seven buttons and its 🔗 on one line under the text.

The new-entry form remains only as the activity search. The editor's code in the bundle (`or`'s fields), `Stage2DuplicateDraft`, `Stage2CloseAsk` and the editors' auto-save sweep (`Stage2EntryForms`) are unreachable for existing entries and left in place. Test: `tests/row-editor-retired-browser.cjs`; `tests/entry-close-ask-browser.cjs` is retired with what it tested. `dictation`, `read-aloud`, `timer-auto`, `writing-quiet`, `pill-adjust`, `split-insert`, `activity-search`, `row-quick-add-lock`, `row-note-price` and the latency scripts use the row.

### 11.30 The pill's answers say what they did, with Undo (v0.9.130)

An answer on a "Did it happen?" card in the Spirit pill (✓ Yes, ✕ No, "Save, it happened") leaves the one note at the bottom of the screen, the same one 🗑, the lock, the price and logging together use, with **Undo**: "Removed Deep work, 9 AM – 10 AM: it did not happen.", "Exercise, 11 AM – 11:45 AM: happened.", "Deep work saved as 7:30 AM – 8:45 AM: happened." Undo is the batch's own (`PersonalOSSpirit.undoBatch`), the one Spirit › Activity's "Undo these changes" already offered, so a planned entry answered away comes back exactly as it was and still to confirm; a second Undo of the same answer says "This was already undone." Before, ✕ No removed the entry with nothing said and the only way back was the Activity tab (§12.4: one way back for every direct edit, on every device). The journal line is unchanged. The card's own lines ("Planned, not confirmed. Did it happen?") are at the type scale's floor, 12 px, 13 on a phone (§12.1; they were 11.5). `src/spirit.js` (`said`, in the day strip), `src/spirit.css`. Test: `tests/pill-answers-undo-browser.cjs` (laptop and phone).

### 11.31 Relationship notes in the long notes' editor (v0.9.131)

A person's entry (an activity of the Relationships bucket) has one writing, the long notes' editor's (the ⤢). The row's 📝 and the panel it opened under the row are gone. The owner's choices, 2026-12-06: one writing; an old entry's note and long notes are joined; the ⤢ is red until written; the Notes panel lists the person's whole log; red from the start, and a past row stays grey like the rest of the past (§11.20), its ⤢ bold and red on hover.

- **One writing, two places.** What is written in the ⤢ is the entry's long notes (`longNote`, rich) and also its relationship note: the plain text (`reviewPlain`) is saved as `relationshipNote`, `noted` and the entry's dated block `[day HH:MM]` in the person's log (`node-notes`, which Taxonomy's 📓, Review and Spirit read), in the same commit as the long notes (`ActivityNotes.save`, with `RelationshipEntryNotes.plan`, the 📝's own rules: the entry's block replaces the one it wrote, or the old one found for it by day and time, and moves with the entry to another person). Emptying the writing takes the block away. These saves add nothing to the day's Undo, as long notes never did (the editor has its own Undo). On *With Spirit* this log is Spirit's standing instructions, so writing in the ⤢ of a With Spirit entry instructs Spirit (§11).
- **Old entries.** A relationship note written with the 📝 that is not yet the entry's long notes (`RelationshipEntryNotes.unjoined`, legacy notes found by day and time included) is shown first in the editor, then the long notes. Nothing is saved by opening: the first change saves both as one writing and replaces the old block.
- **The red ⤢** (`Stage2ActivityNoteButton`, `needs-notes`, `var(--red)`): on a person's row while nothing is written, neither in the ⤢ nor with the old 📝 ("Notes needed: write about Mom"). The row says the activity is a person (`person`, its node's bucket, as the 📝 did).
- **The Notes panel** (§11.19), with an empty search, lists for a person "Past notes about Mom" (`RelationshipEntryNotes.history`): the log's undated text first (written in Taxonomy before any dated block), then newest first the earlier entries of the person (quick note, a note not yet joined, the long notes with their formatting) and every block of the log that is no entry's (written in Taxonomy, Spirit's quick notes, old notes whose entry is not known), dated on or before this entry. A block that is an entry's shows with that entry only, and this entry's own block not at all. Other activities' panels are as before.
- **Each once.** Review's list of writing (`PeriodReview.writing`, so Review and the panel's search too) leaves out a log block that repeats its entry's long notes, and the block of the entry being written (`RelationshipEntryNotes.mirrored`).
- **To-dos.** A `[]` line written in a person's ⤢ is in the long notes, the relationship note and the log; the scan's twins keep it one to-do, and ticking writes all of them. Opening its source from Spirit now opens the ⤢ for any writing of an entry's long notes or relationship note (`writingField`), whose label says "(long note)".

`Stage2EarlierRelationshipNotes` is removed (its old notes are in the panel); the 📝's state in the day (`Ee`, `De`) and `onAddPersonNote` are left unreachable in the bundle. A 📝 draft left unsaved by an older version stays in the session's drafts and backups. Test: `tests/relationship-notes-editor-browser.cjs` (laptop and phone).

### 11.32 The models on an iPhone (v0.9.132)

On 2026-12-05 the owner's iPhone went blank and reloaded the app while getting Whisper ("it goes blank and reloads the OS without downloading the model"). The likely cause is public: on Safari 26 (every browser on an iPhone is Safari underneath), transformers.js loads ONNX Runtime's *asyncify* WebAssembly build, and WebKit's optimizing compiler then makes the page's memory grow, often after the work is done, until iOS ends the page and reloads it (onnxruntime issue 26827; WebKit bug 304810, still open on iOS 26.6; the growth rises with the number of runtime instances, and the app runs two, Whisper and Kokoro). The plain build is reported stable, on the processor only.

So on WebKit (an iPhone or iPad, or Safari on a Mac; told by the user agent) both models load ONNX Runtime's plain build (`ort-wasm-simd-threaded.mjs` and `.wasm`, the same version transformers.js bundles, from jsDelivr) and run on the processor, never the graphics chip: Whisper base 8-bit, Kokoro 8-bit (92 MB; the question before the download says so). Elsewhere nothing changes. Checked with the real models as an iPhone's Safari (`SPEECH_UA=iphone node tests/voice-review-lab.cjs`): only the plain build is fetched, and the results are the same as before (3 of 5 right answers right and 2 close, 3 of 3 wrong answers not it, 4 of 4 ratings, the code word).

A load that stops the page cannot report itself, so each load leaves a mark (`pos:model-loading:whisper`, `pos:model-loading:kokoro`) that a load ending well removes. A mark found at start (less than six hours old) is remembered, and the next question before that download says it: "Last time, loading it stopped the page; it now loads the lighter way", or, if it already was the plain build, that the device may not have the memory for it and the computer's Whisper works instead. Tests: `tests/ios-runtime-browser.cjs` (WebKit told apart by user agent: iPhone Safari and Chrome, Mac Safari; Mac Chrome not; both engines asked for the plain build; the mark said once and cleared).

Not yet tried on the owner's iPhone. If it still stops there, the next steps are one worker for both models (one runtime instance instead of two) and Whisper tiny on the phone.

### 11.33 Every card ready before the session (v0.9.133)

Asked for by the owner on 2026-12-06: "We need to make everything fast. … the voice reads instructions. Can these just be recorded and ready to be played. … can we have the voice for each card being recorded once it's played once? … EVEN that first time, given I review cards every day in the morning … a task at night might be to prep … for the following day? All that has to stay flexible to card change." The owner's choices: prepared on both devices (the computer overnight, the phone filling gaps while the app is open); a short cue to start ("Review by voice."), the full instructions only the first time; every due card in every deck; 50 to 150 cards a day.

Premises:
1. **What Kokoro says depends only on the words, the voice and the speed** (and the model's version). So a piece made once can be kept and played any number of times, under a key that is a hash of those four. A card whose text changes has other words, so another key: nothing has to be told that a card changed, and the old piece, no longer asked for, is swept away. That is the flexibility to card change.
2. **A kept piece needs no model.** It plays in milliseconds, without loading Kokoro, without asking to download it, so a reading whose pieces are all kept starts at once (in the test, with Kokoro stood in by something that takes 1.2 s a piece and not even loaded, a kept reading was playing 41 ms after the tap). Kokoro is loaded, or asked for, only for a piece that is missing.
3. **What a session will say is known the night before.** The question and the read-back of every card that Anki's queue will show today and tomorrow (`ankiBuildQueue` for each top-level deck, with each day's timing and limits), and the phrases every session says (the start, the first instructions, the verdicts, the prompts). Tomorrow is planned as it stands now; cards answered today move, so the plan is made again every ten minutes on a computer and every minute on a phone's Anki tab.
4. **Making speech is the slow part** (about 2 s of processor work per second of speech in the sandbox; a phone's processor is slower, a computer's graphics chip much faster), so it is done where and when it costs nothing: on a computer whenever the OS is open and the owner is not typing, a hidden tab included, so overnight; on a phone only while the Anki tab shows, and while nobody types. Since v0.9.138, "not typing" is "not using the OS": any key, click, tap or drag pauses it (§11.38).
5. **Not during a session.** Whisper and Kokoro would share the processor and every reply would come later; a session readies only its next steps, as before (§11.25, premise 7). Preparing resumes a minute after the session ends.
6. **Size is bounded.** 16-bit sound at 24 kHz is about 48 kB a second; a card's question and read-back, about 10 s, about 0.5 MB; 100 cards a day, about 50 MB. The store keeps at most 300 MB: pieces not heard for 45 days go first, then the least recently heard, down to 80%; the fixed phrases never. The browser is asked to keep the store (`navigator.storage.persist`).

The parts. `src/speech.js`: the store (`personal-os-speech` in IndexedDB, one record per piece: key, its first words, voice, speed, rate, `pcm16` sound, size, when made and last heard, fixed), `read()` playing kept pieces and keeping the pieces it makes, `warm()` keeping what it makes ahead, `prepare(texts)` (one piece at a time, in order, waiting while the OS reads and while its caller says to; a piece being made is one a reading waits for, not makes again; never a download), `kept(texts)`, `load()` (a tap's download), and in Spirit › Settings › Read aloud "Kept on this device: N pieces of speech (M MB)" with **Clear**. `src/kernel/voice.js`: `voicePlan` (the cards due today and tomorrow and their texts; a card due on both days once; image cards with nothing of their own), `voiceBack`, `voicePhrases`, `VOICE_VERDICTS`, and the segmenter's pause set per step. `src/voice-review.js`: `Prep` (the plan, the fixed phrases first then the cards, the waits above) and the line under the decks ("🎧 Voice ready: today 84 of 120 cards, tomorrow 30 of 95.", what it is doing, **Prepare now**, **Stop**); a setting, "Automatically" or "Only when I press Prepare now".

Shorter waits in a session: a rating is one word, so a pause of 450 ms ends it (800 before); an answer ends with the code word, so its pieces are cut after 600 ms. "Um" before a rating, now cut apart from it, is no longer taken for a wrong word.

Tests: `tests/voice-prep-browser.cjs` (a real deck, Kokoro stood in: the line and its counts; the phrases then the cards made on their own and kept, the phrases for good; a session afterwards plays everything from the store with Kokoro not even loaded; an edited card made again, and only it; a card due tomorrow; waiting while typing; "Only when I press Prepare now", the tap's download, Stop; a phone only on the Anki tab), `tests/read-aloud-browser.cjs` section 10 (a kept reading plays with no model and no question; a changed sentence or another speed made anew; Clear), `tests/kernel-voice.mjs` (the plan, the read-back, the phrases, the shorter pause).

Next: the phone gets what the computer made, through the owner's Supabase storage (§11.34).

### 11.34 The computer prepares, the phone takes (v0.9.134)

The owner's choice of 2026-12-06: the computer prepares overnight and sends the audio to the phone through Supabase storage; the phone fills the gaps while the app is open.

Premises:
1. **A piece's key names its sound** (§11.33, premise 1), so a piece made on one device is right on any device that reads with the same voice and speed: the phone can play what the computer made without knowing anything else about it, and a key never needs a new sound (nothing is updated, only added and deleted).
2. **The computer is where speech is cheap to make**, and the phone where it is fragile (§11.32: the model may not fit in an iPhone's memory). So a phone that takes everything from the computer need not download or run Kokoro at all.
3. **The bytes are the cost of sending**: 16-bit sound is about 48 kB a second; 4-bit IMA ADPCM (`voiceClipPack`, in the kernel) is a quarter of that, about 12 kB a second, about 12 MB for 100 cards' question and read-back, and close enough for a voice (38 dB signal to error on a voice-like test sound). The phone keeps it as 16-bit sound once taken.
4. **Only the owner reaches them.** A private bucket, `pos-voice-clips` (migration 049): one object per piece, `<owner id>/<key>.clip`, at most 1 MB, binary only; insert, read and delete only in the owner's own folder, by an account in `pos_private.owner_access`, and only well-named pieces; no updates; restrictive guards keep the bucket the owner's whatever other policies are added (as for the companion files, migration 023).

How it runs (`Prep.start` in `src/voice-review.js`, `shareDown`, `shareUp` and `sharePrune` in `src/speech.js`): first, any device signed in takes the pieces of today's and tomorrow's plan that the server has and it lacks (one listing of the owner's folder, then six downloads at a time); then it makes what is still missing (§11.33; a phone only if Kokoro is already on it, or on a tap); then a computer sends the planned pieces it made and has not sent (three at a time; one the server already has counts as sent), and once a day deletes from the server the pieces no longer planned and older than two days. A phone looks a few seconds after it opens and each time it shows again, before the owner reaches the Anki tab, and takes what is there even if it has never used review by voice; a computer looks every ten minutes, as before, and sends within the hour what it made. The line under the decks says what came from the computer, that the server needs migration 049 when the bucket is missing, and that the devices read differently when the server has pieces but none of this phone's (the voice, the speed and what is read back are each device's own settings; keep them the same on both).

Tests: `tests/voice-share-browser.cjs` (a computer and a phone, Storage stood in by an in-memory bucket answering as Supabase does: each piece sent once, named and packed as above, as the owner; the phone, without Kokoro, takes them when it shows; its whole session, first instructions included, from what was sent, with no question and Kokoro never loaded; another speed takes nothing and says why; the daily deletion; the missing bucket; signed out, nothing sent), `tests/voice-clips-policy.mjs` (the policies, against the test database: the owner alone, in their folder, well-named pieces, no updates; another account and nobody signed in reach nothing), `tests/kernel-voice.mjs` (the clip format).

Deploy: apply `supabase/migrations/049_voice_clips.sql` in the SQL Editor (the check query, `docs/check_installed_migrations.sql`, then says "049 voice clips: true"). Until then everything else works; the phone simply takes nothing. Applied to production on 2026-12-07 (§11.40).

### 11.35 The seam between two entries (v0.9.135)

Asked for by the owner on 2026-12-06: "when entries follow each other and the following one is unpinned or non locked I want to be able to drag the end of the previous entry to take time in the following entry, seeing in real time how the duration and start and end times of both are changing." The owner's choices: a grip on the seam between the two cards (not the end time itself); only where the next entry is unpinned; both ways.

Premises:
1. **An unpinned entry starts where the one above ends** (`PersonalOSKernel.plan`), so that end and its start are one minute, the seam. Moving it moves both; the next entry's end stays, so its length changes by as much as the first one's, the other way, and nothing else in the day moves.
2. **A pinned or locked entry keeps its own time**, so there is no seam above one: the grip sits only between an entry that is not locked and the next one when that one has no pin (and so no lock). The entry above may be pinned: it keeps its start and its pin.
3. **The day list's rows are all one height**, so the drag has no time scale of its own: one pixel is one minute (an hour is about the height of a row), in 5-minute steps of the clock, each entry keeping at least 5 minutes. (Three pixels a minute since v0.9.139, §11.39.)
4. **What it would do is what the day's plan says it does.** On release the whole day is planned again with the two new lengths; if anything other than the two entries would start or end elsewhere (an old locked entry with no start of its own sits where the lengths before it add up to), nothing is saved and the note says which entry would have moved.

The grip (`Stage2Seam`, `src/seam-drag.js`, `src/seam-drag.css`) is rendered by the day list above each row, a small bar centred on the stubs' column straddling the gap between the cards. With a mouse it shows while either card is pointed at; on a touch screen it is always there, faint and taller, and does not scroll the page. While it moves, both stubs show their new start, length and end (`Stage2Seam.use`, read by `Stage2TimeStub`; only those two rows render again), the values that change ringed, both rows in full color even when past; nothing is saved until release. On a touch screen a chip above the finger repeats both entries, which the finger covers: "Writing 9 AM – 10:30 AM · 1h 30m / Meetings 10:30 AM – 11 AM · 30m". Releasing writes both lengths at once (`durationMin`, `requestedDurationMin`; starts and pins untouched) with `stage2PatchDay`, and the note that follows, "Writing now ends at 10:10 AM (1h 10m); Meetings starts then (50m).", can undo it. This day only: like logging together (§11.28), it does not ask about a recurring series. Escape while dragging, or letting go where it started, changes nothing. The grip is a focusable separator ("End of Writing, start of Meetings", its value the time and both lengths): the arrow keys move it by 5 minutes, Enter or leaving it saves, Escape cancels, as in the stub's editors. A click on the end time still opens its editor (§11.17). Test: `tests/seam-drag-browser.cjs` (laptop and phone, by touch).

### 11.36 The seam beside locked and pinned entries (v0.9.136)

Asked for by the owner on 2026-12-07: "If the entry before or after is lock[ed] the drag should still be there but never allow the drag to impinge on the start / end time of the pinned entry." Until then (§11.35) the grip sat only between an entry that is not locked and the next one when that one had no pin. The owner's choices: below a locked entry the entry after starts later and is pinned there, leaving a gap; a pinned entry below is treated as a locked one (its start never moves); and a pin never moves, even one the grip made.

Premises:
1. **A locked entry keeps its start and end; a pinned entry keeps its start.** The grip never moves them, so each seam moves only what can move and stops where it meets one.
2. **An entry that follows the one above starts where that one ends.** To start later it needs a start of its own, a pin.
3. **The entry below keeps its end, so nothing else in the day moves**, checked against the whole day's plan as before.

Four kinds of seam, from the day's plan (`Stage2Seam.pair`, its `mode`):
- **both**: the entry above is not locked and the one below has no pin (§11.35). The end above and the start below move together.
- **above**: the entry below is pinned or locked. Only the end above moves, from 5 minutes after its start up to that start, never past it. Up shortens the entry above and leaves a gap; down fills a gap up to the pinned or locked start. An end already cut short by a locked entry can only shorten. A pinned entry pushed later than its pin by the entry above has no grip (the end above is already past its time).
- **below**: the entry above is locked and the one below follows it. Only the start below moves, down from the locked end to 5 minutes before its own end. The entry below gets shorter, a gap opens after the locked entry, and the entry below is pinned at its new start (premise 2).
- **None**: locked above and pinned below, or both locked. Nothing can move, so there is no grip, even when the grip itself made that pin. To close such a gap, unpin the entry below with its 📌.

While it moves, only the entry that changes shows new times and is ringed; the pinned or locked one stays as it is. On a touch screen the chip names it with its 🔒 or 📌 ("🔒 Gym 12 PM – 1 PM · 1h"). The grip's label and the note say which kind it is: "End of Meetings (Reading keeps its time)", "Meetings now ends at 10:40 AM (40m); Reading keeps its time (11 AM)."; "Start of Reading (Gym is locked)", "Reading now starts at 1:15 PM (15m), pinned there after the locked Gym." Test: `tests/seam-drag-browser.cjs`.

### 11.37 The pill's place is held (v0.9.137)

Seen on the daily Muse walk (2026-12-07), category 1 (the first second of opening the app): Spirit starts a beat after the day is drawn (it checks every half second whether the workspace is ready), and the pill then pushed the whole day down by its row, about 39 px, 0.6 s after opening on the laptop and 0.8 s on a phone (layout shift 0.018 and 0.022). Every entry moved under the eye or the finger.

Premises:
1. **The pill always comes.** Once Spirit has started, the day's pill stays even when nothing is left to see (it does not vanish under the hand), so its row can be held before it starts.
2. **A control that is seen must work** (v0.9.111). What holds the place is not shown, not read out and holds no button.
3. **A pill dragged elsewhere takes no row** (it is placed over the screen), so then nothing is held.

Until Spirit has started, `Stage2SpiritDay` draws an empty pill of the same size (`section.sp-day.sp-day-hold`: the same toggle and ✎ shapes, `visibility:hidden`, `aria-hidden`); when Spirit starts, the pill takes that place and fades in over 0.15 s (none with reduced motion). Measured in the built app with a day of four entries: nothing in the day moves at open, laptop and phone (CPU 4× slower). Test: `tests/pill-hold-browser.cjs`.

### 11.38 The voice is prepared while the OS is left alone (v0.9.138)

Asked for by the owner on 2026-12-07: "When I'm not doing anything in the OS and it's open, Anki needs to continue prepping the audios. As soon as I get in to do something like creating activities, writing..., it needs to pause." And: "a button for me to start/pause when I want." Until now only typing in a text field paused it (§11.33), and after a pause it could wait up to ten minutes for its next look.

The owner's choices (2026-12-07):
- **What pauses it:** a key or an input anywhere in the OS, Spirit's window included, and a click, a tap or a drag. Scrolling and a mouse passing over the window do not.
- **When it goes on:** a minute after the last such action (the same minute Spirit waits after typing, §11.16).
- **The buttons:** in the Anki tab only, on the line under the decks. **▶ Start** prepares now and keeps going while the owner works, until everything is ready or Pause. **⏸ Pause** stops it, and nothing starts on its own on this device until Start, a reload included (since v0.9.151 for an hour, then it goes on by itself: §11.51).

Premises:
1. **Using the OS is an action, not a presence.** A window left open with the pointer resting on it, or scrolled through, is not being worked in; a key, a click, a tap or a drag is. So moving the mouse and scrolling never pause it.
2. **Only the owner's own actions count.** Events the page makes itself (`isTrusted` false) never do.
3. **A finger is a tap or a drag only once the browser has not taken it as a scroll.** A touch counts when it is lifted (a scroll ends in `pointercancel`, never `pointerup`), or once it has moved for a quarter of a second without being cancelled (a drag the page handles, such as the seam's grip). A mouse counts when pressed (not on a scrollbar) and while it drags.
4. **A hidden page is not being used**, so busy ends at once when the page is hidden (another tab, minimised), as writing does.
5. **A piece already being made is finished.** Stopping Kokoro mid-sentence means ending its worker, and reloading it costs more than the sentence (seconds, from the browser's storage); worse, the editor's ready-ahead (§11.23) would reload it the moment the owner clicks into an editor. So the pause falls between pieces: a sentence on the graphics chip is well under a second, on the processor a few seconds.
6. **Waiting is cheaper than starting again.** A run that meets the owner at work waits where it is (checking every half second) and goes on by itself when busy ends; a run is now started even while the owner works, and waits. When no run is going, the end of busy itself starts a look (counting afresh, since cards may have changed), so nothing waits for the ten-minute look.
7. **Sending waits too; taking does not.** Sending to the phone reads every kept piece (§11.34), which the owner would feel; taking is light and is what makes the phone ready before a session.

The parts. `src/busy.js`, `PersonalOSBusy`: `active()`, `left()`, `since`, and the `pos-busy` event (`detail.busy`); it is separate from `PersonalOSWriting`, which only Spirit's jobs wait on and which leaves Spirit's window out. `src/voice-review.js`, `Prep`: `blocked()` (why a run does not make speech here: a session, or a phone's other tab) and `waiting(tap)` (that, or busy, or typing); `start({tap})` (Start during a run that waits makes it go on while the owner works); `pause()` (saved as `paused` in the device's review-by-voice settings); `stop()` (the setting "Only when I press Start", no pause); the line's states: "Preparing: N pieces of speech left (waiting while you use the OS; it goes on a minute after you stop)." with Start and Pause, "(going on while you use the OS)" after Start, "Paused: nothing is prepared on this device until you press Start." with Start. `src/speech.js`: `shareUp` takes `pause`. A hover rule of the Anki tab had made the dark button (Start, and Prepare now before it) light grey under the pointer; it keeps its colour now.

Tests: `tests/voice-prep-browser.cjs` (the minute set to 1.5 s and the ten-minute look off: moving the mouse, scrolling and the page's own events do not count, a key in Spirit's window does; a run waits while the owner clicks, shows Start and Pause, goes on by itself, and stops before the next piece at the next click; a card edited while the owner works is prepared once they stop; Start goes on through clicks; Pause stops and holds across a reload until Start; on a phone a tap counts and a finger's scroll does not), `tests/voice-share-browser.cjs` (its minute shortened).

### 11.39 Now in the time editor, a finer seam, and now's fill follows it (v0.9.139)

Asked for by the owner on 2026-12-07: "When I click to modify the end time / start time of an entry that has not yet passed yet the default should be the current time. Also for the drag, when I click on it, I want the length to get longer so I can have more flexibility in how long I want it in terms of time. And the current time fill needs to follow as I'm dragging, not wait until I'm done and then adjust."

The owner's choices (2026-12-07):
- **Which entries open on now:** only the entry happening now, Start and End both. Past entries and entries to come open on their own times (an end of now would land before a later entry's start, which the editor reads as the next day).
- **What keeps the filled-in now:** Enter or Save. A click elsewhere, or on the value again, keeps it only if a time was typed, so opening one to look changes nothing. Everywhere else a click elsewhere still saves (§11.17).
- **To the minute:** 10:42 is 10:42, not rounded.
- **"Longer" is finer:** each 5-minute step of the seam takes more travel, so a time is easy to land on (chosen over reaching past the next entry, a card that stretches with the finger, and a faster scale).

Premises:
1. **On the entry happening now, a new start or end is most often now** ("I started now", "I'm done now"), and the editor already shows where it lands before anything is saved.
2. **Opening an editor is not a decision.** Before, opening and leaving without a change saved nothing; with now filled in, a click away would have changed the entry. So only Enter or Save, or a typed time, keep it.
3. **The fill shows now inside the entry's own times**, so while those times move it must move with them, and go to the entry now falls in if the seam crosses it.
4. **A row is about 76 px on a laptop, 85 px on a phone**, so three pixels a minute makes a step 15 px and an hour about two and a half rows. Reach is the price: one drag across a phone's screen is about two hours; longer changes take a second drag or the stub's editors.

The parts. `src/time-stub.js`: `Stage2TimeStub.nowMin(dateKey)`, now as a minute of that day (past 1440 after midnight, before the day start) or null when it is not today, read when an editor opens; the editor's value starts there when the entry is happening (start before now, end after), with "Filled in with the time now (its end is 10:30 AM)." under the field until a time is typed; `changed` compares with the entry's own time; the click-away save skips an untouched now. While a seam moves, the stub works out from the moving times whether it is happening and how full it is, and its fill has no transition (`src/seam-drag.css`). `src/seam-drag.js`: `PX` 3; each moving row carries `now`; `Stage2Seam.useNow(date)` gives the day list `{id: true or false}` for the moving entries whose being now differs from the day as drawn, so the card's NOW, border and glow follow too, and the day list is drawn again only when an entry crosses now (`legacy/stage1-patched-before.js`, the row's `v`).

Tests: `tests/time-stub-browser.cjs` section 11 (at 10:17, on Reading 10–10:30: End and Start open on 10:17; untouched, a click elsewhere or on the value again saves nothing; Enter ends it at 10:17; Save pins it at 10:17; a typed time saves on a click elsewhere; an entry over and one to come open on their own times), `tests/seam-drag-browser.cjs` (the scale: a step at 7.5 px, the next at 22.5 px; section 14, at 9:40: held at 10:30 Writing fills 44%, at 9:30 Meetings fills 11% with NOW and the glow, back at 10:10 Writing again, Escape restores; every distance in minutes times `PX`).
### 11.40 Review by voice without the check (v0.9.140)

Asked for by the owner on 2026-12-07, after using it: the phone was still slow, and "let's make it simple for now. I decide if I know it or not. So the only thing it listens for is 'final answer' or tapping the screen and it reads the correct answer and I say good, hard…". The same day migration 049 was applied to production: its bucket had never been created, so the phone had taken nothing from the computer and made every question itself with Kokoro on its processor (§11.32, §11.34).

Premises:
1. **Knowing whether one knew it is the owner's**, as the rating is (§11.25, premise 1). So nothing is checked, said or shown: no verdict, and no Done or Pass (a tap does both).
2. **While the owner thinks, only the code word matters**, and Whisper's cost does not shrink with short sound: its encoder always works on 30 seconds (shorter sound is padded with silence) and keeps nothing from one call to the next, and each word it writes is one more step. So while the owner answers, Whisper is given only the last 3.5 seconds before a pause (1.5 s and 0.6 s a word of the code word, if that is longer), and pieces heard while it is busy are joined first and cut the same way. However long the owner thinks aloud, Whisper is at most one look behind; a piece whose step has passed (the answer already read) is not written at all.
3. **A tap needs no Whisper**, so it is the fast way: the answer starts when the finger lifts, whatever the device.
4. **A tap must not also rate.** The tap that ends the answer turns the card, and a rating button takes Show answer's place under the finger.

The answer step says "Say “final answer” or tap the screen when you are ready." and ends on:
- **the code word** anywhere in the last seconds Whisper wrote (`voiceCodeHeard` in the kernel: its words in order, each heard a little off, so a word cut at the start of those seconds, or the "Thank you." Whisper adds after a short phrase, does not hide it);
- **a tap** anywhere in the Anki tab but on its other controls and dialogs (Show answer counts; the strip's text counts, its buttons do not). A finger that moves more than 12 px is no tap, nor a scroll, which the browser ends with `pointercancel`. The click that follows the tap is swallowed, only that one (at the tap's place, before the next press), so the rating button now under the finger is not pressed. Chromium sends that click to the removed Show answer button anyway, so the test cannot tell the guard is needed; Safari on an iPhone finds the click's target after the touch, where the rating button may be;
- **the card turned** to its answer by Show answer or Space.

Then the answer is shown and read (the setting, as before) and the rating step is unchanged: again, hard, good, easy; "repeat", "more", "previous", "stop". While the owner thinks, nothing said but the code word does anything ("repeat", "pass" and "stop" included; Stop is on the strip). The verdicts are no longer said, so they are not prepared; the first instructions are now "Review by voice. After each question, say “final answer”, or tap the screen, and I will read the answer. Then rate it: again, hard, good, or easy." (a new piece, prepared again). Spirit › Settings › Review by voice says the same; its language setting is now "You speak in". `voiceMatch`, `voiceEnd` and `VOICE_VERDICTS` stay in the kernel, tested, for when checking comes back.

Not measured on the owner's devices: how long Whisper base takes on the iPhone's processor for 3.5 s of sound (the code word waits for it; a tap does not). Tests: `tests/voice-review-browser.cjs` (laptop: thinking aloud does not end the answer, the code word does, no verdict; a tap on the card, Show answer, or Space each read the answer and rate nothing; five pauses of thinking aloud with a slow Whisper make two looks, the second at the last 3.5 s; "repeat", "pass" and "stop" do nothing while answering; a tap ends the answer while Whisper is not even on the device; phone: a moving finger is no tap, a tap on Show answer presses no rating), `tests/kernel-voice.mjs` (`voiceCodeHeard`), `tests/voice-prep-browser.cjs` and `tests/voice-share-browser.cjs` (the fixed phrases without verdicts).

### 11.41 Read aloud from the cursor, with fewer waits; Pause holds (v0.9.141)

Asked for by the owner on 2026-12-07: "I'd like to make the reader read from the point where the cursor is as it works in Word", and "the AI reader stops after each sentence, as if it was processing them separately". The same day, the Pause of review by voice's preparing (§11.38) was found not to hold across a reload in `tests/voice-prep-browser.cjs` about one run in three, on main too.

**From the cursor.** With nothing selected, the 🔊 reads from the word at the cursor to the end, as Word does; with the cursor at the very start, or nothing but spaces after it (just after typing), everything; a selection alone, as before. Its label says which ("Read aloud from the cursor"). Pressing 🔊 keeps the cursor where it was (the corner never takes it). In an editor the text read is `innerText` (its lines and paragraphs kept, so a line without a full stop does not run into the next); the cursor is found in a Range's flat text and carried across to it, the two differing only in white space (a `<p>` line has no break in the flat text and two in innerText; at a line's start the cursor is after the break). The label is worked out as the cursor moves without layout (two Range strings), innerText only when the 🔊 is pressed or ready ahead runs.

**The waits between sentences.** Premises: (1) a reading plays one second of speech per second; Kokoro makes `r` seconds of speech per second of work (the settings line shows it); (2) pieces were already made while the one before plays, back to back in Web Audio, so when `r ≥ 1` (a computer's graphics chip) nothing waits after the first; (3) when `r < 1` (a phone's processor, one thread: §11.23), a reading of `D` seconds needs `D(1/r − 1)` seconds of making it cannot overlap with playing, wherever the waits are put (all at the start, before each sentence, or a few long ones). So the waits go only by making speech before the 🔊, or faster. What changed:
- **The rest made ahead.** When the owner pauses in an editor (ready ahead, §11.23), the first piece is made as before, then the rest of what the 🔊 would read from the cursor (`prepare(…, {limit})`): up to 3,000 characters (about 3 minutes of speech) on a phone, 12,000 elsewhere, only while the owner is not using the OS (`PersonalOSBusy`, the same minute as Anki's preparing), never while a reading plays, and given up when the cursor moves, the text changes or the editor is left (the next pause starts again; kept pieces are not made twice). Whole sentences keep their keys wherever the cursor is, so moving the cursor costs at most the first piece.
- **No wait for the store.** A reading no longer waits for each made piece to be written to IndexedDB before starting the next (`make(…, {wait:false})`); preparing still does, so its counts stay true.
- **Counted.** A reading counts its waits (a gap of more than 0.12 s before a sentence) and their total; Spirit › Settings › Read aloud says "so it waited 2 times before a sentence (1.3 s in all)".
- Not done, the lever left: ONNX Runtime with threads needs the page cross-origin isolated (COOP and COEP headers), which would let Kokoro use more than one core; it changes how every other origin's file loads and was not tried.

The built-in voice (Spirit › Settings › Read aloud › Read with) is what Word does without the internet: the operating system's own voice through `speechSynthesis`, instant, never waiting, more mechanical. Its hint now says so, and that on an iPhone Safari offers only the voices that come with iOS: the Enhanced, Premium and Siri voices one can download are not given to web pages (WebKit bug 290497).

**Pause holds.** Two things, one in the test and one in the app:
- Under `file://`, headless Chrome sometimes came back from a reload with none of the page's localStorage (every key gone, sessionStorage kept: seen with the value logged just before the reload and again at load). The app never wipes localStorage. `tests/voice-prep-browser.cjs` is now served over http (as `tests/anki-browser.cjs` is): 8 runs of 8 passed, against about 1 in 3 failing before.
- A real race: Start pressed while the run before was still finishing its piece waited for it, then saved `paused: false`, undoing a Pause pressed meanwhile. Now a Pause pressed after that Start began wins (`Prep.pausedAt`). The test presses Start, then Pause, while a piece is being made.

Tests: `tests/read-aloud-browser.cjs` section 11 (from "Two" across a new paragraph; the cursor left in place; waits counted with a slow stand-in; the rest made ahead from the cursor in a pause, then a reading that makes nothing and waits for nothing; the settings line), `tests/voice-prep-browser.cjs` (http; the Start-then-Pause race).

### 11.42 Dragging between two entries: the split waits 1.5 s, the interstice is marked (v0.9.142)

Asked for by the owner on 2026-12-08: "When I drag an entry it's hard to keep it between two entries if I don't want to split entries. So I want the split to activate one, two seconds after the drag has hovered on top of the entry. That way it leaves me time to put it in between the entries if that's what I want to do."

The owner's choices (2026-12-08):
- **1.5 s** on an entry before its split turns on (chosen over 1 s and 2 s; it was 0.55 s since v0.9.82).
- **Until then, only the interstice between the two entries the drag is nearest to is marked** (chosen over a line filling along the entry to show the split coming). The entry under the pointer is not marked itself.

Premises:
1. **Rows are 4 px apart** (72 px rows on a laptop, 81 px on a phone), so a pointer is almost always on an entry, and every move went through "on an entry". With 0.55 s, settling the pointer took longer than the hold, and the split came first.
2. **What is marked is what a release does.** So releasing before the split puts the entry into the interstice that is marked, and the split, once on, takes the line away.
3. **Nearest is by half:** between the middles of two rows, the nearest interstice is the one between them. So an entry's top half is the interstice above it and its bottom half the one below it, the 4 px between two rows is that one, and the bottom half of the last entry is the end of the day.

What changed:
- **Released before 1.5 s**, the entry goes into the marked interstice. Before, a mouse put it above the entry it was dropped on, wherever on it, and a finger put it in that entry's place (below it when dragging down); the end of the day could not be reached with the mouse. A drop where the entry already is (just above or just under itself) changes nothing, and nothing is marked there. A move still never pushes a pinned or locked entry later (v0.9.93).
- **The line:** one green bar, 3 px, in the middle of the 4 px between two rows (just above the first, just under the last), 6 px wider than the rows each side, drawn over the page so a row's rounded border or `overflow` never hides it and it follows a scroll. It replaces the mouse's coloured top edge inside the entry and the finger's outline around it. Held 1.5 s, the line goes and the dashed block shows inside (the split of v0.9.82, as before); on an entry too short to hold it, "Too short…" shows and the line stays, as releasing still moves it.
- **The mouse:** the day list takes the drag, not each row, so the 4 px between two rows and the margin beside them are part of it, and a drop there lands in that interstice (before, nothing happened).
- **A Spirit suggestion's ⠿** (§11.14) follows the same rule and the same line (red where it cannot go, as before), and holds 1.5 s before going inside; its hint says "it goes between the two entries nearest where you drop it (a green line shows where)".

The parts. `src/split-insert.js`: `HOLD_MS` 1500; `gapAt(date, x, y)` (the interstice from the day's rows, null away from the list); `follow` (where a release would move the entry, `{from, to}`, or nothing where it already is); `mark` and `bar` (the line, `#pos-gap-line`, `data-before` the entry under it); `listOver` / `listLeave` (the mouse, on the list); `release()` (`'split'`, `{from, to}`, or null). `src/reorder.js` (the finger) and `legacy/stage1-patched-before.js` (the day list's `onDragOver`, `onDragLeave` and `onDrop`, taken off the row) call them. `src/spirit-drop.js` takes the interstice from `gapAt` and draws its line with `bar`. CSS: `.pos-gap-line` in `src/stage2-base.css`; `.pos-reorder-target` and Spirit's `sp-drop-above` / `sp-drop-below` shadows are gone.

Not measured on the owner's devices: whether 1.5 s feels right under a real finger, and whether the half rule makes a long entry's middle easy to aim for (the interstice changes at its middle).

Tests: `tests/split-insert-browser.cjs` section 3 (laptop: `HOLD_MS` 1500; at 1 s on Deep work's bottom half no split, the line between Deep work and Reading, at 1.7 s the split and no line; released at 1 s it moves there; the end under the last entry; the 4 px between two rows; no line just above or just under itself; never pushing the pinned Deep work; too short keeps the line) and section 4 (phone, by touch: the same at 1 s and 1.7 s, the entry under the finger not marked), `tests/spirit-drop-browser.cjs` (the line as `#pos-gap-line`; an entry's bottom half is above the next; 1 s on Meetings is not inside it, 1.7 s is).

### 11.43 The header's launchers hold Spirit's and Anki's places (v0.9.143)

Seen on the daily Muse walk (2026-12-08), category 1 (the first second of opening the app): Spirit and Anki add their launchers to the header once they start, about 0.6 s after the header is shown (each checks every half second whether the workspace is ready). On a laptop the launcher row is right-aligned, so Review, Companions and Goals & reflections slid 160 px left when they came (layout shift 0.002). On a phone the row scrolls and the two arrive off screen, so nothing visible moved there.

Premises:
1. **Both launchers always come** once their modules start, and their labels are fixed, so their widths are known before they start.
2. **A control that is seen must work** (v0.9.111, §11.37). What holds a place is not shown, not read out, never focused and takes no click.
3. **A module that never starts gives its place back**, so the row never keeps an invisible gap.

`PersonalOSWorkspaces` draws two held launchers after the first three (`.pos-launcher-hold`, `data-hold` spirit and anki, the same label and a 15 px icon, `visibility:hidden`, `aria-hidden`, `tabIndex -1`). `claim(parent, id, label, icon, action)` puts the working button in the held place (Spirit and Anki call it instead of `utility`); `release(id)` removes a held place when a module gives up waiting or fails before its launcher exists. The order is now fixed: Review, Companions, Goals & reflections, Spirit, Anki (before, whichever module started first came first). Measured in the built app: nothing in the header or the day moves at open, laptop and phone (CPU 4× slower). Test: `tests/launchers-hold-browser.cjs`.

### 11.44 A press answers at once (v0.9.144)

Seen on the daily Muse walk (2026-12-09), category 1 (feel): a press had no answer of the app's own. On a laptop a held button looked exactly like a resting one until its result came; on a phone each browser drew its own box over the tapped control (grey on an iPhone, blue on Android), in no colour of the app's and square on rounded buttons. Only the microphone (`.pos-dict`) and the seam had a press state of their own.

Premises:
1. **Every press should be acknowledged the moment it lands**, before its result, which may take a frame or a save.
2. **The acknowledgement must not move anything** (§11.37, §11.43): no scale, no size change, so nothing beside the control shifts, and reduced motion has nothing to stop.
3. **One rule for every workspace** (§12.1, one interface language), weaker than any control's own style.

`src/stage2-base.css`: the browser's tap box is off (`html{-webkit-tap-highlight-color:transparent}`), and a held `button`, `[role=button]`, `[role=tab]`, `summary` or link dims to 0.6 (`filter:opacity(.6)`) and comes back on release, with no transition. The rule sits in `:where()`, so it has no weight: a control's own filter (a pin's greyscale) still wins. The microphone and the dictation strip's buttons keep the cursor in the field by cancelling the pointer's default, which also stops the browser from setting `:active` (so their own press style, `brightness(.9)` from v0.9.121, never showed); `src/dictation.js` now marks the held button `data-pressed`, which the one rule treats as `:active`, and the second style is gone. Disabled controls and drag handles (the reorder handle, the pill's grip and drag, the seam, the split bar, anything being dragged) are left out, since a drag holds the press for its whole length. `src/workspaces.js` adds an empty passive `touchstart` listener on the document, because Safari on an iPhone sets `:active` only below one. Test: `tests/press-answers-browser.cjs` (laptop and phone width; headless Chromium sets no `:active` for emulated touches, so the iPhone's tap is to be confirmed on the device).

### 11.45 A new entry's $ asks (v0.9.145)

Asked by the owner (2026-12-11): since the entry editor went (§11.29), nothing asks for a price, even a zero one, so prices get forgotten. Now a new entry's $ flashes until it is answered.

- **Answered by one click.** A click (a tap on a phone) on a flashing $ means "no price": the flash stops and nothing opens; a second click opens the price as before (the owner's choice over a click that also opens the price). No note follows, since nothing is lost: the $ still opens the price. A price set anywhere (the popover, the budget, another device) answers too.
- **Kept on the entry** (`priceSeen: true`, written with `stage2PatchEntry`), so the answer holds after a reload and on every device, and a copy (duplicate, 📅 move) keeps it. The owner chose this over this device only or this visit only.
- **Which entries ask** (`Stage2Price.asks`): logged on or after this version (`loggedAt` from 2026-12-11 11:00 UTC; entries already in the days never ask, the owner's choice), with no price and no answer, every activity (the owner's choice over activities priced before), whoever added it, Spirit included (rules, calendar, Chat, to-dos, recurrences), except time with Spirit (`spiritSession` entries and the Relationships › With Spirit activity) and the piece of an entry continued after a cut (`continuedFrom`: the price stays with the entry it continues).
- **The look**: red on its pale chip, as a person's ⤢ is red until its notes are written (§11.31); it flashes by opacity only (0.7 s each way), which the compositor draws, so typing is not slowed. With reduced motion it holds still. On a past row the day's grey still applies (§11.20); the chip and the flash still show. The label says it: "No price yet. Click if there is none, again to add one"; never an amount.

`src/row-price.js` (`Stage2Price.since`, `asks`, `seen`; `Stage2PriceButton`), `src/row.css` (`.pos-row-price.is-asking`). Test: `tests/price-ask-browser.cjs` (laptop, reduced motion, phone).

### 11.46 Forget keeps your to-dos and says exactly what goes (v0.9.146)

Seen on the daily Muse walk (2026-12-11), category 3 (trust): Spirit › Settings had "Forget what Spirit has learned" in the Presence card, beside "Put the pill back", and its question promised "Your rules and your OS data are kept". `Memory.forget()` kept only the `rule:` records: the `todo:` records and `todos-meta` went with the rest, so every open to-do vanished from planning and, the baseline gone, every existing `[]` line was read again as a new to-do. The question also named nothing that was actually about to go.

Premises:
1. **A destructive button does exactly what its words say, in both directions** (principle 6): what it names as kept is kept, and what goes is named before, not discovered after.
2. **The owner's own writing and choices are not "what Spirit has learned"**: rules, to-dos (with the bookkeeping that tells old `[]` lines from new ones) and settings are the owner's, on every device.
3. **An irreversible action is the one case for a question** (§12.4), and the question lists what goes and what stays, from the record, with counts (data visibly the owner's, principle 9).

`src/spirit.js`: `Memory.kept(k)` names what forgetting keeps in the synced record (`rule:`, `todo:`, `todos-meta`, `settings`); `Memory.forget()` keeps those and this device's own settings (model choices, nudges), and removes everything else here and in `spirit-v1`. `Memory.learned(state)` counts what would go (ledger days, dismissed suggestions, answers learned from, notes about you, this device's messages) and what stays (rules, open to-dos). The button now sits in its own card, "What Spirit has learned", whose one paragraph says "Forgetting removes … on all your devices. It cannot be undone. Forgetting keeps your N rules, your N open to-dos, your settings and everything in your OS" (only what exists is listed; with nothing learned it says so), and the question repeats the same words. Test: `tests/forget-keeps-browser.cjs` (laptop and phone: after Forget the two to-dos, their fingerprints, the rule and the device's model choice remain, a new scan finds no third to-do from the old line, and the synced record holds only `rule`, `todo` and `todos-meta` keys).

### 11.47 The over or under carries into the next half (v0.9.147)

Asked by the owner (2026-12-12): at the end of each 15 days, the total by which the budget was over or under carries into the next 15 days as one fixed line, positive or negative.

Premises (the owner's choices):
1. **A line in the budget**, not an entry on the schedule: it counts in the next half's spend and is the first row of 💰 Expenses, "Carried from Nov 16–30", with "over budget" (+, red) or "under budget" (−, green). Nothing on it can be edited.
2. **It follows the record**: worked out every time from the days and the budgets, never stored, so a price added late to an old half changes every carry after it.
3. **It rolls**: a half's over or under includes what it received, so what carries is the running balance.
4. **Nov 16–30 2026 is the first half to carry** (into Dec 1–15); it receives nothing itself.

Decided without asking: a half carries only once it has ended (the logical day after its last day); a half with no budget passes on what it received and adds nothing; a carry of $0.00 is no carry; the day's budget card says what its spend includes ("Includes +$80 carried from Nov 16–30 (over budget)", 12 px, 13 on a phone), and the budget's 🙈 hides it with the rest; a spend below zero reads "−$320", not "$-320".

A half's spend and budget are the budget's own (v0.9.83; the row's price, §11.27): every expense item above $0 in the half of the day it happened, against the leaf categories' budgets shown in that half (a monthly one in the half it is shown in), else the half's single budget. So the carry is what 💰 Expenses showed as "left" or "over" when the half ended, plus what that half had received.

`src/kernel/budget.js` (`budgetPeriod`, `budgetPeriodNext`, `budgetPeriodPrev`, `budgetPeriodDays`, `budgetPeriodLabel`, `budgetCarry`, `BUDGET_CARRY_START`), `src/budget-carry.js` (`Stage2BudgetCarry`: the spend per half once per version of the day map, the budget per half, `into`; `Stage2BudgetCarryLine`), four small patches in the bundle's budget (`lr`: the card's spend, its line, 💰 Expenses' total and first row; `ue` signs a negative), `src/stage2-base.css`. Spirit's description of the budget says so. Tests: `tests/kernel-budget.mjs`, `tests/budget-carry-browser.cjs` (laptop and phone).

### 11.48 The row's buttons take a finger (v0.9.148)

Seen on the daily Muse walk (2026-12-10 to 12-13), category 2 (ease): on a 390 px phone the seven buttons under an entry's text (⏳ ⧉ ✂ 📅 $ 🔓 🗑, §11.29) were 16–23 px wide and 17–19 px tall in a 184 px band, with 8 px between them, and the ⤢ 20 by 18; a thumb landing on one as often opened its neighbour or started the row's note. Reviews of Muse on a phone (angle 4, criticism) describe the cost of a mistaken action as the thing to design against; here the cheapest fix is a press that lands where it was meant.

Premises:
1. **A press area is not the glyph.** The glyphs keep their size and the row its height (§11.37, §11.43: nothing moves); only what answers to a finger grows.
2. **Neighbours touch, never overlap**, so no point on the row has two meanings.
3. **A finger only**: `@media(pointer:coarse)`; a mouse on a laptop sees no change.

`src/row.css`: by touch, each of the seven buttons takes 6 px of side padding and is at least 25 px wide and 19 tall, and a transparent `::after` over it extends its press 4 px into the gap on either side, 4 px up to the note line and 13 px down into the row's own bottom padding (the next entry's seam, 18 px tall by touch, §11.35, covers the last 6 of those). Measured: every button answers to at least 32 by 30 px (was 16–23 by 17–19), the ⤢ to 26 by 26 (8 px up into its line's gap, 4 to each side), the band ends at 343 px of 377 on a 390 px phone. A row logged together puts its 🔗 on the same line (v0.9.129); by touch the 🔗 loses its 36 px indent, so the eight still fit one line (CI's `row-editor-retired` test caught the wrap at 8 px of padding), the row is as tall as before. The reorder handle is a drag and keeps its own size. Not done: the time stub's own buttons (start, pin, duration, end: 15–17 px tall by touch, `src/time-stub.css`), a later day. Test: `tests/row-finger-browser.cjs` (phone and laptop).

### 11.49 Three days side by side (v0.9.149)

Asked for by the owner (2026-12-14): see three days on the daily schedule, the one in the middle standing out a little, as if nearer.

Premises:
1. **Room exists only on a laptop.** At 1440 px the day was an 850 px column with about 295 px of empty page on each side; a 390 px phone has none (a row needs about 340 px).
2. **Moving a day already costs one key or a swipe** (← and → or a swipe, v0.9.94), so what the sides add is seeing, not editing: editing happens in the middle, with everything that goes with it.
3. **The day component edits one date.** Its handlers (edit, delete, move, reorder, duplicate, the seam) are bound to the selected day and it listens for the arrows on the whole page, so three working copies would mean rewiring the bundle; one working day and two read views need none of that.
4. **§11.20 already ranks the days:** the day before is grey, the day after pale, today in full colour.

The owner's choices (2026-12-14): the day before, the day you are on, the day after; the arrows move all three, so the day you are on is always in the middle, however far from today. A click on **Daily schedule** while it is open shows or hides the two sides. A click on a side brings that day to the middle, where it is edited with Spirit, the budget and everything. The middle is raised, nearer than the others. The phone is unchanged.

Decided here (easy to change): from a window of 1200 px; the three span the header's width (1400 px at most), the middle `clamp(640px, 48vw, 720px)` (the row's seven buttons stay beside the name), the sides share the rest. The middle starts 18 px higher than the sides, has rounded corners and a layered shadow, and nothing is scaled (text stays sharp and at least 12 px); in the dark, where the page is lighter than the day, the sides sit darker than the middle, which keeps a faint light rim. A side lists each entry on one line (colour, start, title as in the Calendar, length), with the day's total and end in its head, "Today", "Yesterday", "Tomorrow" or the weekday, today's ended entries grey and NOW on the current one; a click on an entry also lands on it (§11.13). The sides stay in view while the middle scrolls (sticky, bounded by the panel's height). A day that comes to the middle fades in (0.18 s, no movement, so a moving day does not carry its floating parts; none with reduced motion). The choice is kept per device (`localStorage` `pos:three-days`); turning it on from another tab of the schedule opens Today on the same day (`pos:open-day`); from another workspace the click only comes back to the schedule. While on, the Daily schedule tab shows three bars, the middle one taller, and its tooltip says what the next click does. The first frame is the frame that stays (§11.15): while the app opens, the day's column is already the middle one, and goes back to the single column if what opens is not Today. Not done: dragging an entry onto a side (it could later replace 📅 move), Spirit's proposals on the sides, the phone.

`src/three-days.js` (`Stage2Three`: the choice, the tab's mark, the two places beside `#root`; `Stage2ThreeDays`: the sides, rendered by the bundle beside the day with the selected date, the day map, the taxonomy and the date setter, through portals), `src/three-days.css`, the dimming rule extended in `src/day-dim.css`, the tab's click in `src/workspaces.js`, one element added in the bundle where Today renders the day. Test: `tests/three-days-browser.cjs` (laptop, a narrow window and a phone).

### 11.50 Review by voice on the phone: every card kept, the thumb heard at once, read again (v0.9.150)

Asked for by the owner (2026-12-16): the voice "takes too much of a long break between sentences"; "read again both as a button and that I can say"; "the voice needs to be properly integrated with using my thumb … it should not take time to move, time to start"; a card that was not read at all; "a discrete indicator when a card has been prepped"; "I depend on Anki a lot. We need to get this right".

What had happened that morning, from the server's records and logs (and a replay with the real deck):
- **The phone had deleted the morning deck's speech.** It kept clips as 16-bit sound, four times their size on the server, under a 300 MB cap, and 708 cards were due (611 MB kept that way). From 5:23 to 5:25 it took 1,641 pieces, the morning deck first; each 20 MB the sweep deleted the oldest to make room, so the morning deck went first. The replay: 0 of its 23 cards left at 5:26. The phone then made each sentence itself, waiting before each.
- **Even kept, every piece carried about 0.65 s of silence** (the part of a clip's length that does not depend on its words, over 1,155 clips), played between all sentences.
- **The thumb was not heard.** A rating while the answer was read waited for the end of the reading (12.6 s for a five-sentence card in the test); Show answer during the question skipped the answer.
- **The app was left during the review** (no request from the phone from 5:30 to 5:33 and from 5:35 to 5:37). An iPhone stops the page's sound then; the reading waited for a sound clock that stood still, for good, saying "Reading the question…". Reproduced by suspending the sound context. This is the likely reason the card on the screen was not read; its speech was on the server.
- **The computer had sent nothing since 2026-12-11**, so eleven of the day's cards, five of them in the morning deck, had no speech anywhere, and nothing said so. The computer synced for hours and made no storage request: it was paused (§11.51).

Premises:
1. **What is planned is never let go for something else.** `Clips.plan` ranks the pieces of the cards due (the session on the screen first, then the decks in order, today before tomorrow); the sweep (§11.33) takes what is not planned first, and the end of the plan only when the plan alone is larger than the room. Taking and making stop when the room is full, so nothing is taken twice.
2. **Speech is kept as it travels**, 4 bits a sample (§11.34): the same 708 cards take 153 MB. Clips kept before are packed once per device (`compact`), between reviews.
3. **The silence is ours, not Kokoro's.** `voiceBounds` finds the voice in a piece; in a review the pieces follow each other by 0.15 s after a sentence and 0.25 s after a line (a setting: almost none, short, longer). Read aloud in an editor is unchanged. The sentences are cut as before, so every clip already made keeps its key.
4. **The thumb and the voice are one control.** The Anki screen tells the voice each time it draws (`changed`); what is being said stops there and the next thing is said (a stop settles a reading at once). A tap on the card means "go on": during or after the question, the answer; during the answer, quiet, so the rating can be said. Show answer during the question reads the answer. The commit of an answer waits 0.9 s during a review, so the next question starts before it.
5. **Read again**: ↻ in the strip, R, or the words ("read again", "read it again", "repeat", also "red again"; `voiceReadAgain`), the question while answering and the answer while rating. "Again" alone stays the rating.
6. **A card is always read, or the strip says why.** In a review (`live`), a piece that is not here is asked of the server (1.5 s at most); then a phone uses its own built-in voice rather than run Kokoro beside Whisper, and a computer makes it (its own voice after 12 s). Sound that stands still is asked to go on, and after 2.5 s the review opens the sound and the microphone again; if the phone keeps the sound shut, the strip says "Sound paused. Tap anywhere to go on.", and any tap opens it and reads the card again. Coming back to the app does the same by itself. A lost connection to the storage (WebKit does this to pages left in the background) is opened again. Without the microphone the cards are still read.
7. **Nothing waits for good on a computer either**: a piece that gets no answer (4 minutes; on a graphics chip 60 s until v0.9.151), or a model that stops loading, ends that piece only; it is made the next time.

The screen. A small dot at the card's corner (`.vr-mark`): filled, this card's question and answer are on this device; hollow, not; pulsing, being fetched. It shows in any review, voice on or off; an image card has none. The strip sits above the answer buttons, near the thumb, keeps its height and its buttons whatever it says, so the ratings do not move under the finger. On a phone a review has the screen to itself (the Anki title and tabs are hidden; Decks goes back), and Show answer and the ratings share one place at the bottom. The line under the decks says when the computer has been quiet for more than 20 hours while cards due today have no speech, and since when a device is paused.

Also: the cue "Review by voice." is gone (the first question starts at once; the instructions are still said the very first time, with "read again"); during a review the phone goes on taking what it lacks, this deck first; Whisper is loaded, or the computer's looked for, when the review starts, and looking for the computer again never delays a word; a card that is only a picture says "Image card. Look at the screen." instead of "blank", and an image card says it once; Kokoro leaves the phone's memory when a review starts.

Measured (headless Chrome, phone size): Hard while a long answer is read to the next question, 12,609 ms before and 57 ms after; 🎧 Voice to the first question, 1,757 and 105 ms. With the owner's collection and the processor slowed four times, a rating to the next question: 111 to 1,178 ms before, 47 to 74 ms after. Not measured: Whisper's time on the iPhone for a spoken word, and the iPhone's own behaviour when the app is left (the sound and the microphone are stood in for). Tests: `tests/voice-thumb-browser.cjs`, `tests/voice-keep-browser.cjs`, `tests/kernel-voice.mjs` (75 checks).

### 11.51 The computer prepares Anki's speech on its own, two days ahead (v0.9.151)

Asked for by the owner (2026-12-16): "I don't want to have to remind the OS to make the audio. I usually have it open when I'm working. Should be by working when I'm not in there up to two days in advance."

What was found on his laptop (its saved settings and its store, read in his Chrome) and in the request logs:
- **It was paused.** A Pause (§11.38) held until Start, across reloads. One was pressed on or about 2026-12-11; the OS then stayed open for days and made nothing.
- **The next days' new cards were never planned.** Tomorrow was read off the cards as they stand, so it counted today's new cards again: with the real collection tomorrow held 1 card instead of 122 (90 of them new), and every morning's new cards had no speech unless the computer ran first.
- **16 of the 2,773 kept clips came back empty** from the browser. The first one ended every pass over the store, so the sweep had never worked there (645 MB of clips under a 300 MB cap, 1.3 GB on disk), and such a card counted as ready with nothing to play or send.
- Found while reading for this: the packing added in v0.9.150 yielded with a timer. Chrome runs a hidden tab's timers once a second, then once a minute, so in a tab left behind other windows it would have taken up to two days, before anything was made.

Premises:
1. **Preparing is the default state, and nothing the owner does in passing may end it.** A Pause answers "not now", so it lasts an hour (`pausedUntil`) and then preparing goes on by itself, looked at once. A Pause from an older version is over. For nothing on its own, for good, there is the setting "Only when I press Start".
2. **"Open" means open anywhere**: in front or behind other windows, Anki never opened. Work in the tab never waits on a timer (`breathe`, a message to itself); timers only guard.
3. **The plan is what will be asked**: today, tomorrow and the day after, each next day as if the days before it had been done, so each brings its own new cards within the deck's limits. With the real collection: 708, 122 and 71 cards, about 25 MB more than before.
4. **The store answers for what it has**: once per page every clip is looked at (`scan`), and one that cannot be read is removed, then made or taken again.

5. **What is made is the phone's at once.** What an earlier run could not send goes first, then every twenty pieces as they are made (`batch`), not only at the end. Seen the same morning: the laptop, un-paused, packed its store and made 14 pieces, then its tab stopped before sending any.

Chrome's Memory Saver puts tabs behind others to sleep, and a page cannot refuse it (that morning a second tab of the OS was asleep within minutes). Chrome leaves alone a pinned tab, usually, and always a site on its list "Always keep these sites active" (chrome://settings/performance). A tab that had been put to sleep (`document.wasDiscarded`) says so on the line under the decks, with how to pin it.

A piece took 2 to 42 s on the laptop's graphics chip, so the time after which the voice is taken for stuck is now four minutes there too (it was one, v0.9.150).

The line under the decks counts the three days and says until when it is paused; a phone whose computer has been quiet says to leave the OS open there. Unchanged: it waits while the owner uses the OS and goes on a minute after (§11.38), and it needs the OS open and the computer awake.

Not covered: on battery, Chrome's Energy Saver can freeze a busy hidden tab. Tests: `tests/voice-share-browser.cjs` (sent as it goes, the tab put to sleep), `tests/voice-prep-browser.cjs` (a Pause that ends by itself; an old Pause, Anki never opened, the tab hidden and its timers slowed), `tests/voice-keep-browser.cjs` (a clip that cannot be read), `tests/kernel-voice.mjs` (77 checks).

### 11.52 The time stub's buttons take a finger (v0.9.152)

The second half of §11.48, found on the same Muse walk (2026-12-13) and built on 2026-12-17, category 2 (ease): on a 390 px phone the stub's four buttons (the start, its 📌, the duration, the end; §11.17) were 15–48 px wide and 14–17 tall, in three lines 10 px apart on a 72 px strip; a thumb meant for the end as often opened the duration's editor, and the 📌, 15 by 15, was the smallest control on the day. The same three premises as §11.48: the press area is not the glyph; neighbours touch, never overlap; a finger only.

`src/time-stub.css`, under `@media(pointer:coarse) and (max-width:600px)` (the phone's stub geometry; a mouse, and a touch screen wider than a phone, see no change): a transparent `::after` over each button takes the whole band it sits in. Across, the stub's full width, since the strip's own `overflow:hidden` clips it there (the top band is split where the 📌 begins: the start to its left, the 📌 to its right). Down, of the 10 px gap between lines, 8 px go to the start and the end (the thinnest lines) and 2 to the duration (already the tallest), and 8 px towards the stub's top and bottom edges, of which the seam between two entries (18 px tall by touch, §11.35) keeps the outer 6. Measured on the row between two others: the start answers to 46 by 22 px (was 32 by 15), the 📌 to 25 by 22 (was 15 by 15), the duration to 69 by 20 (was 39 by 17), the end to 70 by 22 (was 48 by 14); the first row's start and 📌 to 29 tall. The glyphs, the stub and the row keep their size; the bands touch within a pixel and never overlap; a taller row (more lines in the entry) leaves a dead strip in the middle of a gap rather than two meanings at one point. Test: `tests/stub-finger-browser.cjs` (phone and laptop: the areas, no overlap, the row's height, and two real taps beside the digits that open the End and the Start editors).

**Also (2026-12-18, the same pull request):** on the phone, a calendar event that asks first and lands on a time already taken showed its ✓ Add but not what the ✓ Add refused with ("Choose Replace it, Move it after or Add then."): at 600 px and under the card becomes a column, yet it was still allowed to wrap, so the "Already at that time: …" block and its five choices (Same event, Replace it, Move it after, Add then, Other time…) wrapped into a second column off the pill's right edge, leaving a hole in the card. `src/spirit.css`: in that media query the card does not wrap and the block keeps its natural size. The laptop is unchanged. Test: `tests/pill-overlap-phone-browser.cjs`.

### 11.53 Calendar events bring their meeting details, one event in two calendars is one entry, days ahead in time order (v0.9.153)

Asked for by the owner (2026-12-18): the meeting's information in the editor of an event pulled from his calendars; one entry when the exact same event (same name, date and time) is in two calendars; and the entries Spirit adds ahead in start-time order before he gets to the day.

What was found in the code:
- Spirit kept only an event's title, location and times (§ calendars in `src/spirit.js`). The feed also holds the invite's text (agenda, the Zoom, Meet or Teams link, dial-in numbers), the organizer and who is invited, unless the calendar is shared as titles and locations only.
- Copies of one event with the same identity (UID) in two calendars were already shown once. Copies with different identities were not: the second stayed a proposal beside the first ("Already at that time: …"). **"Same event" moved the entry's link to the second calendar**, so the event it had been added for came back as a proposal.
- A locked entry keeps its time wherever it sits in the list (§ planner premises), and calendar events come in locked. So a day could read 2 PM, 9 AM, 11 AM with every time right; the order check (`orderProblems`) looks only for times the order changes, so the strip never asked.

The owner's choices (2026-12-18): the details above his notes, read-only (over copied into them); all of them (text, Join link, location, organizer and attendees); the merged entry linked to both calendars (over following the first only); every day after today put fully in time order, his own entries too, with Undo (over only when no time changes, or only days Spirit added to).

**Meeting details.** `src/kernel/ics.js`: `meetingInfo(event)` gives `{description, location, join, url, organizer, attendees, attendeeCount}`. The description is plain text: HTML (Google stores formatted invites that way) is read as text, a link keeping its address; separator lines (Google's `-::~:~::-`, Teams' underscores) go; at most 4,000 characters. `join` is the first link to a known service (Zoom, Google Meet, Microsoft Teams, Webex, GoTo, Whereby, Jitsi, FaceTime), looked for in the conference property (`CONFERENCE`, `X-GOOGLE-CONFERENCE`, Teams' own), then the location, the text and the event's URL. At most 60 attendees, all counted. Spirit keeps these in memory only (`calInfo`, by calendar and event), since six months of invites would crowd the device's storage, and reads each calendar once after the app opens so they are there again. `keepCalendarInfo` (after each read, in the calendars job) writes them on the entry as `calendarInfo` (with the event's title and its calendars' names) when they change, at most 80 entries a turn, nearest days first, and never removes them when the event is gone. The entry syncs them, so every device and every later day has them.

The ⤢ editor (`ActivityNoteEditor.calendarBlock`, `src/activity-notes.js`) shows a "From the calendar" block above the notes: the calendars' names, a Join button (`https` only, new tab, `noopener noreferrer`), where, the organizer, "N people invited · K said yes" opening to each person's answer, an event link, and the text with its links made links (built with text nodes; nothing in it becomes markup). The block is not the owner's writing: a person's ⤢ (§11.31) stays red until something is written, and nothing reaches the person's log.

**The same event in two calendars.** In `calendarEventsOn`, events from different calendars with the same title (capitals and spaces aside), start and end are one event with `links` to each copy; the first calendar in the list (oldest) is its own and gives the activity, the lock and the details. Its entry carries `calendarKey`/`calendarId` for that copy and `calendarAlso` for the others, and its note names them all (`[Calendar · Work + Personal] Title`); the row says "from your calendars “Work” and “Personal”" and the pill's card "From calendars …". An entry matches an event when any of their links meet (`linkedTo`, `eventFor`, which prefers the event at the entry's calendar time). So the entry stays while either calendar still has the event at its time; a calendar that drops it, or moves only its own copy, changes nothing; when all copies are gone or moved, an untouched entry follows (§11 six months) and one the owner changed gets its notice. Turning the proposal down turns down every copy. `keepCalendarInfo` also links an entry made before this version to the other copies, which ends the proposals the old "Same event" had brought back. "Same event" on an entry already linked keeps its link and adds the event's (`linkCalendarEvent`).

**Days ahead in time order.** `orderAhead`, a job of its own ("Keep days ahead in time order", every 10 minutes, last in Coming up): each day after today is put in order as "Put in order" does (`timeOrder`: by start, an entry without a time following the one above it), unless that would change a locked entry (`lockedChanges`; the strip still asks), or the owner chose to leave that day as it is (any `order:` dismissal, on any device). One Activity line per turn names each day and what moved, with Undo; the undo keeps only each day's order (ids), puts it back with the entries as they are now, and marks the day `order:auto`, so Spirit leaves it as the owner has it. Today is never reordered by itself.

Tests: `tests/kernel-ics.mjs` (HTML and Outlook text, join links, a quoted organizer, 70 attendees, the cut), `tests/calendar-info-merge-order-browser.cjs` (laptop and phone: the details on the entry and in the editor, a person's ⤢ still red, the Join button across the phone's block; one entry for two copies, kept while one calendar has it, gone with both; "Same event" adding a link; two days put in order with the times unchanged, today, a day left and a day a locked entry would change untouched, Undo and left after). `tests/spirit-agenda-browser.cjs` lists the new job.

Not covered: a calendar shared without details gives none; an Outlook invite whose link is only in its HTML version (`X-ALT-DESC`) shows its plain text; details of events beyond the feed's window (the day before to six months ahead) are as last read.

### 11.54 Spirit asks about the $ that still asks (v0.9.154)

Asked for by the owner (2026-12-19): "make the spirit suggest to close the dollar sign signals for the past day as I have for the completion of task (hourglass sign)". Since §11.45 a new entry's $ flashes until it is answered, but nothing came back to the ones left flashing once their day had passed.

Premises:
1. **The hourglass already has the shape** (§ reconciling in `src/spirit.js`): two hours after a planned entry ends, that day's pill asks "Did it happen?"; earlier days are counted on today ("N planned entries from earlier days were never confirmed") and answered in one review; every answer can be undone.
2. **A $ asks** exactly when `Stage2Price.asks` says so (§11.45): logged since v0.9.145, no price, no answer, not time with Spirit, not a continued piece. Spirit asks about those and no other.
3. **An entry still to confirm may not have happened**, so its price comes after ✓ Yes (a ✕ No removes it).
4. **Amounts are for the budget, not the screen** (§11.45): no note and no journal line names one.

The owner's choices (2026-12-19): two hours after the entry ends, like ⏳ (over once its day is over); one card for the day (over one per entry); the amount typed in the card (over jumping to the row's $); earlier days gathered on today with a review, like ⏳ (over only the day just past).

**The day's card** (`unpricedOn`, `dayInfo(date).prices`, `Stage2SpiritDay`): "No price yet", one line per entry in time order ("11:30 AM – 12:30 PM · Lunch"), each with an amount box and **No cost**, which turns to **Save** once an amount is typed (Enter saves too); with two lines or more, **✓ None cost anything** answers them all, or **✓ Save, the rest cost nothing** once a price is typed. A price goes to the category this activity's last price had, else the budget's default (`Stage2Price.lastCategory`, as the popover starts), as one item. Not an amount: "An amount is a number, like 12.50.", nothing saved. Each answer leaves the one note with Undo, naming the category and never the amount: "Lunch, 11:30 AM – 12:30 PM: price saved to Food.", "Reading, 9 AM – 9:30 AM: no cost.", "1 priced (Transport), 1 entry with no cost." The pill's summary says "2 without a price"; the count on the pill, the launcher's dot and a past day's ✦ in the Calendar include them. Red at its left, like the row's asking $; on a phone the boxes are 16 px so focusing one does not zoom.

**Earlier days** (`unpricedBetween`, the last 60 days as for ⏳): today's pill says "3 entries from earlier days have no price yet." with **Review**, which opens Spirit › Activity on the review (`view_prices`): every asking entry, newest day first, today's included as the ⏳ review does; a box per entry; **Save N entries** prices those typed and answers the rest as no cost.

**The answers** (`answerPrices(items, source)`): written on the entries (`expenses`, `cost`, `categoryId`, or `priceSeen`), one commit, so every device sees them; an entry answered meanwhile is left alone. One journal line, counts only: "Prices for 2026-12-12 to 2026-12-14 (review): 1 priced, 4 with no cost", with Undo there. Undo (`undoBatch`, `prices`) puts each entry's price fields back as they were, so its $ asks again; an entry whose price changed since is left as it is now.

`src/spirit.js`, `src/spirit.css` (`.sp-day-prices`, `.sp-prices`). Test: `tests/spirit-prices-browser.cjs` (laptop and phone).

Not covered: a price of several items, a category other than the last one or an item note are still the row's $ (the line names the entry, the row is beside it); the brief does not mention prices.

### 11.55 Review by voice: back where it was, "done", and ratings heard sooner (v0.9.155)

Asked for by the owner (2026-12-20, by voice, on the phone with wired earphones and their microphone): "when I leave the app and come back … the reading doesn't read. So I have to … shut it down, sometimes … remove my earphone wire"; "it used to be fluid to the point that … when I'm out and I come back, it starts again immediately from where it was"; "instead of final answer, I think done is good … when I say done, you should understand very fast"; "sometimes when I say hard, it doesn't capture it very fast. And if it doesn't hear it, it shouldn't wait too long before it tells me to repeat it, so that I know … it's still waiting for me to answer."

What v0.9.150 did on leaving (§11.50, premise 6): it stopped the reading, and on return asked the old sound context to resume, reopened the microphone, and read the card again from its start; if the context did not run, the strip asked for a tap, and the tap again only asked the old context to resume. On an iPhone that context can stay interrupted, or run silent, and its `resume()` can stay unanswered for good (WebKit bugs 281566, 263627, 281955, 291892): nothing but closing the app brought the sound back. Before v0.9.150 nothing was stopped, and when the phone gave the context back the reading went on by itself: the fluidity the owner remembers.

Premises:
1. **A reading is a position on the sound's clock.** Each piece is scheduled on it; when the phone holds the clock, the reading is where the clock stopped, and the piece playing then is known (`read(…).done` gives `at` when the sound was cut; `read(text, {from})` starts at a piece). The sentence cutting (`segments`) is unchanged, so every kept clip keeps its key.
2. **Leaving stops nothing, and the time away is not counted.** While the page is hidden a stalled clock is not counted against the reading. Back on the page, the phone usually gives the clock back and the sentence goes on where it was, with nothing said again.
3. **Every wait on the phone has an end, and the way out never needs the app closed.** Back on the page, 0.6 s without the clock moving ends the piece; then the microphone is made ready (a muted track is waited for 1 s, the phone unmutes it itself; one that ended, or stays muted, is asked for again, 4 s at most), and a **new sound context** is made (`stage2FreshAudio`, `src/audio.js`), which WebKit lets start without a tap while the page captures the microphone ("Allow AudioContext to start when getUserMedia is on", WebKit 180680); the microphone's graph moves onto it with the same stream. The sentence is said again from where it was cut. Only if that new context does not start either does the strip say "Sound paused. Tap anywhere to go on.", and the tap itself makes a new context (a phone starts sound in a tap), so a tap always works.
4. **Listening goes on listening.** Left while thinking or rating, nothing is read again on return; the sound and the microphone are looked at and brought back the same way. Every second with the app in front, a microphone whose track is muted or ended, or from which no sound has come for 1.5 s (its context stopped), is brought back the same way (a call, Siri, or the phone's own voice can do this; WebKit 321436 reports an iPhone track muted for good after the built-in voice speaks, so the voice is not used to ask for the tap). One that does not come back is said: "The microphone stopped. Tap the screen to answer."
5. **"done" is the code word**, and it is the last thing said (`voiceCodeHeard`): "Mitochondria, done", "I'm done", "Done. Thank you." (what Whisper adds after a short phrase is dropped) end the answer; "it's done in the mitochondria" goes on thinking. A short code word is heard only as itself or as Whisper writes it ("Dun.", "Don."), since a letter off is another word ("gone", "none", "tone"). A code word still at the old default "final answer" became "done", once; "final answer" is still heard.
6. **Act on a word as soon as it is written, and write it before the pause is over.** The segmenter gives an early look (`onEarly`) when the speaker has been quiet for 200 ms: the piece as it will end if they stay quiet (a piece keeps 200 ms of its pause, so it is the same sound, sample for sample). If Whisper is free and the piece is short (2.2 s answering, 2.5 s rating), it is written then; if it is what the step waits for (done or "read again"; a rating or a command; Stop on an image card), it is acted on at once; otherwise it waits for the pause to end and is then these same words, not written twice. Done is acted on 400 ms sooner (200 ms into the pause instead of 600), a rating 250 ms sooner (instead of 450). Thinking aloud and long pieces wait for their pause as before. In review Whisper writes at most 12 tokens for a rating and 40 for an answer's last seconds (a loop of "Thank you." on a short sound no longer takes seconds), and the owner's computer is waited for 2.5 s, not 8 (`transcribe(…, {live, maxTokens})`).
7. **A rating not caught is said at once, each time:** "Didn't catch that." (before, "Again, hard, good, or easy?" once a card), at most once every 2.5 s, never for "um" alone. A rating not heard at all for five seconds after the answer is read: "Again, hard, good, or easy?", once a card. Both phrases are prepared ahead with the others.

`src/voice-review.js` (premises 10 and 11), `src/speech.js` (`from`, `at`, the stall not counted while hidden, 0.6 s live), `src/audio.js` (`stage2FreshAudio`), `src/dictation.js` (`live`, `maxTokens`), `src/kernel/voice.js` (`voiceCodeHeard`, `voiceSegmenter`'s `onEarly`, the two phrases). Tests: `tests/voice-thumb-browser.cjs` (left while reading: nothing stopped and nothing said again while away for 3.2 s, and the question goes on where it was; left while the answer is read with the old context kept by the phone: said again from the sentence it was saying, 0.5 s after coming back; the old context never coming back while the app is in front: a new one, no tap; nothing starting without a tap: the strip asks, the tap makes a new context and goes on from the sentence; left while listening: nothing read again), `tests/voice-review-browser.cjs` (§7: "final answer" becomes "done"; "done" said while thinking goes on; done and hard acted on 0.3 s into the pause, each written once; a word that is no rating said not caught each time; silence asked about once), `tests/kernel-voice.mjs` (85 checks).

Not measured: the iPhone itself (whether it gives the clock back by itself, how soon it unmutes the microphone, whether a new context starts there without a tap while it records), and Whisper's time on the phone for one word, which stays the largest part of the wait for done and a rating; the next step there is still a model whose work follows the length of the sound (§11.50).

### 11.56 Cards: the Anki part for someone else (migration 050; the OS unchanged)

A person with their own login gets a page with only Anki, at its own address, from the same source files. The server decides what an account may do: a second list, `pos_private.cards_access`, beside the owner's; every function that asks for the owner's list goes on refusing these accounts, and only sync (one workspace, Anki records only) and the voice clips bucket (own folder, capped) know the new one. Since migration 051 anyone may create an account there and wait; the owner, signed in on that page, approves, declines or removes (`pos_cards_account_v1`). Premises, setup and limits: [CARDS.md](CARDS.md).

### 11.57 Review by voice: it listens for the word, and may be spoken over (v0.9.156)

The owner's asks of 2026-12-26: "done" and the ratings heard more surely; a rating taken while the answer is still being read; something close to a word asked back ("did you mean good?"); breathing no longer written as words; no robotic voice; what is recorded stays.

**Premises.**

1. *Free transcription answers the wrong question.* Whisper asked "what was said?" chooses among all words, so a clipped "good" comes back as "could". A step waits for a handful of words, so the question is which of them, and how surely: each word's probability given the sound, held against what Whisper would write freely (`PersonalOSDictation.spot`; one encoding, one decoder step for the first tokens, the two best words scored whole, the free text only when neither is sure). `voiceVerdict` turns the scores into sure (act), close (ask), or nothing.
2. *A wrong rating costs more than a question, and a question more than nothing.* Hence three outcomes, not one threshold: "Good?" is answered yes, no, by another word, or by silence (four seconds, back to the rating). The same guess is not asked twice on a card, and "Done?" at most once while thinking.
3. *A breath has no pitch.* A voiced sound repeats itself 70 to 400 times a second. `voiceVoiced` looks for that before Whisper is asked anything; what Whisper writes in brackets, "(air whooshing)", is not words either (`voiceSpoken`).
4. *Over the answer the microphone hears the reading.* The segmenter then takes the reading's own level as its floor (1.8 times the loudest tenth of the last 2.5 s), drops anything longer than a word, and only the words themselves count, never one that is in the answer. Nothing is asked over the answer. The question is still read with the microphone deaf.
5. *The voice is Kokoro's or none.* A card with no recording is shown to be read by eye, answered and rated as any other; the device's own voice is no longer used in a review (it still is for 🔊 when chosen).
6. *A recording belongs to the card, not to the plan.* `sharePrune` used to delete what was not due in the next days. It now gets every card's words: only what no card says any more goes, after two days. A cards account whose folder is full gives up its 200 oldest clips not due soon.

Dashes and parentheses are read as commas (`marks` in `src/speech.js`), the owner's choice after hearing three ways; a clip's key is its words, so only lines with such marks are recorded again. The first press on ▶ Start or ⏸ Pause after a minute away counts (the line was redrawn between press and release; found on Cards, now fixed at the source).

**Measured** on synthetic speech, 34 voices with several accents, clean, quiet and noisy, Whisper base (English): "done" and "read again" 56 of 68 before, 68 of 68 after (2 of them asked back); ratings 168 of 204 before, 198 after (9 asked back). None of 80 other phrases ended an answer; 5 of 80 were taken for a rating. The pitch check kept 459 of 459 words and none of 120 synthetic breaths. The app uses the multilingual Whisper base, and nobody's real voice or iPhone has been measured. Limits are in `voiceVerdict`.

**Said twice** (v0.9.158): "Good, good." was written rightly and refused, since a rating had to be the word once, by the words and by the scores alike. A word repeated is that word (`voiceOnce`), over the answer too; two different ratings are still neither.

Tests: `tests/voice-listen-browser.cjs` (also on the Cards page), `tests/kernel-voice.mjs`, `tests/voice-keep-browser.cjs`, `tests/voice-share-browser.cjs`.

### 11.58 The speech made in the cloud (v0.9.157, migration 052)

The owner's ask of 2026-12-26: speech for his cards and his friends', at any time, whenever the next two days are not all recorded, with nobody's computer on. How to set it up: `docs/CLOUD_VOICE.md`.

**Premises.**

1. *A clip's name is a hash of its words, voice and speed.* Whoever makes it, the devices find it. So the job must cut and name exactly as the app does: `cloud/voice/code.mjs` takes those functions out of `src/speech.js` and `src/kernel` themselves, the newest from the public repository at each run (the copy in the container when that fails). A test runs the job on every change.
2. *The full model on a processor sounds as it should and is fast enough* (about 0.6 s of work a second of speech), which costs nothing within Google's monthly free amount. The laptop's graphics chip is the suspected source of the hoarse clips, not a proven one.
3. *A job, not a server.* It wakes every hour, asks which accounts changed (`pos_voice_work_v1`), and ends in seconds when none did. Nothing waits for it and nothing can be sent to it.
4. *It holds the least it can.* Its own login, on a list of its own (`voice_makers`): it reads the text of the cards of the accounts let in, and adds clips to their folders up to their cap. It cannot change or delete a clip, read anything else, or sign in as anyone. No secret key of the server is used.

A device says which voice, speed, read-back, code word and time zone it uses and learns when the job last looked. A computer then makes nothing by itself for three hours after that (Start still does). A phone clears, once a day, what no card says any more.

Tests: `tests/voice-cloud.mjs`, `tests/voice-share-browser.cjs`. The container itself is built by Google Cloud and has not been built in a test.

### 11.59 The long notes in a window over the day (v0.9.159, no migration)

The owner's ask of 2026-12-27: with an entry's text editor open, move it around, resize it, and create new entries.

**Premises.**

1. *Modality was the block, not size.* The editor was a modal dialog: the browser makes everything behind one inert. Smaller but modal, it would still have allowed nothing. It is now opened with `show()`, not `showModal()`.
2. *An editor over a live day must survive the day.* Each save reads the entry afresh and changes only its notes, so edits of the day pass through. Undo does not: Ctrl+Z puts back a whole day as it was. The editor used to empty that history on opening and closing; it now writes each saved note into the copies (`pos:notes-saved`, `ActivityNotes.carry`), so the history lives and never takes writing away. A person's log has its own undo, which starts over when their note is saved.
3. *What is hidden under the window is not a target.* A drag in the day finds no interstice under it, and an entry let go on it goes nowhere (a browser would drop its text into the writing).

**The owner's choices.** The window itself moves and resizes; another entry's ⤢ saves and takes the same window over; it opens large each time, as before; on a phone, a sheet from the bottom.

**Decided in building.** The header drags, edges and corners resize (340 by 240 px at least, the header always within reach). The place lasts from entry to entry and is forgotten on closing. Under 760 px wide the tools are one line that scrolls and the Notes panel covers the writing. The sheet opens at 60% of the screen, its top edge or header sets the height, the day scrolls clear of it, and while the keyboard is up for a field in the day it steps down to its title. The heading follows the entry's activity, time and day. An entry removed while written about keeps its writing in the window, saved if the entry is put back. Escape closes from inside the window only.

`src/note-window.js`, `src/note-window.css`, `src/activity-notes.js`. Test: `tests/note-window-browser.cjs` (laptop and phone; the keyboard is simulated, no iPhone has been tried).

### 11.60 One rule for a spoken rating (v0.9.160, no migration)

The owner's report of 2026-12-27: "I said again, or so again, and it didn't register"; and the ask: "draw a rule that you can apply to the whole thing so that I don't have to update this again."

**What was wrong.** A rating had to match a list of phrases, and each fix added one (§11.57 "said twice"). Run through v0.9.159's code: "Again, so again", "and again", "no, again", "yeah, good", "pretty good", "that was hard" were all refused, and "I said again" read the card again. Over the answer the list was shorter still: even "so again" was dropped there, without a word.

**Premises.**

1. *Ratings are a closed set, ways of saying them are open.* Listing the open side never ends. So the four words are what is looked for, and the sentence around them only decides how sure it is.
2. *The cost of a gap must be small.* Small talk is still a list (`VOICE_SMALL`), but a word missing from it costs a question ("Good?"), not silence and not a wrong rating. After the answer something not understood was already said aloud ("Didn't catch that."), so the question costs nothing more.
3. *One place.* `voiceNamed` in the kernel; the rating step, "Good?" and the reading of the answer all ask it.

**The rule.** One rating named, with only small talk around it: taken. One among other words, or two different ones: the last is asked back. Denied ("not good", "wasn't that hard"): not named. Over the answer: only the first case counts, still never a word that is in the answer. Words that only sound like a rating ("could", "for", "two") count when said alone, as before.

**Also.** "I said again" and "I'd say again" rate; "say that again" and "read it again" still repeat. "Not done" does not end the answer. When the words written deny or name another rating than the one the scores favour, the words win. "Didn't catch that." can be spoken over: the microphone was deaf during it, which is just when the owner says the word again. This replaces §11.57's "two different ratings are still neither": they are now asked about.

Tests: `tests/kernel-voice.mjs` (2,200 phrasings built from small talk and the four ratings), `tests/voice-listen-browser.cjs`. Not measured: the owner's voice and iPhone. The rule starts from what Whisper writes; a word it writes wrongly is another matter (§11.57, the scores).

### 11.61 Images in cards, on every device (v0.9.161, migration 053)

The owner's ask of 2026-12-28: paste, copy and drag pictures into image cards and cloze cards, see them on the phone, and make them smaller so they take little room.

**Premises.**

1. *A note holds an image's name, not its bytes.* Records stay small and sync as before; the bytes need a place every device reaches: a private bucket, as for kept speech (§11.34).
2. *A name's bytes never change.* Each image added gets a new name, so it is sent once and taken once, and what is missing is a comparison of names. An import that brings another picture under a name already sent is not noticed.
3. *What cannot be made again is not deleted by itself.* Speech is swept because it can be made again; images never are, even when their note is deleted.
4. *Shrinking cannot be undone*, so it stops where small labels stay readable.
5. *The note's text stays Anki's HTML as written.* The box shows `<img>` as pictures and `<br>` as line breaks and gives everything else back letter for letter. It is not a full rich editor: that would rewrite the HTML of every note it opens.

**The owner's choices.** Up to 1600 px wide, about 200 KB; pictures inside the text; on the Cards page images can be added but do not travel.

**Decided in building.** WebP, JPEG where the browser cannot write WebP; a drawing already smaller than its copy stays as it is; photos are always written anew, which drops where they were taken. A paste with words is words (Word adds a picture of the text). Images of old imports over 500 KB travel as a small copy; the device keeps its own. Images due soon go first. Sending stops at 700 MB, to leave room for speech in the free gigabyte. The line under the decks says what is on its way or missing.

`src/anki-images.js`, `src/anki.js`. Tests: `tests/anki-images-browser.cjs` (laptop and phone size, storage stood in), `tests/anki-images-policy.mjs`. Not tried: a real iPhone, Safari, the real storage.

### 11.62 A backup is not a place to work (v0.9.162, migration 054)

The owner's report of 2026-12-28: the phone did not update. It had gone from the laptop's cloud workspace to the old one; Spirit's automatic entries there then made the old one look recently used.

**Premises.** (1) "Changed last" does not mean "in use": opening a stale copy makes Spirit write in it, so follow mode (v0.9.102) can point backwards. (2) Which copy is live is a decision, so it is recorded (`workspaces.archived_at`), not guessed. (3) A backup must stay readable and must not be lost.

**The rule.** A device on a backup sends what it had, then opens the live workspace by itself, whatever its settings. A backup is never offered to another device. A computer lists backups under Cloud sync, to download as a file that Data & migration imports, or to use again; a phone does not list them. An app older than this still gets pointed at the live workspace, since the server decides. The last live workspace cannot become a backup.

Test: `tests/backup-workspace-browser.cjs`.

### 11.63 An image card is answered by voice like any other (v0.9.164, no migration)

The owner's ask of 2026-12-29: "I can look at it and be doing something else with my hands and just want to say done." Image cards took only taps since 2026-12-04.

**Premise.** "Done" and the ratings do not depend on what the card holds; only what is read does. So the image step is gone rather than extended: `voiceNote` in the kernel gives any note's question, answer and extra, and an image card is one whose question is "look" and whose answer has no words. "Done?", "Good?", read again, more, previous, stop and the reminder come with it.

Tests: `tests/voice-review-browser.cjs`, `tests/kernel-voice.mjs`.

### 11.64 Decks shared between friends, live (v0.9.165, migration 055)

The owner's ask of 2026-12-30: "share my decks with friends and allow them to share their decks they want with me. During the share we see each other's deck in real time." Chosen for each share: the cards held back, study or look only, who may change cards, progress, the review as it happens, and what remains when it stops.

**Premises.** (1) What a card says can be shared; how well someone knows it cannot. (2) One source of truth: the owner's records, read through one function; the friend's records hold only their answers. (3) The server decides what is seen. (4) The live signal says that something changed, and the truth is asked for.

**The shape.** Shared cards take their place in the Anki model under ids that start with `sh.` (`PersonalOSAnkiShare.merge`), so study, voice, search and image cards work on them unchanged. This is the first use of Supabase Realtime: one private channel per account, sent to by the database alone. Everything also works without it, by asking.

**Changed from §11.61.** A Cards account may keep images in its own folder of `pos-anki-media` (50 MB), for the decks it shares.

Details, limits and set-up: `docs/DECK_SHARING.md`.

### 11.65 What is written in Anki is kept (v0.9.166, no migration)

The owner's ask of 2026-12-30, after losing a long card: "When I'm writing in any text editor in anki and leave it unsaved the text needs to be saved. It must be saved." The long notes of the day had this (§11.16); the Anki editors had nothing. Escape, ×, Cancel, a reload and closing the tab each dropped the text, and so did pressing the Anki button over an open editor, because `UI.open` drew the whole screen again.

**Premises.** (1) A text is safe only once it is out of the page. (2) A closing page gives no time to a database, so the last write is synchronous (localStorage); a browser may clear or refuse that, so IndexedDB (`personal-os-anki-drafts`) holds it too and the newer is read. (3) A draft ends when its card is on the disk or when the owner discards it, never because an editor closed. (4) A draft never writes over what changed elsewhere.

**The owner's choice.** A card that exists, left without Save, takes its changes (over: they wait as a draft).

**The shape.** `PersonalOSAnkiDrafts` keeps drafts and decides nothing. Every way out of an editor goes through its `leave()`: `UI.closeEditor` calls it, so code that closes an editor cannot lose what is in it, and `UI.render` leaves an open editor in place. `base` (what the card said when opened) tells a change made elsewhere. A new card's draft remembers the note it became until that note is on the disk, so a crash between the two neither loses nor doubles it. At a start only drafts an earlier page left are acted on (`behind()`), and not those another page holds (Web Locks; only Cards opens in two tabs).

**The cursor.** Enter and a paste are put in the box by a command, and a browser does not scroll to those: the cursor went on below the box until the next letter. `reveal()` in `src/anki-images.js` follows it, once per frame, in the box, the panel and above a phone's keyboard.

Tests: `tests/anki-drafts-browser.cjs`, in the OS and on the Cards page.

### 11.66 Writing and finding cards (v0.9.167, no migration)

The owner's ask of 2026-12-30: Save floating while writing, basic editor tools, and a Browse that helps: filters by tag, deck, date added and shared or personal, with the tags and dates on each card.

**The owner's choices.** The word is Save everywhere (over Add on new cards). A new card saved leaves an empty editor, same deck and tags (over staying on it, or closing). Lists, highlight and text color beside bold, italic and underline (not super- and subscript, nor formatting kept from a paste). In Browse also: study state, hard cards, last edited, and acting on several cards; the band of filters can be hidden (asked the same day), and what is still in use is then named.

**Premises.** (1) A button that is needed at any moment has a place that does not depend on how long the card is: the window has a bar above, a bar below, and only what is between them scrolls. The window is as tall as what is seen (`visualViewport`), so a phone's keyboard does not cover Save. (2) The note stays Anki's HTML, so formatting is a way of showing it, not a format of its own. (3) The browser's own editing commands are used, because only they are known to its undo. (4) A list answers "which cards are like this?"; what it was asked outlives a look at one card.

**The box.** `field()` in `src/anki-images.js` builds elements for a fixed set of tags that have their end, and writes them back. An element carries the tag it came from only when that tag says more than the box shows: Chrome treats an element with an attribute it does not know as foreign, and puts what is inserted inside it instead of beside it. Positions are counted in what is seen (a letter, a break and a picture are one), no longer in the source. Styles are shown from a short list of properties; no attribute of a card's HTML reaches the page.

**Browse.** One pure function (`ankiBrowse`) takes the collection, the filter and the time. Bulk changes give a patch and what was there before, so Undo is the same for all; a change of more than 900 records is announced to sync, as an import is.

**Also.** `ankiPlainText` and `voicePlain` put a break between a list and the words before it, so lists are searched, shown and said line by line; the speech of cards with a list is made anew once.

Tests: `tests/kernel-anki-browse.mjs`, `tests/anki-writing-browser.cjs` and `tests/anki-browse-browser.cjs` (both also on the Cards page, which has no global `box-sizing`), and whose cards they are in `tests/deck-sharing-browser.cjs`. Not tried: a real iPhone, Safari.

### 11.67 A card duplicated, what was saved said large, a window as large as wanted (v0.9.168, no migration)

The owner's asks of 2026-12-30, after §11.66: duplicate a card in Browse; the deck bold and a little bigger; the saving message "big and disappears"; no Close beside ×; the review's bar floating down a long card; the editing window enlarged at will; the cards in the preview numbered.

**The owner's choices.** Duplicate opens the copy to be changed (over making it at once), "but the way it appears should give a sense it was duplicated". The deck in a color too. The message warm, and not always the same.

**Premises.** (1) A copy is worth making only to be changed: two cards that say the same ask the same twice. So it is a new card only once saved, and one nobody changed leaves nothing. (2) What is seen to come out of a thing is understood as its copy: a sheet leaves the row and grows into the editor, the editor has a second sheet behind it, and the saved copy stands under its card. The editor is there from the first moment, under the motion, so nothing typed is lost; with reduced motion there is none. (3) A message about something done is not something to answer: `UI.cheer` takes no pointer and no focus. (4) A button pressed again and again stays where it is: the next card's window is as tall as the last.

**The shape.** `openEditor(null,{copy,row})`; `browse.twin` holds the pair until the list is asked something else; `UI.sizing` keeps `pos:anki:editor-size`; `--ak-head` is kept by a ResizeObserver for what is sticky under the tabs. `render()` keeps the scroll for the same card and starts the next one at its top (before, a card after a long one began in its middle).

Tests: the same three files, and a copied picture in `tests/anki-images-browser.cjs`.

### 11.68 A card written in a window over any tab (v0.9.169, no migration)

The owner's ask of 2026-12-31: while a note is edited or added, still click on other tabs, the schedule for one, and resize the window.

**The owner's choices.** The window floats over the other tabs (over waiting in the Anki tab); the next card's opens where and as large as the last one stood, also after closing (over the middle each time); on the iPhone a sheet from the bottom, as the entry's text editor (over full screen).

**Premises.** (1) As in §11.59, modality was the block, not size: a wall over the whole page stood between the owner and the tabs. (2) What is over every tab cannot live in one: the panel of a tab that is not open is hidden and inert. The window stands in a layer of its own on the page (`UI.layer`), which has the tab's look and takes no room. (3) Once a card can change behind its editor, Save must not write back what the editor only happened to show. Fields nobody touched follow the card; a field touched here is the owner's word, as before (§11.65). (4) A message must be where the eyes are: with the Anki tab out of sight, what was saved and its Undo are said at the bottom of the screen. (5) A key belongs to what is seen: Ctrl+Z in the window or in the Anki tab is never the day's.

**The shape.** `src/note-window.js` holds several windows (`open`, back to front; the one pressed or written in is in front, and the app's own dialogs are over all). `attach` takes `usual` (where it stands until moved; height null is as tall as its content), `placed` and `moved`; `big` fills the room under the tabs. `UI.writer` is the card's window, `UI.editor` a dialog in front of the Anki tab: only the second holds up redraws, the review's keys and what comes from sync. `dlg.follow` takes a change made behind it (the card's deck and tags, the list of decks), `dlg.quit` closes it when another workspace opens. `pos:anki:editor-size` keeps `{box, sheet, big}`; a size kept by v0.9.168 is read. The Cards page has the same window.

**Decided in building.** It opens under the tabs, so they are clear of it, also when enlarged. Not resized, it gets lower as it is moved down, so Save stays in sight. The lower right corner shows it can be pulled. The same card asked for again brings its window forward. Closing the Anki tab closes the window; the writing is kept as always.

**Found on the way, fixed.** Ctrl+Z in a review ("Previous") also took back the last change of the day, unseen. After Share was pressed in the Share dialog, Escape did nothing: the button pressed was disabled and the cursor left the dialog with it (this also failed `tests/deck-sharing-browser.cjs` now and then).

Test: `tests/card-window-browser.cjs` (laptop and phone, and on the Cards page; the keyboard is simulated, no iPhone has been tried).

### 11.69 Tab writes in a card (v0.9.170, no migration)

The owner's ask of 2027-01-01: while a card is written, Tab puts in a tab, or makes a bullet a bullet under the one above, and does not go to another field. Nothing handled the key in the card's boxes, so the browser moved to the next control. The day's long notes already had it.

**Premises.** (1) In a text, Tab is writing; leaving is for the pointer and Escape. (2) The note is HTML, where a tab character shows as one space, and in Anki's text format it parts fields; so a tab is two em spaces (as wide as a browser's tab), which every place that shows a card draws, and which search and speech read as a space. (3) Shift+Tab undoes Tab and nothing more, so it does not take a line out of its list. (4) A key that moves text never writes over what is selected.

**The shape.** `tab()` in `src/anki-images.js` uses the browser's own `indent` and `outdent`, so its undo knows them. They are right only where a list in a list stands beside the line it belongs to (`<ul><li>a</li><ul>…`), and take the other form apart (`<li>a<ul>…</ul></li>`, which is valid HTML). So the box always shows the first form and `write` gives the second; a card that came with the first (Anki's own editor writes it) keeps it. Where the command would quote a line instead of moving it, that is taken back and the line gets a tab. A card's face centers each line, where a tab at its beginning could not be seen, so a text with such a line stands from the left (`ak-tabbed`).

Tests: `tests/anki-writing-browser.cjs` (also on the Cards page), `tests/anki-text-import-browser.cjs`. Not tried: a real iPhone, Safari.

## 12. Interface

### 12.1 Design system

One token file defines everything visual; a lint rule rejects raw values outside it.

| Token group | Values |
|---|---|
| Type scale | 12, 13, 15, 18, 22, 28 px; minimum 12 px on laptop, 13 px on phone |
| Spacing | 4, 8, 12, 16, 24, 32, 48 |
| Radius | 6 (controls), 12 (cards), full (pills) |
| Color | Neutrals (background, surface, border, text, muted text), **one accent**, semantic colors (success, warning, danger), bucket colors as data colors only, all with light and dark values |
| Elevation and layers | Named layers (base, sticky, popover, dialog, toast) instead of numeric z-index |
| Motion | Two durations, respects reduced motion |

Components, used everywhere (personal, companion, Spirit, review): **Button** (primary, secondary, quiet), **Field**, **Select**, **Card**, **List row**, **Tabs**, **Dialog**, **Toast with Undo**, **Badge**, **Empty state**, **Day timeline**, **Proposal preview**. Companion screens reuse the personal components with companion data; there is no second visual dialect.

### 12.2 Navigation

- **One top bar**: current workspace (personal or a companion), a Needs you count, the command bar, and one menu holding sync, backup, sound and settings.
- **Workspaces** keep their state when switched (exists).
- **Three days** (v0.9.149, §11.49): on a window of 1200 px or more, a click on Daily schedule while it is open shows the day before and the day after beside the day, the middle raised; another click hides them.
- **A folded header peeks on hover** (v0.9.118): with a mouse, resting on the ⌄ tab for 150 ms slides the folded header over the schedule, under the tab, so nothing below it moves; it stays while the pointer is on the tab, the header or a menu the header opened, and folds back 400 ms after the pointer leaves, with a short fade. Crossing the tab on the way to the browser's tabs does nothing. Peeking is not saved: a click on the tab still keeps the header open or folded. Touch keeps the tap only (no hover on a phone). Choices (the owner's, 2026-12-03): over the schedule, not pushing it down; the phone unchanged. `src/workspaces.js` (`data-peek`), `src/workspaces.css`. Test: `tests/header-peek-browser.cjs`.
- **Phone**: the bar collapses to icons; content starts within the first fifth of the screen.
- **Recovery** (drafts, version history, conflicts, backups) lives in one Recovery screen, reachable from the menu and from any error, not scattered through daily screens.

### 12.3 Vocabulary

Name what the owner intends, not what the system does. Examples of the rule:

| Instead of | Say |
|---|---|
| Run AI on this entry | Work on this |
| Include in this entry's cloud AI context | Let it read this |
| Reload cloud plan | (automatic; shown only on error) |
| Preserve draft as recovery version | (automatic; visible in Recovery) |
| Approve weekly review and priorities | Accept this week's plan |

A short vocabulary file in the repository lists the approved terms (Goal, Activity, Entry, Question, Reflection, Work product, Version, Proposal, Needs you, Recovery) and is checked when writing interface text.

### 12.4 Interaction rules

- **Undo instead of confirm.** Every reversible action applies immediately with a toast offering Undo. Confirmation dialogs remain only for irreversible actions: sending outside the OS, permanently deleting files, revoking access.
- **No polling for state the app can be told about.** Auth changes, sync, tab coordination and links use events.
- **Honest states.** Saving, saved, offline, failed, uncertain: one status component, consistent wording.

## 13. Code, build and hosting

### 13.1 Repository layout

The repository moves from one HTML file built by patching into a small set of packages. Plain explanation of the tools: **TypeScript** is JavaScript with declared shapes, so mistakes like a missing field are caught before the app runs. **Vite** is the tool that turns source files into the files a browser loads, and runs a live local copy while building. Since v0.9.20 Vite serves the live copy (`npm run dev`); the production file is still assembled by `scripts/assemble.mjs` in the original order, until code moves into real modules (step 1.1). Edge Functions stay in `supabase/functions/` (the Supabase command line expects them there) rather than a separate `workers/` folder.

```
personal-os/
  packages/
    kernel/      shared logic: time, day start, planner, taxonomy, patterns, derivations (no browser or server code)
    schema/      one schema per record type and per API message; generates validators for app, workers and database checks
    client/      local replica, sync coordinator, operation queue, file cache
    ui/          design tokens and components
    app/         screens: Day, Calendar, Taxonomy, Goals & reflections, Review, Needs you, Recovery, Spirit command bar
    spirit/      local runtime adapters (Ollama, LM Studio, WebLLM), Spirit features on top of kernel
  workers/
    executor/    durable runs (Edge Function), imports kernel and schema
    extractor/   file extraction and chunking
    notifier/    email and Web Push delivery
    calendars/   fetches private iCal feeds into calendar_event records (no AI)
  supabase/
    migrations/  numbered, additive SQL migrations (continuing from 024)
  legacy/        the compiled Stage 1 bundle with all earlier patches already applied (exists since v0.9.19),
                 shrinking as screens move out (13.2); legacy/history keeps superseded build scripts
  tests/         kernel property tests, sync tests, end-to-end tests
```

### 13.2 Leaving the compiled bundle (strangler pattern)

The compiled Stage 1 bundle is replaced one screen at a time. Each step moves one screen to `app/` using `ui/` and `kernel/`, keeps the old screen available behind a setting until the new one is trusted, then deletes the old code. The order follows daily value and risk: design tokens first (no behavior change), then the kernel, then Day, Calendar, Taxonomy, Goals & reflections, Review, Analytics, Metrics, Expenses, Places.

A goal's editor opens again (v0.9.117). A goal card's ✎ (Annual, Quarterly, Monthly) opened its editor with a portal through a global `ReactDOM`, which the single-file build never defines (react-dom is the module's `m()`), so the ✎ took the whole app down to its error screen ("ReactDOM is not defined"); records were untouched. Inside the card the short name `m` is the card's own state, so the bundle now calls `stage2CreatePortal` (`src/goals-workspace.js`). It was the bundle's only reference to an undefined global of that kind. Test: `tests/goal-editor-browser.cjs` (laptop and phone; fails without the fix).

### 13.3 Tests

- **Kernel property tests**: random days with locked entries, day starts such as 05:00, overnight entries and daylight-saving transitions, asserting invariants (locked entries never move, durations are conserved, nothing is counted twice, every minute belongs to exactly one logical day).
- **Sync tests**: two simulated devices plus a worker making concurrent changes; the result must match the conflict rules of section 6.2.
- **Run tests**: kill the executor at every step boundary; resume must never replay a succeeded step.
- **End-to-end tests**: a real browser on desktop and phone sizes, opening the app offline, editing, syncing.
- **Real tests** that automation cannot replace: a real model call, a real phone notification, a real restore.

### 13.4 Hosting and working while building

| Environment | What it is | Data |
|---|---|---|
| **Local** | `npm run dev` on the laptop: a live copy at `http://localhost:5173` that updates as files change (exists since step 0.2) | Staging Supabase project; never production |
| **Preview** | Every pushed branch gets its own preview address from the host (off until previews are set to use staging) | Staging Supabase project |
| **Production** | The main branch, deployed to the production address | Production Supabase project |
| **Offline single file** | The build also emits one self-contained HTML file, for use if the host is down | Production |

Host: **Cloudflare Pages, free plan** (builds from the private repository; 500 builds per month; static files only). Project `personal-os-8a1.pages.dev`; Porkbun DNS record `CNAME os → personal-os-8a1.pages.dev`; build output directory `public` until step 0.7. A Cloudflare Worker with the same purpose was created by mistake and is to be deleted; Pages was chosen so DNS stays at Porkbun. The app is a plain static build, so Netlify (when credits return), Cloudflare and others are interchangeable; switching is a settings change plus the two caveats below.

Two browser facts shape any host change:

1. **Browser storage belongs to an address.** Local data, Spirit memory and service worker registrations at `site-a` are invisible at `site-b`. Before moving the production address: sync everything, download a full backup, then sign in at the new address and **open the existing cloud workspace** (Cloud sync → Available synced workspaces → Open); never "Enable cloud sync for this copy", which would create a second cloud workspace. Phase 0 moves Spirit memory into synced records (step 0.5) before the move (step 0.7) for this reason. The production address is a subdomain of the owner's domain, **os.jmsquared.work** (registered at Porkbun, DNS kept at Porkbun), so later host changes only change one DNS record and are invisible to browser storage.
2. **Ollama's allowed origins must include the new address** for Spirit. Supabase needs no change: sign-in uses email and password, and its APIs accept any address.

Database changes go through `supabase/migrations` in the repository, applied to staging first, then production, from the Supabase command line or a GitHub Action. Migrations are additive: new tables and columns first, code that uses them second, removal of old structures only after a release cycle.

## 14. Security and privacy

- **Row-level security** on every table: a record is visible only to its owner; companion workers act under a service identity restricted by grants checked in the same functions.
- **Secrets** (provider keys, repository tokens, notification keys) live only in server secrets, never in the app or repository.
- **Data leaving the owner's control** is enumerated: model providers (only what manifests show), email and push providers (notification text, kept minimal), GitHub (output repositories). Nothing else.
- **Calendar addresses**: private iCal addresses are credentials. They are stored owner-only, used only by the calendar job, never sent to a model, and can be revoked at the calendar provider.
- **Share grants**: each companion has an explicit list of what Spirit may hand it; handoff manifests show exactly what was shared.
- **Local models**: Ollama is reachable only from allowed origins; remote access goes through Tailscale, not an open port.
- **Generated content** is displayed as text or downloaded; never executed in the app.
- **Revocation** stops future use. It cannot unsend data already transmitted, and the interface says so.

## 15. Recovery and operations

- **One backup** covers every store: all records (all scopes, including device scope from the device making it), a manifest of file bytes with checksums (bytes optional, for a complete offline copy), and settings. Restore is per scope and never replays runs, charges or notifications: restored runs and notifications come back in a terminal state.
- **Before restoring**, open runs, unknown steps and pending notifications are reconciled.
- **Retention**: deleting a file removes its bytes, extractions, chunks and excerpt grants, and records what was sent to providers before deletion.
- **Orphan cleanup**: a scheduled job lists bytes without records and records without bytes for owner review.
- **The scheduler's own log** (migration 048, December 4, 2026): pg_cron records every run in `cron.job_run_details` and never removes them; with the worker dispatcher running every minute that was about 4.6 MB a week of the free plan's 500 MB. A daily job, `personal-os-prune-cron-log` at 04:17 UTC, keeps the last 7 days.
- **Releases** are tagged; each release notes its migrations, and the app shows its version and the database schema version it expects.

## 16. The path from v0.9.19

Each step names what it changes, the principle it serves, and the evidence that it is done. Phases are ordered so that each one makes the next cheaper. Daily use continues throughout: every phase ships behind settings or in additive migrations, with a backup before any data change.

### Phase 0. Stabilize, host, protect (done)

| # | Step | Principle | Done when | Status |
|---|---|---|---|---|
| 0.0 | **Make GitHub the source of truth.** Reconstruct the v0.9.19 source from the released file (modules extracted at their exact boundaries, patched Stage 1 bundle frozen in `legacy/`), add migrations 017 to 024, the 0.9.19 worker, tests, and the architecture documents; tag `v0.9.19`. Record which migrations the live Supabase project actually has (`docs/check_installed_migrations.sql`) | 3, 6 | `python3 build.py --check` on a fresh clone of `main` reproduces the v0.9.19 file byte for byte; the repository's migrations match the live database's list | **Done**: source reconstructed byte-identical (pull request 24), migrations 001 to 024, notify function and a full migration test added (pull request 25); the live database has every migration through 024 (owner's check, November 9) |
| 0.1 | Remove the excerpt truncation: read text files of any size by chunking in the browser (TXT, MD, CSV, JSON), with page-like navigation and a "fully read / partly read" label | 6 | The file from the owner's test opens completely; a question about its last section is answered from the last chunk, and the manifest shows all chunks | **Done in v0.9.20**: text files up to 6 MB split into lossless parts with section labels; whole-document and most-relevant reading with a stated manifest; cloud excerpts state exactly what they cover. Verified on the 5.0 document (12 parts, last-section question answered from part 12; full pass reads all 12) |
| 0.2 | Move the repository toward the layout of 13.1 with a live development server, while the built app stays unchanged (legacy bundle wrapped, not rewritten) | 13 | The built app is byte-identical to the last release, and `npm run dev` serves a working live copy that reloads on save | **Done in pull request 27:** Node build (`scripts/`) byte-identical to v0.9.20; Vite development server with live reload and a development banner; `dist/site/` as the future hosting folder; migrations moved to `supabase/migrations/`; static files in `static/`; Windows-safe line endings; GitHub Actions run every check and attach the built app to each pull request. Vite bundling (not only serving) begins when the kernel becomes real modules in step 1.1 |
| 0.3 | Create a staging Supabase project; apply the migrations to it; load a scrubbed copy of production | 9 | A local dev copy signs in to staging and syncs without touching production | **Done** (November 9): `scripts/migrate-remote.mjs` applies migrations with `psql`, records each in `pos_migrations.applied` (reruns apply only new files; a failure stops the run unrecorded; 007 and 010 skipped; refuses an unrecorded database unless `--baseline`; refuses production unless explicitly allowed) and enables the owner account; the manual workflow "Apply migrations to staging" runs it with the secret `STAGING_DATABASE_URL`. Tested against a real Postgres 16 server with the Supabase stand-ins (14 checks), and the Storage rules for private files are now tested as the signed-in role. **Staging in use (November 9):** project `personal-os-staging` created, migrations applied by the workflow with the owner enabled, live copy running on the owner's laptop (Appendix A). **0.3b, scrubbing tool** (pull request 34): `npm run scrub -- <backup.zip>` runs on the owner's laptop and writes an importable JSON plus a report; personal text replaced word by word with same-length made-up words under a fresh random key each run (linked names still match, nothing traceable); IDs, dates, times, numbers, colors, short codes and day indexes kept; calendar addresses and emails replaced; credentials and device-only settings dropped. Tested end to end: the app's own backup of planted personal text, scrubbed, contains none of it and imports through Data & migration collection for collection. The owner scrubbed a real backup, reviewed the report, imported it into the local copy and enabled sync to staging |
| 0.4 | Remove all built-in personal defaults from the code (compass, timeline, goal titles, anchor rules, metrics, any other owner content in the compiled bundle); a new user starts empty. Take down or blank any older deployment that still serves them | 8, 14 | A search of the built files finds none of the owner's personal text; the old Netlify address no longer serves it | **Done in v0.9.21**: default taxonomy, daily focus, compass, goals, timeline, anchor rule, metrics and reference calendar emptied in the frozen bundle (about 12,000 characters); compass label no longer shows a target date; Spirit's manual examples and the Legal template's default priority made generic. The built app contains none of the owner's personal text; a fresh workspace starts empty and every main screen opens; an existing workspace is unchanged by the upgrade (tested). The old Netlify site was deleted by the owner |
| 0.5 | Move Spirit memory into synced records before changing addresses | 9, 15 | A fresh browser shows the same Spirit dismissals and ledger after sign-in | **Done in v0.9.22 with migration 025**: learned state in the synced collection `spirit-v1` (record type `spiritState`), one record per device and kind so devices never conflict; thresholds in one shared record; model choices, auto-planning, conversations and briefs stay on the device with a local mirror of learned state; existing local memory moves into synced records on first start; only the device that planned an entry may infer a dismissal from its absence; included in Data & migration backups. Tested: a fresh browser shows the same dismissals and ledger and does not replan; the server accepts these records after 025 and refuses them before |
| 0.6 | Full backup procedure for the move (records, Spirit, file manifest) | 15 | Backup downloaded and checked | **Done** (pull request 36): the Data & migration backup already holds all saved records, Spirit's learned state (since v0.9.22) and device settings; `npm run check-backup -- <backup.zip>` verifies it on the laptop (every file present and matching its checksum, no unrecorded files, records agreeing with the manifest's counts, no errors recorded by the app) and prints entries, days, minutes, categories and Spirit records to compare with the app. Tested on an app-made backup and on damaged, extended, truncated, miscounted and error-carrying copies. **Gap carried forward:** companions, their records and private files are not in this backup; they stay in Supabase until the single backup of section 15 covers every store |
| 0.7 | Deploy the real app at **os.jmsquared.work**: Cloudflare Pages build command `npm run build`, output directory `dist/site`, preview deployments off until step 0.3; open the existing cloud workspace at the new address (never "Enable cloud sync for this copy"); re-enter device settings and Ollama origins | 9 | https://os.jmsquared.work loads the current release; data verified after opening the cloud workspace | **Done** (November 9): https://os.jmsquared.work is active and the owner is signed in there. Hosting: `dist/site` with security and caching headers (`_headers`), `robots.txt`, Node version pinned; `tests/site-browser.cjs` serves the folder and checks the app. Supabase needed no address changes (password sign-in). The DNS target first had a trailing slash, since corrected |

### Phase 1. Foundations

| # | Step | Principle | Done when | Status |
|---|---|---|---|---|
| 1.1 | Kernel package: day start and logical day, schedule planner (personal shortening rule and companion overrun rule), taxonomy, pattern engine, derivations | 1, 10 | Every module of the app uses the kernel's rules, with no private copies; the executor's rules, which live in SQL (the worker itself only calls models), are proven identical to the kernel by tests | **In progress.** *Slice 1, v0.9.24 (pull request pending):* `src/kernel/time.js` (parse and format times, logical day, day arithmetic, today in a time zone or on the device, review due) and `src/kernel/schedule.js` (the personal planner) as real ES modules, wrapped by the build into `PersonalOSKernel`; the personal schedule, Spirit and the companion planner now use them. `tests/kernel-time.mjs`: the kernel gives the same plans as v0.9.23 on 5,000 random days and the same answers as SQL `logical_day` and `review_due` on 2,000 random inputs, plus anchor, ordering, calendar and time zone properties. One correction: the companion planner compared times as text, which was right only for zero-padded times; it now compares them as times. *Next slices:* taxonomy, the companion overrun and automatic-window rules (with SQL parity), Spirit's pattern engine, derivations |
| 1.2 | Kernel property tests (time, DST, locks, overnight, coverage) | 6 | Tests run on every push and pass |  |
| 1.3 | Schema package for all record types and API messages; validators generated for app and workers | 1, 8 | An invalid record from any origin is rejected with a clear error in tests |  |
| 1.4 | Design tokens and base components; convert Spirit and one companion screen | 13 | Lint passes with no raw colors or sizes in converted code; screenshots on laptop and phone reviewed by the owner |  |
| 1.5 | Replace polling timers with events | 13 | No timer under 10 seconds remains except the visible clock |  |

### Phase 2. One record substrate

| # | Step | Principle | Done when |
|---|---|---|---|
| 2.1 | Server tables for the record envelope and operation log extended to companion scope (additive migration 025) | 1, 9 | Migration applied to staging and production with no change in app behavior |
| 2.2 | Split each companion's plan document into records (goals, activities, entries, questions, work products, versions); dual-write period where the document is still produced from records | 9, 10 | For every companion, the records rebuild a document identical to the stored one |
| 2.3 | Companion screens read from the local replica | 9 | A companion opens with the network off and shows today, goals and versions |
| 2.4 | Field-level merge and conflict proposals | 5, 11 | Concurrent edits on two devices and a worker produce exactly the outcomes of section 6.2 in the sync tests |
| 2.5 | Entry events (lifecycle facts) and derived durations | 6, 10 | Calendar and reviews show actual worked time from events; no stored duration contradicts events |
| 2.6 | Legacy matters, tasks and memories reviewed into goals, entries, questions and notes, with source ids kept | 1 | Legacy views are read-only and nothing new is written to them |
| 2.7 | Retire the plan document path | 1 | `plan_get` and `plan_save` are no longer called |

### Phase 3. Proposals, delegation, Needs you

| # | Step | Principle | Done when |
|---|---|---|---|
| 3.1 | Proposal and policy records; apply and inverse-apply in the kernel | 5, 11 | Any proposal can be applied and undone, leaving history intact |
| 3.2 | Convert tomorrow drafts, weekly reviews, version proposals, taxonomy and goal suggestions | 1, 11 | All of them appear in one review screen with one set of controls |
| 3.3 | Convert Spirit preloads and graduations to proposals; retire the legacy Send (replaced by handoffs, step 4.6) | 11 | Spirit writes nothing except through proposals; no code writes legacy task or memory records |
| 3.3a | Spirit "Save to…" (note on entry, reflection, question, new entry) with pre-selected target and provenance | 14 | A saved Spirit answer appears on the chosen entry or goal on another device, and reads correctly without the conversation |
| 3.3b | Spirit conversation time logged as an entry under the owner's chosen activity | 14 | A conversation produces one entry with date and start time; Analytics counts it |
| 3.3c | Calendar sources with private iCal addresses; server calendar job; `calendar_event` records | 14, 15 | Events from each calendar appear as records and follow changes made at the provider |
| 3.3d | Spirit copies today through seven days ahead into the schedule: existing activities only, locked, `[Calendar · name]` prefix, learning from corrections | 2, 14, 15 | Over two weeks, every calendar commitment appears in the schedule before its day, none twice, moved and cancelled events followed |
| 3.4 | Needs you inbox | 13 | Every item that needs the owner is reachable from one count in the top bar |
| 3.5 | Undo toasts replace confirm dialogs for reversible actions | 13 | Fewer than five confirm dialogs remain, all for irreversible actions |

### Phase 4. Durable execution

| # | Step | Principle | Done when |
|---|---|---|---|
| 4.1 | Run step records, step-level reservations, `unknown` state | 12 | Killing the executor mid-call leaves an `unknown` step and a Needs you item, not a retry |
| 4.2 | Resume from checkpoint; no replay | 12 | Run tests pass at every kill point |
| 4.3 | Reservation reconciliation | 12 | Monthly usage in the app matches provider dashboards within stated tolerance |
| 4.4 | Context builder with grants and manifests; "What it saw" view | 6, 8 | Every model output links to its manifest; an excluded record is shown as excluded |
| 4.5 | Share grants per companion (what Spirit may hand to each) | 8, 15 | A handoff to Legal cannot include a record outside Legal's grants, in tests and in the manifest |
| 4.6 | Handoff proposals: Spirit spots, gathers and proposes; owner approves; companion entry created with links both ways | 11, 15 | A real task is handed to Legal from Needs you, Legal works on it, and its result appears on the owner's original entry |
| 4.7 | Owner-only facts become questions during gathering | 6, 15 | A handoff missing an owner-only fact produces a question, not an invented answer |
| 4.8 | Spirit drafts answers to companions' questions in the owner's voice, each sentence marked as said before, inferred or a gap; the owner edits, may ask the companion to improve it, approves and chooses what to share (answer only, or answer and sources as a one-time grant); Spirit learns from each answer (v0.9.72 to v0.9.74) | 5, 6, 8, 15 | A real Legal question is answered from Needs you in under a minute; the companion receives only what was allowed; its blocked work resumes; no sentence is presented as recorded without a source; the share of Spirit's drafts kept rises over the weeks |

### Phase 5. Reading every source

| # | Step | Principle | Done when |
|---|---|---|---|
| 5.1 | Extraction and chunk records on the server; full-text index | 6 | Chunks are searchable by text across a companion's files |
| 5.2 | Retrieval and full-pass reading for cloud runs and Spirit | 6 | A long document is summarized from all its chunks, and the manifest proves it |
| 5.3 | PDF with text layer | 6 | Representative real PDFs extract with correct page numbers |
| 5.4 | Word, PowerPoint, Excel | 6 | Representative files extract text and tables; formulas are flagged as not evaluated |
| 5.5 | Scans and images (OCR or vision), labeled as interpretation | 6 | Unreadable regions are listed, not silently dropped |

### Phase 6. Planning that responds

| # | Step | Principle | Done when |
|---|---|---|---|
| 6.1 | Event triggers (answers, accepted proposals, completed runs, owner edits) | 3, 4 | Answering a blocking question schedules the dependent work without manual action |
| 6.2 | Overrun extension and movement of unlocked work with reasons | 5, 10 | A run that overruns moves only unlocked later work, each move with a recorded reason |
| 6.3 | Pause, preemption by locked commitments, resume | 12 | A locked commitment interrupts work at a step boundary and the work resumes without repeating steps |
| 6.4 | Iteration loop as a standard run shape (draft, critique, revise, judge) | 4 | A real evidence ledger improves across sessions with versions linked to critiques |

### Phase 7. Producing artifacts

| # | Step | Principle | Done when |
|---|---|---|---|
| 7.1 | Sandboxed document and spreadsheet tools inside runs | 4, 6 | A generated document and workbook open correctly and are linked to their producing run |
| 7.2 | Private output repository per companion, staged publication | 8, 12 | A retry after a failed commit does not create a duplicate commit |
| 7.3 | Image generation or editing tool (if needed by Content) | 7 | A supported image is stored as an immutable version |

### Phase 8. Delivery

| # | Step | Principle | Done when |
|---|---|---|---|
| 8.1 | Email and Web Push configured on the production address, quiet hours | 13 | A real email and a real phone notification arrive with the app closed and open the right item |
| 8.2 | Retry states and delivery honesty | 6 | Provider acceptance and confirmed delivery are shown as different states |

### Phase 9. Scoped personal sources and routing

| # | Step | Principle | Done when |
|---|---|---|---|
| 9.1 | Grants for selected personal writings, buckets and exclusions | 8 | A companion can read exactly the granted personal records and the manifest proves it |
| 9.2 | Goal copies with source provenance | 3, 7 | A copied goal shows its source and revision; changes to the source appear as a proposal |
| 9.3 | Unified model routing (profiles per companion, entry or goal) | 3 | Switching provider keeps context and restrictions; tests cover every routing surface |

### Phase 10. Interface completion

| # | Step | Principle | Done when |
|---|---|---|---|
| 10.1 | Remaining screens moved out of the compiled bundle | 13 | `legacy/` holds no compiled code |
| 10.2 | Top bar, command bar Spirit, Recovery screen | 13 | On the phone, content starts in the top fifth of the screen |
| 10.3 | Vocabulary pass | 13 | Every visible label is in the vocabulary file or reviewed |
| 10.4 | Accessibility pass (contrast, keyboard, screen reader labels) | 13 | Automated checks pass and the main flows work by keyboard |

### Phase 11. More companions

| # | Step | Principle | Done when |
|---|---|---|---|
| 11.1 | Content companion on the same structure | 7 | It completes a useful independent cycle with no special-case storage or screens |

### Ongoing acceptance requirements (every phase)

- Personal schedule, expenses, review, sync and existing data keep working.
- Owner isolation, stale revisions, interrupted uploads and context omissions are tested.
- Day-start boundaries, overnight work and daylight-saving transitions are tested.
- Daily bucket coverage is never fabricated.
- Claims, assumptions, interpretations and verified material stay distinguishable.
- Automated checks are combined with real model, device, notification and restore tests.
- Legal remains the first practical workflow: organizing owner-reported accomplishments and corroboration, reconciling contradictions, identifying missing information and improving an evidence ledger. It must not infer verified immigration eligibility, and current legal research requires actual authorized retrieval.

## 17. Decisions

**Decided by the owner (November 9, 2026)**

| Decision | Outcome | Reason |
|---|---|---|
| Sync Spirit conversations? | No; "Save to…" into the taxonomy instead | Conversations sit outside the structure the owner looks at (principle 14) |
| Log time spent with Spirit? | Yes, as an entry with at least date and start time | Spirit time is part of the owner's day |
| Built-in personal defaults | Removed from code before any new deployment (step 0.4) | A deployed app file is public even when the repository is private |
| Production address | os.jmsquared.work: Cloudflare Pages project `personal-os-8a1.pages.dev`, DNS kept at Porkbun (CNAME `os`), chosen over a Cloudflare Worker to avoid moving DNS | One permanent address; host changes stay invisible to browser storage |
| Where Spirit conversation time goes | **Relationships › With Spirit**, created by the owner, with its own notes | Time with Spirit is treated as a relationship in the owner's life |
| Spirit's standing instructions | The notes on *Relationships › With Spirit* are Spirit's standing instructions | Spirit's long-term guidance lives in the taxonomy (principle 14) |
| Calendar events in the schedule | Spirit copies them up to one week ahead, into existing activities (per-calendar default, learned from corrections), with a `[Calendar · name]` note prefix | The owner forgets to check the calendars; everything lands in the taxonomy |
| Lock calendar events? | Locked by default, can be unlocked per entry or per calendar | They are commitments |
| How handoffs start | Spirit proposes, the owner approves each | Spirit is the owner's delegate, not a replacement for the owner's judgment |
| When Spirit's delegate work runs | Only while one of the owner's devices is open | Simplicity and privacy; companions still work on the server |
| Answers to companions' questions | Spirit drafts from cited evidence; the owner edits, approves, and decides whether to share the answer only or the answer and its sources | Spirit prepares, the owner validates and controls disclosure |

**Open, with working defaults** (each can be changed by the owner)

| Decision | Default | Why it matters |
|---|---|---|
| Character-level merging for notes (CRDT)? | Deferred | Only needed if the same note is edited on two devices at once |
| Semantic search (embeddings)? | Deferred until full-text search proves insufficient | Adds cost and a provider dependency |
| Where OCR runs | A server worker using a vision-capable model, labeled as interpretation | Cost and accuracy versus a dedicated OCR engine |
| Staging data | A scrubbed copy of production: structure kept (times, durations, activities, goals' shape, amounts, sizes), personal text replaced with placeholder text of the same length; refreshed about monthly | Realistic testing without exposing personal content to untested code or test model calls |
| Phone access to the laptop's Ollama | Tailscale | Security of the local model server |

## 18. Vocabulary

| Term | Meaning here |
|---|---|
| Record | One piece of data with the standard envelope (section 5.1) |
| Scope | Whose data a record is: the owner's, a companion's, or one device's |
| Revision | A record's version number, assigned by the server |
| Operation | A change to a record, with the revision it was based on |
| Local replica | The full copy of records kept in a device's browser database |
| Local first | The app works from the local replica; the server syncs |
| Event | An append-only fact, such as "entry started at 09:12" |
| Derived view | Something computed from records and events, never stored as a second truth |
| Proposal | A suggested change waiting for, or governed by, a delegation policy |
| Policy | The rule deciding whether a proposal asks, applies and tells, or applies silently |
| Run, step | A piece of AI work, and one recorded side effect inside it |
| Idempotency | Retrying something without it happening twice |
| Unknown | A step whose outcome could not be confirmed; never retried silently |
| Context builder, manifest | The one function that assembles model input, and its record of what was included and omitted |
| Grant | Permission for a companion to read specific records |
| Extraction, chunk | Text produced from a file, and a bounded piece of it with its location |
| Retrieval, full pass | Reading only relevant chunks, or every chunk in order |
| Kernel | Shared logic used identically by the app, Spirit and the server |
| Design token | A named visual value (color, size, spacing) used instead of raw values |
| Strangler pattern | Replacing an old system one part at a time while it keeps running |
| Static host | A service that serves the app's files and nothing else |
| Staging | A separate copy of the backend for testing changes before production |
| Migration | A numbered change to the database structure |
| RLS | Row-level security: database rules limiting who can see which rows |


## Appendix A. The staging setup in plain terms

Written after step 0.3 so the owner can explain the setup to himself later without the technical sections.

### A.1 What it rests on

1. **The app has two halves.** The *app* is what runs in the browser. The *backend* (Supabase) is the cloud store where entries sync.
2. **A browser keeps each web address's data in a separate drawer.** What the app saves at `os.jmsquared.work` is invisible to the same app at any other address, such as `localhost:5173`.
3. **New code can have bugs**, and a bug running against real data can damage it.

Together these mean a safe test needs a different address *and* a different backend. Staging provides both.

### A.2 What was set up on November 9, 2026

| Step | What it did | Why |
|---|---|---|
| Created the Supabase project `personal-os-staging` | A second, empty cloud store used only for testing | Real data never takes part in experiments |
| Added the GitHub secret `STAGING_DATABASE_URL` (session pooler address) | Lets GitHub's machines reach staging's database | The session pooler is the address GitHub can reach (the direct address needs IPv6) |
| Added the GitHub variable `PRODUCTION_PROJECT_REF` | Names the real project | The migration runner refuses to touch it by mistake |
| Installed Git and Node on the laptop, cloned the repository to `C:\Users\Manonfi\Personal-OS` | Git fetches the code from GitHub; Node runs the tools that build and serve it | The live copy runs from the owner's user folder (not `system32`, where an administrator window had first put it) |
| Allowed PowerShell scripts for the owner's account (`RemoteSigned`) | Windows had been blocking `npm` | Unsigned scripts downloaded from the internet stay blocked |
| `npm ci` | Downloaded the exact helper tools the project lists ("0 vulnerabilities": none with known security problems) | Every machine builds with the same tools |
| `npm run dev` | Runs a small web server on the laptop at `http://localhost:5173`, reachable only from that computer | A third address, so its own empty browser drawer; it also reloads the moment a file changes |
| Ran **Apply migrations to staging** with the owner's email | Built the inside of the empty backend (A.3) and approved the owner account | Without it, the app has nothing to sync into and staging refuses every account |

### A.3 What the migration run was for

A new Supabase project is an empty database, like a warehouse with no shelves, labels, rules or guard. The app expects a specific layout:

- tables for entries, companions and Spirit's memory;
- functions such as the sync service, which the app hands its requests to;
- rules about who may touch what.

That layout grew feature by feature, and each piece was written down as a numbered instruction file, a *migration*: `001_sync` (the original sync) through `025_spirit_state` (Spirit's synced memory).

The run did three things:

- **Executed the files in order on staging.** It skipped 007 and 010, which switch on the companions' scheduled background jobs; those need secret keys staging does not have, and a test copy does not need companions working around the clock.
- **Recorded each applied file in a logbook table** (`pos_migrations.applied`). A later run applies only new files, and a file that fails is not recorded.
- **Enabled the owner's email.** The sync service serves only accounts on an approved list, which starts empty.

The real backend got its migrations by hand, pasted into Supabase's SQL editor, which is why `docs/check_installed_migrations.sql` exists. The new routine is to test each new migration on staging first. Later the real backend gets the same logbook (with `--baseline`, which records what is already installed without rerunning it) and the same one-click workflow.

### A.4 Day to day

- **To use the test copy:** open PowerShell (not Command Prompt; the prompt starts with `PS`), `cd Personal-OS`, `git pull`, `npm run dev`, then open `http://localhost:5173`. Closing the window stops it.
- **The test copy signs in to staging only.** On first sign-in there, **Enable cloud sync for this copy** is correct, because staging starts empty. On the real addresses, always use **Open** next to the existing workspace instead.
- **When a pull request adds a migration:** run the workflow again with *owner_email* left empty, before testing.
- **To give staging realistic data:** download a backup from the real app, run `npm run scrub -- <backup.zip>` in the `Personal-OS` folder, read the report, and import the `-staging.json` file into the local copy (README, "Test data for staging"). The disguise happens on the laptop; the real backup never leaves it.
- **If staging is paused** (free projects pause after 7 days without use), click **Restore** in the Supabase dashboard.

---

**Revision basis:** architecture 5.0; v0.9.19 source (inspected for data flow, persistence, and interface metrics); the owner's report that the v0.9.19 file reading loaded a file but truncated it; Cloudflare Pages free plan terms as of November 2026. No live Supabase inventory or deployment was performed while writing this revision.
