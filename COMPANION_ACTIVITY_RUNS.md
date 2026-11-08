# Run AI on a companion activity

Personal OS 0.9.6 supports explicit runs on saved day-plan entries.

1. In the existing Supabase project's SQL Editor, run the complete
   `backend/015_companion_activity_runs.sql` after 014. It alters the
   existing runs table, creates no tables and leaves RLS in place.
2. In Supabase Edge Functions, replace and deploy the existing
   `companion-worker` with the complete
   `supabase/functions/companion-worker/dashboard.ts`. Keep its existing
   secrets, authentication settings, and cron job. The worker advertises
   activity-run support on its next tick.
3. Refresh Personal OS. In Legal companion → Today, open the evidence
   organization entry and select **Run AI on this entry**. AI work must
   be enabled under Work routine. The run uses the companion's selected
   provider and spending limits. An open blocking question prevents a run.

The worker reads the saved entry, goal chain, scoped questions, up to five
relevant reflections, and up to four earlier same-category, same-goal
entries. Optional history and reflections may be omitted to fit the size
limit. Linked files are references; the worker cannot read their contents
or browse. It appends the briefing to **Completed work / result** without
changing the entry's status or schedule. If the plan changed during the
run, look in **Execution history** for the retained result.

This is a manual entry-run path. Existing scheduled work retains legacy
behavior. Taxonomy proposals, scheduled day-plan execution and external
research are not enabled by this release.
