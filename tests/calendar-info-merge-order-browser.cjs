// Calendar events' details, the same event in two calendars, and days ahead in time order (v0.9.153), in
// the built app with the clock fixed on Tuesday 2026-11-10 08:00 New York and a stand-in backend serving
// two calendar feeds, "Work" and "Personal".
// 1. An entry for a calendar event keeps the meeting's details as last read (the invite's text as plain
//    text, where to join, where, the organizer and who is invited); its ⤢ editor shows them above the
//    notes, read-only, with a Join button; a person's ⤢ stays red, since nothing of the owner's is written.
// 2. The same event (same title, capitals and spaces aside, same start and end) in both calendars is one
//    entry linked to both, named after both; it stays while either calendar still has it at that time.
// 3. "Same event" on an entry already linked to a calendar adds the link instead of moving it, so the event
//    it was added for does not come back as a proposal.
// 4. Days after today are put in time order by Spirit, with one Activity line and Undo; an undone day, a day
//    the owner chose to leave, a day a locked entry would change and today itself are left as they are.
// Laptop and phone (the editor's block on a narrow screen).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('office','Office','work',0,node('meet','Meetings','work',1),node('deep','Deep work','work',1)),node('rel','Relationships','rel',0,node('mom','Mom','rel',1))];
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const at=(d,t)=>`;TZID=America/New_York:${d.replace(/-/g,'')}T${t.replace(':','')}00`;
const ev=(uid,title,d,s,e,...more)=>['UID:'+uid,'DTSTART'+at(d,s),'DTEND'+at(d,e),'SUMMARY:'+title,...more];
const SYNC_DESC='DESCRIPTION:<b>Agenda</b><br>1. Budget<br>2. Hiring<br><a href="https://docs.example.com/plan">The plan</a><br><br>-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-<br>Join with Google Meet: <a href="https://meet.google.com/abc-defg-hij">https://meet.google.com/abc-defg-hij</a><br>-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-';
const sync=ev('w-sync','Project sync','2026-11-10','10:00','11:00',SYNC_DESC,'LOCATION:Room 4','X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij',
 'ORGANIZER;CN=Ada Lovelace:mailto:ada@example.com','ATTENDEE;CN=Ada Lovelace;PARTSTAT=ACCEPTED:mailto:ada@example.com','ATTENDEE;CN=Bob Stone;PARTSTAT=TENTATIVE:mailto:bob@example.com','ATTENDEE;PARTSTAT=NEEDS-ACTION:mailto:carl@example.com');
const lunch=ev('p-lunch','Lunch with Mom','2026-11-10','12:30','13:30','LOCATION:Café Olga','DESCRIPTION:Her treat this time\\nBring the photos');
const reviewW=ev('w-review','Design review','2026-11-13','14:00','15:00','DESCRIPTION:Teams meeting\\nJoin: https://teams.microsoft.com/l/meetup-join/19%3ameeting_x/0?context=y');
const reviewP=ev('p-review','design  Review','2026-11-13','14:00','15:00','DESCRIPTION:Personal copy');
const client=ev('w-client','Client call','2026-11-16','10:00','11:00');
const prep=ev('p-prep','Client prep','2026-11-16','10:30','11:00');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  const feeds={work:cal(sync,reviewW,client),personal:cal(lunch,reviewP,prep)};
  await page.route('https://proj.supabase.co/**',r=>{const u=r.request().url();if(!u.endsWith('/functions/v1/calendar-feed'))return r.fulfill({status:503,json:{message:'offline in test'}});
   const which=/personal/.test(r.request().postDataJSON().url)?'personal':'work';return r.fulfill({json:{ics:feeds[which]}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});await stage2Test.repository.flush();
   const tr=stage2Test.sync.transport;tr.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};tr.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};
   const A=PersonalOSSpirit.Agenda.conf();A.off.order=true;A.off.calendars=true;},TAX);
  const S=(f,a)=>page.evaluate(f,a),read=k=>S(k=>stage2Test.repository.read(k),k);
  const day=async d=>(await read('log:'+d))||[];
  const titles=d=>S(d=>PersonalOSSpirit.dayInfo(d).proposals.filter(p=>p.source==='calendar').map(p=>p.title),d);

  // 1. Two calendars, Work first. Spirit adds what it knows and keeps the meetings' details on the entries.
  await S(async()=>{PersonalOSSpirit.saveRule({kind:'calendar',name:'Work',ics:'https://calendar.example.com/work.ics',activityId:'meet',lock:true,text:'Events from "Work"',createdAt:'2026-11-01T12:00:00.000Z'});
   PersonalOSSpirit.saveRule({kind:'calendar',name:'Personal',ics:'https://calendar.example.com/personal.ics',activityId:null,lock:true,text:'Events from "Personal"',createdAt:'2026-11-02T12:00:00.000Z'});
   await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.followCalendars();PersonalOSSpirit.autoAddCalendar();PersonalOSSpirit.keepCalendarInfo();});
  const today=await day('2026-11-10'),syncE=today.find(e=>/Project sync/.test(e.note||'')),lunchE=today.find(e=>/Lunch with Mom/.test(e.note||''));
  assert.ok(syncE&&lunchE,'both of today\'s events were added: '+JSON.stringify(today.map(e=>e.note)));
  const info=syncE.calendarInfo;
  assert.deepEqual(info.join,{url:'https://meet.google.com/abc-defg-hij',service:'Google Meet'},'where to join, from the conference property');
  assert.equal(info.location,'Room 4');assert.deepEqual(info.organizer,{name:'Ada Lovelace',email:'ada@example.com'});assert.deepEqual(info.calendars,['Work']);assert.equal(info.title,'Project sync');
  assert.deepEqual(info.attendees.map(a=>[a.name,a.email,a.status]),[['Ada Lovelace','ada@example.com','accepted'],['Bob Stone','bob@example.com','tentative'],['','carl@example.com','needs-action']]);
  assert.equal(info.description,'Agenda\n1. Budget\n2. Hiring\nThe plan (https://docs.example.com/plan)\n\nJoin with Google Meet: https://meet.google.com/abc-defg-hij','the invite\'s HTML as plain text, its separator lines gone: '+JSON.stringify(info.description));
  assert.equal(lunchE.activityId,'mom','"Lunch with Mom" names Mom');assert.equal(lunchE.calendarInfo.description,'Her treat this time\nBring the photos');assert.equal(lunchE.calendarInfo.join,null,'no meeting link, no Join');
  assert.ok(!lunchE.longNote&&!lunchE.relationshipNote,'nothing is written in the owner\'s notes');
  assert.equal(await S(()=>PersonalOSSpirit.keepCalendarInfo()),0,'written once: nothing changes on the next turn');

  // The ⤢ editor shows them above the notes; a person's ⤢ stays red.
  const row=id=>page.locator('#entryrow-'+id),dialog=page.getByRole('dialog',{name:'Activity notes editor'});
  await row(lunchE.id).waitFor();
  assert.equal(await row(lunchE.id).locator('.pos-activity-notes').evaluate(b=>b.classList.contains('needs-notes')),true,'the person\'s ⤢ is still red: the calendar\'s details are not notes');
  await row(syncE.id).locator('.pos-activity-notes').click();await dialog.waitFor();
  const block=dialog.getByRole('region',{name:'From the calendar'});await block.waitFor();
  assert.equal(await block.locator('.an-cal-head span').textContent(),'Work');
  const join=block.getByRole('link',{name:'Join Google Meet'});
  assert.equal(await join.getAttribute('href'),'https://meet.google.com/abc-defg-hij');assert.equal(await join.getAttribute('target'),'_blank');assert.equal(await join.getAttribute('rel'),'noopener noreferrer');
  assert.match(await block.innerText(),/Where Room 4/);assert.match(await block.innerText(),/Organizer Ada Lovelace \(ada@example\.com\)/);
  assert.equal(await block.locator('.an-cal-people summary').textContent(),'3 people invited · 1 said yes');
  await block.locator('.an-cal-people summary').click();
  assert.deepEqual(await block.locator('.an-cal-people li').allTextContents(),['Ada Lovelace (ada@example.com) · yes','Bob Stone (bob@example.com) · maybe','carl@example.com · no answer yet']);
  assert.equal(await block.locator('.an-cal-desc a').first().getAttribute('href'),'https://docs.example.com/plan','links in the text are links');
  assert.equal(await block.locator('.an-cal-desc b, .an-cal-desc script, .an-cal-desc img').count(),0,'the text is never markup');
  assert.equal(await block.evaluate(b=>!!(b.compareDocumentPosition(b.closest('dialog').querySelector('.pr-editor'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'above the notes');
  assert.equal(await block.evaluate(b=>b.isContentEditable),false,'read-only');
  if(name==='phone'){const box=await join.boundingBox(),vw=page.viewportSize().width;assert.ok(box.x>=0&&box.x+box.width<=vw&&box.width>vw*0.6,'on a phone the Join button spans the block, on screen: '+JSON.stringify(box));}
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});

  // 2. The same event in both calendars is one entry, linked to both.
  let review=(await day('2026-11-13')).filter(e=>/design\s+review/i.test(e.note||''));
  assert.equal(review.length,1,'one entry for the Design review: '+JSON.stringify(review.map(e=>e.note)));
  assert.equal(review[0].note,'[Calendar · Work + Personal] Design review','named after both calendars, the first calendar\'s title');
  assert.equal(review[0].calendarId,(await S(()=>PersonalOSSpirit.rules().find(r=>r.name==='Work').id)));
  assert.deepEqual(review[0].calendarAlso.map(l=>l.calendarKey),['p-review'],'linked to the Personal copy too');
  assert.equal(review[0].calendarInfo.join.service,'Microsoft Teams','the details from the first calendar');assert.deepEqual(review[0].calendarInfo.calendars,['Work','Personal']);
  assert.deepEqual(await titles('2026-11-13'),[],'no second copy in the pill');
  assert.equal(await S(e=>PersonalOSSpirit.placedFrom(e,'2026-11-13'),review[0]),'from your calendars “Work” and “Personal”');
  // Gone from Work: it stays, since Personal still has it. Gone from both: it goes.
  feeds.work=cal(sync,client);
  await S(async()=>{await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.followCalendars();PersonalOSSpirit.autoAddCalendar();});
  review=(await day('2026-11-13')).filter(e=>/design\s+review/i.test(e.note||''));
  assert.equal(review.length,1,'still there while Personal has it');assert.deepEqual(await titles('2026-11-13'),[],'and not proposed again');
  assert.deepEqual(await S(()=>PersonalOSSpirit.dayInfo('2026-11-13').notices.filter(n=>/calendar/.test(n.kind)).map(n=>n.kind)),[],'no "no longer in your calendar" notice');
  feeds.personal=cal(lunch,prep);
  await S(async()=>{await PersonalOSSpirit.refreshCalendars({force:true});PersonalOSSpirit.followCalendars();});
  assert.equal((await day('2026-11-13')).filter(e=>/design\s+review/i.test(e.note||'')).length,0,'gone from both calendars: taken out');

  // 3. "Same event" on an entry already linked keeps its link and gains the other.
  const clientE=(await day('2026-11-16')).find(e=>/Client call/.test(e.note||''));assert.ok(clientE,'Client call added');
  const prepKey=await S(()=>PersonalOSSpirit.dayInfo('2026-11-16').proposals.find(p=>p.title==='Client prep')?.key);assert.equal(prepKey,'p-prep','Client prep overlaps it, so it is proposed');
  assert.equal((await S(({k,id})=>PersonalOSSpirit.linkCalendarEvent('2026-11-16',k,id),{k:prepKey,id:clientE.id})).ok,true);
  const linked=(await day('2026-11-16')).find(e=>e.id===clientE.id);
  assert.equal(linked.calendarKey,'w-client','the link it had stays');assert.deepEqual(linked.calendarAlso.map(l=>l.calendarKey),['p-prep'],'the other is added');
  assert.deepEqual(await titles('2026-11-16'),[],'neither event comes back as a proposal');

  // 4. Days ahead in time order.
  const L=(id,a,t,x={})=>({id,activityId:a,startTime:t,durationMin:60,requestedDurationMin:60,locked:true,pending:true,note:null,cost:null,loggedAt:'2026-11-09T12:00:00.000Z',...x});
  const mixed=p=>[L(p+'-b','meet','14:00'),L(p+'-a','meet','09:00'),L(p+'-f','deep',null,{locked:false,startTime:null}),L(p+'-c','deep','11:00')];
  await S(async ({rows,d22})=>{const app=stage2Test.app();for(const d of ['2026-11-10','2026-11-20','2026-11-21','2026-11-22','2026-11-23'])app.set('log:'+d,[...(stage2Test.repository.read('log:'+d)||[]).filter(e=>!/^q/.test(e.id)),...rows.map(e=>({...e,id:e.id.replace('x',d.slice(-2))}))]);
   /* 11-22: in time order, the locked entry without a time of its own would move from 3 PM to 4:30 PM: left for the strip. */
   app.set('log:2026-11-22',d22);
   app.set('log-index',[...new Set([...(stage2Test.repository.read('log-index')||[]),'2026-11-20','2026-11-21','2026-11-22','2026-11-23'])].sort());await stage2Test.repository.flush();
   PersonalOSSpirit.memory.decisions.dismissed['2026-11-21']={'order:q21-b':true};},{rows:mixed('qx'),d22:[L('q22-b','meet','14:00'),L('q22-l','meet',null),L('q22-a','deep','13:30',{durationMin:120,requestedDurationMin:120})]});
  const ids=async d=>(await day(d)).map(e=>e.id).filter(id=>/^q/.test(id));
  const before22=await ids('2026-11-22');
  assert.equal(await S(()=>PersonalOSSpirit.orderAhead()),2,'two days put in order (the 20th and the 23rd)');
  assert.deepEqual(await ids('2026-11-20'),['q20-a','q20-f','q20-c','q20-b'],'9:00, then what follows it, 11:00, 2 PM');
  assert.deepEqual(await ids('2026-11-23'),['q23-a','q23-f','q23-c','q23-b']);
  assert.deepEqual(await ids('2026-11-10'),['q10-b','q10-a','q10-f','q10-c'],'today is left as it is');
  assert.deepEqual(await ids('2026-11-21'),['q21-b','q21-a','q21-f','q21-c'],'a day you chose to leave stays as it is');
  assert.deepEqual(await ids('2026-11-22'),before22,'a locked entry would change: left for the strip');
  const plan=await S(()=>stage2Test.Kernel.plan(stage2Test.repository.read("log:2026-11-20"),"06:30").map(r=>[r.entry.id,stage2Test.Kernel.formatTime(r.startMin)]));
  assert.deepEqual(plan,[['q20-a','09:00'],['q20-f','10:00'],['q20-c','11:00'],['q20-b','14:00']],'every time as before, the flowing entry right after the one above it');
  const line=await S(()=>PersonalOSSpirit.journalItems().find(x=>/ahead in time order/.test(x.text)));
  assert.match(line.text,/^Put 2 days ahead in time order: 2026-11-20: Meetings 9\sAM, Deep work 11\sAM, Meetings 2\sPM; 2026-11-23: /,line.text);
  assert.ok(line.data?.undo,'with Undo');
  assert.equal(await S(()=>PersonalOSSpirit.orderAhead()),0,'nothing more to do');
  assert.equal(await S(id=>PersonalOSSpirit.undoBatch(id),line.data.undo),true);
  assert.deepEqual(await ids('2026-11-20'),['q20-b','q20-a','q20-f','q20-c'],'undone: as it was');
  assert.equal(await S(()=>PersonalOSSpirit.orderAhead()),0,'and Spirit leaves the undone days as you have them');
  assert.deepEqual(await ids('2026-11-20'),['q20-b','q20-a','q20-f','q20-c']);
  assert.equal(await S(()=>PersonalOSSpirit.JOBS.some(j=>j.id==='order')),true,'a job of its own in Coming up');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(`PASS ${name} a calendar event's details (text, Join, where, who) are kept on its entry and shown above the notes in its ⤢, read-only; the same event in two calendars is one entry linked to both, kept while either has it; "Same event" adds a link; days ahead are put in time order with Undo, today and days you left untouched`);
  await ctx.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
