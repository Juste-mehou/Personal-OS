// Migration 030: companions work through a list. An entry is ready whenever it is set to run on its
// own, planned, has a note and no result, is not a task being drafted, and is past its optional
// notBefore (companion's timezone). Its date and start no longer gate it (they only order the list).
// Applying 030 puts every planned, not-done entry that ran on its own on hold, with a new revision.
import assert from 'node:assert/strict';import fs from 'node:fs';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const win=async e=>(await db.query("select pos_companion.automatic_window($1::jsonb,'America/New_York',$2::timestamptz) ok",[JSON.stringify(e),'2026-11-10T12:25:00Z'])).rows[0].ok;
const e={autoRun:true,status:'planned',note:'Build the timeline',result:'',date:'2026-11-10',start:'07:20',duration:30};
assert.equal(await win(e),true,'ready');
assert.equal(await win({...e,start:'23:00'}),true,'its time does not gate it');assert.equal(await win({...e,date:'2026-12-01'}),true,'nor its date');
assert.equal(await win({...e,autoRun:false}),false,'held');assert.equal(await win({...e,note:' '}),false);assert.equal(await win({...e,result:'done'}),false);
assert.equal(await win({...e,status:'completed'}),false);assert.equal(await win({...e,taskDraft:true}),false,'a task being drafted');
assert.equal(await win({...e,notBefore:'2026-11-10T07:00'}),true,'07:25 New York is past 07:00');assert.equal(await win({...e,notBefore:'2026-11-10T08:00'}),false,'not before 08:00');
assert.equal(await win({...e,notBefore:'2026-13-40T08:00'}),false,'an invalid notBefore never runs (and does not fail)');assert.equal(await win({...e,notBefore:'soon'}),false);
console.log('PASS 030: a ready entry runs whatever its time; held, drafts, notBefore, note, result and status respected');
// Applying 030 on a database with plans: what ran on its own and was not done is put on hold, once.
{const db2=await emptyDatabase();await migrate(db2,{upTo:'029'});const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
 await db2.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{}');`);
 const acts=[{...e,id:'a'},{...e,id:'b',result:'done'},{...e,id:'c',autoRun:false},{...e,id:'d',status:'cancelled'}];
 await db2.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,4,$3::jsonb)",[owner,cid,JSON.stringify({activities:acts})]);
 await db2.exec(require030());
 const row=(await db2.query("select revision,document from pos_companion.planning")).rows[0],v=(await db2.query("select revision from pos_companion.planning_versions")).rows;
 assert.equal(row.revision,5);assert.deepEqual(v.map(x=>x.revision),[5]);
 assert.deepEqual(row.document.activities.map(a=>[a.id,a.autoRun,!!a.heldOnSwitch]),[['a',false,true],['b',true,false],['c',false,false],['d',true,false]]);
 console.log('PASS 030 puts planned, not-done entries that ran on their own on hold (new revision and saved version); done, held and cancelled ones are left as they were');}
function require030(){return fs.readFileSync(new URL('../supabase/migrations/030_companion_queue.sql',import.meta.url),'utf8');}
