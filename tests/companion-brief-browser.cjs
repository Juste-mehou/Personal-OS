// The Brief (038), in the built app with a stand-in backend. The Goals tab is gone: the companion's
// Brief button opens "Brief & reflections". A drafted Brief is brought to review in Spirit and is
// edited and approved there; an objective that replaces an old goal keeps its id (so its tasks and
// questions stay linked). What the companion proposes (objective reached, a new duty) is accepted
// or declined from Spirit. Its daily reflections are listed; the owner can add one.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const roots=[{id:'work',name:'Work'},{id:'relationships',name:'Relationships / Others'},{id:'self',name:'Self'},{id:'overhead',name:'Overhead'}];
const doc=()=>({roots,categories:[],questions:[],products:[],productVersions:[],
 goals:[{id:'g1',title:'Prepare the petition',level:'annual',period:'2026',status:'active',legacy:true}],
 activities:[{id:'a1',title:'Work',categoryId:'work',goalId:'g1',date:'2026-11-09',start:'00:00',duration:30,status:'planned',note:'Old task.',result:'AI run r0\nDone.',ended:'2026-11-09T15:00:00Z'}],
 reflections:[{id:'rf1',title:'Daily reflection · 2026-11-09',from:'2026-11-09',to:'2026-11-09',text:'Mapped prong 1; prong 2 is stuck on citations.',writing:'Mapped prong 1; prong 2 is stuck on citations.',source:'drive',createdAt:'2026-11-09T23:00:00Z'}],
 brief:{status:'draft',role:'',mayDoAlone:'',neverWithout:'',proposals:[],draft:{runId:'rb',summary:'Built from your old goal and recent work.',role:'Legal counsellor for immigration matters.',mayDoAlone:'Research and drafts.',neverWithout:'Filing or contacting anyone.',
  objectives:[{title:'EB-2 NIW evidence map',doneWhen:'Each prong has its evidence and gaps listed.',priority:1,fromGoalId:'g1'}],
  duties:[{title:'USCIS policy changes',dutyKind:'watch',intervalDays:1,instructions:'Check USCIS policy alerts.'}]}}});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],calls=[];let saved={revision:5,document:doc()};
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),q=r.request().postDataJSON()?.p_request||{};calls.push(q);
   if(u.endsWith('/rpc/pos_companion_v1')){if(q.action==='snapshot')return r.fulfill({json:{companion:{id:'c1',config:{name:'Legal',timezone:'America/New_York',status:'active'}},records:[]}});return r.fulfill({json:{companions:[{id:'c1',config:{name:'Legal',timezone:'America/New_York',status:'active'}}]}});}
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save'){assert.equal(q.expectedRevision,saved.revision,'saved with the version check');saved={revision:saved.revision+1,document:q.document};}return r.fulfill({json:structuredClone(saved)});}
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:new Date().toISOString(),model:'Provider profiles · drive-1 · g58'},todayCents:0,
    runs:[{id:'rb',drive:'brief',state:'completed',created_at:'2026-11-10T13:00:00Z',updated_at:'2026-11-10T13:01:00Z',checkpoint:{summary:'Drafted.'}}]}});
   if(u.endsWith('/rpc/pos_companion_files_v1'))return r.fulfill({json:{files:[],activityHasFiles:false}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);await page.evaluate(()=>{PersonalOSSpirit.memory.foldAll=true;});
  await page.evaluate(()=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};});
  // Spirit: the drafted Brief is to review, and the companion waits on you for it.
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.deepEqual(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().reviews.map(r=>[r.kind,r.title])),[['brief','Legal drafted its Brief']]);
  assert.deepEqual(await page.evaluate(()=>{const s=PersonalOSSpirit.companionState('c1');return [s.state,s.label];}),['waiting','Waiting on you']);
  // The companion screen: Brief (with what is to review) instead of Goals; it opens Brief & reflections.
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  const views=page.locator('.cp-shell .cp-views button');await views.first().waitFor();
  assert.deepEqual(await views.allTextContents(),['Tasks','Brief · 1 to review']);
  await page.getByRole('button',{name:'Brief · 1 to review'}).click();
  const ws=page.locator('.cp-brief-workspace');await ws.getByText('Legal drafted its Brief: Built from your old goal and recent work.',{exact:false}).waitFor();
  await ws.getByText('Replaces your old goal "Prepare the petition"',{exact:false}).waitFor();
  await ws.getByText('Mapped prong 1; prong 2 is stuck on citations.').waitFor();
  // Edit, then approve.
  await ws.getByLabel('Objective',{exact:true}).fill('EB-2 NIW evidence map, all three prongs');
  await ws.getByRole('button',{name:'Approve the Brief'}).click();
  for(let i=0;i<60&&saved.document.brief.status!=='approved';i++)await page.waitForTimeout(100);
  const d=saved.document;assert.equal(d.brief.status,'approved');assert.equal(d.brief.role,'Legal counsellor for immigration matters.');assert.equal(d.brief.draft,undefined);
  assert.deepEqual(d.goals.map(g=>[g.id,g.kind,g.title,g.status,g.legacy]),[['g1','objective','EB-2 NIW evidence map, all three prongs','active',undefined],[d.goals[1].id,'duty','USCIS policy changes','active',undefined]],'the objective keeps the old goal\'s id');
  assert.equal(d.goals[1].intervalDays,1);assert.equal(d.activities[0].goalId,'g1','its task stays linked');
  await ws.getByRole('heading',{name:'Objectives'}).waitFor();await ws.getByText('USCIS policy changes').first().waitFor();
  // 041: buckets (an objective is Work; a watch duty is Relationships), and the balance between them.
  assert.deepEqual(d.goals.map(g=>g.bucket),['work','relationships']);
  await ws.getByRole('heading',{name:'Balance'}).waitFor();await ws.getByText('Spending by bucket appears once migration 041 is applied.').waitFor();
  await ws.getByLabel('Work: share of spending (%)').fill('60');
  for(let i=0;i<60&&saved.document.brief.mix?.shares?.work!==60;i++)await page.waitForTimeout(100);
  assert.deepEqual(saved.document.brief.mix.shares,{work:60,self:15,relationships:15});assert.deepEqual(saved.document.brief.mix.routine,{work:25,self:50,relationships:75});
  await ws.getByText('Playbook (self): not started').waitFor();
  // The tab fits its panel and scrolls (it once grew past the panel, which clipped it).
  await page.setViewportSize({width:1280,height:520});
  const fit=await ws.evaluate(el=>({h:el.clientHeight,panel:el.parentElement.clientHeight,more:el.scrollHeight>el.clientHeight}));
  assert.ok(Math.abs(fit.h-fit.panel)<=1&&fit.more,'Brief & reflections fits its panel and has more to scroll: '+JSON.stringify(fit));
  await ws.hover();await page.mouse.wheel(0,600);await page.waitForFunction(()=>document.querySelector('.cp-brief-workspace').scrollTop>0);
  await ws.evaluate(el=>el.scrollTop=0);await page.setViewportSize({width:1280,height:900});
  // The companion proposes: an objective reached, and a new duty. Accepted and declined from Spirit.
  saved={revision:saved.revision+1,document:{...saved.document,brief:{...saved.document.brief,card:{text:'Now: the evidence map. Open: prong 2. Needs: publications from PhD.',at:'2026-11-10T14:00:00Z',runId:'r5'},proposals:[
   {id:'p1',kind:'reached',goalId:'g1',title:'Objective reached: EB-2 NIW evidence map, all three prongs',body:'Evidence map v3 covers each prong.',status:'open',at:'2026-11-10T14:00:00Z'},
   {id:'p2',kind:'duty',title:'Watch the Visa Bulletin',body:'Monthly; it moves priority dates.',dutyKind:'watch',intervalDays:30,status:'open',at:'2026-11-10T14:00:00Z'}]}}};
  await page.evaluate(()=>PersonalOSSpirit.refreshQuestions({force:true}));
  assert.deepEqual(await page.evaluate(()=>PersonalOSSpirit.companionQuestions().reviews.map(r=>[r.kind,r.title])),
   [['proposal','Legal: Objective reached? EB-2 NIW evidence map, all three prongs'],['proposal','Legal: New duty Watch the Visa Bulletin']]);
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const sp=page.locator('.sp-shell');
  await sp.locator('.sp-review',{hasText:'Objective reached?'}).getByRole('button',{name:'Yes, reached'}).click();
  for(let i=0;i<50&&saved.document.goals.find(g=>g.id==='g1').status!=='completed';i++)await page.waitForTimeout(100);
  assert.equal(saved.document.goals.find(g=>g.id==='g1').status,'completed');assert.equal(saved.document.goals.find(g=>g.id==='g1').reachedEvidence,'Evidence map v3 covers each prong.');
  await sp.locator('.sp-review',{hasText:'Watch the Visa Bulletin'}).getByRole('button',{name:'Decline'}).click();
  for(let i=0;i<50&&saved.document.brief.proposals.find(p=>p.id==='p2').status!=='declined';i++)await page.waitForTimeout(100);
  assert.deepEqual(saved.document.brief.proposals.map(p=>p.status),['accepted','declined']);assert.equal(saved.document.goals.filter(g=>g.title==='Watch the Visa Bulletin').length,0);
  assert.equal(await sp.locator('.sp-review').count(),0);
  // 044: the card the companion wrote survives the owner's saves and is shown in its Brief.
  assert.equal(saved.document.brief.card.text,'Now: the evidence map. Open: prong 2. Needs: publications from PhD.');
  await page.evaluate(()=>PersonalOSSpirit.close?.());
  await page.locator('.pos-launchers').getByRole('button',{name:'Companions'}).click();await page.locator('#pos-companion-menu').getByRole('button',{name:/^Legal/}).click();
  await page.locator('.cp-shell .cp-views button',{hasText:'Brief'}).click();
  const card=page.locator('.cp-brief-workspace .cp-brief-card');await card.getByText('What the other companions see').waitFor();
  await card.getByText('Now: the evidence map. Open: prong 2. Needs: publications from PhD.').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS Brief: Goals replaced by Brief & reflections; a drafted Brief is brought to review, edited and approved (objectives keep their old goal\'s id, so tasks stay linked; duties added); proposals (objective reached, new duty) accepted or declined from Spirit; reflections listed; buckets on objectives and duties; balance settings saved');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
