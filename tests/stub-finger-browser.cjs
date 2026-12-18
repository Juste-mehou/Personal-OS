// A finger on the time stub (v0.9.152): on a phone's touch screen the stub's four buttons (start, 📌, duration, end)
// answer to a press that takes the stub's whole width and at least 20 px of height (before: 15–48 px wide and 14–17
// tall), while the glyphs, the stub and the row keep their size. The bands touch and never overlap: the start and the
// 📌 split the top band where the 📌 begins, the duration's band ends where the end's begins. Checked in the built app
// with made-up data on a 390 px phone (isMobile, hasTouch) and on a 1280 px laptop with a mouse, where nothing changes.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('lunch','Lunch','self',1))];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:0,expenses:[],locked:false,loggedAt:'2026-11-17T10:00:00Z',...x});
// Reading sits between two entries, so the seams above and below it (18 px tall by touch, v0.9.135) take their share.
const DAYS={'2026-11-18':[E('w','2026-11-18','write','09:00',60,{note:'Chapter 3 draft'}),E('r','2026-11-18','read',null,30),E('l','2026-11-18','lunch','12:00',45)]};
const PARTS=[['start','.pos-stub-start'],['pin','.pos-pin'],['duration','.pos-stub-duration'],['end','.pos-stub-end']];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile] of [['phone',{width:390,height:844},true],['laptop',{width:1280,height:900},false]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,days])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS]);
   await page.locator('#entryrow-r').waitFor();await page.locator('#entryrow-r').scrollIntoViewIfNeeded();await page.waitForTimeout(500);
   // The press area of each button: how far from its box a point still lands on it (elementFromPoint, 1 px steps).
   const measure=await page.evaluate(parts=>{const hit=(b,x,y)=>{const e=document.elementFromPoint(x,y);return e===b||(e&&b.contains(e));};
    // From the button's centre outwards, so a neighbour drawn over an edge of its box (the 📌 sits 2 px over the start's
    // right edge, as before) counts for the neighbour.
    const span=(b,r)=>{const cx=r.x+r.width/2,cy=r.y+r.height/2;let l=cx,rt=cx,t=cy,bt=cy;
     while(l>r.x-40&&hit(b,l-1,cy))l--;while(rt<r.right+40&&hit(b,rt+1,cy))rt++;while(t>r.y-40&&hit(b,cx,t-1))t--;while(bt<r.bottom+40&&hit(b,cx,bt+1))bt++;
     return {box:{w:r.width,h:r.height},l,r:rt,t,b:bt,w:rt-l,h:bt-t};};
    const out={};for(const [k,sel] of parts){const b=document.querySelector('#entryrow-r .pos-stub '+sel);out[k]=span(b,b.getBoundingClientRect());}
    const stub=document.querySelector('#entryrow-r .pos-stub').getBoundingClientRect();
    return {parts:out,stub:{w:stub.width,h:stub.height},rowH:document.querySelector('#entryrow-r').getBoundingClientRect().height};},PARTS);
   const P=measure.parts;
   if(mobile){
    // The whole width of the stub (less the 2 px perforation) for the duration and the end; the top band shared.
    assert.ok(P.duration.w>=measure.stub.w-4,name+': the duration answers across the stub (got '+P.duration.w+' of '+measure.stub.w+')');
    assert.ok(P.end.w>=measure.stub.w-4,name+': the end answers across the stub (got '+P.end.w+')');
    assert.ok(P.start.w>=40,name+': the start answers to a press 40 px wide (got '+P.start.w+')');
    assert.ok(P.pin.w>=24,name+': the 📌 answers to a press 24 px wide (got '+P.pin.w+')');
    for(const [k] of PARTS){assert.ok(P[k].h>=20,name+': the '+k+' answers to a press 20 px tall (got '+P[k].h+')');assert.ok(P[k].box.h<18,name+': the '+k+' keeps its glyph ('+P[k].box.h+')');}
    // Bands touch, never overlap.
    assert.ok(P.start.r<=P.pin.l+1,name+': the start and the 📌 do not overlap');
    assert.ok(P.start.b<=P.duration.t+1&&P.pin.b<=P.duration.t+1,name+': the top band and the duration do not overlap');
    assert.ok(P.duration.b<=P.end.t+1,name+': the duration and the end do not overlap');
    // The stub and the row are exactly as tall as without the rule.
    const plain=await page.evaluate(()=>{const st=document.createElement('style');st.textContent='.pos-stub button::after,.pos-stub .pos-pin::after{display:none!important}';document.head.append(st);
     const r=document.querySelector('#entryrow-r').getBoundingClientRect().height,s=document.querySelector('#entryrow-r .pos-stub').getBoundingClientRect().height;st.remove();return {r,s};});
    assert.equal(measure.rowH,plain.r,name+': the row is as tall as without the rule');assert.equal(measure.stub.h,plain.s,name+': the stub is as tall as without the rule');
    // A real tap 4 px under the end's digits, at the stub's left edge (off the digits both ways), opens the End editor.
    const stub=await page.locator('#entryrow-r .pos-stub').boundingBox(),end=await page.locator('#entryrow-r .pos-stub-end').boundingBox();
    await page.touchscreen.tap(stub.x+6,end.y+end.height+4);await page.waitForTimeout(300);
    assert.ok(await page.locator('[data-pos-stub-editor=end]').isVisible(),name+': a tap beside and under the end opens its editor');
    await page.keyboard.press('Escape');await page.waitForTimeout(200);
    // And a tap 5 px above the start's digits (the gap under the seam) opens the Start editor, not the duration's.
    const start=await page.locator('#entryrow-r .pos-stub-start').boundingBox();
    await page.touchscreen.tap(stub.x+6,start.y+start.height+5);await page.waitForTimeout(300);
    assert.ok(await page.locator('[data-pos-stub-editor=start]').isVisible(),name+': a tap beside and under the start opens its editor');
    await page.keyboard.press('Escape');await page.waitForTimeout(200);
   }else{
    for(const [k] of PARTS)assert.ok(P[k].w<=P[k].box.w+1&&P[k].h<=P[k].box.h+1,name+': the '+k+' is unchanged with a mouse ('+P[k].w+' by '+P[k].h+')');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS stub finger '+name+': '+(mobile?'four buttons at least 20 px tall across the stub, bands touching, the row as tall as before, taps beside the digits open the right editor':'unchanged with a mouse'));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
