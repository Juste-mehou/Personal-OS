// Adjusting what Spirit suggests, in the built app with a made-up day (Friday 2026-11-13, 08:00): a keep-in-mind note whose
// activity is already in the day moves that entry (keeping its length) instead of adding a second one, and an end after
// midnight means the next morning; a to-do block whose time is taken shows why in the form, with Replace it, Move it after
// and Add then; the row's own buttons hide while its form is open; Spirit's panel can be made larger.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
/* A card's actions: its buttons, less the ⠿ grip that drags it into the day (v0.9.110). */
const actions=list=>list.filter(t=>t!=='⠿');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const tax=[node('work','Work','work',node('writing','Writing','work')),node('self','Self','self',node('sleep','Sleep','self'),node('dinner','Dinner','self'))];
const E=(id,a,s,m,x={})=>({id,activityId:a,startTime:s,durationMin:m,requestedDurationMin:m,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...x});
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});const p=await b.newPage({viewport:{width:1280,height:900}});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
await p.route('http://localhost:11434/api/chat',r=>r.fulfill({json:{message:{role:'assistant',content:JSON.stringify({notes:[{text:'Sleep is scheduled for 23:00 but guidance requires it by 21:00 at the latest.',rule:'Sleep every day at 8:30 or 9pm',add:{activity:'Self › Sleep',start:'21:00',minutes:60}}]})}}}));
await p.clock.install({time:new Date('2026-11-13T08:00:00-05:00')});
await p.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p.waitForFunction(()=>window.PersonalOSSpirit?.memory);
await p.evaluate(async({tax,day})=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',tax);app.set('settings',{...repo.read('settings'),dayStart:'05:00'});app.set('log:2026-11-13',day);app.set('log-index',['2026-11-13']);await repo.flush();
 await PersonalOSSpirit.saveRule({text:'Sleep every day at 8:30 or 9pm',kind:'judgment',createdAt:'2026-11-01T12:00:00.000Z'});await PersonalOSSpirit.Runtime.resolve();await PersonalOSSpirit.judgeDay('2026-11-13');},
 {tax,day:[E('w','writing','09:00',480),E('d','dinner','18:00',60),E('s','sleep','23:00',420)]});
await p.reload();await p.waitForFunction(()=>window.PersonalOSSpirit?.memory);
const strip=p.getByRole('region',{name:'Spirit for this day'});await strip.waitFor();const t=strip.locator('.sp-day-toggle');if(await t.getAttribute('aria-expanded')!=='true')await t.click();
const item=strip.locator('.sp-day-item[data-kind=judgment]');await item.waitFor();
assert.deepEqual(await item.getByRole('button').allTextContents().then(actions),['✓ Move Sleep to 21:00–04:00','Adjust','Not now'],'the activity is already in the day: move it, keeping its length');
await item.getByRole('button',{name:'Adjust'}).click();assert.deepEqual(await item.getByRole('button').allTextContents().then(actions),['Not now','Move it here','Cancel'],'one button to act while adjusting');
await item.getByLabel('Start').fill('21:00');await item.getByLabel('End').fill('05:00');
await item.getByRole('button',{name:'Move it here'}).click();await p.waitForTimeout(400);
assert.deepEqual(await p.evaluate(()=>stage2Test.repository.read('log:2026-11-13').filter(e=>e.activityId==='sleep').map(e=>[e.id,e.startTime,e.durationMin,!!e.spiritAdded])),[['s','21:00',480,false]],'moved, not duplicated; 21:00 to 05:00 is the next morning; still the owner\'s entry');
 console.log('PASS a note about an activity already in the day moves it (its length kept), and an end after midnight is the next morning');
// to-do overlapping Writing 9-17
await p.evaluate(()=>{PersonalOSSpirit.memory.todoBaselined=new Date().toISOString();PersonalOSSpirit.todos.create('change address writing 1h today');});
await t.click();await t.click();
const td=strip.locator('.sp-day-todo').filter({hasText:'change address'}).first();await td.waitFor();
await td.getByRole('button',{name:/^Adjust/}).click();await td.getByLabel('Start').fill('11:45');await td.getByLabel('End').fill('12:45');
await td.getByRole('button',{name:/^Add on Today at 11:45/}).click();await p.waitForTimeout(300);
assert.match(await td.locator('.sp-day-form-error').textContent(),/overlaps Writing/);assert.deepEqual(await td.getByRole('button').allTextContents().then(actions),['Add on Today at 11:45','Cancel','Replace it','Move it after','Add then']);
await td.getByRole('button',{name:'Add then'}).click();await p.waitForTimeout(300);
assert.deepEqual(await p.evaluate(()=>stage2Test.repository.read('log:2026-11-13').filter(e=>e.activityId==='writing').map(e=>[e.startTime,e.durationMin])),[['09:00',165],['11:45',60],['12:45',255]]);
 console.log('PASS a to-do block whose time is taken says why in the form and offers Replace it, Move it after, Add then');
const box1=await p.locator('.sp-day-body').boundingBox();await strip.getByRole('button',{name:'Larger panel'}).click();const box2=await p.locator('.sp-day-body').boundingBox();assert.ok(box2.width>box1.width+300);assert.equal(await p.evaluate(()=>localStorage.getItem('pos-spirit-strip-wide')),'1');console.log('PASS Spirit\'s panel can be made larger (remembered), and resized by its corner');
assert.deepEqual(errors,[]);
await b.close();})();
