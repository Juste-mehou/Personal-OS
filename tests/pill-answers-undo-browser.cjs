// An answer on the pill's "Did it happen?" card says what it did, with Undo (v0.9.130), with the clock fixed
// on Tuesday 2026-11-10 14:00 New York: ✓ Yes, ✕ No and "Save, it happened" each leave the one note at the
// bottom ("Removed Deep work, 9 AM – 10 AM: it did not happen."), whose Undo puts the entry back as it was,
// on the laptop and on the phone (before, ✕ No removed the entry with nothing said, and the only way back was
// Spirit › Activity). The card's lines are at the type scale's floor (12 px, 13 on the phone).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1))];
const entry=(id,activityId,startTime,durationMin)=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'});
const D='2026-11-10';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile,size] of [['laptop',{width:1280,height:900},false,'12px'],['phone',{width:390,height:844},true,'13px']]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('log:'+'2026-11-10',[
    {id:'d',activityId:'deep',startTime:'07:00',durationMin:60,requestedDurationMin:60,locked:false,pending:true,note:'Outline',cost:null,loggedAt:'2026-11-10T13:00:00.000Z'},
    {id:'w',activityId:'deep',startTime:'09:00',durationMin:60,requestedDurationMin:60,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'},
    {id:'g',activityId:'gym',startTime:'11:00',durationMin:45,requestedDurationMin:45,locked:false,pending:true,note:null,cost:null,loggedAt:'2026-11-10T13:00:00.000Z'}]);
    app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();},tax);
   const strip=page.locator('section.sp-day').first(),open=async()=>{if(!(await strip.locator('.sp-day-body').count()))await strip.locator('.sp-day-toggle').click();};
   await open();const card=label=>strip.locator('.sp-day-confirm',{hasText:label});
   const log=()=>page.evaluate(()=>stage2Test.repository.read('log:2026-11-10').map(e=>[e.id,e.startTime,e.durationMin,e.note,e.pending]));
   const note=page.locator('#pos-split-note'),says=()=>note.locator('span').innerText();
   assert.equal(await card('9 AM – 10 AM · Deep work').locator('small').evaluate(el=>getComputedStyle(el).fontSize),size,name+': the card\'s line at the type scale floor');
   // ✕ No: the entry leaves the day, the note says so, Undo puts it back where it was.
   await card('9 AM – 10 AM · Deep work').getByRole('button',{name:/^No, Deep work/}).click();
   assert.equal(await says(),'Removed Deep work, 9 AM – 10 AM: it did not happen.');
   assert.deepEqual((await log()).map(r=>r[0]),['d','g'],'removed');
   await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
   assert.deepEqual(await log(),[['d','07:00',60,'Outline',true],['w','09:00',60,null,true],['g','11:00',45,null,true]],name+': put back as it was, still to confirm');
   await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));await open();await card('9 AM – 10 AM · Deep work').waitFor();
   // ✓ Yes: confirmed, said, and Undo makes it planned again.
   await card('11 AM – 11:45 AM · Exercise').getByRole('button',{name:/^Yes, Exercise/}).click();
   assert.equal(await says(),'Exercise, 11 AM – 11:45 AM: happened.');
   assert.equal((await log()).find(r=>r[0]==='g')[4],false,'confirmed');
   await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
   assert.equal((await log()).find(r=>r[0]==='g')[4],true,name+': planned again');
   await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));await open();await card('11 AM – 11:45 AM · Exercise').waitFor();
   // Save, it happened: the corrected times are said, and Undo restores the old entry.
   const dc=card('7 AM – 8 AM · Deep work');await dc.getByRole('button',{name:/^Adjust Deep work/}).click();
   await dc.getByLabel('Start').fill('07:30');await dc.getByLabel('End').fill('08:45');await dc.getByLabel('Note').fill('Outline, then the draft.');
   await dc.getByRole('button',{name:'Save, it happened'}).click();
   assert.equal(await says(),'Deep work saved as 7:30 AM – 8:45 AM: happened.');
   assert.deepEqual((await log()).find(r=>r[0]==='d'),['d','07:30',75,'Outline, then the draft.',false]);
   await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});
   assert.deepEqual((await log()).find(r=>r[0]==='d'),['d','07:00',60,'Outline',true],name+': the old entry is back');
   // A second Undo of the same answer is refused in words, not repeated.
   await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));await open();
   await card('9 AM – 10 AM · Deep work').getByRole('button',{name:/^No, Deep work/}).click();await note.waitFor();
   const undoId=await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.undos).filter(u=>u.deleted?.length&&!u.undone).map(u=>u.id).at(-1));
   await page.evaluate(id=>PersonalOSSpirit.undoBatch(id),undoId);
   await note.getByRole('button',{name:'Undo'}).click();assert.equal(await says(),'This was already undone.');
   assert.equal((await log()).filter(r=>r[0]==='w').length,1,'not put back twice');
   // The journal keeps its own Undo for the same answers (Spirit › Activity), unchanged.
   assert.ok(await page.evaluate(()=>PersonalOSSpirit.journalItems().some(j=>/Reconciled 2026-11-10/.test(j.text))),'journaled');
   assert.deepEqual(errors,[]);await ctx.close();}
  console.log('PASS pill answers with Undo: ✓ Yes, ✕ No and "Save, it happened" on a "Did it happen?" card each say what they did in the one note at the bottom, whose Undo puts the entry back as it was (laptop and phone); a second Undo is refused in words; the card\'s lines at 12/13 px');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
