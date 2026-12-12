// The carry in the budget (v0.9.147), with made-up data. Groceries has a half-month budget of $500 (set for
// Nov 16–30, so every later half inherits it); Claude a monthly $20 shown in the second half.
// Nov 16–30: budget $520, spent $600, so $80 over: +$80 carries into Dec 1–15 and counts in its spend.
// Dec 1–15: $100 spent, +$80 carried, budget $500: $320 under, so −$320 rolls into Dec 16–31.
// Nov 16–30 is the first half to carry; a half carries only once it has ended; a price added late to an old
// half changes the carry; the line hides with the budget; on a phone it reads at 13 px.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const E=(id,date,cost,categoryId)=>({id,date,activityId:'work',startTime:'09:00',durationMin:5,requestedDurationMin:5,note:'charge '+id,planned:true,cost,categoryId,locked:false,loggedAt:date+'T15:00:00Z',priceSeen:true});
const DAYS={'2026-11-03':[E('a','2026-11-03',999,'groc')],                       // Nov 1–15: before the start, never carried
 '2026-11-20':[E('b','2026-11-20',580,'groc'),E('c','2026-11-20',20,'claude')],   // Nov 16–30: $600
 '2026-12-02':[E('d','2026-12-02',60,'groc')],'2026-12-10':[E('e','2026-12-10',40,'groc')]}; // Dec 1–15: $100
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(when,opts={})=>{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date(when)});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async([days])=>{const app=stage2Test.app();
    app.set('taxonomy',[{id:'work',label:'Work',bucket:'work',level:0,color:'#378ADD',archived:false,children:[]}]);
    app.set('expense-tax',[{id:'groc',label:'Groceries',color:'#E8A33D',children:[]},{id:'claude',label:'Claude',color:'#378ADD',cadence:'month',showHalf:'H2',children:[]}]);
    app.set('cat-budgets',{'2026-11-H2':{groc:500},'2026-11':{claude:20}});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();},[DAYS]);
   const budget=page.getByTitle('View all expenses');await budget.waitFor();return {ctx,page,budget,card:budget.locator('xpath=../..')};};
  const text=l=>l.innerText().then(t=>t.replace(/\s+/g,' ').trim());
  const modalOf=page=>page.locator('div[style*="position: fixed"]',{has:page.getByText('💰 Expenses')});

  // 1. Dec 12: Nov 16–30's +$80 is in Dec 1–15's spend, said under the bar.
  let {ctx,page,budget,card}=await open('2026-12-12T10:00:00-05:00');
  assert.match(await text(card),/\$180 \/ \$500 \(36%\)/,'the card: $100 spent this half + $80 carried, against $500');
  assert.equal(await text(card.locator('.pos-budget-carry')),'Includes +$80 carried from Nov 16–30 (over budget)');
  assert.equal(await card.locator('.pos-budget-carry').getAttribute('title'),'Worked out from Nov 16–30: it changes if Nov 16–30 changes');
  console.log('PASS Dec 1–15 starts with Nov 16–30\'s +$80: it counts in the bar ($180 / $500) and the bar says so');

  // 2. 💰 Expenses: the carry is the half's first row and counts in its total.
  await budget.click();const modal=modalOf(page);await modal.getByText('December 2026 · 1–15').waitFor();
  assert.match(await text(modal),/\$180 of \$500 budget \$320 left/);
  const first=modal.locator('.pos-budget-carry-row');
  assert.equal(await first.count(),1);assert.equal(await text(first),'Carried from Nov 16–30 over budget +$80');
  assert.equal(await first.evaluate(r=>{const all=[...r.parentElement.children];return all.indexOf(r);}),0,'listed first');
  assert.equal(await first.locator('select,input,button').count(),0,'nothing to edit on it');
  assert.equal(await first.locator('.pos-budget-carry-amount').evaluate(x=>getComputedStyle(x).color),await page.evaluate(()=>{const d=document.createElement('span');d.style.color='var(--red-tc)';document.body.append(d);const c=getComputedStyle(d).color;d.remove();return c;}),'over: the budget\'s red');
  console.log('PASS 💰 Expenses for Dec 1–15: "Carried from Nov 16–30, over budget, +$80" first, not editable, in the $180 total');

  // 3. Nov 16–30 is the first to carry: it shows its own $600 of $520, nothing carried in (Nov 1–15's $999 never counts).
  await modal.getByRole('button',{name:'‹'}).click();await modal.getByText('November 2026 · 16–30').waitFor();
  assert.match(await text(modal),/\$600 of \$520 budget \$80 over/);assert.equal(await modal.locator('.pos-budget-carry-row').count(),0);
  // Dec 16–31 has not started to receive: Dec 1–15 has not ended.
  await modal.getByRole('button',{name:'›'}).click();await modal.getByRole('button',{name:'›'}).click();await modal.getByText('December 2026 · 16–31').waitFor();
  assert.equal(await modal.locator('.pos-budget-carry-row').count(),0,'Dec 1–15 has not ended');
  await page.keyboard.press('Escape');await page.mouse.click(5,5);
  console.log('PASS Nov 16–30 receives nothing (the first to carry), and Dec 16–31 nothing while Dec 1–15 runs');

  // 4. A price added late to Nov 16–30 changes the carry at once.
  await page.evaluate(()=>{const k='log:2026-11-20',rows=stage2Test.repository.read(k);stage2Test.repository.commit({[k]:rows.concat([{...rows[0],id:'late',cost:25,note:'late'}])});});
  await page.waitForFunction(()=>document.querySelector('.pos-budget-carry')?.textContent.includes('+$105'));
  assert.match(await text(card),/\$205 \/ \$500/);
  console.log('PASS a $25 price added late to Nov 20 makes the carry +$105 at once');
  await ctx.close();

  // 5. Dec 17: Dec 1–15 ended $320 under (its own $100 + the $80 it received, against $500): −$320 rolls into Dec 16–31.
  ({ctx,page,budget,card}=await open('2026-12-17T10:00:00-05:00'));
  assert.match(await text(card),/−\$320 \/ \$520/,'a spend below zero reads −$320');
  assert.equal(await text(card.locator('.pos-budget-carry')),'Includes −$320 carried from Dec 1–15 (under budget)');
  await budget.click();const m2=modalOf(page);await m2.getByText('December 2026 · 16–31').waitFor();
  assert.equal(await text(m2.locator('.pos-budget-carry-row')),'Carried from Dec 1–15 under budget −$320');
  assert.match(await text(m2),/−\$320 of \$520 budget \$840 left/);
  await page.mouse.click(5,5);await m2.waitFor({state:'detached'});
  console.log('PASS it rolls: Dec 1–15 ends $320 under with what it received, so Dec 16–31 starts at −$320 (green, "under budget")');

  // 6. 🙈 hides the line with the budget.
  await page.getByTitle('Hide budget (privacy)').click();
  assert.equal(await page.locator('.pos-budget-carry').count(),0);
  await page.getByTitle('Show budget').click();await page.locator('.pos-budget-carry').waitFor();
  console.log('PASS the budget\'s 🙈 hides the carry with it');
  await ctx.close();

  // 7. Phone: 13 px, inside the screen.
  ({ctx,page}=await open('2026-12-12T10:00:00-05:00',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}));
  const line=page.locator('.pos-budget-carry');await line.scrollIntoViewIfNeeded();
  const box=await line.boundingBox(),size=await line.evaluate(x=>getComputedStyle(x).fontSize);
  assert.equal(size,'13px');assert.ok(box.x>=0&&box.x+box.width<=390,'inside the screen');
  console.log('PASS on a phone the line reads at 13 px inside the screen');
  await ctx.close();

  assert.deepEqual(errors,[],'no page errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
