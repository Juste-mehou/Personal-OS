// Update backups download only when they protect something: data not safely in the cloud,
// or a release that changes how data is stored.
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({acceptDownloads:true});const errors=[],downloads=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d.suggestedFilename()));
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  await page.waitForFunction(()=>window.stage2Test?.repository?.active&&stage2Test.updateBackups,null,{timeout:30000});
  await page.waitForTimeout(500);downloads.length=0;
  const update=(version,cloud,{format}={})=>page.evaluate(async([version,cloud,format])=>{
   const repo=stage2Test.repository,Backups=stage2Test.updateBackups.constructor,key='pos:update-backups:'+repo.info().id;
   if(format!==undefined){const h=(await repo.get('meta',key))?.value||{requested:{}};h.lastSeenDataFormat=format;await repo.put('meta',{key,value:h});}
   const b=new Backups(repo,{existing:true,version});if(cloud)b.cloudSafe=async()=>cloud;
   await b.start();clearInterval(b.timer);const h=(await repo.get('meta',key)).value;
   return {message:b.message,skipped:!!b.skipped,lastSeenVersion:h.lastSeenVersion,format:h.lastSeenDataFormat};
  },[version,cloud,format]);
  const settle=()=>page.waitForTimeout(800);

  // 1. Everything synced: no download, a plain note instead.
  let r=await update('9.9.1',{safe:true,last:'2026-11-09T12:00:00Z'});await settle();
  assert.deepEqual(downloads,[]);assert.equal(r.skipped,true);assert.match(r.message,/^Updated to v9\.9\.1\. Your data is in your cloud workspace .*no backup download was needed\.$/);
  assert.equal(r.lastSeenVersion,'9.9.1');assert.equal(r.format,1);

  // 2. Changes not yet synced: the backup downloads, and says why.
  r=await update('9.9.2',{safe:false,reason:'3 changes are not yet synced'});await settle();
  assert.equal(downloads.length,1);assert.match(downloads[0],/_v9\.9\.2_after-update\.zip$/);assert.match(r.message,/Downloaded because 3 changes are not yet synced\./);

  // 3. A release that changes how data is stored downloads once even when synced.
  r=await update('9.9.3',{safe:true,last:null},{format:0});await settle();
  assert.equal(downloads.length,2);assert.match(r.message,/This release changes how data is stored\./);assert.equal(r.format,1);

  // 4. Not signed in to Cloud sync (this test page): the real check says so, and the backup downloads.
  r=await update('9.9.4',null);await settle();
  assert.equal(downloads.length,3);assert.match(r.message,/Downloaded because Cloud sync is not signed in\./);

  // 5. Same version again: nothing happens.
  r=await update('9.9.4',null);await settle();assert.equal(downloads.length,3);

  assert.deepEqual(errors,[]);
  console.log('PASS update backups: skipped when synced, downloaded when unsynced, not signed in, or the data format changed; never twice for one version');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
