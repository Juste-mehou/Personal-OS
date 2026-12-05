// An entry Spirit placed names its source on its row (v0.9.123), in the built app with the clock fixed on
// Tuesday 2026-11-10 09:40 New York: the row of an entry Spirit put in the day says in one phrase which
// recorded fact it came from (the rule, the calendar, the to-do's note, the habit with its count, the request
// in Chat); an entry whose record names nothing keeps "added by Spirit"; the phrase follows the record (a
// renamed rule, a removed rule); the text is at the type scale's floor and never over the row's buttons.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1),node('writing','Writing','work',1)),node('life','Life','self',0,node('gym','Gym','self',1),node('family','Family time','rel',1))];
const seed=async page=>page.evaluate(async tax=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',tax);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
 const rule=PersonalOSSpirit.saveRule({text:'Deep work after lunch on weekdays',activityId:'deep',days:[1,2,3,4,5],start:'13:00',minutes:90,createdAt:'2026-11-01T12:00:00.000Z'});
 const cal=PersonalOSSpirit.saveRule({kind:'calendar',name:'Family',ics:'https://example.com/family.ics',activityId:'family',lock:true,auto:true,text:'Family',createdAt:'2026-11-01T12:00:00.000Z'});
 const D='2026-11-10',at='2026-11-10T13:00:00.000Z';PersonalOSSpirit.memory.todoBaselined=new Date().toISOString();
 const todoId=PersonalOSSpirit.todos.create('Write the brief 1h').todo.id;
 app.set('log:'+D,[
  {id:'a',activityId:'deep',startTime:'08:00',durationMin:90,requestedDurationMin:90,locked:false,pending:false,note:'Morning block',cost:null,loggedAt:at},
  {id:'r',activityId:'deep',startTime:'13:00',durationMin:90,requestedDurationMin:90,locked:false,pending:true,note:null,cost:null,loggedAt:at,spiritRule:rule.id,spiritAdded:true},
  {id:'c',activityId:'family',startTime:'16:00',durationMin:60,requestedDurationMin:60,locked:true,pending:true,note:'[Calendar · Family] Dentist',cost:null,loggedAt:at,calendarKey:'k1',calendarId:cal.id,calendarAt:{start:960,minutes:60},spiritAdded:true,spiritAuto:true},
  {id:'t',activityId:'writing',startTime:'17:00',durationMin:60,requestedDurationMin:60,locked:false,pending:true,note:'Write the brief',cost:null,loggedAt:at,todoId,spiritAdded:true,todoAuto:true},
  {id:'h',activityId:'gym',startTime:'18:00',durationMin:60,requestedDurationMin:60,locked:false,pending:true,note:null,cost:null,loggedAt:at,spiritKey:'gym|18:00',spiritAdded:true},
  {id:'ch',activityId:'writing',startTime:'20:00',durationMin:30,requestedDurationMin:30,locked:false,pending:true,note:null,cost:null,loggedAt:at,spiritKey:'chat|writing|20:00',spiritAdded:true},
  {id:'x',activityId:'writing',startTime:'21:00',durationMin:30,requestedDurationMin:30,locked:false,pending:true,note:null,cost:null,loggedAt:at,spiritAdded:true},
 ]);app.set('log-index',[D]);await repo.flush();
 PersonalOSSpirit.memory.ledger[D]={at,planned:[{id:'h',key:'gym|18:00',activityId:'gym',start:1080,why:'5 of the last 8 Tuesdays you logged (3 of the last 4), usually 18:00 for 1h'}]};return rule.id;},tax);
const marks=page=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('[data-spirit=added]')].map(r=>[r.id.slice(9),{from:r.dataset.spiritFrom||null,shown:getComputedStyle(r,'::after').content,size:getComputedStyle(r,'::after').fontSize}])));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile,size] of [['laptop',{width:1280,height:900},false,'12px'],['phone',{width:390,height:844},true,'13px']]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T09:40:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
   const ruleId=await seed(page);
   await page.waitForFunction(()=>document.querySelector('#entryrow-ch')?.dataset.spiritFrom);await page.waitForTimeout(300);
   let m=await marks(page);
   assert.equal(m.r.from,'from your rule “Deep work after lunch on weekdays”');assert.equal(m.r.shown,'"✦ from your rule “Deep work after lunch on weekdays”"');
   assert.equal(m.c.from,'from your calendar “Family”');
   assert.equal(m.t.from,'from your to-do in Spirit chat');
   assert.equal(m.h.from,'usual on Tuesdays: 5 of the last 8');
   assert.equal(m.ch.from,'as you asked in Chat');
   assert.equal(m.x.from,null,'a record that names nothing gets no phrase');assert.equal(m.x.shown,'"✦ added by Spirit"');
   for(const k of Object.keys(m))assert.equal(m[k].size,size,k+' at the type scale floor on the '+name);
   // The phrase never sits over the row's buttons (on the phone they are under the name, where the mark used to land).
   const overlap=await page.evaluate(()=>{const r=document.querySelector('#entryrow-c'),a=r.getBoundingClientRect(),cs=getComputedStyle(r,'::after');const top=a.bottom-parseFloat(cs.bottom)-parseFloat(cs.fontSize);
    return [...r.querySelectorAll('button')].filter(b=>{const q=b.getBoundingClientRect();return q.height&&q.bottom>top+1;}).map(b=>b.textContent.trim()||b.getAttribute('aria-label'));});
   assert.deepEqual(overlap,[],name+': buttons under the phrase');
   // The phrase follows the record: the rule renamed, then removed.
   await page.evaluate(id=>{PersonalOSSpirit.saveRule({...PersonalOSSpirit.memory.rules[id],text:'Afternoons are for deep work'});},ruleId);
   await page.waitForFunction(()=>document.querySelector('#entryrow-r')?.dataset.spiritFrom==='from your rule “Afternoons are for deep work”');
   await page.evaluate(id=>{delete PersonalOSSpirit.memory.rules[id];stage2Test.repository.commit({'spirit-v1':{...(stage2Test.repository.read('spirit-v1')||{})}});},ruleId);
   await page.waitForFunction(()=>document.querySelector('#entryrow-r')?.dataset.spiritFrom==='from a rule since removed');
   // A long rule is cut short in the phrase, not the row.
   await page.evaluate(()=>{PersonalOSSpirit.saveRule({id:'long',text:'Every weekday afternoon, after lunch and before the school run, ninety minutes of deep work with the phone away',activityId:'deep',days:[1,2,3,4,5],start:'13:00',minutes:90});
    const app=stage2Test.app(),rows=stage2Test.repository.read('log:2026-11-10');app.set('log:2026-11-10',rows.map(e=>e.id==='r'?{...e,spiritRule:'long'}:e));});
   await page.waitForFunction(()=>/^from your rule “Every weekday afternoon, after lunch and before…”$/.test(document.querySelector('#entryrow-r')?.dataset.spiritFrom||''));
   const fits=await page.evaluate(()=>{const r=document.querySelector('#entryrow-r'),a=r.getBoundingClientRect(),stub=r.querySelector('.pos-stub')?.getBoundingClientRect();return !stub||parseFloat(getComputedStyle(r,'::after').left)>=stub.width-a.left+stub.left-1;});
   assert.ok(fits,name+': the phrase starts after the time stub');
   assert.deepEqual(errors,[]);await ctx.close();}
  console.log('PASS placed from: an entry Spirit placed says on its row which recorded fact it came from (rule, calendar, to-do note, habit with its count, Chat); nothing recorded stays "added by Spirit"; the phrase follows the record; 12 px on the laptop and 13 on the phone, under the buttons, after the stub');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
