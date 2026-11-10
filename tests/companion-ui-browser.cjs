// The companion workspace, simplified (v0.9.36), with a stand-in backend: one header (name, menu),
// the schedule's views (Today, Upcoming, Calendar, Goals) and a Questions link into Spirit; no
// backend line, Stage notice, "Other tools" or legacy records; the day as time-ordered rows that open
// to their fields; one AI button that is the next step of the entry's work product.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const doc=()=>({roots:[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}],categories:[{id:'ev',title:'Evidence',root:'work',parentId:null}],
 activities:[{id:'a2',title:'Evidence',categoryId:'ev',date:'2026-11-10',start:'13:00',duration:60,note:'Draft the cover letter outline.',status:'planned',productId:'p1',baseVersionId:'v1',productStage:'reference'},
  {id:'a1',title:'Evidence',categoryId:'ev',date:'2026-11-10',start:'09:00',duration:90,locked:true,note:'Review the I-140 receipt.',status:'planned'}],
 goals:[{id:'g1',title:'Evidence ledger complete',level:'monthly'}],reflections:[],questions:[{id:'q1',title:'When was the I-140 filed?',kind:'owner',status:'open',blocking:true,activityIds:['a1']}],
 products:[{id:'p1',title:'Cover letter',currentVersionId:'v1',readyVersionId:''}],productVersions:[{id:'v1',productId:'p1',stage:'draft',title:'First draft',content:'Dear officer…'},{id:'v2',productId:'p1',stage:'critique',baseVersionId:'v1',content:'Too vague.'}]});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:900}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],calls=[];let saved={revision:3,document:doc()};page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q.action);
   if(u.endsWith('/rpc/pos_companion_v1')){if(q.action==='list')return r.fulfill({json:{companions:[{id:'c1',config:{name:'Legal',timezone:'America/New_York'}}]}});if(q.action==='snapshot')return r.fulfill({json:{companion:{id:'c1',config:{name:'Legal',timezone:'America/New_York',purpose:'Immigration evidence'}},records:[]}});}
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save'){saved={revision:saved.revision+1,document:q.document};}return r.fulfill({json:structuredClone(saved)});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_run')return r.fulfill({json:{runId:'r1',status:'queued'}});return r.fulfill({json:{settings:{day_start:'06:30'},runs:[]}});}
   if(u.endsWith('/rpc/pos_companion_notify_v1'))return r.fulfill({json:{}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u',email:'me@example.com'}};});
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();const item=page.getByRole('menuitem',{name:'Legal'});await (await item.count()?item:page.getByRole('button',{name:/^Legal/})).click();
  const shell=page.locator('.cp-shell');await shell.locator('.cp-activity-row').nth(1).waitFor();
  // One header and the schedule's views; nothing else above the day.
  assert.equal(await shell.locator('.cp-header h2').textContent(),'Legal');
  for(const gone of ['Other tools','Refresh companions','Legacy records (migration)','Stage C'])assert.equal(await shell.getByText(gone,{exact:false}).count(),0,gone);
  assert(await shell.locator('.cp-status').isHidden(),'no backend line when all is well');
  assert.deepEqual(await shell.locator('.cp-views button').allTextContents(),['Today','Upcoming','Calendar','Goals','Questions · 1']);
  await shell.locator('.cp-menu summary').click();
  assert.deepEqual(await shell.locator('.cp-menu-list button').allTextContents(),['Taxonomy','Draft tomorrow’s plan','Review tomorrow’s draft','Draft next week','Review weekly draft','Refresh AI results','Instructions','Work routine','Notifications','Work history','Change history','New companion']);
  await shell.locator('.cp-menu summary').click();
  // The day in time order, like the schedule.
  assert.deepEqual(await shell.locator('.cp-entry-start').allTextContents(),['09:00','13:00']);
  const first=shell.locator('.cp-activity-row').first();assert.match(await first.locator(':scope > summary').textContent(),/Evidence.*09:00–10:30 · 90m · 🔒.*waiting on you.*Review the I-140 receipt\./);
  // An entry opens to its fields; one AI button: no work product yet → start one.
  await first.locator(':scope > summary').click();await first.getByLabel('Note').waitFor();
  await first.getByRole('button',{name:'Start a work product'}).waitFor();
  assert.equal(await first.getByRole('checkbox',{name:'Runs on its own'}).isChecked(),false,'existing entries keep their setting');
  for(const gone of ['Run AI on this entry','Activity history','Open editor','Link GitHub version','Choose a version to critique'])assert.equal(await first.getByText(gone,{exact:true}).count(),0,gone);
  await first.getByRole('button',{name:'Answer in Spirit'}).click();await page.locator('.sp-shell').getByRole('button',{name:/^Companions/}).waitFor();
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.companionQuestions?.()?!!document.querySelector('.sp-shell'):false),true);
  await page.getByRole('tab',{name:/Legal/}).click();
  // With a critique of the current version saved, the button is "Revise with AI", and it asks the AI.
  const second=shell.locator('.cp-activity-row').nth(1);await second.locator(':scope > summary').click();
  await second.getByRole('button',{name:'Revise with AI'}).click();
  await page.waitForFunction(()=>true);await page.waitForTimeout(500);
  const entry=saved.document.activities.find(a=>a.id==='a2');assert.equal(entry.productStage,'revision');assert.equal(entry.critiqueVersionId,'v2');assert(calls.includes('work_run'),'the AI was asked');
  await shell.locator('.cp-activity-row').nth(1).getByRole('button',{name:'Review the AI\'s revision'}).waitFor();
  await shell.getByRole('button',{name:'Add activity'}).click();
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.cp-shell .cp-activity-row[open]')].some(r=>r.querySelector('input[type=checkbox]')?.checked)),true,'new entries run on their own by default');
  assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  console.log(`PASS ${phone?'phone':'desktop'} companion workspace: one header and menu, the schedule's views, time-ordered rows, one AI button (start, critique or revise, then review); questions go to Spirit`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
