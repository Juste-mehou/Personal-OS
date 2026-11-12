// Migration 038: the companion drive. A companion with nothing ready drafts its Brief (once), then,
// once the owner approves it, plans its own next tasks on the server; due duties get check tasks
// with backoff; a finished task's questions, document and follow-up are applied by the server;
// waiting on the owner does not loop; a failed planning run is retried at most three times.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);
 insert into pos_companion.work_accounts(owner_id,daily_cents,monthly_cents) values('${owner}',5000,50000);
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead & transitions & Mess'}];
const legacy={id:'g1',title:'Prepare the EB-2 NIW petition',level:'annual',period:'2026',status:'active',bucket:'work',parentId:''};
const call=async p=>(await db.query('select public.pos_companion_plan_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId:cid,...p})])).rows[0].value;
await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:0,document:{roots,categories:[],goals:[legacy],activities:[],reflections:[],questions:[]}});
const profiles={'cloud.openai':{provider:'openai',model:'m',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'test',profiles});return (await db.query("select id,activity_id,drive,trigger_key from pos_companion.runs where state='queued'")).rows;};
const plan=async()=>(await db.query("select revision,document from pos_companion.planning")).rows[0];
const base={summary:'Done.',handover:'',waitingForOwner:false,proposals:[]};
const activityOut=(extra={})=>({...base,questions:[],document:{title:'',markdown:''},followUp:{needed:false,note:'',minutes:0},taskDraft:{note:'',doneWhen:'',minutes:0},found:{newInformation:false,what:''},...extra});
/* Claims the queued run, returns its input, checkpoints the given output and commits it. */
const run=async(output,{fail=false}={})=>{const g=(await worker({action:'claim',profiles})).job;assert.equal(g?.phase,'generate','claimed');
 if(fail){await worker({action:'fail',runId:g.id,lease:g.lease,error:'MODEL_HTTP_500'});return {input:g.input,state:'failed'};}
 await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:typeof output==='function'?output(g.input):output,usage:{input_tokens:10,output_tokens:5},chargedCents:1});
 const c=(await worker({action:'claim',profiles})).job;assert.equal(c?.phase,'commit');await worker({action:'commit',runId:c.id,lease:c.lease});
 const row=(await db.query("select state,error from pos_companion.runs where id=$1",[g.id])).rows[0];return {input:g.input,...row};};

/* 1. 038 marks old goals legacy; a companion without an approved Brief drafts one. */
let p=await plan();assert.equal(p.document.goals[0].legacy,undefined,'saved after 038: the owner save does not add legacy');
let q=await dispatch();assert.deepEqual(q.map(r=>r.drive),['brief']);
let r=await run(i=>{assert.equal(i.mode,'brief');assert.deepEqual(i.legacyGoals.map(g=>g.id),['g1']);
 return {...base,brief:{role:'Legal counsellor for immigration matters.',mayDoAlone:'Research and drafts.',neverWithout:'Filing or contacting anyone.',
  objectives:[{title:'EB-2 NIW evidence map',doneWhen:'Each prong has its evidence and gaps listed.',priority:1,fromGoalId:'g1'}],
  duties:[{title:'USCIS policy changes',dutyKind:'watch',intervalDays:1,instructions:'Check USCIS policy alerts.'}]}};});
assert.equal(r.state,'completed',r.error);p=await plan();assert.equal(p.document.brief.status,'draft');assert.equal(p.document.brief.draft.objectives[0].fromGoalId,'g1');
assert.deepEqual(await dispatch(),[],'a drafted Brief waits for the owner');

/* 2. The owner approves it (as the app does): the legacy goal becomes the objective, keeping its id. */
const approved=d=>{const b=d.brief.draft;d.goals=[{id:'g1',kind:'objective',title:b.objectives[0].title,doneWhen:b.objectives[0].doneWhen,priority:1,status:'active'},
 {id:'d1',kind:'duty',dutyKind:'watch',title:b.duties[0].title,instructions:b.duties[0].instructions,intervalDays:1,status:'active'}];
 d.brief={status:'approved',role:b.role,mayDoAlone:b.mayDoAlone,neverWithout:b.neverWithout,proposals:[]};return d;};
let saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:approved(p.document)});
/* Due duty: a check task, first; it runs next. */
q=await dispatch();p=await plan();const check=p.document.activities.find(a=>a.dutyCheck);assert.ok(check,'a check task for the due duty');
assert.deepEqual([check.goalId,check.tier,check.addedBy,check.categoryId,check.title],['d1','routine','drive','relationships','Relationships / Others'],'a watch duty is filed under Relationships (041)');assert.match(check.note,/^Duty check \(watch\): USCIS policy changes/);
assert.ok(Date.parse(p.document.goals.find(g=>g.id==='d1').nextDue)>Date.now(),'provisional next due, so removing it does not bring it back at once');
q=await dispatch();assert.deepEqual(q.map(x=>x.activity_id),[check.id]);
r=await run(i=>{assert.equal(i.brief.role,'Legal counsellor for immigration matters.','tasks see the Brief');return activityOut({found:{newInformation:false,what:''}});});
assert.equal(r.state,'completed',r.error);p=await plan();let duty=p.document.goals.find(g=>g.id==='d1');
assert.equal(duty.quietChecks,1);const days=(Date.parse(duty.nextDue)-Date.now())/864e5;assert.ok(days>1.9&&days<2.1,'nothing new: the interval doubles ('+days+')');
assert.ok(p.document.activities.find(a=>a.id===check.id).ended,'start and end recorded by the server');
assert.equal(p.document.activities.filter(a=>a.followUpOf).length,0,'nothing new: no analysis');

/* 3. Nothing ready: the next-step run plans tasks, asks, proposes and reflects. */
q=await dispatch();assert.deepEqual(q.map(x=>x.drive),['next']);
r=await run(i=>{assert.equal(i.mode,'next');assert.equal(i.reflectionDue,true);assert.deepEqual(i.objectives.map(o=>o.id),['g1']);assert.deepEqual(i.duties.map(o=>o.id),['d1']);
 return {...base,next:{tasks:[{goalId:'g1',categoryId:'work',note:'List the evidence for prong 1.',doneWhen:'A table of evidence.',minutes:45,tier:'deep',whyAlone:'Uses saved records only.'},
  {goalId:'',categoryId:'self',note:'Study the Dhanasar framework.',doneWhen:'A summary note.',minutes:30,tier:'routine',whyAlone:'Public law.'}],
  questions:[{question:'Which publications should count?',why:'Prong 1 evidence.',objectiveId:'g1'}],reached:[],
  briefProposals:[{kind:'duty',title:'Watch the Visa Bulletin',body:'Monthly; affects priority dates.'}],waiting:{questionIds:[],considered:''},reflection:'Started the evidence map.'}};});
assert.equal(r.state,'completed',r.error);p=await plan();
const planned=p.document.activities.filter(a=>a.addedBy==='drive'&&!a.dutyCheck);assert.deepEqual(planned.map(a=>[a.goalId,a.tier,a.title]),[['g1','deep','Work'],['','routine','Self']]);
assert.match(planned[0].note,/Done when: A table of evidence\./);assert.ok(planned[0].date+planned[0].start<planned[1].date+planned[1].start,'in the planned order');
assert.deepEqual(p.document.questions.map(x=>[x.title,x.blocking,x.goalIds]),[['Which publications should count?',false,['g1']]]);
assert.deepEqual(p.document.brief.proposals.map(x=>[x.kind,x.title,x.status]),[['duty','Watch the Visa Bulletin','open']]);
assert.deepEqual(p.document.reflections.map(x=>[x.source,x.text]),[['drive','Started the evidence map.']]);assert.equal(p.document.brief.waiting,null);

/* 4. A task's question, document and follow-up are applied by the server; the follow-up goes first. */
q=await dispatch();assert.deepEqual(q.map(x=>x.activity_id),[planned[0].id]);
r=await run(activityOut({questions:[{question:'Do you have citation counts?',why:'Strengthens prong 2.',canInvestigate:false}],document:{title:'Evidence map',markdown:'| Prong | Evidence |\n|---|---|\n| 1 | Papers |'},
 followUp:{needed:true,note:'Add prong 2 evidence.',minutes:30}}));
assert.equal(r.state,'completed',r.error);p=await plan();
assert.deepEqual(p.document.questions.filter(x=>x.sourceRunId).map(x=>[x.title,x.blocking,x.goalIds,x.activityIds]).slice(-1),[['Do you have citation counts?',false,['g1'],[planned[0].id]]]);
const ver=p.document.productVersions.find(v=>v.sourceActivityId===planned[0].id);assert.equal(ver.content,'| Prong | Evidence |\n|---|---|\n| 1 | Papers |');
assert.equal(p.document.products.find(x=>x.id===ver.productId).title,'Evidence map');
const follow=p.document.activities.find(a=>a.followUpOfEntry===planned[0].id);assert.ok(follow,'follow-up added by the server');assert.equal(follow.addedBy,'worker');
const queue=p.document.activities.filter(a=>a.status==='planned'&&!a.result).sort((x,y)=>(x.date+x.start).localeCompare(y.date+y.start));assert.equal(queue[0].id,follow.id,'the follow-up is first');
/* The owner's next save (an app that applies the same outputs finds them done) is accepted. */
saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:p.document});assert.equal(saved.revision,p.revision+1);

/* 5. A duty check that found something: the interval resets and an analysis follows, first. */
/* (041: the other tasks are held here, since the companion's own tasks are otherwise ordered by bucket balance.) */
await db.query("update pos_companion.planning set document=jsonb_set(document,'{activities}',(select jsonb_agg(case when a->>'status'='planned' and coalesce(a->>'result','')='' then a||'{\"autoRun\":false}'::jsonb else a end) from jsonb_array_elements(document->'activities') a)),revision=revision+1");
await db.query("update pos_companion.planning set document=jsonb_set(document,'{goals}',(select jsonb_agg(case when g->>'id'='d1' then g||'{\"nextDue\":\"2020-01-01T00:00:00Z\"}'::jsonb else g end) from jsonb_array_elements(document->'goals') g)),revision=revision+1");
q=await dispatch();p=await plan();const check2=p.document.activities.find(a=>a.dutyCheck&&!a.result);assert.ok(check2);
q=await dispatch();assert.deepEqual(q.map(x=>x.activity_id),[check2.id],'the check runs');
r=await run(activityOut({summary:'USCIS updated its NIW guidance.',found:{newInformation:true,what:'New NIW policy manual section.'}}));
p=await plan();duty=p.document.goals.find(g=>g.id==='d1');assert.equal(duty.quietChecks,0);
const analysis=p.document.activities.find(a=>a.followUpOfEntry===check2.id);assert.equal(analysis.tier,'deep');assert.match(analysis.note,/New NIW policy manual section\./);
q=await dispatch();assert.deepEqual(q.map(x=>x.activity_id),[analysis.id],'the analysis runs next');

/* 6. Waiting on the owner: noted on the Brief, and no loop while nothing changes. */
await db.exec("update pos_companion.runs set state='cancelled' where state='queued'");
await db.query("update pos_companion.planning set document=jsonb_set(document,'{activities}',(select jsonb_agg(case when a->>'status'='planned' and coalesce(a->>'result','')='' then a||'{\"autoRun\":false}'::jsonb else a end) from jsonb_array_elements(document->'activities') a)),revision=revision+1");
q=await dispatch();assert.deepEqual(q.map(x=>x.drive),['next']);const qid=(await plan()).document.questions[0].id;
r=await run({...base,summary:'Everything left needs the owner.',next:{tasks:[],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[qid],considered:'Prong 1 needs your publications list.'},reflection:''}});
assert.equal(r.state,'completed',r.error);p=await plan();assert.equal(p.document.brief.waiting.text,'Prong 1 needs your publications list.');assert.deepEqual(p.document.brief.waiting.questionIds,[qid]);
assert.deepEqual(await dispatch(),[],'no new next-step run while nothing changed');

/* 7. Once the owner acts, it plans again; a failed planning run is retried, at most 3 times. */
await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:{...p.document,questions:p.document.questions.map(x=>x.id===qid?{...x,status:'answered',answer:'Three papers.'}:x)}});
for(let i=0;i<3;i++){q=await dispatch();assert.deepEqual(q.map(x=>x.drive),['next'],'try '+(i+1));await run(null,{fail:true});}
assert.deepEqual(await dispatch(),[],'three failures: it stops (Spirit reports it)');

/* 8. The plan keeps the Brief when an older app omits it; objectives and duties are validated. */
p=await plan();const {brief,...older}=p.document;saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:older});
assert.equal(saved.document.brief.status,'approved','an app without the Brief does not erase it');
await assert.rejects(call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:{...saved.document,goals:[...saved.document.goals,{id:'x',kind:'duty',dutyKind:'nap',title:'X',status:'active'}]}}),/Invalid objective or duty/);
await assert.rejects(call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:{...saved.document,brief:{...saved.document.brief,status:'maybe'}}}),/Invalid Brief/);

/* 9. A next run that names an unknown objective is refused before anything is applied. */
await db.exec("update pos_companion.runs set state='cancelled' where state='queued'");
const fresh=(await plan());await db.query("update pos_companion.planning set document=jsonb_set(document,'{brief,role}','\"Legal counsellor.\"'::jsonb),revision=revision+1");
q=await dispatch();assert.deepEqual(q.map(x=>x.drive),['next']);const g=(await worker({action:'claim',profiles})).job;
await assert.rejects(worker({action:'checkpoint',runId:g.id,lease:g.lease,output:{...base,next:{tasks:[{goalId:'nope',categoryId:'work',note:'x',doneWhen:'',minutes:10,tier:'deep',whyAlone:''}],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[],considered:''},reflection:''}},usage:{input_tokens:1,output_tokens:1},chargedCents:1}),/Invalid proposed task/);
console.log('PASS 038: Brief drafted once and waits for approval; approval keeps goal ids; due duties get first-in-line check tasks with backoff (doubling when nothing new, analysis when something new); next-step runs add tasks, questions, proposals and the daily reflection; outputs and follow-ups applied by the server; waiting does not loop; 3 tries on failure; Brief preserved and validated');
