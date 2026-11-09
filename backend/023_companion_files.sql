-- Apply after 022. Private activity files and exact work product attachments.
begin;
insert into storage.buckets(id,name,public,file_size_limit)
values('pos-companion-files','pos-companion-files',false,6291456)
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit;

create table if not exists pos_companion.files (
 owner_id uuid not null,
 companion_id uuid not null,
 id uuid not null default gen_random_uuid(),
 activity_id text not null,
 version_id text,
 filename text not null check (length(filename) between 1 and 180),
 bytes integer check (bytes between 1 and 6291456),
 sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
 github_url text,
 created_at timestamptz not null default now(),
 primary key (owner_id,companion_id,id),
 foreign key (owner_id,companion_id) references pos_companion.companions(owner_id,id),
 check ((github_url is null and bytes is not null and sha256 is not null)
     or (github_url is not null and bytes is null and sha256 is null))
);
create index if not exists companion_files_activity on pos_companion.files(owner_id,companion_id,activity_id);
create index if not exists companion_files_version on pos_companion.files(owner_id,companion_id,version_id) where version_id is not null;
alter table pos_companion.files enable row level security;
revoke all on pos_companion.files from public,anon,authenticated;

create or replace function pos_companion.can_access_file(object_name text, writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select case when object_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$' then exists(
  select 1 from pos_companion.files f
  where f.owner_id=(select auth.uid()) and f.owner_id::text=split_part(object_name,'/',1)
    and f.companion_id::text=split_part(object_name,'/',2) and f.id::text=split_part(object_name,'/',3)
    and f.github_url is null
    and exists(select 1 from pos_private.owner_access o where o.user_id=f.owner_id)
    and (not writing or exists(select 1 from pos_companion.planning p
      cross join lateral jsonb_array_elements(p.document->'activities') a
      where p.owner_id=f.owner_id and p.companion_id=f.companion_id and a->>'id'=f.activity_id))
 ) else false end
$$;
revoke all on function pos_companion.can_access_file(text,boolean) from public;
grant execute on function pos_companion.can_access_file(text,boolean) to authenticated,anon;

drop policy if exists pos_files_insert on storage.objects;
create policy pos_files_insert on storage.objects for insert to authenticated
 with check (bucket_id='pos-companion-files' and pos_companion.can_access_file(name,true));
drop policy if exists pos_files_read on storage.objects;
create policy pos_files_read on storage.objects for select to authenticated
 using (bucket_id='pos-companion-files' and pos_companion.can_access_file(name,false));
-- Keep this bucket isolated even if another app adds permissive Storage policies.
drop policy if exists pos_files_insert_guard on storage.objects;
create policy pos_files_insert_guard on storage.objects as restrictive for insert to public
 with check (bucket_id<>'pos-companion-files' or pos_companion.can_access_file(name,true));
drop policy if exists pos_files_read_guard on storage.objects;
create policy pos_files_read_guard on storage.objects as restrictive for select to public
 using (bucket_id<>'pos-companion-files' or pos_companion.can_access_file(name,false));
drop policy if exists pos_files_update_guard on storage.objects;
create policy pos_files_update_guard on storage.objects as restrictive for update to public
 using (bucket_id<>'pos-companion-files') with check (bucket_id<>'pos-companion-files');
drop policy if exists pos_files_delete_guard on storage.objects;
create policy pos_files_delete_guard on storage.objects as restrictive for delete to public
 using (bucket_id<>'pos-companion-files');

create or replace function public.pos_companion_files_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid(); cid uuid:=(p_request->>'companionId')::uuid;
 action text:=p_request->>'action'; aid text:=p_request->>'activityId'; vid text:=nullif(p_request->>'versionId','');
 fname text:=btrim(p_request->>'filename'); file_bytes integer; digest text:=p_request->>'sha256';
 git text:=nullif(btrim(p_request->>'githubUrl'),''); doc jsonb; entry jsonb; f pos_companion.files; object_path text;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled'; end if;
 if p_request->>'protocolVersion' is distinct from '1' or action not in ('files_list','files_register') or action is null
 then raise exception 'Unsupported files request'; end if;
 if action='files_register' then perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12)); end if;
 select document into doc from pos_companion.planning where owner_id=u and companion_id=cid;
 select a into entry from jsonb_array_elements(doc->'activities') a where a->>'id'=aid;
 if entry is null then raise exception 'Saved activity not found'; end if;
 if vid is not null and not exists(select 1 from jsonb_array_elements(doc->'productVersions') v
  where v->>'id'=vid and v->>'productId'=entry->>'productId') then raise exception 'Saved version not linked to this activity'; end if;
 if action='files_list' then
  return jsonb_build_object('activityHasFiles',exists(
   select 1 from pos_companion.files origin where origin.owner_id=u and origin.companion_id=cid and origin.activity_id=aid
    and (f.github_url is not null or exists(select 1 from storage.objects o where o.bucket_id='pos-companion-files'
      and o.name=u::text||'/'||cid::text||'/'||origin.id::text))), 'files',coalesce((select jsonb_agg(jsonb_build_object(
   'id',x.id,'filename',x.filename,'bytes',x.bytes,'sha256',x.sha256,'githubUrl',x.github_url,'createdAt',x.created_at,
   'path',case when x.github_url is null then u::text||'/'||cid::text||'/'||x.id::text end) order by x.created_at desc,x.id)
   from pos_companion.files x where x.owner_id=u and x.companion_id=cid
    and ((vid is null and x.version_id is null and x.activity_id=aid) or (vid is not null and x.version_id=vid))
    and (x.github_url is not null or exists(select 1 from storage.objects o where o.bucket_id='pos-companion-files'
      and o.name=u::text||'/'||cid::text||'/'||x.id::text and o.metadata->>'size'=x.bytes::text))
  ),'[]'::jsonb));
 end if;
 if fname is null or length(fname) not between 1 and 180 or fname ~ '[[:cntrl:]/\\]' then raise exception 'Invalid filename'; end if;
 if git is not null then
  if length(git)>1000 or git !~ '^https://github[.]com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/blob/[a-fA-F0-9]{40}/[^?#[:space:]]+$'
    or git ~ '[\\]|(^|/)[.]{1,2}(/|$)|%2[eEfF]|%5[cC]|%25' then raise exception 'Use a GitHub file permalink with the full commit SHA';end if;
  digest:=null;
 else
  if coalesce(p_request->>'bytes','') !~ '^[0-9]{1,7}$' or coalesce(digest,'') !~ '^[0-9a-f]{64}$'
  then raise exception 'Invalid file size or checksum';end if;
  file_bytes:=(p_request->>'bytes')::integer;
  if file_bytes not between 1 and 6291456 then raise exception 'Choose a file between 1 byte and 6 MB';end if;
 end if;
 select * into f from pos_companion.files x where x.owner_id=u and x.companion_id=cid
  and (vid is not null or x.activity_id=aid) and x.version_id is not distinct from vid and x.filename=fname
  and x.sha256 is not distinct from digest and x.bytes is not distinct from file_bytes and x.github_url is not distinct from git;
 if not found then
  if (select count(*) from pos_companion.files x where x.owner_id=u and x.companion_id=cid)>=500 then
   raise exception 'This companion has reached its file limit';end if;
  insert into pos_companion.files(owner_id,companion_id,activity_id,version_id,filename,bytes,sha256,github_url)
  values(u,cid,aid,vid,fname,file_bytes,digest,git) returning * into f;
 end if;
 if git is not null then return jsonb_build_object('available',true);end if;
 object_path:=u::text||'/'||cid::text||'/'||f.id::text;
 return jsonb_build_object('path',object_path,'available',exists(select 1 from storage.objects o
  where o.bucket_id='pos-companion-files' and o.name=object_path and o.metadata->>'size'=file_bytes::text));
end $$;
revoke all on function public.pos_companion_files_v1(jsonb) from public,anon;
grant execute on function public.pos_companion_files_v1(jsonb) to authenticated;
-- Preserve the activity that records each file's origin.
create or replace function pos_companion.keep_file_origins() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from pos_companion.files f
  where f.owner_id=old.owner_id and f.companion_id=old.companion_id
    and not exists(select 1 from jsonb_array_elements(new.document->'activities') a where a->>'id'=f.activity_id)
    and (f.github_url is not null or exists(select 1 from storage.objects o where o.bucket_id='pos-companion-files'
      and o.name=f.owner_id::text||'/'||f.companion_id::text||'/'||f.id::text)))
 then raise exception 'Keep the original activity for its attached files. You can cancel it instead.';end if;
 return new;
end $$;
revoke all on function pos_companion.keep_file_origins() from public,anon,authenticated;
drop trigger if exists companion_keep_file_origins on pos_companion.planning;
create trigger companion_keep_file_origins before update of document on pos_companion.planning
 for each row execute function pos_companion.keep_file_origins();

notify pgrst,'reload schema';
commit;
