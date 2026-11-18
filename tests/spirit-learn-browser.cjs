// Spirit pre-drafts and learns (v0.9.74), in the built app with the clock fixed on Tuesday 2026-11-10 08:00 New York,
// a stand-in backend and a stand-in local model: a waiting question is drafted from the owner's earlier answers to all
// companions (never from their entries), each sentence marked (said before, inferred, gap) a sentence citing an unknown source becoming a gap;
// the marks are stripped when the answer is sent and gaps are asked about; the answer is recorded with how much of the
// draft was kept, and the local model writes notes from it; notes are shown with where they came from, can be edited
// and forgotten, are retired after two contradictions, sync between devices, and are used for the next question.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const taxonomy=[node('legal','Legal','work',0,node('imm','Immigration','work',1))];
const plans=()=>({
 'c-legal':{revision:4,document:{goals:[],activities:[],questions:[
  {id:'q0',title:'Do you want premium processing for the I-140?',kind:'owner',status:'validated',blocking:false,activityIds:[],goalIds:[],answer:'No. I prefer to wait for the Visa Bulletin before paying for premium processing.'},
  {id:'q1',title:'Should we request premium processing for the I-485 too?',kind:'owner',status:'open',blocking:true,activityIds:[],goalIds:[],basis:'The I-485 can be filed next month.'}]}},
 'c-coach':{revision:2,document:{goals:[],activities:[],questions:[{id:'qc',title:'When do you prefer your long run?',kind:'owner',status:'validated',blocking:false,activityIds:[],goalIds:[],answer:'Sunday mornings, before 9.'}]}}});
const DRAFT='No, I would rather wait for the next Visa Bulletin before paying for premium processing [≈A1]. My budget for it is [? how much you can spend]. It was decided last year [A9].';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],chats=[];let store=plans(),learnReply={notes:['Prefers to wait for the Visa Bulletin before paying for faster processing.'],confirms:[],contradicts:[]};page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{protocolVersion:1,configSchemaVersion:2,companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York'}},{id:'c-coach',config:{name:'Coach',timezone:'America/New_York'}}]}});
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{day_start:'06:30'},runs:[]}});
   if(u.endsWith('/rpc/pos_companion_notify_v1'))return r.fulfill({json:{}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_get')return r.fulfill({json:structuredClone(store[q.companionId])});
    if(q.action==='plan_save'){store[q.companionId]={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:store[q.companionId]});}}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',async r=>{const b=r.request().postDataJSON();chats.push(b);const sys=b.messages[0].content;
   await r.fulfill({json:{message:{role:'assistant',content:/You keep short notes/.test(sys)?JSON.stringify(learnReply):/You draft the owner's own answer/.test(sys)?DRAFT:'NOT FOUND'}}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);
   app.set('log:2026-11-02',[{id:'e1',activityId:'imm',startTime:'10:00',durationMin:30,requestedDurationMin:30,locked:false,pending:false,cost:null,loggedAt:'2026-11-02T15:00:00.000Z',note:'Lawyer said premium processing costs 2,805 USD for the I-485 request.'}]);
   app.set('log-index',['2026-11-02']);await stage2Test.repository.flush();
   const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};await PersonalOSSpirit.Runtime.resolve();},taxonomy);
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell'),card=()=>shell.locator('.sp-question').first(),box=()=>card().getByRole('textbox',{name:/^Your answer/});await card().waitFor();

  // 1. Pre-drafted from earlier answers to all companions, not from entries; each sentence marked; a sentence citing an unknown source becomes a gap to check.
  await page.evaluate(()=>PersonalOSSpirit.draftWaiting());await page.evaluate(()=>PersonalOSSpirit.open('questions'));
  await card().getByText(/^Spirit's draft from your earlier answers and what it has learned about you/).waitFor();
  assert.equal(await box().inputValue(),'No, I would rather wait for the next Visa Bulletin before paying for premium processing [≈A1]. My budget for it is [? how much you can spend]. It was decided last year [? check this].');
  const ask=chats.find(c=>/You draft the owner's own answer/.test(c.messages[0].content));
  assert.match(ask.messages[1].content,/\[A1\] Answer to Legal: "Do you want premium processing for the I-140\?" → No\. I prefer to wait for the Visa Bulletin/);
  assert.doesNotMatch(ask.messages[1].content,/2,805|Lawyer said/,'your entries are not read for a pre-draft');assert.doesNotMatch(ask.messages[1].content,/long run/,'unrelated answers are not used');
  assert.equal(await card().locator('.sp-q-source b').first().textContent(),'[A1] Your answer to Legal: "Do you want premium processing for the I-140?"');
  console.log('PASS a waiting question is pre-drafted from earlier answers (not entries), each sentence marked; a sentence citing an unknown source becomes a gap to check');

  // 2. Gaps are asked about; the marks are stripped when sent; recorded with how much was kept; learned from.
  let asked=null;page.once('dialog',d=>{asked=d.message();d.dismiss();});await card().getByRole('button',{name:'Share answer',exact:true}).click();await page.waitForTimeout(300);
  assert.equal(asked,'Your answer still has gaps marked [? …]. Send it anyway?');assert.equal(store['c-legal'].document.questions[1].status,'open','not sent');
  await box().fill('No, I would rather wait for the next Visa Bulletin before paying for premium processing [≈A1]. My budget for it is 2,800 USD at most.');
  await card().getByRole('button',{name:'Share answer',exact:true}).click();await page.getByText('Answer sent to Legal.').waitFor();
  const sent=store['c-legal'].document.questions[1];assert.equal(sent.answer,'No, I would rather wait for the next Visa Bulletin before paying for premium processing. My budget for it is 2,800 USD at most.');
  assert.match(sent.basis,/drafted by Spirit from: Your answer to Legal: "Do you want premium processing for the I-140\?"/);
  await page.waitForFunction(()=>Object.values(PersonalOSSpirit.memory.prefs).length===1);
  const rec=await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.arecs)[0]);assert.equal(rec.companion,'Legal');assert.ok(rec.kept>=60&&rec.kept<100,'kept '+rec.kept);assert.equal(rec.learned,true);
  const lesson=chats.find(c=>/You keep short notes/.test(c.messages[0].content));assert.match(lesson.messages[1].content,/Spirit's draft: No, I would rather wait/);assert.match(lesson.messages[1].content,/Owner's final answer: No, I would rather wait.*2,800 USD/);
  const synced=await page.evaluate(()=>Object.keys(stage2Test.repository.read('spirit-v1')).filter(k=>/^(pref|arec):/.test(k)).map(k=>k.split(':')[0]).sort());assert.deepEqual(synced,['arec','pref'],'synced between your devices');
  console.log('PASS gaps are asked about; marks are stripped when sent; the answer is recorded with how much was kept; a note is learned and synced');

  // 3. What I've learned: where each note came from; Edit; retired after two contradictions; Forget.
  await shell.getByRole('button',{name:"What I've learned (1)"}).click();
  await shell.getByText('Prefers to wait for the Visa Bulletin before paying for faster processing.').waitFor();
  await shell.getByText('From your answer to Legal ("Should we request premium processing for the I-485 too?") · confirmed 1').waitFor();
  await shell.getByText(new RegExp(`^${rec.kept}% on average over your last 1 answer`)).waitFor();
  page.once('dialog',d=>d.accept('Prefers to wait for the Visa Bulletin before paying extra.'));await shell.locator('.sp-pref').getByRole('button',{name:'Edit'}).click();
  await shell.getByText('Prefers to wait for the Visa Bulletin before paying extra.').waitFor();
  learnReply={notes:['Keeps a budget ceiling for each filing fee.'],confirms:[],contradicts:[1]};
  await page.evaluate(()=>PersonalOSSpirit.learnFrom({id:'r2',at:new Date().toISOString(),companion:'Legal',question:'Premium processing for the visa bulletin?',spirit:'',final:'Yes, pay for premium processing now; do not wait for the Visa Bulletin.'}));
  let prefs=await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.prefs).map(p=>[p.text,p.contradicted||0,!!p.retired]).sort());
  assert.deepEqual(prefs,[['Keeps a budget ceiling for each filing fee.',0,false],['Prefers to wait for the Visa Bulletin before paying extra.',1,false]]);
  learnReply={notes:[],confirms:[],contradicts:[1]};
  await page.evaluate(()=>PersonalOSSpirit.learnFrom({id:'r3',at:new Date().toISOString(),companion:'Legal',question:'Wait for the visa bulletin before paying?',spirit:'',final:'No need to wait for the Visa Bulletin; pay now.'}));
  assert.equal(await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.prefs).find(p=>/Visa Bulletin/.test(p.text)).retired),true,'retired after two contradictions');
  await shell.getByRole('button',{name:'← Companions'}).click();await shell.getByRole('button',{name:"What I've learned (1)"}).click();
  await shell.getByText('Retired after two contradictions (1)').waitFor();
  await shell.locator('.sp-pref').getByRole('button',{name:'Forget'}).click();await shell.getByText('Notes about you (0)').waitFor();
  assert.equal(await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.prefs).find(p=>/budget ceiling/.test(p.text)).forgotten),true,'kept as a dated tombstone so other devices forget it too');
  console.log('PASS What I\'ve learned shows each note and where it came from; Edit; retired after two contradictions; Forget');

  // 4. The next question is drafted with what Spirit learned.
  await page.evaluate(()=>{const p=Object.values(PersonalOSSpirit.memory.prefs).find(p=>/budget ceiling/.test(p.text));p.forgotten=false;});
  store['c-legal'].document.questions.push({id:'q3',title:'Should we pay for expedited shipping of the evidence binder?',kind:'owner',status:'open',blocking:false,activityIds:[],goalIds:[]});
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));const n=chats.length;await page.evaluate(()=>PersonalOSSpirit.draftWaiting());
  const next=chats.slice(n).find(c=>/You draft the owner's own answer/.test(c.messages[0].content));assert.ok(next,'drafted');assert.match(next.messages[1].content,/\[P1\] Keeps a budget ceiling for each filing fee\./);
  console.log('PASS the next question is drafted with what Spirit learned');
  // Every Spirit record this device would upload must pass the server's checks (v0.9.85: to-do,
  // learned-note and answer records were refused, which blocked the whole upload).
  {
   const wire=await page.evaluate(()=>[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritState'));
   const kinds=[...new Set(wire.map(r=>r.id.split(':')[2]))].sort();
   const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');const db=await emptyDatabase();await migrate(db);const refused=[];
   for(const row of wire)await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(row)]).catch(e=>refused.push(row.id+': '+e.message));await db.close();
   assert.deepEqual(refused,[],'the server refuses: '+refused.join('; '));assert.ok(['arec','pref'].every(k=>kinds.includes(k)),'uploads '+kinds.join(', '));
   console.log('PASS the server accepts every Spirit record this device uploads ('+kinds.join(', ')+')');}
  assert.equal(errors.length,0,errors.join('\n'));
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
