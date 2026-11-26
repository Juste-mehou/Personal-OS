// A sync pass scales with what changed (v0.9.100). Against the real migrations in an in-memory
// Postgres: after an upload receipt, a pull that echoes it, and a change made by another device,
// (1) the in-memory data equals a full decode of the persisted rows, the re-encoding equals the
// persisted rows, and IndexedDB holds exactly the rows, layouts and base envelopes kept in memory;
// (2) the echo pull records the cursor without applying rows; (3) applying tells listeners which
// collections changed; (4) the legacy day-collection save commits only the days that differ; and
// (5) an automatic pass waits for a quiet moment but never longer than its cap.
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
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.repository?.active&&window.PersonalOSAnki&&stage2Test.sync);
  await page.evaluate(async owner=>{const t=stage2Test.sync.transport;await t.configure('https://sync.test','sb_publishable_test');await t.saveSession({access_token:'test',refresh_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner,email:'test@test.test'}});},owner);
  return {page,errors};};
 const upToDate=page=>page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:60000});
 // Invariants between memory and IndexedDB, order-insensitive.
 const invariants=page=>page.evaluate(async()=>{const S=stage2Test.repository,id=S.info().id,G=stage2Test.Codec;await S.flush();
  const eq=(a,b)=>JSON.stringify(G.stable(a??null))===JSON.stringify(G.stable(b??null)),strip=d=>Object.fromEntries(Object.entries(d).filter(([k])=>stage2Test.hooks.scope(k)!=='derived'));
  const out={};const full=G.decode(S.persistedRows),a=strip(S.active.data),b=strip(full);out.data=[...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>eq(a[k],b[k]));
  const enc=S.encode(S.active.data,id);out.rows=enc.rows.size===S.persistedRows.size&&[...enc.rows].every(([k,v])=>eq(v,S.persistedRows.get(k)));
  out.layouts=enc.layouts.size===S.persistedLayouts.size&&[...enc.layouts].every(([k,v])=>eq(v,S.persistedLayouts.get(k)));
  const recs=(await S.all('records')).filter(r=>r.workspaceId===id),lays=(await S.all('layouts')).filter(r=>r.workspaceId===id),bases=(await S.all('base_records')).filter(r=>r.workspaceId===id);
  out.idbRows=recs.length===S.persistedRows.size&&recs.every(r=>eq(r,S.persistedRows.get(r.key)));
  out.idbLayouts=lays.length===S.persistedLayouts.size&&lays.every(r=>eq(r,S.persistedLayouts.get(r.key)));
  out.idbBase=bases.length===S.baseCache.map.size&&bases.every(r=>eq(r.envelope,S.baseCache.map.get(r.identity)));
  out.pending=S.differences(S.baseCache.map).length;return out;});
 const allGood=(inv,label)=>{for(const [k,v] of Object.entries(inv))if(k!=='pending')assert.equal(v,true,label+': '+k+' '+JSON.stringify(inv));assert.equal(inv.pending,0,label+': nothing left to send');};
 try{
  const A=await open();const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
  const tax=[node('work','Work','work',node('writing','Writing','work'),node('deep','Deep work','work'))];
  await A.page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);const days=[];for(let i=0;i<40;i++){const d=new Date(2026,0,1+i),key=d.toISOString().slice(0,10);days.push(key);
    app.set('log:'+key,[0,1,2].map(k=>({id:key+'-'+k,activityId:k?'deep':'writing',startTime:String(9+k)+':00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note:'note '+k})));}
    app.set('log-index',days);await stage2Test.repository.flush();try{await stage2Test.sync.seed('Test');window.__seed='ok '+stage2Test.sync.status;}catch(err){window.__seed='err '+err.message;}},tax);
  assert.equal(await A.page.evaluate(()=>window.__seed),'ok Up to date');await upToDate(A.page);allGood(await invariants(A.page),'after seed');
  // Spy on the store: which passes apply rows, which only touch, and what listeners are told.
  const spy=page=>page.evaluate(()=>{const S=stage2Test.repository;window.__spy={atomic:0,touch:0,changed:[],commits:[]};
    for(const n of ['atomic','touch']){const f=S[n].bind(S);S[n]=(...a)=>{window.__spy[n]++;return f(...a);};}
    S.subscribe((store,change)=>{if(change?.changed?.length)window.__spy.changed.push(change.changed);});
    const c=S.commit.bind(S);S.commit=(u,d=[])=>{window.__spy.commits.push([Object.keys(u),d]);return c(u,d);};});
  await spy(A.page);
  // 1. One entry edited here: the receipt applies the one collection; the echo pull only touches.
  await A.page.evaluate(()=>{window.__spy.atomic=0;window.__spy.touch=0;window.__spy.changed=[];const app=stage2Test.app();const rows=app.read('log:2026-01-05');rows[1].note='edited here';app.set('log:2026-01-05',rows);});
  await A.page.waitForFunction(()=>stage2Test.sync.status==='Syncing',null,{timeout:30000});await upToDate(A.page);
  let s=await A.page.evaluate(()=>window.__spy);
  assert.equal(s.atomic,1,'the receipt is the only apply: '+JSON.stringify(s));assert.ok(s.touch>=1,'the echo pull and the idle record touch');
  assert.ok(s.changed.some(c=>c.length===1&&c[0]==='log:2026-01-05'),'listeners were told the one collection: '+JSON.stringify(s.changed));
  allGood(await invariants(A.page),'after own edit');
  // 2. Another device changes a different day and adds a day; this device pulls it.
  const remote=await A.page.evaluate(async()=>(await stage2Test.repository.context()).state.remoteWorkspaceId);
  const B=await open();
  await B.page.evaluate(async id=>{await stage2Test.sync.join(id);await stage2Test.sync.sync();},remote);await upToDate(B.page);
  assert.equal(await B.page.evaluate(()=>stage2Test.repository.read('log:2026-01-05')[1].note),'edited here','the other device starts from the server snapshot');
  await B.page.evaluate(async()=>{const app=stage2Test.app();const rows=app.read('log:2026-01-20');rows[0].note='from the other device';app.set('log:2026-01-20',rows);
    app.set('log:2026-03-01',[{id:'new-1',activityId:'writing',startTime:'08:00',durationMin:30,requestedDurationMin:30,locked:false,pending:false,cost:null,loggedAt:'2026-03-01T12:00:00.000Z',note:'new day'}]);app.set('log-index',[...app.read('log-index'),'2026-03-01']);
    await stage2Test.repository.flush();await stage2Test.sync.sync().catch(()=>{});});await upToDate(B.page);
  await A.page.evaluate(()=>{window.__spy.atomic=0;window.__spy.changed=[];});
  await A.page.evaluate(()=>stage2Test.sync.sync());await upToDate(A.page);
  s=await A.page.evaluate(()=>window.__spy);
  assert.equal(await A.page.evaluate(()=>stage2Test.repository.read('log:2026-01-20')[0].note),'from the other device','the remote edit arrived');
  assert.equal(await A.page.evaluate(()=>stage2Test.repository.read('log:2026-03-01')?.[0]?.note),'new day','the remote new day arrived');
  assert.ok(await A.page.evaluate(()=>stage2Test.repository.read('log-index').includes('2026-03-01')),'the day index follows');
  const told=new Set(s.changed.flat());assert.ok(told.has('log:2026-01-20')&&told.has('log:2026-03-01'),'listeners were told the changed collections: '+JSON.stringify(s.changed));
  assert.ok(![...told].some(k=>k==='log:2026-01-05'),'untouched collections were not announced');
  allGood(await invariants(A.page),'after remote change');
  // 3. The legacy day-collection save: every day handed back, one changed, one removed.
  await A.page.evaluate(()=>{window.__spy.commits=[];const app=stage2Test.app();const all=app.read('@entries');all['2026-01-10']=all['2026-01-10'].map((r,i)=>i?r:{...r,note:'changed through @entries'});delete all['2026-01-11'];app.set('@entries',all);});
  const commits=await A.page.evaluate(()=>window.__spy.commits);
  assert.equal(commits.length,1,'one commit');assert.deepEqual(commits[0][0].sort(),['log-index','log:2026-01-10'],'only the changed day and the index are written: '+JSON.stringify(commits));
  assert.deepEqual(commits[0][1],['log:2026-01-11'],'the removed day is deleted');
  assert.equal(await A.page.evaluate(()=>stage2Test.repository.read('log:2026-01-10')[0].note),'changed through @entries');
  assert.equal(await A.page.evaluate(()=>stage2Test.repository.read('log:2026-01-11')),null);
  // An unchanged collection handed back commits nothing at all.
  await A.page.evaluate(()=>{window.__spy.commits=[];const app=stage2Test.app();app.set('@entries',app.read('@entries'));});
  assert.deepEqual(await A.page.evaluate(()=>window.__spy.commits),[],'nothing to write, nothing written');
  await A.page.evaluate(()=>stage2Test.sync.next());await upToDate(A.page);allGood(await invariants(A.page),'after @entries save');
  // 4. Automatic passes wait for a quiet moment, and never longer than the cap. (quiet() keeps one
  //    pending pass; every caller asks for the same thing, a sync, so count syncs.)
  const waited=await A.page.evaluate(async()=>{const sync=stage2Test.sync;let n=0;const f=sync.sync.bind(sync);sync.sync=()=>{n++;return f();};const t0=Date.now();sync.lastInput=Date.now();const keep=setInterval(()=>{sync.lastInput=Date.now();},300);
    sync.quiet(()=>sync.sync().catch(()=>{}));await new Promise(r=>setTimeout(r,2200));const early=n;clearInterval(keep);await new Promise(r=>setTimeout(r,3000));return {early,late:n,ms:Date.now()-t0};});
  assert.equal(waited.early,0,'a pass does not start while input keeps coming');assert.ok(waited.late>0,'it starts once input stops: '+JSON.stringify(waited));
  await upToDate(A.page);
  const capped=await A.page.evaluate(async()=>{const sync=stage2Test.sync;let n=0;const f=sync.sync.bind(sync);sync.sync=()=>{n++;return f();};const keep=setInterval(()=>{sync.lastInput=Date.now();},300);sync.quiet(()=>sync.sync().catch(()=>{}));await new Promise(r=>setTimeout(r,12500));clearInterval(keep);return n;});
  assert.ok(capped>0,'continuous input does not stop syncing for more than the cap');
  assert.deepEqual(A.errors,[],'no page errors');assert.deepEqual(B.errors,[],'no page errors (other device)');
  console.log('PASS sync incremental: receipts and pulls apply only changed collections, echo pulls only touch, memory and IndexedDB agree, listeners learn what changed, the day-collection save writes only differing days, automatic passes wait for quiet');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
