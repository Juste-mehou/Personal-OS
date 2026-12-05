// The pill acts in place (v0.9.57), with the clock fixed on Tuesday 2026-11-10 14:00 New York.
// "Did it happen?": Adjust corrects start, end and note, then saves it as happened (undoable); Edit
// opens the entry's own editor. A keep-in-mind note suggests an entry with a time (Add, or Adjust
// first); once its time has passed it is only noted (OK). An entry editor restored by a reload, or
// left untouched for 10 minutes, saves and closes by itself; one that cannot is signalled in the pill.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:2026-11-10',[{id:'w',activityId:'deep',startTime:'09:00',durationMin:60,requestedDurationMin:60,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},tax);
  const strip=page.locator('section.sp-day').first();await strip.locator('.sp-day-toggle').click();
  const item=strip.locator('.sp-day-confirm').first();await item.getByText('Planned, not confirmed. Did it happen?').waitFor();
  // Adjust: start, end and note, saved as happened.
  await item.getByRole('button',{name:/^Adjust Deep work/}).click();assert.equal(await item.getByLabel('Start').inputValue(),'09:00');assert.equal(await item.getByLabel('End').inputValue(),'10:00');
  await item.getByLabel('Start').fill('09:30');await item.getByLabel('End').fill('10:45');await item.getByLabel('Note').fill('Started late; finished the outline.');
  await item.getByRole('button',{name:'Save, it happened'}).click();
  const w=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').find(e=>e.id==='w'));
  assert.deepEqual([w.startTime,w.durationMin,w.note,w.pending],['09:30',75,'Started late; finished the outline.',false]);
  assert.equal(await strip.locator('.sp-day-confirm').count(),0,'answered');
  const undo=await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.undos).find(u=>u.edited)?.id);assert.ok(undo);
  await page.evaluate(id=>PersonalOSSpirit.undoBatch(id),undo);
  assert.deepEqual(await page.evaluate(()=>(e=>[e.startTime,e.durationMin,e.note,e.pending])(stage2Test.repository.read('log:2026-11-10').find(e=>e.id==='w'))),['09:00',60,null,true],'undo puts it back');
  // Edit opens the entry's own editor (not its notes).
  await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));if(!(await strip.locator('.sp-day-body').count()))await strip.locator('.sp-day-toggle').click();
  await strip.locator('.sp-day-confirm').first().getByRole('button',{name:/^Edit entry Deep work/}).click();
  await page.locator('[data-pos-entry-form=w]').waitFor();assert.equal(await page.locator('.an-body, [role=dialog].an').count(),0,'not the notes');
  // A keep-in-mind note suggests an entry with a time; a passed one is only noted.
  await page.evaluate(()=>{const m=PersonalOSSpirit.memory;m.decisions.judged['2026-11-10']={key:'k',at:'',notes:[
   {id:'n1',text:'No exercise is planned today.',rule:'Exercise every day',add:{activityId:'gym',start:1020,minutes:60}},
   {id:'n2',text:'No break before noon.',rule:'Take a break before noon',add:{activityId:'gym',start:660,minutes:15}}]};});
  await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));if(!(await strip.locator('.sp-day-body').count()))await strip.locator('.sp-day-toggle').click();
  const n1=strip.locator('.sp-day-notice',{hasText:'No exercise is planned today.'}),n2=strip.locator('.sp-day-notice',{hasText:'No break before noon.'});
  await n1.getByRole('button',{name:/^✓ Add Exercise 17:00–18:00$/}).waitFor();assert.equal(await n2.getByRole('button',{name:/^✓ Add/}).count(),0,'its time has passed');await n2.getByRole('button',{name:'OK'}).waitFor();
  for(const t of ['Discuss','Dismiss'])assert.equal(await strip.getByRole('button',{name:t,exact:true}).count(),0,t);
  await n1.getByRole('button',{name:'Adjust'}).click();await n1.getByLabel('Start').fill('18:00');await n1.getByLabel('End').fill('19:30');await n1.getByLabel('Note').fill('Gym, legs');await n1.getByRole('button',{name:'Add',exact:true}).click();
  const g=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').find(e=>e.activityId==='gym'));assert.deepEqual([g.startTime,g.durationMin,g.note,g.pending],['18:00',90,'Gym, legs',true]);
  assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.some(n=>n.noteId==='n1')),false,'done');
  // An editor left untouched for 10 minutes saves and closes by itself.
  await page.keyboard.press('Escape');await page.locator('body').click({position:{x:5,y:5}});
  assert.equal(await page.locator('[data-pos-entry-form=w]').count(),1);await page.clock.runFor('11:00');
  await page.locator('[data-pos-entry-form=w]').waitFor({state:'detached',timeout:10000});
  // An editor left open across a reload saves and closes once the app is back. (Its name's All fields… opens it, v0.9.126.)
  await page.locator('#entryrow-w [data-pos-name]').click();await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).click();await page.locator('[data-pos-entry-form=w]').waitFor();
  await page.waitForTimeout(500);
  await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);await page.locator('[data-pos-entry-form=w]').waitFor({timeout:15000});
  await page.clock.runFor('00:20');await page.locator('[data-pos-entry-form=w]').waitFor({state:'detached',timeout:10000});
  // One that cannot close by itself is signalled in today's pill, with Show it.
  await page.evaluate(()=>{Stage2EntryForms.flag('zz','Deep work');});
  assert.match(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='form')?.text||''),/^$/,'gone once no such editor is open');
  // Both notices can be dismissed (v0.9.79). An editor that cannot save: hidden until it is edited again.
  const open=async()=>{await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));if(!(await strip.locator('.sp-day-body').count()))await strip.locator('.sp-day-toggle').click();};
  await page.locator('#entryrow-w [data-pos-name]').click();await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).click();await page.locator('[data-pos-entry-form=w]').waitFor();await page.locator('body').click({position:{x:5,y:5}});
  await page.evaluate(()=>Stage2EntryForms.flag('w','Deep work'));await open();
  const form=strip.locator('.sp-day-notice[data-kind=form]');await form.getByRole('button',{name:'Show it'}).waitFor();
  await form.getByRole('button',{name:'Dismiss'}).click();await form.waitFor({state:'detached'});
  await page.evaluate(()=>Stage2EntryForms.flag('w','Deep work'));assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.some(n=>n.kind==='form')),false,'stays dismissed');
  await page.locator('[data-pos-entry-form=w] input').first().dispatchEvent('input');
  await page.evaluate(()=>Stage2EntryForms.flag('w','Deep work'));assert.equal(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.some(n=>n.kind==='form')),true,'edited again: signalled again');
  await page.evaluate(()=>Stage2EntryForms.dismiss('w'));
  // A rule turned down 3 times: hidden until it is turned down again (or changed), and on every device.
  await page.evaluate(()=>{const m=PersonalOSSpirit.memory;m.rules.r1={id:'r1',kind:'judgment',text:'Exercise after 12pm every day',activityId:'gym',active:true,origin:'owner',createdAt:'2026-10-01T00:00:00.000Z',updatedAt:'2026-10-01T00:00:00.000Z'};
   for(const d of ['2026-11-03','2026-11-05','2026-11-07'])(m.decisions.rejected[d]??={}).r1={reason:'not-today'};});
  await open();const often=strip.locator('.sp-day-notice[data-kind=rejected-often]');await often.getByText('You turned down "Exercise after 12pm every day" 3 times in the last two weeks. Should the rule change?').waitFor();
  await often.getByRole('button',{name:'Dismiss'}).click();await often.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>Object.keys(PersonalOSSpirit.memory.decisions.dismissed['2026-11-10']||{}).filter(k=>k.startsWith('often:'))),['often:r1:2026-11-07:2026-10-01T00:00:00.000Z'],'kept with the decisions (synced)');
  await page.evaluate(()=>{(PersonalOSSpirit.memory.decisions.rejected['2026-11-09']??={}).r1={reason:'not-today'};});
  assert.match(await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='rejected-often')?.text||''),/ 4 times /,'turned down again: shown again');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS the pill acts in place (both stuck-editor and often-refused notices can be dismissed): Adjust corrects start, end and note and saves it as happened (undoable); Edit opens the entry editor; keep-in-mind notes suggest an entry with a time (Add or Adjust), passed ones are only noted; an untouched editor saves and closes after 10 minutes, and one left open across a reload closes once the app is back');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
