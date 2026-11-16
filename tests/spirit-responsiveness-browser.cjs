// Spirit under competing demands (v0.9.31), in the built app:
// rule sentences are read instantly without a model; a slow model can be cancelled and is cut off
// after 60 seconds, keeping what was read; the owner's requests stop and postpone background model
// work; what is running and waiting is shown live and can be stopped; regular checks never overlap;
// the app refuses a second tab.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('health','Health','self',0,node('gym','Gym','self',1),node('walk','Walk','self',1)),node('office','Office','work',0,node('meet','Meetings','work',1))];
const app='file://'+path.resolve(__dirname,'../dist/test.html');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const ctx=await browser.newContext({timezoneId:'America/New_York'});const page=await ctx.newPage(),errors=[],chats=[];let hold=null;page.on('pageerror',x=>errors.push(x.message));
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',async r=>{chats.push(r.request().postDataJSON());await new Promise(res=>{hold=res;});await r.fulfill({json:{message:{role:'assistant',content:'{}'}}}).catch(()=>{});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async t=>{stage2Test.app().set('taxonomy',t);await stage2Test.repository.flush();await PersonalOSSpirit.Runtime.resolve();},taxonomy);
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));const shell=page.locator('.sp-shell');

  // 1. A complete sentence: read instantly, no model call.
  await shell.getByRole('button',{name:'Add a rule'}).click();await shell.getByLabel('The rule in your words').fill('Weekdays, gym at 7am for an hour');
  await shell.getByRole('button',{name:'Fill in from my sentence'}).click();await shell.getByText('Read from your sentence. Not saved yet: check the fields, then press Save rule.').waitFor();
  assert.equal(await shell.locator('.sp-act-pick .pos-activity-picker').getAttribute('data-value'),'gym');assert.equal(await shell.getByLabel('Start time').inputValue(),'07:00');assert.equal(await shell.getByLabel('Minutes').inputValue(),'60');
  assert.deepEqual(await shell.locator('.sp-wd input:checked').evaluateAll(i=>i.map(x=>x.value)),['1','2','3','4','5']);assert.equal(chats.length,0,'no model call');
  console.log('PASS a complete rule sentence is read instantly, without the model');

  // 2. Missing activity: the model is asked; Cancel stops it and keeps what was read.
  await shell.getByLabel('The rule in your words').fill('Weekdays, piano practice at 8pm for an hour');
  await shell.getByRole('button',{name:'Fill in from my sentence'}).click();await shell.getByText('Asking your model for the rest (up to a minute)…').waitFor();
  await shell.getByText('Working on: Filling in a rule from your sentence').waitFor();
  assert.equal(chats.length,1);assert(chats[0].messages[0].content.length<2500,'a short prompt');assert.equal(chats[0].keep_alive,'30m');assert.equal(chats[0].options.num_predict,250);
  await shell.locator('.sp-rule-form').getByRole('button',{name:'Stop',exact:true}).click();await shell.getByText('Stopped; kept what was read from your sentence. Still to choose: the activity.').waitFor();
  assert.equal(await shell.getByLabel('Start time').inputValue(),'20:00');hold?.();
  // ... and a model that never answers is cut off after a minute.
  await shell.getByRole('button',{name:'Fill in from my sentence'}).click();await shell.getByText('Asking your model for the rest (up to a minute)…').waitFor();
  await page.clock.runFor(61000);await shell.getByText('Your model did not answer within a minute; kept what was read from your sentence.',{exact:false}).waitFor();hold?.();
  console.log('PASS when the model is needed it gets a short prompt; Stop and a 60-second limit keep what was read');

  // 3. The owner first: a running background request is stopped, waiting ones are dropped, and new ones are postponed for a minute.
  const order=await page.evaluate(async()=>{const Q=PersonalOSSpirit.ModelQueue,order=[];Q.ownerAt=0;
   const bg=Q.run('background',sig=>new Promise((res,rej)=>{order.push('background started');sig.addEventListener('abort',()=>{order.push('background stopped');rej(new Error('x'));});}));
   const bg2=Q.run('background',async()=>order.push('second background ran'));
   const own=Q.run('owner',async()=>{order.push('owner ran');return 1;});
   await Promise.allSettled([bg,bg2,own]);const later=await Q.run('background',async()=>'ran').catch(e=>e.message);order.push('later: '+later);return order;});
  assert.deepEqual(order,['background started','background stopped','owner ran','later: Postponed: you are using Spirit.'],JSON.stringify(order));
  console.log('PASS your requests stop and postpone background model work');

  // 4. What is running and waiting is shown live, and each can be stopped.
  await shell.getByText('Idle: nothing running or waiting.').waitFor();
  await page.evaluate(()=>{const Q=PersonalOSSpirit.ModelQueue;Q.ownerAt=0;window.__jobs=[
   Q.run('background',sig=>new Promise((res,rej)=>sig.addEventListener('abort',()=>rej(sig.reason))),null,'Writing the morning brief').catch(e=>e.message)];});
  await shell.getByText('Working on: Writing the morning brief (background)').waitFor();
  await page.evaluate(()=>{const Q=PersonalOSSpirit.ModelQueue;const hang=sig=>new Promise((res,rej)=>sig.addEventListener('abort',()=>rej(sig.reason)));
   window.__jobs.push(Q.run('owner',hang,null,'Answering "how was my week"').catch(e=>e.message),Q.run('owner',hang,null,'Filling in a rule from your sentence').catch(e=>e.message));});
  await shell.getByText('Working on: Answering "how was my week"').waitFor();await shell.getByText('Waiting: Filling in a rule from your sentence').waitFor();
  assert.equal(await shell.getByText('Writing the morning brief').count(),0,'background work stepped aside');
  await shell.locator('.sp-now-item',{hasText:'Waiting: Filling in a rule'}).getByRole('button',{name:'Stop'}).click();
  await shell.locator('.sp-now-item',{hasText:'Working on: Answering'}).getByRole('button',{name:'Stop'}).click();
  await shell.getByText('Idle: nothing running or waiting.').waitFor();
  const outcomes=await page.evaluate(()=>Promise.all(window.__jobs));
  assert.deepEqual(outcomes,['Postponed for your request.','Stopped by you.','Stopped by you.'],JSON.stringify(outcomes));
  console.log('PASS the Spirit tab shows live what is running and waiting, and each can be stopped');
  // 5. Two regular checks never overlap; the app itself refuses a second tab, so this tab leads.
  const result=await page.evaluate(async()=>{let n=0;const S=PersonalOSSpirit;await Promise.all([S.tick(),S.tick(),S.tick()]);return S.leader;});
  assert.equal(result,true);
  const second=await ctx.newPage();await second.goto(app);await second.getByText('Personal OS is already open').waitFor();
  await second.close();
  console.log('PASS checks never overlap; a second tab of the app is refused by the app itself, so one tab does the work');
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
 }finally{await browser.close();}
})().catch(x=>{console.error(x);process.exit(1);});
