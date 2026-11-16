// Expenses count in the half of the month they happened (v0.9.83), with the clock fixed on Monday
// 2026-11-16 09:40 New York. Claude and Spotify have monthly budgets ($20, $8) shown in the second
// half (MO, H2); Groceries has a half-month budget. Claude was charged $15 and $90 on Nov 11.
// Before: monthly categories gathered the whole month into their half, so Nov 11 showed in Nov 16–30.
// Now Nov 11 is in Nov 1–15; the monthly budget stays in Nov 16–30, and in both halves the row says
// how much of the month's budget is spent so far (red when over).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const E=(id,date,cost,categoryId)=>({id,date,activityId:'work',durationMin:5,requestedDurationMin:5,note:'charge '+id,planned:true,cost,categoryId,locked:false,loggedAt:date+'T15:00:00Z'});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-16T09:40:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async([days])=>{const app=stage2Test.app();
   app.set('taxonomy',[{id:'work',label:'Work',bucket:'work',level:0,color:'#378ADD',archived:false,children:[]}]);
   app.set('expense-tax',[{id:'subs',label:'Recurring payments',color:'#378ADD',children:[{id:'claude',label:'Claude',color:'#378ADD',cadence:'month',showHalf:'H2',children:[]},{id:'spot',label:'Spotify',color:'#378ADD',cadence:'month',showHalf:'H2',children:[]}]},{id:'groc',label:'Groceries',color:'#E8A33D',children:[]}]);
   app.set('cat-budgets',{'2026-11':{claude:20,spot:8},'2026-11-H1':{groc:75},'2026-11-H2':{groc:75}});
   for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();},
   [{'2026-11-03':[E('g1','2026-11-03',30,'groc')],'2026-11-11':[E('c1','2026-11-11',15,'claude'),E('c2','2026-11-11',90,'claude')],'2026-11-16':[E('g2','2026-11-16',20,'groc')]}]);
  const budget=page.getByTitle('View all expenses');await budget.waitFor();
  const bar=budget.locator('xpath=../..');assert.match(await bar.innerText(),/\$20\s*\/ \$103/,'today\'s budget bar: only what was spent since Nov 16, against $75 + the $28 of monthly budgets in this half');
  await budget.click();const modal=page.locator('div[style*="position: fixed"]',{has:page.getByText('💰 Expenses')});
  const row=name=>modal.locator('div[style*="padding-left"]',{has:page.getByText(new RegExp('^'+name+' [▸▾]$'))}).last();
  await modal.getByText('November 2026 · 16–30').waitFor();
  assert.match(await modal.innerText(),/\$20\s*of \$103 budget/);
  assert.equal((await row('Claude').innerText()).replace(/\s+/g,' '),'Claude ▸ $0 / $20 month so far $105 of $20','Nov 16–30: no Claude expense, the monthly budget, and the month so far');
  assert.equal(await row('Claude').locator('.pos-month-so-far').evaluate(x=>getComputedStyle(x).color),await page.evaluate(()=>{const d=document.createElement('span');d.style.color='var(--red-tc)';document.body.append(d);const c=getComputedStyle(d).color;d.remove();return c;}),'over the monthly budget: red');
  assert.equal((await row('Spotify').innerText()).replace(/\s+/g,' '),'Spotify ▸ $0 / $8','nothing spent: no extra line');
  assert.equal(await modal.getByText(/Wed, Nov 11/).count(),0,'Nov 11 is not in Nov 16–30');
  await modal.getByRole('button',{name:'‹'}).click();await modal.getByText('November 2026 · 1–15').waitFor();
  assert.match(await modal.innerText(),/\$135\s*of \$75 budget/,'Nov 1–15 counts the Claude charges; its budget has only the half-month ones');
  assert.equal((await row('Claude').innerText()).replace(/\s+/g,' '),'Claude ▸ $105 month so far $105 of $20','Nov 1–15: the Claude charges, without the budget (it is in the second half), and the month so far');
  await row('Claude').getByText(/^Claude [▸▾]$/).click();
  assert.deepEqual(await modal.getByText(/^Wed, Nov 11 · Work — charge c/).allTextContents(),['Wed, Nov 11 · Work — charge c1','Wed, Nov 11 · Work — charge c2']);
  assert.equal(await row('Spotify').count(),0,'a monthly category with nothing this half and its budget elsewhere stays out of the way');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS expenses count in the half they happened; a monthly budget stays in its half, and both halves show the month so far against it (red when over)');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
