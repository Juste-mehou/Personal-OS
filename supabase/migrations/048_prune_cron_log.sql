-- 048: keep the scheduler's run log to the last 7 days.
-- pg_cron writes one row to cron.job_run_details for every run of every job and never removes
-- them. The companion worker's dispatcher (007) runs every minute, so the log grew by about
-- 10,000 rows (4.6 MB) a week, 27 MB by December 4, 2026, read by nobody past the last few days.
-- This schedules a daily job that deletes runs older than 7 days, and trims the log once now.
-- Safe to rerun. Does nothing where pg_cron is not installed.
-- Check: select jobname, schedule from cron.job;  (personal-os-prune-cron-log, 17 4 * * *)
-- To stop it: select cron.unschedule('personal-os-prune-cron-log');
do $$ begin
 if to_regnamespace('cron') is null then raise notice '048: pg_cron is not installed; nothing scheduled'; return; end if;
 if exists(select 1 from cron.job where jobname='personal-os-prune-cron-log') then perform cron.unschedule('personal-os-prune-cron-log'); end if;
 perform cron.schedule('personal-os-prune-cron-log','17 4 * * *',
  $job$delete from cron.job_run_details where coalesce(end_time,start_time) < now() - interval '7 days'$job$);
 if to_regclass('cron.job_run_details') is not null then
  delete from cron.job_run_details where coalesce(end_time,start_time) < now() - interval '7 days';
 end if;
end $$;
