// The time stub (v0.9.112), with made-up data and the clock on Wednesday 2026-11-18 10:10 New York, day start 06:30.
// Each day row shows its start, duration and end on a tinted strip at its left (the start's 📌 with it); the time
// beside the name, the start–end pill on the right and the thin bar on top are gone. A click on a value opens a small
// editor in place that saves through Update entry's path: start pins the entry and keeps its length; end keeps the
// start (a flowing entry keeps flowing) and an end before the start is the next day; duration keeps the start.
// Enter or a click elsewhere saves, Esc cancels, nothing changed saves nothing; a locked entry asks to be unlocked.
// The entry happening now fills its strip down to now, also after midnight before the day start (4:50 AM used to
// show nothing: "now" was compared in clock minutes with the day's minutes, which run past 1440). On the entry
// happening now, Start and End open on the time now, to the minute (v0.9.139): Enter or Save keeps it, a click
// elsewhere keeps it only if a time was typed; other entries open on their own times.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('gym','Gym','self',1),node('sleep','Sleep Night','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-11-18',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
const DAY=[E('w','write','09:00',60),E('r','read',null,30),E('k','gym','18:00',60,{locked:true}),E('s','sleep','22:30',480)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(time,width=1200)=>{const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date(time)});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:2026-11-18',day);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},[tax,DAY]);
   await page.locator('#entryrow-s .pos-stub').waitFor();return {ctx,page};};
  const clean=t=>t.replace(/[   ]/g,' ').replace(/\s+/g,' ').trim();
  const stub=(page,id)=>page.locator('#entryrow-'+id+' .pos-stub').evaluate(s=>['start','duration','end'].map(p=>s.querySelector('.pos-stub-'+p).textContent)).then(a=>a.map(clean));
  const saved=(page,id)=>page.evaluate(id=>{const e=stage2Test.repository.read('log:2026-11-18').find(x=>x.id===id);return [e.startTime,e.durationMin];},id);
  const editor=page=>page.locator('[data-pos-stub-editor]');

  // 1. What a row shows.
  let {ctx,page}=await open('2026-11-18T10:10:00-05:00');
  assert.deepEqual(await stub(page,'w'),['9 AM','1h','10 AM']);assert.deepEqual(await stub(page,'r'),['10 AM','30m','10:30 AM']);
  assert.deepEqual(await stub(page,'s'),['10:30 PM','8h','6:30 AM+1'],'an end past midnight says +1');
  assert.equal(await page.locator('#entryrow-w .pos-stub .pos-pin').getAttribute('aria-pressed'),'true','the 📌 sits with the start');
  assert.equal(await page.locator('#entryrow-r .pos-stub .pos-pin').getAttribute('aria-pressed'),'false');
  const rest=clean(await page.locator('#entryrow-w .pos-entry-row>div:not(.pos-stub)').first().textContent());
  assert.ok(!/AM|PM/.test(rest)&&/Writing/.test(rest),'no time beside the name: '+rest);
  assert.equal(await page.locator('#entryrow-w').evaluate(r=>[...r.querySelectorAll('span')].some(s=>/–/.test(s.textContent))),false,'no start–end pill');
  assert.equal(await page.locator('#entryrow-w .pos-stub-fill').count(),0,'nothing is happening at 10:10');
  const box=await page.locator('#entryrow-w .pos-stub').boundingBox(),card=await page.locator('#entryrow-w').boundingBox();
  assert.ok(box.x-card.x<=4&&Math.abs(box.height-(card.height-2))<=1,'a full-height strip at the left edge: '+JSON.stringify([box,card]));
  console.log('PASS a row shows start (with its 📌), duration and end on a strip at its left; no time beside the name, no pill, +1 past midnight');

  // 2. Start: pinned at the new time, same length; the entry after it follows. Enter saves; the entry's editor stays shut.
  await page.locator('#entryrow-w .pos-stub-start').click();await editor(page).waitFor();
  assert.equal(await page.locator('[data-pos-entry-form]').count(),0,'the entry editor does not open');
  await editor(page).locator('input[type=time]').fill('09:30');
  assert.equal(clean(await editor(page).locator('.pos-stub-preview').textContent()),'9:30 AM – 10:30 AM · 1h','the editor shows where it lands');
  await page.keyboard.press('Enter');await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'w'),['09:30',60]);assert.deepEqual(await stub(page,'w'),['9:30 AM','1h','10:30 AM']);assert.deepEqual(await stub(page,'r'),['10:30 AM','30m','11 AM']);
  console.log('PASS start: pinned at 9:30 and keeps its hour, so it ends at 10:30; Reading follows it; Enter saves');

  // 3. End of a flowing entry: the length changes, it keeps following; a click elsewhere saves.
  await page.locator('#entryrow-r .pos-stub-end').click();await editor(page).locator('input[type=time]').fill('11:15');
  assert.match(clean(await editor(page).locator('.pos-stub-why').textContent()),/Keeps its start/);
  await page.mouse.click(5,5);await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'r'),[null,45],'still unpinned, now 45 minutes');assert.deepEqual(await stub(page,'r'),['10:30 AM','45m','11:15 AM']);
  console.log('PASS end: Reading ends at 11:15 and still follows the entry above (45m); a click elsewhere saves');

  // 4. Duration from a chip: the start stays, the end moves.
  await page.locator('#entryrow-w .pos-stub-duration').click();await editor(page).getByRole('button',{name:'2h',exact:true}).click();await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'w'),['09:30',120]);assert.deepEqual(await stub(page,'w'),['9:30 AM','2h','11:30 AM']);assert.deepEqual(await stub(page,'r'),['11:30 AM','45m','12:15 PM']);
  // Typed, in hours.
  await page.locator('#entryrow-w .pos-stub-duration').click();const f=editor(page);await f.locator('select').selectOption('hr');await f.locator('input[type=number]').fill('1.5');await f.getByRole('button',{name:'Save'}).click();await f.waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'w'),['09:30',90]);
  console.log('PASS duration: a chip (2h) or a typed 1.5 hr keeps the 9:30 start and moves the end');

  // 5. Esc and Cancel change nothing; opening and leaving without a change saves nothing (a flowing start stays unpinned).
  const before=await page.evaluate(()=>JSON.stringify(stage2Test.repository.read('log:2026-11-18')));
  await page.locator('#entryrow-w .pos-stub-start').click();await editor(page).locator('input[type=time]').fill('06:00');await page.keyboard.press('Escape');await editor(page).waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>document.activeElement?.className),'pos-stub-start','focus goes back to the value');
  await page.locator('#entryrow-w .pos-stub-end').click();await editor(page).locator('input[type=time]').fill('13:00');await editor(page).getByRole('button',{name:'Cancel'}).click();
  await page.locator('#entryrow-r .pos-stub-start').click();await editor(page).waitFor();await page.mouse.click(5,5);await editor(page).waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>JSON.stringify(stage2Test.repository.read('log:2026-11-18'))),before,'nothing changed');
  console.log('PASS Esc and Cancel change nothing (focus returns to the value); leaving an editor untouched saves nothing, so a flowing start stays unpinned');

  // 6. An end before the start is the next day.
  await page.locator('#entryrow-s .pos-stub-end').click();await editor(page).locator('input[type=time]').fill('07:00');
  assert.equal(clean(await editor(page).locator('.pos-stub-preview').textContent()),'10:30 PM – 7 AM (next day) · 8h 30m');
  await page.keyboard.press('Enter');await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'s'),['22:30',510]);assert.deepEqual(await stub(page,'s'),['10:30 PM','8h 30m','7 AM+1']);
  console.log('PASS end: 7 AM after a 10:30 PM start is the next morning (8h 30m)');

  // 7. A locked entry: plain values; a click asks to unlock, as anywhere on it.
  assert.equal(await page.locator('#entryrow-k .pos-stub button').count(),0,'no editable values on a locked entry');
  await page.locator('#entryrow-k .pos-stub-start').click();
  await page.getByText('This entry is locked. Type “unlock” to unlock it.',{exact:false}).waitFor();assert.equal(await editor(page).count(),0);
  console.log('PASS a locked entry shows its times as text; a click on them asks to type "unlock", like a click on the entry');

  // 8. The same path as Update entry: with the ⏳▶ switch on, changing the length of the entry happening now moves the clock.
  await page.evaluate(()=>stage2Test.app().set('timer-auto',true));await page.waitForTimeout(100);
  await page.locator('#entryrow-w .pos-stub-duration').click();await editor(page).getByRole('button',{name:'3h',exact:true}).click();await page.waitForTimeout(400);
  const live=await page.evaluate(()=>stage2Test.repository.read('timer-live'));
  assert.ok(live&&live.running&&live.entryId==='w','the clock runs for it');
  assert.equal(new Date(live.endTs).toLocaleTimeString('en-US',{hour12:false,timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}),'12:30','to its new end (9:30 + 3h)');
  // The entry happening now fills its strip down to now: 40 of 180 minutes.
  const fill=page.locator('#entryrow-w .pos-stub-fill');await fill.waitFor();
  assert.equal(await fill.evaluate(x=>x.style.height),'22.2%');
  assert.equal(await page.locator('#entryrow-w').evaluate(r=>[...r.children].some(c=>c.style.height==='3px')),false,'no thin bar on top');
  console.log('PASS with the auto-start clock on, a new length for the entry happening now moves the clock to 12:30, as Update entry does; its strip is filled 22%');
  await ctx.close();

  // 9. After midnight, before the day start: the night's entry is happening now.
  ({ctx,page}=await open('2026-11-19T04:50:00-05:00'));
  assert.equal(await page.locator('#entryrow-s').getByText('NOW').count(),1,'Sleep is happening now at 4:50 AM');
  assert.equal(await page.locator('#entryrow-s .pos-stub-fill').evaluate(x=>x.style.height),'79.2%','6h 20m of 8h');
  await ctx.close();
  console.log('PASS at 4:50 AM (before the 6:30 day start) Sleep 10:30 PM – 6:30 AM shows NOW and its strip is 79% full');

  // 11. Start and End of the entry happening now open on now (v0.9.139). At 10:17 Reading (10–10:30, follows) is happening.
  ({ctx,page}=await open('2026-11-18T10:17:00-05:00'));
  const field=()=>editor(page).locator('input[type=time]');
  await page.locator('#entryrow-r .pos-stub-end').click();await editor(page).waitFor();
  assert.equal(await field().inputValue(),'10:17','End opens on now');
  assert.equal(clean(await editor(page).locator('.pos-stub-preview').textContent()),'10 AM – 10:17 AM · 17m','and shows where that lands');
  assert.equal(clean(await editor(page).locator('.pos-stub-now').textContent()),'Filled in with the time now (its end is 10:30 AM).');
  await page.mouse.click(5,5);await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'r'),[null,30],'opened and left untouched: nothing saved');
  await page.locator('#entryrow-r .pos-stub-end').click();await editor(page).waitFor();await page.locator('#entryrow-r .pos-stub-end').click();await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'r'),[null,30],'a second click on the value closes it, nothing saved');
  await page.locator('#entryrow-r .pos-stub-end').click();await editor(page).waitFor();await page.keyboard.press('Enter');await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'r'),[null,17],'Enter: ends now, still follows');assert.deepEqual(await stub(page,'r'),['10 AM','17m','10:17 AM']);
  await page.evaluate(async d=>{stage2Test.app().set('log:2026-11-18',d);await stage2Test.repository.flush();},DAY);await page.waitForFunction(()=>/10:30/.test(document.querySelector('#entryrow-r .pos-stub-end')?.textContent||''));
  await page.locator('#entryrow-r .pos-stub-end').click();await field().fill('10:25');assert.equal(await editor(page).locator('.pos-stub-now').count(),0,'the note goes once a time is typed');
  await page.mouse.click(5,5);await editor(page).waitFor({state:'detached'});assert.deepEqual(await saved(page,'r'),[null,25],'a typed time: a click elsewhere saves it, as before');
  await page.locator('#entryrow-r .pos-stub-start').click();await editor(page).waitFor();
  assert.equal(await field().inputValue(),'10:17','Start opens on now');
  assert.equal(clean(await editor(page).locator('.pos-stub-now').textContent()),'Filled in with the time now (its start is 10 AM).');
  assert.equal(clean(await editor(page).locator('.pos-stub-preview').textContent()),'10:17 AM – 10:42 AM · 25m','keeps its length');
  await editor(page).getByRole('button',{name:'Save'}).click();await editor(page).waitFor({state:'detached'});
  assert.deepEqual(await saved(page,'r'),['10:17',25],'Save: pinned at now');
  // Not happening now: their own times. Writing is over, Sleep is to come, and a day other than today.
  await page.locator('#entryrow-w .pos-stub-end').click();assert.equal(await field().inputValue(),'10:00','an entry that is over');await page.keyboard.press('Escape');
  await page.locator('#entryrow-s .pos-stub-start').click();assert.equal(await field().inputValue(),'22:30','an entry to come: its start');await page.keyboard.press('Escape');
  await page.locator('#entryrow-s .pos-stub-end').click();assert.equal(await field().inputValue(),'06:30','and its end');assert.equal(await editor(page).locator('.pos-stub-now').count(),0);await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>[Stage2TimeStub.nowMin('2026-11-18'),Stage2TimeStub.nowMin('2026-11-17'),Stage2TimeStub.nowMin('2026-11-18',new Date('2026-11-19T04:50:00-05:00'))].join()),
   '617,,1730','now as a minute of today only; after midnight, past 1440');
  await ctx.close();
  console.log('PASS the entry happening now: End and Start open on 10:17; untouched, a click elsewhere or on the value again saves nothing; Enter ends it now (17m), Save pins it at now (keeps 25m); a typed time saves on a click elsewhere; entries over or to come open on their own times');

  // 10. Phone: the strip stays full height while the buttons go under the text.
  ({ctx,page}=await open('2026-11-18T10:10:00-05:00',390));
  const p=await page.locator('#entryrow-w .pos-stub').boundingBox(),c=await page.locator('#entryrow-w').boundingBox(),t=await page.locator('#entryrow-w .pos-entry-row>div:not(.pos-stub)').first().boundingBox();
  assert.ok(Math.abs(p.height-(c.height-2))<=1&&t.x>=p.x+p.width,'full height, text beside it');
  await page.locator('#entryrow-w .pos-stub-start').click();const pop=await editor(page).boundingBox();assert.ok(pop.x>=0&&pop.x+pop.width<=390,'the editor fits the screen');
  await ctx.close();
  console.log('PASS phone: the strip is full height beside the text and its editor fits the screen');
  assert.deepEqual(errors,[],'no page errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
