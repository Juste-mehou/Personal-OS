// The status line settles once (v0.9.120), in the built app: a save under way (the repository's or the
// drafts') is shown only once it has lasted half a second, so the routine saves at open and after an
// edit (10-50 ms) never flash the yellow "Saving locally… Keep this tab open." or "Saving drafts on this
// device…". A save that does last shows, with the same words as before, and clears at once when it ends.
// Checked at laptop speed and on a phone with the CPU 4x slower.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const watch=()=>{window.__status=[];const seen=()=>{const s=document.getElementById('stage2-status');if(!s)return;const badge=document.querySelector('.pos-workspace-tab[data-active=true] .pos-tab-state'),rec={t:Math.round(performance.now()),state:s.dataset.state||'',text:s.textContent.trim()+(badge&&!badge.hidden?' | '+badge.textContent:'')};const last=window.__status[window.__status.length-1];if(!last||last.state!==rec.state||last.text!==rec.text)window.__status.push(rec);};
 new MutationObserver(seen).observe(document,{childList:true,subtree:true,attributes:true,characterData:true});};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,width,cpu] of [['laptop',1280,1],['phone',390,4]]){
   const ctx=await browser.newContext({viewport:{width,height:844},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
   await page.addInitScript(watch);
   await page.goto(app);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   await page.waitForTimeout(1500);
   const opened=await page.evaluate(()=>window.__status.splice(0));
   assert.deepEqual(opened.filter(s=>s.state==='pending'),[],name+': no "Saving locally" flashed while opening: '+JSON.stringify(opened));
   assert.deepEqual(opened.filter(s=>/Saving drafts/.test(s.text)),[],name+': no "Saving drafts" flashed while opening');
   const settled=opened.filter(s=>s.state==='saved');
   assert.equal(settled.length,1,name+': the line settled once, to Saved locally: '+JSON.stringify(opened));
   assert.match(settled[0].text,/^Saved locally/);
   // A routine save: the line does not change.
   await page.evaluate(()=>{const day=new Date().toISOString().slice(0,10);stage2Test.repository.commit({['focus:'+day]:'status calm '+Date.now()});});
   await page.waitForTimeout(1200);
   const saved=await page.evaluate(()=>window.__status.splice(0));
   assert.deepEqual(saved.filter(s=>s.state!=='saved'||s.text!==settled[0].text),[],name+': a routine save leaves the line as it is: '+JSON.stringify(saved));
   assert.deepEqual(opened.concat(saved).filter(s=>/Saving…/.test(s.text)),[],name+': and the tab\'s Saving… badge never flashed');
   // A save that lasts (the store's write held back): shown after half a second, with the words as
   // before, and gone as soon as the write lands.
   await page.evaluate(()=>{const r=stage2Test.repository,pump=r.pump;r.pump=async function(){await new Promise(resolve=>{window.__release=resolve;});r.pump=pump;return pump.call(this);};const day=new Date().toISOString().slice(0,10);r.commit({['focus:'+day]:'status calm held '+Date.now()});});
   await page.waitForTimeout(200);
   assert.equal(await page.evaluate(()=>document.getElementById('stage2-status').dataset.state),'saved',name+': not yet at 200 ms');
   assert.equal(await page.evaluate(()=>document.querySelector('.pos-workspace-tab[data-active=true] .pos-tab-state').hidden),true,name+': nor the tab\'s Saving… badge');
   await page.waitForTimeout(600);
   const long=await page.evaluate(()=>({pending:stage2Test.repository.pending,state:document.getElementById('stage2-status').dataset.state,text:document.getElementById('stage2-status').textContent}));
   assert.equal(long.pending,true);assert.equal(long.state,'pending',name+': a save that lasts is shown');assert.match(long.text,/Saving locally… Keep this tab open\./);
   assert.equal(await page.evaluate(()=>document.querySelector('.pos-workspace-tab[data-active=true] .pos-tab-state').textContent),'Saving…',name+': the tab\'s badge too');
   await page.evaluate(()=>window.__release());
   await page.waitForFunction(()=>!stage2Test.repository.pending&&document.getElementById('stage2-status').dataset.state==='saved',null,{timeout:5000});
   // The same for the drafts' own words (the draft write held back).
   await page.evaluate(()=>{const r=stage2Test.repository,put=r.put;r.put=async function(...a){await new Promise(resolve=>{window.__release=resolve;});r.put=put;return put.apply(this,a);};stage2Test.session.write();});
   await page.waitForTimeout(200);
   assert.doesNotMatch(await page.evaluate(()=>document.getElementById('stage2-status').textContent),/Saving drafts/,name+': drafts: not yet at 200 ms');
   await page.waitForTimeout(600);
   assert.match(await page.evaluate(()=>document.getElementById('stage2-status').textContent),/Saving drafts on this device…/,name+': a draft write that lasts is shown');
   await page.evaluate(()=>window.__release());
   await page.waitForFunction(()=>!stage2Test.session.pending&&!/Saving drafts/.test(document.getElementById('stage2-status').textContent),null,{timeout:5000});
   assert.deepEqual(errors,[]);
   console.log('PASS status calm '+name+': settled once at '+settled[0].t+' ms, nothing flashed; a lasting save shows after 0.5 s');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
