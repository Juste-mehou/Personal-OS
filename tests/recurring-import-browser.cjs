// v0.9.28 in the built app (clock fixed on Tuesday 2026-11-10):
// the schedule toolbar keeps only its views (no Undo/Redo, ↻ Recurring, ⚙️ or Other calendars); one Settings
// button in the top bar; Ctrl+Z and Ctrl+Y still work;
// ↻ Recurring events are copied into Spirit's rules with the same repeat pattern, stay quiet while
// the event still exists in Recurring, take over once it is deleted there, and a deleted copy stays deleted.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
const taxonomy=[node('health','Health','self',0,node('gym','Gym','self',1)),node('home','Home','overhead',0,node('rent','Rent','overhead',1)),node('read','Reading','self',0)];
const rec=(id,activityId,extra)=>({id,activityId,durationMin:60,startTimeStr:'07:00',locked:false,note:null,interval:1,startDate:'2026-01-01',endDate:null,exceptions:{},createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-11-10T06:45:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);

  // The schedule toolbar keeps only its views: no Undo/Redo bar, no ↻ Recurring, no ⚙️, no Other calendars bar.
  assert.equal(await page.getByRole('button',{name:'↩ Undo'}).count(),0);assert.equal(await page.getByRole('button',{name:'☁ Sync & finish'}).count(),0);
  for(const name of ['↻ Recurring','⚙️'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0,name);
  assert.equal(await page.getByText('Other calendars',{exact:false}).count(),0,'no Other calendars bar');
  const views=await page.getByRole('button',{name:'Today',exact:true}).locator('xpath=..').locator('button').allTextContents();
  assert.deepEqual(views,['Today','Upcoming','Calendar','Analytics','Taxonomy','Metrics']);
  // One Settings button in the top bar: day start, Cloud sync, Data & migration, sound.
  assert.deepEqual(await page.locator('.pos-utilities button').allTextContents(),['Settings']);
  await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).click();const dlg=page.getByRole('dialog',{name:'Settings'});
  for(const name of ['Cloud sync','Data & migration','Test sound'])await dlg.getByRole('button',{name,exact:true}).waitFor();
  await dlg.getByLabel('Day starts at').fill('05:45');await dlg.getByLabel('Day starts at').dispatchEvent('change');await dlg.getByText('Saved.').waitFor();
  assert.equal(await page.evaluate(()=>stage2Test.repository.read('settings').dayStart),'05:45');
  await dlg.getByLabel('Day starts at').fill('06:30');await dlg.getByLabel('Day starts at').dispatchEvent('change');
  await dlg.getByRole('button',{name:'Data & migration',exact:true}).click();await page.getByRole('dialog',{name:'Data & migration',exact:true}).waitFor();
  assert.equal(await dlg.count(),0,'Settings closes when another dialog opens');await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'Data & migration',exact:true}).getByRole('button',{name:/close|cancel/i}).first().click().catch(()=>{});
  await page.evaluate(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);
   app.set('log:2026-11-10',[{id:'e1',activityId:'read',startTime:'08:00',durationMin:30,requestedDurationMin:30,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T11:00:00.000Z'}]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},taxonomy);
  const has=()=>page.evaluate(()=>(stage2Test.repository.read('log:2026-11-10')||[]).some(e=>e.id==='e1'));
  page.on('dialog',d=>d.accept());
  await page.locator('#entryrow-e1').getByRole('button',{name:'🗑'}).first().click();
  await page.waitForFunction(()=>!(stage2Test.repository.read('log:2026-11-10')||[]).some(e=>e.id==='e1'));
  await page.locator('body').click({position:{x:5,y:5}});await page.keyboard.press('Control+z');
  await page.waitForFunction(()=>(stage2Test.repository.read('log:2026-11-10')||[]).some(e=>e.id==='e1'));
  await page.keyboard.press('Control+y');await page.waitForFunction(()=>!(stage2Test.repository.read('log:2026-11-10')||[]).some(e=>e.id==='e1'));
  assert.equal(await has(),false);
  console.log(`PASS ${phone?'phone':'desktop'} the toolbar keeps only its views; one Settings button holds day start, Cloud sync, Data & migration and the sound test; Ctrl+Z and Ctrl+Y undo and redo`);

  // Recurring events are copied into Spirit with their exact repeat pattern.
  const recs=[rec('r-gym','gym',{unit:'week',weekdays:[1,2,3,4,5]}),rec('r-rent','rent',{unit:'month',monthOccurrences:[{rank:'last',weekday:5}],startTimeStr:'09:00',durationMin:15}),rec('r-read','read',{unit:'day',interval:2,startTimeStr:'',durationMin:30})];
  await page.evaluate(async recs=>{stage2Test.app().set('recur-rules',recs);await stage2Test.repository.flush();},recs);
  const n=await page.evaluate(()=>PersonalOSSpirit.importRecurring());assert.equal(n,3);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.importRecurring()),0,'copied once');
  const rules=await page.evaluate(()=>PersonalOSSpirit.rules().map(r=>({text:r.text,recurId:r.recurId,unit:r.recurrence?.unit,start:r.start})));
  assert.deepEqual(rules.map(r=>r.recurId).sort(),['r-gym','r-read','r-rent']);
  assert.match(rules.find(r=>r.recurId==='r-rent').text,/^Rent: Every month on Last Friday at 09:00 for 15m$/);
  // Quiet while still in Recurring: no proposals and no marks from these rules.
  assert.deepEqual(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-11').proposals),[]);
  await page.evaluate(()=>PersonalOSSpirit.open('rules'));const shell=page.locator('.sp-shell');
  await shell.locator('.sp-tag',{hasText:'still in ↻ Recurring'}).first().waitFor();
  // Rules are folded: the sentence shows, the details open on a click.
  const readRule=shell.locator('details.sp-rule',{hasText:'Reading'});assert.equal(await readRule.getByRole('button',{name:'Edit'}).isVisible(),false);
  await readRule.locator('summary').click();await readRule.getByText('no time yet: add one to activate',{exact:false}).waitFor();
  // Deleted in Recurring: the Spirit rule takes over, with the same dates.
  await page.evaluate(async recs=>{stage2Test.app().set('recur-rules',recs.filter(r=>r.id!=='r-rent'&&r.id!=='r-gym'));await stage2Test.repository.flush();},recs);
  const over=await page.evaluate(()=>['2026-11-11','2026-11-14','2026-11-27'].map(d=>PersonalOSSpirit.dayInfo(d)?.proposals.map(p=>p.label+' '+p.startTime)||[]));
  assert.deepEqual(over[0],['Gym 07:00']);assert.deepEqual(over[1],[],'Saturday: no gym');
  const rentDay=await page.evaluate(()=>{const S=PersonalOSSpirit,r=S.rules().find(x=>x.recurId==='r-rent');return stage2Test.Kernel.ruleApplies(r,'2026-11-27')&&!stage2Test.Kernel.ruleApplies(r,'2026-11-20');});
  assert(rentDay,'rent on the last Friday only');
  // A copy the owner deletes stays deleted, even though the event still exists in Recurring.
  await page.evaluate(()=>{const r=PersonalOSSpirit.rules().find(x=>x.recurId==='r-read');PersonalOSSpirit.deleteRule(r.id);});
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.importRecurring()),0);
  assert(!(await page.evaluate(()=>PersonalOSSpirit.rules().some(x=>x.recurId==='r-read'))));
  // With no ↻ Recurring button, Spirit takes copied events out of it; the entries it placed stay, and the events are kept in the journal.
  await page.evaluate(async()=>{stage2Test.app().set('log:2026-11-12',[{id:'rec-made',activityId:'read',startTime:'07:00',durationMin:30,requestedDurationMin:30,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T11:00:00.000Z'}]);await stage2Test.repository.flush();});
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.retireRecurring()),1);
  assert.deepEqual(await page.evaluate(()=>stage2Test.repository.read('recur-rules')),[]);
  assert.deepEqual(await page.evaluate(()=>stage2Test.repository.read('log:2026-11-12').map(e=>e.id)),['rec-made']);
  const kept=await page.evaluate(()=>PersonalOSSpirit.journalItems().find(i=>/out of ↻ Recurring/.test(i.text))?.data?.recurring?.map(r=>r.id));assert.deepEqual(kept,['r-read']);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.retireRecurring()),0);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(`PASS ${phone?'phone':'desktop'} ↻ Recurring events are copied into Spirit with their repeat patterns, stay quiet while still in Recurring, take over once deleted there, a deleted copy stays deleted, and copied events are taken out of Recurring (entries kept)`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
