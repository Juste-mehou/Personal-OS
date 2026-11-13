// The Markdown reader and companions' results in Spirit (v0.9.45), with a stand-in backend:
// documents render safely (headings, lists, tables, code, links; no HTML, no javascript: links);
// a run that ended waiting on you is shown with what it needs, and your reply goes into the plan as
// an answered, non-blocking question linked to that entry; new results open in the reader, which
// downloads .md and makes a private link valid 24 hours.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const U='11111111-1111-4111-8111-111111111111',C='22222222-2222-4222-8222-222222222222',A='33333333-3333-4333-8333-333333333333',F='44444444-4444-4444-8444-444444444444';
const table='## Evidence timeline\n\n| Date | Event | Source |\n|---|:---:|---:|\n| 2026-03-14 | I-140 filed | receipt |\n| 2026-03-20 | Notice | **mail** |\n\n- [x] receipt found\n- [ ] biometrics\n\n```\ncode <b>x</b>\n```\n\n<img src=x onerror="window.__xss=1"> [bad](javascript:alert(1)) [good](https://www.uscis.gov/)';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York',acceptDownloads:true}),page=await ctx.newPage(),errors=[],calls=[];let store={revision:3,document:{roots:[{id:'work',name:'Work'}],categories:[],goals:[],questions:[],activities:[{id:A,title:'Work',categoryId:'work',date:'2026-11-10',start:'06:00',duration:60,status:'planned',note:'Build the evidence timeline',result:''}]}};
  page.on('pageerror',x=>errors.push(x.message));const objects=new Map();
  await page.route('https://proj.supabase.co/**',async r=>{const u=r.request().url();let q={};if(u.includes('/rpc/'))q=r.request().postDataJSON()?.p_request||{};calls.push(q.action||u.replace('https://proj.supabase.co',''));
   if(u.includes('/storage/v1/object/sign/'))return r.fulfill({json:{signedURL:'/object/sign/pos-companion-files/'+U+'/'+C+'/'+F+'?token=abc'}});
   if(u.includes('/storage/v1/object/')){const key=u.split('pos-companion-files/')[1];if(r.request().method()==='POST'){const body=r.request().postDataBuffer(),i=body.indexOf(Buffer.from('\r\n\r\n'),body.indexOf('filename="file"')),end=body.lastIndexOf(Buffer.from('\r\n--'));objects.set(key,body.subarray(i+4,end));return r.fulfill({json:{Key:key}});}
    return r.fulfill({body:objects.get(key)||Buffer.alloc(0),contentType:'application/octet-stream'});}
   if(u.endsWith('/rpc/pos_companion_v1'))return r.fulfill({json:{companions:[{id:C,config:{name:'Legal',timezone:'America/New_York'}}]}});
   if(u.endsWith('/rpc/pos_companion_plan_v1')){if(q.action==='plan_save')store={revision:q.expectedRevision+1,document:q.document};return r.fulfill({json:structuredClone(store)});}
   if(u.endsWith('/rpc/pos_companion_files_v1'))return r.fulfill({json:{path:U+'/'+C+'/'+F,available:false}});
   if(u.endsWith('/rpc/pos_companion_work_v1'))return r.fulfill({json:{settings:{enabled:true,day_start:'06:30',daily_cents:500},worker:{ready:true,last_seen:'2026-11-10T13:00:00Z'},todayCents:0,runs:[
    {id:'run-w',state:'waiting_for_owner',activityId:A,updated_at:'2026-11-10T12:50:00Z',checkpoint:{summary:table,handover:'I need the **biometrics appointment date** to finish the timeline.',waitingForOwner:true}},
    {id:'run-c',state:'completed',activityId:A,updated_at:'2026-11-10T11:00:00Z',checkpoint:{summary:'# Draft\n\nAll good.',handover:'Review the draft.'}},
    {id:'run-t',state:'completed',draftDay:'2026-11-11',updated_at:'2026-11-10T07:00:00Z',checkpoint:{summary:'Three tasks for tomorrow.',draft:{reflection:'r',taxonomyProposal:'',activities:[]}}}]}});
   return r.fulfill({status:503,json:{message:'offline in test'}});});
  await page.clock.install({time:new Date('2026-11-10T08:00:00-05:00')});
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);await page.evaluate(()=>{PersonalOSSpirit.memory.foldAll=true;});
  // The renderer alone: structure, and nothing from the text can run.
  const r=await page.evaluate(t=>{const d=PersonalOSMarkdown.render(t);document.body.append(d);return {h:d.querySelector('h3')?.textContent,th:[...d.querySelectorAll('th')].map(x=>x.textContent),td:d.querySelectorAll('td').length,align:d.querySelector('th:nth-child(2)').style.textAlign,bold:d.querySelector('td strong')?.textContent,
   tasks:[...d.querySelectorAll('li input')].map(x=>x.checked),code:d.querySelector('pre code').textContent,img:d.querySelectorAll('img').length,links:[...d.querySelectorAll('a')].map(a=>a.href)};},table);
  assert.deepEqual(r,{h:'Evidence timeline',th:['Date','Event','Source'],td:6,align:'center',bold:'mail',tasks:[true,false],code:'code <b>x</b>',img:0,links:['https://www.uscis.gov/']});
  assert.equal(await page.evaluate(()=>window.__xss),undefined);
  await page.evaluate(U=>{const t=stage2Test.sync.transport;t.config={url:'https://proj.supabase.co',key:'k'};t.session={access_token:'t',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:U}};},U);
  await page.evaluate(()=>PersonalOSSpirit.open('questions'));const shell=page.locator('.sp-shell');
  // Waiting on you: what it needs, formatted; the reply becomes an answered, non-blocking question on that entry.
  const need=shell.locator('.sp-need');await need.waitFor();
  await need.getByText('Legal stopped on "Work" (Build the evidence timeline) on 2026-11-10 and needs you').waitFor();
  assert.equal(await need.locator('.sp-run-text strong').textContent(),'biometrics appointment date');
  await need.getByLabel('Your reply to Legal').fill('The biometrics appointment is on 2026-12-02.');
  await need.getByLabel('Attach documents to your answer').setInputFiles([{name:'appointment.txt',mimeType:'text/plain',buffer:Buffer.from('Biometrics: 2026-12-02 09:30, Alexandria ASC.')}]);
  await need.getByLabel('Link to give with your answer').fill('https://my.uscis.gov/');await need.getByRole('button',{name:'Add link'}).click();
  assert.deepEqual(await need.locator('.sp-chip').allTextContents(),['📄 appointment.txt✕','🔗 https://my.uscis.gov/✕']);
  await need.getByRole('button',{name:'Send reply'}).click();await page.getByText('Reply sent to Legal.').waitFor();
  const q=store.document.questions[0];assert.equal(q.status,'validated');assert.equal(q.blocking,false);
  /* The companion continues with the reply: a task first in its list, after the one that asked. */
  const cont=store.document.activities.find(a=>a.followUpOfEntry===A&&a.continuesQuestion===q.id);assert.ok(cont,'a continue task was added');assert.deepEqual(q.activityIds,[A,cont.id]);
  assert.match(cont.note,/^Continue with the owner's answer\./);assert.match(cont.note,/biometrics appointment is on 2026-12-02/);assert.equal(cont.autoRun,true);assert.equal(cont.result,'');
  assert.equal(store.document.seen?.[0]?.kind,'seen','the reply also counts as seen on every device');assert.equal(q.answer,'The biometrics appointment is on 2026-12-02.\n\nDocuments attached to "Work": appointment.txt\n\nLinks: https://my.uscis.gov/');
  assert.match(store.document.activities[0].aiSources[0].text,/Alexandria ASC/,'the text file is in the entry\'s AI context');
  assert.match(q.title,/^About "Work" \(Build the evidence timeline\) on 2026-11-10: I need the \*\*biometrics appointment date\*\*/);
  // New results open in the reader: formatted table, Download .md, a 24-hour link.
  const res=shell.locator('.sp-result');await res.getByRole('button',{name:'Read'}).click();
  const reader=page.getByRole('dialog',{name:/^Reader: Legal/});await reader.locator('h2',{hasText:'Draft'}).first().waitFor();
  const dl=page.waitForEvent('download');await reader.getByRole('button',{name:'Download .md'}).click();const file=await dl;assert.match(file.suggestedFilename(),/\.md$/);
  await reader.getByRole('button',{name:'Get a link (24 h)'}).click();await reader.getByRole('link',{name:'open'}).waitFor();
  assert.equal(await reader.getByRole('link',{name:'open'}).getAttribute('href'),'https://proj.supabase.co/storage/v1/object/sign/pos-companion-files/'+U+'/'+C+'/'+F+'?token=abc');
  assert(calls.includes('files_register'),'saved privately first');
  await reader.getByRole('button',{name:'Show source'}).click();await reader.locator('.md-reader-source').getByText('# Draft',{exact:false}).waitFor();
  await reader.getByRole('button',{name:'Close'}).click();await res.getByRole('button',{name:'Seen'}).click();assert.equal(await shell.locator('.sp-result').count(),0);
  // Seen is kept in the companion's plan, so another device does not show it either.
  await page.waitForFunction(()=>true);await page.waitForTimeout(300);assert.deepEqual((store.document.seen||[]).map(x=>[x.id,x.kind]),[['run-w','seen'],['run-c','seen']]);
  // A drafted plan can be declined: gone here and on every device.
  const rev=shell.locator('.sp-review[data-kind="tomorrow"]');await rev.getByRole('button',{name:'Decline'}).click();await rev.waitFor({state:'detached'});
  await page.waitForTimeout(300);assert.deepEqual(store.document.seen.at(-1).id,'run-t');assert.equal(store.document.seen.at(-1).kind,'declined');
  await page.evaluate(async()=>{PersonalOSSpirit.memory.later={};await PersonalOSSpirit.refreshQuestions({force:true});PersonalOSSpirit.open('questions');});
  await shell.locator('.sp-q-head').waitFor();assert.equal(await shell.locator('.sp-result').count(),0,'seen on another device');assert.equal(await shell.locator('.sp-need').count(),0);assert.equal(await shell.locator('.sp-review').count(),0,'declined on another device');
  // Questions and documents returned by entry work become plan records once, questions not blocking.
  await page.evaluate(()=>{});
  const run={id:'run-d',state:'completed',activityId:A,updated_at:'2026-11-10T12:55:00Z',checkpoint:{summary:'Built the timeline.',handover:'',questions:[{question:'Which date did biometrics happen?',why:'The timeline needs it.',canInvestigate:false},{question:'Is the 2026-03-14 filing final?',why:'Confirms the start.',canInvestigate:true}],document:{title:'Evidence timeline',markdown:table}}};
  const applied=await page.evaluate(async([run,C])=>{const client=PersonalOSSpirit.companionClient();const saved=await client.call({action:'plan_get',companionId:C});const c={id:C,config:{name:'Legal'}};
   const first=await PersonalOSSpirit.applyRunOutputs(client,c,saved,{runs:[run]});const again=await PersonalOSSpirit.applyRunOutputs(client,c,first,{runs:[run]});
   const busy=await PersonalOSSpirit.applyRunOutputs(client,c,saved,{runs:[run,{id:'x',state:'generating'}]});return {again,busy,doc:first.document};},[run,C]);
  assert.equal(applied.again,null,'once');assert.equal(applied.busy,null,'not while a run is under way');
  const qs=applied.doc.questions.filter(q=>q.sourceRunId==='run-d');assert.deepEqual(qs.map(q=>[q.title,q.kind,q.status,q.blocking,q.activityIds[0]]),[['Which date did biometrics happen?','owner','open',false,A],['Is the 2026-03-14 filing final?','investigable','open',false,A]]);
  assert.match(qs[0].basis,/^The timeline needs it\. \(Asked by AI run run-d\.\)$/);
  const prod=applied.doc.products.find(p=>p.title==='Evidence timeline'),ver=applied.doc.productVersions.find(v=>v.sourceRunId==='run-d:document');
  assert(prod&&ver&&prod.currentVersionId===ver.id&&ver.stage==='draft'&&ver.content===table);assert.equal(applied.doc.activities[0].productId,prod.id,'linked to the entry');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS Markdown reader: tables, lists, code and links render, no HTML or javascript: links; waiting-on-you runs shown, reply (with a document and a link) saved as an answered non-blocking question on the entry; results read, seen on every device, drafted plans declined everywhere, downloaded as .md and shared by a 24-hour private link; questions (not blocking) and documents from entry work become plan records once, never while a run is under way');
  await ctx.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
