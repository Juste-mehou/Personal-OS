// Spirit can be dragged anywhere: the day pill and the orb land where they are dropped, stay there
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
  const orb=page.getByRole('button',{name:'Open the spirit'});const ob=await orb.boundingBox();await drag(orb,(phone?300:1100)-ob.x,120-ob.y);
  const ob2=await orb.boundingBox();assert(Math.abs(ob2.x-(phone?300:1100))<3&&Math.abs(ob2.y-120)<3,JSON.stringify(ob2));
  assert.equal(await page.locator('.sp-shell').count(),0,'dragging the orb does not open Spirit');
  // Places survive a reload; then Settings puts them back.
  await load();await toggle.waitFor();
  const again=await pill.boundingBox(),orbAgain=await orb.boundingBox();
  assert(Math.abs(again.x-target.x)<3&&Math.abs(again.y-target.y)<3&&Math.abs(orbAgain.x-(phone?300:1100))<3,'places kept after reload');
  await orb.click();await page.locator('.sp-shell').waitFor();
  await page.locator('.sp-shell').getByRole('button',{name:'Settings'}).click();
  await page.getByRole('button',{name:'Put Spirit back in its usual places'}).click();
  await page.getByRole('tab',{name:'Daily schedule'}).click();
  const home=await orb.boundingBox();assert(home.x<40&&home.y>(phone?760:820),JSON.stringify(home));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log(`PASS ${phone?'phone':'desktop'} the Spirit pill and orb are dragged anywhere, stay there after a reload, open on a short click (panel toward the middle), and go back from Settings`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
