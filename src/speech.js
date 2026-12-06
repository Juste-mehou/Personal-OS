/* Read aloud (v0.9.122).
   The 🔊 beside the microphone in the corner of an editor reads what is selected there, or all of it.
   Nothing read leaves the owner's devices: the voice is Kokoro (82M parameters, Apache 2.0), run inside
   this page from the same transformers.js as the microphone's Whisper, downloaded once after the owner
   says yes and then offline; until then, or when Kokoro cannot run, the device's own built-in voices
   (only those on the device). Sentences are made one after another while the first plays, so reading
   starts after the first sentence. Settings: Spirit › Settings › Read aloud, per device.
   The same speak() serves later features (Anki's review by voice).
   Ready ahead (v0.9.124): when an editor gets the cursor, Kokoro is loaded if it was downloaded before (never
   a download), and when the owner pauses, the first piece the 🔊 would read is made; the 🔊 then plays at
   once. Spirit › Settings › Read aloud says how long the last reading took to start. */
const PersonalOSSpeech=window.PersonalOSSpeech=(()=>{
 const KEY='pos:speech:v1',LAB='pos:speech:lab',IDLE_MS=5*60000,AHEAD_S=12,MAX_CHARS=260;
 const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
 const PHONEMIZER='https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/dist/phonemizer.js';
 const MODEL='onnx-community/Kokoro-82M-v1.0-ONNX',MODEL_MB=92;
 /* Kokoro's voices worth hearing in English (their own grades: A to C). */
 const VOICES=[['af_heart','Heart (American, female)'],['af_bella','Bella (American, female)'],['af_nicole','Nicole (American, female, soft)'],['bf_emma','Emma (British, female)'],
  ['am_michael','Michael (American, male)'],['am_fenrir','Fenrir (American, male)'],['am_puck','Puck (American, male)'],['bm_george','George (British, male)']];
 const DEFAULTS={engine:'kokoro',voice:'af_heart',speed:1,modelReady:false};
 const settings=()=>{try{return {...DEFAULTS,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{return {...DEFAULTS};}};
 const save=patch=>{const s={...settings(),...patch};try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}return s;};
 const lab=()=>{try{return JSON.parse(localStorage.getItem(LAB)||'null');}catch{return null;}};
 const phone=()=>matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<820;
 const here=()=>phone()?'this phone':'this device';
 const canPlay=()=>!!(window.AudioContext||window.webkitAudioContext)&&typeof Worker==='function';
 const hasSystem=()=>typeof speechSynthesis!=='undefined'&&typeof SpeechSynthesisUtterance==='function';
 const enabled=()=>settings().engine!=='off'&&(canPlay()||hasSystem());
 /* WebKit: every browser on an iPhone, and Safari on a Mac. There, transformers.js picks ONNX Runtime's asyncify
    build, and on iOS 26 Safari's compiler makes its memory grow until iOS closes the page and reloads it
    (onnxruntime#26827, WebKit bug 304810); the owner's iPhone did so on 2026-12-05. So on WebKit the models
    run on the plain build, on the processor only (v0.9.132). */
 const webkit=()=>{const ua=navigator.userAgent||'';return /iP(hone|ad|od)/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||(/Safari\//.test(ua)&&!/Chrome|Chromium|Edg|OPR|Firefox|Android/.test(ua));};
 /* A load that stopped the page leaves its mark behind: the next question before a download says so. */
 const MARK='pos:model-loading:kokoro';
 try{const m=JSON.parse(localStorage.getItem(MARK)||'null');if(m&&Date.now()-m.at<6*3600e3){save({lastStop:m});console.info('Reading voice: the page stopped while it was loading last time.',m);}localStorage.removeItem(MARK);}catch{}
 const stopNote=()=>{const l=settings().lastStop;if(!l)return '';return l.plain?' Last time, loading it stopped the page: this device may not have the memory for it.':' Last time, loading it stopped the page; it now loads the lighter way.';};

 /* What is read: the words, without the marks around them (Markdown, cloze braces, links, emoji). */
 function speakable(text){
  return String(text||'').replace(/\{\{c\d+::([\s\S]*?)(?:::[^}]*)?\}\}/g,'$1')
   .replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\bhttps?:\/\/\S+/g,'link')
   .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+•]\s+(?:\[[ xX]\]\s+)?)/gm,'').replace(/(\*\*|__|`+|~~)/g,'')
   .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu,'').replace(/[ \t ]+/g,' ').replace(/ *\n */g,'\n').trim();}
 /* Pieces Kokoro reads well: sentences (not split at "Dr." or "3.5"), a long one cut at a comma or a space. */
 const ABBR=/^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|no|fig|approx|e\.g|i\.e)\.$/i;
 function sentences(par){const out=[],re=/[.!?…]+["'”’)\]]*(?=\s|$)/g;let start=0,m;
  while((m=re.exec(par))){const end=m.index+m[0].length,word=/(\S+)$/.exec(par.slice(start,m.index+1))?.[1]||'';if(ABBR.test(word))continue;const s=par.slice(start,end).trim();if(s)out.push(s);start=end;}
  const rest=par.slice(start).trim();if(rest)out.push(rest);return out;}
 function cut(s){if(s.length<=MAX_CHARS)return [s];const out=[];let rest=s;
  while(rest.length>MAX_CHARS){const head=rest.slice(0,MAX_CHARS);let at=Math.max(head.lastIndexOf(', '),head.lastIndexOf('; '),head.lastIndexOf(': '),head.lastIndexOf(' — '));
   if(at<MAX_CHARS/3)at=head.lastIndexOf(' ');if(at<1)at=MAX_CHARS-1;out.push(rest.slice(0,at+1).trim());rest=rest.slice(at+1).trim();}
  if(rest)out.push(rest);return out;}
 /* The first piece is kept short (a clause), so the first sound comes sooner; the rest are made while it plays. */
 function pieces(text){const out=speakable(text).split(/\n+/).flatMap(sentences).flatMap(cut).filter(p=>/[\p{L}\p{N}]/u.test(p));
  if(out[0]?.length>90){const head=out[0].slice(0,90),at=Math.max(head.lastIndexOf(', '),head.lastIndexOf('; '),head.lastIndexOf(': '));if(at>=30)out.splice(0,1,out[0].slice(0,at+1),out[0].slice(at+2));}
  return out;}

 /* Kokoro. This function runs inside a worker (its text is the worker's code), or on the page if a worker cannot.
    Text to phonemes (eSpeak NG through phonemizer.js) to Kokoro's tokens, then the model with the voice's style.
    The normalisation and phoneme fixes follow kokoro-js (Apache 2.0); the vocabulary is Kokoro's own config. */
 function core(){
  const VOCAB={';':1,':':2,',':3,'.':4,'!':5,'?':6,'—':9,'…':10,'"':11,'(':12,')':13,'“':14,'”':15,' ':16,'̃':17,'ʣ':18,'ʥ':19,'ʦ':20,'ʨ':21,'ᵝ':22,'ꭧ':23,
   A:24,I:25,O:31,Q:33,S:35,T:36,W:39,Y:41,'ᵊ':42,a:43,b:44,c:45,d:46,e:47,f:48,h:50,i:51,j:52,k:53,l:54,m:55,n:56,o:57,p:58,q:59,r:60,s:61,t:62,u:63,v:64,w:65,x:66,y:67,z:68,
   'ɑ':69,'ɐ':70,'ɒ':71,'æ':72,'β':75,'ɔ':76,'ɕ':77,'ç':78,'ɖ':80,'ð':81,'ʤ':82,'ə':83,'ɚ':85,'ɛ':86,'ɜ':87,'ɟ':90,'ɡ':92,'ɥ':99,'ɨ':101,'ɪ':102,'ʝ':103,'ɯ':110,'ɰ':111,
   'ŋ':112,'ɳ':113,'ɲ':114,'ɴ':115,'ø':116,'ɸ':118,'θ':119,'œ':120,'ɹ':123,'ɾ':125,'ɻ':126,'ʁ':128,'ɽ':129,'ʂ':130,'ʃ':131,'ʈ':132,'ʧ':133,'ʊ':135,'ʋ':136,'ʌ':138,'ɣ':139,
   'ɤ':140,'χ':142,'ʎ':143,'ʒ':147,'ʔ':148,'ˈ':156,'ˌ':157,'ː':158,'ʰ':162,'ʲ':164,'↓':169,'→':171,'↗':172,'↘':173,'ᵻ':177};
  const year=w=>{if(w.includes('.'))return w;
   if(w.includes(':')){const [h,m]=w.split(':').map(Number);return m===0?`${h} o'clock`:m<10?`${h} oh ${m}`:`${h} ${m}`;}
   const y=parseInt(w.slice(0,4),10);if(y<1100||y%1000<10)return w;const hi=w.slice(0,2),lo=parseInt(w.slice(2,4),10),s=w.endsWith('s')?'s':'';
   if(y%1000>=100&&y%1000<=999){if(lo===0)return `${hi} hundred${s}`;if(lo<10)return `${hi} oh ${lo}${s}`;}return `${hi} ${lo}${s}`;};
  const money=w=>{const unit=w[0]==='$'?'dollar':'pound',v=w.slice(1);if(isNaN(Number(v)))return `${v} ${unit}s`;
   if(!v.includes('.'))return `${v} ${unit}${v==='1'?'':'s'}`;const [a,b]=v.split('.'),c=parseInt(b.padEnd(2,'0'),10);
   return `${a} ${unit}${a==='1'?'':'s'} and ${c} ${w[0]==='$'?(c===1?'cent':'cents'):(c===1?'penny':'pence')}`;};
  const point=w=>{const [a,b]=w.split('.');return `${a} point ${b.split('').join(' ')}`;};
  const normal=t=>t.replace(/[‘’]/g,"'").replace(/«/g,'“').replace(/»/g,'”').replace(/[“”]/g,'"').replace(/\(/g,'«').replace(/\)/g,'»')
   .replace(/[^\S \n]/g,' ').replace(/  +/g,' ').replace(/(?<=\n) +(?=\n)/g,'')
   .replace(/\bD[Rr]\.(?= [A-Z])/g,'Doctor').replace(/\b(?:Mr\.|MR\.(?= [A-Z]))/g,'Mister').replace(/\b(?:Ms\.|MS\.(?= [A-Z]))/g,'Miss').replace(/\b(?:Mrs\.|MRS\.(?= [A-Z]))/g,'Mrs')
   .replace(/\betc\.(?! [A-Z])/gi,'etc').replace(/\b(y)eah?\b/gi,"$1e'a")
   .replace(/\d*\.\d+|\b\d{4}s?\b|(?<!:)\b(?:[1-9]|1[0-2]):[0-5]\d\b(?!:)/g,year).replace(/(?<=\d),(?=\d)/g,'')
   .replace(/[$£]\d+(?:\.\d+)?(?: hundred| thousand| (?:[bm]|tr)illion)*\b|[$£]\d+\.\d\d?\b/gi,money).replace(/\d*\.\d+/g,point)
   .replace(/(?<=\d)-(?=\d)/g,' to ').replace(/(?<=\d)S/g,' S').replace(/(?<=[BCDFGHJ-NP-TV-Z])'?s\b/g,"'S").replace(/(?<=X')S\b/g,'s')
   .replace(/(?:[A-Za-z]\.){2,} [a-z]/g,m=>m.replace(/\./g,'-')).replace(/(?<=[A-Z])\.(?=[A-Z])/gi,'-').trim();
  const PUNCT=/(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;
  let lib=null,model=null,phon=null,device='',id='',lab=null;const voices=new Map();
  async function phonemes(text,british){
   const t=normal(text),parts=[];let at=0;for(const m of t.matchAll(PUNCT)){if(at<m.index)parts.push([false,t.slice(at,m.index)]);if(m[0])parts.push([true,m[0]]);at=m.index+m[0].length;}
   if(at<t.length)parts.push([false,t.slice(at)]);
   const said=(await Promise.all(parts.map(async([punct,s])=>punct?s:(await phon(s,british?'en':'en-us')).join(' ')))).join('');
   let p=said.replace(/kəkˈoːɹoʊ/g,'kˈoʊkəɹoʊ').replace(/kəkˈɔːɹəʊ/g,'kˈəʊkəɹəʊ').replace(/ʲ/g,'j').replace(/r/g,'ɹ').replace(/x/g,'k').replace(/ɬ/g,'l')
    .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g,' ').replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g,'z');
   if(!british)p=p.replace(/(?<=nˈaɪn)ti(?!ː)/g,'di');return p.trim();}
  async function style(name){
   if(voices.has(name))return voices.get(name);
   const url=lab?.remoteHost?lab.remoteHost+id+'/voices/'+name+'.bin':'https://huggingface.co/'+id+'/resolve/main/voices/'+name+'.bin';
   let bytes=null,cache=null;try{cache=await caches.open('kokoro-voices');const hit=await cache.match(url);if(hit)bytes=await hit.arrayBuffer();}catch{}
   if(!bytes){const r=await fetch(url);if(!r.ok)throw new Error('the voice '+name+' could not be downloaded ('+r.status+')');bytes=await r.arrayBuffer();try{await cache?.put(url,new Response(bytes.slice(0)));}catch{}}
   const v=new Float32Array(bytes);voices.set(name,v);return v;}
  return {
   async load({libUrl,phonemizerUrl,model:modelId,lab:l,gpu,plain},progress){
    if(model)return device;lab=l||null;id=modelId;
    lib??=await import(libUrl);const {env,StyleTextToSpeech2Model}=lib;
    env.allowLocalModels=false;env.useBrowserCache=true;
    if(lab?.remoteHost){env.remoteHost=lab.remoteHost;env.remotePathTemplate='{model}/';}
    /* On WebKit, ONNX Runtime's plain build (see webkit() in the page). */
    const ort=env.backends.onnx,v=ort.versions?.web,base=lab?.wasmPaths;
    if(plain&&(typeof base==='string'||v)){const at=(typeof base==='string'?base:`https://cdn.jsdelivr.net/npm/onnxruntime-web@${v}/dist/`)+'ort-wasm-simd-threaded';ort.wasm.wasmPaths={mjs:at+'.mjs',wasm:at+'.wasm'};}
    else if(base)ort.wasm.wasmPaths=base;
    /* The graphics chip when asked and there is one (Kokoro's full model, 326 MB, much faster); otherwise
       the processor with the 8-bit model (92 MB). */
    device='wasm';try{if(gpu&&!plain&&!lab?.noGpu&&self.navigator?.gpu&&await self.navigator.gpu.requestAdapter())device='webgpu';}catch{}
    const dtype=lab?.dtype||(device==='webgpu'?'fp32':'q8'),files={};
    model=await StyleTextToSpeech2Model.from_pretrained(modelId,{device,dtype,progress_callback:p=>{
     if(p?.status!=='progress'||!p.total)return;files[p.file]=[p.loaded,p.total];let a=0,b=0;for(const [x,y] of Object.values(files)){a+=x;b+=y;}progress?.(b?a/b:0);}});
    phon??=(await import(phonemizerUrl)).phonemize;
    return device;},
   async run({text,voice,speed}){
    const british=voice[0]==='b',p=await phonemes(text,british),ids=[0];
    for(const ch of p){const t=VOCAB[ch];if(t!==undefined&&ids.length<511)ids.push(t);}ids.push(0);
    const v=await style(voice),at=256*Math.min(Math.max(ids.length-2,0),509),{Tensor}=lib;
    const out=await model({input_ids:new Tensor('int64',BigInt64Array.from(ids.map(BigInt)),[1,ids.length]),style:new Tensor('float32',v.slice(at,at+256),[1,256]),speed:new Tensor('float32',[speed],[1])});
    return {audio:out.waveform.data,rate:24000,phonemes:p};},
   async dispose(){try{await model?.dispose();}catch{}model=null;}};}
 /* Which model this device gets, decided before asking (the size is said): the graphics chip on a computer
    that has one, the processor on a phone (memory) and elsewhere. */
 async function plan(){let gpu=false;if(!phone()&&!webkit()&&!lab()?.noGpu)try{gpu=!!(navigator.gpu&&await navigator.gpu.requestAdapter());}catch{}
  return {gpu,mb:gpu?326:MODEL_MB};}
 const Engine={worker:null,page:null,seq:0,calls:new Map(),device:'',idle:null,loading:null,
  start(){if(this.worker||this.page)return;
   if(lab()?.noWorker){this.page=core();return;}
   try{const src=`const core=(${core.toString()})();self.onmessage=async e=>{const {id,op,args}=e.data;try{const result=await core[op](...(args||[]),v=>self.postMessage({id,progress:v}));if(result?.audio)result.audio=new Float32Array(result.audio);self.postMessage({id,result},result?.audio?[result.audio.buffer]:[]);}catch(err){self.postMessage({id,error:String(err?.message||err)});}};`;
    const w=this.worker=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})),{type:'module'});
    w.onmessage=e=>{const {id,progress,result,error}=e.data,c=this.calls.get(id);if(!c)return;if(progress!=null)return c.progress?.(progress);this.calls.delete(id);error?c.no(new Error(error)):c.ok(result);};
    w.onerror=e=>{const err=new Error(e.message||'the reading voice stopped');for(const c of this.calls.values())c.no(err);this.calls.clear();this.stop();};}
   catch{this.worker=null;this.page=core();}},
  call(op,args=[],progress){
   if(this.page)return this.page[op](...args,progress);
   return new Promise((ok,no)=>{const id=++this.seq;this.calls.set(id,{ok,no,progress});this.worker.postMessage({id,op,args});});},
  ready(){return !!(this.worker||this.page)&&!this.loading;},
  load(progress){if(this.ready())return Promise.resolve(this.device);
   this.loading??=(async()=>{const {gpu}=await plan();this.start();const L=lab()||{},plain=webkit()||!!L.plain,args=[{libUrl:L.libUrl||LIB,phonemizerUrl:L.phonemizerUrl||PHONEMIZER,model:L.model||MODEL,lab:L,gpu:gpu&&!plain,plain}],inWorker=!!this.worker;
    try{localStorage.setItem(MARK,JSON.stringify({at:Date.now(),plain}));}catch{}
    try{
     try{this.device=await this.call('load',args,progress);}
     catch(e){if(!inWorker)throw e;console.info('Reading voice: not in a worker on this device ('+e.message+'); running on the page.');this.stop();this.page=core();this.device=await this.call('load',args,progress);}}
    finally{try{localStorage.removeItem(MARK);}catch{}}
    save({modelReady:true,lastStop:null});this.touch();return this.device;})().finally(()=>{this.loading=null;});
   return this.loading;},
  async run(text,voice,speed){clearTimeout(this.idle);
   try{return await this.call('run',[{text,voice,speed}]);}finally{this.touch();}},
  touch(){clearTimeout(this.idle);this.idle=setTimeout(()=>this.stop(),IDLE_MS);},
  /* Free the memory a while after the last use (phones close pages that hold too much). */
  stop(){clearTimeout(this.idle);try{this.page?.dispose();}catch{}this.page=null;try{this.worker?.terminate();}catch{}this.worker=null;this.loading=null;
   for(const c of this.calls.values())c.no(new Error('stopped'));this.calls.clear();}};

 /* One model run at a time: a reading and a piece made ahead never overlap in the worker. A piece made ahead
    that was dropped (more than eight kept) before its turn is skipped. */
 let chain=Promise.resolve();
 function synth(text,voice,speed,wanted){
  const p=chain.then(()=>wanted&&!wanted()?Promise.reject(new Error('no longer wanted')):Engine.run(text,voice,speed));chain=p.catch(()=>{});return p;}
 /* Is Kokoro's model in this browser's storage? Safari can clear a site's storage; then the next 🔊 asks again
    before downloading. Only looks: never downloads. */
 const Store={async has(){try{const {gpu}=await plan(),L=lab()||{},id=L.model||MODEL,file='onnx/model'+((L.dtype||(gpu?'fp32':'q8'))==='fp32'?'':'_quantized')+'.onnx';
  const url=L.remoteHost?L.remoteHost.replace(/\/?$/,'/')+id+'/'+file:'https://huggingface.co/'+id+'/resolve/main/'+file;
  return !!(await (await caches.open('transformers-cache')).match(url));}catch{return false;}}};
 /* Ready ahead of a 🔊: load Kokoro (only if it was downloaded before), then make the first piece of the text
    the 🔊 would read now. Called by the editor's corner when it gets the cursor and when the owner pauses.
    Nothing while something is read, when the page is hidden, or when reading is set to another voice. */
 /* Pieces made ahead: a few at once (review by voice readies its verdicts, the answer and the next question). */
 const prepared=new Map(),KEEP=8;let warming=null;
 const keyOf=(piece,s)=>s.voice+'|'+s.speed+'|'+piece;
 async function warm(text){
  const s=settings();if(s.engine!=='kokoro'||!s.modelReady||current||!canPlay()||document.hidden||lab()?.noAhead)return false;
  if(!Engine.ready()){
   warming??=(async()=>{if(Engine.loading){await Engine.loading;return true;}if(!(await Store.has())){save({modelReady:false});return false;}await Engine.load();return true;})().catch(()=>false).finally(()=>{warming=null;});
   if(!(await warming))return false;}
  Engine.touch();
  const first=pieces(text||'')[0];if(!first||current)return true;
  const now=settings(),key=keyOf(first,now);if(prepared.has(key)){const p=prepared.get(key);prepared.delete(key);prepared.set(key,p);return true;}
  const p={key};p.audio=synth(first,now.voice,now.speed,()=>prepared.get(key)===p);prepared.set(key,p);
  while(prepared.size>KEEP)prepared.delete(prepared.keys().next().value);
  p.audio.catch(()=>{if(prepared.get(key)===p)prepared.delete(key);});return true;}

 /* The device's own voices, only those on the device (some browsers' voices are a cloud service). */
 function systemVoice(){
  const all=hasSystem()?speechSynthesis.getVoices().filter(v=>/^en([-_]|$)/i.test(v.lang)&&v.localService!==false):[];
  const rank=v=>(/enhanced|premium|natural/i.test(v.name)?4:0)+(/^en[-_]US/i.test(v.lang)?2:0)+(v.default?1:0);
  return all.sort((a,b)=>rank(b)-rank(a))[0]||null;}

 /* Sound out: Web Audio, one buffer per piece, each starting where the last ends. */
 let own=null;
 function context(){
  let c=null;try{c=typeof stage2AudioContext==='function'?stage2AudioContext():null;}catch{}
  if(!c){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;if(!own||own.state==='closed')own=new AC();c=own;}
  try{if(c.state!=='running')c.resume?.().catch(()=>{});}catch{}return c;}
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 let current=null,last=null;

 /* Read text aloud. Call it in the tap that asks for it (a phone plays sound only after a tap).
    onState(state, detail): 'ask' (detail: answer(true|false)), 'loading' (detail: 0..1), 'speaking', 'done', 'error' (detail: message).
    Returns {stop(), done}: done settles when the reading ends, is stopped or fails. */
 function read(text,{onState}={}){
  stop();const parts=pieces(text),job={stopped:false,sources:[],cancel:null};current=job;
  const tell=(state,detail)=>{if(!job.stopped||state==='done')try{onState?.(state,detail);}catch(e){console.warn('Read aloud',e);}};
  const ctx=canPlay()?context():null;
  job.done=(async()=>{
   if(!parts.length){tell('error','Nothing to read here.');return;}
   const s=settings();let use=s.engine==='system'||!ctx?'system':'kokoro';
   if(use==='kokoro'&&!Engine.ready()&&!Engine.loading&&!s.modelReady){
    const {mb}=await plan();if(job.stopped)return;
    const yes=await new Promise(answer=>{job.answer=answer;tell('ask',{answer,mb});});job.answer=null;if(job.stopped)return;if(!yes)use='system';}
   if(use==='system'){
    if(!hasSystem()||!systemVoice())throw new Error(hasSystem()?'This device has no English voice of its own installed.':'This browser cannot read aloud.');
    return say(parts,job,tell);}
   const t0=performance.now(),ahead=prepared.get(keyOf(parts[0],s))||null;job.ahead=ahead;
   let loadMs=0;if(!Engine.ready()){tell('loading',0);await Engine.load(v=>tell('loading',v));loadMs=performance.now()-t0;if(job.stopped)return;}
   let end=0,first=0,made=0,work=0,usedAhead=false;
   for(let i=0;i<parts.length&&!job.stopped;i++){
    while(!job.stopped&&end-ctx.currentTime>AHEAD_S)await sleep(200);
    const t1=performance.now();let r=null;
    if(i===0&&ahead)try{r=await ahead.audio;usedAhead=true;}catch{}
    if(!r){r=await synth(parts[i],s.voice,s.speed);work+=performance.now()-t1;}if(job.stopped)break;
    const buf=ctx.createBuffer(1,r.audio.length,r.rate);buf.copyToChannel(r.audio,0);made+=buf.duration;
    const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
    const at=Math.max(end,ctx.currentTime+0.04);src.start(at);end=at+buf.duration;job.sources.push(src);
    if(i===0){first=performance.now()-t0;tell('speaking');}}
   /* speed: seconds of speech made per second of work; below 1 the reading pauses between sentences. */
   const timed=usedAhead?made-(job.sources[0]?.buffer?.duration||0):made;
   last={engine:'kokoro',device:Engine.device,pieces:parts.length,firstMs:Math.round(first),loadMs:Math.round(loadMs),ahead:usedAhead,seconds:Math.round(made*10)/10,speed:work&&timed>0?Math.round(timed*1000/work*100)/100:null,at:Date.now()};
   save({lastReading:last});
   while(!job.stopped&&ctx.currentTime<end-0.02)await sleep(Math.min(200,(end-ctx.currentTime)*1000));
  })().then(()=>{if(current===job)current=null;if(!job.stopped)tell('done');},e=>{if(current===job)current=null;if(!job.stopped){job.stopped=true;tell('error',String(e?.message||e));}});
  return {stop:()=>halt(job),done:job.done};}
 function say(parts,job,tell){
  const voice=systemVoice();return new Promise(done=>{let i=0;
   job.cancel=()=>{try{speechSynthesis.cancel();}catch{}done();};
   const next=()=>{if(job.stopped||i>=parts.length){last={engine:'system',voice:voice?.name,pieces:parts.length};return done();}
    const u=new SpeechSynthesisUtterance(parts[i++]);u.voice=voice;u.lang=voice.lang;u.rate=settings().speed;u.onend=next;u.onerror=next;speechSynthesis.speak(u);if(i===1)tell('speaking');};
   try{speechSynthesis.cancel();}catch{}next();});}
 function halt(job){if(!job||job.stopped)return;job.stopped=true;try{job.answer?.(false);}catch{}for(const s of job.sources){try{s.stop();}catch{}try{s.disconnect();}catch{}}job.cancel?.();if(current===job)current=null;}
 function stop(){halt(current);}
 /* Speak and wait until it has been said (for features that talk and then listen). */
 const speak=(text,opts)=>read(text,opts).done;

 /* The text of a field: what is selected in it, else all of it. */
 function textOf(el){
  if(!el)return '';
  if(el.isContentEditable){const s=getSelection();if(s.rangeCount&&!s.isCollapsed&&el.contains(s.getRangeAt(0).commonAncestorContainer))return s.toString();return el.innerText||'';}
  const v=el.value||'',a=el.selectionStart,b=el.selectionEnd;return a!=null&&b!=null&&b>a?v.slice(a,b):v;}
 const selected=el=>{if(!el)return false;if(el.isContentEditable){const s=getSelection();return !!(s.rangeCount&&!s.isCollapsed&&el.contains(s.getRangeAt(0).commonAncestorContainer));}return el.selectionEnd>el.selectionStart;};

 /* Spirit › Settings › Read aloud. */
 const node=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))n[k]=v;else if(v!=null&&v!==false)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
 function settingsCard(){
  const s=settings(),label=(text,input,hint)=>node('label',{class:'sp-field'},node('span',{},text),input,hint?node('small',{class:'sp-muted'},hint):null);
  const engine=node('select',{onchange:e=>{save({engine:e.target.value});if(!reading)hear.textContent=hearLabel();try{window.PersonalOSDictation?.refresh?.();}catch{}}},[['kokoro',`Kokoro on ${here()} (downloaded once)`],['system',`${phone()?'This phone':'This device'}'s built-in voice`],['off','Off (no 🔊)']].map(([v,t])=>node('option',{value:v},t)));engine.value=s.engine;
  const voice=node('select',{onchange:e=>save({voice:e.target.value})},VOICES.map(([v,t])=>node('option',{value:v},t)));voice.value=s.voice;
  const speed=node('select',{onchange:e=>save({speed:Number(e.target.value)})},[[0.8,'Slower (0.8×)'],[0.9,'0.9×'],[1,'Normal'],[1.1,'1.1×'],[1.25,'1.25×'],[1.5,'Faster (1.5×)']].map(([v,t])=>node('option',{value:String(v)},t)));speed.value=String(s.speed);
  let reading=null;
  const about=mb=>`Voice on ${here()}: Kokoro, about ${mb} MB, downloaded once${settings().modelReady?' (downloaded)':''}; it reads offline after that.`;
  const stat=node('p',{class:'sp-muted',role:'status'},about(MODEL_MB)),progress=node('progress',{max:1,value:0,hidden:true});
  plan().then(({mb})=>{if(!reading&&stat.textContent===about(MODEL_MB))stat.textContent=about(mb);}).catch(()=>{});
  /* Hear it downloads Kokoro when it is not here yet: the button says so (the size is in the line above). */
  const hearLabel=()=>settings().engine==='kokoro'&&!settings().modelReady&&!Engine.ready()?'Download and hear it':'Hear it';
  const hear=node('button',{type:'button',onclick:()=>{if(reading){reading.stop();return;}
   reading=read('Hello. This is how your notes will sound when I read them aloud.',{onState:(st,d)=>{
    if(st==='ask')return d.answer(true);
    if(st==='loading'){progress.hidden=false;progress.value=d||0;stat.textContent=settings().modelReady?'Loading the voice…':`Getting the voice (once)… ${Math.round((d||0)*100)}%`;}
    else if(st==='speaking'){progress.hidden=true;hear.textContent='Stop';stat.textContent='Reading with '+(last?.engine==='system'||settings().engine==='system'?(systemVoice()?.name||'this device\'s voice'):'Kokoro')+'.';}
    else{progress.hidden=true;reading=null;hear.textContent=hearLabel();if(st==='error')stat.textContent=d;else stat.textContent=settings().modelReady?`Kokoro is ready on ${here()}.`:stat.textContent;}}});}},hearLabel());
  return node('section',{class:'sp-card','data-pos-speech-settings':''},node('h4',{},'Read aloud'),
   node('p',{class:'sp-muted'},'The 🔊 sits beside the microphone in the corner of an editor (long notes and other text boxes). It reads what you selected there, or all of it. Nothing read leaves your devices.'),
   label('Read with',engine),label('Voice',voice,'Kokoro\'s voices. The built-in voice is the one your device offers.'),label('Speed',speed),
   stat,progress,lastLine(),node('div',{class:'sp-actions'},hear));}
 /* "Last reading: the first sound after 0.1 s (made ahead); speech made at 1.3× real time on the processor." */
 function lastLine(){const L=settings().lastReading;if(!L)return null;
  const sec=v=>(v/1000).toFixed(1)+' s',where=L.device==='webgpu'?'on the graphics chip':'on the processor';
  const start=L.ahead?`${sec(L.firstMs)} (its first sentence was made ahead)`:L.loadMs>300?`${sec(L.firstMs)}, ${sec(L.loadMs)} of it loading the voice`:sec(L.firstMs);
  const pace=L.speed?`; speech is made at ${L.speed}× real time ${where}${L.speed<1?', so it pauses between sentences':''}`:'';
  return node('p',{class:'sp-muted','data-pos-speech-last':''},`Last reading: the first sound came after ${start}${pace}.`);}

 return Object.freeze({settings,save,settingsCard,read,speak,stop,textOf,selected,enabled,pieces,
  get reading(){return !!current;},
  /* The last reading: which voice, how many pieces, and for Kokoro how long until the first sound. */
  get last(){return last;},
  warm,webkit,stopNote,
  _test:{core,Engine,speakable,sentences,cut,systemVoice,plan,Store,get prepared(){return [...prepared.values()].pop()||null;}}});
})();
