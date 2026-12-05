// Lab check, not in the suite (it needs model files this repository does not carry): the reading voice
// (Kokoro) in the page, for real, judged by ear the only way a test can: Whisper writes down what Kokoro
// said, and the words must match. Serves transformers.js, ONNX Runtime's wasm files, phonemizer.js, Kokoro
// (q8, with its voices) and Whisper from local folders. Reports how long the first sentence takes and how
// fast speech is made (seconds of speech per second of work). Run, for example:
//   SPEECH_LIB_DIR=…/@huggingface/transformers/dist SPEECH_ORT_DIR=…/onnxruntime-web/dist \
//   SPEECH_PHONEMIZER_DIR=…/phonemizer/dist SPEECH_MODEL_DIR=…/models (kokoro/ with config.json,
//   onnx/model_quantized.onnx, voices/af_heart.bin; Xenova/whisper-tiny) CHROMIUM_PATH=/usr/bin/google-chrome \
//   node tests/speech-model-lab.cjs        (SPEECH_ISOLATED=1 serves the page cross-origin isolated: threads)
const assert=require('assert/strict'),fs=require('fs'),http=require('http'),path=require('path'),{chromium}=require('playwright');
const APP=path.resolve(__dirname,'../dist');
const {SPEECH_LIB_DIR:LIB,SPEECH_ORT_DIR:ORT,SPEECH_PHONEMIZER_DIR:PHON,SPEECH_MODEL_DIR:MODELS,SPEECH_ISOLATED:ISOLATED,SPEECH_VOICE:VOICE='af_heart'}=process.env;
if(!LIB||!ORT||!PHON||!MODELS){console.log('SKIP speech-model-lab: set SPEECH_LIB_DIR, SPEECH_ORT_DIR, SPEECH_PHONEMIZER_DIR and SPEECH_MODEL_DIR');process.exit(0);}
const TEXT=['The mitochondria makes most of the energy a cell uses.','Call the plumber tomorrow at 9:30, before the meeting with Dr. Smith.','In 1984 the price was $3.50, and it rose by 12 percent.'];
const TYPES={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const url=decodeURIComponent(req.url.split('?')[0]),[,area,...rest]=url.split('/'),dir={lib:LIB,ort:ORT,phon:PHON,models:MODELS,app:APP}[area];
 const file=dir&&path.join(dir,...rest);
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
 if(ISOLATED){res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');}
 if(!file||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',TYPES[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);});
const words=s=>s.toLowerCase().replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(Boolean);
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 try{
  const page=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Reading voice|Voice model/.test(m.text()))console.log('  page:',m.text());});
  await page.goto(base+'/app/test.html');
  const ready=()=>page.waitForFunction(()=>window.PersonalOSSpeech&&window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
  await page.evaluate(({base,voice})=>{
   localStorage.setItem('pos:speech:lab',JSON.stringify({libUrl:base+'/lib/transformers.min.js',phonemizerUrl:base+'/phon/phonemizer.js',wasmPaths:base+'/ort/',remoteHost:base+'/models/',model:'kokoro'}));
   localStorage.setItem('pos:speech:v1',JSON.stringify({engine:'kokoro',voice}));
   localStorage.setItem('pos:dictation:lab',JSON.stringify({libUrl:base+'/lib/transformers.min.js',wasmPaths:base+'/ort/',remoteHost:base+'/models/',model:'Xenova/whisper-tiny',dtype:'q8',noGpu:true}));},{base,voice:VOICE});
  console.log('  cross-origin isolated:',await page.evaluate(()=>crossOriginIsolated),'| threads:',await page.evaluate(()=>navigator.hardwareConcurrency));
  const load=await page.evaluate(async()=>{const t0=performance.now();const device=await PersonalOSSpeech._test.Engine.load();return {device,ms:Math.round(performance.now()-t0),worker:!!PersonalOSSpeech._test.Engine.worker};});
  console.log('  Kokoro loaded:',JSON.stringify(load));
  await page.evaluate(()=>PersonalOSDictation._test.Engine.load());
  for(const text of TEXT){
   const r=await page.evaluate(async({text,voice})=>{const E=PersonalOSSpeech._test.Engine,t0=performance.now(),r=await E.run(text,voice,1),ms=performance.now()-t0,a=r.audio;
    // Whisper wants 16 kHz: average every 1.5 samples of Kokoro's 24 kHz.
    const out=new Float32Array(Math.floor(a.length/1.5));for(let i=0;i<out.length;i++){const x=i*1.5,j=Math.floor(x),f=x-j;out[i]=a[j]*(1-f)+(a[j+1]||0)*f;}
    let peak=0;for(const v of a)peak=Math.max(peak,Math.abs(v));
    const w=await PersonalOSDictation._test.Engine.run(out);return {ms:Math.round(ms),seconds:a.length/r.rate,peak,heard:w.text,phonemes:r.phonemes};},{text,voice:VOICE});
   const want=words(text),got=new Set(words(r.heard)),hit=want.filter(w=>got.has(w)).length;
   console.log(`  "${text}"\n    ${r.seconds.toFixed(2)} s of speech in ${r.ms} ms (${(r.seconds*1000/r.ms).toFixed(2)}× real time) | peak ${r.peak.toFixed(2)}\n    phonemes: ${r.phonemes}\n    Whisper heard: "${r.heard.trim()}" (${hit}/${want.length} words)`);
   assert.ok(r.peak>0.05,'Kokoro made sound');assert.ok(hit/want.length>=0.6,'Whisper hears most of the words Kokoro said');}
  // The whole path, as the 🔊 uses it: pieces, the first sound after the first piece, the end.
  const flow=await page.evaluate(()=>new Promise(ok=>{const seen=[];const r=PersonalOSSpeech.read('First sentence here. And a second one, a little longer than the first.',{onState:s=>{seen.push(s);if(s==='done'||s==='error')ok({seen,last:PersonalOSSpeech.last});}});}));
  console.log('  read():',JSON.stringify(flow));assert.deepEqual(flow.seen,['speaking','done']);assert.equal(flow.last.pieces,2);
  // Ready ahead (v0.9.124): the first sound after a 🔊 with nothing loaded, then with the voice readied as an editor does.
  const start=await page.evaluate(async()=>{const S=PersonalOSSpeech,E=S._test.Engine,text='The idea is simple. Then a second sentence follows it.';
   const go=()=>new Promise(ok=>{S.read(text,{onState:st=>{if(st==='done'||st==='error')ok(S.last);}});});
   E.stop();const cold=await go();
   E.stop();await S.warm(text);await S._test.prepared.audio;const ready=await go();
   return {cold:[cold.firstMs,cold.loadMs],ready:[ready.firstMs,ready.ahead]};});
  console.log(`  first sound after 🔊: nothing loaded ${start.cold[0]} ms (${start.cold[1]} ms of it loading); readied ahead ${start.ready[0]} ms (made ahead: ${start.ready[1]})`);
  assert.ok(start.ready[1]&&start.ready[0]<300,'readied ahead, the first sound is immediate');
  assert.deepEqual(errors,[]);
  console.log('PASS Kokoro in the page speaks words that Whisper writes back');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error('FAIL speech-model-lab:',e.message);server.close();process.exit(1);});
