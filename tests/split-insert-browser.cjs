// Splitting an entry and inserting another inside it (v0.9.82), with the clock fixed on Monday
// 2026-11-16 07:00 New York, the day starting at 08:00: Admin 30m, Deep work pinned 8:30 for 2h,
// Reading 30m, Exercise 30m.
// The ✂ on a row opens a panel: search the activity, place it on the bar (click, arrow keys, or the
// start and length fields), Insert. Deep work is cut around it and nothing else moves; Undo puts the
// day back. The editor's "Split and insert inside…" opens the same panel. Dragging an entry onto
// another and holding splits that one around it (a dashed block shows where); a quick drop only
// reorders; too short says so and only reorders. The same with the touch handle on a phone.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1),node('admin','Admin','work',1)),node('self','Self','self',0,node('read','Reading','self',1),node('gym','Exercise','self',1)),node('rel','Relationships','rel',0,node('call','Call family','rel',1))];
const E=(id,a,m,x={})=>({id,date:'2026-11-16',activityId:a,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-16T12:00:00Z',...x});
const DAY=[E('a','admin',30),E('w','deep',120,{startTime:'08:30',note:'chapter 3'}),E('r','read',30),E('g','gym',30)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const start=async opts=>{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-16T07:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'08:00'});app.set('log:2026-11-16',day);app.set('log-index',['2026-11-16']);await stage2Test.repository.flush();},[tax,DAY]);
   await page.locator('#entryrow-w').waitFor();return {ctx,page,errors};};
  const shape=page=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-16').map(e=>[e.activityId,e.startTime||'',e.durationMin]));
  const reset=page=>page.evaluate(async day=>{stage2Test.app().set('log:2026-11-16',day);await stage2Test.repository.flush();},DAY);
  const {ctx,page,errors}=await start({});

  // 1. The ✂ panel.
  await page.locator('#entryrow-w').getByRole('button',{name:'Split and insert inside'}).click();
  const panel=page.getByRole('group',{name:'Split Deep work and insert inside it'});await panel.waitFor();
  assert.match(await panel.textContent(),/^Insert inside Deep work 8:30 AM – 10:30 AM/);
  const insert=panel.getByRole('button',{name:'Insert',exact:true});assert.equal(await insert.isDisabled(),true,'nothing chosen yet');
  assert.equal(await panel.getByLabel('Starts at').inputValue(),'09:15','placed in the middle by default');assert.equal(await panel.getByLabel('Minutes').inputValue(),'30');
  await panel.getByLabel('Activity to insert').fill('call');await panel.getByRole('option',{name:/^Call family/}).click();
  const times=()=>panel.locator('.pos-split-times').innerText();
  assert.equal((await times()).replace(/\s+/g,' '),'8:30 AM – 9:15 AM Call family · 9:15 AM – 9:45 AM 9:45 AM – 10:30 AM');
  const bar=panel.locator('.pos-split-bar'),b=await bar.boundingBox();await page.mouse.click(b.x+b.width*0.25,b.y+b.height/2);
  assert.equal(await panel.getByLabel('Starts at').inputValue(),'08:45','a click on the bar centres it there');
  await panel.getByRole('slider').focus();await page.keyboard.press('ArrowRight');assert.equal(await panel.getByLabel('Starts at').inputValue(),'08:50','arrow keys move it 5 minutes');
  await panel.getByLabel('Starts at').fill('09:05');await panel.getByLabel('Minutes').fill('20');
  assert.match(await times(),/9:05 AM – 9:25 AM/);
  await panel.getByLabel('Minutes').fill('120');await panel.getByText('Deep work is too short for 120 minutes: it must keep at least 5 of its own.').waitFor();assert.equal(await insert.isDisabled(),true);
  await panel.getByLabel('Minutes').fill('20');await panel.getByLabel('Starts at').fill('08:31');await panel.getByText('Start at 8:30 AM, between 8:35 AM and 10:05 AM, or at 10:10 AM.').waitFor();
  await panel.getByLabel('Starts at').fill('09:05');await insert.click();await panel.waitFor({state:'detached'});
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',35],['call','09:05',20],['deep','09:25',65],['read','',30],['gym','',30]],'cut around it; the rest of the day keeps its times');
  const saved=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-16'));
  assert.equal(saved[3].note,'chapter 3','both parts keep the note');assert.equal(saved[3].continuedFrom,'w');
  const note=page.locator('#pos-split-note');assert.equal(await note.locator('span').textContent(),'Split Deep work around Call family, 9:05 AM – 9:25 AM.');
  await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
  assert.deepEqual(await shape(page),DAY.map(e=>[e.activityId,e.startTime||'',e.durationMin]),'Undo puts the day back');
  // At the very start or end (v0.9.90): Home / End, or the field; the entry just gives up that end.
  await page.locator('#entryrow-w').getByRole('button',{name:'Split and insert inside'}).click();await panel.waitFor();
  await panel.getByLabel('Activity to insert').fill('call');await panel.getByRole('option',{name:/^Call family/}).click();
  await panel.getByRole('slider').focus();await page.keyboard.press('Home');assert.equal(await panel.getByLabel('Starts at').inputValue(),'08:30','Home: flush with its start');
  assert.equal((await times()).replace(/\s+/g,' ').trim(),'Call family · 8:30 AM – 9 AM 9 AM – 10:30 AM','nothing before it');
  await page.keyboard.press('ArrowRight');assert.equal(await panel.getByLabel('Starts at').inputValue(),'08:35');
  await page.keyboard.press('ArrowLeft');assert.equal(await panel.getByLabel('Starts at').inputValue(),'08:30');
  await page.keyboard.press('End');assert.equal(await panel.getByLabel('Starts at').inputValue(),'10:00','End: flush with its end');
  await insert.click();await panel.waitFor({state:'detached'});
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',90],['call','10:00',30],['read','',30],['gym','',30]],'the entry stops at 10; the rest of the day keeps its times');
  assert.equal(await note.locator('span').textContent(),'Added Call family at the end of Deep work, 10 AM – 10:30 AM.');
  await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
  await page.locator('#entryrow-w').getByRole('button',{name:'Split and insert inside'}).click();await panel.waitFor();
  await panel.getByLabel('Activity to insert').fill('call');await panel.getByRole('option',{name:/^Call family/}).click();
  await panel.getByLabel('Starts at').fill('08:30');await insert.click();await panel.waitFor({state:'detached'});
  assert.deepEqual(await shape(page),[['admin','',30],['call','08:30',30],['deep','09:00',90],['read','',30],['gym','',30]],'at the start: it comes first and the entry starts after it');
  assert.equal(await note.locator('span').textContent(),'Added Call family at the start of Deep work, 8:30 AM – 9 AM.');
  await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
  console.log('PASS the ✂ panel: search, place on the bar (click, arrows, Home/End, fields), at the very start or end too; Insert cuts or trims the entry and nothing else moves; Undo');

  // 2. From the editor.
  await page.locator('#entryrow-w [data-pos-name]').click();await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).click();
  await page.getByRole('button',{name:'✂︎ Split and insert inside…'}).click();await panel.waitFor();
  assert.equal(await page.locator('[data-pos-entry-form="w"]').count(),0,'the editor makes way for the panel');
  await panel.getByRole('button',{name:'Close'}).click();await panel.waitFor({state:'detached'});
  console.log('PASS the editor\'s "Split and insert inside…" opens the same panel');

  // 3. Dragging onto another entry and holding.
  const drag=async(from,to,{hold,frac=0.5,shot}={})=>{const s=page.locator('#entryrow-'+from),d=page.locator('#entryrow-'+to);await d.evaluate(x=>x.scrollIntoView({block:'center'}));
   const a=await s.boundingBox(),t=await d.boundingBox();await page.mouse.move(a.x+300,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+310,a.y+a.height/2-8,{steps:3});
   await page.mouse.move(t.x+t.width*frac,t.y+t.height/2,{steps:6});let ghost=null;
   if(hold){for(let k=0;k<8;k++){await page.waitForTimeout(100);await page.mouse.move(t.x+t.width*frac+(k%2),t.y+t.height/2);}ghost=await d.locator('.pos-split-ghost').textContent().catch(()=>null);}
   await page.mouse.up();await page.waitForTimeout(150);return ghost;};
  assert.equal(await drag('r','w',{hold:true}),'Reading · 9:15 AM – 9:45 AM','held: a dashed block shows where it goes');
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',45],['read','09:15',30],['deep','09:45',45],['gym','',30]],'dropped: Deep work is cut around Reading');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  assert.equal(await drag('r','w',{hold:true,frac:0.97}),'Reading · 10 AM – 10:30 AM','held near its end: flush with the end');
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',90],['read','10:00',30],['gym','',30]],'dropped there: the entry just stops earlier');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  await drag('g','w',{hold:false});
  // v0.9.93: a quick drop only moves it, and never pushes a pinned entry: Deep work is pinned at 8:30 with no room before it.
  assert.deepEqual((await shape(page)).map(x=>x[0]),['admin','deep','read','gym'],'no room before the pinned 8:30: not moved');
  await page.waitForFunction(()=>/Not enough room: Exercise \(30m\) would push Deep work/.test(document.body.innerText),null,{timeout:5000});
  await reset(page);
  assert.match(await drag('g','a',{hold:true}),/^Too short to hold Exercise \(30 min\)/,'too short: it says so');
  assert.deepEqual((await shape(page)).map(x=>x[0]),['admin','deep','read','gym'],'and, with no room before the pinned 8:30, does not move it either');
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  console.log('PASS dragging an entry onto another and holding splits that one around it; a quick drop only moves (never pushing a pinned entry); too short says so');

  // 4. A phone: the touch handle does the same.
  const phone=await start({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const p=phone.page,cdp=await phone.ctx.newCDPSession(p);
  const handle=p.locator('#entryrow-r').getByRole('button',{name:'Reorder entry'}),target=p.locator('#entryrow-w');await target.evaluate(x=>x.scrollIntoView({block:'center'}));
  const h=await handle.boundingBox(),t=await target.boundingBox(),pt=(x,y)=>[{x:Math.round(x),y:Math.round(y)}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(h.x+h.width/2,h.y+h.height/2)});
  for(let k=1;k<=6;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(h.x+h.width/2+(t.x+t.width*0.5-h.x-h.width/2)*k/6,h.y+h.height/2+(t.y+t.height/2-h.y-h.height/2)*k/6)});
  for(let k=0;k<8;k++){await p.waitForTimeout(100);await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(t.x+t.width*0.5+(k%2),t.y+t.height/2)});}
  assert.match(await target.locator('.pos-split-ghost').textContent(),/^Reading · /,'held on the phone: the dashed block shows');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(150);
  assert.deepEqual((await shape(p)).map(x=>x[0]),['admin','deep','read','deep','gym'],'released: split around it');
  assert.equal(phone.errors.length,0,phone.errors.join('\n'));await phone.ctx.close();
  console.log('PASS on a phone, holding an entry\'s handle over another splits that one around it');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
