// Migration 041: the buckets. Among the companion's own ready tasks the server starts the one whose
// bucket is furthest behind its share of today's spending (shares set in the Brief); the owner's tasks
// and continuations come first. Runs record their bucket; planning counts as Overhead. A task that
// keeps a record creates it the first time, then writes new versions, always from its current one.
// The planning input carries the balance and the records; the status reports 7 days by bucket.
import assert from 'node:assert/strict';import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db);
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222';
await db.exec(`insert into auth.users(id,email) values('${owner}','o@example.com');insert into pos_private.owner_access values('${owner}');
 insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","timezone":"America/New_York","status":"active"}');
 insert into pos_companion.work_settings(owner_id,companion_id,enabled,per_run_cents) values('${owner}','${cid}',true,50);
 insert into pos_companion.work_accounts(owner_id,daily_cents,monthly_cents) values('${owner}',5000,50000);
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead & transitions & Mess'}];
const t=(id,cat,extra={})=>({id,title:'X',categoryId:cat,goalId:'',date:'2026-11-10',start:'00:0'+id.slice(-1),duration:15,status:'planned',note:'Do '+id+'.',writing:'',result:'',locked:false,autoRun:true,recordId:'',addedBy:'drive',...extra});
const brief={status:'approved',role:'Legal counsellor.',proposals:[],mix:{shares:{work:50,self:25,relationships:25},routine:{work:25,self:50,relationships:75},floor:true}};
const setPlan=async(acts,extra={})=>{await db.query("delete from pos_companion.planning");await db.query("insert into pos_companion.planning(owner_id,companion_id,revision,document) values($1,$2,1,$3::jsonb)",[owner,cid,JSON.stringify({brief,roots,categories:[{id:'study',title:'Study',root:'self',parentId:'self'}],goals:[{id:'o1',kind:'objective',bucket:'work',title:'Petition',doneWhen:'Filed.',priority:1,status:'active'}],reflections:[],questions:[],products:[],productVersions:[],activities:acts,...extra})]);};
const profiles={'cloud.openai':{provider:'openai',model:'m',reservationCents:5,activityRuns:true,planningDrafts:true,automaticActivities:true,weeklyDrafts:true}};
const worker=async body=>(await db.query("select public.pos_companion_worker_v1($1::jsonb) as r",[JSON.stringify({executorId:'cloud',...body})])).rows[0].r;
const dispatch=async()=>{await worker({action:'dispatch',ready:true,model:'t',profiles});return (await db.query("select activity_id,bucket,drive from pos_companion.runs where state='queued'")).rows;};
const clear=()=>db.exec("update pos_companion.runs set state='cancelled' where state='queued'");
let n=0;const spend=(bucket,cents)=>db.query("insert into pos_companion.runs(owner_id,companion_id,trigger_key,state,tier,bucket,bill_at,charged_cents,reservation_cents) values($1,$2,$3,'completed','deep',$4,now(),$5,$5)",[owner,cid,'spent:'+(n++),bucket,cents]);
const plan=async()=>(await db.query("select revision,document from pos_companion.planning")).rows[0];
const base={summary:'Done.',handover:'',waitingForOwner:false,proposals:[]};
const out=(extra={})=>({...base,questions:[],document:{title:'',markdown:''},followUp:{needed:false,note:'',minutes:0},taskDraft:{note:'',doneWhen:'',minutes:0},found:{newInformation:false,what:'',dutyIds:[]},...extra});
const finish=async output=>{const g=(await worker({action:'claim',profiles})).job;await worker({action:'checkpoint',runId:g.id,lease:g.lease,output:typeof output==='function'?output(g.input):output,usage:{input_tokens:1,output_tokens:1},chargedCents:1});
 const c=(await worker({action:'claim',profiles})).job;await worker({action:'commit',runId:c.id,lease:c.lease});return g.input;};

/* 1. Its own tasks: the bucket furthest behind its share goes first; the run records its bucket. */
await setPlan([t('w1','work'),t('s2','study'),t('r3','relationships')]);
await spend('work',10);
assert.deepEqual(await dispatch(),[{activity_id:'s2',bucket:'self',drive:null}],'work is over its share (100% of 50%); self and relationships tie, list order decides');await clear();
await spend('self',10);
assert.deepEqual((await dispatch()).map(r=>[r.activity_id,r.bucket]),[['r3','relationships']],'now relationships is furthest behind');await clear();
/* The owner's tasks and continuations still come first, in list order. */
await setPlan([t('r3','relationships'),t('o4','work',{addedBy:undefined})]);
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['o4'],'the owner\'s task first');await clear();
await setPlan([t('r3','relationships'),t('f5','work',{addedBy:'worker',followUpOfEntry:'x'})]);
assert.deepEqual((await dispatch()).map(r=>r.activity_id),['f5'],'a continuation first');await clear();

/* 2. Records: created by the first task that keeps one, then new versions from the current one. */
await setPlan([]);await db.exec("update pos_companion.runs set bill_at=now()-interval '3 days' where trigger_key like 'spent:%'");
let q=await dispatch();assert.deepEqual(q.map(r=>[r.drive,r.bucket]),[['next','overhead']],'planning counts as Overhead');
let input=await finish(i=>{assert.deepEqual(i.balance.settings.shares,{work:50,self:25,relationships:25});assert.equal(i.balance.deficits.work,50);assert.deepEqual(i.records,[]);assert.equal(i.playbook,null);
 return {...base,next:{tasks:[{goalId:'',categoryId:'self',note:'Start the playbook.',doneWhen:'A playbook exists.',minutes:20,tier:'deep',whyAlone:'Its own notes.',record:'playbook',recordTitle:''},
  {goalId:'',categoryId:'study',note:'Note on the Dhanasar framework.',doneWhen:'A note.',minutes:20,tier:'routine',whyAlone:'Public law.',record:'knowledge',recordTitle:'Dhanasar framework'}],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[],considered:''},reflection:'Started.'}};});
let p=await plan();const pb=p.document.activities.find(a=>a.record==='playbook');assert.ok(pb);assert.equal(p.document.activities.find(a=>a.record==='knowledge').recordTitle,'Dhanasar framework');
q=await dispatch();assert.equal(q.length,1);
input=await finish(i=>out({document:{title:'x',markdown:i.activity.entry.record==='playbook'?'# Playbook\n- Cite the policy manual.':'# Dhanasar\nThree prongs.'}}));
q=await dispatch();input=await finish(i=>out({document:{title:'x',markdown:i.activity.entry.record==='playbook'?'# Playbook\n- Cite the policy manual.':'# Dhanasar\nThree prongs.'}}));
p=await plan();
assert.deepEqual(p.document.products.map(x=>[x.record,x.title]).sort(),[['knowledge','Dhanasar framework'],['playbook','Playbook']]);
/* The next playbook task works from the current version, even though it was planned before it existed. */
await db.query("update pos_companion.planning set document=jsonb_set(document,'{activities}',(document->'activities')||$1::jsonb),revision=revision+1",[JSON.stringify([t('p6','self',{record:'playbook'})])]);
q=await dispatch();assert.deepEqual(q.map(r=>r.activity_id),['p6']);
input=await finish(i=>{assert.equal(i.activity.workProduct.base.content,'# Playbook\n- Cite the policy manual.','works from the current version');return out({document:{title:'x',markdown:'# Playbook\n- Cite the policy manual.\n- Check fee dates.'}});});
p=await plan();const book=p.document.products.find(x=>x.record==='playbook');assert.equal(p.document.productVersions.filter(v=>v.productId===book.id).length,2,'a new version of the same record');
assert.equal(p.document.productVersions.find(v=>v.id===book.currentVersionId).content,'# Playbook\n- Cite the policy manual.\n- Check fee dates.');
/* The next planning input has the records and the playbook in full. */
await db.query("update pos_companion.planning set document=jsonb_set(document,'{goals}',(document->'goals')||'[{\"id\":\"o2\",\"kind\":\"objective\",\"bucket\":\"work\",\"title\":\"Timeline\",\"doneWhen\":\"Done.\",\"priority\":2,\"status\":\"active\"}]'::jsonb),revision=revision+1");
q=await dispatch();assert.deepEqual(q.map(r=>r.drive),['next']);
const g=(await worker({action:'claim',profiles})).job;assert.equal(g.input.playbook,'# Playbook\n- Cite the policy manual.\n- Check fee dates.');
assert.deepEqual(g.input.records.map(x=>x.record).sort(),['knowledge','playbook']);assert.ok(g.input.balance.completedToday.self>=2,'completed today by bucket');
await assert.rejects(worker({action:'checkpoint',runId:g.id,lease:g.lease,output:{...base,next:{tasks:[{goalId:'',categoryId:'self',note:'x',doneWhen:'',minutes:10,tier:'deep',whyAlone:'',record:'diary',recordTitle:''}],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[],considered:''},reflection:''}},usage:{input_tokens:1,output_tokens:1},chargedCents:1}),/Invalid proposed task/);

/* 3. Settings validated; the status has 7 days of spending by bucket and level. */
const call=async x=>(await db.query('select public.pos_companion_plan_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId:cid,...x})])).rows[0].value;
p=await plan();
await assert.rejects(call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:{...p.document,brief:{...p.document.brief,mix:{shares:{work:150}}}}}),/Invalid balance settings/);
await assert.rejects(call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:{...p.document,goals:[...p.document.goals,{id:'x',kind:'objective',bucket:'fun',title:'X',status:'active'}]}}),/Invalid objective or duty/);
const saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:p.revision,document:{...p.document,brief:{...p.document.brief,mix:{...p.document.brief.mix,shares:{work:60,self:20,relationships:20}}}}});assert.equal(saved.document.brief.mix.shares.work,60);
const st=(await db.query("select public.pos_companion_work_v1($1::jsonb) as r",[JSON.stringify({protocolVersion:'1',companionId:cid,action:'work_status'})])).rows[0].r;
assert.equal(st.bucketsSupported,true);assert.equal(st.buckets.length,7);assert.ok(st.buckets[0].cents.self.deep+st.buckets[0].cents.self.routine>=1,'today, self');assert.ok(st.buckets[3].cents.work.deep>=10,'three days ago, work');
console.log('PASS 041: own tasks ordered by the bucket furthest behind its share (owner tasks and continuations first); runs record their bucket, planning as Overhead; records created once and updated from their current version; planning sees balance, records and the playbook; settings validated; 7 days of spending by bucket and level');
