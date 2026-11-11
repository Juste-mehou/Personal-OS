const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{domainFixture,sql}=require('./companion-domain.cjs');
const scope={crypto};vm.runInNewContext(fs.readFileSync(require('path').join(__dirname,'../src/companion-life.js'),'utf8')+';globalThis.life=CompanionLife;',scope);
(async()=>{
 const {db,base,work,worker,call}=await domainFixture(),cid=crypto.randomUUID(),op=(action,b={})=>({action,companionId:cid,requestId:crypto.randomUUID(),...b});
 try{
  for(const file of ['011_companion_domain_instructions.sql','012_companion_planning.sql','014_companion_life_model.sql','015_companion_activity_runs.sql','016_companion_tomorrow_drafts.sql','016_companion_tomorrow_drafts.sql'])await db.exec(sql(file));
  const tz='America/New_York';
  const {today,tomorrow}=(await db.query("select (now() at time zone 'America/New_York')::date::text today,((now() at time zone 'America/New_York')::date+1)::text tomorrow")).rows[0];
  await base(op('create',{config:{kind:'legal',name:'Fixture',purpose:'Organize evidence',priority:'Evidence',timezone:tz,status:'draft'}}));
  const plan=(action,extra={})=>call('pos_companion_plan_v1',{action,companionId:cid,...extra});
  const doc=(await plan('plan_get')).document;
  const entry=(id,date,start)=>({id,title:'Work',taxonomyNamed:true,categoryId:'work',date,start,duration:30,status:'planned',note:id,goalId:'g'});
  Object.assign(doc,{activities:[{...entry('ledger',today,'09:00'),result:'Actual evidence ledger'},entry('blocked',today,'10:00'),entry('existing',tomorrow,'09:00')],goals:[{id:'g',title:'Petition preparation',level:'quarterly',period:'2026-Q4',bucket:'work',status:'active'}],questions:[{id:'q',title:'Confirm route',kind:'owner',status:'open',blocking:true,activityIds:['blocked'],goalIds:[]}],reflections:[{id:'review',title:'Use corroborated sources',from:today,to:today}]});
  await plan('plan_save',{requestId:crypto.randomUUID(),expectedRevision:0,document:doc});
  const legacy={'cloud.openai':{provider:'openai',model:'fixture',reservationCents:1,activityRuns:true}};
  const catalog={'cloud.openai':{...legacy['cloud.openai'],planningDrafts:true}};
  await worker({action:'dispatch',ready:true,profiles:legacy});
  await work(op('work_settings',{expectedRevision:0,settings:{enabled:true,scheduled:false,time:'07:00',timezone:tz,days:[1],assignment:'Legacy task',perRunCents:5,dailyCents:20,monthlyCents:100}}));
  const req=op('work_run',{draftTomorrow:true,planningRevision:1});
  await assert.rejects(work(req),/not ready/);
  await worker({action:'dispatch',ready:true,profiles:catalog});
  const queued=await work(req);assert.deepEqual(await work(req),queued);
  assert.equal((await worker({action:'claim',profiles:legacy})).job,null);
  const {job}=await worker({action:'claim',profiles:catalog});
  assert.equal(job.input.mode,'tomorrowDraft');
  assert.equal(job.input.draftDay,tomorrow);
  assert.equal(job.input.today[0].result,'Actual evidence ledger');
  assert.deepEqual(job.input.today[1].blockingQuestionIds,['q']);
  assert.equal(job.input.reflections[0].id,'review');
  assert.equal(job.input.existingTomorrow[0].id,'existing');
  const candidate={categoryId:'work',goalId:'g',sourceActivityId:'ledger',start:'10:00',duration:25,note:'List what still needs corroboration'};
  const output={summary:'Draft',handover:'Review next day',waitingForOwner:false,proposals:[],draft:{reflection:'Ledger drafted; route still open.',taxonomyProposal:'',activities:[candidate]}};
  const checkpoint=output=>worker({action:'checkpoint',runId:job.id,lease:job.lease,output,chargedCents:1});
  await assert.rejects(checkpoint({...output,draft:{...output.draft,activities:[{...candidate,sourceActivityId:'blocked'}]}}),/blocked/);
  await assert.rejects(checkpoint({...output,draft:{...output.draft,activities:[{...candidate,categoryId:'made-up'}]}}),/Invalid proposed activity/);
  await checkpoint(output);
  const before=await plan('plan_get');
  const commit=(await worker({action:'claim',profiles:catalog})).job;assert.equal(commit.phase,'commit');
  await worker({action:'commit',runId:commit.id,lease:commit.lease});
  assert.deepEqual(await plan('plan_get'),before);
  const run=(await work(op('work_status'))).runs.find(r=>r.id===queued.runId);
  assert.equal(run.state,'completed');assert.equal(run.planningRevision,1);assert.deepEqual(run.checkpoint.draft,output.draft);
  const d=before.document;
  assert.throws(()=>scope.life.approveTomorrow(d,run,[{...candidate,sourceActivityId:'blocked'}],''),/blocked/);
  assert.equal(d.activities.length,3);
  assert.equal(scope.life.approveTomorrow(d,run,[{...candidate,start:'09:10',note:'Owner revised instructions'}],output.draft.reflection),1);
  /* In a list its time does not matter: it joins the end of the list and runs on its own. */
  {const q=scope.life.queue(d),a=q.at(-1);assert.equal(a.note,'Owner revised instructions');assert.equal(a.autoRun,true);}
  assert.throws(()=>scope.life.approveTomorrow(d,run,[candidate],''),/already been added/);
  await plan('plan_save',{requestId:crypto.randomUUID(),expectedRevision:1,document:d});
  const after=await plan('plan_get');assert.equal(after.document.activities.length,4);assert.equal(after.document.activities.at(-1).note,'Owner revised instructions');
  assert.equal(after.document.reflections.at(-1).from,today);assert.equal(after.document.reflections.at(-1).sourcePlanningRunId,run.id);
  // The upgraded provider selects the structured draft schema; legacy runs still use their original schema.
  const {callModel}=await import('../supabase/functions/companion-worker/worker.mjs');
  await callModel({provider:'openai',model:'fixture',key:'fixture',inputRate:.1,outputRate:.5},job.input,async(_url,opts)=>{
   const body=JSON.parse(opts.body);assert(body.text.format.schema.required.includes('draft'));assert.match(body.instructions,/REVIEW-ONLY/);
   return Response.json({status:'completed',usage:{input_tokens:1,output_tokens:1},output:[{content:[{type:'output_text',text:JSON.stringify(output)}]}]});
  });
  console.log('PASS: scoped draft context, old worker gating, blocked and unknown proposals rejected, review-only generation, owner edits and approval into the end of the list, duplicate protection');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
