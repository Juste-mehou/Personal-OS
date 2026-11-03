# Companion life model, v0.9.4

## Install

Run backend/014_companion_life_model.sql after migration 013 in the existing Supabase SQL Editor. This extends planning validation and adds request-document retention for canonicalized request replay. It does not delete legacy records or run AI calls. Reload the app afterward. No provider-secret or worker deployment change is needed for the manual interface.

## Changes

Activity names derive from approved taxonomy nodes. Details go in notes, and Previous work groups dated entries under the same activity identity. Historical free-form assignments are preserved in notes and legacyTitle. The server canonicalizes writes, so an old/free-form title cannot introduce another activity name.

Goals replace the proposed matters and separate tasks in the target model. Existing legacy records stay reviewable. Goals → Review legacy records lets the owner incorporate an old record into a period/bucket goal, entry notes, or a question, recording its source identity. Original records/history are retained. No fabricated dates or taxonomy classification are assigned automatically to old tasks.

Needs your input stores owner-input versus investigable questions, proposed/actual answers, validation states, evidence/uncertainty and exact entry/goal dependency links. Linked goal ancestors affect descendant entries. Pending validation alone does not block unrelated work. Declining a question does not establish its missing fact or release a blocking dependency; explicitly revise the plan/blocking scope when appropriate.

Next eligible work is computed in saved day order. Independent planned/doing entries come first. Only with none remaining may a reversible internal entry use exclusively investigable, proposed, nonempty answers. Owner unknowns are never guessed. This is an eligibility recommendation, not a clock-based dispatcher or proof that all conceivable useful work has been exhausted.

Review and update next period records actual review coverage and rationale, creates one dated continuation linked to its source/parent goal, and preserves previous intentions. Review coverage may differ from calendar weeks. The owner supplies the revised scope (remaining worthwhile work plus new work, minus completed/superseded/dropped work); the app does not blindly duplicate the whole day or infer completion.

## Boundaries

The existing AI worker still executes its legacy queue and records. This release does not automatically execute plan entries, ingest planning context into calls, produce investigable answers, checkpoint at locks, perform autonomous period reflection, or apply AI plan edits. Those require the explicit R2/R3 execution integration in architecture 4.0. Older legacy worker records remain accessible and can be incorporated; changing labels does not migrate the worker contract. No legal conclusions, file tools or communication capabilities are added.

Tests: PostgreSQL canonical naming and preservation, normalized receipt replay, dependency reference validation, migration rerun; scoped ancestor blockers, independent-first selection, provisional fallback, no owner guessing, period continuation deduplication; desktop/phone-width tabs, taxonomy picker, goals/reflections autosave, rich quotes, adjacent duplication and Calendar.
