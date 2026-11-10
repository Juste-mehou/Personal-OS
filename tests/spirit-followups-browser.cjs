// Follow-ups and drafted tasks (v0.9.51), in the built app with the clock fixed on Tuesday 2026-11-10
// 08:00 New York and a stand-in backend. When a companion finishes an entry and says a next step
// remains, Spirit adds it at the companion's next free time, running on its own, tagged, and leaves
// the owner a note; once only, and at most 3 in a row. A one-line task goes to the companion, whose
// AI drafts the full assignment; it shows in Spirit for review, and Approve makes it ready to run.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const at='2026-11-10T12:50:00.000Z';
const e=(id,date,start,extra={})=>({id,title:'Work',categoryId:'work',date,start,duration:60,status:'planned',note:'Do it.',result:'',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],calls=[];page.on('pageerror',x=>errors.push(x.message));
  const store={'c-legal':{revision:3,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[
   e('src','2026-11-10','07:00',{note:'Collect the USCIS notices.',result:'AI run r1\nCollected 4.'}),e('busy','2026-11-10','08:00'),
   e('f0','2026-11-09','09:00',{note:'Chain start',result:'x'}),e('f1','2026-11-09','10:00',{followUpOfEntry:'f0',result:'x'}),e('f2','2026-11-09','11:00',{followUpOfEntry:'f1',result:'x'}),e('f3','2026-11-09','12:00',{followUpOfEntry:'f2',result:'x'})]}}};
  let runs=[{id:'r1',activityId:'src',state:'completed',updated_at:at,checkpoint:{summary:'Collected 4 notices.',followUp:{needed:true,note:'Put the 4 notices in a dated table.\nThen check gaps.',minutes:30},taskDraft:{note:'',doneWhen:'',minutes:0}}},
   {id:'r3',activityId:'f3',state:'completed',updated_at:at,checkpoint:{summary:'Chain.',followUp:{needed:true,note:'Keep going.',minutes:30}}}];
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')&&q.action==='snapshot')return r.fulfill({json:{companion:{id:q.companionId,config:{name:'Legal',timezone:'America/New_York',status:'active'}},records:[]}});
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save'){assert.equal(q.expectedRevision,store[q.companionId].revision);store[q.companionId]={revision:q.expectedRevision+1,document:q.document};}return r.fulfill({json:structuredClone(store[q.companionId])});}
   if(u.endsWith('/rpc/pos_companion_work_v1')){if(q.action==='work_run'){runs.push({id:runs.some(r=>r.id==='r-draft')?'r-draft-'+runs.length:'r-draft',activityId:q.activityId,state:'queued',updated_at:'2026-11-10T23:'+String(runs.length).padStart(2,'0')+':00Z',checkpoint:{}});return r.fulfill({json:{runId:'r-draft',state:'queued'}});}
    return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:at},todayCents:20,runs:structuredClone(runs)}});}
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  // The follow-up: at the next free time (after the 08:00–09:00 entry), on its own, tagged, with a note.
  const acts=()=>store['c-legal'].document.activities,fu=acts().filter(a=>a.followUpOf);
  assert.equal(fu.length,1,'one follow-up; the 4th in a row is not added');const f=fu[0];
  assert.deepEqual([f.followUpOf,f.followUpOfEntry,f.date,f.start,f.duration,f.autoRun,f.spiritAdded,f.status],['r1','src','2026-11-10','09:00',30,true,true,'planned']);
  assert.match(f.note,/^Put the 4 notices in a dated table\.\nThen check gaps\.\n\n\(Follow-up of "Work" on 2026-11-10 at 07:00; added by Spirit\.\)$/);
  assert.equal(acts().find(a=>a.id==='f3').followUpStopped,'r3');
  const notes=await page.evaluate(()=>PersonalOSSpirit.companionQuestions().notes.map(n=>n.text));
  assert.deepEqual(notes,['Legal finished "Work" (2026-11-10) and will continue: Put the 4 notices in a dated table, today at 09:00 for 30 min.','Legal suggested another follow-up of "Work" 2026-11-09, but 3 in a row have been added already; plan it yourself if you want it.']);
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));assert.equal(acts().filter(a=>a.followUpOf).length,1,'not added twice');
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().notes.length),2,'notes not repeated');
  // The notes show in Spirit › Companions and go away with OK.
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell'),ns=shell.locator('.sp-notes');
  await ns.getByText('Legal finished "Work" (2026-11-10) and will continue',{exact:false}).waitFor();
  await ns.locator('.sp-note').first().getByRole('button',{name:'OK'}).click();await shell.locator('.sp-note').nth(0).waitFor();assert.equal(await shell.locator('.sp-note').count(),1);
  // A task in a line: sent to Legal to draft; nothing runs on its own before review.
  const card=shell.locator('.sp-new-task');await card.getByLabel('The task in a line').fill('timeline of all USCIS notices as a table');
  await card.getByRole('button',{name:'Send for drafting'}).click();await page.getByText('Sent. The draft comes back here for your review.').waitFor();
  const t=acts().find(a=>a.taskDraft);assert.deepEqual([t.note,t.autoRun,t.status,t.duration],['Draft this task: timeline of all USCIS notices as a table',false,'planned',30]);
  const run=calls.find(c=>c.action==='work_run');assert.deepEqual([run.activityId,run.planningRevision],[t.id,store['c-legal'].revision]);
  await shell.locator('.sp-drafts').getByText('Its AI is drafting it…').waitFor();
  // The draft comes back: shown for review with what it understood.
  runs=runs.map(r=>r.id==='r-draft'?{...r,state:'completed',checkpoint:{summary:'You want a dated table of every USCIS notice.',followUp:{needed:false,note:'',minutes:0},taskDraft:{note:'List every USCIS notice in the case files with its date, form and receipt number, as a Markdown table sorted by date.',doneWhen:'Every notice in the files is in the table.',minutes:45}}}:r);
  Object.assign(acts().find(a=>a.id===t.id),{result:'AI run r-draft\nYou want a dated table.'});
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));await page.evaluate(()=>PersonalOSSpirit.open('questions'));
  const d=shell.locator('.sp-draft-ready');await d.getByText('Legal drafted your task "timeline of all USCIS notices as a table"').waitFor();
  await d.getByText('What it understood: You want a dated table of every USCIS notice.').waitFor();
  assert.match(await d.getByLabel('The drafted assignment').inputValue(),/^List every USCIS notice/);assert.equal(await d.getByLabel('Minutes').inputValue(),'45');
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().results.some(r=>r.runId==='r-draft')),false,'a draft is not a finished result');
  assert.equal(acts().filter(a=>a.followUpOf).length,1,'a drafting run adds no follow-up');
  await d.getByLabel('Start').fill('14:00');await d.getByRole('button',{name:'Approve'}).click();await page.getByText('Approved: it runs at its time.').waitFor();
  const ok=acts().find(a=>a.id===t.id);
  assert.deepEqual([ok.note,ok.duration,ok.autoRun,ok.taskDraft,ok.result,ok.start],['List every USCIS notice in the case files with its date, form and receipt number, as a Markdown table sorted by date.\n\nDone when: Every notice in the files is in the table.',45,true,false,'','14:00']);
  assert.equal(await shell.locator('.sp-draft').count(),0);
  // One queue: tasks given through Spirit go one after the other, after the last one not yet done.
  const send=async b=>{await card.getByLabel('The task in a line').fill(b);await card.getByRole('button',{name:'Send for drafting'}).click();for(let i=0;i<50&&!acts().some(a=>a.note==='Draft this task: '+b);i++)await page.waitForTimeout(100);await page.waitForTimeout(200);return acts().find(a=>a.note==='Draft this task: '+b);};
  const A=await send('task A'),B=await send('task B');
  assert.deepEqual([A.date,A.start,B.date,B.start],['2026-11-10','14:45','2026-11-10','15:15'],'after the approved task (14:00 for 45 min), back to back');
  // The companion's own view shows them, and what Spirit adds while it is open appears without a reload.
  await page.keyboard.press('Escape');await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  const view=page.locator('.cp-shell');await view.getByText('Draft this task: task B').waitFor();await view.getByText('added by Spirit').first().waitFor();
  await page.evaluate(()=>PersonalOSSpirit.draftTask('c-legal','task C'));await view.getByText('Draft this task: task C').waitFor();
  const C=acts().find(a=>a.note==='Draft this task: task C');assert.equal(C.start,'15:45');
  // Approving A at 60 minutes moves the ones after it so none overlap.
  await page.evaluate(id=>PersonalOSSpirit.reviewDraft({companionId:'c-legal',companion:'Legal',entryId:id,brief:'task A',date:'2026-11-10',start:'14:45',draft:{note:'Do A.',doneWhen:'',minutes:60}},{approve:true,note:'Do A.',minutes:60}),A.id);
  assert.deepEqual(['task A','task B','task C'].map(b=>acts().find(a=>a.id===({'task A':A,'task B':B,'task C':C})[b].id)).map(a=>[a.start,a.duration]),[['14:45',60],['15:45',30],['16:15',30]]);
  await view.locator('.cp-entry-start',{hasText:'16:15'}).waitFor();
  await page.keyboard.press('Escape');await page.evaluate(()=>PersonalOSSpirit.open('questions'));
  for(const x of [B,C])await page.evaluate(id=>PersonalOSSpirit.reviewDraft({companionId:'c-legal',companion:'Legal',entryId:id,brief:'x',date:'',start:''},{approve:false}),x.id);
  // Discard removes a draft from the plan.
  await card.getByLabel('The task in a line').fill('weekly summary for the lawyer');await card.getByRole('button',{name:'Send for drafting'}).click();await page.getByText('Sent. The draft comes back here for your review.').nth(0).waitFor();
  await shell.locator('.sp-draft').getByRole('button',{name:'Discard'}).click();for(let i=0;i<30&&acts().some(a=>a.taskDraft);i++)await page.waitForTimeout(100);
  assert.equal(acts().filter(a=>a.taskDraft).length,0);
  // A draft whose run came back without one (a worker from before drafts): said plainly, with the
  // worker warning, what it wrote, Ask again, and Use my line as is. One that never started: Send now.
  acts().push({id:'d9',title:'Work',categoryId:'work',date:'2026-11-10',start:'17:00',duration:30,status:'planned',note:'Draft this task: check examples online',result:'AI run r9\nResearched examples of strong petitions.',autoRun:false,taskDraft:true,spiritQueued:true,spiritAdded:true},
   {id:'d10',title:'Work',categoryId:'work',date:'2026-11-10',start:'17:30',duration:30,status:'planned',note:'Draft this task: check the fees',result:'',autoRun:false,taskDraft:true,spiritQueued:true,spiritAdded:true});
  runs.push({id:'r9',activityId:'d9',state:'completed',updated_at:at,checkpoint:{summary:'Researched examples of strong petitions.'}});
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));await page.evaluate(()=>PersonalOSSpirit.open('questions'));
  await shell.getByText('Your companion worker needs redeploying').waitFor();
  const d9=shell.locator('.sp-draft',{hasText:'check examples online'});await d9.getByText('Its AI ran it but sent no draft back. Your companion worker is out of date',{exact:false}).waitFor();
  await d9.getByRole('button',{name:'Read what it wrote'}).click();await page.locator('.md-reader').getByText('Researched examples of strong petitions.').first().waitFor();await page.keyboard.press('Escape');
  const before=calls.filter(c=>c.action==='work_run').length;await d9.getByRole('button',{name:'Ask again'}).click();
  for(let i=0;i<50&&calls.filter(c=>c.action==='work_run').length===before;i++)await page.waitForTimeout(100);
  assert.equal(calls.filter(c=>c.action==='work_run').at(-1).activityId,'d9');const e9=acts().find(a=>a.id==='d9');assert.equal(e9.result,'');assert.ok(e9.askedAt);
  await shell.locator('.sp-draft',{hasText:'check examples online'}).getByText('Its AI is drafting it…').waitFor();
  const d10=shell.locator('.sp-draft',{hasText:'check the fees'});await d10.getByText('It never reached its AI',{exact:false}).waitFor();await d10.getByRole('button',{name:'Send now'}).waitFor();
  await d10.getByRole('button',{name:'Use my line as is'}).click();await page.getByText('Your line is the task now; it runs at its time.').waitFor();
  const e10=acts().find(a=>a.id==='d10');assert.deepEqual([e10.note,e10.taskDraft,e10.autoRun,e10.duration],['check the fees',false,true,30]);
  assert.deepEqual(await page.evaluate(()=>[PersonalOSSpirit.workerGeneration({worker:{model:'Provider profiles · follow-ups-2 · g55'}}),PersonalOSSpirit.workerGeneration({worker:{model:'Provider profiles'}})]),[55,0]);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS follow-ups and drafted tasks: a next step is added once at the next free time, on its own, tagged, with a note (at most 3 in a row); notes show and clear; a one-line task is sent to the companion to draft, comes back for review with what it understood, Approve makes it ready to run, Discard removes it; tasks given through Spirit queue one after the other and move later when one grows; the companion\'s view shows them, including those added while it is open');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
