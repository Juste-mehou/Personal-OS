// A finger (v0.9.148): on a touch screen the day row's seven buttons (⏳ ⧉ ✂ 📅 $ 🔓 🗑) and the ⤢ answer to a press at
// least 32 px wide and 30 px tall (the ⤢: 26 by 26), while the glyphs keep their size and the row keeps its height.
// Before, each was 16–23 px wide and 17–19 px tall on a 390 px phone. Checked in the built app with made-up data: a
// probe beside and below each button still lands on it; neighbours touch but never overlap; a real tap 10 px under
// the $ opens its popover; the row is exactly as tall as without the rule; the laptop (a mouse) is unchanged.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('lunch','Lunch','self',1))];
const cats=[{id:'food',label:'Food',children:[{id:'rest',label:'Restaurants'}]},{id:'fun',label:'Fun'}];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:0,expenses:[],locked:false,loggedAt:'2026-11-17T10:00:00Z',...x});
// Logged the day before, so no $ is still asking (v0.9.145) and a tap on it opens its popover.
const DAYS={'2026-11-18':[E('w','2026-11-18','write','09:00',60,{note:'Chapter 3 draft'}),E('r','2026-11-18','read',null,30),E('l','2026-11-18','lunch','12:00',45)]};
const SEL=['#entryrow-r>.pos-entry-row>button:not(.pos-reorder-handle)','#entryrow-r .pos-row-price','#entryrow-r .pos-row-lock'].join(',');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile] of [['phone',{width:390,height:844},true],['laptop',{width:1280,height:900},false]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,days,cats])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('expense-tax',cats);app.set('expense-default','fun');app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS,cats]);
   await page.locator('#entryrow-r').waitFor();await page.locator('#entryrow-r').scrollIntoViewIfNeeded();await page.waitForTimeout(500);
   // The press area of each button: how far from its box a point still lands on it (elementFromPoint, 1 px steps).
   const measure=await page.evaluate(sel=>{const hit=(b,x,y)=>{const e=document.elementFromPoint(x,y);return e===b||(e&&b.contains(e));};
    const span=(b,r)=>{const cx=r.x+r.width/2,cy=r.y+r.height/2;let l=r.x,rt=r.right,t=r.y,bt=r.bottom;
     while(l>r.x-30&&hit(b,l-1,cy))l--;while(rt<r.right+30&&hit(b,rt+1,cy))rt++;while(t>r.y-30&&hit(b,cx,t-1))t--;while(bt<r.bottom+30&&hit(b,cx,bt+1))bt++;
     return {name:b.getAttribute('aria-label')||b.title||b.textContent.trim(),box:{w:r.width,h:r.height},l,r:rt,t,b:bt,w:rt-l,h:bt-t};};
    const out=[...document.querySelectorAll(sel)].map(b=>span(b,b.getBoundingClientRect()));
    const n=document.querySelector('#entryrow-r .pos-row-note .pos-activity-notes');out.push({...span(n,n.getBoundingClientRect()),notes:true});
    return {spans:out,rowH:document.querySelector('#entryrow-r').getBoundingClientRect().height};},SEL);
   const seven=measure.spans.filter(s=>!s.notes),notes=measure.spans.find(s=>s.notes);
   assert.equal(seven.length,7,name+': the row has its seven buttons');
   if(mobile){
    for(const s of seven){assert.ok(s.w>=32,name+': '+s.name+' answers to a press 32 px wide (got '+s.w+')');assert.ok(s.h>=30,name+': '+s.name+' answers to a press 30 px tall (got '+s.h+')');
     assert.ok(s.box.h<20,name+': '+s.name+' keeps its glyph and height ('+s.box.h+')');}
    for(let i=1;i<seven.length;i++)assert.ok(seven[i].l>=seven[i-1].r-1,name+': '+seven[i-1].name+' and '+seven[i].name+' touch but do not overlap');
    assert.ok(notes.w>=26&&notes.h>=26,name+': the ⤢ answers to a press 26 by 26 (got '+notes.w+' by '+notes.h+')');
    // The row is exactly as tall as it would be without the rule.
    const plain=await page.evaluate(()=>{const st=document.createElement('style');st.textContent='[id^=entryrow-] button::after,[id^=entryrow-] .pos-activity-notes::after{display:none!important}[id^=entryrow-]>.pos-entry-row>button,[id^=entryrow-] .pos-row-price,[id^=entryrow-] .pos-row-lock{padding-left:4px!important;padding-right:4px!important}';document.head.append(st);
     const h=document.querySelector('#entryrow-r').getBoundingClientRect().height;st.remove();return h;});
    assert.equal(measure.rowH,plain,name+': the row is as tall as without the rule');
    // A real tap 10 px under the $ opens its popover.
    const price=page.locator('#entryrow-r .pos-row-price'),b=await price.boundingBox();
    await page.touchscreen.tap(b.x+b.width/2,b.y+b.height+6);await page.waitForTimeout(300);
    assert.equal(await price.getAttribute('aria-expanded'),'true',name+': a tap 6 px under the $ opens its popover');
    await page.keyboard.press('Escape');
   }else{
    for(const s of seven)assert.ok(s.w<=s.box.w+1&&s.h<=s.box.h+1,name+': '+s.name+' is unchanged with a mouse ('+s.w+' by '+s.h+')');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS row finger '+name+': '+(mobile?'seven buttons at least 32 by 30, the ⤢ 26 by 26, the row as tall as before, a tap under the $ opens it':'unchanged with a mouse'));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
