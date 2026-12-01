# Owner to-dos

Status: phase 1 to 3 built in v0.9.68. Companions keep their own Brief (`COMPANION_DRIVE.md`); this is the owner's side.

The owner writes to-dos wherever they write. Spirit reads them, plans them across the coming days by deadline and importance, and suggests entries. Nothing is added without the owner's OK, except a to-do with its day (v0.9.91): it goes straight on the calendar that day (30 minutes when no length is given, up to six months ahead), in free time or inside an entry that can give the time, and is only proposed when a locked entry, one anchored to a calendar or a rule, or another to-do's block is in the way, or its time has passed. One the owner takes off the calendar is not put back; it stays proposed on its day.

## Premises

1. Writing is where intentions appear, so capture works in every writing place with no friction.
2. Spirit's model is small and local. It only reads text into fields; all arithmetic and scheduling is plain code (`src/kernel/todos.js`).
3. Time is fixed. A deadline-driven plan may need other things to give way; free time is only the first place to look.
4. What may displace what is the owner's priority judgment. It already exists in their goals; Spirit borrows it.
5. Estimates are biased (the planning fallacy). Plans are corrected from what is logged, not from what was predicted.

No owner Brief: a companion's Brief holds permissions, objectives and duties. For the owner, Spirit only suggests (no permissions to grant), objectives are the Goals workspace, duties are rules. The only owner-level addition is the protection list.

## 1. Capture

A line starting with `[]` (or `[ ]`, `- [ ]`) in any writing place is a to-do. One per line; indented `[]` lines under a to-do are its parts. In the rich editors (Activity notes, Review writing) the mark shows as a square that a click cycles: empty → half filled (`[~]`, in progress) → full with the line crossed (`[x]`, done) → empty (v0.9.104, `src/todo-boxes.js`).

Writing places: everything the review index covers (entry notes short and long, reflections, daily focus, goal writing and timelines, the Compass, activity and category writing, place, stay, visit and metric notes, budget commentary), relationship notes, and Spirit chat (`todo: ...`).

Only lines written or edited after the feature is turned on count. When it first runs, Spirit records a fingerprint of every existing `[]` line (not their text) and ignores those for good. Lines are read when a note is saved, never mid-typing.

### Syntax

Everything after `[]` is optional and in any order.

| What | Forms |
|---|---|
| Effort | `30m` `2h` `1h30` `1.5h` `~2h` |
| Day it happens (a date on its own) | `today` `tonight` `tmrw` `mon`..`sun` `next mon` `next week thu` `thu next week` `nov30` `30nov` `11/30` `in 3d` `in 2w` |
| Deadline (needs a word) | `by fri` `due nov30` `before mon` `until fri` `within 3 days`; `eow` `eom` are deadlines on their own |
| Hard deadline | `!` attached (`nov30!`) or alone; a date with `!` is a deadline |
| Start and deadline | `thu by fri` `thu-fri` `thu to fri` `from thu to fri` `from dec1 by dec10` |
| A week | `next week` alone: from next Monday to Friday, proposed |
| Not before | `from dec1` `after fri` |
| Time of day | `am` `pm` `eve` `wknd`, or `at 14:00` / `at 2pm` |
| Person | `@Sam` |
| Goal | `#niw` |
| Shape | `whole` / `split` |
| In progress | `[~]` (the half-filled square in the rich editors; still open for planning) |
| Done | `[x]` |

Repeating lines (`every sun`) are rules, not to-dos: Spirit offers to make a rule.

### Kinds

| Kind | When | Planning |
|---|---|---|
| effort | longer than one block, or `split` | split into blocks across the days before the deadline |
| session | fits in one block, or `whole` | one block, placed whole |
| with someone | has `@person` | two candidate times, adjustable; pick one, then confirm when the other person agrees |

### Activity ("entry")

Every block needs an activity. Spirit tries, in order: activities chosen before for similar lines, an activity named in the line, a person's usual activity, the model's guess if it names an existing activity. If none: the read-back line asks to pick one or create one (name prefilled, parent guessed). Until then the to-do is tracked but not placed. The choice is remembered for similar lines.

### With everything else Spirit adds (v0.9.105)

A to-do with its day keeps clear of times already claimed: a rule's proposal, a calendar event not added yet, a keep-in-mind note's suggestion, another to-do written with its own time. When one of those is all that is left, the to-do is proposed and says what is in the way. A calendar event or a rule added without asking takes the place of a to-do block Spirit added by itself and you have not touched: the block moves to the next free time that day, or comes off and is proposed when there is none. Blocks you moved, edited, confirmed or accepted never move. When several want the same day, one in progress (`[~]`) goes first. See the architecture document, §11.9.

## 2. Flexibility: three layers

Most specific wins: what the owner typed or changed in a suggestion, then settings (Spirit › To-dos, global or per root), then what Spirit learned, then built-in defaults.

| Setting | Default | Learned from |
|---|---|---|
| Effort when not given | 60m, marked rough | actual time on similar to-dos |
| When in the day | any free time | when the owner usually does that activity |
| Longest block | 90m (effort); whole (session) | block lengths accepted or adjusted |
| To-do time per day | 8h (5 to 10h, per weekday) | not learned |
| Buffer before a hard deadline | 1 day | not learned |
| Spreading | steady (early, steady, late) | not learned |
| Protection | fixed: locked entries, calendar events | swaps declined 3 times in 4 weeks |

## 3. The daily plan (`planTodos`)

Recomputed from scratch each time (a receding horizon): state is only effort left and deadline per to-do.

1. Feasibility: for each deadline, work left on everything due by then against available time. Gives "Fri is 4h short".
2. Allocation: tightest deadline first, ties by goal importance; hard deadlines include their buffer. No-deadline to-dos use leftover time by importance, older first.
3. Placement: inside the to-do's window, else the owner's usual hours for that activity; within the block length; at most 2 blocks of one to-do per day.
4. Display: accepted blocks are commitments; concrete suggestions only for the next 3 days, a load bar beyond; a suggestion still valid is kept.

Order of claim on time: fixed events, accepted blocks, rule proposals, to-do suggestions, habit preloads.

## 4. Swaps (phase 2)

Only a hard deadline that does not fit may displace. Candidates: flexible (Spirit preloads), then normal, lowest importance first, furthest from the deadline first. Fixed and protected never. Each swap is one suggestion with its reason; declining brings the next. When nothing can give way: move the deadline, cut scope, or accept a long day. Soft deadlines slide and report the slip.

## 5. Follow-up

Progress: logged entries from accepted blocks count; time logged on the same activity asks "for this to-do?"; a block's end offers Done, +30m, +1h, On track. States: comfortable, tight, needs a swap, won't fit, overdue. Done anywhere (suggestion, To-dos view, chat, read-back line) ticks `[]` to `[x]` in the source line; if the line is gone, Spirit says so and offers to open the note.

## 6. Calibration (phase 3)

When a to-do closes, actual time over estimate, per activity, gives a factor applied to new estimates and shown ("your writing runs x1.4"). The same history gives effort guesses for lines without one.

## 7. Data

Stored in Spirit's synced store as one record per to-do (`todo:<id>`, newest edit wins), like rules: synced, backed up.

Fields: id, text, source {where, recordId, field, fingerprint}, kind, activityId, effort {minutes, given}, deadline, hard, notBefore, window, at, people, goalTag, goalId, parentId, who (always "me" for now; reserved for delegation to companions), status (open, done, dropped), logged (entry ids), accepted (blocks), history.

## 8. Delegation (later)

`who` exists from the start. When companions are ready, Spirit compares a to-do with each companion's domain and suggests a first pass by the companion; what is left for the owner is review time.
