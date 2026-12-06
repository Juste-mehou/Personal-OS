-- 049: kept speech shared between the owner's devices (v0.9.132, docs/Personal_OS_Architecture.md §11.32).
-- Review by voice keeps each piece of speech Kokoro makes, under a key that is a hash of the words, the
-- voice, the speed and the model. A computer prepares the cards due today and tomorrow overnight; this
-- private bucket carries those pieces to the owner's phone, so the phone starts with everything ready and
-- need not run Kokoro at all. One object per piece: <owner id>/<key>.clip (28 hex digits), 4-bit sound
-- (about 12 kB a second), at most 1 MB. Only the owner (pos_private.owner_access) reads, adds and deletes
-- their own pieces; nobody updates one (a key's sound never changes, so a second upload is refused and
-- counts as done). The computer deletes pieces no longer planned. Apply after 048. Safe to run more than once.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pos-voice-clips','pos-voice-clips',false,1048576,array['application/octet-stream'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create or replace function pos_private.voice_clip_access(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{28}\.clip$'
  and split_part(object_name,'/',1)=(select auth.uid())::text
  and exists(select 1 from pos_private.owner_access o where o.user_id=(select auth.uid())),false)
$$;
revoke all on function pos_private.voice_clip_access(text) from public;
grant execute on function pos_private.voice_clip_access(text) to authenticated,anon;

drop policy if exists pos_voice_clips_insert on storage.objects;
create policy pos_voice_clips_insert on storage.objects for insert to authenticated
 with check (bucket_id='pos-voice-clips' and pos_private.voice_clip_access(name));
drop policy if exists pos_voice_clips_read on storage.objects;
create policy pos_voice_clips_read on storage.objects for select to authenticated
 using (bucket_id='pos-voice-clips' and pos_private.voice_clip_access(name));
drop policy if exists pos_voice_clips_delete on storage.objects;
create policy pos_voice_clips_delete on storage.objects for delete to authenticated
 using (bucket_id='pos-voice-clips' and pos_private.voice_clip_access(name));
-- Keep this bucket the owner's even if another app adds permissive Storage policies.
drop policy if exists pos_voice_clips_insert_guard on storage.objects;
create policy pos_voice_clips_insert_guard on storage.objects as restrictive for insert to public
 with check (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_access(name));
drop policy if exists pos_voice_clips_read_guard on storage.objects;
create policy pos_voice_clips_read_guard on storage.objects as restrictive for select to public
 using (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_access(name));
drop policy if exists pos_voice_clips_update_guard on storage.objects;
create policy pos_voice_clips_update_guard on storage.objects as restrictive for update to public
 using (bucket_id<>'pos-voice-clips') with check (bucket_id<>'pos-voice-clips');
drop policy if exists pos_voice_clips_delete_guard on storage.objects;
create policy pos_voice_clips_delete_guard on storage.objects as restrictive for delete to public
 using (bucket_id<>'pos-voice-clips' or pos_private.voice_clip_access(name));
commit;
