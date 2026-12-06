// Relationship notes in the long notes' editor (v0.9.131), in the built app. A person's row (Relationships)
// has no 📝: its ⤢ is red until something is written in it. What is written there is the entry's
// relationship note: saved on the entry and as its dated block in the person's log, in one commit. An old
// entry with a relationship note and long notes opens with both, the note first, and becomes one writing on
// the first save (nothing changes before). The editor's Notes panel lists the person's whole log, each block
// once, and the search shows a person's writing once. Laptop and phone.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('rel','Relationships','rel',0,node('mom','Mom','rel',1),node('sam','Sam','rel',1))];
const E=(id,a,day,x={})=>({id,date:day,activityId:a,startTime:'10:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,planned:true,cost:null,loggedAt:day+'T15:00:00.000Z',note:null,...x});
const at='2026-11-08T15:00:00.000Z';
const DAYS={
 '2026-11-10':[E('mom-new','mom','2026-11-10'),E('w-1','writing','2026-11-10',{startTime:'11:00'}),E('sam-done','sam','2026-11-10',{startTime:'12:00',noted:true,relationshipNote:'Old 📝 note',relationshipLogRef:{entryId:'sam-done',personId:'sam',block:'[2026-11-10 12:00]\nOld 📝 note'}})],
 '2026-11-08':[E('mom-both','mom','2026-11-08',{startTime:'09:00',noted:true,relationshipNote:'Talked about the garden',relationshipLogRef:{entryId:'mom-both',personId:'mom',block:'[2026-11-08 09:00]\nTalked about the garden'},longNote:{html:'<p>Plans for <b>spring</b></p>',text:'Plans for spring',createdAt:at,updatedAt:at}})],
 '2026-11-05':[E('mom-legacy','mom','2026-11-05',{startTime:'18:00',noted:true})],
 '2026-11-03':[E('mom-quick','mom','2026-11-03',{startTime:'12:30',note:'Lunch at noon'})]};
const LOG='Prefers calls after 6pm\n\n[2026-11-01 12:00]\nWritten in Taxonomy about her new job\n\n[2026-11-05 18:00]\nBirthday call\n\n[2026-11-08 09:00]\nTalked about the garden\n\n[2026-11-12 08:00]\nA block dated after this entry';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
   await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async ({t,days,log})=>{const app=stage2Test.app();app.set('taxonomy',t);for(const [day,rows] of Object.entries(days))app.set('log:'+day,rows);app.set('log-index',Object.keys(days).sort());app.set('node-notes',{mom:{text:log,updatedAt:'2026-11-08T15:00:00.000Z'},sam:{text:'[2026-11-10 12:00]\nOld 📝 note',updatedAt:'2026-11-10T15:00:00.000Z'}});await stage2Test.repository.flush();},{t:TAX,days:DAYS,log:LOG});
   const read=key=>page.evaluate(k=>stage2Test.repository.read(k),key);
   const row=id=>page.locator('#entryrow-'+id),expand=id=>row(id).locator('.pos-activity-notes');
   const dialog=page.getByRole('dialog',{name:'Activity notes editor'}),editor=dialog.getByRole('textbox',{name:'Activity long notes'});
   const panel=dialog.getByRole('complementary',{name:'Notes'}),toggle=dialog.getByRole('button',{name:'Notes',exact:true}),search=panel.getByRole('searchbox',{name:'Search all notes'});
   const close=async()=>{await dialog.getByRole('button',{name:'Close activity editor'}).click();await dialog.waitFor({state:'detached'});};
   const openById=async (id,day)=>{await page.evaluate(d=>dispatchEvent(new CustomEvent('pos:open-day',{detail:d})),day);await expand(id).click();await dialog.waitFor();};
   await row('mom-new').waitFor();

   // The row: no 📝; a person's ⤢ is red until something is written; another activity's is not.
   for(const id of ['mom-new','w-1','sam-done'])assert.equal(await row(id).getByRole('button',{name:'📝'}).count(),0,'no 📝 on '+id);
   assert.equal(await row('mom-new').getByText('📝').count(),0,'no 📝 at all on a person\'s row');
   assert.match(await expand('mom-new').getAttribute('class'),/needs-notes/);assert.equal(await expand('mom-new').getAttribute('title'),'Notes needed: write about Mom');
   const red=await expand('mom-new').evaluate(el=>getComputedStyle(el).color),plain=await expand('w-1').evaluate(el=>getComputedStyle(el).color);
   assert.notEqual(red,plain,'the red ⤢ looks different: '+red+' vs '+plain);
   assert.doesNotMatch(await expand('w-1').getAttribute('class'),/needs-notes/,'another activity\'s ⤢ is never red');
   assert.doesNotMatch(await expand('sam-done').getAttribute('class'),/needs-notes/,'a note written with the 📝 before counts');
   assert.ok(await expand('mom-new').isVisible(),'the red ⤢ is visible');
   console.log('PASS '+name+': no 📝 on the row; a person\'s ⤢ is red until written, other activities\' never');

   // Writing in the ⤢ is the relationship note: on the entry and as its dated block in the log.
   await expand('mom-new').click();await dialog.waitFor();
   assert.ok(await dialog.getByText('Kept with this entry and in Mom’s dated notes.').isVisible());
   await editor.click();await page.keyboard.type('Met at the café');await close();
   let rows=await read('log:2026-11-10'),mom=rows.find(r=>r.id==='mom-new'),notes=await read('node-notes');
   assert.equal(mom.longNote.text,'Met at the café');assert.equal(mom.relationshipNote,'Met at the café');assert.equal(mom.noted,true);
   assert.deepEqual(mom.relationshipLogRef,{entryId:'mom-new',personId:'mom',block:'[2026-11-10 10:00]\nMet at the café'});
   assert.ok(notes.mom.text.endsWith('[2026-11-10 10:00]\nMet at the café'),'the dated block is in the log: '+JSON.stringify(notes.mom.text));
   await page.waitForFunction(()=>!document.querySelector('#entryrow-mom-new .pos-activity-notes').classList.contains('needs-notes'));
   assert.match(await expand('mom-new').getAttribute('class'),/has-notes/);
   // Changing it again replaces its block; emptying it takes the block away and the ⤢ is red again.
   await expand('mom-new').click();await dialog.waitFor();await editor.click();await page.keyboard.press('End');await page.keyboard.type(' again');await close();
   notes=await read('node-notes');assert.equal(notes.mom.text.split('[2026-11-10 10:00]').length,2,'one block for the entry');assert.ok(notes.mom.text.endsWith('Met at the café again'));
   await expand('mom-new').click();await dialog.waitFor();await editor.click();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.press('Delete');await close();
   rows=await read('log:2026-11-10');mom=rows.find(r=>r.id==='mom-new');notes=await read('node-notes');
   assert.equal(mom.relationshipNote,'');assert.equal(mom.noted,false);assert.ok(!notes.mom.text.includes('2026-11-10'),'emptied: the block is gone');assert.equal(notes.mom.text,LOG,'the rest of the log is as it was');
   await page.waitForFunction(()=>document.querySelector('#entryrow-mom-new .pos-activity-notes').classList.contains('needs-notes'));
   await expand('mom-new').click();await dialog.waitFor();await editor.click();await page.keyboard.type('Met at the café');await close();
   console.log('PASS '+name+': the ⤢ writing is the entry\'s relationship note and its one dated block in Mom\'s log');

   // An old entry with both: shown as one writing, the note first; nothing is saved until it changes.
   const before={day:await read('log:2026-11-08'),notes:(await read('node-notes')).mom.text};
   await openById('mom-both','2026-11-08');
   const paragraphs=await editor.locator('p').allTextContents();
   assert.deepEqual(paragraphs.slice(0,2),['Talked about the garden','Plans for spring'],'the relationship note first, then the long notes: '+JSON.stringify(paragraphs));
   assert.ok(await editor.locator('b',{hasText:'spring'}).isVisible(),'the long notes keep their formatting');
   await close();
   assert.deepEqual(await read('log:2026-11-08'),before.day,'opened and closed: the entry is unchanged');assert.equal((await read('node-notes')).mom.text,before.notes,'and the log too');
   await openById('mom-both','2026-11-08');await editor.click();await page.keyboard.press('ControlOrMeta+End');await page.keyboard.type(' soon');await close();
   const both=(await read('log:2026-11-08'))[0];notes=await read('node-notes');
   assert.equal(both.longNote.text,'Talked about the garden\nPlans for spring soon');assert.equal(both.relationshipNote,both.longNote.text,'one writing');
   assert.equal(notes.mom.text.split('[2026-11-08 09:00]').length,2,'its block replaced, not added');assert.ok(notes.mom.text.includes('[2026-11-08 09:00]\nTalked about the garden\nPlans for spring soon'));
   // A legacy note (noted, its block found by day and time) opens as the writing; closing changes nothing.
   const legacy=await read('log:2026-11-05');await openById('mom-legacy','2026-11-05');
   assert.equal((await editor.innerText()).trim(),'Birthday call');await close();assert.deepEqual(await read('log:2026-11-05'),legacy,'a legacy entry is unchanged until written');
   console.log('PASS '+name+': an old relationship note and long notes open as one writing, joined on the first save only');

   assert.doesNotMatch(await expand('mom-legacy').getAttribute('class'),/needs-notes/,'a legacy note counts too');
   // The panel: Mom's whole log, each block once, newest first; the undated text first.
   await page.evaluate(()=>dispatchEvent(new CustomEvent('pos:open-day',{detail:'2026-11-10'})));await expand('mom-new').click();await dialog.waitFor();
   if(!await panel.isVisible())await toggle.click();await panel.waitFor();
   await panel.getByText('Past notes about Mom').waitFor();
   const heads=await panel.locator('.an-history-entry > h3').allTextContents();
   assert.deepEqual(heads,['Undated','2026-11-08 · 09:00','2026-11-05 · 18:00','2026-11-03 · 12:30','2026-11-01 · 12:00'],'whole log, newest first: '+JSON.stringify(heads));
   const text=await panel.locator('.an-notes-list').innerText();
   for(const [words,n] of [['Prefers calls after 6pm',1],['Talked about the garden',1],['Birthday call',1],['Lunch at noon',1],['Written in Taxonomy about her new job',1],['Met at the café',0],['A block dated after this entry',0]])
    assert.equal(text.split(words).length-1,n,words+' shown '+n+' time(s): '+JSON.stringify(text));
   assert.ok(await panel.locator('b',{hasText:'spring'}).isVisible(),'an entry\'s writing keeps its formatting');
   console.log('PASS '+name+': Notes lists Mom\'s whole log, each block once, the undated text first, nothing after this entry');
   await search.fill('garden');await panel.getByText('1 note',{exact:true}).waitFor();
   assert.match(await panel.locator('details.pr-passage summary small').innerText(),/^2026-11-08 · Activity long notes/);
   await search.fill('café');await panel.getByText('No note matches.').waitFor();
   await search.fill('birthday');await panel.getByText('1 note',{exact:true}).waitFor();
   console.log('PASS '+name+': the search shows a person\'s writing once, and never the entry being written');
   if(name==='phone')await toggle.click();
   await close();
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
