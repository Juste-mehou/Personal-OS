// Notes to be continued (v0.9.37), in the built app with the clock fixed on Tuesday 2026-11-10 08:00
// New York: a note marked [to be continued] gets a writing slot in the first free gap of 15 minutes
// or more (tagged as added by Spirit, at most two a day, once per note); what is written in a
// confirmed slot moves into the original note where the marker was, and can be undone; finishing
// the original directly removes an empty planned slot; "add 2 of my writing between 7pm and 9pm,
// 20 minutes each" in Chat places slots in that window; companions' needs show on today ±1 day.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const taxonomy=[node('rel','Relationships','rel',0,node('mom','Mom','rel',1),node('dad','Dad','rel',1)),node('work','Work','work',0),node('self','Self','self',0,node('journal','Journaling','self',1))];
const e=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-08T12:00:00.000Z',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async([taxonomy,logs])=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);for(const [d,rows] of Object.entries(logs))app.set('log:'+d,rows);app.set('log-index',Object.keys(logs).sort());await stage2Test.repository.flush();},
   [taxonomy,{'2026-11-08':[e('o1','mom','19:00',90,{note:'Dinner with Mom. [to be continued]'})],'2026-11-09':[e('o2','mom','20:00',60,{longNote:'Long call about the move to Lagos. To be continued…'})],
    '2026-11-10':[e('w1','work','08:00',240,{pending:true}),e('w2','work','12:20',340,{pending:true})]}]);
  const S=(f,...a)=>page.evaluate(([f,a])=>PersonalOSSpirit[f](...a),[f,a]);
  assert.deepEqual((await S('openNotes')).map(n=>n.id),['o1','o2']);
  // One slot per open note, in the first free gaps (12:00, then after 18:00), tagged.
  await S('scheduleWriting');/* the regular check may already have done it */assert.equal(await S('scheduleWriting'),0,'once per note');
  const today=()=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-10'));
  let rows=await today(),slots=rows.filter(r=>r.continues);
  assert.deepEqual(slots.map(r=>[r.startTime,r.durationMin,r.activityId,r.continues.id,r.spiritAdded,r.pending]),[['12:00',15,'mom','o1',true,true],['18:00',15,'mom','o2',true,true]]);
  await page.locator('#entryrow-'+slots[0].id).waitFor();assert.equal(await page.locator('#entryrow-'+slots[0].id).getAttribute('data-spirit'),'added');
  // Write in the slot, confirm it: the text moves into the original note at the marker.
  await page.evaluate(async id=>{const app=stage2Test.app(),rows=stage2Test.repository.read('log:2026-11-10');app.set('log:2026-11-10',rows.map(r=>r.id===id?{...r,note:'She told me about her trip to Lagos.',pending:false}:r));await stage2Test.repository.flush();},slots[0].id);
  assert.equal(await S('settleWriting'),1);
  const o1=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-08')[0]);assert.equal(o1.note,'Dinner with Mom. (continued 2026-11-10)\nShe told me about her trip to Lagos.');
  rows=await today();assert.equal(rows.find(r=>r.id===slots[0].id).note,'Continued the note on Mom from 2026-11-08.');assert.equal(await S('settleWriting'),0,'moved once');
  // Undo from Activity puts it back.
  await page.evaluate(()=>PersonalOSSpirit.open('activity'));const shell=page.locator('.sp-shell');
  await shell.locator('.sp-act',{hasText:'Moved what you wrote'}).getByRole('button',{name:'Undo'}).click();
  assert.equal(await page.evaluate(()=>stage2Test.repository.read('log:2026-11-08')[0].note),'Dinner with Mom. [to be continued]');
  assert.equal((await today()).find(r=>r.id===slots[0].id).note,'She told me about her trip to Lagos.');
  // Finishing the second note directly removes its empty planned slot.
  await page.evaluate(async()=>{const app=stage2Test.app();app.set('log:2026-11-09',stage2Test.repository.read('log:2026-11-09').map(r=>({...r,longNote:'Long call about the move to Lagos. Done.'})));await stage2Test.repository.flush();});
  assert.equal(await S('settleWriting'),1,'only the slot no longer needed (the undone move stays undone)');assert(!(await today()).some(r=>r.id===slots[1].id),'empty slot removed');
  // A window asked for in Chat.
  await page.evaluate(async()=>{const app=stage2Test.app();app.set('log:2026-11-09',[...stage2Test.repository.read('log:2026-11-09'),{id:'o3',activityId:'dad',startTime:'21:30',durationMin:30,requestedDurationMin:30,locked:false,pending:false,note:'Call with Dad [tbc]',cost:null,loggedAt:'2026-11-09T12:00:00.000Z'}]);await stage2Test.repository.flush();});
  assert.deepEqual(await S('writingIntent','Add 2 of my writing between 7pm and 9pm, 20 minutes each'),{date:'2026-11-10',from:'19:00',to:'21:00',n:2,minutes:20});
  await page.evaluate(()=>PersonalOSSpirit.memory().settings.runtime='off').catch(()=>{});
  const reply=await page.evaluate(async()=>(await PersonalOSSpirit.ask('Add 2 of my writing between 7pm and 9pm, 20 minutes each')).text);
  assert.match(reply,/^Added 2 writing slots of 20m between 7\sPM and 9\sPM today, for your notes on Mom \(2026-11-08\), Dad \(2026-11-09\)\./);
  assert.deepEqual((await today()).filter(r=>r.continues&&r.pending).map(r=>[r.continues.id,r.startTime,r.durationMin]),[['o1','19:00',20],['o3','19:20',20]]);
  assert.equal(await S('settleWriting'),0,'an undone move is not repeated');
  // Companions' needs show on today and the days either side.
  const near=await page.evaluate(()=>{const S=PersonalOSSpirit,q=S.companionQuestions();q.items.push({companionId:'c',companion:'Legal',q:{id:'q',title:'x',status:'open'},linked:[]});const has=d=>S.dayInfo(d).notices.some(n=>n.kind==='questions');return ['2026-11-08','2026-11-09','2026-11-10','2026-11-11','2026-11-12'].map(has);});
  assert.deepEqual(near,[false,true,true,true,false]);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS notes to be continued: a writing slot per note in the first free gap, tagged as added by Spirit; the written text moves into the original note on confirming (with Undo); finishing directly drops the slot; a window asked in Chat; companions\' needs on today ±1 day');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
