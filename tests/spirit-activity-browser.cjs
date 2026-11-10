// v0.9.29 in the built app, clock fixed on Tuesday 2026-11-10 at noon:
// planned entries are asked about two hours after they end (Yes confirms, No deletes); older ones
// are gathered for one review (ticked = confirmed, unticked = deleted) and the batch can be undone;
// "reconcile everything from last week" in Chat acts and reports (directly without a model, through
// the reconcile_entries action with one); every action and model call is in the synced journal and
// the Activity tab; the server accepts journal records after migration 027 and refuses them before.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('gym','Gym','self',0),node('work','Work','work',0),node('read','Reading','self',0)];
const e=(id,activityId,startTime,durationMin,pending=true)=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending,note:null,cost:null,loggedAt:'2026-11-01T12:00:00.000Z'});
const days={'2026-11-04':[e('r-old','read','20:00',30)],'2026-11-09':[e('g-y','gym','07:00',60),e('w-y','work','09:00',60),e('done-y','read','12:00',30,false)],
 '2026-11-10':[e('g-t','gym','08:00',60),e('w-t','work','10:30',60)]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T12:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const seed=()=>page.evaluate(async({taxonomy,days})=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();},{taxonomy,days});
  await seed();
  const rows=d=>page.evaluate(d=>(stage2Test.repository.read('log:'+d)||[]).map(x=>x.id+(x.pending?'?':'✓')),d);
  assert.equal(await page.locator('.sp-orb').count(),0,'no corner orb');

  // Today's pill: one entry to confirm (Gym ended at 9, more than 2 hours ago; Work ends at 11:30, not yet), plus the older ones gathered.
  const info=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10'));
  assert.deepEqual(info.confirms.map(c=>c.id),['g-t']);assert.equal(info.notices[0].kind,'unreconciled');assert.equal(info.notices[0].count,3);
  const strip=page.getByRole('region',{name:'Spirit for this day'});const toggle=strip.getByRole('button',{name:/Spirit/});await toggle.waitFor();
  assert.match(await toggle.textContent(),/1 to confirm · 1 notice/);await toggle.click();
  await strip.locator('.sp-day-notice',{hasText:'3 planned entries from earlier days were never confirmed.'}).waitFor();
  await strip.getByRole('button',{name:'Yes, Gym at 8 AM happened'}).click();
  assert.deepEqual(await rows('2026-11-10'),['g-t✓','w-t?']);
  console.log(`PASS ${phone?'phone':'desktop'} the day pill asks about planned entries 2 hours after they end; Yes confirms them; older ones are gathered`);

  // The day's comment follows the facts: it points to the notice about the 3 older entries (without copying it), disappears as soon as they are
  // reconciled, a fresh comment arrives within seconds, and a comment can be dismissed.
  await page.waitForFunction(()=>PersonalOSSpirit.dayInfo('2026-11-10').comments.some(c=>/One notice below\./.test(c.text)),null,{timeout:20000});
  // The review: untick Work from yesterday; Gym and the old Reading are confirmed, Work is deleted; then undo.
  await strip.getByRole('button',{name:'Review'}).click();const shell=page.locator('.sp-shell');
  await shell.getByRole('checkbox',{name:/Work 9 AM on 2026-11-09/}).uncheck();await shell.getByRole('button',{name:'Confirm 3 entries'}).click();
  assert.deepEqual(await rows('2026-11-09'),['g-y✓','done-y✓']);assert.deepEqual(await rows('2026-11-04'),['r-old✓']);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').comments.length),0,'the stale comment is gone at once');
  await page.waitForFunction(()=>{const c=PersonalOSSpirit.dayInfo('2026-11-10').comments;return c.length===1&&!/notice/.test(c[0].text);},null,{timeout:20000});
  await page.evaluate(()=>PersonalOSSpirit.dismissComment('2026-11-10'));assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').comments.length),0,'dismissed');
  await shell.getByRole('button',{name:'Activity'}).click();
  await shell.getByText('Reconciled 2026-11-04 to 2026-11-09: 2 confirmed as planned, 1 deleted as not done').waitFor();
  await shell.locator('.sp-act',{hasText:'Reconciled 2026-11-04 to 2026-11-09'}).getByRole('button',{name:'Undo'}).click();
  assert.deepEqual(await rows('2026-11-09'),['g-y?','w-y?','done-y✓']);assert.deepEqual(await rows('2026-11-04'),['r-old?']);
  console.log(`PASS ${phone?'phone':'desktop'} older planned entries are reviewed in one list (ticked confirmed, unticked deleted) and the batch is undone from Activity; the day's comment disappears once its facts change, is rewritten within seconds, and can be dismissed`);

  // Chat without a model: acted on directly, reported, undoable.
  await shell.getByRole('button',{name:'Chat'}).click();
  await shell.getByLabel('Message to the spirit').fill('Reconcile everything from last week');await shell.getByRole('button',{name:'Ask'}).click();
  await shell.getByText(/Done: I confirmed 3 planned entries from the last 7 days/).waitFor({timeout:20000});
  assert.deepEqual(await rows('2026-11-09'),['g-y✓','w-y✓','done-y✓']);
  await shell.getByRole('button',{name:'Undo these changes'}).click();assert.deepEqual(await rows('2026-11-09'),['g-y?','w-y?','done-y✓']);
  console.log(`PASS ${phone?'phone':'desktop'} "reconcile everything from last week" in Chat works without a model, reports what it did, and can be undone`);

  if(!phone){
   // With a (stand-in) local model: it uses reconcile_entries, leaving out what did not happen.
   const ctx2=await browser.newContext({timezoneId:'America/New_York'}),p2=await ctx2.newPage(),sent=[];
   await p2.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
   await p2.route('http://localhost:11434/api/chat',async r=>{const body=r.request().postDataJSON();sent.push(body);const toolDone=body.messages.some(m=>m.role==='tool');
    await r.fulfill({json:{message:toolDone?{role:'assistant',content:'Confirmed Gym and the Sunday reading; deleted Monday work.'}:{role:'assistant',content:'',tool_calls:[{function:{name:'reconcile_entries',arguments:{start:'2026-11-03',end:'2026-11-09',didNotHappen:['w-y']}}}]}}});});
   await p2.clock.install({time:new Date('2026-11-10T12:00:00-05:00')});
   await p2.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p2.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await p2.evaluate(async({taxonomy,days})=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);for(const [d,r] of Object.entries(days))app.set('log:'+d,r);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();await PersonalOSSpirit.Runtime.resolve();},{taxonomy,days});
   await p2.evaluate(()=>PersonalOSSpirit.open('ask'));const sh=p2.locator('.sp-shell');
   await sh.getByLabel('Message to the spirit').fill('Reconcile last week, except Monday work did not happen');await sh.getByRole('button',{name:'Ask'}).click();
   await sh.getByText('Confirmed Gym and the Sunday reading; deleted Monday work.').waitFor({timeout:20000});
   assert.deepEqual(await p2.evaluate(()=>stage2Test.repository.read('log:2026-11-09').map(x=>x.id+(x.pending?'?':'✓'))),['g-y✓','done-y✓']);
   await sh.getByRole('button',{name:'Undo these changes'}).waitFor();
   await sh.getByRole('button',{name:'Activity'}).click();
   await sh.getByText(/Conversation: answered by qwen3.5:4b using 1 lookup \(reconcile_entries\)/).waitFor();
   await sh.locator('.sp-act-text').getByText('Reconcile last week, except Monday work did not happen').waitFor();
   // One list (no filters); the calls behind the conversation can be opened on this device.
   assert.equal(await sh.locator('.sp-chips').count(),0,'no filter tabs');
   const ex=sh.locator('.sp-act[data-kind=conversation] .sp-exchange').first();await ex.locator('summary').click();
   assert.equal(await ex.locator('.sp-ex').count(),2,'both calls of the conversation are shown');
   await ex.locator('pre').filter({hasText:'reconcile_entries'}).first().waitFor();await ex.getByText('Confirmed Gym and the Sunday reading; deleted Monday work.').waitFor();
   assert(await ex.locator('.sp-ex-msg[data-role=system] pre').first().evaluate(e=>e.textContent.includes('Briefing')),'the instructions sent are shown');
   const wire=await p2.evaluate(()=>[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritJournal'));
   assert.equal(wire.length,1);assert.match(wire[0].id,/^legacy:spirit-journal-v1:2026-11-10:/);assert(!JSON.stringify(wire).includes('except Monday'),'conversation words are not synced');
   const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
   const check=async upTo=>{const db=await emptyDatabase();await migrate(db,{upTo});try{await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(wire[0])]);return 'ok';}catch(x){return x.message;}finally{await db.close();}};
   assert.equal(await check(null),'ok');assert.match(await check('026'),/Unsupported record type: spiritJournal/);
   await ctx2.close();
   console.log('PASS with a local model, Chat reconciles through reconcile_entries (leaving out what did not happen); the journal keeps a summary, not the words; what was sent to the model and its replies can be opened on this device; the server accepts it after 027 only');
  }
  // Activity shows actions, conversations and (on this device) the words.
  await page.evaluate(()=>PersonalOSSpirit.open('activity'));
  for(const t of ['Reconciled 2026-11-10: 1 confirmed as planned, 0 deleted as not done','Undid a reconciliation','Reconcile everything from last week'])await shell.getByText(t,{exact:false}).first().waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  console.log(`PASS ${phone?'phone':'desktop'} Activity lists Spirit's actions, its undos and the conversation`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(x=>{console.error(x);process.exit(1);});
