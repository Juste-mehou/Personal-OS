// Landing on an entry from the Calendar tab (v0.9.109), in the built app, the clock on Wednesday 2026-12-02
// 05:40 New York, the day starting at 06:00 (so the logical day is still Dec 1):
//  - a click on an entry in Month (or in an unfolded day, or in Week) opens its day in Today and lands on it:
//    its row is scrolled into the middle of the screen, highlighted and focused, even far down a long day;
//  - a click on a day's number opens the day without landing anywhere;
//  - a click on a proposal opens the day with Spirit's strip open, where proposals are.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,color,...children)=>({id,label,color,bucket:'work',archived:false,children});
const taxonomy=[node('work','Work','#378add',node('meet','Meetings','#378add'),node('writing','Writing','#7f56d9')),node('self','Self','#1d9e75',node('gym','Gym','#1d9e75'),node('meal','Meals','#d9822b'),node('read','Reading','#c04878'))];
const E=(id,a,t,d,x={})=>({id,activityId:a,startTime:t,durationMin:d,requestedDurationMin:d,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-20T12:00:00.000Z',...x});
/* A long day: an entry every hour from 6:00 to 23:00. */
const long=k=>Array.from({length:18},(_,i)=>{const h=6+i;return E(`${k}-${h}`,['writing','meal','read','meet','gym'][i%5],String(h).padStart(2,'0')+':00',60,h===21?{note:'Evening chapter'}:{});});
const days={'2026-12-08':long('d8'),'2026-12-10':long('d10')};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-02T05:40:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
  await page.evaluate(async([taxonomy,days])=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
   for(const [d,r] of Object.entries(days))app.set('log:'+d,r);app.set('log-index',Object.keys(days).sort());await repo.flush();},[taxonomy,days]);
  await page.reload();await page.waitForFunction(()=>window.stage2Test?.app&&window.PersonalOSSpirit?.memory);
  const calendar=async()=>{await page.locator('button',{hasText:/^Calendar$/}).first().click();await page.locator('.pc-cal').waitFor();};
  const cal=page.locator('.pc-cal'),cell=d=>cal.locator('.pc-cell').filter({has:page.getByRole('button',{name:new RegExp('^Open \\w+, December '+d+'$')})});
  /* Landed: the row is in the middle of the screen, highlighted and focused. */
  const landed=async id=>{const row=page.locator('#entryrow-'+id);await row.waitFor();await page.waitForFunction(id=>document.getElementById('entryrow-'+id)?.classList.contains('pc-landed'),id);
   await page.waitForTimeout(700);const [box,vh,focused]=await Promise.all([row.boundingBox(),page.evaluate(()=>innerHeight),page.evaluate(id=>document.activeElement?.id==='entryrow-'+id,id)]);
   const mid=box.y+box.height/2;assert.ok(mid>vh*.2&&mid<vh*.8,`in the middle of the screen: ${Math.round(mid)} of ${vh}`);assert.equal(focused,true,'focused');return box;};
  await calendar();
  assert.equal(await cal.locator('.pc-cell.pc-is-today .pc-daynum').textContent(),'Dec 1','before 6:00, today is still Dec 1');

  // 1. Month: an entry far down a long day, from its unfolded day.
  await cell(8).locator('.pc-more').click();await cal.locator('.pc-unfold').getByRole('button',{name:/^Writing, 21:00–22:00/}).click();
  await landed('d8-21');assert.equal(await page.locator('.pc-cal').count(),0,'Today shows');
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.pc-landed')].length),1,'only that row');
  await page.waitForTimeout(2200);assert.equal(await page.locator('#entryrow-d8-21').evaluate(r=>r.classList.contains('pc-landed')),false,'the highlight passes');
  console.log('PASS a click on an entry in Month opens its day and lands on it: middle of the screen, highlighted, focused');

  // 2. Month: a chip shown in the cell.
  await calendar();await cell(10).locator('.pc-cell-body>.pc-chip').first().click();await landed('d10-6');
  console.log('PASS a chip in a day cell lands on its entry too');

  // 3. Week: a block late in the evening.
  await calendar();await cal.getByRole('button',{name:'Week',exact:true}).click();assert.equal(await cal.locator('.pc-title-main').textContent(),'Dec 7 – 13, 2026','the week of the day just visited');
  await cal.locator('.pc-block',{hasText:'Meetings'}).filter({hasText:'19:00'}).nth(1).click();await landed('d10-19');
  console.log('PASS a click on a block in Week lands on its entry');

  // 4. A day's number opens the day without landing.
  await calendar();await cal.getByRole('button',{name:'Month',exact:true}).click();await cell(8).getByRole('button',{name:'Open Tuesday, December 8'}).click();
  await page.locator('#entryrow-d8-6').waitFor();await page.waitForTimeout(300);assert.equal(await page.locator('.pc-landed').count(),0,'nothing highlighted');
  console.log('PASS a day\'s number opens the day without landing on an entry');

  // 5. A proposal opens the day with Spirit's strip open.
  await page.evaluate(()=>PersonalOSSpirit.saveRule({text:'Gym at 18:30 on Thursdays',activityId:'gym',days:[4],start:'05:00',minutes:30,createdAt:'2026-11-01T12:00:00.000Z'}));
  await calendar();const proposal=cell(3).locator('.pc-chip.pc-proposed');await proposal.waitFor();await proposal.click();
  const strip=page.locator('section.sp-day');await strip.waitFor();await strip.locator('.sp-day-body').waitFor();
  assert.ok(await strip.getByText(/Gym/).count(),'the proposal is there');
  console.log('PASS a click on a proposal opens its day with Spirit\'s strip open');

  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS a click on an entry in the calendar lands on it in its day');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
