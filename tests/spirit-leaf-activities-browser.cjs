// Spirit only adds activities at the last level of the taxonomy (v0.9.81), with the clock fixed on
// Tuesday 2026-11-10 08:00 New York. A rule naming a bucket or a layer proposes nothing and adds
// nothing by itself; the pill asks which activity, with the search picker opened on what is under
// that layer, and the choice is kept in the rule. A keep-in-mind suggestion naming a layer, or a
// name two activities share, waits for a choice (Add is disabled until then). The Rules form refuses
// a layer. A new activity for a to-do cannot be made a bucket.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[
 node('work','Work','work',0,node('deep','Deep work','work',1),
  node('projects','Projects','work',1,node('pos','Personal OS','work',2),node('thesis','Thesis','work',2,node('writing','Writing','work',3),node('analysis','Analysis','work',3)))),
 node('self','Self','self',0,node('gym','Exercise','self',1),node('journal','Journal','self',1,node('jwriting','Writing','self',2))),
 node('rel','Relationships','rel',0)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  let reply={notes:[]};
  await page.route('http://localhost:11434/api/tags',r=>r.fulfill({json:{models:[{name:'qwen3.5:4b'}]}}));
  await page.route('http://localhost:11434/api/chat',r=>r.fulfill({json:{message:{role:'assistant',content:JSON.stringify(reply)}}}));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const ids=await page.evaluate(async t=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',t);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});app.set('log:2026-11-10',[]);app.set('log-index',['2026-11-10']);await repo.flush();
   const S=PersonalOSSpirit,mk=r=>S.saveRule({days:[0,1,2,3,4,5,6],createdAt:'2026-11-01T12:00:00.000Z',...r}).id;
   return {layer:mk({text:'Project work at 14:00 for an hour',activityId:'projects',start:'14:00',minutes:60}),
    bucket:mk({text:'Work at 09:00 for two hours',activityId:'work',start:'09:00',minutes:120,auto:true})};},tax);
  const S=(f,a)=>page.evaluate(f,a),day=()=>S(()=>stage2Test.repository.read('log:2026-11-10')||[]);

  // 1. Rules naming a layer or a bucket: no proposal, nothing added by itself, a question instead.
  let info=await S(()=>PersonalOSSpirit.dayInfo('2026-11-10'));
  assert.deepEqual(info.proposals,[],'nothing proposed for a layer or a bucket');
  assert.equal(await S(()=>PersonalOSSpirit.autoAdd()),0,'"add without asking" adds nothing');assert.deepEqual(await day(),[]);
  assert.deepEqual(info.notices.filter(n=>n.kind==='rule-activity').map(n=>n.text),[
   'Your rule "Work at 09:00 for two hours" names Work, which has activities under it. Which one should it add?',
   'Your rule "Project work at 14:00 for an hour" names Work › Projects, which has activities under it. Which one should it add?']);
  const strip=page.getByRole('region',{name:'Spirit for this day'});await strip.getByRole('button',{name:/Spirit/}).click();
  const ask=strip.locator('.sp-day-notice[data-kind=rule-activity]',{hasText:'Project work'}),field=ask.getByRole('combobox');
  assert.equal(await field.inputValue(),'Projects','opened on the layer it named');
  assert.deepEqual(await ask.getByRole('option').allTextContents(),['WritingWork › Projects › Thesis','AnalysisWork › Projects › Thesis','Personal OSWork › Projects'],'only what is under it, never the layer itself');
  await ask.getByRole('option',{name:/^Personal OS/}).click();await ask.waitFor({state:'detached'});
  assert.equal(await S(id=>PersonalOSSpirit.rules().find(r=>r.id===id).activityId,ids.layer),'pos','kept in the rule');
  info=await S(()=>PersonalOSSpirit.dayInfo('2026-11-10'));assert.deepEqual(info.proposals.map(p=>p.startTime+' '+p.label),['14:00 Personal OS'],'and now it proposes');
  const ask2=strip.locator('.sp-day-notice[data-kind=rule-activity]');assert.equal(await ask2.getByRole('combobox').inputValue(),'Work');
  await ask2.getByRole('combobox').fill('deep');await page.keyboard.press('Enter');await ask2.waitFor({state:'detached'});
  assert.equal(await S(()=>PersonalOSSpirit.autoAdd()),183,'the bucket rule, now Deep work, adds without asking (6 months ahead)');
  assert.deepEqual((await day()).map(e=>e.activityId+' '+e.startTime),['deep 09:00']);
  console.log('PASS a rule naming a bucket or a layer proposes and adds nothing; the pill asks which activity, opened on what is under it, and the rule keeps the choice');

  // 2. A keep-in-mind suggestion naming a layer: Add waits for a choice.
  reply={notes:[{verdict:'breaks',text:'No time for projects is planned today.',rule:'Make time for projects every weekday',add:{activity:'Work › Projects',start:'3:00 PM',minutes:30}}]};
  await S(async()=>{await PersonalOSSpirit.saveRule({text:'Make time for projects every weekday',kind:'judgment',createdAt:'2026-11-01T12:00:00.000Z'});await PersonalOSSpirit.Runtime.resolve();await PersonalOSSpirit.judgeDay('2026-11-10');});
  let n=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-10'))).notices.find(x=>x.kind==='judgment');
  assert.deepEqual([n.add.activityId,n.add.hint,n.add.startTime],[null,'Projects','15:00'],'kept, without an activity, opened on Projects');
  await S(()=>dispatchEvent(new Event('pos-spirit-change')));
  const note=strip.locator('.sp-day-notice[data-kind=judgment]');const add=note.getByRole('button',{name:/^✓ Add/});
  assert.equal(await add.isDisabled(),true,'Add waits for a choice');assert.equal(await add.getAttribute('title'),'Choose the activity first');
  await note.getByRole('option',{name:/^Analysis/}).click();await note.getByRole('button',{name:'✓ Add Analysis 15:00–15:30'}).click();
  assert.deepEqual((await day()).map(e=>e.activityId+' '+e.startTime).sort(),['analysis 15:00','deep 09:00']);
  // A name two activities share (Work › … › Writing, Self › Journal › Writing): Spirit asks.
  reply={notes:[{verdict:'at risk',text:'Nothing for writing is planned.',rule:'Write every day',add:{activity:'Writing',start:'5:00 PM',minutes:30}}]};
  await S(async()=>{await PersonalOSSpirit.saveRule({text:'Write every day',kind:'judgment',createdAt:'2026-11-01T12:00:00.000Z'});await PersonalOSSpirit.judgeDay('2026-11-10');});
  n=(await S(()=>PersonalOSSpirit.dayInfo('2026-11-10'))).notices.find(x=>x.kind==='judgment'&&/writing/.test(x.text));
  assert.equal(n.add.activityId,null,'two activities are called Writing: Spirit does not pick one');
  const w=strip.locator('.sp-day-notice[data-kind=judgment]',{hasText:'Nothing for writing'});await w.waitFor();
  assert.deepEqual(await w.getByRole('option').allTextContents(),['WritingWork › Projects › Thesis','WritingSelf › Journal'],'both offered, with their layers');
  console.log('PASS a keep-in-mind suggestion naming a layer, or a name two activities share, waits for you to choose; then it adds what you chose');

  // 3. The Rules form refuses a layer, and opens on it.
  await S(id=>PersonalOSSpirit.editRule(id),ids.layer);
  await S(()=>PersonalOSSpirit.saveRule({...PersonalOSSpirit.rules().find(r=>r.text.startsWith('Project work')),activityId:'thesis'}));
  const id3=await S(()=>PersonalOSSpirit.rules().find(r=>r.text.startsWith('Project work')).id);await S(id=>PersonalOSSpirit.editRule(id),id3);
  const shell=page.locator('.sp-shell'),pick=shell.locator('.sp-act-pick .pos-activity-picker');
  assert.equal(await pick.getAttribute('data-value'),'');assert.equal(await shell.getByLabel('Activity',{exact:true}).inputValue(),'Thesis');
  await shell.getByRole('button',{name:'Save rule'}).click();await shell.getByText('Choose an activity at the last level: Spirit never adds a bucket or a layer that has activities under it.').waitFor();
  await shell.getByRole('option',{name:/^Writing/}).click();assert.equal(await pick.getAttribute('data-value'),'writing');
  await shell.getByRole('button',{name:'Save rule'}).click();await page.waitForFunction(id=>PersonalOSSpirit.rules().find(r=>r.id===id).activityId==='writing',id3);
  console.log('PASS the Rules form refuses a layer, opens its picker on it, and saves the activity chosen under it');

  // 4. A new activity for a to-do is never a bucket.
  assert.equal((await S(()=>PersonalOSSpirit.todos.createActivity('Errands',null))).ok,false);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS a new activity for a to-do needs a parent: it cannot be a bucket');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
