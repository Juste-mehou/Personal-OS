-- Apply after 030. In a list, a task that was tried before (a run that failed, or that 030 cancelled
-- when it put the task on hold) must be able to run again when the owner asks. The server started a
-- task on its own only if it had never had any run, so such tasks stayed in the list forever ("Stuck").
-- Now a task is tried once per attempt: its automatic run is keyed by the task's "attempt" number
-- (activity-auto:<id>:<attempt>). Resume, Try again and Run now in the app raise the attempt; a run
-- that fails is not retried by itself. A run waiting on the owner still holds the task.
-- Every planned, not-done task gets attempt 1 now (with attemptAt), so the tasks in the list today
-- are tried once more; each changed plan gets a new revision and a saved version.
begin;
create or replace function pos_companion.attempt_key(entry jsonb) returns text language sql immutable set search_path='' as $$
 select 'activity-auto:'||(entry->>'id')||':'||coalesce(nullif(entry->>'attempt',''),'0')
$$;
create or replace function pos_companion.attempted(owner uuid,companion uuid,entry jsonb) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from pos_companion.runs z where z.owner_id=owner and z.companion_id=companion
  and (z.trigger_key=pos_companion.attempt_key(entry) or (z.activity_id=entry->>'id' and z.state='waiting_for_owner')))
$$;
revoke all on function pos_companion.attempt_key(jsonb) from public,anon,authenticated;
revoke all on function pos_companion.attempted(uuid,uuid,jsonb) from public,anon,authenticated;

create or replace function public.pos_companion_worker_v1(p_request jsonb) returns jsonb
 -- 031: a task is tried once per attempt (attempt_key), not once ever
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
   if plan.revision is distinct from r.planning_revision or scope->>'eligible' is distinct from 'true' then
    update pos_companion.runs set state='failed',error='Plan changed or activity became ineligible before execution. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   data:=jsonb_build_object('mode','activity','instructions',c.config,'activity',scope-'eligible','asOf',now());
   -- Trim optional collections first, never the active entry, goal chain or questions.
   if octet_length(data::text)>40000 then data:=jsonb_set(data,'{activity,history}','[]'::jsonb)||'{"historyOmitted":true}'::jsonb;end if;
   if octet_length(data::text)>40000 then data:=jsonb_set(data,'{activity,reflections}','[]'::jsonb)||'{"reflectionsOmitted":true}'::jsonb;end if;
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
    if plan.revision is distinct from r.planning_revision or scope->>'eligible' is distinct from 'true' then
     update pos_companion.runs set state='partial',error='Plan changed while the activity ran. Result retained in Execution history; the entry was not changed.',lease=null,lease_until=null,updated_at=now() where id=r.id;
     return jsonb_build_object('ok',true);
    end if;
    entry_doc:=scope->'entry';
    result_text:=concat_ws(E'\n\n',nullif(entry_doc->>'result',''),'AI run '||r.id::text||E'\n'||(r.checkpoint->>'summary'));
    entry_doc:=entry_doc||jsonb_build_object('result',result_text);
    select jsonb_set(plan.document,'{activities}',jsonb_agg(case when v->>'id'=r.activity_id then entry_doc else v end order by i)) into next_doc
     from jsonb_array_elements(plan.document->'activities') with ordinality as entries(v,i);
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

with marked as (
 select p.owner_id,p.companion_id,p.revision,
  jsonb_set(p.document,'{activities}',coalesce((select jsonb_agg(case when v->>'status'='planned' and nullif(btrim(v->>'result'),'') is null
     then v||jsonb_build_object('attempt',1,'attemptAt',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')) else v end order by i)
   from jsonb_array_elements(p.document->'activities') with ordinality as e(v,i)),'[]'::jsonb)) doc
 from pos_companion.planning p
 where exists(select 1 from jsonb_array_elements(p.document->'activities') v where v->>'status'='planned' and nullif(btrim(v->>'result'),'') is null)
), saved as (
 update pos_companion.planning p set document=m.doc,revision=m.revision+1,updated_at=now()
 from marked m where p.owner_id=m.owner_id and p.companion_id=m.companion_id
 returning p.owner_id,p.companion_id,p.revision,p.document
)
insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id)
select owner_id,companion_id,revision,document,gen_random_uuid() from saved;
notify pgrst,'reload schema';
commit;
