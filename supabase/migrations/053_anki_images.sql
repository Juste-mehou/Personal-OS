-- 053: the images in cards, on every device of the owner (v0.9.161, docs/ANKI.md, docs/Personal_OS_Architecture.md §11.61).
-- A note holds an image's name; the bytes stayed on the device where the image was added or imported. This
-- private bucket carries them to the owner's other devices. One object per image: <owner id>/<key>.img, the key
-- being the first 40 hex digits of the SHA-256 of the image's name (any name Anki allows, nothing readable in
-- the path), at most 5 MB. Only the owner (pos_private.owner_access) reads, adds and deletes, in their own
-- folder; nobody updates one, since a name's image never changes. A cards account (050) is not let in: its images
-- stay on the device where they were added (the owner's choice, 2026-12-28).
-- Apply after 052. Safe to run more than once.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pos-anki-media','pos-anki-media',false,5242880,array['application/octet-stream'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create or replace function pos_private.anki_media_access(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{40}\.img$'
  and split_part(object_name,'/',1)=(select auth.uid())::text
  and exists(select 1 from pos_private.owner_access o where o.user_id=(select auth.uid())),false)
$$;
revoke all on function pos_private.anki_media_access(text) from public;
grant execute on function pos_private.anki_media_access(text) to authenticated,anon;

drop policy if exists pos_anki_media_insert on storage.objects;
create policy pos_anki_media_insert on storage.objects for insert to authenticated
 with check (bucket_id='pos-anki-media' and pos_private.anki_media_access(name));
drop policy if exists pos_anki_media_read on storage.objects;
create policy pos_anki_media_read on storage.objects for select to authenticated
 using (bucket_id='pos-anki-media' and pos_private.anki_media_access(name));
drop policy if exists pos_anki_media_delete on storage.objects;
create policy pos_anki_media_delete on storage.objects for delete to authenticated
 using (bucket_id='pos-anki-media' and pos_private.anki_media_access(name));
-- Keep this bucket the owner's even if another app adds permissive Storage policies.
drop policy if exists pos_anki_media_insert_guard on storage.objects;
create policy pos_anki_media_insert_guard on storage.objects as restrictive for insert to public
 with check (bucket_id<>'pos-anki-media' or pos_private.anki_media_access(name));
drop policy if exists pos_anki_media_read_guard on storage.objects;
create policy pos_anki_media_read_guard on storage.objects as restrictive for select to public
 using (bucket_id<>'pos-anki-media' or pos_private.anki_media_access(name));
drop policy if exists pos_anki_media_update_guard on storage.objects;
create policy pos_anki_media_update_guard on storage.objects as restrictive for update to public
 using (bucket_id<>'pos-anki-media') with check (bucket_id<>'pos-anki-media');
drop policy if exists pos_anki_media_delete_guard on storage.objects;
create policy pos_anki_media_delete_guard on storage.objects as restrictive for delete to public
 using (bucket_id<>'pos-anki-media' or pos_private.anki_media_access(name));
commit;
