const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']});
 try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  await page.evaluate(async()=>{
   const h=document.createElement('section');document.body.append(h);
   const content=new Map(),refs=[],calls=[];
   const client={identity:'files-fixture',check(){},fileObject:async(key,file)=>{if(file)content.set(key,file);else return content.get(key);},
    call:async r=>{
     calls.push(r);
     if(r.action==='plan_save')return {revision:1,document:r.document};
     if(r.action==='files_list')return {files:refs.filter(f=>f.versionId===r.versionId&&(f.githubUrl||content.has(f.path)))};
     if(r.action==='files_register'){const f={...r,id:crypto.randomUUID(),path:'object-'+refs.length};refs.push(f);return {path:f.path,available:!!f.githubUrl};}
     throw Error('Unexpected '+r.action);
    }};
   const p=new stage2Test.CompanionPlan(client,'companion',[],h);
   window.calls=calls;p.doc={roots:[],categories:[],goals:[],questions:[],reflections:[],products:[{id:'p',title:'Evidence ledger',currentVersionId:'v1'}],
    productVersions:[{id:'v1',productId:'p',stage:'draft',content:'First draft'},{id:'v2',productId:'p',stage:'critique',content:'Critique',baseVersionId:'v1'}]};
   const a={id:'entry',productId:'p',productStage:'reference',baseVersionId:'v1'};
   p.doc.activities=[a];p.revision=0;p.render=()=>{};window.readerPlan=p;window.PersonalOSSpirit={Runtime:{status:{kind:'server',detail:'Local test model'},chatServer:async(messages,opts)=>{window.supplied={messages,opts};return {content:'The source says test source.'};}}};
   p.workProduct(h,a);p.attachments(h,a);
  });
  const sources=page.locator('details').filter({has:page.locator('summary').getByText('Sources & outputs',{exact:true})});
  await sources.locator('summary').click();
  const buf=Buffer.from('test source');
  await sources.locator('input[type=file]').setInputFiles({name:'source.txt',mimeType:'text/plain',buffer:buf});
  await sources.getByText('File attached.',{exact:true}).waitFor();
  const downloading=page.waitForEvent('download');await sources.getByRole('button',{name:'Download',exact:true}).click();
  const download=await downloading;
  assert.equal(download.suggestedFilename(),'source.txt');assert.deepEqual(await fs.readFile(await download.path()),buf);
  await sources.getByRole('button',{name:'Read with AI'}).click();
  const reader=page.getByRole('dialog',{name:'Read attachment with AI'});
  assert.equal(await reader.getByLabel('Text to supply').inputValue(),'test source');
  await reader.getByLabel('Question for Spirit').fill('Summarize');
  await reader.getByRole('button',{name:'Ask Spirit',exact:true}).click();
  await reader.getByText('The source says test source.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>supplied.opts.tools),false);
  assert.equal(await reader.getByLabel('What Spirit read').textContent(),'Fully read: all 1 part (11 characters).');
  assert.equal(await reader.getByLabel('Excerpt coverage').textContent(),'The cloud companion will see: Whole document (11 characters).');
  assert.equal(await page.evaluate(()=>JSON.parse(supplied.messages[1].content).source.filename),'source.txt');
  await reader.getByRole('button',{name:'Include in this entry’s cloud AI context'}).click();
  await page.waitForFunction(()=>readerPlan.doc.activities[0].aiSources?.length===1);
  await page.waitForTimeout(200);if(await reader.isVisible())throw Error(await reader.getByRole('status').textContent());
  // Saving redraws the complete view; use a stable minimal redraw in this fixture.
  await page.getByText('Work product · linked',{exact:true}).click();
  const version=page.locator('.cp-work-product .cp-record').filter({hasText:'v1 · Draft · current'});
  await version.getByText('Files for this version',{exact:true}).click();
  await version.getByRole('button',{name:'Link GitHub version'}).click();
  const d=page.getByRole('dialog',{name:'Link GitHub version'});
  await d.getByLabel('File name').fill('Ledger.xlsx');
  const href='https://github.com/example/private-repo/blob/'+'1'.repeat(40)+'/Ledger.xlsx';
  await d.getByLabel('GitHub permalink').fill(href);
  await d.getByRole('button',{name:'Link version',exact:true}).click();
  assert.equal(await version.getByRole('link',{name:'Open in GitHub'}).getAttribute('href'),href);
  assert.equal(await sources.getByText('Ledger.xlsx').count(),0);
  assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.action==='files_register').map(c=>[c.activityId,c.versionId])),[['entry',''],['entry','v1']]);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS upload, verified download and exact GitHub version link at '+width+'px');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
