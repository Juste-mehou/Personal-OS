// Locked entries and Spirit (v0.9.84), with the clock fixed on Tuesday 2026-11-17 08:00 New York.
// A rule can add its entries locked ("Add them locked"), also when it adds without asking. Spirit
// never changes a locked entry without asking: "add without asking" leaves a rule whose time is
// taken by a locked entry as a question; in the pill, "Move it after" (or Replace) on a locked entry
// first asks "Change it anyway?" (Keep leaves the day as it is, Yes does it). Time spent with Spirit
// during a locked entry is held, not cut into it, until the pill gets "Log it there" or "Don't log it".
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1)),node('self','Self','self',0,node('read','Reading','self',1),node('sleep','Sleep','self',1)),node('rel','Relationships','rel',0,node('spirit','With Spirit','rel',1))];
const L=(id,a,t,m)=>({id,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,locked:true,pending:true,note:null,cost:null,loggedAt:'2026-11-17T12:00:00Z'});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-17T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async([t,today])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
   app.set('log:2026-11-17',today);app.set('log-index',['2026-11-17']);await stage2Test.repository.flush();},[tax,[L('w','deep','07:30',90),L('w2','deep','10:00',60)]]);
  const S=(f,a)=>page.evaluate(f,a),day=d=>S(d=>(stage2Test.repository.read('log:'+d)||[]).map(e=>[e.activityId,e.startTime,e.durationMin,!!e.locked]),d);

  // 1. A rule can add its entries locked, also without asking.
  const sleep=await S(()=>PersonalOSSpirit.saveRule({text:'Sleep at 22:00 for 8 hours',activityId:'sleep',days:[3],start:'22:00',minutes:480,auto:true,lock:true,createdAt:'2026-11-01T12:00:00.000Z'}).id);
  assert.ok(await S(()=>PersonalOSSpirit.autoAdd())>=1);
  assert.deepEqual((await day('2026-11-18')).find(x=>x[0]==='sleep'),['sleep','22:00',480,true],'added without asking, locked');
  await S(id=>PersonalOSSpirit.editRule(id),sleep);const shell=page.locator('.sp-shell');
  assert.equal(await shell.getByLabel('Add them locked').isChecked(),true,'the form shows the option');
  await shell.getByLabel('Add them locked').uncheck();await shell.getByRole('button',{name:'Save rule'}).click();
  await page.waitForFunction(id=>PersonalOSSpirit.rules().find(r=>r.id===id).lock===false,sleep);
  await S(()=>PersonalOSSpirit.closeShell?.());
  console.log('PASS a rule can add its entries locked (also without asking); the Rules form has the option');

  // 2. "Add without asking" never moves a locked entry: the rule waits as a question.
  const read=await S(()=>PersonalOSSpirit.saveRule({text:'Reading at 9:30 for an hour',activityId:'read',days:[2],start:'09:30',minutes:60,auto:true,createdAt:'2026-11-01T12:00:00.000Z'}).id);
  await S(()=>PersonalOSSpirit.autoAdd());
  assert.deepEqual(await day('2026-11-17'),[['deep','07:30',90,true],['deep','10:00',60,true]],'nothing added, nothing moved');
  const info=await S(()=>PersonalOSSpirit.dayInfo('2026-11-17'));assert.ok(info.notices.some(n=>n.kind==='conflict'&&n.ruleId),'it asks instead');
  console.log('PASS "add without asking" leaves a locked entry alone and asks instead');

  // 3. In the pill: Move it after asks first.
  await page.getByRole('tab',{name:'Daily schedule'}).click();const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:/Spirit/}).click();
  const conflict=strip.locator('.sp-day-notice[data-kind=conflict]');await conflict.waitFor();
  await conflict.getByRole('button',{name:/^Add Reading.*move Deep work after it/}).click();
  const ask=strip.getByRole('alertdialog',{name:'Change a locked entry?'});
  assert.equal((await ask.locator('span').first().textContent()).replace(/\s+/g,' '),'🔒 Deep work (10 AM – 11 AM) is locked. Change it anyway?');
  assert.deepEqual(await day('2026-11-17'),[['deep','07:30',90,true],['deep','10:00',60,true]],'nothing yet');
  await ask.getByRole('button',{name:'Keep it as it is'}).click();await ask.waitFor({state:'detached'});
  assert.deepEqual(await day('2026-11-17'),[['deep','07:30',90,true],['deep','10:00',60,true]],'kept');
  await conflict.getByRole('button',{name:/^Add Reading.*move Deep work after it/}).click();await ask.getByRole('button',{name:'Yes, change it'}).click();await ask.waitFor({state:'detached'});
  assert.deepEqual(await day('2026-11-17'),[['deep','07:30',90,true],['read','09:30',60,true],['deep','10:30',60,true]].map((x,i)=>i===1?['read','09:30',60,false]:x),'once you say yes: moved, and still locked');
  console.log('PASS in the pill, changing a locked entry asks "Change it anyway?"; Keep leaves the day, Yes does it and keeps the lock');

  // 4. Time with Spirit during a locked entry is held, then asked about.
  const at=(h,m)=>new Date(`2026-11-17T${h}:${m}:00-05:00`).getTime();
  const r=await S(([a,b])=>PersonalOSSpirit.logSession(a,b),[at('07','40'),at('07','55')]);
  assert.ok(r.held,'held');assert.deepEqual((await day('2026-11-17'))[0],['deep','07:30',90,true],'the locked entry is not cut');
  await S(()=>dispatchEvent(new Event('pos-spirit-change')));
  const held=strip.locator('.sp-day-notice[data-kind=session-locked]');await held.waitFor();
  assert.equal((await held.locator('b').textContent()).replace(/\s+/g,' '),'You spent 15m with Spirit (7:40 AM – 7:55 AM) during Deep work, which is locked. Log it there anyway? That cuts it around it.');
  await held.getByRole('button',{name:"Don't log it"}).click();await held.waitFor({state:'detached'});
  assert.deepEqual((await day('2026-11-17'))[0],['deep','07:30',90,true],'not logged');
  await S(([a,b])=>PersonalOSSpirit.logSession(a,b),[at('07','40'),at('07','55')]);await S(()=>dispatchEvent(new Event('pos-spirit-change')));
  await held.getByRole('button',{name:'Log it there'}).click();await held.waitFor({state:'detached'});
  assert.deepEqual((await day('2026-11-17')).slice(0,3).map(x=>x.slice(0,3)),[['deep','07:30',10],['spirit','07:40',15],['deep','07:55',65]],'logged there once you said so');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS time with Spirit during a locked entry is held until you say Log it there or Don\'t log it');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
