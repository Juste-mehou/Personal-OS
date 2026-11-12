-- Apply after 039.
-- 040: fewer paid searches. Due watch duties are checked together (up to 4 per check task, one
-- search session); a check lists its duties' source addresses for the worker to read directly, and
-- when every duty in it has sources the worker reads them instead of searching. The worker says, per
-- duty, where it found something new (found.dutyIds), so each duty's interval backs off on its own.
begin;
-- 040: due duties get check tasks, first in the list. Watch duties are checked together (up to 4
-- in one task, so one search session covers them); study and upkeep duties each get their own. A
-- check lists the duties' source addresses for the worker to read directly (readPages); when every
-- duty in it has sources, the worker reads them instead of searching (pagesCover).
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
  select jsonb_agg(v order by n) from (select v,n,case when v->>'dutyKind'='watch' or coalesce(v->>'dutyKind','')='' then 'watch:'||((n-1)/4)::text else 'one:'||n::text end bucket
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
   'title',pos_companion.category_label(d,case when kind='upkeep' then 'overhead' else 'self' end),
   'categoryId',case when kind='upkeep' then 'overhead' else 'self' end,'goalId',grp->0->>'id','dutyIds',(select jsonb_agg(v->>'id') from jsonb_array_elements(grp) v),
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
  if p is null then
   p:=jsonb_build_object('id',gen_random_uuid()::text,'title',title,'currentVersionId',vid,'readyVersionId','');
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

notify pgrst,'reload schema';
commit;
