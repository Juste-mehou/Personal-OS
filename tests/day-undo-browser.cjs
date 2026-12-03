// Removing an entry can be undone from the note that follows (v0.9.113), in the built app. Checks: 🗑 on
// a row removes the entry and a note says so, with Undo; Undo puts the day back exactly (same rows, same
// order) and the note goes; once the day changed since, Undo says so and changes nothing; a removal that
// is not the owner's press (a direct write, as Spirit's reconciliation does) shows no note; the same on a
// phone by touch.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('immig','Immigration paperwork','work',1),node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Gym','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-12-03',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-12-03T06:00:00Z',...x});
const day=()=>[E('b','gym','07:00',60,{note:'Legs'}),E('c','immig','08:30',90),E('d','writing',null,60)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1100,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-12-03T10:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.Stage2DayUndo?.started);
   const load=()=>page.evaluate(async([t,rows])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:00'});
    app.set('log:2026-12-03',rows);app.set('log-index',['2026-12-03']);await stage2Test.repository.flush();},[tax,day()]);
   const rows=d=>page.evaluate(d=>(stage2Test.repository.read('log:'+d)||[]).map(e=>[e.id,e.activityId,e.startTime,e.durationMin]),d);
   const note=page.locator('#pos-split-note'),tap=loc=>opts.hasTouch?loc.tap():loc.click();
   await load();await page.locator('#entryrow-c').waitFor();
   // Remove, then Undo.
   await tap(page.locator('#entryrow-b button',{hasText:'🗑'}));
   await note.waitFor();assert.equal(await note.locator('span').textContent(),'Removed Gym, 7 AM – 8 AM.');
   assert.deepEqual((await rows('2026-12-03')).map(r=>r[0]),['c','d'],'the entry is gone');
   await tap(note.getByRole('button',{name:'Undo'}));
   await page.waitForFunction(()=>!document.getElementById('pos-split-note'));
   assert.deepEqual(await rows('2026-12-03'),day().map(e=>[e.id,e.activityId,e.startTime,e.durationMin]),'Undo puts the day back exactly');
   await page.locator('#entryrow-b').waitFor();
   console.log('PASS '+name+': 🗑 removes with a note, Undo puts the entry back');
   // Remove, change the day, then Undo: refused, nothing changes.
   await tap(page.locator('#entryrow-b button',{hasText:'🗑'}));await note.waitFor();
   await page.evaluate(async()=>{const r=stage2Test.repository,rows=r.read('log:2026-12-03');rows[0]={...rows[0],note:'edited since'};r.commit({'log:2026-12-03':rows});});
   await tap(note.getByRole('button',{name:'Undo'}));
   assert.match(await note.locator('span').textContent(),/changed since/);
   assert.deepEqual((await rows('2026-12-03')).map(r=>r[0]),['c','d'],'nothing changed');
   await page.evaluate(()=>document.getElementById('pos-split-note')?.remove());
   console.log('PASS '+name+': once the day changed, Undo says so and changes nothing');
   // A removal that is not the owner's press shows no note.
   await page.evaluate(async()=>{const r=stage2Test.repository;r.commit({'log:2026-12-03':r.read('log:2026-12-03').filter(e=>e.id!=='d')});});
   await page.waitForTimeout(400);assert.equal(await note.count(),0,'no note for a removal that is not the owner\'s press');
   console.log('PASS '+name+': a removal that is not the owner\'s press shows no note');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
