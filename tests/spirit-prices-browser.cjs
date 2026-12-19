// Spirit asks about the $ that still asks (v0.9.154), with made-up data and the clock on Monday 2026-12-14 15:00
// New York, day start 06:30. As for a planned entry's "Did it happen?", two hours after an entry ends, if its $
// still flashes (no price, no answer), that day's pill asks in one card: each line takes a price (Enter or Save)
// or No cost, and "None cost anything" answers the rest (saving any price typed). An entry still to confirm is
// asked whether it happened first. Earlier days are gathered on today: "N entries from earlier days have no price
// yet" opens one review in Spirit's window. Each answer leaves the one note with Undo; no amount is said in a
// note or written in the journal. Laptop and phone.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('lunch','Lunch','self',1),node('gym','Gym','self',1),node('taxi','Taxi','self',1))];
const T='2026-12-14',Y='2026-12-13',Z='2026-12-12',OLD='2026-12-10T15:00:00Z',NEW='2026-12-12T14:00:00Z';
const E=(date,id,a,t,m,x={})=>({id,date,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:NEW,...x});
const DAYS={
 [Z]:[E(Z,'z1','gym','09:00',60),                                                                   // two days ago: asks
      E(Z,'zl','lunch','12:00',60,{loggedAt:OLD,cost:15,expenses:[{id:'q',amount:15,categoryId:'food',note:''}],categoryId:'food'})], // Lunch's last price was Food
 [Y]:[E(Y,'y1','read','10:00',30),E(Y,'y2','taxi','12:00',30)],                                       // yesterday: two ask
 [T]:[E(T,'old','write','07:00',60,{loggedAt:OLD}),                                                   // logged before v0.9.145: quiet
      E(T,'p','write','08:00',30,{pending:true}),                                                     // still to confirm: the ⏳ card first
      E(T,'a','read','09:00',30),                                                                     // ended 9:30, asks since 11:30
      E(T,'paid','lunch','10:00',30,{cost:9,expenses:[{id:'x',amount:9,categoryId:'food',note:''}]}), // priced: quiet
      E(T,'seen','gym','10:30',30,{priceSeen:true}),                                                  // answered: quiet
      E(T,'b','lunch','11:30',60),                                                                    // ended 12:30, asks since 14:30
      E(T,'c','taxi','13:30',60)]};                                                                   // ends 14:30: asks only from 16:30
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile] of [['laptop',{width:1280,height:900},false],['phone',{width:390,height:844},true]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-12-14T15:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async([t,days])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('expense-tax',[{id:'food',label:'Food'},{id:'move',label:'Transport'}]);app.set('expense-default','move');
    app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS]);
   await page.locator('#entryrow-c').waitFor();
   const strip=page.locator('section.sp-day').first(),open=async()=>{await page.evaluate(()=>dispatchEvent(new Event('pos-spirit-change')));if(!(await strip.locator('.sp-day-body').count()))await strip.locator('.sp-day-toggle').click();await strip.locator('.sp-day-body').waitFor();};
   const card=strip.locator('.sp-day-prices'),line=label=>card.locator('li',{hasText:label});
   const entry=(d,id)=>page.evaluate(([d,id])=>stage2Test.repository.read('log:'+d).find(e=>e.id===id),[d,id]);
   const note=page.locator('#pos-split-note'),says=()=>note.locator('span').innerText(),undo=async()=>{await note.getByRole('button',{name:'Undo'}).click();await note.waitFor({state:'detached'});};
   const flat=xs=>xs.map(x=>x.replace(/\s+/g,' ')),lines=async()=>flat(await card.locator('.sp-day-price-what').allInnerTexts());

   // 1. Today: one card with the entries that ended two hours ago and still ask, in time order; the ⏳ entry has its
   //    own card; the summary counts them; earlier days are one notice with Review.
   await open();
   assert.deepEqual(await lines(),['9 AM – 9:30 AM · Reading','11:30 AM – 12:30 PM · Lunch'],name+': the two that ended over two hours ago');
   assert.equal(await strip.locator('.sp-day-confirm',{hasText:'Writing'}).count(),1,name+': the planned entry is asked whether it happened');
   assert.match(await strip.locator('.sp-day-summary').innerText(),/2 without a price/);
   assert.equal(await strip.locator('.sp-day-notice[data-kind=unpriced] b').innerText(),'3 entries from earlier days have no price yet.');
   assert.equal(await card.getByRole('button',{name:'✓ None cost anything'}).count(),1);
   assert.deepEqual(await page.evaluate(([y,z])=>[y,z,'2026-12-15'].map(d=>PersonalOSSpirit.dayInfo(d).prices.map(p=>p.id)),[Y,Z]),[['y1','y2'],['z1'],[]],name+': each past day\'s own pill asks too, never a day ahead');
   const box=await card.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=vp.width+0.5,name+': the card fits');
   if(mobile)assert.equal(await line('Reading').locator('input').evaluate(el=>getComputedStyle(el).fontSize),'16px','phone: no zoom on focus');
   console.log('PASS '+name+': today\'s card lists the entries whose $ still asks two hours after they ended, in time order; a planned one is asked whether it happened first; earlier days are one notice');

   // 2. No cost on one line: answered on the entry, said with Undo, the row stops flashing; Undo makes it ask again.
   await line('Reading').getByRole('button',{name:'No cost: Reading at 9 AM'}).click();
   assert.equal(await says(),'Reading, 9 AM – 9:30 AM: no cost.');
   assert.equal((await entry(T,'a')).priceSeen,true);
   assert.equal(await page.locator('#entryrow-a .pos-row-price').evaluate(b=>b.classList.contains('is-asking')),false,name+': the row\'s $ stops');
   await undo();assert.equal('priceSeen' in await entry(T,'a'),false,name+': Undo takes the answer back');
   await page.locator('#entryrow-a .pos-row-price.is-asking').waitFor();
   console.log('PASS '+name+': No cost answers the entry (the row\'s $ stops), says so with Undo, and Undo makes it ask again');

   // 3. A price: refused when it is not a number; the button turns to Save; Enter saves it in Lunch's last category.
   //    The note names the category, not the amount, and Undo removes the price.
   await open();
   await line('Lunch').locator('input').fill('abc');await line('Lunch').locator('input').press('Enter');
   assert.equal(await card.getByRole('alert').innerText(),'An amount is a number, like 12.50.');assert.equal((await entry(T,'b')).cost,null,'nothing saved');
   await line('Lunch').locator('input').fill('12.50');
   assert.equal(await line('Lunch').getByRole('button').innerText(),'Save');
   assert.equal(await card.getByRole('button',{name:/^✓/}).innerText(),'✓ Save, the rest cost nothing');
   await line('Lunch').locator('input').press('Enter');
   assert.equal(await says(),'Lunch, 11:30 AM – 12:30 PM: price saved to Food.');
   const b=await entry(T,'b');assert.deepEqual([b.cost,b.categoryId,b.expenses.length,b.expenses[0].amount,b.priceSeen],[12.5,'food',1,12.5,undefined]);
   assert.deepEqual(await lines(),['9 AM – 9:30 AM · Reading'],name+': one line left');
   assert.equal(await card.getByRole('button',{name:/^✓/}).count(),0,name+': one line needs no button for the rest');
   await undo();const b0=await entry(T,'b');assert.deepEqual([b0.cost,'expenses' in b0,'categoryId' in b0],[null,false,false],name+': Undo removes the price');
   console.log('PASS '+name+': a price is checked, saved by Enter in the activity\'s last category, said without the amount, and undone');

   // 4. None cost anything, with one price typed: that one is priced (the default category for Reading), the rest no cost.
   await open();await line('Reading').locator('input').fill('4');
   await card.getByRole('button',{name:'✓ Save, the rest cost nothing'}).click();
   assert.equal(await says(),'1 priced (Transport), 1 entry with no cost.');
   assert.deepEqual([(await entry(T,'a')).cost,(await entry(T,'a')).categoryId,(await entry(T,'b')).priceSeen],[4,'move',true]);
   assert.equal(await card.count(),0,name+': the card is gone');
   console.log('PASS '+name+': "None cost anything" saves what was typed and answers the rest as no cost, in one note');

   // 5. Confirming the planned entry brings it to the card; the next entry joins two hours after it ends.
   await strip.locator('.sp-day-confirm',{hasText:'Writing'}).getByRole('button',{name:/^Yes, Writing/}).click();
   await open();assert.deepEqual(await lines(),['8 AM – 8:30 AM · Writing'],name+': confirmed, then asked its price');
   await page.clock.setSystemTime(new Date('2026-12-14T16:31:00-05:00'));await open();
   assert.deepEqual(await lines(),['8 AM – 8:30 AM · Writing','1:30 PM – 2:30 PM · Taxi'],name+': Taxi two hours after it ended');
   console.log('PASS '+name+': an entry is asked its price once confirmed, and an entry joins two hours after it ends');

   // 6. Earlier days: Review opens Spirit's window on every day's asking entries, newest day first (today's too,
   //    as the ⏳ review does); a box left empty is no cost. A box that is not an amount stops the whole save.
   await strip.locator('.sp-day-notice[data-kind=unpriced]').getByRole('button',{name:'Review'}).click();
   const view=page.locator('.sp-prices');await view.waitFor();
   assert.deepEqual(await view.locator('h4').allInnerTexts(),['Monday, Dec 14','Sunday, Dec 13','Saturday, Dec 12']);
   assert.deepEqual(flat(await view.locator('.sp-price-line b').allInnerTexts()),['8 AM – 8:30 AM · Writing','1:30 PM – 2:30 PM · Taxi','10 AM – 10:30 AM · Reading','12 PM – 12:30 PM · Taxi','9 AM – 10 AM · Gym']);
   const yTaxi=page.getByLabel('Price of Taxi at 12 PM on '+Y);
   await yTaxi.fill('2,5x');await page.getByRole('button',{name:'Save 5 entries'}).click();
   assert.equal(await page.locator('.sp-shell [role=status]').last().innerText(),'An amount is a number, like 12.50.');
   assert.equal((await entry(Y,'y2')).cost,null,name+': nothing saved');
   await yTaxi.fill('23');await page.getByRole('button',{name:'Save 5 entries'}).click();
   await page.getByText('Nothing to price. Every entry that has ended has its answer.').waitFor();
   assert.deepEqual([(await entry(Y,'y2')).cost,(await entry(Y,'y2')).categoryId,(await entry(Y,'y1')).priceSeen,(await entry(Z,'z1')).priceSeen,(await entry(T,'c')).priceSeen],[23,'move',true,true,true]);
   const said=await page.evaluate(()=>PersonalOSSpirit.journalItems().filter(j=>/^Prices for/.test(j.text)).map(j=>j.text));
   assert.ok(said.includes('Prices for 2026-12-12 to 2026-12-14 (review): 1 priced, 4 with no cost'),name+': journaled');
   assert.ok(said.every(t=>/^Prices for [\d-]+( to [\d-]+)?( \(review\))?: \d+ priced, \d+ with no cost$/.test(t)),name+': counts only, no amount in the journal');
   console.log('PASS '+name+': every day\'s asking entries are one review (newest day first): a price for those typed, no cost for the rest, journaled without amounts');

   // 7. The journal's Undo for the review puts all five back to asking; a price set since is left alone.
   await page.evaluate(([d,id])=>{const rows=stage2Test.repository.read('log:'+d).map(e=>{if(e.id!==id)return e;const n={...e,cost:7,expenses:[{id:'n',amount:7,categoryId:'food',note:''}]};delete n.priceSeen;return n;});stage2Test.repository.commit({['log:'+d]:rows});},[Z,'z1']);
   const id=await page.evaluate(()=>Object.values(PersonalOSSpirit.memory.undos).filter(u=>u.prices?.length===5&&!u.undone).map(u=>u.id).at(-1));
   assert.equal(await page.evaluate(id=>PersonalOSSpirit.undoBatch(id),id),true);
   const [y1,y2,z1]=[await entry(Y,'y1'),await entry(Y,'y2'),await entry(Z,'z1')];
   assert.deepEqual(['priceSeen' in y1,y2.cost,'expenses' in y2,z1.cost],[false,null,false,7],name+': back to asking, except the one priced since');
   console.log('PASS '+name+': Undo of the review puts the answers back, leaving an entry priced since as it is');
   assert.deepEqual(errors,[]);await ctx.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
