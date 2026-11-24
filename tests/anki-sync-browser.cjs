// An Anki import changes thousands of records at once. Declared by the import, sync sends them to the
// server in parts (at most 1,000 records and under 2 MB each, as the server allows) instead of
// pausing; an undeclared change of that size still pauses. Runs the real app against the real
// migrations in an in-memory Postgres, routed through https://sync.test.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const owner='11111111-1111-4111-8111-111111111111';
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
 const db=await emptyDatabase();await db.exec("insert into auth.users(id,email) values('"+owner+"','test@test.test')");const {ok}=await migrate(db,{log:()=>{}});
 await db.query('insert into pos_private.owner_access(user_id) values($1) on conflict do nothing',[owner]);
 const calls=[];
 const rpc=async body=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);calls.push({action:body.action,n:body.operationJson?JSON.parse(body.operationJson).mutations.length:0});return (await tx.query('select public.pos_sync_v1($1::jsonb) as r',[JSON.stringify(body)])).rows[0].r;});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://sync.test/**',async r=>{try{const body=r.request().postDataJSON().p_request;await r.fulfill({json:await rpc(body)});}catch(e){await r.fulfill({status:400,json:{message:e.message}});}});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.repository?.active&&window.PersonalOSAnki&&stage2Test.sync);
  await page.evaluate(async owner=>{const t=stage2Test.sync.transport;await t.configure('https://sync.test','sb_publishable_test');await t.saveSession({access_token:'test',refresh_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner,email:'test@test.test'}});await stage2Test.sync.seed('Test');},owner);
  await page.waitForFunction(()=>stage2Test.sync.status==='Up to date');
  // 1. A declared bulk change: 2,500 Anki records (as an import makes them) go up in three parts.
  calls.length=0;
  await page.evaluate(async()=>{const A=PersonalOSAnki;const patch={meta:{crt:1580612400,rollover:4,creationOffset:-60,learnAhead:1200,currentDeck:'1',importedAt:Date.now(),source:'anki'},'deck:1':{name:'Default',presetId:'1',description:'',created:1},'preset:1':{name:'Default',learnSteps:[1,10],relearnSteps:[10],newPerDay:20,reviewsPerDay:200,initialEase:2.5,easyMult:1.3,hardMult:1.2,lapseMult:0,intervalMult:1,maxInterval:36500,minLapseInterval:1,gradGood:1,gradEasy:4,leechThreshold:8}};
   for(let i=0;i<1250;i++){patch['note:'+(1000+i)]={kind:'cloze',text:'Note '+i+' {{c1::answer}}',extra:'',tags:[],deckId:'1',created:1000+i,modified:1000+i};patch['card:'+(5000+i)]={noteId:String(1000+i),ord:1,deckId:'1',type:2,queue:2,due:2000+i,ivl:10,factor:2500,reps:3,lapses:0,left:0,created:5000+i,modified:5000+i,history:[[1700000000000+i,3,10,5,2500,4000,1]]};}
   await stage2Test.sync.expectBulk(Object.keys(patch).length+8,'Anki import');A.write(patch,[],{now:true});await stage2Test.repository.flush();await stage2Test.sync.sync();});
  await page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:120000});
  const applies=calls.filter(c=>c.action==='apply');
  assert.equal(applies.length,3,'three parts: '+JSON.stringify(applies));assert.ok(applies.every(c=>c.n<=1000)&&applies.reduce((k,c)=>k+c.n,0)===2504,JSON.stringify(applies));
  const onServer=(await db.query("select count(*)::int n from pos_private.records where row_data->>'entityType'='ankiRecord' and not deleted")).rows[0].n;assert.equal(onServer,2503,'every Anki record reached the server');
  assert.equal((await page.evaluate(()=>stage2Test.repository.get('meta','bulk-allowance')))??null,null,'the declaration is spent');
  // 2. Reviews after the import are ordinary small changes.
  calls.length=0;await page.evaluate(async()=>{const A=PersonalOSAnki;A.Session.start('1');A.Session.answer(3);A.flush();await stage2Test.repository.flush();await stage2Test.sync.sync();});
  await page.waitForFunction(()=>stage2Test.sync.status==='Up to date');assert.deepEqual(calls.filter(c=>c.action==='apply').map(c=>c.n),[1]);
  // 3. Undeclared: the same size of change still pauses sync.
  await page.evaluate(async()=>{const A=PersonalOSAnki;const patch={};for(let i=0;i<1100;i++)patch['note:'+(9000+i)]={kind:'cloze',text:'X {{c1::y}}',extra:'',tags:[],deckId:'1',created:9000+i,modified:9000+i};A.write(patch,[],{now:true});await stage2Test.repository.flush();await stage2Test.sync.sync().catch(()=>{});});
  await page.waitForFunction(()=>stage2Test.sync.status==='Sync paused');assert.match(await page.evaluate(()=>stage2Test.sync.error?.message||''),/more than 1,000 records changed together/);
  assert.deepEqual(errors,[]);
  console.log('PASS Anki sync: a declared import of 2,504 records syncs in three parts under the server limits; the declaration is spent; reviews sync one at a time; an undeclared mass change still pauses');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
