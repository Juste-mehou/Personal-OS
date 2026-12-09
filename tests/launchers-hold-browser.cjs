// The header's launchers hold Spirit's and Anki's places from the first frame (v0.9.143), in the built app,
// on the laptop and on the phone (CPU 4× slower). Spirit and Anki add their launchers once they start, a
// beat after the header is shown; before, the launcher row (right-aligned on a laptop) slid 160 px left
// about 0.6 s after opening (layout shift 0.002). Checks: both places are held before the modules start,
// with the width the working buttons then have, not shown, not read out and never focused; nothing in the
// header moves when they arrive; the launchers end in the same order; Spirit opens from its launcher.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const watch=()=>{window.__shifts=[];window.__first=null;
 new PerformanceObserver(l=>{for(const x of l.getEntries())window.__shifts.push({t:Math.round(x.startTime),value:x.value,sources:(x.sources||[]).map(s=>({cls:String(s.node?.className||''),text:(s.node?.textContent||'').slice(0,40),from:s.previousRect.x,to:s.currentRect.x}))});}).observe({type:'layout-shift',buffered:true});
 new MutationObserver(()=>{if(window.__first)return;const nav=document.querySelector('.pos-launchers');if(!nav||!nav.querySelector('.pos-launcher-hold'))return;
  window.__first={started:!!window.PersonalOSSpirit?.memory,held:[...nav.querySelectorAll('.pos-launcher-hold')].map(b=>{const cs=getComputedStyle(b);return {id:b.dataset.hold,width:b.getBoundingClientRect().width,visibility:cs.visibility,hidden:b.getAttribute('aria-hidden'),tab:b.tabIndex};})};}).observe(document,{childList:true,subtree:true,attributes:true});};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile,cpu] of [['laptop',{width:1280,height:900},false,1],['phone',{width:390,height:844},true,4]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T08:30:00-05:00')});
   await page.addInitScript(watch);
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
   await page.reload();
   await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&document.querySelector('.sp-launcher')&&document.querySelector('.ak-launcher'));await page.waitForTimeout(800);
   const r=await page.evaluate(()=>{const nav=document.querySelector('.pos-launchers'),width=s=>nav.querySelector(s).getBoundingClientRect().width;
    return {first:window.__first,shifts:window.__shifts,held:nav.querySelectorAll('.pos-launcher-hold').length,order:[...nav.querySelectorAll('.pos-tool')].map(b=>b.getAttribute('aria-label')),width:{spirit:width('.sp-launcher'),anki:width('.ak-launcher')}};});
   assert.ok(r.first&&!r.first.started,name+': the places are held before Spirit starts: '+JSON.stringify(r.first));
   assert.deepEqual(r.first.held.map(h=>h.id),['spirit','anki'],name+': Spirit\'s and Anki\'s places, in that order');
   for(const h of r.first.held){
    assert.equal(h.visibility,'hidden',name+': a held place is not shown');
    assert.equal(h.hidden,'true',name+': nor read out');
    assert.equal(h.tab,-1,name+': nor focused');
    assert.ok(Math.abs(h.width-r.width[h.id])<0.5,name+': '+h.id+'\'s held place has the button\'s width ('+h.width+' / '+r.width[h.id]+')');
   }
   assert.equal(r.held,0,name+': the working buttons take the places');
   assert.deepEqual(r.order,['Review','Companions','Goals & reflections','Spirit','Anki']);
   const moved=r.shifts.filter(s=>s.value>0.0001&&s.sources.some(x=>/pos-launchers|pos-launcher/.test(x.cls)));
   assert.deepEqual(moved,[],name+': nothing in the header moves when Spirit and Anki arrive');
   await page.locator('.sp-launcher').click();await page.locator('#pos-tab-spirit').waitFor();
   assert.deepEqual(errors,[]);
   console.log('PASS launchers hold '+name+': Spirit '+Math.round(r.width.spirit)+' px and Anki '+Math.round(r.width.anki)+' px held from the first frame, nothing in the header moved');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
