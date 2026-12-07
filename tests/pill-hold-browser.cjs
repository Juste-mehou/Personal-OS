// The pill's place is held from the first frame (v0.9.137), in the built app with a day of four entries,
// on the laptop and on the phone (CPU 4× slower): Spirit starts a beat after the day is drawn, and until
// then an empty pill of the same size, not shown and hidden from screen readers, keeps the pill's row.
// Before, the day's entries jumped about 39 px down when the pill arrived (layout shift 0.018 laptop,
// 0.022 phone). Checks: the held place comes before Spirit starts and has the pill's height; nothing in
// the day moves when the pill arrives; the pill then works as before; with the pill dragged elsewhere
// (it takes no row there) no place is held; with reduced motion the pill appears without a fade.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1),node('meet','Meetings','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1),node('read','Reading','self',1))];
const en=(id,activityId,startTime,min,x={})=>({id,activityId,startTime,durationMin:min,requestedDurationMin:min,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z',...x});
const day=[en('a','deep','07:00',90,{pending:false,note:'Outline the brief'}),en('b','meet','09:00',30),en('c','gym','12:00',60,{locked:true}),en('d','read','20:00',30)];
const watch=()=>{window.__shifts=[];window.__first=null;
 new PerformanceObserver(l=>{for(const x of l.getEntries())window.__shifts.push({t:Math.round(x.startTime),value:x.value,sources:(x.sources||[]).map(s=>({text:(s.node?.textContent||'').slice(0,40),from:s.previousRect.y,to:s.currentRect.y}))});}).observe({type:'layout-shift',buffered:true});
 new MutationObserver(()=>{if(window.__first)return;const s=document.querySelector('section.sp-day');if(!s)return;const r=s.getBoundingClientRect(),cs=getComputedStyle(s);
  window.__first={held:s.classList.contains('sp-day-hold'),started:!!window.PersonalOSSpirit?.memory,height:r.height,margin:cs.marginBottom,visibility:cs.visibility,hidden:s.getAttribute('aria-hidden'),buttons:s.querySelectorAll('button').length};}).observe(document,{childList:true,subtree:true,attributes:true});};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile,cpu] of [['laptop',{width:1280,height:900},false,1],['phone',{width:390,height:844},true,4]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T08:30:00-05:00')});
   await page.addInitScript(watch);
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async({tax,day})=>{const a=stage2Test.app();a.set('taxonomy',tax);a.set('log:2026-11-10',day);a.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},{tax,day});
   const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
   const open=async()=>{await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&document.querySelector('section.sp-day:not(.sp-day-hold) .sp-day-toggle'));await page.waitForTimeout(800);};
   await open();
   const r=await page.evaluate(()=>{const s=document.querySelector('section.sp-day');return {first:window.__first,shifts:window.__shifts,height:s.getBoundingClientRect().height,held:document.querySelectorAll('.sp-day-hold').length,opacity:getComputedStyle(s).opacity,visibility:getComputedStyle(s).visibility};});
   assert.ok(r.first&&r.first.held&&!r.first.started,name+': the place is held before Spirit starts: '+JSON.stringify(r.first));
   assert.equal(r.first.visibility,'hidden',name+': the held place is not shown');
   assert.equal(r.first.hidden,'true',name+': nor read out');
   assert.equal(r.first.buttons,0,name+': and holds no control');
   assert.equal(r.first.height,r.height,name+': it has the pill\'s height');
   assert.equal(r.held,0,name+': the pill takes its place');
   assert.equal(r.visibility,'visible');assert.equal(r.opacity,'1');
   const moved=r.shifts.filter(s=>s.value>0.0005&&s.sources.some(x=>/Deep work|Add entry/.test(x.text)));
   assert.deepEqual(moved,[],name+': nothing in the day moves when the pill arrives');
   // The pill works as before: it opens, and shows the day's question.
   await page.locator('section.sp-day .sp-day-toggle').click();await page.locator('section.sp-day .sp-day-body').waitFor();
   assert.equal(await page.locator('section.sp-day').getAttribute('data-open'),'true');
   await page.locator('section.sp-day .sp-day-toggle').click();
   console.log('PASS pill hold '+name+': '+r.height+' px held from the first frame, nothing in the day moved');
   // Dragged elsewhere, the pill takes no row, so no place is held.
   await page.evaluate(()=>localStorage.setItem('pos:spirit:place:pill',JSON.stringify({x:.5,y:.8})));
   await open();
   const placed=await page.evaluate(()=>({first:window.__first,placed:document.querySelector('section.sp-day').classList.contains('sp-placed')}));
   assert.equal(placed.first.held,false,name+': no place held for a pill put elsewhere');assert.equal(placed.placed,true);
   await page.evaluate(()=>localStorage.removeItem('pos:spirit:place:pill'));
   if(name==='laptop'){
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await page.locator('section.sp-day').evaluate(el=>getComputedStyle(el).transitionDuration),'0s','reduced motion: no fade');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await page.locator('section.sp-day').evaluate(el=>getComputedStyle(el).transitionDuration),'0.15s','otherwise a short fade');
    console.log('PASS pill hold: no place held for a pill put elsewhere; no fade with reduced motion');
   }
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
