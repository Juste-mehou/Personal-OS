// A press answers at once (v0.9.144), in the built app, on the laptop (mouse) and on the phone (touch).
// Before, a held press showed nothing on a laptop, and each phone browser drew its own grey or blue box.
// Checks: the browser's tap box is off; a passive touch listener sits on the document (iPhone); a held launcher, the Settings button, a workspace tab and the microphone dim to
// 0.6 and come back on release, without moving or changing size; a disabled button and a drag handle do
// not dim; a control's own filter still wins (the rule has no weight).
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile] of [['laptop',{width:1280,height:900},false],['phone',{width:390,height:844},true]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-10T08:30:00-05:00')});
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&document.querySelector('.ak-launcher'));await page.waitForTimeout(300);
   const press=async(sel,fn)=>{const el=page.locator(sel).first();await el.scrollIntoViewIfNeeded();const b=await el.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.move(x,y);await page.mouse.down();
    const held=await el.evaluate(e=>{const r=e.getBoundingClientRect();return {filter:getComputedStyle(e).filter,x:r.x,y:r.y,w:r.width,h:r.height};});
    if(fn)await fn();
    await page.mouse.move(0,vp.height-1);await page.mouse.up();
    const after=await el.evaluate(e=>{const r=e.getBoundingClientRect();return {filter:getComputedStyle(e).filter,x:r.x,y:r.y,w:r.width,h:r.height};});
    return {held,after};};
   // Safari on an iPhone sets :active on a tap only below a touch listener; headless Chromium sets no :active
   // for emulated touches at all, so the phone is pressed with the mouse at phone width and the listener checked.
   const cdp=await ctx.newCDPSession(page),{result:doc}=await cdp.send('Runtime.evaluate',{expression:'document'}),{listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId:doc.objectId});
   assert.ok(listeners.some(l=>l.type==='touchstart'&&l.passive),name+': a passive touch listener on the document lets an iPhone show the press');
   const tap=await page.evaluate(()=>getComputedStyle(document.querySelector('.pos-launchers .pos-tool')).webkitTapHighlightColor);
   assert.equal(tap,'rgba(0, 0, 0, 0)',name+': the browser\'s own tap box is off');
   for(const sel of ['.pos-launchers .pos-tool','.pos-utilities button','[role=tab]']){
    const r=await press(sel);
    assert.equal(r.held.filter,'opacity(0.6)',name+': '+sel+' dims while held');
    assert.equal(r.after.filter,'none',name+': '+sel+' comes back on release');
    for(const k of ['x','y','w','h'])assert.ok(Math.abs(r.held[k]-r.after[k])<0.5,name+': '+sel+' neither moves nor changes size ('+k+')');
   }
   // A disabled button, a drag handle and a control with its own filter, made here so the check does not depend on the day's data.
   await page.evaluate(()=>{const host=document.createElement('div');host.id='press-probe';host.style.cssText='position:fixed;left:10px;top:300px;z-index:2147483600;display:flex;gap:8px;background:#fff';
    host.innerHTML='<button id="pp-off" disabled>Off</button><button id="pp-handle" class="pos-reorder-handle">⋮⋮</button><button id="pp-own" style="filter:grayscale(1)">Own</button>';document.body.append(host);});
   assert.equal((await press('#pp-off')).held.filter,'none',name+': a disabled button does not dim');
   assert.equal((await press('#pp-handle')).held.filter,'none',name+': a drag handle does not dim');
   assert.equal((await press('#pp-own')).held.filter,'grayscale(1)',name+': a control\'s own filter wins');
   // The microphone (v0.9.121) had a press style of its own (brightness .9); it now dims like every other button.
   await page.evaluate(()=>{const host=document.createElement('div');host.style.cssText='position:fixed;left:10px;top:360px;background:#fff';const t=document.createElement('textarea');t.id='pp-field';t.style.cssText='width:200px;height:40px';host.append(t);document.body.append(host);t.focus();});
   await page.locator('.pos-dict-mic').waitFor({timeout:5000});await page.waitForTimeout(400);
   const mic=await press('.pos-dict-mic');
   assert.equal(mic.held.filter,'opacity(0.6)',name+': the microphone dims like every other button');
   assert.equal(mic.after.filter,'none',name+': the microphone comes back on release');
   assert.deepEqual(errors,[]);
   console.log('PASS press answers '+name+': launchers, Settings, tabs and the microphone dim to 0.6 while held, nothing moves; disabled buttons and drag handles stay as they are');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
