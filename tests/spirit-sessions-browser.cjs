// Spirit release 2, in the built app with the clock fixed on Tuesday 2026-11-10:
// time with Spirit becomes "With Spirit" entries that split what they overlap (notes on both parts, cost on the first
// part) and look different; real use of the Spirit tab is measured and logged after it ends;
// marks appear on days in Calendar and Upcoming, and Upcoming opens the day with its strip open;
// "keep in mind" rules are weighed by a (stand-in) local model, and its notes can be dismissed.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('rel','Relationships','rel',0,node('spirit','With Spirit','rel',1)),node('office','Office','work',0,node('work','Work','work',1)),node('self','Self','self',0,node('walk','Walk','self',1))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z',...extra});
const at=(hhmm)=>new Date(`2026-11-10T${hhmm}:00-05:00`).getTime();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],sent=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',async r=>{const body=r.request().postDataJSON();sent.push(body);
   await r.fulfill({json:{message:{role:'assistant',content:JSON.stringify({notes:/2026-11-10/.test(body.messages[1].content)?[{text:'The evening is full after a 10-hour workday; a walk would help.',rule:'Keep evenings light after long workdays',add:{activity:'Self › Walking',start:'25:99'}}]:[]})}}});});
  await page.clock.install({time:at('09:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async({taxonomy,day,tomorrow})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});
   app.set('log:2026-11-10',day);app.set('log:2026-11-11',tomorrow);app.set('log-index',['2026-11-10','2026-11-11']);app.set('watch-list',[{type:'node',nodeId:'work'}]);await repo.flush();},
   {taxonomy,day:[entry('w1','work','08:30',120,{note:'Quarterly report'})],tomorrow:[entry('w2','work','09:00',60,{pending:true})]});

  // 1. A session in the middle of Work splits it; both parts keep the note (the cost stays on the first); the row looks different.
  const r1=await page.evaluate(([a,b])=>PersonalOSSpirit.logSession(a,b),[at('09:20'),at('09:35')]);assert(r1.ok,JSON.stringify(r1));
  const day=await page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-10'),'06:30').map(r=>[r.entry.activityId,stage2Test.Kernel.formatTime(r.startMin),stage2Test.Kernel.formatTime(r.endMin),r.entry.note??null,!!r.entry.spiritSession]));
  assert.deepEqual(day,[['work','08:30','09:20','Quarterly report',false],['spirit','09:20','09:35',null,true],['work','09:35','10:30','Quarterly report',false]]);
  await page.locator('[data-spirit=session]').waitFor();
  const look=await page.locator('[data-spirit=session]').evaluate(el=>getComputedStyle(el).borderLeftStyle+' '+getComputedStyle(el,'::after').content);
  assert.match(look,/dashed .*with Spirit/);
  console.log(`PASS ${phone?'phone':'desktop'} a Spirit session splits the entry it overlaps (both parts keep the note) and is drawn differently`);

  // 2. Real use of the Spirit tab is measured: 3 minutes of use, then leaving, is logged once the session ends.
  await page.clock.setFixedTime(at('11:00'));await page.clock.resume();
  await page.evaluate(()=>PersonalOSSpirit.open('ask'));const box=page.getByLabel('Message to the spirit');
  for(const m of ['11:00','11:01','11:02','11:03']){await page.clock.setSystemTime(at(m));await box.press('a');}
  await page.getByRole('tab',{name:'Daily schedule'}).click();
  await page.clock.setSystemTime(at('11:03'));await page.clock.fastForward(6*60000);
  await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-10').some(e=>e.spiritSession&&e.startTime==='11:00'),null,{timeout:15000});
  const logged=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').filter(e=>e.spiritSession).map(e=>[e.startTime,e.durationMin]));
  assert.deepEqual(logged.find(x=>x[0]==='11:00'),['11:00',3],JSON.stringify(logged));
  console.log(`PASS ${phone?'phone':'desktop'} using the Spirit tab for 3 minutes and leaving logs a 3-minute With Spirit entry after 5 quiet minutes`);

  // 3. Marks on days: a rule proposes something tomorrow; Calendar and Upcoming show it; Upcoming opens the day.
  await page.evaluate(()=>PersonalOSSpirit.saveRule({text:'Every day, walk at 18:00 for 30 minutes',activityId:'walk',days:[0,1,2,3,4,5,6],start:'18:00',minutes:30,createdAt:'2026-11-01T12:00:00.000Z'}));
  await page.getByRole('button',{name:'Calendar',exact:true}).click();
  await page.locator('.sp-mark-corner').first().waitFor();
  await page.getByRole('button',{name:'Upcoming',exact:true}).click();
  const mark=page.getByRole('button',{name:/^Spirit: \d+ to see on this day$/}).first();await mark.waitFor();await mark.click();
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:'Add Walk at 6 PM'}).waitFor();
  assert.equal(await strip.getByRole('button',{name:/Spirit/}).getAttribute('aria-expanded'),'true');
  console.log(`PASS ${phone?'phone':'desktop'} Calendar and Upcoming mark days with something to see; Upcoming opens that day with Spirit's strip open`);

  // 4. "Keep in mind" rules, weighed by the local model; notes sync and can be dismissed.
  await page.evaluate(()=>PersonalOSSpirit.saveRule({text:'Keep evenings light after long workdays',kind:'judgment',createdAt:'2026-11-01T12:00:00.000Z'}));
  await page.evaluate(async()=>{await PersonalOSSpirit.Runtime.resolve();await PersonalOSSpirit.judgeDay('2026-11-10');await PersonalOSSpirit.judgeDay('2026-11-11');});
  const sys=sent.at(-1).messages[0].content;assert.match(sys,/against their own guidance/);assert.equal(sent.at(-1).format,'json');
  const notes=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.filter(n=>n.kind==='judgment').map(n=>n.text));
  assert.deepEqual(notes,['The evening is full after a 10-hour workday; a walk would help.']);
  // The model's suggestion named no known activity and no valid time: Spirit repairs it (the activity
  // named in the note, 30 minutes, the first free time after now) instead of only telling.
  const add=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='judgment').add);
  assert.equal(add?.label,'Walk','a suggested entry, not just a note');const nowAt=await page.evaluate(()=>{const d=new Date(),m=d.getHours()*60+d.getMinutes();return m<PersonalOSSpirit.dayStartMin()?m+1440:m;});assert.ok(add.start>=nowAt+5,'in free time that has not passed: '+add.startTime);
  assert.equal((+add.endTime.slice(0,2)*60+ +add.endTime.slice(3))-(+add.startTime.slice(0,2)*60+ +add.startTime.slice(3)),30);
  const calls=sent.length;await page.evaluate(()=>PersonalOSSpirit.judgeDay('2026-11-10'));assert.equal(sent.length,calls,'unchanged day and rules: not asked again');
  const synced=await page.evaluate(()=>Object.entries(stage2Test.repository.read('spirit-v1')).find(([k])=>k.startsWith('decisions:'))[1].judged['2026-11-10'].notes.length);assert.equal(synced,1);
  await page.evaluate(()=>PersonalOSSpirit.dismissNote('2026-11-10',PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='judgment').noteId));
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.filter(n=>n.kind==='judgment').length),0);
  console.log(`PASS ${phone?'phone':'desktop'} "keep in mind" rules are weighed by the local model; its notes are synced, not re-asked when nothing changed, and can be dismissed`);

  if(!phone){
   const wire=await page.evaluate(()=>[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritState'));
   const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');const db=await emptyDatabase();await migrate(db);
   for(const row of wire)await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(row)]);await db.close();
   console.log('PASS the server accepts the synced records, including model notes and dismissals');
  }
  assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
