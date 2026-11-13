// Migration 043: a run refused at the start for budget made no model call, so it is not a try: its
// task starts by itself once there is room; the tick does not queue work the per-session maximum
// would refuse; work_status reports what one run reserves and the account's use; any number of
// improvement requests queue per companion and are done one at a time, in the order asked.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const profiles={'cloud.openai':{provider:'openai',model:'luna',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const work=async p=>(await db.query("select public.pos_companion_work_v1($1::jsonb) as r",[JSON.stringify({protocolVersion:'1',companionId:cid,...p})])).rows[0].r;
await worker({action:'dispatch',ready:false,model:'test',profiles});
let rev=0;const settings=async(extra={})=>(await work({action:'work_settings',requestId:crypto.randomUUID(),expectedRevision:rev++,settings:{enabled:true,scheduled:false,time:'07:00',timezone:'America/New_York',days:[1,2,3,4,5],assignment:'Work.',perRunCents:50,dailyCents:1000,monthlyCents:10000,providerProfile:'cloud.openai',...extra}})).settings;
await settings();
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}];
const task={id:'a',title:'Work',categoryId:'work',goalId:'',date:'2026-11-10',start:'00:00',duration:15,status:'planned',note:'Do a.',writing:'',result:'',locked:false,autoRun:true,recordId:''};
const questions=['q1','q2','q3'].map(id=>({id,title:'Question '+id+'?',kind:'owner',status:'open',blocking:false,activityIds:[],goalIds:[],ownerDraft:'Draft '+id+'.'}));
await db.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,1,$3::jsonb)",[owner,cid,JSON.stringify({brief:{status:'approved',role:'Test',proposals:[]},roots,categories:[],goals:[{id:'o1',kind:'objective',title:'O',doneWhen:'x',priority:1,status:'active'}],reflections:[],questions,activities:[task]})]);
const active=async()=>(await db.query("select id,activity_id,drive,question_id,state,error from pos_companion.runs where state in ('queued','generating','checkpointed') order by created_at,id")).rows;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'test',profiles});return active();};
const status=()=>work({action:'work_status'});

/* 1. The per-session maximum below what a run reserves: nothing is queued, and the status says so. */
await settings({perRunCents:3});
assert.deepEqual(await dispatch(),[],'not queued: it would be refused every minute');
let s=await status();assert.deepEqual(s.needs,{deep:5,routine:5,perRunCents:3});
assert.deepEqual([s.accountUse.dailyCents,s.accountUse.monthlyCents,+s.accountUse.dailyUsed],[1000,10000,0]);
await settings({perRunCents:50});let q=await dispatch();assert.deepEqual(q.map(r=>r.activity_id),['a'],'queued once the maximum allows it');
console.log('PASS 043: work the per-session maximum would refuse is not queued; the status reports what a run reserves and the account\'s use');

/* 2. Refused at the start for budget (no model call): not a try; it starts by itself once there is room. */
await settings({dailyCents:4});
assert.equal((await worker({action:'claim',profiles})).job,null);
assert.match((await db.query("select error from pos_companion.runs where activity_id='a' order by created_at desc limit 1")).rows[0].error,/^Budget cap reached/);
assert.deepEqual(await dispatch(),[],'no room yet');
await settings({dailyCents:1000});q=await dispatch();assert.deepEqual(q.map(r=>r.activity_id),['a'],'started again by itself, no Try again needed');
await db.exec("update pos_companion.runs set state='cancelled' where state='queued'");
console.log('PASS 043: a run refused for budget is not a try; its task starts by itself once there is room');

/* 3. Improvements queue: three questions, one run each, done one at a time in the order asked. */
await db.exec("update pos_companion.planning set document=jsonb_set(document,'{activities}','[]'::jsonb)");
const p=(await db.query("select revision from pos_companion.planning")).rows[0].revision;
for(const id of ['q1','q2','q3'])await work({action:'work_refine',requestId:crypto.randomUUID(),questionId:id,planningRevision:p});
assert.equal((await work({action:'work_refine',requestId:crypto.randomUUID(),questionId:'q2',planningRevision:p})).runId,(await active()).find(r=>r.question_id==='q2').id,'asking twice for one question is one run');
assert.deepEqual((await active()).filter(r=>r.drive==='answer').map(r=>[r.question_id,r.state]),[['q1','queued'],['q2','queued'],['q3','queued']]);
const out=id=>({summary:'Improved '+id+'.',handover:'',waitingForOwner:false,proposals:[],answer:{changes:[{before:'',after:' More for '+id+'.',why:'More.',kind:'domain'}],needs:[],concerns:[]}});
let g=(await worker({action:'claim',profiles})).job;assert.equal(g.input.question.id,'q1');
assert.equal((await worker({action:'claim',profiles})).job,null,'the next waits while one is being done');
await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:out('q1'),usage:{input_tokens:10,output_tokens:5},chargedCents:1});
let c=(await worker({action:'claim',profiles})).job;assert.equal(c.phase,'commit');await worker({action:'commit',runId:c.id,lease:c.lease});
g=(await worker({action:'claim',profiles})).job;assert.equal(g.input.question.id,'q2','then the second, in order');
await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:out('q2'),usage:{input_tokens:10,output_tokens:5},chargedCents:1});
c=(await worker({action:'claim',profiles})).job;await worker({action:'commit',runId:c.id,lease:c.lease});
g=(await worker({action:'claim',profiles})).job;assert.equal(g.input.question.id,'q3','then the third');
s=await status();assert.deepEqual(s.runs.filter(r=>r.drive==='answer').map(r=>[r.questionId,r.state]).sort(),[['q1','completed'],['q2','completed'],['q3','generating']]);
console.log('PASS 043: improvement requests queue per companion and are done one at a time, in the order asked');
