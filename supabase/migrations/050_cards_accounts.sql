-- 050: accounts that have only Anki cards (docs/CARDS.md).
-- The owner's list, pos_private.owner_access, stays as it is: whoever is on it has everything. This adds a second
-- list, pos_private.cards_access. Every function that asks "is this account on the owner's list?" (companions,
-- planning, work, files, notifications, calendars) goes on refusing these accounts without being touched, and so
-- will any function added later. Only two doors learn about the new list:
--   1. pos_sync_v1: one cloud workspace per account, holding nothing but Anki records, up to max_records of them;
--   2. the voice clips bucket: their own folder only, up to voice_bytes in all (a gigabyte is shared by everyone).
-- An account on both lists is an owner. The Cards page names itself in each request (client: 'cards') and an
-- owner's account is refused there, so a full workspace is never opened by an app that knows only cards.
-- Changes nothing for owners. Apply after 049, as postgres in the SQL Editor. Safe to run more than once.
begin;
create table if not exists pos_private.cards_access(
 user_id uuid primary key,
 max_records int not null default 30000 check (max_records between 1 and 200000),
 voice_bytes bigint not null default 200000000 check (voice_bytes>=0),
 added_at timestamptz not null default now());
alter table pos_private.cards_access owner to pos_sync_owner;
alter table pos_private.cards_access enable row level security;
revoke all on pos_private.cards_access from public,anon,authenticated;

create or replace function pos_private.cards_only(u uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from pos_private.cards_access where user_id=u) and not exists(select 1 from pos_private.owner_access where user_id=u)
$$;
alter function pos_private.cards_only(uuid) owner to pos_sync_owner;
revoke all on function pos_private.cards_only(uuid) from public,anon,authenticated;
grant execute on function pos_private.cards_only(uuid) to pos_sync_owner,postgres;

do $patch$
declare definition text; step text[]; steps text[][]:=array[
 -- who may call it at all
 [$s$if uid is null or not exists(select 1 from pos_private.owner_access where user_id=uid) then$s$,
  $s$if p_request->>'client'='cards' and not pos_private.cards_only(uid) and exists(select 1 from pos_private.owner_access where user_id=uid) then raise exception 'This account uses the full Personal OS' using errcode='42501';end if; if uid is null or not (exists(select 1 from pos_private.owner_access where user_id=uid) or pos_private.cards_only(uid)) then$s$],
 -- list says which kind of account this is
 [$s$return jsonb_build_object('workspaces',coalesce(($s$,
  $s$return jsonb_build_object('access',case when pos_private.cards_only(uid) then 'cards' else 'full' end,'workspaces',coalesce(($s$],
 -- one workspace each
 [$s$if action='create' then$s$,
  $s$if action='create' then if pos_private.cards_only(uid) then perform pg_advisory_xact_lock(hashtextextended(uid::text,50)); if exists(select 1 from pos_private.workspaces where owner_id=uid and id<>w) then raise exception 'This account already has its cards in the cloud' using errcode='42501';end if;end if;$s$],
 -- nothing but Anki records
 [$s$raise exception 'Incomplete mutation';end if;$s$,
  $s$raise exception 'Incomplete mutation';end if; if not (mut->>'entityType'='ankiRecord' or (mut->>'entityType'='collectionStructure' and mut->>'id'='anki-v1')) and pos_private.cards_only(uid) then raise exception 'This account holds only Anki cards';end if;$s$],
 -- not more than its share
 [$s$perform pos_private.validate_links(w);$s$,
  $s$if pos_private.cards_only(uid) and (select count(*) from pos_private.records r where r.workspace_id=w and not r.deleted)>(select c.max_records from pos_private.cards_access c where c.user_id=uid) then raise exception 'This account is full: too many notes and cards';end if; perform pos_private.validate_links(w);$s$]];
begin
 definition:=pg_get_functiondef('public.pos_sync_v1(jsonb)'::regprocedure);
 if position('pos_private.cards_only' in definition)=0 then
  foreach step slice 1 in array steps loop
   if (length(definition)-length(replace(definition,step[1],'')))/length(step[1])<>1 then raise exception 'Unexpected sync function definition (%); no changes applied',step[1];end if;
   definition:=replace(definition,step[1],step[2]);
  end loop;
  execute definition;
 end if;
end $patch$;

-- Voice clips: read and delete in one's own folder, for either kind of account.
create or replace function pos_private.voice_clip_access(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{28}\.clip$'
  and split_part(object_name,'/',1)=(select auth.uid())::text
  and (exists(select 1 from pos_private.owner_access o where o.user_id=(select auth.uid()))
   or exists(select 1 from pos_private.cards_access c where c.user_id=(select auth.uid()))),false)
$$;
revoke all on function pos_private.voice_clip_access(text) from public;
grant execute on function pos_private.voice_clip_access(text) to authenticated,anon;
-- Adding one also needs room. The owner has no cap here (as before).
create or replace function pos_private.voice_clip_room(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select pos_private.voice_clip_access(object_name) and (not pos_private.cards_only((select auth.uid())) or
  coalesce((select sum(coalesce((o.metadata->>'size')::bigint,0)) from storage.objects o
   where o.bucket_id='pos-voice-clips' and o.name like (select auth.uid())::text||'/%'),0)
  <(select c.voice_bytes from pos_private.cards_access c where c.user_id=(select auth.uid())))
$$;
revoke all on function pos_private.voice_clip_room(text) from public;
grant execute on function pos_private.voice_clip_room(text) to authenticated,anon;
drop policy if exists pos_voice_clips_insert on storage.objects;
create policy pos_voice_clips_insert on storage.objects for insert to authenticated
 with check (bucket_id='pos-voice-clips' and pos_private.voice_clip_room(name));
drop policy if exists pos_voice_clips_insert_guard on storage.objects;
create policy pos_voice_clips_insert_guard on storage.objects as restrictive for insert to public
 with check (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_room(name));
notify pgrst,'reload schema';
commit;
