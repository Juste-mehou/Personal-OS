// Step 0.4: the app ships no personal content. A brand-new workspace starts empty and every
// main screen still opens without errors.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const html=fs.readFileSync(path.resolve(__dirname,'../dist/test.html'),'utf8');
// The workspace defaults in the frozen legacy bundle must be empty.
for(const empty of [',ae=[],',',oe=[],se={compass:{title:``,description:``,timeline:[]},nodes:[],reflections:[]},',',le=[],ue=[],',',fe=[],pe=[];'])
 assert(html.includes(empty),'Expected empty default: '+empty);
assert(html.includes('taxonomy:oe,"goals-v1":se,"metrics-tax":ue,"anchor-defaults":ae,"anchor-rules":le,"reference-calendars":pe'));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:850}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
   await page.waitForFunction(()=>/Saved locally/.test(document.getElementById('stage2-status')?.textContent||''),null,{timeout:30000});
   await page.waitForFunction(()=>stage2Test.repository.read('taxonomy')!==null&&document.querySelector('#pos-panel-daily #root *'),null,{timeout:30000});
   const data=await page.evaluate(()=>{const r=stage2Test.repository;return {taxonomy:r.read('taxonomy'),goals:r.read('goals-v1'),metrics:r.read('metrics-tax'),anchors:r.read('anchor-rules'),focus:r.read('anchor-defaults'),calendars:r.read('reference-calendars')};});
   assert.deepEqual(data.taxonomy,[]);assert.deepEqual(data.metrics,[]);assert.deepEqual(data.anchors,[]);assert.deepEqual(data.calendars,[]);
   assert.equal(data.goals.compass.title,'');assert.deepEqual(data.goals.compass.timeline,[]);assert.deepEqual(data.goals.nodes,[]);
   const root=page.locator('#pos-panel-daily #root');
   for(const tab of ['Upcoming','Calendar','Analytics','Taxonomy','Metrics','Today']){await root.getByRole('button',{name:tab,exact:true}).first().click();await page.waitForTimeout(250);}
   await page.getByRole('button',{name:'Goals & reflections'}).first().click();
   const goals=page.locator('.pos-workspace-panel:not([hidden])');
   await goals.getByText('Compass',{exact:true}).first().click();
   await page.getByText('NORTH STAR',{exact:true}).first().waitFor({timeout:10000});
   assert.equal(await page.getByText(/TARGET JUNE/).count(),0);
   assert.deepEqual(errors,[]);await page.close();
   console.log('PASS fresh workspace starts empty; Today, Upcoming, Calendar, Analytics, Taxonomy, Metrics and Goals open without errors at '+width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
