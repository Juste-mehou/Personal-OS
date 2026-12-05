// The note and the price, on the row (v0.9.125), with made-up data and the clock on Wednesday 2026-11-18 10:10 New
// York, day start 06:30.
// Note: a click on a row (not its stub, name or buttons) writes its note in place; Enter or a click elsewhere saves
// through the day's onEdit, Escape leaves it, a click on the same row that ends the writing does not start it again.
// A locked entry's note is written without unlocking (its "✎ note" is gone); its stub still asks for "unlock". The
// name opens the activity popover, whose "All fields…" opens the editor (v0.9.126). The long notes open from the ⤢.
// Price: a "$" among the buttons, faint without a price and solid with one, never an amount (not in its label, its
// tooltip or anywhere on the row). Its popover takes an amount, a budget category (the activity's last one, else
// the default) and an item note, "+ item" for several with their total; Enter or a click elsewhere saves, Escape
// does not; the note that follows names the category, not the amount, and Undo restores; clearing removes it; a
// locked entry's price is set without unlocking. On a phone the buttons and the popover fit.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('lunch','Lunch','self',1),node('gym','Gym','self',1))];
const cats=[{id:'food',label:'Food',children:[{id:'rest',label:'Restaurants'},{id:'groc',label:'Groceries'}]},{id:'health',label:'Health'},{id:'fun',label:'Fun'}];
const E=(id,date,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:date+'T10:00:00Z',...x});
const DAYS={
 '2026-11-16':[E('l0','2026-11-16','lunch','12:00',45,{cost:9,expenses:[{id:'old',amount:9,categoryId:'rest',note:''}]})],
 '2026-11-18':[E('w','2026-11-18','write','09:00',60,{note:'Chapter 3 draft'}),E('r','2026-11-18','read',null,30),E('l','2026-11-18','lunch','12:00',45),E('k','2026-11-18','gym','18:00',60,{locked:true})]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(opts={})=>{const ctx=await browser.newContext({viewport:{width:1200,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-18T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,days,cats])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('expense-tax',cats);app.set('expense-default','fun');app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS,cats]);
   await page.locator('#entryrow-k').waitFor();return {ctx,page};};
  const entry=(page,id)=>page.evaluate(id=>stage2Test.repository.read('log:2026-11-18').find(e=>e.id===id),id);
  const blank=async(page,id)=>{const b=await page.locator('#entryrow-'+id+' .pos-row-note').boundingBox();await page.mouse.click(b.x+b.width-8,b.y+b.height/2);};
  const field=page=>page.locator('.pos-row-note textarea');

  // 1. The note: a click on the row writes it in place; Enter saves.
  let {ctx,page}=await open();
  assert.equal(await page.locator('#entryrow-r .pos-row-note').textContent(),'⤢','no note: only the long notes\' ⤢');
  await blank(page,'r');await field(page).waitFor();
  assert.equal(await field(page).getAttribute('aria-label'),'Note on Reading');assert.equal(await field(page).evaluate(f=>f===document.activeElement),true,'the keyboard is in it');
  assert.equal(await page.locator('[data-pos-entry-form]').count(),0,'the editor does not open');
  await page.keyboard.type('Dune, chapter 4');await page.keyboard.press('Enter');await field(page).waitFor({state:'detached'});
  assert.equal((await entry(page,'r')).note,'Dune, chapter 4');assert.equal(await page.locator('#entryrow-r .pos-row-note-text').textContent(),'Dune, chapter 4');
  // Escape leaves it; a click elsewhere saves; a click on the same row ends the writing without starting it again.
  await blank(page,'w');await field(page).waitFor();assert.equal(await field(page).inputValue(),'Chapter 3 draft','starts from the note');
  await page.keyboard.type(' (cut)');await page.keyboard.press('Escape');await field(page).waitFor({state:'detached'});assert.equal((await entry(page,'w')).note,'Chapter 3 draft','Escape leaves it');
  await blank(page,'w');await field(page).waitFor();await page.keyboard.press('End');await page.keyboard.type(', revised');await page.mouse.click(5,5);await field(page).waitFor({state:'detached'});
  assert.equal((await entry(page,'w')).note,'Chapter 3 draft, revised','a click elsewhere saves');
  await blank(page,'w');await field(page).waitFor();await page.keyboard.type('!');await blank(page,'w');await page.waitForTimeout(300);
  assert.equal(await field(page).count(),0,'a click on the same row ends it');assert.equal((await entry(page,'w')).note,'Chapter 3 draft, revised!');
  console.log('PASS a click on the row writes its note in place: Enter or a click elsewhere saves, Escape leaves it, a click on the same row ends it');

  // 2. Locked: the note without unlocking, no ✎ note; its stub still asks for "unlock"; the name opens the editor.
  assert.equal(await page.locator('#entryrow-k').getByText('✎ note').count(),0,'no ✎ note');
  await blank(page,'k');await field(page).waitFor();await page.keyboard.type('Legs');await page.keyboard.press('Enter');await field(page).waitFor({state:'detached'});
  let k=await entry(page,'k');assert.deepEqual([k.note,k.locked,k.startTime],['Legs',true,'18:00'],'written, still locked');
  await page.locator('#entryrow-k .pos-stub-end').click();await page.getByText(/This entry is locked\. Type “unlock”/).waitFor();assert.equal(await field(page).count(),0);
  await page.locator('#entryrow-w [data-pos-name]').click();await page.locator('[data-pos-row-pop=activity]').getByRole('button',{name:'All fields…'}).click();await page.locator('[data-pos-entry-form=w]').waitFor();
  await page.locator('[data-pos-entry-form=w]').getByRole('button',{name:'Close'}).click();await page.locator('[data-pos-entry-form=w]').waitFor({state:'detached'});
  console.log('PASS a locked entry\'s note is written without unlocking (no ✎ note); its times still ask for "unlock"; the name\'s All fields… opens the editor');

  // 3. Long notes from the ⤢.
  const longBtn=page.locator('#entryrow-r .pos-activity-notes');assert.match(await longBtn.getAttribute('aria-label'),/^Open editor for long notes on Reading$/);
  await longBtn.click();await page.getByRole('dialog',{name:'Activity notes editor'}).waitFor();await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'Activity notes editor'}).waitFor({state:'detached'}).catch(async()=>{await page.getByRole('button',{name:/^Close/}).first().click();});
  console.log('PASS the long notes open from the ⤢ at the end of the note line');

  // 4. The price: faint $, never an amount; the activity's last category; Enter saves; the note names the category.
  const price=id=>page.locator('#entryrow-'+id+' .pos-row-price'),pop=page.locator('[data-pos-row-pop=price]');
  assert.deepEqual([await price('l').getAttribute('aria-pressed'),await price('l').textContent(),await price('l').getAttribute('aria-label'),await price('l').getAttribute('title')],['false','$','Add a price to Lunch','Add a price']);
  await price('l').click();await pop.waitFor();
  assert.equal(await pop.getByRole('textbox',{name:'Amount'}).evaluate(f=>f===document.activeElement),true,'the amount has the keyboard');
  assert.equal(await pop.getByRole('combobox',{name:'Category'}).inputValue(),'rest','Lunch\'s last category (Nov 16)');
  await page.keyboard.type('14.5');await pop.getByRole('textbox',{name:'Item note'}).fill('with Ana');await pop.getByRole('textbox',{name:'Item note'}).press('Enter');await pop.waitFor({state:'detached'});
  let l=await entry(page,'l');assert.deepEqual([l.cost,l.categoryId,l.expenses.map(x=>[x.amount,x.categoryId,x.note])],[14.5,'rest',[[14.5,'rest','with Ana']]]);
  const note=page.locator('#pos-split-note');assert.match(await note.textContent(),/^Price saved to Food › Restaurants\./);assert.doesNotMatch(await note.textContent(),/\d/,'no amount in the note');
  assert.deepEqual([await price('l').getAttribute('aria-pressed'),await price('l').getAttribute('aria-label'),await price('l').getAttribute('title')],['true','Price of Lunch (set)','Price set: open it']);
  assert.doesNotMatch(await page.locator('#entryrow-l').textContent(),/14|\$\s*\d/,'no amount anywhere on the row');
  console.log('PASS the $ adds a price: amount, the activity\'s last category, item note; Enter saves; the note and the row never show the amount');

  // 5. Several items, their total, Undo; Escape does not save; an amount that is not a number cannot be saved.
  await price('l').click();await pop.waitFor();assert.equal(await pop.getByRole('textbox',{name:'Amount'}).inputValue(),'14.50');
  await pop.getByRole('button',{name:'+ item'}).click();await pop.getByRole('textbox',{name:'Amount 2'}).fill('3');await pop.getByRole('combobox',{name:'Category 2'}).selectOption('health');
  assert.equal(await pop.locator('.pos-price-total').textContent(),'Total $17.50');
  await pop.getByRole('button',{name:'Save'}).click();await pop.waitFor({state:'detached'});
  l=await entry(page,'l');assert.deepEqual([l.cost,l.categoryId,l.expenses.map(x=>[x.amount,x.categoryId])],[17.5,null,[[14.5,'rest'],[3,'health']]]);
  assert.match(await note.textContent(),/^2 expenses saved to Food › Restaurants, Health\./);
  await note.getByRole('button',{name:'Undo'}).click();l=await entry(page,'l');assert.deepEqual(l.expenses.map(x=>x.amount),[14.5],'Undo puts the one item back');
  await price('l').click();await pop.waitFor();await pop.getByRole('textbox',{name:'Amount'}).fill('20');await page.keyboard.press('Escape');await pop.waitFor({state:'detached'});
  assert.equal((await entry(page,'l')).cost,14.5,'Escape does not save');
  await price('l').click();await pop.waitFor();await pop.getByRole('textbox',{name:'Amount'}).fill('abc');
  assert.equal(await pop.getByRole('button',{name:'Save'}).isDisabled(),true);await pop.getByRole('alert').waitFor();
  await page.mouse.click(5,5);await pop.waitFor({state:'detached'});assert.equal((await entry(page,'l')).cost,14.5,'not a number: nothing saved');
  console.log('PASS several items with their total; Undo restores; Escape, or a click away from an amount that is not a number, saves nothing');

  // 6. A click elsewhere saves; clearing removes the price; a new price elsewhere takes the default category; locked: no unlock.
  await price('l').click();await pop.waitFor();await pop.getByRole('textbox',{name:'Amount'}).fill('16');await page.mouse.click(5,5);await pop.waitFor({state:'detached'});
  assert.equal((await entry(page,'l')).cost,16,'a click elsewhere saves');
  await price('l').click();await pop.waitFor();await pop.getByRole('textbox',{name:'Amount'}).fill('');await page.keyboard.press('Enter');await pop.waitFor({state:'detached'});
  l=await entry(page,'l');assert.deepEqual([l.cost,l.expenses,await price('l').getAttribute('aria-pressed')],[null,undefined,'false'],'cleared: no price');
  assert.match(await note.textContent(),/^Price removed from Lunch\./);
  await price('k').click();await pop.waitFor();assert.equal(await pop.getByRole('combobox',{name:'Category'}).inputValue(),'fun','no history: the default category');
  await page.keyboard.type('25');await page.keyboard.press('Enter');await pop.waitFor({state:'detached'});
  k=await entry(page,'k');assert.deepEqual([k.cost,k.locked],[25,true],'a locked entry\'s price, without unlocking');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS a click elsewhere saves; clearing removes the price; with no history the default category; a locked entry without unlocking');
  await ctx.close();

  // 7. A phone: the buttons fit, the popover fits the screen, the note field is 16 px (no zoom).
  ({ctx,page}=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true}));
  for(const id of ['w','k']){assert.ok(await page.locator('#entryrow-'+id).evaluate(r=>{const c=r.getBoundingClientRect();return [...r.querySelectorAll('button')].every(b=>{const x=b.getBoundingClientRect();return x.right<=c.right+1&&x.left>=c.left-1;})&&r.scrollWidth<=r.clientWidth+1;}),'buttons inside the card: '+id);}
  await page.locator('#entryrow-l .pos-row-price').tap();const pp=page.locator('[data-pos-row-pop=price]');await pp.waitFor();
  const b=await pp.boundingBox();assert.ok(b.x>=0&&b.x+b.width<=390,'the popover fits the screen: '+JSON.stringify(b));
  await page.keyboard.press('Escape');await pp.waitFor({state:'detached'});
  await blank(page,'r');await field(page).waitFor();assert.equal(await field(page).evaluate(f=>getComputedStyle(f).fontSize),'16px');
  console.log('PASS on a phone the buttons and the price popover fit; the note field is large enough not to zoom');
  await ctx.close();
  assert.deepEqual(errors,[]);console.log('page errors: []');
 }catch(e){console.log('page errors:',JSON.stringify(errors));console.error(e);process.exitCode=1;}finally{await browser.close();}
})();
