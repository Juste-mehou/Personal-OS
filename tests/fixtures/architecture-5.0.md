# Personal OS Companion Architecture

**Owner:** Juste Mehou  
**Revision:** 5.0, November 9, 2026  
**Implementation baseline:** local Personal OS v0.9.19, backend migrations through 024  
**Purpose:** one current account of the product, how its parts communicate, what exists, and what remains.

This document replaces the accumulated roadmap and revision appendices. Older architectural wording remains in document version history. “Implemented” means supplied code with relevant local checks, not confirmation that it is installed in the owner's live project.

## 1. Governing principles

The companion's life should be understandable through its time, activities, goals, notes and reflections. Its main interface therefore mirrors the owner's Daily schedule instead of presenting an administrative collection of AI tools.

1. **One representation per concept.** Goals replace “matters.” Taxonomy activities and their dated entries replace the separate ongoing “task” system. Different wording does not justify another entity.
2. **Taxonomy supplies the activity name.** Every saved activity references an existing category. Assignment details belong in notes. A dated occurrence retains its identity and history.
3. **Continuity belongs to the OS.** Goals, original notes, questions, reflections, results and outputs persist across model calls. Changing providers does not reset the companion.
4. **Iteration produces useful work.** Plan a first pass, critique it, revise it, and judge it against a completion criterion. A fast response is not proof the work is finished.
5. **Owner changes matter.** Preserve manual edits, rationale, protected constraints and previous versions. Retain stale AI results as candidates instead of overwriting newer instructions.
6. **Evidence and completion must be honest.** A filename is not a read document, a planned hour is not an hour of execution, and a successful model call is not a completed goal.
7. **Reusable foundations, independent companions.** Legal comes first; Content and other domains reuse the same contracts with their own goals, taxonomy children and authorized sources.
8. **Authority is explicit.** A taxonomy link or model instruction does not authorize access to unrelated records, outward messages, publication, submissions, payments or unrestricted device control.

## 2. Current status at a glance

| Capability | Implemented or supplied | Remaining boundary |
|---|---|---|
| Personal OS persistence | IndexedDB, Supabase sync, local drafts/session recovery and backup controls | Complete backup coverage does not include all companion data, private files or Spirit memory |
| Personal schedule and writings | Multiple open entries, rich notes, quotations, grouped writings, independently scrolling review panes, relationship-note continuity, itemized expenses and timing corrections | Physical-device limitations need their own verification |
| Companion interface | Individual companion tabs; Today, Calendar and Taxonomy; separate Goals & reflections; reused personal interface; autosaved plans and Recovery | Continue simplifying operational controls without deleting necessary recovery/history |
| Goals and taxonomy | Independent companion goals; required roots; nested categories; taxonomy-derived activity names; reviewed continuation | Automatic goal refinement and structured taxonomy proposals are incomplete |
| Questions and continuity | Questions attached to entries/goals; validation and blocking; activity history with goal filters and related reflections | Automated creation of new scoped questions from activity results and complete resumption behavior remain to be integrated |
| AI execution | Manual entry runs, server worker, schedules, bounded context, results, run history, budget reservations and provider profiles | Not an indefinitely running agent or complete checkpoint/preemption system |
| Daily planning | Draft tomorrow, review/approve selected entries, automatic execution opt-in for eligible planned entries, daily review scheduling and configurable day start | Not general event-driven autonomous replanning |
| Weekly review/planning | Review/plan proposals with first-pass, critique, revision and completion criteria | Requires practical quality testing over real periods; not automatic acceptance of every proposed change |
| Work products | Immutable text versions; exact base/critique links; AI version proposals; owner edit/approve/discard; current/ready markers | “Ready” is owner judgment, not independent evidence verification |
| Private attachments | Upload/download, checksum checking, entry or exact-version links, GitHub commit permalinks | No automatic file generation, private repository writing or direct GitHub content retrieval |
| Attachment reading | Owner-selected UTF-8 TXT/MD/CSV/JSON excerpts for local Spirit or entry-specific cloud AI | No PDF, scan, Office or image interpretation |
| Spirit | Owner's local module merged into v0.9.19; patterns, prefilled personal activities, local-server/browser models, local memory | Its legacy companion-send path and memory backup/sync need integration |
| Notifications | Email/Web Push implementation and setup scripts supplied | Owner has not confirmed completed email and physical-phone delivery |
| Multiple providers | Provider profiles and adapters exist | Not every provider/local executor is live-tested; routing parity across the new activity hierarchy remains to verify |

### Installation and evidence of completion

The owner has reported successful cloud sync, real companion runs, and generation/acceptance of a next-day plan. Earlier output-limit failures were diagnosed, and a later real run succeeded. This does not establish reliability under all failures.

v0.9.17–v0.9.19 were delivered as local installation packages. There is no owner confirmation in this record that migrations 023/024, the latest worker, and v0.9.19 have all been installed and tested together.

The application repository is private and connected to Netlify. Netlify previously paused production deployments because of its credit balance. Do not infer that the hosted site matches the latest local HTML. Private repository visibility also does not establish website authentication.

## 3. The interface and domain model

Opening a companion selects its existing tab or creates one tab for its ID. Today, Calendar and Taxonomy live inside it. Goals & reflections opens a separate tab for that companion. Switching tabs preserves work. Closing a browser tab does not stop an enabled server worker; Spirit runs on the device.

| Concept | What it means | Where it appears |
|---|---|---|
| Companion | Stable role, purpose, operating rules and independently owned records | Its own tab and configuration |
| Compass | Enduring direction, values and boundaries | Goals & reflections |
| Goal | Desired outcome at annual, quarterly, monthly, weekly or daily level | Goal hierarchy, with period, bucket, status and parent |
| Taxonomy activity | Reusable named kind of activity | Taxonomy and entry category picker |
| Dated entry | One occurrence of that activity with time, goal, notes and state | Day and Calendar |
| Brief note | Short instructions, rationale or observation | Visible on the activity |
| Editor notes | Longer writing about that occurrence | Activity editor |
| Activity history | View of original occurrences under the same taxonomy activity, optionally filtered by goal | History inside the entry |
| Question | Missing information or decision, answer/proposal, validation state and blocking scope | Relevant entries/goals and input overview |
| Reflection | What happened, what was learned, and what should change | Goals & reflections and planning context |
| Work product | Deliverable being developed, such as an evidence ledger | Inside its activity |
| Work product version | Saved draft, critique or revision, with exact predecessor relationships | Version history |
| Source or attachment | Supporting material or a file associated with an entry/version | Sources & outputs or Files for this version |
| Run | Recorded AI execution, inputs, output, usage, error and continuation | Execution history |
| Change history | Record revisions and mutations | Operational history/recovery tools |

The completed-work/result field is an execution/completion record, not another independent notebook. History reads original entries rather than repeatedly appending copies of notes to taxonomy descriptions. “Memory” means using these durable records; legacy memory records are transitional data, not a required second writing surface.

An approved work product version becomes the current saved version. “Mark ready” is a separate owner decision. Source excerpts and version attachments remain distinguishable from the authored deliverable.

## 4. Goals, taxonomy and review

### Independent goals

Each companion owns its goals, even when they begin as copies of personal goals. The agreed copy design retains source identity/revision and creates an independent destination; automatic source-copy tracking is not yet a completed integration.

Compass and annual direction are owner-controlled. AI can propose changes there. Lower-level goals and routine future plans may ultimately be maintained within delegated boundaries, but the current reviewed draft flow must not be described as that entire autonomous capability.

Weekly goals break down monthly direction. A following period should contain unfinished work still worth doing plus appropriate new work, minus completed, superseded or dropped work. Preserve the previous period's intention and reflection; do not mechanically duplicate its entire backlog.

Review periods must support “since the previous reflection,” including Saturday, Sunday, Monday and missed weeks. Existing personal reviews and companion period fields provide a basis; verify that automated companion review windows consistently honor this rule rather than assume every review occurs on a calendar boundary.

### Four required roots

| Exact root | Meaning | Daily requirement |
|---|---|---|
| Work | Advance entrusted responsibilities and goals | At least one meaningful completed activity |
| Relationships / Others | Understand relevant people, organizations, communities and their work | At least one meaningful completed activity |
| Self | Learn, reflect and improve the companion's methods and understanding | At least one meaningful completed activity |
| Overhead & transitions & Mess | Preparation, maintenance, waiting and interruptions | Record when needed |

The daily requirement is an agreed target, not permission to invent work or mark unperformed activity complete. Failures, blockers, pauses, unavailable sources and budget constraints should explain gaps. Multiple runs do not create multiple activities; cross-links do not double-count time.

Children grow from actual work. Start with the roots, reuse a fitting existing node, and propose the smallest useful distinction when concrete work does not fit. Reflections should explain the triggering work, closest category and why it was inadequate. Owner approval precedes creating a new category or reclassifying history. Current planning can offer a category suggestion as text; the full structured approval workflow remains unfinished.

Relationships can inform Work. Researching an organization is not proof of a reciprocal relationship or authorization to contact it. Human categories such as sleep should not be copied merely to simulate AI needs.

## 5. How information moves

### Personal schedule and Spirit

The personal UI writes through the existing repository into browser IndexedDB and the personal sync pipeline. Spirit reads personal records and commits prefilled entries through that same repository. It checks available gaps rather than moving existing activities to fit its suggestion.

Spirit settings, conversation, dismissals and its planning ledger use separate browser localStorage, keyed by workspace. They are not automatically Supabase-synced or included in ordinary data exports. The merged module preserves its existing key. Browser file-origin differences can still affect access when opening a new HTML filename; retain the original until checked.

Spirit can use a local server or an in-browser model. A configurable server address may actually be remote. Device-local execution does not imply the whole application is offline: authentication, attachment download, cloud sync and initial model downloads can require network access.

### Companion execution

1. The browser signs in with Supabase Auth and submits owner-scoped API requests.
2. The database saves a revisioned plan or queues a run.
3. Cron periodically invokes the server worker. The dispatcher finds eligible work; an executor claims a leased job.
4. The worker receives bounded context: the entry, linked goals, questions, prior relevant entries, reflections, work product versions and explicitly selected file excerpts.
5. The selected provider returns a structured result.
6. Validation and checkpointing preserve that result. Commit checks current ownership, settings and revisions before applying it.
7. If the plan changed, the candidate remains in execution history instead of overwriting the newer plan.
8. The UI displays results and reviewable proposals. Owner approval is required for the supplied work-product proposal flow.

Schedules are records, not separate worker codebases. Several companions can use the same generic worker implementation; separate deployments/executors may later add capacity or isolation. The browser's notification service worker is different from the server AI worker.

A connected worker is not proof a run succeeded. Likewise, a successful run does not automatically mean the entry satisfies its completion criterion.

### Context, memory and training

Persistent storage holds the record. Context is the selected information sent for one model call. Fine-tuning changes model parameters and is not required for this continuity. Connecting an API does not import the owner's ChatGPT or Claude conversations.

Reflections belong in continuation context alongside goals, previous entries, questions and outputs. Context limits can omit history or reflections; omissions must be visible rather than silently implying exhaustive review. Broader retrieval, semantic indexing and record-level grants for personal writings remain future work.

## 6. Questions, execution and iterative work

Questions may require owner knowledge or be investigable by the model. Proposed/answered is distinct from validated. Blocking applies to the linked entry or goal hierarchy, not automatically to the whole companion.

The agreed behavior is to continue independent scheduled work while waiting. Only after other useful independent work for the day is exhausted may a clearly labeled provisional answer support reversible internal work. Owner-only facts must not be guessed. The eligibility helpers and blocking checks are implemented, but fully autonomous substep selection and pause/resume are not.

For a deliverable, the useful loop is:

1. Produce a first draft against a stated goal.
2. Critique the exact saved draft against evidence and completion criteria.
3. Revise using that draft and its saved critique.
4. Show changes and unresolved issues.
5. Let the owner approve/edit/discard the proposal and decide readiness.

Versions remain immutable. A revision based on an outdated current version must not silently replace newer work. File versions and text versions are linked explicitly; an attached file does not automatically rewrite the version's text.

### Four separate kinds of time

Keep planned windows, actual activity lifecycle timestamps, model/tool execution intervals, and waiting/blocked time distinct. A 30-minute window does not imply 30 minutes of model activity.

A companion's configured day start determines its logical day, for example 05:00 means earlier clock times belong to the previous day. Work time is a scheduling trigger/window, not the definition of the day and not a requirement to occupy every minute.

Current automatic execution is bounded and opt-in for eligible planned entries. Missed windows and blocked entries are not evidence of work performed. It is not the full agreed overrun engine.

### Agreed behavior still to implement fully

When useful work exceeds its estimate, update its estimated end and continue in bounded steps. Move later unlocked activities with a recorded reason. Preserve locked commitments.

When a competing locked commitment requires the same execution capacity, checkpoint, pause at a safe boundary, perform the locked work, then resume from saved progress. Recheck permissions, owner edits, dependencies and budget. Do not replay completed steps or pretend an in-flight provider request can always be instantly suspended.

These companion rules differ from the personal schedule's shortening behavior. Event-driven replanning, detailed lifecycle accounting and locked-commitment preemption remain unfinished.

## 7. Files, sources and model access

### Current storage

| Item | Storage and behavior |
|---|---|
| Uploaded bytes | Private Supabase Storage bucket, with owner-scoped policies and unique object paths |
| File metadata | Companion database records: ownership, entry/version link, filename, size and checksum |
| GitHub file link | Reference to an exact commit; bytes stay in GitHub and its permissions apply |
| Work product text versions | Versioned companion planning document |
| Cloud-selected excerpt | The selected entry's aiSources field, saved with planning revisions |
| Spirit excerpt request | Sent to its configured model; response shown in the reader dialog, not automatically saved |

Uploads are limited to 6 MiB each and 500 registered files per companion in the supplied implementation. An upload is displayed once the stored object has the expected size; the browser verifies its checksum after upload and on download. These checks establish byte consistency, not factual correctness or document safety.

Attachments to an exact work product version remain there when newer versions are created. The original entry is retained for file provenance; it can be cancelled instead of deleted. Uploaded bytes are not included in ordinary personal backups.

A GitHub permalink is not a connection granting the companion repository access. Direct GitHub reading and writing are not implemented. The target remains one private output repository per companion, separate from the Personal OS deployment repository.

### What v0.9.19 can read

**Read with AI** downloads and verifies a selected upload, decodes UTF-8 TXT, Markdown, CSV or JSON, and presents an editable excerpt. Limits: 256 KB source file, 12,000 characters per excerpt, up to four excerpts and 16,000 characters total per entry for cloud context. Truncation is shown.

- **Ask Spirit** sends the question and excerpt to the configured model with tools disabled. The dialog shows the response, model description and file fingerprint. Copy a response to retain it.
- **Include in this entry’s cloud AI context** saves the approved excerpt for future runs of that entry. Remove from future runs stops future inclusion, but does not retract prior requests or historical revisions.

The worker strips file excerpts from other entries' history and from daily/weekly planning calls. Filename, original-file checksum and optional version ID accompany the selected text. Since owners can edit excerpts, they are owner-approved selections, not proof of exact verbatim extraction.

PDFs, scanned pages, Office files, images, spreadsheet computation, GitHub contents and web sources are not read by this path. A CSV is plain text here, not an evaluated workbook.

### Target artifact production

A model alone returning text is not a file-generation environment. Future production needs bounded tools to create actual bytes, validate them, save privately, and commit their metadata only after availability is established.

Preserve immutable versions, input provenance, producing run, tool/model identity and content checks. Use staged publication and retry identities because database, GitHub and object-storage writes are not one transaction. Repository credentials remain server-side and scoped to the companion's repository. Generated files must not execute inside the OS page merely because they were attached.

## 8. Providers, reliability and communication

Provider profiles select models and their settings. The foundation supports multiple providers and an optional local-executor path; Spirit's browser/local-server runtime is a separate integration. Per-task legacy routing does not prove complete routing through every new taxonomy/entry/goal surface. Verify and unify that mapping before claiming full parity.

Budget reservations, usage estimates and caps constrain execution. An incomplete provider response may have incurred a charge. Do not blindly retry, switch providers or release a reservation when the outcome is uncertain. The owner previously encountered an output-token cap; increasing it enabled a real successful run, but does not replace a recovery/reconciliation design.

Email and phone notifications have supplied server/outbox code. They still require completed setup and real delivery tests. Quiet hours govern delivery. A notification should link to the relevant activity or question; opening it acknowledges viewing, not approval. Provider acceptance is not proof the message arrived.

No new outward messaging, legal submission, content publication or payment capability is authorized by this architecture.

## 9. Data protection, migration and recovery

Personal data, companion planning/server history, uploaded file bytes, Git repositories and Spirit local memory are distinct stores. A complete recovery procedure must inventory and restore all necessary stores, not merely the personal data ZIP.

Use additive migrations, explicit grants and owner-scoped APIs. Preserve RLS. Do not reset the production schema to install a redesign. Deploy compatible backend changes and worker code before relying on the new UI.

Legacy matters, tasks, questions and memories remain historical records until reviewed incorporation. Goals replace matters; assignment details move into taxonomy-classified entry notes; questions preserve their answers and blocking scope. Retain source IDs/revisions. Do not invent timestamps or count undated legacy work toward daily coverage.

The Spirit Send to companion feature still writes legacy task/memory records. Remapping it is explicit remaining work, not completed by merging Spirit's UI.

Before restoring state, reconcile pending runs, uncertain charges and notification attempts so a restore cannot silently replay paid calls or outward effects. Retention and deletion must cover originals, extracts, derived summaries, history, providers and backups. Revocation cannot unsend data already transmitted.

## 10. What remains, in implementation order

| Priority | Work remaining | Completion evidence |
|---|---|---|
| 1. Validate the integrated release | Install 023/024 and latest worker/HTML; exercise actual Spirit and cloud providers | One real file is uploaded, reopened, read locally, selected for a cloud run and cited correctly; unrelated entries receive no excerpt |
| 2. Finish Spirit integration | Replace legacy Send with reviewed entry/goal destinations using valid taxonomy; export/restore Spirit memory; clarify account/workspace changes | Send lands in the new structure with provenance; a fresh-browser restore preserves Spirit memory without leaking between workspaces |
| 3. Expand document reading | PDF text extraction, scans/OCR, Office formats and images; selection, provenance, bounds and meaningful error reporting | Real representative files produce faithful reviewable content, with unsupported parts and omissions identified |
| 4. Generate real artifacts | Bounded document/spreadsheet/image tools; private output repositories; authenticated delivery; staged publication and version recovery | One useful generated document/workbook and supported image are privately retrievable with immutable versions and producing-run links |
| 5. Complete the work/review loop | Scoped AI question proposals, approved-answer resumption, useful repeated critique/revision, period continuation | A real evidence ledger improves across sessions; owner answers and reflections visibly change later work without duplicate questions |
| 6. Event-driven planning and execution | Replan after results/answers/edits; respect locks; lifecycle timestamps; checkpoint/pause/resume; avoid duplicate paid calls | A locked commitment interrupts work safely, preserved progress resumes, and only appropriate unlocked work moves |
| 7. Scoped personal sources and routing | Grants for selected personal writings/buckets and exclusions; goal-copy provenance; unified model routing | Legal/Content can use only authorized originals; switching provider preserves context and restrictions |
| 8. Complete delivery | Configure email/Web Push, quiet hours, private links, retry states | Real email and physical-phone notification arrive with app closed and open the right entry |
| 9. Recovery and operational hardening | Unified backup/restore, orphan cleanup, file removal/retention, reservation reconciliation, reproducible deployment and source maintenance | Restore recovers usable notes and files without rerunning paid work or resending old notices |
| 10. Expand companions | Content and later domains on the same day/goals/taxonomy architecture | A second companion completes a useful independent cycle without special-case storage or duplicated core UI |

Some items can proceed independently, particularly notification setup. The immediate gate is the real v0.9.19 integration test; next development should close the source-reading and artifact-production gaps rather than add another primary tab.

### Cross-cutting acceptance requirements

- Preserve personal schedule, expenses, review, sync and existing data.
- Test owner isolation, stale revisions, interrupted uploads and context omissions.
- Test timezone/day-start boundaries, overnight work and daylight-saving transitions.
- Verify daily substantive-bucket coverage without fabricated completion.
- Preserve source provenance and distinguish claims, assumptions, interpretations and verified material.
- Combine automated checks with real model, device, notification and restore tests.

Legal remains the first practical workflow: organize owner-reported accomplishments and corroboration, reconcile contradictions, identify missing information and improve an evidence ledger. It must not infer verified immigration eligibility from those claims. Current legal/procedural research requires actual authorized retrieval and relevant sources; that capability is not supplied by the text-only worker.

## 11. Implementation map

| Files or migration group | Responsibility |
|---|---|
| src/storage.js, src/sync*.js, src/integration.js | Personal persistence, sync and backend connection |
| src/workspaces.js and related CSS | Internal tabs and shared navigation |
| src/spirit.js, src/spirit.css | Merged owner-supplied Spirit |
| src/companion.js, config/companion-templates.json | Companion client, operational UI and role defaults |
| src/companion-plan.js, src/companion-life.js, src/companion-goals.js | Day/goals/taxonomy, continuity, questions, work products and file-reader UI |
| supabase/functions/companion-worker/worker.mjs | Portable worker core, provider requests and context filtering |
| supabase/functions/companion-worker/dashboard.ts | Generated complete deployment file; rebuild from core |
| supabase/functions/companion-notify/ | Independent notification delivery worker |
| backend/001–004 | Personal sync foundation and fixes |
| backend/005–011 | Companion foundation, activation, providers, notifications and domain instructions |
| backend/012–014 | Planning, taxonomy tree and life model |
| backend/015–019 | Entry runs, tomorrow drafts, automatic activities, daily review and day start |
| backend/020–022 | Weekly review, work products and reviewed version proposals |
| backend/023 | Private files and pinned GitHub references |
| backend/024 | Validation of selected file excerpts |
| build.py, scripts/, tests/ | Build, packaging, guarded patches and verification |

The app combines a compiled Stage 1 reference with readable modules and guarded patches. It is not a fully recovered original modular React source tree. A larger source refactor needs a separate regression plan.

## 12. Technical vocabulary

| Term | Meaning here |
|---|---|
| Frontend / backend | Browser interface / server data and programs |
| IndexedDB / localStorage | Browser database / separate browser key-value storage |
| PostgreSQL / Supabase Storage | Structured server records / file bytes |
| API / RPC | Program interface / call to a named server function |
| Migration | Versioned change to database structure, functions or permissions |
| RLS | Row-level security, rules limiting which records or objects an identity can access |
| Cron / dispatcher / worker | Recurring wake-up / eligibility selection / program executing queued work |
| Model / provider / profile | AI engine / service supplying it / named configuration selecting it |
| Context / ingestion / retrieval | Input for a model call / extracting usable file content / locating permitted relevant material |
| Checksum / provenance | Fingerprint of bytes / record of their source and transformations |
| Lease / checkpoint / commit | Temporary processing claim / saved intermediate result / validated application of changes |
| Idempotency | Retrying an operation without applying it twice |
| Reservation | Provisional budget allocation, not necessarily the final bill |
| Deployment / activation / verification | Installing code / enabling behavior / observing it actually work |

**Revision basis:** architecture 4.4, supplied source through v0.9.19 and migration 024, and the owner's reported outcomes. No live Supabase inventory or Netlify redeployment was performed during this documentation cleanup.
