// Step 0.7: dist/site is everything a static host publishes. Serve exactly that folder over HTTP,
// applying its _headers file the way Cloudflare Pages does, and check the app runs from it.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const SITE=path.resolve(__dirname,'../dist/site');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.txt':'text/plain'};
// Minimal _headers support: "path" lines followed by indented "Name: value" lines; "/*" matches all.
function rules(){const out=[];let cur=null;for(const line of fs.readFileSync(path.join(SITE,'_headers'),'utf8').split('\n')){
 if(!line.trim()||line.trim().startsWith('#'))continue;if(!/^\s/.test(line)){cur={pattern:line.trim(),headers:[]};out.push(cur);continue;}
 const i=line.indexOf(':');cur.headers.push([line.slice(0,i).trim(),line.slice(i+1).trim()]);}return out;}
const matches=(pattern,url)=>pattern==='/*'||pattern===url;
(async()=>{
 for(const f of ['index.html','release.json','manifest.webmanifest','companion-service-worker.js','icons/icon-192.png','icons/icon-512.png','_headers','robots.txt'])assert(fs.existsSync(path.join(SITE,f)),'missing '+f);
 assert.equal(fs.readFileSync(path.join(SITE,'index.html'),'utf8'),fs.readFileSync(path.resolve(__dirname,'../dist/Personal_OS_Stage2B.html'),'utf8'));
 const release=JSON.parse(fs.readFileSync(path.join(SITE,'release.json'),'utf8'));
 assert.equal(release.version,fs.readFileSync(path.resolve(__dirname,'../VERSION'),'utf8').trim());
 const headerRules=rules();assert(headerRules.find(r=>r.pattern==='/*').headers.some(([k,v])=>k==='X-Frame-Options'&&v==='DENY'));
 const server=http.createServer((req,res)=>{const url=decodeURIComponent(req.url.split('?')[0]);const file=path.join(SITE,url==='/'?'index.html':url);
  if(!file.startsWith(SITE)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.statusCode=404;return res.end('not found');}
  for(const r of headerRules)if(matches(r.pattern,url))for(const [k,v] of r.headers)res.setHeader(k,v);
  res.setHeader('Content-Type',TYPES[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://localhost:'+server.address().port+'/';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
  const page=await (await browser.newContext({permissions:['microphone']})).newPage();const errors=[],failed=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!/:11434|:1234/.test(r.url()))failed.push(r.status()+' '+r.url());});
  const response=await page.goto(base);
  assert.equal(response.headers()['x-frame-options'],'DENY');assert.equal(response.headers()['cache-control'],'no-cache');
  await page.waitForFunction(()=>/Saved locally/.test(document.getElementById('stage2-status')?.textContent||''),null,{timeout:30000});
  await page.waitForSelector('.sp-launcher',{timeout:30000});
  assert.equal(await page.locator('.pos-version').textContent(),release.version);
  assert.equal(await page.evaluate(()=>isSecureContext),true);
  // The microphone (speak instead of typing, v0.9.121) is allowed for the app itself, still for no one else.
  assert.equal(await page.evaluate(()=>navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return 'allowed';},e=>e.name)),'allowed','the hosted app may use the microphone');
  assert.match(headerRules.find(r=>r.pattern==='/*').headers.find(([k])=>k==='Permissions-Policy')[1],/(^|, )microphone=\(self\)(,|$)/);
  const manifest=await page.evaluate(()=>document.querySelector('link[rel=manifest]').href);assert.equal((await page.request.get(manifest)).status(),200);
  assert.equal((await page.request.get(base+'release.json')).headers()['cache-control'],'no-store');
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  console.log('PASS dist/site serves the app with its headers, manifest, icons, notification worker and release note; no errors');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
