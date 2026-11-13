// Documents and links with an answer (v0.9.38), with a stand-in backend: a document is uploaded to
// the companion's private files on the entry the question is linked to (and verified), a text file
// is also put in that entry's AI context so the companion reads it, a PDF is kept but marked as not
// readable yet, links go with the answer; a question with no linked entry refuses documents.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const U='11111111-1111-4111-8111-111111111111',C='22222222-2222-4222-8222-222222222222',A='33333333-3333-4333-8333-333333333333';
const plan=()=>({revision:4,document:{roots:[],categories:[],goals:[],activities:[{id:A,title:'Evidence ledger',date:'2026-11-10',start:'09:00',duration:60}],
 questions:[{id:'q1',title:'Which documents prove the filing date?',kind:'owner',status:'open',blocking:true,activityIds:[A]},{id:'q2',title:'Any preference for the cover page?',kind:'owner',status:'open'}]}});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[],objects=new Map(),registered=[];let saved=plan(),n=0;page.on('pageerror',x=>errors.push(x.message));
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url(),req=r.request();
   if(u.includes('/storage/v1/object/')){const p=u.split('pos-companion-files/')[1];if(req.method()==='POST'){const body=req.postDataBuffer(),i=body.indexOf(Buffer.from('\r\n\r\n',),body.indexOf('filename="file"'));const end=body.lastIndexOf(Buffer.from('\r\n--'));objects.set(p,body.subarray(i+4,end));return r.fulfill({json:{Key:p}});}
    return r.fulfill({body:objects.get(p)||Buffer.alloc(0),contentType:'application/octet-stream'});}
   const q=req.postDataJSON()?.p_request||{};
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:C,config:{name:'Legal',timezone:'America/New_York'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save')saved={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:structuredClone(saved)});}
   if(u.endsWith('/rpc/pos_companion_files_v1')&&q.action==='files_register'){registered.push(q);const id=['44444444-4444-4444-8444-44444444444','55555555-5555-4555-8555-55555555555'][n++%2]+'4',path=U+'/'+C+'/'+id;return r.fulfill({json:{path,available:objects.has(path)}});}
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{day_start:'06:30'},runs:[]}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);await page.evaluate(()=>{PersonalOSSpirit.memory.foldAll=true;});
  await page.evaluate(U=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:U}};},U);
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell');await shell.locator('.sp-question').nth(1).waitFor();
  const card=shell.locator('.sp-question',{hasText:'Which documents prove the filing date?'});
  await card.getByLabel('Attach documents to your answer').setInputFiles([{name:'receipt-notes.md',mimeType:'text/markdown',buffer:Buffer.from('# I-140 receipt\nReceipt IOE0912345678, received 2026-03-20.')},{name:'notice.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fake')}]);
  await card.getByLabel('Link to give with your answer').fill('https://egov.uscis.gov/casestatus');await card.getByRole('button',{name:'Add link'}).click();
  assert.deepEqual(await card.locator('.sp-chip').allTextContents(),['📄 receipt-notes.md✕','📄 notice.pdf✕','🔗 https://egov.uscis.gov/casestatus✕']);
  await card.getByRole('textbox',{name:/Your answer/}).fill('The receipt notice and my notes are attached.');
  await card.getByRole('button',{name:'Share answer',exact:true}).click();await page.getByText('Answer sent to Legal.').waitFor();
  assert.deepEqual(registered.map(r=>[r.activityId,r.filename]),[[A,'receipt-notes.md'],[A,'notice.pdf']]);assert.equal(objects.size,2,'both uploaded');
  const q=saved.document.questions.find(x=>x.id==='q1');assert.equal(q.status,'validated');
  assert.equal(q.answer,'The receipt notice and my notes are attached.\n\nDocuments attached to "Evidence ledger": receipt-notes.md, notice.pdf (its text could not be read: PDF reading works in the hosted app, not in a downloaded copy of it.)\n\nLinks: https://egov.uscis.gov/casestatus');
  const src=saved.document.activities[0].aiSources;assert.equal(src.length,1);assert.equal(src[0].filename,'receipt-notes.md');assert.match(src[0].text,/IOE0912345678/);assert.match(src[0].selection,/attached to your answer/);
  // A question with no linked entry cannot take a document.
  const other=shell.locator('.sp-question',{hasText:'Any preference for the cover page?'});
  await other.getByLabel('Attach documents to your answer').setInputFiles([{name:'cover.txt',mimeType:'text/plain',buffer:Buffer.from('plain')}]);
  await other.getByRole('textbox',{name:/Your answer/}).fill('Plain.');await other.getByRole('button',{name:'Share answer',exact:true}).click();
  await other.getByText('This question is not linked to an entry, so a document cannot be attached to it yet. Add a link instead.').waitFor();
  assert.equal(saved.document.questions.find(x=>x.id==='q2').status,'open');
  await shell.getByRole('button',{name:'Activity'}).click();await shell.getByText('Sent your answer to Legal: "Which documents prove the filing date?", 2 documents, 1 link').waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS documents and links with an answer: uploaded to the linked entry and verified, text files put in its AI context, other files kept and marked, links given; no documents without a linked entry');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
