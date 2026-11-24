// "Ways to ask Spirit" (v0.9.91), in the built app with made-up data: folded under the chat in the Chat tab; tapping an
// example puts it in the message box without sending it; every example listed as "done at once" really is answered
// without a model; the to-do examples read as the guide says.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work'),node('admin','Admin','work')),node('self','Self','self',node('gym','Gym','self'))];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_CONNECTION/.test(m.text()))errors.push('console: '+m.text().slice(0,400));});page.on('dialog',d=>d.dismiss());
  await page.clock.install({time:new Date('2026-11-12T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  await page.evaluate(async taxonomy=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});await repo.flush();},taxonomy);
  await page.evaluate(()=>{PersonalOSSpirit.todos.scan();PersonalOSSpirit.open('ask');});

  // 1. Folded under the chat, in the Chat tab; open, it lists every way to ask.
  const ways=page.locator('details.sp-ways');await ways.waitFor();
  assert.equal(await ways.evaluate(d=>d.open),false,'folded by default, so the chat stays clean');
  assert.equal(await page.locator('.sp-tabs button').count(),7,'no new tab');
  await ways.locator('summary').click();
  assert.deepEqual(await ways.locator('.sp-ways-part h4').allTextContents(),['In this chat, done at once','In this chat, with your model','To-dos, anywhere you write','Rules','Elsewhere']);
  console.log('PASS "Ways to ask Spirit" is folded under the chat in the Chat tab, with five parts');

  // 2. Tapping an example fills the box, without sending.
  const box=page.getByLabel('Message to the spirit');
  await ways.getByRole('button',{name:'todo: call the bank tomorrow'}).click();
  assert.equal(await box.inputValue(),'todo: call the bank tomorrow');assert.equal(await page.locator('.sp-msg').count(),0,'not sent');
  await box.press('Enter');await page.locator('.sp-msg.sp-assistant').filter({hasText:'To-do: call the bank'}).waitFor();
  const t=await page.evaluate(()=>PersonalOSSpirit.todos.list().find(x=>x.title==='call the bank'));assert.equal(t.day,'2026-11-13');
  assert.equal(await page.locator('details.sp-ways').evaluate(d=>d.open),true,'stays open after sending');
  console.log('PASS an example goes in the message box (not sent); sent, it does what it says');

  // 3. Every "done at once" example is answered without a model.
  const quick=await page.locator('details.sp-ways .sp-ways-part').first().locator('.sp-ways-ex').allTextContents();
  assert.ok(quick.length>=9,quick.join(' | '));
  for(const q of quick.slice(1)){const r=await page.evaluate(q=>PersonalOSSpirit.ask(q).then(r=>({text:r.text,offline:!!r.offline})),q);
   assert.ok(r.text&&!r.offline,`"${q}" should be answered at once: ${JSON.stringify(r)}`);}
  console.log('PASS every "done at once" example is answered without a model');

  // 4. The to-do forms in the guide read as it says.
  const K=await import('file://'+path.resolve(__dirname,'../src/kernel/todos.js'));
  const read=['dentist tomorrow at 3pm','report thu 2h','call mom next week thu','taxes by fri','forms due nov30!','reply within 3 days','slides thu by fri','slides thu–fri','call grandma next week'].map(x=>{const r=K.readTodoText(x,'2026-11-12');return [r.day,r.deadline,r.notBefore,r.week,r.hard];});
  assert.deepEqual(read,[['2026-11-13',null,null,false,false],['2026-11-12',null,null,false,false],['2026-11-19',null,null,false,false],[null,'2026-11-13',null,false,false],[null,'2026-11-30',null,false,true],[null,'2026-11-15',null,false,false],[null,'2026-11-13','2026-11-12',false,false],[null,'2026-11-13','2026-11-12',false,false],[null,'2026-11-20','2026-11-16',true,false]]);
  console.log('PASS the to-do examples read as the guide says (day, deadline, start, next week)');

  await page.screenshot({path:path.resolve(__dirname,'../dist/ways-to-ask.png'),fullPage:false});
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
