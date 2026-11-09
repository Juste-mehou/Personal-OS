-- Personal OS Stage 2B. Apply once as a project administrator.
-- Browser clients receive EXECUTE on one versioned, validated RPC only.
begin;
do $$ begin
 if not exists(select 1 from pg_roles where rolname='pos_sync_owner') then create role pos_sync_owner nologin nobypassrls; end if;
end $$;
-- Supabase's SQL Editor role is an administrator, not a PostgreSQL
-- superuser. It needs membership before assigning objects to this owner.
grant pos_sync_owner to current_user;
-- Required while assigning ownership of the public RPC. The function owner
-- does not retain permission to create additional public-schema objects.
grant usage, create on schema public to pos_sync_owner;
create schema if not exists pos_private authorization pos_sync_owner;
create table pos_private.owner_access(user_id uuid primary key);
create table pos_private.workspaces(id uuid primary key,owner_id uuid not null,label text not null,head bigint not null default 0,epoch uuid not null default gen_random_uuid(),seeded boolean not null default false);
create table pos_private.devices(workspace_id uuid references pos_private.workspaces on delete cascade,id uuid,label text not null,revoked boolean not null default false,primary key(workspace_id,id));
create table pos_private.records(workspace_id uuid references pos_private.workspaces on delete cascade,identity text,revision bigint not null,row_data jsonb,deleted boolean not null default false,primary key(workspace_id,identity));
create table pos_private.changes(workspace_id uuid references pos_private.workspaces on delete cascade,cursor bigint,rows_json jsonb not null,primary key(workspace_id,cursor));
create table pos_private.receipts(workspace_id uuid,device_id uuid,operation_id uuid,payload_hash text not null,outcome jsonb not null,primary key(workspace_id,device_id,operation_id));
create table pos_private.record_links(workspace_id uuid,source text,target text,kind text not null,primary key(workspace_id,source,target,kind));
do $$ declare t text; begin
 foreach t in array array['owner_access','workspaces','devices','records','changes','receipts','record_links'] loop
 execute format('alter table pos_private.%I owner to pos_sync_owner',t);
 execute format('alter table pos_private.%I enable row level security',t);
 end loop;
end $$;
revoke all on schema pos_private from public,anon,authenticated;
revoke all on all tables in schema pos_private from public,anon,authenticated;
-- Managed Supabase may not allow postgres to delegate auth-schema usage.
-- Keep this narrow identity helper owned by the installing administrator.
create function pos_private.caller_uid() returns uuid
language sql stable security definer set search_path='' as $$ select auth.uid() $$;
revoke all on function pos_private.caller_uid() from public,anon,authenticated;
grant execute on function pos_private.caller_uid() to pos_sync_owner;

create function pos_private.identity(r jsonb) returns text language sql immutable set search_path='' as $$ select jsonb_build_array(r->>'entityType',r->>'id')::text $$;
create function pos_private.valid_date(v text) returns boolean language plpgsql immutable set search_path='' as $$
begin
 if v is null or v!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false;end if;
 return to_char(v::date,'YYYY-MM-DD')=v;
 exception when others then return false;
end $$;
create function pos_private.validate_structure(v jsonb) returns void language plpgsql set search_path='' as $$
declare child record;
begin
 if v='null'::jsonb then return;end if;
 if jsonb_typeof(v)='array' then if jsonb_array_length(v)<>0 then raise exception 'Structure arrays must be empty';end if;return;end if;
 if jsonb_typeof(v) is distinct from 'object' then raise exception 'Structure cannot contain record values';end if;
 for child in select key,value from jsonb_each(v) loop
  if child.key in ('__proto__','prototype','constructor') then raise exception 'Invalid structure key';end if;
  perform pos_private.validate_structure(child.value);
 end loop;
end $$;
-- All authorization and record constraints are checked on the server, including
-- callers that bypass the shipped UI. Seed accepts legacy null durations only;
-- later updates may preserve them, but new commands cannot introduce them.
create function pos_private.validate_row(r jsonb,old jsonb,seed boolean) returns void language plpgsql set search_path='' as $$
declare t text:=r->>'entityType'; p jsonb:=r->'payload'; k text:=r->'locator'->>'collection'; x jsonb;
begin
 if jsonb_typeof(r) is distinct from 'object' or r->>'scope' is distinct from 'account' or r->>'schemaVersion' is distinct from '1' or coalesce(r->>'id','')='' or length(r->>'id')>1024 then raise exception 'Invalid record envelope'; end if;
 if r ? 'key' or r ? 'workspaceId' or r ? 'credentials' then raise exception 'Invalid private fields'; end if;
 if t is null or t not in ('activity','activityDefinition','metricObservation','metricDefinition','goal','reflection','goalTimeline','goalsMetadata','compass','anchor','anchorRule','dailyFocus','budget','categoryAllocation','nodeNote','categoryNote','periodNote','place','stay','visit','recurrenceRule','referenceCalendar','setting','overflowAcknowledgement','upcomingFilter','timerSignal','expenseDefinition','expenseDefault','activityTemplate','collectionStructure') then raise exception 'Unsupported record type: %',t; end if;
 if t='collectionStructure' then
  if r->>'id' not in ('taxonomy','expense-tax','metrics-tax','goals-v1','anchor-defaults','anchor-rules','daily-focus','default-entries','recur-rules','places-v1','stays-v1','visits-v1','budgets-v1','cat-budgets','node-notes','cat-notes','cat-period-notes','expense-default','reference-calendars','settings','overflow-ack','watch-list','timer-signal') and r->>'id' !~ '^(m?log):[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Unsupported collection'; end if;
  if not p ? 'scaffold' then raise exception 'Missing scaffold'; end if;
  perform pos_private.validate_structure(p->'scaffold');
  return;
 end if;
 if jsonb_typeof(r->'locator') is distinct from 'object' or jsonb_typeof(r->'locator'->'path') is distinct from 'array' or jsonb_array_length(r->'locator'->'path')>32 or jsonb_typeof(r->'locator'->'array') is distinct from 'boolean' then raise exception 'Invalid placement'; end if;
 if r ? 'shell' then perform pos_private.validate_structure(r->'shell');end if;
 if coalesce(k,'')='' or k like 'pos:%' or k in ('gist-settings','last-synced','timer-live','timer-vol','timer-ring','timer-tick','budget-hidden','visits-visibility','cal-color-mode') then raise exception 'Private/device collection cannot sync'; end if;

 if k is distinct from (case t
  when 'activityDefinition' then 'taxonomy' when 'expenseDefinition' then 'expense-tax' when 'metricDefinition' then 'metrics-tax'
  when 'goal' then 'goals-v1' when 'reflection' then 'goals-v1' when 'goalTimeline' then 'goals-v1' when 'goalsMetadata' then 'goals-v1' when 'compass' then 'goals-v1'
  when 'anchor' then 'anchor-defaults' when 'anchorRule' then 'anchor-rules' when 'dailyFocus' then 'daily-focus' when 'activityTemplate' then 'default-entries' when 'recurrenceRule' then 'recur-rules'
  when 'budget' then 'budgets-v1' when 'categoryAllocation' then 'cat-budgets' when 'nodeNote' then 'node-notes' when 'categoryNote' then 'cat-notes' when 'periodNote' then 'cat-period-notes'
  when 'place' then 'places-v1' when 'stay' then 'stays-v1' when 'visit' then 'visits-v1' when 'referenceCalendar' then 'reference-calendars' when 'setting' then 'settings'
  when 'overflowAcknowledgement' then 'overflow-ack' when 'upcomingFilter' then 'watch-list' when 'timerSignal' then 'timer-signal' when 'expenseDefault' then 'expense-default'
  when 'activity' then k when 'metricObservation' then k end) then raise exception 'Record is in the wrong collection';end if;
 if t='activity' and (k!~'^log:[0-9]{4}-[0-9]{2}-[0-9]{2}$' or r->'locator'->'path'<>'[]'::jsonb or r->'locator'->'array'<>'true'::jsonb or (p ? 'date' and p->>'date'<>substring(k from 5))) then raise exception 'Invalid activity placement';end if;
 if t='timerSignal' and p<>'null'::jsonb and jsonb_typeof(p) is distinct from 'object' then raise exception 'Invalid timer signal';end if;
 if t='place' and (jsonb_typeof(p->'name') is distinct from 'string' or length(trim(p->>'name'))=0) then raise exception 'A place needs a name';end if;
 if t='activity' and not pos_private.valid_date(coalesce(p->>'date',substring(k from 5))) then raise exception 'Invalid activity date';end if;
 if t='metricObservation' and not pos_private.valid_date(coalesce(p->>'date',substring(k from 6))) then raise exception 'Invalid observation date';end if;
 if t='stay' and (not pos_private.valid_date(p->>'startDate') or not pos_private.valid_date(p->>'endDate')) then raise exception 'Invalid stay dates';end if;
 if t='visit' and not pos_private.valid_date(p->>'date') then raise exception 'Invalid visit date';end if;
 if t='metricObservation' and (k!~'^mlog:[0-9]{4}-[0-9]{2}-[0-9]{2}$' or r->'locator'->'path'<>'[]'::jsonb or r->'locator'->'array'<>'true'::jsonb) then raise exception 'Invalid observation placement';end if;
 if t='setting' and (r->'locator'->'path'<>jsonb_build_array(r->>'id') or r->'locator'->'array'<>'false'::jsonb) then raise exception 'Invalid setting placement';end if;
 if t='categoryAllocation' and (r->'locator'->'path'<>jsonb_build_array(p->>'period',p->>'categoryId') or r->'locator'->'array'<>'false'::jsonb) then raise exception 'Invalid allocation placement';end if;
 if (r->'locator'->>'array')::boolean and (jsonb_typeof(r->'order') is distinct from 'number' or abs((r->>'order')::numeric)>1e15) then raise exception 'Invalid order'; end if;
 for x in select value from jsonb_array_elements(r->'locator'->'path') loop
  if jsonb_typeof(x) not in ('string','object') or (jsonb_typeof(x)='object' and (jsonb_typeof(x->'ref') is distinct from 'string' or jsonb_typeof((x->>'ref')::jsonb)<>'array')) or (jsonb_typeof(x)='string' and x#>>'{}' in ('__proto__','constructor','prototype')) then raise exception 'Invalid path'; end if;
 end loop;
 if jsonb_typeof(p)='object' and p ? 'id' and p->>'id' is distinct from r->>'id' then raise exception 'Payload ID mismatch';end if;
 if t in ('activity','metricObservation','activityDefinition','metricDefinition','goal','reflection','goalTimeline','goalsMetadata','compass','place','stay','visit','recurrenceRule','referenceCalendar','anchor','anchorRule','categoryAllocation') and jsonb_typeof(p) is distinct from 'object' then raise exception 'Record payload must be an object'; end if;
 if t='activity' then
  if jsonb_typeof(p->'activityId') is distinct from 'string' or coalesce(p->>'date',substring(k from 5))!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid activity'; end if;
  if jsonb_typeof(p->'durationMin') is distinct from 'number' or (p->>'durationMin')::numeric<0 then
   if not ((seed and p->'durationMin'='null'::jsonb) or (old is not null and old->'payload'->'durationMin'=p->'durationMin')) then raise exception 'Duration must be nonnegative'; end if;
  end if;
  if p ? 'cost' and p->'cost'<>'null'::jsonb and jsonb_typeof(p->'cost') is distinct from 'number' then raise exception 'Invalid cost'; end if;
 end if;
 if t='metricObservation' and (jsonb_typeof(p->'metricId') is distinct from 'string' or jsonb_typeof(p->'value') is distinct from 'number') then raise exception 'Invalid observation'; end if;
 if t='categoryAllocation' and (jsonb_typeof(p->'amount') is distinct from 'number' or jsonb_typeof(p->'categoryId') is distinct from 'string' or jsonb_typeof(p->'period') is distinct from 'string') then raise exception 'Invalid allocation'; end if;
 if t='setting' and (jsonb_typeof(p) is distinct from 'string' or r->>'id'<>'dayStart' or (p#>>'{}')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'Unsupported shared setting'; end if;
 if t='stay' and (jsonb_typeof(p->'placeId') is distinct from 'string' or coalesce(p->>'startDate','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(p->>'endDate','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p->>'endDate'<p->>'startDate') then raise exception 'Invalid stay'; end if;
 if t='visit' then
  if coalesce(p->>'timeMode','') not in ('date','activity','custom') or coalesce(p->>'date','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or jsonb_typeof(p->'entryIds') is distinct from 'array' then raise exception 'Invalid visit'; end if;
  if p->>'timeMode'<>'date' and jsonb_array_length(p->'entryIds')=0 then raise exception 'Timed visits require linked activities'; end if;
  if p->>'timeMode'='custom' and (jsonb_typeof(p->'intervals') is distinct from 'array' or jsonb_array_length(p->'intervals')=0) then raise exception 'Custom visit requires intervals'; end if;
  for x in select value from jsonb_array_elements(coalesce(p->'intervals','[]'::jsonb)) loop
   if jsonb_typeof(x->'start') is distinct from 'number' or (x->>'start')::numeric<0 or (x->'end'<>'null'::jsonb and (jsonb_typeof(x->'end') is distinct from 'number' or (x->>'end')::numeric<(x->>'start')::numeric)) then raise exception 'Invalid visit interval'; end if;
  end loop;
 end if;
 if t='recurrenceRule' and (coalesce(p->>'unit','') not in ('day','week','month','quarter') or jsonb_typeof(p->'interval') is distinct from 'number' or (p->>'interval')::numeric<1 or (p->>'interval')::numeric<>trunc((p->>'interval')::numeric)) then raise exception 'Invalid recurrence'; end if;
 if t='referenceCalendar' and (coalesce(p->>'url','')!~'^https?://' or jsonb_typeof(p->'name') is distinct from 'string') then raise exception 'Invalid calendar'; end if;
end $$;
create function pos_private.validate_links(w uuid) returns void language plpgsql set search_path='' as $$
declare rec record; p jsonb; ref jsonb; target text; t text;
begin
 delete from pos_private.record_links where workspace_id=w;
 for rec in select identity,row_data from pos_private.records where workspace_id=w and not deleted loop
  p:=rec.row_data->'payload';t:=rec.row_data->>'entityType';
  for ref in select value from jsonb_array_elements(coalesce(rec.row_data->'locator'->'path','[]'::jsonb)) where value ? 'ref' loop
   target:=(ref->>'ref')::jsonb::text;
   if exists(select 1 from pos_private.records r where r.workspace_id=w and r.identity=target and not r.deleted and r.row_data->'locator'->>'collection'<>rec.row_data->'locator'->>'collection') then raise exception 'Parent belongs to another collection';end if;
   insert into pos_private.record_links values(w,rec.identity,target,'parent') on conflict do nothing;
  end loop;
  if t='activity' then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('activityDefinition',p->>'activityId')::text,'reference') on conflict do nothing; end if;
  if t='metricObservation' then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('metricDefinition',p->>'metricId')::text,'reference') on conflict do nothing; end if;
  if t in ('stay','visit') then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('place',p->>'placeId')::text,'reference') on conflict do nothing; end if;
  if t='visit' then
   if p->>'stayId' is not null then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('stay',p->>'stayId')::text,'reference') on conflict do nothing;end if;
   for ref in select value from jsonb_array_elements(p->'entryIds') loop
    target:=jsonb_build_array('activity',ref#>>'{}')::text;
    insert into pos_private.record_links values(w,rec.identity,target,'reference') on conflict do nothing;
    if exists(select 1 from pos_private.records where workspace_id=w and identity=target and not deleted and coalesce(row_data->'payload'->>'date',substring(row_data->'locator'->>'collection' from 5))<>p->>'date') then raise exception 'Visit activity belongs to another day';end if;
   end loop;
  end if;
  if t='goal' and p->>'parentId'='compass' then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('compass','compass')::text,'parent') on conflict do nothing;end if;
  if t='goal' and p->>'parentId' is not null and p->>'parentId'<>'compass' then insert into pos_private.record_links values(w,rec.identity,jsonb_build_array('goal',p->>'parentId')::text,'parent') on conflict do nothing;end if;
 end loop;
 if exists(select 1 from pos_private.record_links l left join pos_private.records r on r.workspace_id=l.workspace_id and r.identity=l.target and not r.deleted where l.workspace_id=w and r.identity is null) then raise exception 'A referenced record is missing';end if;
 if exists(with recursive walk(source,target,path,cycle) as (
  select l.source,l.target,array[l.source,l.target],l.source=l.target from pos_private.record_links l where l.workspace_id=w and l.kind='parent'
  union all select a.source,b.target,a.path||b.target,b.target=any(a.path) from walk a join pos_private.record_links b on b.workspace_id=w and b.source=a.target and b.kind='parent' where not a.cycle and cardinality(a.path)<65
 ) select 1 from walk where cycle or cardinality(path)>=65) then raise exception 'Record hierarchy contains a cycle';end if;
end $$;

create function public.pos_sync_v1(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=pos_private.caller_uid(); action text:=p_request->>'action'; w uuid; d uuid; ws pos_private.workspaces; request jsonb; hash text; op uuid; old pos_private.records; mut jsonb; row jsonb; record_identity text; revisions jsonb:='[]'; conflicts jsonb:='[]'; changed_items jsonb[]:='{}'; changed jsonb:='[]'; receipt jsonb; applied_cursor bigint; target bigint; page jsonb; snap jsonb; snap_text text; seen text[]:='{}'; prior text;
begin
 if uid is null or not exists(select 1 from pos_private.owner_access where user_id=uid) then raise exception 'Workspace access is not enabled for this account' using errcode='42501';end if;
 if p_request->>'protocolVersion' is distinct from '1' then raise exception 'Unsupported sync protocol';end if;
 if action='list' then return jsonb_build_object('workspaces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'seeded',seeded) order by label) from pos_private.workspaces where owner_id=uid),'[]'));end if;
 w:=(p_request->>'workspaceId')::uuid;d:=(p_request->>'deviceId')::uuid;
 if action='create' then
  insert into pos_private.workspaces(id,owner_id,label) values(w,uid,left(coalesce(p_request->>'label','Personal OS'),120)) on conflict do nothing;
 end if;
 select * into ws from pos_private.workspaces where id=w for update;
 if not found or ws.owner_id<>uid then raise exception 'Workspace not owned by this account' using errcode='42501';end if;
 if action in ('register','create') then
  insert into pos_private.devices(workspace_id,id,label) values(w,d,left(coalesce(p_request->>'deviceLabel','Browser'),120)) on conflict(workspace_id,id) do update set label=excluded.label where not pos_private.devices.revoked;
  if exists(select 1 from pos_private.devices where workspace_id=w and id=d and revoked) then raise exception 'Device access revoked' using errcode='42501';end if;
  return jsonb_build_object('workspaceId',w,'epoch',ws.epoch,'seeded',ws.seeded);
 end if;
 if not exists(select 1 from pos_private.devices where workspace_id=w and id=d and not revoked) then raise exception 'Device not registered or revoked' using errcode='42501';end if;
 if action='status' then return jsonb_build_object('epoch',ws.epoch,'head',ws.head::text,'seeded',ws.seeded,'protocolVersion',1,'maxMutations',1000,'maxBytes',2097152);end if;
 if action='revoke' then update pos_private.devices set revoked=true where workspace_id=w and id=(p_request->>'revokeDeviceId')::uuid;return jsonb_build_object('ok',true);end if;
 if action='snapshot' then
  select coalesce(jsonb_agg(jsonb_build_object('identity',r.identity,'revision',r.revision::text,'row',r.row_data,'deleted',r.deleted) order by r.identity),'[]') into snap from pos_private.records r where r.workspace_id=w;
  snap_text:=snap::text;
  return jsonb_build_object('epoch',ws.epoch,'cursor',ws.head::text,'recordsJson',snap_text,'checksum',encode(sha256(convert_to(snap_text,'UTF8')),'hex'));
 end if;
 if p_request->>'epoch' is distinct from ws.epoch::text then return jsonb_build_object('status','epoch-changed','epoch',ws.epoch);end if;
 if action='pull' then
  if coalesce(p_request->>'cursor','')!~'^[0-9]+$' or coalesce(p_request->>'target',ws.head::text)!~'^[0-9]+$' then raise exception 'Invalid cursor';end if;
  applied_cursor:=(p_request->>'cursor')::bigint;target:=coalesce((p_request->>'target')::bigint,ws.head);
  if applied_cursor>target or target>ws.head then raise exception 'Invalid cursor range';end if;
  select coalesce(jsonb_agg(jsonb_build_object('cursor',c.cursor::text,'rows',rows_json) order by c.cursor),'[]'),coalesce(max(c.cursor),applied_cursor) into page,applied_cursor from (select * from pos_private.changes where workspace_id=w and pos_private.changes.cursor>applied_cursor and pos_private.changes.cursor<=target order by pos_private.changes.cursor limit least(greatest(coalesce((p_request->>'limit')::int,25),1),100)) c;
  return jsonb_build_object('status','ok','groups',page,'nextCursor',applied_cursor::text,'target',target::text,'hasMore',applied_cursor<target,'epoch',ws.epoch);
 end if;
 if action not in ('apply','seed') then raise exception 'Unsupported action';end if;
 if jsonb_typeof(p_request->'operationJson') is distinct from 'string' then raise exception 'Missing operation';end if;
 if octet_length(p_request->>'operationJson')>(case when action='seed' then 8388608 else 2097152 end) then raise exception 'Operation exceeds size limit';end if;
 hash:=encode(sha256(convert_to(p_request->>'operationJson','UTF8')),'hex');
 if hash is distinct from p_request->>'payloadHash' then raise exception 'Payload checksum mismatch';end if;
 request:=(p_request->>'operationJson')::jsonb;op:=(request->>'operationId')::uuid;
 if request->>'workspaceId' is distinct from w::text or request->>'deviceId' is distinct from d::text or request->>'epoch' is distinct from ws.epoch::text then raise exception 'Invalid operation record_identity';end if;
 select outcome,payload_hash into receipt,prior from pos_private.receipts where workspace_id=w and device_id=d and operation_id=op;
 if found then if prior<>hash then raise exception 'Operation ID reused with different content';end if;return receipt;end if;
 if jsonb_typeof(request->'mutations') is distinct from 'array' or jsonb_array_length(request->'mutations')>(case when action='seed' then 10000 else 1000 end) then raise exception 'Invalid mutation count';end if;
 if action='seed' and ws.seeded then raise exception 'Workspace has already been initialized';end if;
 if action='apply' and not ws.seeded then raise exception 'Workspace needs initial seed';end if;
 for mut in select value from jsonb_array_elements(request->'mutations') loop
  if not (mut ? 'row' and mut ? 'expectedRevision') or coalesce(mut->>'id','')='' or coalesce(mut->>'entityType','')='' then raise exception 'Incomplete mutation';end if;
  record_identity:=jsonb_build_array(mut->>'entityType',mut->>'id')::text;
  if record_identity=any(seen) then raise exception 'Repeated record mutation';end if;seen:=array_append(seen,record_identity);
  select * into old from pos_private.records where workspace_id=w and pos_private.records.identity=record_identity;
  if mut->'expectedRevision'='null'::jsonb then
   if old.identity is not null and not (not old.deleted and old.row_data=mut->'row') then conflicts:=conflicts||jsonb_build_array(jsonb_build_object('identity',record_identity,'revision',old.revision::text,'row',old.row_data,'deleted',old.deleted));end if;
  elsif coalesce(mut->>'expectedRevision','')!~'^[0-9]+$' then raise exception 'Invalid expected revision';
  elsif old.identity is null or old.revision<>(mut->>'expectedRevision')::bigint then conflicts:=conflicts||jsonb_build_array(jsonb_build_object('identity',record_identity,'revision',old.revision::text,'row',old.row_data,'deleted',coalesce(old.deleted,true)));end if;
 end loop;
 if jsonb_array_length(conflicts)>0 then
  receipt:=jsonb_build_object('status','conflict','records',conflicts,'cursor',ws.head::text,'epoch',ws.epoch);
  insert into pos_private.receipts values(w,d,op,hash,receipt);return receipt;
 end if;
 for mut in select value from jsonb_array_elements(request->'mutations') loop
  record_identity:=jsonb_build_array(mut->>'entityType',mut->>'id')::text;row:=mut->'row';
  select * into old from pos_private.records where workspace_id=w and pos_private.records.identity=record_identity;
  if row<>'null'::jsonb then
   if pos_private.identity(row)<>record_identity then raise exception 'Record record_identity mismatch';end if;
   perform pos_private.validate_row(row,old.row_data,action='seed');
  end if;
  if old.identity is not null and ((old.deleted and row='null'::jsonb) or (not old.deleted and old.row_data=row)) then
   revisions:=revisions||jsonb_build_array(jsonb_build_object('identity',record_identity,'revision',old.revision::text,'row',old.row_data,'deleted',old.deleted));continue;
  end if;
  if old.identity is null and row='null'::jsonb then raise exception 'Cannot delete an absent record';end if;
  insert into pos_private.records values(w,record_identity,coalesce(old.revision,0)+1,case when row='null'::jsonb then old.row_data else row end,row='null'::jsonb)
   on conflict(workspace_id,identity) do update set revision=excluded.revision,row_data=excluded.row_data,deleted=excluded.deleted;
  select * into old from pos_private.records where workspace_id=w and pos_private.records.identity=record_identity;
  changed_items:=array_append(changed_items,jsonb_build_object('identity',record_identity,'revision',old.revision::text,'row',old.row_data,'deleted',old.deleted));
 end loop;
 changed:=to_jsonb(changed_items);
 perform pos_private.validate_links(w);
 if jsonb_array_length(changed)>0 then ws.head:=ws.head+1;insert into pos_private.changes values(w,ws.head,changed);end if;
 update pos_private.workspaces set head=ws.head,seeded=true where id=w;
 receipt:=jsonb_build_object('status','accepted','records',revisions||changed,'cursor',ws.head::text,'epoch',ws.epoch);
 insert into pos_private.receipts values(w,d,op,hash,receipt);return receipt;
end $$;
alter function pos_private.valid_date(text) owner to pos_sync_owner;
alter function pos_private.validate_structure(jsonb) owner to pos_sync_owner;
alter function pos_private.identity(jsonb) owner to pos_sync_owner;
alter function pos_private.validate_row(jsonb,jsonb,boolean) owner to pos_sync_owner;
alter function pos_private.validate_links(uuid) owner to pos_sync_owner;
alter function public.pos_sync_v1(jsonb) owner to pos_sync_owner;
revoke all on all functions in schema pos_private from public,anon,authenticated;
revoke all on function public.pos_sync_v1(jsonb) from public,anon;
grant execute on function public.pos_sync_v1(jsonb) to authenticated;
revoke create on schema public from pos_sync_owner;
alter function public.pos_sync_v1(jsonb) set statement_timeout = '20s';
notify pgrst, 'reload schema';
commit;
