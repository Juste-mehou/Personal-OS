// Lab check, not in the suite (it needs model files this repository does not carry): review by voice with real
// models end to end, except the microphone. Kokoro says answers and ratings; the sound (with room noise before
// and after) goes through the microphone's pause detector and the resampler, Whisper tiny writes it down (the
// smallest Whisper: the phone uses base, the computer large), and the kernel judges it: the answer check, the
// rating words, the code word. Same environment variables as tests/speech-model-lab.cjs. SPEECH_UA=iphone runs it as an
// iPhone's Safari: both models must then load ONNX Runtime's plain build (v0.9.132), and are checked to.
const assert=require('assert/strict'),fs=require('fs'),http=require('http'),path=require('path'),{chromium}=require('playwright');
const APP=path.resolve(__dirname,'../dist');
const {SPEECH_LIB_DIR:LIB,SPEECH_ORT_DIR:ORT,SPEECH_PHONEMIZER_DIR:PHON,SPEECH_MODEL_DIR:MODELS}=process.env;
if(!LIB||!ORT||!PHON||!MODELS){console.log('SKIP voice-review-lab: set SPEECH_LIB_DIR, SPEECH_ORT_DIR, SPEECH_PHONEMIZER_DIR and SPEECH_MODEL_DIR');process.exit(0);}
const TYPES={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json'};
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),[,a,...r]=u.split('/'),d={lib:LIB,ort:ORT,phon:PHON,models:MODELS,app:APP}[a],f=d&&path.join(d,...r);
 res.setHeader('Access-Control-Allow-Origin','*');if(!f||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',TYPES[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res);});
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  const iphone=process.env.SPEECH_UA==='iphone',ua=iphone?'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1':undefined;
  const page=await (await browser.newContext(ua?{userAgent:ua}:{})).newPage();const errors=[],fetched=new Set();page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{const f=r.url().split('/').pop();if(/^ort-wasm/.test(f))fetched.add(f);});
  await page.goto(base+'/app/test.html');await page.waitForFunction(()=>window.PersonalOSSpeech&&window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
  await page.evaluate(base=>{localStorage.setItem('pos:speech:lab',JSON.stringify({libUrl:base+'/lib/transformers.min.js',phonemizerUrl:base+'/phon/phonemizer.js',wasmPaths:base+'/ort/',remoteHost:base+'/models/',model:'kokoro'}));
   localStorage.setItem('pos:dictation:lab',JSON.stringify({libUrl:base+'/lib/transformers.min.js',wasmPaths:base+'/ort/',remoteHost:base+'/models/',model:'Xenova/whisper-tiny',dtype:'q8',noGpu:true}));
   PersonalOSDictation.save({engine:'device',modelReady:true});},base);
  const results=await page.evaluate(async()=>{
   const K=stage2Test.Kernel,E=PersonalOSSpeech._test.Engine;await E.load();
   const hear=async(text,voice='am_michael')=>{const r=await E.run(text,voice,1),R=r.rate,a=r.audio;let seed=5;const noise=n=>Float32Array.from({length:n},()=>{seed=(seed*16807)%2147483647;return 0.003*(seed/2147483647-.5);});
    const sound=new Float32Array(R*0.8+a.length+R*1.2);sound.set(noise(R*0.8));sound.set(a,R*0.8);sound.set(noise(R*1.2),R*0.8+a.length);
    const seg=K.voiceSegmenter(),pieces=[];for(let i=0;i<sound.length;i+=4096)pieces.push(...seg.push(sound.subarray(i,i+4096),R));
    const words=[];for(const p of pieces){const w=await PersonalOSDictation.transcribe(K.voiceResample(p,R,16000),{language:'en'});words.push(w.text);}
    return {pieces:pieces.length,heard:words.join(' ').trim()};};
   const out={answers:[],ratings:[],code:null,wrong:[]};
   for(const [said,answer] of [['Mitochondria.','mitochondria'],['Oxidative phosphorylation.','oxidative phosphorylation'],['Paris.','Paris'],['The ribosome.','ribosome'],['Kigali.','Kigali']]){
    const h=await hear(said);out.answers.push({said,...h,check:K.voiceMatch(h.heard,[answer])});}
   for(const [said,want] of [['Again.',1],['Hard.',2],['Good.',3],['Easy.',4]]){const h=await hear(said);out.ratings.push({said,...h,cmd:K.voiceCommand(h.heard),want});}
   for(const [said,answer] of [['Ribosome.','mitochondria'],['London.','Paris'],['Nairobi.','Kigali']]){const h=await hear(said);out.wrong.push({said,answer,...h,check:K.voiceMatch(h.heard,[answer])});}
   const h=await hear('Mitochondria, final answer.');out.code={...h,end:K.voiceEnd(h.heard,'final answer')};
   return out;});
  for(const a of results.answers)console.log(`  answer "${a.said}": ${a.pieces} piece, Whisper "${a.heard}" → ${a.check.verdict} (${a.check.score})`);
  for(const r of results.ratings)console.log(`  rating "${r.said}": Whisper "${r.heard}" → ${r.cmd?r.cmd.kind+' '+r.cmd.value:'not understood'}`);
  for(const w of results.wrong)console.log(`  wrong answer "${w.said}" for ${w.answer}: Whisper "${w.heard}" → ${w.check.verdict} (${w.check.score})`);
  console.log(`  code word: Whisper "${results.code.heard}" → ${results.code.end?'ends; answer "'+results.code.end.answer+'"':'not heard'}`);
  const right=results.answers.filter(a=>a.check.verdict==='right').length,rated=results.ratings.filter(r=>r.cmd?.kind==='rate'&&r.cmd.value===r.want).length;
  assert.ok(results.answers.every(a=>a.pieces===1),'each answer is one piece');
  assert.ok(results.answers.every(a=>a.check.verdict!=='wrong'),'a right answer, however Whisper tiny heard it, is never called not it');
  assert.ok(right>=3,`answers checked right: ${right}/5`);
  assert.ok(results.wrong.every(w=>w.check.verdict==='wrong'),'a wrong answer is called not it');assert.ok(rated>=3,`ratings understood: ${rated}/4`);assert.ok(results.code.end,'the code word ends the answer');
  console.log('  runtime: '+[...fetched].join(', '));
  if(iphone)assert.ok(fetched.size&&[...fetched].every(f=>!/asyncify|jsep|jspi/.test(f)),'as an iPhone: only the plain runtime build');
  assert.deepEqual(errors,[]);
  console.log(`PASS${iphone?' (as an iPhone, plain runtime)':''} review by voice with real models: ${right}/5 answers right (the rest close, none called not it), 3/3 wrong answers called not it, ${rated}/4 ratings understood, the code word heard`);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error('FAIL voice-review-lab:',e.message);server.close();process.exit(1);});
