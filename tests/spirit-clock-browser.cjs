// No clock running (v0.9.41), in the built app with the clock fixed on Tuesday 2026-11-10 09:00 New
// York: after 15 minutes without a running timer, today's pill asks whether it is on purpose;
// "Start the clock" times the entry scheduled now until its end; "Yes, on purpose" is remembered
// until a clock runs again; the minutes can be changed, and 0 turns it off.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);
   app.set('log:2026-11-10',[{id:'w',activityId:'deep',startTime:'09:00',durationMin:120,requestedDurationMin:120,locked:true,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},[node('work','Work','work',0,node('deep','Deep work','work',1))]);
  const notice=()=>page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='clock')?.text||null);
  assert.equal(await notice(),null,'not before 15 minutes');
  await page.clock.fastForward(16*60000);
  assert.equal(await notice(),'No clock has been running for 16 min (since 9:00 AM). Is that on purpose?');
  const strip=page.locator('section.sp-day').first();await strip.locator('.sp-day-toggle').click();
  await strip.getByRole('button',{name:/^Run current entry: Deep work until 11(:00)?\sAM$/}).click();
  const t=await page.evaluate(()=>stage2Test.repository.read('timer-live'));assert.equal(t.label,'Deep work');assert.equal(t.running,true);assert.equal(t.entryId,'w');
  assert.equal(t.endTs,Date.parse('2026-11-10T11:00:00-05:00'));assert.equal(await notice(),null,'running clock, no question');
  // The timer is stopped: 15 minutes later the question comes back; "on purpose" is remembered.
  await page.evaluate(()=>{const a=stage2Test.app(),t=stage2Test.repository.read('timer-live');a.set('timer-live',{...t,running:false,remainingMs:t.endTs-Date.now()});});
  await page.clock.fastForward(16*60000);assert.match(await notice(),/^No clock has been running for 1[67] min \(since 9:16 AM\)/);
  await strip.getByRole('button',{name:'Yes, on purpose'}).click();assert.equal(await notice(),null);
  await page.clock.fastForward(30*60000);assert.equal(await notice(),null,'remembered until a clock runs again');
  // The minutes are a setting; 0 turns it off.
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.clockIdleMinutes=0;});await page.evaluate(()=>{PersonalOSSpirit.memory.clockAck=null;});assert.equal(await notice(),null);
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.clockIdleMinutes=30;});assert.match(await notice(),/^No clock has been running for/);
  // With nothing scheduled now, the next entry today is offered, run from now for its length.
  await page.evaluate(async()=>{const app=stage2Test.app();app.set('log:2026-11-10',[...stage2Test.repository.read('log:2026-11-10'),{id:'n',activityId:'deep',startTime:'15:00',durationMin:45,requestedDurationMin:45,locked:true,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}]);await stage2Test.repository.flush();});
  await page.clock.fastForward(2*3600000);/* after Deep work ended */
  const nx=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='clock'));assert.equal(nx.entry.id,'n');assert.equal(nx.entry.current,false);
await strip.getByRole('button',{name:/^Run next entry now: Deep work until 12:\d\d\sPM$/}).waitFor();
  await page.evaluate(()=>PersonalOSSpirit.open('activity'));await page.locator('.sp-shell').getByText('Started the clock for Deep work until 11',{exact:false}).waitFor();
  await page.locator('.sp-shell').getByText('You said the time without a clock since 9:16 AM was on purpose').waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS no clock running: asked after 15 minutes in the pill; Run current entry times the entry scheduled now until its end (or the next one from now for its length); on purpose is remembered until a clock runs again; minutes are a setting, 0 turns it off');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
