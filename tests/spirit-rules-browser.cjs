// Spirit's day rules, end to end in the built app, with the clock fixed at Tuesday 2026-11-10 08:00:
// rules sync as their own records; the Daily schedule strip shows proposals, a conflict, a missed
// rule and the day's comment; accepting adds an ordinary planned entry without moving anything;
// rejecting asks an optional reason; the Spirit tab has Chat, Rules and Settings (no Today) and a
// rule can be written and saved there without a model; the server accepts these records after 026.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('health','Health','self',0,node('gym','Gym','self',1),node('walk','Walk','self',1)),node('work','Work','work',0),node('mind','Mind','self',0,node('read','Reading','self',1))];
// The activity Spirit uses is chosen by searching (v0.9.81); the picker keeps the chosen id in data-value.
const actOf=loc=>loc.locator('.sp-act-pick .pos-activity-picker').getAttribute('data-value');
const chooseAct=async(loc,text,name)=>{await loc.getByLabel('Activity',{exact:true}).fill(text);await loc.getByRole('option',{name:new RegExp('^'+name)}).click();};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},acceptDownloads:true,timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).waitFor();
  await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const ids=await page.evaluate(async taxonomy=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});
   app.set('log:2026-11-10',[{id:'w1',activityId:'work',startTime:'11:00',durationMin:120,requestedDurationMin:120,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}]);app.set('log-index',['2026-11-10']);await repo.flush();
   const S=PersonalOSSpirit,mk=r=>S.saveRule({...r,createdAt:'2026-11-01T12:00:00.000Z'}).id;
   return {evening:mk({text:'Every day, walk at 18:00 for 30 minutes',activityId:'walk',days:[0,1,2,3,4,5,6],start:'18:00',minutes:30}),
    gym:mk({text:'Weekdays, gym at 07:00 for an hour',activityId:'gym',days:[1,2,3,4,5],start:'07:00',minutes:60}),
    lunch:mk({text:'Weekdays, reading at 12:00 for 20 minutes',activityId:'read',days:[1,2,3,4,5],start:'12:00',minutes:20}),
    night:mk({text:'Reading at 21:00 for 30 minutes',activityId:'read',days:[0,1,2,3,4,5,6],start:'21:00',minutes:30}),
    judge:mk({text:'Keep evenings light after long workdays',kind:'judgment'})};},taxonomy);

  // Synced as one record per rule.
  const synced=await page.evaluate(()=>stage2Test.repository.read('spirit-v1'));
  for(const id of Object.values(ids))assert(synced['rule:'+id],'rule record '+id);

  // The day strip.
  const info=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10'));
  assert.deepEqual(info.proposals.map(p=>p.startTime+' '+p.label),['18:00 Walk','21:00 Reading']);
  assert.deepEqual(info.notices.map(n=>n.kind).sort(),['conflict','missed']);
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.waitFor();
  const toggle=strip.getByRole('button',{name:/Spirit/});assert.match(await toggle.textContent(),/2 proposals · 2 notices/);
  await toggle.click();
  await strip.getByText('Reading at 12 PM: the time is taken by Work.').waitFor();
  await strip.getByText('Gym at 7 AM: nothing logged.').waitFor();
  const before=await page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-10'),'06:30').map(r=>[r.entry.id,r.startMin,r.endMin]));
  await strip.getByRole('button',{name:'Add Walk at 6 PM'}).click();
  const after=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10'));
  const added=after.find(e=>e.activityId==='walk');assert(added&&added.pending===true&&added.startTime==='18:00'&&added.durationMin===30&&added.spiritRule===ids.evening,JSON.stringify(after));
  const plan2=await page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-10'),'06:30').map(r=>[r.entry.id,r.startMin,r.endMin]));
  for(const row of before)assert.deepEqual(plan2.find(r=>r[0]===row[0]),row,'nothing moved');
  await page.locator('#entryrow-'+added.id).waitFor();
  assert.equal(await strip.getByRole('button',{name:'Add Walk at 6 PM'}).count(),0,'accepted proposal is gone');
  await strip.getByRole('button',{name:'Not now: Reading at 9 PM'}).click();
  await strip.getByText('Removed Reading. Why? (optional)').waitFor();await strip.getByRole('button',{name:'Wrong time'}).click();
  const decided=await page.evaluate(()=>{const s=stage2Test.repository.read('spirit-v1'),d=Object.entries(s).find(([k])=>k.startsWith('decisions:'));return d&&d[1].rejected['2026-11-10'];});
  assert.equal(decided[ids.night].reason,'wrong-time');
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').proposals.length),0);
  await strip.getByRole('button',{name:'OK',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.map(n=>n.kind)),['conflict']);
  console.log(`PASS ${phone?'phone':'desktop'} day strip: proposals, conflict and missed notices; accepting adds a planned entry without moving anything; rejecting records an optional reason; ignoring clears a notice`);

  // A rule whose time is taken offers choices, not just "Edit rule".
  await strip.getByText('Already at that time: Work (11 AM – 1 PM, confirmed)',{exact:false}).waitFor();
  for(const name of [/^Already there/,/^Replace Work with Reading/,/^Add Reading and move Work after it/,/^Add Reading at another time/,/^Not today: Reading/])await strip.getByRole('button',{name}).waitFor();
  await strip.getByRole('button',{name:/^Add Reading and move Work after it/}).click();
  const moved=await page.evaluate(()=>stage2Test.Kernel.plan(stage2Test.repository.read('log:2026-11-10'),'06:30').map(r=>stage2Test.Kernel.formatTime(r.startMin)+' '+r.entry.activityId).filter(x=>!/walk/.test(x)));
  assert.deepEqual(moved,['12:00 read','12:20 work']);
  // The pill stays when nothing is left (here after dismissing the day's comment).
  await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').comments.length&&PersonalOSSpirit.memory);
  const dismiss=strip.locator('.sp-day-comment').getByRole('button',{name:'Dismiss'});if(await dismiss.count())await dismiss.click();
  await strip.getByText('Nothing needs you on this day.').waitFor();assert(await toggle.isVisible(),'the pill stays');
  // The other choices, on the days ahead: the entry already there counts, replace it, another time.
  const other=await page.evaluate(async ids=>{const app=stage2Test.app(),S=PersonalOSSpirit,work=d=>[{id:'w-'+d,activityId:'work',startTime:'11:00',durationMin:120,requestedDurationMin:120,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}];
   for(const d of ['2026-11-12','2026-11-13','2026-11-16'])app.set('log:'+d,work(d));await stage2Test.repository.flush();
   const kinds=d=>S.dayInfo(d).notices.filter(n=>n.ruleId===ids.lunch).map(n=>n.kind);const out={before:kinds('2026-11-12')};
   S.linkRuleEntry('2026-11-12',ids.lunch,'w-2026-11-12');out.linked=[kinds('2026-11-12'),S.dayInfo('2026-11-12').proposals.filter(p=>p.ruleId===ids.lunch).length];
   S.resolveRuleConflict('2026-11-13',ids.lunch,{mode:'replace'});out.replaced=stage2Test.repository.read('log:2026-11-13').map(e=>e.startTime+' '+e.activityId);
   S.resolveRuleConflict('2026-11-16',ids.lunch,{mode:'at',at:'14:00'});out.at=stage2Test.repository.read('log:2026-11-16').map(e=>e.startTime+' '+e.activityId).sort();out.after=kinds('2026-11-16');return out;},ids);
  assert.deepEqual(other.before,['conflict']);assert.deepEqual(other.linked,[[],0],'linked: no notice, no proposal');
  assert.deepEqual(other.replaced,['12:00 read']);assert.deepEqual(other.at,['11:00 work','14:00 read']);assert.deepEqual(other.after,[]);
  console.log(`PASS ${phone?'phone':'desktop'} a rule whose time is taken offers Already there, Replace it, Move it after, Other time and Not today; the pill stays when nothing is left`);

  // Days ahead: proposals up to 6 months out (v0.9.87; 7 days before), none beyond, judgment rules never propose.
  const ahead=await page.evaluate(()=>[1,6,182,183].map(n=>{const d=stage2Test.Kernel.addDays('2026-11-10',n);return [d,PersonalOSSpirit.dayInfo(d).proposals.map(p=>p.label)];}));
  assert.deepEqual(ahead[0][1],['Gym','Reading','Walk','Reading']);assert(ahead[1][1].length>0);assert(ahead[2][1].length>0,'182 days out');assert.deepEqual(ahead[3][1],[]);

  // Another device: a newer edit of a rule wins; its rejections are honoured here; an older edit loses.
  const peer=await page.evaluate(ids=>{const repo=stage2Test.repository,cur=repo.read('spirit-v1'),k='rule:'+ids.gym,w='rule:'+ids.evening;
   repo.commit({'spirit-v1':{...cur,[k]:{...cur[k],text:'Weekdays, gym at 07:00 (edited on the phone)',updatedAt:'2099-01-01T00:00:00.000Z'},[w]:{...cur[w],text:'stale edit',updatedAt:'2000-01-01T00:00:00.000Z'},
    'decisions:phone-device':{rejected:{'2026-11-11':{[ids.night]:{reason:'not-today',at:'2026-11-10T13:00:00.000Z'}}},suggestions:{}}}});
   const rules=PersonalOSSpirit.rules();return {gym:rules.find(r=>r.id===ids.gym).text,walk:rules.find(r=>r.id===ids.evening).text,next:PersonalOSSpirit.dayInfo('2026-11-11').proposals.map(p=>p.ruleId)};},ids);
  assert.equal(peer.gym,'Weekdays, gym at 07:00 (edited on the phone)');assert.equal(peer.walk,'Every day, walk at 18:00 for 30 minutes');
  assert(!peer.next.includes(ids.night)&&peer.next.includes(ids.gym),JSON.stringify(peer.next));
  const own=await page.evaluate(()=>Object.keys(stage2Test.repository.read('spirit-v1')).filter(k=>k.startsWith('decisions:')).length);assert.equal(own,2,'each device keeps its own decisions record');

  // The Spirit tab: Chat, Rules, Settings; write a rule without a model.
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));const shell=page.locator('.sp-shell');
  assert.deepEqual(await shell.locator('.sp-tabs button').allTextContents(),['Chat','Companions','To-dos','Coming up','Rules','Activity','Settings']);
  await shell.getByText('Weekdays, gym at 07:00 (edited on the phone)').waitFor();
  await shell.getByRole('button',{name:'Add a rule'}).click();
  await shell.getByLabel('The rule in your words').fill('Saturdays, long walk at 09:00 for 90 minutes');
  await shell.getByRole('button',{name:'Save rule'}).click();await shell.getByText('Choose an activity.').waitFor();
  await chooseAct(shell,'walk','Walk');await shell.locator('.sp-wd',{hasText:'Sat'}).click();
  await shell.getByLabel('Start time').fill('09:00');await shell.getByLabel('Minutes').fill('90');
  await shell.getByRole('button',{name:'Save rule'}).click();await shell.getByText('Saturdays, long walk at 09:00 for 90 minutes').waitFor();
  const saved=await page.evaluate(()=>PersonalOSSpirit.rules().find(r=>r.text.startsWith('Saturdays')));
  assert.equal(saved.activityId,'walk');assert.deepEqual(saved.days,[6]);assert.equal(saved.start,'09:00');assert.equal(saved.minutes,90);
  await shell.getByRole('button',{name:'Add a rule'}).click();await shell.getByLabel('The rule in your words').fill('Sundays, reading at 20:00');
  await shell.getByRole('button',{name:'Fill in from my sentence'}).click();await shell.getByText('Read from your sentence; no model is connected for the rest. Still to choose: the duration.').waitFor({timeout:20000});
  assert.equal(await shell.getByLabel('Start time').inputValue(),'20:00');assert.equal(await actOf(shell),'read');
  await shell.getByRole('button',{name:'Cancel'}).click();
  // "Forget what Spirit has learned" keeps the owner's rules and drops Spirit's learned answers.
  page.once('dialog',d=>d.accept());await shell.getByRole('button',{name:'Settings'}).click();await shell.getByRole('button',{name:'Forget what Spirit has learned'}).click();
  const left=await page.evaluate(()=>({rules:PersonalOSSpirit.rules().length,keys:Object.keys(stage2Test.repository.read('spirit-v1'))}));
  assert.equal(left.rules,6);assert(left.keys.length&&left.keys.every(k=>k.startsWith('rule:')),left.keys.join(','));
assert.equal(errors.length,0,errors.join('\n'));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
  console.log(`PASS ${phone?'phone':'desktop'} Spirit tab is Chat, Rules, Settings; a rule is written, checked and saved without a model`);

  if(!phone){
   const wire=await page.evaluate(()=>[...stage2Test.repository.accountRows().values()].filter(r=>r.entityType==='spiritState'));
   const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs');
   const check=async upTo=>{const db=await emptyDatabase();await migrate(db,{upTo});const out=[];
    for(const row of wire){try{await db.query('select pos_private.validate_row($1::jsonb,null,false)',[JSON.stringify(row)]);out.push('ok');}catch(e){out.push(row.id+': '+e.message);}}
    await db.close();return out;};
   const after=await check(null),before=await check('025');
   assert(after.every(x=>x==='ok'),after.join(' | '));
   assert(before.some(x=>/rule:|decisions:/.test(x)),'026 is required: '+before.join(' | '));
   console.log('PASS the server accepts rule and decision records after migration 026 and refuses them before');
   // A local model fills in the fields from the sentence (a stand-in Ollama answers here).
   const ctx2=await browser.newContext({timezoneId:'America/New_York'}),p2=await ctx2.newPage(),sent=[];await p2.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
   await p2.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
   await p2.route('http://localhost:11434/api/chat',async r=>{const body=r.request().postDataJSON();sent.push(body);
    await r.fulfill({json:{message:{role:'assistant',content:JSON.stringify({kind:'schedule',activityId:'Walk',days:[6,'6',9],start:'9:00',minutes:90,from:null,until:null,leftOut:'only if it is not raining'})}}});});
   await p2.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p2.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await p2.evaluate(taxonomy=>{stage2Test.app().set('taxonomy',taxonomy);},taxonomy);
   await p2.evaluate(()=>PersonalOSSpirit.open('rules'));const sh=p2.locator('.sp-shell');
   await sh.getByRole('button',{name:'Add a rule'}).click();await sh.getByLabel('The rule in your words').fill('Saturdays, a long stroll at 9 for an hour and a half, unless it rains');
   await sh.getByRole('button',{name:'Fill in from my sentence'}).click();await sh.getByText('Not saved yet: check the fields, then press Save rule.').waitFor({timeout:20000});
   assert.equal(await actOf(sh),'walk','the model named the activity; Spirit matched it to the taxonomy');
   assert.deepEqual(await sh.locator('.sp-wd input:checked').evaluateAll(i=>i.map(x=>x.value)),['6'],'invalid and duplicate days dropped');
   assert.equal(await sh.getByLabel('Start time').inputValue(),'09:00');assert.equal(await sh.getByLabel('Minutes').inputValue(),'90');
   await sh.getByText('Not captured by the fields: "unless it rains"',{exact:false}).waitFor();
   assert.equal(sent.length,1);assert.equal(sent[0].format,'json');assert(!sent[0].tools,'no tools when translating');assert.match(sent[0].messages[0].content,/walk = Health › Walk/);assert.equal(sent[0].options.num_predict,250);
   // The draft is not lost by looking at another tab; reading the sentence is not saving it.
   await sh.getByRole('button',{name:'Chat',exact:true}).click();await sh.getByRole('button',{name:'Rules',exact:true}).click();
   assert.equal(await sh.getByLabel('The rule in your words').inputValue(),'Saturdays, a long stroll at 9 for an hour and a half, unless it rains');assert.equal(await sh.getByLabel('Start time').inputValue(),'09:00');
   assert.equal(await p2.evaluate(()=>PersonalOSSpirit.rules().length),0,'nothing saved yet');
   assert(await p2.evaluate(()=>PersonalOSSpirit.journalItems().some(i=>/the rule is kept once you press Save rule/.test(i.text))));
   await sh.getByRole('button',{name:'Save rule'}).click();await sh.getByText('Saturdays, a long stroll at 9 for an hour and a half, unless it rains').waitFor();
   // A rule tagged "add without asking" is written into the next 6 months directly (v0.9.87; 7 days before), once.
   await p2.evaluate(taxonomy=>{stage2Test.app().set('taxonomy',taxonomy);},[...taxonomy,node('rest','Rest','self',0,node('sleep','Sleeping','self',1))]);
   await sh.getByRole('button',{name:'Add a rule'}).click();await sh.getByLabel('The rule in your words').fill('Sleep every night 11pm-7am');
   await sh.getByRole('button',{name:'Fill in from my sentence'}).click();await sh.getByText('Read from your sentence. Not saved yet',{exact:false}).waitFor();
   assert.equal(sent.length,1,'read without the model');assert.equal(await actOf(sh),'sleep','"sleep" finds "Sleeping"');
   await sh.getByLabel('Add without asking').check();await sh.getByRole('button',{name:'Save rule'}).click();await p2.getByText('Rule saved; 183 entries added.').waitFor();
   const sleepId=await p2.evaluate(()=>PersonalOSSpirit.rules().find(r=>r.auto).id);
   const days=await p2.evaluate(id=>{const out=[];for(const [k,v] of Object.entries(stage2Test.repository.snapshot()))if(k.startsWith('log:'))for(const e of v||[])if(e.spiritRule===id)out.push(k.slice(4)+' '+e.startTime+' '+e.durationMin);return out.sort();},sleepId);
   assert.deepEqual(days,Array.from({length:183},(_,i)=>new Date(Date.UTC(2026,10,10+i)).toISOString().slice(0,10)).map(d=>d+' 23:00 480'));
   await sh.locator('.sp-tag',{hasText:'added without asking'}).waitFor();
   assert.equal(await p2.evaluate(()=>PersonalOSSpirit.autoAdd()),0,'added once');
   await p2.evaluate(async id=>{const app=stage2Test.app();app.set('log:2026-11-12',(stage2Test.repository.read('log:2026-11-12')||[]).filter(e=>e.spiritRule!==id));await stage2Test.repository.flush();},sleepId);
   assert.equal(await p2.evaluate(()=>PersonalOSSpirit.autoAdd()),0,'a deleted entry is not put back');
   assert.deepEqual(await p2.evaluate(id=>PersonalOSSpirit.dayInfo('2026-11-12').proposals.map(p=>p.ruleId),sleepId),[sleepId],'it shows as a proposal instead');
   assert.equal(await p2.evaluate(id=>PersonalOSSpirit.dayInfo('2026-11-13').proposals.filter(p=>p.ruleId===id).length,sleepId),0);
   // A keep-in-mind note must say the day breaks the guidance or is at risk; a "meets it, but…" note is dropped.
   assert.deepEqual(await p2.evaluate(()=>[
    {verdict:'at risk',text:'The planned exercise slot at 15:00 is only 90 minutes long, which meets the minimum but leaves no room for a longer session.'},
    {text:'The planned exercise slot at 15:00 is only 90 minutes long, which meets the minimum but leaves no room for a longer session.'},
    {verdict:'fine',text:'Exercise is planned.'},
    {verdict:'breaks',text:'No exercise is planned today.'},
    {text:'Only 60 minutes of exercise; it does not meet the 90-minute minimum.'},
    {verdict:'at risk',text:'Work runs until 21:00, after the 20:00 cutoff for a light evening.'}].map(n=>PersonalOSSpirit.judgedAgainst(n))),[false,false,false,true,true,true]);
   // Notes and briefs saved before the fix are not shown: the "meets the minimum but…" note is filtered, an old-format brief is rewritten.
   assert.deepEqual(await p2.evaluate(()=>{const m=PersonalOSSpirit.memory,d='2026-11-13';m.decisions.judged[d]={key:'old',at:'',notes:[{id:'x1',text:'The planned exercise slot at 15:00 is only 90 minutes long, which meets the minimum but leaves no room for a longer session.'},{id:'x2',text:'No exercise is planned today.'}]};
    const info=PersonalOSSpirit.dayInfo(d);m.briefs[d]={text:'Your rules and calendars ask nothing more of today. The planned exercise slot…',by:'rules',basis:info.basis,seen:false};
    return [PersonalOSSpirit.dayInfo(d).notices.filter(n=>n.kind==='judgment').map(n=>n.text),PersonalOSSpirit.dayInfo(d).comments.length];}),[['No exercise is planned today.'],0]);
   console.log('PASS a rule draft survives switching tabs and is kept only on Save; a rule tagged "add without asking" writes its entries for the next 7 days once, and a deleted one comes back only as a proposal');
   await ctx2.close();
   console.log('PASS what Spirit cannot read itself, a local model fills in; Spirit checks the answer, matches the activity, and shows what the fields could not capture');
  }
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
