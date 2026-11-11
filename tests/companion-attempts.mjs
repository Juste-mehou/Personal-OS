// Migration 031: a task is tried once per attempt. A task that had a run before (failed, or cancelled
// when 030 put it on hold) starts again on its own once its attempt is raised; a run that fails is not
// retried by itself; a run waiting on the owner holds the task. Applying 031 raises every planned,
// not-done task to attempt 1, so today's list is tried once more.
import assert from 'node:assert/strict';import fs from 'node:fs';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db,{upTo:'030'});
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);`);
const task=(id,start,extra={})=>({id,title:'Work',categoryId:'work',goalId:'',date:'2026-11-10',start,duration:30,status:'planned',note:'Do '+id+'.',writing:'',result:'',locked:false,autoRun:true,recordId:'',...extra});
const doc={roots:[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}],categories:[],goals:[],reflections:[],questions:[],products:[],productVersions:[],
 activities:[task('a','00:00'),task('b','00:01'),task('done','00:02',{result:'ok'})]};
await db.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,3,$3::jsonb)",[owner,cid,JSON.stringify(doc)]);
/* Both tasks were tried before: a failed run and one cancelled when 030 held it. */
await db.exec(`insert into pos_companion.runs(owner_id,companion_id,trigger_key,state,activity_id) values('${owner}','${cid}','activity-auto:a','failed','a'),('${owner}','${cid}','activity-auto:b','cancelled','b');`);
const dispatch=async()=>{await db.query("select public.pos_companion_worker_v1($1::jsonb)",[JSON.stringify({action:'dispatch',ready:true,model:'test',profiles:{'cloud.openai':{provider:'openai',model:'m',reservationCents:1,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}}})]);
 return (await db.query("select trigger_key,state,activity_id from pos_companion.runs where trigger_key like 'activity-auto:%' and state='queued'")).rows;};
assert.deepEqual(await dispatch(),[],'before 031: a task that was ever run never starts again');
await db.exec(fs.readFileSync(new URL('../supabase/migrations/031_companion_attempts.sql',import.meta.url),'utf8'));
const plan=(await db.query("select revision,document from pos_companion.planning")).rows[0];
assert.equal(plan.revision,4);assert.deepEqual(plan.document.activities.map(a=>[a.id,a.attempt??null]),[['a',1],['b',1],['done',null]]);assert.match(plan.document.activities[0].attemptAt,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
assert.deepEqual(await dispatch(),[{trigger_key:'activity-auto:a:1',state:'queued',activity_id:'a'}],'031: the first in line is tried again');
/* It fails: not retried by itself; the next one starts. */
await db.exec("update pos_companion.runs set state='failed' where trigger_key='activity-auto:a:1'");
assert.deepEqual(await dispatch(),[{trigger_key:'activity-auto:b:1',state:'queued',activity_id:'b'}]);
await db.exec("update pos_companion.runs set state='waiting_for_owner' where trigger_key='activity-auto:b:1'");
assert.deepEqual(await dispatch(),[],'a failed task waits for Try again; one waiting on the owner holds');
/* Try again raises the attempt. */
await db.exec(`update pos_companion.planning set document=jsonb_set(document,'{activities,0,attempt}','2'::jsonb)`);
assert.deepEqual(await dispatch(),[{trigger_key:'activity-auto:a:2',state:'queued',activity_id:'a'}]);
console.log('PASS 031: a task is tried once per attempt; tasks tried before start again after 031 (attempt 1); a failed run is not retried by itself; waiting on the owner holds; Try again (attempt+1) runs it again');
