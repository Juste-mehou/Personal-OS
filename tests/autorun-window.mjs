// Migration 029: an entry ticked autoRun starts in its window whether or not it came from an
// approved draft; the other conditions are unchanged.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const win=async e=>(await db.query("select pos_companion.automatic_window($1::jsonb,'America/New_York',$2::timestamptz) ok",[JSON.stringify(e),'2026-11-10T12:25:00Z'])).rows[0].ok;
const e={autoRun:true,status:'planned',note:'Build the timeline',result:'',date:'2026-11-10',start:'07:20',duration:30};
assert.equal(await win(e),true,'owner-made entry, ticked, in its window');
assert.equal(await win({...e,sourcePlanningRunId:'r'}),true,'drafted entries still run');
assert.equal(await win({...e,autoRun:false}),false);assert.equal(await win({...e,note:' '}),false);assert.equal(await win({...e,result:'done'}),false);
assert.equal(await win({...e,status:'completed'}),false);assert.equal(await win({...e,start:'08:00'}),false,'not yet');assert.equal(await win({...e,start:'06:00'}),false,'window over');
console.log('PASS 029: any ticked entry runs in its window; note, result, status and window still required');
