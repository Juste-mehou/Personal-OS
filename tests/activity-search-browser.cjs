// Searching for an activity in the entry form (v0.9.80), with the clock fixed on 2026-11-10 14:00 New York.
// The form's top line is a search field: typing lists the activities the layered picker could reach,
// with the layers above each, accents ignored and archived ones left out; Enter takes the first,
// the arrow keys move, Escape brings the layers back. A pick sets the same breadcrumb as clicking
// through, works for "Log together with…", and searching does not count as editing the entry. On a
// computer the field has the keyboard as soon as the form opens; on a phone it waits for a tap.
// Since v0.9.124 a pick saves a new entry at once; "+ with…" (Log several activities together) keeps the form.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const gone=n=>({...n,archived:true});
const tax=[
 node('work','Work','work',0,node('deep','Deep work','work',1),
  node('projects','Projects','work',1,node('pos','Personal OS','work',2),node('thesis','Thesis','work',2,node('writing','Writing','work',3),node('analysis','Analysis','work',3)))),
 node('self','Self','self',0,node('gym','Exercise','self',1),node('cafe','Café time','self',1),gone(node('old','Old reading','self',1))),
 node('rel','Relationships','rel',0),node('overhead','Overhead','overhead',0,node('admin','Admin','overhead',1))];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const start=async opts=>{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:2026-11-10',[]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},tax);
   return {ctx,page,errors};};
  const {ctx,page,errors}=await start({});
  const form=page.locator('[data-pos-entry-form=new]'),field=form.getByRole('combobox',{name:'Search activities'}),list=form.getByRole('listbox',{name:'Matching activities'});
  const names=async()=>(await list.getByRole('option').allTextContents());
  await page.getByRole('button',{name:'+ Add entry'}).click();await form.waitFor();
  assert.equal(await field.evaluate(x=>x===document.activeElement),true,'a computer: the field has the keyboard');
  assert.equal(await field.getAttribute('placeholder'),'Search or choose an activity');
  // Three layers down, in one go; the breadcrumb is the one clicking through gives.
  await page.keyboard.type('writ');assert.deepEqual(await names(),['WritingWork › Projects › Thesis']);
  assert.equal(await list.getByRole('option').first().locator('b').textContent(),'Writ','typed letters in bold');
  assert.equal(await form.getByText('Work',{exact:true}).count(),0,'the layers make way for the matches');
  assert.equal(await page.evaluate(()=>Stage2EntryForms.touched.has(document.querySelector('[data-pos-entry-form=new]'))),false,'searching is not editing');
  await page.keyboard.press('Enter');await form.waitFor({state:'detached'});
  assert.deepEqual((await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10'))).map(e=>e.activityId),['writing'],'a pick saves the new entry (v0.9.124)');
  // Log together with…: the search adds a second activity and keeps the first.
  await page.getByRole('button',{name:'+ Add entry'}).click();await form.waitFor();await form.getByRole('button',{name:'Log several activities together'}).click();
  await field.fill('writ');await page.keyboard.press('Enter');
  assert.equal(await field.getAttribute('placeholder'),'Add another activity to log together…');
  await field.fill('admin');await page.keyboard.press('Enter');
  await form.getByText('Work → Projects → Writing').waitFor();await form.getByText('Admin',{exact:true}).waitFor();
  await form.getByRole('button',{name:'30m'}).click();await form.getByRole('button',{name:'Save entry'}).click();await form.waitFor({state:'detached'});
  const saved=await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10'));
  assert.deepEqual(saved.filter(e=>e.groupId).map(e=>e.activityId).sort(),['admin','writing'],'saved as chosen, together');
  // Matches: words in any order across the layers, accents ignored, archived left out, best first.
  await page.getByRole('button',{name:'+ Add entry'}).click();await form.waitFor();
  await field.fill('projects');assert.deepEqual(await names(),['WritingWork › Projects › Thesis','AnalysisWork › Projects › Thesis','Personal OSWork › Projects'],'a layer lists what is under it');
  await field.fill('thesis ana');assert.deepEqual(await names(),['AnalysisWork › Projects › Thesis']);
  await field.fill('cafe');assert.deepEqual(await names(),['Café timeSelf']);
  await field.fill('old');await form.getByText('No activity matches “old”.').waitFor();
  await field.fill('e');assert.equal((await names())[0],'ExerciseSelf','a name starting with it comes first');
  // Arrows move the highlight, Enter takes it; Escape brings the layers back.
  await field.fill('work');assert.equal(await list.getByRole('option',{selected:true}).textContent(),'Deep workWork');
  await page.keyboard.press('ArrowDown');const second=await list.getByRole('option',{selected:true}).textContent();assert.notEqual(second,'Deep workWork');
  await page.keyboard.press('Escape');assert.equal(await field.inputValue(),'');await form.getByRole('button',{name:'Work'}).waitFor();
  // Mid-way through the layers, the field still searches everything.
  await form.getByRole('button',{name:'Self'}).click();assert.equal(await field.getAttribute('placeholder'),'Self');
  await field.fill('deep');await list.getByRole('option').first().click();await form.waitFor({state:'detached'});
  assert.equal((await page.evaluate(()=>stage2Test.repository.read('log:2026-11-10'))).at(-1).activityId,'deep');
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  // A phone: no keyboard until the field is tapped.
  const phone=await start({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await phone.page.getByRole('button',{name:'+ Add entry'}).tap();const pf=phone.page.locator('[data-pos-entry-form=new]').getByRole('combobox',{name:'Search activities'});await pf.waitFor();
  assert.equal(await pf.evaluate(x=>x===document.activeElement),false,'a phone: no keyboard until tapped');
  assert.equal(await pf.evaluate(x=>getComputedStyle(x).fontSize),'16px','large enough that the phone does not zoom');
  await pf.tap();await pf.fill('exer');await phone.page.getByRole('option',{name:/^Exercise/}).tap();await phone.page.locator('[data-pos-entry-form=new]').waitFor({state:'detached'});
  assert.equal(phone.errors.length,0,phone.errors.join('\n'));await phone.ctx.close();
  console.log('PASS searching for an activity in the entry form: the top line searches every layer (accents ignored, archived left out, best first), Enter or a tap picks (and saves a new entry at once), Log together with… works through + with…, Escape brings the layers back, searching is not editing; the field has the keyboard on a computer and waits for a tap on a phone');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
