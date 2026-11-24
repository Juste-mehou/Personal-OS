// Inserting an entry between two others (v0.9.86), with the clock fixed on Wednesday 2026-11-18 10:00
// New York: Dumb scrolling 5:30–7 PM, then Sleep pinned at 8:30 PM. The form opened with "+" between
// them used to suggest 8:30 PM (the start of the entry below); it now suggests 7 PM, where the entry
// above ends. Before the first entry it suggests the start of the day (v0.9.89), not that entry's own
// start: on a day that begins with a pinned Sleep at 8:30 PM, + above it suggests 6:30 AM.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('scroll','Dumb scrolling','self',1),node('sleep','Sleep Night','self',1),node('read','Reading','self',1))];
const E=(id,a,t,m,x={})=>({id,date:'2026-11-18',activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:'2026-11-18T10:00:00Z',...x});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-18T10:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async([t,day])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});app.set('log:2026-11-18',day);app.set('log-index',['2026-11-18']);await stage2Test.repository.flush();},
   [tax,[E('s','scroll','17:30',90),E('n','sleep','20:30',420,{locked:true})]]);
  const start=async row=>{await page.locator('#entryrow-'+row).evaluate(x=>x.scrollIntoView({block:'center'}));
   await page.locator('#entryrow-'+row).locator('xpath=..').getByTitle('Insert entry here').click();
   const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();await form.getByRole('combobox',{name:'Search activities'}).fill('read');await page.keyboard.press('Enter');
   const v=await form.locator('input[type=time]').first().inputValue();await form.getByRole('button',{name:'Close'}).first().click();await form.waitFor({state:'detached'});return v;};
  assert.equal(await start('n'),'19:00','between the two: where the entry above ends');
  assert.equal(await start('s'),'06:30','before the first: the start of the day (v0.9.89; it was that entry\'s own start)');
  // v0.9.93: the form remembers what was written per day, and its remembered start used to come back at any
  // other insert position (the start from above Sleep showed up above the first entry, and the other way).
  const plus=async row=>{await page.locator('#entryrow-'+row).evaluate(x=>x.scrollIntoView({block:'center'}));await page.locator('#entryrow-'+row).locator('xpath=..').getByTitle('Insert entry here').click();};
  const form=page.locator('[data-pos-entry-form=new]');
  await plus('n');await form.waitFor();await form.getByRole('combobox',{name:'Search activities'}).fill('read');await page.keyboard.press('Enter');
  assert.equal(await form.locator('input[type=time]').first().inputValue(),'19:00');
  await plus('s');await form.getByText('Reading').first().waitFor();
  assert.equal(await form.locator('input[type=time]').first().inputValue(),'06:30','another position: its own start, not the one remembered from above Sleep');
  await plus('n');await form.getByText('Reading').first().waitFor();
  assert.equal(await form.locator('input[type=time]').first().inputValue(),'19:00','and back above Sleep: where the entry above ends');
  await form.getByRole('button',{name:'Close'}).first().click();await page.getByRole('alertdialog').getByRole('button',{name:'Discard'}).click();await form.waitFor({state:'detached'});
  console.log('PASS moving the + to another position gives that position\'s start, never one remembered from elsewhere');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS a new entry inserted between two others starts where the one above ends; above the first entry, at the start of the day');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
