-- 054: a cloud workspace can be a backup (v0.9.162, docs/Personal_OS_Architecture.md §11.62).
-- An older cloud workspace stays on the server but no device works in it any more: `status` always sends a device
-- that is on it to the live workspace changed last, and never names it to a device that is not. `list` says which
-- are backups. Two new actions of pos_sync_v1, `archive` and `unarchive`, for the owner; the last live workspace
-- cannot become a backup. Nothing is deleted, and a device's last unsent changes are still accepted.
-- The last statement makes the owner's old copy, "personal-os-2026-11-08 (1)", a backup (asked for on 2026-12-28).
-- To take it back: update pos_private.workspaces set archived_at=null where id='2dfddfb1-fd49-4f54-ac2a-8f7502abc4d8';
-- Apply after 053, as postgres in the SQL Editor. Safe to run more than once.
begin;
alter table pos_private.workspaces add column if not exists archived_at timestamptz;
do $patch$
declare definition text; step text[]; steps text[][]:=array[
 [$s$'lastChangeAt',last_change_at) order by label$s$,
  $s$'lastChangeAt',last_change_at,'archivedAt',archived_at) order by label$s$],
 [$s$if not exists(select 1 from pos_private.devices where workspace_id=w and id=d and not revoked) then raise exception 'Device not registered or revoked'$s$,
  $s$if action in ('archive','unarchive') then
  perform pg_advisory_xact_lock(hashtextextended(uid::text,54));
  if action='archive' and not exists(select 1 from pos_private.workspaces o where o.owner_id=uid and o.id<>w and o.seeded and o.archived_at is null) then raise exception 'This is the only live workspace';end if;
  update pos_private.workspaces set archived_at=case when action='archive' then coalesce(archived_at,now()) end where id=w;return jsonb_build_object('ok',true);
 end if;
 if not exists(select 1 from pos_private.devices where workspace_id=w and id=d and not revoked) then raise exception 'Device not registered or revoked'$s$],
 [$s$'lastChangeAt',ws.last_change_at,'elsewhere',$s$,
  $s$'lastChangeAt',ws.last_change_at,'archived',ws.archived_at is not null,'elsewhere',$s$],
 [$s$o.last_change_at is not null and o.last_change_at>coalesce(ws.last_change_at,'-infinity'::timestamptz)$s$,
  $s$o.archived_at is null and (ws.archived_at is not null or o.last_change_at>coalesce(ws.last_change_at,'-infinity'::timestamptz))$s$],
 [$s$order by o.last_change_at desc limit 1$s$,$s$order by o.last_change_at desc nulls last limit 1$s$]];
begin
 definition:=pg_get_functiondef('public.pos_sync_v1(jsonb)'::regprocedure);
 if position('archived_at' in definition)=0 then
  foreach step slice 1 in array steps loop
   if (length(definition)-length(replace(definition,step[1],'')))/length(step[1])<>1 then raise exception 'Unexpected sync function definition (%); no changes applied',step[1];end if;
   definition:=replace(definition,step[1],step[2]);
  end loop;
  execute definition;
 end if;
end $patch$;
update pos_private.workspaces b set archived_at=now() where b.id='2dfddfb1-fd49-4f54-ac2a-8f7502abc4d8' and b.archived_at is null
 and exists(select 1 from pos_private.workspaces o where o.owner_id=b.owner_id and o.id<>b.id and o.seeded and o.archived_at is null);
commit;
