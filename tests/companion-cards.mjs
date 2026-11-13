// Migration 044: companion cards. A next-step run writes the companion's card (brief.card) with its
// reflection, or whenever it has none; every next-step and Brief run sees the owner's other companions'
// roles and cards as input.colleagues, never its own, and never another owner's. The owner's saves
// keep the card; a run that returns no card leaves it as it was; a long card is cut to 1000 characters.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
import {nextSchema,nextInstructions,briefInstructions,WORKER_GENERATION} from '../supabase/functions/companion-worker/worker.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',other='99999999-9999-4999-8999-999999999999';
const cid='22222222-2222-4222-8222-222222222222',fid='33333333-3333-4333-8333-333333333333',bid='44444444-4444-4444-8444-444444444444',xid='55555555-5555-4555-8555-555555555555';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com'),('${other}','x@example.com');insert into pos_private.owner_access values('${owner}'),('${other}');
 insert into pos_companion.companions(owner_id,id,config) values
  ('${owner}','${cid}','{"name":"Legal","purpose":"Immigration matters.","timezone":"America/New_York","status":"active"}'),
  ('${owner}','${fid}','{"name":"Funding","purpose":"Finds money.","timezone":"America/New_York","status":"active"}'),
  ('${owner}','${bid}','{"name":"Business","purpose":"The firm and its market.","timezone":"America/New_York","status":"paused"}'),
  ('${other}','${xid}','{"name":"Stranger","purpose":"Someone else.","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);
 insert into pos_companion.work_accounts(owner_id,daily_cents,monthly_cents) values('${owner}',5000,50000);`);
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead & transitions & Mess'}];
const as=async(who,sql,params)=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);return db.query(sql,params);};
const call=async(who,companionId,p)=>(await as(who,'select public.pos_companion_plan_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId,...p})])).rows[0].value;
const save=(who,companionId,expectedRevision,document)=>call(who,companionId,{action:'plan_save',requestId:crypto.randomUUID(),expectedRevision,document});
const doc=brief=>({roots,categories:[],goals:[],activities:[],reflections:[],questions:[],brief:{status:'approved',mayDoAlone:'Research.',neverWithout:'Contact.',proposals:[],...brief}});
const fundingCard='Now: screening research fellowships. Open: eligibility profile; funding map; ETS go or no-go. Needs: PhD milestone dates; Legal status facts.';
await save(owner,cid,0,{...doc({role:'Legal counsellor.'}),goals:[{id:'g1',kind:'objective',title:'EB-2 NIW evidence map',doneWhen:'Each prong has its evidence listed.',priority:1,status:'active'}]});
await save(owner,fid,0,doc({role:'Finds and tracks funding.',card:{text:fundingCard,at:'2026-11-12T10:00:00Z',runId:'r0'}}));
await save(other,xid,0,doc({role:'Not yours.',card:{text:'Private to another owner.',at:'2026-11-12T10:00:00Z',runId:'r9'}}));
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
const profiles={'cloud.openai':{provider:'openai',model:'m',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'test',profiles});return (await db.query("select drive,companion_id from pos_companion.runs where state='queued'")).rows;};
const plan=async id=>(await db.query("select revision,document from pos_companion.planning where companion_id=$1",[id])).rows[0];
const base={summary:'Planned.',handover:'',waitingForOwner:false,proposals:[]};
const next=(card,reflection='')=>({...base,next:{tasks:[],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[],considered:'Nothing useful left.'},reflection,card}});
const run=async output=>{const g=(await worker({action:'claim',profiles})).job;assert.equal(g?.phase,'generate','claimed');
 await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:typeof output==='function'?output(g.input):output,usage:{input_tokens:10,output_tokens:5},chargedCents:1});
 const c=(await worker({action:'claim',profiles})).job;assert.equal(c?.phase,'commit');await worker({action:'commit',runId:c.id,lease:c.lease});
 const row=(await db.query("select id,state,error from pos_companion.runs where id=$1",[g.id])).rows[0];return {input:g.input,...row};};

/* 1. The next-step run sees the other companions' roles and cards, in name order: not itself, not another owner's. */
assert.deepEqual((await dispatch()).map(r=>[r.drive,r.companion_id]),[['next',cid]]);
let r=await run(i=>{assert.equal(i.mode,'next');assert.equal(i.reflectionDue,true);assert.equal(i.brief.card,undefined,'it has no card yet');
 assert.deepEqual(i.colleagues.map(c=>[c.name,c.role,c.card,c.paused]),[['Business','The firm and its market.','',true],['Funding','Finds and tracks funding.',fundingCard,false]]);
 assert.equal(i.colleagues[1].cardUpdated,'2026-11-12T10:00:00Z');
 return next('  Now: the EB-2 NIW evidence map. Open: prong 2 evidence. Needs: publications from PhD; awards from Funding.  ','Mapped the evidence.');});
assert.equal(r.state,'completed',r.error);
let p=await plan(cid);assert.equal(p.document.brief.card.text,'Now: the EB-2 NIW evidence map. Open: prong 2 evidence. Needs: publications from PhD; awards from Funding.','trimmed and kept');
assert.equal(p.document.brief.card.runId,r.id);assert.ok(Date.parse(p.document.brief.card.at)>0);

/* 2. The owner's save keeps it (the app spreads the Brief); a run with no card leaves it as it was. */
const legalCard=p.document.brief.card;
await save(owner,cid,p.revision,{...p.document,brief:{...p.document.brief,role:'Legal counsellor for immigration matters.'}});
assert.deepEqual((await dispatch()).map(r=>r.drive),['next']);
r=await run(i=>{assert.equal(i.reflectionDue,false,'reflected today');assert.equal(i.brief.card.text,legalCard.text,'it sees its own card');return next('');});
assert.equal(r.state,'completed',r.error);p=await plan(cid);assert.deepEqual(p.document.brief.card,legalCard,'unchanged');

/* 3. A long card is cut to 1000 characters. */
await save(owner,cid,p.revision,{...p.document,brief:{...p.document.brief,mayDoAlone:'Research and drafts.'}});
assert.deepEqual((await dispatch()).map(r=>r.drive),['next']);
r=await run(next('y'.repeat(1500)));assert.equal(r.state,'completed',r.error);
p=await plan(cid);assert.equal(p.document.brief.card.text.length,1000);

/* 4. The others see the new card; a Brief run sees colleagues too; no owner or companion means no colleagues. */
const f=await plan(fid);
const seen=(await db.query("select pos_companion.drive_input($1::jsonb,'brief',$2::jsonb,'America/New_York',$3::uuid,$4::uuid) as i",[JSON.stringify(f.document),JSON.stringify({name:'Funding'}),owner,fid])).rows[0].i;
assert.deepEqual(seen.colleagues.map(c=>[c.name,c.card.length]),[['Business',0],['Legal',1000]]);
assert.deepEqual((await db.query("select pos_companion.drive_input($1::jsonb,'next','{}'::jsonb,'UTC') as i",[JSON.stringify(f.document)])).rows[0].i.colleagues,[]);
assert.deepEqual((await db.query("select pos_companion.colleague_cards(null,null) as c")).rows[0].c,[]);

/* 5. The worker asks for the card and explains the colleagues. */
assert.ok(WORKER_GENERATION>=63);
const np=nextSchema.properties.next;assert.ok(np.required.includes('card'));assert.equal(np.properties.card.type,'string');
assert.match(nextInstructions,/input\.colleagues/);assert.match(nextInstructions,/write card/);assert.match(briefInstructions,/input\.colleagues/);
console.log('PASS companion cards');
