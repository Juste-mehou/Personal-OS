// Dragging a Spirit suggestion into the day (v0.9.110), with made-up data, the clock on Wednesday 2026-11-18 08:00
// New York, the day starting at 06:30: Writing 9 AM 📌 (1h), Meetings (7h, not pinned), Dumb scrolling 5:30 PM 📌,
// Sleep 8:30 PM 🔒. Every suggestion that would add an entry has a ⠿ grip, and dragged into the day it follows
// the rules for dragging an entry: into the interstice nearest the pointer (v0.9.142: above an entry dropped on its
// top half, below it on its bottom half), starting where the entry above ends; at the end below the last entry;
// inside an entry it is held on 1.5 s (cut around it); shortened before a locked entry; never
// pushing a pinned or locked entry later (the chip says why before the release, and nothing changes). Where it
// lands, it is pinned. Then the 📌 beside an entry's time pins and unpins it. On a phone, by touch: the panel that
// covers the day fades away, and an empty day takes it as its first entry.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
const tax=[node('work','Work','work',node('writing','Writing','work'),node('meet','Meetings','work')),node('self','Self','self',node('scroll','Dumb scrolling','self'),node('sleep','Sleep Night','self'),node('read','Reading','self'),node('walk','Walk','self'),node('gym','Gym','self'))];
const E=(id,a,t,m,x={})=>({id,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,pending:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
const DAY=[E('w','writing','09:00',60,{note:'Notes'}),E('m','meet',null,420),E('s','scroll','17:30',90),E('n','sleep','20:30',420,{locked:true})];
const cal=(...ev)=>['BEGIN:VCALENDAR','VERSION:2.0',...ev.flatMap(x=>['BEGIN:VEVENT',...x,'END:VEVENT']),'END:VCALENDAR'].join('\r\n');
const ev=(uid,day,from,to,title)=>[`UID:${uid}`,`DTSTART;TZID=America/New_York:${day}T${from}00`,`DTEND;TZID=America/New_York:${day}T${to}00`,`SUMMARY:${title}`];
const D='2026-11-18';
const pt=(x,y)=>[{x:Math.round(x),y:Math.round(y)}];
/* A finger drags a suggestion's grip to a point; returns what the chip said and how opaque the panel was just before lifting it. */
async function touchDragOn(page,cdp,P,what,to){const grip=P.getByRole('button',{name:'Drag '+what+' into the day'});await grip.scrollIntoViewIfNeeded();if(typeof to==='function')to=await to();
 const g=await grip.boundingBox(),x0=g.x+g.width/2,y0=g.y+g.height/2;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(x0,y0)});
 for(let k=1;k<=8;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(x0+(to.x-x0)*k/8,y0+(to.y-y0)*k/8)});
 await page.waitForTimeout(60);const faded=await page.evaluate(()=>getComputedStyle(document.querySelector('section.sp-day .sp-day-body')).opacity);
 const said=await page.evaluate(()=>document.querySelector('.sp-drop-ghost span')?.textContent.replace(/[\u202f\u00a0]/g,' '));
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(150);return {said,faded};}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 const start=async({phone=false,day=DAY,suggest=true}={})=>{
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York',...(phone?{hasTouch:true,isMobile:true}:{})});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',x=>{if(x.type()==='error'&&!/ERR_CONNECTION|503/.test(x.text()))errors.push('console: '+x.text().slice(0,300));});
  const work=cal(ev('review',D.replace(/-/g,''),'1500','1530','Design review')),personal=cal(ev('dentist',D.replace(/-/g,''),'1300','1400','Dentist'));
  await page.route('https://proj.supabase.co/**',r=>r.request().url().endsWith('/functions/v1/calendar-feed')?r.fulfill({json:{ics:/p\.ics/.test(r.request().postData()||'')?personal:work}}):r.fulfill({status:503,json:{message:'offline in test'}}));
  await page.clock.install({time:new Date('2026-11-18T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos&&window.SpiritDrop);
  await page.evaluate(async([t,day,D])=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});app.set('log:'+D,day);app.set('log-index',[D]);await repo.flush();
   const tr=stage2Test.sync.transport;tr.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};tr.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};},[tax,day,D]);
  if(suggest)await page.evaluate(async D=>{const S=PersonalOSSpirit;
   S.saveRule({text:'Every day, walk at 19:30 for 30 minutes',activityId:'walk',days:[0,1,2,3,4,5,6],start:'19:30',minutes:30,createdAt:'2026-11-01T12:00:00.000Z'});
   S.saveRule({text:'Gym at 17:30 on Wednesdays',activityId:'gym',days:[3],start:'17:30',minutes:60,createdAt:'2026-11-01T12:00:00.000Z'});
   S.memory.decisions.judged[D]={key:'k',at:'2026-11-18T13:00:00.000Z',notes:[{id:'k1',verdict:'breaks',text:'Nothing to read before bed.',rule:'Read every evening',add:{activityId:'read',start:19*60,minutes:120}}]};
   S.saveRule({kind:'calendar',name:'Work',ics:'https://calendar.example.com/w.ics',activityId:'meet',auto:false,text:'Events from "Work"'});
   S.saveRule({kind:'calendar',name:'Personal',ics:'https://calendar.example.com/p.ics',auto:false,text:'Events from "Personal"'});
   await S.refreshCalendars({force:true});
   S.todos.scan();const repo=stage2Test.repository;stage2Test.app().set('log:'+D,repo.read('log:'+D).map(e=>e.id==='w'?{...e,note:'Notes\n[] tidy desk 45m by nov18'}:e));await repo.flush();
   S.todos.scan();const t=S.todos.list().find(x=>x.title==='tidy desk');if(t)S.todos.setActivity(t.id,'writing');},D);
  return {ctx,page};};
 try{
  /* ── Desktop, with the mouse ───────────────────────────────────────────── */
  let {ctx,page}=await start();
  const rows=()=>page.evaluate(D=>stage2Test.repository.read('log:'+D).map(e=>[e.activityId,e.startTime,e.durationMin]),D);
  const full=id=>page.evaluate(([D,id])=>stage2Test.repository.read('log:'+D).find(e=>e.activityId===id),[D,id]);
  const pill=page.getByRole('region',{name:'Spirit for this day'}),toggle=pill.locator('.sp-day-toggle');
  const openPill=async()=>{await toggle.waitFor();if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();await pill.locator('.sp-day-body').waitFor();};
  const chip=()=>page.evaluate(()=>{const g=document.querySelector('.sp-drop-ghost');return g?{state:g.dataset.state,text:g.querySelector('span').textContent.replace(/[\u202f\u00a0]/g,' ')}:null;});
  /* Drags the grip to a point, waits (hold) there, and returns what the chip said just before the release. */
  const drag=async(what,to,{hold=0,release=true}={})=>{const grip=pill.getByRole('button',{name:'Drag '+what+' into the day'});await grip.scrollIntoViewIfNeeded();if(typeof to==='function')to=await to();const g=await grip.boundingBox();
   const x0=g.x+g.width/2,y0=g.y+g.height/2;await page.mouse.move(x0,y0);await page.mouse.down();
   for(let i=1;i<=10;i++)await page.mouse.move(x0+(to.x-x0)*i/10,y0+(to.y-y0)*i/10);
   if(hold){await page.waitForTimeout(hold);await page.mouse.move(to.x+1,to.y);await page.waitForTimeout(80);}
   const said=await chip();if(release){await page.mouse.up();await page.waitForTimeout(150);}return said;};
  const line=()=>page.evaluate(()=>{const b=document.getElementById('pos-gap-line');return b?[b.dataset.before,b.className]:null;});
  /* A point on an entry: fx across, fy down (its top half by default: the interstice above it). */
  const on=async(id,fx=0.5,fy=0.3)=>{await page.evaluate(id=>{const r=document.getElementById('entryrow-'+id),b=r.getBoundingClientRect();if(b.top<180||b.bottom>innerHeight-20)r.scrollIntoView({block:'center'});},id);const b=await page.locator('#entryrow-'+id).boundingBox();return {x:b.x+b.width*fx,y:b.y+b.height*fy};};

  // 1. Every suggestion that would add an entry has a grip; one whose activity is not chosen yet is not draggable.
  await openPill();
  for(const what of ['Walk','Gym','Design review','Dentist','Reading','tidy desk'])assert.equal(await pill.getByRole('button',{name:'Drag '+what+' into the day'}).count(),1,what);
  assert.equal(await pill.getByRole('button',{name:'Drag Dentist into the day'}).getAttribute('aria-disabled'),'true');
  await pill.getByRole('button',{name:'Drag Dentist into the day'}).click({force:true});await pill.getByText('Choose the activity first').first().waitFor();
  await pill.getByRole('button',{name:'Drag Walk into the day'}).click();await pill.getByText(/Drag ⠿ into your day: it goes between the two entries nearest where you drop it/).waitFor();
  console.log('PASS every suggestion that adds an entry has a ⠿ grip (rule, rule whose time is taken, calendar, keep-in-mind, to-do); without an activity it says to choose one; a click says how');

  // 2. The rule's Walk dropped on Meetings: above it, from 10 AM where Writing ends, pinned there; Meetings follows.
  let said=await drag('Walk',()=>on('m'),{release:false});
  assert.deepEqual(said,{state:'ok',text:'Above Meetings · 10 AM – 10:30 AM'},'the chip says where before the release');
  assert.deepEqual(await line(),['m','pos-gap-line'],'a green line above Meetings');
  assert.equal(await page.locator('section.sp-day .sp-day-body').evaluate(el=>getComputedStyle(el).opacity),'0','the panel fades while dragging');
  await page.mouse.up();await page.waitForTimeout(150);
  assert.deepEqual(await rows(),[['writing','09:00',60],['walk','10:00',30],['meet',null,420],['scroll','17:30',90],['sleep','20:30',420]]);
  const walk=await full('walk');assert.ok(walk.spiritRule&&walk.spiritAdded&&walk.pending&&!walk.locked,JSON.stringify(walk));
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','the pill closes on a drop');
  assert.equal(await page.locator('#sp-drop-note').textContent(),'Added Walk 10 AM – 10:30 AM, above Meetings.');
  assert.equal(await page.locator('#entryrow-'+walk.id+' .pos-pin').getAttribute('aria-pressed'),'true','pinned where it landed');
  const journal=await page.evaluate(()=>Object.values(stage2Test.repository.read('spirit-journal-v1')||{}).flatMap(x=>x.items||[]).map(i=>i.text.replace(/[\u202f\u00a0]/g,' ')));
  assert.ok(journal.includes('Added Walk today at 10 AM for 30m, from your rule "Every day, walk at 19:30 for 30 minutes", dropped above Meetings'),journal.join('\n'));
  console.log('PASS a rule\'s proposal dropped on Meetings: above it at 10 AM (where Writing ends), pinned, the journal says so; the pill closes and a note says where');

  // 3. The Gym rule (its time taken) dropped on Dumb scrolling would push it later: refused, nothing moves.
  await openPill();let before=await rows();
  said=await drag('Gym',()=>on('s'),{release:false});
  assert.equal(said.state,'no');assert.equal(said.text,'📌 Not enough room: Gym (1h) would push Dumb scrolling (5:30 PM) later. Drop it somewhere else.');
  assert.deepEqual(await line(),['s','pos-gap-line is-refused'],'the line over Dumb scrolling turns red');
  await page.mouse.up();await page.waitForTimeout(150);
  assert.match(await page.locator('#sp-drop-note').textContent(),/would push Dumb scrolling/);
  assert.deepEqual(await rows(),before,'nothing moved');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true','the panel comes back');assert.equal(await pill.locator('.sp-day-dropping').count()+await page.locator('section.sp-day.sp-day-dropping').count(),0);
  await pill.locator('.sp-day-message',{hasText:'would push Dumb scrolling (5:30 PM) later'}).waitFor();
  console.log('PASS dropped where it would push a pinned entry later: the chip says why before the release; refused, nothing moves, the panel comes back with the reason');

  // 4. Released outside the day, or Escape: nothing changes.
  await drag('Gym',{x:640,y:120});assert.deepEqual(await rows(),before);
  await drag('Gym',()=>on('w'),{release:false});await page.keyboard.press('Escape');await page.mouse.up();await page.waitForTimeout(100);
  assert.deepEqual(await rows(),before);assert.equal(await page.locator('.sp-drop-ghost').count(),0);assert.equal(await page.locator('#pos-gap-line').count(),0);
  // The bottom half of an entry is the interstice under it (v0.9.142): Gym on Dumb scrolling's bottom half would go above Sleep.
  said=await drag('Gym',()=>on('s',0.5,0.75),{release:false});assert.deepEqual(said,{state:'ok',text:'Above Sleep Night · 7 PM – 8 PM'});assert.deepEqual(await line(),['n','pos-gap-line'],'the line above Sleep');
  await page.keyboard.press('Escape');await page.mouse.up();await page.waitForTimeout(100);assert.deepEqual(await rows(),before);
  console.log('PASS released outside the day, or Escape during the drag: nothing changes and nothing is left on screen; an entry\'s bottom half is the interstice under it');

  // 5. Held on Meetings (10:30 AM – 5:30 PM): inside it, Meetings cut around it.
  said=await drag('Gym',()=>on('m',0.5,0.3),{hold:1000,release:false});assert.doesNotMatch(said.text,/Inside Meetings/,'1 s on Meetings: not inside it yet');assert.equal((await line())[0],'m','the line above it still');
  await page.keyboard.press('Escape');await page.mouse.up();await page.waitForTimeout(100);assert.deepEqual(await rows(),before);
  said=await drag('Gym',()=>on('m',0.5,0.5),{hold:1700});
  assert.equal(said.state,'ok');assert.match(said.text,/^Inside Meetings, cut around it · /);
  let r=await rows();assert.deepEqual(r.map(x=>x[0]),['writing','walk','meet','gym','meet','scroll','sleep']);
  const gym=await full('gym');assert.ok(gym.startTime&&gym.durationMin===60&&gym.spiritRule,JSON.stringify(gym));
  assert.equal(r[2][2]+r[4][2],360,'Meetings keeps the rest of its 7h');
  console.log('PASS held 1.5 s on Meetings (not at 1 s): Gym goes inside it, pinned, and Meetings is cut around it ('+gym.startTime+')');

  // 6. The calendar event below the last entry: at the end of the day, after Sleep; it keeps its lock.
  await openPill();
  said=await drag('Design review',async()=>{await page.evaluate(()=>document.getElementById('entryrow-n').scrollIntoView({block:'center'}));const b=await page.locator('#entryrow-n').boundingBox();return {x:b.x+200,y:b.y+b.height+20};});
  assert.deepEqual(said,{state:'ok',text:'At the end of the day · 3:30 AM – 4 AM'});
  const review=await full('meet').then(()=>page.evaluate(D=>stage2Test.repository.read('log:'+D).at(-1),D));
  assert.ok(review.calendarKey&&review.locked&&review.startTime==='03:30'&&review.durationMin===30,JSON.stringify(review));
  console.log('PASS a calendar event dropped below the last entry: at the end of the day (3:30 AM, after Sleep), locked as calendar events are');

  // 7. The keep-in-mind Reading (2h) dropped on Sleep: from 7 PM, shortened to end at Sleep (locked), as any dragged entry.
  await openPill();said=await drag('Reading',()=>on('n'));
  assert.deepEqual(said,{state:'ok',text:'Above Sleep Night, shortened to 1h 30m to end before Sleep Night · 7 PM – 8:30 PM'});
  const read=await full('read');assert.ok(read.startTime==='19:00'&&read.spiritKey==='judge|k1',JSON.stringify(read));
  await openPill();assert.equal(await pill.getByRole('button',{name:'Drag Reading into the day'}).count(),0,'the suggestion is done');
  console.log('PASS a keep-in-mind note\'s Reading dropped on Sleep: 7 PM, shortened to end at 8:30 PM before the locked Sleep; the suggestion goes');

  // 8. The to-do block dropped on Writing (the first entry): at the start of the day, 6:30 AM, before Writing's 9 AM pin.
  said=await drag('tidy desk',()=>on('w',0.85));
  assert.deepEqual(said,{state:'ok',text:'Above Writing · 6:30 AM – 7:15 AM'});
  r=await rows();assert.deepEqual(r[0],['writing','06:30',45]);assert.deepEqual(r[1],['writing','09:00',60]);
  assert.ok((await page.evaluate(D=>stage2Test.repository.read('log:'+D)[0],D)).todoId);
  console.log('PASS a to-do\'s block dropped on the first entry: from the start of the day (6:30 AM), pinned; Writing keeps 9 AM');

  // 9. The 📌 is a switch: pin Meetings' first part where it shows, unpin Writing (it moves up to where the to-do block ends), undo; a locked entry has none.
  const mId=(await page.evaluate(D=>stage2Test.repository.read('log:'+D).find(e=>e.activityId==='meet'&&!e.startTime),D))?.id;
  const sId='w',editorBefore=await page.locator('[data-pos-name][aria-label]').count();
  const meet=page.locator('#entryrow-'+(mId||'m')+' .pos-pin');
  if(mId){assert.equal(await meet.getAttribute('aria-pressed'),'false');await meet.click();
   const pinned=await page.evaluate(([D,id])=>stage2Test.repository.read('log:'+D).find(e=>e.id===id).startTime,[D,mId]);assert.equal(pinned,'10:30');
   assert.equal(await meet.getAttribute('aria-pressed'),'true');assert.match(await page.locator('#pos-split-note').textContent(),/^Pinned Meetings at 10:30 AM: it keeps this time\./);}
  assert.equal(await page.locator('[data-pos-name][aria-label]').count(),editorBefore,'the pin does not open the editor');
  before=await page.evaluate(D=>stage2Test.repository.read('log:'+D),D);
  await page.locator('#entryrow-'+sId+' .pos-pin').click();
  const sNow=await page.evaluate(D=>stage2Test.repository.read('log:'+D).find(e=>e.id==='w'),D);assert.equal(sNow.startTime,null);
  assert.equal((await page.locator('#pos-split-note span').textContent()).replace(/[\u202f\u00a0]/g,' '),'Unpinned Writing: it follows the entry above, so it now starts at 7:15 AM.');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  assert.deepEqual(await page.evaluate(D=>stage2Test.repository.read('log:'+D),D),before,'Undo puts the pin back');
  assert.equal(await page.locator('#entryrow-n .pos-pin').count(),0,'a locked entry keeps its time: no switch');
  console.log('PASS the 📌 pins an entry at the time it shows and unpins one (it follows the entry above), with Undo; it does not open the editor; locked entries have no switch');
  await ctx.close();

  /* ── Phone, by touch ───────────────────────────────────────────────────── */
  ({ctx,page}=await start({phone:true}));
  const cdp=await ctx.newCDPSession(page);
  const P=page.getByRole('region',{name:'Spirit for this day'}),T=P.locator('.sp-day-toggle');
  const touchDrag=(what,to)=>touchDragOn(page,cdp,P,what,to);
  await T.waitFor();await T.click();await P.locator('.sp-day-body').waitFor();
  /* The open panel covers the day on a phone: Meetings is under it, and still the target. */
  let under=null;
  let t=await touchDrag('Walk',async()=>{const mb=await page.locator('#entryrow-m').boundingBox(),body=await P.locator('.sp-day-body').boundingBox(),y=mb.y+mb.height*0.3;
   under=y>body.y&&y<body.y+body.height&&mb.x+mb.width/2>body.x;return {x:mb.x+mb.width/2,y};});
  assert.ok(under,'Meetings is under the open panel');
  assert.equal(t.faded,'0','the panel fades while dragging');assert.equal(t.said,'Above Meetings · 10 AM – 10:30 AM');
  assert.deepEqual((await page.evaluate(D=>stage2Test.repository.read('log:'+D).map(e=>[e.activityId,e.startTime]),D)).slice(0,3),[['writing','09:00'],['walk','10:00'],['meet',null]]);
  console.log('PASS phone, by touch: the panel over the day fades while dragging, and Walk dropped on Meetings (under it) lands above it at 10 AM');
  await ctx.close();

  /* An empty day takes it as its first entry, from the start of the day. */
  ({ctx,page}=await start({phone:true,day:[]}));
  const P2=page.getByRole('region',{name:'Spirit for this day'}),T2=P2.locator('.sp-day-toggle');await T2.waitFor();await T2.click();await P2.locator('.sp-day-body').waitFor();
  t=await touchDragOn(page,await ctx.newCDPSession(page),P2,'Walk',{x:195,y:800});
  assert.equal(t.said,'Into the day · 6:30 AM – 7 AM');
  assert.deepEqual(await page.evaluate(D=>stage2Test.repository.read('log:'+D).map(e=>[e.activityId,e.startTime,e.durationMin]),D),[['walk','06:30',30]]);
  console.log('PASS an empty day: a suggestion dropped anywhere on it is its first entry, from the start of the day, pinned');
  await ctx.close();

  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
