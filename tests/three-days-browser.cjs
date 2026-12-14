// Three days side by side (v0.9.149), in the built app with a made-up week: on a laptop a click on Daily
// schedule while it is open shows the day before and the day after beside the day (look-only, one line per
// entry, greyed or paled), the middle raised above them; a click on a side or one of its entries brings
// that day to the middle (and lands on the entry); the arrows move all three; another click hides them.
// A narrow window and a phone keep one day. The page runs on New York time, so 9:00 is 9:00 on any runner (CI is on UTC).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,color,...children)=>({id,label,bucket,color,archived:false,children});
const tax=[node('work','Work','work','#3a7d44',node('deep','Deep work','work','#2f6db5')),node('self','Self','self','#7a4fb5',node('walk','Walk','self','#b5652f'),node('read','Reading','self','#7a4fb5'))];
const day=(d,items)=>items.map(([act,min,start,note],i)=>({id:d+'-'+i,activityId:act,startTime:start,durationMin:min,requestedDurationMin:min,locked:false,pending:false,note:note||'',cost:null,loggedAt:'x'}));
const logs={'2026-12-13':day('sun',[['read',60,'07:00'],['walk',45],['deep',120,undefined,'Draft section 2']]),
 '2026-12-14':day('mon',[['read',30,'07:00'],['walk',60],['deep',150,undefined,'Three-day view']]),
 '2026-12-15':day('tue',[['deep',180,'08:00','Cover letter'],['walk',45]]),
 '2026-12-16':day('wed',[['read',30,'07:30']])};
async function open(b,viewport,mobile){const p=await b.newPage({viewport,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.install({time:new Date('2026-12-14T09:00:00-05:00')});
 await p.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.stage2Test);
 await p.evaluate(async({tax,logs})=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',tax);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});
  for(const [k,v] of Object.entries(logs))app.set('log:'+k,v);app.set('log-index',Object.keys(logs));await repo.flush();},{tax,logs});
 await p.locator('#entryrow-mon-0').waitFor();return {p,errors};}
const state=p=>p.evaluate(()=>{const box=n=>n?n.getBoundingClientRect():null,side=s=>document.querySelector('.pos-three-'+s+' .pos-three-card');
 return {three:document.getElementById('pos-panel-daily').hasAttribute('data-pos-three'),mid:document.querySelector('[data-pos-day]')?.dataset.posDay,
  tab:document.getElementById('pos-tab-daily').dataset.three||null,stored:localStorage.getItem('pos:three-days'),
  left:side('left')?{head:side('left').querySelector('.pos-three-head').textContent,rows:[...side('left').querySelectorAll('.pos-three-row')].map(r=>r.textContent),when:side('left').dataset.posWhen,past:side('left').querySelectorAll('[data-pos-past]').length,box:box(side('left'))}:null,
  right:side('right')?{head:side('right').querySelector('.pos-three-head').textContent,rows:[...side('right').querySelectorAll('.pos-three-row')].map(r=>r.textContent),when:side('right').dataset.posWhen,past:side('right').querySelectorAll('[data-pos-past]').length,box:box(side('right'))}:null,
  root:box(document.getElementById('root')),shadow:getComputedStyle(document.getElementById('root')).boxShadow};});
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  {const {p,errors}=await open(b,{width:1440,height:900},false);
   let s=await state(p);assert.equal(s.three,false,'one day until asked');assert.equal(s.left,null);assert.equal(s.root.width,850,'the day keeps its width');
   assert.match(await p.locator('#pos-tab-daily').getAttribute('title'),/Click again to show the day before and the day after/);
   await p.click('#pos-tab-daily');await p.locator('.pos-three-left .pos-three-card').waitFor();s=await state(p);
   assert.equal(s.three,true);assert.equal(s.tab,'on');assert.equal(s.stored,'1');assert.equal(s.mid,'2026-12-14');
   assert.match(s.left.head,/^YesterdaySun, Dec 13/);assert.match(s.right.head,/^TomorrowTue, Dec 15/);
   assert.deepEqual(s.left.rows,['7 AMReading1h','8 AMWalk45m','8:45 AMDeep work2h'],JSON.stringify(s.left.rows));
   assert.deepEqual(s.right.rows,['8 AMDeep work3h','11 AMWalk45m']);
   assert.match(s.left.head,/3h 45m · 10:45 AM$/);
   assert.equal(s.left.when,'past');assert.equal(s.right.when,'future');
   /* The middle is raised: higher, wider, with a shadow; the sides sit lower, on either side. */
   assert.ok(s.root.top<s.left.box.top-10&&s.root.top<s.right.box.top-10,'the middle starts higher');
   assert.ok(s.root.width>s.left.box.width+200&&s.root.width>s.right.box.width+200,'the middle is wider');
   assert.ok(s.left.box.right<s.root.left&&s.right.box.left>s.root.right,'yesterday left, tomorrow right');
   assert.ok(s.shadow!=='none'&&/rgba/.test(s.shadow),'the middle casts a shadow');
   /* The rows of the middle still hold their buttons on one line beside the name. */
   const row=await p.locator('#entryrow-mon-2').boundingBox();assert.ok(row.height<90,'a middle row keeps its height: '+row.height);
   /* A side is for looking: no buttons other than the day and its entries. */
   assert.equal(await p.locator('.pos-three-card button:not(.pos-three-head):not(.pos-three-row)').count(),0);
   /* The day after comes to the middle; today goes left, with its ended entries grey and NOW. */
   await p.click('.pos-three-right .pos-three-head');await p.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-12-15');s=await state(p);
   assert.match(s.left.head,/^TodayMon, Dec 14/);assert.match(s.right.head,/^WednesdayDec 16/);assert.equal(s.left.when,'today');assert.equal(s.left.past,2,'7:00–7:30 and 7:30–8:30 have ended at 9:00');
   assert.ok(await p.locator('.pos-three-left .pos-three-now').count()===1&&/Deep work/.test(await p.locator('.pos-three-left .pos-three-now').locator('..').textContent()),'NOW is on today\'s current entry');
   /* An entry on a side: its day comes to the middle and the entry is landed on. */
   await p.click('.pos-three-left .pos-three-row >> nth=2');await p.waitForFunction(()=>document.activeElement?.id==='entryrow-mon-2');s=await state(p);assert.equal(s.mid,'2026-12-14');
   /* The arrows move the three together. */
   await p.locator('body').click({position:{x:5,y:600}});await p.keyboard.press('ArrowLeft');await p.waitForFunction(()=>document.querySelector('[data-pos-day]')?.dataset.posDay==='2026-12-13');s=await state(p);
   assert.match(s.left.head,/^SaturdayDec 12/);assert.match(s.right.head,/^TodayMon, Dec 14/);
   assert.equal(await p.locator('.pos-three-left .pos-three-empty').textContent(),'Nothing logged');
   /* Another click hides them. */
   await p.click('#pos-tab-daily');await p.waitForFunction(()=>!document.getElementById('pos-panel-daily').hasAttribute('data-pos-three'),null,{timeout:3000});s=await state(p);assert.equal(s.three,false);assert.equal(s.left,null);assert.equal(s.tab,null);assert.equal(s.stored,'0');assert.equal(s.root.width,850);
   /* From another tab, turning them on opens Today on the same day, where they are. */
   await p.locator('#root button',{hasText:/^Calendar$/}).first().click();await p.locator('[data-pos-day]').waitFor({state:'detached'});
   await p.click('#pos-tab-daily');await p.locator('.pos-three-left .pos-three-card').waitFor();s=await state(p);assert.equal(s.mid,'2026-12-13');assert.equal(s.three,true);
   /* From another workspace, the click only comes back to the daily schedule; the three days are still there. */
   await p.locator('.pos-launcher',{hasText:'Goals & reflections'}).click();await p.waitForFunction(()=>document.getElementById('pos-panel-daily').hidden);
   await p.click('#pos-tab-daily');await p.waitForFunction(()=>!document.getElementById('pos-panel-daily').hidden);s=await state(p);assert.equal(s.three,true);assert.equal(s.stored,'1');
   /* A narrower window keeps one day; widening brings the three back. */
   await p.setViewportSize({width:1100,height:900});await p.waitForTimeout(100);s=await state(p);assert.equal(s.three,false);assert.equal(s.left,null);assert.equal(s.tab,null);
   await p.click('#pos-tab-daily');s=await state(p);assert.equal(s.stored,'1','a click on a narrow window changes nothing');
   await p.setViewportSize({width:1440,height:900});await p.locator('.pos-three-left .pos-three-card').waitFor();
   assert.deepEqual(errors,[]);await p.close();}
  {const {p,errors}=await open(b,{width:390,height:844},true);await p.evaluate(()=>localStorage.setItem('pos:three-days','1'));
   await p.click('#pos-tab-daily');await p.waitForTimeout(200);const s=await state(p);
   assert.equal(s.three,false);assert.equal(s.left,null);assert.equal(s.tab,null);assert.equal(s.mid,'2026-12-14');assert.equal(await p.locator('#pos-tab-daily').getAttribute('title'),null);
   assert.ok(s.root.width>=380,'the phone keeps the whole width for the day');
   assert.deepEqual(errors,[]);await p.close();}
  console.log('PASS three days: a click on Daily schedule shows yesterday and tomorrow beside the raised day, a side or its entry comes to the middle, arrows move all three, another click hides them; narrow windows and phones keep one day');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
