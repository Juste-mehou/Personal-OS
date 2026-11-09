-- Apply after 023. Owner-approved file excerpts for specific activity AI runs.
begin;
create or replace function pos_companion.validate_file_context() returns trigger
language plpgsql security definer set search_path='' as $$
declare entry jsonb; source jsonb; ids text[]; total integer;
begin
 for entry in select value from jsonb_array_elements(new.document->'activities') loop
  if not entry ? 'aiSources' then continue;end if;
  if jsonb_typeof(entry->'aiSources') is distinct from 'array' or jsonb_array_length(entry->'aiSources')>4 then
   raise exception 'Use up to four file excerpts per activity';end if;
  ids:=array[]::text[];total:=0;
  for source in select value from jsonb_array_elements(entry->'aiSources') loop
   if jsonb_typeof(source->'text') is distinct from 'string' or length(btrim(source->>'text')) not between 1 and 12000
    or coalesce(source->>'id','')='' or source->>'id'=any(ids) then raise exception 'Invalid or duplicate file excerpt';end if;
   if not exists(select 1 from pos_companion.files f
    where f.owner_id=new.owner_id and f.companion_id=new.companion_id and f.id::text=source->>'id'
      and f.sha256=source->>'sha256' and f.filename=source->>'filename' and f.github_url is null
      and coalesce(f.version_id,'')=coalesce(source->>'versionId','')
      and ((f.version_id is null and f.activity_id=entry->>'id') or exists(
       select 1 from jsonb_array_elements(new.document->'productVersions') v where v->>'id'=f.version_id and v->>'productId'=entry->>'productId'))
      and exists(select 1 from storage.objects o where o.bucket_id='pos-companion-files'
       and o.name=f.owner_id::text||'/'||f.companion_id::text||'/'||f.id::text and o.metadata->>'size'=f.bytes::text))
    then raise exception 'File excerpt must reference an uploaded file linked to this activity or work product';end if;
   total:=total+length(source->>'text');ids:=array_append(ids,source->>'id');
  end loop;
  if total>16000 then raise exception 'File excerpts exceed 16,000 characters';end if;
 end loop;
 return new;
end $$;
revoke all on function pos_companion.validate_file_context() from public,anon,authenticated;
drop trigger if exists companion_validate_file_context on pos_companion.planning;
create trigger companion_validate_file_context before insert or update of document on pos_companion.planning
for each row execute function pos_companion.validate_file_context();
notify pgrst,'reload schema';
commit;
