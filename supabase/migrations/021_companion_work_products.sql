-- Apply after 020. Immutable work-product versions and scoped iteration context.
begin;
create or replace function public.pos_companion_plan_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid(); cid uuid:=(p_request->>'companionId')::uuid; a text:=p_request->>'action';
 current_row pos_companion.planning; previous pos_companion.planning_versions; d jsonb; x jsonb; roots jsonb; artifact jsonb; base_version jsonb; critique_version jsonb;
 req uuid; k text; ids text[]; root_id text;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled';end if;
 if not exists(select 1 from pos_companion.companions where owner_id=u and id=cid) then raise exception 'Companion not found';end if;
 if p_request->>'protocolVersion' is distinct from '1' or a not in ('plan_get','plan_save','plan_history') then raise exception 'Unsupported planning request';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12));
 roots:='[{"id":"work","name":"Work"},{"id":"relationships","name":"Relationships / Others"},{"id":"self","name":"Self"},{"id":"overhead","name":"Overhead & transitions & Mess"}]'::jsonb;
 select * into current_row from pos_companion.planning where owner_id=u and companion_id=cid;
 if a='plan_history' then return jsonb_build_object('versions',coalesce((select jsonb_agg(v) from (select revision,created_at from pos_companion.planning_versions where owner_id=u and companion_id=cid order by revision desc limit 50)v),'[]'::jsonb));end if;
 if a='plan_get' then
  d:=coalesce(current_row.document,jsonb_build_object('roots',roots,'categories','[]'::jsonb,'goals','[]'::jsonb,'activities','[]'::jsonb,'reflections','[]'::jsonb));
  return jsonb_build_object('revision',coalesce(current_row.revision,0),'document',jsonb_build_object('products','[]'::jsonb,'productVersions','[]'::jsonb)||d);
 end if;
 req:=(p_request->>'requestId')::uuid;if req is null then raise exception 'Request identity required';end if;
 d:=p_request->'document';
 select * into previous from pos_companion.planning_versions where owner_id=u and request_id=req;
 if found then
  if previous.companion_id<>cid or coalesce(previous.request_document,previous.document) is distinct from (p_request->'document') then raise exception 'Request identity reused with different content';end if;
  return jsonb_build_object('revision',previous.revision,'document',previous.document);
 end if;
 if (p_request->>'expectedRevision')::integer is distinct from coalesce(current_row.revision,0) then raise exception 'Planning changed on another device. Your draft is retained; reload the saved plan before reconciling it.';end if;
 if not (d ? 'questions') then d:=d||jsonb_build_object('questions',coalesce(current_row.document->'questions','[]'::jsonb));end if;
 if not (d ? 'products') then d:=d||jsonb_build_object('products',coalesce(current_row.document->'products','[]'::jsonb));end if;
 if not (d ? 'productVersions') then d:=d||jsonb_build_object('productVersions',coalesce(current_row.document->'productVersions','[]'::jsonb));end if;
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1000000 or d->'roots' is distinct from roots then raise exception 'Invalid planning document or required roots';end if;
 for k in select jsonb_object_keys(d) loop if k not in ('roots','categories','goals','activities','reflections','questions','products','productVersions') then raise exception 'Unknown planning collection';end if;end loop;
 foreach k in array array['categories','goals','activities','reflections','questions','products','productVersions'] loop
  if jsonb_typeof(d->k) is distinct from 'array' or jsonb_array_length(d->k)>2000 then raise exception 'Invalid or oversized collection: %',k;end if;
  ids:=array[]::text[];
  for x in select value from jsonb_array_elements(d->k) loop
   if jsonb_typeof(x) is distinct from 'object' or coalesce(x->>'id','')='' or x->>'id'=any(ids) or octet_length(x::text)>65536 then raise exception 'Invalid or duplicate record';end if;
   ids:=array_append(ids,x->>'id');
   if coalesce(length(btrim(x->>'title')),0) not between 1 and 200 then raise exception 'Title required';end if;
   if k='categories' then
    if coalesce(x->>'root','') not in ('work','relationships','self','overhead') or x->>'id' in ('work','relationships','self','overhead') then raise exception 'Invalid category root or reserved identity';end if;
    if coalesce(x->>'parentId',x->>'root') not in ('work','relationships','self','overhead') and not exists(select 1 from jsonb_array_elements(d->'categories') c where c->>'id'=x->>'parentId' and c->>'root'=x->>'root') then raise exception 'Parent category must exist in the same root';end if;
    if coalesce(x->>'parentId',x->>'root') in ('work','relationships','self','overhead') and coalesce(x->>'parentId',x->>'root')<>x->>'root' then raise exception 'Category root mismatch';end if;
    if exists(with recursive chain as (select x->>'id' as id,coalesce(x->>'parentId',x->>'root') as parent,array[x->>'id'] as path,false as cycle,1 as depth union all select c->>'id',coalesce(c->>'parentId',c->>'root'),chain.path||(c->>'id'),c->>'id'=any(chain.path),chain.depth+1 from chain join jsonb_array_elements(d->'categories') c on c->>'id'=chain.parent where not chain.cycle and chain.depth<9) select 1 from chain where cycle or depth>7) then raise exception 'Category cycle or depth exceeds eight levels';end if;
   end if;
   if k='goals' then
    if coalesce(x->>'level','') not in ('compass','annual','quarterly','monthly','weekly','daily') or coalesce(x->>'status','') not in ('active','completed','archived') then raise exception 'Invalid goal';end if;
    if coalesce(x->>'parentId','')<>'' and (x->>'parentId'=x->>'id' or not exists(select 1 from jsonb_array_elements(d->'goals') g where g->>'id'=x->>'parentId' and array_position(array['compass','annual','quarterly','monthly','weekly','daily'],g->>'level')<array_position(array['compass','annual','quarterly','monthly','weekly','daily'],x->>'level'))) then raise exception 'Parent goal must belong to a higher level';end if;
   end if;
   if k='questions' then
    if coalesce(x->>'kind','') not in ('owner','investigable') or coalesce(x->>'status','') not in ('open','proposed','answered','validated','declined') or jsonb_typeof(x->'blocking') is distinct from 'boolean' or jsonb_typeof(x->'activityIds') is distinct from 'array' or jsonb_typeof(x->'goalIds') is distinct from 'array' then raise exception 'Invalid question';end if;
    if x->>'status'='proposed' and (x->>'kind'<>'investigable' or coalesce(length(btrim(x->>'proposedAnswer')),0)=0) then raise exception 'An investigable proposal needs an answer';end if;
    if x->>'status' in ('answered','validated') and coalesce(length(btrim(x->>'answer')),0)=0 and not(x->>'kind'='investigable' and coalesce(length(btrim(x->>'proposedAnswer')),0)>0) then raise exception 'An answer is required';end if;
    if exists(select 1 from jsonb_array_elements_text(x->'activityIds') ref where not exists(select 1 from jsonb_array_elements(d->'activities') as occurrences(entry_doc) where entry_doc->>'id'=ref)) or exists(select 1 from jsonb_array_elements_text(x->'goalIds') ref where not exists(select 1 from jsonb_array_elements(d->'goals') g where g->>'id'=ref)) then raise exception 'Question dependency not found';end if;
   end if;
   if k='productVersions' then
    if coalesce(x->>'stage','') not in ('draft','critique','revision')
       or jsonb_typeof(x->'content') is distinct from 'string' or length(btrim(x->>'content')) not between 1 and 12000
       or jsonb_typeof(x->'changes') is distinct from 'string' or length(x->>'changes')>2000
       or jsonb_typeof(x->'openIssues') is distinct from 'string' or length(x->>'openIssues')>2000
       or not exists(select 1 from jsonb_array_elements(d->'products') as products(p) where p->>'id'=x->>'productId') then raise exception 'Invalid work-product version';end if;
    select v into base_version from jsonb_array_elements(d->'productVersions') with ordinality as versions(v,i)
    where v->>'id'=x->>'baseVersionId' and v->>'productId'=x->>'productId' and i<array_length(ids,1) and v->>'stage'<>'critique';
    select v into critique_version from jsonb_array_elements(d->'productVersions') with ordinality as versions(v,i)
    where v->>'id'=x->>'critiqueVersionId' and v->>'productId'=x->>'productId' and i<array_length(ids,1) and v->>'stage'='critique' and v->>'baseVersionId'=x->>'baseVersionId';
    if (x->>'stage' in ('critique','revision') and base_version is null) or (x->>'stage'='revision' and critique_version is null)
       or (x->>'stage'='draft' and (coalesce(x->>'baseVersionId','')<>'' or coalesce(x->>'critiqueVersionId','')<>''))
       or (x->>'stage'='critique' and coalesce(x->>'critiqueVersionId','')<>'') then raise exception 'A critique needs its exact draft, and a revision needs its exact draft and critique';end if;
   end if;
   if k='products' then
    if not exists(select 1 from jsonb_array_elements(d->'productVersions') as versions(v) where v->>'productId'=x->>'id' and v->>'id'=x->>'currentVersionId' and v->>'stage'<>'critique')
       or (coalesce(x->>'readyVersionId','')<>'' and x->>'readyVersionId' is distinct from x->>'currentVersionId') then raise exception 'Invalid current or ready work-product version';end if;
   end if;
   if k='activities' then
    if coalesce(x->>'productId','')<>'' then
     select p into artifact from jsonb_array_elements(d->'products') as products(p) where p->>'id'=x->>'productId';
     if artifact is null or coalesce(x->>'productStage','') not in ('reference','critique','revision')
        or not exists(select 1 from jsonb_array_elements(d->'productVersions') as versions(v) where v->>'id'=x->>'baseVersionId' and v->>'productId'=x->>'productId' and v->>'stage'<>'critique')
        or (x->>'productStage'='revision' and not exists(select 1 from jsonb_array_elements(d->'productVersions') as versions(v) where v->>'id'=x->>'critiqueVersionId' and v->>'productId'=x->>'productId' and v->>'stage'='critique' and v->>'baseVersionId'=x->>'baseVersionId'))
        then raise exception 'Choose a saved work product, base version and applicable critique';end if;
    end if;
    if not pos_private.valid_date(x->>'date') or x->>'date' is null or coalesce(x->>'start','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or jsonb_typeof(x->'duration') is distinct from 'number' or (x->>'duration')::numeric<=0 or (x->>'duration')::numeric>1440 then raise exception 'Valid activity date, start and duration required';end if;
    if coalesce(x->>'categoryId','') not in ('work','relationships','self','overhead') and not exists(select 1 from jsonb_array_elements(d->'categories') c where c->>'id'=x->>'categoryId') then raise exception 'Every activity requires a taxonomy category';end if;
    if coalesce(x->>'status','') not in ('planned','doing','completed','blocked','cancelled') then raise exception 'Invalid activity state';end if;
    if x->>'status'='completed' and coalesce(length(btrim(x->>'result')),0)=0 then raise exception 'Describe the completed work';end if;
    if coalesce(x->>'goalId','')<>'' and not exists(select 1 from jsonb_array_elements(d->'goals') g where g->>'id'=x->>'goalId') then raise exception 'Goal not found';end if;
    if coalesce(x->>'recordId','')<>'' and not exists(select 1 from pos_companion.records r where owner_id=u and companion_id=cid and id::text=x->>'recordId' and kind in ('task','matter')) then raise exception 'Linked task or matter not found';end if;
   end if;
   if k='reflections' and (not pos_private.valid_date(x->>'from') or not pos_private.valid_date(x->>'to') or x->>'from' is null or x->>'to' is null or x->>'from'>x->>'to') then raise exception 'Valid reflection period required';end if;
  end loop;
 end loop;
 if exists(select 1 from jsonb_array_elements(current_row.document->'productVersions') as old(v)
      where not exists(select 1 from jsonb_array_elements(d->'productVersions') as incoming(v) where incoming.v=old.v))
 then raise exception 'Saved versions cannot be edited or removed. Add another version instead.';end if;
 select jsonb_set(d,'{activities}',coalesce(jsonb_agg(entry_doc || jsonb_build_object('title',coalesce((select r->>'name' from jsonb_array_elements(roots) r where r->>'id'=entry_doc->>'categoryId'),(select c->>'title' from jsonb_array_elements(d->'categories') c where c->>'id'=entry_doc->>'categoryId')),'taxonomyNamed',true) || case when coalesce((entry_doc->>'taxonomyNamed')::boolean,false)=false and coalesce(entry_doc->>'title','') not in ('','New activity') then jsonb_build_object('legacyTitle',entry_doc->>'title','note',concat_ws(E'\n\n',nullif(entry_doc->>'note',''),'Original assignment: '||(entry_doc->>'title'))) else '{}'::jsonb end),'[]'::jsonb)) into d from jsonb_array_elements(d->'activities') as occurrences(entry_doc);
 insert into pos_companion.planning values(u,cid,coalesce(current_row.revision,0)+1,d,now()) on conflict(owner_id,companion_id) do update set revision=excluded.revision,document=excluded.document,updated_at=excluded.updated_at returning * into current_row;
 insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id,request_document) values(u,cid,current_row.revision,d,req,p_request->'document');
 return jsonb_build_object('revision',current_row.revision,'document',d);
end $$;
revoke all on function public.pos_companion_plan_v1(jsonb) from public,anon;
grant execute on function public.pos_companion_plan_v1(jsonb) to authenticated;

create or replace function pos_companion.activity_scope(d jsonb, entry_id text) returns jsonb
language sql stable set search_path='' as $$
with recursive entry as (
 select v from jsonb_array_elements(d->'activities') as elements(v) where v->>'id'=entry_id
), goal_chain(v,depth) as (
 select g,1 from entry join lateral jsonb_array_elements(d->'goals') as elements(g) on g->>'id'=entry.v->>'goalId'
 union all
 select g,depth+1 from goal_chain join lateral jsonb_array_elements(d->'goals') as elements(g) on g->>'id'=goal_chain.v->>'parentId' where depth<6
), questions as (
 select q from jsonb_array_elements(d->'questions') as elements(q)
 where (q->'activityIds') ? entry_id or exists(select 1 from goal_chain g where (q->'goalIds') ? (g.v->>'id'))
)
select jsonb_build_object('entry',entry.v,
 'workProduct',(select jsonb_build_object('title',p->>'title','phase',entry.v->>'productStage',
   'base',(select ver from jsonb_array_elements(d->'productVersions') as versions(ver)
           where ver->>'productId'=p->>'id' and ver->>'id'=entry.v->>'baseVersionId'),
   'critique',(select ver from jsonb_array_elements(d->'productVersions') as versions(ver)
           where ver->>'productId'=p->>'id' and ver->>'id'=entry.v->>'critiqueVersionId' and entry.v->>'productStage'='revision'))
   from jsonb_array_elements(d->'products') as products(p) where p->>'id'=entry.v->>'productId'),
 'eligible',coalesce(entry.v->>'status' in ('planned','doing'),false)
   and (exists(select 1 from jsonb_array_elements(d->'roots') as elements(v) where v->>'id'=entry.v->>'categoryId')
     or exists(select 1 from jsonb_array_elements(d->'categories') as elements(v) where v->>'id'=entry.v->>'categoryId' and coalesce(v->>'archived','false')='false'))
   and not exists(select 1 from questions where q->>'blocking'='true' and q->>'status'<>'validated'),
 'goals',coalesce((select jsonb_agg(v order by depth) from goal_chain),'[]'::jsonb),
 'questions',coalesce((select jsonb_agg(q order by q->>'id') from questions),'[]'::jsonb),
 'reflections',coalesce((select jsonb_agg(v order by v->>'to' desc,v->>'id') from (
   select v from jsonb_array_elements(d->'reflections') as reflection(v)
   where (coalesce(v->>'goalId','')='' and coalesce(v->>'activityId','')='')
     or v->>'activityId'=entry_id or exists(select 1 from goal_chain g where g.v->>'id'=reflection.v->>'goalId')
   order by v->>'to' desc,v->>'id' limit 5) limited),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(v order by v->>'date' desc,v->>'start' desc,v->>'id') from (
   select v from jsonb_array_elements(d->'activities') as elements(v)
   where v->>'categoryId'=entry.v->>'categoryId' and v->>'id'<>entry_id
     and (v->>'date',v->>'start')<(entry.v->>'date',entry.v->>'start')
     and v->>'goalId' is not distinct from entry.v->>'goalId'
   order by v->>'date' desc,v->>'start' desc,v->>'id' limit 4) limited),'[]'::jsonb)
) from entry
$$;
revoke all on function pos_companion.activity_scope(jsonb,text) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
