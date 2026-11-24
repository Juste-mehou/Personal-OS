// Moving between days and overspill (v0.9.94), with made-up data and the clock on Wednesday 2026-11-18 10:00 New York,
// the day starting at 6:30 AM.
// ← and → move to the day before or after (not while typing or in an editor); on a phone, a swipe left is the next day
// and a swipe right the day before (not a vertical scroll). A day whose entries run past the next day's start, even by
// 5 minutes, asks to add the rest to the next day; the next day says it was carried over, measured from the plan (it
// used to add up the lengths, so a day with gaps that ran past the morning was never caught).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('sleep','Sleep Night','self',1),node('read','Reading','self',1))];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async opts=>{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async([t,days])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},
    [tax,{'2026-11-18':[E('r','2026-11-18','read','19:00',60),E('n','2026-11-18','sleep','22:00',540,{locked:false})],'2026-11-19':[E('m','2026-11-19','read',null,30)]}]);
   return {ctx,page};};
  const day=page=>page.locator('[data-pos-day]').getAttribute('data-pos-day');

  // 1. Keyboard: → and ← move the day; not while typing.
  let {ctx,page}=await open({});
  assert.equal(await day(page),'2026-11-18');
  await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-19');
  await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowLeft');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-17');
  await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-18');
  await page.getByRole('button',{name:'+ Add entry'}).click();const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();
  await form.getByRole('combobox',{name:'Search activities'}).fill('rea');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowRight');
  assert.equal(await day(page),'2026-11-18','typing: the arrows stay in the field');
  await form.getByRole('button',{name:'Close'}).click();await form.waitFor({state:'detached'});
  console.log('PASS ← and → move to the day before or after; not while typing');

  // 2. Overspill: Sleep 10 PM for 9h runs 30 minutes past 6:30 AM. The next day says so (it did not: 10h of entries in all).
  await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-19');
  await page.getByText(/30m\s*carried over from the previous day/).waitFor();
  await page.keyboard.press('ArrowLeft');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-18');
  const ask=page.getByRole('group',{name:'Runs into the next day'});await ask.waitFor();
  assert.match(await ask.textContent(),/30m of this day runs past 6:30.AM into Thursday\. Add it to Thursday\?/);
  await ask.getByRole('button',{name:'Add to Thursday'}).click();await ask.waitFor({state:'detached'});
  const rows=await page.evaluate(()=>({a:stage2Test.repository.read('log:2026-11-18').map(e=>[e.id,e.durationMin]),b:stage2Test.repository.read('log:2026-11-19').map(e=>[e.activityId,e.durationMin,e.startTime,e.continuedFrom||null])}));
  assert.deepEqual(rows.a,[['r',60],['n',510]],'Sleep ends at 6:30 AM');
  assert.deepEqual(rows.b,[['sleep',30,null,'n'],['read',30,null,null]],'the 30 minutes start the next day');
  await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-19');
  assert.equal(await page.getByText(/carried over from the previous day/).count(),0,'nothing left to carry over');
  console.log('PASS 30 minutes past the next morning: asked on the day, "Add to Thursday" moves them to the start of Thursday; Thursday had said it too');

  // 3. Even 5 minutes; "not now" is remembered for that amount.
  await page.evaluate(async()=>{const rows=stage2Test.repository.read('log:2026-11-18').map(e=>e.id==='n'?{...e,durationMin:515,requestedDurationMin:515}:e);stage2Test.app().set('log:2026-11-18',rows);await stage2Test.repository.flush();});
  await page.keyboard.press('ArrowLeft');await ask.waitFor();assert.match(await ask.textContent(),/5m of this day runs past/);
  await ask.getByRole('button',{name:'Not now'}).click();await ask.waitFor({state:'detached'});
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowLeft');await page.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-11-18');
  assert.equal(await ask.count(),0,'dismissed for these 5 minutes');
  console.log('PASS even 5 minutes is asked; "Not now" is remembered for that amount');
  await ctx.close();

  // 4. Phone: swipe left is the next day, swipe right the day before; a vertical scroll is not a swipe.
  ({ctx,page}=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true}));const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const swipe=async(x0,y0,x1,y1)=>{const pt=(x,y)=>[{x,y}];await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(x0,y0)});
   for(let k=1;k<=5;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(Math.round(x0+(x1-x0)*k/5),Math.round(y0+(y1-y0)*k/5))});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(150);};
  const box=await page.locator('[data-pos-day]').boundingBox(),y=Math.round(box.y+18);
  const at=d=>page.waitForFunction(d=>document.querySelector('[data-pos-day]')?.dataset.posDay===d,d,{timeout:5000});
  await swipe(320,y,100,y+10);await at('2026-11-19');
  await swipe(80,y,320,y-8);await at('2026-11-18');await swipe(80,y,320,y);await at('2026-11-17');
  await swipe(200,y,215,y-200);assert.equal(await day(page),'2026-11-17','vertical: no change');
  console.log('PASS on a phone, swiping left goes to the next day and right to the day before; scrolling does not');
  await ctx.close();
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
