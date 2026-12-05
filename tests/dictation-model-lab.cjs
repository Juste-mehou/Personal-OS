// Lab check, not in the suite (it needs model files this repository does not carry): the voice model
// in the page, for real. Serves transformers.js, ONNX Runtime's wasm files and a Whisper model from
// local folders, speaks a recording into the fake microphone, and checks the words written in an
// entry's note. Run, for example:
//   DICTATION_LIB_DIR=…/@huggingface/transformers/dist DICTATION_ORT_DIR=…/onnxruntime-web/dist \
//   DICTATION_MODEL_DIR=…/models (holding Xenova/whisper-tiny) DICTATION_SPEECH=speech.wav \
//   DICTATION_EXPECT="ask not what your country" CHROMIUM_PATH=/usr/bin/google-chrome node tests/dictation-model-lab.cjs
const assert=require('assert/strict'),fs=require('fs'),http=require('http'),path=require('path'),{chromium}=require('playwright');
const APP=path.resolve(__dirname,'../dist');
const {DICTATION_LIB_DIR:LIB,DICTATION_ORT_DIR:ORT,DICTATION_MODEL_DIR:MODELS,DICTATION_SPEECH:SPEECH,DICTATION_EXPECT:EXPECT='',DICTATION_MODEL:MODEL='Xenova/whisper-tiny',DICTATION_SECONDS:SECONDS='12'}=process.env;
if(!LIB||!ORT||!MODELS||!SPEECH){console.log('SKIP dictation-model-lab: set DICTATION_LIB_DIR, DICTATION_ORT_DIR, DICTATION_MODEL_DIR and DICTATION_SPEECH');process.exit(0);}
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1)),node('overhead','Overhead','overhead',0)];
const TYPES={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const url=decodeURIComponent(req.url.split('?')[0]),[,area,...rest]=url.split('/'),dir={lib:LIB,ort:ORT,models:MODELS,app:APP}[area];
 const file=dir&&path.join(dir,...rest);
 res.setHeader('Access-Control-Allow-Origin','*');
 if(!file||!file.startsWith(path.resolve(dir))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',TYPES[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+path.resolve(SPEECH)]});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900},permissions:['microphone']}),page=await ctx.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Voice model|Dictation/.test(m.text()))console.log('  page:',m.text());});
  // Served over http, as the app is: there the model runs in a worker (a page opened from a file cannot start one).
  await page.goto(process.env.DICTATION_FILE?'file://'+path.join(APP,'test.html'):base+'/app/test.html');
  const ready=()=>page.waitForFunction(()=>window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
  await page.evaluate(async t=>{stage2Test.app().set('taxonomy',t);await stage2Test.repository.flush();},TAX);await page.reload();await ready();
  await page.evaluate(({base,model})=>{localStorage.setItem('pos:dictation:lab',JSON.stringify({libUrl:base+'/lib/transformers.min.js',wasmPaths:base+'/ort/',remoteHost:base+'/models/',model,dtype:'q8',noGpu:true}));
   localStorage.setItem('pos:dictation:v1',JSON.stringify({engine:'device'}));},{base,model:MODEL});
  // A new Writing entry (saved on pick, v0.9.124), then its note, written on its row (v0.9.125).
  await page.getByRole('button',{name:'+ Add entry'}).click();const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();
  await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.waitFor({state:'detached'});
  const row=page.locator('.pos-entry-row').filter({hasText:'Writing'}).last(),nb=await row.locator('.pos-row-note').boundingBox();await page.mouse.click(nb.x+nb.width-8,nb.y+nb.height/2);
  const note=row.locator('.pos-row-note textarea');await note.waitFor();
  const mic=page.locator('.pos-dict-mic');await mic.waitFor();await mic.click();
  await page.waitForFunction(()=>PersonalOSDictation.state==='recording');
  await page.waitForTimeout(Number(SECONDS)*1000);
  await page.getByRole('button',{name:'Done speaking: write it'}).click();
  await page.waitForFunction(()=>PersonalOSDictation.state==='ask');
  await page.getByRole('button',{name:'Download'}).click();
  const t0=Date.now();
  await page.waitForFunction(()=>PersonalOSDictation.state!=='working'&&PersonalOSDictation.state!=='ask',null,{timeout:180000});
  const state=await page.evaluate(()=>PersonalOSDictation.state),text=await note.inputValue(),msg=await page.locator('.pos-dict-msg').textContent().catch(()=>'');
  const last=await page.evaluate(()=>PersonalOSDictation.last);console.log('  last:',JSON.stringify(last));
  console.log('  state:',state,'| written in',Math.round((Date.now()-t0)/100)/10,'s |',JSON.stringify(text),msg?'| '+msg:'');
  assert.notEqual(state,'error','the model wrote the words: '+msg);
  if(EXPECT)assert.ok(text.toLowerCase().includes(EXPECT.toLowerCase()),'the words are in the note: '+text);
  assert.equal(await page.evaluate(()=>document.activeElement?.tagName),'INPUT','the cursor stays in the note');
  assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('pos:dictation:v1')).modelReady),'the model is remembered as downloaded');
  assert.deepEqual(errors,[]);
  console.log('PASS the voice model in the page writes what was said');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error('FAIL dictation-model-lab:',e.message);process.exit(1);});
