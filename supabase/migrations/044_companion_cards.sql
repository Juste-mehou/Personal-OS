-- Apply after 043.
-- 044: companion cards, the first step of the shared layer between companions. Each companion keeps a
-- short card (brief.card: what it is working on, its top open items, what it needs from or can offer
-- the others), rewritten by its next-step run together with the daily reflection, or as soon as it has
-- none. Every next-step and Brief run sees the owner's other companions' roles and cards as
-- input.colleagues: a fixed, small cost (at most 8 companions, 300 + 1000 characters each) that does
-- not grow with their records. Cards are information for colleagues, never instructions; a companion
-- cannot change another's records. Design: docs/COMPANION_SHARED_LAYER.md.
begin;

-- The owner's other companions, each with its role and card. Empty when owner or companion is unknown.
create or replace function pos_companion.colleague_cards(owner uuid, companion uuid) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(z.item order by z.name,z.id),'[]'::jsonb) from (
  select c.id,coalesce(nullif(btrim(c.config->>'name'),''),'Companion') as name,
   jsonb_build_object('name',coalesce(nullif(btrim(c.config->>'name'),''),'Companion'),
    'role',left(coalesce(nullif(btrim(p.document#>>'{brief,role}'),''),c.config->>'purpose',''),300),
    'card',left(coalesce(p.document#>>'{brief,card,text}',''),1000),
    'cardUpdated',p.document#>>'{brief,card,at}',
    'paused',coalesce(c.config->>'status','')='paused') item
  from pos_companion.companions c
  left join pos_companion.planning p on p.owner_id=c.owner_id and p.companion_id=c.id
  where owner is not null and companion is not null and c.owner_id=owner and c.id<>companion
  order by 2,1 limit 8) z
$$;
revoke all on function pos_companion.colleague_cards(uuid,uuid) from public,anon,authenticated;

create or replace function pos_companion.drive_input(d jsonb, mode text, cfg jsonb, tz text, owner uuid default null, companion uuid default null) returns jsonb
language plpgsql stable set search_path='' as $$
declare data jsonb;today date:=pos_companion.local_date(tz);
begin
 data:=jsonb_build_object('mode',mode,'instructions',cfg,'asOf',now(),'today',today,
  'colleagues',pos_companion.colleague_cards(owner,companion),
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
 if jsonb_typeof(n->'card')='string' and nullif(btrim(n->>'card'),'') is not null then
  b:=b||jsonb_build_object('card',jsonb_build_object('text',left(btrim(n->>'card'),1000),'at',stamp,'runId',r.id::text));
 end if;
 b:=b||jsonb_build_object('proposals',props,'lastNext',jsonb_build_object('runId',r.id::text,'at',stamp,'tasks',added),
  'waiting',case when added>0 then 'null'::jsonb else jsonb_build_object('runId',r.id::text,'at',stamp,
   'text',left(coalesce(nullif(btrim(coalesce(n#>>'{waiting,considered}','')),''),r.checkpoint->>'summary',''),1500),
   'questionIds',coalesce(n#>'{waiting,questionIds}','[]'::jsonb)) end);
 return jsonb_set(d,'{brief}',b);
end $$;
revoke all on function pos_companion.apply_next(jsonb,pos_companion.runs,text) from public,anon,authenticated;

commit;
