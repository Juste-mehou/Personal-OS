// Spirit reads other calendars (v0.9.30), in the built app with the clock fixed on Tuesday
// 2026-11-10 08:00 New York and a stand-in backend answering the calendar-feed function:
// a calendar is set up in Spirit › Rules; its next 7 days of timed events become proposals; accepting
// adds a locked planned entry tagged [Calendar · name]; a moved event offers Update, a cancelled one
// Remove; feed errors are shown plainly; the address never reaches the journal.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const taxonomy=[node('office','Office','work',0,node('meet','Meetings','work',1),node('work','Work','work',1)),node('self','Self','self',0,node('gym','Gym','self',1))];
const choose=async(loc,label,text,name)=>{await loc.getByLabel(label,{exact:true}).fill(text);await loc.getByRole('option',{name:new RegExp('^'+name)}).click();};
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const feed1=cal(['UID:dentist','DTSTART;TZID=America/New_York:20261110T140000','DTEND;TZID=America/New_York:20261110T150000','SUMMARY:Dentist'],
 ['UID:standup','DTSTART;TZID=America/New_York:20261006T093000','DTEND;TZID=America/New_York:20261006T094500','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','SUMMARY:Stand-up'],
 ['UID:gym','DTSTART;TZID=America/New_York:20261110T180000','DTEND;TZID=America/New_York:20261110T190000','SUMMARY:Gym class'],
 ['UID:holiday','DTSTART;VALUE=DATE:20261111','DTEND;VALUE=DATE:20261112','SUMMARY:Veterans Day']);
const feed2=cal(['UID:standup','DTSTART;TZID=America/New_York:20261006T093000','DTEND;TZID=America/New_York:20261006T094500','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','EXDATE;TZID=America/New_York:20261110T093000','SUMMARY:Stand-up'],
 ['UID:dentist','DTSTART;TZID=America/New_York:20261110T160000','DTEND;TZID=America/New_York:20261110T170000','SUMMARY:Dentist']);
const SECRET='https://calendar.google.com/calendar/ical/me%40example.com/private-abc123/basic.ics';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],asked=[];let feed=feed1,fail=null;page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url();
   if(u.endsWith('/functions/v1/calendar-feed')){const b=r.request().postDataJSON();asked.push({url:b.url,auth:r.request().headers().authorization});
    return fail?r.fulfill({status:502,json:{error:fail}}):r.fulfill({json:{ics:feed}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async({taxonomy})=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('reference-calendars',[{id:'c1',name:'Work calendar',url:'https://calendar.google.com/calendar/embed?src=x'},{id:'c2',name:'Outlook',url:'https://outlook.office365.com/owa/calendar/abc@example.com/def123/calendar.html'}]);await stage2Test.repository.flush();
   const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};t.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};},{taxonomy});

  // Set it up from Spirit › Rules: the calendar from "Other calendars" is offered.
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));const shell=page.locator('.sp-shell');
  await shell.locator('[data-fold=calendars]>summary').click();
  await shell.getByText('Saved in the old Other calendars list, not read by Spirit yet.').first().waitFor();
  await shell.locator('.sp-item',{hasText:'Outlook'}).getByRole('button',{name:'Read its events'}).click();
  assert.equal(await shell.getByLabel('Private iCal address').inputValue(),'https://outlook.office365.com/owa/calendar/abc@example.com/def123/calendar.ics','Outlook web link turned into its ICS address');
  await shell.getByRole('button',{name:'Cancel'}).click();
  await shell.locator('.sp-item',{hasText:'Work calendar'}).getByRole('button',{name:'Read its events'}).click();
  await shell.getByLabel('Private iCal address').fill(SECRET);assert.equal(await shell.locator('.sp-rule-form .pos-activity-picker').getAttribute('data-value'),'','the default activity is optional');assert.equal(await shell.getByLabel('Default activity').getAttribute('placeholder'),'Let Spirit choose for each event');
  await shell.getByRole('button',{name:'Save and read'}).click();
  await shell.getByText(/read at .*timed events ahead/).waitFor({timeout:20000});
  assert.equal(asked.at(-1).url,SECRET);assert.equal(asked.at(-1).auth,'Bearer token-1');

  // Proposals for today: stand-up and dentist; the all-day holiday tomorrow is not proposed.
  const props=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.map(p=>p.startTime+' '+p.title+' ['+(p.activityId||'none')+' '+(p.guessedBy||'-')+']'+(p.locked?' locked':'')));
  assert.deepEqual(props,['09:30 Stand-up [none -] locked','14:00 Dentist [none -] locked','18:00 Gym class [gym name] locked']);
  assert(!(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-11').proposals.some(p=>p.title==='Veterans Day'))));
  await page.getByRole('tab',{name:'Daily schedule'}).click();
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:/Spirit/}).click();
  await strip.getByText('From calendar "Work calendar" · locked · matched by name').waitFor();
  assert(await strip.getByRole('button',{name:'Add Stand-up at 9:30 AM'}).isDisabled(),'no activity yet: Add waits for a choice');
  await choose(strip,'Activity for Stand-up','meet','Meetings');await strip.getByRole('button',{name:'Add Stand-up at 9:30 AM'}).click();
  await choose(strip,'Activity for Dentist','meet','Meetings');await strip.getByRole('button',{name:'Add Dentist at 2 PM'}).click();
  await strip.getByRole('button',{name:'Not now: Gym class at 6 PM'}).click();
  // Learned: tomorrow's stand-up comes with Meetings already chosen, synced in the calendar's rule.
  const tomorrow=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-11').proposals.filter(p=>p.title==='Stand-up').map(p=>p.activityId+' '+p.guessedBy));
  assert.deepEqual(tomorrow,['meet learned']);
  // The open window can be moved by its grip and stays open.
  const box=await strip.boundingBox(),grip=strip.locator('.sp-day-grip'),g=await grip.boundingBox();
  await page.mouse.move(g.x+20,g.y+5);await page.mouse.down();for(let i=1;i<=6;i++)await page.mouse.move(g.x+20-30*i,g.y+5+20*i);await page.mouse.up();
  const moved=await strip.boundingBox();assert(Math.abs(moved.x-(box.x-180))<4&&Math.abs(moved.y-(box.y+120))<4,JSON.stringify({box,moved}));
  assert.equal(await strip.getByRole('button',{name:/Spirit/}).getAttribute('aria-expanded'),'true','still open after moving');
  await page.evaluate(()=>{localStorage.removeItem('pos:spirit:place:pill');});
  const day=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').map(e=>[e.startTime,e.durationMin,e.locked,e.pending,e.note]));
  assert.deepEqual(day,[['09:30',15,true,true,'[Calendar · Work calendar] Stand-up'],['14:00',60,true,true,'[Calendar · Work calendar] Dentist']]);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.length),0,'accepted events are not proposed again');
  console.log(`PASS ${phone?'phone':'desktop'} calendar events become proposals with an activity per event (chosen, matched by name, then remembered); accepting adds locked entries tagged with the calendar; the open window moves by its grip`);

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
 }}
 // When the time is already taken: same event (link), replace it, move it after, or another time.
 {const feed3=cal(['UID:sync','DTSTART;TZID=America/New_York:20261110T093000','DTEND;TZID=America/New_York:20261110T100000','SUMMARY:Team sync'],
   ['UID:board','DTSTART;TZID=America/New_York:20261110T110000','DTEND;TZID=America/New_York:20261110T120000','SUMMARY:Board meeting'],
   ['UID:doctor','DTSTART;TZID=America/New_York:20261110T130000','DTEND;TZID=America/New_York:20261110T140000','SUMMARY:Doctor'],
   ['UID:lunch','DTSTART;TZID=America/New_York:20261110T150000','DTEND;TZID=America/New_York:20261110T160000','SUMMARY:Lunch with Ana']);
  const en=(id,a,t,d)=>({id,activityId:a,startTime:t,durationMin:d,requestedDurationMin:d,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-09T12:00:00.000Z'});
  const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',r=>r.request().url().endsWith('/functions/v1/calendar-feed')?r.fulfill({json:{ics:feed3}}):r.fulfill({status:503,json:{}}));
  await page.clock.install({time:new Date('2026-11-10T07:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async({taxonomy,day})=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('log:2026-11-10',day);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();
   const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};
   PersonalOSSpirit.saveRule({kind:'calendar',name:'Work calendar',ics:'https://calendar.example.com/x.ics',activityId:'meet',lock:true,text:'Events from "Work calendar"'});await PersonalOSSpirit.refreshCalendars({force:true});},
   {taxonomy,day:[en('w1','meet','09:30',30),en('x','work','11:00',90),en('y','work','13:00',30),en('z','gym','15:00',120)]});
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:/Spirit/}).click();
  await strip.getByText('Already at that time: Meetings (9:30',{exact:false}).waitFor();
  await strip.getByRole('button',{name:'Same event: Team sync is the Meetings entry'}).click();
  await strip.getByRole('button',{name:'Replace Work with Board meeting'}).click();
  await strip.getByRole('button',{name:'Add Doctor and move Work after it'}).click();
  await strip.getByRole('button',{name:'Add Lunch with Ana at another time'}).click();await strip.getByLabel('Other time for Lunch with Ana').fill('17:30');await strip.getByRole('button',{name:/^✓ Add at 5:30\s?PM$/}).click();
  const day=await page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-10'),'06:30').map(r=>[r.entry.id.length>8?r.entry.note:r.entry.id,stage2Test.Kernel.formatTime(r.startMin),stage2Test.Kernel.formatTime(r.endMin),r.entry.calendarKey||'']));
  assert.deepEqual(day,[['w1','09:30','10:00','sync'],['[Calendar · Work calendar] Board meeting','11:00','12:00','board'],['[Calendar · Work calendar] Doctor','13:00','14:00','doctor'],['y','14:00','14:30',''],
   ['z','15:00','17:00',''],['[Calendar · Work calendar] Lunch with Ana','17:30','18:30','lunch']],JSON.stringify(day));
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.length),0);
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  console.log('PASS when the time is taken: "Same event" links the entry, "Replace it" swaps it, "Move it after" shifts it, "Other time…" places the event elsewhere');}
 }finally{await browser.close();}
})().catch(x=>{console.error(x);process.exit(1);});
