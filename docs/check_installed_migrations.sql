-- Personal OS: which companion migrations are installed in this Supabase project?
-- Read-only. Paste the whole file into Supabase > SQL Editor and click Run.
-- Each row says whether a change introduced by that migration is present.
-- Migrations 001 to 011 and 013 have no reliable single marker and are not listed.
-- 048 is a scheduled job, not listed here: it is installed when cron.job has personal-os-prune-cron-log.
-- A row is false until that migration is applied (025 came with v0.9.22, 026 with v0.9.25, 027 with v0.9.29, 028 with v0.9.30, 029 with v0.9.50).
with fn as (
  select p.proname,
         case when p.prokind = 'f' then pg_get_functiondef(p.oid) else '' end as def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'pos_companion', 'pos_private')
),
col as (
  select table_name, column_name
  from information_schema.columns
  where table_schema = 'pos_companion'
)
select m.migration, m.installed
from (values
  ('012 companion planning',       exists(select 1 from fn where proname = 'pos_companion_plan_v1')),
  ('014 life model',               exists(select 1 from col where table_name = 'planning_versions' and column_name = 'request_document')),
  ('015 activity runs',            exists(select 1 from fn where proname = 'pos_companion_work_v1')),
  ('016 tomorrow drafts',          exists(select 1 from col where table_name = 'runs' and column_name = 'draft_day')),
  ('017 automatic activities',     exists(select 1 from fn where def like '%''automatic''%')),
  ('018 daily review',             exists(select 1 from col where table_name = 'work_settings' and column_name = 'daily_review_time')),
  ('019 day start',                exists(select 1 from col where table_name = 'work_settings' and column_name = 'day_start')),
  ('020 weekly review',            exists(select 1 from col where table_name = 'runs' and column_name = 'week_start')),
  ('021 work products',            exists(select 1 from fn where def like '%''products''%')),
  ('022 version proposals',        exists(select 1 from fn where def like '%plan_product_proposals%')),
  ('023 files',                    exists(select 1 from fn where proname = 'pos_companion_files_v1')),
  ('024 file context',             exists(select 1 from fn where proname = 'validate_file_context')),
  ('025 spirit state',             exists(select 1 from fn where def like '%spiritState%')),
  ('026 spirit rules',             exists(select 1 from fn where def like '%decisions%rule:%')),
  ('027 spirit journal',           exists(select 1 from fn where def like '%spiritJournal%')),
  ('028 calendar feed owner',      exists(select 1 from fn where proname = 'pos_calendar_owner')),
  ('029 any entry runs on its own', exists(select 1 from fn where proname = 'automatic_window' and def not like '%sourcePlanningRunId''%' and (def like '%029%' or def like '%030%'))),
  ('030 companions work through a list', exists(select 1 from fn where proname = 'automatic_window' and def like '%030%')),
  ('031 tasks are tried once per attempt', exists(select 1 from fn where proname = 'attempted')),
  ('037 edits do not stop work',   exists(select 1 from fn where proname = 'pos_companion_worker_v1' and def like '%secondPassOf%')),
  ('038 companion drive',         exists(select 1 from fn where proname = 'apply_next') and exists(select 1 from fn where proname = 'pos_companion_worker_v1' and def like '%drive-next:%')),
  ('039 model levels and caps',   exists(select 1 from fn where proname = 'tier_allows') and exists(select 1 from fn where proname = 'pos_companion_worker_v1' and def like '%tier_profile%')),
  ('040 fewer paid searches',     exists(select 1 from fn where proname = 'add_due_checks' and def like '%pagesCover%')),
  ('041 buckets',                 exists(select 1 from fn where proname = 'bucket_deficits') and exists(select 1 from fn where proname = 'pos_companion_worker_v1' and def like '%bucket_deficits%')),
  ('042 answer improvements',     exists(select 1 from fn where proname = 'answer_input') and exists(select 1 from fn where proname = 'pos_companion_work_v1' and def like '%work_refine%')),
  ('043 stuck reasons, queued answers', exists(select 1 from fn where proname = 'profile_need') and exists(select 1 from fn where proname = 'pos_companion_worker_v1' and def like '%:refused:%')),
  ('044 companion cards',         exists(select 1 from fn where proname = 'colleague_cards') and exists(select 1 from fn where proname = 'drive_input' and def like '%colleague_cards%') and exists(select 1 from fn where proname = 'apply_next' and def like '%''card''%')),
  ('045 Spirit to-dos sync',      exists(select 1 from fn where proname = 'validate_row' and def like '%todos-meta%')),
  ('046 Anki sync',               exists(select 1 from fn where proname = 'validate_row' and def like '%anki-v1%')),
  ('047 follow workspace',        exists(select 1 from information_schema.columns where table_schema = 'pos_private' and table_name = 'workspaces' and column_name = 'last_change_at')),
  ('049 voice clips',             exists(select 1 from storage.buckets where id = 'pos-voice-clips') and exists(select 1 from fn where proname = 'voice_clip_access')),
  ('050 cards accounts',          exists(select 1 from fn where proname = 'voice_clip_room') and exists(select 1 from fn where proname = 'pos_sync_v1' and def like '%cards_only%')),
  ('051 cards sign-up',           exists(select 1 from fn where proname = 'pos_cards_account_v1')),
  ('052 cloud voice',             exists(select 1 from fn where proname = 'pos_voice_work_v1') and exists(select 1 from fn where proname = 'voice_clip_maker_room')),
  ('053 card images',            exists(select 1 from storage.buckets where id = 'pos-anki-media') and exists(select 1 from fn where proname = 'anki_media_access')),
  ('054 backup workspaces',      exists(select 1 from fn where proname = 'pos_sync_v1' and def like '%archived_at%')),
  ('055 deck sharing',            exists(select 1 from fn where proname = 'pos_deck_share_v1') and exists(select 1 from fn where proname = 'pos_voice_work_v1' and def like '%shared_voice_records%'))
) as m(migration, installed)
order by m.migration;
