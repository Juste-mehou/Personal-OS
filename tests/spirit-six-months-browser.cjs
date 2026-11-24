// Six months ahead (v0.9.87), with the clock fixed on Tuesday 2026-11-10 08:00 New York.
// Rules that add without asking are written 183 days ahead; other rules show as proposals that far.
// Calendar events whose activity Spirit knows (learned from an earlier choice, named in the title,
// or the calendar's default) are added by themselves; the others stay proposals. Entries Spirit
// added by itself and the owner has not touched follow their source, locked ones too: a rule edited
// or deleted, an event moved or cancelled. Entries the owner changed are left alone.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('office','Office','work',0,node('meet','Meetings','work',1)),node('self','Self','self',0,node('gym','Gym','self',1),node('sleep','Sleep','self',1),node('read','Reading','self',1))];
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const standup=t=>['UID:standup',`DTSTART;TZID=America/New_York:20261006T${t}00`,`DTEND;TZID=America/New_York:20261006T${t.slice(0,2)}${String(+t.slice(2)+15).padStart(2,'0')}00`,'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','SUMMARY:Stand-up'];
const gym=['UID:gym','DTSTART;TZID=America/New_York:20261110T180000','DTEND;TZID=America/New_York:20261110T190000','SUMMARY:Gym class'];
const dentist=['UID:dentist','DTSTART;TZID=America/New_York:20261210T140000','DTEND;TZID=America/New_York:20261210T150000','SUMMARY:Dentist'];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  let feed=cal(standup('0930'),gym,dentist);
  await page.route('https://proj.supabase.co/**',r=>r.request().url().endsWith('/functions/v1/calendar-feed')?r.fulfill({json:{ics:feed}}):r.fulfill({status:503,json:{message:'offline in test'}}));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});await stage2Test.repository.flush();
   const tr=stage2Test.sync.transport;tr.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};tr.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};},tax);
  const S=(f,a)=>page.evaluate(f,a);
  const all=pred=>S(src=>{const f=new Function('e','return '+src),out=[];for(const [k,v] of Object.entries(stage2Test.repository.snapshot()))if(k.startsWith('log:'))for(const e of v||[])if(f(e))out.push([k.slice(4),e.startTime,e.durationMin,!!e.locked]);return out.sort((a,b)=>a[0].localeCompare(b[0]));},pred);

  // 1. Rules: written 6 months ahead, locked if the rule says so; other rules are proposals that far.
  const sleep=await S(()=>PersonalOSSpirit.saveRule({text:'Sleep at 23:00 for 8 hours',activityId:'sleep',days:[0,1,2,3,4,5,6],start:'23:00',minutes:480,auto:true,lock:true,createdAt:'2026-11-01T12:00:00.000Z'}).id);
  await S(()=>PersonalOSSpirit.saveRule({text:'Read at 7 on Thursdays',activityId:'read',days:[4],start:'19:00',minutes:60,createdAt:'2026-11-01T12:00:00.000Z'}));
  assert.equal(await S(()=>PersonalOSSpirit.autoAdd()),183);
  let sl=await all(`e.spiritRule==='${sleep}'`);assert.equal(sl.length,183);assert.deepEqual(sl[0],['2026-11-10','23:00',480,true]);assert.equal(sl.at(-1)[0],'2027-05-11','six months out');
  assert.deepEqual(await S(()=>PersonalOSSpirit.dayInfo('2026-12-10').proposals.map(p=>p.label+' '+p.startTime)),['Reading 19:00'],'a month out: the Thursday reading shows as a proposal');
  assert.deepEqual(await S(()=>PersonalOSSpirit.dayInfo('2027-05-06').proposals.map(p=>p.label)),['Reading'],'and six months out');
  console.log('PASS rules that add without asking are written 6 months ahead (locked when the rule says so); other rules are proposals up to 6 months ahead');

  // 2. A rule edited: untouched entries follow it, locked ones too; one you changed or confirmed stays.
  await S(()=>{const app=stage2Test.app(),r=stage2Test.repository;
   app.set('log:2026-12-01',(r.read('log:2026-12-01')||[]).map(e=>e.activityId==='sleep'?{...e,durationMin:420,requestedDurationMin:420}:e));
   app.set('log:2026-12-02',(r.read('log:2026-12-02')||[]).map(e=>e.activityId==='sleep'?{...e,pending:false}:e));});
  await S(id=>PersonalOSSpirit.saveRule({...PersonalOSSpirit.rules().find(r=>r.id===id),start:'22:30'}),sleep);await S(()=>PersonalOSSpirit.autoAdd());
  sl=await all(`e.spiritRule==='${sleep}'`);assert.equal(sl.length,183);
  assert.deepEqual(sl.filter(x=>x[1]!=='22:30'),[['2026-12-01','23:00',420,true],['2026-12-02','23:00',480,true]],'only the edited and the confirmed ones stay at 23:00');
  assert.deepEqual(sl.find(x=>x[0]==='2027-03-15'),['2027-03-15','22:30',480,true],'the others follow, still locked');
  await S(id=>PersonalOSSpirit.deleteRule(id),sleep);
  assert.deepEqual(await all(`e.activityId==='sleep'`),[['2026-12-01','23:00',420,true],['2026-12-02','23:00',480,true]],'deleted: the untouched ones go, yours stay');
  console.log('PASS a changed or deleted rule takes its untouched entries with it, locked ones too; entries you changed or confirmed stay');

  // 3. Calendars: known activities are added by themselves 6 months ahead, the rest stay proposals.
  const calId=await S(async()=>{const r=PersonalOSSpirit.saveRule({kind:'calendar',name:'Work',ics:'https://calendar.example.com/x.ics',activityId:null,lock:true,text:'Events from "Work"'});await PersonalOSSpirit.refreshCalendars({force:true});return r.id;});
  const key=await S(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.find(p=>p.title==='Stand-up').key);
  assert.equal((await S(k=>PersonalOSSpirit.acceptCalendarEvent('2026-11-10',k,'meet'),key)).ok,true,'you choose Meetings for a Stand-up once');
  const added=await S(()=>PersonalOSSpirit.autoAddCalendar());
  let su=await all(`/Stand-up/.test(e.note||'')`);
  // Spirit's own 10-minute calendar job may add some of them first, so count what is there, not what this call added.
  assert.ok(su.length>=125&&added<=su.length,'every weekday stand-up for 6 months: '+su.length+' ('+added+' by this call)');assert.deepEqual(su.find(x=>x[0]==='2026-12-10'),['2026-12-10','09:30',15,true],'a month out, locked');
  assert.deepEqual(await all(`/Gym class/.test(e.note||'')`),[['2026-11-10','18:00',60,true]],'"Gym class" names Gym');
  assert.deepEqual(await all(`/Dentist/.test(e.note||'')`),[],'Dentist: activity unknown');
  assert.deepEqual(await S(()=>PersonalOSSpirit.dayInfo('2026-12-10').proposals.map(p=>(p.title||p.label)+' '+p.startTime)),['Dentist 14:00','Reading 19:00'],'so it is a proposal on its day, a month ahead');
  assert.equal(await S(()=>PersonalOSSpirit.autoAddCalendar()),0,'added once');
  const size=await S(()=>{const rows=[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritState'&&/:decisions:/.test(r.id));return Math.max(0,...rows.map(r=>JSON.stringify(r.payload).length));});
  assert.ok(size<40000,'six months of "already added" marks stay small in the synced record: '+size+' bytes');
  console.log('PASS calendar events whose activity Spirit knows are added 6 months ahead (locked as the calendar says); the others are proposals on their day');

  // 4. The calendar changes: untouched entries follow (moved, cancelled); one you changed stays and gets a notice.
  await S(()=>{const app=stage2Test.app(),r=stage2Test.repository;app.set('log:2026-12-11',(r.read('log:2026-12-11')||[]).map(e=>/Stand-up/.test(e.note||'')?{...e,durationMin:30,requestedDurationMin:30}:e));});
  feed=cal(standup('1000'),dentist);
  await S(async()=>{await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.followCalendars();PersonalOSSpirit.autoAddCalendar();});
  su=await all(`/Stand-up/.test(e.note||'')`);
  assert.deepEqual(su.filter(x=>x[1]!=='10:00'),[['2026-11-10','09:30',15,true],['2026-12-11','09:30',30,true]],'all moved to 10:00 except the one you accepted yourself and the one you changed');
  assert.equal(su.filter(x=>x[0]==='2026-12-11').length,1,'no second stand-up that day');
  assert.deepEqual(su.find(x=>x[0]==='2027-01-05'),['2027-01-05','10:00',15,true]);
  assert.deepEqual(await all(`/Gym class/.test(e.note||'')`),[],'cancelled: taken out');
  const d11=await S(()=>{const i=PersonalOSSpirit.dayInfo('2026-12-11');return {notices:i.notices.map(n=>n.kind+': '+n.text),proposals:i.proposals.map(p=>(p.title||p.label)+' '+p.startTime)};});
  assert.deepEqual(d11,{notices:['calendar-gone: Stand-up is no longer in your calendar.'],proposals:['Stand-up 10:00']},'the one you changed: a notice on its day, and its new time is a proposal (no duplicate)');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS entries Spirit added from a calendar follow it when events move or are cancelled; ones you accepted or changed get a notice instead');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
