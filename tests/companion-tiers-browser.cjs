// Model levels and caps in the app (039), with a stand-in backend. Work routine offers a routine
// model (with the "-flex" variants) and a daily cap per level, and saves them; a companion whose
// ready work is its own routine work, over its routine cap, shows as Capped with when it resumes
// (not Stuck); the account's limit shows as Limit reached.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}];
const doc={roots,categories:[],questions:[],reflections:[],goals:[{id:'d1',kind:'duty',dutyKind:'watch',title:'USCIS',status:'active',intervalDays:1}],brief:{status:'approved',role:'Legal',proposals:[]},
 activities:[{id:'c1',title:'Self',categoryId:'self',goalId:'d1',date:'2026-11-10',start:'00:00',duration:15,status:'planned',note:'Duty check (watch): USCIS',result:'',autoRun:true,addedBy:'drive',dutyCheck:true,tier:'routine'}]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],calls=[];let accountRoom=300;
  page.on('pageerror',e=>errors.push(e.message));
  const settings={revision:4,enabled:true,day_start:'06:30',provider_profile:'cloud.openai',routine_profile:null,routine_daily_cents:null,deep_daily_cents:null,per_run_cents:20,scheduled:false,local_time:'07:00',timezone:'America/New_York',days:[1,2,3,4,5],assignment:'Work.'};
  const status=()=>({tiersSupported:true,dailyReviewSupported:true,dayStartSupported:true,settings,account:{daily_cents:500,monthly_cents:5000},worker:{ready:true,last_seen:new Date().toISOString(),model:'Provider profiles · drive-2 · g59'},todayCents:40,accountRoomCents:accountRoom,
   availableProfiles:[{id:'cloud.openai',provider:'openai',model:'gpt-6-luna',executorId:'cloud',ready:true},{id:'cloud.openai-flex',provider:'openai',model:'gpt-6-luna',serviceTier:'flex',executorId:'cloud',ready:true}],
   tiers:{routine:{profile:'cloud.openai-flex',capCents:100,spentCents:12,roomCents:0,resumesAt:'2026-11-10T16:20:00Z'},deep:{profile:'cloud.openai',capCents:null,spentCents:28,roomCents:1000000,resumesAt:null}},
   runs:[{id:'r0',state:'completed',created_at:'2026-11-10T12:00:00Z',updated_at:'2026-11-10T12:00:00Z',tier:'routine'}]});
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')){if(q.action==='snapshot')return r.fulfill({json:{companion:{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}},records:[]}});return r.fulfill({json:{companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});}
   if(u.endsWith('/rpc/pos_companion_plan_v1'))return r.fulfill({json:{revision:3,document:doc}});
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_settings'){Object.assign(settings,{routine_profile:q.settings.routineProfile,routine_daily_cents:q.settings.routineDailyCents,deep_daily_cents:q.settings.deepDailyCents,revision:settings.revision+1});return r.fulfill({json:{settings}});}return r.fulfill({json:status()});}
   if(u.endsWith('/rpc/pos_companion_files_v1'))return r.fulfill({json:{files:[],activityHasFiles:false}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  // Its ready work is its own routine work, over the routine cap: Capped, with when it resumes.
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  const idle=await page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.map(i=>[i.reason,i.text]));
  assert.equal(idle.length,1);assert.equal(idle[0][0],'capped');assert.match(idle[0][1],/^Legal has used its routine budget for now \(\$0\.12 of \$1\.00 today\)\. It resumes .+, or raise the cap in Menu › Work routine\.$/);
  assert.deepEqual(await page.evaluate(()=>{const s=PersonalOSSpirit.companionState('c-legal');return [s.state,s.label];}),['limit','Capped']);
  // The account's limit.
  accountRoom=0;await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.deepEqual(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().idle.map(i=>i.reason)),['limit']);
  // Work routine: routine model and caps per level, saved.
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  const shell=page.locator('.cp-shell');await shell.locator('.cp-plan-menu, .cp-menu-list').first().waitFor({state:'attached'});
  await shell.locator('summary',{hasText:'Menu'}).first().click().catch(()=>{});await shell.getByRole('button',{name:'Work routine'}).click();
  const routine=shell.getByLabel('Routine work model (duty checks, tidying, summaries)');await routine.waitFor();
  assert.deepEqual(await routine.locator('option').allTextContents(),['Same as the model above','openai · gpt-6-luna · cloud','openai · gpt-6-luna · Flex (half price, slower) · cloud']);
  await routine.selectOption('cloud.openai-flex');
  await shell.locator('summary',{hasText:'Spending limits'}).click();
  await shell.getByLabel('Routine work: daily USD cap for this companion (empty: none)').fill('1.50');
  await shell.getByRole('button',{name:'Save work routine'}).click();
  for(let i=0;i<50&&!calls.some(c=>c.action==='work_settings');i++)await page.waitForTimeout(100);
  const sent=calls.find(c=>c.action==='work_settings').settings;assert.deepEqual([sent.routineProfile,sent.routineDailyCents,sent.deepDailyCents],['cloud.openai-flex',150,null]);
  assert.deepEqual(errors,[]);
  console.log('PASS model levels in the app: Work routine offers the routine model (with -flex variants) and a daily cap per level, and saves them; own routine work over its cap shows as Capped with when it resumes; the account limit shows as Limit reached');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
