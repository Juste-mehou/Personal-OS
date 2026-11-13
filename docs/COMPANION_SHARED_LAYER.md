# The shared layer: how companions know about each other

For every companion (PhD, Business, Content, Explorer, Funding, Legal). Status: step 1 (cards) built in v0.9.78 (migration 044, worker cards-1). Steps 2 to 5 are designed here and not built yet. The companion briefs that motivate this are in the owner's "Companion Briefs" page.

## 1. Premises

1. **Every decision has one owner.** PhD owns research, comps, GA work and applications; Business owns the market and the firm; Content owns what goes public and how; Funding owns the money pipeline; Legal owns status questions. Others may read what a companion publishes, but never set its goals or change its records.
2. **A run's cost follows what goes into its context, and its value depends on the few facts that matter being there.** So sharing is a filtering problem: deliver the smallest set of facts that could change this run's decision, and let the run ask for more.
3. **Eligibility, constraints and clearances are conclusions drawn from facts that other companions own.** When a fact changes anywhere, everything built on it must be checked again.
4. **The owner's private life stays with Spirit.** Companions see only what Spirit drafts for them and the owner approves.
5. **No body means no contact on its own** (as in COMPANION_BUCKETS.md): a companion can ask another for something only through the shared layer, and reaching any person still goes through the owner.

## 2. The lens

- **Blackboard architecture** (multi-agent AI): specialists share a common board instead of messaging each other.
- **Publish/subscribe information filtering**: each reader holds a standing interest profile, so it receives what matters to it even when it would not have thought to ask. Similarity search (RAG) only finds what a run asks for.
- **Truth maintenance** (Doyle, 1979): each conclusion records the facts it rests on and is withdrawn when one of them changes.
- **Value of information**: a fixed budget caps what reaches any run.

**Why not RAG between companions.** RAG embeds the run's question and pastes the closest passages. Here the board is small (hundreds of items, already narrowed by kind, tags, people and dates), relevance is structural (a clearance must match the exact trip; a deadline matters by its dates), and the writer knows what a fact means better than every reader re-deriving it from raw text. RAG stays the right tool inside one companion over its own large text (PhD's literature, Content's past writing, Legal's documents, Spirit over the journal), and embeddings can later become one more ranking term on the board.

## 3. The five parts

### Step 1. Cards (built, migration 044)

- Each companion keeps `brief.card` = `{text, at, runId}`: at most 1000 characters on what it is working on, its top 3 open items, and what it needs from or can offer the others.
- Its next-step run writes the card together with the daily reflection, or as soon as it has none (the run's `next.card`; an empty string leaves the card as it is).
- Every next-step and Brief run receives `input.colleagues`: for each of the owner's other companions (at most 8, by name), its name, role (300 characters), card, when the card was written, and whether it is paused. Never its own, never another owner's. Fixed cost: at most about 2,600 tokens, whatever the size of their records.
- Cards are information for colleagues, never instructions. The owner's saves keep the card (the app spreads the Brief). The Brief tab shows it under "What the other companions see".

### Step 2. People and organizations registry

`pos_companion.entities` (owner, kind person or organization, name, aliases) with a notes object per companion ("co-author, invariance work" from PhD; "possible buyer, HR tech" from Business). Runs may add entries and notes. A task naming a person gets that person's card (at most 3, 120 tokens each). The people rules in COMPANION_BUCKETS.md apply: private individuals only from what the owner shares.

### Step 3. Signals and interest profiles

`pos_companion.signals`: from, optional to, kind, title (120 characters), summary (400), tags, entity ids, priority, valid until, a pointer to the full record, status. Kinds: `person`, `organization`, `evidence`, `opportunity`, `deadline`, `constraint`, `artifact`, `request`, `clearance`, `fact`. Runs publish through a `signals` array (at most 3). The Brief gets `interests` (kinds and tags it listens for). For each run: filter in SQL (kinds, shared tags or people, not expired, not yet shown), rank by overlap × freshness × priority (deadlines don't lose freshness until due; opportunities halve every 30 days, people every 90), cap at 8 summaries (about 800 tokens), expand on demand with `open_signal(id)`. No model call.

### Step 4. Facts, dependencies and levers

`pos_companion.facts`: key, value, owner companion, state (confirmed, planned, hypothetical), as of. Only the owner companion changes a fact, through a `fact` signal; consequential changes need the owner. Every conclusion (an eligibility screen, a clearance, a constraint) records `depends_on`. A change marks dependents out of date and queues a routine re-check for the companion that owns each one. A blocked verdict records its blocker; Funding sums the expected value behind each blocker and publishes the largest as levers. Scenarios: hypothetical facts any companion can propose; Funding answers what they unlock, Legal what they require, Business what they cost. Each reflection starts from which of its facts changed and which conclusions flipped, and a changed fact brings the next reflection forward.

### Step 5. Requests, clearances and gates

A `request` becomes a routine task in the target's queue. Some actions need a matching Legal `clearance` before the server applies them: committing to trip dates, accepting an internship (CPT), and any business step that could count as work or offering services.

## 4. Who sends what to whom

| From | To | What | Kind |
|---|---|---|---|
| PhD | Legal | Publications, citations, talks, awards, GA impact | evidence |
| PhD | Legal | Internship offers (CPT path) | request |
| PhD | Content | Accepted papers, code releases, talks | artifact |
| PhD | Business | People and organizations met; research with market relevance | person, organization, opportunity |
| PhD | Explorer | Conference dates and cities; exam and deadline blackouts | deadline |
| Business | Content | Core message, niche sentence, topics to avoid | constraint |
| Business | PhD | Research questions the market raises | opportunity |
| Business | Legal | Steps that might count as work; thesis changes; letters of interest | request, evidence |
| Content | Business | Engaged people from replies and DMs | person |
| Content | Legal | Published pieces and their reach | evidence |
| Content | PhD | Technical review of a draft | request |
| Explorer | Legal | Trip clearance | request |
| Explorer | Content | Story material after a trip, only what the owner flags | artifact |
| Explorer | PhD | Trip windows to protect | deadline |
| Funding | PhD | Deadlines that need a project description | request, deadline |
| Funding | Business | Firm funding each fact change opens | opportunity |
| Funding | Legal | Eligibility checks; awards won | request, evidence |
| Funding | Explorer | Conference travel a travel award covers | opportunity |
| Legal | all | Status rules, clearances, the endeavor statement | constraint, clearance |
| Spirit | each | Approved items from the owner's life | via the owner |

## 5. Deploying step 1

1. Apply migration 044.
2. Redeploy the worker (`supabase/functions/companion-worker/dashboard.ts`); its status line reads `cards-1 · g63`.
3. Reload the app (v0.9.78). Each companion writes its card on its next reflection, or on its next planning run if it has none.
