// The app opens without a jump (v0.9.111), in the built app: the page paints before the script that
// builds the header runs, so the empty header holds the built header's place (and its fold toggle's)
// at laptop, tablet and phone widths. Checks: the reserved height equals the built header's height at
// each width; the header is on screen before the workspace is ready, its buttons holding their place
// but shown only once they work; nothing below the header moves
// when it arrives (no layout shift from the header or the panels); a header folded on this device is
// folded from its first paint and stays folded.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const watch=()=>{window.__shifts=[];new PerformanceObserver(list=>{for(const e of list.getEntries())window.__shifts.push({t:Math.round(e.startTime),value:e.value,sources:(e.sources||[]).map(s=>s.node?.id||s.node?.className||s.node?.nodeName||'?')});}).observe({type:'layout-shift',buffered:true});
 window.__header=null;const seen=()=>{const h=document.getElementById('pos-workspace-chrome');if(!h||!h.children.length||window.__header)return;const settings=h.querySelector('.pos-utilities');window.__header={at:Math.round(performance.now()),ready:!!window.stage2Test?.repository,folded:h.classList.contains('pos-header-collapsed'),hidden:h.hidden,buttonsShown:!!settings&&getComputedStyle(settings).visibility==='visible'};};
 new MutationObserver(seen).observe(document,{childList:true,subtree:true});};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,width,cpu] of [['laptop',1280,1],['tablet',700,2],['phone',390,4]]){
   const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
   await page.addInitScript(watch);
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   await page.waitForTimeout(1500);
   const r=await page.evaluate(()=>{
    const header=document.getElementById('pos-workspace-chrome'),toggle=document.querySelector('.pos-header-toggle'),built=header.getBoundingClientRect().height,toggleHeight=toggle.getBoundingClientRect().height;
    const children=[...header.childNodes];header.replaceChildren();const cs=getComputedStyle(header),reserved={minHeight:parseFloat(cs.minHeight),marginTop:parseFloat(cs.marginTop)};header.replaceChildren(...children);
    return {built,toggleHeight,reserved,header:window.__header,shifts:window.__shifts};
   });
   assert.deepEqual(errors,[]);
   assert.equal(r.reserved.minHeight,r.built,name+': the empty header reserves exactly the built header\'s height');
   assert.equal(r.reserved.marginTop,r.toggleHeight,name+': and the fold toggle\'s height above it');
   assert.ok(r.header&&!r.header.hidden&&!r.header.ready,name+': the header is on screen before the workspace is ready: '+JSON.stringify(r.header));
   assert.equal(r.header.buttonsShown,false,name+': its buttons hold their place but show only once they work');
   assert.equal(await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).isVisible(),true,name+': and show once the workspace is ready');
   const moved=r.shifts.filter(s=>s.value>0.001&&s.sources.some(x=>/pos-workspace-chrome|pos-workspace-panels|pos-header-toggle/.test(x)));
   assert.deepEqual(moved,[],name+': nothing moves when the header arrives');
   const total=r.shifts.reduce((a,s)=>a+s.value,0);assert.ok(total<0.03,name+': cumulative layout shift at open '+total.toFixed(4));
   console.log('PASS first paint '+name+': header '+r.built+' px reserved, CLS '+total.toFixed(4)+', header at '+r.header.at+' ms');
   if(name==='phone'){
    // Fold the header, reload: it is folded from its first paint and stays so once the session opens.
    await page.locator('.pos-header-toggle').click();await page.waitForFunction(()=>stage2Test.session.state.headerCollapsed===true&&!stage2Test.session.pending);
    await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
    const f=await page.evaluate(()=>({first:window.__header,now:document.getElementById('pos-workspace-chrome').classList.contains('pos-header-collapsed'),toggle:document.querySelector('.pos-header-toggle').textContent}));
    assert.equal(f.first.folded,true,'folded from the first paint');assert.equal(f.now,true,'still folded once the session opened');assert.equal(f.toggle,'⌄');
    assert.deepEqual(errors,[]);
    console.log('PASS first paint phone: a folded header is folded from its first paint');
   }
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
