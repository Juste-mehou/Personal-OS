-- 046: Anki in the OS syncs (v0.9.95, docs/ANKI.md).
-- Apply after 045. Redefines pos_private.validate_row exactly as in 045, allowing one more record
-- type, 'ankiRecord', in a new collection 'anki-v1': 'meta' (the collection's creation time and
-- rollover), 'deck:<id>', 'preset:<id>' (scheduling options), 'note:<id>' (a cloze or image
-- occlusion note) and 'card:<id>' (a card's schedule and its whole review history, so a card may
-- be up to 400 KB). Without this the server refuses them ("Invalid Anki record") and nothing else
-- from that device syncs either. Media bytes (images, sounds) are not records; they stay on the
-- device that imported them until a later migration adds a bucket for them.
-- Ownership and grants are unchanged by "create or replace". Safe to run more than once.
begin;
create or replace function pos_private.validate_row(r jsonb,old jsonb,seed boolean) returns void language plpgsql set search_path='' as $$
declare t text:=r->>'entityType'; p jsonb:=r->'payload'; k text:=r->'locator'->>'collection'; x jsonb;
begin
 if jsonb_typeof(r) is distinct from 'object' or r->>'scope' is distinct from 'account' or r->>'schemaVersion' is distinct from '1' or coalesce(r->>'id','')='' or length(r->>'id')>1024 then raise exception 'Invalid record envelope'; end if;
 if r ? 'key' or r ? 'workspaceId' or r ? 'credentials' then raise exception 'Invalid private fields'; end if;
 if t is null or t not in ('activity','activityDefinition','metricObservation','metricDefinition','goal','reflection','goalTimeline','goalsMetadata','compass','anchor','anchorRule','dailyFocus','budget','categoryAllocation','nodeNote','categoryNote','periodNote','place','stay','visit','recurrenceRule','referenceCalendar','setting','overflowAcknowledgement','upcomingFilter','timerSignal','expenseDefinition','expenseDefault','activityTemplate','spiritState','spiritJournal','ankiRecord','collectionStructure') then raise exception 'Unsupported record type: %',t; end if;
 if t='collectionStructure' then
  if r->>'id' not in ('taxonomy','expense-tax','metrics-tax','goals-v1','anchor-defaults','anchor-rules','daily-focus','default-entries','recur-rules','places-v1','stays-v1','visits-v1','budgets-v1','cat-budgets','node-notes','cat-notes','cat-period-notes','expense-default','reference-calendars','settings','overflow-ack','watch-list','timer-signal','spirit-v1','spirit-journal-v1','anki-v1') and r->>'id' !~ '^(m?log):[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Unsupported collection'; end if;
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
  when 'overflowAcknowledgement' then 'overflow-ack' when 'upcomingFilter' then 'watch-list' when 'timerSignal' then 'timer-signal' when 'expenseDefault' then 'expense-default' when 'spiritState' then 'spirit-v1' when 'spiritJournal' then 'spirit-journal-v1' when 'ankiRecord' then 'anki-v1'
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
 -- 025: Spirit's learned state. One record per device and kind, or one shared settings record.
 -- 045: also to-dos ('todo:<id>'), their shared bookkeeping ('todos-meta'), learned notes ('pref:<id>') and recorded answers ('arec:<id>').
 if t='spiritState' and (jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>200000
   or r->>'id'!~'^legacy:spirit-v1:(settings|(dismissed|unmuted|decisions):[A-Za-z0-9-]{1,64}|ledger:[0-9]{4}-[0-9]{2}-[0-9]{2}:[A-Za-z0-9-]{1,64}|rule:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(todo|pref|arec):[A-Za-z0-9-]{1,64}|todos-meta)$') then raise exception 'Invalid Spirit state'; end if;
 -- 027: Spirit's journal. One record per day and device, kept like the owner's own entries.
 if t='ankiRecord' and (jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>400000
   or r->>'id'!~'^legacy:anki-v1:(meta|(deck|preset|note|card):[A-Za-z0-9_.-]{1,80})$') then raise exception 'Invalid Anki record'; end if;
 if t='spiritJournal' and (jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'items') is distinct from 'array' or octet_length(p::text)>200000
   or r->>'id'!~'^legacy:spirit-journal-v1:[0-9]{4}-[0-9]{2}-[0-9]{2}:[A-Za-z0-9-]{1,64}$') then raise exception 'Invalid Spirit journal'; end if;
end $$;
notify pgrst,'reload schema';
commit;
