# R1 initial manual planning workspace, v0.9.0

## Install

Run backend/012_companion_planning.sql in the existing Supabase SQL Editor as postgres, after 011. This adds planning tables and one owner-scoped RPC. It does not change or erase existing companions, personal sync, AI jobs or provider secrets. Reload Personal OS and open Companions → Day & goals. Until SQL is installed, the new view shows setup instructions; Overview and all existing tools remain available.

## Available in this increment

Day and rolling seven-day views; start, derived end and duration; multiple expandable activity forms; manual ordering; explicit planned-start lock flag; quick notes and a separate long-writing area; links to existing tasks/matters and independent goals; Compass through daily goals with parent validation; dated reflections; the four exact fixed roots and editable child categories; daily meaningful-completion coverage. Server rejects unclassified activities and completion without a result description.

Typing retains an account/companion-specific local draft. Save plan to cloud persists the entire plan using revision checks and immutable retry identities. Reload cloud plan explicitly discards a local draft after confirmation. Download planning draft preserves it for manual reconciliation. Account change clears the visible companion panel; local drafts are keyed to the prior account and backend. Browser storage clearance still removes drafts. Cloud plan versions are retained separately; personal workspace backups do not include these server planning records.

## Boundaries and remaining R1 work

This is the initial R1 foundation, not the full architecture acceptance gate. Writing is plain text, not yet the rich weekly-review editor. Goal copying with provenance, personal-taxonomy mapping, an integrated history viewer, richer conflict reconciliation and polished reuse of the personal entry layout remain. The lock flag records intent; this increment does not enforce overlap resolution or perform automatic schedule movement. Manual completion is the owner's record, not evidence that an AI run executed. Existing AI sessions remain in Work routine/Work history and do not consume the new planning records yet. Artifacts, autonomous planning, checkpoint preemption and email/phone delivery are not added here.

## Checks

Local PostgreSQL tests cover ownership, direct-access denial, revisions, request replay, history, classified entries, completion evidence and additive rerun. Browser tests cover desktop/phone-width editing, view-switch draft retention and cloud reload using a simulated transport. Hosted database installation and real cross-device acceptance require the owner's SQL installation.
