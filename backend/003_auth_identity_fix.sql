-- Existing installations only. Run as postgres in Supabase SQL Editor.
begin;
create or replace function pos_private.caller_uid() returns uuid
language sql stable security definer set search_path='' as $$ select auth.uid() $$;
revoke all on function pos_private.caller_uid() from public,anon,authenticated;
grant execute on function pos_private.caller_uid() to pos_sync_owner;
do $patch$
declare definition text;
begin
  definition := pg_get_functiondef('public.pos_sync_v1(jsonb)'::regprocedure);
  if position('auth.uid()' in definition) > 0 then
    execute replace(definition, 'auth.uid()', 'pos_private.caller_uid()');
  elsif position('pos_private.caller_uid()' in definition) = 0 then
    raise exception 'Unexpected sync function definition; no changes applied';
  end if;
end $patch$;
commit;
