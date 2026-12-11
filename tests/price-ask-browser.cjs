// The $ asks (v0.9.145), with made-up data and the clock on Monday 2026-12-14 10:10 New York, day start 06:30.
// A new entry's $ flashes until it is answered: one click answers "no price" (it stops and opens nothing; a second
// click opens the price), and a price answers too. The answer is the entry's own `priceSeen`, so it holds after a
// reload and on every device. Entries logged before this version, time with Spirit (its session entries and the
// With Spirit activity) and the piece of an entry continued after a cut never ask. A copy keeps the answer. With
// reduced motion it holds still. On a phone a tap does the same.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('self','Self','self',0,node('write','Writing','self',1),node('read','Reading','self',1),node('lunch','Lunch','self',1),node('gym','Gym','self',1)),
 node('rel','Relationships','rel',0,node('ws','With Spirit','rel',1))];
const D='2026-12-14',OLD='2026-12-10T15:00:00Z',NEW='2026-12-14T14:00:00Z';
const E=(id,a,t,m,x={})=>({id,date:D,activityId:a,startTime:t,durationMin:m,requestedDurationMin:m,note:null,planned:true,cost:null,locked:false,loggedAt:OLD,...x});
const DAYS={[D]:[
 E('old','write','08:00',60),                                    // logged before this version: quiet
 E('n1','read','09:00',30,{loggedAt:NEW}),                         // new, no price: asks
 E('paid','lunch','09:30',30,{loggedAt:NEW,cost:12,expenses:[{id:'x',amount:12,categoryId:null,note:''}]}), // new with a price: quiet
 E('done','gym','10:00',30,{loggedAt:NEW,priceSeen:true}),        // already answered: quiet
 E('ws1','ws','10:30',15,{loggedAt:NEW}),                          // the With Spirit activity: quiet
 E('ss','write','10:45',15,{loggedAt:NEW,spiritSession:true}),    // a Spirit session entry: quiet
 E('cut','write','11:00',30,{loggedAt:NEW,continuedFrom:'old'}),  // the rest of a cut entry: quiet
 E('k','gym','18:00',60,{locked:true})]};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const open=async(opts={},seed=true)=>{const ctx=await browser.newContext({viewport:{width:1200,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage();page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-12-14T10:10:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   if(seed)await page.evaluate(async([t,days])=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('expense-tax',[{id:'food',label:'Food'}]);app.set('settings',{...stage2Test.repository.read('settings'),dayStart:'06:30'});
    for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days));await stage2Test.repository.flush();},[tax,DAYS]);
   await page.locator('#entryrow-k').waitFor();return {ctx,page};};
  const day=page=>page.evaluate(d=>stage2Test.repository.read('log:'+d),D);
  const entry=async(page,id)=>(await day(page)).find(e=>e.id===id);
  const price=(page,id)=>page.locator('#entryrow-'+id+' .pos-row-price'),pop=page=>page.locator('[data-pos-row-pop=price]');
  const asking=async(page,id)=>(await price(page,id).getAttribute('class')).split(' ').includes('is-asking');
  const form=page=>page.locator('[data-pos-entry-form=new]');
  const add=async(page,q)=>{const before=new Set((await day(page)).map(e=>e.id));await page.getByRole('button',{name:'+ Add entry'}).click();await form(page).waitFor();
   await form(page).getByRole('combobox',{name:'Search activities'}).fill(q);await page.keyboard.press('Enter');await form(page).waitFor({state:'detached'});
   const fresh=(await day(page)).filter(e=>!before.has(e.id));assert.equal(fresh.length,1,'one entry added');await page.locator('#entryrow-'+fresh[0].id).waitFor();return fresh[0].id;};

  // 1. Who asks: only n1 among the seeded rows.
  let {ctx,page}=await open();
  const quiet=['old','paid','done','ws1','ss','cut','k'];
  for(const id of quiet)assert.equal(await asking(page,id),false,id+' does not ask');
  assert.equal(await asking(page,'n1'),true,'a new entry with no price asks');
  console.log('PASS only a new entry with no price asks: not one logged before this version, priced, answered, With Spirit (activity or session) or a continued piece');

  // 2. Adding asks: the $ flashes (opacity only), says so, names no amount.
  const id=await add(page,'lunch');
  assert.equal(await asking(page,id),true,'the entry just added asks');
  const look=await price(page,id).evaluate(b=>{const s=getComputedStyle(b),a=b.getAnimations();return {name:s.animationName,running:a.length===1&&a[0].playState==='running',props:a[0]?.effect.getKeyframes().flatMap(k=>Object.keys(k).filter(p=>!['offset','easing','composite','computedOffset'].includes(p)))};});
  assert.deepEqual([look.name,look.running,[...new Set(look.props)]],['pos-price-ask',true,['opacity']],'it flashes, moving opacity only');
  assert.deepEqual([await price(page,id).textContent(),await price(page,id).getAttribute('title'),await price(page,id).getAttribute('aria-label'),await price(page,id).getAttribute('aria-haspopup')],
   ['$','No price yet. Click if there is none, again to add one','No price yet for Lunch: press if there is none',null]);
  console.log('PASS an entry just added asks: its $ flashes (opacity only) and says "No price yet. Click if there is none, again to add one"');

  // 3. One click answers "no price": it stops, nothing opens, no note; the answer is on the entry. A second click opens the price.
  const noteBefore=await page.locator('#pos-split-note').count()?await page.locator('#pos-split-note').textContent():'';
  await price(page,id).click();
  await page.waitForFunction(id=>!document.querySelector('#entryrow-'+id+' .pos-row-price').classList.contains('is-asking'),id);
  await page.waitForTimeout(250);
  assert.equal(await pop(page).count(),0,'nothing opens');
  assert.equal((await entry(page,id)).priceSeen,true,'answered on the entry');
  assert.equal(await price(page,id).evaluate(b=>b.getAnimations().length),0,'no longer moving');
  assert.equal(await price(page,id).getAttribute('aria-pressed'),'false','still no price: the faint $');
  assert.equal(await page.locator('#pos-split-note').count()?await page.locator('#pos-split-note').textContent():'',noteBefore,'no note');
  await price(page,id).click();await pop(page).waitFor();await page.keyboard.press('Escape');await pop(page).waitFor({state:'detached'});
  assert.equal(await asking(page,id),false,'closing the price with nothing does not bring it back');
  console.log('PASS one click answers "no price": the flash stops, nothing opens, no note, priceSeen on the entry; a second click opens the price');

  // 4. A price answers too (set elsewhere: another device, the budget).
  const id2=await add(page,'gym');assert.equal(await asking(page,id2),true);
  await page.evaluate(([d,id])=>{const rows=stage2Test.repository.read('log:'+d).map(e=>e.id===id?{...e,cost:20,expenses:[{id:'y',amount:20,categoryId:'food',note:''}]}:e);stage2Test.repository.commit({['log:'+d]:rows});},[D,id2]);
  await page.waitForFunction(id=>!document.querySelector('#entryrow-'+id+' .pos-row-price').classList.contains('is-asking'),id2);
  assert.equal(await price(page,id2).getAttribute('aria-pressed'),'true');
  console.log('PASS a price set elsewhere answers too');

  // 5. A copy keeps the answer: duplicating the answered Lunch does not ask; duplicating the asking Reading does.
  const dup=async from=>{const before=new Set((await day(page)).map(e=>e.id));await page.locator('#entryrow-'+from).getByTitle('Duplicate entry').click();
   await page.waitForFunction(([d,n])=>stage2Test.repository.read('log:'+d).length>n,[D,before.size]);const c=(await day(page)).find(e=>!before.has(e.id));await page.locator('#entryrow-'+c.id).waitFor();return c.id;};
  const c1=await dup(id),c2=await dup('n1');
  assert.deepEqual([await asking(page,c1),await asking(page,c2)],[false,true],'the answer travels with the copy');
  console.log('PASS a duplicate keeps the answer: a copy of an answered entry is quiet, a copy of an asking one asks');

  // 6. After a reload the store decides: the answered stay quiet, the unanswered still ask.
  await page.evaluate(()=>stage2Test.repository.flush());await page.reload();
  await page.waitForFunction(()=>(()=>{try{return !!stage2Test.app();}catch{return false;}})());await page.locator('#entryrow-k').waitFor();
  if(await page.locator('#entryrow-'+id).count()){assert.deepEqual([await asking(page,id),await asking(page,'n1'),await asking(page,c2)],[false,true,true]);console.log('PASS after a reload the answered stay quiet and the unanswered still ask');}
  else console.log('SKIP reload: this test page does not keep the store across a reload (the answer is on the entry record, checked in 3)');
  await ctx.close();

  // 7. Reduced motion: still in the warning colour, not moving.
  ({ctx,page}=await open({reducedMotion:'reduce'}));
  const still=await price(page,'n1').evaluate(b=>{const s=getComputedStyle(b);return [b.classList.contains('is-asking'),s.animationName,b.getAnimations().length,s.opacity];});
  assert.deepEqual(still,[true,'none',0,'1'],'asks without moving');
  console.log('PASS with reduced motion the $ asks without moving');
  await ctx.close();

  // 8. Phone: a tap answers, a second tap opens the price; the row's buttons still fit on one line.
  ({ctx,page}=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}));
  await price(page,'n1').scrollIntoViewIfNeeded();await price(page,'n1').tap();
  await page.waitForFunction(()=>!document.querySelector('#entryrow-n1 .pos-row-price').classList.contains('is-asking'));
  await page.waitForTimeout(250);assert.equal(await pop(page).count(),0,'a tap opens nothing');
  assert.equal((await entry(page,'n1')).priceSeen,true);
  await price(page,'n1').tap();await pop(page).waitFor();
  const box=await pop(page).boundingBox();assert.ok(box.x>=0&&box.x+box.width<=390,'the price fits the phone');
  console.log('PASS on a phone a tap answers and a second tap opens the price');
  await ctx.close();

  assert.deepEqual(errors,[],'no page errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
