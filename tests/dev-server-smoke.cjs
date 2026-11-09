// Step 0.2 acceptance: `npm run dev` serves a working live copy and reloads it on save.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const {createServer}=await import('vite');
 const server=await createServer({configFile:path.resolve(__dirname,'../vite.config.mjs'),server:{port:0},logLevel:'silent'});
 await server.listen();const url=server.resolvedUrls.local[0];
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const watched=path.resolve(__dirname,'../src/workspaces.css'),original=fs.readFileSync(watched,'utf8');
 try{
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const errors=[],failed=[];page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.status()>=400)failed.push(r.status()+' '+r.url());});
   await page.goto(url);
   await page.waitForFunction(()=>/Saved locally/.test(document.getElementById('stage2-status')?.textContent||''),null,{timeout:30000});
   await page.waitForSelector('.sp-launcher',{timeout:30000});
   const version=fs.readFileSync(path.resolve(__dirname,'../VERSION'),'utf8').trim();
   assert.equal(await page.locator('.pos-version').textContent(),version);
   assert.equal(await page.title(),'Personal OS Stage 2B v'+version);
   assert(await page.locator('#pos-dev-banner').isVisible());
   assert(await page.locator('#pos-panel-daily #root').getByText('Today',{exact:true}).first().isVisible());
   for(const asset of ['manifest.webmanifest','icons/icon-192.png','companion-service-worker.js','release.json'])assert.equal((await page.request.get(url+asset)).status(),200,asset);
   if(width===1280){
    await page.evaluate(()=>{window.__beforeReload=true;});
    fs.writeFileSync(watched,original+'\n/* live reload check */');
    await page.waitForFunction(()=>!window.__beforeReload,null,{timeout:15000});
    assert((await page.content()).includes('/* live reload check */'));
    fs.writeFileSync(watched,original);
    await page.waitForFunction(()=>/Saved locally/.test(document.getElementById('stage2-status')?.textContent||''),null,{timeout:30000});
   }
   assert.deepEqual(errors,[]);assert.deepEqual(failed.filter(f=>!/:11434|:1234/.test(f)),[]);
   await page.close();console.log('PASS dev server: app boots, Spirit present, assets served, no errors'+(width===1280?', reloads on save':'')+' at '+width+'px');
  }
 }finally{fs.writeFileSync(watched,original);await browser.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
