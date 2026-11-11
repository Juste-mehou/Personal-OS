# Companion repair status, 11 November 2026

Production app: https://os.jmsquared.work (Cloudflare Pages). GitHub is the source of truth; Netlify is no longer the deployment target.

## Implemented in v0.9.61

- Generated documents save as draft work-product versions, validated against their retained execution record. Full retained text is preserved; existing immutable versions cannot be edited. Changing the current version clears stale readiness.
- Seven previously rejected documents were recovered in production, with exact text and original run/activity provenance. One draft refers to a removed entry; the entry was not recreated.
- Same-goal context includes completed activity history even when queue times or categories change, recorded answers, and deduplicated owner-approved file excerpts. Earlier blockers remain contextual unless linked to the current entry or goal.
- History excerpts and sources have explicit bounds and available-count metadata. Optional reflections and oldest history are trimmed incrementally before reaching the request-size ceiling; source excerpts and recorded answers remain intact.
- Old drafting results and earlier attempts cannot complete a newly approved/retried task. Follow-ups retain the originating work-product reference instead of relying on matching titles.
- Worker queue-3 reports numerical usage limits safely, distinguishes request timeouts, and allows up to 75 seconds for cloud model calls. Spending ceilings and the no-automatic-paid-retry rule remain enforced.
- Staging and production have migrations through 036. The notification-device foreign key is indexed.

## Worker queue-4 (deployed 11 November, 19:26 UTC)

The new diagnostics showed the real cause of INVALID_OR_EXCESS_USAGE on research tasks: asked for at most 3 web searches, the model made 4 (OpenAI treats `max_tool_calls` as a target), and the worker threw the finished, already-billed reply away. Queue-4 still asks for the chosen number, reserves money for two more searches, charges only the searches made, and refuses a reply only past that ceiling. The reservation for a 3-search run rises from 5 to 8 cents.

Verified end to end in production: both Legal EB-2 NIW research tasks were reset to fresh attempts and completed on queue-4 (4 searches each, 61 to 83 sources read, 5 cents each), with real research results written to the plan.

## v0.9.62 and migration 037 (11 November, applied to production)

- Editing a companion's list no longer stops its work. The server checks only the task being run: edits to other tasks, reorders and added tasks are kept and the result is still written. If the running task itself is changed, its result is written and a second pass (with the task as it is now) takes its place first in the list. Before, any save of the plan cancelled the next run or kept the running one's result off its task (5 times on 11 November).
- When a device saves over a plan that changed in the cloud (a result written, a second pass added), the owner's edits are merged into the newer plan instead of blocking the save.
- Answering a question (or replying to a run waiting on you) adds a "continue with your answer" task first in the companion's list, after the task that asked, unless that task is still in the list (it then runs with the answer). Undo removes it if it has not run.
- A run that ended waiting on the owner no longer blocks Try again on that task.
- Seen results and declined drafted plans are kept in the companion's plan (a new "seen" collection), so they are gone from Spirit on every device. Drafted plans for tomorrow or the week can be declined.
- Each companion shows a Documents section: everything it wrote, newest first, with the task it was for, and every version readable.

## Remaining checks and owner setup

1. Reload the app after v0.9.61 is deployed. An open v0.9.60 tab was observed restoring an old drafting summary into an approved research task.
2. Configure notification delivery. The companion-notify function is deployed with token authentication, but delivery still requires server secrets, verified email sending, the notification schedule, owner channel preferences, and phone subscription. No delivery test has been sent.
3. Enable leaked-password protection if supported by the project's Auth plan; the connector does not expose that setting.

## Validation

Local checks cover migration application, provenance, immutable history, exact document recovery, taxonomy preservation, context isolation, recorded answers, retry behavior, worker web-search contracts, backup validation, and deterministic release bytes. The workspace cannot launch Chromium; the complete browser suite runs in GitHub Actions before merge.

All original taxonomy names and owner records are retained. Context excerpts are bounded views of saved records, not replacements for the full notes or source files. No legal conclusion or filing readiness is inferred from a generated draft.
