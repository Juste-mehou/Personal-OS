// To-dos with a day (v0.9.91), in the built app with made-up data, the clock on Thursday 2026-11-12 09:00:
// a date on its own is the day it happens: the to-do goes straight on the calendar that day, 30 minutes when no length is
// given, in free time or inside an entry that can give the time; a locked entry, one anchored to a calendar or a rule, or
// a passed time makes it a proposal on that day instead. A deadline needs a deadline word; "thu by fri" is a start and a
// deadline; "next week" alone is proposed. One taken off the calendar is not put back; a new day in the line moves it.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work'),node('admin','Admin','work')),node('self','Self','self',node('gym','Gym','self'),node('tv','TV','self'))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_CONNECTION/.test(m.text()))errors.push('console: '+m.text().slice(0,400));});page.on('dialog',d=>d.dismiss());
  await page.clock.install({time:new Date('2026-11-12T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  await page.evaluate(async({taxonomy,days})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
   for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await repo.flush();},
   {taxonomy,days:{
    '2026-11-12':[entry('w0','writing','07:00',60,{pending:false,note:'Notes'})],
    '2026-11-13':[entry('wf','writing','09:00',60),entry('lk','admin','15:00',60,{locked:true})],
    '2026-11-14':[entry('all','writing','06:00',1440)],
    '2026-11-15':[entry('cal','tv','06:00',1440,{calendarKey:'feed|x'})]}});
  const S=(f,a)=>page.evaluate(f,a);
  const note=async text=>{await page.evaluate(async text=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-12').map(e=>e.id==='w0'?{...e,note:text}:e);stage2Test.app().set('log:2026-11-12',rows);await repo.flush();},text);
   await S(()=>{PersonalOSSpirit.todos.scan();return PersonalOSSpirit.todos.placeDays();});};
  const todo=title=>S(t=>PersonalOSSpirit.todos.list().find(x=>x.title===t),title);
  const on=(date,title)=>S(({date,title})=>{const t=PersonalOSSpirit.todos.list().find(x=>x.title===title);return (stage2Test.repository.read('log:'+date)||[]).filter(e=>e.todoId===t?.id);},{date,title});
  const anywhere=title=>S(t=>{const td=PersonalOSSpirit.todos.list().find(x=>x.title===t),snap=stage2Test.repository.snapshot();return Object.entries(snap).filter(([k])=>k.startsWith('log:')).flatMap(([k,rows])=>(rows||[]).filter(e=>e.todoId===td?.id).map(e=>k.slice(4)));},title);
  await S(()=>PersonalOSSpirit.todos.scan());

  await note('Notes\n[] gym tomorrow\n[] admin paperwork tomorrow at 3pm\n[] writing report sat 2h\n[] tv movie sun\n[] gym next week\n[] writing outline thu by fri 1h\n[] admin taxes within 3 days');

  // 1. A day alone: straight on the calendar, in free time, 30 minutes by default.
  const gym=await todo('gym');assert.deepEqual([gym.day,gym.deadline,gym.effort.minutes],['2026-11-13',null,30]);
  let rows=await on('2026-11-13','gym');assert.equal(rows.length,1,'added without asking');assert.deepEqual([rows[0].startTime,rows[0].durationMin,rows[0].pending,rows[0].activityId],['06:00',30,true,'gym']);
  assert.equal(await S(()=>PersonalOSSpirit.todos.state(PersonalOSSpirit.todos.list().find(x=>x.title==='gym'))),'scheduled');
  console.log('PASS a date alone is the day: added straight to that day, in free time, 30 minutes when no length is given');

  // 2. A day and a length, with no free time: inside an entry that can give the time, nothing else moving.
  rows=await on('2026-11-14','writing report');assert.equal(rows.length,1);assert.equal(rows[0].durationMin,120);
  const sat=await S(()=>stage2Test.repository.read('log:2026-11-14'));assert.deepEqual(sat.map(e=>[e.id===rows[0].id?'todo':e.id,e.durationMin]),[['all',1320],['todo',120]]);
  console.log('PASS a day with a length and no free time: placed inside an entry that can give it, at its end, nothing else moved');

  // 3. A fixed time on a locked entry, or a day filled by a calendar event: proposed on that day, not added.
  assert.equal((await on('2026-11-13','admin paperwork')).length,0,'not added over a locked entry');
  let fri=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-13'))).todos.suggestions;
  const ap=fri.find(x=>x.title==='admin paperwork');assert.ok(ap,JSON.stringify(fri));assert.equal(ap.start,15*60);assert.match(ap.why,/in the way: Admin 15:00.16:00 \(locked\)/);
  assert.equal((await on('2026-11-15','tv movie')).length,0,'not added over a calendar event');
  const sun=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-15'))).todos.suggestions.find(x=>x.title==='tv movie');assert.ok(sun);assert.match(sun.why,/anchored/);
  assert.equal(await S(()=>PersonalOSSpirit.todos.state(PersonalOSSpirit.todos.list().find(x=>x.title==='tv movie'))),'proposed');
  console.log('PASS a locked or anchored entry in the way: proposed on that day, saying what is in the way');

  // 4. "next week" alone, and a start with a deadline: planned and proposed as before, never added by themselves.
  const nw=(await S(()=>PersonalOSSpirit.todos.list().filter(x=>x.title==='gym'&&x.week)))[0];assert.ok(nw);assert.deepEqual([nw.day,nw.notBefore,nw.deadline],[null,'2026-11-16','2026-11-20']);
  const outline=await todo('writing outline');assert.deepEqual([outline.day,outline.notBefore,outline.deadline,outline.effort.minutes],[null,'2026-11-12','2026-11-13',60]);
  const taxes=await todo('admin taxes');assert.deepEqual([taxes.day,taxes.deadline],[null,'2026-11-15']);
  assert.deepEqual([...await anywhere('writing outline'),...await anywhere('admin taxes')],[],'deadlines are proposed, not added');
  assert.ok(await S(id=>PersonalOSSpirit.todos.plan().blocks.some(b=>b.todoId===id&&b.date>='2026-11-16'&&b.date<='2026-11-20'),nw.id),'next week: proposed inside next week');
  console.log('PASS "next week" alone and deadlines ("thu by fri", "within 3 days") are planned and proposed, not added');

  // 5. Taken off the calendar: not put back, proposed instead. Done or dropped stay off.
  await S(async()=>{const repo=stage2Test.repository,t=PersonalOSSpirit.todos.list().find(x=>x.title==='gym'&&x.day);stage2Test.app().set('log:2026-11-13',repo.read('log:2026-11-13').filter(e=>e.todoId!==t.id));await repo.flush();});
  assert.equal(await S(()=>PersonalOSSpirit.todos.placeDays()),0);assert.equal((await on('2026-11-13','gym')).length,0,'not put back');
  fri=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-13'))).todos.suggestions;assert.match(fri.find(x=>x.title==='gym').why,/you took it off the calendar/);
  console.log('PASS taken off the calendar by hand: not put back, proposed on its day instead');

  // 6. A new day in the line moves it, and it goes on the calendar there; chat moves it too.
  let text=await S(()=>stage2Test.repository.read('log:2026-11-12').find(e=>e.id==='w0').note);
  await note(text.replace('[] gym tomorrow','[] gym mon'));
  assert.equal((await S(()=>PersonalOSSpirit.todos.list().find(x=>x.title==='gym'&&x.day))).day,'2026-11-16');assert.equal((await on('2026-11-16','gym')).length,1,'on the new day');
  await S(()=>PersonalOSSpirit.open('ask'));const box=page.getByLabel('Message to the spirit');
  await box.fill('move tv movie to tue');await box.press('Enter');await page.locator('.sp-msg.sp-assistant').filter({hasText:'"tv movie" is now on'}).waitFor();
  assert.equal((await todo('tv movie')).day,'2026-11-17');assert.equal((await on('2026-11-17','tv movie')).length,1,'moved by chat, then added on the new day');
  console.log('PASS a new day in the line, or "move … to …" in chat, moves it and puts it on the calendar there');

  // 7. A fixed time that has passed today is proposed, not added; the read-back chip says what Spirit will do.
  await note((await S(()=>stage2Test.repository.read('log:2026-11-12').find(e=>e.id==='w0').note))+'\n[] admin call today at 8am');
  assert.equal((await on('2026-11-12','admin call')).length,0);
  assert.match((await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.suggestions.find(x=>x.title==='admin call').why,/time has passed/);
  await page.evaluate(()=>{const t=document.createElement('textarea');t.id='w';document.body.append(t);t.focus();});
  await page.locator('#w').fill('[] gym fri');await page.locator('.sp-todo-chip:not([hidden])').filter({hasText:'gym'}).waitFor();
  assert.match(await page.locator('.sp-todo-chip').textContent(),/30m · on .*goes on the calendar/);
  await page.locator('#w').fill('[] gym thu by fri');await page.waitForFunction(()=>/from today · by /.test(document.querySelector('.sp-todo-chip')?.textContent||''));
  console.log('PASS a passed time is proposed; the chip shows the day, the 30-minute default, or the start and deadline');

  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
