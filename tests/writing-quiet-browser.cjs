// Quiet while writing (v0.9.111), in the built app with the clock fixed on Tuesday 2026-11-10 14:00
// New York. (1) While the timer runs, only the timer bar redraws each second: the day, the budget and
// Spirit's pill stay still, and the bar still counts down. (2) Typing in an activity's long notes copies
// no workspace and writes the recovery draft a moment later, not per key; the editor still saves, and
// still notices a change made elsewhere. (3) While the owner writes outside Spirit, Spirit starts no
// job and its pill does not redraw; a job already under way finishes; the halo holds still. Writing
// ends when the focus leaves the field or after a minute without typing, and what waited then runs.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1)),node('overhead','Overhead','overhead',0)];
const TODAY='2026-11-10';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.clock.install({time:new Date(TODAY+'T14:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  const ready=()=>page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSWriting&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
  await page.evaluate(async ({t,today})=>{const app=stage2Test.app();app.set('taxonomy',t);
   app.set('log:'+today,[{id:'gym-1',activityId:'gym',startTime:'10:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:today+'T15:00:00.000Z',note:'Legs'}]);
   app.set('log-index',[today]);await stage2Test.repository.flush();},{t:TAX,today:TODAY});
  await page.reload();await ready();await page.waitForTimeout(1500);
  const row=()=>page.locator('[data-pos-day]').first().locator('div[style*="cursor: pointer"]').filter({hasText:'Exercise'}).first();

  /* (1) The clock: start it the owner's way (⏳▶ on, save an entry happening now). */
  const toggle=page.getByRole('button',{name:'Auto-start clock'});await toggle.click();
  // A pick saves Writing at once (v0.9.126); its length and start are set on its stub (the start pins it, and saves it as Update entry did).
  await page.getByRole('button',{name:'+ Add entry'}).click();const nf=page.locator('[data-pos-entry-form=new]');await nf.waitFor();await page.keyboard.type('writ');await page.keyboard.press('Enter');await nf.waitFor({state:'detached'});
  const wid=await page.evaluate(k=>stage2Test.repository.read('log:'+k).find(e=>e.activityId==='writing').id,TODAY),stub=page.locator('#entryrow-'+wid+' .pos-stub');
  await stub.locator('.pos-stub-duration').click();await page.locator('[data-pos-stub-editor=duration]').getByRole('button',{name:'1h',exact:true}).click();await page.locator('[data-pos-stub-editor]').waitFor({state:'detached'});
  await stub.locator('.pos-stub-start').click();await page.locator('[data-pos-stub-editor=start] input[type=time]').fill('13:58');await page.keyboard.press('Enter');await page.locator('[data-pos-stub-editor]').waitFor({state:'detached'});
  await page.waitForFunction(()=>stage2Test.repository.read('timer-live')?.running);await page.waitForTimeout(1200);
  const bar=page.locator('button[title="Stop"]').locator('xpath=..');
  // Count what an app-wide redraw runs: the pill's day reading and the budget bar's expense pass.
  await page.evaluate(()=>{window.__renders={pill:0,budget:0};const S=window.PersonalOSSpirit,d=S.dayInfo;S.dayInfo=(...a)=>{window.__renders.pill++;return d(...a);};
   const E=stage2Test.ExpenseItems,f=E.flatten.bind(E);E.flatten=(...a)=>{window.__renders.budget++;return f(...a);};});
  const shown1=(await bar.innerText()).split('\n')[1];await page.waitForTimeout(3300);const shown2=(await bar.innerText()).split('\n')[1];
  const ticks=await page.evaluate(()=>window.__renders);
  assert.match(shown1,/^\d+:\d\d$/,'the bar shows the time left');assert.notEqual(shown1,shown2,'the bar counts down by itself');
  // Before v0.9.111 each second redrew the whole app (3+ of each here). Spirit may still redraw its pill once for its own reasons.
  assert.equal(ticks.budget,0,'3 s of a running clock do not redraw the app');assert.ok(ticks.pill<=1,'nor the pill each second ('+ticks.pill+')');

  /* (2) Long notes: no workspace copies per key; the draft is kept a moment later; saved after a pause. */
  await row().getByRole('button',{name:/Open editor/}).click();const ed=page.getByRole('textbox',{name:'Activity long notes'});await ed.waitFor();await ed.click();
  await page.evaluate(()=>{window.__copies=0;const R=stage2Test.repository,s=R.snapshot.bind(R);R.snapshot=(...a)=>{window.__copies++;return s(...a);};window.__drafts=0;const S=stage2Test.session,w=S.write.bind(S);S.write=(...a)=>{window.__drafts++;return w(...a);};});
  for(const ch of 'Squats and lunges')await page.keyboard.type(ch,{delay:40});
  assert.equal(await page.evaluate(()=>window.__copies),0,'typing copies no workspace');
  assert.ok(await page.evaluate(()=>window.__drafts)<=3,'the recovery draft is written a few times, not per key ('+await page.evaluate(()=>window.__drafts)+')');
  assert.equal(await page.locator('.activity-note-editor .pr-save').textContent(),'Unsaved writing…');
  const sessionKey=await page.evaluate(()=>stage2Test.session.key);
  await page.waitForFunction(k=>(localStorage.getItem(k)||'').includes('Squats and lunges'),sessionKey,{timeout:3000});
  await page.waitForFunction(()=>(stage2Test.repository.read('log:2026-11-10').find(r=>r.id==='gym-1').longNote?.text||'').includes('Squats and lunges'),null,{timeout:6000});
  // Changed elsewhere while clean: the editor loads it.
  const elsewhere=async text=>page.evaluate(t=>{const R=stage2Test.repository,rows=R.read('log:2026-11-10'),i=rows.findIndex(r=>r.id==='gym-1');rows[i]={...rows[i],longNote:{...rows[i].longNote,html:'<p>'+t+'</p>',text:t,updatedAt:new Date().toISOString()}};R.commit({'log:2026-11-10':rows});},text);
  await page.waitForFunction(()=>document.querySelector('.activity-note-editor .pr-save')?.textContent.startsWith('Saved locally'));
  await elsewhere('Written on the phone');
  await page.waitForFunction(()=>document.querySelector('.activity-note-editor .pr-editor').textContent.includes('Written on the phone'));
  assert.equal(await page.locator('.activity-note-editor .pr-notice').textContent(),'Loaded updated notes from this activity.');
  // Changed elsewhere while typing: the draft is kept and the owner is told.
  await ed.click();await page.keyboard.press('Control+End');await page.keyboard.type(' plus more',{delay:30});await elsewhere('Phone again');
  await page.waitForFunction(()=>document.querySelector('.activity-note-editor .pr-notice')?.textContent.includes('changed elsewhere'));
  assert.ok((await ed.textContent()).includes('plus more'),'the draft stays');
  assert.equal(await page.evaluate(()=>window.__copies),0,'still no workspace copies');
  await page.locator('.activity-note-editor').getByRole('button',{name:'Close without saving'}).click();
  await page.getByRole('dialog',{name:'Activity notes editor'}).waitFor({state:'detached'});

  /* (3) Spirit waits while the owner writes. */
  const W=()=>page.evaluate(()=>({on:PersonalOSWriting.active(),attr:document.documentElement.hasAttribute('data-pos-writing')}));
  const started=id=>page.evaluate(id=>{const A=PersonalOSSpirit.Agenda;return A.st(PersonalOSSpirit.JOBS.find(j=>j.id===id)).lastStart;},id);
  await page.waitForFunction(()=>!PersonalOSWriting.active());assert.deepEqual(await W(),{on:false,attr:false},'not writing after the editor closed');
  // A background model job is under way before writing starts; it must be left to finish.
  await page.evaluate(()=>{window.__job=PersonalOSSpirit.ModelQueue.run('background',signal=>new Promise((res,rej)=>{window.__endJob=res;window.__jobSignal=signal;signal.addEventListener('abort',()=>rej(signal.reason));}),null,'Reading your note');window.__job.catch(()=>{});});
  await page.waitForFunction(()=>document.querySelector('section.sp-day .sp-day-mark')?.dataset.state==='working');
  // The note is written on the row (v0.9.127): a click on the row opens it in place.
  await row().click();const note=page.locator('.pos-row-note textarea');await note.waitFor();
  assert.deepEqual(await W(),{on:false,attr:false},'focus alone is not writing');await page.keyboard.press('End');
  await page.keyboard.type(', then stretching',{delay:30});
  assert.deepEqual(await W(),{on:true,attr:true},'typing in the entry note is writing');
  assert.equal(await page.locator('section.sp-day .sp-day-mark').evaluate(el=>getComputedStyle(el,'::after').animationPlayState),'paused','the halo holds still');
  assert.equal(await page.evaluate(()=>window.__jobSignal.aborted),false,'the job under way is not stopped');
  // No job starts, the pill does not redraw for Spirit's own changes.
  const before=await started('rules');await page.evaluate(()=>{window.__renders.pill=0;PersonalOSSpirit.Agenda.runNow('rules');PersonalOSSpirit.pump();dispatchEvent(new Event('pos-spirit-change'));});
  await page.waitForTimeout(600);await page.keyboard.type(' and',{delay:30});
  assert.equal(await started('rules'),before,'a due job waits while writing');assert.equal(await page.evaluate(()=>window.__renders.pill),0,'the pill waits too');
  // The job under way ends while writing: it was allowed to finish, and the pill shows it.
  await page.evaluate(()=>window.__endJob('done'));assert.equal(await page.evaluate(()=>window.__job),'done');
  await page.waitForFunction(()=>document.querySelector('section.sp-day .sp-day-mark')?.dataset.state==='resting');
  // Spirit's own fields are not writing places.
  assert.equal(await page.evaluate(()=>{const host=document.querySelector('section.sp-day'),t=document.createElement('textarea');host.append(t);const r=PersonalOSWriting.place(t);t.remove();return r;}),false);
  // Leaving the field ends writing: what waited runs (in idle time).
  await page.mouse.click(100,600);/* the page's margin, beside the day */
  await page.waitForFunction(()=>!PersonalOSWriting.active());
  await page.waitForFunction(([id,b])=>PersonalOSSpirit.Agenda.st(PersonalOSSpirit.JOBS.find(j=>j.id===id)).lastStart!==b,['rules',before],{timeout:5000});
  await page.waitForFunction(()=>window.__renders.pill>0,null,{timeout:5000});
  assert.equal(await W().then(w=>w.attr),false);
  // A minute without typing ends it too, even with the focus still in the field.
  await row().click();await note.waitFor();await page.keyboard.type('!',{delay:30});assert.equal((await W()).on,true);
  const before2=await started('rules');await page.evaluate(()=>PersonalOSSpirit.Agenda.runNow('rules'));await page.waitForTimeout(300);assert.equal(await started('rules'),before2);
  await page.clock.runFor(30000);assert.equal((await W()).on,true,'30 s without typing: still writing');
  await page.clock.runFor(31000);await page.waitForFunction(()=>!PersonalOSWriting.active());
  await page.waitForFunction(([id,b])=>PersonalOSSpirit.Agenda.st(PersonalOSSpirit.JOBS.find(j=>j.id===id)).lastStart!==b,['rules',before2],{timeout:5000});
  assert.equal(await page.evaluate(()=>document.activeElement?.placeholder),'Add a note','the focus was never taken');
  assert.deepEqual(errors,[],'no page errors');
  console.log('PASS quiet while writing: the running clock redraws only its bar; long notes copy no workspace per key and still save and notice changes elsewhere; Spirit starts nothing and its pill waits while you write, a job under way finishes, and what waited runs when you leave the field or after a minute without typing');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
