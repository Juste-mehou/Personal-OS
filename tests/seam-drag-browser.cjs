// The seam between two entries (v0.9.135, v0.9.136), with made-up data and the clock on Wednesday 2026-11-18 8:10
// New York, day start 06:30. Between an unlocked entry and the next one, when that one is not pinned, a grip on the
// stubs' column moves where the first ends and the second starts: down takes time from the second, up gives it time;
// the second's end stays, so nothing else moves. While it moves the stubs show their new times; releasing saves,
// with a note that can undo it. Each keeps 5 minutes; 5-minute steps, three pixels a minute (v0.9.139: finer, a step is
// 15 px). Escape cancels; the arrow
// keys move it, Enter or leaving saves. A locked entry keeps its start and end, a pinned one its start: above a pinned
// or locked entry only the end above moves, up to its start; below a locked entry only the start below moves, down
// from its end, and the entry below is pinned there; locked above and pinned below, no grip. A change that would move
// another entry is refused. On a phone, by touch: always shown, a chip above the finger. The entry happening now
// follows the drag (v0.9.139): its strip's fill, and the card's NOW, move with the times while it moves.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('meet','Meetings','self',1),node('read','Reading','self',1),node('gym','Gym','self',1),node('walk','Walk','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-11-18',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
// Writing 9–10 (📌), Meetings 10–11 (follows), Reading 11–11:30 (📌), Walk 11:30–12 (follows), Gym 12–1 (🔒), Reading 1–1:30 (follows).
const PX=3;// pixels a minute
const DAY=[E('w','write','09:00',60),E('m','meet',null,60),E('r','read','11:00',30),E('x','walk',null,30),E('k','gym','12:00',60,{locked:true}),E('y','read',null,30)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(phone=false,time='2026-11-18T08:10:00-05:00')=>{const ctx=await browser.newContext(phone?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'America/New_York'}:{viewport:{width:1200,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();
   page.on('pageerror',x=>errors.push(x.message));await page.clock.install({time:new Date(time)});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:2026-11-18',day);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},[tax,DAY]);
   await page.locator('#entryrow-y .pos-stub').waitFor();return {ctx,page};};
  const clean=t=>t.replace(/\s+/g,' ').trim();
  const stub=(page,id)=>page.locator('#entryrow-'+id+' .pos-stub').evaluate(s=>['start','duration','end'].map(p=>s.querySelector('.pos-stub-'+p).textContent)).then(a=>a.map(clean));
  const log=page=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-18').map(e=>[e.id,e.startTime,e.durationMin,e.requestedDurationMin]));
  const plan=page=>page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-18'),'06:30').map(r=>[r.entry.id,r.startMin,r.endMin]));
  const note=page=>page.locator('#pos-split-note span').textContent();
  const until=(page,id,want)=>page.waitForFunction(([id,want])=>{const s=document.querySelector('#entryrow-'+id+' .pos-stub');return s&&['start','duration','end'].map(p=>s.querySelector('.pos-stub-'+p).textContent.replace(/\s+/g,' ').trim()).join('|')===want.join('|');},[id,want]);
  const grip=(page,id)=>page.locator('[data-pos-seam="'+id+'"]');
  /* Press the grip above `id` and move it by `min` minutes' worth of pixels (in steps); returns where it was pressed. */
  const press=async(page,id,min)=>{const b=await grip(page,id).boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+min*PX,{steps:6});return {x,y};};
  const to=(page,at,min,steps=3)=>page.mouse.move(at.x,at.y+min*PX,{steps});

  let {ctx,page}=await open();
  const day0=await log(page),plan0=await plan(page);

  // 1. Where the grips are: each seam, moving what can move (the pinned Reading and the locked Gym keep their times).
  assert.deepEqual(await page.locator('[data-pos-seam]').evaluateAll(a=>a.map(g=>g.dataset.posSeam+':'+g.dataset.posSeamMode)),
   ['m:both','r:above','x:both','k:above','y:below'],'Writing|Meetings, Meetings|📌 Reading, Reading|Walk, Walk|🔒 Gym, 🔒 Gym|Reading');
  assert.equal(await grip(page,'m').getAttribute('aria-valuetext'),'10 AM: Writing 1h, Meetings 1h');
  assert.equal(await grip(page,'m').getAttribute('aria-label'),'End of Writing, start of Meetings');
  const gb=await grip(page,'m').boundingBox(),wb=await page.locator('#entryrow-w').boundingBox(),mb=await page.locator('#entryrow-m').boundingBox(),sb=await page.locator('#entryrow-w .pos-stub').boundingBox();
  assert.ok(gb.y<wb.y+wb.height&&gb.y+gb.height>mb.y,'it straddles the gap between the two cards: '+JSON.stringify([gb,wb,mb]));
  assert.ok(Math.abs(gb.x+gb.width/2-(sb.x+sb.width/2))<=2,'centred on the stub column');
  assert.equal(await grip(page,'m').evaluate(g=>getComputedStyle(g).opacity),'0','hidden until a card is pointed at, with a mouse');
  await page.locator('#entryrow-w').hover();await page.waitForTimeout(200);
  assert.ok(+await grip(page,'m').evaluate(g=>getComputedStyle(g).opacity)>0.5,'shown while the card above is pointed at');
  assert.equal(await page.evaluate(()=>Stage2Seam.PX),PX,'three pixels a minute');
  console.log('PASS a grip at every seam, each moving what can move (above the pinned Reading and the locked Gym, below Gym); between the cards, on the stubs, shown on pointing');

  // 2. Down 17 px: both stubs change while it moves, nothing saved yet; released, both saved, nothing else moved.
  let at=await press(page,'m',17);
  await until(page,'w',['9 AM','1h 15m','10:15 AM']);await until(page,'m',['10:15 AM','45m','11 AM']);
  assert.deepEqual(await log(page),day0,'nothing saved while it moves');
  assert.equal(await page.locator('#entryrow-w .pos-stub.is-seam-a').count()+await page.locator('#entryrow-m .pos-stub.is-seam-b').count(),2,'both stubs show the change');
  assert.equal(await grip(page,'m').getAttribute('aria-valuetext'),'10:15 AM: Writing 1h 15m, Meetings 45m');
  await to(page,at,31);await until(page,'w',['9 AM','1h 30m','10:30 AM']);await until(page,'m',['10:30 AM','30m','11 AM']);
  await to(page,at,12);await until(page,'m',['10:10 AM','50m','11 AM']);
  await page.mouse.up();
  let now=await log(page);
  assert.deepEqual(now[0],['w','09:00',70,70],'Writing keeps its pin and start, 70 minutes');assert.deepEqual(now[1],['m',null,50,50],'Meetings still follows, 50 minutes');
  assert.deepEqual(now.slice(2),day0.slice(2),'nothing else written');
  assert.deepEqual((await plan(page)).filter(r=>r[0]!=='w'&&r[0]!=='m'),plan0.filter(r=>r[0]!=='w'&&r[0]!=='m'),'nothing else moved');
  assert.equal(await note(page),'Writing now ends at 10:10 AM (1h 10m); Meetings starts then (50m).');
  assert.deepEqual(await stub(page,'w'),['9 AM','1h 10m','10:10 AM']);assert.equal(await page.locator('.pos-stub.is-seam').count(),0);
  console.log('PASS down: Writing ends at 10:15, then 10:30, then 10:10 while it moves, both stubs live, nothing saved; released, Writing 9–10:10 (still 📌) and Meetings 10:10–11 (still follows); nothing else moved');
  // The scale: a 5-minute step is 15 px of travel (it changes halfway, at 7.5 px).
  at=await press(page,'m',0);await page.mouse.move(at.x,at.y+7);await page.waitForTimeout(100);assert.deepEqual(await stub(page,'m'),['10:10 AM','50m','11 AM'],'7 px: not yet');
  await page.mouse.move(at.x,at.y+8);await until(page,'m',['10:15 AM','45m','11 AM']);await page.mouse.move(at.x,at.y+22);await page.waitForTimeout(100);assert.deepEqual(await stub(page,'m'),['10:15 AM','45m','11 AM'],'22 px: still one step');
  await page.mouse.move(at.x,at.y+23);await until(page,'m',['10:20 AM','40m','11 AM']);await page.keyboard.press('Escape');await page.mouse.up();await until(page,'m',['10:10 AM','50m','11 AM']);
  console.log('PASS finer: a 5-minute step takes 15 px (the first at 7.5 px, the next at 22.5 px)');

  // 3. Undo puts both back.
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  assert.deepEqual(await log(page),day0,'Undo restores the day');await until(page,'m',['10 AM','1h','11 AM']);
  console.log('PASS Undo puts both back');

  // 4. Up, past where it was: Meetings gets the time. Each keeps 5 minutes: far down stops at 10:55, far up at 9:05.
  at=await press(page,'m',-40);await until(page,'w',['9 AM','20m','9:20 AM']);await until(page,'m',['9:20 AM','1h 40m','11 AM']);await page.mouse.up();
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',20,20],['m',null,100,100]]);
  at=await press(page,'m',120);await until(page,'m',['10:55 AM','5m','11 AM']);await page.mouse.up();
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',115,115],['m',null,5,5]]);
  at=await press(page,'m',-150);await until(page,'w',['9 AM','5m','9:05 AM']);await page.mouse.up();
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',5,5],['m',null,115,115]]);
  assert.deepEqual((await plan(page)).slice(2),plan0.slice(2),'the rest of the day never moved');
  console.log('PASS up gives Meetings the time (9:20); each keeps 5 minutes: far down stops at 10:55, far up at 9:05; the rest of the day never moved');

  // 5. Escape while dragging, or letting go where it started, changes nothing.
  await page.evaluate(async d=>{stage2Test.app().set('log:2026-11-18',d);await stage2Test.repository.flush();},DAY);await until(page,'m',['10 AM','1h','11 AM']);
  at=await press(page,'m',25);await until(page,'m',['10:25 AM','35m','11 AM']);await page.keyboard.press('Escape');
  await until(page,'m',['10 AM','1h','11 AM']);await to(page,at,60,1);await page.mouse.up();
  assert.deepEqual(await log(page),day0,'Escape: nothing saved, and moving afterwards does nothing');
  at=await press(page,'m',0);await page.mouse.move(at.x,at.y+2);await page.mouse.up();assert.deepEqual(await log(page),day0,'a press without moving saves nothing');
  console.log('PASS Escape while dragging puts the stubs back and saves nothing; a press without moving saves nothing');

  // 6. The keyboard: arrows move it by 5 minutes, Enter saves, Escape cancels, leaving saves.
  await grip(page,'m').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
  await until(page,'w',['9 AM','1h 10m','10:10 AM']);assert.deepEqual(await log(page),day0,'nothing saved yet');
  await page.keyboard.press('Enter');assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',70,70],['m',null,50,50]]);
  await page.keyboard.press('ArrowUp');await until(page,'m',['10:05 AM','55m','11 AM']);await page.keyboard.press('Escape');await until(page,'m',['10:10 AM','50m','11 AM']);
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',70,70],['m',null,50,50]],'Escape cancels');
  await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.press('Tab');
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',55,55],['m',null,65,65]],'leaving it saves');
  console.log('PASS keyboard: ↓↓ then Enter saves 10:10; ↑ then Escape cancels; ↑↑↑ then Tab saves 9:55');

  // 7. The other seam, between a pinned entry and the next: Reading keeps its 📌 and 11 AM; Walk ends at 12 against the locked Gym.
  //    A change left on the first grip with the keys is saved when the other grip is pressed (a press does not move the focus).
  await grip(page,'m').focus();await page.keyboard.press('ArrowDown');await until(page,'m',['10 AM','1h','11 AM']);
  await page.locator('#entryrow-r').hover();at=await press(page,'x',10);
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',60,60],['m',null,60,60]],'the change with the keys was saved first');
  assert.equal(await page.locator('.pos-seam.is-active').count(),1,'only the grip that moves looks active');await page.mouse.up();
  assert.deepEqual((await log(page)).slice(2,4),[['r','11:00',40,40],['x',null,20,20]]);assert.deepEqual(await stub(page,'x'),['11:40 AM','20m','12 PM']);
  console.log('PASS Reading (📌 11 AM) ends at 11:40; Walk 11:40–12, still before the locked Gym; a change left with the keys on the other grip was saved first');

  // 8. A change that would move another entry is refused (an old locked entry with no start of its own sits where the
  //    lengths before it add up to, so changing a shortened entry's length would move it).
  const odd=[E('a','write','09:00',60),E('b','meet',null,120),E('l','gym','11:00',30,{locked:true}),E('o','walk',null,30,{locked:true})];
  const r=await page.evaluate(d=>{const K=stage2Test.Kernel,p0=K.plan(d,'06:30');return {pair:!!Stage2Seam.pair(p0,1),o:p0[3].startMin,r:Stage2Seam.apply(d,'06:30','a','b',615)};},odd);
  assert.ok(r.pair&&r.r.error==='That would move Walk too, so nothing was changed.','refused: '+JSON.stringify(r));
  console.log('PASS a change that would move another entry is refused ("That would move Walk too")');

  // 9. A click on the end still opens its editor; a press on the grip does not.
  await page.locator('#entryrow-w .pos-stub-end').click();await page.locator('[data-pos-stub-editor=end]').waitFor();await page.keyboard.press('Escape');
  at=await press(page,'m',0);await page.mouse.up();assert.equal(await page.locator('[data-pos-stub-editor]').count(),0);
  console.log('PASS a click on the end still opens its editor; the grip opens nothing');

  // 10. Above a pinned entry (Meetings | 📌 Reading 11 AM): only Meetings' end moves, up to 11 and never past it.
  await page.evaluate(async d=>{stage2Test.app().set('log:2026-11-18',d);await stage2Test.repository.flush();},DAY);await until(page,'m',['10 AM','1h','11 AM']);
  assert.equal(await grip(page,'r').getAttribute('aria-label'),'End of Meetings (Reading keeps its time)');
  assert.equal(await grip(page,'r').getAttribute('aria-valuetext'),'11 AM: Meetings 1h; Reading stays at 11 AM');
  at=await press(page,'r',30);await page.waitForTimeout(150);
  assert.deepEqual(await stub(page,'m'),['10 AM','1h','11 AM'],'down stops at the pinned start');
  await to(page,at,-20,4);await until(page,'m',['10 AM','40m','10:40 AM']);
  assert.deepEqual(await stub(page,'r'),['11 AM','30m','11:30 AM'],'Reading does not move');
  assert.equal(await page.locator('#entryrow-r .pos-stub.is-seam').count(),0,'and its stub is not marked as changing');
  assert.deepEqual(await log(page),day0,'nothing saved while it moves');
  await page.mouse.up();
  now=await log(page);assert.deepEqual(now[1],['m',null,40,40]);assert.deepEqual(now.filter(e=>e[0]!=='m'),day0.filter(e=>e[0]!=='m'),'only Meetings written');
  assert.deepEqual((await plan(page)).filter(r=>r[0]!=='m'),plan0.filter(r=>r[0]!=='m'),'nothing else moved: Reading keeps 11 AM, a gap before it');
  assert.equal(await note(page),'Meetings now ends at 10:40 AM (40m); Reading keeps its time (11 AM).');
  at=await press(page,'r',60);await until(page,'m',['10 AM','1h','11 AM']);await page.mouse.up();
  assert.deepEqual((await log(page))[1],['m',null,60,60],'down again fills the gap, up to 11 and no further');
  console.log('PASS above the pinned Reading: down stops at 11 AM; up, Meetings ends at 10:40 and Reading keeps 11 AM (a gap); only Meetings moves');

  // 11. Above the locked Gym (Walk | 🔒 Gym 12 PM): the same, Gym keeps 12–1.
  at=await press(page,'k',-10);await until(page,'x',['11:30 AM','20m','11:50 AM']);await to(page,at,30,4);await until(page,'x',['11:30 AM','30m','12 PM']);
  await to(page,at,-10,2);await until(page,'x',['11:30 AM','20m','11:50 AM']);await page.mouse.up();
  assert.deepEqual((await log(page))[3],['x',null,20,20]);assert.deepEqual(await stub(page,'k'),['12 PM','1h','1 PM']);
  assert.equal(await note(page),'Walk now ends at 11:50 AM (20m); Gym keeps its time (12 PM).');
  console.log('PASS above the locked Gym: Walk can end up to 12 PM, not later; it ends at 11:50 and Gym keeps 12–1');

  // 12. Below the locked Gym (🔒 Gym | Reading, which follows): only Reading's start moves, down from 1 PM; it is pinned
  //     there, and then nothing can move (locked above, pinned below), so the grip goes. Undo brings it back.
  const before12=await log(page);
  assert.equal(await grip(page,'y').getAttribute('aria-label'),'Start of Reading (Gym is locked)');
  at=await press(page,'y',-30);await page.waitForTimeout(150);assert.deepEqual(await stub(page,'y'),['1 PM','30m','1:30 PM'],'up stops at the locked end');
  await to(page,at,15,4);await until(page,'y',['1:15 PM','15m','1:30 PM']);
  assert.deepEqual(await stub(page,'k'),['12 PM','1h','1 PM'],'Gym does not move');assert.equal(await page.locator('#entryrow-k .pos-stub.is-seam').count(),0);
  await page.mouse.up();
  now=await log(page);assert.deepEqual(now[5],['y','13:15',15,15],'Reading pinned at 1:15 PM, 15 minutes');assert.deepEqual(now.slice(0,5),before12.slice(0,5));
  assert.equal(await note(page),'Reading now starts at 1:15 PM (15m), pinned there after the locked Gym.');
  assert.equal(await page.locator('#entryrow-y .pos-pin').getAttribute('aria-pressed'),'true','its 📌 shows');
  assert.equal(await grip(page,'y').count(),0,'locked above and pinned below: no grip');
  await page.locator('#pos-split-note').getByRole('button',{name:'Undo'}).click();
  assert.deepEqual(await log(page),before12,'Undo: Reading follows Gym again');await grip(page,'y').waitFor();
  console.log('PASS below the locked Gym: up stops at 1 PM; down, Reading starts at 1:15 PM (15m) and is pinned there; then no grip; Undo brings it back');

  // 13. Which seams have a grip, from the plan alone.
  const kinds=await page.evaluate(()=>{const K=stage2Test.Kernel,E=(id,t,m,x={})=>({id,date:'2026-11-18',activityId:'read',startTime:t,durationMin:m,requestedDurationMin:m,locked:false,...x});
   const kind=d=>{const p=Stage2Seam.pair(K.plan(d,'06:30'),1,'06:30');return p&&[p.mode,p.at,p.lo,p.hi];};
   return {gap:kind([E('a','09:00',30),E('b','10:00',30)]),pushed:kind([E('a','09:00',120),E('b','10:00',30)]),lockedPinned:kind([E('a','09:00',60,{locked:true}),E('b','10:15',30)]),
    bothLocked:kind([E('a','09:00',60,{locked:true}),E('b','10:00',30,{locked:true})]),clipped:kind([E('a','09:00',90),E('b','10:00',30,{locked:true})])};});
  assert.deepEqual(kinds,{gap:['above',570,545,600],pushed:null,lockedPinned:null,bothLocked:null,clipped:['above',600,545,600]});
  console.log('PASS from the plan: an end can grow into a gap up to a pinned start; no grip when a pinned entry was pushed past its pin, or locked above and pinned or locked below; an end cut short by a locked entry can only shorten');
  await ctx.close();

  // 14. Now follows the drag (v0.9.139). At 9:40 Writing (9–10) is happening: its strip is 40/60 full and its card says NOW.
  //     While the seam moves, before letting go: down to 10:30, the fill is 40/90; up to 9:30, Writing is over and
  //     Meetings (9:30–11) is happening, its strip 10/90 full and its card NOW; back down, Writing again. Escape puts it
  //     back; letting go at 9:30 keeps Meetings as now.
  ({ctx,page}=await open(false,'2026-11-18T09:40:00-05:00'));
  const fillOf=id=>page.locator('#entryrow-'+id+' .pos-stub-fill').evaluateAll(a=>a.map(x=>x.style.height));
  const nowBadge=id=>page.locator('#entryrow-'+id).getByText('NOW').count();
  const state=async()=>({w:await fillOf('w'),m:await fillOf('m'),nowW:await nowBadge('w'),nowM:await nowBadge('m')});
  const until14=want=>page.waitForFunction(want=>{const f=id=>[...document.querySelectorAll('#entryrow-'+id+' .pos-stub-fill')].map(x=>x.style.height);
   const n=id=>/NOW/.test(document.getElementById('entryrow-'+id)?.textContent||'')?1:0;return JSON.stringify({w:f('w'),m:f('m'),nowW:n('w'),nowM:n('m')})===JSON.stringify(want);},want,{timeout:3000}).catch(async()=>assert.deepEqual(await state(),want));
  await until14({w:['66.7%'],m:[],nowW:1,nowM:0});
  const glow=id=>page.locator('#entryrow-'+id).evaluate(r=>r.style.boxShadow);
  assert.notEqual(await glow('w'),'none');assert.equal(await glow('m'),'none');
  at=await press(page,'m',30);await until(page,'w',['9 AM','1h 30m','10:30 AM']);
  await until14({w:['44.4%'],m:[],nowW:1,nowM:0});
  assert.equal(await page.locator('#entryrow-w .pos-stub-fill').evaluate(x=>getComputedStyle(x).transitionDuration),'0s','no slide while it moves');
  await to(page,at,-30);await until(page,'m',['9:30 AM','1h 30m','11 AM']);
  await until14({w:[],m:['11.1%'],nowW:0,nowM:1});
  assert.equal(await glow('w'),'none','the glow left Writing');assert.notEqual(await glow('m'),'none','and is on Meetings');
  assert.deepEqual(await log(page),day0,'nothing saved while it moves');
  await to(page,at,10);await until(page,'w',['9 AM','1h 10m','10:10 AM']);
  await until14({w:['57.1%'],m:[],nowW:1,nowM:0});
  await page.keyboard.press('Escape');await page.mouse.up();
  await until14({w:['66.7%'],m:[],nowW:1,nowM:0});assert.deepEqual(await log(page),day0,'Escape: nothing saved');
  at=await press(page,'m',-30);await until14({w:[],m:['11.1%'],nowW:0,nowM:1});await page.mouse.up();
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',30,30],['m',null,90,90]]);
  await until14({w:[],m:['11.1%'],nowW:0,nowM:1});assert.equal(await page.locator('.pos-stub.is-seam').count(),0);
  console.log('PASS now follows the drag: at 9:40 Writing fills 67%; held at 10:30 it fills 44%; at 9:30 Writing is over and Meetings fills 11% with NOW and the glow; back at 10:10 Writing again (57%); Escape restores; let go at 9:30, Meetings stays now');
  await ctx.close();

  /* ── Phone, by touch ───────────────────────────────────────────────────── */
  ({ctx,page}=await open(true));
  const g=grip(page,'m');await g.scrollIntoViewIfNeeded();const b=await g.boundingBox();
  assert.ok(+await g.evaluate(x=>getComputedStyle(x).opacity)>0.4&&b.height>=18,'always shown on a touch screen, and taller: '+JSON.stringify(b));
  const cdp=await ctx.newCDPSession(page),pt=(x,y)=>[{x:Math.round(x),y:Math.round(y)}],x0=b.x+b.width/2,y0=b.y+b.height/2,scroll=await page.evaluate(()=>[scrollY,document.getElementById('pos-panel-daily')?.scrollTop||0]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(x0,y0)});
  for(let k=1;k<=6;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(x0,y0+k*5*PX)});
  await until(page,'m',['10:30 AM','30m','11 AM']);
  assert.equal(clean(await page.locator('#pos-seam-chip').innerText()),'Writing 9 AM – 10:30 AM · 1h 30m Meetings 10:30 AM – 11 AM · 30m','the chip says both, above the finger');
  const cb=await page.locator('#pos-seam-chip').boundingBox();assert.ok(cb.y+cb.height<y0+30*PX,'above the finger');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(100);
  assert.deepEqual((await log(page)).slice(0,2),[['w','09:00',90,90],['m',null,30,30]]);
  assert.equal(await page.locator('#pos-seam-chip').count(),0,'the chip goes');
  assert.deepEqual(await page.evaluate(()=>[scrollY,document.getElementById('pos-panel-daily')?.scrollTop||0]),scroll,'the page did not scroll');
  assert.equal(await note(page),'Writing now ends at 10:30 AM (1h 30m); Meetings starts then (30m).');
  console.log('PASS phone: the grip is always there; a touch drag of 90 px moves the seam to 10:30, both stubs and a chip above the finger say so; saved, no scrolling');
  // Below the locked Gym by touch: the chip shows Gym with its 🔒, unchanged.
  const gy=grip(page,'y');await gy.scrollIntoViewIfNeeded();const by=await gy.boundingBox(),x1=by.x+by.width/2,y1=by.y+by.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt(x1,y1)});
  for(let k=1;k<=4;k++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pt(x1,y1+k*5*PX)});
  await until(page,'y',['1:20 PM','10m','1:30 PM']);
  assert.equal(clean(await page.locator('#pos-seam-chip').innerText()),'🔒 Gym 12 PM – 1 PM · 1h Reading 1:20 PM – 1:30 PM · 10m');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(100);
  assert.deepEqual((await log(page))[5],['y','13:20',10,10]);
  console.log('PASS phone: below the locked Gym by touch, the chip shows 🔒 Gym unchanged and Reading from 1:20 PM; saved, pinned');
  await ctx.close();
  assert.deepEqual(errors,[],'no page errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
