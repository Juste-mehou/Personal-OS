// Since you last looked (v0.9.103), in the built app with the clock fixed on Tuesday 2026-11-10 09:00
// New York: after 4 hours away, today's pill sums up what Spirit's journal recorded meanwhile, from
// every device (newest lines, a count of the rest); nothing shows for less time away or when the
// journal has nothing new; "Got it" closes it and starts a new period; the hours are a setting, and
// 0 turns it off.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
  await page.clock.install({time:new Date('2026-11-10T09:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
  await page.evaluate(async taxonomy=>{const app=stage2Test.app();app.set('taxonomy',taxonomy);app.set('log-index',[]);await stage2Test.repository.flush();},[node('work','Work','work',0,node('deep','Deep work','work',1))]);
  const notice=()=>page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.find(n=>n.kind==='away')||null);
  const check=()=>page.evaluate(()=>PersonalOSSpirit.checkAway());
  /* Looking means touching the app: a key press counts, the clock alone does not. */
  const look=async()=>{await page.keyboard.press('Shift');await check();};
  /* Journal lines written at a given moment, by this device or another one. */
  const write=(texts,{device=null,atOffsetMin=0}={})=>page.evaluate(({texts,device,atOffsetMin})=>{const repo=stage2Test.repository,KEY='spirit-journal-v1',cur=repo.read(KEY)||{},dev=device||String(repo.deviceId||'device').replace(/[^A-Za-z0-9-]/g,'').slice(0,64),key='2026-11-10:'+dev,rec=cur[key]||{items:[]};
   const items=texts.map((text,i)=>({id:'j'+Math.random().toString(36).slice(2,8),at:new Date(Date.now()+atOffsetMin*60000+i*1000).toISOString(),kind:'action',text}));repo.commit({[KEY]:{...cur,[key]:{items:[...rec.items,...items]}}});},{texts,device,atOffsetMin});
  // Spirit's own first lines (the to-do baseline) land before the first look, which only sets the moment; nothing to show.
  await page.clock.fastForward(10000);await page.waitForFunction(()=>PersonalOSSpirit.journalItems().length>0);await page.clock.fastForward(60000);
  await look();assert.equal(await notice(),null,'nothing on the first look');
  // Away for 4 hours, but the journal is silent: nothing, and the period starts again from now.
  await page.clock.fastForward(4*3600000+60000);await look();assert.equal(await notice(),null,'nothing new in the journal');
  // A tab left open without being touched counts as away: the clock alone does not move the moment.
  await page.clock.fastForward(2*60000);await check();
  // Spirit works meanwhile: 6 lines, 2 of them on another device; after 4 hours the pill sums them up.
  await page.clock.fastForward(30*60000);
  await write(['Added Deep work today at 14:00 for 1h, from your rule "deep work after lunch"','Read calendar "Family": 3 timed events in the next 6 months','Added "Dentist" today at 16:00 from calendar "Family" as Deep work (locked)','Put a to-do on Thursday: write the brief']);
  await write(['Rule added: "gym on weekends"','Confirmed Deep work on 2026-11-09 as 09:00–11:00'],{device:'laptop',atOffsetMin:5});
  await page.clock.fastForward(60*60000);await check();assert.equal(await notice(),null,'not before 4 hours away');
  await page.clock.fastForward(3*3600000+60000);await check();
  let n=await notice();assert.ok(n,"the card appears after 4 hours away");
  assert.equal(n.count,6);assert.equal(n.text,"Since you last looked (1:02 PM): 6 things in Spirit's journal, 2 from another device.");
  assert.equal(n.lines.length,4,'the newest four lines, oldest first');assert.equal(n.more,2);
  assert.deepEqual(n.lines,['Added "Dentist" today at 16:00 from calendar "Family" as Deep work (locked)','Put a to-do on Thursday: write the brief','Rule added: "gym on weekends"','Confirmed Deep work on 2026-11-09 as 09:00–11:00']);
  // It is the first card in today's pill, and Got it closes it.
  const kinds=await page.evaluate(()=>PersonalOSSpirit.dayInfo('2026-11-10').notices.map(n=>n.kind));assert.equal(kinds[0],'away');
  const strip=page.locator('section.sp-day').first();await strip.locator('.sp-day-toggle').click();
  const card=strip.locator('.sp-day-item[data-kind=away]');await card.waitFor();
  assert.equal(await card.locator('.sp-away-lines li').count(),5);assert.equal(await card.locator('.sp-away-more').textContent(),'and 2 more in Activity');
  await card.getByRole('button',{name:'Got it'}).click();assert.equal(await notice(),null,'Got it closes it');
  // Lines written after the next look belong to the next period: nothing until 4 more hours pass.
  await page.clock.fastForward(2*3600000);await look();assert.equal(await notice(),null,'a new period');
  await write(['Added Deep work tomorrow at 09:00 for 2h, from your rule "mornings"']);
  await page.clock.fastForward(2*3600000);await check();assert.equal(await notice(),null,'not yet');
  await page.clock.fastForward(2*3600000+60000);await check();n=await notice();assert.ok(n);assert.equal(n.count,1);assert.match(n.text,/^Since you last looked \(\d+:\d\d [AP]M\): one thing in Spirit's journal\.$/);
  // Open Activity closes the card too and shows the list.
  if(!await strip.locator('.sp-day-body').isVisible())await strip.locator('.sp-day-toggle').click();await strip.locator('.sp-day-item[data-kind=away]').getByRole('button',{name:'Open Activity'}).click();
  await page.locator('.sp-shell').getByText('Added Deep work tomorrow at 09:00 for 2h',{exact:false}).waitFor();assert.equal(await notice(),null);
  // The hours are a setting; 0 turns it off.
  await write(['Rule paused: "gym on weekends"']);
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.awayHours=0;});await page.clock.fastForward(5*3600000);await check();assert.equal(await notice(),null,'off');
  await page.evaluate(()=>{PersonalOSSpirit.memory.settings.awayHours=1;});await write(['Rule resumed: "gym on weekends"']);await page.clock.fastForward(61*60000);await check();n=await notice();assert.ok(n,'after 1 hour when set so');assert.equal(n.count,2,'both lines since the last look');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS since you last looked: after 4 hours away the pill sums up Spirit\'s journal from every device (newest lines, a count of the rest); silent journal or less time away shows nothing; Got it and Open Activity close it and start a new period; hours are a setting, 0 turns it off');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
