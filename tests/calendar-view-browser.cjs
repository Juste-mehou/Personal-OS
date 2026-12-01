// The Daily schedule's Calendar tab, Month and Week (v0.9.107), in the built app with made-up days, the clock
// on Tuesday 2026-12-01 09:20 New York, the day starting at 06:00:
//  - the tab opens on Month (a workspace that never chose Fullness or Buckets); every entry is listed in its
//    day in time order, as many as the cell holds, the rest behind "+N", which unfolds the day over the cells
//    below and folds back on Escape;
//  - happened, planned and Spirit's proposals look different (solid, light, hatched); a calendar event shows
//    its own title without its [Calendar · …] tag;
//  - a click on an entry opens its day in Today;
//  - Week places entries on a time axis and draws the current time; the choice is remembered;
//  - Fullness and Buckets still show the old month, whose Month button comes back;
//  - on a phone entries are colour bars and a tapped day unfolds across the grid.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,color,...children)=>({id,label,color,bucket:'work',archived:false,children});
const taxonomy=[node('work','Work','#378add',node('meet','Meetings','#378add'),node('writing','Writing','#7f56d9')),node('self','Self','#1d9e75',node('gym','Gym','#1d9e75'),node('meal','Meals','#d9822b'),node('read','Reading','#c04878'),node('sleep','Sleep','#888780'))];
const E=(id,a,t,d,x={})=>({id,activityId:a,startTime:t,durationMin:d,requestedDurationMin:d,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-20T12:00:00.000Z',...x});
const routine=(k,x={})=>[E(k+'-b','meal','07:00',30,x),E(k+'-w','writing','07:30',60,x),E(k+'-l','meal','12:30',45,x),E(k+'-r','read','21:00',45,x),E(k+'-s','sleep','23:00',420,{...x,locked:true})];
const days={
 '2026-11-30':routine('n30',{pending:false}),
 '2026-12-01':[E('d1-b','meal','07:00',30,{pending:false}),E('d1-m','meet','08:15',60,{locked:true,calendarKey:'mega',note:'[Calendar · Work] Mega-team huddle'}),E('d1-l','meal','12:30',45)],
 '2026-12-08':[...routine('d8'),E('d8-m','meet','10:00',60,{locked:true,calendarKey:'x',note:'[Calendar · Work] Design review'})].sort((a,b)=>a.startTime.localeCompare(b.startTime)),
 '2026-12-09':[E('d9-w','writing','09:00',90)]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(width,height)=>{const ctx=await browser.newContext({viewport:{width,height},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install({time:new Date('2026-12-01T09:20:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
   await page.evaluate(async([taxonomy,days])=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
    for(const [d,r] of Object.entries(days))app.set('log:'+d,r);app.set('log-index',Object.keys(days).sort());await repo.flush();},[taxonomy,days]);
   await page.reload();await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
   return {ctx,page};};
  const {ctx,page}=await open(1280,1000);
  const S=(f,a)=>page.evaluate(f,a);
  assert.equal(await S(()=>stage2Test.repository.read('cal-color-mode')),'events','a new workspace starts on Month');
  /* A workspace made before v0.9.107 holds 'places', which no button sets: it never chose, so it gets Month too. */
  await S(async()=>{stage2Test.app().set('cal-color-mode','places');await stage2Test.repository.flush();});
  await page.locator('button',{hasText:/^Calendar$/}).first().click();
  const cal=page.locator('.pc-cal');await cal.waitFor();
  assert.equal(await cal.locator('.pc-title-main').textContent(),'December 2026');
  assert.equal(await cal.getByRole('button',{name:'Month',exact:true}).getAttribute('aria-pressed'),'true','opens on Month');
  assert.deepEqual(await cal.locator('.pc-dow>div').allTextContents(),['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],'Monday first');
  const cell=(d,month='December')=>cal.locator('.pc-cell').filter({has:page.getByRole('button',{name:new RegExp('^Open \\w+, '+month+' '+d+'$')})});
  assert.equal(await cell(1).locator('.pc-daynum').evaluate(b=>getComputedStyle(b).backgroundColor!=='rgba(0, 0, 0, 0)'),true,'today is marked');
  console.log('PASS the Calendar tab opens on Month, Monday first, today marked');

  // 1. Every entry, in time order, as many as the cell holds; the rest behind +N.
  const chips=async c=>c.locator('.pc-cell-body>.pc-chip').evaluateAll(l=>l.map(x=>[x.querySelector('.pc-time').textContent,x.querySelector('.pc-title').textContent,x.className.match(/pc-(done|planned|proposed)/)[1]]));
  const d8=await chips(cell(8)),more=cell(8).locator('.pc-more');
  assert.ok(d8.length>=2,'several entries fit: '+d8.length);
  assert.deepEqual(d8.map(c=>c[0]),['7:00','7:30','10:00','12:30','21:00','23:00'].slice(0,d8.length),'in time order');
  assert.equal(await more.textContent(),'+'+(6-d8.length),'the rest behind +N');
  assert.deepEqual(await chips(cell(9)),[['9:00','Writing','planned']],'a day with room has no +N');assert.equal(await cell(9).locator('.pc-more').count(),0);
  console.log('PASS each day lists its entries in time order, as many as fit, the rest behind +N ('+d8.length+' shown on Dec 8)');

  // 2. +N unfolds the whole day over the cells below; Escape folds it.
  await more.click();const panel=cal.locator('.pc-unfold');await panel.waitFor();
  assert.deepEqual(await panel.locator('.pc-chip').evaluateAll(l=>l.map(x=>x.querySelector('.pc-time').textContent+' '+x.querySelector('.pc-title').textContent)),
   ['7:00 Meals','7:30 Writing','10:00 Design review','12:30 Meals','21:00 Reading','23:00 Sleep'],'every entry; the event by its own title');
  const [pb,cb]=await Promise.all([panel.boundingBox(),cell(15).boundingBox()]);assert.ok(pb.y+pb.height>cb.y,'it lies over the cells below');
  await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
  console.log('PASS +N unfolds the whole day over the cells below; Escape folds it');

  // 3. Happened, planned, proposed.
  assert.deepEqual((await chips(cell(30,'November'))).slice(0,1).map(c=>c[2]),['done'],'a day that happened');
  assert.deepEqual((await chips(cell(1))).map(c=>[c[1],c[2]]),[['Meals','done'],['Mega-team huddle','planned'],['Meals','planned']]);
  await S(()=>PersonalOSSpirit.saveRule({text:'Gym at 17:00 on Thursdays',activityId:'gym',days:[4],start:'17:00',minutes:60,createdAt:'2026-11-01T12:00:00.000Z'}));
  await page.waitForFunction(()=>[...document.querySelectorAll('.pc-chip.pc-proposed .pc-title')].some(t=>t.textContent==='Gym'));
  const hatched=cal.locator('.pc-chip.pc-proposed').first();
  assert.match(await hatched.getAttribute('title'),/^17:00–18:00 · Gym · your rule, not added yet$/);
  assert.match(await hatched.evaluate(x=>getComputedStyle(x).backgroundImage),/repeating-linear-gradient/,'hatched');
  assert.ok(await cell(3).getByRole('button',{name:/^Spirit: \d+ to see on this day$/}).count(),'Spirit\'s mark on a day with something to see');
  console.log('PASS happened is solid, planned is light, what Spirit proposes is hatched; Spirit\'s mark shows on the day');

  // 4. A click on an entry opens its day in Today.
  await cell(8).locator('.pc-chip').first().click();
  await page.locator('#entryrow-d8-b').waitFor();assert.equal(await page.locator('.pc-cal').count(),0,'Today is showing');
  console.log('PASS a click on an entry opens its day in Today');

  // 5. Week: entries on a time axis, the current time drawn; the choice is remembered.
  await page.locator('button',{hasText:/^Calendar$/}).first().click();await cal.waitFor();
  await cal.getByRole('button',{name:'Week',exact:true}).click();await cal.locator('.pc-week-body').waitFor();
  assert.equal(await S(()=>stage2Test.repository.read('cal-color-mode')),'week','remembered (synced with the workspace)');
  assert.equal(await cal.locator('.pc-title-main').textContent(),'Dec 7 – 13, 2026','the week of the day just opened');
  await cal.getByRole('button',{name:'Today',exact:true}).click();assert.equal(await cal.locator('.pc-title-main').textContent(),'Nov 30 – Dec 6, 2026');
  assert.equal(await cal.locator('.pc-col').count(),7);
  const block=cal.locator('.pc-block',{hasText:'Mega-team huddle'});
  const near=(a,b,why)=>assert.ok(Math.abs(parseFloat(a)-b)<0.01,why+': '+a+' vs '+b);
  const [top,height]=await block.evaluate(b=>[b.style.top,b.style.height]);near(top,135*44/60,'8:15 is 135 minutes after 6:00');near(height,60*44/60-2,'for an hour');
  assert.equal(await cal.locator('.pc-col.pc-is-today .pc-now').count(),1,'the current time on today');
  near(await cal.locator('.pc-col.pc-is-today .pc-now').evaluate(n=>n.style.top),(9*60+20-360)*44/60,'the line at 9:20');
  assert.ok(await cal.locator('.pc-week-scroll').evaluate(s=>s.scrollTop>0),'opens scrolled to the morning');
  await cal.getByRole('button',{name:'Next week'}).click();assert.equal(await cal.locator('.pc-title-main').textContent(),'Dec 7 – 13, 2026');
  assert.ok(await cal.locator('.pc-block',{hasText:'Design review'}).count());
  console.log('PASS Week places entries on a time axis from the day start and draws the current time; the choice is remembered');

  // 6. Fullness and Buckets still show the old month; its Month button comes back.
  await cal.getByRole('button',{name:'Fullness',exact:true}).click();await page.getByRole('button',{name:'✈ Mark travel'}).waitFor();
  assert.equal(await page.locator('.pc-cal').count(),0);
  await page.getByRole('button',{name:'Month',exact:true}).first().click();await cal.waitFor();
  assert.equal(await S(()=>stage2Test.repository.read('cal-color-mode')),'events');
  console.log('PASS Fullness and Buckets still show the old month, and its Month button comes back');
  await ctx.close();

  // 7. Phone: entries are colour bars; a tapped day unfolds across the whole grid.
  const phone=await open(390,844),p=phone.page;
  await p.locator('button',{hasText:/^Calendar$/}).first().click();const pc=p.locator('.pc-cal');await pc.waitFor();
  assert.ok(await pc.evaluate(c=>c.classList.contains('pc-narrow')));
  const bar=pc.locator('.pc-cell-body>.pc-chip').first();assert.equal(await bar.evaluate(b=>b.getBoundingClientRect().height),6);
  assert.equal(await bar.locator('.pc-title').isVisible(),false,'no text in a bar');
  await pc.locator('.pc-cell').filter({has:p.getByRole('button',{name:'Open Tuesday, December 8'})}).locator('.pc-cell-body').click();
  const up=pc.locator('.pc-unfold');await up.waitFor();const [ub,gb]=await Promise.all([up.boundingBox(),pc.locator('.pc-grid').boundingBox()]);
  assert.ok(Math.abs(ub.x-gb.x)<3&&Math.abs(ub.width-gb.width)<6,'across the grid: '+JSON.stringify([ub.x,ub.width,gb.x,gb.width]));
  assert.equal(await up.locator('.pc-chip').count(),6);
  console.log('PASS on a phone entries are colour bars and a tapped day unfolds across the grid');
  await phone.ctx.close();

  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS the Calendar tab shows every entry by month and week');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
