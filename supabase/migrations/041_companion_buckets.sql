-- Apply after 040.
-- 041: the buckets. A companion's own work is balanced between Work, Self and Relationships as shares
-- of its daily spending, set in its Brief (brief.mix) and adjustable; the routine share within each
-- bucket guides the level of its tasks. Among its own ready tasks, the server starts the one whose
-- bucket is furthest behind its share today (stride scheduling); the owner's tasks and continuations
-- still come first. Objectives and duties have a bucket. Lasting records (playbook, knowledge notes,
-- error log, calibration; exemplars, counterparts, the owner's people, colleagues and tools,
-- communities) are work products marked with `record`: a task names the record it updates, works from
-- its current version, and returns the whole updated record. Planning runs count as Overhead.
-- Design: docs/COMPANION_BUCKETS.md.
begin;
alter table pos_companion.runs add column if not exists bucket text check(bucket is null or bucket in ('work','self','relationships','overhead'));

-- A task's bucket: the root of its activity.
create or replace function pos_companion.bucket_of(d jsonb, category text) returns text
language sql immutable set search_path='' as $$
 select coalesce(case when category in ('work','self','relationships','overhead') then category end,
  (select c->>'root' from jsonb_array_elements(coalesce(d->'categories','[]'::jsonb)) c where c->>'id'=category limit 1),'work')
$$;
revoke all on function pos_companion.bucket_of(jsonb,text) from public,anon,authenticated;

-- The Brief's balance settings, with defaults.
create or replace function pos_companion.brief_mix(d jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_object(
  'shares',jsonb_build_object('work',coalesce((d#>>'{brief,mix,shares,work}')::numeric,70),'self',coalesce((d#>>'{brief,mix,shares,self}')::numeric,15),'relationships',coalesce((d#>>'{brief,mix,shares,relationships}')::numeric,15)),
  'routine',jsonb_build_object('work',coalesce((d#>>'{brief,mix,routine,work}')::numeric,25),'self',coalesce((d#>>'{brief,mix,routine,self}')::numeric,50),'relationships',coalesce((d#>>'{brief,mix,routine,relationships}')::numeric,75)),
  'floor',coalesce((d#>>'{brief,mix,floor}')::boolean,true),
  'records',coalesce(d#>'{brief,mix,records}',to_jsonb(array['playbook','knowledge','errors','calibration','exemplars','counterparts','people','colleagues','communities'])))
$$;
revoke all on function pos_companion.brief_mix(jsonb) from public,anon,authenticated;

-- Spending by bucket and level, per local day, for the last n days (today first).
create or replace function pos_companion.bucket_spend(owner uuid, companion uuid, tz text, n integer) returns jsonb
language sql stable set search_path='' as $$
 with zone as (select coalesce((select name from pg_catalog.pg_timezone_names where name=tz limit 1),'UTC') z),
 days as (select (date_trunc('day',now() at time zone z)-make_interval(days=>g))::date as day from zone,generate_series(0,greatest(n,1)-1) g)
 select coalesce(jsonb_agg(jsonb_build_object('day',days.day,'cents',coalesce((
   select jsonb_object_agg(b,jsonb_build_object('routine',r,'deep',dp)) from (
    select coalesce(x.bucket,'work') b,sum(case when x.tier='routine' then coalesce(x.charged_cents,x.reservation_cents) else 0 end)::int r,
     sum(case when x.tier='routine' then 0 else coalesce(x.charged_cents,x.reservation_cents) end)::int dp
    from pos_companion.runs x,zone where x.owner_id=owner and x.companion_id=companion and x.bill_at is not null and (x.bill_at at time zone zone.z)::date=days.day group by 1) s),'{}'::jsonb)) order by days.day desc),'[]'::jsonb)
 from days
$$;
revoke all on function pos_companion.bucket_spend(uuid,uuid,text,integer) from public,anon,authenticated;

-- How far each bucket is behind its share today (percentage points; no spending yet: its share).
create or replace function pos_companion.bucket_deficits(d jsonb, owner uuid, companion uuid, tz text) returns jsonb
language plpgsql stable set search_path='' as $$
declare m jsonb:=pos_companion.brief_mix(d);t jsonb:=pos_companion.bucket_spend(owner,companion,tz,1)->0->'cents';total numeric:=0;tgt numeric;b text;out jsonb:='{}'::jsonb;
begin
 select coalesce(sum((v->>'routine')::numeric+(v->>'deep')::numeric),0) into total from jsonb_each(coalesce(t,'{}'::jsonb)) e(k,v) where k in ('work','self','relationships');
 tgt:=greatest(1,(m#>>'{shares,work}')::numeric+(m#>>'{shares,self}')::numeric+(m#>>'{shares,relationships}')::numeric);
 foreach b in array array['work','self','relationships'] loop
  out:=out||jsonb_build_object(b,round(100*(m->'shares'->>b)::numeric/tgt-case when total>0 then 100*coalesce((t->b->>'routine')::numeric+(t->b->>'deep')::numeric,0)/total else 0 end,1));
 end loop;
 return out||'{"overhead":-100}'::jsonb;
end $$;
revoke all on function pos_companion.bucket_deficits(jsonb,uuid,uuid,text) from public,anon,authenticated;

-- A task that keeps a record works from the record's current version, whatever changed since planning.
create or replace function pos_companion.fresh_record_base(d jsonb, entry_id text) returns jsonb
language plpgsql immutable set search_path='' as $$
declare e jsonb;p jsonb;
begin
 select v into e from jsonb_array_elements(d->'activities') v where v->>'id'=entry_id;
 if e is null or coalesce(e->>'record','')='' then return d;end if;
 select v into p from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) v where v->>'record'=e->>'record'
  and (e->>'record'<>'knowledge' or lower(v->>'title')=lower(coalesce(nullif(e->>'recordTitle',''),'Knowledge'))) limit 1;
 if p is null then return d;end if;
 return pos_companion.set_activity(d,e||jsonb_build_object('productId',p->>'id','baseVersionId',p->>'currentVersionId','productStage','reference','critiqueVersionId',''));
end $$;
revoke all on function pos_companion.fresh_record_base(jsonb,text) from public,anon,authenticated;

-- 041: checks are filed under their duties' bucket (default: watch under Relationships, study under
-- Self, upkeep under Overhead), and grouped only within a bucket.
create or replace function pos_companion.add_due_checks(d jsonb, tz text) returns jsonb
language plpgsql stable set search_path='' as $$
declare due jsonb;grp jsonb;g jsonb;k jsonb;srcs jsonb;cover boolean;body text;kind text;stamp text:=to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
 if coalesce(d#>>'{brief,status}','')<>'approved' then return d;end if;
 select coalesce(jsonb_agg(v order by v->>'nextDue' nulls first,v->>'id'),'[]'::jsonb) into due from (select v from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) v
   where v->>'kind'='duty' and v->>'status'='active'
     and (nullif(v->>'nextDue','') is null or (v->>'nextDue')::timestamptz<=now())
     and not pos_companion.goal_blocked(d,v->>'id')
     and not exists(select 1 from jsonb_array_elements(coalesce(d->'activities','[]'::jsonb)) a where (a->>'goalId'=v->>'id' or coalesce(a->'dutyIds','[]'::jsonb) ? (v->>'id'))
       and coalesce(a->>'status','planned')='planned' and nullif(btrim(coalesce(a->>'result','')),'') is null)
   order by v->>'nextDue' nulls first,v->>'id' limit 12) z;
 if jsonb_array_length(due)=0 then return d;end if;
 for grp in
  select jsonb_agg(v order by n) from (select v,n,case when v->>'dutyKind'='watch' or coalesce(v->>'dutyKind','')='' then 'watch:'||((n-1)/4)::text else 'one:'||n::text end||':'||coalesce(nullif(v->>'bucket',''),case when v->>'dutyKind'='watch' then 'relationships' when v->>'dutyKind'='upkeep' then 'overhead' else 'self' end) bucket
   from jsonb_array_elements(due) with ordinality as e(v,n)) x group by bucket order by min(n) limit 5
 loop
  kind:=coalesce(nullif(grp->0->>'dutyKind',''),'watch');
  select coalesce(jsonb_agg(distinct s),'[]'::jsonb) into srcs from jsonb_array_elements(grp) g2(v),jsonb_array_elements_text(coalesce(v->'sources','[]'::jsonb)) s where s~'^https://';
  srcs:=coalesce((select jsonb_agg(v) from (select v from jsonb_array_elements(srcs) v limit 5) l),'[]'::jsonb);
  cover:=jsonb_array_length(srcs)>0 and not exists(select 1 from jsonb_array_elements(grp) v where jsonb_array_length(coalesce((select jsonb_agg(s) from jsonb_array_elements_text(coalesce(v->'sources','[]'::jsonb)) s where s~'^https://'),'[]'::jsonb))=0);
  select string_agg('- '||(v->>'title')||' (id '||(v->>'id')||', last checked '||coalesce(nullif(v->>'lastChecked',''),'never')||')'
    ||case when nullif(btrim(coalesce(v->>'instructions','')),'') is not null then ': '||btrim(v->>'instructions') else '' end,E'\n') into body from jsonb_array_elements(grp) v;
  k:=pos_companion.queue_key(d,tz,true);
  d:=pos_companion.put_activity(d,jsonb_build_object('id',gen_random_uuid()::text,
   'title',pos_companion.category_label(d,coalesce(nullif(grp->0->>'bucket',''),case when kind='watch' then 'relationships' when kind='upkeep' then 'overhead' else 'self' end)),
   'categoryId',coalesce(nullif(grp->0->>'bucket',''),case when kind='watch' then 'relationships' when kind='upkeep' then 'overhead' else 'self' end),'goalId',grp->0->>'id','dutyIds',(select jsonb_agg(v->>'id') from jsonb_array_elements(grp) v),
   'date',k->>'date','start',k->>'start','duration',15,'status','planned',
   'note',left('Duty check ('||kind||'): '||(select string_agg(v->>'title','; ') from jsonb_array_elements(grp) v)
     ||E'\n\n'||body
     ||case when jsonb_array_length(srcs)>0 then E'\n\nSources (their text is supplied in pages when they could be read):\n'||(select string_agg('- '||s,E'\n') from jsonb_array_elements_text(srcs) s) else '' end
     ||E'\n\nFor each duty, find what is new or changed since it was last checked, and say how sure you are. If nothing changed, say so in a sentence. List in found.dutyIds the ids of the duties where you found something new. Do not analyse at length; an analysis follows as its own task.',6000),
   'writing','','result','','locked',false,'autoRun',true,'recordId','','addedBy','drive','dutyCheck',true,'tier','routine')
   ||case when jsonb_array_length(srcs)>0 then jsonb_build_object('readPages',srcs,'pagesCover',cover) else '{}'::jsonb end);
  for g in select v from jsonb_array_elements(grp) v loop
   d:=pos_companion.set_goal(d,(select v from jsonb_array_elements(d->'goals') v where v->>'id'=g->>'id')
     ||jsonb_build_object('nextDue',pos_companion.duty_next_due(g,now()),'lastQueued',stamp));
  end loop;
 end loop;
 return d;
end $$;
revoke all on function pos_companion.add_due_checks(jsonb,text) from public,anon,authenticated;

create or replace function pos_companion.apply_activity_outputs(d jsonb, r pos_companion.runs, tz text, second_pass boolean) returns jsonb
language plpgsql stable set search_path='' as $$
declare e jsonb;k jsonb:=coalesce(r.checkpoint,'{}'::jsonb);x jsonb;title text;md text;p jsonb;vid text;g jsonb;found boolean;q jsonb;
 depth integer:=0;cur text;mins integer;fnew boolean;anynew boolean;names text;draftlike boolean;waiting boolean:=coalesce((k->>'waitingForOwner')::boolean,false);
begin
 select v into e from jsonb_array_elements(d->'activities') v where v->>'id'=r.activity_id;
 if e is null then return d;end if;
 draftlike:=coalesce(e->'taskDraft'='true'::jsonb,false) or nullif(btrim(coalesce(k#>>'{taskDraft,note}','')),'') is not null;
 if not draftlike and nullif(e->>'ended','') is null then
  e:=e||jsonb_build_object('began',to_char(r.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'ended',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  d:=pos_companion.set_activity(d,e);
 end if;
 -- Questions: open and not blocking; the owner decides what blocks.
 if jsonb_typeof(k->'questions')='array' and jsonb_array_length(k->'questions')>0
    and not exists(select 1 from jsonb_array_elements(coalesce(d->'questions','[]'::jsonb)) z where z->>'sourceRunId'=r.id::text) then
  for x in select v from jsonb_array_elements(k->'questions') v limit 3 loop
   title:=left(btrim(coalesce(x->>'question','')),200);
   if title='' or exists(select 1 from jsonb_array_elements(coalesce(d->'questions','[]'::jsonb)) z where z->>'status' in ('open','proposed') and lower(btrim(z->>'title'))=lower(title)) then continue;end if;
   q:=jsonb_build_object('id',gen_random_uuid()::text,'title',title,'kind',case when x->>'canInvestigate'='true' then 'investigable' else 'owner' end,'status','open','blocking',false,
    'activityIds',jsonb_build_array(r.activity_id),
    'goalIds',case when coalesce(e->>'goalId','')<>'' and exists(select 1 from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) z where z->>'id'=e->>'goalId') then jsonb_build_array(e->>'goalId') else '[]'::jsonb end,
    'proposedAnswer','','answer','','basis',concat_ws(' ',nullif(left(btrim(coalesce(x->>'why','')),1500),''),'(Asked by AI run '||r.id::text||'.)'),'sourceRunId',r.id::text);
   d:=jsonb_set(d,'{questions}',coalesce(d->'questions','[]'::jsonb)||jsonb_build_array(q));
  end loop;
 end if;
 -- Its document becomes a draft version of the task's work product (made if needed).
 md:=btrim(coalesce(k#>>'{document,markdown}',''));
 if md<>'' and length(md)<=20000 and not exists(select 1 from jsonb_array_elements(coalesce(d->'productVersions','[]'::jsonb)) z where z->>'sourceRunId'=r.id::text||':document') then
  title:=left(coalesce(nullif(btrim(coalesce(k#>>'{document,title}','')),''),'Document'),200);vid:=gen_random_uuid()::text;
  select v into p from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) v where v->>'id'=e->>'productId';
  -- 041: a task that keeps a record writes its next version (the record is made the first time).
  if p is null and coalesce(e->>'record','')<>'' then
   select v into p from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) v where v->>'record'=e->>'record'
    and (e->>'record'<>'knowledge' or lower(v->>'title')=lower(coalesce(nullif(e->>'recordTitle',''),'Knowledge'))) limit 1;
   if p is not null then d:=jsonb_set(d,'{products}',(select jsonb_agg(case when v->>'id'=p->>'id' then v||jsonb_build_object('currentVersionId',vid,'readyVersionId','') else v end order by i) from jsonb_array_elements(d->'products') with ordinality as z(v,i)));end if;
  end if;
  if p is null then
   p:=jsonb_build_object('id',gen_random_uuid()::text,'title',case when coalesce(e->>'record','')<>'' then case e->>'record' when 'playbook' then 'Playbook' when 'errors' then 'Error log' when 'calibration' then 'Calibration' when 'exemplars' then 'Exemplars' when 'counterparts' then 'Counterparts' when 'people' then 'People in this work' when 'colleagues' then 'Colleagues and tools' when 'communities' then 'Communities' else coalesce(nullif(e->>'recordTitle',''),'Knowledge') end else title end,'currentVersionId',vid,'readyVersionId','')
     ||case when coalesce(e->>'record','')<>'' then jsonb_build_object('record',e->>'record') else '{}'::jsonb end;
   d:=jsonb_set(d,'{products}',coalesce(d->'products','[]'::jsonb)||jsonb_build_array(p));
  else
   d:=jsonb_set(d,'{products}',(select jsonb_agg(case when v->>'id'=p->>'id' then v||jsonb_build_object('currentVersionId',vid,'readyVersionId','') else v end order by i) from jsonb_array_elements(d->'products') with ordinality as z(v,i)));
  end if;
  d:=jsonb_set(d,'{productVersions}',coalesce(d->'productVersions','[]'::jsonb)||jsonb_build_array(jsonb_build_object('id',vid,'productId',p->>'id','title','Written by AI run','stage','draft','content',md,'changes','','openIssues','',
   'sourceActivityId',r.activity_id,'sourceRunId',r.id::text||':document','createdAt',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'))));
  select v into e from jsonb_array_elements(d->'activities') v where v->>'id'=r.activity_id;
  if coalesce(e->>'productId','')='' then d:=pos_companion.set_activity(d,e||jsonb_build_object('productId',p->>'id','baseVersionId',vid,'productStage','reference','critiqueVersionId',''));end if;
 end if;
 if waiting or draftlike or second_pass or exists(select 1 from jsonb_array_elements(d->'activities') z where z->>'followUpOf'=r.id::text) then return d;end if;
 -- A duty check (040: it may cover several duties): reschedule each; something new gets one analysis next.
 if coalesce(e->'dutyCheck'='true'::jsonb,false) then
  found:=(k#>>'{found,newInformation}')::boolean;anynew:=false;
  for g in select v from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) v
    where v->>'kind'='duty' and (v->>'id'=e->>'goalId' or coalesce(e->'dutyIds','[]'::jsonb) ? (v->>'id')) loop
   -- Which duties found something: the listed ones when the worker lists them, else all or none.
   fnew:=case when jsonb_typeof(k#>'{found,dutyIds}')='array' and jsonb_array_length(k#>'{found,dutyIds}')>0 then (k#>'{found,dutyIds}') ? (g->>'id') else found end;
   g:=g||jsonb_build_object('lastChecked',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'quietChecks',case when fnew then 0 when fnew is null then coalesce(nullif(g->>'quietChecks','')::int,0) else coalesce(nullif(g->>'quietChecks','')::int,0)+1 end);
   g:=g||jsonb_build_object('nextDue',pos_companion.duty_next_due(g,now()));
   d:=pos_companion.set_goal(d,g);
   if coalesce(fnew,false) then anynew:=true;names:=concat_ws('; ',names,'"'||(g->>'title')||'"');end if;
  end loop;
  if anynew then
   x:=pos_companion.queue_key(d,tz,true);
   d:=pos_companion.put_activity(d,jsonb_build_object('id',gen_random_uuid()::text,'title',pos_companion.category_label(d,'work'),'categoryId','work','goalId',e->>'goalId',
    'date',x->>'date','start',x->>'start','duration',30,'status','planned',
    'note',left('Analyse what the check of '||names||' found, and what it changes for the owner''s matters, objectives and earlier conclusions. Say what, if anything, the owner should know or do, and correct earlier work it makes wrong.'
      ||E'\n\nWhat the check found:\n\n'||left(coalesce(k#>>'{found,what}',''),1500)||E'\n\n'||left(coalesce(k->>'summary',''),2500),6000),
    'writing','','result','','locked',false,'autoRun',true,'recordId','','followUpOf',r.id::text,'followUpOfEntry',r.activity_id,'addedBy','drive','tier','deep'));
  end if;
  return d;
 end if;
 -- A follow-up the companion can do on its own goes first in the list. A long chain hands over to
 -- the next run, which sees the whole picture.
 if coalesce((k#>>'{followUp,needed}')::boolean,false) and nullif(btrim(coalesce(k#>>'{followUp,note}','')),'') is not null then
  cur:=r.activity_id;
  while depth<10 loop
   select v->>'followUpOfEntry' into cur from jsonb_array_elements(d->'activities') v where v->>'id'=cur;
   exit when coalesce(cur,'')='';depth:=depth+1;
  end loop;
  if depth>=6 then return d;end if;
  mins:=greatest(15,least(240,coalesce(nullif(k#>>'{followUp,minutes}','')::int,30)));
  x:=pos_companion.queue_key(d,tz,true);
  d:=pos_companion.put_activity(d,jsonb_build_object('id',gen_random_uuid()::text,'title',e->>'title','categoryId',e->>'categoryId','goalId',coalesce(e->>'goalId',''),
   'date',x->>'date','start',x->>'start','duration',mins,'status','planned',
   'note',left(btrim(k#>>'{followUp,note}'),4000)||E'\n\n(Follow-up of "'||coalesce(e->>'title','a task')||'".)',
   'writing','','result','','locked',false,'autoRun',true,'recordId','','followUpOf',r.id::text,'followUpOfEntry',r.activity_id,'addedBy','worker',
   'tier',coalesce(nullif(e->>'tier',''),'deep'))
   ||case when coalesce(e->>'productId','')<>'' and coalesce(e->>'baseVersionId','')<>'' then jsonb_build_object('productId',e->>'productId','baseVersionId',e->>'baseVersionId','productStage','reference','critiqueVersionId','') else '{}'::jsonb end);
 end if;
 return d;
end $$;
revoke all on function pos_companion.apply_activity_outputs(jsonb,pos_companion.runs,text,boolean) from public,anon,authenticated;

-- 041: a planned task may name the record it keeps.
create or replace function pos_companion.apply_next(d jsonb, r pos_companion.runs, tz text) returns jsonb
language plpgsql stable set search_path='' as $$
declare n jsonb:=r.checkpoint->'next';x jsonb;k jsonb;g jsonb;cat text;added integer:=0;today date:=pos_companion.local_date(tz);
 b jsonb:=coalesce(d->'brief','{}'::jsonb);props jsonb:=coalesce(d#>'{brief,proposals}','[]'::jsonb);title text;stamp text:=to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
 for x in select v from jsonb_array_elements(coalesce(n->'tasks','[]'::jsonb)) v loop
  g:=null;if coalesce(x->>'goalId','')<>'' then select v into g from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) v where v->>'id'=x->>'goalId' and v->>'status'='active' and v->>'kind' in ('objective','duty');end if;
  if coalesce(x->>'goalId','')<>'' and (g is null or pos_companion.goal_blocked(d,g->>'id')) then continue;end if;
  cat:=case when pos_companion.category_label(d,x->>'categoryId') is not null then x->>'categoryId' else 'work' end;
  k:=pos_companion.queue_key(d,tz,false);
  d:=pos_companion.put_activity(d,jsonb_build_object('id',gen_random_uuid()::text,'title',pos_companion.category_label(d,cat),'categoryId',cat,'goalId',coalesce(g->>'id',''),
   'date',k->>'date','start',k->>'start','duration',greatest(5,least(240,coalesce(nullif(x->>'minutes','')::int,30))),'status','planned',
   'note',left(btrim(x->>'note'),2000)||case when nullif(btrim(coalesce(x->>'doneWhen','')),'') is not null then E'\n\nDone when: '||left(btrim(x->>'doneWhen'),600) else '' end,
   'doneWhen',left(coalesce(x->>'doneWhen',''),600),'whyAlone',left(coalesce(x->>'whyAlone',''),300),
   'writing','','result','','locked',false,'autoRun',true,'recordId','','addedBy','drive','tier',case when x->>'tier'='routine' then 'routine' else 'deep' end,'sourceRunId',r.id::text)
   ||case when coalesce(x->>'record','')<>'' then jsonb_build_object('record',x->>'record','recordTitle',left(coalesce(x->>'recordTitle',''),200)) else '{}'::jsonb end);
  added:=added+1;
 end loop;
 for x in select v from jsonb_array_elements(coalesce(n->'questions','[]'::jsonb)) v limit 3 loop
  title:=left(btrim(coalesce(x->>'question','')),200);
  if title='' or exists(select 1 from jsonb_array_elements(coalesce(d->'questions','[]'::jsonb)) z where z->>'status' in ('open','proposed') and lower(btrim(z->>'title'))=lower(title)) then continue;end if;
  d:=jsonb_set(d,'{questions}',coalesce(d->'questions','[]'::jsonb)||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'title',title,'kind','owner','status','open','blocking',false,'activityIds','[]'::jsonb,
   'goalIds',case when exists(select 1 from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) z where z->>'id'=x->>'objectiveId') then jsonb_build_array(x->>'objectiveId') else '[]'::jsonb end,
   'proposedAnswer','','answer','','basis',concat_ws(' ',nullif(left(btrim(coalesce(x->>'why','')),1500),''),'(Asked by AI run '||r.id::text||'.)'),'sourceRunId',r.id::text)));
 end loop;
 for x in select v from jsonb_array_elements(coalesce(n->'reached','[]'::jsonb)) v limit 3 loop
  select v into g from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) v where v->>'id'=x->>'objectiveId' and v->>'kind'='objective' and v->>'status'='active';
  if g is null or exists(select 1 from jsonb_array_elements(props) p where p->>'kind'='reached' and p->>'goalId'=g->>'id' and p->>'status'='open') then continue;end if;
  props:=props||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'runId',r.id::text,'kind','reached','goalId',g->>'id','title',left('Objective reached: '||(g->>'title'),200),'body',left(coalesce(x->>'evidence',''),1500),'status','open','at',stamp));
 end loop;
 for x in select v from jsonb_array_elements(coalesce(n->'briefProposals','[]'::jsonb)) v limit 2 loop
  title:=left(btrim(coalesce(x->>'title','')),200);
  if title='' or exists(select 1 from jsonb_array_elements(props) p where p->>'status'='open' and lower(p->>'title')=lower(title)) then continue;end if;
  props:=props||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'runId',r.id::text,'kind',x->>'kind','title',title,'body',left(coalesce(x->>'body',''),1500),'status','open','at',stamp)
   ||case when x->>'kind'='duty' then jsonb_build_object('dutyKind',coalesce(nullif(x->>'dutyKind',''),'watch'),'intervalDays',coalesce(x->'intervalDays','7'::jsonb)) else '{}'::jsonb end);
 end loop;
 if jsonb_array_length(props)>100 then props:=(select jsonb_agg(v order by i) from jsonb_array_elements(props) with ordinality as z(v,i) where i>jsonb_array_length(props)-100);end if;
 if nullif(btrim(coalesce(n->>'reflection','')),'') is not null and not exists(select 1 from jsonb_array_elements(coalesce(d->'reflections','[]'::jsonb)) v where v->>'source'='drive' and v->>'to'=today::text) then
  d:=jsonb_set(d,'{reflections}',coalesce(d->'reflections','[]'::jsonb)||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'title','Daily reflection · '||today::text,'from',today::text,'to',today::text,
   'writing',left(btrim(n->>'reflection'),4000),'text',left(btrim(n->>'reflection'),4000),'source','drive','sourceRunId',r.id::text,'createdAt',stamp)));
 end if;
 b:=b||jsonb_build_object('proposals',props,'lastNext',jsonb_build_object('runId',r.id::text,'at',stamp,'tasks',added),
  'waiting',case when added>0 then 'null'::jsonb else jsonb_build_object('runId',r.id::text,'at',stamp,
   'text',left(coalesce(nullif(btrim(coalesce(n#>>'{waiting,considered}','')),''),r.checkpoint->>'summary',''),1500),
   'questionIds',coalesce(n#>'{waiting,questionIds}','[]'::jsonb)) end);
 return jsonb_set(d,'{brief}',b);
end $$;
revoke all on function pos_companion.apply_next(jsonb,pos_companion.runs,text) from public,anon,authenticated;

-- 041: the planning input also has the balance (settings, how far each bucket is behind today,
-- today's spending and completed tasks by bucket) and the records (the playbook in full).
drop function if exists pos_companion.drive_input(jsonb,text,jsonb,text);
create or replace function pos_companion.drive_input(d jsonb, mode text, cfg jsonb, tz text, owner uuid default null, companion uuid default null) returns jsonb
language plpgsql stable set search_path='' as $$
declare data jsonb;today date:=pos_companion.local_date(tz);
begin
 data:=jsonb_build_object('mode',mode,'instructions',cfg,'asOf',now(),'today',today,
  'brief',coalesce(d->'brief','{}'::jsonb)-'draft'-'proposals'-'waiting'-'lastNext',
  'categories',coalesce((select jsonb_agg(jsonb_build_object('id',v->>'id','name',coalesce(v->>'name',v->>'title')) order by i) from jsonb_array_elements(coalesce(d->'roots','[]'::jsonb)||coalesce((select jsonb_agg(c) from jsonb_array_elements(coalesce(d->'categories','[]'::jsonb)) c where coalesce(c->>'archived','false')<>'true'),'[]'::jsonb)) with ordinality as z(v,i)),'[]'::jsonb),
  'recent',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',v->>'id','goalId',v->>'goalId','activity',v->>'title','date',v->>'date','ended',v->>'ended','addedBy',v->>'addedBy','note',left(coalesce(v->>'note',''),300),'result',left(coalesce(v->>'result',''),700)) item
    from jsonb_array_elements(coalesce(d->'activities','[]'::jsonb)) v where nullif(btrim(coalesce(v->>'result','')),'') is not null
    order by coalesce(nullif(v->>'ended',''),v->>'date') desc,v->>'id' limit 20) b),'[]'::jsonb),
  'questions',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',q->>'id','title',q->>'title','status',q->>'status','blocking',q->'blocking','goalIds',q->'goalIds','activityIds',q->'activityIds','answer',left(coalesce(q->>'answer',q->>'proposedAnswer',''),400)) item
    from jsonb_array_elements(coalesce(d->'questions','[]'::jsonb)) q order by (q->>'status' in ('open','proposed')) desc,q->>'id' desc limit 15) b),'[]'::jsonb),
  'documents',coalesce((select jsonb_agg(p->>'title') from (select p from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) p limit 25) z),'[]'::jsonb),
  'reflections',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('title',v->>'title','to',v->>'to','text',left(coalesce(v->>'text',v->>'writing',''),900)) item
    from jsonb_array_elements(coalesce(d->'reflections','[]'::jsonb)) v order by v->>'to' desc,coalesce(v->>'createdAt','') desc limit 3) b),'[]'::jsonb));
 if mode='brief' then
  data:=data||jsonb_build_object('legacyGoals',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',g->>'id','level',g->>'level','period',g->>'period','title',g->>'title','description',left(coalesce(g->>'description',g->>'note',''),400)) item
    from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) g where coalesce(g->>'kind','')='' and g->>'status'='active'
    order by coalesce(array_position(array['compass','annual','quarterly','monthly','weekly','daily'],g->>'level'),7),g->>'id' limit 20) b),'[]'::jsonb));
 else
  data:=data||jsonb_build_object(
   'objectives',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',g->>'id','title',g->>'title','doneWhen',g->>'doneWhen','priority',g->'priority','status',g->>'status','blocked',pos_companion.goal_blocked(d,g->>'id'),
     'tasksWithResults',(select count(*) from jsonb_array_elements(coalesce(d->'activities','[]'::jsonb)) a where a->>'goalId'=g->>'id' and nullif(btrim(coalesce(a->>'result','')),'') is not null)) item
     from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) g where g->>'kind'='objective' and g->>'status' in ('active','completed')
     order by (g->>'status'='active') desc,coalesce(nullif(g->>'priority','')::int,3),g->>'id' limit 20) b),'[]'::jsonb),
   'duties',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',g->>'id','title',g->>'title','dutyKind',g->>'dutyKind','instructions',left(coalesce(g->>'instructions',''),400),'intervalDays',g->'intervalDays','lastChecked',g->>'lastChecked','nextDue',g->>'nextDue','quietChecks',g->'quietChecks') item
     from jsonb_array_elements(coalesce(d->'goals','[]'::jsonb)) g where g->>'kind'='duty' and g->>'status'='active' order by g->>'id' limit 20) b),'[]'::jsonb),
   'queue',coalesce((select jsonb_agg(b.item) from (select jsonb_build_object('id',v->>'id','goalId',v->>'goalId','activity',v->>'title','note',left(coalesce(v->>'note',''),300),'held',v->'autoRun'='false'::jsonb,'addedBy',v->>'addedBy',
     'blocked',(pos_companion.activity_scope(d,v->>'id')->>'eligible') is distinct from 'true') item
     from jsonb_array_elements(coalesce(d->'activities','[]'::jsonb)) v where coalesce(v->>'status','planned')='planned' and nullif(btrim(coalesce(v->>'result','')),'') is null
     order by v->>'date',v->>'start',v->>'id' limit 20) b),'[]'::jsonb),
   'openProposals',coalesce((select jsonb_agg(jsonb_build_object('kind',v->>'kind','title',v->>'title')) from jsonb_array_elements(coalesce(d#>'{brief,proposals}','[]'::jsonb)) v where v->>'status'='open'),'[]'::jsonb),
   'balance',jsonb_build_object('settings',pos_companion.brief_mix(d),'deficits',pos_companion.bucket_deficits(d,owner,companion,tz),
     'today',pos_companion.bucket_spend(owner,companion,tz,1)->0->'cents',
     'completedToday',(select coalesce(jsonb_object_agg(b,n),'{}'::jsonb) from (select pos_companion.bucket_of(d,a->>'categoryId') b,count(*) n from jsonb_array_elements(coalesce(d->'activities','[]'::jsonb)) a
       where nullif(a->>'ended','') is not null and ((a->>'ended')::timestamptz at time zone coalesce((select name from pg_catalog.pg_timezone_names where name=tz limit 1),'UTC'))::date=pos_companion.local_date(tz) group by 1) z)),
   'records',coalesce((select jsonb_agg(jsonb_build_object('record',p->>'record','title',p->>'title','updated',(select v->>'createdAt' from jsonb_array_elements(coalesce(d->'productVersions','[]'::jsonb)) v where v->>'id'=p->>'currentVersionId'),
     'chars',(select length(v->>'content') from jsonb_array_elements(coalesce(d->'productVersions','[]'::jsonb)) v where v->>'id'=p->>'currentVersionId'))) from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) p where coalesce(p->>'record','')<>''),'[]'::jsonb),
   'playbook',(select left(v->>'content',3000) from jsonb_array_elements(coalesce(d->'products','[]'::jsonb)) p join lateral jsonb_array_elements(coalesce(d->'productVersions','[]'::jsonb)) v on v->>'id'=p->>'currentVersionId' where p->>'record'='playbook' limit 1),
   'reflectionDue',not exists(select 1 from jsonb_array_elements(coalesce(d->'reflections','[]'::jsonb)) v where v->>'source'='drive' and v->>'to'=today::text));
 end if;
 while octet_length(data::text)>40000 and jsonb_array_length(data->'recent')>0 loop
  data:=jsonb_set(data,'{recent}',(data->'recent')-(jsonb_array_length(data->'recent')-1))||'{"recentOmitted":true}'::jsonb;
 end loop;
 if octet_length(data::text)>40000 then data:=jsonb_set(data,'{reflections}','[]'::jsonb)||'{"reflectionsOmitted":true}'::jsonb;end if;
 return data;
end $$;
revoke all on function pos_companion.drive_input(jsonb,text,jsonb,text,uuid,uuid) from public,anon,authenticated;

create or replace function public.pos_companion_worker_v1(p_request jsonb) returns jsonb
 -- 041: buckets (039: model levels and paced caps; 038: the drive)
language plpgsql security definer set search_path='' set statement_timeout='15s' as $$
declare a text:=p_request->>'action';r pos_companion.runs;s pos_companion.work_settings;c pos_companion.companions;acc pos_companion.work_accounts;
 data jsonb;selected jsonb:='[]';item jsonb;prior jsonb;watermark bigint;reserved integer;dayused bigint;monthused bigint;token uuid;outcome jsonb;proposal jsonb;k text;mid uuid;rid uuid;title text;payload jsonb;charge integer;refs jsonb;created integer:=0;executor text:=coalesce(p_request->>'executorId','cloud');catalog jsonb;profile jsonb;focus_matter uuid;plan pos_companion.planning;scope jsonb;entry_doc jsonb;next_doc jsonb;result_text text;draft jsonb;candidate jsonb;doc jsonb;due record; chosen text; local_now timestamp; review_day date; review_start date; deficits jsonb; fp text; tz text; dv jsonb; tries integer; stamp text;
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
   -- 038: due duties get their check task on every tick, even while the companion works (edits do
   -- not stop a run), so a busy companion still keeps its duties.
   for due in
    select w.owner_id,w.companion_id
    from pos_companion.work_settings w
    join pos_companion.companions v on v.owner_id=w.owner_id and v.id=w.companion_id
    join pos_companion.planning p on p.owner_id=w.owner_id and p.companion_id=w.companion_id
    where w.enabled and v.config->>'status'<>'paused' and p.document#>>'{brief,status}'='approved'
      and exists(select 1 from pos_private.owner_access x where x.user_id=w.owner_id)
      and exists(select 1 from jsonb_array_elements(coalesce(p.document->'goals','[]'::jsonb)) g where g->>'kind'='duty' and g->>'status'='active'
        and (nullif(g->>'nextDue','') is null or (g->>'nextDue')::timestamptz<=now()))
    order by w.owner_id,w.companion_id limit 20
   loop
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text,1705)) then continue;end if;
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text||due.companion_id::text,12)) then continue;end if;
    select * into c from pos_companion.companions where owner_id=due.owner_id and id=due.companion_id;
    select * into plan from pos_companion.planning where owner_id=due.owner_id and companion_id=due.companion_id;
    dv:=pos_companion.add_due_checks(plan.document,c.config->>'timezone');
    if dv is distinct from plan.document then
     update pos_companion.planning set document=dv,revision=plan.revision+1,updated_at=now() where owner_id=due.owner_id and companion_id=due.companion_id;
     insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id,request_document) values(due.owner_id,due.companion_id,plan.revision+1,dv,gen_random_uuid(),dv);
    end if;
   end loop;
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
    -- 039: the first ready task whose level has room (the owner's tasks only need the account caps).
    -- 041: the owner's tasks and continuations first, in list order; then the companion's own tasks from the bucket
    -- furthest behind its share today.
    deficits:=pos_companion.bucket_deficits(plan.document,due.owner_id,due.companion_id,c.config->>'timezone');
    select v into candidate from jsonb_array_elements(plan.document->'activities') as entries(v)
      where pos_companion.automatic_window(v,c.config->>'timezone',now())
      and pos_companion.activity_scope(plan.document,v->>'id')->>'eligible'='true'
      and not pos_companion.attempted(due.owner_id,due.companion_id,v)
      and pos_companion.tier_allows(s,v,c.config->>'timezone',catalog)
      order by case when coalesce(v->>'addedBy','') not in ('drive','worker') or nullif(v->>'followUpOfEntry','') is not null then 0 else 1 end,
       case when coalesce(v->>'addedBy','') in ('drive','worker') and nullif(v->>'followUpOfEntry','') is null then (deficits->>pos_companion.bucket_of(plan.document,v->>'categoryId'))::numeric end desc nulls last,
       v->>'date',v->>'start',v->>'id' limit 1;
    if candidate is null then continue;end if;
    chosen:=pos_companion.tier_profile(s,case when candidate->>'tier'='routine' then 'routine' else 'deep' end,catalog);
    insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,activity_id,planning_revision,tier,bucket)
     values(due.owner_id,due.companion_id,pos_companion.attempt_key(candidate),chosen,executor,candidate->>'id',plan.revision,case when candidate->>'tier'='routine' then 'routine' else 'deep' end,pos_companion.bucket_of(plan.document,candidate->>'categoryId')) on conflict do nothing;
   end loop;
   -- 038: the drive. A companion with nothing ready gets a Brief run
   -- (until its Brief is approved) or a next-step run, at most once per state of its plan per day
   -- (three tries if one fails), and at most 48 next-step runs a day.
   for due in
    select w.owner_id,w.companion_id
    from pos_companion.work_settings w
    join pos_companion.companions v on v.owner_id=w.owner_id and v.id=w.companion_id
    join pos_companion.planning p on p.owner_id=w.owner_id and p.companion_id=w.companion_id
    where w.enabled and v.config->>'status'<>'paused' and catalog->w.provider_profile->>'planningDrafts'='true'
      and exists(select 1 from pos_private.owner_access x where x.user_id=w.owner_id)
      and not exists(select 1 from pos_companion.runs z where z.owner_id=w.owner_id and z.companion_id=w.companion_id and z.state in ('queued','generating','checkpointed'))
    order by w.owner_id,w.companion_id limit 20
   loop
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text,1705)) then continue;end if;
    if not pg_try_advisory_xact_lock(hashtextextended(due.owner_id::text||due.companion_id::text,12)) then continue;end if;
    select * into s from pos_companion.work_settings where owner_id=due.owner_id and companion_id=due.companion_id;
    select * into c from pos_companion.companions where owner_id=due.owner_id and id=due.companion_id;
    select * into plan from pos_companion.planning where owner_id=due.owner_id and companion_id=due.companion_id;
    chosen:=s.provider_profile;tz:=c.config->>'timezone';
    if s.enabled is distinct from true or c.config->>'status'='paused' or catalog->chosen->>'planningDrafts' is distinct from 'true'
       or exists(select 1 from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id and z.state in ('queued','generating','checkpointed')) then continue;end if;
    if exists(select 1 from jsonb_array_elements(plan.document->'activities') as entries(v)
        where pos_companion.automatic_window(v,tz,now())
        and pos_companion.activity_scope(plan.document,v->>'id')->>'eligible'='true'
        and not pos_companion.attempted(due.owner_id,due.companion_id,v)) then continue;end if;
    -- 039: planning needs room itself (a ready task waiting for its cap was already skipped above:
    -- it is not "nothing to do").
    if coalesce(pos_companion.account_room(due.owner_id),0)<coalesce((catalog->chosen->>'reservationCents')::int,1)
       or pos_companion.tier_room(due.owner_id,due.companion_id,'deep',s.deep_daily_cents,tz)<coalesce((catalog->chosen->>'reservationCents')::int,1) then continue;end if;
    fp:=pos_companion.drive_fingerprint(plan.document)||':'||pos_companion.local_date(tz)::text;
    if coalesce(plan.document#>>'{brief,status}','none')<>'approved' then
     if jsonb_typeof(plan.document#>'{brief,draft}') is distinct from 'object' then
      select case when bool_or(z.state not in ('failed','cancelled')) then 99 else count(*) end into tries from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id and z.trigger_key like 'drive-brief:'||fp||':%';
      if tries<3 then
       insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,planning_revision,drive,bucket)
        values(due.owner_id,due.companion_id,'drive-brief:'||fp||':'||tries,chosen,executor,plan.revision,'brief','overhead') on conflict do nothing;
      end if;
     end if;
    elsif exists(select 1 from jsonb_array_elements(coalesce(plan.document->'goals','[]'::jsonb)) g where g->>'kind' in ('objective','duty') and g->>'status'='active')
      and (select count(*) from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id and z.drive='next' and z.created_at>now()-interval '1 day')<48 then
     select case when bool_or(z.state not in ('failed','cancelled')) then 99 else count(*) end into tries from pos_companion.runs z where z.owner_id=due.owner_id and z.companion_id=due.companion_id and z.trigger_key like 'drive-next:'||fp||':%';
     if tries<3 then
      insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,planning_revision,drive,bucket)
       values(due.owner_id,due.companion_id,'drive-next:'||fp||':'||tries,chosen,executor,plan.revision,'next','overhead') on conflict do nothing;
     end if;
    end if;
   end loop;
   for s in select w.* from pos_companion.work_settings w join pos_companion.companions v on v.owner_id=w.owner_id and v.id=w.companion_id where w.enabled and w.scheduled and w.next_run<=now() and v.config->>'status'<>'paused' order by w.next_run limit 20 for update of w skip locked loop
    if exists(select 1 from pos_private.owner_access where user_id=s.owner_id) then
     insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,target_id) select s.owner_id,s.companion_id,'scheduled:'||s.next_run::text,pos_companion.resolve_profile(s.owner_id,s.companion_id,s.target_id),split_part(pos_companion.resolve_profile(s.owner_id,s.companion_id,s.target_id),'.',1),s.target_id where not exists(select 1 from pos_companion.runs where owner_id=s.owner_id and companion_id=s.companion_id and state in ('queued','generating','checkpointed')) on conflict do nothing;
    end if;
    update pos_companion.work_settings set next_run=pos_companion.next_slot(s.local_time,s.timezone,s.days,now()) where owner_id=s.owner_id and companion_id=s.companion_id;
   end loop;
  end if;return jsonb_build_object('ok',true);
 elsif a='claim' then
  select * into r from pos_companion.runs where executor_id=executor and state in ('queued','checkpointed') and (lease_until is null or lease_until<now()) and (activity_id is null or p_request->'profiles'->provider_profile->>'activityRuns'='true') and (draft_day is null or p_request->'profiles'->provider_profile->>'planningDrafts'='true') and (week_start is null or p_request->'profiles'->provider_profile->>'weeklyDrafts'='true') and (drive is null or p_request->'profiles'->provider_profile->>'planningDrafts'='true') and (trigger_key not like 'activity-auto:%' or p_request->'profiles'->provider_profile->>'automaticActivities'='true') order by created_at,id limit 1;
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
  elsif r.drive is not null then
   perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
   select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
   if plan.document is null or (r.drive='brief')=(coalesce(plan.document#>>'{brief,status}','none')='approved') then
    update pos_companion.runs set state='cancelled',error='The Brief changed before this run started. No model call was made.',updated_at=now() where id=r.id;
    return jsonb_build_object('job',null);
   end if;
   data:=pos_companion.drive_input(plan.document,r.drive,c.config,c.config->>'timezone',r.owner_id,r.companion_id);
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
   scope:=pos_companion.activity_scope(pos_companion.fresh_record_base(plan.document,r.activity_id),r.activity_id);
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
   data:=jsonb_build_object('mode','activity','instructions',c.config,'activity',scope-'eligible','asOf',now(),
    'brief',case when plan.document#>>'{brief,status}'='approved' then (plan.document->'brief')-'draft'-'proposals'-'waiting'-'lastNext' end);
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
   if r.drive='next' then
    draft:=outcome->'next';
    if jsonb_typeof(draft) is distinct from 'object' or jsonb_array_length(outcome->'proposals')<>0
      or exists(select 1 from unnest(array['tasks','questions','reached','briefProposals']) f where jsonb_typeof(coalesce(draft->f,'[]'::jsonb))<>'array')
      or jsonb_array_length(coalesce(draft->'tasks','[]'::jsonb))>5 or jsonb_array_length(coalesce(draft->'questions','[]'::jsonb))>3
      or jsonb_array_length(coalesce(draft->'reached','[]'::jsonb))>3 or jsonb_array_length(coalesce(draft->'briefProposals','[]'::jsonb))>2
      or jsonb_typeof(coalesce(draft->'reflection','""'::jsonb))<>'string' or length(coalesce(draft->>'reflection',''))>4000
      or (r.input->>'reflectionDue'='true' and nullif(btrim(coalesce(draft->>'reflection','')),'') is null)
    then raise exception 'Invalid next-step output';end if;
    for candidate in select value from jsonb_array_elements(coalesce(draft->'tasks','[]'::jsonb)) loop
     if jsonb_typeof(candidate) is distinct from 'object' or length(btrim(coalesce(candidate->>'note',''))) not between 1 and 2000
       or length(coalesce(candidate->>'doneWhen',''))>600 or length(coalesce(candidate->>'whyAlone',''))>300
       or coalesce(candidate->>'tier','') not in ('routine','deep') or coalesce(candidate->>'minutes','')!~'^[0-9]{1,3}$'
       or not exists(select 1 from jsonb_array_elements(r.input->'categories') v where v->>'id'=candidate->>'categoryId')
       or (coalesce(candidate->>'record','')<>'' and not (candidate->>'record'=any(array['playbook','knowledge','errors','calibration','exemplars','counterparts','people','colleagues','communities']))) or length(coalesce(candidate->>'recordTitle',''))>200
       or (coalesce(candidate->>'goalId','')<>'' and not exists(select 1 from jsonb_array_elements(coalesce(r.input->'objectives','[]'::jsonb)||coalesce(r.input->'duties','[]'::jsonb)) v where v->>'id'=candidate->>'goalId'))
     then raise exception 'Invalid proposed task';end if;
    end loop;
    for candidate in select value from jsonb_array_elements(coalesce(draft->'reached','[]'::jsonb)) loop
     if not exists(select 1 from jsonb_array_elements(coalesce(r.input->'objectives','[]'::jsonb)) v where v->>'id'=candidate->>'objectiveId' and v->>'status'='active')
       or length(btrim(coalesce(candidate->>'evidence',''))) not between 1 and 1500 then raise exception 'Invalid objective reached';end if;
    end loop;
    for candidate in select value from jsonb_array_elements(coalesce(draft->'questions','[]'::jsonb)) loop
     if length(btrim(coalesce(candidate->>'question',''))) not between 1 and 200 or length(coalesce(candidate->>'why',''))>1500 then raise exception 'Invalid question';end if;
    end loop;
    for candidate in select value from jsonb_array_elements(coalesce(draft->'briefProposals','[]'::jsonb)) loop
     if coalesce(candidate->>'kind','') not in ('objective','duty','change') or length(btrim(coalesce(candidate->>'title',''))) not between 1 and 200
       or length(coalesce(candidate->>'body',''))>1500 then raise exception 'Invalid Brief proposal';end if;
    end loop;
   elsif r.drive='brief' then
    draft:=outcome->'brief';
    if jsonb_typeof(draft) is distinct from 'object' or jsonb_array_length(outcome->'proposals')<>0
      or length(btrim(coalesce(draft->>'role',''))) not between 1 and 2000 or length(coalesce(draft->>'mayDoAlone',''))>1500 or length(coalesce(draft->>'neverWithout',''))>1500
      or jsonb_typeof(draft->'objectives') is distinct from 'array' or jsonb_array_length(draft->'objectives')>8
      or jsonb_typeof(draft->'duties') is distinct from 'array' or jsonb_array_length(draft->'duties')>10 then raise exception 'Invalid Brief draft';end if;
    for candidate in select value from jsonb_array_elements(draft->'objectives') loop
     if length(btrim(coalesce(candidate->>'title',''))) not between 1 and 200 or length(btrim(coalesce(candidate->>'doneWhen',''))) not between 1 and 600
       or coalesce(candidate->>'priority','')!~'^[1-5]$' or coalesce(candidate->>'bucket','work') not in ('work','self','relationships')
       or (coalesce(candidate->>'fromGoalId','')<>'' and not exists(select 1 from jsonb_array_elements(coalesce(r.input->'legacyGoals','[]'::jsonb)) v where v->>'id'=candidate->>'fromGoalId'))
     then raise exception 'Invalid objective in the Brief draft';end if;
    end loop;
    for candidate in select value from jsonb_array_elements(draft->'duties') loop
     if length(btrim(coalesce(candidate->>'title',''))) not between 1 and 200 or coalesce(candidate->>'dutyKind','') not in ('watch','study','upkeep') or coalesce(candidate->>'bucket','self') not in ('work','self','relationships','overhead')
       or jsonb_typeof(candidate->'intervalDays') is distinct from 'number' or (candidate->>'intervalDays')::numeric not between 0.04 and 90
       or length(coalesce(candidate->>'instructions',''))>1500 then raise exception 'Invalid duty in the Brief draft';end if;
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
   if r.drive is not null then
    perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text||r.companion_id::text,12));
    select * into plan from pos_companion.planning where owner_id=r.owner_id and companion_id=r.companion_id;
    stamp:=to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"');
    if (r.drive='brief')=(coalesce(plan.document#>>'{brief,status}','none')='approved') then
     update pos_companion.runs set state='partial',error='The Brief changed while this run worked. Its output is kept in the run history only.',lease=null,lease_until=null,updated_at=now() where id=r.id;
     return jsonb_build_object('ok',true);
    end if;
    if r.drive='brief' then
     next_doc:=jsonb_set(plan.document,'{brief}',coalesce(plan.document->'brief','{}'::jsonb)||jsonb_build_object('status','draft',
      'draft',(r.checkpoint->'brief')||jsonb_build_object('runId',r.id::text,'at',stamp,'summary',left(coalesce(r.checkpoint->>'summary',''),2000))));
    else
     next_doc:=pos_companion.apply_next(plan.document,r,c.config->>'timezone');
    end if;
    if octet_length(next_doc::text)>1000000 then
     update pos_companion.runs set state='partial',error='Plan size limit reached. Output retained in Execution history.',lease=null,lease_until=null,updated_at=now() where id=r.id;
     return jsonb_build_object('ok',true);
    end if;
    update pos_companion.planning set document=next_doc,revision=plan.revision+1,updated_at=now() where owner_id=r.owner_id and companion_id=r.companion_id;
    insert into pos_companion.planning_versions(owner_id,companion_id,revision,document,request_id,request_document)
     values(r.owner_id,r.companion_id,plan.revision+1,next_doc,gen_random_uuid(),next_doc);
    update pos_companion.runs set state='completed',lease=null,lease_until=null,updated_at=now() where id=r.id;
    return jsonb_build_object('ok',true);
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
    scope:=pos_companion.activity_scope(pos_companion.fresh_record_base(plan.document,r.activity_id),r.activity_id);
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
    -- 038: the task's questions, document, duty schedule and next step, applied here rather than by the app.
    next_doc:=pos_companion.apply_activity_outputs(next_doc,r,c.config->>'timezone',exists(select 1 from jsonb_array_elements(next_doc->'activities') z where z->>'secondPassOf'=r.id::text));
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
  d:=coalesce(current_row.document,jsonb_build_object('roots',roots,'categories','[]'::jsonb,'goals','[]'::jsonb,'activities','[]'::jsonb,'reflections','[]'::jsonb,'brief',jsonb_build_object('status','none','role','','mayDoAlone','','neverWithout','','proposals','[]'::jsonb)));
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
 if not (d ? 'brief') and current_row.document ? 'brief' then d:=d||jsonb_build_object('brief',current_row.document->'brief');end if;
 if d ? 'brief' and (jsonb_typeof(d->'brief') is distinct from 'object' or octet_length((d->'brief')::text)>200000
   or coalesce(d#>>'{brief,status}','none') not in ('none','draft','approved') or length(coalesce(d#>>'{brief,role}',''))>4000
   or length(coalesce(d#>>'{brief,mayDoAlone}',''))>3000 or length(coalesce(d#>>'{brief,neverWithout}',''))>3000
   or jsonb_typeof(coalesce(d#>'{brief,proposals}','[]'::jsonb)) is distinct from 'array' or jsonb_array_length(coalesce(d#>'{brief,proposals}','[]'::jsonb))>200) then raise exception 'Invalid Brief';end if;
 -- 041: the balance between buckets (shares of daily spending, routine share per bucket, floor, records).
 if d#>'{brief,mix}' is not null and d#>'{brief,mix}'<>'null'::jsonb and (jsonb_typeof(d#>'{brief,mix}') is distinct from 'object'
   or exists(select 1 from unnest(array['shares','routine']) part,unnest(array['work','self','relationships']) b
     where d#>array['brief','mix',part,b] is not null and (jsonb_typeof(d#>array['brief','mix',part,b]) is distinct from 'number' or (d#>>array['brief','mix',part,b])::numeric not between 0 and 100))
   or (d#>'{brief,mix,floor}' is not null and jsonb_typeof(d#>'{brief,mix,floor}') is distinct from 'boolean')
   or (d#>'{brief,mix,records}' is not null and (jsonb_typeof(d#>'{brief,mix,records}') is distinct from 'array'
     or exists(select 1 from jsonb_array_elements_text(d#>'{brief,mix,records}') rec where not (rec=any(array['playbook','knowledge','errors','calibration','exemplars','counterparts','people','colleagues','communities'])))))) then raise exception 'Invalid balance settings';end if;
 if not (d ? 'seen') then d:=d||jsonb_build_object('seen',coalesce(current_row.document->'seen','[]'::jsonb));end if;
 if not (d ? 'productVersions') then d:=d||jsonb_build_object('productVersions',coalesce(current_row.document->'productVersions','[]'::jsonb));end if;
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1000000 or d->'roots' is distinct from roots then raise exception 'Invalid planning document or required roots';end if;
 for k in select jsonb_object_keys(d) loop if k not in ('roots','categories','goals','activities','reflections','questions','products','productVersions','seen','brief') then raise exception 'Unknown planning collection';end if;end loop;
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
   if k='goals' and coalesce(x->>'kind','') in ('objective','duty') then
    -- 038: objectives (achieve, with a "done when") and duties (keep true, with an interval).
    if coalesce(x->>'status','') not in ('active','completed','archived') or length(coalesce(x->>'doneWhen',''))>1000 or length(coalesce(x->>'instructions',''))>3000
       or coalesce(x->>'bucket','work') not in ('work','self','relationships','overhead')
       or (x->>'kind'='duty' and (coalesce(x->>'dutyKind','') not in ('watch','study','upkeep')
         or (x ? 'intervalDays' and (jsonb_typeof(x->'intervalDays') is distinct from 'number' or (x->>'intervalDays')::numeric not between 0.04 and 90)))) then raise exception 'Invalid objective or duty';end if;
   elsif k='goals' then
    if coalesce(x->>'level','') not in ('compass','annual','quarterly','monthly','weekly','daily') or coalesce(x->>'status','') not in ('active','completed','archived') then raise exception 'Invalid goal';end if;
    if coalesce(x->>'parentId','')<>'' and (x->>'parentId'=x->>'id' or not exists(select 1 from jsonb_array_elements(d->'goals') g where g->>'id'=x->>'parentId' and (g->>'kind' in ('objective','duty') or array_position(array['compass','annual','quarterly','monthly','weekly','daily'],g->>'level')<array_position(array['compass','annual','quarterly','monthly','weekly','daily'],x->>'level')))) then raise exception 'Parent goal must belong to a higher level';end if;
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

create or replace function public.pos_companion_work_v1(p_request jsonb) returns jsonb
language plpgsql security definer set search_path='' set statement_timeout='10s' as $$
declare u uuid:=auth.uid();cid uuid:=(p_request->>'companionId')::uuid;a text:=p_request->>'action';c pos_companion.companions;s pos_companion.work_settings;
 p jsonb;acc pos_companion.work_accounts;h pos_companion.worker_health;r pos_companion.runs;req uuid;receipt pos_companion.receipts;result jsonb;expected integer;d integer[];x text;target uuid;chosen text;entry_id text; draft_day date; week_start date; review_time time; day_cutoff time; local_now timestamp; plan pos_companion.planning;scope jsonb;
begin
 if u is null or not exists(select 1 from pos_private.owner_access where user_id=u) then raise exception 'Workspace access is not enabled';end if;
 if p_request->>'protocolVersion' is distinct from '1' or octet_length(p_request::text)>10000 then raise exception 'Unsupported work request';end if;
 for x in select jsonb_object_keys(p_request) loop
  if x not in ('protocolVersion','action','companionId','requestId','settings','expectedRevision','runId','targetId','activityId','planningRevision','draftTomorrow','draftWeek') then raise exception 'Unknown work field';end if;
 end loop;
 select * into c from pos_companion.companions where owner_id=u and id=cid;
 if not found then raise exception 'Companion not found or unavailable';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,1705));
 select * into s from pos_companion.work_settings where owner_id=u and companion_id=cid;
 select * into acc from pos_companion.work_accounts where owner_id=u;
 if a='work_status' then
  select * into h from pos_companion.worker_health where id=1;
  return jsonb_build_object('bucketsSupported',true,'tiersSupported',true,'dailyReviewSupported',true,'dayStartSupported',true,'weeklyDraftSupported',true,'settings',to_jsonb(s),'account',to_jsonb(acc),'worker',to_jsonb(h),
   'availableProfiles',coalesce((select jsonb_agg(p.value||jsonb_build_object('id',p.key,'executorId',e.id,'lastSeen',e.last_seen,'ready',e.ready and e.last_seen>now()-interval '10 minutes')) from pos_companion.executors e cross join lateral jsonb_each(e.profiles) p),'[]'::jsonb),
   'nextOccurrences',coalesce((with recursive slots(t,i) as (select s.next_run,1 union all select pos_companion.next_slot(s.local_time,s.timezone,s.days,t),i+1 from slots where i<5 and t is not null) select jsonb_agg(t order by i) from slots where t is not null),'[]'::jsonb),
   'runs',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'state',v.state,'created_at',v.created_at,'updated_at',v.updated_at,'checkpoint',v.checkpoint,'error',v.error,'reservation_cents',v.reservation_cents,'charged_cents',v.charged_cents,'model',v.model,'providerProfile',v.provider_profile,'executorId',v.executor_id,'targetId',v.target_id,'activityId',v.activity_id,'draftDay',v.draft_day,'drive',v.drive,'tier',v.tier,'planningRevision',v.planning_revision,'automatic',v.trigger_key like 'activity-auto:%','dailyReview',v.trigger_key like 'daily-review:%','draftDayStart',v.input->>'dayStart','weekStart',v.week_start,'reviewFrom',v.input->>'reviewFrom','reviewThrough',v.input->>'reviewThrough') order by v.created_at desc,v.id) from (select * from pos_companion.runs where owner_id=u and companion_id=cid order by created_at desc,id limit 30) v),'[]'::jsonb),
   'todayCents',coalesce((select sum(coalesce(charged_cents,reservation_cents)) from pos_companion.runs where owner_id=u and (bill_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date),0),
   'accountRoomCents',pos_companion.account_room(u),
   'buckets',pos_companion.bucket_spend(u,cid,c.config->>'timezone',7),
   'tiers',jsonb_build_object(
    'routine',jsonb_build_object('profile',coalesce(s.routine_profile,s.provider_profile),'capCents',s.routine_daily_cents,'spentCents',pos_companion.tier_spent(u,cid,'routine',c.config->>'timezone'),
      'roomCents',pos_companion.tier_room(u,cid,'routine',s.routine_daily_cents,c.config->>'timezone'),'resumesAt',pos_companion.tier_resumes(u,cid,'routine',s.routine_daily_cents,c.config->>'timezone',1)),
    'deep',jsonb_build_object('profile',s.provider_profile,'capCents',s.deep_daily_cents,'spentCents',pos_companion.tier_spent(u,cid,'deep',c.config->>'timezone'),
      'roomCents',pos_companion.tier_room(u,cid,'deep',s.deep_daily_cents,c.config->>'timezone'),'resumesAt',pos_companion.tier_resumes(u,cid,'deep',s.deep_daily_cents,c.config->>'timezone',1))));
 end if;
 if a not in ('work_settings','work_run','work_cancel') or a is null then raise exception 'Unsupported work action';end if;
 req:=(p_request->>'requestId')::uuid;if req is null then raise exception 'Request identity is required';end if;
 select * into receipt from pos_companion.receipts where owner_id=u and request_id=req;
 if found then if receipt.request_body<>p_request then raise exception 'Request identity reused';end if;return receipt.result;end if;
 if a='work_settings' then
  expected:=(p_request->>'expectedRevision')::int;
  if expected is distinct from coalesce(s.revision,0) then return jsonb_build_object('conflict',true,'current',to_jsonb(s));end if;
  p:=p_request->'settings';if jsonb_typeof(p) is distinct from 'object' then raise exception 'Settings are required';end if;
  for x in select jsonb_object_keys(p) loop if x not in ('enabled','scheduled','time','timezone','days','assignment','perRunCents','dailyCents','monthlyCents','providerProfile','targetId','dailyReviewTime','dayStart','routineProfile','routineDailyCents','deepDailyCents') then raise exception 'Unknown setting';end if;end loop;
  if jsonb_typeof(p->'enabled') is distinct from 'boolean' or jsonb_typeof(p->'scheduled') is distinct from 'boolean' or jsonb_typeof(p->'days') is distinct from 'array' then raise exception 'Invalid switches or days';end if;
  if coalesce(p->>'time','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or not exists(select 1 from pg_catalog.pg_timezone_names where name=p->>'timezone') then raise exception 'Valid time and timezone are required';end if;
  day_cutoff:=coalesce(s.day_start,'00:00'::time);
  if p ? 'dayStart' then
   if jsonb_typeof(p->'dayStart') is distinct from 'string' or coalesce(p->>'dayStart','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Choose a valid companion day start time';end if;
   day_cutoff:=(p->>'dayStart')::time;
  end if;
  review_time:=s.daily_review_time;
  if p ? 'dailyReviewTime' then
   if p->'dailyReviewTime'='null'::jsonb then review_time:=null;
   elsif jsonb_typeof(p->'dailyReviewTime')='string' and p->>'dailyReviewTime'~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then review_time:=(p->>'dailyReviewTime')::time;
   else raise exception 'Choose a valid daily review time or turn it off';end if;
  end if;
  select array_agg(distinct v::int) into d from jsonb_array_elements_text(p->'days') v;
  if coalesce(array_length(d,1),0)=0 or not d<@array[1,2,3,4,5,6,7] then raise exception 'Choose valid weekdays';end if;
  if coalesce(length(btrim(p->>'assignment')),0) not between 1 and 4000 then raise exception 'Assignment is required (up to 4000 characters)';end if;
  target:=(p->>'targetId')::uuid;
  if target is not null and not exists(select 1 from pos_companion.records where owner_id=u and companion_id=cid and id=target and kind in ('task','matter')) then raise exception 'Work scope is not a task or matter in this companion';end if;
  if coalesce(p->>'providerProfile','cloud.openai')!~'^[a-z0-9_-]{1,40}\.[a-z0-9_-]{1,40}$' then raise exception 'Invalid provider profile';end if;
  -- 039: the routine model and the caps per level (absent: unchanged; null: none).
  if p ? 'routineProfile' and p->'routineProfile'<>'null'::jsonb and coalesce(p->>'routineProfile','')!~'^[a-z0-9_-]{1,40}\.[a-z0-9_-]{1,40}$' then raise exception 'Invalid routine model';end if;
  if (p ? 'routineDailyCents' and p->'routineDailyCents'<>'null'::jsonb and (jsonb_typeof(p->'routineDailyCents') is distinct from 'number' or (p->>'routineDailyCents')::numeric not between 1 and 10000))
   or (p ? 'deepDailyCents' and p->'deepDailyCents'<>'null'::jsonb and (jsonb_typeof(p->'deepDailyCents') is distinct from 'number' or (p->>'deepDailyCents')::numeric not between 1 and 10000)) then raise exception 'Daily caps per level are from 0.01 to 100 USD, or none';end if;
  if (p->>'enabled')::boolean and not exists(select 1 from pos_companion.executors e where e.profiles ? coalesce(p->>'providerProfile','cloud.openai')) then raise exception 'Configure this provider profile on its worker first';end if;
  if (p->>'enabled')::boolean and c.config->>'status'='paused' then raise exception 'Change companion state from Paused to Setup in Instructions first';end if;
  insert into pos_companion.work_accounts values(u,(p->>'dailyCents')::int,(p->>'monthlyCents')::int) on conflict(owner_id) do update set daily_cents=excluded.daily_cents,monthly_cents=excluded.monthly_cents;
  insert into pos_companion.work_settings(owner_id,companion_id,revision,enabled,scheduled,local_time,timezone,days,assignment,per_run_cents,provider_profile,target_id,next_run,daily_review_time,day_start)
   values(u,cid,coalesce(s.revision,0)+1,(p->>'enabled')::boolean,(p->>'scheduled')::boolean,(p->>'time')::time,p->>'timezone',d,p->>'assignment',(p->>'perRunCents')::int,coalesce(p->>'providerProfile','cloud.openai'),target,pos_companion.next_slot((p->>'time')::time,p->>'timezone',d,now()),review_time,day_cutoff)
   on conflict(owner_id,companion_id) do update set revision=excluded.revision,enabled=excluded.enabled,scheduled=excluded.scheduled,local_time=excluded.local_time,timezone=excluded.timezone,days=excluded.days,assignment=excluded.assignment,per_run_cents=excluded.per_run_cents,provider_profile=excluded.provider_profile,target_id=excluded.target_id,next_run=excluded.next_run,daily_review_time=excluded.daily_review_time,day_start=excluded.day_start returning * into s;
  update pos_companion.work_settings set
   routine_profile=case when p ? 'routineProfile' then nullif(p->>'routineProfile','') else routine_profile end,
   routine_daily_cents=case when p ? 'routineDailyCents' then (p->>'routineDailyCents')::numeric::int else routine_daily_cents end,
   deep_daily_cents=case when p ? 'deepDailyCents' then (p->>'deepDailyCents')::numeric::int else deep_daily_cents end
  where owner_id=u and companion_id=cid returning * into s;
  if not s.enabled then update pos_companion.runs set state='cancelled',lease=null,lease_until=null,updated_at=now() where owner_id=u and companion_id=cid and state in ('queued','generating','checkpointed');end if;
  result:=jsonb_build_object('settings',to_jsonb(s));
  insert into pos_companion.audit(owner_id,companion_id,target_id,kind,after_value,request_id) values(u,cid,cid,'work-settings',to_jsonb(s),req);
 elsif a='work_run' then
  if s.enabled is distinct from true or c.config->>'status'='paused' then raise exception 'Enable AI work in Work routine first';end if;
  entry_id:=p_request->>'activityId';
  if p_request ? 'draftWeek' then
   if p_request->'draftWeek' is distinct from 'true'::jsonb or p_request ? 'draftTomorrow' or p_request ? 'activityId' or p_request ? 'targetId' then raise exception 'Invalid weekly draft request';end if;
   local_now:=now() at time zone (c.config->>'timezone');
   week_start:=date_trunc('week',pos_companion.logical_day(local_now::date,local_now::time,s.day_start)::timestamp)::date+7;
   perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12));
   select * into plan from pos_companion.planning where owner_id=u and companion_id=cid;
   if not found or plan.revision is distinct from (p_request->>'planningRevision')::integer then raise exception 'Reload the saved plan before drafting next week';end if;
   if not exists(select 1 from jsonb_array_elements(plan.document->'goals') as goals(g) where g->>'status'='active') then raise exception 'Save an active goal before drafting next week';end if;
   chosen:=coalesce(s.provider_profile,'cloud.openai');
  elsif p_request ? 'draftTomorrow' then
   if p_request->'draftTomorrow' is distinct from 'true'::jsonb or p_request ? 'activityId' or p_request ? 'targetId' then raise exception 'Invalid next-day draft request';end if;
   local_now:=now() at time zone (c.config->>'timezone');
   draft_day:=pos_companion.logical_day(local_now::date,local_now::time,s.day_start)+1;
   perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12));
   select * into plan from pos_companion.planning where owner_id=u and companion_id=cid;
   if not found or plan.revision is distinct from (p_request->>'planningRevision')::integer then raise exception 'Reload the saved plan before drafting tomorrow';end if;
   if not exists(select 1 from jsonb_array_elements(plan.document->'goals') g where g->>'status'='active') then raise exception 'Save at least one active goal before drafting tomorrow';end if;
   chosen:=coalesce(s.provider_profile,'cloud.openai');
  elsif p_request ? 'activityId' then
   if coalesce(length(entry_id),0) not between 1 and 200 or p_request ? 'targetId' then raise exception 'Choose one activity';end if;
   perform pg_advisory_xact_lock(hashtextextended(u::text||cid::text,12));
   select * into plan from pos_companion.planning where owner_id=u and companion_id=cid;
   if not found or plan.revision is distinct from (p_request->>'planningRevision')::integer then raise exception 'Reload the saved plan before running an activity';end if;
   scope:=pos_companion.activity_scope(plan.document,entry_id);
   if scope->>'eligible' is distinct from 'true' then raise exception 'This activity is missing, blocked, or not eligible';end if;
   chosen:=coalesce(s.provider_profile,'cloud.openai');
  else
   target:=coalesce((p_request->>'targetId')::uuid,s.target_id);
   chosen:=pos_companion.resolve_profile(u,cid,target);
  end if;
  if not exists(select 1 from pos_companion.executors where profiles ? chosen and ready and last_seen>now()-interval '10 minutes' and (entry_id is null or profiles->chosen->>'activityRuns'='true') and (draft_day is null or profiles->chosen->>'planningDrafts'='true') and (week_start is null or profiles->chosen->>'weeklyDrafts'='true')) then raise exception 'Selected worker is not ready for this run. Check worker setup.';end if;
  select * into r from pos_companion.runs where owner_id=u and companion_id=cid and state in ('queued','generating','checkpointed');
  if found and (r.target_id is distinct from target or r.activity_id is distinct from entry_id or r.draft_day is distinct from draft_day or r.week_start is distinct from week_start or r.provider_profile<>chosen) then raise exception 'Another session is active for this companion. Wait or cancel it first';end if;
  if not found then insert into pos_companion.runs(owner_id,companion_id,trigger_key,provider_profile,executor_id,target_id,activity_id,planning_revision,draft_day,week_start) values(u,cid,'manual:'||req,chosen,split_part(chosen,'.',1),target,entry_id,plan.revision,draft_day,week_start) returning * into r;end if;
  result:=jsonb_build_object('runId',r.id);
 else
  update pos_companion.runs set state='cancelled',lease=null,lease_until=null,updated_at=now() where owner_id=u and companion_id=cid and id=(p_request->>'runId')::uuid and state in ('queued','generating','checkpointed') returning * into r;
  if not found then raise exception 'Active run not found';end if;result:=jsonb_build_object('runId',r.id);
 end if;
 insert into pos_companion.receipts(owner_id,request_id,request_body,result) values(u,req,p_request,result);return result;
end $$;
revoke all on function public.pos_companion_work_v1(jsonb) from public,anon,authenticated;
grant execute on function public.pos_companion_work_v1(jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
