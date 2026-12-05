// Closing the entry editor with ✕ (v0.9.92), with made-up data and the clock on 2026-11-10 14:00 New York: when
// something was written, ✕ asks first (Keep editing, Save and close, Discard); Escape keeps editing; Discard closes
// without saving; Save and close saves what was written. An editor where nothing was written (an activity picked, or an
// existing entry opened) closes at once.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
const tax=[node('work','Work','work',node('writing','Writing','work')),node('self','Self','self',node('gym','Exercise','self'))];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
  let dialogs=0;page.on('dialog',d=>{dialogs++;d.dismiss();});
  await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:2026-11-10',[]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},tax);
  const form=page.locator('[data-pos-entry-form=new]'),ask=page.getByRole('alertdialog',{name:'Close without saving?'});
  const rows=()=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-10')||[]);
  const openWith=async(text)=>{await page.getByRole('button',{name:'+ Add entry'}).click();await form.waitFor();
   await form.getByRole('button',{name:'Log several activities together'}).click();await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.getByRole('button',{name:'Cancel'}).click();await form.getByRole('button',{name:'30m'}).click();
   if(text!=null){const note=form.getByPlaceholder('Note (optional)');await note.click();await note.fill(text);}};

  // 1. Nothing written: closes at once. (Since v0.9.124 a single pick saves the entry; the form stays only with + with….)
  await page.getByRole('button',{name:'+ Add entry'}).click();await form.waitFor();await form.getByRole('button',{name:'Log several activities together'}).click();await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.getByRole('button',{name:'Cancel'}).click();
  await form.getByRole('button',{name:'Close'}).click();await form.waitFor({state:'detached'});
  assert.equal((await rows()).length,0,'nothing saved');
  console.log('PASS nothing written (only an activity picked): ✕ closes at once');

  // 2. Written: ✕ asks, in the editor; the keyboard is on Keep editing; Escape keeps editing.
  await openWith('A long note I took time to write');
  await form.getByRole('button',{name:'Close'}).click();await ask.waitFor();
  assert.ok(await form.locator('[role=alertdialog]').count(),'asked inside the editor');
  assert.deepEqual(await ask.getByRole('button').allTextContents(),['Keep editing','Save and close','Discard']);
  assert.match(await ask.textContent(),/This entry and what you wrote in it will be lost/);
  assert.equal(await ask.getByRole('button',{name:'Keep editing'}).evaluate(b=>b===document.activeElement),true,'the safe choice has the keyboard');
  await page.keyboard.press('Escape');await ask.waitFor({state:'detached'});
  assert.equal(await form.getByPlaceholder('Note (optional)').inputValue(),'A long note I took time to write','still there');
  await form.getByRole('button',{name:'Close'}).click();await ask.getByRole('button',{name:'Keep editing'}).click();await ask.waitFor({state:'detached'});
  assert.equal(await form.getByPlaceholder('Note (optional)').inputValue(),'A long note I took time to write');
  console.log('PASS written: ✕ asks inside the editor; Keep editing (or Escape) keeps everything');

  // 3. Save and close saves what was written.
  await form.getByRole('button',{name:'Close'}).click();await ask.getByRole('button',{name:'Save and close'}).click();await form.waitFor({state:'detached'});
  let saved=await rows();assert.equal(saved.length,1);assert.equal(saved[0].activityId,'writing');
  assert.ok(JSON.stringify(saved[0]).includes('A long note I took time to write'),JSON.stringify(saved[0]));
  console.log('PASS Save and close saves the entry with its note');

  // 4. Discard closes without saving.
  await openWith('throwaway');await form.getByRole('button',{name:'Close'}).click();await ask.getByRole('button',{name:'Discard'}).click();await form.waitFor({state:'detached'});
  assert.equal((await rows()).length,1,'nothing more saved');
  console.log('PASS Discard closes without saving');

  // 5. An existing entry: opened and closed untouched closes at once; changed, it asks to save the changes.
  const edit=page.locator('[data-pos-entry-form]:not([data-pos-entry-form=new])');
  const openEdit=async()=>{await page.locator('[data-pos-name]').first().click();await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).click();await edit.waitFor();};/* v0.9.126: the name opens the activity popover */
  await openEdit();
  await edit.getByRole('button',{name:'Close'}).click();await edit.waitFor({state:'detached'});
  await openEdit();
  await edit.getByPlaceholder('Note (optional)').fill('changed note');await edit.getByRole('button',{name:'Close'}).click();
  await ask.waitFor();assert.deepEqual(await ask.getByRole('button').allTextContents(),['Keep editing','Save changes','Discard']);assert.match(await ask.textContent(),/Your changes to this entry will be lost/);
  await ask.getByRole('button',{name:'Discard'}).click();await edit.waitFor({state:'detached'});
  assert.ok(!JSON.stringify(await rows()).includes('changed note'),'discarded changes are not saved');
  console.log('PASS an existing entry: untouched closes at once; changed, ✕ asks to save the changes or discard them');

  assert.equal(dialogs,0,'no browser pop-up');
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
