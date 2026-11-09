// Spirit's day pill can be dragged anywhere: it lands where it is dropped, stay there
// after a reload (per device), a drag does not count as a click, a short click still opens them, the
// pill's panel opens toward the middle of the window, and Settings puts them back.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#3a7d44',level,archived:false,children});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{for(const phone of [false,true]){
  const ctx=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:900},timezoneId:'America/New_York'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  const load=async()=>{await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);};
  await load();
  await page.evaluate(async taxonomy=>{stage2Test.app().set('taxonomy',taxonomy);await stage2Test.repository.flush();
   PersonalOSSpirit.saveRule({text:'Every day, walk at 18:00 for 30 minutes',activityId:'walk',days:[0,1,2,3,4,5,6],start:'18:00',minutes:30,createdAt:'2026-11-01T12:00:00.000Z'});},[node('walk','Walk','self',0)]);
  const pill=page.getByRole('region',{name:'Spirit for this day'}),toggle=pill.getByRole('button',{name:/Spirit/});await toggle.waitFor();
  const drag=async(locator,dx,dy)=>{const b=await locator.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();
   for(let i=1;i<=8;i++)await page.mouse.move(b.x+b.width/2+dx*i/8,b.y+b.height/2+dy*i/8);await page.mouse.up();return b;};
  const target={x:phone?30:80,y:phone?600:640};
  const before=await toggle.boundingBox();await drag(toggle,target.x-before.x,target.y-before.y);
  const after=await pill.boundingBox();
  assert(Math.abs(after.x-target.x)<3&&Math.abs(after.y-target.y)<3,JSON.stringify({after,target}));
  assert.equal(await toggle.getAttribute('aria-expanded'),'false','a drag is not a click');
  assert.equal(await pill.evaluate(el=>getComputedStyle(el).position),'fixed');
  await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true','a short click opens it');
  const panel=await pill.locator('.sp-day-body').boundingBox(),pb=await pill.boundingBox();
  assert(panel.y+panel.height<=pb.y+1,'near the bottom, the panel opens upward');assert(panel.x>=0&&panel.x+panel.width<=(phone?390:1280),'panel stays on screen');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.sp-orb').count(),0,'the corner orb is gone');
  // Places survive a reload; then Settings puts them back.
  await load();await toggle.waitFor();
  const again=await pill.boundingBox();
  assert(Math.abs(again.x-target.x)<3&&Math.abs(again.y-target.y)<3,'place kept after reload');
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));
  await page.getByRole('button',{name:'Put the pill back in its usual place'}).click();
  await page.getByRole('tab',{name:'Daily schedule'}).click();
  const home=await pill.boundingBox();assert(home.y<again.y-50||home.x>again.x+200,JSON.stringify(home));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(`PASS ${phone?'phone':'desktop'} the Spirit pill is dragged anywhere, stays there after a reload, opens on a short click (panel toward the middle), and goes back from Settings; no corner orb`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
