// Spirit's pill shows when Spirit is working (v0.9.106), in the built app: while a model job runs,
// the ✦ on the pill is marked working, the tooltip and a screen-reader line name the job; when the
// job ends the mark rests again. Jobs waiting their turn do not count. With reduced motion the mark
// has no animation but a still ring.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const reduced of [false,true]){
   const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York',reducedMotion:reduced?'reduce':'no-preference'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   const mark=page.locator('section.sp-day .sp-day-mark').first();await mark.waitFor();
   const state=()=>mark.getAttribute('data-state');
   // Nothing running: the mark rests, no screen-reader line, the tooltip is the usual one.
   await page.waitForFunction(()=>!PersonalOSSpirit.now().running&&!PersonalOSSpirit.now().calendar);
   assert.equal(await state(),'resting');
   assert.equal(await page.locator('section.sp-day .sp-sr').count(),0);
   assert.equal(await page.locator('section.sp-day .sp-day-toggle').first().getAttribute('title'),'Click to open · drag to move');
   // A model job starts (the owner's own request, so it runs at once) and stays open until the test ends it.
   await page.evaluate(()=>{window.__job=PersonalOSSpirit.ModelQueue.run('owner',signal=>new Promise((res,rej)=>{window.__endJob=res;signal.addEventListener('abort',()=>rej(signal.reason));}),null,'Reading your note');});
   await page.waitForFunction(()=>document.querySelector('section.sp-day .sp-day-mark')?.dataset.state==='working');
   assert.equal(await page.locator('section.sp-day .sp-sr').first().textContent(),'working on: Reading your note,');
   assert.equal(await page.locator('section.sp-day .sp-day-toggle').first().getAttribute('title'),'Working on: Reading your note\nClick to open · drag to move');
   const anim=await mark.evaluate(el=>getComputedStyle(el,'::after').animationName),shadow=await mark.evaluate(el=>getComputedStyle(el,'::after').boxShadow);
   if(reduced){assert.equal(anim,'none','no animation with reduced motion');assert.notEqual(shadow,'none','a still ring instead');}
   else assert.equal(anim,'sp-working','the mark breathes');
   // A second job only waits its turn: the pill still names the one under way.
   await page.evaluate(()=>{PersonalOSSpirit.ModelQueue.run('owner',()=>Promise.resolve(),null,'Another job').catch(()=>{});});
   assert.equal(await page.locator('section.sp-day .sp-sr').first().textContent(),'working on: Reading your note,');
   // The job ends (the waiting one runs and ends at once): the mark rests.
   await page.evaluate(()=>window.__endJob());
   await page.waitForFunction(()=>document.querySelector('section.sp-day .sp-day-mark')?.dataset.state==='resting');
   assert.equal(await page.locator('section.sp-day .sp-sr').count(),0);
   assert.deepEqual(errors,[]);
   await ctx.close();
   console.log('PASS spirit working glyph'+(reduced?' (reduced motion)':''));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
