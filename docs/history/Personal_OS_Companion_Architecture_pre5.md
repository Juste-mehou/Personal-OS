# Personal OS Companion Architecture

**Owner:** Juste Mehou  
**Architecture:** 4.1 — November 3, 2026  
**Current frontend baseline:** Personal OS v0.9.5; manual life model and cumulative activity history, with worker integration still pending  
**Existing companion backend:** legacy migrations 005–011; manual planning 012–013; life-model migration 014 supplied with this increment; hosted installation details require confirmation where noted.  
**Document purpose:** explain what exists, define the agreed redesign, and specify a staged route to implementation. Updating this document does not deploy the redesign.

## 1. The intended product

Each companion has its own working version of Personal OS: a Compass, independent goals, taxonomy, weekly plan, daily activities, writings, outputs, and reviews. One concept has one representation: taxonomy defines reusable activities; dated entries record time spent; goals supply direction; notes hold the particulars. No separate Task or Matter entity belongs in the target model. Its operating life includes Work, Relationships / Others, Self, and Overhead & transitions & Mess; it is not solely a work-output engine. The owner supervises it by editing that working life through the familiar activity-entry interface.

The Legal companion is the first implementation. Its immediate purpose is helping discover and organize existing material for the owner's EB-2 application preparation. The precise pathway, including whether NIW is appropriate, remains something to clarify from the owner's circumstances and professional advice. Content and other companions reuse the architecture later.

The user experience starts with the companion's day, not an administrative dashboard. An activity row connects purpose, category, planned timing, current state, notes, actual execution and artifacts. Goals explain why the activity exists; results and reflections inform its next plan.

Persistence comes from durable application records and controlled context assembly. A companion is independent of a particular model. It can continue across sessions and providers without pretending that the model is continuously thinking between calls.

### Status language

| Label | Meaning |
|---|---|
| Implemented | Source code exists and relevant local checks passed; does not by itself establish hosted activation. |
| Deployed | Application files were merged and the hosted frontend was verified. |
| Owner-confirmed | The owner reported a particular real-world outcome. |
| Agreed target | The owner approved the behavior described, but it is not implemented merely by appearing here. |
| Proposed detail | An implementation recommendation, not a settled user decision. |
| Acceptance gate | An observable demonstration required before relying on a feature. |

## 2. What has been accomplished

### 2.1 Current Personal OS

The current frontend is deployed from the private `Juste-mehou/Personal-OS` GitHub repository to Netlify at https://jmospersonal.netlify.app/. GitHub Pages is no longer the hosting baseline. Private source-repository visibility is separate from website-access controls; it does not establish that the deployed URL requires authentication.

| Area | Accomplishment and evidence | Important boundary |
|---|---|---|
| Local persistence and cloud sync | IndexedDB workspace storage and Supabase activity sync; owner previously reported working. | This is distinct from companion-server storage. |
| Writings and review | Rich activity notes; period review; grouped supporting writings; two independently scrolling panes; quotation formatting and insertion fixes. | These writings are not automatically available to companions. |
| Activity editing | Multiple open entry forms, local draft/session recovery, occurrence-specific relationship notes and independent Goals & reflections workspace. | Recovery cannot reconstruct writing lost before it was captured. |
| Duplication | Insert duplicate beside source, retain a rejected draft where applicable, and preserve independent editing. | Timing outcomes now follow the later v0.8.8 scheduling rules. |
| Navigation | Mounted internal workspaces, utility controls, independent Daily/Review/Companions/Goals views, retained edits and scroll. | Current Companions is still one workspace with a picker; separate companion tabs are a redesign target. |
| Release backups, v0.8.4–0.8.5 | Newly deployed build requests a timestamped local workspace/draft download. Controls are inside Data & migration. | Download requested is not confirmation of disk persistence. Companion-server records are excluded. |
| Review sync, v0.8.6 | Fixed a reproduced false-conflict cause: replayed acknowledged revisions no longer move the sync base backwards. | Genuine competing edits and existing conflicts still require review. |
| Expenses, v0.8.7 | Multiple amounts/categories/item notes in the existing single expense row; activity total and category budgeting; backup and device-sync checks. | Expense-item notes remain distinct from the general activity note. |
| Timing, v0.8.8 | Fixed locked starts; unlocked requested-start precedence; trimming around locks; retained requested durations; dated activity timers updated after edits; collapsible header. | These are human-schedule rules. Companion overruns have different agreed behavior below. |
| Notices, v0.8.9 | Clickable individual adjustment notices, local dismissal persistence, new adjustment can reappear. | Dismissal changes presentation, not activity times. |

These frontend releases were merged and checked on the live Netlify site. Desktop/phone-layout tests are Chromium tests, not proof of every physical iPhone behavior. No claim is made here that the earlier iPhone sound issue or every device limitation is resolved.

### 2.2 Companion foundation

| Area | What exists | Hosted status / remaining evidence |
|---|---|---|
| Stage A | Private companion registry; saved configuration; matters, tasks, questions, memory; revisions, audit and mutation receipts. | Owner reported the foundation working. |
| Stage B | Durable work queue; worker; manual/scheduled sessions; checkpoints; handovers; estimated-cost reservations and caps. | Owner confirms real AI work has completed. Execution is intermittent; see known issue. |
| Providers | OpenAI, Claude and optional trusted-computer local adapter; default/matter/task profile routing. | Do not infer that every provider/local adapter has completed a live test. |
| Domain instructions | Generic execution policy plus saved companion-specific standards; migration 011 and configuration history. | Source implementation exists; exact latest hosted worker/migration revision is not independently established here. |
| Communication, legacy Stage C | Supplied email/Web Push worker, delivery outbox, quiet hours, devices and links to saved briefings. | Owner explicitly says email and phone communication setup is not completed. End-to-end delivery is unconfirmed. |
| Redesigned companion experience | v0.9.0–0.9.3 supplied manual day planning, independent goals, exact taxonomy, per-companion tabs, shared Calendar/Goals UI, rich notes and autosaving. v0.9.4 adds taxonomy-derived naming, continuity, scoped questions, reviewed continuation and legacy incorporation. v0.9.5 adds editable cumulative activity history, goal filtering, related reflections and manual HTTPS source/output references; it groups legacy tools and removes duplicate Overview navigation. | Autonomous execution from the day plan, artifacts, source grants and context retrieval remain pending. Hosted 014 installation must be confirmed. |

### 2.3 Execution reliability: diagnostic progress and remaining gates

Owner reports intermittent failure:

> Worker connected · AI work enabled  
> Latest session: failed  
> MODEL_RESPONSE_INCOMPLETE. The request may have executed; reservation retained. No automatic retry or provider fallback.

A connected worker and enabled setting do not prove successful execution. Conversely, this report does not negate the owner's confirmed successful sessions.

The current worker rejects a response when the provider completion indicator is not accepted: OpenAI status is not `completed`, Claude stop reason is not `end_turn`, or the local adapter finish reason is not `stop`. The original generic error did not identify the cause. The owner subsequently installed r0-diagnostics-1 and reported OpenAI gpt-6-luna reaching max_output_tokens at limit 1600 (1180 reasoning tokens). A profile allowance of 4000 completed one real session with waiting_for_owner. This is evidence of one successful bounded adjustment, not broad reliability or full reservation reconciliation. Do not assume the model is unavailable or that the request was free.

Investigate the specific failed run: selected profile/model, permitted provider status/incomplete details, output budget, usage, candidate/checkpoint presence, timestamps and reservation state. Inspect whether the latest worker is installed. Preserve data and possible-charge reservations until the outcome can be reconciled. Do not fix this by blindly increasing budgets, automatically switching providers, or resubmitting potentially executed work.

**Acceptance gate:** a representative real activity completes; an answered question changes the next session; an incomplete response is understandable and recoverable without a silent duplicate call or unexplained permanent budget blockage. This document records the issue; it does not claim to fix it.

## 3. Agreed decisions and their scope

The owner approved the following in this conversation.

| Decision | Consequence |
|---|---|
| Every companion owns independent goals. | Copying a personal goal creates an independently editable companion goal, with provenance and an optional relationship to its source. |
| Owner controls Compass and annual goals. | AI proposes changes there; it can maintain lower-level goals and plans within those boundaries. Explicitly protected records remain fixed. |
| Each companion receives scoped personal-OS access. | Select permitted buckets separately per companion and exclude sensitive records. Availability in the same app is not authorization. |
| Legal is first; foundations are reusable. | Deliver one coherent Legal workflow before duplicating it for Content and other domains. |
| One private GitHub repository per companion. | Output workspaces are separate from the Personal OS application/deployment repository. |
| Private file storage complements GitHub. | Larger binaries can live outside ordinary Git while appearing in one OS artifact collection. |
| A companion activity may overrun its estimated end. | Revise the estimated end and continue useful work; record actual end only when finished. Do not stop solely because the estimate elapsed. |
| An overrun meets a locked commitment. | Checkpoint and pause the ongoing activity, perform the locked work, then resume from saved progress. Do not introduce parallel execution merely to handle the collision. |
| Later unlocked activities may move automatically. | Replan and record the reason without repeatedly asking approval for routine internal changes. Locked commitments stay fixed. |
| Mandatory roots and classified activities. | Every companion retains the exact four owner-specified root names. A scheduled/logged activity requires a valid taxonomy category. |
| Daily balance requirement. | Complete at least one activity each day in Work, Relationships / Others, and Self. Record Overhead & transitions & Mess when needed, without a mandatory daily completion quota. Show unmet requirements honestly. |
| Familiar activity-entry interaction. | Short notes, proper editors, ordering, timing, linked goals and artifacts are the primary interface. |
| Iteration is expected. | Preserve history and reversible configuration so owner corrections improve behavior without treating early choices as permanent. |

These decisions do not authorize publishing content, contacting third parties, submitting forms, making payments, unrestricted device control or unlimited spend. Such capabilities need explicit supported permissions.

## 4. Product experience

### 4.1 Opening and navigating

Target: open My day and individual companions side by side as internal tabs. Each companion is single-instance by companion ID within the running page. Legal and Content may coexist; reopening Legal selects its existing tab. Closing a tab does not pause server work.

Inside each individual companion tab, expose Today, Calendar and Taxonomy. Goals & reflections opens another single-instance tab for that companion, using the same components and styling as the owner's interface with independently owned data. Calendar reuses the personal Calendar component with personal storage and travel controls excluded. Other tools contains working legacy controls and Recovery; remove duplicate controls without a distinct function. Plan changes save automatically, while explicit Save/Log in the reused goal/reflection forms commits that form. Existing legacy records and audit history remain reviewable during incorporation, rather than becoming a second ongoing task system.

Reuse components and interaction patterns, not the owner's private data or a second copy of the entire application. Preserve edits and scroll when switching. Durable editing recovery for the new interface is a requirement; current server-only companion forms do not already guarantee it.

### 4.2 The activity row

Show the taxonomy path and taxonomy-derived activity name, estimated window, state, short note and artifact indicators. Do not offer an independent free-text activity title. Assignment-specific intended outcomes and details belong in notes. Keep timing/formatting conventions familiar. Add/edit uses the current hierarchy picker, compact controls and general notes. Multiple entries can remain open.

Open editor reveals instructions/rationale, chronological work journal, linked goals and taxonomy activity, source references, outputs, questions and execution details. Owner and AI entries are attributed. Original owner writing is preserved; generated results are separate revisions or journal entries.

Example Legal activity, not a pre-created instruction:

- Activity: Evidence review (selected from an existing approved taxonomy node).
- Goal link: This month's evidence organization goal.
- Work category: Evidence organization.
- Primary bucket: Work; cross-links do not double-count time.
- Desired output: Evidence spreadsheet and unresolved-question list.
- Entry notes: Inventory the supplied research evidence. Work from existing materials before requesting new ones.
- Results: Linked output files, records actually examined and coverage limitations.

### 4.3 Notes, activity history and outputs

Each dated entry has two narrative fields: brief notes visible while collapsed, and longer editor notes. Its completed-work/result field remains a compatibility/completion signal, not a third independent notebook. The taxonomy activity has an optional description defining what the activity means. Its cumulative history is a view of original dated entries, not copied text appended to that description. Editing brief or editor notes from history updates the original entry and uses the same local-draft/cloud-autosave path.

Activity history includes dates, brief notes, formatted editor notes, questions, results and source/output references. All work / goal filtering disambiguates reuse of an activity for different goals; ancestor-goal selection includes descendants. Companion-wide and goal/entry-linked reflections provide the interpretive layer and remain editable in Goals & reflections. Later conclusions belong in later dated entries with links back; AI must not silently rewrite prior understanding. Owner corrections remain supported and revision history preserves saved versions.

Evidence is a role played by sources supporting a claim, not another notebook. Notes must distinguish owner-reported claims, source observations, interpretations and uncertainty. A source reference records origin, consulted date and what it supports; an output reference identifies what the work produced. Notes can contain working links, but a link alone never proves the model read or verified its contents.

Each entry exposes Sources & outputs. The v0.9.5 implementation supports manually linked HTTPS references with title, type, recorded-version URL, optional latest-version URL, basis/limitations and linkage timestamp. It does not upload files, verify availability, generate artifacts or confer repository access. For GitHub, use the commit-specific file URL as the recorded version and the branch URL for latest. Deleting a reference does not delete external bytes. Duplicating an entry does not claim its previous outputs were produced again.

Execution history describes actual worker sessions/attempts, provider, usage, errors and checkpoints. One entry can have many attempts; failures do not create fictitious new activities. The target UI places collapsed execution details on the entry and retains aggregate troubleshooting. Until worker-to-entry linkage exists, current Execution history remains a separate tool; no association is guessed by title or date.

### 4.4 Manual intervention

The owner can add/reorder/edit activities and revise goals at any level. Notes can explain why. A moved activity with the note “Wait until after my meeting” must not be silently pulled back by the next planning pass.

Distinguish an explicit field edit from an explanatory note. A clear manual field edit takes effect; the note records rationale. If prose could mean several materially different changes, ask a focused question rather than guess. Optional “Keep as standing guidance” promotes an instruction beyond the current activity. Quotes, pasted source documents and old AI handovers are reference material, not authority to expand access.

Routine replanning within approved scope does not require repeated approvals. Protected constraints and material changes outside delegated authority do.

## 5. Domain model: what each object means

| Object | Meaning and relation |
|---|---|
| Companion | Stable role, owner, scope, goals and operating rules, independent of the chosen model. |
| Compass | Enduring purpose, values, boundaries and working standards. Owner-controlled. |
| Goal | Desired outcome, period, status, completion criteria, authorship and rationale. |
| Taxonomy activity | Stable, reusable named kind of activity, resolving to exactly one of the four buckets. It supplies the displayed entry name. |
| Legacy task/matter record | Historical foundation data retained with its original ID and audit. Incorporate into goals, entry notes or questions with explicit provenance; do not create a parallel target entity. |
| Weekly plan | Commitments and priorities for a period, linked to goals and unfinished work. |
| Dated activity entry | One occurrence of a taxonomy activity with scheduled/actual timing, state, goal links, notes, questions and outputs. Different occurrences retain distinct timestamps under the same activity identity. |
| Run | Durable execution session for an activity/focus. Can include multiple steps/attempts. |
| Attempt | One actual provider/tool invocation, with its own outcome, usage and retry identity. |
| Question | Missing information and why it matters; answer, deferral or decline is recorded. |
| Activity history | Derived view of original dated entries, brief/editor notes, questions, sources and outputs under one taxonomy activity; optional goal-hierarchy filter. No duplicate appended notebook. |
| Memory | The use of durable goals, notes, reflections, questions and outputs for continuity, not a separate target notebook/entity. Legacy memory records remain until reviewed incorporation. |
| Handover | A concise next-step/checkpoint note in the entry, not a separate competing narrative. |
| Artifact | Durable output with immutable versions, actual stored bytes, provenance and access rules. |
| Source | Original material available through an authorized source connection or upload. |
| Reflection | Review of intentions, results, blockers, lessons and proposed changes over a period. |
| Audit event | Who changed what and why; distinct from a run's execution history. |

An entry is not an execution attempt, and an artifact record is not proof its bytes were stored. Continuity is the grouped history of entries, notes, questions and outputs under the same taxonomy activity, optionally filtered by goal. Several attempts do not create extra activities. Different wording alone does not warrant a distinct entity.

### 5.1 Independent goals and goal copies

Goal levels: Compass, annual, quarterly, monthly, weekly and daily. A daily goal is a desired outcome; a taxonomy-named entry is how time is allocated toward it. Goals replace the proposed period matters entirely. Every period goal has one primary bucket; the overall Compass supplies the common direction. Not every maintenance or exploratory activity needs a fabricated chain at every level.

A goal stores its companion, level/period, primary bucket, parent link, desired outcome, success evidence, status, protection, version and rationale. Period continuations have their own identity plus continuesFrom and review provenance, under the relevant higher-level goal. R1 stores these in the versioned planning document; automatic generation and stronger typed execution contracts remain later work.

Copying a personal goal records source ID, source revision and copy date, but creates a new goal identity. The owner can adapt it immediately. Later source changes produce a review signal; they do not overwrite the companion goal. Companion edits never rewrite the source personal goal. Source access/revocation also applies to copied source content; a copy is not an access-policy escape.

Compass and annual changes are AI proposals for owner acceptance. Lower goals/plans can be updated autonomously within approved purpose and protected constraints. Goal creation, retirement and substantial direction changes retain an audit trail. Ambiguous authority is an open question, not blanket permission.

### 5.2 Taxonomy and personal-bucket mapping

Every companion must retain the owner's exact four root names and their meanings. Companion-specific children may differ from the owner's children and from each other; roots are mandatory structural categories, not optional task labels or a general “work” taxonomy.

| Required root name | Companion meaning | Example activity |
|---|---|---|
| Work | Advance the responsibilities and outcomes entrusted to the companion. | Produce a source-grounded evidence inventory. |
| Relationships / Others | Develop contextual understanding of relevant people, organizations, communities, their work and connections. | Examine a professional association's supplied/publicly authorized materials and identify its interests, people, events and relevance to the owner. |
| Self | Develop the companion's understanding, methods, planning and reflective practice. | Learn from authorized material or review a prior failure and record a useful improvement. |
| Overhead & transitions & Mess | Account for operational preparation, maintenance, transitions, waiting and interruptions. | Organize working files or document a resource-blocked interval. |

These names were supplied through the owner's taxonomy screenshot and confirmed in discussion. The screenshot provides visible examples of children, not a machine-readable complete live taxonomy or its stable IDs. Work examples include Research and Meetings; Relationships / Others includes Service, Mentorship / Advisor / Faculty and meet new people; Self includes Future-Thinking and SOLO Learning. Do not assume hidden descendants are known or copy every human category into a companion. Sleep and bodily activity need not become simulated AI needs.

Use stable canonical root identities with the exact display names above. Companion children have stable IDs and explicit parent relationships; aliases or label matching must not create additional roots. The planner cannot remove/rename these required roots as an autonomous goal revision. Source taxonomy changes may suggest mapping updates; they must not silently restructure a companion or erase historical classification.

**Entry invariant:** every scheduled or logged activity must reference a valid category in that companion's taxonomy, resolving to exactly one of the four roots. Validate the invariant on the server for owner-created and AI-created entries. An unclassified draft may be retained locally, but it cannot be saved as a real activity until classified. A goal or person link does not substitute for taxonomy. The selected node supplies the activity name, and details go in notes. A missing suitable category requires a proposed taxonomy change for owner approval; models must not invent free-form entry names. New entries cannot select an archived category; historical entries retain resolvable classification. Migration must flag unresolved legacy categories for review rather than silently place everything in Work.

One primary taxonomy classification supplies unambiguous grouping and time/completion totals. Secondary links can connect the same activity to a work goal, person, organization or project without double-counting its activity/time. Personal bucket mapping answers “which part of the owner's life is supported?” The companion category answers “what part of this companion's operating life is this activity?”

Selecting a category does not automatically grant access to every associated record. Access grants remain separately enforced. An activity requires both valid classification and whatever source/tool authority its execution needs.

### 5.3 Relationships as continuing understanding

Relationships / Others is a first-class part of every companion, even when its principal responsibility is a professional function. Maintain attributed, developing records for relevant people and organizations: what they do, stated/public interests, contributions, projects, communities, connection history, relevance to owner goals, source dates, open questions and possible owner follow-ups.

This understanding may help the owner decide whom to follow, which event or place to visit, what to learn, or whom to meet. Relationships can feed Work, and Self learning can improve both; primary classification should not prevent those cross-links.

Distinguish discovery/research, following public work, an owner-reported meeting, and actual authorized contact. Studying a person is not a reciprocal relationship or proof they know the owner/companion. Record observations and attributed statements; avoid invented personal familiarity, feelings, motives or private facts. Respect source grants and do not scrape restricted material merely to fill a category. External contact remains separately authorized; the daily requirement does not grant permission to message anyone.

### 5.4 Daily coverage and honest measurement

**Agreed requirement:** each companion's daily plan includes meaningful activity in Work, Relationships / Others, and Self, with at least one completed activity per substantive bucket per day as the target. All four roots exist; Overhead & transitions & Mess is recorded when needed and has no required daily completed activity.

Use the companion's configured timezone to define the day. Track planned, in progress, completed, blocked and missing coverage separately. Only genuinely completed, evidenced activity satisfies completion coverage. An attempted, failed, paused or carried-over activity remains honestly incomplete. Multiple attempts or one activity linked to several goals do not create several bucket completions. Suggested counting rule: count an activity on its actual completion day, with cross-midnight work and execution intervals retained in history.

The planner must check coverage before presenting a daily plan and after replanning. If useful authorized activity cannot be completed in a bucket because of missing access, input, an outage, pause or budget/capacity, record the gap and reason in the daily review. Do not invent work, relabel a Work output as relationship-building, issue useless paid calls, contact people without authority or exceed limits to manufacture a balanced dashboard. Paused companions should visibly show their pause and unmet coverage rather than silently pretend the requirement was met.

Weekly reviews aggregate the daily record and assess usefulness, not only numerical compliance. Display root grouping/counts and meaningful outcomes so the owner can check where work went. The requirement is daily, not a quota that can be met by doing three unrelated activities once a week. Exact child categories, templates and time allocation can improve through use without removing the mandatory roots.

## 6. Planning, execution time and overruns

### 6.1 Planning cycle

Weekly planning examines companion goals, owner edits, available sources, unfinished work, dependencies, recent reflections, resource budgets and daily Work/Relationships / Others/Self coverage. This balances direct work, relationships and development rather than treating every useful activity as Work. Daily planning selects concrete activities. Replanning occurs after meaningful events: a useful result, owner change, new source, answer, block, overrun or failure. Debounce/coalesce events so every keystroke does not create a paid session.

Store why a plan changed and what evidence informed it. Preserve completed entries, former intentions and manual constraints; modify future intentions rather than rewriting yesterday's plan to match hindsight. After meaningful progress, review accomplishments/evidence, remaining work, new dependencies and revised estimates. Goal-linked taxonomy history supplies continuity without a separate task.

At each period transition, construct the next plan from unfinished work still worth doing plus newly appropriate work, minus completed, superseded or deliberately dropped work, constrained by actual capacity. Do not mechanically pile yesterday's or last week's entire plan onto the next. A following week gets a dated weekly goal linked to the same monthly goal and the previous review; retain the prior target and honest outcome. Apply the same process to days. The manual carry-forward action requires review rationale, records a reflection and retains a continuesFrom link; duplicate continuations for the same target period are prevented. Autonomous selection/generation remains an R3 acceptance gate.

Reviews support a calendar week and “since previous review.” Review timing is distinct from calendar boundaries: Saturday, Sunday, Monday and missed/late reviews are valid. A boundary plan is provisional until the actual review revises it; missed reviews do not erase continuity. Timezones and full dates are explicit; daylight-saving transitions require dedicated tests rather than assumptions from display strings.

### 6.1.1 Questions, validation and scoped blocking

Question source and blocking scope are separate axes. An investigable question can receive a model-proposed answer supported by authorized sources, evidence and uncertainty; an owner-input question requires the owner's facts, preferences or decisions. Both may need owner validation. States are open, proposed, answered, validated or declined. A declined question requires plan review; it is not proof the missing fact has been established.

Attach questions to specific entries and/or goals. A question blocks only those links (and entries under descendant goals) when blocking is enabled, not the whole companion by default. Record which portion of the work is affected in its notes. A proposed or answered response is not validated. Validation releases the dependency; the schedule determines resumption timing and does not automatically preempt current work.

When blocked: checkpoint progress and next steps; do independent useful work remaining in the entry; otherwise choose the next eligible scheduled entry in the same or another goal. Respect locked commitments, owner ordering, scope and spending. Only after all independent useful work remaining in the day's plan is exhausted may the companion use an explicitly labeled proposed answer for reversible internal work. Owner-input unknowns are not replaced by guesses. Consequential dependent actions stay blocked. Record provisional assumptions in downstream notes/outputs and revisit them after correction. If no useful eligible or safely provisional work exists, report the blockage rather than invent work.

The current eligibility helper reports the next eligible entry in saved day order and provisional fallback only under those conditions. It does not infer independent substeps, run AI calls, move locked entries or prove global exhaustion of all possible useful work. Autonomous dispatch/checkpoint/resume remains a later integration gate, not a feature implied by an eligibility label.

### 6.2 Keep four kinds of time separate

| Time | Meaning |
|---|---|
| Scheduled/estimated start and end | Current plan for the activity. Estimates may change. |
| Actual activity start/end | Observed lifecycle events; actual end is absent while still open. |
| Execution intervals | Actual model/tool attempt timestamps. |
| Waiting/blocked intervals | Time queued, waiting for input/resources, or otherwise not executing. |

An hour-long activity window does not prove an hour of inference or research. Do not fabricate minute-by-minute thought logs. Record observable actions and concise findings, not purported hidden reasoning.

### 6.3 Agreed overrun behavior

An ordinary estimated end is not a hard stop. Revise estimated end and continue the activity while it remains useful, authorized and within available budget/capacity. Actual end is recorded only on completion/cancellation as appropriate; the audit preserves prior estimates.

Move dependent later unlocked activities automatically and explain the change. Keep locked commitments fixed. Do not copy the human OS's auto-shortening rule into AI execution in a way that silently cancels unfinished work. Estimated duration, actual elapsed time and paid execution usage are distinct.

Continuing can mean several bounded, checkpointed execution steps. It must not require a single indefinitely running HTTP request. Do not create repeated empty work merely to fill time. A provider failure, exhausted budget, revoked permission or owner pause can legitimately interrupt the activity; show why and preserve continuation.

### 6.4 Resource contention and fixed commitments

Initial recommendation: one active model/tool execution per companion, with independently scheduled companions sharing explicit account/executor limits. This is a proposed resource policy, not authority to ignore hard commitments.

An overrun and a later locked activity can compete for the same executor. A fixed time cannot guarantee execution if no capacity is available. The system must expose this conflict before it silently misses a commitment. Preserve both intentions and their histories; never move the lock or label unperformed work completed.

**Agreed policy:** checkpoint, pause and resume afterward. When ongoing work overruns into a locked commitment that needs the same execution capacity:

1. Save a durable checkpoint: completed steps, outputs/artifact versions, unresolved work, relevant input revisions and a concise continuation note.
2. Pause the ongoing activity at a safe execution boundary. Record the pause reason and end of its current execution interval; do not mark the activity complete.
3. Preserve the locked commitment and perform its work when resources and permissions permit.
4. After the commitment, resume the paused activity from the checkpoint when dependencies, permissions and budgets still allow it. Recheck owner changes and input revisions before continuing.
5. Update the estimated end and affected unlocked activities; preserve the original plan and the pause/resume events in history. Separate execution intervals from waiting time.

A pause is not a new activity identity, and resumption must not repeat already completed steps or duplicate artifacts. Ordinary estimated end times still allow continued work; this exception protects a competing locked commitment. Parallel execution is not implicitly authorized by an overrun.

An already-sent provider/tool request may not support immediate suspension. Avoid starting a step likely to cross a locked boundary when its duration can be estimated; preserve/reconcile any in-flight outcome without blindly retrying it. If the locked activity cannot start exactly on time, expose the contention and actual timestamps rather than claim precise preemption. This operational limitation does not authorize moving the locked commitment silently.

## 7. Current system and target information flow

### 7.1 Current foundation

The browser signs in through Supabase Auth and calls owner-authorized RPCs. Private PostgreSQL functions save records, revisions, receipts and work requests. Cron wakes a worker; its dispatcher finds due work; an executor claims a job; the selected model returns a structured candidate; checkpoint/commit saves validated results. The browser being closed does not prevent properly activated server work.

Current roles share worker code. Separate schedules do not require separate codebases. Additional deployments/executors can later provide capacity or isolation. A browser notification service worker is unrelated to the server AI worker.

### 7.2 Target topology

```mermaid
flowchart TD
    UI["Personal OS: companion day and goals"] -->|"Owner edits and access grants"| DB["Private durable state"]
    CLOCK["Scheduler and event dispatcher"] --> EXEC["Bounded execution coordinator"]
    EXEC -->|"Claim job and record progress"| DB
    EXEC --> CTX["Context assembler and permitted retrieval"]
    CTX -->|"Goals, journal and relevant evidence"| DB
    EXEC --> MODELS["Configured models and generation tools"]
    EXEC --> FILES["Private artifact repositories and file storage"]
    FILES -->|"Verified versions and references"| DB
    DB -->|"Activities, results and status"| UI
    DB --> NOTIFY["Independent notification outbox and delivery"]
```

Arrows are restricted contracts, not unlimited access. The diagram describes the target additions; the current worker does not already provide artifact generation, source retrieval or daily autonomous planning.

### 7.3 A complete activity walkthrough

1. Owner or planner creates an activity with its linked goal and taxonomy activity, desired result, instructions, allowed sources and resource limits.
2. Database saves a new revision and audit record. Dispatcher makes eligible work runnable without requiring the browser to remain open.
3. Executor claims a leased job and captures the activity/instruction/source-grant revisions.
4. Context assembler includes current goals, owner rationale, recent useful handover and relevant permitted source passages. A record of selected input versions makes later results explainable.
5. Model proposes/produces work through permitted tools. File-producing work runs in an appropriate bounded environment.
6. Intermediate results and artifact bytes are saved as checkpoints. Validation checks both format and relevant content properties.
7. Commit rechecks ownership, access and input revisions. It attaches verified artifacts/results, records usage, updates permitted entry/goal/plan state, and creates notification intent if configured.
8. If owner edits arrived during execution, retain the output as a candidate using the earlier instructions; do not silently overwrite the newer state. Reassess or ask only where the difference matters.
9. Update estimated end and subsequent unlocked plans as needed. Save an actual end only when the activity closes. A concise handover supports the next useful session.
10. Owner opens the activity, reads the work, edits or answers, and the next plan/session incorporates that new information.

## 8. Memory and context independent of provider

### 8.1 Distinguish storage, context and training

Durable application memory is saved information. Model context is the bounded input available to a particular request. Training/fine-tuning changes model parameters and is not required for continuity. Connecting a model API does not grant access to the owner's ChatGPT/Claude account chats or transfer those products' memory automatically.

The OS owns the persistent record, so changing model does not erase the companion's goals or history. A new provider receives only the selected authorized context for the new session.

### 8.2 Context bundle

Before continuing an activity, assemble its goals, earlier entries, reflections, unresolved questions and outputs. Notes record what happened; reflections explain what changed in priorities or approach and why. Include relevant owner corrections and broader companion reflections, not only the most recent same-day note. Preserve source IDs/revisions and record which reflections were supplied. The current UI surfaces related reflections; automatic bounded retrieval and provider submission remain worker-integration work.


| Layer | Contents |
|---|---|
| Always-required authority | Companion identity, Compass, standing policy, access/tool limits and protected owner constraints. |
| Current direction | Relevant independent goals, current weekly plan, reflections at daily/weekly/monthly/broader levels, and recent owner changes. |
| Active work | Taxonomy activity and dated entry, goal, rationale, dependencies, completion criteria and prior useful outputs. |
| Recent continuity | Recent execution result, unanswered questions, concise handover and material changes. |
| Retrieved evidence | Relevant source passages, original notes, past decisions and artifact contents actually retrieved. |

Allocate explicit context budgets and disclose omissions. A filename or URL is not equivalent to having read the file. Reading spreadsheets, images and PDFs requires appropriate tools/extraction. Required authority and newer owner instructions must not disappear because a summary is shorter.

Retrieval-augmented generation means locating relevant stored material and supplying it to the model. Summaries/semantic indexes are aids, not replacements for original evidence. Preserve source IDs and versions; exact claims and quotations should be checkable against originals. Facts, assumptions, interpretations and decisions remain distinguishable.

### 8.3 Memory maintenance

After useful work, record durable lessons, observations and continuation steps in the dated entry and update permitted goals/reflections. Retrieve these originals instead of maintaining a second Memory notebook. A future current-understanding summary is an optional rebuildable index with links to supporting entries, never an independent authority or mandatory writing surface. Resolve contradictions by source and recency rather than silently blending them; subsequent notes record changed understanding while preserving earlier history.

Permission revocation applies at retrieval and commit, and marks/invalidate affected indexes and derived summaries as needed. It cannot unsend material already transmitted to a provider or guarantee deletion of independent backups. No claim is made that this revocation workflow is implemented today.

## 9. Artifacts, generation tools and private storage

### 9.1 Owner-facing behavior

An activity can request a spreadsheet, PDF, image, document, presentation, dataset, code project or written output. The companion selects configured tools, creates the file, validates it, stores it privately and attaches it to that activity. The OS shows preview, download, versions and GitHub access where applicable. Activity history displays outputs beside their producing or revising entry. A recorded immutable version and a latest-version link serve different purposes: Monday retains Monday’s result when Wednesday revises the same logical file. A collection view may support finding artifacts across activities if needed; it is not another mandatory primary tab.

Existing text-only work does not already supply a file execution environment. Text/code/SVG/HTML content can be generated and saved; document binaries generally need document-building tools or code; generated imagery needs an image-generation capability. Capability availability is explicit per profile/executor.

### 9.2 Storage responsibilities

| Store | Responsibility |
|---|---|
| Supabase database | Artifact identity, ownership, activity/entry/goal links, metadata, versions, status, access and provenance. |
| One private GitHub repository per companion | Textual outputs, code, manifests and suitable file versions. Separate from OS deployment code. |
| Private object/file storage | Larger binaries and media unsuitable for ordinary Git; proposed initial integration can use the existing Supabase platform subject to implementation review. |
| Bounded generation environment | Temporary working files and tools; not the only durable copy. |

The UI presents one collection even when bytes live in different storage systems. Repository names, provider limits, quotas, retention and storage cost must be verified during implementation; this document promises no unlimited/free storage.

Each immutable artifact version records a stable ID, MIME type, filename, byte size, checksum, storage locator, producing activity/run/attempt, source versions, model/tool provenance, creation time and validation result. Keep original filename separate from safe internal paths. Stable logical IDs should outlive repository moves and temporary download URLs.

A database/GitHub/file-store write is not one global transaction. Use staged publication: save bytes, verify availability/checksum, then commit an accessible artifact reference. Reconcile orphaned uploads; do not present a broken link as successful output. New versions preserve prior bytes rather than silently overwrite them. Retry by immutable artifact/version identity and repository revision.

GitHub authorization is server-side and restricted to the intended repositories. A folder in one shared repository is not an independent security boundary. A private repository must not become part of the public Netlify deployment. Private artifact delivery requires authenticated mediation or expiring access; do not embed credentials in the browser or make files public merely to preview them. Render generated HTML/code in a restricted preview, not as trusted code inside the signed-in OS.

### 9.3 Validation and source versus output

Validate that bytes exist, open with the expected type, and meet the requested structure. For spreadsheets, check meaningful formulas/totals; for documents, check rendering; for images, inspect dimensions/content as appropriate. Successful rendering is not proof of factual or legal correctness.

Original evidence and generated interpretation are separate objects. A generated summary is never relabeled as source evidence. Tool code runs in a bounded environment with explicit network, credentials, resource/time and file-size limits. Artifact creation does not grant publication or third-party delivery.

## 10. Providers, executors and spending

A provider supplies inference. A model is the selected engine. A profile names model, credential reference, rates and compatible request settings. An executor identifies where work runs. Tools add actions; model selection alone does not grant them.

Legacy task → matter → companion-default routing remains a compatibility path for old sessions. Target routing is entry override → linked goal/ancestor policy → companion default, with explicit resolution when several goals differ. Taxonomy supplies identity, not unrestricted provider authority. Do not claim the legacy worker already implements the target route. One attempt resolves one profile; different activities/steps may use different configured providers. Preserve that route in history. No silent provider fallback. Any future fallback policy needs explicit permissible providers, data scope and spending limits.

Use published model evaluations for selection, an actual integration smoke test for compatibility, and representative work for quality. Do not assume a cheap or high-ranking model can satisfy every tool/output contract. Prices, output/reasoning controls and token limits are configuration to verify, not permanent architecture constants.

A reservation is a provisional possible-cost allocation, not necessarily a bill. Reconcile it with available usage/provider evidence. Unknown outcomes retain uncertainty. Account-wide daily/monthly caps and per-attempt/activity limits apply across companions; retries and overruns do not reset them. Add tool/storage/generation charges to the accounting model rather than reporting only text-model tokens.

Local inference is a separate deployment path. The current trusted-computer prototype does not provide restricted device enrollment, a local-only database or permission to control the laptop. A future restricted local executor should advertise capabilities, use scoped credentials and support revocation. The same persistent companion state should remain usable across cloud and local engines.

## 11. Reliability, owner control and permissions

Keep checkpoint and commit separate. Claims use leases: a time-limited right to process a job. An expired/stale worker cannot commit over a newer claimant. Long activities are sequences of recoverable steps, not long locks on the database.

Use revisions to detect stale writes, immutable request/attempt IDs for retry deduplication, and meaningful content/dependency keys to avoid duplicate entries/questions. These mechanisms solve different problems. A lost acknowledgement after a durable checkpoint should not require another model call. An unknown provider request must not be assumed unexecuted.

Target activity states distinguish planned, queued, running, waiting for owner, blocked by resources/access, partial, completed, failed and cancelled. Run/attempt outcomes remain separately inspectable. “Completed” requires the activity's completion criteria/evidence; it does not mean the desired real-world legal outcome occurred.

Owner changes take precedence over delegated AI planning. On changed revisions, retain candidate work, explain which inputs it used, and safely reconcile. Record actor, time, before/after and rationale. Facts and professional advice must not be overwritten by speculative AI memory.

Scope access by owner, companion, permitted personal workspace/bucket and record-level exclusions. Enforce grants on the server, including original documents, derived notes, retrieval indexes and artifact download. Shared authentication and entry focus are not adequate data isolation by themselves.

Credentials stay in server secrets/Vault or an approved executor credential store. Keep provider keys, service credentials, repository authorization and worker invocation tokens out of notes, generated outputs, prompts and public app files. Instructions cannot create tools, bypass server access checks or promote source text into authority.

Stop controls differ: close UI ends interaction; pause companion blocks new work; cancel activity requests interruption; revoke grant removes access; disable notification channel stops future notices. Already-sent provider/network requests may still finish or incur cost. Explain that uncertainty honestly.

## 12. Communication and useful visibility

Communication remains a pending deployment task. Retain the existing independent notification worker and transactional outbox: saving a result creates durable notification intent without rerunning the AI just to send an alert.

Target notices link directly to the relevant activity/result, with the exact saved run still accessible. Notify for useful completion, blocking questions, meaningful plan changes and failures; batch routine updates rather than alert on every small edit.

Email and phone preferences remain independently configurable per companion. Device registration is distinct from enabling a channel. Quiet hours affect delivery, not whether work may run. Generic private previews should avoid sensitive details on lock screens and inbox subjects. Opening a notice acknowledges viewing, not approval of the result or authorization for outward action.

Retain separate delivery states for queued, attempting, accepted, failed/unknown and opened where observable. Provider acceptance is not guaranteed arrival. Delivery retries differ from uncertain AI execution retries. Real email and physical-phone closed-app delivery remain acceptance gates.

## 13. Storage, migration and recovery

### 13.1 Existing boundaries

Personal activities/reviews use browser IndexedDB plus activity sync. Current companion records are server-authoritative and separate. Source repo/package is implementation material, not a backup of live owner data. Existing automatic workspace ZIP downloads exclude companion-server records and future artifact bytes.

The redesigned UI should look unified without putting companion records through inherited activity validators or duplicating them into unrelated personal workspaces. Any future offline companion editing needs a designed local draft/queue/conflict contract; it is not supplied by visual reuse alone.

### 13.2 Additive migration strategy

Proposed entity groups: companion goals/versions and source-goal links; companion taxonomy and mappings; weekly/daily plans; activities/journal; taxonomy activity/entry/run/attempt links; source grants and context manifests; artifacts/versions; original entry notes and reflections plus optional rebuildable retrieval indexes; audit events and budget records.

The current planning document contains taxonomy, goals, dated entries, reflections and scoped questions. Migration 014 validates question dependencies and canonicalizes entry names while retaining original assignment wording in notes. Legacy matters/tasks remain historical source records: owner-reviewed incorporation records source ID/revision in the destination goal or notes. Do not bulk rename or destroy historical records, guess a bucket/period, or fabricate scheduled time for an old task. Retain old records and history, explicitly map old runs and handovers, and introduce compatibility/version checks. Do not reinterpret a historical run as a full scheduled activity without a transparent migration rule.

New permissions and grants belong in the migrations that add their objects. Preserve RLS and narrow owner/worker APIs. Do not reset the live schema to install a redesign. Ship capable backend first, then enable compatible UI/execution paths. Keep rollback possible without deleting owner work.

### 13.3 Legacy transfer and tool retirement

Inventory and preserve existing goals/matters, assignments/tasks, questions/answers, memory, sources, outputs and sessions before mapping them. Matters become goals with explicit period/bucket; assignment details become entry notes using approved taxonomy names; memory becomes attributed notes/sources; unanswered questions retain validation and blocking scope. Historical work lacking reliable timing stays explicitly undated legacy material until correctly represented; never fabricate hours or count it toward daily completion. Preserve IDs, revisions and provenance, verify counts and content, and resolve ambiguous classifications with the owner.

Remove duplicate Overview navigation now; group old goals/assignments/questions/memory under Legacy records (migration). Do not remove their backend while the worker consumes/emits those formats. After reviewed transfer and worker cutover, retire redundant screens. Keep execution diagnostics distinct from change audit, and retain working-hours/provider/settings, notifications and recovery controls for their actual operational functions. No source data is deleted by this interface cleanup.

### 13.4 Backup and restore

A complete companion recovery set includes database records/history, artifact manifests and bytes, repository versions, source originals where retained, and privately managed configuration/credentials. Database restore cannot recreate missing files. Git history is version history, not proof of a complete operational backup.

Before a restore, pause generation/delivery and reconcile pending/unknown attempts and notifications against external effects. Restoring queued state must not automatically replay work or resend old notices. Test a separate restored environment before relying on recovery. Define retention and deletion across originals, extracts, memories, Git history, object storage, provider copies and backups; do not promise immediate erasure everywhere.

## 14. Legal-first workflow and later companions

Legal begins by establishing the owner's actual situation and discovering existing material. Do not preload prior chat assumptions as verified evidence. A useful first cycle is: clarify outcome; inventory supplied records; identify claims and support; produce an evidence inventory; ask focused missing-information questions; update the plan; review progress.

Later evidence design links claim → owner contribution → corroborating source/passages → relevance/significance → limitations or contradictions. Preserve professional advice as attributed advice, with date/context. Current legal assertions need relevant sources, dates and jurisdiction. Without research access, identify a research question rather than claim current verification. Distinguish working dates from sourced external deadlines.

The companion supports preparation, not a promise of eligibility, approval, representation or a definitive professional determination. Scope beyond immigration remains available through separate authorized goals.

Content follows the same day/goals/activity/artifact structure using selected writings. It produces derivative ideas, drafts and media without modifying original writings; quotations require actual source wording, paraphrases are labeled, and personal experiences are not invented. Publication is a separate permission.

A future personal coordinator may connect goals and schedules across domains. Cross-companion access and edits require explicit contracts. Multiple providers inside one companion do not imply a multi-agent team or unrestricted mutual memory.

## 15. Build sequence and acceptance gates

The old Companion stages A–F describe the foundation/evidence roadmap. Use redesign increments R0–R5 below so “Stage C notifications” is not confused with a new redesign phase.

| Increment | Deliverable | Acceptance gate |
|---|---|---|
| R0 — establish execution reliability | Diagnose intermittent incomplete responses; understandable failure/partial-output/reservation handling. Preserve existing functionality. | Real success, answered-question continuation, and controlled incomplete-response recovery without blind retry. |
| R1 — familiar Legal workspace | Day/week activity UI; manual activities; independent Compass/goals; the four mandatory roots, classified entries and personal-taxonomy mapping; legacy-record incorporation with provenance; durable notes/drafts/history. | Owner can plan/revise a week using familiar controls, reload/switch devices, and retain work without altering personal goals; unclassified real activities are rejected and root grouping is visible. |
| R2 — useful execution and artifacts | Bounded activity execution; file-generation environment; private repo/file integration; activity output cards and versions. | One real useful document/spreadsheet and a supported image workflow create valid retrievable private files linked to their producing activity. |
| R3 — goals-driven autonomous planning | Scoped personal-OS bridge; context selection; weekly/daily planning; overrun/replanning and owner-edit protection. | AI builds a bounded useful plan with daily Work/Relationships / Others/Self coverage, reports actual completion/gaps, respects exclusions/locks/edits, continues overruns honestly and avoids duplicate entries and questions. Demonstrate checkpoint/pause/resume at a competing locked commitment. |
| R4 — review and delivery | Companion review/lessons/progress; completed email and phone integration linking activities. | An owner answer/lesson changes later work; actual inbox and physical-phone delivery with quiet hours and correct private link. |
| R5 — expand domains and capabilities | Content companion, larger ingestion/research, optional restricted local execution and carefully scoped coordination. | Same contracts work across domains/providers; source/voice/provenance and authority checks hold. |

These are implementation boundaries, not a requirement to build every screen before producing value. R0 reliability work can proceed alongside reversible R1 UI work. Communication setup may proceed independently when desired. Do not represent R3 autonomy or new artifact/source capabilities as active merely because the R1 interface exists.

### Required checks across increments

- Existing personal activity, budget, review, timing, backup and sync regressions remain sound.
- Owner/companion/source isolation is tested on the actual API path, including excluded records and private artifact access.
- Owner edits arriving during generation preserve both current instructions and older candidate output.
- Lost responses, checkpoint recovery, retries, cancellation, lease expiry and unknown costs remain visible.
- Full-date timing, overnight work, DST, overruns, locks, pauses and exhausted capacity have explicit behavior.
- Artifact validation includes actual bytes and useful content checks, not only a successful model response.
- Real provider/device acceptance complements mocked tests. Mocks establish orchestration, not model judgment or notification arrival.
- Restore tests prevent duplicate outward effects and recover usable files, not only metadata.

## 16. Implementation map, definitions and revision record

### 16.1 Existing code map

Paths are relative to the full source release package.

| Location | Current responsibility |
|---|---|
| `src/workspaces.js`, `src/workspaces.css` | Internal navigation, mounted panels, header collapse and status UI. |
| `src/companion.js`, `config/companion-templates.json` | Existing companion interface/client and saved-role templates. |
| `src/notifications.js`, `hosting/` | Notification integration, manifest/service-worker/assets and generated release marker. |
| `src/storage.js`, `src/sync*.js`, `src/integration.js` | Personal workspace persistence, sync, integration and backend connection. |
| Review, activity-note, session and goals modules | Rich writing, independent goals workspace and local editing recovery. |
| `src/expenses.js`, `src/schedule.js`, associated guarded patches | Itemized activity costs and effective human-schedule/timer rules. |
| `src/update-backups.js` | Browser-local release backup preparation and controls. |
| `supabase/functions/companion-worker/worker.mjs` | Existing generic model worker, provider adapters and strict response acceptance. |
| `supabase/functions/companion-worker/local-runner.mjs` | Optional trusted-computer executor prototype. |
| `supabase/functions/companion-notify/` | Independent delivery worker. |
| `backend/005…011` | Historical companion foundation and legacy worker contracts. |
| `backend/012…014` | Versioned manual planning, nested taxonomy and life-model/question validation. |
| `src/companion-life.js` | Canonical activity naming, taxonomy continuity, scoped dependency/eligibility rules and reviewed continuation. |
| `src/companion-goals.js`, `src/companion-plan.js` | Reused Goals interface, dated entries, questions, continuity and legacy incorporation. |
| `build.py`, `scripts/`, `tests/` | Exact-guard integration/build, packaging and validation. |

Current source integrates a supplied compiled Stage 1 reference with readable modules and exact guards. It is not a recovered original modular React project. Reuse established UI behavior while isolating new companion modules; a wholesale inherited-UI refactor needs its own source/reliability plan. Generated Dashboard worker files must be rebuilt from their portable core rather than independently edited.

### 16.2 Essential terms

| Term | Definition |
|---|---|
| Frontend / backend | Device-facing interface / server-side storage and programs. |
| IndexedDB / PostgreSQL | Browser database / server relational database. |
| API / RPC | Program interface / request to execute a named remote function. |
| Schema / migration | Data namespace or shape / versioned change to database structure and rules. |
| Queue / dispatcher | Durable waiting work / logic recognizing and making eligible work runnable. |
| Cron / invocation | Infrastructure recurrence / one execution of a program. |
| Worker / executor | Work-coordination program / configured location and capability identity performing work. |
| Model / provider / profile | Engine / inference service / named engine-and-settings route. |
| Tool / generation environment | Permitted action interface / runtime providing code/files/resources to perform it. |
| Context / retrieval | Input for one model call / locating relevant permitted stored material. |
| Handover / memory / source | Continuation note / reusable attributed understanding / original referenced material. |
| Lease / revision / idempotency | Temporary processing claim / saved-version check / preventing a retried operation from applying twice. |
| Checkpoint / commit | Durable intermediate candidate / validated application of results. |
| Artifact / object storage / manifest | Durable output / storage of file bytes / structured file and provenance index. |
| Reservation / usage / bill | Provisional budget allocation / measured/reported consumption / provider accounting. |
| Configuration / deployment / activation | Settings / installed code / permission to perform work. |
| Source connection / grant | Technical account integration / authorization for a companion to use particular material. |
| Notification / acknowledgement / approval | Alert / evidence of viewing / authorization for a specified action. |

### 16.3 Basis and change record

This revision replaces architecture 2.1 (October 28, 2026). That historical version remains in the document's version history. Current-behavior claims are grounded in the source implementation, frontend releases verified through v0.8.9, and the owner's latest reports. The complete hosted Supabase configuration has not been independently inspected. The owner supplied the four exact root labels and visible taxonomy children in a screenshot; complete live IDs/hidden descendants, model profile settings, artifact repository choices and source grants have not been supplied.

Major changes: retired the old desk-first interface as the future design; updated Netlify/private-repo hosting; added independent companion goals and goal-copy provenance; mapped personal buckets to companion taxonomies; documented the historical task/activity distinction (superseded in revision 4.0 by taxonomy activity/dated entry); specified context assembly and private artifact workflows; recorded continuation beyond estimated end and automatic unlocked replanning; retained the intermittent execution error and incomplete notifications honestly; replaced overlapping roadmap descriptions with explicit redesign increments.

Implementation guides remain the detailed references for installed legacy stages: `COMPANIONS_STAGE_A.md`, `COMPANIONS_STAGE_B.md`, `AI_PROVIDERS.md`, `COMPANIONS_STAGE_C.md`, `COMPANION_INSTRUCTIONS_UPDATE.md`, and the frontend guides in the source release. Consult current official platform documentation when implementing provider requests, file limits, authentication, deployment/runtime constraints or notification-device requirements; no fixed external price or platform quota is asserted here.

**Implementation boundary:** frontend releases through v0.9.3 were deployed; v0.9.4 and migration 014 implement the manual domain transition described here. Hosted SQL installation is an owner step. The existing worker still uses legacy records unless separately upgraded; it does not yet execute the new day plan or update it autonomously. Checkpoint/preemption, autonomous review/replanning and goal-context execution remain explicit R2/R3 work.


### 16.4 Revision 3.1: locked-commitment preemption

Owner approved checkpointing and pausing overrunning work for a competing locked commitment, then resuming afterward. Section 6.4 now records this decision, preserves ordinary overrun continuation, distinguishes paused work from completion, and explains safe handling of in-flight external requests. The corresponding roadmap gate is updated. This remains an architecture decision, not an implemented execution capability.


### 16.5 Revision 3.2: mandatory taxonomy and daily balance

Owner confirmed all four exact roots, mandatory taxonomy for every real activity, and daily minimum activity coverage in Work, Relationships / Others and Self. Overhead is recorded as needed. Added substantive relationship understanding of people/organizations, adaptive child taxonomies, daily completion/gap reporting and relevant interface/planning acceptance checks. These remain redesign requirements, not deployed companion behavior.


### 16.6 Revision 4.0: one representation per concept

Owner decisions supersede the proposed separate task/matter entities: taxonomy supplies names and continuity; details belong in notes; only goals remain, with explicit period/bucket hierarchy. Added scoped questions, validation states and last-resort provisional-work rules; review-driven daily/weekly transition; historical intent preservation; familiar single-companion tabs and reused Goals UI; automatic saving and Recovery-only controls. Updated the domain model, interface, planning, context, routing, storage, migration and roadmap sections accordingly. Existing legacy data remains historical and reviewable rather than silently deleted.

### 16.7 Revision 4.1: notes, reflections and activity history

Parsimony now applies to memory/evidence as well as tasks/matters. Two narrative note fields on dated entries supply cumulative activity history without copying; taxonomy descriptions remain definitions. Reflections are explicit continuation context. Sources support claims; outputs retain recorded and latest versions. Execution attempts and audit changes remain technical records, not extra notes or activities. v0.9.5 implements editable history, goal filtering, related reflections, manually linked source/output references and grouped legacy tools. It does not migrate live owner records, retrieve artifact contents, connect private GitHub output repositories, or change the legacy AI worker. No additional SQL migration is required beyond 014 for these UI fields. Next gates are a verified companion-data inventory/backup, reviewed mapping, worker context/execution contract, and private artifact generation/storage.
