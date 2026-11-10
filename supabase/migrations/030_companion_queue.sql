-- Apply after 029. Companions work through a list, not a calendar.
-- An entry is ready as soon as it is first in line (the worker already takes ready entries one at a
-- time, ordered by date then start, which the app now keeps as the list's order). It is skipped while
-- held (autoRun false), while it is a task still being drafted, and before its optional notBefore
-- ("YYYY-MM-DDTHH:MM", in the companion's timezone). There is no time window any more.
-- Every entry that was planned, not done and set to run on its own is put on hold once (the owner
-- resumes or removes them); each changed plan gets a new revision and a saved version.
begin;
create or replace function pos_companion.automatic_window(entry jsonb, tz text, at_time timestamptz)
returns boolean language sql stable set search_path='' as $$
 -- 030: a list, not a calendar (ready when first in line; held, drafts and notBefore respected)
 select coalesce(entry->'autoRun'='true'::jsonb
  and entry->>'status'='planned' and nullif(btrim(entry->>'note'),'') is not null
  and nullif(btrim(entry->>'result'),'') is null
  and not coalesce(entry->'taskDraft'='true'::jsonb,false)
  and case when nullif(entry->>'notBefore','') is null then true
           when (entry->>'notBefore')~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' and pos_private.valid_date(left(entry->>'notBefore',10))
             then at_time>=((entry->>'notBefore')::timestamp at time zone tz)
           else false end,false)
$$;
revoke all on function pos_companion.automatic_window(jsonb,text,timestamptz) from public,anon,authenticated;

with held as (
 select p.owner_id,p.companion_id,p.revision,
  jsonb_set(p.document,'{activities}',coalesce((select jsonb_agg(case when v->'autoRun'='true'::jsonb and v->>'status'='planned' and nullif(btrim(v->>'result'),'') is null
     then v||'{"autoRun":false,"heldOnSwitch":true}'::jsonb else v end order by i) from jsonb_array_elements(p.document->'activities') with ordinality as e(v,i)),'[]'::jsonb)) doc
 from pos_companion.planning p
 where exists(select 1 from jsonb_array_elements(p.document->'activities') v where v->'autoRun'='true'::jsonb and v->>'status'='planned' and nullif(btrim(v->>'result'),'') is null)
), saved as (
 update pos_companion.planning p set document=h.doc,revision=h.revision+1,updated_at=now()
 from held h where p.owner_id=h.owner_id and p.companion_id=h.companion_id
 returning p.owner_id,p.companion_id,p.revision,p.document
)
insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id)
select owner_id,companion_id,revision,document,gen_random_uuid() from saved;
commit;
