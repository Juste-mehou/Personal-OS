// Adding from the Calendar tab (v0.9.108), in the built app, the clock on Tuesday 2026-12-01 11:20 New York,
// the day starting at 06:00:
//  - Month: + on a day (or a double click) opens a small form: activity (search), start, end, note. Its
//    default is the next quarter hour today, 9:00 another day, an hour long; moving the start keeps the length;
//  - Add writes your own entry (no Spirit mark), planned, or happened when its whole time has passed;
//  - a time that is taken says what is there and offers Replace it, Move it after or Add then;
//  - no activity, or an end before the start, is said; Escape closes without writing;
//  - Week: a click adds an hour from that quarter hour, a drag chooses the length;
//  - on a phone, a tapped day unfolds with + Add.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,color,...children)=>({id,label,color,bucket:'work',archived:false,children});
const taxonomy=[node('work','Work','#378add',node('meet','Meetings','#378add'),node('writing','Writing','#7f56d9')),node('self','Self','#1d9e75',node('gym','Gym','#1d9e75'),node('meal','Meals','#d9822b'),node('read','Reading','#c04878'))];
const E=(id,a,t,d,x={})=>({id,activityId:a,startTime:t,durationMin:d,requestedDurationMin:d,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-20T12:00:00.000Z',...x});
const days={'2026-12-08':[E('d8-b','meal','07:00',30),E('d8-w','writing','07:30',60),E('d8-l','meal','12:30',45)]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(width,height)=>{const ctx=await browser.newContext({viewport:{width,height},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install({time:new Date('2026-12-01T11:20:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
   await page.evaluate(async([taxonomy,days])=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
    for(const [d,r] of Object.entries(days))app.set('log:'+d,r);app.set('log-index',Object.keys(days).sort());await repo.flush();},[taxonomy,days]);
   await page.reload();await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
   await page.locator('button',{hasText:/^Calendar$/}).first().click();await page.locator('.pc-cal').waitFor();return {ctx,page};};
  const {ctx,page}=await open(1280,1000),cal=page.locator('.pc-cal'),form=cal.locator('.pc-add-pop');
  const day=d=>page.evaluate(d=>stage2Test.repository.read('log:'+d)||[],d);
  const cell=(d,month='December')=>cal.locator('.pc-cell').filter({has:page.getByRole('button',{name:new RegExp('^Open \\w+, '+month+' '+d+'$')})});
  const plus=async(d,month)=>{await cell(d,month).hover();await cell(d,month).getByRole('button',{name:/^Add an entry on /}).click();await form.waitFor();};
  const pick=async q=>{await form.getByRole('combobox',{name:'Activity'}).fill(q);await page.keyboard.press('Enter');};
  const times=async()=>[await form.getByLabel('Start').inputValue(),await form.getByLabel('End').inputValue()];

  // 1. Defaults: today the next quarter hour, another day 9:00; an hour. The search takes the keyboard.
  await plus(1);assert.deepEqual(await times(),['11:30','12:30'],'today: the next quarter hour');
  assert.equal(await page.evaluate(()=>document.activeElement?.matches('input[data-pos-activity-search]')),true,'typing goes to the activity search');
  await page.keyboard.press('Escape');await form.waitFor({state:'detached'});
  await plus(9);assert.deepEqual(await times(),['09:00','10:00'],'another day: 9:00');
  console.log('PASS + on a day opens the form: the next quarter hour today, 9:00 another day, an hour long; the search takes the keyboard');

  // 2. Said, not written: no activity; an end before the start; Escape.
  await form.getByRole('button',{name:'Add',exact:true}).click();assert.equal(await form.locator('.pc-add-problem').textContent(),'Choose an activity.');
  await pick('gym');await form.getByLabel('End').fill('08:00');assert.equal(await form.locator('.pc-add-dur').textContent(),'');
  await form.getByRole('button',{name:'Add',exact:true}).click();assert.equal(await form.locator('.pc-add-problem').textContent(),'The end must be after the start.');
  await page.keyboard.press('Escape');await form.waitFor({state:'detached'});assert.deepEqual(await day('2026-12-09'),[],'nothing written');
  console.log('PASS no activity or an end before the start is said; Escape closes without writing');

  // 3. Add: your own entry, planned; moving the start keeps the length; it shows in the day at once.
  await plus(9);await pick('gym');await form.getByLabel('Start').fill('18:00');assert.deepEqual(await times(),['18:00','19:00'],'the length is kept');
  await form.getByLabel('Note').fill('Legs');await form.getByRole('button',{name:'Add',exact:true}).click();await form.waitFor({state:'detached'});
  const [gym]=await day('2026-12-09');
  assert.deepEqual([gym.activityId,gym.startTime,gym.durationMin,gym.pending,gym.note,gym.locked,gym.spiritAdded],['gym','18:00',60,true,'Legs',false,undefined]);
  assert.deepEqual(await cell(9).locator('.pc-chip').allTextContents(),['18:00Gym']);
  console.log('PASS Add writes your own planned entry at its time (no Spirit mark) and the day shows it at once');

  // 4. Its whole time has passed: it happened. A double click on a day opens the form too.
  await cell(30,'November').locator('.pc-cell-body').dblclick();await form.waitFor();await pick('reading');
  await form.getByRole('button',{name:'Add',exact:true}).click();await form.waitFor({state:'detached'});
  assert.deepEqual((await day('2026-11-30')).map(e=>[e.activityId,e.startTime,e.pending]),[['read','09:00',false]]);
  console.log('PASS a double click opens the form; an entry whose time has passed is written as happened');

  // 5. A time that is taken: said, with Replace it, Move it after, Add then.
  await plus(8);await pick('reading');await form.getByLabel('Start').fill('07:00');await form.getByRole('button',{name:'Add',exact:true}).click();
  assert.match(await form.locator('.pc-add-problem').textContent(),/^At 7\sAM it overlaps Meals \(7\sAM–7:30\sAM\), Writing \(7:30\sAM–8:30\sAM\)\./);
  assert.deepEqual(await form.locator('.pc-add-choice').allTextContents(),['Replace it','Move it after','Add then']);
  await form.getByRole('button',{name:'Move it after'}).click();await form.waitFor({state:'detached'});
  assert.deepEqual((await day('2026-12-08')).map(e=>e.startTime+' '+e.activityId),['07:00 read','08:00 meal','08:30 writing','12:30 meal']);
  console.log('PASS a taken time says what is there and offers Replace it, Move it after, Add then');

  // 6. Week: a drag chooses the length; a click gives an hour from that quarter hour.
  await cal.getByRole('button',{name:'Week',exact:true}).click();const scroll=cal.locator('.pc-week-scroll');await scroll.waitFor();
  await scroll.evaluate(s=>s.scrollTop=(14*60-360)*44/60);const col=cal.locator('.pc-col').nth(3),bb=await col.boundingBox(),y=m=>bb.y+(m-360)*44/60+3;
  await page.mouse.move(bb.x+30,y(15*60));await page.mouse.down();await page.mouse.move(bb.x+30,y(15*60+40),{steps:4});await page.mouse.move(bb.x+30,y(16*60+20),{steps:4});
  assert.equal(await col.locator('.pc-ghost').count(),1,'the span is drawn while dragging');await page.mouse.up();
  await form.waitFor();assert.deepEqual(await times(),['15:00','16:30']);assert.equal(await form.locator('.pc-add-dur').textContent(),'1h30');
  await pick('writing');await form.getByRole('button',{name:'Add',exact:true}).click();await form.waitFor({state:'detached'});
  assert.deepEqual((await day('2026-12-03')).map(e=>[e.activityId,e.startTime,e.durationMin]),[['writing','15:00',90]]);
  assert.equal(await col.locator('.pc-block',{hasText:'Writing'}).count(),1,'drawn in the week');
  const bb2=await col.boundingBox();/* the form scrolled the week to stay in view */
  await page.mouse.click(bb2.x+30,bb2.y+(17*60+40-360)*44/60+3);await form.waitFor();assert.deepEqual(await times(),['17:30','18:30'],'a click: an hour from the quarter hour');
  await page.keyboard.press('Escape');
  console.log('PASS Week: a drag chooses the length, a click gives an hour from that quarter hour; the entry is drawn');
  await ctx.close();

  // 7. Phone: a tapped day unfolds with + Add, and the form takes the grid's width.
  const phone=await open(390,844),p=phone.page,pc=p.locator('.pc-cal'),pf=pc.locator('.pc-add-pop');
  await pc.locator('.pc-cell').filter({has:p.getByRole('button',{name:'Open Thursday, December 10'})}).locator('.pc-cell-body').click();
  await pc.locator('.pc-unfold').getByText('Nothing on this day yet.').waitFor();
  await pc.locator('.pc-unfold').getByRole('button',{name:'+ Add'}).click();await pf.waitFor();
  const [fb,gb]=await Promise.all([pf.boundingBox(),pc.locator('.pc-grid').boundingBox()]);assert.ok(Math.abs(fb.width-gb.width)<10,'across the grid');
  await pf.getByRole('combobox',{name:'Activity'}).fill('meals');await p.keyboard.press('Enter');await pf.getByRole('button',{name:'Add',exact:true}).click();await pf.waitFor({state:'detached'});
  assert.deepEqual((await p.evaluate(()=>stage2Test.repository.read('log:2026-12-10'))).map(e=>[e.activityId,e.startTime]),[['meal','09:00']]);
  console.log('PASS on a phone a tapped day unfolds with + Add, and the form takes the grid\'s width');
  await phone.ctx.close();

  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS adding from the Calendar tab: + or a double click on a day, a click or drag on the week');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
