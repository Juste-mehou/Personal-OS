// Idle companions (v0.9.40), in the built app with the clock fixed on Tuesday 2026-11-10 08:00 New
// York and a stand-in backend: a companion that has not worked for 15 minutes, with nothing running
// and no window open, is shown as idle with the reason read from its state; "Start it now" moves the
// next ready entry of the week to now in the companion's plan and starts it; entries waiting on a
// condition are offered only when nothing else is ready; a spending limit, a running companion and
// "Not now" are respected.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const at='2026-11-10T13:00:00.000Z',hourAgo='2026-11-10T12:00:00.000Z';
const e=(id,title,date,start,extra={})=>({id,title,categoryId:'work',date,start,duration:45,status:'planned',note:'Do it.',result:'',...extra});
const plans=()=>({
 'c-legal':{revision:5,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[{id:'q',title:'Which receipt?',status:'open',kind:'owner',blocking:true,activityIds:['blocked']}],
  activities:[e('cond','Check the receipt','2026-11-11','09:00',{note:'After the receipt arrives, check it.'}),e('ready','Draft the timeline','2026-11-12','10:00'),e('blocked','Index exhibits','2026-11-11','14:00'),e('done','Old','2026-11-09','09:00',{status:'completed',result:'ok'})]}},
 'c-coach':{revision:2,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('c1','Weekly review','2026-11-13','18:00')]}},
 'c-busy':{revision:1,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('b1','Research','2026-11-12','09:00')]}},
 'c-due':{revision:4,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('d1','Morning brief','2026-11-10','07:55',{duration:30,autoRun:false,note:'Summarise overnight mail.'})]}},
 'c-cond':{revision:1,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('k1','Follow up','2026-11-12','09:00',{note:'Wait for the reply, then follow up.'})]}}});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],calls=[];let store=plans();page.on('pageerror',x=>errors.push(x.message));
  const names={'c-legal':'Legal','c-coach':'Coach','c-busy':'Busy','c-cond':'Waiting','c-due':'Due'};
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')&&q.action==='snapshot')return r.fulfill({json:{companion:{id:q.companionId,config:{name:names[q.companionId],timezone:'America/New_York',status:'active'}},records:[]}});
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:Object.entries(names).map(([id,name])=>({id,config:{name,timezone:'America/New_York',status:'active'}}))}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save')store[q.companionId]={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:structuredClone(store[q.companionId])});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_run')return r.fulfill({json:{runId:'r-new',state:'queued'}});
    const runs=q.companionId==='c-busy'?[{id:'r1',state:'generating',updated_at:at}]:[{id:'r0',state:'completed',updated_at:hourAgo}];
    return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:q.companionId==='c-coach'?5:500},worker:{ready:true,last_seen:at},todayCents:20,runs}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell');await shell.locator('.sp-idle-item').nth(2).waitFor();
  const items=await page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.map(i=>[i.companion,i.reason,i.entry?.id||null]));
  assert.deepEqual(items.sort(),[['Coach','limit',null],['Due','due','d1'],['Legal','later','ready'],['Waiting','only-conditional','k1']].sort(),'a running companion is not idle');
  // An entry whose time came 5 minutes ago and has not started: the exact reason, and the fix.
  const due=shell.locator('.sp-idle-item',{hasText:'Due · '});await due.getByText('"Work" (Summarise overnight mail.) at 07:55 has not started: it is not set to run on its own.').waitFor();
  await due.getByRole('button',{name:'Start it, and let it run on its own'}).click();await page.getByText('Started "Work" now.').waitFor();
  const d1=store['c-due'].document.activities[0];assert.deepEqual([d1.date,d1.start,d1.autoRun],['2026-11-10','07:55',true],'not moved; set to run on its own');
  assert.deepEqual((x=>[x.companionId,x.activityId,x.planningRevision])(calls.find(c=>c.action==='work_run'&&c.companionId==='c-due')),['c-due','d1',5]);
  const legal=shell.locator('.sp-idle-item',{hasText:'Legal · '});
  await legal.getByText('3 entries are planned this week (1 waiting on you). Next: "Work" (Do it.), Thursday at 10:00, 45 min.').waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Waiting · '}).getByText('Next: "Work" (Wait for the reply, then follow up.), Thursday at 09:00, 45 min. Its note may depend on something, so check it first.',{exact:false}).waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Coach · '}).getByText("Today's spending limit is reached (0.20 of 0.05 dollars)",{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-11').notices.find(n=>n.kind==='questions').text),'Your companions need you: 1 question (1 blocking work) and 3 idle (Legal, Coach, Waiting).');
  assert.equal(calls.filter(c=>(c.action==='work_run'||c.action==='plan_save')&&c.companionId!=='c-due').length,0,'nothing done before you ask');
  // When the start is refused, the entry goes back to its time and the reason is shown.
  await page.route('https://proj.supabase.co/rest/v1/rpc/pos_companion_work_v1',async r=>{const q=r.request().postDataJSON().p_request;if(q.action==='work_run'&&q.companionId==='c-cond')return r.fulfill({status:400,json:{message:'Enable AI work in Work routine first'}});return r.fallback();});
  await shell.locator('.sp-idle-item',{hasText:'Waiting · '}).getByRole('button',{name:'Start it now'}).click();
  await shell.locator('.sp-idle-item',{hasText:'Waiting · '}).getByText('Waiting could not start it: Enable AI work in Work routine first. It was put back at its time.').waitFor();
  assert.deepEqual((x=>[x.date,x.start])(store['c-cond'].document.activities[0]),['2026-11-12','09:00']);
  // Start it now: moved to now in Legal's plan, then started.
  await legal.getByRole('button',{name:'Start it now'}).click();for(let i=0;i<50&&!calls.some(c=>c.action==='work_run'&&c.companionId==='c-legal');i++)await page.waitForTimeout(100);
  const moved=store['c-legal'].document.activities.find(a=>a.id==='ready');assert.deepEqual([moved.date,moved.start],['2026-11-10','08:05']);
  const run=calls.find(c=>c.action==='work_run'&&c.companionId==='c-legal');assert.deepEqual([run.companionId,run.activityId,run.planningRevision],['c-legal','ready',6]);
  assert(store['c-legal'].document.activities.find(a=>a.id==='cond').date==='2026-11-11','others untouched');
  await shell.getByRole('button',{name:'Activity'}).click();await shell.getByText('Moved "Work" of Legal from 2026-11-12 10:00 to now (2026-11-10 08:05) and started it').waitFor();
  // Not now hides it for a while.
  await shell.getByRole('button',{name:/^Companions/}).click();await shell.locator('.sp-idle-item',{hasText:'Coach · '}).getByRole('button',{name:'Not now'}).click();
  assert(!(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.some(i=>i.companion==='Coach'))));
  // Each companion carries its sign: in the Companions menu and in its own header.
  assert.deepEqual(await page.evaluate(()=>['c-legal','c-coach','c-busy','c-cond'].map(id=>PersonalOSSpirit.companionState(id).label)),['Idle','Limit reached','Working','Idle']);
  await page.keyboard.press('Escape');await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();
  const menu=page.locator('#pos-companion-menu');await menu.locator('.cp-state').nth(3).waitFor();
  assert.deepEqual(await menu.locator('button').evaluateAll(bs=>bs.map(b=>b.textContent)),['Legal Idle','Coach Limit reached','Busy Working','Waiting Idle','Due Idle','Create a new companion']);
  assert.match(await menu.locator('.cp-state').first().getAttribute('title'),/^Idle since .*Next: "Work" \(Do it\.\)/);
  await menu.getByRole('button',{name:/^Busy/}).click();await page.locator('.cp-shell .cp-header .cp-state[data-state=working]').waitFor();
  assert.equal(await page.locator('.cp-shell .cp-header .cp-state').textContent(),'Working');
  // The idle threshold is a setting: at 90 minutes, a companion last working an hour ago is not idle.
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.companionIdleMinutes=90;});await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.companionState('c-cond').label),'Active');
  assert.match(await page.evaluate(()=>PersonalOSSpirit.companionState('c-cond').title),/^Worked in the last 90 minutes/);
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));await page.locator('.sp-shell').getByLabel('Minutes without work before a companion counts as idle').waitFor();
  assert.equal(await page.locator('.sp-shell').getByLabel('Minutes without work before a companion counts as idle').inputValue(),'90');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS idle companions: shown with the reason read from their state (limit, ready work later this week, only conditional work), not when running; Start it now moves the entry to now in the plan and starts it; nothing done before you ask; Not now; each companion shows its sign (Working, Idle, Limit reached) in the menu and its header; the idle threshold is a setting');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
