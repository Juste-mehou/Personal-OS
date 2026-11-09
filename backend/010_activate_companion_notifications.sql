-- Run after 009, deploying companion-notify, setting secrets and a successful test tick.
-- Enable pg_cron + pg_net first. Set in Vault using the Dashboard:
-- pos_companion_notify_url = https://YOUR_PROJECT.supabase.co/functions/v1/companion-notify
-- pos_companion_notify_token = same random 32+ character COMPANION_NOTIFY_TOKEN secret
begin;
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='pos_companion_notify_url' and decrypted_secret like 'https://%.supabase.co/functions/v1/companion-notify') or not exists(select 1 from vault.decrypted_secrets where name='pos_companion_notify_token' and length(decrypted_secret)>=32) then raise exception 'Configure the two notification Vault secrets first';end if;
end $$;
select cron.schedule('personal-os-companion-notify','* * * * *',$job$
 select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='pos_companion_notify_url'),headers:=jsonb_build_object('Content-Type','application/json','x-companion-notify-token',(select decrypted_secret from vault.decrypted_secrets where name='pos_companion_notify_token')),body:='{}'::jsonb,timeout_milliseconds:=90000);
$job$);
commit;
-- Stop delivery dispatcher: select cron.unschedule('personal-os-companion-notify');
