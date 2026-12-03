// Where the day is (v0.9.116), in the built app at 1:40 PM on Thursday, December 3. Grey is what already
// happened, pale is a day not yet come, full color is today from now on. Checks: today's rows that have
// ended are grey, the current row and those after it are in full color; a row turns grey once its end
// passes; yesterday is grey throughout, tomorrow pale (color kept); a dimmed row is in full color while
// pointed at; Calendar: past days' blocks and chips are grey, today's blocks are grey up to now; the same
// on a phone. Reduced motion, so styles are read without a transition in between.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,color,level,...children)=>({id,label,bucket,color,level,archived:false,children});
const TAX=[node('work','Work','work','#378ADD',0,node('writing','Writing','work','#378ADD',1),node('email','Email','work','#5B6EE1',1)),node('self','Self','self','#1D9E75',0,node('gym','Exercise','self','#1D9E75',1)),node('overhead','Overhead','overhead','#888780',0,node('meal','Meals','overhead','#D85A30',1))];
const E=(id,a,day,start,dur)=>({id,date:day,activityId:a,startTime:start,durationMin:dur,requestedDurationMin:dur,locked:false,pending:false,planned:true,cost:null,loggedAt:day+'T05:00:00.000Z',note:null});
const day=d=>[E(d+'-gym','gym',d,'07:00',60),E(d+'-write','writing',d,'09:00',180),E(d+'-lunch','meal',d,'12:00',60),E(d+'-now','writing',d,'13:00',60),E(d+'-mail','email',d,'14:00',30)];
const DAYS={'2026-12-02':day('2026-12-02'),'2026-12-03':day('2026-12-03'),'2026-12-04':day('2026-12-04')};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York',reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install({time:new Date('2026-12-03T13:40:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
   await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async ({t,days})=>{const app=stage2Test.app();app.set('taxonomy',t);for(const [d,rows] of Object.entries(days))app.set('log:'+d,rows);app.set('log-index',Object.keys(days).sort());await stage2Test.repository.flush();},{t:TAX,days:DAYS});
   await page.mouse.move(2,2);
   const look=id=>page.locator('#entryrow-'+id).evaluate(row=>{const w=row.closest('.pos-entry-wrap'),s=getComputedStyle(w);return s.filter==='none'&&s.opacity==='1'?'full':/grayscale\(1\)/.test(s.filter)?'grey':'pale';});
   const looks=async d=>{const out={};for(const e of DAYS[d])out[e.id.slice(11)]=await look(e.id);return out;};
   const when=()=>page.locator('[data-pos-day]').getAttribute('data-pos-when');
   await page.locator('#entryrow-2026-12-03-gym').waitFor();
   assert.equal(await when(),'today');
   assert.deepEqual(await looks('2026-12-03'),{gym:'grey',write:'grey',lunch:'grey',now:'full',mail:'full'},'today: ended rows grey, now and after in full color');
   await page.clock.runFor('21:00');
   await page.waitForFunction(()=>document.querySelector('#entryrow-2026-12-03-now')?.closest('.pos-entry-wrap').hasAttribute('data-pos-past'));
   assert.deepEqual(await looks('2026-12-03'),{gym:'grey',write:'grey',lunch:'grey',now:'grey',mail:'full'},'at 2:01 PM the 1 PM row has ended');
   console.log('PASS '+name+': today is grey up to now and in full color after; a row turns grey once it ends');
   if(name==='laptop'){await page.locator('#entryrow-2026-12-03-gym').hover();await page.waitForFunction(()=>getComputedStyle(document.querySelector('#entryrow-2026-12-03-gym').closest('.pos-entry-wrap')).filter==='none');
    await page.mouse.move(2,2);console.log('PASS laptop: a grey row is in full color while pointed at');}
   const move=async key=>{if(name==='laptop')await page.keyboard.press(key);else await page.getByRole('button',{name:key==='ArrowLeft'?'←':'→',exact:true}).first().click();};
   await move('ArrowRight');await page.locator('#entryrow-2026-12-04-gym').waitFor();await page.mouse.move(2,2);
   assert.equal(await when(),'future');assert.deepEqual(new Set(Object.values(await looks('2026-12-04'))),new Set(['pale']),'tomorrow is pale');
   assert.match(await page.locator('#entryrow-2026-12-04-gym').evaluate(row=>getComputedStyle(row.closest('.pos-entry-wrap')).filter),/saturate/,'pale keeps its color');
   await move('ArrowLeft');await move('ArrowLeft');await page.locator('#entryrow-2026-12-02-gym').waitFor();await page.mouse.move(2,2);
   assert.equal(await when(),'past');assert.deepEqual(new Set(Object.values(await looks('2026-12-02'))),new Set(['grey']),'yesterday is grey');
   console.log('PASS '+name+': yesterday is grey, tomorrow pale');
   await page.locator('button',{hasText:/^Calendar$/}).first().click();
   await page.locator('.pc-cal').waitFor();
   const chips=await page.locator('.pc-cell').evaluateAll(cells=>cells.filter(c=>c.querySelector('.pc-chip')).map(c=>({past:c.classList.contains('pc-past'),grey:[...c.querySelectorAll('.pc-chip')].every(x=>/grayscale\(1\)/.test(getComputedStyle(x).filter)),today:c.classList.contains('pc-is-today')})));
   assert.ok(chips.some(c=>c.past)&&chips.every(c=>c.past===c.grey),'month: past days\' chips grey, others not: '+JSON.stringify(chips));
   await page.getByRole('button',{name:'Week',exact:true}).click();await page.locator('.pc-week-body').waitFor();
   const blocks=await page.locator('.pc-col').evaluateAll(cols=>cols.map(c=>[...c.querySelectorAll('.pc-block')].map(b=>(/grayscale\(1\)/.test(getComputedStyle(b).filter)?'grey':'full'))).filter(x=>x.length));
   assert.deepEqual(blocks,[['grey','grey','grey','grey','grey'],['grey','grey','grey','grey','full'],['full','full','full','full','full']],'week: yesterday grey, today grey up to now, tomorrow in color: '+JSON.stringify(blocks));
   console.log('PASS '+name+': Calendar month and week grey what has happened');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
