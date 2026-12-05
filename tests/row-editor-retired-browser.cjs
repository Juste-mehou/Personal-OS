// The entry editor is retired (v0.9.129), with made-up data and the clock on Wednesday 2026-11-18 10:10 New York, day
// start 06:30. Everything an entry has is on its row, so no click opens an editor: the row writes the note, the name
// opens the activity, the stub the times. A locked entry's times or name ask for "unlock", and typing it unlocks the
// entry (it stays pinned), with a note that can undo it. A day's carried-over time is logged at the start of the day
// at once ("Log it →"). Spirit opens an entry's note on its row (pos-row-note) and brings its row to the keyboard for
// "Edit" (pos-row-editor). A duplicate that cannot be placed is only said, never a form.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('sleep','Sleep','self',1))];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:date+'T10:00:00Z',...x});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1200,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
   app.set('log:2026-11-17',[{id:'s0',date:'2026-11-17',activityId:'sleep',startTime:'23:00',durationMin:540,requestedDurationMin:540}]);
   app.set('log:2026-11-18',[{id:'w',date:'2026-11-18',activityId:'write',startTime:'09:00',durationMin:60,requestedDurationMin:60,note:'draft'},{id:'k',date:'2026-11-18',activityId:'read',startTime:'12:00',durationMin:60,requestedDurationMin:60,locked:true}]);
   app.set('log-index',['2026-11-17','2026-11-18']);await stage2Test.repository.flush();},tax);
  await page.locator('#entryrow-k').waitFor();
  const forms=()=>page.locator('[data-pos-entry-form]').count(),entry=id=>page.evaluate(id=>stage2Test.repository.read('log:2026-11-18').find(e=>e.id===id),id);

  // 1. No click opens an editor.
  const row=page.locator('#entryrow-w .pos-entry-row');const b=await row.boundingBox();
  await page.mouse.click(b.x+b.width/2,b.y+b.height-8);await page.locator('#entryrow-w .pos-row-note textarea').waitFor();await page.keyboard.press('Escape');
  await page.locator('#entryrow-w [data-pos-name]').click();await page.locator('[data-pos-row-pop=activity]').waitFor();
  assert.equal(await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).count(),0,'no way to the editor');await page.keyboard.press('Escape');
  await row.focus();await page.keyboard.press('Enter');await page.locator('#entryrow-w .pos-row-note textarea').waitFor();await page.keyboard.press('Escape');
  assert.equal(await forms(),0,'no editor');
  console.log('PASS no click opens an editor: the row writes the note (Enter too), the name opens the activity popover, which has no "All fields…"');

  // 2. A locked entry: its times ask for "unlock", which unlocks it (pinned), with Undo.
  await page.locator('#entryrow-k .pos-stub-end').click();await page.getByText('🔒 This entry is locked. Type “unlock” to unlock it.').waitFor();
  await page.keyboard.type('unlock');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18').find(e=>e.id==='k').locked===false);
  assert.deepEqual([(await entry('k')).startTime,await forms()],['12:00',0],'unlocked, still pinned, no editor');
  const note=page.locator('#pos-split-note');assert.match(await note.textContent(),/^Unlocked Reading\. It stays pinned at 12 PM; the 📌 unpins it\./);
  await note.getByRole('button',{name:'Undo'}).click();assert.equal((await entry('k')).locked,true,'Undo locks it again');
  await page.locator('#entryrow-k [data-pos-name]').click();await page.getByText('🔒 This entry is locked. Type “unlock” to unlock it.').waitFor();await page.keyboard.press('Escape');
  assert.equal((await entry('k')).locked,true);
  console.log('PASS a locked entry\'s times or name ask for "unlock", which unlocks it (still pinned) with Undo; Escape leaves it locked');

  // 3. Carried-over time is logged at the start of the day at once.
  await page.getByText(/carried over from the previous day/).waitFor();await page.getByRole('button',{name:'Log it →'}).click();
  await page.waitForFunction(()=>stage2Test.repository.read('log:2026-11-18')[0].activityId==='sleep');
  const first=(await page.evaluate(()=>stage2Test.repository.read('log:2026-11-18')))[0];assert.deepEqual([first.activityId,first.durationMin,await forms()],['sleep',90,0]);
  console.log('PASS "Log it →" logs the 1h 30m carried over at the start of the day at once, without a form');

  // 4. Spirit: a to-do in an entry's note opens that note on its row; "Edit" brings the row to the keyboard.
  await page.evaluate(()=>dispatchEvent(new CustomEvent('pos-row-note',{detail:'w'})));await page.locator('#entryrow-w .pos-row-note textarea').waitFor();
  assert.equal(await page.locator('#entryrow-w .pos-row-note textarea').inputValue(),'draft');await page.keyboard.press('Escape');
  await page.evaluate(()=>dispatchEvent(new CustomEvent('pos-row-editor',{detail:'w'})));
  await page.waitForFunction(()=>document.activeElement?.matches?.('#entryrow-w .pos-entry-row'));assert.equal(await forms(),0);
  console.log('PASS Spirit opens an entry\'s note on its row, and "Edit" brings the row to the keyboard, never an editor');
  await ctx.close();

  // 5. A phone: a row logged together (🔗) keeps its seven buttons and 🔗 on one line under the text.
  const phone=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'America/New_York'}),pp=await phone.newPage();pp.on('pageerror',x=>errors.push(x.message));
  await pp.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
  await pp.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await pp.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  await pp.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:2026-11-18',[{id:'w',date:'2026-11-18',activityId:'write',startTime:'09:00',durationMin:48,requestedDurationMin:48,groupId:'g'},{id:'r',date:'2026-11-18',activityId:'read',startTime:null,durationMin:12,requestedDurationMin:12,groupId:'g'}]);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},tax);
  await pp.locator('#entryrow-w').waitFor();
  // The 🔗 and the buttons after the text: their middles within a few pixels of the 🗑's.
  const mids=await pp.locator('#entryrow-w .pos-entry-row').evaluate(r=>{const kids=[...r.children],text=kids.findIndex(c=>c.querySelector?.('[data-pos-name]'));
   return kids.slice(text+1).filter(c=>c.matches('button,span')).map(c=>{const b=c.getBoundingClientRect();return Math.round(b.top+b.height/2);});});
  assert.ok(mids.length>=8&&Math.max(...mids)-Math.min(...mids)<=6,'one line: '+mids.join(','));
  console.log('PASS on a phone a row logged together keeps its buttons on one line');
  await phone.close();
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
