// Owner to-dos (docs/OWNER_TODOS.md) in the built app, with made-up data, the clock on Thursday 2026-11-12 09:00:
// [] lines written after to-dos are on become to-dos (older ones are left alone); parts, people, goals and repeats
// are read; a missing activity is chosen or created; the plan suggests blocks on the day strip (Add, Adjust, Not now),
// two times to offer for someone (then confirm), swaps for a hard deadline that does not fit; done anywhere ticks the
// line in the note (and in an open editor); chat commands; edits, hand ticks and removed lines; the read-back chip;
// the To-dos view; everything syncs as one record per to-do.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
/* A card's actions: its buttons, less the ⠿ grip that drags it into the day (v0.9.110). */
const actions=list=>list.filter(t=>t!=='⠿');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work'),node('admin','Admin','work')),node('rel','Relationships','rel',node('friends','Friends','rel')),node('self','Self','self',node('gym','Gym','self'),node('tv','TV','self'))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...extra});
const T='2026-11-12';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_CONNECTION/.test(m.text()))errors.push('console: '+m.text().slice(0,400));});page.on('dialog',d=>d.dismiss());
  await page.clock.install({time:new Date('2026-11-12T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  await page.evaluate(async({taxonomy,today})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
   app.set('log:2026-11-12',today);app.set('log-index',['2026-11-12']);
   app.set('goals-v1',{compass:{title:'',description:'',timeline:[]},nodes:[{id:'g1',level:'annual',period:'2026',title:'EB-2 NIW petition',status:'active'},{id:'g2',level:'weekly',period:'2026-W46',title:'Tidy the garage',status:'active'}],reflections:[]});await repo.flush();},
   {taxonomy,today:[entry('w0','writing','07:00',60,{note:'Morning pages\n[] an old line from before'})]});
  const S=(f,a)=>page.evaluate(f,a);
  const note=async text=>{await page.evaluate(async text=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-12').map(e=>e.id==='w0'?{...e,note:text}:e);stage2Test.app().set('log:2026-11-12',rows);await repo.flush();},text);await S(()=>PersonalOSSpirit.todos.scan());};
  const todos=()=>S(()=>PersonalOSSpirit.todos.list().map(t=>({id:t.id,title:t.title,status:t.status,kind:t.kind,activityId:t.activityId,deadline:t.deadline,hard:t.hard,parentId:t.parentId,people:t.people,goalId:t.goalId,effort:t.effort,missing:t.missing||null,source:t.source?.label})));
  const byTitle=async title=>(await todos()).find(t=>t.title===title);

  // 1. Turning on: existing [] lines are left alone.
  await S(()=>PersonalOSSpirit.todos.scan());
  assert.ok(await S(()=>!!PersonalOSSpirit.memory.todoBaselined));assert.equal((await todos()).length,0,'old lines are not to-dos');
  console.log('PASS turning to-dos on leaves the [] lines already written alone');

  // 2. New lines become to-dos: effort, hard deadline, goal tag, parts, people, repeats.
  await note('Morning pages\n[] an old line from before\n[] NIW cover letter writing 6h nov20! #niw\n    [] gather letters 2h\n[] dinner @Sam by fri\n[] call mom every sun');
  let list=await todos();
  const niw=list.find(t=>t.title==='NIW cover letter writing'),parts=list.find(t=>t.title==='gather letters'),dinner=list.find(t=>t.title==='dinner');
  assert.ok(niw&&parts&&dinner,JSON.stringify(list));assert.equal(list.length,3,'a repeating line is not a to-do');
  assert.deepEqual([niw.deadline,niw.hard,niw.activityId,niw.goalId,niw.effort.minutes,niw.kind],['2026-11-20',true,'writing','g1',360,'effort']);
  assert.equal(parts.parentId,niw.id);assert.deepEqual([dinner.people,dinner.kind,dinner.deadline,dinner.activityId],[['Sam'],'with','2026-11-13',null]);
  assert.equal(niw.source,'Writing · 2026-11-12 (note)');
  const synced=await S(()=>stage2Test.repository.read('spirit-v1'));
  assert.ok(synced['todo:'+niw.id]&&synced['todos-meta']?.baselined,'synced: one record per to-do, and the bookkeeping');
  console.log('PASS new [] lines become to-dos: effort, hard deadline, goal by tag, parts, people; a repeating line is not a to-do; synced per to-do');

  // 3. The day strip asks for missing activities: choose one, or create one.
  await page.getByRole('tab',{name:'Daily schedule'}).click().catch(()=>{});
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.waitFor();
  const toggle=strip.getByRole('button',{name:/Spirit/});if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  await strip.getByText('"gather letters": which activity is this?',{exact:false}).waitFor();
  await strip.getByLabel('Activity for gather letters').fill('writ');await strip.getByRole('option',{name:/^Writing/}).click();
  await page.waitForFunction(()=>PersonalOSSpirit.todos.list().find(t=>t.title==='gather letters')?.activityId==='writing');
  await strip.getByText('"dinner": which activity is this?',{exact:false}).waitFor();
  await strip.locator('.sp-day-todo[data-kind=todo-activity]').getByRole('button',{name:'Create one…'}).click();
  await strip.getByLabel('New activity name').fill('Dinners');assert.equal(await strip.getByLabel('Under').inputValue(),'rel','its parent is guessed: Relationships for a to-do with someone');
  await strip.getByRole('button',{name:'Create and use it'}).click();
  await page.waitForFunction(()=>{const t=PersonalOSSpirit.todos.list().find(t=>t.title==='dinner');return t?.activityId&&stage2Test.repository.read('taxonomy').find(n=>n.id==='rel').children.some(c=>c.label==='Dinners'&&c.id===t.activityId);});
  console.log('PASS a to-do without an activity asks: choose one, or create one (parent guessed), and it is remembered');

  // 4. Suggestions: the hard deadline is planned a day early; Add puts a planned entry in the day.
  let info=await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'));
  let plan=await S(()=>PersonalOSSpirit.todos.plan().blocks);
  assert.ok(plan.filter(b=>b.todoId===niw.id||b.todoId===parts.id).every(b=>b.date<='2026-11-19'),'hard: finished a day early');
  assert.equal(plan.filter(b=>b.todoId===niw.id).reduce((n,b)=>n+b.minutes,0),240,'the parent carries what its parts do not (6h - 2h)');
  const sug=info.todos.suggestions.find(x=>x.todoId===niw.id);assert.ok(sug,JSON.stringify(info.todos.suggestions));
  assert.match(sug.why,/due .* hard · 6h left/);
  await strip.getByRole('button',{name:'Add NIW cover letter writing at '}).first().click();
  await page.waitForFunction(id=>stage2Test.repository.read('log:2026-11-12').some(e=>e.todoId===id&&e.pending),niw.id);
  console.log('PASS suggestions: hard deadlines finish a day early, a parent carries what its parts do not; Add plans the block');

  // 5. Adjust: a different time, and a new effort for the whole to-do.
  const gsug=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.suggestions.find(x=>x.title==='gather letters');
  if(gsug){await strip.getByRole('button',{name:'Adjust gather letters at '}).first().click();
   await strip.getByLabel('Start').fill('16:00');await strip.getByLabel('End').fill('16:45');await strip.getByLabel('Effort in all').fill('3h');
   assert.deepEqual(await strip.locator('.sp-day-todo').filter({has:page.locator('.sp-day-adjust')}).getByRole('button').allTextContents().then(actions),['Add on Today at 16:00','Cancel'],'one Add while adjusting, saying where the block goes');
   await strip.locator('.sp-day-adjust').getByRole('button',{name:'Add on Today at 16:00'}).click();
   await page.waitForFunction(id=>stage2Test.repository.read('log:2026-11-12').some(e=>e.todoId===id&&e.startTime==='16:00'&&e.durationMin===45&&e.todoAdjusted),parts.id);
   assert.equal((await byTitle('gather letters')).effort.minutes,180);
   console.log('PASS Adjust: another time and length, and a new effort for the whole to-do');}

  // 6. With someone: two times to offer; pick one, then confirm.
  const dsug=await S(()=>{for(let i=0;i<3;i++){const d=new Date(Date.parse('2026-11-12T12:00:00Z')+i*864e5).toISOString().slice(0,10);const s=PersonalOSSpirit.dayInfo(d).todos.suggestions.find(x=>x.title==='dinner');if(s)return s;}return null;});
  assert.ok(dsug?.candidates?.length===2&&dsug.candidates[0].date!==dsug.candidates[1].date,JSON.stringify(dsug));
  const c0=dsug.candidates[0];
  assert.ok((await S(c=>PersonalOSSpirit.todos.accept(c.date,PersonalOSSpirit.todos.list().find(t=>t.title==='dinner').id,c.start,c.minutes),c0)).ok);
  const withEntry=await S(d=>stage2Test.repository.read('log:'+d).find(e=>e.todoWith),c0.date);assert.match(withEntry.note,/^\[to confirm with Sam\]/);
  info=await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'));assert.ok(info.todos.notices.some(n=>n.kind==='todo-confirm'),'asks to confirm');
  assert.ok(!(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.suggestions.some(x=>x.title==='dinner'),'no more candidates once one is offered');
  const reopen=async()=>{await toggle.click();await toggle.click();};
  await reopen();await strip.getByRole('button',{name:'Confirmed'}).click();
  await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).some(e=>e.todoWith&&e.todoConfirmed&&!/^\[to confirm/.test(e.note)),c0.date);
  console.log('PASS with someone: two times on different days to offer; one picked is planned "to confirm", then confirmed');

  // 7. A repeating line: make it a rule.
  await reopen();await strip.getByRole('button',{name:'Make it a rule'}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.sp-body textarea, .sp-body input')].some(x=>x.value==='call mom every sun'),null,{timeout:10000});
  console.log('PASS a repeating line is offered as a rule, opened in the rule editor');

  // 8. Done from chat ticks the line in the note; ticking by hand closes it; unticking reopens it.
  await page.evaluate(()=>PersonalOSSpirit.open('ask'));
  const box=page.getByLabel('Message to the spirit');await box.fill('done with gather letters');await box.press('Enter');
  await page.locator('.sp-msg.sp-assistant').filter({hasText:'Done: "gather letters". Ticked in Writing'}).waitFor();
  assert.match(await S(()=>stage2Test.repository.read('log:2026-11-12').find(e=>e.id==='w0').note),/\n    \[x\] gather letters 2h\n/);
  let text=await S(()=>stage2Test.repository.read('log:2026-11-12').find(e=>e.id==='w0').note);
  await note(text.replace('[] dinner @Sam by fri','[x] dinner @Sam by fri'));assert.equal((await byTitle('dinner')).status,'done','ticked by hand');
  await note(text);assert.equal((await byTitle('dinner')).status,'open','unticked');
  console.log('PASS done from chat ticks the line in its note; a line ticked or unticked by hand closes or reopens its to-do');

  // 9. An open editor gets the tick too, so its next save keeps it.
  await page.evaluate(()=>{const t=document.createElement('textarea');t.id='editor';t.value='Morning pages\n[] NIW cover letter writing 6h nov20! #niw\n';document.body.append(t);});
  await S(()=>PersonalOSSpirit.todos.done(PersonalOSSpirit.todos.list().find(t=>t.title==='NIW cover letter writing').id));
  assert.match(await page.locator('#editor').inputValue(),/\[x\] NIW cover letter writing/);
  await S(()=>{document.getElementById('editor').remove();PersonalOSSpirit.todos.reopen(PersonalOSSpirit.todos.list().find(t=>t.title==='NIW cover letter writing').id);});
  console.log('PASS the line is ticked in an open editor too, and reopening unticks it');

  // 10. Chat: add, push, more, what's due.
  const say=async q=>{const before=await page.locator('.sp-msg.sp-assistant').count();await box.fill(q);await box.press('Enter');await page.waitForFunction(n=>document.querySelectorAll('.sp-msg.sp-assistant:not(.sp-thinking)').length>n,before);return page.locator('.sp-msg.sp-assistant').last().textContent();};
  assert.match(await say('todo: renew passport admin 1h by dec 1'),/To-do: renew passport admin · due .* · Admin · 1h left/);
  assert.match(await say('push renew passport to dec 5'),/now due/);assert.equal((await byTitle('renew passport admin')).deadline,'2026-12-05');
  assert.match(await say('renew passport needs 30m more'),/30m more, 1h30 left/);
  assert.match(await say("what's due this week?"),/NIW|dinner/);
  console.log('PASS chat: "todo: …", "push … to …", "… needs 30m more", "what\'s due this week?"');

  // 11. An edited line updates its to-do; a removed line asks.
  text=await S(()=>stage2Test.repository.read('log:2026-11-12').find(e=>e.id==='w0').note);
  await note(text.replace('NIW cover letter writing 6h nov20!','NIW cover letter writing 8h nov21!'));
  let n2=await byTitle('NIW cover letter writing');assert.deepEqual([n2.id,n2.deadline,n2.effort.minutes],[niw.id,'2026-11-21',480],'the same to-do, edited');
  await note(text.replace('[] dinner @Sam by fri\n',''));
  assert.equal((await byTitle('dinner')).missing,'line');
  assert.ok((await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.notices.some(n=>n.kind==='todo-missing'));
  await S(()=>PersonalOSSpirit.todos.drop(PersonalOSSpirit.todos.list().find(t=>t.title==='dinner').id));
  console.log('PASS an edited line changes its to-do (same one); a removed line asks: done, dropped or keep');

  // 12. Swaps: a hard deadline that does not fit suggests giving way, flexible first; three refusals offer protection.
  await page.evaluate(async()=>{const repo=stage2Test.repository,app=stage2Test.app();const e=(id,a,s,m,x={})=>({id,activityId:a,startTime:s,durationMin:m,requestedDurationMin:m,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...x});
   app.set('log:2026-11-13',[e('m1','admin','10:00',60,{locked:true}),e('gym1','gym','17:00',60),e('tv1','tv','19:00',90,{spiritKey:'usual'})]);await repo.flush();
   PersonalOSSpirit.todos.setSettings({dailyMinutes:[30,30,30,30,30,30,30]});PersonalOSSpirit.todos.create('urgent brief writing 3h tmrw!');});
  let sw=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.notices.filter(n=>n.kind==='todo-swap');
  assert.ok(sw.length>=1&&sw[0].replaces==='TV',JSON.stringify(sw));assert.ok(!sw.some(s=>s.entryId==='m1'),'locked entries never');
  assert.ok((await S(s=>PersonalOSSpirit.todos.acceptSwap(s.todoId,s.date,s.entryId,s.start,s.minutes),sw[0])).ok);
  assert.ok(await S(()=>stage2Test.repository.read('log:2026-11-13').some(e=>e.todoSwapped==='tv')&&!stage2Test.repository.read('log:2026-11-13').some(e=>e.id==='tv1')));
  for(let i=0;i<3;i++)await S(()=>PersonalOSSpirit.todos.declineSwap(PersonalOSSpirit.todos.list().find(t=>t.title==='urgent brief writing').id,'x','gym'));
  assert.ok((await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.notices.some(n=>n.kind==='todo-protect'&&/Gym/.test(n.text)));
  await S(()=>PersonalOSSpirit.todos.answerProtect('gym',true));assert.ok((await S(()=>PersonalOSSpirit.todos.settings().protected)).includes('gym'));
  await S(()=>PersonalOSSpirit.todos.setSettings({dailyMinutes:[480,480,480,480,480,480,480]}));
  console.log('PASS a hard deadline that does not fit suggests swaps (flexible first, never locked); accepted replaces; refused three times offers protection');

  // 13. Time logged on a to-do's activity: was it for it?
  await page.evaluate(async()=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-12');stage2Test.app().set('log:2026-11-12',[...rows,{id:'w9',activityId:'admin',startTime:'07:00',durationMin:30,requestedDurationMin:30,locked:false,pending:false,note:null,cost:null,loggedAt:new Date(Date.now()+60000).toISOString()}]);await repo.flush();});
  const fqs=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).todos.notices.filter(n=>n.kind==='todo-for');assert.ok(!fqs.some(n=>n.entryId==='w0'),'time logged before a to-do existed is not asked about');const fq=fqs.find(n=>n.entryId==='w9');
  assert.ok(fq&&/renew passport admin/.test(fq.text),JSON.stringify(fq));
  await S(q=>PersonalOSSpirit.todos.answerFor(q.date,q.entryId,q.todoId,true),fq);
  assert.equal(await S(()=>PersonalOSSpirit.todos.progress(PersonalOSSpirit.todos.list().find(t=>t.title==='renew passport admin')).done),30);
  console.log('PASS time logged on a to-do\'s activity asks whether it was for it; yes counts it');

  // 14. The read-back chip while writing.
  await page.evaluate(()=>{const t=document.createElement('textarea');t.id='w';document.body.append(t);t.focus();});
  await page.locator('#w').fill('[] read chip test 2h fri!');
  await page.locator('.sp-todo-chip:not([hidden])').filter({hasText:'read chip test'}).waitFor();
  assert.match(await page.locator('.sp-todo-chip').textContent(),/2h · .*hard/);
  await page.evaluate(()=>document.getElementById('w').remove());
  console.log('PASS while writing, a chip shows how Spirit reads each [] line');

  // 15. The To-dos view.
  await page.evaluate(()=>PersonalOSSpirit.open('todos'));
  await page.locator('.sp-todos .sp-todo').first().waitFor();assert.equal(await page.locator('.sp-todo-load .sp-todo-bar').count(),14);
  assert.ok(await page.locator('.sp-todo').filter({hasText:'NIW cover letter writing'}).count());
  console.log('PASS the To-dos view lists open to-dos with their state and 14 days of load');

  // 16. Automatic reading after a save, without calling scan.
  await page.evaluate(async()=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-12').map(e=>e.id==='w0'?{...e,note:e.note+'\n[] automatic one 30m'}:e);stage2Test.app().set('log:2026-11-12',rows);await repo.flush();});
  await page.clock.runFor(4000);await page.waitForFunction(()=>PersonalOSSpirit.todos.list().some(t=>t.title==='automatic one'),null,{timeout:10000});
  console.log('PASS a saved note is read by itself a few seconds later');

  // 17. Adjust to another day: the block is created on that day, and the strip says where it went. The To-dos tab plans one too.
  await page.getByRole('tab',{name:'Daily schedule'}).click().catch(()=>{});await strip.waitFor();if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  await page.evaluate(()=>PersonalOSSpirit.todos.create('slides writing 1h within 5d'));await reopen();
  const slides=strip.locator('.sp-day-todo').filter({hasText:'slides writing'}).first();await slides.waitFor();
  assert.deepEqual(await slides.getByRole('button').allTextContents().then(actions),['✓ Add','Adjust','Not now']);
  await slides.getByRole('button',{name:/^Adjust/}).click();await slides.getByRole('button',{name:'Cancel'}).click();
  assert.deepEqual(await slides.getByRole('button').allTextContents().then(actions),['✓ Add','Adjust','Not now'],'Cancel brings the row back');
  await slides.getByRole('button',{name:/^Adjust/}).click();
  await slides.getByLabel('Activity',{exact:true}).fill('admin');await slides.getByRole('option',{name:/^Admin/}).click();await slides.getByLabel('Deadline',{exact:true}).fill('2026-11-19');await slides.getByLabel('Hard deadline').check();
  await slides.getByLabel('Day',{exact:true}).selectOption('2026-11-13');await slides.getByLabel('Start').fill('14:00');await slides.getByLabel('End').fill('14:45');
  assert.deepEqual(await slides.getByRole('button').allTextContents().then(actions),['Add on Tomorrow at 14:00','Cancel']);
  await slides.getByRole('button',{name:'Add on Tomorrow at 14:00'}).click();
  await strip.locator('.sp-day-message').filter({hasText:'Added on Tomorrow at 14:00.'}).waitFor();
  assert.ok(await S(()=>stage2Test.repository.read('log:2026-11-13').some(e=>e.startTime==='14:00'&&e.durationMin===45&&e.note==='slides writing'&&e.todoId)),'created on the next day');
  assert.ok((await S(()=>stage2Test.repository.read('log-index'))).includes('2026-11-13'));
  const sl=await byTitle('slides writing');assert.deepEqual([sl.activityId,sl.deadline,sl.hard],['admin','2026-11-19',true],'activity, deadline and hard saved from the form');
  assert.ok(await S(()=>stage2Test.repository.read('log:2026-11-13').some(e=>e.startTime==='14:00'&&e.activityId==='admin')),'the block uses the chosen activity');
  await page.evaluate(()=>PersonalOSSpirit.todos.create('poster writing 30m within 4d'));await reopen();
  const poster=strip.locator('.sp-day-todo').filter({hasText:'poster writing'}).first();await poster.waitFor();await poster.getByRole('button',{name:'Not now: poster writing'}).click();
  await page.waitForFunction(()=>!PersonalOSSpirit.dayInfo('2026-11-12').todos.suggestions.some(x=>x.title==='poster writing'));
  assert.ok(await S(()=>{const t=PersonalOSSpirit.todos.list().find(t=>t.title==='poster writing');return t.skip['2026-11-12']&&PersonalOSSpirit.todos.plan().status[t.id].placed===30;}),'Not now skips today; the work is planned on another day');
  await page.evaluate(()=>PersonalOSSpirit.open('todos'));
  const row=page.locator('.sp-todo').filter({hasText:'slides writing'});await row.getByRole('button',{name:'Edit'}).click();
  await page.getByLabel('Day of the block').selectOption('2026-11-14');await page.getByLabel('Block start').fill('10:00');await page.getByLabel('Block end').fill('10:30');
  await page.getByRole('button',{name:'Add the block'}).click();await page.locator('.sp-todo-flash').filter({hasText:'added on Sat, Nov 14 at 10:00.'}).waitFor();
  assert.ok(await S(()=>(stage2Test.repository.read('log:2026-11-14')||[]).some(e=>e.startTime==='10:00'&&e.durationMin===30&&e.todoId)));
  console.log('PASS Adjust to another day creates the block on that day (one Add, saying where); the To-dos tab plans a block on any day too');

  // 18. Calibration: three writing to-dos that took 1.5x their estimate; the next estimate is multiplied, and one without an estimate is guessed from them.
  await page.evaluate(async()=>{const T=PersonalOSSpirit.todos,repo=stage2Test.repository,rows=[...repo.read('log:2026-11-11')||[]];
   for(let i=0;i<3;i++){const t=T.create('calibration piece '+i+' writing 1h').todo;rows.push({id:'cal'+i,activityId:'writing',startTime:String(8+i*2).padStart(2,'0')+':00',durationMin:90,requestedDurationMin:90,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-11T12:00:00.000Z',todoId:t.id});}
   stage2Test.app().set('log:2026-11-11',rows);await repo.flush();for(const t of T.list().filter(t=>/^calibration piece/.test(t.title)))T.done(t.id);});
  const cal=await S(()=>{const T=PersonalOSSpirit.todos,a=T.create('next essay writing 2h').todo,b=T.create('another essay writing').todo;return {factor:T.calibration().writing?.factor,a:[a.effort.factor,T.progress(a).left],b:[b.effort.given,b.effort.minutes]};});
  assert.deepEqual(cal,{factor:1.5,a:[1.5,180],b:[false,90]},JSON.stringify(cal));
  console.log('PASS calibration: estimates are multiplied by how long similar to-dos really took; a missing estimate is guessed from them');

  // Every Spirit record this device would upload must pass the server's checks (v0.9.85: to-do,
  // learned-note and answer records were refused, which blocked the whole upload).
  {await S(()=>PersonalOSSpirit.memory&&dispatchEvent(new Event('pos-spirit-change')));
   const wire=await page.evaluate(()=>[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritState'));
   const kinds=[...new Set(wire.map(r=>r.id.split(':')[2]))].sort();
   const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');const db=await emptyDatabase();await migrate(db);const refused=[];
   for(const row of wire)await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(row)]).catch(e=>refused.push(row.id+': '+e.message));await db.close();
   assert.deepEqual(refused,[],'the server refuses: '+refused.join('; '));assert.ok(['todo','todos-meta'].every(k=>kinds.includes(k)),'uploads '+kinds.join(', '));
   console.log('PASS the server accepts every Spirit record this device uploads ('+kinds.join(', ')+')');}
  assert.deepEqual(errors,[]);
 }catch(e){console.log('page errors:',JSON.stringify(errors).slice(0,1500));throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
