# Companion drive: never idle until done or blocked

Design for every companion (Legal first). Status: sections 4 to 8, 10, 11 and 13 built in v0.9.63 (migration 038); section 9 (models and caps by tier, Flex) built in v0.9.64 (migration 039); the search savings and OpenAI-compatible providers built in v0.9.65 (migration 040).

**How it is stored.** Objectives and duties live in the plan's `goals` collection with `kind: 'objective' | 'duty'`, so every existing link (tasks' `goalId`, questions' `goalIds`, the context a task sees) keeps working. The Brief is `document.brief`. When the Brief is approved, an objective that replaces an old goal takes over that goal's id; other old goals stay as hidden `legacy` records.

## 1. Premises

1. **A goal is a gap** between how things are and how they should be. Work is any action that narrows the gap, or narrows the uncertainty about how to narrow it.
2. **Idle means no action has been chosen.** Only two reasons are legitimate: the gap is zero (attained), or every action that would narrow it needs the owner.
3. **So a companion needs a function that always yields its next action**, running where the companion runs (the server, around the clock), not in the owner's browser.
4. **Some goals never close.** A role ("be my legal counsellor") is never attained; it decays as the law and the owner's situation change. A companion with a role is never done, only blocked or capped.
5. **Most of the work is routine and should be cheap.** Checking a source, tidying records and summarizing a page don't need the strongest model. Deciding what to do next, analysing what a change means, and writing a document you'll rely on do need it. Cost should follow that split.
6. **Information has diminishing returns.** Re-checking an unchanged source mostly finds nothing. Without a rule for this, "never idle" becomes busywork.

## 2. Why Legal is idle today (v0.9.62)

| Cause | Where |
|---|---|
| Follow-ups are added by Spirit in the owner's browser; with the app closed, a finished task has no successor | `spirit.js` `addFollowUps` |
| A follow-up chain stops after 3 | `FOLLOW_DEPTH=3` |
| An empty list asks for proposals once a day, from the browser, and the proposals wait for approval (shown as "idle", really "waiting on you") | `proposeIfEmpty`, `draftTomorrow` |
| Nothing says the role has standing duties, and the prompt says to report gaps rather than invent work | `draftInstructions` |
| Goals are a calendar hierarchy (compass, annual, quarterly, monthly) with no type and no "done when". They describe periods, not what closes and what never does, so they can't drive the next action | Goals tab |

## 3. The lens

- **Goal types in BDI agents** (belief, desire, intention; Dastani, van Riemsdijk and Meyer, *Goal types in agent programming*). An **achievement goal** is dropped when it holds; a **maintenance goal** is never dropped and acts when its condition decays. Layer 1 below is maintenance, layer 2 is achievement.
- **Goal-driven autonomy** (Molineaux, Klenk and Aha, 2010): detect what changed, explain it, formulate goals, choose among them. That's "its job is also figuring out what comes next", and it gives layer 3.
- **Value of information** (decision theory): research is worth its cost when it could change a decision. This gives the stopping rule for watching sources.
- **Model cascades** (FrugalGPT, Chen, Zaharia and Zou, 2023): a cheap model handles each item first and hands the item to a strong model only when it matters. This gives the cost structure in section 9.

## 4. The brief (replaces the Goals tab)

Each companion gets one page that says **what it is for**. I called it a "charter" before; **brief** is the plainer word. Everything the drive does is derived from it.

| Part | What it holds | Legal (illustration) |
|---|---|---|
| Role | A paragraph: who it is for you | Legal counsellor for your immigration and related matters |
| Objectives | Things to achieve. Each has a **done when**, a priority, and a status (open, waiting on you, reached, dropped) | "EB-2 NIW evidence map: every prong has its evidence listed and its gaps named" |
| Duties | Things to keep true, never finished. Each has a kind (watch, study, upkeep) and, for watches, a check interval | "Know any USCIS policy change within a day"; "monthly Visa Bulletin read and applied to your case" |
| May do alone | What it starts without asking | Research, drafts, analysis, web lookups without private details |
| Never without you | Always needs approval | New objectives or duties, contacting anyone, anything filed or sent |
| Models and caps | A model and a daily cap for each tier (section 9) | Your choice |

Only the owner edits the brief directly. The companion may **propose** changes when it finds the brief incomplete or wrong (a missing duty, an objective that no longer fits, a permission it keeps needing). A proposal shows the change and the evidence for it, comes to Spirit, and takes effect only once the owner approves it. Meanwhile the companion keeps working under the current brief.

**Same path for every companion.**
1. You create a companion with a name and a role in a line or two.
2. Its first run is a **brief draft**. It writes its own brief from the role and from whatever records it already has. For Legal, that means its current goals, results and questions.
3. You edit and approve the draft.
4. From then on, the drive runs on that brief.

Legal is the first companion to go through these steps, and the template for the rest. Nothing in the engine is specific to law.

### What happens to Goals

- **Removed:** the Goals tab with Compass, Annual, Quarterly and Monthly, and "Review and update next period".
- **Kept: Reflections**, moved into its own section. Today a reflection exists only when the owner approves a daily or weekly draft. With the drive, the **companion writes them itself**:
  - one each day: what each layer did, cost and produced, what moved, what is stuck, what it will try next;
  - one after each reached objective.

  These are its own notes, so they need no approval. Each next-step run reads the latest ones, together with recent results and documents. That is the "context of what was built" for planning forward. The owner can still write reflections.
- **Migration of existing data:**
  - active goals that name something to achieve become **objectives** in the brief, marked "to review" so the owner can keep, rewrite or drop each one;
  - the rest (compass text, period goals) are kept read-only in the plan's history and are no longer used.
- **Links that pointed to goals now point to objectives.** Three things depend on these links:
  - a task's objective decides which earlier work and files the AI sees as context;
  - a question can block a whole objective;
  - the server checks the links when it saves the plan.
- **Retired with it:** the daily and weekly plan drafts (the drive replaces them) and the weekly "priorities". Their useful part, the first pass, critique and revision cycle, stays as the way consequential documents are written (section 8).

## 5. States ("idle" is removed)

| State | Meaning | Ends when |
|---|---|---|
| **Working** | A run is in progress | it finishes |
| **Next up** | A ready task starts within a minute | the worker picks it up |
| **Waiting on you** | Every useful action needs you; Spirit lists exactly what | you answer |
| **Capped** | A tier's cap is reached, and nothing in another tier is worth doing; resumes at a stated time | the cap refills, or you raise it |
| **Paused** | You paused it or turned its routine off | you |
| **Done** | Every objective reached (you confirmed) and no duties | you add work |
| **Broken** | The worker is offline or failing | fixed; Spirit says how |

No task and none of these reasons is a defect: the server runs the planner at once, so it lasts at most one minute.

## 6. The loop, on the server, every minute

For each active companion, in the worker's existing tick:

1. **Gates:** paused, routine off, worker unhealthy, cap reached. Set the state and stop.
2. **A run is in progress:** nothing to do.
3. **A ready task exists:** start it on its tier's model.
4. **No ready task:** start a **next-step run**, at most once per plan revision. The server applies its output (section 7).
5. **Follow-ups move to the server:** a run that returns a follow-up adds it to the list directly. The cap of 3 is replaced by the guards in section 10.
6. **Once a day:** the reflection is written as part of the first next-step run of the companion's day.

## 7. The next-step run (strong tier)

**Input:**
- the brief;
- each objective's evidence so far;
- each duty's last check and its result;
- the latest reflections, results, handovers and documents;
- open questions and what each one blocks;
- what is left of each tier's cap;
- tasks from the last 14 days.

**Output, exactly one of:**
- **Tasks**, 1 to 5. Each has:
  - its objective or duty;
  - instructions and a **done when**;
  - its **tier** (routine or deep);
  - one line on why it doesn't need you.
- **Waiting on you:** the open questions that block every useful action, each with what was considered. The server checks that they exist and are open.
- **Objective reached:** the objective and its evidence. You confirm; work on everything else continues meanwhile.

Tasks within "May do alone" go straight into the list. Anything else becomes a proposal in Spirit and doesn't count as available work.

## 8. The three layers

### Layer 1: staying ready (duties, mostly routine tier)

| Kind | Keeps true | Legal |
|---|---|---|
| **Watch** | "I know what changed in X" | USCIS alerts and policy manual; AAO and EB-2 NIW decisions; Visa Bulletin; fees and forms; processing times |
| **Study** | "I understand X well enough to advise" | The framework behind your matters, built into its own knowledge documents, one topic at a time |
| **Upkeep** | "My records are coherent" | Contradictory or stale results; questions it can now answer from its own sources |

**Interval and backoff.** A due watch creates a check task on the routine tier. If the check finds nothing new, the interval doubles, up to a ceiling. If it finds something, the interval resets and an **analysis task on the deep tier** is created: what does this change for the owner's matters? That is the cascade: cheap screening, expensive thinking only when something happened.

### Layer 2: moving objectives (mostly deep tier)

- The planner works out the gap between the evidence and each objective's *done when*, then the next milestone and the task that moves it.
- Consequential documents go through first pass, critique and revision.
- When an objective needs you, the companion asks **and keeps working** on whatever does not depend on the answer. It reaches "Waiting on you" only when nothing is left.

### Layer 3: proposing new objectives and duties

When it notices something (a policy change, a gap, an inferred deadline), it proposes a new objective or duty to Spirit. These never block anything.

## 9. Models by tier, and caps

Each task runs on the model of its tier. A tier names a provider profile, so any provider works: OpenAI now, Claude or others later.

| Tier | Runs | Model (owner's choice) |
|---|---|---|
| **Routine** | Watch checks, upkeep, summaries, simple study notes | A small, cheap model |
| **Deep** | Next-step runs, analyses after a change, objective work, critiques and revisions, stuck reviews | A strong model |

- **Who picks the tier:** the next-step run assigns one to each task. A tier the owner sets on a task overrides it.
- **Escalation:** a routine task that finds something significant doesn't analyse it itself. It ends with a follow-up on the deep tier.
- **Caps:** a daily and a monthly cap per tier. Each daily cap accrues over the 24 hours (the cap divided across the day), so the companion keeps working through the night instead of spending everything early. When one tier is capped, work in the other tier continues.
- **Order of work:**
  1. tasks you gave;
  2. continuations of what it just did, including your answers;
  3. due watches;
  4. objectives, by priority;
  5. study and upkeep.
- **Local model (Ollama):** not used. The worker runs in the cloud and can't reach the laptop, and companions need to work through the night and search the web. Possible later only if cloud costs matter.

### Choosing the models

**Starting point.** The owner uses GPT-6 Luna today ($0.10 / $0.50 per million tokens, input / output) and finds it decent.
- **Deep tier:** Luna, as it is today.
- **Routine tier:** Luna on OpenAI's **Flex** processing, which costs half as much and may answer more slowly. That suits routine work.

**Where routine cost actually comes from.** A typical check is about 15K tokens in, 1.5K out and one web search.
- Its tokens cost about 0.23 cents on Luna, or 0.11 cents on Flex.
- Its search costs 1 cent (the worker's reservation per search).

The search is about 80% of the cost, so the main levers are:
- backoff when a source keeps showing nothing new (section 8);
- several watch items covered in one search session;
- reading known pages directly, with no search (for example, the monthly Visa Bulletin).

**Running the comparison today.** Set a candidate as the routine (or main) model in Work routine for a day; Work history lists each run with its model and cost, and the results are in each task. For open models, add a profile to the `COMPANION_PROFILES` secret, for example `{"id":"flash","provider":"compatible","model":"deepseek-v4-flash","endpoint":"https://api.deepseek.com/v1/chat/completions","keyEnv":"DEEPSEEK_API_KEY","inputRate":0.15,"outputRate":0.6}` with the key in its own secret. A side-by-side tool (the same task on two models, graded blind) is not built yet.

**Later comparison.** The same 6 to 8 real Legal tasks run on each candidate, the owner grades them blind, and Spirit shows the cost of each.
- **Routine candidates:** Luna Flex, GPT-5 nano (if still offered), and very cheap open models such as Qwen3.7 Flash.
- **Deep candidates:** Luna, against a stronger model for next-step runs and consequential documents only.
- **Rule:** pick the cheapest model whose grades can't be told apart from the best.

**Providers in the worker today:** OpenAI (with web lookup), Claude (no web lookup yet) and local models. The comparison needs Flex on OpenAI profiles and a general OpenAI-compatible provider for open models.

## 10. Guards against busywork

- Every task names its objective or duty and a checkable *done when*.
- No repeat of a task from the last 14 days unless it says what is new.
- Watches back off when checks find nothing new.
- If three tasks on one objective change nothing in its evidence, a **stuck review** runs on the deep tier. The companion then changes approach or asks you.
- The daily reflection shows what each tier cost and produced.

## 11. What you see

- Each companion's state from section 5, never a bare "idle".
- **Waiting on you:** exactly what is needed, most blocking first.
- Self-started tasks are tagged (`[Self · watch]`, `[Self · objective]`) and can be held or removed.
- "Objective reached?" asks you to confirm, with the evidence.
- Proposed objectives and duties appear in Spirit's review list.
- **Brief** and **Reflections** sections on the companion screen, in place of Goals.

## 12. Changes in the code

| Where | Change |
|---|---|
| Migration 038 | The brief in the plan (role, objectives, duties, permissions, tiers with profile and caps); objective links on tasks and questions; conversion of goals; the next-step run mode; the drive check in the tick; server-side follow-ups; the run's tier and its own budget accounting with accrual |
| `worker.mjs` | Next-step schema and instructions; tier chosen per run; daily reflection; the old daily and weekly draft modes removed |
| `spirit.js` | `addFollowUps`, `proposeIfEmpty` and draft reviews removed (the server does them); new states; confirming reached objectives; reviewing proposed objectives and duties |
| Companion screen | Goals tab removed; Brief and Reflections added; a tier on each task |
| Tests | The tick never leaves a companion without a task or a stated reason; backoff and escalation; tier caps and accrual; "waiting on you" only with verifiable questions; goal conversion keeps every link |

## 13. Privacy

- The drive reads only the companion's own scope, never the owner's personal schedule.
- Web queries keep the rule: no names, case numbers or other private details in searches.
- Anything needed from the personal side goes through Spirit handoffs, which the owner approves.

## 14. Decided

1. Self-started work within "May do alone" runs without approval. **Agreed.**
2. Cost is handled by a cheap model for routine work, with caps per tier. **Agreed.**
3. Caps per tier replace the shares between layers. **Agreed.**
4. The companion proposes "objective reached" and the owner confirms. **Agreed.**

5. Daily caps accrue over 24 hours, so companions work through the night. **Agreed.**
6. Each companion drafts its own first brief; the owner edits and approves it. The companion may propose brief changes later, which take effect only on approval. **Agreed.**

## 15. Open

1. **Models:** chosen by the bake-off in section 9, not in advance.
