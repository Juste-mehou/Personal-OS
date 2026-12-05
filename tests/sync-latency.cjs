// Responsiveness assessment with cloud sync attached (not a pass/fail test): the real app against the
// real migrations in an in-memory Postgres, a year of entries (8 a day with notes) and 3,000 Anki
// records. Measures, per scenario, the main-thread long tasks (what freezes typing, taps and scroll
// painting), the slow input events, and the time inside the sync store's steps; then checks that
// memory and IndexedDB agree. Run from the repo after `npm run build -- --test`:
//   CHROMIUM_PATH=... node tests/sync-latency.cjs          (laptop)
//   CHROMIUM_PATH=... CPU=4 node tests/sync-latency.cjs    (CPU 4x slower, standing in for a phone)
const path=require('path'),{chromium}=require('playwright');
const owner='11111111-1111-4111-8111-111111111111';const REPO=path.resolve(__dirname,'..');const RATE=+(process.env.CPU||1);
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
 const db=await emptyDatabase();await db.exec("insert into auth.users(id,email) values('"+owner+"','test@test.test')");await migrate(db,{log:()=>{}});
 await db.query('insert into pos_private.owner_access(user_id) values($1) on conflict do nothing',[owner]);
 const calls=[];
 const rpc=async body=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);calls.push({t:Date.now(),action:body.action});return (await tx.query('select public.pos_sync_v1($1::jsonb) as r',[JSON.stringify(body)])).rows[0].r;});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>console.log('PAGEERROR',e.message));
  await page.route('https://sync.test/**',async r=>{try{const body=r.request().postDataJSON().p_request;await new Promise(f=>setTimeout(f,120));await r.fulfill({json:await rpc(body)});}catch(e){await r.fulfill({status:400,json:{message:e.message}});}});
  await page.goto('file://'+path.resolve(REPO,'dist/test.html'));await page.waitForFunction(()=>window.stage2Test?.repository?.active&&window.PersonalOSAnki&&stage2Test.sync);
  const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
  const tax=[node('work','Work','work',node('writing','Writing','work'),node('deep','Deep work','work')),node('self','Self','self',node('gym','Exercise','self'),node('read','Reading','self'))];
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);const days=[];const acts=['writing','deep','gym','read'];
    for(let i=0;i<365;i++){const d=new Date();d.setDate(d.getDate()-i);const key=d.toISOString().slice(0,10);days.push(key);const rows=[];for(let k=0;k<8;k++)rows.push({id:key+'-'+k,activityId:acts[k%4],startTime:String(8+k).padStart(2,'0')+':00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note:'Worked on the thing number '+k+' and it went reasonably well, with a long note of the kind one writes at the end of the day '+i});app.set('log:'+key,rows);}
    app.set('log-index',days);await stage2Test.repository.flush();},tax);
  await page.evaluate(async owner=>{const t=stage2Test.sync.transport;await t.configure('https://sync.test','sb_publishable_test');await t.saveSession({access_token:'test',refresh_token:'test',expires_at:Date.now()/1000+3600,user:{id:owner,email:'test@test.test'}});await stage2Test.sync.seed('Test');},owner);
  await page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:180000});
  await page.evaluate(async()=>{const A=PersonalOSAnki;const patch={meta:{crt:1580612400,rollover:4,creationOffset:-60,learnAhead:1200,currentDeck:'1',importedAt:Date.now(),source:'anki'},'deck:1':{name:'Default',presetId:'1',description:'',created:1},'preset:1':{name:'Default',learnSteps:[1,10],relearnSteps:[10],newPerDay:20,reviewsPerDay:200,initialEase:2.5,easyMult:1.3,hardMult:1.2,lapseMult:0,intervalMult:1,maxInterval:36500,minLapseInterval:1,gradGood:1,gradEasy:4,leechThreshold:8}};
   for(let i=0;i<1500;i++){patch['note:'+(1000+i)]={kind:'cloze',text:'Note '+i+' {{c1::answer}} with a reasonably long body of text so that the record has a realistic size for a cloze card in a collection',extra:'',tags:['t'],deckId:'1',created:1000+i,modified:1000+i};patch['card:'+(5000+i)]={noteId:String(1000+i),ord:1,deckId:'1',type:2,queue:2,due:2000+i,ivl:10,factor:2500,reps:3,lapses:0,left:0,created:5000+i,modified:5000+i,history:[[1700000000000+i,3,10,5,2500,4000,1]]};}
   await stage2Test.sync.expectBulk(Object.keys(patch).length+8,'Anki import');A.write(patch,[],{now:true});await stage2Test.repository.flush();await stage2Test.sync.sync().catch(()=>{});});
  await page.waitForFunction(()=>stage2Test.sync.status==='Up to date',null,{timeout:180000});
  const size=await page.evaluate(()=>JSON.stringify(stage2Test.repository.snapshot()).length);
  const rows=await page.evaluate(()=>stage2Test.repository.persistedRows.size);
  console.log(`\n=== CPU x${RATE}: workspace ${(size/1e6).toFixed(1)} MB, ${rows} persisted rows ===`);
  const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:RATE});
  // Instrument timings of the sync store's heavy steps and long tasks.
  await page.evaluate(()=>{window.__m={long:[],events:[],steps:{}};const t0=performance.now();window.__t0=t0;
    new PerformanceObserver(l=>{for(const x of l.getEntries())window.__m.long.push([Math.round(x.startTime-window.__t0),Math.round(x.duration)]);}).observe({type:'longtask',buffered:true});
    new PerformanceObserver(l=>{for(const x of l.getEntries())window.__m.events.push([x.name,Math.round(x.startTime-window.__t0),Math.round(x.processingEnd-x.processingStart),Math.round(x.duration)]);}).observe({type:'event',durationThreshold:16,buffered:true});
    const S=stage2Test.sync.store,R=stage2Test.repository;const wrap=(obj,name,label)=>{const f=obj[name].bind(obj);obj[name]=function(...a){const t=performance.now();const r=f(...a);const done=()=>{const s=window.__m.steps[label]||(window.__m.steps[label]={n:0,ms:0,max:0});s.n++;const d=performance.now()-t;s.ms+=d;s.max=Math.max(s.max,d);};if(r&&typeof r.then==='function')return r.finally(done);done();return r;};};
    for(const n of ['differences','accountRows','context','mergeRemote','atomic','touch'])wrap(S,n,'sync.'+n);wrap(R,'commit','store.commit');wrap(R,'encode','store.encode(full)');wrap(R,'encodeChanged','store.encodeChanged');wrap(R,'snapshot','store.snapshot');
    const C=stage2Test.Coordinator.prototype;window.__coord=stage2Test.sync;wrap(stage2Test.sync,'pass','sync.pass(wall)');});
  const reset=()=>page.evaluate(()=>{window.__m.long=[];window.__m.events=[];window.__m.steps={};window.__t0=performance.now();});
  const report=async(label)=>{const m=await page.evaluate(()=>window.__m);console.log(`\n-- ${label}`);
    const total=m.long.reduce((s,[,d])=>s+d,0);console.log(`   long tasks: ${m.long.length}, total blocked ${total} ms, each [start,dur]: ${m.long.slice(0,14).map(x=>'['+x+']').join(' ')}`);
    const ev=m.events.filter(e=>['click','pointerup','keydown','input'].includes(e[0]));if(ev.length)console.log(`   slow input events (>16ms to paint): ${ev.slice(0,8).map(e=>e[0]+'@'+e[1]+'ms handler '+e[2]+'/paint '+e[3]).join(', ')}`);
    for(const [k,v] of Object.entries(m.steps).sort((a,b)=>b[1].ms-a[1].ms))console.log(`   ${k.padEnd(26)} n=${String(v.n).padStart(3)}  total ${String(Math.round(v.ms)).padStart(6)} ms  max ${String(Math.round(v.max)).padStart(5)} ms`);};
  const consistency=async(label)=>{const r=await page.evaluate(async()=>{const S=stage2Test.repository,id=S.info().id,G=stage2Test.Codec;await S.flush();const eq=(a,b)=>JSON.stringify(G.stable(a??null))===JSON.stringify(G.stable(b??null));
    const full=G.decode(S.persistedRows);const strip=d=>Object.fromEntries(Object.entries(d).filter(([k])=>stage2Test.hooks.scope(k)!=='derived'));
    const A_=strip(S.active.data),B_=strip(full);let dataOk=true,dataDiff=null;for(const k of new Set([...Object.keys(A_),...Object.keys(B_)]))if(!eq(A_[k],B_[k])){dataOk=false;dataDiff=[k,JSON.stringify(A_[k]).slice(0,200),JSON.stringify(B_[k]).slice(0,200)];break;}
    const enc=S.encode(S.active.data,id);let layoutsOk=enc.layouts.size===S.persistedLayouts.size;for(const [k,v] of enc.layouts)if(!eq(v,S.persistedLayouts.get(k)))layoutsOk=false;
    let rowsOk=enc.rows.size===S.persistedRows.size,rowsDiff=null;for(const [k,v] of enc.rows)if(!eq(v,S.persistedRows.get(k))){rowsOk=false;rowsDiff=rowsDiff||Object.keys({...v,...S.persistedRows.get(k)}).filter(f=>!eq(v[f],S.persistedRows.get(k)?.[f])).map(f=>[f,JSON.stringify(v[f]).slice(0,120),JSON.stringify(S.persistedRows.get(k)?.[f]).slice(0,120)]);}
    const idbRecords=await S.all('records'),idbBase=await S.all('base_records'),idbLayouts=await S.all('layouts');
    const recs=idbRecords.filter(r=>r.workspaceId===id);let idbRowsOk=recs.length===S.persistedRows.size,idbDiff=null;for(const r of recs)if(!eq(r,S.persistedRows.get(r.key))){idbRowsOk=false;idbDiff=idbDiff||Object.keys({...r,...S.persistedRows.get(r.key)}).filter(f=>!eq(r[f],S.persistedRows.get(r.key)?.[f])).map(f=>[f,JSON.stringify(r[f]).slice(0,120),JSON.stringify(S.persistedRows.get(r.key)?.[f]).slice(0,120)]);}
    const bases=idbBase.filter(r=>r.workspaceId===id);let baseOk=bases.length===S.baseCache.map.size;for(const r of bases)if(!eq(r.envelope,S.baseCache.map.get(r.identity)))baseOk=false;
    const lays=idbLayouts.filter(r=>r.workspaceId===id);let idbLayOk=lays.length===S.persistedLayouts.size;for(const r of lays)if(!eq(r,S.persistedLayouts.get(r.key)))idbLayOk=false;
    return {idbDiff,rowsDiff,dataDiff,dataOk,layoutsOk,rowsOk,idbRowsOk,baseOk,idbLayOk,rows:S.persistedRows.size,diff:S.differences(S.baseCache.map).length};});console.log('   consistency '+label+': '+JSON.stringify(r));};
  const today=await page.evaluate(()=>new Date().toISOString().slice(0,10));
  const openForm=async()=>{const day=page.locator('[data-pos-day]').first();await day.locator('div[style*="cursor: pointer"]').filter({hasText:'Writing'}).first().locator('[data-pos-name]').click();const form=page.locator('[data-pos-entry-form]').first();await form.waitFor({timeout:5000});return form;};
  // A. One entry edit through the UI, then everything that follows for 6 s (including the sync pass).
  await reset();let form=await openForm();const note=form.getByPlaceholder('Note (optional)');await note.click();await page.keyboard.type(' edited',{delay:30});
  await reset();await form.getByRole('button',{name:/Update entry|Save entry/}).click();await page.waitForTimeout(6000);
  await report('A. click "Update entry" on one entry, then 6 s (sync pass included)');
  await consistency('after A');
  const status=await page.evaluate(()=>stage2Test.sync.status);console.log('   sync status: '+status+'; server calls: '+calls.slice(-6).map(c=>c.action).join(','));
  // B. Typing while the sync pass triggered by a save is running.
  form=await openForm();await form.getByPlaceholder('Note (optional)').click();await page.keyboard.type(' x',{delay:30});await form.getByRole('button',{name:/Update entry|Save entry/}).click();
  await page.waitForTimeout(1500);form=await openForm();await form.getByPlaceholder('Note (optional)').click();await reset();
  await page.evaluate(()=>{window.__k=[];new PerformanceObserver(l=>{for(const x of l.getEntries())if(x.name==='input')window.__k.push(Math.round(x.duration));}).observe({type:'event',durationThreshold:0});});
  await page.keyboard.type('The quick brown fox jumps over the lazy dog and keeps going',{delay:40});await page.waitForTimeout(300);
  const k=await page.evaluate(()=>window.__k);const sorted=[...k].sort((a,b)=>a-b);console.log(`\n-- B. typing while the sync pass runs: keystroke-to-paint p50 ${sorted[Math.floor(sorted.length*.5)]} ms, p95 ${sorted[Math.floor(sorted.length*.95)]} ms, max ${sorted.at(-1)} ms (${k.length} keys)`);
  await report('B. (same window)');await page.keyboard.press('Escape').catch(()=>{});
  // C. Scrolling the daily panel.
  await page.waitForTimeout(3000);await reset();
  const frames=await page.evaluate(async()=>{const panel=document.getElementById('pos-panel-daily');const sc=panel.scrollHeight>panel.clientHeight?panel:document.scrollingElement;const gaps=[];let last=performance.now();let run=true;const tick=t=>{gaps.push(Math.round(t-last));last=t;if(run)requestAnimationFrame(tick);};requestAnimationFrame(tick);
    for(let i=0;i<40;i++){sc.scrollTop+=120;await new Promise(r=>setTimeout(r,25));}for(let i=0;i<40;i++){sc.scrollTop-=120;await new Promise(r=>setTimeout(r,25));}run=false;return gaps;});
  const bad=frames.filter(g=>g>34);console.log(`\n-- C. scroll 80 steps: frames ${frames.length}, max gap ${Math.max(...frames)} ms, gaps>34ms: ${bad.length} (${bad.slice(0,10).join(',')})`);await report('C. (same window)');
  // D. Blur-then-click: type in the note, then click Update right away (mousedown blurs the textarea).
  form=await openForm();await form.getByPlaceholder('Note (optional)').click();await page.keyboard.type(' D',{delay:30});
  const before=await page.evaluate(()=>JSON.stringify(stage2Test.repository.read('log:'+new Date().toISOString().slice(0,10)).map(e=>e.note)));
  const btn=form.getByRole('button',{name:/Update entry|Save entry/});const box=await btn.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.waitForTimeout(60);await page.mouse.up();await page.waitForTimeout(800);
  const after=await page.evaluate(()=>JSON.stringify(stage2Test.repository.read('log:'+new Date().toISOString().slice(0,10)).map(e=>e.note)));
  const stillOpen=await page.locator('[data-pos-entry-form]').count();console.log(`\n-- D. type then click Update (60 ms press): saved=${before!==after}, form still open=${stillOpen>0}`);
  // E. Idle 30 s.
  await reset();await page.waitForTimeout(30000);await report('E. idle 30 s');await consistency('after E');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
