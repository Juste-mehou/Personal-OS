// Splitting an entry and inserting another inside it (v0.9.82), with the clock fixed on Monday
// 2026-11-16 07:00 New York, the day starting at 08:00: Admin 30m, Deep work pinned 8:30 for 2h,
// Reading 30m, Exercise 30m.
// The ✂ on a row opens a panel: search the activity, place it on the bar (click, arrow keys, or the
// start and length fields), Insert. Deep work is cut around it and nothing else moves; Undo puts the
// day back. (The editor's "Split and insert inside…" went with the editor, v0.9.129.) Dragging an entry onto
// another and holding it there 1.5 s splits that one around it (a dashed block shows where); until then only the
// interstice nearest the pointer is marked and releasing moves it there (v0.9.142); too short says so and only
// moves. The same with the touch handle on a phone.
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

  // 2. (The editor and its "Split and insert inside…" are gone since v0.9.129; the ✂ on the row is the way in.)

  // 3. Dragging onto another entry: until it has been held there 1.5 s (v0.9.142; 0.55 s before), only the interstice
  // between the two entries nearest the pointer is marked, one green line, and releasing moves the entry there (the top
  // half of an entry is the interstice above it, the bottom half the one below it). Held 1.5 s, the split is on: the
  // line goes and a dashed block shows where it goes inside.
  assert.equal(await page.evaluate(()=>Stage2Split.HOLD_MS),1500);
  /* What shows while dragging: the dashed block's text and the line (the entry under it, '' at the end, its top and the rows around it). */
  const seen=(pg,host)=>pg.evaluate(host=>{const bar=document.getElementById('pos-gap-line'),b=bar?.getBoundingClientRect();
   return {ghost:host?document.querySelector('#entryrow-'+host+' .pos-split-ghost')?.textContent??null:null,line:bar?bar.dataset.before:null,top:b?b.top+b.height/2:null,
    rows:Object.fromEntries([...document.querySelectorAll('[id^="entryrow-"]')].map(r=>{const x=r.getBoundingClientRect();return [r.id.slice(9),[x.top,x.bottom]];}))};},host);
  const between=(v,a,b)=>{const lo=a?v.rows[a][1]:-1e9,hi=b?v.rows[b][0]:1e9;return v.top>lo-1&&v.top<hi+1&&(!a||!b||v.top>=lo&&v.top<=hi);};
  /* Drags `from` onto `to` (fx, fy across and down it; y: a point of its own), looks at each of `at` (ms held), then releases. */
  const drag=async(from,to,{fx=0.5,fy=0.3,y=null,at=[]}={})=>{const s=page.locator('#entryrow-'+from),d=page.locator('#entryrow-'+to);await d.evaluate(x=>x.scrollIntoView({block:'center'}));
   const a=await s.boundingBox(),t=await d.boundingBox(),X=t.x+t.width*fx,Y=y?y(t):t.y+t.height*fy;await page.mouse.move(a.x+300,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+310,a.y+a.height/2-8,{steps:3});
   await page.mouse.move(X,Y,{steps:6});const out=[];let held=0;
   for(const ms of at){while(held<ms){await page.waitForTimeout(100);held+=100;await page.mouse.move(X+(held/100%2),Y);}out.push(await seen(page,to));}
   await page.mouse.up();await page.waitForTimeout(150);return out;};
  let [v]=await drag('r','w',{fx:0.5,fy:0.5,at:[1700]});
  assert.equal(v.ghost,'Reading · 9:15 AM – 9:45 AM','held 1.5 s: a dashed block shows where it goes');assert.equal(v.line,null,'and no line');
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',45],['read','09:15',30],['deep','09:45',45],['gym','',30]],'dropped: Deep work is cut around Reading');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  [v]=await drag('r','w',{fx:0.97,at:[1700]});assert.equal(v.ghost,'Reading · 10 AM – 10:30 AM','held near its end: flush with the end');
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',90],['read','10:00',30],['gym','',30]],'dropped there: the entry just stops earlier');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  // Exercise on Deep work's bottom half: at 1 s no split, the line between Deep work and Reading; at 1.7 s the split.
  let [early,late]=await drag('g','w',{fy:0.75,at:[1000,1700]});
  assert.equal(early.ghost,null,'1 s on Deep work: not split yet');assert.equal(early.line,'r','the line is above Reading');assert.ok(between(early,'w','r'),'in the 4 px between Deep work and Reading: '+JSON.stringify(early));
  assert.match(late.ghost,/^Exercise · /,'1.7 s: the split is on');assert.equal(late.line,null,'and the line goes');
  assert.deepEqual((await shape(page)).map(x=>x[0]),['admin','deep','gym','deep','read'],'released then: Deep work is cut around Exercise');
  await reset(page);
  // Released after 1 s (more than the old 0.55 s): it moves into the interstice, nothing is split.
  [v]=await drag('g','w',{fy:0.75,at:[1000]});assert.equal(v.ghost,null);assert.equal(v.line,'r');
  assert.deepEqual(await shape(page),[['admin','',30],['deep','08:30',120],['gym','',30],['read','',30]],'released at 1 s: Exercise moves between Deep work and Reading');
  await reset(page);
  // The bottom half of the last entry: at the end of the day.
  [v]=await drag('a','g',{fy:0.8,at:[300]});assert.equal(v.line,'','the line is under the last entry');assert.ok(between(v,'g',null),JSON.stringify(v));
  assert.deepEqual((await shape(page)).map(x=>x[0]),['deep','read','gym','admin'],'released: at the end');
  await reset(page);
  // The 4 px between two rows counts too.
  [v]=await drag('a','r',{y:t=>t.y+t.height+2,at:[300]});assert.equal(v.line,'g');assert.ok(between(v,'r','g'),JSON.stringify(v));
  assert.deepEqual((await shape(page)).map(x=>x[0]),['deep','read','admin','gym'],'released in the gap itself: it goes there');
  await reset(page);
  // Where the entry already is, nothing is marked, and releasing leaves it there.
  [v]=await drag('r','w',{fy:0.75,at:[300]});assert.equal(v.line,null,'just above itself: no line');
  [v]=await drag('r','g',{fy:0.25,at:[300]});assert.equal(v.line,null,'just under itself: no line');
  assert.deepEqual(await shape(page),DAY.map(e=>[e.activityId,e.startTime||'',e.durationMin]),'left where it was');
  // v0.9.93: a move never pushes a pinned entry: Deep work is pinned at 8:30 with no room before it.
  [v]=await drag('g','w',{fy:0.25});
  assert.deepEqual((await shape(page)).map(x=>x[0]),['admin','deep','read','gym'],'no room before the pinned 8:30: not moved');
  await page.waitForFunction(()=>/Not enough room: Exercise \(30m\) would push Deep work/.test(document.body.innerText),null,{timeout:5000});
  await reset(page);
  [v]=await drag('g','a',{fy:0.25,at:[1700]});assert.match(v.ghost,/^Too short to hold Exercise \(30 min\)/,'too short: it says so');assert.equal(v.line,'a','and the line stays, as releasing moves it there');
  assert.deepEqual((await shape(page)).map(x=>x[0]),['admin','deep','read','gym'],'and, with no room before the pinned 8:30, does not move it either');
  assert.equal(await page.locator('#pos-gap-line').count(),0,'nothing left on screen');
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  console.log('PASS dragging an entry onto another: until 1.5 s only the nearest interstice is marked (top half above, bottom half below, the 4 px between too, the end under the last; not where it already is) and releasing moves it there; held 1.5 s the split is on; never pushing a pinned entry; too short says so');

  // 4. A phone: the touch handle does the same.
  const phone=await start({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const p=phone.page,cdp=await phone.ctx.newCDPSession(p);
  const pt=(x,y)=>[{x:Math.round(x),y:Math.round(y)}];
  const touch=async(from,to,{fy=0.3,at=[]}={})=>{const handle=p.locator('#entryrow-'+from).getByRole('button',{name:'Reorder entry'}),target=p.locator('#entryrow-'+to);await target.evaluate(x=>x.scrollIntoView({block:'center'}));
   const h=await handle.boundingBox(),t=await target.boundingBox(),X=t.x+t.width*0.5,Y=t.y+t.height*fy;
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(h.x+h.width/2,h.y+h.height/2)});
   for(let k=1;k<=6;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(h.x+h.width/2+(X-h.x-h.width/2)*k/6,h.y+h.height/2+(Y-h.y-h.height/2)*k/6)});
   const out=[];let held=0;for(const ms of at){while(held<ms){await p.waitForTimeout(100);held+=100;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(X+(held/100%2),Y)});}out.push(await seen(p,to));}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(150);return out;};
  [early,late]=await touch('r','w',{fy:0.3,at:[1000,1700]});
  assert.equal(early.ghost,null,'1 s on the phone: not split yet');assert.equal(early.line,'w','the line above Deep work');assert.ok(between(early,'a','w'),JSON.stringify(early));
  assert.match(late.ghost,/^Reading · /,'held 1.5 s on the phone: the dashed block shows');assert.equal(late.line,null);
  assert.deepEqual((await shape(p)).map(x=>x[0]),['admin','deep','read','deep','gym'],'released: split around it');
  await reset(p);
  [v]=await touch('g','w',{fy:0.75,at:[1000]});assert.equal(v.ghost,null);assert.equal(v.line,'r','the line between Deep work and Reading');assert.ok(between(v,'w','r'),JSON.stringify(v));
  assert.equal(await p.locator('#entryrow-w.pos-reorder-target').count(),0,'the entry under the finger is not marked itself');
  assert.deepEqual(await shape(p),[['admin','',30],['deep','08:30',120],['gym','',30],['read','',30]],'released at 1 s: moved there, not split');
  assert.equal(await p.locator('#pos-gap-line').count(),0);
  assert.equal(phone.errors.length,0,phone.errors.join('\n'));await phone.ctx.close();
  console.log('PASS on a phone, the touch handle: 1 s on an entry marks the interstice and releasing moves it there; held 1.5 s the entry is split around it');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
