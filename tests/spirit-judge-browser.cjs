// Keep-in-mind notes (v0.9.72), in the built app with a made-up day (Friday 2026-11-13, 08:00, day starting at 05:00):
// the model sees times on a 12-hour clock and the sleep that spilled past 05:00 marked as the end of last night;
// a suggestion about something the note is not about is dropped; a suggestion given as "8:30 PM" is read as 20:30 and
// adds tonight's sleep instead of moving last night's spill-over.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const tax=[node('work','Work','work',node('writing','Writing','work')),node('self','Self','self',node('sleep','Sleep','self'),node('cook','Cook + eat','self'))];
const E=(id,a,s,m,x={})=>({id,activityId:a,startTime:s,durationMin:m,requestedDurationMin:m,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...x});
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});const p=await b.newPage({viewport:{width:1280,height:900}});
const errors=[],sent=[];p.on('pageerror',e=>errors.push(e.message));
let reply={notes:[{verdict:'breaks',text:'Sleep is scheduled for 5:00 AM but guidance requires it at 8:30 PM, with no food or eating four hours before.',rule:'Sleep every day at 8:30. or 9pm. or 9:30 at the latest. No work or food or eating four hours before sleep.',add:{activity:'Self › Cook + eat',start:'11:30 AM',minutes:30}}]};
await p.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
await p.route('http://localhost:11434/api/chat',r=>{sent.push(r.request().postDataJSON());return r.fulfill({json:{message:{role:'assistant',content:JSON.stringify(reply)}}});});
await p.clock.install({time:new Date('2026-11-13T08:00:00-05:00')});
await p.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p.waitForFunction(()=>window.PersonalOSSpirit?.memory);
await p.evaluate(async({tax,before,day})=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',tax);app.set('settings',{...repo.read('settings'),dayStart:'05:00'});
 app.set('log:2026-11-12',before);app.set('log:2026-11-13',day);app.set('log-index',['2026-11-12','2026-11-13']);await repo.flush();
 await PersonalOSSpirit.saveRule({text:'Sleep every day at 8:30. or 9pm. or 9:30 at the latest. No work or food or eating four hours before sleep.',kind:'judgment',createdAt:'2026-11-01T12:00:00.000Z'});
 await PersonalOSSpirit.Runtime.resolve();await PersonalOSSpirit.judgeDay('2026-11-13');},
 {tax,before:[E('s0','sleep','21:00',480,{pending:false})],day:[E('s1','sleep','05:00',60,{pending:false}),E('w','writing','09:00',480)]});
const prompt=sent.at(-1).messages;
assert.match(prompt[0].content,/Times are on a 12-hour clock/);assert.match(prompt[0].content,/runs from 5:00 AM to 5:00 AM the next day/);
assert.match(prompt[1].content,/5:00 AM–6:00 AM Self › Sleep \(done\) \(continues from last night\)/,'the spill-over is marked');
assert.match(prompt[1].content,/9:00 AM–5:00 PM Work › Writing \(planned\)$/m,'times on a 12-hour clock');
let n=await p.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-13').notices.find(x=>x.kind==='judgment'));
assert.ok(n,'the note is kept');assert.equal(n.add,null,'a suggestion the note is not about (Cook + eat for a sleep note) is dropped');
console.log('PASS the model sees a 12-hour clock and last night\'s spill-over marked; a suggestion that does not fit the note is dropped');
// A fitting suggestion, given as 8:30 PM: tonight's sleep is added at 20:30; last night's spill-over is not moved.
reply={notes:[{verdict:'at risk',text:'No sleep is planned tonight; guidance says 8:30 PM.',rule:'Sleep every day at 8:30.',add:{activity:'Self › Sleep',start:'8:30 PM',minutes:480}}]};
await p.evaluate(async()=>{await PersonalOSSpirit.saveRule({text:'Sleep every day at 8:30.',kind:'judgment',createdAt:'2026-11-02T12:00:00.000Z'});await PersonalOSSpirit.judgeDay('2026-11-13');});
n=await p.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-13').notices.find(x=>x.kind==='judgment'&&x.add));
assert.equal(n.add.label,'Sleep');assert.equal(n.add.startTime,'20:30','8:30 PM');assert.equal(n.add.existing,undefined,'adds tonight\'s sleep, does not move last night\'s');
console.log('PASS a suggestion given as "8:30 PM" is read as 20:30 and adds tonight\'s sleep instead of moving the spill-over');
assert.deepEqual(errors,[]);
await b.close();})().catch(e=>{console.error(e);process.exit(1);});
