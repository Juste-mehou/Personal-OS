// Spirit reads other calendars (v0.9.30), in the built app with the clock fixed on Tuesday
// 2026-11-10 08:00 New York and a stand-in backend answering the calendar-feed function:
// a calendar is set up in Spirit › Rules; its next 7 days of timed events become proposals; accepting
// adds a locked planned entry tagged [Calendar · name]; a moved event offers Update, a cancelled one
// Remove; feed errors are shown plainly; the address never reaches the journal.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level)=>({id,label,bucket,color:'#378ADD',level,archived:false,children:[]});
const taxonomy=[node('meet','Meetings','work',0),node('work','Work','work',0)];
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const feed1=cal(['UID:dentist','DTSTART;TZID=America/New_York:20261110T140000','DTEND;TZID=America/New_York:20261110T150000','SUMMARY:Dentist'],
 ['UID:standup','DTSTART;TZID=America/New_York:20261006T093000','DTEND;TZID=America/New_York:20261006T094500','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','SUMMARY:Stand-up'],
 ['UID:holiday','DTSTART;VALUE=DATE:20261111','DTEND;VALUE=DATE:20261112','SUMMARY:Veterans Day']);
const feed2=cal(['UID:standup','DTSTART;TZID=America/New_York:20261006T093000','DTEND;TZID=America/New_York:20261006T094500','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','EXDATE;TZID=America/New_York:20261110T093000','SUMMARY:Stand-up'],
 ['UID:dentist','DTSTART;TZID=America/New_York:20261110T160000','DTEND;TZID=America/New_York:20261110T170000','SUMMARY:Dentist']);
const SECRET='https://calendar.google.com/calendar/ical/me%40example.com/private-abc123/basic.ics';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],asked=[];let feed=feed1,fail=null;page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url();
   if(u.endsWith('/functions/v1/calendar-feed')){const b=r.request().postDataJSON();asked.push({url:b.url,auth:r.request().headers().authorization});
    return fail?r.fulfill({status:502,json:{error:fail}}):r.fulfill({json:{ics:feed}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async({taxonomy})=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('reference-calendars',[{id:'c1',name:'Work calendar',url:'https://calendar.google.com/calendar/embed?src=x'}]);await stage2Test.repository.flush();
   const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};},{taxonomy});

  // Set it up from Spirit › Rules: the calendar from "Other calendars" is offered.
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));const shell=page.locator('.sp-shell');
  await shell.getByText('In Other calendars, not read by Spirit yet.').waitFor();await shell.getByRole('button',{name:'Read its events'}).click();
  await shell.getByLabel('Private iCal address').fill(SECRET);await shell.getByRole('button',{name:'Save and read'}).click();
  await shell.getByText('Choose the activity its events go under.').waitFor();
  await shell.getByLabel('Activity').selectOption('meet');await shell.getByRole('button',{name:'Save and read'}).click();
  await shell.getByText(/read at .*timed events ahead/).waitFor({timeout:20000});
  assert.equal(asked.at(-1).url,SECRET);assert.equal(asked.at(-1).auth,'Bearer token-1');

  // Proposals for today: stand-up and dentist; the all-day holiday tomorrow is not proposed.
  const props=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.map(p=>p.startTime+' '+p.title+' '+p.label+(p.locked?' locked':'')));
  assert.deepEqual(props,['09:30 Stand-up Meetings locked','14:00 Dentist Meetings locked']);
  assert(!(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-11').proposals.some(p=>p.title==='Veterans Day'))));
  await page.getByRole('tab',{name:'Daily schedule'}).click();
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:/Spirit/}).click();
  await strip.getByText('From calendar "Work calendar" as Meetings · locked').first().waitFor();
  await strip.getByRole('button',{name:'Add Dentist at 2 PM'}).click();await strip.getByRole('button',{name:'Add Stand-up at 9:30 AM'}).click();
  const day=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').map(e=>[e.startTime,e.durationMin,e.locked,e.pending,e.note]));
  assert.deepEqual(day,[['09:30',15,true,true,'[Calendar · Work calendar] Stand-up'],['14:00',60,true,true,'[Calendar · Work calendar] Dentist']]);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.length),0,'accepted events are not proposed again');
  console.log(`PASS ${phone?'phone':'desktop'} a calendar set up in Spirit › Rules turns its next timed events into proposals; accepting adds locked planned entries tagged with the calendar`);

  // The calendar changes: the dentist moved, today's stand-up was cancelled.
  feed=feed2;await page.evaluate(()=>PersonalOSSpirit.refreshCalendars({force:true}));
  const notices=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.map(n=>(n.kind+': '+n.text).replace(/\s/g,' ')));
  assert(notices.includes('calendar-moved: Dentist moved to 4 PM–5 PM (it is at 2 PM–3 PM in your day).'),notices.join('\n'));
  assert(notices.includes('calendar-gone: Stand-up is no longer in your calendar.'),notices.join('\n'));
  await strip.getByRole('button',{name:'Update'}).click();await strip.getByRole('button',{name:'Remove'}).click();
  const after=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').map(e=>[e.startTime,e.durationMin,e.note]));
  assert.deepEqual(after,[['16:00',60,'[Calendar · Work calendar] Dentist']]);
  console.log(`PASS ${phone?'phone':'desktop'} a moved event is updated and a cancelled one removed, on request`);

  // Errors are explained; the private address never reaches the synced journal.
  fail='The calendar address answered 404 (check the address; secret addresses change when reset).';await page.evaluate(()=>PersonalOSSpirit.refreshCalendars({force:true}));
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));await shell.getByText(/answered 404/).waitFor();
  const journal=await page.evaluate(()=>Object.values(stage2Test.repository.read('spirit-journal-v1')).flatMap(r=>r.items.map(i=>i.text)));
  assert(journal.some(x=>x.startsWith('Could not read calendar "Work calendar"'))&&journal.some(x=>x.startsWith('Read calendar "Work calendar"')),journal.join('\n'));
  assert(!JSON.stringify(journal).includes('private-abc123'),'the address never reaches the journal');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(`PASS ${phone?'phone':'desktop'} feed errors are shown plainly in Rules; the private address is never written to the journal`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(x=>{console.error(x);process.exit(1);});
