// A folded header peeks on hover (v0.9.118), in the built app. With a mouse: crossing the ⌄ tab quickly
// does nothing; resting on it slides the header over the schedule, under the tab, and nothing below moves
// (no layout shift, the panels keep their place); it stays while the pointer is on the header or the
// Companions menu it opens; it folds back once the pointer leaves, the menu with it, and the fold is still
// the saved state; a click on the tab while it peeks keeps it open (in the page, saved), and a click folds
// it again without peeking back under the pointer. On a phone (touch) a tap opens and folds as before and
// the header never peeks.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const watch=()=>{window.__shifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())window.__shifts.push({t:e.startTime,value:e.value});}).observe({type:'layout-shift',buffered:true});};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  {
   const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(watch);
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   const toggle=page.locator('.pos-header-toggle'),settings=page.getByRole('button',{name:'Settings'});
   const state=()=>page.evaluate(()=>{const h=document.getElementById('pos-workspace-chrome'),r=h.getBoundingClientRect(),t=document.querySelector('.pos-header-toggle').getBoundingClientRect(),p=document.getElementById('pos-workspace-panels').getBoundingClientRect();
    return {peek:h.dataset.peek||null,shown:getComputedStyle(h).display!=='none',saved:stage2Test.session.state.headerCollapsed,headerTop:r.top,headerBottom:r.bottom,toggleBottom:t.bottom,panelsTop:p.top};});
   const at=async locator=>{const b=await locator.boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
   const away=()=>page.mouse.move(640,760);
   await toggle.click();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===true&&!stage2Test.session.pending);
   await away();await page.waitForTimeout(300);
   const folded=await state(),since=await page.evaluate(()=>performance.now());
   assert.equal(folded.shown,false,'folded');
   // Crossing the tab quickly does nothing.
   const [tx,ty]=await at(toggle);await page.mouse.move(tx,ty);await page.waitForTimeout(60);await away();await page.waitForTimeout(250);
   assert.equal((await state()).shown,false,'a quick crossing does not open the header');
   // Resting on it: the header slides over the schedule.
   await page.mouse.move(tx,ty);await page.waitForFunction(()=>document.getElementById('pos-workspace-chrome').dataset.peek==='open',null,{timeout:1000});
   await page.waitForTimeout(250);
   let s=await state();
   assert.equal(s.shown,true);assert.equal(await settings.isVisible(),true,'its buttons show');
   assert.equal(s.panelsTop,folded.panelsTop,'nothing below moves');
   assert.equal(Math.round(s.headerTop),Math.round(s.toggleBottom),'it hangs from the tab');
   assert.ok(s.headerBottom>s.panelsTop+50,'over the schedule');
   assert.equal(s.saved,true,'peeking is not saved');
   // On the header, and on the Companions menu it opens, it stays.
   await page.mouse.move(...await at(settings));await page.waitForTimeout(700);
   assert.equal((await state()).peek,'open','stays while the pointer is on the header');
   await page.mouse.move(...await at(page.getByRole('button',{name:'Companions'})));
   const menu=page.locator('#pos-companion-menu');await menu.waitFor();
   const m=await menu.boundingBox();assert.ok(m.y+m.height>s.headerBottom+8,'the menu hangs below the header');
   await page.mouse.move(m.x+m.width/2,(s.headerBottom+m.y+m.height)/2,{steps:4});await page.waitForTimeout(700);
   assert.equal((await state()).peek,'open','stays while the pointer is on the Companions menu');
   // Leaving: it folds back, the menu with it; the fold is still saved; nothing moved.
   await away();await page.waitForFunction(()=>!document.getElementById('pos-workspace-chrome').dataset.peek,null,{timeout:1500});
   s=await state();assert.equal(s.shown,false,'folds back once the pointer leaves');assert.equal(s.saved,true);
   assert.equal(await menu.count(),0,'the Companions menu goes with it');
   const shifts=await page.evaluate(t=>window.__shifts.filter(x=>x.t>t&&x.value>0),since);
   assert.deepEqual(shifts,[],'no layout shift while peeking');
   // A click while it peeks keeps it open, in the page.
   await page.mouse.move(tx,ty);await page.waitForFunction(()=>document.getElementById('pos-workspace-chrome').dataset.peek==='open');
   await toggle.click();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===false&&!stage2Test.session.pending);
   await away();await page.waitForTimeout(700);
   s=await state();assert.equal(s.peek,null);assert.equal(s.shown,true,'a click keeps it open');
   assert.equal(Math.round(s.panelsTop),Math.round(s.headerBottom),'kept open, it takes its place in the page');
   // A click folds it; the pointer still on the tab does not bring it back.
   await page.mouse.move(tx,ty);await toggle.click();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===true);
   await page.waitForTimeout(600);
   s=await state();assert.equal(s.shown,false,'folded by a click, it does not peek back under the pointer');
   assert.deepEqual(errors,[]);
   console.log('PASS header peek laptop: hover slides it over the schedule, nothing moves; stays on the header and the Companions menu; folds back; a click keeps it open or folds it');
   await ctx.close();
  }
  {
   const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   const toggle=page.locator('.pos-header-toggle'),peeked=()=>page.evaluate(()=>window.__peeked);
   await page.evaluate(()=>{window.__peeked=false;new MutationObserver(()=>{if(document.getElementById('pos-workspace-chrome').dataset.peek)window.__peeked=true;}).observe(document.getElementById('pos-workspace-chrome'),{attributes:true});});
   await toggle.tap();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===true&&!stage2Test.session.pending);
   await page.waitForTimeout(400);
   assert.equal(await page.locator('#pos-workspace-chrome').isVisible(),false,'phone: a tap folds');
   await toggle.tap();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===false&&!stage2Test.session.pending);
   await page.waitForTimeout(400);
   assert.equal(await page.locator('#pos-workspace-chrome').isVisible(),true,'phone: a tap opens');
   assert.equal(await peeked(),false,'phone: the header never peeks');
   assert.deepEqual(errors,[]);
   console.log('PASS header peek phone: a tap folds and opens as before; no peek');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
