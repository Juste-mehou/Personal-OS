# Answering companions' questions: Spirit pre-drafts, the companion improves, the owner decides

Status: agreed 2026-11-13 (section 8), built in three releases (section 9): A in v0.9.72, B in v0.9.73, C in v0.9.74. Revises architecture step 4.8 (v0.9.35). Decisions at the end.

## 1. Premises

1. **An answer has two kinds of content.** *Facts about the owner* (a date, a receipt number, where a document is) and *the owner's positions* (what they want, what they'd accept, how they see a trade-off). Only the owner is the authority on either.
2. **The asking companion knows its domain; Spirit knows the owner.** Legal knows what a good answer to a legal question must contain (dates in the right form, the prong it bears on, what USCIS will ask next). Spirit knows what the owner has said before. Neither alone produces a good answer, so drafting is a hand-off between them, with the owner in the middle.
3. **The owner's text is the most expensive thing on the card.** It took time to write. No action may overwrite or discard it; machine output goes beside it, and only the owner moves it in.
4. **Every validated answer, and every edit the owner makes to a draft, is evidence about the owner.** A system that throws that away cannot get better. One that keeps it can, over time, predict most of an answer before the owner writes it.
5. **A prediction is not a fact (principle 6).** Spirit may infer, but every sentence it proposes must say where it came from: *recorded* (the owner said it), *inferred* (a pattern in the owner's past answers), or *unknown* (a visible gap). A partial draft with honest gaps is better than an empty box, and much better than a confident guess.
6. **Nothing reaches a companion until the owner has seen it.** Spirit runs on the owner's side; the companion runs in the cloud. The hand-off from Spirit to the companion is a share, so it happens only when the owner presses the button.

## 2. What happens today (v0.9.71), and the bug

- **The Draft button belongs to Spirit.** "Draft with Spirit" searches your entries, notes, reflections, goals and other companions' work by keyword overlap (`evidence()` in `src/spirit.js`), and asks your local model to write from those passages only.
- **It erases what you wrote.** After drafting, the handler runs `delete this.qText[key]`, so the text box falls back to Spirit's draft. When Spirit found nothing, that draft is empty, and the card says "Nothing reliable in your records answers this." Your text is gone. (Your in-progress text also lives only in memory, so a reload loses it too.)
- **Keyword search is the wrong tool for most questions.** A question like "Do you want to proceed with premium processing?" shares few words with anything you wrote, so it finds nothing even when you've answered something close before.
- **The companion never sees a draft.** Its only part is the optional `proposedAnswer` it writes when it asks. It can't improve your answer before it becomes final.
- **Nothing is learned.** Spirit's draft is deleted once you send, so the difference between what it proposed and what you sent is never kept.

## 3. The lens

- **Learning from edits** (Gao, Taymanov, Salinas, Mineiro and Misra, *Aligning LLM Agents by Learning Latent Preference from User Edits*, 2024; the PRELUDE setting and the CIPHER method). The user edits an agent's draft; the agent infers a short, readable description of the preference behind the edit, stores it with the context, and retrieves it for similar future contexts. The edit cost (how much the user had to change) is the measure of progress. This fits premise 4 exactly, needs no model training, runs on your local model, and keeps what was learned readable and correctable by you.
- **Selective prediction** (answering only where you're likely right, abstaining elsewhere). Applied per sentence, not per answer: Spirit fills what it can support and leaves marked gaps for the rest. This replaces today's all-or-nothing "no sources, no draft".

## 4. The new flow

```
companion asks
   │
   ▼
① Spirit pre-drafts (automatic, local, free)   ── from your answer history and what it has learned
   │
   ▼
② You edit                                      ── your text is never overwritten
   │        └─ optional: "Check my notes" → Spirit proposes additions from your entries,
   │           reflections and notes, each cited, which you insert or ignore
   ▼
③ "Improve with Legal" (a share, your click)    ── Legal gets your draft, returns an improved version,
   │                                               what it changed and why, and what it still needs
   ▼
④ You review Legal's version beside yours, take it, merge, add
   │
   ▼
⑤ Share answer  → validated, Legal continues (as today)
   │
   ▼
⑥ Spirit learns from the chain ①→②→④→⑤
```

Steps ③ and ④ can repeat. Any step can be skipped: you can write and share directly, or press ③ with an empty box and let Legal draft from its own knowledge with gaps for you to fill.

### ① Spirit's pre-draft

Runs in the background as soon as a question arrives, while one of your devices is open (as decided for Spirit's work), using your local model, so it costs nothing.

**What it reads, by default:**
- your validated earlier answers (to this companion, and per decision 1 to the others);
- the preferences Spirit has learned (section 6);
- the question, what the companion knows so far, and its proposed answer if it gave one.

**What it does not read unless you ask:** your entries, reflections, notes and goals. That's the "Check my notes" button, per your instruction that Spirit shouldn't go into your reflections unasked.

**What it produces:** a draft where each sentence is marked:
- **Recorded** `[A3]`: stated in an earlier answer you validated (opens it);
- **Inferred** `[≈ P2]`: follows from a learned preference or a pattern across several answers (shows which, and how often you've confirmed it);
- **Gap** `[? your I-140 receipt number]`: Spirit can't support this; you fill it.

If there's no basis at all, the draft is just the gaps: a skeleton of what the answer needs, built from the question. It's never an empty box, and it never replaces anything.

The pre-draft lands in the text box **only if the box is empty**. If you've already started typing, it waits beside the box with "Use it" and "Insert at cursor".

### ② Your edit, and "Check my notes"

"Check my notes" runs today's evidence search (entries, notes, reflections, goals, other companions' work). Its result is a list of **proposed additions**, each a sentence with its source. You insert the ones you want. It never touches the box on its own. The "not visible to Legal" tags stay.

Your in-progress text is saved on the device as you type (in `mem.qdrafts`), so a reload or switching tabs doesn't lose it.

### ③ "Improve with Legal"

This replaces "Draft with Spirit" as the main button. It's the hand-off you described.

**What is sent:** your current text only, plus any excerpts you explicitly attach (the existing "with sources" choice). Spirit's markers are turned into plain text: `[A3]` becomes nothing, gaps stay as "[? …]" so Legal knows what's missing.

**On the server**, a new run mode, `answer`, alongside `activity`, `brief` and `next`:
- **Input:** the question, the entries it blocks, Legal's Brief and the relevant results and documents, and your draft.
- **Output** (a schema, like the other modes):
  - `improved`: the full revised answer;
  - `changes`: each change, with why (e.g. "Added the filing date format USCIS uses", "Your answer implies X; for the NIW prong 2 it should also say Y");
  - `needs`: what it still needs from you, if anything (each becomes a gap in the text, not a new question);
  - `concerns`: anything in your answer it thinks is wrong or risky, said plainly.
- **Rules:** it may not invent facts about you. A fact it doesn't have stays a gap. It may add domain content (law, form requirements) and must mark it as its own.
- **Cost and priority:** it's a task you gave, so it goes first in its queue (priority 1 in the drive) and runs on its deep tier (decision 3). Expect about one to two minutes. Spirit checks that question every 15 seconds while the card is waiting, instead of every 10 minutes.

**State on the question record:** `ownerDraft` (what you sent), `refine: {status, runId, at}`, and `companionDraft: {improved, changes, needs, concerns, by, at}`. The question stays open: improving is not answering, so nothing is unblocked and no continuation is created.

### ④ Review

Legal's version appears beside yours, with the differences highlighted and its list of changes. Per change you can accept or skip; or "Use Legal's version" whole; or keep editing either. "Check my notes" is still available here (that's the "add stuff before sending" step). You can send it back for another round.

### ⑤ Share

As today: Share answer, Share answer and sources, Not now, Decline. The basis line records the chain ("Drafted by Spirit, edited by the owner, improved by Legal, validated by the owner").

### ⑥ Learning

After you share, Spirit keeps the whole chain in an **answer record** on your side:
- the question and its companion;
- Spirit's pre-draft, your version sent to the companion, the companion's version, the final answer;
- the edit cost at each step (how much of Spirit's draft survived to the final).

Then, with your local model, it writes **0 to 3 learned preferences** from the differences between its draft and the final (the CIPHER step). For example:
- "Prefers to wait for the next Visa Bulletin before deciding on premium processing."
- "Gives dates as YYYY-MM-DD and names the document they come from."
- "Does not want family details shared with Legal."

Each preference keeps the answers it came from, a count of times confirmed and contradicted, and a date. A newer answer that contradicts it lowers its weight; two contradictions retire it. Facts in answers are superseded by newer answers on the same fact.

## 5. What the owner sees

- The card opens with the box already filled when Spirit had something, and the markers explained in one line.
- Buttons: **Improve with Legal** (main), **Check my notes**, then the existing Share buttons.
- Spirit's tab gets a **What I've learned** page: every preference, where it came from, Edit and Forget. Nothing Spirit learns is hidden from you.
- A small line on each answer: "Spirit's draft kept 70% unchanged". Over weeks, the trend shows whether the learning works. If it doesn't fall, the method is wrong, and we'll see it.

## 6. Privacy

- Steps ①, ② and ⑥ are local: your model, your device or computer. Nothing leaves.
- Step ③ is a share. It only sends what's in the box when you press the button, plus the excerpts you chose. Learned preferences and the answer records are never sent to companions.
- "Check my notes" can draw on records Legal can't see; those additions keep the "not visible to Legal" tag until you insert them, and the reveal line before ③ says what your text now contains from them.
- I build and test this with fixtures, as before. I don't query your Supabase data.

## 7. Changes in the code

| Where | Change |
|---|---|
| `src/spirit.js` card | Never overwrite the box; machine output in a side panel with Use / Insert; in-progress text saved per question; buttons as in section 5 |
| `src/spirit.js` drafting | `predraft()` from the answer bank and preferences, with per-sentence markers; `checkNotes()` from today's `evidence()`, returning additions; background pre-drafting replaces `draftWaiting()` |
| `src/spirit.js` learning | Answer records and preferences in Spirit's memory (synced between your devices like the journal); the CIPHER-style step after each share; What I've learned page |
| Migration 042 | Question fields `ownerDraft`, `refine`, `companionDraft`; a `work_refine` action that queues an `answer` run beside the companion's other work |
| `worker.mjs` | `answer` mode: instructions and schema (section 4 ③); deep tier; no web unless the Brief allows it |
| Architecture doc | Step 4.8 rewritten; principle 6 clarified: inference allowed when labelled, never presented as recorded |
| Tests | Typing then drafting keeps the text (the bug); an empty-basis question gets a skeleton, not an empty box; Improve with Legal sends only the box; the question stays open during improvement; preferences learned, used, contradicted and retired |

**Order:** the bug fix first as its own small release (it's hurting you now), then ③④ (the companion improves), then ①⑥ (pre-drafting and learning), since learning needs a few weeks of answers to show anything.

## 8. Decisions (owner, 2026-11-13)

1. **Pre-draft sources:** validated answers to **all** companions, each marked with which companion it was given to.
2. **Flow confirmed:** Spirit pre-drafts, the owner improves it, and *optionally* asks the companion to refine it (one or more rounds) before sharing. "Check my notes" stays an on-request extra. Sharing is what hands the answer to the companion to act on.
3. **Improve with {companion}:** deep tier.
4. **Inferred sentences:** allowed, always labelled as inferred, with what they're inferred from.
5. **Order:** the "never erase your text" fix ships first, alone.

## 9. Build plan

| Release | Contents | Done when |
|---|---|---|
| **A. Your text is safe** | The box is never overwritten; any draft appears beside it with Use / Insert; in-progress text saved per question on the device; "nothing found" is a message, not an empty box | Typing, then drafting, then reloading keeps your text (browser test) |
| **B. Improve with the companion** (built, v0.9.73) | Migration 042 (question fields, `work_refine`); worker `answer` mode (generation 62) on the deep tier, beside the companion's other work; the companion returns edits that quote the draft, each tagged (from its records, from its field, wording, needs you), taken one by one; 15-second checks while waiting; the old Draft button becomes "Check my notes" | A question can go owner draft → companion version → merged → shared; it stays open throughout; only the box's text reaches the companion |
| **C. Pre-draft and learning** (built, v0.9.74) | `predraft()` from all validated answers plus learned preferences, sentence markers (recorded, inferred, gap), skeleton when there's no basis; answer records; preference learning after each share; What I've learned page; edit-survival line; architecture 4.8 and principle 6 updated | Each new question has a pre-draft at Spirit's next background check (device open, model server running); preferences are created, used, contradicted and retired in tests |

Each release is its own pull request with CI, merged in order, with deploy steps (migration, worker) listed for you.
