// The ⏳▶ switch in the timer bar (v0.9.102): when on, saving an entry that is happening now (or starts
// within 10 minutes) on today starts the clock for it, from its scheduled start to its end, and a
// later save of an entry happening now moves the clock to that entry. Entries planned for later
// today, past entries, other days, and saves with the switch off leave the clock alone. The switch
// is remembered on the device. (Since v0.9.124 a pick saves a new entry at once; these entries go through the
// form with + with… and Cancel, to set their start and length before saving.)
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // A fixed afternoon: 14:00 on 2026-11-10, New York.
  await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
  const today='2026-11-10',minute=(h,m)=>String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:2026-11-10',[]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},[node('work','Work','work',0,node('writing','Writing','work',1),node('deep','Deep work','work',1)),node('overhead','Overhead','overhead',0)]);
  const timer=()=>page.evaluate(()=>stage2Test.repository.read('timer-live'));
  const addEntry=async(start,durationLabel='30m')=>{await page.getByRole('button',{name:'+ Add entry'}).click();const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();await form.getByRole('button',{name:'Log several activities together'}).click();await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.getByRole('button',{name:'Cancel'}).click();await form.getByRole('button',{name:durationLabel}).click();
   if(start){const field=form.locator('input[type=time]').first();await field.fill(start);}
   await form.getByRole('button',{name:'Save entry'}).click();await form.waitFor({state:'detached',timeout:5000});await page.waitForTimeout(200);
   return page.evaluate(k=>{const r=stage2Test.repository.read('log:'+k);if(!r)throw Error('no day '+k+'; keys '+Object.keys(stage2Test.repository.active.data).filter(x=>x.startsWith('log:'))+'; form open '+!!document.querySelector('[data-pos-entry-form]')+' '+(document.querySelector('[data-pos-entry-form]')?.innerText||'').slice(0,200));return r.map(e=>e.id);},today);};
  // Switch off: a new entry starting now starts no clock.
  const toggle=page.getByRole('button',{name:'Auto-start clock'});await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'),'false','off by default');
  let ids=await addEntry(minute(13,0));assert.ok(ids.length>=1);assert.equal(await timer(),null,'no clock with the switch off');
  // Switch on: an entry starting five minutes ago (happening now) starts the clock, to its scheduled end.
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>stage2Test.repository.read('timer-auto')),true,'remembered on the device');
  const before=new Set(ids);ids=await addEntry(minute(13,58));const third=ids.filter(id=>!before.has(id)).at(-1);
  let live=await timer();assert.ok(live&&live.running,'a clock runs');assert.equal(live.entryId,third,'for the entry happening now');
  assert.equal(new Date(live.endTs).toLocaleTimeString('en-US',{hour12:false,timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}),'14:28','to its scheduled end (13:58 + 30m)');
  const sig=live.sig;
  ids=await addEntry(minute(14,40));
  live=await timer();assert.equal(live.sig,sig,'an entry planned 40 minutes from now leaves the running clock alone');assert.equal(live.entryId,third);
  // Editing the entry happening now restarts the clock for it (new signal); editing a later one does not steal it.
  const day=page.locator('[data-pos-day]').first();
  const openRow=async timeText=>{await day.locator('div[style*="cursor: pointer"]').filter({hasText:'Writing'}).filter({hasText:timeText}).first().click();const form=page.locator('[data-pos-entry-form]').first();await form.waitFor({timeout:5000});return form;};
  let form=await openRow('1:58');let note=form.getByPlaceholder('Note (optional)');await note.click();await note.fill('edited now');await form.getByRole('button',{name:/Update entry|Save entry/}).click();await page.waitForTimeout(400);
  live=await timer();assert.ok(live&&live.running&&live.sig!==sig,'the clock restarted for the edited entry');assert.equal(live.entryId,third);
  // Switch off again: saving leaves the clock alone.
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');const sig2=live.sig;
  form=await openRow('1:58');note=form.getByPlaceholder('Note (optional)');await note.click();await note.fill('edited again');await form.getByRole('button',{name:/Update entry|Save entry/}).click();await page.waitForTimeout(400);
  live=await timer();assert.equal(live.sig,sig2,'no restart with the switch off');
  // The switch survives a reload.
  await page.evaluate(()=>stage2Test.app().set('timer-auto',true));await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  assert.equal(await page.getByRole('button',{name:'Auto-start clock'}).getAttribute('aria-pressed'),'true','remembered across reloads');
  assert.deepEqual(errors,[],'no page errors');
  console.log('PASS auto-start clock: off by default; on, a saved entry happening now (or within 10 min) starts the clock to its scheduled end and a later save of it restarts the clock; later-today plans and saves with the switch off leave the clock alone; remembered on the device');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
