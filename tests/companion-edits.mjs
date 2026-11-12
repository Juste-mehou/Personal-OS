// Migration 037: editing a companion's plan does not stop its work. Only the task being run is
// checked; edits to other tasks (or a reorder) while it runs are kept and its result is still written.
// If the owner changes the running task's note, a second pass is added in its place in the list.
// A run that ended waiting on the owner holds its task only for that attempt (Try again works).
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);
 insert into pos_companion.work_accounts(owner_id,daily_cents,monthly_cents) values('${owner}',500,5000);`);
const task=(id,start,extra={})=>({id,title:'Work',categoryId:'work',goalId:'',date:'2026-11-10',start,duration:30,status:'planned',note:'Do '+id+'.',writing:'',result:'',locked:false,autoRun:true,recordId:'',...extra});
/* 038: an approved Brief with no objectives or duties, so the drive stays out of these task tests. */
const doc={brief:{status:'approved',role:'Test',proposals:[]},roots:[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}],categories:[],goals:[],reflections:[],questions:[],products:[],productVersions:[],
 activities:[task('a','00:00'),task('b','00:01'),task('c','00:02')]};
await db.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,1,$3::jsonb)",[owner,cid,JSON.stringify(doc)]);
const profiles={'cloud.openai':{provider:'openai',model:'m',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'test',profiles});return (await db.query("select id,activity_id from pos_companion.runs where state='queued' and drive is null")).rows;};
const plan=async()=>(await db.query("select revision,document from pos_companion.planning")).rows[0];
/* The owner saves the plan: the revision goes up, as with any save from the app. */
const edit=async f=>{const p=await plan();f(p.document);await db.query("update pos_companion.planning set document=$1::jsonb,revision=revision+1",[JSON.stringify(p.document)]);};
const output={summary:'Did it.',handover:'',waitingForOwner:false,proposals:[]};
const finish=async(job,{before=null,during=null}={})=>{if(before)await before();
 const g=(await worker({action:'claim',profiles})).job;assert.equal(g?.phase,'generate','claimed for generation');
 if(during)await during();
 await worker({action:'checkpoint',runId:g.id,lease:g.lease,output,usage:{input_tokens:10,output_tokens:5},chargedCents:1});
 const c=(await worker({action:'claim',profiles})).job;assert.equal(c?.phase,'commit');await worker({action:'commit',runId:c.id,lease:c.lease});
 return (await db.query("select state,error from pos_companion.runs where id=$1",[g.id])).rows[0];};

/* 1. Edits to other tasks, and a reorder, before it starts and while it runs: the result is written. */
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['a']);
let run=await finish(null,{before:()=>edit(d=>{d.activities[2].note='Do c, carefully.';}),during:()=>edit(d=>{d.activities[1].start='00:05';d.activities.push(task('d','00:06'));})});
assert.equal(run.state,'completed',run.error);let p=await plan();
const a=p.document.activities.find(x=>x.id==='a');assert.match(a.result,/^AI run .*\nDid it\.$/);
assert.equal(p.document.activities.find(x=>x.id==='c').note,'Do c, carefully.','the owner\'s edits are kept');
assert.ok(p.document.activities.some(x=>x.id==='d'));assert.equal(p.document.activities.filter(x=>x.secondPassOf).length,0,'no second pass when the task itself was not changed');

/* 2. The owner changes the running task: its result is written and a second pass takes its place. */
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['c']);
run=await finish(null,{during:()=>edit(d=>{d.activities.find(x=>x.id==='c').note='Do c, carefully, as a table.';})});
assert.equal(run.state,'completed',run.error);p=await plan();
const c=p.document.activities.find(x=>x.id==='c');assert.match(c.result,/Did it\./);assert.equal(c.note,'Do c, carefully, as a table.');
const second=p.document.activities.find(x=>x.followUpOfEntry==='c');assert.ok(second,'a second pass was added');
assert.equal(second.status,'planned');assert.equal(second.result,'');assert.equal(second.autoRun,true);assert.equal([second.date,second.start].join(' '),[c.date,c.start].join(' '),'it takes the task\'s place in the list');
assert.match(second.note,/^Second pass\./);assert.match(second.note,/as a table\./);assert.match(second.note,/What you were working from:\n\nDo c, carefully\./);
assert.deepEqual((await dispatch()).map(r=>r.activity_id),[second.id],'the second pass runs next');
await finish();

/* 3. The running task removed while it ran: kept in the run history, nothing written. */
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['b']);
run=await finish(null,{during:()=>edit(d=>{d.activities=d.activities.filter(x=>x.id!=='b');})});
assert.equal(run.state,'partial');assert.match(run.error,/removed or finished/);

/* 4. Waiting on the owner holds the task for that attempt only. */
await edit(d=>{d.activities.find(x=>x.id==='d').autoRun=false;d.activities.push(task('e','00:07'));});
const [q]=await dispatch();assert.equal(q.activity_id,'e');
await db.exec(`update pos_companion.runs set state='waiting_for_owner',created_at=now()-interval '1 hour' where id='${q.id}'`);
assert.deepEqual(await dispatch(),[],'waiting on the owner holds it');
await edit(d=>{const e=d.activities.find(x=>x.id==='e');e.attempt=1;e.attemptAt=new Date().toISOString();});
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['e'],'Try again runs it');
console.log('PASS 037: edits to other tasks and reorders do not stop a run; its result is written; a change to the running task adds a second pass in its place; a removed task keeps its result in history; Try again works after waiting on the owner');
