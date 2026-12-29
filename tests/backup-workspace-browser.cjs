// A backup is not a place to work (v0.9.162, migration 054), against the real migrations. (1) Old was changed last;
// a computer on Live makes it a backup. (2) A phone on Old, not following, sends what it had written and opens Live by
// itself, and stays there. (3) Live is never told of Old again, even when Old changed later. (4) The computer lists the
// backup and downloads it as a file that Data & migration accepts; the phone does not list it. (5) The last live one
// cannot become a backup; a backup can be used again.
const assert=require('assert/strict'),path=require('path'),fs=require('fs'),{chromium}=require('playwright');
const owner='11111111-1111-4111-8111-111111111111';
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');const db=await emptyDatabase();await db.exec("insert into auth.users(id,email) values('"+owner+"','test@test.test')");await migrate(db,{log:()=>{}});
 await db.query('insert into pos_private.owner_access(user_id) values($1) on conflict do nothing',[owner]);
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/054_backup_workspaces.sql'),'utf8'));
 const rpc=async body=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);return (await tx.query('select public.pos_sync_v1($1::jsonb) as r',[JSON.stringify(body)])).rows[0].r;});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 const ready=page=>page.waitForFunction(()=>window.stage2Test?.repository?.active&&window.PersonalOSAnki&&stage2Test.sync);
 const upToDate=page=>page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:60000});
 const on=page=>page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId),note=page=>page.evaluate(()=>stage2Test.repository.read('log:2026-02-02')[0].note);
 const open=async(opts={})=>{const ctx=await browser.newContext({acceptDownloads:true,...opts}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://sync.test/**',async r=>{try{await r.fulfill({json:await rpc(r.request().postDataJSON().p_request)});}catch(e){await r.fulfill({status:400,json:{message:e.message}});}});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await ready(page);
  await page.evaluate(async owner=>{const t=stage2Test.sync.transport;await t.configure('https://sync.test','sb_publishable_test');await t.saveSession({access_token:'test',refresh_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner,email:'test@test.test'}});},owner);return {ctx,page,errors};};
 const seed=(page,name)=>page.evaluate(async name=>{const app=stage2Test.app();app.set('taxonomy',[{id:'work',label:'Work',bucket:'work',color:'#378ADD',archived:false,children:[{id:'writing',label:'Writing',bucket:'work',color:'#378ADD',archived:false,children:[]}]}]);const key='2026-02-02';
   app.set('log:'+key,[{id:key+'-0',activityId:'writing',startTime:'09:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note:'written in '+name}]);app.set('log-index',[key]);await stage2Test.repository.flush();await stage2Test.sync.seed(name);return (await stage2Test.repository.context()).state.remoteWorkspaceId;},name);
 const edit=(page,text)=>page.evaluate(text=>{const app=stage2Test.app(),rows=app.read('log:2026-02-02');rows[0].note=text;app.set('log:2026-02-02',rows);},text);
 const panel=async page=>{await page.getByRole('button',{name:'Settings'}).first().click();await page.getByRole('dialog').getByRole('button',{name:'Cloud sync',exact:true}).click();const p=page.getByRole('dialog',{name:'Cloud sync'});await p.getByText('Signed in as').waitFor();return p;};
 try{
  const L=await open(),live=await seed(L.page,'Live');const P=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true,screen:{width:390,height:844}}),old=await seed(P.page,'Old');
  await edit(P.page,'changed in Old');await P.page.evaluate(()=>stage2Test.sync.next());await upToDate(P.page);
  await L.page.evaluate(()=>stage2Test.sync.sync());await upToDate(L.page);assert.equal(await L.page.evaluate(()=>stage2Test.sync.elsewhere?.id),old,'before: the stale copy is offered');
  let p=await panel(L.page);await p.getByText(/Other cloud workspaces \(1\)/).click();L.page.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Make Old a backup'}).click();await p.getByText('Backups (1)').waitFor();
  assert.equal(await p.getByText(/Other cloud workspaces/).count(),0);
  console.log('PASS a computer makes the old copy a backup');
  assert.equal(await P.page.evaluate(()=>stage2Test.sync.following()),false);await edit(P.page,'last words in Old');
  await Promise.all([P.page.waitForNavigation({timeout:60000}),P.page.evaluate(()=>{stage2Test.sync.next();})]);await ready(P.page);await upToDate(P.page);
  assert.equal(await on(P.page),live);assert.equal(await note(P.page),'written in Live');
  assert.match((await db.query("select row_data->'payload'->>'note' n from pos_private.records where workspace_id=$1 and identity like '[\"activity\"%'",[old])).rows[0].n,/last words in Old/,'what the phone had written reached the backup');
  await P.page.reload();await ready(P.page);await P.page.evaluate(()=>stage2Test.sync.sync());await upToDate(P.page);assert.equal(await on(P.page),live,'and it stays');
  await L.page.evaluate(()=>stage2Test.sync.sync());await upToDate(L.page);assert.equal(await L.page.evaluate(()=>stage2Test.sync.elsewhere),null,'Old changed later and is still not offered');
  console.log('PASS a phone on the backup sends what it had, opens the live copy by itself and stays; the backup is never offered');
  const q=await panel(P.page);await q.getByRole('button',{name:'Sync now'}).waitFor();await P.page.waitForTimeout(400);assert.equal(await q.getByText(/Backups|Other cloud/).count(),0,'the phone lists no backup');
  await p.getByText('Backups (1)').click();const [file]=await Promise.all([L.page.waitForEvent('download'),p.getByRole('button',{name:'Download Old'}).click()]);const bytes=fs.readFileSync(await file.path());assert.match(file.suggestedFilename(),/^personal-os-backup-Old\.zip$/);assert.ok(bytes.length>500);
  await L.page.getByRole('dialog',{name:'Cloud sync'}).getByRole('button',{name:'Close'}).click();
  /* The file opens through Data & migration, on a computer with nothing else. */
  const N=await open();await N.page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).click();await N.page.getByRole('button',{name:'Data & migration',exact:true}).click();
  await N.page.getByLabel('Backup file').setInputFiles({name:'old.zip',mimeType:'application/zip',buffer:bytes});await N.page.getByTestId('import-preview').waitFor();
  await Promise.all([N.page.waitForNavigation({timeout:60000}),N.page.getByRole('button',{name:'Open imported workspace',exact:true}).click()]);await ready(N.page);assert.equal(await note(N.page),'last words in Old');
  console.log('PASS the computer downloads the backup, and the file imports; the phone does not list it');
  await assert.rejects(rpc({action:'archive',protocolVersion:1,workspaceId:live,deviceId:owner}),/only live workspace/);
  await rpc({action:'unarchive',protocolVersion:1,workspaceId:old,deviceId:owner});assert.equal((await rpc({action:'list',protocolVersion:1})).workspaces.find(w=>w.id===old).archivedAt,null);
  for(const d of [L,P])assert.deepEqual(d.errors,[]);console.log('PASS the last live copy cannot become a backup; a backup can be used again');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
