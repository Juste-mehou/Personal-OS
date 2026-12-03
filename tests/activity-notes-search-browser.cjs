// Notes beside the writing (v0.9.115), in the built app. In the activity notes editor: the Notes panel
// is closed at first and the writing space has no past-notes fold; opened, an empty search lists this
// activity's past notes; words search every writing (any activity, any date), most recent first, and
// skip the entry being written; a long note reads with its formatting; the editor stays beside the panel
// and keeps working; Escape in the panel closes it, not the editor; open or closed is remembered on a
// laptop. On a phone the panel is a sheet over the editor and always starts closed.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1)),node('overhead','Overhead','overhead',0)];
const E=(id,a,day,x={})=>({id,date:day,activityId:a,startTime:'10:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,planned:false,cost:null,loggedAt:day+'T15:00:00.000Z',note:null,...x});
const DAYS={
 '2026-11-10':[E('gym-1','gym','2026-11-10',{longNote:{html:'<p>Today\'s draft</p>',text:'Today\'s draft',createdAt:'2026-11-10T15:00:00.000Z',updatedAt:'2026-11-10T15:00:00.000Z'}})],
 '2026-11-03':[E('gym-0','gym','2026-11-03',{note:'Squats felt heavy',longNote:{html:'<p>Deadlift <b>form</b> check</p>',text:'Deadlift form check',createdAt:'2026-11-03T15:00:00.000Z',updatedAt:'2026-11-03T15:00:00.000Z'}})],
 '2026-10-20':[E('w-0','writing','2026-10-20',{note:'Draft the essay on sparse priors'})],
 '2026-10-27':[E('w-1','writing','2026-10-27',{note:'Sparse priors, second pass'})]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   await page.clock.install({time:new Date('2026-11-10T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
   const ready=()=>page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
   await page.evaluate(async ({t,days})=>{const app=stage2Test.app();app.set('taxonomy',t);for(const [day,rows] of Object.entries(days))app.set('log:'+day,rows);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();},{t:TAX,days:DAYS});
   if(name==='phone')await page.evaluate(()=>localStorage.setItem('pos:activity-notes-panel','1'));
   const dialog=page.getByRole('dialog',{name:'Activity notes editor'}),panel=dialog.getByRole('complementary',{name:'Notes'}),toggle=dialog.getByRole('button',{name:'Notes',exact:true}),search=panel.getByRole('searchbox',{name:'Search all notes'});
   const open=async()=>{await page.locator('#entryrow-gym-1 .pos-activity-notes').click();await dialog.waitFor();};
   const close=async()=>{await dialog.getByRole('button',{name:'Close activity editor'}).click();await dialog.waitFor({state:'detached'});};
   await open();
   assert.equal(await panel.isVisible(),false,'closed at first'+(name==='phone'?', even when it was left open':''));assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.equal(await dialog.locator('.an-body').getByText('Past notes for this activity').count(),0,'no past-notes fold in the writing space');
   await toggle.click();await panel.waitFor();
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');assert.ok(await search.evaluate(el=>el===document.activeElement),'the search has the focus');
   await panel.getByText('Past notes for this activity').waitFor();
   assert.ok(await panel.getByText('Squats felt heavy').isVisible(),'empty search: this activity\'s past notes');assert.ok(await panel.locator('b',{hasText:'form'}).isVisible(),'a long note keeps its formatting');
   console.log('PASS '+name+': Notes opens the panel; an empty search lists this activity\'s past notes');
   await search.fill('sparse priors');
   await panel.getByText('2 notes').waitFor();
   const summaries=await panel.locator('details.pr-passage summary small').allTextContents();
   assert.deepEqual(summaries.map(s=>s.split(' · ')[0]),['2026-10-27','2026-10-20'],'another activity\'s notes, most recent first: '+JSON.stringify(summaries));
   await panel.locator('details.pr-passage summary').nth(1).click();
   assert.ok(await panel.locator('details.pr-passage[open] .pr-source-text',{hasText:'Draft the essay on sparse priors'}).isVisible(),'a result opens in place');
   await search.fill('draft');await panel.getByText('1 note',{exact:true}).waitFor();
   assert.equal(await panel.getByText('Today\'s draft').count(),0,'the entry being written is not a result');
   await search.fill('deadlift form');await panel.getByText('1 note',{exact:true}).waitFor();await panel.locator('details.pr-passage summary').click();
   assert.ok(await panel.locator('details.pr-passage[open] b',{hasText:'form'}).isVisible(),'a long note found by search keeps its formatting');
   await search.fill('nothing like this');await panel.getByText('No note matches.').waitFor();
   console.log('PASS '+name+': words search every writing, newest first, without the entry being written');
   const editor=dialog.getByRole('textbox',{name:'Activity long notes'});
   const [e,p]=[await editor.boundingBox(),await panel.boundingBox()];
   if(name==='laptop'){
    assert.ok(e.x+e.width<=p.x+1,'the editor stays beside the panel: '+JSON.stringify({e,p}));
    await editor.click();await page.keyboard.press('End');await page.keyboard.type(' more');
    await page.waitForFunction(()=>/Today's draft more/.test(document.querySelector('.activity-note-editor .pr-editor').textContent));
    await search.click();await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
    assert.ok(await dialog.isVisible(),'Escape in the panel closes the panel, not the editor');
    await toggle.click();await panel.waitFor();await close();await open();
    assert.ok(await panel.isVisible(),'left open, it opens again with the editor');
    await toggle.click();await panel.waitFor({state:'hidden'});await close();await open();
    assert.equal(await panel.isVisible(),false,'left closed, it stays closed');
    console.log('PASS '+name+': the editor works beside the panel; Escape closes the panel; open or closed is remembered');
   }else{
    assert.ok(p.width>=360&&p.y<=e.y+1,'on a phone the panel is a sheet over the editor: '+JSON.stringify({e,p}));
    await toggle.click();await panel.waitFor({state:'hidden'});assert.ok(await editor.isVisible(),'Notes again goes back to the writing');
    console.log('PASS '+name+': the panel is a sheet over the editor, and Notes closes it');
   }
   await close();
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
