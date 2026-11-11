// The companion's one screen (v0.9.56), with a stand-in backend. Companions work through a list:
// Now (what it is doing, or why not), Next (the list in order: ↑ ↓, Run now, Hold/Resume, Remove;
// a task opens to its note, "not before", files and More), Done (today and yesterday, with when it
// began and ended and what it did). No calendar, times, minutes, "runs on its own", locks or
// work-product buttons; the menu keeps what is used by hand.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const t=(id,start,note,extra={})=>({id,title:'Evidence',categoryId:'ev',date:'2026-11-10',start,duration:30,note,status:'planned',result:'',autoRun:true,...extra});
const doc=()=>({roots:[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}],categories:[{id:'ev',title:'Evidence',root:'work',parentId:null}],
 activities:[t('a2','00:01','Draft the cover letter outline.'),t('a1','00:00','Review the I-140 receipt.'),t('a3','00:02','Old task from before.',{autoRun:false,heldOnSwitch:true}),t('a5','00:03','Retry me.',{attempt:1,attemptAt:'2026-11-10T12:00:00Z'}),
  t('a4','00:00','Collect the USCIS notices.',{result:'AI run r0\nCollected 4 notices into a table.',began:'2026-11-10T14:02:00Z',ended:'2026-11-10T14:05:00Z'})],
 goals:[{id:'g1',title:'Evidence ledger complete',level:'monthly'}],reflections:[],questions:[{id:'q1',title:'When was the I-140 filed?',kind:'owner',status:'open',blocking:true,activityIds:['a1']}],
 products:[{id:'p1',title:'USCIS notice timeline',currentVersionId:'v2',readyVersionId:''},{id:'p2',title:'Cover letter notes',currentVersionId:'v3',readyVersionId:''}],
 productVersions:[{id:'v1',productId:'p1',title:'First draft',stage:'draft',content:'# Timeline, first draft',createdAt:'2026-11-08T15:00:00Z'},
  {id:'v2',productId:'p1',title:'Written by AI run',stage:'draft',content:'# Timeline\n\n| Date | Notice |\n|---|---|\n| 2026-11-01 | I-797C |',sourceActivityId:'a4',createdAt:'2026-11-10T14:05:00Z'},
  {id:'v3',productId:'p2',title:'Written by AI run',stage:'draft',content:'Notes.',createdAt:'2026-11-09T12:00:00Z'}]});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:900}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[],calls=[];let saved={revision:3,document:doc()};page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')){if(q.action==='list')return r.fulfill({json:{companions:[{id:'c1',config:{name:'Legal',timezone:'America/New_York'}}]}});if(q.action==='snapshot')return r.fulfill({json:{companion:{id:'c1',config:{name:'Legal',timezone:'America/New_York',purpose:'Immigration evidence'}},records:[]}});}
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save'){saved={revision:saved.revision+1,document:q.document};}return r.fulfill({json:structuredClone(saved)});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_run')return r.fulfill({json:{runId:'r1',status:'queued'}});return r.fulfill({json:{settings:{day_start:'06:30'},runs:[{id:'rx',activityId:'a5',state:'failed',error:'MODEL_TIMEOUT',created_at:'2026-11-10T13:00:00Z',updated_at:'2026-11-10T13:01:00Z'}]}});}
   if(u.endsWith('/rpc/pos_companion_files_v1'))return r.fulfill({json:{files:[],activityHasFiles:false}});
   if(u.endsWith('/rpc/pos_companion_notify_v1'))return r.fulfill({json:{}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u',email:'me@example.com'}};});
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();const item=page.getByRole('menuitem',{name:'Legal'});await (await item.count()?item:page.getByRole('button',{name:/^Legal/})).click();
  const shell=page.locator('.cp-shell'),list=shell.locator('.cp-next .cp-queue-item');await list.nth(2).waitFor();
  const order=async()=>(await list.locator('.cp-queue-what').allTextContents());
  // One header, Tasks, Goals and Questions; the menu keeps what is used by hand.
  assert.equal(await shell.locator('.cp-header h2').textContent(),'Legal');
  assert.deepEqual(await shell.locator('.cp-views button').allTextContents(),['Tasks','Goals','Questions · 1']);
  await shell.locator('.cp-menu summary').click();
  assert.deepEqual(await shell.locator('.cp-menu-list button').allTextContents(),['Taxonomy','Instructions','Work routine','Work history','Change history','New companion']);
  await shell.locator('.cp-menu summary').click();
  for(const gone of ['Calendar','Upcoming','Runs on its own','Locked','Start a work product','Duplicate','09:00','Minutes'])assert.equal(await shell.getByText(gone,{exact:true}).count(),0,gone);
  // Now: nothing running; the next ready task (the first one waits on an answer).
  await shell.locator('.cp-now').getByText('Nothing running. Next up: Draft the cover letter outline. (starts within a minute).').waitFor();
  // Next: the list in order, with what holds each back.
  assert.deepEqual(await order(),['Review the I-140 receipt.','Draft the cover letter outline.','Old task from before.','Retry me.']);
  // A task whose last try failed says so; Try again raises its attempt (the server then tries it again).
  const r5=list.nth(3);await r5.getByText('last try failed',{exact:true}).waitFor();await r5.getByRole('button',{name:'Try again: Retry me.'}).click();
  assert.equal(await r5.getByText('last try failed',{exact:true}).count(),0);for(let i=0;i<50&&!saved.document.activities.some(a=>a.id==='a5'&&a.attempt===2);i++)await page.waitForTimeout(100);
  assert.equal(saved.document.activities.find(a=>a.id==='a5').attempt,2);
  await list.nth(0).getByText('waiting on you',{exact:true}).waitFor();await list.nth(2).getByText('on hold',{exact:true}).waitFor();
  // ↓ moves a task; the order is saved as the list's keys.
  await list.nth(0).getByRole('button',{name:'Move down: Review the I-140 receipt.'}).click();
  assert.deepEqual(await order(),['Draft the cover letter outline.','Review the I-140 receipt.','Old task from before.','Retry me.']);
  for(let i=0;i<50&&!saved.document.activities.some(a=>a.id==='a2'&&a.start==='00:00');i++)await page.waitForTimeout(100);
  assert.deepEqual(saved.document.activities.filter(a=>!a.result).sort((x,y)=>x.start.localeCompare(y.start)).map(a=>[a.id,a.start]),[['a2','00:00'],['a1','00:01'],['a3','00:02'],['a5','00:03']]);
  // Resume and Hold.
  await list.nth(2).getByRole('button',{name:'Resume: Old task from before.'}).click();assert.equal(await list.nth(2).getByText('on hold',{exact:true}).count(),0);
  await list.nth(2).getByRole('button',{name:'Hold: Old task from before.'}).click();await list.nth(2).getByText('on hold',{exact:true}).waitFor();
  // A task opens to its note, "not before", files and More (activity, goal, delete).
  await list.nth(1).locator('summary').first().click();const open=list.nth(1);await open.getByLabel('Note').waitFor();await open.getByLabel('Not before (optional)').waitFor();
  assert.equal(await open.getByLabel('Note').inputValue(),'Review the I-140 receipt.');await open.locator('.cp-entry-options > summary').click();await open.getByRole('button',{name:'Delete'}).waitFor();
  // Run now starts the first ready task: first in line, then the AI is asked.
  await list.nth(0).getByRole('button',{name:'Run now: Draft the cover letter outline.'}).click();
  for(let i=0;i<50&&!calls.some(c=>c.action==='work_run');i++)await page.waitForTimeout(100);assert.equal(calls.find(c=>c.action==='work_run').activityId,'a2');
  // Add a task in a line: at the end, running on its own.
  await shell.getByLabel('New task').fill('Check the filing fees');await shell.locator('.cp-add-task').getByRole('button',{name:'Add',exact:true}).click();
  assert.equal((await order()).at(-1),'Check the filing fees');
  const last=list.last();await last.locator('summary').first().click();const nb=last.getByLabel('Not before (optional)');await nb.fill('2026-11-12T09:00');await nb.dispatchEvent('change');
  await shell.locator('.cp-next').getByText('not before 2026-11-12 09:00',{exact:true}).waitFor();
  // Remove.
  await list.nth(2).getByRole('button',{name:'Remove: Old task from before.'}).click();await shell.getByText('Old task from before.').waitFor({state:'detached'});
  // Done: when it began and ended, and what it did.
  const done=shell.locator('.cp-done .cp-done-item');await done.first().waitFor();
  assert.match(await done.first().textContent(),/09:02.*09:05.*Collect the USCIS notices\..*What it did: Collected 4 notices into a table\./);await done.first().getByRole('button',{name:'Read'}).waitFor();
  // Documents: everything it wrote, newest first, with the task it was for; every version can be read.
  const docs=shell.locator('.cp-docs .cp-doc');assert.deepEqual(await docs.locator('.cp-queue-what').allTextContents(),['USCIS notice timeline','Cover letter notes']);
  assert.match(await docs.first().locator('.cp-entry-did').textContent(),/Nov 10 · 2 versions · for: Collect the USCIS notices\./);
  await docs.first().getByRole('button',{name:'Read'}).first().click();const reader=page.locator('dialog.md-reader');await reader.locator('table').waitFor();
  assert.equal(await reader.locator('h2').first().textContent(),'USCIS notice timeline');await page.keyboard.press('Escape');await reader.waitFor({state:'detached'}).catch(()=>{});
  await docs.first().locator('summary',{hasText:'All versions'}).click();assert.equal(await docs.first().locator('.cp-doc-versions li').count(),2);
  assert.equal(await docs.nth(1).locator('.cp-doc-versions').count(),0,'one version: no list of versions');
  assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  console.log(`PASS ${phone?'phone':'desktop'} companion screen: Now, Next (in order; ↑ ↓, Run now, Hold/Resume, Remove; a task opens to note, not before, files, More), Done (began–ended, what it did), Documents (newest first, every version readable); no calendar, times or extra buttons`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
