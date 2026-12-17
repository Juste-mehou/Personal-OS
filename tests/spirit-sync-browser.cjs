// Step 0.5 acceptance: what Spirit learns syncs with the workspace, so a fresh browser (another
// device, or a new address) shows the same dismissals and daily ledger, and the server accepts
// exactly these records once migration 025 is applied.
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const APP='file://'+path.resolve(__dirname,'../dist/test.html');
const ready=async page=>{await page.goto(APP);
 await page.waitForFunction(()=>window.stage2Test?.repository?.active&&stage2Test.repository.read('taxonomy')!==null&&window.PersonalOSSpirit?.memory,null,{timeout:30000});};
// Eight weeks of weekday history so that Spirit has patterns to preload.
const seed=today=>{const repo=stage2Test.repository,pad=n=>String(n).padStart(2,'0'),fmt=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
 const u={taxonomy:[{id:'w',label:'Work',bucket:'work',color:'#378ADD',children:[{id:'deep',label:'Deep work',bucket:'work',children:[]},{id:'mail',label:'Email',bucket:'work',children:[]}]}]};
 const base=new Date(today+'T12:00:00');
 for(let k=1;k<=56;k++){const d=new Date(base);d.setDate(d.getDate()-k);const e=(a,t,m)=>({id:crypto.randomUUID(),activityId:a,durationMin:m,requestedDurationMin:m,startTime:t,locked:false,pending:false,note:null,cost:null});
  u['log:'+fmt(d)]=[e('mail','08:00',30),e('deep','09:00',120)];}
 repo.commit(u);};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  // Device A learns: it preloads tomorrow, then the owner deletes one preloaded entry.
  const a=await browser.newPage();const errorsA=[];a.on('pageerror',e=>errorsA.push(e.message));await ready(a);
  const learned=await a.evaluate(async seedSrc=>{
   const S=PersonalOSSpirit,repo=stage2Test.repository;
   const today=S.briefing().match(/logical day (\S+)/)[1];eval('('+seedSrc+')')(today);
   const t=new Date(today+'T12:00:00');t.setDate(t.getDate()+1);const tomorrow=t.toISOString().slice(0,10);
   const plan=S.planDay(tomorrow,{force:true});
   const rows=repo.read('log:'+tomorrow),gone=rows.find(r=>r.activityId==='mail');
   repo.commit({['log:'+tomorrow]:rows.filter(r=>r.id!==gone.id)});
   S.planDay(today);                                   // reconciles the ledger: the deletion becomes a dismissal
   await new Promise(r=>setTimeout(r,300));
   const synced=repo.read('spirit-v1'),device=repo.deviceId;
   const exported=stage2Test.canonical(repo.snapshot(),'w').filter(x=>x.source.key==='spirit-v1').map(x=>x.entityType+'/'+x.scope);
   const wire=[...repo.accountRows().values()].filter(r=>r.entityType==='spiritState'||r.entityType==='collectionStructure'&&r.id==='spirit-v1');
   return {exported,tomorrow,added:plan.added.length,synced,device,wire,dismissed:S.memory.dismissed,ledger:S.memory.ledger[tomorrow]};
  },seed.toString());
  assert(learned.added>=2,'Spirit preloaded tomorrow');
  const keys=Object.keys(learned.synced).sort();
  assert(keys.includes('dismissed:'+learned.device)&&keys.includes('ledger:'+learned.tomorrow+':'+learned.device),keys.join(','));
  assert(keys.every(k=>k.endsWith(':'+learned.device)),'device A writes only its own records');
  assert.equal(Object.keys(learned.dismissed).length,1);assert(Object.values(learned.dismissed)[0].includes(learned.tomorrow));
  assert(learned.ledger.planned.some(p=>p.outcome==='dismissed'));
  assert(learned.exported.length>=2&&learned.exported.every(x=>x==='spiritState/account'),'backups include Spirit state: '+learned.exported);
  assert(learned.wire.length>=3&&learned.wire.every(r=>r.scope==='account'),'Spirit state is account-scoped, so it syncs');
  assert.deepEqual(errorsA,[]);

  // Device B: a fresh browser receives the workspace data (as sync or a restored backup delivers it).
  const b=await browser.newPage();const errorsB=[];b.on('pageerror',e=>errorsB.push(e.message));await ready(b);
  assert.deepEqual(await b.evaluate(()=>PersonalOSSpirit.memory.dismissed),{});
  const seen=await b.evaluate(async synced=>{
   stage2Test.repository.commit({'spirit-v1':synced});await new Promise(r=>setTimeout(r,300));
   const S=PersonalOSSpirit,date=Object.keys(synced).find(k=>k.startsWith('ledger:')).split(':')[1];
   return {dismissed:S.memory.dismissed,ledger:S.memory.ledger[date],replan:S.planDay(date).skipped,device:stage2Test.repository.deviceId,after:Object.keys(stage2Test.repository.read('spirit-v1')).sort()};
  },learned.synced);
  assert.deepEqual(seen.dismissed,learned.dismissed);   // B never saw A's entries, so it must not infer dismissals from their absence
  assert(seen.ledger.planned.every(p=>p.device===learned.device));
  assert.deepEqual(seen.ledger.planned.map(p=>[p.id,p.outcome||null]),learned.ledger.planned.map(p=>[p.id,p.outcome||null]));
  assert.equal(seen.replan,'Already planned this day.');            // no double preloading across devices
  assert.notEqual(seen.device,learned.device);
  assert(seen.after.every(k=>k==='settings'||k.endsWith(':'+learned.device)||k.endsWith(':'+seen.device)),'each device writes only its own records');
  assert.deepEqual(errorsB,[]);

  // Upgrade: memory kept only in this device's localStorage by v0.9.21 and earlier moves into synced records on first start.
  const c=await browser.newPage();await ready(c);
  // The old memory is planted just before the next load starts (an init script), not while the first
  // page is still running: its own timers (the to-do scan, the agenda) save Spirit's memory to the same
  // key within seconds and would overwrite what was planted, which made this step racy on slow machines.
  const upgraded=await c.evaluate(()=>'pos:spirit:v1:'+stage2Test.repository.info().id);
  // The planted day is ten days ago, not a fixed date: Spirit prunes dismissals and ledger days older than 45 days
  // on every save, so a fixed date made this step fail by the calendar (2026-11-01 fell out on 2026-12-17).
  const old=await c.evaluate(()=>{const K=stage2Test.Kernel;return K.addDays(K.deviceLogicalToday(stage2Test.repository.read('settings')?.dayStart),-10);});
  await c.addInitScript(({key,value})=>{if(!localStorage.getItem('pos:spirit:planted')){localStorage.setItem(key,value);localStorage.setItem('pos:spirit:planted','1');}},
   {key:upgraded,value:JSON.stringify({settings:{threshold:0.7},ledger:{[old]:{at:old+'T11:00:00Z',planned:[{id:'old-1',key:'gym|dow0|07',activityId:'gym',start:420,outcome:'dismissed'}]}},dismissed:{'gym|dow0|07':[old]},unmuted:{'run|dow6|10':true},chat:[{role:'user',text:'private question',at:Date.now()}],briefs:{},sent:[]})});
  await c.reload();await ready(c);
  // The move into synced records happens just after start; wait for it rather than racing it.
  await c.waitForFunction(()=>{const r=stage2Test.repository.read('spirit-v1');return !!r?.['dismissed:'+stage2Test.repository.deviceId];},null,{timeout:20000});
  const moved=await c.evaluate(()=>({synced:stage2Test.repository.read('spirit-v1'),device:stage2Test.repository.deviceId,chat:PersonalOSSpirit.memory.chat.length}));
  assert.deepEqual(moved.synced['dismissed:'+moved.device],{'gym|dow0|07':[old]});
  assert.deepEqual(moved.synced['unmuted:'+moved.device],{'run|dow6|10':true});
  assert.equal(moved.synced.settings.threshold,0.7);
  assert(!JSON.stringify(moved.synced).includes('private question'),'conversations stay on the device');
  assert.equal(moved.chat,1);
  // Server: these exact records pass validation after migration 025, and are refused before it.
  const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
  const check=async upTo=>{const db=await emptyDatabase();await migrate(db,{upTo});const out=[];
   for(const row of learned.wire){try{await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(row)]);out.push('ok');}catch(e){out.push(e.message);}}
   const bad={...learned.wire.find(r=>r.entityType==='spiritState'),id:'legacy:spirit-v1:anything-else'};
   try{await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(bad)]);out.push('bad accepted');}catch(e){out.push('bad refused');}
   await db.close();return out;};
  const after=await check(null),before=await check('024');
  assert(after.slice(0,-1).every(x=>x==='ok'),after.join(' | '));assert.equal(after.at(-1),'bad refused');
  assert(before.some(x=>/Unsupported record type: spiritState/.test(x)),before.join(' | '));
  console.log('PASS Spirit learns on one device ('+learned.added+' preloaded, 1 dismissal) and a fresh browser shows the same dismissals and ledger without replanning; the server accepts these records after 025 and refused them before');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
