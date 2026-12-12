// "Forget what Spirit has learned" (Spirit › Settings) does exactly what its words say (v0.9.145): what Spirit learned goes
// on every device (ledger, dismissed suggestions, answers learned from, notes about you, this device's conversation);
// the owner's rules, to-dos (with their bookkeeping, so existing [] lines are not read again as new) and settings stay.
// The card and the question list what goes and what stays, with counts, and the code is held to them. Laptop and phone.
const assert=require('assert/strict'),path=require('path'),fs=require('fs'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const taxonomy=[node('work','Work','work',node('writing','Writing','work')),node('self','Self','self',node('gym','Gym','self'))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-12T12:00:00.000Z',...extra});
const SHOTS=process.env.SHOTS_DIR;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const label=phone?'phone':'laptop',errors=[],dialogs=[];
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},deviceScaleFactor:SHOTS?2:1,timezoneId:'America/New_York'}),page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_CONNECTION|ERR_FAILED/.test(m.text()))errors.push('console: '+m.text().slice(0,300));});
  page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
  await page.clock.install({time:new Date('2026-11-12T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  await page.evaluate(async({taxonomy,today})=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});app.set('log:2026-11-12',today);app.set('log-index',['2026-11-12']);await repo.flush();},
   {taxonomy,today:[entry('w0','writing','07:00',60,{note:'Morning pages\n[] an old line from before'})]});
  // To-dos on: the old line is left alone; two new lines become to-dos.
  await page.evaluate(()=>PersonalOSSpirit.todos.scan());
  await page.evaluate(async()=>{const repo=stage2Test.repository,rows=repo.read('log:2026-11-12').map(e=>({...e,note:'Morning pages\n[] an old line from before\n[] NIW cover letter 6h nov20!\n[] call the bank 30m by fri'}));stage2Test.app().set('log:2026-11-12',rows);await repo.flush();PersonalOSSpirit.todos.scan();});
  // What Spirit learned: a ledger day, a dismissed suggestion, an answer learned from, a note about the owner; and the owner's own: a rule, a device setting, a conversation.
  await page.evaluate(()=>{const m=PersonalOSSpirit.memory,now=new Date().toISOString();
   m.rules['r1']={id:'r1',active:true,kind:'schedule',origin:'owner',text:'Gym at 7 on weekdays',activityId:'gym',start:'07:00',minutes:60,days:[1,2,3,4,5],createdAt:now,updatedAt:now};
   m.ledger['2026-11-11']={at:now,planned:[{id:'p1',activityId:'gym',outcome:'done'}]};m.dismissed['habit:gym']=['2026-11-11'];
   m.arecs['a1']={id:'a1',at:now,updatedAt:now,companionId:'c1',qid:'q1',final:'Yes, Tuesdays work.',spirit:'',sent:''};
   m.prefs['n1']={id:'n1',text:'Prefers meetings after 10',from:['a1'],confirmed:1,updatedAt:now};
   m.settings.runtime='server';m.settings.serverModel='qwen3:8b';
   PersonalOSSpirit.discussNotice('Hello, Spirit.');});
  const state=()=>page.evaluate(()=>{const m=PersonalOSSpirit.memory;return {todos:PersonalOSSpirit.todos.list().filter(t=>t.status==='open').map(t=>t.title).sort(),baselined:!!m.todoBaselined,seen:Object.keys(m.todoSeen||{}).length,
   rules:PersonalOSSpirit.rules().map(r=>r.text),ledger:Object.keys(m.ledger).length,dismissed:Object.keys(m.dismissed).length,arecs:Object.keys(m.arecs||{}).length,notes:Object.values(m.prefs||{}).filter(p=>!p.forgotten).length,chat:m.chat.length,
   runtime:m.settings.runtime,serverModel:m.settings.serverModel,synced:Object.keys(stage2Test.repository.read('spirit-v1')||{}).map(k=>k.replace(/:.*/,'')).sort()};});
  const before=await state();
  assert.deepEqual([before.todos,before.baselined,before.rules,before.ledger,before.dismissed,before.arecs,before.notes,before.chat,before.runtime],[['NIW cover letter','call the bank'],true,['Gym at 7 on weekdays'],1,1,1,1,1,'server'],JSON.stringify(before));
  assert.ok(before.seen>=3,'the old line and the two new ones are fingerprinted');
  // The card says what goes and what stays, counted.
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));
  const card=page.locator('[data-spirit-learned]');await card.waitFor();await card.scrollIntoViewIfNeeded();
  const said=await card.locator('p').textContent();
  assert.equal(said,"Forgetting removes 1 day of its ledger, 1 dismissed suggestion, 1 answer it learned from, 1 note about you and this device's conversation (1 message), on all your devices. It cannot be undone. Forgetting keeps your 1 rule, your 2 open to-dos, your settings and everything in your OS.",said);
  assert.equal(await card.locator('h4').textContent(),'What Spirit has learned');
  assert.equal(await page.locator('.sp-card').filter({hasText:'Presence'}).getByRole('button').count(),1,'the Presence card keeps only the pill button');
  if(SHOTS)await card.screenshot({path:path.join(SHOTS,`forget-after-${label}.png`)});
  // Forget: the question says the same; afterwards what was learned is gone and the owner's own stays, in memory and in the synced record.
  await card.getByRole('button',{name:'Forget what Spirit has learned'}).click();
  await page.waitForFunction(()=>Object.keys(PersonalOSSpirit.memory.ledger).length===0);
  assert.equal(dialogs.length,1);assert.equal(dialogs[0],'Forget what Spirit has learned? '+said);
  const after=await state();
  assert.deepEqual([after.todos,after.baselined,after.rules,after.ledger,after.dismissed,after.arecs,after.notes,after.chat,after.runtime,after.serverModel],[['NIW cover letter','call the bank'],true,['Gym at 7 on weekdays'],0,0,0,0,0,'server','qwen3:8b'],JSON.stringify(after));
  assert.ok(after.seen>=3,'the fingerprints survive, so the old [] line is not read again as a new to-do');
  assert.deepEqual(after.synced,['rule','todo','todo','todos-meta'],JSON.stringify(after.synced));
  // A scan after forgetting finds nothing new: the same two to-dos, no third from the old line.
  await page.evaluate(()=>PersonalOSSpirit.todos.scan());assert.deepEqual((await state()).todos,['NIW cover letter','call the bank']);
  // Nothing learned: the card says so, and the Presence card is unchanged.
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));
  assert.equal(await page.locator('[data-spirit-learned] p').textContent(),'Spirit has learned nothing yet. Forgetting keeps your 1 rule, your 2 open to-dos, your settings and everything in your OS.');
  assert.deepEqual(errors,[],errors.join('\n'));await ctx.close();
  console.log(`PASS ${label}: Forget removes what Spirit learned on every device, keeps the rules, the to-dos (and their baseline) and the settings, and says exactly that first, with counts`);}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
