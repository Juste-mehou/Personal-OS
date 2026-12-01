// One plan for adding (v0.9.105), in the built app with made-up data, the clock on Tuesday 2026-11-10 08:00
// New York, the day starting at 06:00. What Spirit adds without asking (calendar events, rules, dated
// to-dos, writing slots) sees the rest:
//  - claimed times (a rule's proposal, a calendar event not added yet, a keep-in-mind note's suggestion)
//    are kept clear by dated to-dos and writing slots; turning the proposal down frees the time;
//  - a calendar event or a rule added without asking moves Spirit's own untouched blocks to the next free
//    time that day, or takes them off when there is none (the to-do is then proposed on its day);
//  - a block you touched never moves: the event stays a proposal;
//  - a to-do in progress ([~]) is placed before the others.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work'),node('admin','Admin','work'),node('meet','Meetings','work')),node('self','Self','self',node('gym','Gym','self'),node('tv','TV','self'),node('read','Reading','self'),node('journal','Journaling','self'))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-08T12:00:00.000Z',...extra});
/* A day full of locked entries except the free ranges given ("HH:MM-HH:MM"), from 06:00 to 06:00. */
const m=t=>{const [h,mm]=t.split(':').map(Number);const v=h*60+mm;return v<360?v+1440:v;},hhmm=v=>String(Math.floor(v/60)%24).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
function full(date,...free){const out=[];let t=360;for(const f of [...free.map(x=>x.split('-').map(m)),[1800,1800]]){if(f[0]>t)out.push(entry(date+'-'+t,'tv',hhmm(t),f[0]-t,{locked:true}));t=f[1];}return out;}
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const ev=(uid,day,from,to,title)=>[`UID:${uid}`,`DTSTART;TZID=America/New_York:${day}T${from}00`,`DTEND;TZID=America/New_York:${day}T${to}00`,`SUMMARY:${title}`];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',x=>{if(x.type()==='error'&&!/ERR_CONNECTION|503/.test(x.text()))errors.push('console: '+x.text().slice(0,400));});page.on('dialog',d=>d.dismiss());
  let feed=cal(ev('meeting','20261112','0900','1000','Team meeting'));
  await page.route('https://proj.supabase.co/**',r=>r.request().url().endsWith('/functions/v1/calendar-feed')?r.fulfill({json:{ics:feed}}):r.fulfill({status:503,json:{message:'offline in test'}}));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  /* Today: the morning entry carries the to-do lines; the rest of the day is locked except 12:00–12:30 and 13:00–13:30. */
  const days={'2026-11-08':[entry('j8','journal','21:00',30,{pending:false,note:'Thinking about the move.'})],
   '2026-11-10':[entry('w0','writing','06:00',60,{pending:false,note:'Notes'}),...full('2026-11-10','06:00-07:00','12:00-12:30','13:00-13:30')],
   '2026-11-11':full('2026-11-11','17:00-18:00'),'2026-11-12':full('2026-11-12','09:00-11:00'),'2026-11-13':full('2026-11-13','14:00-16:00'),'2026-11-16':full('2026-11-16','10:00-11:00')};
  await page.evaluate(async({taxonomy,days})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
   for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days).sort());await repo.flush();
   const tr=stage2Test.sync.transport;tr.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};tr.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};},{taxonomy,days});
  const S=(f,a)=>page.evaluate(f,a);
  const rows=date=>S(d=>stage2Test.repository.read('log:'+d)||[],date);
  const blocks=async(date,title)=>(await rows(date)).filter(e=>e.todoId&&e.note===title).map(e=>e.startTime);
  const todo=title=>S(t=>PersonalOSSpirit.todos.list().find(x=>x.title===t),title);
  const lines=()=>S(()=>PersonalOSSpirit.journalItems().filter(i=>i.kind==='action').map(i=>i.text));
  const write=async text=>{await S(async text=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-10').map(e=>e.id==='w0'?{...e,note:text}:e);stage2Test.app().set('log:2026-11-10',rows);await repo.flush();PersonalOSSpirit.todos.scan();PersonalOSSpirit.todos.placeDays();},text);};
  await S(()=>PersonalOSSpirit.todos.scan());/* to-dos on: nothing written yet */

  // 1. A rule's proposal is claimed time: a dated to-do does not take it, and says why; turned down, it frees the time.
  const gymRule=await S(()=>PersonalOSSpirit.saveRule({text:'Gym at 17:00 on Wednesdays',activityId:'gym',days:[3],start:'17:00',minutes:60,createdAt:'2026-11-01T12:00:00.000Z'}).id);
  const claims=await S(()=>PersonalOSSpirit.pendingClaims('2026-11-11').map(c=>[c.kind,c.start,c.end,c.what]));
  assert.deepEqual(claims,[['rule',17*60,18*60,'Gym']]);
  await write('Notes\n[] admin paperwork wed 30m');
  assert.deepEqual(await blocks('2026-11-11','admin paperwork'),[],'the only free time is the gym rule\'s: not taken');
  let sug=await S(()=>PersonalOSSpirit.todos.day('2026-11-11').suggestions.find(s=>s.title==='admin paperwork'));
  assert.ok(sug&&/Gym 17:00–18:00 \(your rule, not added yet\)/.test(sug.why),'proposed, saying what is in the way: '+sug?.why);
  await S(id=>{PersonalOSSpirit.rejectProposal('2026-11-11',id,'not-today');PersonalOSSpirit.todos.placeDays();},gymRule);
  assert.deepEqual(await blocks('2026-11-11','admin paperwork'),['17:00'],'gym turned down for that day: the time is free again');
  console.log('PASS a rule\'s proposal is claimed time: a dated to-do keeps clear of it and says so; turned down for the day, the time is free');

  // 2. Fixed time wins: a calendar event added without asking moves Spirit's own untouched to-do block to the next free time.
  await write('Notes\n[] admin paperwork wed 30m\n[] writing draft thu 1h');
  assert.deepEqual(await blocks('2026-11-12','writing draft'),['09:00'],'placed in the first free time');
  const draft=(await rows('2026-11-12')).find(e=>e.note==='writing draft');assert.equal(draft.todoAuto,true);assert.deepEqual(draft.spiritMade,{startTime:'09:00',durationMin:60,activityId:'writing',locked:false,note:'writing draft'});
  await S(async()=>{PersonalOSSpirit.saveRule({kind:'calendar',name:'Work',ics:'https://calendar.example.com/x.ics',activityId:'meet',lock:true,text:'Events from "Work"'});await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.autoAddCalendar();});
  let day=await rows('2026-11-12');
  assert.deepEqual(day.filter(e=>e.calendarKey).map(e=>[e.startTime,e.durationMin,e.locked]),[['09:00',60,true]],'the meeting is added at its time');
  assert.deepEqual(await blocks('2026-11-12','writing draft'),['10:00'],'the to-do block moved to the next free time');
  assert.ok((await lines()).some(l=>/^Moved "writing draft" on 2026-11-12 from 9\sAM to 10\sAM, to make room for Team meeting \(calendar "Work"\) at 9\sAM–10\sAM$/.test(l)),'journaled: '+(await lines()).filter(l=>/writing draft/.test(l)).join(' | '));
  console.log('PASS a calendar event added without asking moves Spirit\'s own untouched to-do block to the next free time, journaled');

  // 3. No other free time that day: the block comes off and the to-do is proposed on its day, not put back by itself.
  feed=cal(ev('meeting','20261112','0900','1000','Team meeting'),ev('review','20261112','1000','1100','Design review'));
  await S(async()=>{await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.autoAddCalendar();PersonalOSSpirit.todos.placeDays();});
  day=await rows('2026-11-12');
  assert.deepEqual(day.filter(e=>e.calendarKey).map(e=>e.startTime),['09:00','10:00'],'both events are in');
  assert.deepEqual(await blocks('2026-11-12','writing draft'),[],'the block came off');
  assert.equal((await todo('writing draft')).placed,undefined,'the day is free again for placing, so it can be proposed');
  sug=await S(()=>PersonalOSSpirit.todos.day('2026-11-12').suggestions.find(s=>s.title==='writing draft'));assert.ok(sug,'proposed on its day');
  assert.ok((await lines()).some(l=>/^Took "writing draft" off 2026-11-12: Design review .* needs .* and there is no other free time that day; it is proposed on its day instead$/.test(l)));
  console.log('PASS with no other free time the block comes off and the to-do is proposed on its day');

  // 4. A block you touched never moves: the event stays a proposal.
  await write('Notes\n[] admin paperwork wed 30m\n[] writing draft thu 1h\n[] admin forms fri 1h');
  assert.deepEqual(await blocks('2026-11-13','admin forms'),['14:00']);
  await S(async()=>{const repo=stage2Test.repository,d='log:2026-11-13';stage2Test.app().set(d,repo.read(d).map(e=>e.note==='admin forms'?{...e,note:'admin forms: bring the receipts'}:e));await repo.flush();});
  feed=cal(ev('meeting','20261112','0900','1000','Team meeting'),ev('review','20261112','1000','1100','Design review'),ev('call','20261113','1400','1500','Call with Sam'));
  await S(async()=>{await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.autoAddCalendar();});
  day=await rows('2026-11-13');
  assert.deepEqual(day.filter(e=>e.calendarKey).length,0,'not added over your block');
  assert.deepEqual(day.filter(e=>e.todoId).map(e=>[e.startTime,e.note]),[['14:00','admin forms: bring the receipts']],'your block stays');
  assert.ok((await S(()=>PersonalOSSpirit.dayInfo('2026-11-13').proposals.map(p=>p.title))).includes('Call with Sam'),'the event stays a proposal');
  console.log('PASS a block you touched never moves: the calendar event stays a proposal');

  // 5. Writing slots keep clear of a keep-in-mind suggestion, and move aside for a rule added without asking.
  await S(()=>{PersonalOSSpirit.memory.decisions.judged['2026-11-10']={key:'k',at:'2026-11-10T13:00:00.000Z',notes:[{id:'k1',verdict:'breaks',text:'No exercise is planned today.',rule:'Exercise every day',add:{activityId:'gym',start:12*60,minutes:30}}]};});
  assert.ok((await S(()=>PersonalOSSpirit.pendingClaims('2026-11-10').map(c=>c.kind))).includes('note'),'the suggestion is claimed time');
  await S(async()=>{const repo=stage2Test.repository,d='log:2026-11-08';stage2Test.app().set(d,repo.read(d).map(e=>({...e,note:'Thinking about the move. [to be continued]'})));await repo.flush();PersonalOSSpirit.scheduleWriting();});
  const slot=async()=>(await rows('2026-11-10')).filter(e=>e.continues).map(e=>[e.startTime,e.durationMin]);
  assert.deepEqual(await slot(),[['13:00',15]],'not at 12:00, which the keep-in-mind note suggested for the gym');
  assert.ok((await rows('2026-11-10')).find(e=>e.continues).spiritMade,'marked as added without asking');
  await S(()=>{PersonalOSSpirit.saveRule({text:'Read at 13:00 on Tuesdays',activityId:'read',days:[2],start:'13:00',minutes:15,auto:true,createdAt:'2026-11-01T12:00:00.000Z'});PersonalOSSpirit.autoAdd();});
  day=await rows('2026-11-10');
  assert.deepEqual(day.filter(e=>e.spiritRule).map(e=>[e.startTime,e.activityId]),[['13:00','read']],'the rule is added at its time');
  assert.deepEqual(await slot(),[['13:15',15]],'the writing slot moved to the next free time in the writing hours');
  assert.ok((await lines()).some(l=>/^Moved the writing slot for your note from 2026-11-08 on 2026-11-10 from .* to .*, to make room for Reading \(your rule "Read at 13:00 on Tuesdays"\)/.test(l)));
  console.log('PASS writing slots keep clear of a keep-in-mind suggestion and move aside for a rule added without asking');

  // 6. Two to-dos want the same day's only free hour: the one in progress ([~]) goes first.
  await write('Notes\n[] admin paperwork wed 30m\n[] writing draft thu 1h\n[] admin forms fri 1h\n[] admin letters mon 1h\n[~] writing chapter mon 1h');
  assert.deepEqual((await rows('2026-11-16')).filter(e=>e.todoId).map(e=>[e.startTime,e.note]),[['10:00','writing chapter']]);
  assert.equal((await todo('writing chapter')).doing,true);
  assert.ok(await S(()=>PersonalOSSpirit.todos.day('2026-11-16').suggestions.some(s=>s.title==='admin letters')),'the other is proposed');
  console.log('PASS a to-do in progress ([~]) is placed before the others');

  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS one plan for adding: claimed times kept clear, fixed time wins over Spirit\'s own untouched blocks, yours never move, in progress first');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
