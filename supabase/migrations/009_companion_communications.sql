-- Stage C. Apply after 008. Installing does not enable channels or delivery.
begin;
create table if not exists pos_companion.notice_settings(
 owner_id uuid not null,companion_id uuid not null,revision integer not null default 1,
 email_enabled boolean not null default false,push_enabled boolean not null default false,
 quiet_enabled boolean not null default true,quiet_start time not null default '21:00',quiet_end time not null default '08:00',timezone text not null default 'America/New_York',
 primary key(owner_id,companion_id),foreign key(owner_id,companion_id) references pos_companion.companions(owner_id,id)
);
create table if not exists pos_companion.push_devices(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,endpoint text not null unique,subscription jsonb not null,label text not null,
 active boolean not null default true,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),error text
);
create index if not exists companion_devices_owner on pos_companion.push_devices(owner_id);
create table if not exists pos_companion.notice_health(
 id integer primary key check(id=1),last_seen timestamptz not null,email_ready boolean not null,push_ready boolean not null,vapid_public text,error text
);
create table if not exists pos_companion.notices(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,companion_id uuid not null,run_id uuid,
 event_key text not null,kind text not null check(kind in ('briefing','attention','test')),
 channel text not null check(channel in ('email','push')),device_id uuid references pos_companion.push_devices(id),
 destination_key text not null,recipient text,
 state text not null default 'queued' check(state in ('queued','sending','accepted','unknown','failed','expired','cancelled')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),available_at timestamptz not null default now(),
 attempts integer not null default 0,first_attempt timestamptz,lease uuid,lease_until timestamptz,provider_id text,error text,ack_at timestamptz,
 unique(owner_id,companion_id,event_key,channel,destination_key),foreign key(owner_id,companion_id) references pos_companion.companions(owner_id,id)
);
create index if not exists companion_notice_queue on pos_companion.notices(available_at,created_at) where state in ('queued','sending');
alter table pos_companion.notice_settings enable row level security;
alter table pos_companion.push_devices enable row level security;
alter table pos_companion.notice_health enable row level security;
alter table pos_companion.notices enable row level security;
revoke all on pos_companion.notice_settings,pos_companion.push_devices,pos_companion.notice_health,pos_companion.notices from public,anon,authenticated;

create or replace function pos_companion.push_endpoint_ok(endpoint text) returns boolean language sql immutable set search_path='' as $$
 select length(endpoint) between 20 and 4096 and endpoint ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com)/[A-Za-z0-9_/?=&%+~.:-]+$'
$$;
create or replace function pos_companion.notice_after(s pos_companion.notice_settings,t timestamptz) returns timestamptz language plpgsql stable set search_path='' as $$
declare local_t timestamp:=t at time zone s.timezone;tm time:=local_t::time;d date:=local_t::date;
begin
 if not s.quiet_enabled then return t;end if;
 if s.quiet_start<s.quiet_end then
  if tm>=s.quiet_start and tm<s.quiet_end then return (d+s.quiet_end) at time zone s.timezone;end if;
 else
  if tm>=s.quiet_start then return (d+1+s.quiet_end) at time zone s.timezone;
  elsif tm<s.quiet_end then return (d+s.quiet_end) at time zone s.timezone;end if;
 end if;return t;
end $$;
create or replace function pos_companion.enqueue_notice(u uuid,cid uuid,rid uuid,ek text,k text) returns void language plpgsql set search_path='' as $$
declare s pos_companion.notice_settings;
begin
 select * into s from pos_companion.notice_settings where owner_id=u and companion_id=cid;if not found then return;end if;
 if s.email_enabled then insert into pos_companion.notices(owner_id,companion_id,run_id,event_key,kind,channel,destination_key,available_at) values(u,cid,rid,ek,k,'email','owner',pos_companion.notice_after(s,now())) on conflict do nothing;end if;
 if s.push_enabled then insert into pos_companion.notices(owner_id,companion_id,run_id,event_key,kind,channel,device_id,destination_key,available_at) select u,cid,rid,ek,k,'push',d.id,d.id::text,pos_companion.notice_after(s,now()) from pos_companion.push_devices d where d.owner_id=u and d.active on conflict do nothing;end if;
end $$;
create or replace function pos_companion.run_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state is distinct from old.state and new.state in ('completed','waiting_for_owner','partial','failed') then
  perform pos_companion.enqueue_notice(new.owner_id,new.companion_id,new.id,'run:'||new.id::text,case when new.state='completed' then 'briefing' else 'attention' end);
 end if;return new;
end $$;
drop trigger if exists companion_run_notice on pos_companion.runs;
create trigger companion_run_notice after update of state on pos_companion.runs for each row execute function pos_companion.run_notice();

create or replace function public.pos_companion_notify_v1(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid();cid uuid:=(p_request->>'companionId')::uuid;a text:=p_request->>'action';s pos_companion.notice_settings;h pos_companion.notice_health;p jsonb;x text;req uuid;receipt pos_companion.receipts;result jsonb;d pos_companion.push_devices;rid uuid;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled';end if;
 if p_request->>'protocolVersion' is distinct from '1' or octet_length(p_request::text)>12000 then raise exception 'Unsupported notification request';end if;
 if not exists(select 1 from pos_companion.companions where owner_id=u and id=cid) then raise exception 'Companion not found or unavailable';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,1705));
 select * into s from pos_companion.notice_settings where owner_id=u and companion_id=cid;
 select * into h from pos_companion.notice_health where id=1;
 if a='notify_status' then
  return jsonb_build_object('settings',case when s.owner_id is null then null else to_jsonb(s) end,'worker',case when h.id is null then null else to_jsonb(h) end,
   'devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'active',active,'updated_at',updated_at,'error',error) order by updated_at desc) from pos_companion.push_devices where owner_id=u),'[]'::jsonb),
   'notices',coalesce((select jsonb_agg(to_jsonb(n)-'recipient'-'lease'-'lease_until'-'owner_id'-'destination_key' order by n.created_at desc,n.id) from (select * from pos_companion.notices where owner_id=u and companion_id=cid order by created_at desc,id limit 40) n),'[]'::jsonb));
 end if;
 if a='notify_item' then
  rid:=(p_request->>'runId')::uuid;
  select jsonb_build_object('run',jsonb_build_object('id',r.id,'state',r.state,'created_at',r.created_at,'checkpoint',r.checkpoint,'error',r.error)) into result from pos_companion.runs r where r.owner_id=u and r.companion_id=cid and r.id=rid;
  if result is null then raise exception 'Briefing not found for this account';end if;
  update pos_companion.notices set ack_at=coalesce(ack_at,now()) where owner_id=u and companion_id=cid and run_id=rid;return result;
 end if;
 if a not in ('notify_settings','notify_subscribe','notify_revoke','notify_test') or a is null then raise exception 'Unsupported notification action';end if;
 req:=(p_request->>'requestId')::uuid;if req is null then raise exception 'Request identity is required';end if;
 select * into receipt from pos_companion.receipts where owner_id=u and request_id=req;
 if found then if receipt.request_body<>p_request then raise exception 'Request identity reused';end if;return receipt.result;end if;
 if a='notify_settings' then
  if (p_request->>'expectedRevision')::int is distinct from coalesce(s.revision,0) then return jsonb_build_object('conflict',true,'current',to_jsonb(s));end if;
  p:=p_request->'settings';if jsonb_typeof(p) is distinct from 'object' then raise exception 'Settings are required';end if;
  for x in select jsonb_object_keys(p) loop if x not in ('email','push','quiet','start','end','timezone') then raise exception 'Unknown notification setting';end if;end loop;
  if jsonb_typeof(p->'email') is distinct from 'boolean' or jsonb_typeof(p->'push') is distinct from 'boolean' or jsonb_typeof(p->'quiet') is distinct from 'boolean' then raise exception 'Invalid channel switches';end if;
  if coalesce(p->>'start','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p->>'end','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or not exists(select 1 from pg_catalog.pg_timezone_names where name=p->>'timezone') or p->>'start'=p->>'end' then raise exception 'Choose valid, different quiet times and a timezone';end if;
  insert into pos_companion.notice_settings values(u,cid,coalesce(s.revision,0)+1,(p->>'email')::boolean,(p->>'push')::boolean,(p->>'quiet')::boolean,(p->>'start')::time,(p->>'end')::time,p->>'timezone') on conflict(owner_id,companion_id) do update set revision=excluded.revision,email_enabled=excluded.email_enabled,push_enabled=excluded.push_enabled,quiet_enabled=excluded.quiet_enabled,quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,timezone=excluded.timezone;
  update pos_companion.notices set state='cancelled',error='Channel disabled by owner',updated_at=now() where owner_id=u and companion_id=cid and state='queued' and ((channel='email' and not (p->>'email')::boolean) or (channel='push' and not (p->>'push')::boolean));
 elsif a='notify_subscribe' then
  p:=p_request->'subscription';
  if jsonb_typeof(p) is distinct from 'object' or not coalesce(pos_companion.push_endpoint_ok(p->>'endpoint'),false) or coalesce(p#>>'{keys,p256dh}','')!~'^[A-Za-z0-9_-]{87}=$|^[A-Za-z0-9_-]{87}$' or coalesce(p#>>'{keys,auth}','')!~'^[A-Za-z0-9_-]{22}(==)?$' or coalesce(length(btrim(p_request->>'label')),0) not between 1 and 80 then raise exception 'Invalid device subscription or label';end if;
  select * into d from pos_companion.push_devices where endpoint=p->>'endpoint';
  if found and d.owner_id<>u then raise exception 'This browser subscription belongs to another account. Unsubscribe it first.';end if;
  if not found and (select count(*) from pos_companion.push_devices where owner_id=u)>=20 then raise exception 'Device limit reached';end if;
  insert into pos_companion.push_devices(owner_id,endpoint,subscription,label) values(u,p->>'endpoint',jsonb_build_object('endpoint',p->>'endpoint','keys',p->'keys'),btrim(p_request->>'label')) on conflict(endpoint) do update set subscription=excluded.subscription,label=excluded.label,active=true,error=null,updated_at=now();
 elsif a='notify_revoke' then
  update pos_companion.push_devices set active=false,error='Removed by owner',updated_at=now() where owner_id=u and id=(p_request->>'deviceId')::uuid;
  update pos_companion.notices set state='cancelled',error='Device removed',updated_at=now() where owner_id=u and device_id=(p_request->>'deviceId')::uuid and state='queued';
 elsif a='notify_test' then
  if not coalesce(s.email_enabled,false) and not coalesce(s.push_enabled,false) then raise exception 'Enable at least one channel first';end if;
  if h.last_seen is null or h.last_seen<now()-interval '10 minutes' then raise exception 'Notification worker is not connected';end if;
  if s.email_enabled and not h.email_ready or s.push_enabled and not h.push_ready then raise exception 'An enabled channel is not configured on the server';end if;
  if s.push_enabled and not exists(select 1 from pos_companion.push_devices where owner_id=u and active) then raise exception 'Connect a push device first';end if;
  if exists(select 1 from pos_companion.notices where owner_id=u and kind='test' and created_at>now()-interval '1 minute') then raise exception 'Wait a minute before another test';end if;
  perform pos_companion.enqueue_notice(u,cid,null,'test:'||req::text,'test');
 end if;
 result:=jsonb_build_object('saved',true);insert into pos_companion.receipts(owner_id,request_id,request_body,result) values(u,req,p_request,result);return result;
end $$;

create or replace function public.pos_companion_notify_worker_v1(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare a text:=p_request->>'action';n pos_companion.notices;s pos_companion.notice_settings;h pos_companion.notice_health;d pos_companion.push_devices;after_t timestamptz;rid uuid:=(p_request->>'id')::uuid;token uuid:=(p_request->>'lease')::uuid;outcome text;
begin
 if a='dispatch' then
  insert into pos_companion.notice_health values(1,now(),coalesce((p_request->>'emailReady')::boolean,false),coalesce((p_request->>'pushReady')::boolean,false),p_request->>'vapidPublic',p_request->>'error') on conflict(id) do update set last_seen=excluded.last_seen,email_ready=excluded.email_ready,push_ready=excluded.push_ready,vapid_public=excluded.vapid_public,error=excluded.error;
  -- Email retries share one provider idempotency key and stop well before its 24h window.
  update pos_companion.notices set state=case when channel='email' and first_attempt>now()-interval '20 hours' and attempts<5 then 'queued' else 'unknown' end,available_at=now()+interval '1 minute',error='Delivery response lost; acceptance is uncertain',lease=null,lease_until=null,updated_at=now() where state='sending' and lease_until<now();
  update pos_companion.notices set state='unknown',error='Retry window elapsed; check provider history before any manual resend',updated_at=now() where state='queued' and first_attempt<now()-interval '20 hours';
  return jsonb_build_object('ready',true);
 elsif a='claim' then
  select * into h from pos_companion.notice_health where id=1;
  -- Lock only outbox rows; external network work never holds a transaction open.
  for n in select * from pos_companion.notices where state='queued' and available_at<=now() and ((channel='email' and coalesce(h.email_ready,false)) or (channel='push' and coalesce(h.push_ready,false))) order by created_at,id for update skip locked limit 40 loop
   select * into s from pos_companion.notice_settings where owner_id=n.owner_id and companion_id=n.companion_id;
   select * into d from pos_companion.push_devices where id=n.device_id;
   if not exists(select 1 from pos_private.owner_access where user_id=n.owner_id) or (n.channel='email' and not coalesce(s.email_enabled,false)) or (n.channel='push' and (not coalesce(s.push_enabled,false) or not coalesce(d.active,false))) then
    update pos_companion.notices set state='cancelled',error='Channel, device or workspace access revoked',updated_at=now() where id=n.id;continue;
   end if;
   after_t:=pos_companion.notice_after(s,now());
   if after_t>now() then update pos_companion.notices set available_at=after_t where id=n.id;continue;end if;
   if (n.channel='email' and not coalesce(h.email_ready,false)) or (n.channel='push' and not coalesce(h.push_ready,false)) then continue;end if;
   update pos_companion.notices set state='sending',lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=attempts+1,first_attempt=coalesce(first_attempt,now()),updated_at=now() where id=n.id returning * into n;
   return jsonb_build_object('job',jsonb_build_object('id',n.id,'lease',n.lease,'ownerId',n.owner_id,'companionId',n.companion_id,'runId',n.run_id,'kind',n.kind,'channel',n.channel,'recipient',n.recipient,'subscription',case when n.channel='push' then d.subscription else null end));
  end loop;return jsonb_build_object('job',null);
 elsif a in ('prepare','settle') then
  select * into n from pos_companion.notices where id=rid for update;
  if not found or n.state<>'sending' or n.lease is distinct from token or n.lease_until<now() then raise exception 'Notification lease expired or unavailable';end if;
  select * into s from pos_companion.notice_settings where owner_id=n.owner_id and companion_id=n.companion_id;
  if a='prepare' then
   select * into d from pos_companion.push_devices where id=n.device_id;
   if not exists(select 1 from pos_private.owner_access where user_id=n.owner_id) or (n.channel='email' and not coalesce(s.email_enabled,false)) or (n.channel='push' and (not coalesce(s.push_enabled,false) or not coalesce(d.active,false))) then
    update pos_companion.notices set state='cancelled',error='Revoked before delivery',lease=null,lease_until=null where id=n.id;return jsonb_build_object('send',false);
   end if;
   after_t:=pos_companion.notice_after(s,now());if after_t>now() then update pos_companion.notices set state='queued',available_at=after_t,lease=null,lease_until=null where id=n.id;return jsonb_build_object('send',false);end if;
   if n.channel='email' then
    if coalesce(p_request->>'email','')!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(p_request->>'email')>254 then raise exception 'Verified account email required';end if;
    if n.recipient is not null and n.recipient<>p_request->>'email' then update pos_companion.notices set state='failed',error='Account email changed; original notification not resent' where id=n.id;return jsonb_build_object('send',false);end if;
    update pos_companion.notices set recipient=p_request->>'email' where id=n.id;
   end if;return jsonb_build_object('send',true);
  end if;
  outcome:=p_request->>'outcome';if outcome not in ('accepted','retry','unknown','failed','expired') or outcome is null then raise exception 'Invalid notification outcome';end if;
  if outcome='retry' and (n.attempts>=5 or n.first_attempt<now()-interval '20 hours') then outcome:=case when n.channel='email' then 'unknown' else 'failed' end;end if;
  update pos_companion.notices set state=case when outcome='retry' then 'queued' else outcome end,available_at=now()+make_interval(secs=>least(3600,60*power(2,n.attempts)::int)),provider_id=left(p_request->>'providerId',200),error=left(p_request->>'error',300),lease=null,lease_until=null,updated_at=now() where id=n.id;
  if outcome='expired' and n.channel='push' then update pos_companion.push_devices set active=false,error='Push subscription expired; reconnect this device',updated_at=now() where id=n.device_id;end if;
  return jsonb_build_object('saved',true);
 end if;raise exception 'Unsupported notification worker action';
end $$;
revoke all on function pos_companion.push_endpoint_ok(text),pos_companion.notice_after(pos_companion.notice_settings,timestamptz),pos_companion.enqueue_notice(uuid,uuid,uuid,text,text),pos_companion.run_notice() from public,anon,authenticated;
revoke all on function public.pos_companion_notify_v1(jsonb),public.pos_companion_notify_worker_v1(jsonb) from public,anon,authenticated;
grant execute on function public.pos_companion_notify_v1(jsonb) to authenticated;
grant execute on function public.pos_companion_notify_worker_v1(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
