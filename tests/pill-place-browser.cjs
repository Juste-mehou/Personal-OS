// When a proposed entry's time is taken (v0.9.60): Replace it removes what is there whatever its
// status; Move it after pushes what is there and what follows later, locked entries too (once the
// owner says yes to changing a locked one, v0.9.84); Add then
// splits the entry it lands in (notes on both parts, cost on the first). Other time… first says
// what is already at the chosen time; the same choices then apply at that time, and a free time
// gets a plain Add. Clock fixed on Tuesday 2026-11-10 08:00 New York.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('office','Office','work',0,node('work','Work','work',1)),node('self','Self','self',0,node('read','Reading','self',1),node('gym','Gym','self',1),node('lunch','Lunch','self',1))];
const en=(id,activityId,startTime,min,extra={})=>({id,activityId,startTime,durationMin:min,requestedDurationMin:min,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z',...extra});
const day=()=>[en('w','work','11:00',120,{locked:true,pending:false,note:'Deep work on the brief',cost:40}),en('r','read','13:00',30),en('g','gym','15:00',60)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const days=['2026-11-10','2026-11-12','2026-11-13','2026-11-16','2026-11-17','2026-11-18'];
  const rule=await page.evaluate(async({taxonomy,days,d})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});
   for(const x of days)app.set('log:'+x,d.map(e=>({...e,id:e.id+'-'+x})));app.set('log-index',days);await repo.flush();
   return PersonalOSSpirit.saveRule({text:'Weekdays, lunch at 11:30 for an hour',activityId:'lunch',days:[1,2,3,4,5],start:'11:30',minutes:60,createdAt:'2026-11-01T12:00:00.000Z'}).id;},{taxonomy,days,d:day()});
  const plan=d=>page.evaluate(d=>stage2Test.Kernel.plan(stage2Test.repository.read('log:'+d),'06:30').map(r=>[r.entry.activityId,stage2Test.Kernel.formatTime(r.startMin),stage2Test.Kernel.formatTime(r.endMin),!!r.entry.locked,r.entry.note,r.entry.cost]),d);
  // Changing the locked Work entry is refused until the owner says yes (v0.9.84); the pill asks, here the yes is given directly.
  let asked=0;const go=(d,o)=>page.evaluate(({d,o,rule})=>{const r=PersonalOSSpirit.resolveRuleConflict(d,rule,o);if(!r.locked)return r;PersonalOSSpirit.allowLocked(r.locked.ids);return {...PersonalOSSpirit.resolveRuleConflict(d,rule,o),asked:true};},{d,o,rule}).then(r=>{if(r.asked)asked++;return r;});
  // Replace it: the locked, confirmed Work entry goes.
  assert.equal((await go('2026-11-12',{mode:'replace'})).ok,true);
  assert.deepEqual((await plan('2026-11-12')).map(r=>r.slice(0,3)),[['lunch','11:30','12:30'],['read','13:00','13:30'],['gym','15:00','16:00']]);
  // Move it after: Work (locked) and what follows are pushed as far as needed; the gap absorbs the rest.
  assert.equal((await go('2026-11-13',{mode:'move'})).ok,true);
  assert.deepEqual((await plan('2026-11-13')).map(r=>r.slice(0,4)),[['lunch','11:30','12:30',false],['work','12:30','14:30',true],['read','14:30','15:00',false],['gym','15:00','16:00',false]]);
  // Add then: Work is split around lunch; notes on both parts, the cost on the first.
  assert.equal((await go('2026-11-16',{mode:'split'})).ok,true);
  assert.deepEqual(await plan('2026-11-16'),[['work','11:00','11:30',true,'Deep work on the brief',40],['lunch','11:30','12:30',false,null,null],['work','12:30','13:00',true,'Deep work on the brief',null],['read','13:00','13:30',false,null,null],['gym','15:00','16:00',false,null,null]]);
  // Another time: the choices apply at that time (here Reading at 13:00 is pushed), and a free time just adds.
  const busy=await go('2026-11-17',{mode:'add',at:'13:00'});assert.equal(busy.ok,false);assert.match(busy.reason,/^At 1\s?PM it overlaps Reading/);
  assert.equal((await go('2026-11-17',{mode:'move',at:'13:00'})).ok,true);
  assert.deepEqual((await plan('2026-11-17')).map(r=>r.slice(0,3)),[['work','11:00','13:00'],['lunch','13:00','14:00'],['read','14:00','14:30'],['gym','15:00','16:00']],'at the chosen time, not the rule\'s');
  // In the pill (today): Other time… names what is at the chosen time; the choices then apply there; a free time gets a plain Add.
  const strip=page.locator('section.sp-day').first();await strip.locator('.sp-day-toggle').click();
  const item=strip.locator('.sp-day-notice[data-kind=conflict]').first();await item.getByText('Already at that time: Work',{exact:false}).waitFor();
  for(const b of ['Already there','Replace it','Move it after','Add then','Other time…'])await item.getByRole('button',{name:new RegExp('^'+b)}).first().waitFor().catch(async()=>{await item.locator('button',{hasText:b}).first().waitFor();});
  await item.getByRole('button',{name:'Add Lunch at another time'}).click();const t=item.getByLabel('Other time for Lunch');
  await t.fill('14:00');await item.getByText(/^2\s?PM is free\.$/).waitFor();await item.getByRole('button',{name:/^✓ Add at 2\s?PM$/}).waitFor();
  await t.fill('13:00');await item.getByText(/^At 1\s?PM there is already Reading \(1\s?PM – 1:30\s?PM\)\. The choices below apply at 1\s?PM\.$/).waitFor();
  await item.getByRole('button',{name:/^Add Lunch at 1\s?PM and move Reading after it$/}).click();
  assert.deepEqual((await plan('2026-11-10')).map(r=>r.slice(0,3)),[['work','11:00','13:00'],['lunch','13:00','14:00'],['read','14:00','14:30'],['gym','15:00','16:00']]);
  assert.equal(errors.length,0,errors.join('\n'));
  assert.ok(asked>=2,'changing the locked entry asked first');
  console.log('PASS a taken time: Replace it removes what is there (locked too), Move it after pushes it and what follows (locked too), Add then splits the entry (notes on both parts, cost on the first); another time names what is there and the choices apply at that time; a free time just adds');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
