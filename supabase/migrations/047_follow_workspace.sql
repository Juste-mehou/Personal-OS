-- Personal OS v0.9.102: a device can follow the owner's most recently changed cloud workspace.
-- Additive. Workspaces remember when they last changed and by which device; devices remember when
-- they last registered. `status` tells a device whether another of the owner's workspaces changed
-- more recently than the one it syncs (`elsewhere`); `list` carries each workspace's head and last
-- change. Existing installations: run as postgres in the Supabase SQL Editor.
begin;
alter table pos_private.workspaces add column if not exists last_change_at timestamptz, add column if not exists last_device_id uuid;
alter table pos_private.devices add column if not exists last_seen_at timestamptz;
-- Backfill from the newest entry logged in each workspace: an approximation that the next change replaces.
update pos_private.workspaces w set last_change_at=s.t from (
  select workspace_id, max((row_data->'payload'->>'loggedAt')::timestamptz) t from pos_private.records
  where not deleted and row_data->'payload'->>'loggedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' group by workspace_id) s
where s.workspace_id=w.id and w.last_change_at is null;
do $patch$
declare definition text; before text; after text;
begin
  definition := pg_get_functiondef('public.pos_sync_v1(jsonb)'::regprocedure);
  -- list: head and last change per workspace
  before := $s$jsonb_build_object('id',id,'label',label,'seeded',seeded) order by label$s$;
  after := $s$jsonb_build_object('id',id,'label',label,'seeded',seeded,'head',head::text,'lastChangeAt',last_change_at) order by label$s$;
  if (length(definition)-length(replace(definition,before,'')))/length(before) <> 1 then raise exception 'Unexpected sync function definition (list); no changes applied'; end if;
  definition := replace(definition,before,after);
  -- register: when the device was last seen
  before := $s$return jsonb_build_object('workspaceId',w,'epoch',ws.epoch,'seeded',ws.seeded);$s$;
  after := $s$update pos_private.devices set last_seen_at=now() where workspace_id=w and id=d;return jsonb_build_object('workspaceId',w,'epoch',ws.epoch,'seeded',ws.seeded);$s$;
  if (length(definition)-length(replace(definition,before,'')))/length(before) <> 1 then raise exception 'Unexpected sync function definition (register); no changes applied'; end if;
  definition := replace(definition,before,after);
  -- status: this workspace's last change, and the owner's workspace that changed more recently, if any
  before := $s$'protocolVersion',1,'maxMutations',1000,'maxBytes',2097152);end if;$s$;
  after := $s$'protocolVersion',1,'maxMutations',1000,'maxBytes',2097152,'lastChangeAt',ws.last_change_at,'elsewhere',(select jsonb_build_object('id',o.id,'label',o.label,'lastChangeAt',o.last_change_at) from pos_private.workspaces o where o.owner_id=uid and o.id<>w and o.seeded and o.last_change_at is not null and o.last_change_at>coalesce(ws.last_change_at,'-infinity'::timestamptz) order by o.last_change_at desc limit 1));end if;$s$;
  if (length(definition)-length(replace(definition,before,'')))/length(before) <> 1 then raise exception 'Unexpected sync function definition (status); no changes applied'; end if;
  definition := replace(definition,before,after);
  -- apply/seed: record the change
  before := $s$update pos_private.workspaces set head=ws.head,seeded=true where id=w;$s$;
  after := $s$update pos_private.workspaces set head=ws.head,seeded=true,last_change_at=case when jsonb_array_length(changed)>0 then now() else last_change_at end,last_device_id=case when jsonb_array_length(changed)>0 then d else last_device_id end where id=w;$s$;
  if (length(definition)-length(replace(definition,before,'')))/length(before) <> 1 then raise exception 'Unexpected sync function definition (apply); no changes applied'; end if;
  definition := replace(definition,before,after);
  execute definition;
end $patch$;
commit;
