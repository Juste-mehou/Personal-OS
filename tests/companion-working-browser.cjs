// What a companion is doing (v0.9.56): Now says "Working on: <task> (for N min)", or "Starting",
// and that task is marked in its list; between AI steps Now names the next ready task; when it is
// done it moves to Done with when it began and ended. The view checks every 30 seconds while open;
// Spirit's checks update it too.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  const e=(id,start,note,extra={})=>({id,title:'Work',categoryId:'work',date:'2026-11-10',start,duration:30,status:'planned',note,result:'',autoRun:true,...extra});
  const store={revision:1,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('a1','00:00','Draft the USCIS timeline.\nAs a table.'),e('a2','00:01','Check the filing fees.'),e('b1','00:02','Weekly summary for the lawyer.')]}};
  let runs=[{id:'r1',activityId:'a1',state:'generating',created_at:'2026-11-10T14:52:00Z',updated_at:'2026-11-10T14:55:00Z',checkpoint:{}}];
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1')&&q.action==='snapshot')return r.fulfill({json:{companion:{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}},records:[]}});
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save')Object.assign(store,{revision:store.revision+1,document:q.document});return r.fulfill({json:structuredClone(store)});}
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:new Date().toISOString(),model:'Provider profiles · queue-1 · g56'},todayCents:0,runs:structuredClone(runs)}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  const view=page.locator('.cp-shell'),now=view.locator('.cp-now');
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await now.getByText('Working on: Draft the USCIS timeline. (for 8 min)').waitFor();
  const row=view.locator('.cp-next .cp-entry-working');assert.equal(await row.count(),1);assert.equal(await row.getAttribute('data-activity'),'a1');await row.getByText('working on it now').waitFor();
  assert.equal(await row.getByRole('button',{name:/^Run/}).count(),0,'the running task cannot be run again');
  await view.locator('.cp-next [data-activity=a2]').getByRole('button',{name:'Run next: Check the filing fees.'}).waitFor();
  assert.match(await page.evaluate(()=>PersonalOSSpirit.companionState('c-legal').title),/^Working on: Draft the USCIS timeline\.$/);
  // The view's own check, 30 seconds later: done; the next ready task is named; the finished one is in Done.
  runs=[{id:'r1',activityId:'a1',state:'completed',created_at:'2026-11-10T14:52:00Z',updated_at:'2026-11-10T15:00:00Z',checkpoint:{summary:'Timeline drafted.'}}];
  Object.assign(store.document.activities[0],{result:'AI run r1\nTimeline drafted.'});store.revision++;
  await page.clock.fastForward(31000);await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await now.getByText('Nothing running. Next up: Check the filing fees. (starts within a minute).').waitFor();
  await view.locator('.cp-done [data-activity=a1]').getByText(/09:52.*10:00/).waitFor();assert.equal(await view.locator('.cp-next [data-activity=a1]').count(),0);
  assert.equal(await view.locator('.cp-working-dot').count(),0,'no pulsing dot when nothing runs');
  // Starting: queued is shown as starting.
  runs=[...runs,{id:'r2',activityId:'a2',state:'queued',created_at:'2026-11-10T15:01:00Z',checkpoint:{}}];await page.clock.fastForward(31000);
  await now.getByText('Starting: Check the filing fees.').waitFor();await view.locator('.cp-next [data-activity=a2]').getByText('starting').waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS working now: Now names the task being worked on (for how long) or starting, and it is marked in the list; between steps Now names the next ready task; a finished task moves to Done with its times; updated every 30 seconds and by Spirit');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
