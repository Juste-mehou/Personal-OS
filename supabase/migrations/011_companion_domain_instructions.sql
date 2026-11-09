-- v0.7.1: companion-specific policy. Requires 005/006/008; Stage C is optional.
-- Pause AI work for the update. No API keys, jobs, routines or records are deleted.
begin;
do $$ begin if to_regclass('pos_companion.executors') is null then raise exception 'Install companion provider migration 008 first';end if;end $$;
create or replace function pos_companion.default_domain_instructions(k text) returns text
language sql immutable set search_path='' as $$
 select case k
 when 'legal' then 'Support legal preparation across the owner''s authorized matters. Do not provide a definitive legal determination or promise eligibility, approval or an outcome. Do not invent legal rules, case law, statutory deadlines, achievements or supporting evidence. Distinguish the owner''s statements, documented facts, assumptions, draft interpretations and recorded professional advice. Treat an immigration pathway as provisional until clarified. Separate a claimed accomplishment, the owner''s contribution, corroboration and significance. Identify contradictions and missing evidence. Current legal assertions need relevant sources with dates and jurisdiction; without source access, identify questions for research or qualified professional review rather than claim verification. Keep proposed working dates distinct from verified external deadlines.'
 when 'content' then 'Preserve the author''s intended meaning and distinguish source material from your suggestions. Use quotation marks only for wording actually present in supplied material; label paraphrases and invented examples appropriately. Do not invent personal experiences or attribute unsupported statements to real people. Ask about audience, purpose or voice when needed. Create derivative drafts without modifying original source records.'
 when 'general' then ''
 else '' end
$$;
revoke all on function pos_companion.default_domain_instructions(text) from public,anon,authenticated;
create or replace function pos_companion.validate(p jsonb,k text) returns void
language plpgsql set search_path='' as $$
declare allowed text[]; x text; status text;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>65536 then raise exception 'Invalid or oversized fields';end if;
 allowed:=case k when 'config' then array['name','kind','purpose','priority','timezone','status','domainInstructions']
 when 'matter' then array['title','body','status','priority','providerProfile']
 when 'task' then array['title','body','status','priority','dueDate','dateKind','source','providerProfile']
 when 'question' then array['title','body','status','answer']
 when 'memory' then array['title','body','status','category','source'] else null end;
 if allowed is null then raise exception 'Unsupported record kind';end if;
 for x in select jsonb_object_keys(p) loop
  if not x=any(allowed) or jsonb_typeof(p->x)<>'string' then raise exception 'Unknown or non-text field: %',x;end if;
  if length(p->>x)>20000 then raise exception 'Field too long: %',x;end if;
 end loop;
 if k in ('matter','task') and coalesce(p->>'providerProfile','')<>'' and p->>'providerProfile'!~'^[a-z0-9_-]{1,40}\.[a-z0-9_-]{1,40}$' then raise exception 'Invalid provider override';end if;
 if k='config' then
  if coalesce(length(btrim(p->>'name')),0) not between 1 and 120 or coalesce(length(btrim(p->>'purpose')),0)=0 then raise exception 'Name and purpose are required';end if;
  if coalesce(p->>'kind','') not in ('legal','content','general') or coalesce(p->>'status','') not in ('draft','paused') then raise exception 'Invalid companion kind or state';end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p->>'timezone') then raise exception 'Choose a valid timezone';end if;
 else
  if coalesce(length(btrim(p->>'title')),0) not between 1 and 200 then raise exception 'Title is required (up to 200 characters)';end if;
  status:=coalesce(p->>'status','');
  if (k='matter' and status not in ('open','closed')) or (k='task' and status not in ('open','doing','done','cancelled')) or (k='question' and status not in ('open','answered','declined')) or (k='memory' and status not in ('current','needs-review','archived')) then raise exception 'Invalid record status';end if;
  if k='question' and status='answered' and coalesce(length(btrim(p->>'answer')),0)=0 then raise exception 'An answered question needs an answer';end if;
  if k='memory' and coalesce(p->>'category','') not in ('fact','preference','assumption','decision') then raise exception 'Invalid memory category';end if;
  if k='task' then
   if coalesce(p->>'dateKind','') not in ('target','followup','verified') then raise exception 'Invalid date type';end if;
   if coalesce(p->>'dueDate','')<>'' and not pos_private.valid_date(p->>'dueDate') then raise exception 'Use a valid YYYY-MM-DD date';end if;
   if p->>'dateKind'='verified' and (coalesce(p->>'dueDate','')='' or coalesce(length(btrim(p->>'source')),0)=0) then raise exception 'A verified deadline needs a date and source';end if;
  end if;
 end if;
 if k in ('matter','task') and coalesce(p->>'priority','') not in ('high','normal','low') then raise exception 'Invalid priority';end if;
end $$;
revoke all on function pos_companion.validate(jsonb,text) from public,anon,authenticated;


create or replace function public.pos_companion_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid(); a text:=p_request->>'action'; cid uuid; rid uuid; req uuid; expected integer;
 c pos_companion.companions; r pos_companion.records; saved pos_companion.receipts;
 p jsonb; prior jsonb; result jsonb; mid uuid; k text; x text; cutoff bigint; rows_json jsonb;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled';end if;
 if jsonb_typeof(p_request) is distinct from 'object' or octet_length(p_request::text)>80000 or p_request->>'protocolVersion' is distinct from '1' then raise exception 'Unsupported companion request';end if;
 for x in select jsonb_object_keys(p_request) loop
  if x not in ('protocolVersion','action','companionId','id','requestId','expectedRevision','config','payload','kind','matterId','before') then raise exception 'Unknown request field: %',x;end if;
 end loop;
 if a='list' then
  return jsonb_build_object('protocolVersion',1,'configSchemaVersion',2,'companions',coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at,v.id) from pos_companion.companions v where owner_id=u),'[]'::jsonb));
 end if;
 if a not in ('create','update_config','snapshot','history','save_record') or a is null then raise exception 'Unsupported companion action';end if;
 cid:=(p_request->>'companionId')::uuid;
 if cid is null then raise exception 'Companion identity is required';end if;
 if a in ('create','update_config','save_record') then
  req:=(p_request->>'requestId')::uuid;if req is null then raise exception 'Request identity is required';end if;
  -- Serialize mutations by owner, including creation/receipt lookup, without
  -- granting the companion API write access to legacy activity records.
  perform pg_advisory_xact_lock(hashtextextended(u::text,1705));
  select * into saved from pos_companion.receipts where owner_id=u and request_id=req;
  if found then
   if saved.request_body<>p_request then raise exception 'Request identity was reused with different content';end if;
   return saved.result;
  end if;
 end if;
 if a='create' then
  if (select count(*) from pos_companion.companions where owner_id=u)>=20 then raise exception 'Stage A supports up to 20 companions';end if;
  p:=p_request->'config';
  if jsonb_typeof(p)='object' and not (p ? 'domainInstructions') then p:=p||jsonb_build_object('domainInstructions',pos_companion.default_domain_instructions(p->>'kind'));end if;
  perform pos_companion.validate(p,'config');
  insert into pos_companion.companions(owner_id,id,config) values(u,cid,p) returning * into c;
  insert into pos_companion.config_versions values(u,cid,1,p,now());
  result:=jsonb_build_object('companion',to_jsonb(c));
  insert into pos_companion.audit(owner_id,companion_id,target_id,kind,after_value,request_id) values(u,cid,cid,'config',to_jsonb(c),req);
 else
  select * into c from pos_companion.companions where owner_id=u and id=cid;
  if not found then raise exception 'Companion not found or unavailable';end if;
  if a='snapshot' then
   return jsonb_build_object('protocolVersion',1,'configSchemaVersion',2,'companion',to_jsonb(c),'records',coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at,v.id) from pos_companion.records v where owner_id=u and companion_id=cid),'[]'::jsonb));
  elsif a='history' then
   cutoff:=coalesce((p_request->>'before')::bigint,9223372036854775807);
   select coalesce(jsonb_agg(to_jsonb(v) order by v.seq::bigint desc),'[]'::jsonb) into rows_json from (select seq::text as seq,kind,target_id,before_value,after_value,created_at,actor from pos_companion.audit where owner_id=u and companion_id=cid and seq<cutoff order by pos_companion.audit.seq desc limit 50) v;
   return jsonb_build_object('events',rows_json,'nextBefore',case when jsonb_array_length(rows_json)=50 then rows_json->49->>'seq' else null end);
  end if;
  expected:=(p_request->>'expectedRevision')::integer;
  if expected is null or expected<0 then raise exception 'Expected revision is required';end if;
  if a='update_config' then
   if expected<>c.revision then return jsonb_build_object('conflict',true,'current',to_jsonb(c));end if;
   p:=p_request->'config';
   -- Older frontends omit the new field: omission preserves, explicit empty clears.
   if jsonb_typeof(p)='object' and not (p ? 'domainInstructions') then p:=p||jsonb_build_object('domainInstructions',coalesce(c.config->>'domainInstructions',pos_companion.default_domain_instructions(c.config->>'kind')));end if;
   perform pos_companion.validate(p,'config');
   if p->>'kind'<>c.config->>'kind' then raise exception 'Companion kind cannot change';end if;
   prior:=to_jsonb(c);
   update pos_companion.companions set config=p,revision=revision+1,updated_at=now() where owner_id=u and id=cid returning * into c;
   insert into pos_companion.config_versions values(u,cid,c.revision,p,now());
   result:=jsonb_build_object('companion',to_jsonb(c));
   insert into pos_companion.audit(owner_id,companion_id,target_id,kind,before_value,after_value,request_id) values(u,cid,cid,'config',prior,to_jsonb(c),req);
  elsif a='save_record' then
   rid:=(p_request->>'id')::uuid;k:=p_request->>'kind';mid:=(p_request->>'matterId')::uuid;
   if rid is null then raise exception 'Record identity is required';end if;
   p:=p_request->'payload';perform pos_companion.validate(p,k);
   if k='matter' and mid is not null then raise exception 'A matter cannot have a parent matter';end if;
   if mid is not null and not exists(select 1 from pos_companion.records where owner_id=u and companion_id=cid and id=mid and kind='matter') then raise exception 'Matter not found in this companion';end if;
   select * into r from pos_companion.records where owner_id=u and companion_id=cid and id=rid;
   if found then
    if r.revision<>expected then return jsonb_build_object('conflict',true,'current',to_jsonb(r));end if;
    if r.kind<>k then raise exception 'Record kind cannot change';end if;
    prior:=to_jsonb(r);
    update pos_companion.records set payload=p,matter_id=mid,revision=revision+1,updated_at=now() where owner_id=u and companion_id=cid and id=rid returning * into r;
   else
    if expected<>0 then return jsonb_build_object('conflict',true,'current',null);end if;
    if (select count(*) from pos_companion.records where owner_id=u and companion_id=cid)>=1000 then raise exception 'Stage A supports up to 1000 records per companion';end if;
    insert into pos_companion.records(owner_id,companion_id,id,kind,matter_id,payload) values(u,cid,rid,k,mid,p) returning * into r;
   end if;
   result:=jsonb_build_object('record',to_jsonb(r));
   insert into pos_companion.audit(owner_id,companion_id,target_id,kind,before_value,after_value,request_id) values(u,cid,rid,k,prior,to_jsonb(r),req);
  end if;
 end if;
 insert into pos_companion.receipts(owner_id,request_id,request_body,result) values(u,req,p_request,result);
 return result;
end $$;
revoke all on function public.pos_companion_v1(jsonb) from public,anon,authenticated;
grant execute on function public.pos_companion_v1(jsonb) to authenticated;

-- Keep prior configurations immutable; append a version and a migration audit event.
-- Match the owner API lock order so simultaneous owner edits are serialized.
alter table pos_companion.audit drop constraint if exists audit_actor_check;
alter table pos_companion.audit add constraint audit_actor_check check(actor in ('owner','worker','migration'));
do $$
declare u uuid;c pos_companion.companions;prior jsonb;req uuid;
begin
 for u in select distinct owner_id from pos_companion.companions where not (config ? 'domainInstructions') order by owner_id loop
  perform pg_advisory_xact_lock(hashtextextended(u::text,1705));
  for c in select * from pos_companion.companions where owner_id=u and not (config ? 'domainInstructions') order by id for update loop
   prior:=to_jsonb(c);req:=gen_random_uuid();
   update pos_companion.companions set config=config||jsonb_build_object('domainInstructions',pos_companion.default_domain_instructions(config->>'kind')),revision=revision+1,updated_at=now() where owner_id=u and id=c.id returning * into c;
   insert into pos_companion.config_versions values(u,c.id,c.revision,c.config,now());
   insert into pos_companion.audit(owner_id,companion_id,target_id,kind,before_value,after_value,request_id,actor) values(u,c.id,c.id,'config',prior,to_jsonb(c),req,'migration');
  end loop;
 end loop;
end $$;
comment on function public.pos_companion_v1(jsonb) is 'Personal OS owner-only companion records with editable companion-specific instructions.';
notify pgrst,'reload schema';
commit;
