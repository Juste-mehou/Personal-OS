// Coming up (v0.9.53): Spirit's jobs listed in the owner's order with what each does, when it runs
// next and how the last run went; reordered, turned off and on, run now, with their own periods.
// Jobs that use the model take turns: once one has run, every other due job runs before it runs
// again, so a frequent or slow job never keeps the others waiting. Jobs without the model never wait
// on the model. Companion entries Spirit will check are listed, and a check can be skipped.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  const at='2026-11-10T13:00:00.000Z',e=(id,start,extra={})=>({id,title:'Work',categoryId:'work',date:'2026-11-10',start,duration:30,status:'planned',note:'Draft the timeline.',result:'',autoRun:true,...extra});
  const store={revision:1,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[e('a1','09:30'),e('a2','11:00',{spiritQueued:true,spiritAdded:true}),e('old','07:00')]}};
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:'c-legal',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1'))return r.fulfill({json:structuredClone(store)});
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:at},todayCents:0,runs:[]}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  // Let the opening run finish first, so the stand-ins below are the only work.
  await page.waitForTimeout(6500);await page.waitForFunction(()=>!PersonalOSSpirit.JOBS.some(j=>PersonalOSSpirit.Agenda.st(j).running)&&!PersonalOSSpirit.Agenda.lane,null,{timeout:30000});
  // Taking turns, with stand-in model jobs: answers every 2 minutes and slow; brief and judge every 10.
  const log=await page.evaluate(async()=>{const S=PersonalOSSpirit,A=S.Agenda,J=id=>S.JOBS.find(j=>j.id===id),log=[];
   for(const j of S.JOBS)if(!['answers','judge','brief'].includes(j.id))A.conf().off[j.id]=true;
   for(const id of ['answers','judge','brief'])J(id).run=()=>{log.push(id);return Promise.resolve();};
   A.setEvery('answers',2);for(const j of S.JOBS)A.st(j).dueAt=Infinity;
   const clock=PersonalOSSpirit.__now=()=>Date.now();
   // all due together: the owner's order
   for(const id of ['answers','judge','brief'])A.st(J(id)).dueAt=0;
   for(let i=0;i<3;i++){A.pump();await A.lane;}
   // answers is due again 2 minutes later, while judge was already waiting longer: judge goes first
   const t=Date.now();A.st(J('answers')).lastStart=t-1;A.st(J('answers')).dueAt=t-1;A.st(J('judge')).lastStart=t-5;A.st(J('judge')).dueAt=t-1;A.st(J('brief')).dueAt=Infinity;
   for(let i=0;i<2;i++){A.pump();await A.lane;}
   return log;});
  assert.deepEqual(log,['answers','judge','brief','judge','answers'],'turns: once a job has run, the others due run before it runs again');
  // Reordering changes who goes first when they are due together.
  const log2=await page.evaluate(async()=>{const S=PersonalOSSpirit,A=S.Agenda,J=id=>S.JOBS.find(j=>j.id===id),log=[];for(const id of ['answers','judge','brief'])J(id).run=()=>{log.push(id);return Promise.resolve();};
   for(let i=0;i<5;i++)A.move('brief',-1);for(const id of ['answers','judge','brief']){A.st(J(id)).dueAt=0;A.st(J(id)).lastStart=0;}for(let i=0;i<3;i++){A.pump();await A.lane;}return log;});
  assert.deepEqual(log2,['brief','answers','judge']);
  // A job without the model runs while a model job is still running.
  const ran=await page.evaluate(async()=>{const S=PersonalOSSpirit,A=S.Agenda,J=id=>S.JOBS.find(j=>j.id===id);let release;J('answers').run=()=>new Promise(r=>{release=r;});let companions=0;J('companions').run=()=>{companions++;};
   delete A.conf().off.companions;for(const j of S.JOBS)A.st(j).dueAt=Infinity;A.st(J('answers')).dueAt=0;A.pump();A.st(J('companions')).dueAt=0;A.pump();await new Promise(r=>setTimeout(r,50));const n=companions;release();await A.lane;return n;});
  assert.equal(ran,1,'the companions are checked while the model is busy');
  // The tab: jobs in order, controls; off and on; a period; companion checks with Skip.
  await page.evaluate(()=>{const A=PersonalOSSpirit.Agenda;for(const id of Object.keys(A.conf().off))delete A.conf().off[id];});
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  await page.evaluate(()=>PersonalOSSpirit.open('agenda'));const shell=page.locator('.sp-shell');await shell.locator('.sp-job').nth(7).waitFor();
  assert.deepEqual(await shell.locator('.sp-job b').allTextContents(),['Check the companions','Morning brief · model','Draft answers to companion questions · model','Read calendars','Apply rules','Writing slots','Weigh "keep in mind" rules · model','No clock running']);
  const row=shell.locator('.sp-job[data-job=calendars]');await row.getByRole('button',{name:'Move up: Read calendars'}).click();
  await shell.locator('.sp-job').nth(2).and(page.locator('[data-job=calendars]')).waitFor();
  await shell.locator('.sp-job[data-job=calendars]').getByRole('button',{name:'Turn off'}).click();await shell.locator('.sp-job[data-job=calendars]').getByText('Off ·',{exact:false}).waitFor();
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.memory.settings.agenda.off.calendars),true);
  await shell.locator('.sp-job[data-job=calendars]').getByRole('button',{name:'Turn on'}).click();await shell.locator('.sp-job[data-job=calendars]').getByRole('button',{name:'Turn off'}).waitFor();
  const ev=shell.getByLabel('Every how many minutes: Check the companions');await ev.fill('3');await ev.press('Tab');
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.memory.settings.agenda.every.companions),3);
  const checks=shell.locator('.sp-check');await checks.nth(1).waitFor();
  assert.deepEqual(await checks.locator('b').allTextContents(),['Legal · today 09:30, 30 min','Legal · today 11:00, 30 min'],'past entries are not listed');
  await checks.nth(1).getByText('Draft the timeline. · runs on its own · added by Spirit').waitFor();
  await checks.nth(0).getByRole('button',{name:'Skip the check'}).click();await shell.locator('.sp-check').nth(0).getByRole('button',{name:'Check it'}).waitFor();
  assert(await page.evaluate(()=>PersonalOSSpirit.memory.later['due:c-legal:a1']>Date.now()));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS Coming up: Spirit\'s jobs in your order with what each does, next run and last run; model jobs take turns (once one has run, every other due job runs before it again), the order settles who goes first; jobs without the model run while the model is busy; reorder, off and on, period per job; companion entries Spirit will check, each skippable');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
