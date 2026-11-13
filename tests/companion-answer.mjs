// Migration 042: the owner's draft answer, improved by the companion that asked. The owner saves a
// draft on the question and asks for an improvement; an "answer" run (deep level) is queued beside
// the companion's other work; it sees the question, the draft, the work waiting on it and its own
// records; its edits must quote the draft; they are written to that question only, which stays open;
// a question answered meanwhile cancels the run before any model call.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);
 insert into pos_companion.work_accounts(owner_id,daily_cents,monthly_cents) values('${owner}',5000,50000);
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead & transitions & Mess'}];
const planCall=async p=>(await db.query('select public.pos_companion_plan_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId:cid,...p})])).rows[0].value;
const work=async p=>(await db.query('select public.pos_companion_work_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId:cid,requestId:crypto.randomUUID(),...p})])).rows[0].value;
const profiles={'cloud.openai':{provider:'openai',model:'m',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const plan=async()=>(await db.query("select revision,document from pos_companion.planning")).rows[0];
const active=async()=>(await db.query("select id,drive,question_id,tier from pos_companion.runs where state in ('queued','generating','checkpointed') order by created_at")).rows;
const base={summary:'Added the receipt notice date.',handover:'',waitingForOwner:false,proposals:[]};
const draft='Filed in March. Receipt IOE0912345678.';
const q1={id:'q1',title:'When was the I-140 filed, and what is its receipt number?',kind:'owner',status:'open',blocking:true,activityIds:['a1'],goalIds:[],proposedAnswer:'',answer:'',basis:'The timeline section needs the filing date.',ownerDraft:draft,refine:{status:'requested'}};
const q2={id:'q2',title:'Which field is the petition in?',kind:'owner',status:'validated',blocking:false,activityIds:[],goalIds:[],proposedAnswer:'',answer:'Machine learning for health.',basis:''};
await planCall({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:0,document:{roots,categories:[],goals:[],reflections:[],
 activities:[{id:'a1',title:'Evidence timeline',categoryId:'work',date:'2026-11-12',start:'09:00',duration:60,status:'planned',note:'Build the timeline of filings.',result:''},
  {id:'a0',title:'Prong 1 notes',categoryId:'work',date:'2026-11-10',start:'09:00',duration:60,status:'completed',note:'Summarise prong 1.',result:'Prong 1 summary written.'}],
 questions:[q1,q2]}});
await worker({action:'dispatch',ready:true,model:'test',profiles});
const busy=await active();assert.ok(busy.length>=1&&busy.every(r=>r.drive!=='answer'),'the companion is busy with its own work');

/* 1. Asked for: an answer run on the deep level, beside its other work. */
let p=await plan();const asked=await work({action:'work_refine',questionId:'q1',planningRevision:p.revision});assert.ok(asked.runId);
let runs=await active();assert.equal(runs.length,busy.length+1,'queued beside the other run');const ans=runs.find(r=>r.drive==='answer');
assert.deepEqual([ans.question_id,ans.tier],['q1','deep']);
assert.equal((await work({action:'work_refine',questionId:'q1',planningRevision:p.revision})).runId,ans.id,'asking again for the same question is the same run');
await assert.rejects(work({action:'work_refine',questionId:'q2',planningRevision:p.revision}),/no longer open/);
await db.query("update pos_companion.runs set state='cancelled' where drive is distinct from 'answer'");
console.log('PASS 042: an improvement is queued on the deep level beside the companion\'s own work, once per question, only for open questions');

/* 2. Its input; its edits must quote the draft; written to that question only, which stays open. */
let g=(await worker({action:'claim',profiles})).job;assert.equal(g.phase,'generate');
assert.equal(g.input.mode,'answer');assert.equal(g.input.ownerDraft,draft);assert.equal(g.input.question.why,'The timeline section needs the filing date.');
assert.equal(g.input.waitingOn.length,1);assert.match(g.input.waitingOn[0].note,/^Build the timeline of filings\./);assert.deepEqual(g.input.answered.map(a=>a.answer),['Machine learning for health.']);
assert.deepEqual(g.input.recent.map(a=>a.result),['Prong 1 summary written.']);
const out={...base,answer:{changes:[{before:'Filed in March.',after:'Filed on [? exact date in March 2026].',why:'The timeline needs the exact date.',kind:'gap'},
  {before:'',after:' The receipt notice (Form I-797C) arrived later; keep it with the petition copy.',why:'USCIS proves receipt with the I-797C.',kind:'domain'}],
 needs:['The exact filing date'],concerns:[]}};
await assert.rejects(worker({action:'checkpoint',runId:g.id,lease:g.lease,output:{...out,answer:{...out.answer,changes:[{before:'Filed in April.',after:'x',why:'',kind:'wording'}]}},usage:{input_tokens:10,output_tokens:5},chargedCents:1}),/must come from the owner/);
await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:out,usage:{input_tokens:10,output_tokens:5},chargedCents:1});
const before=await plan();await planCall({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:before.revision,document:{...before.document,reflections:[{id:'r1',title:'Owner note',from:'2026-11-12',to:'2026-11-12',text:'Edited while it ran.'}]}});
const c=(await worker({action:'claim',profiles})).job;assert.equal(c.phase,'commit');await worker({action:'commit',runId:c.id,lease:c.lease});
assert.equal((await db.query("select state from pos_companion.runs where id=$1",[g.id])).rows[0].state,'completed','other edits while it ran do not matter');
p=await plan();const q=p.document.questions.find(x=>x.id==='q1');
assert.equal(q.status,'open','improving is not answering');assert.equal(q.ownerDraft,draft);assert.deepEqual(q.companionDraft.changes,out.answer.changes);assert.deepEqual(q.companionDraft.needs,['The exact filing date']);
assert.equal(q.companionDraft.basedOn,draft);assert.equal(q.companionDraft.runId,g.id);assert.equal(q.refine.status,'done');
assert.deepEqual(p.document.questions.find(x=>x.id==='q2'),q2,'other questions untouched');assert.equal(p.document.reflections[0].id,'r1','the owner\'s edit kept');
console.log('PASS 042: the run sees the question, the draft, the work waiting on it and its records; edits must quote the draft; written to that question only, which stays open');

/* 3. Answered meanwhile: the run is cancelled before any model call. */
p=await plan();await work({action:'work_refine',questionId:'q1',planningRevision:p.revision});
const doc={...p.document,questions:p.document.questions.map(x=>x.id==='q1'?{...x,status:'validated',answer:'Filed on 2026-03-14.'}:x)};
await planCall({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:doc});
assert.equal((await worker({action:'claim',profiles})).job,null);
assert.match((await db.query("select state,error from pos_companion.runs where drive='answer' order by created_at desc limit 1")).rows[0].error,/answered or removed before this run started/);
console.log('PASS 042: a question answered before the run starts cancels it, with no model call');

/* 4. The worker (generation 62) sends answer runs with their own instructions and output contract, without web search. */
const {profileRegistry,callModel,answerSchema,WORKER_GENERATION}=await import('../supabase/functions/companion-worker/worker.mjs');
assert.ok(WORKER_GENERATION>=62);
const reg=profileRegistry({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'k',OPENAI_API_KEY:'sk',COMPANION_PROFILES:JSON.stringify([{id:'openai',provider:'openai',model:'gpt-6',keyEnv:'OPENAI_API_KEY',inputRate:1,outputRate:4,webCalls:3}])});
const bodies=[];const result=await callModel(reg['cloud.openai'],g.input,async(u,o)=>{bodies.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({id:'resp',status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(out)}]}],usage:{input_tokens:100,output_tokens:50}})};});
assert.match(bodies[0].instructions,/^The owner is answering one of your questions/);assert.deepEqual(bodies[0].text.format.schema,answerSchema);assert.equal(bodies[0].tools,undefined,'no web search');
assert.deepEqual(result.output.answer,out.answer);
console.log('PASS 042: the worker sends answer runs with their own instructions and output contract, without web search');
