// A device can follow the owner's most recently changed cloud workspace (v0.9.102, migration 047).
// Against the real migrations in an in-memory Postgres: device A seeds "First" and device B joins it;
// device C seeds "Second" and works there. B's next pass learns that another workspace changed more
// recently (`elsewhere`), the pill says so, the panel offers to open it and lists other cloud
// workspaces; with follow mode on, B switches by itself after its pass, reloads on the new local
// copy and is up to date with Second's data. Opening First again activates the kept local copy
// instead of making another. A, which does not follow, only sees the notice.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const owner='11111111-1111-4111-8111-111111111111';
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
 const db=await emptyDatabase();await db.exec("insert into auth.users(id,email) values('"+owner+"','test@test.test')");await migrate(db,{log:()=>{}});
 await db.query('insert into pos_private.owner_access(user_id) values($1) on conflict do nothing',[owner]);
 const rpc=async body=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);return (await tx.query('select public.pos_sync_v1($1::jsonb) as r',[JSON.stringify(body)])).rows[0].r;});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 const open=async()=>{const ctx=await browser.newContext(),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://sync.test/**',async r=>{try{const body=r.request().postDataJSON().p_request;await r.fulfill({json:await rpc(body)});}catch(e){await r.fulfill({status:400,json:{message:e.message}});}});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await ready(page);
  await page.evaluate(async owner=>{const t=stage2Test.sync.transport;await t.configure('https://sync.test','sb_publishable_test');await t.saveSession({access_token:'test',refresh_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner,email:'test@test.test'}});},owner);
  return {page,errors};};
 const ready=page=>page.waitForFunction(()=>window.stage2Test?.repository?.active&&window.PersonalOSAnki&&stage2Test.sync);
 const upToDate=page=>page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:60000});
 const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
 const seed=async(page,name,note)=>{await page.evaluate(async([t,name,note])=>{const app=stage2Test.app();app.set('taxonomy',t);const key='2026-02-02';app.set('log:'+key,[{id:key+'-0',activityId:'writing',startTime:'09:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note}]);app.set('log-index',[key]);await stage2Test.repository.flush();await stage2Test.sync.seed(name);},[[node('work','Work','work',node('writing','Writing','work'))],name,note]);await upToDate(page);
  return page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId);};
 try{
  const A=await open();const first=await seed(A.page,'First','written in First');
  const B=await open();await B.page.evaluate(async id=>{await stage2Test.sync.join(id);},first);await B.page.reload();await ready(B.page);await B.page.evaluate(()=>stage2Test.sync.sync());await upToDate(B.page);
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.read('log:2026-02-02')[0].note),'written in First');
  assert.equal(await B.page.evaluate(()=>stage2Test.sync.elsewhere),null,'nothing elsewhere yet');
  // C works in a second cloud workspace.
  const C=await open();const second=await seed(C.page,'Second','written in Second');
  await C.page.evaluate(async()=>{const app=stage2Test.app();const rows=app.read('log:2026-02-02');rows[0].note='written in Second, then edited';app.set('log:2026-02-02',rows);await stage2Test.sync.next();});await upToDate(C.page);
  // B learns of it on its next pass; without follow mode it only tells.
  await B.page.evaluate(()=>stage2Test.sync.sync());await upToDate(B.page);
  let elsewhere=await B.page.evaluate(()=>stage2Test.sync.elsewhere);
  assert.equal(elsewhere?.id,second,'status names the workspace that changed more recently: '+JSON.stringify(elsewhere));assert.equal(elsewhere.label,'Second');
  assert.match(await B.page.evaluate(()=>document.getElementById('stage2-status').textContent),/another device moved/,'the pill says a device moved');
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.read('log:2026-02-02')[0].note),'written in First','B did not switch by itself');
  // The panel: notice, one-tap open, follow toggle, other workspaces.
  await B.page.getByRole('button',{name:'Settings'}).click();await B.page.getByRole('dialog').getByRole('button',{name:'Cloud sync',exact:true}).click();const panel=B.page.getByRole('dialog',{name:'Cloud sync'});
  await panel.getByRole('button',{name:'Open Second on this device'}).waitFor({timeout:10000});
  assert.match(await panel.locator('.sync-elsewhere').textContent(),/Another device is working in "Second"/);
  assert.ok(await panel.getByRole('checkbox',{name:/Always follow/}).isVisible(),'follow toggle');
  await panel.getByText(/Other cloud workspaces \(1\)/).click();assert.ok(await panel.getByText(/^Second · last change/).isVisible(),'other workspaces listed with their last change');
  // Follow mode on: B switches by itself and reloads on the new local copy.
  const beforeCount=await B.page.evaluate(()=>stage2Test.repository.listWorkspaces().length);
  await Promise.all([B.page.waitForNavigation({timeout:60000}),panel.getByRole('checkbox',{name:/Always follow/}).check()]);
  await ready(B.page);await B.page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:60000});
  assert.equal(await B.page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId),second,'B now syncs Second');
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.read('log:2026-02-02')[0].note),'written in Second, then edited','with the data of Second');
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.listWorkspaces().length),beforeCount+1,'the First copy is kept beside the new one');
  assert.equal(await B.page.evaluate(()=>stage2Test.sync.elsewhere),null,'nothing newer elsewhere now');
  assert.equal(await B.page.evaluate(()=>stage2Test.sync.following()),true,'follow mode persisted across the reload');
  // Opening First again activates the kept copy; no third copy.
  await B.page.evaluate(async id=>{if(await stage2Test.sync.open(id))location.reload();},first);await B.page.waitForNavigation({timeout:30000}).catch(()=>{});await ready(B.page);
  assert.equal(await B.page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId),first,'back on First');
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.listWorkspaces().length),beforeCount+1,'no extra local copy');
  // Following is at most once per workspace per page load: B, back on First with follow on, follows Second again only because this is a new page load.
  await B.page.evaluate(()=>stage2Test.sync.sync());await B.page.waitForNavigation({timeout:60000});await ready(B.page);await upToDate(B.page);
  assert.equal(await B.page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId),second,'followed Second again after a fresh load');
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.listWorkspaces().length),beforeCount+1,'still no extra copy');
  // A (seeder of First, not following) sees the notice and stays.
  await A.page.evaluate(()=>stage2Test.sync.sync());await upToDate(A.page);
  assert.equal((await A.page.evaluate(()=>stage2Test.sync.elsewhere))?.label,'Second');assert.equal(await A.page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId),first);
  for(const d of [A,B,C])assert.deepEqual(d.errors,[],'no page errors');
  console.log('PASS follow workspace: status names the workspace another device changed more recently, the pill and panel say so, Open switches without duplicating local copies, follow mode switches by itself after a clean pass and survives reloads, a non-following device only sees the notice');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
