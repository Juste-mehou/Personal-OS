// The ⏳▶ switch in the timer bar (v0.9.102): when on, saving an entry that is happening now (or starts
// within 10 minutes) on today starts the clock for it, from its scheduled start to its end, and a
// later save of an entry happening now moves the clock to that entry. Entries planned for later
// today, past entries, other days, and saves with the switch off leave the clock alone. The switch
// is remembered on the device. (Since v0.9.124 a pick saves a new entry at once; its start is then set on its stub.)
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
  // A pick saves a new entry at once (v0.9.124), following the entry above, with Writing's last length (30m); its start
  // is then set on its stub, which pins it there and goes through the same save (the auto-start clock included).
  const ids=()=>page.evaluate(k=>(stage2Test.repository.read('log:'+k)||[]).map(e=>e.id),today);
  const addEntry=async start=>{const before=new Set(await ids());await page.getByRole('button',{name:'+ Add entry'}).click();const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();
   await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.waitFor({state:'detached',timeout:5000});
   const id=(await ids()).find(x=>!before.has(x));assert.ok(id,'saved at once');
   if(start){await page.locator('#entryrow-'+id+' .pos-stub-start').click();const ed=page.locator('[data-pos-stub-editor=start]');await ed.locator('input[type=time]').fill(start);await page.keyboard.press('Enter');await ed.waitFor({state:'detached'});}
   await page.waitForTimeout(200);return ids();};
  // Switch off: a new entry starting now starts no clock.
  const toggle=page.getByRole('button',{name:'Auto-start clock'});await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'),'false','off by default');
  let added=await addEntry(minute(13,0));assert.ok(added.length>=1);assert.equal(await timer(),null,'no clock with the switch off');
  // Switch on: an entry starting five minutes ago (happening now) starts the clock, to its scheduled end.
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>stage2Test.repository.read('timer-auto')),true,'remembered on the device');
  const before=new Set(added);added=await addEntry(minute(13,58));const third=added.filter(id=>!before.has(id)).at(-1);
  let live=await timer();assert.ok(live&&live.running,'a clock runs');assert.equal(live.entryId,third,'for the entry happening now');
  assert.equal(new Date(live.endTs).toLocaleTimeString('en-US',{hour12:false,timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}),'14:28','to its scheduled end (13:58 + 30m)');
  const sig=live.sig;
  added=await addEntry(minute(14,40));
  live=await timer();assert.equal(live.sig,sig,'an entry planned 40 minutes from now leaves the running clock alone');assert.equal(live.entryId,third);
  // Editing the entry happening now restarts the clock for it (new signal); editing a later one does not steal it.
  const day=page.locator('[data-pos-day]').first();
  // The note is written on the row (v0.9.125): a click on the row, Enter saves, through the same onEdit.
  const writeNote=async(timeText,text)=>{await day.locator('div[style*="cursor: pointer"]').filter({hasText:'Writing'}).filter({hasText:timeText}).first().click();const note=page.locator('.pos-row-note textarea');await note.waitFor({timeout:5000});await note.fill(text);await page.keyboard.press('Enter');await note.waitFor({state:'detached'});};
  await writeNote('1:58','edited now');await page.waitForTimeout(400);
  live=await timer();assert.ok(live&&live.running&&live.sig!==sig,'the clock restarted for the edited entry');assert.equal(live.entryId,third);
  // Switch off again: saving leaves the clock alone.
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');const sig2=live.sig;
  await writeNote('1:58','edited again');await page.waitForTimeout(400);
  live=await timer();assert.equal(live.sig,sig2,'no restart with the switch off');
  // The switch survives a reload.
  await page.evaluate(async()=>{stage2Test.app().set('timer-auto',true);await stage2Test.repository.flush();});await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  assert.equal(await page.getByRole('button',{name:'Auto-start clock'}).getAttribute('aria-pressed'),'true','remembered across reloads');
  assert.deepEqual(errors,[],'no page errors');
  console.log('PASS auto-start clock: off by default; on, a saved entry happening now (or within 10 min) starts the clock to its scheduled end and a later save of it restarts the clock; later-today plans and saves with the switch off leave the clock alone; remembered on the device');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
