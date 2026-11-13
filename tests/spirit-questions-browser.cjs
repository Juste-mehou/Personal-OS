// Spirit and companions' questions (v0.9.35), in the built app with the clock fixed on Tuesday
// 2026-11-10 08:00 New York, a stand-in backend (companion list, plan_get, plan_save) and a stand-in
// local model: waiting questions show in the Questions tab (blocking first) and in today's pill;
// Spirit drafts only from cited sources (your entries, other companions' work), says so when nothing
// answers it, and sends nothing until Share; the answer is written into that question only, with the
// version check (retrying once after a conflicting save), recorded as validated by the owner, with
// the cited excerpts only when chosen; the answer can be taken back from Activity.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const taxonomy=[node('legal','Legal','work',0,node('imm','Immigration','work',1)),node('rel','Relationships','rel',0,node('fam','Family','rel',1))];
// A long question (as companions write them) must wrap inside its folded card, not run past it.
const LONG='Which slide colour palette do you prefer: the muted blue and grey set from the last deck, the warmer set with orange accents, or something that matches the firm\'s future site?';
const plans=()=>({
 'c-legal':{revision:7,document:{goals:[{id:'g1',title:'Evidence ledger complete',level:'monthly'}],activities:[{id:'a1',title:'Evidence ledger',categoryId:null,date:'2026-11-10'}],
  questions:[{id:'q2',title:LONG,kind:'owner',status:'open',blocking:false},
   {id:'q1',title:'When was the I-140 petition filed, and what is its receipt number?',kind:'owner',status:'open',blocking:true,activityIds:['a1'],goalIds:[],basis:'The ledger needs the filing date and receipt number for the timeline section.'},
   {id:'q0',title:'Old question',status:'validated',answer:'done'}]}},
 'c-coach':{revision:3,document:{goals:[],activities:[{id:'b1',title:'Weekly review',note:'The I-140 receipt notice arrived in April; the priority date is confirmed.'}],questions:[]}}});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],saves=[],chats=[];let store=plans(),conflictOnce=true;page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url();
   if(u.endsWith('/rpc/pos_companion_v1')){const q=r.request().postDataJSON().p_request;if(q.action==='snapshot')return r.fulfill({json:{companion:{id:q.companionId,config:{name:q.companionId==='c-legal'?'Legal':'Coach',timezone:'America/New_York'}},records:[]}});
    return r.fulfill({json:{protocolVersion:1,configSchemaVersion:2,companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York'}},{id:'c-coach',config:{name:'Coach',timezone:'America/New_York'}}]}});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){const q=r.request().postDataJSON().p_request;return r.fulfill({json:{settings:{day_start:'06:30'},dayStartSupported:true,runs:q.companionId==='c-legal'?[{id:'busy',state:'generating'},{id:'run-t',state:'completed',draftDay:'2026-11-11',draftDayStart:'06:30',planningRevision:7,checkpoint:{summary:'Two evidence blocks and a cover letter pass.',draft:{activities:[],priorities:[],reflection:'Good progress.'}}}]:[{id:'busy',state:'generating'}]}});}
   if(u.endsWith('/rpc/pos_companion_notify_v1'))return r.fulfill({json:{}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){const q=r.request().postDataJSON().p_request;
    if(q.action==='plan_get')return r.fulfill({json:structuredClone(store[q.companionId])});
    if(q.action==='plan_save'){saves.push(q);if(conflictOnce){conflictOnce=false;store[q.companionId].revision++;return r.fulfill({status:400,json:{message:'Planning changed on another device. Your draft is retained; reload the saved plan.'}});}
     if(q.expectedRevision!==store[q.companionId].revision)return r.fulfill({status:400,json:{message:'Planning changed on another device.'}});
     store[q.companionId]={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:store[q.companionId]});}}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',async r=>{const b=r.request().postDataJSON();chats.push(b);await r.fulfill({json:{message:{role:'assistant',content:'The I-140 petition was filed on 2026-03-14, receipt IOE0912345678 [1]; the receipt notice arrived in April [2].'}}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);
   app.set('log:2026-03-14',[{id:'e1',activityId:'imm',startTime:'10:00',durationMin:60,requestedDurationMin:60,locked:false,pending:false,cost:null,loggedAt:'2026-03-14T15:00:00.000Z',note:'Filed the I-140 petition today. Receipt number IOE0912345678.'}]);
   app.set('log:2026-03-20',[{id:'e2',activityId:'fam',startTime:'19:00',durationMin:60,requestedDurationMin:60,locked:false,pending:false,cost:null,loggedAt:'2026-03-20T23:00:00.000Z',note:'Dinner with my sister, talked about her new job.'}]);
   app.set('log-index',['2026-03-14','2026-03-20']);await stage2Test.repository.flush();
   const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};await PersonalOSSpirit.Runtime.resolve();},taxonomy);

  // Waiting questions: in the Questions tab, blocking first; in today's pill.
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell');
  await shell.locator('.sp-question').nth(1).waitFor();
  assert.deepEqual(await shell.locator('.sp-question h4').allTextContents(),['When was the I-140 petition filed, and what is its receipt number?',LONG]);
  assert.match(await shell.locator('.sp-tabs').textContent(),/Companions · 3/);
  // v0.9.76: each question and item to review is one line; one opens at a time; a started answer is tagged; Open all shows everything.
  assert.equal(await shell.locator('.sp-tog').count(),3,'two questions and a plan to review, folded');assert.equal(await shell.locator('.sp-tog.sp-open').count(),0);
  assert.equal(await shell.locator('.sp-question').first().getByRole('textbox',{name:/^Your answer/}).isVisible(),false,'one line each');
  const fits=await page.evaluate(()=>[...document.querySelectorAll('.sp-question')].map(q=>{const c=q.getBoundingClientRect(),t=q.querySelector('.sp-q-title');return t.getBoundingClientRect().right<=c.right+0.5&&t.scrollWidth<=t.clientWidth+1;}));
  assert.deepEqual(fits,[true,true],'folded question titles wrap inside their card');
  await shell.locator('.sp-question').first().locator('.sp-tog-head').click();await shell.locator('.sp-question').first().getByRole('textbox',{name:/^Your answer/}).fill('Started.');
  await shell.locator('.sp-question').nth(1).locator('.sp-tog-head').click();await shell.locator('.sp-question').nth(1).getByRole('textbox',{name:/^Your answer/}).waitFor();
  assert.equal(await shell.locator('.sp-tog.sp-open').count(),1,'one open at a time');await shell.locator('.sp-question').first().locator('.sp-tog-head').getByText('your draft').waitFor();
  await shell.getByRole('button',{name:'Open all'}).click();assert.equal(await shell.locator('.sp-tog').count(),0,'Open all shows everything');
  await shell.getByRole('button',{name:'Fold all'}).waitFor();await shell.locator('.sp-question').first().getByRole('textbox',{name:/^Your answer/}).fill('');
  const q1=shell.locator('.sp-question').first();await q1.getByText('Waiting on it: Evidence ledger').waitFor();await q1.getByText('blocking work').waitFor();
  await q1.getByText('What Legal knows so far').waitFor();await q1.getByText('The ledger needs the filing date and receipt number for the timeline section.').waitFor();
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='questions')?.text),'Your companions need you: 2 questions (1 blocking work) and 1 thing to review.');
  await shell.locator('.sp-review').getByText('Legal drafted its plan for tomorrow').waitFor();await shell.locator('.sp-review').getByText('Two evidence blocks and a cover letter pass.').waitFor();
  assert.equal(saves.length,0,'nothing sent by reading');

  // A question with no evidence gets no draft (and no model call), and what you had written stays (v0.9.72).
  const q2=shell.locator('.sp-question').nth(1),mine='Blue and grey, like the last deck.';
  await q2.getByRole('textbox',{name:/^Your answer/}).fill(mine);await q2.getByRole('textbox',{name:/^Your answer/}).blur();
  await q2.getByRole('button',{name:'Check my notes'}).click();
  await shell.locator('.sp-question').nth(1).getByText('Nothing reliable in your records answers this. Answer it yourself. Your text is kept.').waitFor();assert.equal(chats.length,0);
  assert.equal(await shell.locator('.sp-question').nth(1).getByRole('textbox',{name:/^Your answer/}).inputValue(),mine,'your text is not erased');

  // With text already written, Spirit's draft waits beside it; nothing is replaced until you choose.
  await shell.locator('.sp-question').first().getByRole('textbox',{name:/^Your answer/}).fill('Filed in March.');

  // A draft from cited sources: your entry (not visible to Legal) and Coach's work; the family note is not used.
  await shell.locator('.sp-question').first().getByRole('button',{name:'Check my notes'}).click();
  const card=shell.locator('.sp-question').first();await card.getByText('Drafted by Spirit from the sources below. Check it before sharing.').waitFor();
  assert.equal(await card.getByRole('textbox',{name:/^Your answer/}).inputValue(),'Filed in March.','your text is kept');
  await card.locator('.sp-q-pending').getByText(/filed on 2026-03-14/).waitFor();
  await card.getByRole('button',{name:'Insert'}).click();assert.match(await card.getByRole('textbox',{name:/^Your answer/}).inputValue(),/^Filed in March\.\n\nThe I-140 petition was filed/,'inserted after your text');
  await card.getByRole('button',{name:'Use it instead'}).count().then(n=>assert.equal(n,0,'the draft is placed once'));
  assert.match(await card.getByRole('textbox',{name:/^Your answer/}).inputValue(),/filed on 2026-03-14, receipt IOE0912345678 \[1\]/);
  const src=await card.locator('.sp-q-source b').allTextContents();
  assert.equal(src[0],'[1] Your entry 2026-03-14 10:00 · Legal › Immigration');assert(src.some(s=>/Coach's entry "Weekly review"/.test(s)),src.join(' | '));assert(!src.some(s=>/Family/.test(s)),'unrelated notes are not used');
  await card.getByText('not visible to Legal').first().waitFor();await card.getByText('Sharing with sources would show Legal: your own entries and material from other companions.').waitFor();
  assert.match(chats[0].messages[1].content,/\[1\] Your entry 2026-03-14 .*IOE0912345678/);assert(!chats[0].tools,'no tools');
  assert.equal(saves.length,0,'still nothing sent');

  // Edit, then share with sources: written into that question only, after one version conflict.
  await card.getByRole('textbox',{name:/^Your answer/}).fill('Filed on 2026-03-14, receipt IOE0912345678 [1]. The receipt notice came in April [2].');
  await card.getByRole('button',{name:'Share answer and sources'}).click();await page.getByText('Answer sent to Legal.').waitFor();
  assert.equal(saves.length,2,'retried once after the conflict');assert.equal(saves[1].expectedRevision,8);
  const doc=store['c-legal'].document,a=doc.questions.find(q=>q.id==='q1');
  assert.equal(a.status,'validated');assert.equal(a.answer,'Filed on 2026-03-14, receipt IOE0912345678 [1]. The receipt notice came in April [2].');
  assert.match(a.basis,/^Answered and validated by the owner \(drafted by Spirit from: Your entry 2026-03-14/);assert.match(a.basis,/Sources shared for this answer:\n\[1\] Your entry .*IOE0912345678/);
  assert.equal(doc.questions.find(q=>q.id==='q2').status,'open','other questions untouched');assert.deepEqual(doc.activities,plans()['c-legal'].document.activities,'nothing else changed');
  assert.equal(await shell.locator('.sp-question').count(),1);

  // Taken back from Activity.
  await shell.getByRole('button',{name:'Activity'}).click();await shell.getByText('Sent your answer to Legal: "When was the I-140 petition filed, and what is its receipt number?" with 2 sources').waitFor();
  await shell.locator('.sp-act',{hasText:'Sent your answer to Legal'}).getByRole('button',{name:'Undo'}).click();await page.getByText('Answer taken back.').waitFor();
  const back=store['c-legal'].document.questions.find(q=>q.id==='q1');assert.equal(back.status,'open');assert.equal(back.answer??null,null);
  // The model exchange is viewable under its line.
  await shell.locator('.sp-act',{hasText:'Drafted an answer for Legal'}).locator('.sp-exchange summary').click();
  await shell.locator('.sp-act',{hasText:'Drafted an answer for Legal'}).getByText('Use ONLY the numbered sources',{exact:false}).waitFor();
  // Spirit keeps busy: a waiting question without a draft is drafted in the background.
  // Spirit keeps busy: a minute after you last used it, the regular check drafts waiting questions in the background.
  // In the background Spirit pre-drafts from your earlier answers (v0.9.74), never from your notes; with nothing to go on, the draft is the gap to fill.
  const drafts=()=>chats.filter(c=>/You draft an answer/.test(c.messages[0].content)).length,before=drafts(),savedBefore=saves.length;await page.clock.fastForward(11*60000);
  await page.waitForTimeout(800);
  assert.equal(drafts(),before,'your notes are not read in the background');assert.equal(await page.evaluate(()=>PersonalOSSpirit.draftWaiting()),0,'nothing left to draft');
  await shell.getByRole('button',{name:/^Companions/}).click();const first=shell.locator('.sp-question').first();await first.getByText(/^Spirit has nothing to go on yet/).waitFor();
  assert.equal(await first.getByRole('textbox',{name:/^Your answer/}).inputValue(),'[? When was the I-140 petition filed, and what is its receipt number]');
  assert.equal(saves.length,savedBefore,'background drafting sends nothing');
  // A drafted plan is brought to you; Review opens it in the companion's workspace.
  await shell.locator('.sp-review').getByRole('button',{name:'Review'}).click();await page.getByRole('dialog',{name:'Review proposed tasks'}).waitFor();
  // What you typed is kept on this device across a reload.
  await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};await PersonalOSSpirit.refreshQuestions?.({force:true});PersonalOSSpirit.open('questions');});
  await page.locator('.sp-question',{hasText:'slide colour palette'}).waitFor();
  assert.equal(await page.locator('.sp-question',{hasText:'slide colour palette'}).getByRole('textbox',{name:/^Your answer/}).inputValue(),mine,'kept across a reload');
  assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  console.log(`PASS ${phone?'phone':'desktop'} companions' needs (one line each, one open at a time, Open all): drafted plans brought to review; questions shown in full: listed (blocking first) and counted in the pill; drafts only from cited sources, none without evidence; nothing sent until Share; written into that question only with the version check; sources only when chosen; taken back from Activity`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
