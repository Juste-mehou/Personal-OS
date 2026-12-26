-- 052: a computer in the cloud makes the speech (docs/CLOUD_VOICE.md).
-- One more list, pos_private.voice_makers: a login that belongs to nobody's cards, used by the job alone. It may
--   read the Anki records of the accounts let in (owner_access, cards_access), nothing else of theirs;
--   list and add voice clips in those accounts' folders, within a cards account's cap; never change or delete one.
-- The other accounts gain one thing: they say which voice, speed and words they use, and read when the job last
-- looked (so a laptop does not make the same speech). Empty until the owner adds the login: until then nothing
-- changes for anyone. Apply after 051, as postgres in the SQL Editor. Safe to run more than once.
begin;
create table if not exists pos_private.voice_makers(user_id uuid primary key,added_at timestamptz not null default now());
create table if not exists pos_private.voice_work(
 user_id uuid primary key,
 prefs jsonb not null default '{}'::jsonb,
 stamp bigint,                 -- the newest Anki record when everything was last found made
 prefs_done jsonb,             -- and the choices it was made for
 looked_at timestamptz,        -- the job was here
 done_at timestamptz,          -- and left nothing missing
 stopped text);                -- why it left something ('full': no room)
alter table pos_private.voice_makers owner to pos_sync_owner;
alter table pos_private.voice_work owner to pos_sync_owner;
alter table pos_private.voice_makers enable row level security;
alter table pos_private.voice_work enable row level security;
revoke all on pos_private.voice_makers,pos_private.voice_work from public,anon,authenticated;

-- An account whose cards may have speech made.
create or replace function pos_private.voice_account(u uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from pos_private.owner_access where user_id=u) or exists(select 1 from pos_private.cards_access where user_id=u)
$$;
revoke all on function pos_private.voice_account(uuid) from public,anon,authenticated;
-- Is the caller the job, and the object a piece in such an account's folder?
create or replace function pos_private.voice_clip_maker(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select case when object_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{28}\.clip$'
  and exists(select 1 from pos_private.voice_makers m where m.user_id=(select auth.uid()))
  then pos_private.voice_account(split_part(object_name,'/',1)::uuid) else false end
$$;
revoke all on function pos_private.voice_clip_maker(text) from public;
grant execute on function pos_private.voice_clip_maker(text) to authenticated,anon;
create or replace function pos_private.voice_clip_maker_room(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select case when not pos_private.voice_clip_maker(object_name) then false
  when exists(select 1 from pos_private.owner_access where user_id=split_part(object_name,'/',1)::uuid) then true
  else coalesce((select sum(coalesce((o.metadata->>'size')::bigint,0)) from storage.objects o
    where o.bucket_id='pos-voice-clips' and o.name like split_part(object_name,'/',1)||'/%'),0)
   <(select c.voice_bytes from pos_private.cards_access c where c.user_id=split_part(object_name,'/',1)::uuid) end
$$;
revoke all on function pos_private.voice_clip_maker_room(text) from public;
grant execute on function pos_private.voice_clip_maker_room(text) to authenticated,anon;

drop policy if exists pos_voice_clips_insert on storage.objects;
create policy pos_voice_clips_insert on storage.objects for insert to authenticated
 with check (bucket_id='pos-voice-clips' and (pos_private.voice_clip_room(name) or pos_private.voice_clip_maker_room(name)));
drop policy if exists pos_voice_clips_insert_guard on storage.objects;
create policy pos_voice_clips_insert_guard on storage.objects as restrictive for insert to public
 with check (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_room(name) or pos_private.voice_clip_maker_room(name));
-- Storage reads a row back as it adds it, so adding needs reading.
drop policy if exists pos_voice_clips_read on storage.objects;
create policy pos_voice_clips_read on storage.objects for select to authenticated
 using (bucket_id='pos-voice-clips' and (pos_private.voice_clip_access(name) or pos_private.voice_clip_maker(name)));
drop policy if exists pos_voice_clips_read_guard on storage.objects;
create policy pos_voice_clips_read_guard on storage.objects as restrictive for select to public
 using (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_access(name) or pos_private.voice_clip_maker(name));

create or replace function public.pos_voice_work_v1(p_request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare u uuid:=auth.uid(); a text:=p_request->>'action'; maker boolean; who uuid; w uuid; p jsonb;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_request->>'protocolVersion' is distinct from '1' or a is null or a not in ('hello','accounts','cards','clips','report') then raise exception 'Unsupported voice request'; end if;
 if a='hello' then
  -- An account's own: what it uses, and when the job last looked.
  if not pos_private.voice_account(u) then raise exception 'This account is not enabled' using errcode='42501'; end if;
  p:=jsonb_strip_nulls(jsonb_build_object(
   'voice',(select v from (select p_request->'prefs'->>'voice' v) x where v ~ '^[a-z]{2}_[a-z]{2,20}$'),
   'speed',(select v::numeric from (select p_request->'prefs'->>'speed' v) x where v ~ '^[0-2](\.[0-9]{1,2})?$'),
   'readBack',(select v from (select p_request->'prefs'->>'readBack' v) x where v in ('answer','sentence','extra')),
   'code',(select left(v,40) from (select p_request->'prefs'->>'code' v) x where v<>''),
   'timeZone',(select v from (select p_request->'prefs'->>'timeZone' v) x where v ~ '^[A-Za-z0-9_+/-]{1,60}$')));
  insert into pos_private.voice_work(user_id,prefs) values(u,p) on conflict(user_id) do update set prefs=excluded.prefs where pos_private.voice_work.prefs is distinct from excluded.prefs;
  return (select jsonb_build_object('lookedAt',looked_at,'doneAt',done_at,'stopped',stopped) from pos_private.voice_work where user_id=u);
 end if;
 maker:=exists(select 1 from pos_private.voice_makers where user_id=u);
 if not maker then raise exception 'This account does not make speech' using errcode='42501'; end if;
 if a='accounts' then
  return jsonb_build_object('accounts',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'stamp',x.stamp,'prefs',coalesce(v.prefs,'{}'::jsonb),
    'full',not pos_private.voice_clip_maker_room(x.id::text||'/'||repeat('0',28)||'.clip'),
    -- Nothing changed and looked through less than six hours ago: skipped. (Days pass too, so it is looked at again.)
    'due',v.done_at is null or v.done_at<now()-interval '6 hours' or v.stamp is distinct from x.stamp or v.prefs_done is distinct from v.prefs) order by x.id)
   from (select s.id,(select max(r.revision) from pos_private.records r join pos_private.workspaces k on k.id=r.workspace_id where k.owner_id=s.id and r.identity like '["ankiRecord"%') stamp
     from (select user_id id from pos_private.owner_access union select user_id from pos_private.cards_access) s) x
   left join pos_private.voice_work v on v.user_id=x.id where x.stamp is not null),'[]'::jsonb));
 end if;
 who:=(p_request->>'accountId')::uuid;
 if who is null or not pos_private.voice_account(who) then raise exception 'This account is not enabled' using errcode='42501'; end if;
 if a='cards' then
  -- The workspace that holds the cards (the one with most of them); what speech needs of each record, no more.
  select r.workspace_id into w from pos_private.records r join pos_private.workspaces k on k.id=r.workspace_id
   where k.owner_id=who and not r.deleted and r.identity like '["ankiRecord"%' group by 1 order by count(*) desc limit 1;
  return jsonb_build_object('records',coalesce((select jsonb_object_agg(r.row_data->'locator'->'path'->>0,
     case when r.row_data->'locator'->'path'->>0 like 'note:%' then jsonb_strip_nulls(jsonb_build_object('text',r.row_data->'payload'->'text','extra',r.row_data->'payload'->'extra','kind',r.row_data->'payload'->'kind',
       'masks',case when jsonb_typeof(r.row_data->'payload'->'masks')='array' and jsonb_array_length(r.row_data->'payload'->'masks')>0 then '[1]'::jsonb end))
      else (r.row_data->'payload')-'history' end)
   from pos_private.records r where r.workspace_id=w and not r.deleted and r.identity like '["ankiRecord"%' and r.row_data->'locator'->'path'->>0 is not null),'{}'::jsonb));
 end if;
 if a='clips' then
  return jsonb_build_object('keys',coalesce((select jsonb_agg(substr(o.name,38,28)) from storage.objects o where o.bucket_id='pos-voice-clips' and o.name like who::text||'/%'),'[]'::jsonb));
 end if;
 -- report: what it was told when it began, so a card changed meanwhile is looked at again.
 insert into pos_private.voice_work(user_id,looked_at,stopped) values(who,now(),left(p_request->>'stopped',80))
  on conflict(user_id) do update set looked_at=now(),stopped=excluded.stopped;
 if coalesce((p_request->>'done')::boolean,false) then
  update pos_private.voice_work set done_at=now(),stamp=(p_request->>'stamp')::bigint,prefs_done=coalesce(p_request->'prefs','{}'::jsonb) where user_id=who;
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.pos_voice_work_v1(jsonb) from public,anon;
grant execute on function public.pos_voice_work_v1(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
