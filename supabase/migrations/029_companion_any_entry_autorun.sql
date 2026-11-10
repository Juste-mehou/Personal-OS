-- Apply after 028. Any entry ticked "Run automatically at its time" starts in its window, not only
-- entries that came from an approved plan draft. Everything else about an automatic start is
-- unchanged: planned, a note, no result yet, its activity in the taxonomy, no blocking question,
-- the routine on, within the limits, one run at a time.
begin;
create or replace function pos_companion.automatic_window(entry jsonb, tz text, at_time timestamptz)
returns boolean language sql stable set search_path='' as $$
 -- 029: no longer requires sourcePlanningRunId (any entry the owner ticked may run on its own)
 select coalesce(entry->'autoRun'='true'::jsonb
  and entry->>'status'='planned' and nullif(btrim(entry->>'note'),'') is not null
  and nullif(btrim(entry->>'result'),'') is null
  and at_time>=((entry->>'date')::date+(entry->>'start')::time) at time zone tz
  and at_time<(((entry->>'date')::date+(entry->>'start')::time) at time zone tz)
    +make_interval(mins=>ceil((entry->>'duration')::numeric)::integer),false)
$$;
revoke all on function pos_companion.automatic_window(jsonb,text,timestamptz) from public,anon,authenticated;
commit;
