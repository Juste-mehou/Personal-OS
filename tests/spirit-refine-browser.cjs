// Improve with the companion (v0.9.73), in the built app with the clock fixed on Tuesday 2026-11-10 08:00 New York and a
// stand-in backend: the owner's text is saved on the question (ownerDraft) and an improvement is asked for (work_refine);
// only the box's text is shared and the question stays open; the card says it is waiting and checks every 15 seconds;
// the companion's edits come back to take one by one (an edit not ticked is left out); what it still needs and its
// concerns are shown; sharing records how many edits were taken; an older worker or a database without 042 says what to do.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const draft='Filed in March. Receipt IOE0912345678.';
const question={id:'q1',title:'When was the I-140 petition filed, and what is its receipt number?',kind:'owner',status:'open',blocking:true,activityIds:['a1'],goalIds:[],basis:'The timeline needs the filing date.'};
const plans=()=>({'c-legal':{revision:7,document:{goals:[],activities:[{id:'a1',title:'Evidence timeline',categoryId:null,date:'2026-11-10'}],questions:[structuredClone(question),{id:'q2',title:'Which slide colours do you prefer?',kind:'owner',status:'open',blocking:false,activityIds:[],goalIds:[]}]}}});
const improvement={changes:[{before:'Filed in March.',after:'Filed on [? the exact date in March 2026].',why:'The timeline needs the exact date.',kind:'gap'},
 {before:'',after:'The receipt notice is Form I-797C.',why:'USCIS proves receipt with the I-797C.',kind:'domain'},
 {before:'Receipt',after:'Receipt number',why:'Clearer.',kind:'wording'}],needs:['The exact filing date'],concerns:['Check the receipt number against the I-797C.'],summary:'Asked for the exact date and named the notice.'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],saves=[],refines=[];let store=plans(),gen=62,missing042=false,runs=[];page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{protocolVersion:1,configSchemaVersion:2,companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York'}}]}});
   if(u.endsWith('/rpc/pos_companion_work_v1')){
    if(q.action==='work_refine'){if(missing042)return r.fulfill({status:400,json:{message:'Unsupported work action'}});refines.push(q);const run={id:'run-a'+refines.length,state:'queued',drive:'answer',questionId:q.questionId,created_at:new Date(Date.now()+1000).toISOString()};runs.push(run);return r.fulfill({json:{runId:run.id}});}
    return r.fulfill({json:{settings:{day_start:'06:30'},dayStartSupported:true,worker:{ready:true,last_seen:new Date().toISOString(),model:`Provider profiles · answer-1 · g${gen}`},runs}});}
   if(u.endsWith('/rpc/pos_companion_notify_v1'))return r.fulfill({json:{}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){
    if(q.action==='plan_get')return r.fulfill({json:structuredClone(store[q.companionId])});
    if(q.action==='plan_save'){saves.push(q);if(q.expectedRevision!==store[q.companionId].revision)return r.fulfill({status:400,json:{message:'Planning changed on another device.'}});
     store[q.companionId]={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:store[q.companionId]});}}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',r=>r.fulfill({json:{message:{role:'assistant',content:'NOT FOUND'}}}));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);await page.evaluate(()=>{PersonalOSSpirit.memory.foldAll=true;});
  await page.evaluate(async()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};await PersonalOSSpirit.Runtime.resolve();});
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell'),card=()=>shell.locator('.sp-question').first(),box=()=>card().getByRole('textbox',{name:/^Your answer/});
  await card().waitFor();

  // An older worker: says what to do, nothing is saved.
  gen=61;await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await box().fill(draft);await card().getByRole('button',{name:'Improve with Legal'}).click();
  await card().getByText(/Legal's worker is an older version\. Redeploy the companion worker \(generation 62 or later\) and apply migration 042/).waitFor();assert.equal(saves.length,0);
  // No migration 042 yet: says so.
  gen=62;missing042=true;await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await card().getByRole('button',{name:'Improve with Legal'}).click();await card().getByText('Your Supabase project does not have migration 042 yet. Apply it, then try again.').waitFor();
  missing042=false;store=plans();saves.length=0;await page.evaluate(()=>{for(const k of Object.keys(PersonalOSSpirit.memory.qrefine))delete PersonalOSSpirit.memory.qrefine[k];return PersonalOSSpirit.refreshQuestions({force:true});});
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));await card().waitFor();
  console.log('PASS an older worker or a database without 042 says what to do, and nothing is asked');

  // Asked: the box's text is saved on the question, which stays open; the improvement is requested once.
  assert.equal(await box().inputValue(),draft,'your text is still there');
  await card().getByRole('button',{name:'Improve with Legal'}).click();await card().getByText(/Legal is improving your draft on its deep model/).waitFor();
  let q=store['c-legal'].document.questions[0];assert.equal(q.ownerDraft,draft);assert.equal(q.refine.status,'requested');assert.equal(q.status,'open','improving is not answering');assert.equal(q.answer??'','');
  assert.equal(refines.length,1);assert.equal(refines[0].questionId,'q1');assert.equal(refines[0].planningRevision,8);
  assert.equal(await card().getByRole('button',{name:'Improve with Legal'}).isDisabled(),true,'not asked twice while waiting');
  console.log('PASS Improve with Legal saves only the box\'s text on the question, keeps it open, and asks once; the card says it is waiting');

  // 043: a second question queues behind the first, with its place in line.
  runs[0].state='generating';const c2=shell.locator('.sp-question').nth(1);
  await c2.getByRole('textbox',{name:/^Your answer/}).fill('Blue and grey.');await c2.getByRole('button',{name:'Improve with Legal'}).click();
  await c2.getByText('Queued: Legal improves this after the one ahead of it (2nd in line). You can keep editing.').waitFor();
  assert.equal(refines.length,2);assert.equal(refines[1].questionId,'q2');
  await card().getByText(/Legal is improving your draft on its deep model/).waitFor();
  console.log('PASS a second improvement queues behind the first and shows its place in line');

  // It comes back: found by the 15-second check. The edits are taken one by one.
  await box().fill(draft+' Premium processing: no.');
  runs[0].state='completed';store['c-legal']={revision:9,document:{...store['c-legal'].document,questions:[...store['c-legal'].document.questions.filter(x=>x.id!=='q1'),{...q,refine:{status:'done',runId:'run-a1',at:'2026-11-10T13:01:00Z'},companionDraft:{...improvement,basedOn:draft,runId:'run-a1',at:'2026-11-10T13:01:00Z'}}]}};
  await page.clock.fastForward(16000);const panel=card().getByRole('region',{name:"Legal's improvements"});await panel.waitFor();
  assert.equal(await box().inputValue(),draft+' Premium processing: no.','your text is not touched when it arrives');
  await panel.getByText('Asked for the exact date and named the notice.').waitFor();await panel.getByText('Made for the draft you sent.',{exact:false}).waitFor();
  assert.deepEqual(await panel.locator('.sp-q-edit .sp-tag').allTextContents(),['Needs you','From its field','Wording']);
  await panel.getByText('The exact filing date').waitFor();await panel.getByText('Check the receipt number against the I-797C.').waitFor();
  await panel.locator('.sp-q-edit').nth(2).locator('input').uncheck();
  await panel.getByRole('button',{name:'Take the ticked edits'}).click();await page.getByText('Took 2 edits from Legal.').waitFor();
  assert.equal(await box().inputValue(),'Filed on [? the exact date in March 2026]. Receipt IOE0912345678. Premium processing: no. The receipt notice is Form I-797C.');
  await card().getByText("Took 2 of Legal's edits.",{exact:false}).waitFor();assert.equal(await card().getByRole('region',{name:"Legal's improvements"}).count(),0,'put away once taken');
  await card().getByRole('button',{name:'Improve again with Legal'}).waitFor();
  console.log('PASS the improvement arrives by the 15-second check without touching your text; ticked edits are taken (an unticked one left out); needs and concerns shown');

  // Shared: the answer records the edits taken; the question is answered.
  await box().fill('Filed on 2026-03-14. Receipt number IOE0912345678. The receipt notice is Form I-797C.');
  await card().getByRole('button',{name:'Share answer'}).click();await page.getByText('Answer sent to Legal.').waitFor();
  q=store['c-legal'].document.questions.find(x=>x.id==='q1');assert.equal(q.status,'validated');assert.match(q.basis,/^Answered and validated by the owner \(with 2 edits suggested by Legal\)\./);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS the shared answer records how many of Legal\'s edits were taken');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
