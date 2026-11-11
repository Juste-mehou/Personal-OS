begin;
create or replace function pos_companion.activity_scope(d jsonb, entry_id text) returns jsonb
language sql stable set search_path='' as $$
with recursive entry as (
 select v from jsonb_array_elements(d->'activities') as elements(v) where v->>'id'=entry_id
), goal_chain(v,depth) as (
 select g,1 from entry join lateral jsonb_array_elements(d->'goals') as elements(g) on g->>'id'=entry.v->>'goalId'
 union all
 select g,depth+1 from goal_chain join lateral jsonb_array_elements(d->'goals') as elements(g) on g->>'id'=goal_chain.v->>'parentId' where depth<6
), related as (
 select a from entry join lateral jsonb_array_elements(d->'activities') as x(a) on a->>'id'<>entry_id
 where (nullif(entry.v->>'goalId','') is not null and a->>'goalId'=entry.v->>'goalId')
    or a->>'id'=entry.v->>'followUpOfEntry'
), history_candidates as (
 select a-'aiSources'||jsonb_build_object('note',left(coalesce(a->>'note',''),1000),'writing',left(coalesce(a->>'writing',''),1000),'result',left(coalesce(a->>'result',''),2000),'contextExcerpt',true) as v,
 coalesce(a->>'ended',a->>'date') as at from related,entry
 where nullif(a->>'result','') is not null or nullif(a->>'ended','') is not null or a->>'id'=entry.v->>'followUpOfEntry'
), bounded_history as (
 select v,sum(octet_length(v::text)) over(order by at desc,v->>'id') as bytes,row_number() over(order by at desc,v->>'id') as n from history_candidates
), source_candidates as (
 select distinct on (s->>'fileId',s->>'sha256') s||jsonb_build_object('sourceActivityId',a->>'id') as source,coalesce(a->>'ended',a->>'date') as at
 from related cross join lateral jsonb_array_elements(coalesce(a->'aiSources','[]'::jsonb)) as sources(s)
 order by s->>'fileId',s->>'sha256',coalesce(a->>'ended',a->>'date') desc
), bounded_sources as (
 select source,sum(octet_length(source::text)) over(order by at desc,source->>'fileId') as bytes,
 row_number() over(order by at desc,source->>'fileId') as n from source_candidates
), questions as (
 select q from jsonb_array_elements(d->'questions') as elements(q)
 where (q->'activityIds') ? entry_id or exists(select 1 from goal_chain g where (q->'goalIds') ? (g.v->>'id'))
)
select jsonb_build_object('entry',entry.v,
 'workProduct',(select jsonb_build_object('title',p->>'title','phase',entry.v->>'productStage',
   'base',(select ver from jsonb_array_elements(d->'productVersions') as versions(ver)
           where ver->>'productId'=p->>'id' and ver->>'id'=entry.v->>'baseVersionId'),
   'critique',(select ver from jsonb_array_elements(d->'productVersions') as versions(ver)
           where ver->>'productId'=p->>'id' and ver->>'id'=entry.v->>'critiqueVersionId' and entry.v->>'productStage'='revision'))
   from jsonb_array_elements(d->'products') as products(p) where p->>'id'=entry.v->>'productId'),
 'eligible',coalesce(entry.v->>'status' in ('planned','doing'),false)
   and (exists(select 1 from jsonb_array_elements(d->'roots') as elements(v) where v->>'id'=entry.v->>'categoryId')
     or exists(select 1 from jsonb_array_elements(d->'categories') as elements(v) where v->>'id'=entry.v->>'categoryId' and coalesce(v->>'archived','false')='false'))
   and not exists(select 1 from questions where q->>'blocking'='true' and q->>'status'<>'validated'),
 'goals',coalesce((select jsonb_agg(v order by depth) from goal_chain),'[]'::jsonb),
 'questions',coalesce((select jsonb_agg(q order by q->>'id') from jsonb_array_elements(d->'questions') as x(q)
 where (q->'activityIds') ? entry_id or exists(select 1 from goal_chain g where (q->'goalIds') ? (g.v->>'id'))
 or exists(select 1 from related where (q->'activityIds') ? (a->>'id'))),'[]'::jsonb),
 'contextSources',coalesce((select jsonb_agg(source order by n) from bounded_sources where n<=3 and bytes<=16000),'[]'::jsonb),
 'contextSourcesAvailable',(select count(*) from source_candidates),
 'reflections',coalesce((select jsonb_agg(v order by v->>'to' desc,v->>'id') from (
   select v from jsonb_array_elements(d->'reflections') as reflection(v)
   where (coalesce(v->>'goalId','')='' and coalesce(v->>'activityId','')='')
     or v->>'activityId'=entry_id or exists(select 1 from goal_chain g where g.v->>'id'=reflection.v->>'goalId')
   order by v->>'to' desc,v->>'id' limit 5) limited),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(v order by n) from bounded_history where n<=8 and bytes<=12000),'[]'::jsonb),
 'historyAvailable',(select count(*) from history_candidates),
 'historyExcerptLimits',jsonb_build_object('note',1000,'writing',1000,'result',2000,'totalBytes',12000)

) from entry
$$;
revoke all on function pos_companion.activity_scope(jsonb,text) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
