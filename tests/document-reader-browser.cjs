// Step 0.1 acceptance: a long file is read completely, never silently truncated.
// Uses the 5.0 architecture document, which v0.9.19 cut off at 12,000 of its 30,283 characters.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const doc=fs.readFileSync(path.resolve(__dirname,'fixtures/architecture-5.0.md'));
const text=doc.toString('utf8');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:850}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  await page.evaluate(()=>{
   const h=document.createElement('section');document.body.append(h);
   const content=new Map(),refs=[];
   const client={identity:'reader-fixture',check(){},fileObject:async(key,file)=>{if(file)content.set(key,file);else return content.get(key);},
    call:async r=>{
     if(r.action==='plan_save')return {revision:1,document:r.document};
     if(r.action==='files_list')return {files:refs.filter(f=>f.versionId===r.versionId&&content.has(f.path))};
     if(r.action==='files_register'){const f={...r,id:crypto.randomUUID(),path:'object-'+refs.length};refs.push(f);return {path:f.path,available:false};}
     throw Error('Unexpected '+r.action);
    }};
   const p=new stage2Test.CompanionPlan(client,'companion',[],h);
   p.doc={roots:[],categories:[],goals:[],questions:[],reflections:[],products:[],productVersions:[],activities:[{id:'entry'}]};
   p.revision=0;p.render=()=>{};window.readerPlan=p;
   // A stand-in model: records exactly which parts each call received, and answers from them.
   window.calls=[];
   const reply=messages=>{const input=JSON.parse(messages[1].content);calls.push({system:messages[0].content,input});
    if(input.notes)return 'From the notes: '+input.notes.map(n=>n.notes).join(' | ');
    const seen=input.parts.map(x=>x.part),last=input.parts.find(x=>x.part===x.of);
    if(/extract every fact/i.test(messages[0].content))return last?'Part '+last.part+': '+last.text.match(/\| Idempotency \|[^\n]*/)[0]:'NONE';
    return 'Parts seen: '+seen.join(',')+(last?' | '+last.text.match(/Idempotency[^\n]*/)[0]:' | not in these parts');};
   window.PersonalOSSpirit={Runtime:{status:{kind:'server',detail:'Local test model'},
    chatServer:async(messages,opts)=>({content:reply(messages)}),chatBrowser:async messages=>reply(messages)}};
   p.attachments(h,p.doc.activities[0]);
  });
  const sources=page.locator('details').filter({has:page.locator('summary').getByText('Sources & outputs',{exact:true})});
  await sources.locator('summary').click();
  await sources.locator('input[type=file]').setInputFiles({name:'architecture-5.0.md',mimeType:'text/markdown',buffer:doc});
  await sources.getByText('File attached.',{exact:true}).waitFor();
  await sources.getByRole('button',{name:'Read with AI'}).click();
  const reader=page.getByRole('dialog',{name:'Read attachment with AI'});
  // The dialog opens only after the download and checksum check; wait for it before reading lists.
  await reader.getByLabel('Part',{exact:true}).waitFor();
  await reader.getByLabel('Document text').filter({hasText:'Personal OS Companion Architecture'}).waitFor();

  // 1. The whole file is present: 12 lossless parts, and "Whole document" shows every character.
  const options=await reader.getByLabel('Part',{exact:true}).locator('option').allTextContents();
  assert.equal(options.length,13);assert.equal(options[11],'Part 12 of 12 · 12. Technical vocabulary');assert.equal(options[12],'Whole document');
  await reader.getByLabel('Part',{exact:true}).selectOption({label:'Part 12 of 12 · 12. Technical vocabulary'});
  const lastPart=await reader.getByLabel('Document text').textContent();
  assert(lastPart.includes('| Idempotency | Retrying an operation without applying it twice |'));
  assert(lastPart.trimEnd().endsWith(text.trimEnd().slice(-60)));
  await reader.getByLabel('Part',{exact:true}).selectOption('all');
  assert.equal(await reader.getByLabel('Document text').textContent(),text);
  assert.equal(await page.evaluate(()=>typeof stage2Test.DocumentReader.split),'function');

  // 2. A question about the last section, answered from the last part (relevance mode).
  await reader.getByLabel('Question for Spirit').fill('In the technical vocabulary at the end, what does idempotency mean?');
  await reader.getByLabel('How Spirit reads').selectOption('relevant');
  await reader.getByRole('button',{name:'Ask Spirit',exact:true}).click();
  await reader.getByLabel('What Spirit read').filter({hasText:'read'}).waitFor();
  const answer=await reader.getByLabel('Spirit answer').textContent();
  assert(answer.includes('Retrying an operation without applying it twice'),answer);
  const manifest=await reader.getByLabel('What Spirit read').textContent();
  assert.match(manifest,/^Partly read: parts? [0-9, –]*12 of 12, chosen as the most relevant/);
  let calls=await page.evaluate(()=>calls.splice(0));
  assert.equal(calls.length,1);assert(calls[0].input.parts.some(x=>x.part===12));
  assert.equal(calls[0].input.source.totalCharacters,text.length);assert.equal(calls[0].input.source.totalParts,12);

  if(process.env.SHOTS)await reader.screenshot({path:process.env.SHOTS+'/reader-answer-'+width+'.png'});
  // 3. Whole-document mode reads every part in passes, then answers from the notes.
  await reader.getByLabel('How Spirit reads').selectOption('full');
  await reader.getByRole('button',{name:'Ask Spirit',exact:true}).click();
  await reader.getByLabel('What Spirit read').filter({hasText:'Fully read'}).waitFor();
  calls=await page.evaluate(()=>calls.splice(0));
  const passes=calls.filter(c=>c.input.parts);
  assert.deepEqual(passes.flatMap(c=>c.input.parts.map(x=>x.part)),[1,2,3,4,5,6,7,8,9,10,11,12]);
  assert(passes.every(c=>c.input.parts.reduce((k,x)=>k+x.text.length,0)<=18000));
  assert.equal(passes.map(c=>c.input.parts.map(x=>x.text).join('')).join(''),text);
  assert(calls.at(-1).input.notes.some(n=>n.notes.includes('Idempotency')));
  assert.equal(await reader.getByLabel('What Spirit read').textContent(),'Fully read: all 12 parts (30,283 characters) in '+passes.length+' passes plus a final answer.');
  assert((await reader.getByLabel('Spirit answer').textContent()).includes('Idempotency'));

  // 4. The small in-browser model reads in smaller passes; still every part.
  await page.evaluate(()=>{PersonalOSSpirit.Runtime.status={kind:'browser',detail:'In this browser · test'};});
  await reader.getByRole('button',{name:'Ask Spirit',exact:true}).click();
  await page.waitForFunction(()=>calls.length&&calls.at(-1).input.notes);
  calls=await page.evaluate(()=>calls.splice(0));
  const small=calls.filter(c=>c.input.parts);
  assert(small.length>passes.length);assert(small.every(c=>c.input.parts.reduce((k,x)=>k+x.text.length,0)<=5000||c.input.parts.length===1));
  assert.deepEqual(small.flatMap(c=>c.input.parts.map(x=>x.part)),[1,2,3,4,5,6,7,8,9,10,11,12]);

  // 5. Cloud excerpts state exactly what they cover.
  assert.equal(await reader.getByLabel('Excerpt coverage').textContent(),'The cloud companion will see: Part 1 of 12 (characters 1–2,333 of 30,283).');
  await reader.getByLabel('Part',{exact:true}).selectOption({label:'Part 12 of 12 · 12. Technical vocabulary'});
  await reader.getByRole('button',{name:'Use the part shown above'}).click();
  assert.match(await reader.getByLabel('Excerpt coverage').textContent(),/^The cloud companion will see: Part 12 of 12 \(characters 28,709–30,283 of 30,283\)\.$/);
  if(process.env.SHOTS)await reader.screenshot({path:process.env.SHOTS+'/reader-cloud-'+width+'.png'});
  await reader.getByRole('button',{name:'Include in this entry’s cloud AI context'}).click();
  await page.waitForFunction(()=>readerPlan.doc.activities[0].aiSources?.length===1);
  const saved=await page.evaluate(()=>readerPlan.doc.activities[0].aiSources[0]);
  assert.equal(saved.selection,'Part 12 of 12 (characters 28,709–30,283 of 30,283)');assert(saved.text.includes('Idempotency'));

  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS whole 30,283-character document available; last-section question answered from part 12; full pass reads all 12 parts ('+passes.length+' server passes, '+small.length+' browser passes); cloud coverage stated at '+width+'px');
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
