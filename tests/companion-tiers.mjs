// Migration 039: model levels and paced caps. Routine tasks run on the routine model; each level's
// daily cap fills through the day and holds only work the companion started itself; the owner's tasks
// need only the account caps; nothing is queued that the account cannot pay for; the drive does not
// plan without room; the status reports each level's cap, spending, room and when it resumes.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const profiles={'cloud.openai':{provider:'openai',model:'luna',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true},
 'cloud.openai-flex':{provider:'openai',model:'luna',serviceTier:'flex',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const work=async p=>(await db.query("select public.pos_companion_work_v1($1::jsonb) as r",[JSON.stringify({protocolVersion:'1',companionId:cid,...p})])).rows[0].r;
await worker({action:'dispatch',ready:false,model:'test',profiles});
const settings=(extra={})=>({enabled:true,scheduled:false,time:'07:00',timezone:'America/New_York',days:[1,2,3,4,5],assignment:'Work.',perRunCents:50,dailyCents:1000,monthlyCents:10000,providerProfile:'cloud.openai',...extra});
let r=await work({action:'work_settings',requestId:crypto.randomUUID(),expectedRevision:0,settings:settings({routineProfile:'cloud.openai-flex',routineDailyCents:1000,deepDailyCents:2000})});
assert.deepEqual([r.settings.routine_profile,r.settings.routine_daily_cents,r.settings.deep_daily_cents],['cloud.openai-flex',1000,2000]);
await assert.rejects(work({action:'work_settings',requestId:crypto.randomUUID(),expectedRevision:1,settings:settings({deepDailyCents:0})}),/Daily caps per level/);
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}];
const t=(id,start,extra={})=>({id,title:'Work',categoryId:'work',goalId:'',date:'2026-11-10',start,duration:15,status:'planned',note:'Do '+id+'.',writing:'',result:'',locked:false,autoRun:true,recordId:'',...extra});
const setPlan=async acts=>{await db.query("delete from pos_companion.planning");await db.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,1,$3::jsonb)",[owner,cid,JSON.stringify({brief:{status:'approved',role:'Test',proposals:[]},roots,categories:[],goals:[{id:'o1',kind:'objective',title:'O',doneWhen:'x',priority:1,status:'active'}],reflections:[],questions:[],activities:acts})]);};
const queued=async()=>(await db.query("select activity_id,provider_profile,tier,drive from pos_companion.runs where state='queued'")).rows;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'test',profiles});return queued();};
const clear=async()=>db.exec("update pos_companion.runs set state='cancelled' where state='queued'");
let n=0;const spend=async(tier,cents)=>db.query("insert into pos_companion.runs(owner_id,companion_id,trigger_key,state,tier,bill_at,charged_cents,reservation_cents) values($1,$2,$3,'completed',$4,now(),$5,$5)",[owner,cid,'spent:'+(n++),tier,cents]);

/* 1. A routine task the companion started runs on the routine model, at the routine level. */
await setPlan([t('a','00:00',{tier:'routine',addedBy:'drive'}),t('b','00:01',{addedBy:'drive'})]);
assert.deepEqual(await dispatch(),[{activity_id:'a',provider_profile:'cloud.openai-flex',tier:'routine',drive:null}]);await clear();

/* 2. Its level's room used up: that task waits, the next one at the other level starts. */
const room=async tier=>(await db.query("select pos_companion.tier_room($1,$2,$3,$4,'America/New_York') as v",[owner,cid,tier,tier==='routine'?1000:2000])).rows[0].v;
await spend('routine',await room('routine'));assert.ok((await room('routine'))<=0,'routine room used up');
assert.deepEqual(await dispatch(),[{activity_id:'b',provider_profile:'cloud.openai',tier:'deep',drive:null}],'the routine task waits; the deep one starts');await clear();

/* 3. The owner's routine task is not held by the level cap. */
await setPlan([t('own','00:00',{tier:'routine'})]);
assert.deepEqual((await dispatch()).map(x=>[x.activity_id,x.tier]),[['own','routine']]);await clear();

/* 4. No deep room: the drive does not plan (no next-step run). */
await setPlan([]);await spend('deep',await room('deep'));
assert.deepEqual(await dispatch(),[],'no planning without deep room');

/* 5. The status reports each level. */
const st=await work({action:'work_status'});
assert.equal(st.tiersSupported,true);assert.equal(st.tiers.routine.profile,'cloud.openai-flex');assert.equal(st.tiers.routine.capCents,1000);
assert.ok(st.tiers.routine.roomCents<=0&&st.tiers.deep.roomCents<=0);assert.ok(Date.parse(st.tiers.deep.resumesAt)>Date.now(),'resumes later');

/* 6. The account cap: nothing is queued it cannot pay for (no failed runs). */
await work({action:'work_settings',requestId:crypto.randomUUID(),expectedRevision:1,settings:settings({routineDailyCents:null,deepDailyCents:null})});
await setPlan([t('own2','00:00')]);
const used=(await db.query("select coalesce(sum(coalesce(charged_cents,reservation_cents)),0)::int s from pos_companion.runs where (bill_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date")).rows[0].s;
await db.query("update pos_companion.work_accounts set daily_cents=$1",[used+3]);
assert.deepEqual(await dispatch(),[],'the account cannot pay a 5-cent reservation');
assert.equal((await db.query("select count(*)::int c from pos_companion.runs where state='failed'")).rows[0].c,0,'nothing failed for the budget');
await db.query("update pos_companion.work_accounts set daily_cents=$1",[used+50]);
assert.deepEqual((await dispatch()).map(x=>x.activity_id),['own2']);
console.log('PASS 039: routine tasks on the routine model; level caps fill through the day and hold only self-started work; the owner\'s tasks need only the account caps; no planning without deep room; nothing queued the account cannot pay; status reports each level');
