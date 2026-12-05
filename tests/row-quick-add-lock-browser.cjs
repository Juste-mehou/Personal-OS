// Adding saves at once, planned/unplanned is gone, and the lock is on the row (v0.9.124), with made-up data and the
// clock on Wednesday 2026-11-18 10:10 New York, day start 06:30.
// Picking an activity for a new entry saves it there and then: it follows the entry above, with the length that
// activity had the last time it was logged (the nearest earlier day first), or 30 minutes if it never was; the +
// between two entries inserts it there. "+ with…" beside the search still logs several together through the form.
// The ✓ Planned / ⚡ Unplanned toggle, the ⚡ on a row and Analytics' Show: All / Planned / Unplanned are gone (old
// entries keep their field). A faint 🔓 among a row's buttons locks the entry where it is (pinned at the start it
// shows; the stub shows 🔒 where the 📌 was); its 🔒 asks for "unlock" before unlocking (it stays pinned). Both can
// be undone from the note that follows. On a phone the row's buttons still fit.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('gym','Gym','self',1),node('admin','Admin','self',1))];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:date+'T10:00:00Z',...x});
const DAYS={
 '2026-11-12':[E('g1','2026-11-12','gym','18:00',60)],
 '2026-11-16':[E('g2','2026-11-16','gym','18:00',75)],
 '2026-11-20':[E('g3','2026-11-20','gym','18:00',90)],
 '2026-11-18':[E('w','2026-11-18','write','09:00',60,{planned:false}),E('k','2026-11-18','admin','18:00',60,{locked:true})]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(opts={})=>{const ctx=await browser.newContext({viewport:{width:1200,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,days])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS]);
   await page.locator('#entryrow-k').waitFor();return {ctx,page};};
  const day=page=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-18'));
  const plan=page=>page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-18'),'06:30').map(r=>[r.entry.activityId,stage2Test.Kernel.formatTime(r.startMin),r.endMin-r.startMin]));
  const form=page=>page.locator('[data-pos-entry-form=new]');
  const pick=async(page,q)=>{await form(page).getByRole('combobox',{name:'Search activities'}).fill(q);await page.keyboard.press('Enter');};

  // 1. + Add entry, pick Gym: saved at once, after the entry above, with Gym's length on the nearest earlier day (75m, not 60 or 90).
  let {ctx,page}=await open();
  await page.getByRole('button',{name:'+ Add entry'}).click();await form(page).waitFor();await pick(page,'gym');
  await form(page).waitFor({state:'detached'});
  let rows=await day(page);assert.equal(rows.length,3);const gym=rows[2];
  assert.deepEqual([gym.activityId,gym.durationMin,gym.requestedDurationMin,gym.startTime,gym.planned],['gym',75,75,null,true],'Gym saved, following, 75 minutes');
  assert.deepEqual((await plan(page))[2],['gym','19:00',75],'after the locked Admin that ends at 7 PM');
  assert.equal(await page.locator('[data-pos-entry-form]').count(),0,'no form left open');
  console.log('PASS a pick saves the entry at once: it follows the entry above, with the length the activity had on the nearest earlier day (75m)');

  // 2. The + between Writing and Admin, pick Reading (never logged): 30 minutes, inserted there, following Writing.
  await page.locator('#entryrow-k').locator('xpath=..').getByTitle('Insert entry here').click();await form(page).waitFor();await pick(page,'read');await form(page).waitFor({state:'detached'});
  rows=await day(page);assert.deepEqual(rows.map(e=>e.activityId),['write','read','admin','gym'],'inserted where the + was');
  assert.deepEqual((await plan(page))[1],['read','10:00',30],'30 minutes when it was never logged, right after Writing');
  console.log('PASS the + between two entries inserts it there; an activity never logged gets 30 minutes');

  // 3. "+ with…": the form, as before, for several activities logged together.
  await page.getByRole('button',{name:'+ Add entry'}).click();await form(page).waitFor();
  const together=form(page).getByRole('button',{name:'Log several activities together'});
  assert.equal(await together.getAttribute('aria-pressed'),'false');await together.click();assert.equal(await together.getAttribute('aria-pressed'),'true');
  assert.equal(await form(page).getByRole('combobox',{name:'Search activities'}).getAttribute('placeholder'),'First activity to log together…');
  await pick(page,'writ');assert.equal(await form(page).getByRole('combobox',{name:'Search activities'}).getAttribute('placeholder'),'Add another activity to log together…','the first is kept; the search asks for the next');
  await pick(page,'admin');await form(page).getByText('Admin',{exact:true}).waitFor();
  assert.equal(await form(page).getByRole('button',{name:'✓ Planned'}).count()+await form(page).getByRole('button',{name:'⚡ Unplanned'}).count(),0,'no planned/unplanned toggle');
  await form(page).getByRole('button',{name:'30m'}).click();await form(page).getByRole('button',{name:'Save entry'}).click();await form(page).waitFor({state:'detached'});
  rows=await day(page);const grp=rows.filter(e=>e.groupId);assert.deepEqual(grp.map(e=>e.activityId),['write','admin'],'logged together');
  console.log('PASS "+ with…" still logs several activities together through the form; the form has no planned/unplanned toggle');

  // 4. Planned/unplanned: Writing (planned:false) keeps its field but shows no ⚡; Analytics has no Show: filter.
  assert.equal((await day(page))[0].planned,false,'the old field is kept');
  assert.equal(await page.locator('#entryrow-w').getByText('⚡').count(),0,'no ⚡ on the row');
  await page.getByRole('button',{name:'Analytics',exact:true}).click();await page.getByRole('button',{name:'Σ Total'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'⚡ Unplanned'}).count()+await page.getByText('Show:',{exact:true}).count(),0,'no Show: All / Planned / Unplanned');
  await page.getByRole('button',{name:'Today',exact:true}).first().click();await page.locator('#entryrow-k').waitFor();
  console.log('PASS planned/unplanned is gone from the row and from Analytics; old entries keep the field');

  // 5. Lock Writing from its row: pinned at 9 AM, 🔒 on the stub; Undo; lock again; unlock asks for "unlock".
  const lock=page.locator('#entryrow-w .pos-row-lock');
  assert.equal(await lock.getAttribute('aria-pressed'),'false');assert.equal(await lock.textContent(),'🔓');assert.equal(await lock.getAttribute('aria-label'),'Lock Writing at 9 AM');
  await page.evaluate(async()=>{const rows=stage2Test.repository.read('log:2026-11-18').map(e=>e.id==='w'?{...e,startTime:null}:e);stage2Test.app().set('log:2026-11-18',rows);await stage2Test.repository.flush();});
  await page.locator('#entryrow-w .pos-stub-pin .pos-pin').waitFor();
  await lock.click();await page.locator('#entryrow-w .pos-lock-mark').waitFor();
  let w=(await day(page))[0];assert.deepEqual([w.locked,w.startTime],[true,'06:30'],'locked and pinned at the start it showed');
  assert.equal(await page.locator('#entryrow-w .pos-stub .pos-pin').count(),0,'the 📌 switch makes way for 🔒');
  assert.equal(await page.locator('#entryrow-w .pos-stub .pos-lock-mark').textContent(),'\xA0🔒');
  const note=page.locator('#pos-split-note');assert.match(await note.textContent(),/^Locked Writing at 6:30 AM: nothing moves, changes or removes it until you unlock it\./);
  await note.getByRole('button',{name:'Undo'}).click();await page.locator('#entryrow-w .pos-stub-pin .pos-pin').waitFor();
  w=(await day(page))[0];assert.deepEqual([w.locked,w.startTime],[false,null],'Undo puts it back as it was');
  await lock.click();await page.locator('#entryrow-w .pos-lock-mark').waitFor();
  assert.deepEqual([await lock.getAttribute('aria-pressed'),await lock.textContent()],['true','🔒']);
  await lock.click();const ask=page.locator('[data-pos-row-pop=lock]');await ask.waitFor();
  const unlock=ask.getByRole('button',{name:'Unlock'});assert.equal(await unlock.isDisabled(),true,'not before "unlock" is typed');
  await ask.getByRole('textbox',{name:'Type unlock'}).fill('Unlock');assert.equal(await unlock.isDisabled(),false);
  await page.keyboard.press('Enter');await ask.waitFor({state:'detached'});
  w=(await day(page))[0];assert.deepEqual([w.locked,w.startTime],[false,'06:30'],'unlocked; it stays pinned');
  assert.match(await note.textContent(),/^Unlocked Writing\. It stays pinned at 6:30 AM; the 📌 unpins it\./);
  await page.locator('#entryrow-k .pos-row-lock').click();await ask.waitFor();await page.keyboard.press('Escape');await ask.waitFor({state:'detached'});
  await page.locator('#entryrow-k .pos-row-lock').click();await ask.waitFor();await page.mouse.click(5,5);await ask.waitFor({state:'detached'});
  assert.equal((await day(page)).find(e=>e.id==='k').locked,true,'Escape or a click elsewhere leaves it locked');
  assert.equal(await page.locator('[data-pos-entry-form]').count(),0,'the lock never opens the entry');
  console.log('PASS 🔓 locks the entry where it is (pinned, 🔒 on the stub), Undo restores it; 🔒 unlocks after "unlock" is typed and it stays pinned; Escape or a click elsewhere cancels');
  await ctx.close();

  // 6. A phone: the row's buttons, the lock among them, stay inside the card.
  ({ctx,page}=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true}));
  for(const id of ['w','k']){const fits=await page.locator('#entryrow-'+id).evaluate(r=>{const c=r.getBoundingClientRect(),b=r.querySelector('.pos-row-lock').getBoundingClientRect();return b.right<=c.right&&b.left>=c.left&&r.scrollWidth<=r.clientWidth+1;});assert.ok(fits,'buttons inside the card on a phone: '+id);}
  console.log('PASS on a phone the lock fits among the row\'s buttons');
  await ctx.close();
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
