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
   once. Spirit › Settings › Read aloud says how long the last reading took to start.
   From the cursor (v0.9.141): with nothing selected, the 🔊 reads from the word at the cursor to the end, as Word
   does (everything when the cursor is at the very start or end). Where Kokoro makes speech slower than it is
   spoken (a phone's processor), a reading waits before each sentence it has to make; so while the owner pauses
   in an editor, the rest of the text from the cursor is made ahead too (prepare, `limit`), and a reading never
   waits for the store between sentences.
   Review by voice on a phone (v0.9.150, docs/Personal_OS_Architecture.md §11.50): kept speech takes a quarter of the
   room (4-bit, as it travels) and what is planned is never swept, so a phone keeps every due card; `live` readings
   ask the server for a piece that is not here, and never use the device's own voice (v0.9.156); `pause` sets
   the break between sentences; a reading whose sound the phone cut (a call, another app) ends and says so. */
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

 /* Dashes and parentheses are read as commas (v0.9.156, the owner's choice after hearing three ways): a parenthesis had
    no pause at all (Kokoro has no sign for how it was sent), nor had " – " or " - ". Not where they are arithmetic or
    a name's own: "10–20", "5 - 3", "p(x)", "word(s)". A line without such marks is left as it is, so what was recorded
    for it still holds (a clip's key is its words). */
 function marks(line){
  if(!/[()—–]|\s--?\s/.test(line))return line;
  return line.replace(/(\p{L})\(s\)/gu,'$1s').replace(/(?<=[\p{L}\p{N}_])\(([^()]*)\)/gu,' $1 ')
   .replace(/\s*—\s*/g,', ').replace(/\s+–\s+|(?<=\p{L})–(?=\p{L})/gu,', ').replace(/(?<=\p{L}{2}["'”’)]*)\s+--?\s+(?=["'“‘(]*\p{L}{2})/gu,', ')
   .replace(/\s*\(\s*/g,', ').replace(/\s*\)\s*/g,', ')
   .replace(/([.!?:;,])\s*,(?=\s|$)/g,'$1').replace(/,\s*(?=[.;:!?])/g,'').replace(/,(?:\s*,)+/g,',').replace(/^[\s,]+/,'').replace(/,\s*$/,'').replace(/[ \t]+/g,' ').trim();}
 /* What is read: the words, without the marks around them (Markdown, cloze braces, links, emoji). */
 function speakable(text){
  return String(text||'').replace(/\{\{c\d+::([\s\S]*?)(?:::[^}]*)?\}\}/g,'$1')
   .replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\bhttps?:\/\/\S+/g,'link')
   .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+•]\s+(?:\[[ xX]\]\s+)?)/gm,'').replace(/(\*\*|__|`+|~~)/g,'')
   .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu,'').split('\n').map(marks).join('\n').replace(/[ \t ]+/g,' ').replace(/ *\n */g,'\n').trim();}
 /* Pieces Kokoro reads well: sentences (not split at "Dr." or "3.5"), a long one cut at a comma or a space. */
 const ABBR=/^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|no|fig|approx|e\.g|i\.e)\.$/i;
 function sentences(par){const out=[],re=/[.!?…]+["'”’)\]]*(?=\s|$)/g;let start=0,m;
  while((m=re.exec(par))){const end=m.index+m[0].length,word=/(\S+)$/.exec(par.slice(start,m.index+1))?.[1]||'';if(ABBR.test(word))continue;const s=par.slice(start,end).trim();if(s)out.push(s);start=end;}
  const rest=par.slice(start).trim();if(rest)out.push(rest);return out;}
 function cut(s){if(s.length<=MAX_CHARS)return [s];const out=[];let rest=s;
  while(rest.length>MAX_CHARS){const head=rest.slice(0,MAX_CHARS);let at=Math.max(head.lastIndexOf(', '),head.lastIndexOf('; '),head.lastIndexOf(': '),head.lastIndexOf(' — '));
   if(at<MAX_CHARS/3)at=head.lastIndexOf(' ');if(at<1)at=MAX_CHARS-1;out.push(rest.slice(0,at+1).trim());rest=rest.slice(at+1).trim();}
  if(rest)out.push(rest);return out;}
 /* The first piece is kept short (a clause), so the first sound comes sooner; the rest are made while it plays.
    Each with what ends it (v0.9.150): a 'line', a 'sentence', or a 'clause' (a long sentence cut). */
 function segments(text){const out=[];
  for(const line of speakable(text).split(/\n+/)){const n=out.length;
   for(const sentence of sentences(line)){const cuts=cut(sentence).filter(p=>/[\p{L}\p{N}]/u.test(p));cuts.forEach((p,i)=>out.push({text:p,end:i<cuts.length-1?'clause':'sentence'}));}
   if(out.length>n)out.at(-1).end='line';}
  const first=out[0];
  if(first?.text.length>90){const head=first.text.slice(0,90),at=Math.max(head.lastIndexOf(', '),head.lastIndexOf('; '),head.lastIndexOf(': '));if(at>=30)out.splice(0,1,{text:first.text.slice(0,at+1),end:'clause'},{text:first.text.slice(at+2),end:first.end});}
  return out;}
 const pieces=text=>segments(text).map(x=>x.text);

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
  /* How long one piece may take before the voice is taken for stuck (v0.9.150): a graphics chip lost when the computer
     slept never answers, and everything after it, the cards prepared ahead included, waited for good. Four minutes
     everywhere (v0.9.151): the owner's laptop took up to 42 s for one sentence on its graphics chip. */
  get limitMs(){return lab()?.limitMs??240e3;},
  load(progress){if(this.ready())return Promise.resolve(this.device);
   this.loading??=(async()=>{const {gpu}=await plan();this.start();const L=lab()||{},plain=webkit()||!!L.plain,args=[{libUrl:L.libUrl||LIB,phonemizerUrl:L.phonemizerUrl||PHONEMIZER,model:L.model||MODEL,lab:L,gpu:gpu&&!plain,plain}],inWorker=!!this.worker;
    try{localStorage.setItem(MARK,JSON.stringify({at:Date.now(),plain}));}catch{}
    try{
     try{this.device=await this.call('load',args,progress);}
     catch(e){if(!inWorker||e.message==='stopped')throw e;console.info('Reading voice: not in a worker on this device ('+e.message+'); running on the page.');this.stop();this.page=core();this.device=await this.call('load',args,progress);}}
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
    that was dropped before its turn is skipped. */
 let chain=Promise.resolve();
 function timely(p,ms){let t=0;return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>{no(new Error('the reading voice did not answer'));Engine.stop();},ms);})]).finally(()=>clearTimeout(t));}
 function synth(text,voice,speed,wanted){
  const p=chain.then(()=>wanted&&!wanted()?Promise.reject(new Error('no longer wanted')):timely(Engine.run(text,voice,speed),Engine.limitMs));chain=p.catch(()=>{});return p;}
 /* Kokoro loaded, or two minutes without progress: then it is stopped and the next time starts afresh. */
 function loadModel(onProgress){let t=0;return new Promise((ok,no)=>{const arm=()=>{clearTimeout(t);t=setTimeout(()=>{no(new Error('the reading voice did not load'));Engine.stop();},120e3);};arm();Engine.load(v=>{arm();onProgress?.(v);}).then(ok,no);}).finally(()=>clearTimeout(t));}
 /* Is Kokoro's model in this browser's storage? Safari can clear a site's storage; then the next 🔊 asks again
    before downloading. Only looks: never downloads. */
 const Store={async has(){try{const {gpu}=await plan(),L=lab()||{},id=L.model||MODEL,file='onnx/model'+((L.dtype||(gpu?'fp32':'q8'))==='fp32'?'':'_quantized')+'.onnx';
  const url=L.remoteHost?L.remoteHost.replace(/\/?$/,'/')+id+'/'+file:'https://huggingface.co/'+id+'/resolve/main/'+file;
  return !!(await (await caches.open('transformers-cache')).match(url));}catch{return false;}}};

 /* The store of finished speech (v0.9.133). What Kokoro says depends only on the words, the voice and the speed,
    so each piece is made once and kept: its key is a hash of the three (and Kokoro's version), so a card whose
    text changes gets a new key, and the old clip, no longer asked for, is swept away. IndexedDB
    ("personal-os-speech"), 24 kHz, 4 bits a sample since v0.9.150 (PersonalOSKernel.voiceClipPack, about 12 kB a
    second; 16-bit before, four times that). Clips not heard for 45 days go; beyond 300 MB the least recently heard
    go; the fixed phrases never do, and what is planned (the cards due, in the order they come) only when the plan
    alone is larger than the room, its end first. Before v0.9.150 the sweep knew no plan: on 2026-12-16 the owner's
    phone took the morning deck first, then 1,600 pieces for the other decks, and to make room deleted the oldest,
    the whole morning deck, minutes before its review. */
 const STORE_MB=300,STALE_DAYS=45,ROOM=()=>(lab()?.storeMb??STORE_MB)*1e6;
 const cyrb=(str,seed)=>{let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;for(let i=0;i<str.length;i++){const c=str.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');};
 const clipKey=(piece,voice,speed)=>{const k='kokoro-82m-v1.0|'+voice+'|'+speed+'|'+piece;return cyrb(k,1)+cyrb(k,2);};
 const toPcm=a=>{const p=new Int16Array(a.length);for(let i=0;i<a.length;i++){const v=a[i];p[i]=v>=1?32767:v<=-1?-32768:Math.round(v*32767);}return p;};
 const toFloat=buf=>{const p=buf instanceof Int16Array?buf:new Int16Array(buf),a=new Float32Array(p.length);for(let i=0;i<p.length;i++)a[i]=p[i]/32768;return a;};
 const pack=(pcm,rate)=>PersonalOSKernel.voiceClipPack(pcm,rate);
 const record=(key,piece,s,bytes,rate,samples,more)=>({key,text:piece.slice(0,120),voice:s.voice,speed:s.speed,rate,format:'ima4',data:bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer,bytes:bytes.byteLength,seconds:Math.round(samples/rate*100)/100,madeAt:Date.now(),usedAt:Date.now(),fixed:false,...more});
 /* A kept clip as sound; null when its bytes are not a whole clip. */
 function soundOf(c){if(c.format!=='ima4')return c.pcm?{audio:toFloat(c.pcm),rate:c.rate}:null;const u=PersonalOSKernel.voiceClipUnpack(new Uint8Array(c.data));return u&&{audio:toFloat(u.pcm),rate:u.rate};}
 /* Let the page do something else, then go on at once. Not a timer: a hidden tab's timers run once a second, then
    once a minute, so packing 2,773 clips would have taken two days in the tab the owner leaves open (v0.9.151). */
 const breathe=()=>new Promise(ok=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();ok();};c.port2.postMessage(0);});
 const RECENT_BYTES=16e6;
 const Clips={db:null,recent:new Map(),recentBytes:0,total:null,rank:new Map(),unsent:new Set(),
  open(){return this.db??=new Promise((ok,no)=>{if(typeof indexedDB==='undefined')return no(new Error('no IndexedDB'));const r=indexedDB.open('personal-os-speech',1);
   r.onupgradeneeded=()=>{const st=r.result.createObjectStore('clips',{keyPath:'key'});st.createIndex('usedAt','usedAt');};
   r.onsuccess=()=>{const db=r.result,lost=()=>{this.db=null;};db.onclose=lost;db.onversionchange=()=>{db.close();lost();};ok(db);};r.onerror=()=>no(r.error);}).catch(e=>{this.db=null;throw e;});},
  /* An iPhone can lose the page's connection to its storage while the app is in the background ("Connection to
     Indexed Database server lost"), or never answer: every clip then looked missing (v0.9.150). So a transaction
     that fails for that, or takes longer than ms, is tried once more on a new connection. */
  async tx(mode,fn,{ms=0,again=true}={}){let t=0;
   try{const db=await this.open(),done=new Promise((ok,no)=>{const t=db.transaction('clips',mode);let out;fn(t.objectStore('clips'),v=>{out=v;});t.oncomplete=()=>ok(out);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error);});
    return await(ms?Promise.race([done,new Promise((_,no)=>{t=setTimeout(()=>no(new DOMException('the storage did not answer','TimeoutError')),ms);})]):done);}
   catch(e){if(!again||!/InvalidState|Unknown|Timeout|connection/i.test((e?.name||'')+' '+(e?.message||'')))throw e;
    const old=this.db;this.db=null;Promise.resolve(old).then(db=>db?.close()).catch(()=>{});return this.tx(mode,fn,{ms,again:false});}
   finally{clearTimeout(t);}},
  async get(key){if(this.recent.has(key))return this.recent.get(key);await this.load([key]);return this.recent.get(key)||null;},
  /* Several at once, in one transaction, into memory; returns those found (v0.9.150: a card of seventeen sentences
     took two transactions a sentence before its first sound). */
  async load(keys){const want=keys.filter(k=>!this.recent.has(k)),old=[];
   if(want.length){const got=[];await this.tx('readonly',st=>{got.length=0;for(const k of want){const r=st.get(k);r.onsuccess=()=>{if(r.result)got.push(r.result);};}},{ms:3000}).catch(()=>{});
    for(const c of got){this.remember(c);if(Date.now()-c.usedAt>20*3600e3)old.push(c.key);}}
   if(old.length)setTimeout(()=>this.mark(old,{usedAt:Date.now()}),3000);
   return keys.filter(k=>this.recent.has(k));},
  /* Read without counting as heard (sending a piece is not hearing it). */
  async peek(key){return this.recent.get(key)||await this.tx('readonly',(st,set)=>{const r=st.get(key);r.onsuccess=()=>set(r.result||null);}).catch(()=>null);},
  remember(c){this.forget(c.key);this.recent.set(c.key,c);this.recentBytes+=c.bytes||0;while(this.recentBytes>RECENT_BYTES&&this.recent.size>48)this.forget(this.recent.keys().next().value);},
  forget(key){const c=this.recent.get(key);if(!c)return;this.recent.delete(key);this.recentBytes-=c.bytes||0;},
  async put(c){this.remember(c);c.shared?this.unsent.delete(c.key):this.unsent.add(c.key);await this.tx('readwrite',st=>{st.put(c);}).catch(()=>{});if(this.total!=null)this.total+=c.bytes;this.added=(this.added||0)+c.bytes;if(this.added>20e6){this.added=0;this.sweep().catch(()=>{});}},
  /* Every clip's size and age, read once over the whole store. A clip the browser can no longer read comes back
     empty (16 of 2,773 on the owner's laptop, 2026-12-16): the first one used to end the pass, so nothing was ever
     swept there (1.3 GB) and its card counted as ready with nothing to play. It is deleted, and made or taken again. */
  async scan(){let list=[],broken=[];
   await this.tx('readonly',st=>{list=[];broken=[];const r=st.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;const v=c.value;
    if(v&&(v.data||v.pcm))list.push({key:v.key,usedAt:v.usedAt||0,bytes:v.bytes||0,fixed:!!v.fixed,shared:!!v.shared});else broken.push(c.primaryKey);c.continue();};});
   if(broken.length){await this.tx('readwrite',st=>{for(const k of broken)st.delete(k);});for(const k of broken)this.forget(k);console.info('Read aloud: '+broken.length+' kept clips could not be read and were removed.');}
   this.total=list.reduce((n,c)=>n+c.bytes,0);this.unsent=new Set(list.filter(c=>!c.shared).map(c=>c.key));return list;},
  /* Once per page, before the store is trusted to say what it has. */
  mend(){return this.mended??=this.scan().catch(()=>null);},
  async keys(){await this.mend();return new Set(await this.tx('readonly',(st,set)=>{const r=st.getAllKeys();r.onsuccess=()=>set(r.result);}).catch(()=>[]));},
  async stats(){const list=await this.scan().catch(()=>[]);return {count:list.length,bytes:list.reduce((n,c)=>n+c.bytes,0),fixed:list.filter(c=>c.fixed).length};},
  /* What is planned, in order (the keys of every piece the cards due will say): the sweep leaves it. */
  plan(keys){this.rank=new Map([...keys].map((k,i)=>[k,i]));},
  /* Every card there is (v0.9.156): its recording is never too old, only a card changed or deleted lets it go. */
  known:null,
  /* Is there room for more of the plan? Sweeps first when there is not. */
  async room(){const cap=ROOM();await this.mend();if(this.total<cap*0.95)return true;await this.sweep();return this.total<cap*0.95;},
  /* What was not heard for 45 days; then, when over the cap, the least recently heard that is not planned, down to
     80% of it; then, only while still over the cap, the end of the plan. */
  async sweep(cap=ROOM()){const list=(await this.scan()).sort((a,b)=>a.usedAt-b.usedAt);let total=this.total;
   const drop=[],stale=Date.now()-STALE_DAYS*864e5,go=c=>{drop.push(c.key);total-=c.bytes;},over=total>cap;
   for(const c of list)if(!c.fixed&&!this.rank.has(c.key)&&(c.usedAt<stale&&!this.known?.has(c.key)||over&&total>cap*0.8))go(c);
   if(total>cap)for(const c of list.filter(c=>!c.fixed&&this.rank.has(c.key)).sort((a,b)=>this.rank.get(b.key)-this.rank.get(a.key))){if(total<=cap)break;go(c);}
   if(drop.length)await this.tx('readwrite',st=>{for(const k of drop)st.delete(k);});for(const k of drop)this.forget(k);this.total=total;return drop.length;},
  /* Clips kept as 16-bit sound (before v0.9.150) packed in place, one at a time; once per device. */
  async compact({cancel,pause}={}){let n=0;
   for(const key of await this.keys()){while(!cancel?.()&&pause?.())await sleep(500);if(cancel?.())return {packed:n,done:false};
    const c=await this.tx('readonly',(st,set)=>{const r=st.get(key);r.onsuccess=()=>set(r.result||null);}).catch(()=>null);if(!c?.pcm||c.format==='ima4')continue;
    const {pcm,...rest}=c,data=pack(new Int16Array(pcm),c.rate),next={...rest,format:'ima4',data:data.buffer,bytes:data.byteLength};
    await this.tx('readwrite',st=>{st.put(next);});if(this.total!=null)this.total+=next.bytes-(c.bytes||0);if(this.recent.has(key))this.remember(next);n++;await breathe();}
   return {packed:n,done:true};},
  /* Changed in place: kept for good from now on (a phrase every session says), or sent to the other devices. */
  async mark(keys,patch){await this.tx('readwrite',st=>{for(const k of keys){const r=st.get(k);r.onsuccess=()=>{if(r.result&&Object.entries(patch).some(([f,v])=>r.result[f]!==v))st.put({...r.result,...patch});};}}).catch(()=>{});for(const k of keys){const c=this.recent.get(k);if(c)Object.assign(c,patch);if('shared' in patch)this.unsent[patch.shared?'delete':'add'](k);}},
  async fix(keys){return this.mark(keys,{fixed:true});},
  async clear(){this.recent.clear();this.recentBytes=0;this.total=0;await this.tx('readwrite',st=>{st.clear();}).catch(()=>{});}};
 /* A piece as sound, from wherever it is ready: being made ahead, the store, or (make) made now and kept. */
 const prepared=new Map(),KEEP=8;
 async function find(piece,s){const key=clipKey(piece,s.voice,s.speed),p=prepared.get(key);
  if(p)try{const r=await p.audio;if(r)return {...r,from:'ahead'};}catch{}
  const c=await Clips.get(key),r=c&&soundOf(c);return r?{...r,from:'store'}:null;}
 /* A reading does not wait for the store (wait:false): the next sentence starts being made at once (v0.9.141). */
 async function make(piece,s,{fixed=false,wanted,wait=true}={}){
  const r=await synth(piece,s.voice,s.speed,wanted);
  const stored=Clips.put(record(clipKey(piece,s.voice,s.speed),piece,s,pack(toPcm(r.audio),r.rate),r.rate,r.audio.length,{fixed,from:'device'}));
  if(wait)await stored;return r;}
 /* ---- Kept speech shared between the owner's devices (v0.9.134) ----
    A computer prepares overnight; the phone takes what it lacks, so it starts the morning with everything
    ready and need not run Kokoro at all. Pieces travel through the owner's Supabase storage (bucket
    pos-voice-clips, migration 049) as 4-bit clips (PersonalOSKernel.voiceClipPack, a quarter of the size),
    one object per key, named <owner id>/<key>.clip; only the owner reaches them. Nothing is sent or taken
    without a signed-in session. */
 const BUCKET='pos-voice-clips';
 const keysOf=texts=>{const s=settings(),m=new Map();for(const t of [].concat(texts||[]))for(const p of pieces(t))m.set(clipKey(p,s.voice,s.speed),p);return m;};
 async function pool(items,n,fn){let i=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length)await fn(items[i++]);}));}
 const Share={
  auth(){try{const t=typeof stage2Sync!=='undefined'?stage2Sync?.transport:null,id=t?.session?.user?.id;return t?.config?.url&&t.session?.access_token&&id?{t,id}:null;}catch{return null;}},
  async call(path,init={}){const a=this.auth();if(!a)throw Object.assign(new Error('not signed in'),{why:'signed-out'});
   if(a.t.session.expires_at&&a.t.session.expires_at<Date.now()/1000+45)await a.t.refresh();
   const go=()=>fetch(a.t.config.url+'/storage/v1/'+path,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000),headers:{apikey:a.t.config.key,Authorization:'Bearer '+a.t.session.access_token,...(init.headers||{})}});
   let r;try{r=await go();if(r.status===401){await a.t.refresh();r=await go();}}catch(e){throw Object.assign(new Error('the server could not be reached'),{why:'offline'});}
   return r;},
  async fail(r){const b=await r.json().catch(()=>({})),m=String(b.message||b.error||'');
   return Object.assign(new Error(m||'the server said '+r.status),{why:/bucket not found/i.test(m)||r.status===404&&/bucket/i.test(m)?'needs-setup':'refused',status:r.status});},
  /* One piece taken from the server and kept (v0.9.150: also while a reading waits for it); true when it came. Asked
     once at a time; one the server does not have is not asked for again for two minutes. */
  asking:new Map(),absent:new Map(),
  take(key,piece,s){const no=this.absent.get(key);if(no&&Date.now()-no<120e3)return Promise.resolve(false);
   if(!this.asking.has(key))this.asking.set(key,(async()=>{try{const r=await this.call('object/authenticated/'+BUCKET+'/'+this.path(key));
     if(!r.ok){if(r.status<500)this.absent.set(key,Date.now());return false;}
     const bytes=new Uint8Array(await r.arrayBuffer()),info=PersonalOSKernel.voiceClipInfo(bytes);if(!info)return false;
     await Clips.put(record(key,piece,s,bytes,info.rate,info.samples,{from:'shared',shared:true}));return true;}finally{this.asking.delete(key);}})());
   return this.asking.get(key);},
  /* The keys in the owner's folder on the server, with when each was added. */
  async list(){const a=this.auth();if(!a)throw Object.assign(new Error('not signed in'),{why:'signed-out'});const out=new Map();
   for(let offset=0;;offset+=1000){const r=await this.call('object/list/'+BUCKET,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:a.id+'/',limit:1000,offset,sortBy:{column:'name',order:'asc'}})});
    if(!r.ok)throw await this.fail(r);const page=await r.json();
    for(const o of page){const m=/([0-9a-f]{28})\.clip$/.exec(o.name||'');if(m)out.set(m[1],Date.parse(o.created_at||'')||0);}
    if(page.length<1000)break;}
   return out;},
  path(key){return this.auth().id+'/'+key+'.clip';}};
 /* What another device prepared for these texts and this device lacks: taken and kept. {got, planned, onServer,
    matched, stopped}: matched counts the planned pieces the server has (none while it has many: the other
    device reads with another voice or speed). */
 async function shareDown(texts,{cancel,onProgress}={}){
  const want=keysOf(texts),out={got:0,planned:want.size,onServer:0,matched:0,stopped:null};
  try{const server=await Share.list();out.onServer=server.size;const have=await Clips.keys(),s=settings();
   out.newest=Math.max(0,...server.values());Share.absent.clear();
   const todo=[...want.keys()].filter(k=>server.has(k)&&(out.matched++,!have.has(k)));let full=false;
   await pool(todo,10,async key=>{if(cancel?.()||full)return;if(!(await Clips.room())){full=true;return;}
    if(await Share.take(key,want.get(key),s)){out.got++;onProgress?.(out);}});
   if(cancel?.())out.stopped='cancelled';else if(full)out.stopped='full';}
  catch(e){out.stopped=e.why||String(e?.message||e);}
  return out;}
 /* The computer in the cloud that makes speech every hour (v0.9.157, migration 052, docs/CLOUD_VOICE.md): told which voice,
    speed and words this account uses, it says when it last looked and what stopped it. null: there is none. */
 async function cloud(prefs={}){const a=Share.auth();if(!a)return null;const s=settings();
  try{const r=await fetch(a.t.config.url+'/rest/v1/rpc/pos_voice_work_v1',{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:a.t.config.key,Authorization:'Bearer '+a.t.session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({p_request:{protocolVersion:'1',action:'hello',prefs:{voice:s.voice,speed:String(s.speed),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,...prefs}}})});
   if(!r.ok)return null;const b=await r.json();return b?.lookedAt?{at:Date.parse(b.lookedAt)||0,done:Date.parse(b.doneAt||'')||0,stopped:b.stopped||null}:null;}
  catch{return null;}}
 /* What this device made for these texts and has not sent: sent ({sent, stopped}). A piece the server already has
    counts as sent. It waits while pause() is true (v0.9.138). Which pieces are not sent is known without reading
    them all (v0.9.151), and those sent are noted even when a later one fails. */
 async function shareUp(texts,{cancel,pause}={}){
  const want=keysOf(texts),out={sent:0,stopped:null},hold=async()=>{while(!cancel?.()&&pause?.())await sleep(500);};
  try{if(!Share.auth())throw Object.assign(new Error('not signed in'),{why:'signed-out'});
   await Clips.mend();await hold();const local=[...want.keys()].filter(k=>Clips.unsent.has(k));
   if(!local.length||cancel?.())return cancel?.()?{...out,stopped:'cancelled'}:out;
   const server=await Share.list(),done=[];
   try{await pool(local,3,async key=>{await hold();if(cancel?.())return;const c=await Clips.peek(key);if(!c)return;
    if(!server.has(c.key)){const body=c.format==='ima4'?c.data:pack(new Int16Array(c.pcm),c.rate);
     const r=await Share.call('object/'+BUCKET+'/'+Share.path(c.key),{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:new Blob([body],{type:'application/octet-stream'})});
     if(!r.ok&&r.status!==409&&!(r.status===400&&/exist|duplicate/i.test(await r.clone().text().catch(()=>''))))throw await Share.fail(r);out.sent++;}
    done.push(c.key);});}finally{if(done.length)await Clips.mark(done,{shared:true});}if(cancel?.())out.stopped='cancelled';}
  catch(e){out.stopped=e.why||String(e?.message||e);}
  return out;}
 /* Pieces on the server that no card says any more (changed or deleted), and older than two days: deleted ({deleted,
    stopped}). texts: every card's (v0.9.156; only the cards of the next days before, so what was recorded for the
    others went). When few of the server's are known here, this device reads with another voice or speed, or its cards
    are not all here: nothing is deleted. room: the pieces of the next days, when the folder is full (a cards account
    has a cap): if nothing else can go, the 200 oldest of the others do, and are made again when their cards come. */
 async function sharePrune(texts,{room=null}={}){const keep=keysOf(texts),out={deleted:0,stopped:null};Clips.known=new Set(keep.keys());
  try{const server=await Share.list(),mine=[...server.keys()].filter(k=>keep.has(k)).length;if(server.size>=20&&mine<server.size/2)return {...out,stopped:'unknown'};
   const old=Date.now()-2*864e5;let drop=[...server].filter(([k,at])=>!keep.has(k)&&at<old);
   if(room&&!drop.length){const soon=keysOf(room);drop=[...server].filter(([k,at])=>!soon.has(k)&&at<old).sort((a,b)=>a[1]-b[1]).slice(0,200);}
   drop=drop.map(([k])=>Share.path(k));
   for(let i=0;i<drop.length;i+=100){const r=await Share.call('object/'+BUCKET,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:drop.slice(i,i+100)})});if(!r.ok)throw await Share.fail(r);out.deleted+=Math.min(100,drop.length-i);}}
  catch(e){out.stopped=e.why||String(e?.message||e);}
  return out;}

 /* Kokoro ready to make speech: loaded if it was downloaded before and is still in the browser's storage. Never a
    download (that is asked for by a reading, or Prepare now). */
 async function engineReady(){if(Engine.ready())return true;if(Engine.loading){await Engine.loading.catch(()=>{});return Engine.ready();}
  const s=settings();if(s.engine==='off'||!s.modelReady)return false;
  if(!(await Store.has())){save({modelReady:false});return false;}
  await loadModel();return Engine.ready();}
 /* Ready ahead of a 🔊: the first piece of the text the 🔊 would read now, from the store or made and kept.
    Called by the editor's corner when it gets the cursor and when the owner pauses, and by review by voice. */
 let warming=null;
 async function warm(text,{fixed=false}={}){
  const s=settings();if(s.engine!=='kokoro'||current||!canPlay()||document.hidden||lab()?.noAhead)return false;
  const first=pieces(text||'')[0];if(!first)return !!(await (warming??=engineReady().catch(()=>false).finally(()=>{warming=null;})));
  const key=clipKey(first,s.voice,s.speed);
  if(prepared.has(key)){const p=prepared.get(key);prepared.delete(key);prepared.set(key,p);return true;}
  if(Clips.recent.has(key)||await Clips.get(key))return true;
  if(!s.modelReady)return false;
  if(!(await (warming??=engineReady().catch(()=>false).finally(()=>{warming=null;}))))return false;
  if(current)return true;Engine.touch();
  const p={key};p.audio=make(first,s,{fixed,wanted:()=>prepared.get(key)===p});prepared.set(key,p);
  while(prepared.size>KEEP)prepared.delete(prepared.keys().next().value);
  p.audio.then(()=>{if(prepared.get(key)===p)prepared.delete(key);},()=>{if(prepared.get(key)===p)prepared.delete(key);});return true;}
 /* These texts in memory, ready to play at once (review by voice, v0.9.150: the card on the screen, its answer, the
    next ones): from the store; what is not there, from the server; with make, and not on a phone, what neither
    has is made. Returns whether every piece is here. */
 async function preload(texts,{make:may=false,wait=8000}={}){
  const s=settings();if(s.engine!=='kokoro'||!canPlay())return false;
  const todo=keysOf(texts),lacks=()=>[...todo.keys()].filter(k=>!Clips.recent.has(k)&&!prepared.has(k));
  if(!todo.size)return true;await Clips.load([...todo.keys()]);let miss=lacks();
  if(miss.length&&wait)miss=await fetchNow(miss,todo,s,wait);
  if(miss.length&&may&&!phone()&&!lab()?.noAhead&&await (warming??=engineReady().catch(()=>false).finally(()=>{warming=null;})))
   for(const key of lacks()){const p={key};p.audio=make(todo.get(key),s,{wanted:()=>prepared.get(key)===p});prepared.set(key,p);const gone=()=>{if(prepared.get(key)===p)prepared.delete(key);};p.audio.then(gone,gone);}
  while(prepared.size>KEEP*4)prepared.delete(prepared.keys().next().value);
  return !miss.length;}
 /* Pieces asked of the server now, for at most ms; returns the keys still missing. */
 async function fetchNow(keys,texts,s,ms){if(!Share.auth()||navigator.onLine===false)return keys;
  await Promise.race([pool(keys,8,k=>Share.take(k,texts.get(k),s).catch(()=>false)),sleep(ms)]);return keys.filter(k=>!Clips.recent.has(k));}
 /* Prepare ahead (review by voice, v0.9.133): every piece of these texts made and kept, one at a time, in order.
    It waits while the OS reads, and while pause() is true (asked before each piece: the owner using the OS, a
    review, a hidden page on a phone); a piece already being made is finished first. A piece being made is one
    a reading of the same words waits for, not makes again. Never downloads: without Kokoro on the device it
    stops with why. A piece that fails is left for the next run and the others go on (v0.9.150: one bad piece used to
    end every run at the same place); three in a row end it. With batch, it
    returns after that many are made (stopped 'batch'), to be called again. Returns {made, had, pieces, stopped}. limit (characters): only the pieces up to it, in order
    (an editor's text from the cursor, v0.9.141). */
 async function prepare(texts,{pause,fixed=false,onProgress,cancel,limit=Infinity,batch=Infinity}={}){
  const s=settings(),todo=[],mark=[];let had=0,made=0,chars=0;
  if(s.engine==='off')return {made,had,pieces:0,stopped:'reading aloud is off'};
  const have=await Clips.keys(),seen=new Set();
  for(const t of [].concat(texts||[]))for(const piece of pieces(t)){if(chars>=limit)break;chars+=piece.length;const key=clipKey(piece,s.voice,s.speed);if(seen.has(key))continue;seen.add(key);if(have.has(key)){had++;if(fixed)mark.push(key);}else todo.push(piece);}
  if(mark.length)await Clips.fix(mark);
  const out=stopped=>({made,had,pieces:seen.size,stopped});
  onProgress?.({made,had,left:todo.length});
  let failed=0;
  for(let i=0;i<todo.length;i++){const piece=todo[i];
   while(!cancel?.()&&(current||pause?.()))await sleep(500);
   if(cancel?.())return out('cancelled');
   const now=settings();if(now.voice!==s.voice||now.speed!==s.speed||now.engine!=='kokoro')return out('the voice or speed changed');
   if(!(await engineReady().catch(()=>false)))return out(settings().modelReady?'Kokoro could not load':'Kokoro is not on this device yet');
   if(!(await Clips.room()))return out('full');
   const key=clipKey(piece,s.voice,s.speed);
   if(Clips.recent.has(key))had++;
   else if(prepared.has(key)){try{await prepared.get(key).audio;}catch{}had++;}
   else{const p={key};p.audio=make(piece,s,{fixed});prepared.set(key,p);
    try{await p.audio;made++;failed=0;}catch(e){if(cancel?.())return out('cancelled');if(++failed>=3)return out(String(e?.message||e));console.info('Read aloud: a piece was not made and is left for the next time.',e?.message||e);}
    finally{if(prepared.get(key)===p)prepared.delete(key);}}
   onProgress?.({made,had,left:todo.length-i-1});if(made>=batch&&i<todo.length-1)return out('batch');}
  try{navigator.storage?.persist?.();}catch{}
  return out(null);}
 /* Which of these texts are wholly kept (every piece, in the current voice and speed), and how many. */
 async function kept(texts){const s=settings(),have=await Clips.keys();
  return texts.map(t=>{const ps=pieces(t);return ps.length>0&&ps.every(p=>have.has(clipKey(p,s.voice,s.speed)));});}
 const readyCount=async texts=>(await kept(texts)).filter(Boolean).length;
 /* Kokoro loaded, downloading it if it is not on the device (asked for by a tap: Prepare now). */
 async function load(onProgress){if(settings().engine==='off')return false;if(!Engine.ready())await loadModel(onProgress);return Engine.ready();}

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
    pause: the break between sentences and lines, in seconds ({clause, sentence, line}), in place of the silence
    Kokoro leaves around each piece; without it the pieces play as they were made.
    live (review by voice): never wait long for a piece. One that is not kept is asked of the server (1.5 s at most);
    then a computer makes it. On a phone, or when Kokoro is not here, fails or takes over 12 s, the reading ends with
    why: 'unmade', and the owner reads it on the screen (v0.9.156; before, the device's own voice read it).
    from (v0.9.155): the piece to start at (segments(text)'s order), to go on where a reading was cut.
    Returns {stop(), done}: done settles as soon as the reading ends, is stopped or fails, with {end: 'done',
    'stopped' or 'error', why: 'cut' when the device cut the sound, at: the piece it was saying then, message, voice}. */
 function read(text,{onState,pause=null,live=false,from=0}={}){
  stop();const all=segments(text),skip=Math.max(0,Math.min(from|0,all.length-1)),parts=all.slice(skip),job={stopped:false,sources:[],cancel:null,voice:'kokoro',when:[]};current=job;job.halted=new Promise(ok=>{job.wake=ok;});
  const tell=(state,detail)=>{if(!job.stopped||state==='done')try{onState?.(state,detail);}catch(e){console.warn('Read aloud',e);}};
  const nap=ms=>Promise.race([sleep(ms),job.halted]);
  const ctx=canPlay()?context():null;
  /* Until the sound reaches a moment. Sound that stands still (an iPhone stops it for a call, or when the app was
     left) is asked to go on; after about two seconds the reading ends instead of waiting for good (v0.9.150).
     Counted by its own waits, not by the clock: a page that was frozen finds much time gone by. While the page is
     hidden nothing is counted (v0.9.155): a phone holds the clock while the app is away and gives it back on return,
     and the reading then goes on from where it was, as it did before v0.9.150. Back on the page, 0.6 s (live)
     without the clock moving ends it, with the piece it was saying, so it can be said again from there. */
  const hidden=()=>typeof document!=='undefined'&&document.hidden;
  const saying=()=>{const now=ctx.currentTime,w=job.when.find(p=>p.end>now+0.02);return skip+(w?w.i:job.when.length);};
  const until=async t=>{let at=ctx.currentTime,still=0,asked=0;
   while(!job.stopped&&ctx.currentTime<t){const ms=Math.min(200,Math.max(8,(t-ctx.currentTime)*1000));await nap(ms);
    if(ctx.currentTime>at){at=ctx.currentTime;still=0;asked=0;continue;}
    if(hidden()){still=0;asked=0;continue;}
    still+=ms;if(still>=(live?200:500)*(asked+1)){asked++;try{ctx.resume?.()?.catch?.(()=>{});}catch{}}
    if(still>=(live?600:2500))throw Object.assign(new Error('the sound was cut off by this device'),{why:'cut',at:Math.min(saying(),all.length-1)});}};
  const work=(async()=>{
   if(!parts.length){tell('error','Nothing to read here.');return;}
   /* In a review the voice is always Kokoro's (v0.9.156): what has no recording is not read by another voice. */
   const s=settings(),unmade=()=>Object.assign(new Error('no recording of this yet'),{why:'unmade'});if(live&&!ctx)throw unmade();let use=!live&&(s.engine==='system'||!ctx)?'system':'kokoro';
   /* What is already kept plays at once, with no model at all; Kokoro is loaded (or asked for) only for a piece
      that is not. */
   const texts=new Map(parts.map(p=>[clipKey(p.text,s.voice,s.speed),p.text])),lacks=()=>[...texts.keys()].filter(k=>!prepared.has(k)&&!Clips.recent.has(k));
   let missing=[];if(use==='kokoro'){await Clips.load([...texts.keys()]);missing=lacks();if(missing.length&&live&&!job.stopped)missing=await fetchNow(missing,texts,s,1500);}
   if(job.stopped)return;
   if(missing.length&&live&&(phone()||!s.modelReady&&!Engine.ready()))throw unmade();
   if(job.stopped)return;
   if(use==='kokoro'&&missing.length&&!Engine.ready()&&!Engine.loading&&!s.modelReady){
    const {mb}=await plan();if(job.stopped)return;
    const yes=await new Promise(answer=>{job.answer=answer;tell('ask',{answer,mb});});job.answer=null;if(job.stopped)return;if(!yes)use='system';}
   if(use==='system'){
    if(!hasSystem()||!systemVoice())throw new Error(hasSystem()?'This device has no English voice of its own installed.':'This browser cannot read aloud.');
    return say(parts.map(p=>p.text),job,tell);}
   const t0=performance.now();let loadMs=0,end=0,first=0,made=0,spent=0,fresh=0,kept=0,usedAhead=false,waits=0,waited=0;
   const load=async()=>{if(Engine.ready())return;const t=performance.now();tell('loading',0);await loadModel(v=>tell('loading',v));loadMs+=performance.now()-t;};
   for(let i=0;i<parts.length&&!job.stopped;i++){
    if(end-ctx.currentTime>AHEAD_S)await until(end-AHEAD_S);if(job.stopped)break;
    let r=await find(parts[i].text,s);
    if(r){kept++;if(i===0)usedAhead=true;}
    else{const t2=performance.now(),making=(async()=>{await load();return job.stopped?null:make(parts[i].text,s,{wait:false});})();
     if(live){r=await Promise.race([making.catch(()=>null),nap(12000)]);
      if(!r&&!job.stopped){if(end)await until(end);throw unmade();}}
     else r=await making;
     if(job.stopped||!r)break;spent+=performance.now()-t2;fresh+=r.audio.length/r.rate;}
    if(job.stopped)break;
    const b=pause?PersonalOSKernel.voiceBounds(r.audio,r.rate):{start:0,end:r.audio.length},buf=ctx.createBuffer(1,Math.max(1,b.end-b.start),r.rate);buf.copyToChannel(r.audio.subarray(b.start,b.end),0);made+=buf.duration;
    const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
    /* A wait: the sentence before had ended (by more than a breath) before this one was ready. */
    const due=i>0?end+(pause?.[parts[i-1].end]??0):0,at=Math.max(due,ctx.currentTime+0.03);if(i>0&&at-due>0.12){waits++;waited+=at-due;}src.start(at);end=at+buf.duration;job.sources.push(src);job.when.push({i,end});
    if(i===0){first=performance.now()-t0;tell('speaking');}}
   /* speed: seconds of speech made per second of work; below 1 the reading pauses between sentences. */
   last={engine:'kokoro',device:Engine.device,pieces:parts.length,kept,firstMs:Math.round(first),loadMs:Math.round(loadMs),ahead:usedAhead,seconds:Math.round(made*10)/10,speed:spent?Math.round(fresh*1000/spent*100)/100:null,waits,waited:Math.round(waited*10)/10,at:Date.now()};
   save({lastReading:last});
   await until(end-0.02);
  })();
  /* A stop ends it at once, whatever it was waiting for (a tap in review by voice must not wait, v0.9.150). */
  job.done=Promise.race([work.then(()=>job.stopped?'stopped':'done'),job.halted.then(()=>'stopped')]).then(how=>{if(current===job)current=null;if(how==='done')tell('done');return {end:how,voice:job.voice};},
   e=>{if(current===job)current=null;const m=String(e?.message||e);if(!job.stopped){tell('error',m);halt(job);}return {end:'error',why:e?.why||'',at:e?.at,message:m,voice:job.voice};});
  work.catch(()=>{});
  return {stop:()=>halt(job),done:job.done};}
 /* The device's own voices come a moment after they are first asked for (Safari): wait up to 400 ms. */
 async function ownVoice(){if(!hasSystem())return null;for(let i=0;i<8&&!systemVoice();i++)await sleep(50);return systemVoice();}
 /* An utterance whose end is never told (Safari after the app was left) does not hold the rest (v0.9.150). */
 function say(parts,job,tell){
  const voice=systemVoice();job.voice='system';return new Promise(done=>{let i=0,guard=0;
   job.cancel=()=>{clearTimeout(guard);try{speechSynthesis.cancel();}catch{}done();};
   const next=()=>{clearTimeout(guard);if(job.stopped||i>=parts.length){last={engine:'system',voice:voice?.name,pieces:parts.length};return done();}
    const text=parts[i++],u=new SpeechSynthesisUtterance(text),rate=settings().speed||1;let over=false;const end=()=>{if(over)return;over=true;next();};
    u.voice=voice;u.lang=voice.lang;u.rate=rate;u.onend=end;u.onerror=end;speechSynthesis.speak(u);guard=setTimeout(()=>{try{speechSynthesis.cancel();}catch{}end();},3000+text.length*130/rate);if(i===1)tell('speaking');};
   try{speechSynthesis.cancel();}catch{}next();});}
 function halt(job){if(!job||job.stopped)return;job.stopped=true;try{job.answer?.(false);}catch{}for(const s of job.sources){try{s.stop();}catch{}try{s.disconnect();}catch{}}job.cancel?.();if(current===job)current=null;job.wake();}
 function stop(){halt(current);}
 /* Speak and wait until it has been said (for features that talk and then listen). */
 const speak=(text,opts)=>read(text,opts).done;
 /* Kokoro out of the memory until it is next needed (a phone starting a review by voice, which Whisper needs it for). */
 function rest(){if(!current&&(Engine.worker||Engine.page))Engine.stop();}

 /* The text of a field: what is selected in it, else from the word at the cursor to the end (v0.9.141), else all of
    it (the cursor at the very start, or with nothing but spaces after it: just after typing). */
 function textOf(el){
  if(!el)return '';
  if(selected(el)){if(el.isContentEditable)return getSelection().toString();return el.value.slice(el.selectionStart,el.selectionEnd);}
  const c=caretIn(el);return c?fromCaret(c.text,c.at):(el.isContentEditable?el.innerText||'':el.value||'');}
 const selected=el=>{if(!el)return false;if(el.isContentEditable){const s=getSelection();return !!(s.rangeCount&&!s.isCollapsed&&el.contains(s.getRangeAt(0).commonAncestorContainer));}return el.selectionEnd>el.selectionStart;};
 function fromCaret(text,at){if(!(at>0)||!text.slice(at).trim())return text;let a=at;while(a>0&&/\S/.test(text[a-1]))a--;return text.slice(a);}
 /* The cursor as an offset in the text that is read. In an editor that text is innerText (its lines kept), and the
    cursor is found in the flat text of a Range, then carried across: the two differ only in white space (a <p>
    or <div> line has no break in the flat text, and two in innerText). */
 function caretIn(el){
  if(!el.isContentEditable){const v=el.value||'';return el.selectionEnd==null?null:{text:v,at:el.selectionEnd};}
  const s=getSelection();if(!s.rangeCount||!el.contains(s.focusNode))return null;
  const full=el.innerText||'',r=document.createRange();r.selectNodeContents(el);const flat=r.toString();
  try{r.setEnd(s.focusNode,s.focusOffset);}catch{return null;}const n=r.toString().length;
  let i=0,j=0;while(i<n&&j<full.length){if(flat[i]===full[j]){i++;j++;}else if(/\s/.test(full[j]))j++;else if(/\s/.test(flat[i]))i++;else{i++;j++;}}
  /* At the start of a line or paragraph the flat text has no break where innerText has one: the cursor is after it. */
  while(j<full.length&&/\s/.test(full[j])&&full[j]!==flat[i])j++;
  return {text:full,at:j};}
 /* What the 🔊 would read, cheaply (for its label, as the cursor moves: no layout): 'selection', 'cursor' or 'all'. */
 function readsFrom(el){if(!el)return 'all';if(selected(el))return 'selection';
  let before='',after='';
  if(el.isContentEditable){const s=getSelection();if(!s.rangeCount||!el.contains(s.focusNode))return 'all';const r=document.createRange();r.selectNodeContents(el);
   try{r.setEnd(s.focusNode,s.focusOffset);before=r.toString();r.selectNodeContents(el);r.setStart(s.focusNode,s.focusOffset);after=r.toString();}catch{return 'all';}}
  else{const v=el.value||'',at=el.selectionEnd??v.length;before=v.slice(0,at);after=v.slice(at);}
  return before.trim()&&after.trim()?'cursor':'all';}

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
   node('p',{class:'sp-muted'},'The 🔊 sits beside the microphone in the corner of an editor (long notes and other text boxes). It reads what you selected there, or from the cursor to the end, or all of it when the cursor is at the start or the end. Nothing read leaves your devices.'),
   label('Read with',engine,'Kokoro sounds natural; where it is made slower than it is spoken (a phone), it may wait before a sentence. The built-in voice starts at once and never waits, and sounds more mechanical (as Word without the internet).'),label('Voice',voice,'Kokoro\'s voices. The built-in voice is the best English voice your browser offers from the device: on an iPhone, Safari offers only the voices that come with iOS, not the Enhanced, Premium or Siri voices you can download.'),label('Speed',speed),
   stat,progress,lastLine(),keptLine(),node('div',{class:'sp-actions'},hear));}
 /* "Kept on this device: 312 pieces of speech (45 MB), played at once when they are read again." */
 function keptLine(){const p=node('p',{class:'sp-muted','data-pos-speech-kept':''});
  const show=async()=>{const {count,bytes}=await Clips.stats();p.replaceChildren();if(!count)return;
   p.append(`Kept on ${here()}: ${count} piece${count===1?'':'s'} of speech (${bytes>=1e6?Math.round(bytes/1e6)+' MB':Math.max(1,Math.round(bytes/1e3))+' kB'}), played at once when read again. `,
    node('button',{type:'button',class:'sp-link',onclick:async()=>{await Clips.clear();show();}},'Clear'));};
  show().catch(()=>{});return p;}
 /* "Last reading: the first sound after 0.1 s (made ahead); speech made at 1.3× real time on the processor." */
 function lastLine(){const L=settings().lastReading;if(!L)return null;
  const sec=v=>(v/1000).toFixed(1)+' s',where=L.device==='webgpu'?'on the graphics chip':'on the processor';
  const start=L.ahead?`${sec(L.firstMs)} (its first sentence was ready)`:L.loadMs>300?`${sec(L.firstMs)}, ${sec(L.loadMs)} of it loading the voice`:sec(L.firstMs);
  const pace=L.speed?`; speech is made at ${L.speed}× real time ${where}${L.waits?`, so it waited ${L.waits} time${L.waits===1?'':'s'} before a sentence (${L.waited} s in all)`:L.speed<1?', so it may wait before a sentence':''}`:'';
  return node('p',{class:'sp-muted','data-pos-speech-last':''},`Last reading: the first sound came after ${start}${pace}.`);}

 return Object.freeze({settings,save,settingsCard,read,speak,stop,rest,preload,segments,
  /* Is every piece of these texts in memory, ready to play at once? */
  held:texts=>{const k=[...keysOf(texts).keys()];return k.every(x=>Clips.recent.has(x));},textOf,selected,readsFrom,enabled,pieces,
  get reading(){return !!current;},
  /* The last reading: which voice, how many pieces, and for Kokoro how long until the first sound. */
  get last(){return last;},
  warm,webkit,stopNote,prepare,readyCount,kept,load,planned:texts=>Clips.plan(keysOf(texts).keys()),compact:opts=>Clips.compact(opts),shareDown,shareUp,sharePrune,cloud,get signedIn(){return !!Share.auth();},
  /* The owner's storage, asked as the signed-in owner; the images of cards use it too (src/anki-images.js, v0.9.161). */
  server:{auth:()=>Share.auth(),call:(path,init)=>Share.call(path,init),fail:r=>Share.fail(r)},get modelReady(){return Engine.ready()||!!settings().modelReady;},clipStats:()=>Clips.stats(),sweep:cap=>Clips.sweep(cap),
  _test:{Clips,prepared_:prepared,soundOf,clipKey,Share,core,Engine,speakable,sentences,cut,systemVoice,plan,Store,fromCaret,get prepared(){return [...prepared.values()].pop()||null;}}});
})();
