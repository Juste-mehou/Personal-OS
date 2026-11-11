-- 037: editing the plan does not stop work.
-- Before, any save of a companion's plan (an edit to any task, a reorder, an added task) changed its
-- revision, and a run whose plan revision had changed was refused before it started, or its result
-- was not written to its task. Now only the task being run is checked: it must still be there and
-- runnable. Its result is written to the task as it is now. If the owner changed that task's note
-- while it ran, a second pass is added in its place in the list.
-- Also: a run that ended waiting on the owner holds its task only for that attempt, so Try again works.
-- And: the plan keeps a "seen" collection (results seen, drafted plans declined), shared by all devices.
begin;
create or replace function pos_companion.attempted(owner uuid,companion uuid,entry jsonb) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from pos_companion.runs z where z.owner_id=owner and z.companion_id=companion
  and (z.trigger_key=pos_companion.attempt_key(entry)
   or (z.activity_id=entry->>'id' and z.state='waiting_for_owner'
       and case when coalesce(entry->>'attemptAt','')~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?Z$'
                then z.created_at>=(entry->>'attemptAt')::timestamptz else true end)))
$$;
revoke all on function pos_companion.attempted(uuid,uuid,jsonb) from public,anon,authenticated;
create or replace function public.pos_companion_worker_v1(p_request jsonb) returns jsonb
 -- 037: an edit to the plan does not stop work; only the task being run is checked
language plpgsql security definer set search_path='' set statement_timeout='15s' as $$
declare a text:=p_request->>'action';r pos_companion.runs;s pos_companion.work_settings;c pos_companion.companions;acc pos_companion.work_accounts;
 data jsonb;selected jsonb:='[]';item jsonb;prior jsonb;watermark bigint;reserved integer;dayused bigint;monthused bigint;token uuid;outcome jsonb;proposal jsonb;k text;mid uuid;rid uuid;title text;payload jsonb;charge integer;refs jsonb;created integer:=0;executor text:=coalesce(p_request->>'executorId','cloud');catalog jsonb;profile jsonb;focus_matter uuid;plan pos_companion.planning;scope jsonb;entry_doc jsonb;next_doc jsonb;result_text text;draft jsonb;candidate jsonb;doc jsonb;due record; chosen text; local_now timestamp; review_day date; review_start date;
begin
 -- EXECUTE is granted only to service_role; never to a browser or anon.
 if executor!~'^[a-z0-9_-]{1,40}$' then raise exception 'Invalid executor';end if;
 if a='dispatch' then
  catalog:=coalesce(p_request->'profiles',jsonb_build_object('cloud.openai',jsonb_build_object('provider','openai','model',p_request->>'model')));
  if jsonb_typeof(catalog) is distinct from 'object' or octet_length(catalog::text)>20000 then raise exception 'Invalid catalog';end if;
  insert into pos_companion.executors values(executor,now(),(p_request->>'ready')::boolean,catalog) on conflict(id) do update set last_seen=excluded.last_seen,ready=excluded.ready,profiles=excluded.profiles;
  insert into pos_companion.worker_health(id,last_seen,ready,model,error) values(1,now(),(p_request->>'ready')::boolean,left(p_request->>'model',120),left(p_request->>'error',300)) on conflict(id) do update set last_seen=excluded.last_seen,ready=excluded.ready,model=excluded.model,error=excluded.error;
  -- Do not repeat a possibly paid call after lease expiry. Preserve reservation.
  update pos_companion.runs set state='failed',error='Worker interrupted after reservation. Cost may have been incurred; no automatic paid retry.',lease=null,lease_until=null,updated_at=now() where state='generating' and lease_until<now();
  if (p_request->>'ready')::boolean then
   -- Use the same owner and plan locks as manual runs. A competing request
   -- wins safely; this tick can revisit the entry while its window is open.
   for due in
    select w.owner_id,w.companion_id
    from pos_companion.work_settings w
    join pos_companion.companions companion_row on companion_row.owner_id=w.owner_id and companion_row.id=w.companion_id
    join pos_companion.planning p on p.owner_id=w.owner_id and p.companion_id=w.companion_id
    where w.enabled and companion_row.config->>'status'<>'paused' and catalog->w.provider_profile->>'automaticActivities'='true'
      and exists(select 1 from pos_private.owner_access x where x.user_id=w.owner_id)
      and not exists(select 1 from pos_companion.runs z where z.owner_id=w.owner_id and z.companion_id=w.companion_id and z.state in ('queued','generating','checkpointed'))
      and exists(select 1 from jsonb_array_elements(p.document->'activities') as entries(v)
        where pos_companion.automatic_window(v,companion_row.config->>'timezone',now())
        and pos_companion.activity_scope(p.document,v->>'id')->>'eligible'='true'
        and not pos_companion.attempted(w.owner_id,w.companion_id,v))
    order by w.owner_id,w.companion_id limit 20
   loop
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text,1705)) then continue;end if;
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text||due.companion_id::text,12)) then continue;end if;
    select * into s from pos_companion.work_settings where owner_id=due.owner_id and companion_id=due.companion_id;
    select * into c from pos_companion.companions where owner_id=due.owner_id and id=due.companion_id;
    select * into plan from pos_companion.planning where owner_id=due.owner_id and companion_id=due.companion_id;
    chosen:=s.provider_profile;
    if s.enabled is distinct from true or c.config->>'status'='paused' or catalog->chosen->>'automaticActivities' is distinct from 'true'
       or not exists(select 1 from pos_private.owner_access x where x.user_id=due.owner_id)
       or exists(select 1 from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id and z.state in ('queued','generating','checkpointed')) then continue;end if;
    select v into candidate from jsonb_array_elements(plan.document->'activities') as entries(v)
      where pos_companion.automatic_window(v,c.config->>'timezone',now())
      and pos_companion.activity_scope(plan.document,v->>'id')->>'eligible'='true'
      and not pos_companion.attempted(due.owner_id,due.companion_id,v)
      order by v->>'date',v->>'start',v->>'id' limit 1;
    if candidate is null then continue;end if;
    insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,activity_id,planning_revision)
     values(due.owner_id,due.companion_id,pos_companion.attempt_key(candidate),chosen,executor,candidate->>'id',plan.revision) on conflict do nothing;
   end loop;
   -- One draft attempt per local day, shared with the manual draft action.
   for due in
    select w.owner_id,w.companion_id
    from pos_companion.work_settings w
    join pos_companion.companions v on v.owner_id=w.owner_id and v.id=w.companion_id
    join pos_companion.planning p on p.owner_id=w.owner_id and p.companion_id=w.companion_id
    where w.enabled and w.daily_review_time is not null and v.config->>'status'<>'paused'
      and catalog->w.provider_profile->>'planningDrafts'='true'
      and pos_companion.review_due(now() at time zone (v.config->>'timezone'),w.daily_review_time,w.day_start)
      and exists(select 1 from pos_private.owner_access x where x.user_id=w.owner_id)
      and exists(select 1 from jsonb_array_elements(p.document->'goals') as goals(g) where g->>'status'='active')
      and not exists(select 1 from pos_companion.runs z where z.owner_id=w.owner_id and z.companion_id=w.companion_id
        and (z.state in ('queued','generating','checkpointed') or z.draft_day=pos_companion.logical_day((now() at time zone (v.config->>'timezone'))::date,(now() at time zone (v.config->>'timezone'))::time,w.day_start)+1))
    order by w.daily_review_time,w.owner_id,w.companion_id limit 20
   loop
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text,1705)) then continue;end if;
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text||due.companion_id::text,12)) then continue;end if;
    select * into s from pos_companion.work_settings where owner_id=due.owner_id and companion_id=due.companion_id;
    select * into c from pos_companion.companions where owner_id=due.owner_id and id=due.companion_id;
    select * into plan from pos_companion.planning where owner_id=due.owner_id and companion_id=due.companion_id;
    local_now:=now() at time zone (c.config->>'timezone');
    review_day:=pos_companion.logical_day(local_now::date,local_now::time,s.day_start);
    chosen:=s.provider_profile;
    if s.enabled is distinct from true or not pos_companion.review_due(local_now,s.daily_review_time,s.day_start) or c.config->>'status'='paused'
       or catalog->chosen->>'planningDrafts' is distinct from 'true'
       or not exists(select 1 from pos_private.owner_access x where x.user_id=due.owner_id)
       or not exists(select 1 from jsonb_array_elements(plan.document->'goals') as goals(g) where g->>'status'='active')
       or exists(select 1 from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id
        and (z.state in ('queued','generating','checkpointed') or z.draft_day=review_day+1)) then continue;end if;
    insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,planning_revision,draft_day)
      values(due.owner_id,due.companion_id,'daily-review:'||review_day::text,chosen,executor,plan.revision,review_day+1) on conflict do nothing;
   end loop;
   for s in select w.* from pos_companion.work_settings w join pos_companion.companions v on v.owner_id=w.owner_id and v.id=w.companion_id where w.enabled and w.scheduled and w.next_run<=now() and v.config->>'status'<>'paused' order by w.next_run limit 20 for update of w skip locked loop
    if exists(select 1 from pos_private.owner_access where user_id=s.owner_id) then
     insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,target_id) select s.owner_id,s.companion_id,'scheduled:'||s.next_run::text,pos_companion.resolve_profile(s.owner_id,s.companion_id,s.target_id),split_part(pos_companion.resolve_profile(s.owner_id,s.companion_id,s.target_id),'.',1),s.target_id where not exists(select 1 from pos_companion.runs where owner_id=s.owner_id and companion_id=s.companion_id and state in ('queued','generating','checkpointed')) on conflict do nothing;
    end if;
    update pos_companion.work_settings set next_run=pos_companion.next_slot(s.local_time,s.timezone,s.days,now()) where owner_id=s.owner_id and companion_id=s.companion_id;
   end loop;
  end if;return jsonb_build_object('ok',true);
 elsif a='claim' then
  select * into r from pos_companion.runs where executor_id=executor and state in ('queued','checkpointed') and (lease_until is null or lease_until<now()) and (activity_id is null or p_request->'profiles'->provider_profile->>'activityRuns'='true') and (draft_day is null or p_request->'profiles'->provider_profile->>'planningDrafts'='true') and (week_start is null or p_request->'profiles'->provider_profile->>'weeklyDrafts'='true') and (trigger_key not like 'activity-auto:%' or p_request->'profiles'->provider_profile->>'automaticActivities'='true') order by created_at,id limit 1;
  if not found then return jsonb_build_object('job',null);end if;
  perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text,1705));
  select * into r from pos_companion.runs where id=r.id and state in ('queued','checkpointed') and (lease_until is null or lease_until<now()) for update skip locked;
  if not found then return jsonb_build_object('job',null);end if;
  select * into s from pos_companion.work_settings where owner_id=r.owner_id and companion_id=r.companion_id;
  select * into c from pos_companion.companions where owner_id=r.owner_id and id=r.companion_id;
  if s.enabled is distinct from true or c.config->>'status'='paused' or not exists(select 1 from pos_private.owner_access where user_id=r.owner_id) then
   update pos_companion.runs set state='cancelled',updated_at=now() where id=r.id;return jsonb_build_object('job',null);
  end if;
  token:=gen_random_uuid();
  if r.state='checkpointed' then
   update pos_companion.runs set lease=token,lease_until=now()+interval '2 minutes',updated_at=now() where id=r.id;
   return jsonb_build_object('job',jsonb_build_object('id',r.id,'lease',token,'phase','commit'));
  end if;
  profile:=p_request->'profiles'->r.provider_profile;
  if profile is null and r.provider_profile='cloud.openai' and p_request ? 'reservationCents' then profile:=jsonb_build_object('provider','openai','model',p_request->>'model','reservationCents',(p_request->>'reservationCents')::int);end if;
  if profile is null then update pos_companion.runs set state='failed',error='Selected provider profile is unavailable. No fallback or model call was made.',updated_at=now() where id=r.id;return jsonb_build_object('job',null);end if;
  reserved:=(profile->>'reservationCents')::int;
  if reserved is null or reserved<0 or (reserved=0 and profile->>'provider'<>'local') then raise exception 'Invalid provider reservation';end if;
  select * into acc from pos_companion.work_accounts where owner_id=r.owner_id;
  select coalesce(sum(coalesce(charged_cents,reservation_cents)) filter(where (bill_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date),0),coalesce(sum(coalesce(charged_cents,reservation_cents)) filter(where date_trunc('month',bill_at at time zone 'UTC')=date_trunc('month',now() at time zone 'UTC')),0) into dayused,monthused from pos_companion.runs where owner_id=r.owner_id;
  if acc.owner_id is null or reserved>s.per_run_cents or dayused+reserved>acc.daily_cents or monthused+reserved>acc.monthly_cents then
   update pos_companion.runs set state='failed',error='Budget cap reached or per-run cap below model reservation. No model call was made.',updated_at=now() where id=r.id;return jsonb_build_object('job',null);
  end if;
  select coalesce(max(seq),0) into watermark from pos_companion.audit where owner_id=r.owner_id and companion_id=r.companion_id;
  if r.week_start is not null then
   perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
   select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
   local_now:=now() at time zone (c.config->>'timezone');
   review_day:=pos_companion.logical_day(local_now::date,local_now::time,s.day_start);
   review_start:=r.week_start-7;
   if plan.revision is distinct from r.planning_revision or review_day<review_start or review_day>=r.week_start then
    update pos_companion.runs set state='failed',error='Plan or week changed before drafting. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   doc:=plan.document;
   data:=jsonb_build_object('mode','weeklyDraft','instructions',c.config,'reviewFrom',review_start,'reviewThrough',review_day,
    'weekStart',r.week_start,'weekEnd',r.week_start+6,'dayStart',to_char(s.day_start,'HH24:MI'),
    'goals',coalesce((select jsonb_agg(g order by priority,g->>'id') from (
      select g||jsonb_build_object('description',left(g->>'description',600),'note',left(g->>'note',400)) g,
        coalesce(array_position(array['compass','annual','quarterly','monthly','weekly','daily'],g->>'level'),7) priority
      from jsonb_array_elements(doc->'goals') as goals(g) where g->>'status'='active' order by priority,g->>'id' limit 20) bounded),'[]'::jsonb),
    'activityCount',(select count(*) from jsonb_array_elements(doc->'activities') as entries(v)
      where pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start) between review_start and review_day),
    'activities',coalesce((select jsonb_agg(bounded.item) from (
      select jsonb_build_object('id',v->>'id','category',v->>'title','goalId',v->>'goalId','date',v->>'date','start',v->>'start','status',v->>'status','note',left(v->>'note',350),'result',left(v->>'result',900),
        'blockingQuestionIds',coalesce((select jsonb_agg(q->>'id') from jsonb_array_elements(pos_companion.activity_scope(doc,v->>'id')->'questions') as qs(q) where q->>'blocking'='true' and q->>'status'<>'validated'),'[]'::jsonb)) item
      from jsonb_array_elements(doc->'activities') as entries(v)
      where pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start) between review_start and review_day
      order by (nullif(btrim(v->>'result'),'') is not null) desc,v->>'date' desc,v->>'start' desc limit 16) bounded),'[]'::jsonb),
    'questions',coalesce((select jsonb_agg(bounded.item) from (
      select jsonb_build_object('id',q->>'id','title',q->>'title','status',q->>'status','blocking',q->'blocking','goalIds',q->'goalIds','activityIds',q->'activityIds','answer',left(q->>'answer',450)) item
      from jsonb_array_elements(doc->'questions') as qs(q) order by (q->>'blocking'='true' and q->>'status'<>'validated') desc nulls last,q->>'id' limit 12) bounded),'[]'::jsonb),
    'reflections',coalesce((select jsonb_agg(bounded.item) from (
      select jsonb_build_object('title',v->>'title','from',v->>'from','to',v->>'to','text',left(coalesce(v->>'text',v->>'writing'),800)) item
      from jsonb_array_elements(doc->'reflections') as refs(v) where v->>'to'<=review_day::text
      order by v->>'to' desc,v->>'id' limit 5) bounded),'[]'::jsonb));
  elsif r.draft_day is not null then
   perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
   select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
   local_now:=now() at time zone (c.config->>'timezone');
   if r.trigger_key like 'daily-review:%' and
      (not pos_companion.review_due(local_now,s.daily_review_time,s.day_start) or s.provider_profile is distinct from r.provider_profile) then
    update pos_companion.runs set state='cancelled',error='Daily review settings changed before execution. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   if plan.revision is distinct from r.planning_revision or r.draft_day<>pos_companion.logical_day(local_now::date,local_now::time,s.day_start)+1 then
    update pos_companion.runs set state='failed',error='Plan or date changed before drafting. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   doc:=plan.document;
   data:=jsonb_build_object('mode','tomorrowDraft','instructions',c.config,'reviewDay',r.draft_day-1,'draftDay',r.draft_day,'dayStart',to_char(s.day_start,'HH24:MI'),
     'roots',doc->'roots','categories',coalesce((select jsonb_agg(v) from jsonb_array_elements(doc->'categories') as rows(v) where coalesce(v->>'archived','false')='false'),'[]'::jsonb),
     'goals',coalesce((select jsonb_agg(v) from jsonb_array_elements(doc->'goals') as rows(v) where v->>'status'='active'),'[]'::jsonb),
     'questions',coalesce(doc->'questions','[]'::jsonb),
     'today',coalesce((select jsonb_agg(v||jsonb_build_object('blockingQuestionIds',coalesce((select jsonb_agg(q->>'id') from jsonb_array_elements(pos_companion.activity_scope(doc,v->>'id')->'questions') as qs(q) where q->>'blocking'='true' and q->>'status'<>'validated'),'[]'::jsonb)) order by v->>'date',v->>'start') from jsonb_array_elements(doc->'activities') as rows(v) where pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start)=r.draft_day-1),'[]'::jsonb),
     'existingTomorrow',coalesce((select jsonb_agg(v order by v->>'date',v->>'start') from jsonb_array_elements(doc->'activities') as rows(v) where pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start)=r.draft_day and v->>'status'<>'cancelled'),'[]'::jsonb),
     'reflections',coalesce((select jsonb_agg(v order by v->>'to' desc) from (select v from jsonb_array_elements(doc->'reflections') as rows(v) where v->>'to'<r.draft_day::text order by v->>'to' desc,v->>'id' limit 5) limited),'[]'::jsonb));
   data:=data||jsonb_build_object('approvedWeeklyPlan',(select v->'weeklyPlan' from jsonb_array_elements(doc->'reflections') as refs(v)
     where v->'weeklyPlan'->>'weekStart'<=r.draft_day::text and v->'weeklyPlan'->>'weekEnd'>=r.draft_day::text
     order by v->>'createdAt' desc nulls last,v->>'id' desc limit 1));
   if jsonb_typeof(data->'approvedWeeklyPlan')='object' then
    data:=data||jsonb_build_object('earlierWeekResults',coalesce((select jsonb_agg(bounded.item) from (
      select jsonb_build_object('goalId',v->>'goalId','date',v->>'date','note',left(v->>'note',350),'result',left(v->>'result',700),'status',v->>'status') item
      from jsonb_array_elements(doc->'activities') as entries(v)
      where nullif(btrim(v->>'result'),'') is not null
        and pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start)::text>=data->'approvedWeeklyPlan'->>'weekStart'
        and pos_companion.logical_day((v->>'date')::date,(v->>'start')::time,s.day_start)<r.draft_day-1
      order by v->>'date' desc,v->>'start' desc limit 8) bounded),'[]'::jsonb));
    if octet_length(data::text)>44000 then data:=(data-'earlierWeekResults')||jsonb_build_object('earlierWeekResultsOmitted',true);end if;
   end if;
   if octet_length(data::text)>40000 then data:=(data-'reflections')||jsonb_build_object('reflections','[]'::jsonb,'reflectionsOmitted',true);end if;
  elsif r.activity_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
   select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
   scope:=pos_companion.activity_scope(plan.document,r.activity_id);
   if r.trigger_key like 'activity-auto:%' and
     (not pos_companion.automatic_window(scope->'entry',c.config->>'timezone',now()) or s.provider_profile is distinct from r.provider_profile) then
    update pos_companion.runs set state='cancelled',error='Automatic run was disabled, the window ended, or the provider changed before execution. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   -- 037: other edits to the plan do not matter; the task itself must still be there and runnable.
   if scope is null or scope->>'eligible' is distinct from 'true' then
    update pos_companion.runs set state='failed',error='The task was removed, finished or became blocked before it started. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   data:=jsonb_build_object('mode','activity','instructions',c.config,'activity',scope-'eligible','asOf',now());
   -- Trim optional collections first, never the active entry, goal chain or questions.
   -- Keep primary evidence and recorded answers. Drop oldest optional context incrementally.
   while octet_length(data::text)>44000 and jsonb_array_length(data->'activity'->'reflections')>0 loop
    data:=jsonb_set(data,'{activity,reflections}',(data->'activity'->'reflections')-(jsonb_array_length(data->'activity'->'reflections')-1))||'{"reflectionsOmitted":true}'::jsonb;
   end loop;
   while octet_length(data::text)>44000 and jsonb_array_length(data->'activity'->'history')>0 loop
    data:=jsonb_set(data,'{activity,history}',(data->'activity'->'history')-(jsonb_array_length(data->'activity'->'history')-1))||'{"historyOmitted":true}'::jsonb;
   end loop;
  else
  -- Bounded, explicit context. Full source ingestion/retrieval comes later.
  for item in select to_jsonb(v) from pos_companion.records v where owner_id=r.owner_id and companion_id=r.companion_id order by (id=r.target_id) desc nulls last,(id=(select rr.matter_id from pos_companion.records rr where rr.owner_id=r.owner_id and rr.companion_id=r.companion_id and rr.id=r.target_id)) desc nulls last,updated_at desc,id limit 60 loop
   if octet_length(selected::text)+octet_length(item::text)<32000 then selected:=selected||jsonb_build_array(item);end if;
  end loop;
  select checkpoint->>'handover' into title from pos_companion.runs where owner_id=r.owner_id and companion_id=r.companion_id and target_id is not distinct from r.target_id and activity_id is null and draft_day is null and week_start is null and state in ('completed','waiting_for_owner') order by created_at desc,id limit 1;
  data:=jsonb_build_object('focusTargetId',r.target_id,'instructions',c.config,'assignment',s.assignment,'records',selected,'previousHandover',title,'coverage',jsonb_build_object('included',jsonb_array_length(selected),'total',(select count(*) from pos_companion.records where owner_id=r.owner_id and companion_id=r.companion_id)),'asOf',now());
  end if;
  if octet_length(data::text)>48000 then update pos_companion.runs set state='failed',error='Context exceeds safe input size; shorten instructions.',updated_at=now() where id=r.id;return jsonb_build_object('job',null);end if;
  update pos_companion.runs set state='generating',input=data,input_revision=watermark,lease=token,lease_until=now()+interval '2 minutes',reservation_cents=reserved,bill_at=now(),model=left(profile->>'model',120),updated_at=now() where id=r.id;
  return jsonb_build_object('job',jsonb_build_object('id',r.id,'lease',token,'phase','generate','input',data,'providerProfile',r.provider_profile));
 elsif a in ('checkpoint','commit','fail') then
  select * into r from pos_companion.runs where id=(p_request->>'runId')::uuid;
  if not found then raise exception 'Run not found';end if;
  perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text,1705));
  select * into r from pos_companion.runs where id=(p_request->>'runId')::uuid for update;
  if r.lease is distinct from (p_request->>'lease')::uuid or r.lease_until<now() or r.state not in ('generating','checkpointed') then raise exception 'Run lease expired or cancelled';end if;
  if r.target_id is not null then select case when rr.kind='matter' then rr.id else rr.matter_id end into focus_matter from pos_companion.records rr where rr.owner_id=r.owner_id and rr.companion_id=r.companion_id and rr.id=r.target_id;end if;
  if a='fail' then
   if r.state='generating' then update pos_companion.runs set state='failed',error=left(p_request->>'error',500),lease=null,lease_until=null,updated_at=now() where id=r.id;end if;
   return jsonb_build_object('ok',true);
  elsif a='checkpoint' then
   if r.state='checkpointed' then return jsonb_build_object('ok',true);end if;
   outcome:=p_request->'output';
   if jsonb_typeof(outcome) is distinct from 'object' or jsonb_typeof(outcome->'summary') is distinct from 'string' or length(outcome->>'summary')>8000 or jsonb_typeof(outcome->'handover') is distinct from 'string' or length(outcome->>'handover')>6000 or jsonb_typeof(outcome->'waitingForOwner') is distinct from 'boolean' or jsonb_typeof(outcome->'proposals') is distinct from 'array' or jsonb_array_length(outcome->'proposals')>3 or octet_length(outcome::text)>20000 then raise exception 'Invalid worker output';end if;
   if outcome ? 'productProposal' then
    draft:=outcome->'productProposal';
    if r.activity_id is null or coalesce(r.input#>>'{activity,workProduct,phase}','') not in ('critique','revision')
       or jsonb_typeof(draft) is distinct from 'object'
       or jsonb_typeof(draft->'content') is distinct from 'string' or length(btrim(draft->>'content')) not between 1 and 12000
       or jsonb_typeof(draft->'changes') is distinct from 'string' or length(draft->>'changes')>2000
       or jsonb_typeof(draft->'openIssues') is distinct from 'string' or length(draft->>'openIssues')>2000
       or (draft-'content'-'changes'-'openIssues')<>'{}'::jsonb then raise exception 'Invalid work-product proposal';end if;
   end if;
   if r.week_start is not null then
    draft:=outcome->'weekly';
    if jsonb_typeof(draft) is distinct from 'object' or jsonb_typeof(draft->'reflection') is distinct from 'string'
      or length(btrim(draft->>'reflection')) not between 1 and 4000
      or jsonb_typeof(draft->'priorities') is distinct from 'array' or jsonb_array_length(draft->'priorities')>5
      or jsonb_array_length(outcome->'proposals')<>0 then raise exception 'Invalid weekly draft';end if;
    for candidate in select value from jsonb_array_elements(draft->'priorities') loop
     if jsonb_typeof(candidate) is distinct from 'object'
       or not exists(select 1 from jsonb_array_elements(r.input->'goals') as goals(g) where g->>'id'=candidate->>'goalId')
       or exists(select 1 from unnest(array['title','firstPass','critique','revision','doneWhen']) as fields(f)
         where jsonb_typeof(candidate->f) is distinct from 'string' or length(btrim(candidate->>f)) not between 1 and 600)
     then raise exception 'Invalid weekly priority or missing iteration checkpoint';end if;
    end loop;
   end if;
   if r.draft_day is not null then
    draft:=outcome->'draft';
    if jsonb_typeof(draft) is distinct from 'object' or jsonb_typeof(draft->'reflection') is distinct from 'string'
      or length(btrim(draft->>'reflection')) not between 1 and 4000
      or jsonb_typeof(draft->'taxonomyProposal') is distinct from 'string' or length(draft->>'taxonomyProposal')>1500
      or jsonb_typeof(draft->'activities') is distinct from 'array' or jsonb_array_length(draft->'activities')>8
      or jsonb_array_length(outcome->'proposals')<>0 then raise exception 'Invalid next-day draft';end if;
    for candidate in select value from jsonb_array_elements(draft->'activities') loop
     if jsonb_typeof(candidate) is distinct from 'object' or jsonb_typeof(candidate->'note') is distinct from 'string'
       or length(btrim(candidate->>'note')) not between 1 and 1500
       or coalesce(candidate->>'start','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(candidate->>'duration','')!~'^[0-9]{1,3}$' or (candidate->>'duration')::int not between 1 and 480
       or not exists(select 1 from jsonb_array_elements((r.input->'roots')||(r.input->'categories')) as rows(v) where v->>'id'=candidate->>'categoryId')
       or (coalesce(candidate->>'goalId','')<>'' and not exists(select 1 from jsonb_array_elements(r.input->'goals') as rows(v) where v->>'id'=candidate->>'goalId')) then raise exception 'Invalid proposed activity';end if;
     if coalesce(candidate->>'sourceActivityId','')<>'' and not exists(select 1 from jsonb_array_elements(r.input->'today') as rows(v)
       where v->>'id'=candidate->>'sourceActivityId' and jsonb_array_length(v->'blockingQuestionIds')=0) then raise exception 'Draft tried to carry blocked or unknown work forward';end if;
     if exists(with recursive ancestors(v,depth) as (
         select v,1 from jsonb_array_elements(r.input->'goals') as rows(v) where v->>'id'=candidate->>'goalId'
         union all select g.v,a.depth+1 from ancestors a join lateral jsonb_array_elements(r.input->'goals') as g(v) on g.v->>'id'=a.v->>'parentId' where a.depth<6
       ) select 1 from jsonb_array_elements(r.input->'questions') as qs(q) where q->>'blocking'='true' and q->>'status'<>'validated'
         and exists(select 1 from ancestors a where (q->'goalIds') ? (a.v->>'id'))) then raise exception 'Draft proposed work under a blocked goal';end if;
    end loop;
   end if;
   if r.activity_id is not null and (jsonb_array_length(outcome->'proposals')<>0 or nullif(btrim(outcome->>'summary'),'') is null) then raise exception 'Activity runs require a result and cannot create legacy proposals';end if;
   for proposal in select value from jsonb_array_elements(outcome->'proposals') loop
    if coalesce(proposal->>'kind','') not in ('task','question','memory') or jsonb_typeof(proposal->'title') is distinct from 'string' or coalesce(length(btrim(proposal->>'title')),0) not between 1 and 200 or jsonb_typeof(proposal->'body') is distinct from 'string' or length(proposal->>'body')>4000 or jsonb_typeof(proposal->'evidenceIds') is distinct from 'array' or jsonb_array_length(proposal->'evidenceIds')>10 then raise exception 'Invalid proposal';end if;
    if r.target_id is not null and proposal->>'matterId' is not null and (proposal->>'matterId')::uuid is distinct from focus_matter then raise exception 'Proposal is outside the requested work scope';end if;
    if proposal->>'matterId' is not null and not exists(select 1 from jsonb_array_elements(r.input->'records') v where v->>'id'=proposal->>'matterId' and v->>'kind'='matter') then raise exception 'Unauthorized matter reference';end if;
    for refs in select value from jsonb_array_elements(proposal->'evidenceIds') loop
     if not exists(select 1 from jsonb_array_elements(r.input->'records') v where v->>'id'=refs#>>'{}') then raise exception 'Unknown evidence reference';end if;
    end loop;
   end loop;
   charge:=(p_request->>'chargedCents')::int;if charge is null or charge<0 or charge>r.reservation_cents then raise exception 'Usage exceeded reservation; check model pricing configuration';end if;
   update pos_companion.runs set state='checkpointed',checkpoint=outcome,usage=p_request->'usage',charged_cents=charge,lease_until=null,updated_at=now() where id=r.id;
   return jsonb_build_object('ok',true);
  else
   if r.state<>'checkpointed' or r.lease_until is null then raise exception 'A claimed checkpoint is required';end if;
   select * into s from pos_companion.work_settings where owner_id=r.owner_id and companion_id=r.companion_id;
   select * into c from pos_companion.companions where owner_id=r.owner_id and id=r.companion_id;
   if not s.enabled or c.config->>'status'='paused' or not exists(select 1 from pos_private.owner_access where user_id=r.owner_id) then
    update pos_companion.runs set state='cancelled',lease=null,lease_until=null,updated_at=now() where id=r.id;return jsonb_build_object('ok',true);
   end if;
   select coalesce(max(seq),0) into watermark from pos_companion.audit where owner_id=r.owner_id and companion_id=r.companion_id;
   if watermark<>r.input_revision then
    update pos_companion.runs set state='partial',error='Your records or instructions changed during this run. Candidate briefing retained; no proposed records were applied.',lease=null,lease_until=null,updated_at=now() where id=r.id;return jsonb_build_object('ok',true);
   end if;
   if r.draft_day is not null or r.week_start is not null then
    perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
    select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
    update pos_companion.runs set state=case when plan.revision is distinct from r.planning_revision then 'partial' else 'completed' end,
      error=case when plan.revision is distinct from r.planning_revision then 'The plan changed while drafting. The proposal is retained for reference only.' end,
      lease=null,lease_until=null,updated_at=now() where id=r.id;
    return jsonb_build_object('ok',true);
   end if;
   if r.activity_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
    select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
    scope:=pos_companion.activity_scope(plan.document,r.activity_id);
    -- 037: edits to other tasks while this one ran do not matter. The result is written to the task as
    -- it is now (the owner's edits kept). If the owner changed this task's note while it ran, a second
    -- pass is added in its place in the list, with the task as it is now and the first pass as history.
    if scope is null or scope->>'eligible' is distinct from 'true' then
     update pos_companion.runs set state='partial',error='The task was removed or finished while it ran. Result retained in Execution history.',lease=null,lease_until=null,updated_at=now() where id=r.id;
     return jsonb_build_object('ok',true);
    end if;
    entry_doc:=scope->'entry';
    result_text:=concat_ws(E'\n\n',nullif(entry_doc->>'result',''),'AI run '||r.id::text||E'\n'||(r.checkpoint->>'summary'));
    entry_doc:=entry_doc||jsonb_build_object('result',result_text);
    select jsonb_set(plan.document,'{activities}',jsonb_agg(case when v->>'id'=r.activity_id then entry_doc else v end order by i)) into next_doc
     from jsonb_array_elements(plan.document->'activities') with ordinality as entries(v,i);
    if r.input#>>'{activity,entry,note}' is not null and btrim(coalesce(entry_doc->>'note','')) is distinct from btrim(r.input#>>'{activity,entry,note}') then
     next_doc:=jsonb_set(next_doc,'{activities}',(next_doc->'activities')||jsonb_build_array(jsonb_build_object(
      'id',gen_random_uuid()::text,'title',coalesce(entry_doc->>'title','Work'),'categoryId',entry_doc->>'categoryId','goalId',coalesce(entry_doc->>'goalId',''),
      'date',entry_doc->>'date','start',entry_doc->>'start','duration',coalesce(entry_doc->'duration','30'::jsonb),'status','planned',
      'note',left('Second pass. You did this task, and the owner changed it while you were working on it. The task as it is now:'||E'\n\n'||btrim(entry_doc->>'note')
        ||E'\n\n'||'What you were working from:'||E'\n\n'||left(btrim(r.input#>>'{activity,entry,note}'),1500)
        ||E'\n\n'||'Your first pass is in the history (the entry this one follows). Update or extend it to match the change; start over only if the change requires it.',8000),
      'writing','','result','','locked',false,'autoRun',true,'recordId','','followUpOfEntry',r.activity_id,'secondPassOf',r.id::text,'addedBy','worker')));
    end if;
    if octet_length(entry_doc::text)>65536 or octet_length(next_doc::text)>1000000 then
     update pos_companion.runs set state='partial',error='Entry or plan size limit reached. Result retained in Execution history.',lease=null,lease_until=null,updated_at=now() where id=r.id;
     return jsonb_build_object('ok',true);
    end if;
    update pos_companion.planning set document=next_doc,revision=plan.revision+1,updated_at=now()
     where owner_id=r.owner_id and companion_id=r.companion_id;
    insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id,request_document)
     values(r.owner_id,r.companion_id,plan.revision+1,next_doc,gen_random_uuid(),next_doc);
    update pos_companion.runs set state=case when (checkpoint->>'waitingForOwner')::boolean then 'waiting_for_owner' else 'completed' end,
     lease=null,lease_until=null,updated_at=now() where id=r.id;
    return jsonb_build_object('ok',true);
   end if;
   for proposal in select value from jsonb_array_elements(r.checkpoint->'proposals') loop
    k:=proposal->>'kind';title:=btrim(proposal->>'title');mid:=coalesce((proposal->>'matterId')::uuid,focus_matter);
    if exists(select 1 from pos_companion.records where owner_id=r.owner_id and companion_id=r.companion_id and kind=k and matter_id is not distinct from mid and lower(btrim(pos_companion.records.payload->>'title'))=lower(title)) then continue;end if;
    if (select count(*) from pos_companion.records where owner_id=r.owner_id and companion_id=r.companion_id)>=1000 then exit;end if;
    payload:=jsonb_build_object('title',title,'body',proposal->>'body','status',case when k='memory' then 'needs-review' else 'open' end);
    if k='task' then payload:=payload||'{"priority":"normal","dateKind":"target","dueDate":"","source":""}'::jsonb;
    elsif k='question' then payload:=payload||'{"answer":""}'::jsonb;
    else payload:=payload||jsonb_build_object('category','assumption','source','AI-derived from run '||r.id||'; record references: '||(proposal->'evidenceIds')::text);end if;
    perform pos_companion.validate(payload,k);rid:=gen_random_uuid();
    insert into pos_companion.records(owner_id,companion_id,id,kind,matter_id,payload) values(r.owner_id,r.companion_id,rid,k,mid,payload);
    insert into pos_companion.audit(owner_id,companion_id,target_id,kind,after_value,request_id,actor) values(r.owner_id,r.companion_id,rid,k,payload,r.id,'worker');created:=created+1;
   end loop;
   update pos_companion.runs set state=case when (checkpoint->>'waitingForOwner')::boolean then 'waiting_for_owner' else 'completed' end,checkpoint=checkpoint||jsonb_build_object('createdRecords',created),lease=null,lease_until=null,updated_at=now() where id=r.id;
   return jsonb_build_object('ok',true);
  end if;
 end if;
 raise exception 'Unsupported worker action';
end $$;
revoke all on function public.pos_companion_worker_v1(jsonb) from public,anon,authenticated;
grant execute on function public.pos_companion_worker_v1(jsonb) to service_role;


-- 037: the plan keeps what the owner has dealt with in Spirit (results seen, drafted plans declined),
-- as records {id: run id, title, kind, at} in a "seen" collection, so it is the same on every device.
create or replace function public.pos_companion_plan_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid(); cid uuid:=(p_request->>'companionId')::uuid; a text:=p_request->>'action';
 current_row pos_companion.planning; previous pos_companion.planning_versions; d jsonb; x jsonb; roots jsonb; artifact jsonb; base_version jsonb; critique_version jsonb;
 req uuid; generated_text text; k text; ids text[]; root_id text;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled';end if;
 if not exists(select 1 from pos_companion.companions where owner_id=u and id=cid) then raise exception 'Companion not found';end if;
 if p_request->>'protocolVersion' is distinct from '1' or a not in ('plan_get','plan_save','plan_history','plan_product_proposals') then raise exception 'Unsupported planning request';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12));
 roots:='[{"id":"work","name":"Work"},{"id":"relationships","name":"Relationships / Others"},{"id":"self","name":"Self"},{"id":"overhead","name":"Overhead & transitions & Mess"}]'::jsonb;
 select * into current_row from pos_companion.planning where owner_id=u and companion_id=cid;
 if a='plan_history' then return jsonb_build_object('versions',coalesce((select jsonb_agg(v) from (select revision,created_at from pos_companion.planning_versions where owner_id=u and companion_id=cid order by revision desc limit 50)v),'[]'::jsonb));end if;
 if a='plan_product_proposals' then
  if not exists(select 1 from jsonb_array_elements(current_row.document->'activities') as entries(v) where v->>'id'=p_request->>'activityId')
    then raise exception 'Activity not found';end if;
  return jsonb_build_object('proposals',coalesce((select jsonb_agg(jsonb_build_object('runId',r.id,'createdAt',r.created_at,'state',r.state,
    'productId',r.input#>>'{activity,entry,productId}','stage',r.input#>>'{activity,workProduct,phase}',
    'baseVersionId',r.input#>>'{activity,entry,baseVersionId}','critiqueVersionId',r.input#>>'{activity,entry,critiqueVersionId}',
    'proposal',r.checkpoint->'productProposal') order by r.created_at desc,r.id desc)
    from (select * from pos_companion.runs z where z.owner_id=u and z.companion_id=cid and z.activity_id=p_request->>'activityId'
      and z.state in ('completed','waiting_for_owner','partial') and jsonb_typeof(z.checkpoint->'productProposal')='object'
      order by z.created_at desc,z.id desc limit 20) r),'[]'::jsonb));
 end if;
 if a='plan_get' then
  d:=coalesce(current_row.document,jsonb_build_object('roots',roots,'categories','[]'::jsonb,'goals','[]'::jsonb,'activities','[]'::jsonb,'reflections','[]'::jsonb));
  return jsonb_build_object('revision',coalesce(current_row.revision,0),'document',jsonb_build_object('products','[]'::jsonb,'productVersions','[]'::jsonb,'seen','[]'::jsonb)||d);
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
 if not (d ? 'seen') then d:=d||jsonb_build_object('seen',coalesce(current_row.document->'seen','[]'::jsonb));end if;
 if not (d ? 'productVersions') then d:=d||jsonb_build_object('productVersions',coalesce(current_row.document->'productVersions','[]'::jsonb));end if;
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1000000 or d->'roots' is distinct from roots then raise exception 'Invalid planning document or required roots';end if;
 for k in select jsonb_object_keys(d) loop if k not in ('roots','categories','goals','activities','reflections','questions','products','productVersions','seen') then raise exception 'Unknown planning collection';end if;end loop;
 foreach k in array array['categories','goals','activities','reflections','questions','products','productVersions','seen'] loop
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
   -- Generated documents have a distinct provenance contract from reviewed proposals.
   -- Older clients sent only their first 12,000 characters; restore the exact retained output.
   if k='productVersions' and right(coalesce(x->>'sourceRunId',''),9)=':document'
      and not exists(select 1 from jsonb_array_elements(current_row.document->'productVersions') old(v) where old.v=x) then
    select btrim(r.checkpoint#>>'{document,markdown}') into generated_text from pos_companion.runs r
     where r.owner_id=u and r.companion_id=cid and r.id::text=split_part(x->>'sourceRunId',':',1)
       and r.activity_id=x->>'sourceActivityId' and r.state in ('completed','waiting_for_owner','partial');
    if x->>'stage' is distinct from 'draft' or generated_text is null or length(generated_text) not between 1 and 20000
       or (x->>'content' is distinct from generated_text and x->>'content' is distinct from left(generated_text,12000))
       or (select count(*) from jsonb_array_elements(d->'productVersions') v where v->>'sourceRunId'=x->>'sourceRunId')<>1 then
      raise exception 'Generated document does not match its retained run';
    end if;
    x:=jsonb_set(x,'{content}',to_jsonb(generated_text));
    d:=jsonb_set(d,array['productVersions',(array_length(ids,1)-1)::text],x);
   end if;
   if k='productVersions' then
    if coalesce(x->>'stage','') not in ('draft','critique','revision')
       or jsonb_typeof(x->'content') is distinct from 'string' or length(btrim(x->>'content')) not between 1 and 20000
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
   if k='productVersions' and coalesce(x->>'sourceRunId','')<>'' and right(x->>'sourceRunId',9)<>':document' and not exists(
      select 1 from jsonb_array_elements(current_row.document->'productVersions') as old(v) where old.v=x
   ) then
    if (select count(*) from jsonb_array_elements(d->'productVersions') as versions(v) where v->>'sourceRunId'=x->>'sourceRunId')<>1
       or not exists(select 1 from pos_companion.runs r where r.owner_id=u and r.companion_id=cid and r.id::text=x->>'sourceRunId'
         and r.activity_id=x->>'sourceActivityId' and r.state in ('completed','waiting_for_owner','partial')
         and jsonb_typeof(r.checkpoint->'productProposal')='object'
         and r.input#>>'{activity,entry,productId}'=x->>'productId'
         and r.input#>>'{activity,entry,baseVersionId}'=x->>'baseVersionId'
         and coalesce(r.input#>>'{activity,entry,critiqueVersionId}','')=coalesce(x->>'critiqueVersionId','')
         and r.input#>>'{activity,workProduct,phase}'=x->>'stage') then raise exception 'The AI proposal is already saved or does not match this version';end if;
    if x->>'stage'='revision' and not exists(select 1 from jsonb_array_elements(current_row.document->'products') as products(p)
      where p->>'id'=x->>'productId' and p->>'currentVersionId'=x->>'baseVersionId') then
      raise exception 'The work product has a newer current version. Run a fresh revision instead.';
    end if;
   end if;
   if k='products' then
    if exists(select 1 from jsonb_array_elements(current_row.document->'products') old(v)
       where old.v->>'id'=x->>'id' and old.v->>'readyVersionId'=x->>'readyVersionId'
         and nullif(x->>'readyVersionId','') is not null and old.v->>'currentVersionId' is distinct from x->>'currentVersionId') then
      x:=jsonb_set(x,'{readyVersionId}','""'::jsonb);
      d:=jsonb_set(d,array['products',(array_length(ids,1)-1)::text],x);
    end if;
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
 if octet_length(d::text)>1000000 then raise exception 'Planning document exceeds safe storage size';end if;
 select jsonb_set(d,'{activities}',coalesce(jsonb_agg(entry_doc || jsonb_build_object('title',coalesce((select r->>'name' from jsonb_array_elements(roots) r where r->>'id'=entry_doc->>'categoryId'),(select c->>'title' from jsonb_array_elements(d->'categories') c where c->>'id'=entry_doc->>'categoryId')),'taxonomyNamed',true) || case when coalesce((entry_doc->>'taxonomyNamed')::boolean,false)=false and coalesce(entry_doc->>'title','') not in ('','New activity') then jsonb_build_object('legacyTitle',entry_doc->>'title','note',concat_ws(E'\n\n',nullif(entry_doc->>'note',''),'Original assignment: '||(entry_doc->>'title'))) else '{}'::jsonb end),'[]'::jsonb)) into d from jsonb_array_elements(d->'activities') as occurrences(entry_doc);
 insert into pos_companion.planning values(u,cid,coalesce(current_row.revision,0)+1,d,now()) on conflict(owner_id,companion_id) do update set revision=excluded.revision,document=excluded.document,updated_at=excluded.updated_at returning * into current_row;
 insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id,request_document) values(u,cid,current_row.revision,d,req,p_request->'document');
 return jsonb_build_object('revision',current_row.revision,'document',d);
end $$;
revoke all on function public.pos_companion_plan_v1(jsonb) from public,anon;
grant execute on function public.pos_companion_plan_v1(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
