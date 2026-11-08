# Draft tomorrow's companion plan

Personal OS 0.9.7 adds an owner-reviewed draft step.

1. Run `backend/016_companion_tomorrow_drafts.sql` in the existing Supabase
   project's SQL Editor after 015. It creates no tables and leaves RLS in place.
2. Replace and deploy the existing Supabase Edge Function
   `companion-worker` with the complete
   `supabase/functions/companion-worker/dashboard.ts`. Keep its secrets,
   authentication settings and cron job.
3. After the next worker check-in, open Legal companion → Today and click
   **Draft tomorrow’s plan**. The companion's selected AI provider and budgets
   apply. At least one active goal and a saved plan are required.
4. Edit the reflection or the proposed entries. Uncheck items to leave them out.
   **Approve selected items** adds only the selected entries and reflection.
   If you leave the page, use **Review latest draft** to reopen the proposal.

Tomorrow is calculated in the companion's configured timezone. The worker
reads today's saved activities and results, existing entries for tomorrow,
active goals, questions, categories and up to five recent reflections. The
model must leave blocked carryovers unscheduled and can suggest a category
only as text for review. It cannot write to the calendar or change categories.
Approval checks for overlaps, blocked work, stale revisions and duplicates.
An AI reflection is stored only if included in the approved draft.

A draft can be saved in Execution history even if the plan changes, but stale
drafts cannot be applied. A fresh draft is needed in that case. Scheduled
generation, research and category creation remain separate features.
