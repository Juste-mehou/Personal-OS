// Time order of a day and the "added by Spirit" mark, in the built app with made-up days (Thursday 2026-11-12, 07:00):
// a day whose entries are not in time order is named on its strip (locked and anchored entries named too) and
// put in order only when the owner says so (undoable); Spirit reads free time from the entries' own times, so it
// suggests nothing on top of an entry that was pushed away; everything Spirit adds carries "added by Spirit".
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work'),node('doctor','Doctor','work')),node('self','Self','self',node('gym','Gym','self'),node('read','Reading','self'))];
const E=(id,a,s,m,x={})=>({id,activityId:a,startTime:s,durationMin:m,requestedDurationMin:m,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...x});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});const errors=[];
 try{const page=await (await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'})).newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-11-12T07:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  // Out of order: Reading 18:00 is listed before Gym 12:00 and the locked Doctor at 15:00.
  const day=[E('read','read','18:00',60),E('gym1','gym','12:00',60),E('doc','doctor','15:00',30,{locked:true})];
  await page.evaluate(async({taxonomy,day})=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});app.set('log:2026-11-12',day);app.set('log-index',['2026-11-12']);await repo.flush();},{taxonomy,day});
  const S=(f,a)=>page.evaluate(f,a),shown=()=>S(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-12'),'06:00').map(r=>r.entry.id+' '+stage2Test.Kernel.formatTime(r.startMin)));

  // 1. The strip names it and asks; locked entries that would move in the list are named.
  const n=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).notices.find(x=>x.kind==='order');
  assert.ok(n,'an order notice');const t=n.text.replace(/[\u202f\u00a0]/g,' ');assert.match(t,/Gym \((12:00|12 PM)\) has no room \(squeezed to nothing at (18:00|6 PM)\)/);assert.match(t,/Doctor \((15:00|3 PM)\), locked, would move in the list and keep its time/);
  console.log('PASS a day not in time order is named on its strip, with the locked entries that would move in the list');

  // 2. Free time is read from the entries' own times: nothing is suggested on top of Gym's 12:00.
  await S(()=>{PersonalOSSpirit.memory.todoBaselined=new Date().toISOString();PersonalOSSpirit.todos.create('call bank writing 30m at 12:15');});
  const b=await S(()=>{const t=PersonalOSSpirit.todos.list().find(t=>t.title==='call bank writing');return PersonalOSSpirit.todos.plan().blocks.filter(x=>x.todoId===t.id);});
  assert.ok(b.length&&b[0].date!=='2026-11-12',JSON.stringify(b));
  console.log('PASS free time follows the entries\' own times: nothing is suggested where Gym belongs');

  // 3. A Spirit add that would not land at its time on such a day is refused, saying why.
  const r=await S(()=>{const t=PersonalOSSpirit.todos.list().find(t=>t.title==='call bank writing');return PersonalOSSpirit.todos.accept('2026-11-12',t.id,19*60+15,30);});
  assert.equal(r.ok,false);assert.match(r.reason,/not in time order/);
  console.log('PASS an add that would be pushed off its time is refused, with the reason');

  // 4. Put in time order (only when asked), undoable; Leave it hides the notice.
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.waitFor();const toggle=strip.getByRole('button',{name:/Spirit/});if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  assert.deepEqual(await shown(),['read 18:00','gym1 18:00','doc 15:00']);
  await strip.getByRole('button',{name:'Put in time order'}).click();
  await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-12').map(e=>e.id).join()==='gym1,doc,read');
  assert.deepEqual(await shown(),['gym1 12:00','doc 15:00','read 18:00']);
  const undo=await S(()=>Object.values(PersonalOSSpirit.memory.undos).find(u=>u.order)?.id);assert.ok(await S(id=>PersonalOSSpirit.undoBatch(id),undo));
  assert.equal(await S(()=>stage2Test.repository.read('log:2026-11-12').map(e=>e.id).join()),'read,gym1,doc','undone');
  await S(()=>PersonalOSSpirit.leaveOrder('2026-11-12'));assert.ok(!(await S(()=>PersonalOSSpirit.dayInfo('2026-11-12'))).notices.some(x=>x.kind==='order'),'left as it is');
  await S(()=>PersonalOSSpirit.putInOrder('2026-11-12'));
  console.log('PASS the day is put in time order only when the owner says so, and it can be undone; Leave it hides the question');

  // 5. Everything Spirit adds is marked: a rule proposal, a to-do block, a suggestion from a note.
  await S(()=>PersonalOSSpirit.saveRule({text:'Weekdays writing at 08:00 for 30 minutes',kind:'schedule',activityId:'writing',days:[1,2,3,4,5],start:'08:00',minutes:30,createdAt:'2026-11-01T12:00:00.000Z'}));
  const rid=await S(()=>PersonalOSSpirit.rules().find(r=>r.start==='08:00').id);assert.ok((await S(id=>PersonalOSSpirit.acceptProposal('2026-11-12',id),rid)).ok);
  const t2=await S(()=>PersonalOSSpirit.todos.create('notes writing 30m').todo.id);assert.ok((await S(id=>PersonalOSSpirit.todos.accept('2026-11-12',id,20*60,30),t2)).ok);
  const marks=await S(()=>stage2Test.repository.read('log:2026-11-12').filter(e=>e.spiritRule||e.todoId).map(e=>!!e.spiritAdded));
  assert.deepEqual(marks,[true,true],'rule proposal and to-do block are marked');
  await page.locator('[data-spirit=added]').first().waitFor();
  assert.ok(await page.locator('[data-spirit=added]').count()>=2,'shown as added by Spirit in the day');
  console.log('PASS everything Spirit adds carries "added by Spirit" (rule proposals, to-do blocks) and shows it in the day');

  assert.deepEqual(errors,[]);
 }catch(e){console.log('page errors:',JSON.stringify(errors).slice(0,800));throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
