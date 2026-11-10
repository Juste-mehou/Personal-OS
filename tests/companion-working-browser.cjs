// What a companion is working on (v0.9.54): its schedule shows a "Working now on" line with the
// entry's time and note, highlights that entry, and offers Show it when the entry is on another day.
// The view checks every 30 seconds while open; Spirit's checks update it too.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  const e=(id,date,start,note)=>({id,title:'Work',categoryId:'work',date,start,duration:30,status:'planned',note,result:'',autoRun:true});
  const store={revision:1,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('a1','2026-11-10','09:30','Draft the USCIS timeline.\nAs a table.'),e('a2','2026-11-10','11:00','Check the filing fees.'),e('b1','2026-11-11','10:00','Weekly summary for the lawyer.')]}};
  let runs=[{id:'r1',activityId:'a1',state:'generating',created_at:'2026-11-10T14:52:00Z',updated_at:'2026-11-10T14:55:00Z',checkpoint:{}}],statusCalls=0;
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1')&&q.action==='snapshot')return r.fulfill({json:{companion:{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}},records:[]}});
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1'))return r.fulfill({json:structuredClone(store)});
   if(u.endsWith('/rpc/pos_companion_work_v1')){statusCalls++;return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:new Date().toISOString()},todayCents:0,runs:structuredClone(runs)}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  const view=page.locator('.cp-shell'),bar=view.locator('.cp-working-now');
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await bar.getByText('Working now on: 09:30 · Draft the USCIS timeline. (for 8 min)').waitFor();
  assert.equal(await bar.getByRole('button',{name:'Show it'}).count(),0,'already on its day');
  const row=view.locator('.cp-activity-row.cp-entry-working');assert.equal(await row.count(),1);assert.equal(await row.getAttribute('data-activity'),'a1');await row.getByText('working on it now').waitFor();
  assert.equal(await view.locator('.cp-activity-row[data-activity=a2]').getAttribute('class'),'cp-activity-row');
  assert.match(await page.evaluate(()=>PersonalOSSpirit.companionState('c-legal').title),/^Working on 09:30 · Draft the USCIS timeline\.$/);
  // The view's own check, 30 seconds later: tomorrow's entry is starting.
  runs=[{id:'r2',activityId:'b1',state:'queued',created_at:'2026-11-10T15:00:00Z',checkpoint:{}}];const before=statusCalls;await page.clock.fastForward(31000);
  await bar.getByText('Starting: 10:00 · Weekly summary for the lawyer.').waitFor();assert(statusCalls>before);
  assert.equal(await view.locator('.cp-entry-working').count(),0,'not on this day');
  await bar.getByRole('button',{name:'Show it'}).click();await view.locator('.cp-activity-row.cp-entry-working[data-activity=b1]').getByText('starting').waitFor();
  assert.equal(await view.locator('.cp-activity-row[data-activity=b1]').evaluate(d=>d.open),true,'opened');assert.equal(await view.locator('.cp-day-navigation input[type=date]').inputValue(),'2026-11-11');
  // Done: the line and the highlight go.
  runs=[{id:'r2',activityId:'b1',state:'completed',created_at:'2026-11-10T15:00:00Z',checkpoint:{}}];await page.clock.fastForward(31000);
  await bar.waitFor({state:'detached'});assert.equal(await view.locator('.cp-entry-working').count(),0);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS working now: the schedule names the entry being worked on (time, note, for how long), highlights it, Show it opens it on its day; updated by the view every 30 seconds and by Spirit; gone when done');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
