// Idle companions (v0.9.56: companions work through a list), in the built app with the clock fixed
// on Tuesday 2026-11-10 08:00 New York and a stand-in backend. A companion with ready tasks starts
// them by itself; if nothing started 3 minutes after Spirit saw a ready task, it is shown as stuck.
// Otherwise one that has not worked for 15 minutes is shown with why nothing is ready (on hold,
// waiting on your answer, a spending limit). 038: an empty list is planned by the server (a Brief
// draft or a next-step run); one that was not is shown as stuck, and Spirit no longer asks for
// proposals itself. A running companion is not idle; Not now hides;
// each companion carries its sign; the idle threshold is a setting.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const at='2026-11-10T13:00:00.000Z',hourAgo='2026-11-10T12:00:00.000Z';
const e=(id,extra={})=>({id,title:'Work',categoryId:'work',date:'2026-11-10',start:'00:00',duration:30,status:'planned',note:'Do it.',result:'',autoRun:true,...extra});
const doc=(acts,questions=[])=>({roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions,activities:acts});
const plans=()=>({
 'c-held':{revision:1,document:doc([e('h1',{autoRun:false}),e('h2',{autoRun:false,start:'00:01'})])},
 'c-block':{revision:1,document:doc([e('k1')],[{id:'q',title:'Which receipt?',status:'open',kind:'owner',blocking:true,activityIds:['k1']}])},
 'c-empty':{revision:3,document:doc([e('d0',{result:'done'})])},
 'c-stuck':{revision:1,document:doc([e('s1',{note:'Index the exhibits.'})])},
 'c-limit':{revision:1,document:doc([e('l1')])},
 'c-busy':{revision:1,document:doc([e('b1')])},
 'c-perrun':{revision:1,document:doc([e('p1')])},
 'c-refused':{revision:1,document:doc([e('x1',{note:'File the index.'})])},
 'c-failed':{revision:1,document:doc([e('f1',{note:'Reconcile the publications.'})])}});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],calls=[];let store=plans();page.on('pageerror',x=>errors.push(x.message));
  const names={'c-held':'Held','c-block':'Blocked','c-empty':'Empty','c-stuck':'Stuck','c-limit':'Limit','c-busy':'Busy','c-failed':'Failed','c-perrun':'PerRun','c-refused':'Refused'};
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')&&q.action==='snapshot')return r.fulfill({json:{companion:{id:q.companionId,config:{name:names[q.companionId],timezone:'America/New_York',status:'active'}},records:[]}});
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:Object.entries(names).map(([id,name])=>({id,config:{name,timezone:'America/New_York',status:'active'}}))}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save')store[q.companionId]={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:structuredClone(store[q.companionId])});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_run')return r.fulfill({json:{runId:'r-new',state:'queued'}});
    const runs=q.companionId==='c-busy'?[{id:'r1',activityId:'b1',state:'generating',created_at:at,updated_at:at}]:q.companionId==='c-failed'?[{id:'rf',activityId:'f1',state:'failed',error:'MODEL_TIMEOUT. The request may have executed.',created_at:hourAgo,updated_at:hourAgo}]:q.companionId==='c-refused'?[{id:'rx',activityId:'x1',state:'failed',error:'Budget cap reached or per-run cap below model reservation. No model call was made.',created_at:hourAgo,updated_at:hourAgo}]:[{id:'r0',state:'completed',updated_at:hourAgo}];
    return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:q.companionId==='c-limit'?5:500},worker:{ready:true,last_seen:new Date().toISOString(),model:'Provider profiles · queue-2 · g56',error:'Web lookup is off for "openai": its number of web lookups must be a whole number from 1 to 5 (it is "two")'},todayCents:20,runs,
     /* 043: what a run reserves and the account's use. */
     needs:{deep:5,routine:5,perRunCents:q.companionId==='c-perrun'?3:50},accountUse:{dailyCents:q.companionId==='c-limit'?10:500,dailyUsed:8,monthlyCents:1000,monthlyUsed:8}}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  const idle=()=>page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.map(i=>[i.companion,i.reason]).sort((a,b)=>a[0].localeCompare(b[0])));
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  // Ready work is not idle yet (it starts within a minute); the rest says why nothing is ready.
  assert.deepEqual(await idle(),[['Blocked','blocked'],['Empty','stuck'],['Failed','failed'],['Held','held'],['Limit','limit'],['PerRun','limit'],['Refused','limit']],'a running companion and one with ready work are not idle');
  // 043: which limit holds work back, with the numbers, and when it clears.
  const why=id=>page.evaluate(n=>PersonalOSSpirit.companionQuestions().idle.find(i=>i.companion===n).text,id);
  assert.match(await why('Limit'),/^The daily spending limit for all companions is reached: \$0\.08 of \$0\.10 used today, and a run needs \$0\.05\. It resets .* \(midnight UTC\), or raise it in Menu › Work routine\.$/);
  assert.equal(await why('PerRun'),'PerRun cannot start: one run on its deep model reserves $0.05, more than its maximum per session ($0.03). Raise "Maximum reserved USD per session" in Menu › Work routine.');
  assert.equal(await why('Refused'),'Refused\'s last try at "File the index." was refused by a spending limit. There is room again: it starts by itself within a minute or two (or use Try again).');
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell');
  await shell.getByText('The companion worker is running, with a warning').waitFor();await shell.getByText('Web lookup is off for "openai"',{exact:false}).waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Held · '}).getByText('Held has nothing ready: 2 on hold. Resume one in its list.').waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Failed · '}).getByText('Failed has nothing ready: 1 whose last try failed. Next: "Reconcile the publications." failed with: MODEL_TIMEOUT',{exact:false}).waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Blocked · '}).getByText('Blocked has nothing ready: 1 waiting on your answer.').waitFor();
  await shell.locator('.sp-idle-item',{hasText:'Blocked · '}).getByRole('button',{name:'See the questions'}).waitFor();
  const empty=shell.locator('.sp-idle-item',{hasText:'Empty · '});await empty.getByText("Empty has nothing ready and has not drafted its Brief for 15 minutes or more.",{exact:false}).waitFor();
  // 038: the server plans; Spirit asks for nothing itself.
  await page.waitForTimeout(500);assert.equal(calls.filter(c=>c.action==='work_run').length,0,'no proposals asked from the browser');
  // Ready work with nothing started for 3 minutes: stuck.
  await page.clock.fastForward('04:00');await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.deepEqual((await idle()).find(x=>x[0]==='Stuck'),['Stuck','stuck']);
  assert.match(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.find(i=>i.companion==='Stuck').text),/^Stuck has 1 ready task \(next: "Index the exhibits\."\) but nothing has started for 4 minutes\./);
  // Not now hides it.
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));await shell.locator('.sp-idle-item',{hasText:'Held · '}).getByRole('button',{name:'Not now'}).click();
  assert.equal(await shell.locator('.sp-idle-item',{hasText:'Held · '}).count(),0);
  // Each companion carries its sign.
  assert.deepEqual(await page.evaluate(()=>['c-held','c-limit','c-busy','c-stuck'].map(id=>PersonalOSSpirit.companionState(id).label)),['On hold','Limit reached','Working','Stuck']);
  // The idle threshold is a setting: at 90 minutes, a companion last working an hour ago is not idle.
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.companionIdleMinutes=90;});await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.companionState('c-block').label),'Active');
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));await page.locator('.sp-shell').getByLabel('Minutes without work before a companion counts as idle').waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS idle companions: ready work starts by itself (shown as stuck only if nothing started for 3 minutes); otherwise why nothing is ready (on hold, waiting on you, limit) or an empty list the server did not plan (stuck); no proposals asked from the browser; a running companion is not idle; Not now; signs; threshold setting');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
