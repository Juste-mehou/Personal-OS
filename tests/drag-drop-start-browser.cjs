// Dragging an entry onto another (v0.9.93), with made-up data and the clock on Wednesday 2026-11-18 10:00 New York:
// Dumb scrolling 5:30–7 PM 📌, then Sleep pinned at 8:30 PM. The dragged entry lands above the row it is dropped on
// (where the drop line shows; dragging down used to put it below), starts where the entry above ends (its own old pin
// is dropped), and never pushes a pinned or locked entry later: with no room, the move is refused and says why.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('scroll','Dumb scrolling','self',1),node('sleep','Sleep Night','self',1),node('read','Reading','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-11-18',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-18T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const load=day=>page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:2026-11-18',day);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},[tax,day]);
  const rows=()=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-18').map(e=>[e.id,e.startTime]));
  const shown=async id=>(await page.locator('#entryrow-'+id).evaluate(r=>{const s=r.querySelector('.pos-stub');return s.querySelector('.pos-stub-start').textContent+' – '+s.querySelector('.pos-stub-end').textContent+' '+r.textContent;})).replace(/[\u202f\u00a0\u2009\u2013]/g,c=>c==='\u2013'?'–':' ');
  const drop=async(from,to)=>{await page.locator('#entryrow-'+from).dragTo(page.locator('#entryrow-'+to),{targetPosition:{x:200,y:4}});await page.waitForTimeout(200);};

  // 1. Dragged down onto Sleep: above Sleep, from where Dumb scrolling ends.
  await load([E('r','read',null,30),E('s','scroll','17:30',90),E('n','sleep','20:30',420,{spiritRule:'rule1'})]);
  await drop('r','n');
  assert.deepEqual(await rows(),[['s','17:30'],['r',null],['n','20:30']],'lands above the row dropped on');
  assert.match(await shown('r'),/7 PM – 7:30 PM/);assert.match(await shown('n'),/8:30 PM/);
  console.log('PASS dragged down onto Sleep: lands above it, at 7 PM where the entry above ends; Sleep stays at 8:30 PM');

  // 2. A pinned entry dragged up before Sleep: its old pin goes; it starts where the entry above ends.
  await load([E('s','scroll','17:30',90),E('n','sleep','20:30',420,{spiritRule:'rule1'}),E('r','read','22:00',60)]);
  await drop('r','n');
  assert.deepEqual(await rows(),[['s','17:30'],['r',null],['n','20:30']]);
  assert.match(await shown('r'),/7 PM – 8 PM/);assert.match(await shown('n'),/8:30 PM/);
  console.log('PASS a pinned entry dragged before Sleep: its old 10 PM pin goes, it starts at 7 PM; Sleep does not move');

  // 3. Not enough room before a pinned Sleep: refused, nothing moves, and it says why.
  await load([E('s','scroll','17:30',90),E('n','sleep','20:30',420,{spiritRule:'rule1'}),E('r','read','22:00',120)]);let before=await rows();
  await drop('r','n');assert.deepEqual(await rows(),before,'nothing moved');
  await page.waitForFunction(()=>/Not enough room: Reading \(2h\) would push Sleep Night \(8:30.PM\) later/.test(document.body.innerText),null,{timeout:5000});
  console.log('PASS no room before a pinned Sleep: refused with a message; nothing moves');
  // A locked Sleep never moves: what comes right before it is shortened to fit (the app's rule for locked entries), from 7 PM.
  await load([E('s','scroll','17:30',90),E('n','sleep','20:30',420,{locked:true}),E('r','read','22:00',120)]);
  await drop('r','n');assert.deepEqual(await rows(),[['s','17:30'],['r',null],['n','20:30']]);
  assert.match(await shown('r'),/7 PM – 8:30 PM/);assert.match(await shown('n'),/8:30 PM/);
  console.log('PASS before a locked Sleep: starts at 7 PM and is shortened to end at 8:30 PM; Sleep does not move');

  // 4. Plain entries reorder as before (no pins involved, nothing refused).
  await load([E('a','read',null,30),E('b','scroll',null,30),E('c','read',null,30)]);
  await drop('a','c');assert.deepEqual((await rows()).map(r=>r[0]),['b','a','c']);
  await drop('c','b');assert.deepEqual((await rows()).map(r=>r[0]),['c','b','a']);
  console.log('PASS plain entries: dropped down or up, each lands above the row dropped on');

  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
