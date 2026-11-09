// The app makes a real backup of a workspace full of recognizable personal text; the scrubber
// disguises it; the app imports the result through Data & migration. Checks that no personal
// word survives, that structure, IDs, dates and numbers are unchanged, and that names linking
// records together still match after disguise.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const PERSONAL=['Okonkwo','Zanzibar','Manonfi','therapy','Adaeze','Cotonou','secret-token-123','mehou','Relationships','Spirit','Ndidi','walked','grief'];
const ids={health:'aaaaaaaa-0000-4000-8000-000000000001',rel:'aaaaaaaa-0000-4000-8000-000000000002',spirit:'aaaaaaaa-0000-4000-8000-000000000003',place:'bbbbbbbb-0000-4000-8000-000000000001',entry:'cccccccc-0000-4000-8000-000000000001',entry2:'cccccccc-0000-4000-8000-000000000002',cal:'dddddddd-0000-4000-8000-000000000001',goal:'eeeeeeee-0000-4000-8000-000000000001'};
const data={
 taxonomy:[{id:ids.health,name:'Health',color:'#3a7d44',children:[{id:'aaaaaaaa-0000-4000-8000-000000000004',name:'therapy with Adaeze',color:'#88aa22',children:[]}]},
  {id:ids.rel,name:'Relationships',color:'#aa3355',children:[{id:ids.spirit,name:'With Spirit',color:'#5533aa',children:[]}]}],
 'log:2026-11-02':[{id:ids.entry,activityId:ids.spirit,durationMin:25,startTime:'07:30',note:'Asked Spirit about grief and Okonkwo',date:'2026-11-02'},
  {id:ids.entry2,activityId:ids.health,durationMin:40,startTime:'18:05',note:'walked to Cotonou market, 12 km',cost:7.5}],
 'places-v1':[{id:ids.place,name:'Zanzibar flat',color:'#123456'}],
 'visits-v1':[{id:'ffffffff-0000-4000-8000-000000000001',date:'2026-11-02',placeId:ids.place,stayId:null,entryIds:[ids.entry2],timeMode:'activity'}],
 'reference-calendars':[{id:ids.cal,name:'Ndidi family',url:'https://calendar.google.com/calendar/ical/mehou%40gmail.com/private-secret-token-123/basic.ics'}],
 'cat-notes':{[ids.rel]:{text:'Call Okonkwo every Sunday. Relationships first.',updatedAt:'2026-11-01T10:00:00.000Z'}},
 'goals-v1':{compass:{title:'Live near Adaeze',description:'Move to Zanzibar by 2029',timeline:[]},nodes:[{id:ids.goal,title:'Finish therapy',description:'Weekly with Adaeze',status:'active'}],reflections:[]},
 settings:{dayStart:'06:30',ownerLabel:'Manonfi mehou'},
 'log-index':['2026-11-02'],
};
(async()=>{
 const {scrubBackup}=await import(path.resolve(__dirname,'../scripts/scrub-backup.mjs'));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const ctx=await browser.newContext({acceptDownloads:true});const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).waitFor();
  const original=await page.evaluate(async(data)=>{const repo=stage2Test.repository,app=stage2Test.app();
   for(const [k,v] of Object.entries(data))app.set(k,k==='settings'?{...repo.read('settings'),...v}:v);await repo.flush();
   const zip=await stage2Test.migration().prepareExport(true);return {bytes:[...zip.bytes],snapshot:repo.snapshot()};},data);
  for(const k of Object.keys(data))assert.deepEqual(original.snapshot[k]?.length??Object.keys(original.snapshot[k]||{}).length>0,original.snapshot[k]?.length??true,'fixture stored: '+k);
  const zipText=JSON.stringify(original.snapshot);for(const w of ['Okonkwo','Zanzibar','secret-token-123'])assert(zipText.includes(w),'fixture really contains '+w);

  const result=scrubBackup(Buffer.from(original.bytes),{secret:Buffer.alloc(32,7)});
  const again=scrubBackup(Buffer.from(original.bytes),{secret:Buffer.alloc(32,7)});
  assert.equal(JSON.stringify(result.exported),JSON.stringify(again.exported),'same key gives the same output');
  const text=JSON.stringify(result.exported.values);
  for(const w of PERSONAL)assert(!text.toLowerCase().includes(w.toLowerCase()),'personal word survived: '+w);
  console.log('PASS no personal word survives ('+result.stats.scrubbed+' of '+result.stats.strings+' strings disguised)');

  const v=result.exported.values,o=original.snapshot;
  assert.equal(v['log:2026-11-02'].length,2);
  for(const i of [0,1])for(const f of ['id','activityId','durationMin','startTime','cost','date'])assert.equal(v['log:2026-11-02'][i][f],o['log:2026-11-02'][i][f],'kept '+f);
  assert.equal(v['log:2026-11-02'][0].note.length,o['log:2026-11-02'][0].note.length,'same length');
  assert.equal(v['visits-v1'][0].timeMode,'activity');assert.deepEqual(v['visits-v1'][0].entryIds,[ids.entry2]);
  assert.equal(v.settings.dayStart,'06:30');assert.equal(v.taxonomy[0].color,'#3a7d44');
  assert.match(v['reference-calendars'][0].url,/^https:\/\/calendar\.example\.invalid\/1\.ics$/);
  const words=(s)=>s.match(/[\p{L}\p{N}]+/gu);
  const relName=v.taxonomy[1].name,noteWords=words(v['cat-notes'][ids.rel].text);
  assert(noteWords.includes(relName),'the same word becomes the same made-up word ("Relationships" in a name and in a note)');
  assert.equal(words(v.taxonomy[1].children[0].name)[1],words(v['log:2026-11-02'][0].note)[1],'"Spirit" matches across collections');
  assert(!('gist-settings' in v));
  const os=require('os'),fs=require('fs'),{spawnSync}=require('child_process'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'scrub-'));
  fs.writeFileSync(path.join(dir,'personal-os-backup.zip'),Buffer.from(original.bytes));
  const cli=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/scrub-backup.mjs'),path.join(dir,'personal-os-backup.zip')],{encoding:'utf8'});
  assert.equal(cli.status,0,cli.stderr);const made=fs.readdirSync(dir).sort();
  assert.deepEqual(made,['personal-os-backup-staging-report.txt','personal-os-backup-staging.json','personal-os-backup.zip']);
  const reportText=fs.readFileSync(path.join(dir,'personal-os-backup-staging-report.txt'),'utf8');assert.match(reportText,/Kept unchanged because they look like codes/);assert.match(reportText,/activity/);
  for(const w of PERSONAL)assert(!fs.readFileSync(path.join(dir,'personal-os-backup-staging.json'),'utf8').toLowerCase().includes(w.toLowerCase()),'CLI output kept '+w);
  fs.rmSync(dir,{recursive:true,force:true});
  console.log('PASS structure, IDs, dates, times, numbers and codes kept; linked names still match; calendar address replaced; the command writes the file and its report');

  await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).click();await page.getByRole('button',{name:'Data & migration',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Data & migration',exact:true});
  await page.getByLabel('Backup file').setInputFiles({name:'staging.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(result.exported))});
  await page.getByTestId('import-preview').waitFor();const open=dialog.getByRole('button',{name:'Open imported workspace',exact:true});assert(await open.isEnabled(),'import accepted');
  const safety=page.waitForEvent('download');await Promise.all([page.waitForNavigation(),open.click()]);await safety;
  await page.locator('.pos-utilities').getByRole('button',{name:'Settings'}).waitFor();
  const imported=await page.evaluate(()=>stage2Test.repository.snapshot());
  for(const k of Object.keys(data))assert.deepEqual(imported[k],v[k],'imported unchanged: '+k);
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  console.log('PASS the app imports the disguised file as a new workspace, collection for collection');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
