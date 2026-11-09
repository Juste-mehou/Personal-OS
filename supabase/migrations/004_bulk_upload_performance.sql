-- Existing installations: run as postgres. Retains data, owner, grants and RLS.
begin;
create or replace function public.pos_sync_v1(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
alter function public.pos_sync_v1(jsonb) set statement_timeout = '20s';
notify pgrst, 'reload schema';
commit;
