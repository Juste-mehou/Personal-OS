// The long notes' editor as a window over the day (v0.9.159), with made-up data and the clock on Wednesday
// 2026-11-18 08:10 New York, day start 06:30. Laptop: it opens large; the header moves it, edges and corners
// resize it, on screen always; the day behind it works (add, drag, the seam), its own writing kept through all of
// it and through Ctrl+Z; another entry's ⤢ takes the window over where it is; closing forgets the place. An entry
// dropped on the window goes nowhere. Phone: a sheet from the bottom, its top edge sets the height, the day scrolls
// clear of it, and it steps down to its title while the keyboard is up for a field in the day.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('meet','Meetings','self',1),node('read','Reading','self',1),node('gym','Gym','self',1)),node('rel','Relationships','rel',0,node('mom','Mom','rel',1))];
const D='2026-11-18',E=(id,a,t,m,x={})=>({id,date:D,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:D+'T10:00:00Z',...x});
const DAY=[E('w','write','09:00',60),E('m','meet',null,60),E('r','read',null,60),E('p','mom',null,30)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async opts=>{const ctx=await browser.newContext({timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));page.on('dialog',d=>d.accept());
   await page.clock.install({time:new Date(D+'T08:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,day,d])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:'+d,day);app.set('log-index',[d]);await stage2Test.repository.flush();},[tax,DAY,D]);
   await page.locator('#entryrow-p').waitFor();return {ctx,page};};
  const parts=page=>{const dlg=page.getByRole('dialog',{name:'Activity notes editor'});return {dlg,editor:dlg.getByRole('textbox',{name:'Activity long notes'}),title:dlg.locator('.pr-title p').first(),
   rows:()=>page.evaluate(d=>stage2Test.repository.read('log:'+d),D),expand:id=>page.locator('#entryrow-'+id+' .pos-activity-notes'),
   box:()=>dlg.evaluate(d=>{const r=d.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})};};
  const near=(a,b,why)=>assert.ok(Math.abs(a-b)<=2,why+': '+a+' vs '+b);

  // LAPTOP
  let {ctx,page}=await open({viewport:{width:1700,height:900}}),t=parts(page);
  const pull=async(sel,dx,dy,at)=>{const b=await t.dlg.locator(sel).boundingBox(),x=b.x+(at?.x??b.width/2),y=b.y+(at?.y??b.height/2);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();};
  await t.expand('w').click();await t.dlg.waitFor();
  let b=await t.box();near(b.w,1000,'opens large');near(b.h,868,'nearly the whole height');near(b.x,350,'centred');
  assert.equal(await t.dlg.evaluate(d=>d.matches(':modal')),false,'not modal');
  assert.equal(await t.editor.evaluate(e=>document.activeElement===e),true,'the cursor is in the writing');
  await page.keyboard.type('First thought');
  await pull('.an-grip[data-edge=w]',560,0);b=await t.box();near(b.w,440,'narrower from its left edge');near(b.x+b.w,1350,'its right edge stays');
  await pull('.an-grip[data-edge=s]',0,-200);b=await t.box();near(b.h,668,'shorter from its bottom edge');
  await pull('.pr-title',190,60,{x:60,y:20});let c=await t.box();near(c.x,b.x+190,'moved right');near(c.y,b.y+60,'moved down');near(c.w,440,'same size');
  await pull('.an-grip[data-edge=se]',-60,-200);b=await t.box();near(b.w,380,'corner: width');near(b.h,c.h-200,'corner: height');
  assert.equal(await t.editor.evaluate(e=>document.activeElement===e),true,'moving and resizing leave the cursor in the writing');
  await page.keyboard.type(' and more');assert.equal(await t.editor.innerText(),'First thought and more');
  assert.equal(await t.dlg.evaluate(d=>d.hasAttribute('data-narrow')&&d.querySelector('.pr-toolbar').offsetHeight<60),true,'small: one line of tools');
  await pull('.an-grip[data-edge=e]',-900,0);near((await t.box()).w,340,'never smaller than the smallest');
  await pull('.pr-title',3000,3000,{x:60,y:20});c=await t.box();assert.ok(c.x<=1700-120&&c.y<=900-48,'its header stays within reach: '+JSON.stringify(c));
  await pull('.pr-title',-3000,-3000,{x:30,y:20});c=await t.box();near(c.y,0,'not above the screen');assert.ok(c.x+c.w>=119,'nor off its left');
  await page.evaluate(()=>{const w=Stage2NoteWindow.current;w.box=null;w.apply();});
  await pull('.an-grip[data-edge=w]',600,0);await pull('.pr-title',335,0,{x:60,y:20});b=await t.box();near(b.x,1285,'beside the day');
  console.log('PASS laptop: opens large, moved by its header, resized by edges and corners, always on screen, the cursor stays in the writing');

  // The day behind works: an entry is added, one dragged, a seam moved with its keys; the writing is saved by itself.
  const form=page.locator('[data-pos-entry-form=new]');
  await page.getByRole('button',{name:'+ Add entry'}).click();await form.getByRole('combobox',{name:'Search activities'}).fill('gym');await page.keyboard.press('Enter');await form.waitFor({state:'detached'});
  let rows=await t.rows();assert.deepEqual(rows.map(r=>r.activityId),['write','meet','read','mom','gym'],'added with the editor open');
  assert.equal(rows[0].longNote.text,'First thought and more','leaving the writing saved it');
  assert.ok(await t.dlg.isVisible());
  const at=async(id,f)=>{const r=await page.locator('#entryrow-'+id).boundingBox();return [r.x+r.width/2,r.y+r.height*f];};
  // The row is dragged from its name side; the pointer goes over the middle of the rows, clear of the window.
  const dragTo=async(id,x,y)=>{const n=await page.locator('#entryrow-'+id+' .pos-row-name').boundingBox();await page.mouse.move(n.x+8,n.y+n.height/2);await page.mouse.down();await page.mouse.move(n.x+20,n.y+n.height/2+10,{steps:3});await page.mouse.move(x,y,{steps:6});};
  await dragTo('r',...(await at('m',.2)));await page.mouse.up();
  await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).map(r=>r.id).slice(0,3).join()==='w,r,m',D);
  await page.locator('[data-pos-seam=r]').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await page.waitForFunction(d=>stage2Test.repository.read('log:'+d)[0].durationMin===65,D);
  assert.equal((await t.rows())[0].longNote.text,'First thought and more','resizing the entry keeps its notes');
  assert.ok(await t.dlg.isVisible());
  console.log('PASS laptop: with the editor open an entry is added, dragged and resized, and the notes stay');

  // An entry let go over the window goes nowhere: not into the writing, not into the day.
  const before=JSON.stringify((await t.rows()).map(r=>r.id)),e=await t.editor.boundingBox();
  await dragTo('m',e.x+60,e.y+20);assert.equal(await page.locator('#pos-gap-line').count(),0,'no line under the window');await page.mouse.up();
  assert.equal(JSON.stringify((await t.rows()).map(r=>r.id)),before);assert.equal(await t.editor.innerText(),'First thought and more');
  // Notes written after a change of the day survive its Ctrl+Z.
  await page.locator('#entryrow-r').getByRole('button',{name:'🗑'}).click();await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).length===4,D);
  await t.editor.click();await page.keyboard.press('ControlOrMeta+End');await page.keyboard.type('. Later');
  await page.locator('.pos-brand').click();await page.waitForFunction(d=>/Later/.test(stage2Test.repository.read('log:'+d)[0].longNote.text),D);
  await page.evaluate(()=>document.activeElement?.blur());await page.keyboard.press('Control+z');
  await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).length===5,D);
  assert.equal((await t.rows())[0].longNote.text,'First thought and more. Later','Ctrl+Z puts the entry back and leaves the notes written since');
  await page.keyboard.press('Control+y');await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).length===4,D);assert.match((await t.rows())[0].longNote.text,/Later$/,'redo too');
  await page.keyboard.press('Control+z');await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).length===5,D);
  console.log('PASS laptop: an entry dropped on the window goes nowhere; Ctrl+Z and Ctrl+Y in the day never take notes away');

  // Another entry's ⤢ takes the window over, where it is; unsaved words of the first are saved.
  b=await t.box();await t.editor.click();await page.keyboard.press('ControlOrMeta+End');await page.keyboard.type('!');
  await t.expand('m').click();await page.waitForFunction(()=>/Meetings/.test(document.querySelector('.activity-note-editor .pr-title p').textContent));
  assert.equal(await t.dlg.count(),1,'one window');assert.deepEqual(await t.box(),b,'same place and size');
  assert.equal((await t.rows())[0].longNote.text,'First thought and more. Later!');await page.keyboard.type('Agenda');
  // Its heading follows the entry: another activity, a person's.
  await page.evaluate(d=>{stage2Test.app().set('log:'+d,stage2Test.repository.read('log:'+d).map(r=>r.id==='m'?{...r,activityId:'mom',startTime:'11:00'}:r));},D);
  await page.waitForFunction(()=>/Mom · 2026-11-18 · 11:00/.test(document.querySelector('.activity-note-editor .pr-title p').textContent));
  assert.ok(await t.dlg.getByText('Kept with this entry and in Mom’s dated notes.').isVisible());assert.equal(await t.editor.innerText(),'Agenda','the writing is untouched');
  // Removed in the day while written in: said, kept, and saved once it is back.
  const all=await t.rows();await page.evaluate(d=>stage2Test.app().set('log:'+d,stage2Test.repository.read('log:'+d).filter(r=>r.id!=='m')),D);
  await t.dlg.getByText('This activity was deleted.',{exact:false}).waitFor();assert.equal(await t.editor.innerText(),'Agenda');
  await page.evaluate(([d,rows])=>stage2Test.app().set('log:'+d,rows),[D,all]);
  await page.waitForFunction(()=>!document.querySelector('.activity-note-editor .pr-notice').textContent);await page.clock.runFor(4000);
  await page.waitForFunction(d=>stage2Test.repository.read('log:'+d).find(r=>r.id==='m').longNote?.text==='Agenda',D);
  // ← and → move the day while the day has the focus; Escape in the window closes it; the next opens large.
  await page.evaluate(()=>document.activeElement?.blur());await page.keyboard.press('ArrowRight');await page.locator('[data-pos-day="2026-11-19"]').first().waitFor();assert.ok(await t.dlg.isVisible());await page.keyboard.press('ArrowLeft');await page.locator('#entryrow-w').waitFor();
  await t.editor.click();await page.keyboard.press('Escape');await t.dlg.waitFor({state:'detached'});
  await t.expand('w').click();await t.dlg.waitFor();near((await t.box()).w,1000,'large again');await page.keyboard.press('Escape');await t.dlg.waitFor({state:'detached'});
  if(process.env.SHOTS){await t.expand('w').click();await t.dlg.waitFor();await pull('.an-grip[data-edge=s]',0,-250);await pull('.an-grip[data-edge=w]',560,0);await pull('.pr-title',335,40,{x:60,y:20});await page.screenshot({path:process.env.SHOTS+'/laptop.png'});}
  await ctx.close();
  console.log('PASS laptop: another ⤢ takes the window over, the heading follows the entry, a removed entry\'s writing is kept; Escape closes; it opens large again');

  // PHONE
  ({ctx,page}=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true}));t=parts(page);
  const cdp=await ctx.newCDPSession(page),touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
  const slide=async(sel,dy)=>{const r=await t.dlg.locator(sel).boundingBox(),x=r.x+60,y=r.y+r.height/2;await touch('touchStart',x,y);for(let i=1;i<=5;i++)await touch('touchMove',x,y+dy*i/5);await touch('touchEnd');};
  await t.expand('p').tap();await t.dlg.waitFor();b=await t.box();
  near(b.h,506,'60% of the screen');near(b.y+b.h,844,'from the bottom');near(b.w,390,'the full width');
  const row=await page.locator('#entryrow-p').boundingBox();assert.ok(row.y+row.height<=b.y+1,'the entry written about is above the sheet: '+JSON.stringify([row,b]));
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/phone.png'});
  await slide('.an-grab',150);near((await t.box()).h,356,'its top edge lowers it');await slide('.pr-title',-100);near((await t.box()).h,456,'its header raises it');
  await slide('.an-grab',800);near((await t.box()).h,150,'never lower than its title and a line');await slide('.an-grab',-206);
  await t.editor.tap();await page.keyboard.type('Called her');
  // The day above it: the last thing in the day can be scrolled clear, and an entry added.
  const add=page.getByRole('button',{name:'+ Add entry'});await page.locator('#pos-panel-daily').evaluate(p=>p.scrollTo(0,p.scrollHeight));
  const ab=await add.boundingBox();b=await t.box();assert.ok(ab.y+ab.height<=b.y,'+ Add entry clears the sheet: '+JSON.stringify([ab,b]));
  await add.tap();const f=page.locator('[data-pos-entry-form=new]');await f.waitFor();
  // The keyboard (336 px): up for the day's field, the sheet steps down to its title; up for the writing, it stands on it.
  const keyboard=px=>page.evaluate(px=>{const v=window.visualViewport;Object.defineProperty(v,'height',{configurable:true,get:()=>innerHeight-px});v.dispatchEvent(new Event('resize'));},px);
  await f.getByRole('combobox',{name:'Search activities'}).focus();await keyboard(336);b=await t.box();near(b.y,508-52,'only its title, on the keyboard, while the day is typed in');
  await f.getByRole('combobox',{name:'Search activities'}).fill('gym');await page.keyboard.press('Enter');await f.waitFor({state:'detached'});
  await t.editor.evaluate(e=>e.focus());await page.waitForFunction(()=>Math.abs(document.querySelector('.an-window').getBoundingClientRect().bottom-508)<=2);
  b=await t.box();near(b.h,356,'the same height, on the keyboard');await keyboard(0);b=await t.box();near(b.y+b.h,844,'back at the bottom');
  rows=await t.rows();assert.equal(rows.at(-1).activityId,'gym');assert.equal(rows.find(r=>r.id==='p').longNote.text,'Called her');assert.equal(rows.find(r=>r.id==='p').relationshipNote,'Called her');
  await t.dlg.getByRole('button',{name:'Close activity editor'}).tap();await t.dlg.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>'posNoteSheet' in document.documentElement.dataset),false,'the day has its own bottom again');
  await ctx.close();
  console.log('PASS phone: a sheet from the bottom, its height by its top edge or header; the day usable above it; it makes way for the keyboard');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
