-- Run ONLY after 006, deployment, secrets and a successful authorized test tick.
-- Enable pg_cron and pg_net in the dashboard first. Set both Vault values in UI:
-- pos_companion_worker_url = https://YOUR_PROJECT.supabase.co/functions/v1/companion-worker
-- pos_companion_worker_token = the same random 32+ character token as Edge secrets.
-- No service-role or model key is placed in this cron SQL.
begin;
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='pos_companion_worker_url' and decrypted_secret like 'https://%.supabase.co/functions/v1/companion-worker') or not exists(select 1 from vault.decrypted_secrets where name='pos_companion_worker_token' and length(decrypted_secret)>=32) then raise exception 'Configure the two companion Vault secrets first';end if;
end $$;
select cron.schedule('personal-os-companion-worker','* * * * *',$job$
 select net.http_post(
  url:=(select decrypted_secret from vault.decrypted_secrets where name='pos_companion_worker_url'),
  headers:=jsonb_build_object('Content-Type','application/json','x-companion-worker-token',(select decrypted_secret from vault.decrypted_secrets where name='pos_companion_worker_token')),
  body:='{}'::jsonb,timeout_milliseconds:=90000);
$job$);
commit;
-- To stop the server dispatcher: select cron.unschedule('personal-os-companion-worker');
