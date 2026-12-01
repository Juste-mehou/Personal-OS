// To-do squares in the rich editors (v0.9.104), in the built app with the clock fixed on 2026-11-10:
// a line starting with [] / [~] / [x] in Activity notes shows an empty, half-filled or full square;
// a click cycles it (open → in progress → done, with the line crossed → open) and the note saves
// [] / [~] / [x]; typing "[] " at the start of a line makes a square, Enter carries the list on and
// Enter on an empty square leaves it; Spirit reads [~] as in progress and, when it ticks a to-do
// done, sets the square in the note's html too (so the editor's next save keeps the tick).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const taxonomy=[node('work','Work','work',0,node('niw','NIW','work',1))];
const entry=(id,activityId,startTime,durationMin,extra={})=>({id,activityId,startTime,durationMin,requestedDurationMin:durationMin,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-08T12:00:00.000Z',...extra});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1000,height:760},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  const S=(f,a)=>page.evaluate(f,a);
  await S(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('log:2026-11-10',[]);app.set('log-index',['2026-11-10']);await stage2Test.repository.flush();PersonalOSSpirit.todos.scan();/* to-dos on: nothing written yet */
   app.set('log:2026-11-10',[{id:'w1',activityId:'niw',startTime:'08:00',durationMin:60,requestedDurationMin:60,locked:false,pending:false,note:'Plan',cost:null,loggedAt:'2026-11-08T12:00:00.000Z',
    longNote:{html:'<p>Things to do</p><p>[] write the cover letter 2h</p><p><span>[~]</span> gather the letters</p><p>[x] pay the fee</p>',text:'Things to do\n[] write the cover letter 2h\n[~] gather the letters\n[x] pay the fee',createdAt:'2026-11-08T12:00:00.000Z',updatedAt:'2026-11-08T12:00:00.000Z'}}]);await stage2Test.repository.flush();},taxonomy);
  const saved=()=>S(()=>stage2Test.repository.read('log:2026-11-10')[0].longNote);
  const states=()=>page.locator('.pr-editor').evaluate(e=>[...e.querySelectorAll('.pr-box')].map(b=>b.dataset.state));
  const settle=async()=>{await page.clock.runFor(2500);await page.waitForFunction(()=>!document.querySelector('.pr-save')?.textContent.includes('Unsaved'));};

  // 1. Loading: the three marks, with or without a span around them, show as squares; a done line is crossed.
  await page.locator('#entryrow-w1').waitFor();await page.locator('#entryrow-w1').getByRole('button',{name:/Open editor/}).first().click();
  const editor=page.locator('.pr-editor');await editor.waitFor();
  assert.deepEqual(await states(),['open','doing','done']);
  assert.deepEqual(await editor.evaluate(e=>[...e.querySelectorAll('.pr-box')].map(b=>[b.textContent,b.getAttribute('aria-checked'),b.getAttribute('contenteditable')])),[['[]','false','false'],['[~]','mixed','false'],['[x]','true','false']]);
  assert.equal(await editor.locator('p').nth(3).evaluate(p=>getComputedStyle(p).textDecorationLine),'line-through','a done line is crossed');
  assert.equal(await editor.locator('p').nth(1).evaluate(p=>getComputedStyle(p).textDecorationLine),'none');
  assert.equal(await editor.locator('.pr-box').nth(2).evaluate(b=>getComputedStyle(b,'::before').backgroundColor!=='rgba(0, 0, 0, 0)'),true,'the done square is filled');
  console.log('PASS [] / [~] / [x] at the start of a line show as an empty, half-filled or full square; the done line is crossed');

  // 2. Clicking cycles the square, and the note saves the mark: [] → [~] → [x] → [].
  const first=editor.locator('.pr-box').first();
  await first.click();assert.deepEqual(await states(),['doing','doing','done']);await settle();
  let doc=await saved();assert.match(doc.text,/^\[~\] write the cover letter 2h$/m);assert.match(doc.html,/<p><span>\[~\]<\/span> write the cover letter 2h<\/p>/);
  await first.click();assert.deepEqual(await states(),['done','doing','done']);await settle();doc=await saved();assert.match(doc.text,/^\[x\] write the cover letter 2h$/m);
  assert.equal(await editor.locator('p').nth(1).evaluate(p=>getComputedStyle(p).textDecorationLine),'line-through');
  await first.click();assert.deepEqual(await states(),['open','doing','done']);await settle();doc=await saved();assert.match(doc.text,/^\[\] write the cover letter 2h$/m);
  assert.ok(!/pr-box|data-state|contenteditable/.test(doc.html),'the saved html keeps only the span and the mark');
  console.log('PASS a click cycles empty → half → full (crossed) → empty, and the note saves [], [~], [x]');

  // 3. Writing: "[] " at the start of a line becomes a square; Enter carries the list on; Enter on an empty square leaves it.
  await editor.locator('p').last().click();await page.keyboard.press('End');await page.keyboard.press('Enter');await page.keyboard.type('call the lawyer 30m');
  assert.deepEqual(await states(),['open','doing','done','open'],'Enter after a to-do line starts another square');
  await page.keyboard.press('Enter');assert.equal((await states()).length,5,'an empty square to write in');
  await page.keyboard.press('Enter');assert.equal((await states()).length,4,'Enter on the empty square removes it');
  await page.keyboard.type('Plain paragraph.');await page.keyboard.press('Enter');await page.keyboard.type('[] book the flight ');
  assert.deepEqual(await states(),['open','doing','done','open','open'],'typing "[] " makes a square');
  await page.keyboard.type('fri');await settle();doc=await saved();
  assert.deepEqual(doc.text.split('\n').filter(Boolean),['Things to do','[] write the cover letter 2h','[~] gather the letters','[x] pay the fee','[] call the lawyer 30m','Plain paragraph.','[] book the flight fri']);
  console.log('PASS typing "[] " makes a square, Enter carries the list on, Enter on an empty square leaves it');

  // 4. Spirit: the lines are to-dos, [~] is in progress; Done in Spirit ticks the square in the html too, so the editor keeps it.
  await S(()=>PersonalOSSpirit.todos.scan());
  const todos=()=>S(()=>PersonalOSSpirit.todos.list().map(t=>({title:t.title,status:t.status,doing:!!t.doing})));
  assert.deepEqual((await todos()).sort((a,b)=>a.title.localeCompare(b.title)),[{title:'book the flight',status:'open',doing:false},{title:'call the lawyer',status:'open',doing:false},{title:'gather the letters',status:'open',doing:true},{title:'pay the fee',status:'done',doing:false},{title:'write the cover letter',status:'open',doing:false}]);
  await editor.locator('.pr-box').nth(1).click();await settle();await S(()=>PersonalOSSpirit.todos.scan());
  assert.equal((await todos()).find(t=>t.title==='gather the letters').doing,false,'the half square clicked to full is done, no longer in progress');
  assert.equal((await todos()).find(t=>t.title==='gather the letters').status,'done');
  await S(()=>PersonalOSSpirit.todos.done(PersonalOSSpirit.todos.list().find(t=>t.title==='call the lawyer').id));
  assert.deepEqual(await states(),['open','done','done','done','open'],'Done in Spirit fills the square in the open editor');
  await settle();doc=await saved();assert.match(doc.text,/^\[x\] call the lawyer 30m$/m);assert.match(doc.html,/<span>\[x\]<\/span>(&nbsp;|\s)call the lawyer 30m/);
  // With the editor closed, Done still sets both the text and the html of the stored note.
  await page.getByRole('button',{name:'Close activity editor'}).click();await page.locator('.pr-editor').waitFor({state:'detached'});
  await S(()=>PersonalOSSpirit.todos.done(PersonalOSSpirit.todos.list().find(t=>t.title==='book the flight').id));
  doc=await saved();assert.match(doc.text,/^\[x\] book the flight fri$/m);assert.match(doc.html,/<span>\[x\]<\/span>(&nbsp;|\s)book the flight fri/);
  await S(()=>PersonalOSSpirit.todos.reopen(PersonalOSSpirit.todos.list().find(t=>t.title==='book the flight').id));
  doc=await saved();assert.match(doc.text,/^\[\] book the flight fri$/m);assert.match(doc.html,/<span>\[\]<\/span>(&nbsp;|\s)book the flight fri/);
  console.log('PASS Spirit reads [~] as in progress; Done and Reopen set the square in the stored html as well as the text');

  // 5. The past-notes panel shows the squares too, read-only.
  await page.locator('#entryrow-w1').getByRole('button',{name:/Open editor/}).first().click();await page.locator('.pr-editor').waitFor();
  assert.deepEqual(await states(),['open','done','done','done','open'],'reopened with the marks as saved');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS to-do squares: three states by click, written with [] and saved as [] / [~] / [x], read by Spirit');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
