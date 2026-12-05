// The activity, on the row (v0.9.126), with made-up data and the clock on Wednesday 2026-11-18 10:10 New York, day
// start 06:30. A click on an entry's name (or Enter on it) opens a small popover: the activity's place in the
// taxonomy, a search to change it (saved through the day's onEdit), and the activities logged together with it.
// "+ with…" adds one to the block with 1/5, taken from the largest part; − and + move a fifth between a part and the
// first one; ✕ gives a part's time back to the first, and a block of one is no block. The block's length never
// changes, so the next entry stays where it was. Each can be undone from the note that follows. A locked entry's
// name asks for "unlock" first. On a phone the popover fits the screen.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('admin','Admin','self',1),node('mail','Email','self',1),node('gym','Gym','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-11-18',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
const DAY=[E('w','write','09:00',60,{note:'draft'}),E('r','read',null,30),E('k','gym','18:00',60,{locked:true})];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(opts={})=>{const ctx=await browser.newContext({viewport:{width:1200,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:2026-11-18',day);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},[tax,DAY]);
   await page.locator('#entryrow-k').waitFor();return {ctx,page};};
  const day=page=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-18').map(e=>[e.activityId,e.requestedDurationMin??e.durationMin,!!e.groupId]));
  const starts=page=>page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-18'),'06:30').map(r=>[r.entry.activityId,stage2Test.Kernel.formatTime(r.startMin)]));
  const pop=page=>page.locator('[data-pos-row-pop=activity]');

  // 1. The name opens the popover; the search changes the activity; Escape and a click elsewhere close it.
  let {ctx,page}=await open();
  const name=page.locator('#entryrow-w [data-pos-name]');assert.equal(await name.getAttribute('aria-label'),'Activity: Writing');
  await name.click();await pop(page).waitFor();assert.equal(await pop(page).locator('.pos-act-path').textContent(),'Self › Writing');
  assert.equal(await page.locator('[data-pos-entry-form]').count()+await page.locator('.pos-row-note textarea').count(),0,'neither the editor nor the note');
  await page.keyboard.press('Escape');await pop(page).waitFor({state:'detached'});
  await name.focus();await page.keyboard.press('Enter');await pop(page).waitFor();await page.mouse.click(5,5);await pop(page).waitFor({state:'detached'});
  await page.locator('#entryrow-r [data-pos-name]').click();await pop(page).getByRole('combobox',{name:'Change the activity'}).fill('email');await page.keyboard.press('Enter');await pop(page).waitFor({state:'detached'});
  assert.deepEqual((await day(page))[1],['mail',30,false],'Reading is now Email, same length');
  await page.keyboard.press('Control+z');await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18')[1].activityId==='read');
  console.log('PASS the name opens the activity popover (click or Enter); its search changes the activity, which Ctrl+Z undoes; Escape or a click elsewhere closes it');

  // 2. + with…: Admin gets 1/5 of Writing's hour; the next entry does not move.
  await name.click();await pop(page).getByRole('button',{name:'+ with…'}).click();await page.keyboard.type('admin');await page.keyboard.press('Enter');
  await pop(page).getByText('Admin',{exact:true}).waitFor();
  assert.deepEqual(await day(page),[['write',48,true],['admin',12,true],['read',30,false],['gym',60,false]]);
  assert.deepEqual((await starts(page))[2],['read','10:00'],'the block is still an hour');
  assert.match(await page.locator('#pos-split-note').textContent(),/^Admin is now logged together with Writing\./);
  assert.deepEqual(await pop(page).locator('.pos-act-share').allTextContents(),['4/5','1/5']);assert.match(await pop(page).locator('.pos-act-head').textContent(),/one block of 1h$/);
  // − and + move a fifth between a part and the first; not below 1/5.
  assert.equal(await pop(page).getByRole('button',{name:'Less of Admin'}).isDisabled(),true);
  await pop(page).getByRole('button',{name:'More of Admin'}).click();await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18')[1].durationMin===24);
  assert.deepEqual(await pop(page).locator('.pos-act-share').allTextContents(),['3/5','2/5']);
  // A third, from the largest part; then ✕ gives a part's time back to the first.
  await pop(page).getByRole('button',{name:'+ with…'}).click();await page.keyboard.type('email');await page.keyboard.press('Enter');await pop(page).getByText('Email',{exact:true}).waitFor();
  assert.deepEqual((await day(page)).slice(0,3),[['write',24,true],['admin',24,true],['mail',12,true]],'3/5 became 2/5 for Email\'s 1/5');
  await pop(page).getByRole('button',{name:'Stop logging Admin together'}).click();await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18').length===4);
  assert.deepEqual((await day(page)).slice(0,2),[['write',48,true],['mail',12,true]]);
  assert.match(await page.locator('#pos-split-note').textContent(),/^Admin is no longer logged with Writing; its time went back to it\./);
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18').length===5);
  await pop(page).waitFor({state:'detached'});await name.click();await pop(page).waitFor();/* the note is outside the popover: pressing Undo closed it */
  await pop(page).getByRole('button',{name:'Stop logging Admin together'}).click();await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18').length===4);
  await pop(page).getByRole('button',{name:'Stop logging Email together'}).click();await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18').length===3);
  assert.deepEqual(await day(page),[['write',60,false],['read',30,false],['gym',60,false]],'a block of one is no block');
  assert.deepEqual((await starts(page))[1],['read','10:00']);
  console.log('PASS "+ with…" logs another activity in the block (1/5 from the largest part), − and + move fifths, ✕ gives the time back, Undo restores; the block keeps its length');

  // 3. A locked entry's name asks for "unlock" first.
  await page.keyboard.press('Escape');await page.locator('#entryrow-k [data-pos-name]').click();
  await page.getByText(/This entry is locked\. Type “unlock”/).waitFor();assert.equal(await pop(page).count(),0);
  console.log('PASS a locked entry\'s name asks for "unlock" first');
  assert.deepEqual(errors,[]);await ctx.close();

  // 4. A phone: the popover fits the screen.
  ({ctx,page}=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true}));
  await page.locator('#entryrow-w [data-pos-name]').tap();await pop(page).waitFor();const b=await pop(page).boundingBox();
  assert.ok(b.x>=0&&b.x+b.width<=390,'fits: '+JSON.stringify(b));
  console.log('PASS on a phone the activity popover fits the screen');
  await ctx.close();
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
