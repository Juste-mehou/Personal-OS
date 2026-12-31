/* Speak instead of typing (v0.9.121).
   One microphone for every text field: it sits in the corner of the field that has the cursor (kept
   above the phone's keyboard) and writes what was said where the cursor was, in the language spoken.
   Nothing said leaves the owner's devices (the owner's choice, 2026-12-04): the words are written by
   Whisper large on the owner's computer when it can be reached (whisper.cpp's server, through Tailscale
   for the phone, as Spirit reaches Ollama), otherwise by Whisper base inside this page. The page's model
   is downloaded once, after the owner says yes, and then works offline.
   A recording is kept on this device until its words are in the field: a crash, a failed attempt or a
   closed field loses nothing (Try again, Write it here, Copy text). While the microphone records or
   writes, Spirit waits as it does for typing (PersonalOSWriting.speaking). Settings: Spirit › Settings
   › Voice to text, per device.
   Read aloud (v0.9.122): in an editor (long notes, text boxes; not one-line fields) the corner also holds a
   🔊, which reads the selection or the whole text with PersonalOSSpeech (src/speech.js), and ■ stops it. */
const PersonalOSDictation=window.PersonalOSDictation=(()=>{
 const KEY='pos:dictation:v1',LAB='pos:dictation:lab',DB='personal-os-dictation',RATE=16000,MAX_MS=10*60000,IDLE_MS=2*60000;
 const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js',MODEL='onnx-community/whisper-base',MODEL_MB=120;
 const DEFAULTS={engine:'auto',laptopUrl:'',modelReady:false};
 const settings=()=>{try{return {...DEFAULTS,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{return {...DEFAULTS};}};
 const save=patch=>{const s={...settings(),...patch};try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}return s;};
 const lab=()=>{try{return JSON.parse(localStorage.getItem(LAB)||'null');}catch{return null;}};
 const phone=()=>matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<820;
 const here=()=>phone()?'this phone':'this device';
 const supported=()=>!!(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder&&(window.AudioContext||window.webkitAudioContext));
 const laptop=()=>(settings().laptopUrl||'').trim().replace(/\/+$/,'');

 /* Which fields get the microphone: where words are written. Not numbers, times, addresses or passwords. */
 const TEXT=new Set(['text','search','']);
 const host=el=>{while(el?.parentElement?.isContentEditable)el=el.parentElement;return el;};
 const writable=el=>{
  if(!el||el.nodeType!==1||el.closest('.pos-dict,[data-no-dictation]'))return false;
  if(el.isContentEditable)return true;
  if(el.tagName==='TEXTAREA')return !el.readOnly&&!el.disabled;
  if(el.tagName==='INPUT')return !el.readOnly&&!el.disabled&&TEXT.has((el.getAttribute('type')||'').toLowerCase())&&!/^(numeric|decimal|tel|email|url|none)$/.test(el.inputMode||'')&&el.offsetWidth>=90;
  return false;};

 /* Read aloud is for editors: places with paragraphs to hear, not one-line fields (nor a row's note, which wraps
    but is one line: data-one-line, v0.9.127). */
 const editor=el=>!!el&&(el.isContentEditable||el.tagName==='TEXTAREA'&&!el.hasAttribute('data-one-line'));
 const speech=()=>window.PersonalOSSpeech;
 const micOn=()=>settings().engine!=='off'&&supported();
 const readOn=el=>editor(el)&&!!speech()?.enabled();

 /* The cursor, kept when the microphone starts, and the words put there when they are ready. */
 const BLOCK='p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td';
 function caretOf(el){
  if(!el.isContentEditable)return {start:el.selectionStart??el.value.length,end:el.selectionEnd??el.value.length};
  const s=getSelection();if(s.rangeCount&&el.contains(s.getRangeAt(0).startContainer))return {range:s.getRangeAt(0).cloneRange()};
  const r=document.createRange();r.selectNodeContents(el);r.collapse(false);return {range:r};}
 function around(el,range){
  const node=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement,block=node?.closest(BLOCK);
  const from=block&&el.contains(block)&&block!==el?block:el,pre=document.createRange(),post=document.createRange();
  pre.selectNodeContents(from);pre.setEnd(range.startContainer,range.startOffset);
  const to=(range.endContainer.nodeType===1?range.endContainer:range.endContainer.parentElement)?.closest(BLOCK);post.selectNodeContents(to&&el.contains(to)&&to!==el?to:el);post.setStart(range.endContainer,range.endOffset);
  return [pre.toString(),post.toString()];}
 function insert(el,caret,text){
  if(!el?.isConnected)return false;
  try{el.focus({preventScroll:true});}catch{}
  let before,after;
  if(el.isContentEditable){const s=getSelection();s.removeAllRanges();s.addRange(caret.range);[before,after]=around(el,caret.range);}
  else{const v=el.value,st=Math.min(caret.start,v.length),en=Math.min(caret.end,v.length);el.setSelectionRange(st,en);before=v.slice(0,st);after=v.slice(en);}
  const words=(before&&!/\s$/.test(before)?' ':'')+text+(after&&!/^[\s.,;:!?)\]]/.test(after)?' ':'');
  let done=false;try{done=document.execCommand('insertText',false,words);}catch{}
  if(done)return true;
  if(el.isContentEditable){const r=caret.range;r.deleteContents();const t=document.createTextNode(words);r.insertNode(t);r.setStartAfter(t);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r);}
  else{const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,before+words+after);const at=(before+words).length;el.setSelectionRange(at,at);}
  el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:words}));return true;}

 /* Recording, and the sound as Whisper wants it: one channel, 16 kHz. */
 async function record(){
  /* An iPhone records only in a play-and-record session, and it refuses the microphone outright when the
     session is 'playback' ("AudioSession category is not compatible with audio capture"). Every tap sets
     'playback' (src/audio.js, so timer sounds play with the silent switch on), the ✓ that ends a recording
     included, so the session is switched before the microphone is asked for (v0.9.123; it used to be
     after, so a second recording failed), and given back when the recording ends or cannot start. */
  const session=navigator.audioSession,before=session?.type;
  const restore=()=>{try{if(session?.type==='play-and-record')session.type=before&&before!=='play-and-record'?before:'auto';}catch{}};
  try{if(session)session.type='play-and-record';}catch{}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}catch(e){restore();throw e;}
  const type=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported?.(t))||'';
  let rec;try{rec=new MediaRecorder(stream,type?{mimeType:type,audioBitsPerSecond:32000}:undefined);}catch(e){stream.getTracks().forEach(t=>t.stop());restore();throw e;}
  const parts=[];rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data);};
  const end=()=>{stream.getTracks().forEach(t=>t.stop());restore();};
  rec.start(1000);
  return {started:Date.now(),
   stop:()=>new Promise(done=>{const finish=()=>{end();done(new Blob(parts,{type:rec.mimeType||type||'audio/webm'}));};if(rec.state==='inactive')return finish();rec.onstop=finish;rec.stop();}),
   cancel(){try{if(rec.state!=='inactive')rec.stop();}catch{}end();}};}
 async function pcm(blob){
  const AC=window.AudioContext||window.webkitAudioContext;let ctx;try{ctx=new AC({sampleRate:RATE});}catch{ctx=new AC();}
  try{const buf=await ctx.decodeAudioData(await blob.arrayBuffer());return mono16k(buf);}finally{try{ctx.close();}catch{}}}
 function mono16k(buf){
  const n=buf.length,ch=buf.numberOfChannels;let mono=new Float32Array(buf.getChannelData(0));
  if(ch>1){mono=new Float32Array(n);for(let c=0;c<ch;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)mono[i]+=d[i]/ch;}}
  if(buf.sampleRate===RATE)return mono;
  const ratio=buf.sampleRate/RATE,out=new Float32Array(Math.floor(n/ratio));
  for(let i=0;i<out.length;i++){const a=Math.floor(i*ratio),b=Math.min(n,Math.floor((i+1)*ratio));let s=0;for(let j=a;j<b;j++)s+=mono[j];out[i]=b>a?s/(b-a):mono[a]||0;}
  return out;}
 const heard=a=>{let peak=0,sum=0;for(let i=0;i<a.length;i++){const v=Math.abs(a[i]);if(v>peak)peak=v;sum+=v*v;}return a.length>RATE/4&&(peak>=0.015||Math.sqrt(sum/a.length)>=0.002);};
 function wav(a){
  const b=new ArrayBuffer(44+a.length*2),v=new DataView(b),w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
  w(0,'RIFF');v.setUint32(4,36+a.length*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,a.length*2,true);
  for(let i=0;i<a.length;i++){const s=Math.max(-1,Math.min(1,a[i]));v.setInt16(44+i*2,s<0?s*0x8000:s*0x7fff,true);}
  return new Blob([b],{type:'audio/wav'});}
 /* Whisper's markers for silence or music are not words. */
 const clean=t=>String(t||'').replace(/\[[A-Z _]+\]|\((?:music|applause|silence|inaudible)\)/gi,' ').replace(/\s+/g,' ').trim();

 /* Kept recordings: one store on this device, until the words are written. */
 const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
 async function clips(op,value){const db=await idb();try{return await new Promise((ok,no)=>{const s=db.transaction('clips',op==='all'?'readonly':'readwrite').objectStore('clips');
  const r=op==='all'?s.getAll():op==='put'?s.put(value):s.delete(value);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}finally{db.close();}}
 const keep=clip=>clips('put',clip).catch(e=>console.warn('Dictation: could not keep the recording',e));
 const forget=id=>clips('delete',id).catch(()=>{});

 /* Whisper large on the owner's computer: whisper.cpp's server (or any server with the same API). */
 async function reachable(base,ms=2500){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{await fetch(base+'/',{mode:'no-cors',cache:'no-store',signal:c.signal});return true;}catch{return false;}finally{clearTimeout(t);}}
 async function onLaptop(base,audio,language,ms){
  const form=new FormData();form.append('file',wav(audio),'speech.wav');form.append('model','whisper-1');form.append('response_format','json');form.append('temperature','0');if(language)form.append('language',language);
  const r=await fetch(base+'/v1/audio/transcriptions',{method:'POST',body:form,signal:ms?AbortSignal.timeout(ms):undefined});
  if(!r.ok)throw new Error(`your computer answered ${r.status}`);
  const j=await r.json().catch(()=>null);if(!j||typeof j.text!=='string')throw new Error('your computer sent no words back');
  return clean(j.text);}

 /* Whisper base in this page. This function runs inside a worker (its text is the worker's code), or on the page if a worker cannot. */
 function core(){
  let lib=null,pipe=null,device='';
  return {
   async load({libUrl,model,lab,plain},progress){
    if(pipe)return device;
    lib??=await import(libUrl);const {env,pipeline}=lib;
    env.allowLocalModels=false;env.useBrowserCache=true;
    if(lab?.remoteHost){env.remoteHost=lab.remoteHost;env.remotePathTemplate='{model}/';}
    /* On WebKit (every iPhone browser, Safari on a Mac), ONNX Runtime's plain build on the processor: the asyncify
       build transformers.js picks there makes Safari's memory grow until iOS reloads the page (v0.9.132). */
    const ort=env.backends.onnx,v=ort.versions?.web,base=lab?.wasmPaths;
    if(plain&&(typeof base==='string'||v)){const at=(typeof base==='string'?base:`https://cdn.jsdelivr.net/npm/onnxruntime-web@${v}/dist/`)+'ort-wasm-simd-threaded';ort.wasm.wasmPaths={mjs:at+'.mjs',wasm:at+'.wasm'};}
    else if(base)ort.wasm.wasmPaths=base;
    device='wasm';try{if(!plain&&!lab?.noGpu&&self.navigator?.gpu&&await self.navigator.gpu.requestAdapter())device='webgpu';}catch{}
    const dtype=lab?.dtype||(device==='webgpu'?{encoder_model:'fp32',decoder_model_merged:'q4'}:{encoder_model:'q8',decoder_model_merged:'q8'});
    const files={};
    pipe=await pipeline('automatic-speech-recognition',model,{device,dtype,progress_callback:p=>{
     if(p?.status!=='progress'||!p.total)return;files[p.file]=[p.loaded,p.total];let a=0,b=0;for(const [l,t] of Object.values(files)){a+=l;b+=t;}progress?.(b?a/b:0);}});
    return device;},
   /* Whisper names the language itself in its first step; transformers.js would otherwise assume English. */
   async run(audio,opts){
    const m=pipe.model,gc=m.generation_config||{};let language=opts?.language||null;
    if(!language&&gc.is_multilingual&&gc.lang_to_id){
     const {input_features}=await pipe.processor(audio.subarray(0,16000*30));
     const out=await m({input_features,decoder_input_ids:new lib.Tensor('int64',BigInt64Array.from([BigInt(gc.decoder_start_token_id)]),[1,1])});
     const logits=out.logits,V=logits.dims.at(-1),base=logits.data.length-V;let best=-Infinity;
     for(const [token,id] of Object.entries(gc.lang_to_id)){const v=Number(logits.data[base+id]);if(v>best){best=v;language=token.slice(2,-2);}}}
    const long=audio.length>16000*30;
    const r=await pipe(audio,{...(language?{language,task:'transcribe'}:{}),return_timestamps:false,...(opts?.maxTokens?{max_new_tokens:opts.maxTokens}:{}),...(long?{chunk_length_s:30,stride_length_s:5}:{})});
    return {text:(Array.isArray(r)?r.map(x=>x.text).join(' '):r?.text)||'',language};},
   /* Which of a few words is this, and how surely (v0.9.156)? The sound is encoded once. One step of the decoder gives
      every word's first token; the two best are scored whole, each way it is written; only when neither is sure is
      Whisper asked what it would write freely, to hold the best against. See voiceVerdict. */
   async spot(audio,{words,language='en',sure=-1.2,maxTokens=12}){
    const m=pipe.model,gc=m.generation_config,tk=pipe.tokenizer,ten=x=>new lib.Tensor('int64',BigInt64Array.from(x.map(BigInt)),[1,x.length]);
    const {input_features}=await pipe.processor(audio.subarray(0,16000*30));
    const {encoder_outputs}=await m._prepare_encoder_decoder_kwargs_for_generation({inputs_tensor:input_features,model_inputs:{input_features},model_input_name:'input_features',generation_config:gc});
    const eot=[].concat(gc.eos_token_id)[0],sot=gc.decoder_start_token_id,start=[sot,...(gc.is_multilingual?[gc.lang_to_id['<|'+language+'|>'],gc.task_to_id.transcribe]:[]),gc.no_timestamps_token_id];
    const rows=out=>{const d=out.logits.data,V=out.logits.dims.at(-1),n=d.length/V;return i=>{const at=(i<0?n+i:i)*V;let top=-Infinity;for(let k=0;k<V;k++)if(d[at+k]>top)top=d[at+k];let s=0;for(let k=0;k<V;k++)s+=Math.exp(d[at+k]-top);const z=top+Math.log(s);return k=>d[at+k]-z;};};
    const add=(a,b)=>{const t=Math.max(a,b);return t===-Infinity?t:t+Math.log(Math.exp(a-t)+Math.exp(b-t));};
    const one=await m({encoder_outputs,decoder_input_ids:ten(start)}),row=rows(one),first=row(-1),quiet=gc.no_timestamps_token_id-1,silence=Math.exp(row(0)(quiet));
    const list=Object.entries(words).map(([word,ways])=>{const t=ways.map(w=>tk.encode(w,{add_special_tokens:false})),firsts=new Set(t.map(x=>x[0]));let s=-Infinity;for(const f of firsts)s=add(s,first(f));return {word,t,s};}).sort((a,b)=>b.s-a.s);
    let best=null;for(const c of list.slice(0,2)){let s=-Infinity;for(const t of c.t){const r=rows(await m({encoder_outputs,decoder_input_ids:ten([...start,...t])})),n=start.length-1;let p=0;for(let i=0;i<t.length;i++)p+=r(n+i)(t[i]);s=add(s,p+r(n+t.length)(eot));}
     if(!best||s>best.score)best={word:c.word,score:s};if(s>sure)break;}
    if(!best||best.score>sure)return {...best,free:null,silence,text:best?.word||''};
    /* What it would write freely, a token at a time, on what the decoder keeps. */
    let past={},ids=[],free=0,next=first;const hold=out=>{for(const [k,v] of Object.entries(out))if(k.startsWith('present')&&!(k.includes('encoder')&&past[k.replace('present','past_key_values')]))past[k.replace('present','past_key_values')]=v;};hold(one);
    for(let i=0;i<maxTokens;i++){let k=0,p=-Infinity;for(let j=0;j<=eot;j++){if(!i&&j===eot)continue;const v=next(j);if(v>p){p=v;k=j;}}free+=p;if(k===eot)break;ids.push(k);
     const out=await m({encoder_outputs,decoder_input_ids:ten([k]),past_key_values:past});hold(out);next=rows(out)(-1);}
    return {...best,free,silence,text:tk.decode(ids,{skip_special_tokens:true}).trim()};},
   async dispose(){try{await pipe?.dispose();}catch{}pipe=null;}};}
 /* WebKit, and a load that stopped the page last time: see src/speech.js (v0.9.132). */
 const webkit=()=>window.PersonalOSSpeech?.webkit?.()??/iP(hone|ad|od)/.test(navigator.userAgent||'');
 const MARK='pos:model-loading:whisper';
 try{const m=JSON.parse(localStorage.getItem(MARK)||'null');if(m&&Date.now()-m.at<6*3600e3){save({lastStop:m});console.info('Voice model: the page stopped while it was loading last time.',m);}localStorage.removeItem(MARK);}catch{}
 const stopNote=()=>{const l=settings().lastStop;if(!l)return '';return l.plain?' Last time, loading it stopped the page: this device may not have the memory for it; your computer\'s Whisper works instead.':' Last time, loading it stopped the page; it now loads the lighter way.';};
 const Engine={worker:null,page:null,seq:0,calls:new Map(),device:'',idle:null,
  start(){if(this.worker||this.page)return;
   if(lab()?.noWorker){this.page=core();return;}
   try{const src=`const core=(${core.toString()})();self.onmessage=async e=>{const {id,op,args}=e.data;try{const result=await core[op](...(args||[]),v=>self.postMessage({id,progress:v}));self.postMessage({id,result});}catch(err){self.postMessage({id,error:String(err?.message||err)});}};`;
    const w=this.worker=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})),{type:'module'});
    w.onmessage=e=>{const {id,progress,result,error}=e.data,c=this.calls.get(id);if(!c)return;if(progress!=null)return c.progress?.(progress);this.calls.delete(id);error?c.no(new Error(error)):c.ok(result);};
    w.onerror=e=>{const err=new Error(e.message||'the voice model stopped');for(const c of this.calls.values())c.no(err);this.calls.clear();this.stop();};}
   catch{this.worker=null;this.page=core();}},
  call(op,args=[],progress,transfer=[]){
   if(this.page)return this.page[op](...args,progress);
   return new Promise((ok,no)=>{const id=++this.seq;this.calls.set(id,{ok,no,progress});this.worker.postMessage({id,op,args},transfer);});},
  async load(progress){this.start();const L=lab()||{},plain=webkit()||!!L.plain,args=[{libUrl:L.libUrl||LIB,model:L.model||MODEL,lab:L,plain}],inWorker=!!this.worker;
   try{localStorage.setItem(MARK,JSON.stringify({at:Date.now(),plain}));}catch{}
   try{
    try{this.device=await this.call('load',args,progress);}
    catch(e){if(!inWorker)throw e;console.info('Voice model: not in a worker on this device ('+e.message+'); running on the page.');this.stop();this.page=core();this.device=await this.call('load',args,progress);}}
   finally{try{localStorage.removeItem(MARK);}catch{}}
   save({modelReady:true,lastStop:null});return this.device;},
  async run(audio,opts){clearTimeout(this.idle);const copy=new Float32Array(audio);
   try{return await this.call('run',opts?[copy,opts]:[copy],null,[copy.buffer]);}finally{this.idle=setTimeout(()=>this.stop(),IDLE_MS);}},
  async spot(audio,opts){clearTimeout(this.idle);const copy=new Float32Array(audio);
   try{return await this.call('spot',[copy,opts],null,[copy.buffer]);}finally{this.idle=setTimeout(()=>this.stop(),IDLE_MS);}},
  /* Free the memory a while after the last use (phones close pages that hold too much). */
  stop(){clearTimeout(this.idle);try{this.page?.dispose();}catch{}this.page=null;try{this.worker?.terminate();}catch{}this.worker=null;
   for(const c of this.calls.values())c.no(new Error('stopped'));this.calls.clear();}};

 /* The microphone itself. */
 let root=null,field=null,job=null,pending=null,tick=null,raf=0,last=null,placed='';
 const SVG='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.5a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V20H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.59A6 6 0 0 0 18 11.5Z"/></svg>';
 const SPEAKER='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M11.4 4.2a1 1 0 0 1 .6.9v13.8a1 1 0 0 1-1.65.76L6.1 16H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h2.1l4.25-3.66a1 1 0 0 1 1.05-.14Z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.4a7.8 7.8 0 0 1 0 11.2"/></svg>';
 const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='html')n.innerHTML=v;else if(k.startsWith('on'))n[k]=v;else if(v!=null&&v!==false)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
 const btn=(label,act,extra={})=>el('button',{type:'button','data-act':act,...extra},label);
 const clock=ms=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
 const loadingText=v=>settings().modelReady?'Loading the voice model…':`Getting the voice model (once)… ${Math.round(v*100)}%`;
 const voiceLoading=v=>speech()?.settings().modelReady?'Loading the reading voice…':`Getting the reading voice (once)… ${Math.round(v*100)}%`;
 function anchor(){
  const target=job?.el?.isConnected?job.el:field;if(!root||root.hidden)return;
  const vv=window.visualViewport,vt=vv?vv.offsetTop:0,vh=vv?vv.height:innerHeight;
  if(!target?.isConnected){root.style.visibility='';root.style.left='50%';root.style.top=(vt+vh-56)+'px';root.dataset.free='';placed='';return;}
  delete root.dataset.free;
  /* In a card's editor (v0.9.167) what is seen of a field ends at the bar with Save. */
  const seen=target.closest('.ak-writer-body')?.getBoundingClientRect();
  const r=target.getBoundingClientRect(),line=target.tagName==='INPUT',size=root.offsetHeight||28,hi=Math.min(vt+vh-size-8,seen?seen.bottom-size-4:Infinity);
  const key=[r.top,r.right,r.bottom,vt,vh,hi,size,root.dataset.state,root.parentNode===document.body].join();if(key===placed)return;placed=key;
  /* In the field's corner; a message with choices, taller than the field, goes just under it (or over it if
     there is no room). If the field runs under the keyboard or off screen, staying visible wins. */
  const tall='long' in root.dataset&&size>r.height-2;
  const want=tall?(r.bottom+4<=hi?r.bottom+4:r.top-size-4):line?r.top+(r.height-size)/2:r.bottom-size-6,lo=tall?vt+4:Math.max(vt+4,r.top+2,seen?seen.top+4:0);
  /* Scrolled out of sight there, the field has no corner to stand in: over the bars it would cover the ×. */
  root.style.visibility=seen&&root.dataset.state==='idle'&&(r.bottom<seen.top+size+6||r.top>seen.bottom-size-6)?'hidden':'';
  const x=Math.round(r.right-(line?4:6)),y=Math.round(Math.min(Math.max(want,lo),hi));root.style.left=x+'px';root.style.top=y+'px';
  /* Inside a dialog that is transformed, "fixed" is relative to the dialog: correct by what was measured. */
  const got=root.getBoundingClientRect(),dx=x-got.right,dy=y-got.top;
  if(Math.abs(dx)>0.5||Math.abs(dy)>0.5){root.style.left=Math.round(x+dx)+'px';root.style.top=Math.round(y+dy)+'px';}}
 const soon=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;anchor();});};
 let watched=null,follow=null;const sizes=typeof ResizeObserver==='function'?new ResizeObserver(()=>soon()):null;
 function show(){
  const on=!!field&&(micOn()||readOn(field));
  if(!job&&!on){if(root)root.hidden=true;sizes?.disconnect();watched=null;clearInterval(follow);follow=null;return;}
  if(!root)build();
  /* The page can move under the field without a scroll (a form restored, a row added above): look again now and then while shown. */
  if(!follow)follow=setInterval(anchor,400);
  const target=job?.el?.isConnected?job.el:field;
  /* A modal dialog (the long-notes editor) covers and silences the rest of the page: the microphone goes inside it. */
  const home=target?.closest('dialog[open],[popover]')||document.body;if(root.parentNode!==home)home.append(root);
  root.hidden=false;render();placed='';
  if(sizes&&target!==watched){sizes.disconnect();if(target)sizes.observe(target);watched=target;}
  anchor();}
 function build(){
  root=el('div',{class:'pos-dict',hidden:true,'data-no-dictation':''});
  /* Pressing the microphone must not take the cursor out of the field (nor close the phone's keyboard). */
  const keepFocus=e=>{if(e.target.closest('button'))e.preventDefault();};
  root.addEventListener('pointerdown',keepFocus);root.addEventListener('mousedown',keepFocus);root.addEventListener('touchstart',keepFocus,{passive:false});
  /* Keeping the cursor cancels the pointer's default, so the browser never sets :active here; data-pressed says
     the same thing for the one press rule in stage2-base.css (v0.9.144), so these buttons dim like every other. */
  let pressed=null;const unpress=()=>{pressed?.removeAttribute('data-pressed');pressed=null;};
  root.addEventListener('pointerdown',e=>{unpress();pressed=e.target.closest('button');pressed?.setAttribute('data-pressed','');});
  root.addEventListener('pointerup',e=>{const b=e.target.closest('button');if(b&&b===pressed){e.preventDefault();act(b.dataset.act);}unpress();});
  root.addEventListener('pointercancel',unpress);root.addEventListener('pointerleave',unpress);
  root.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&e.detail===0)act(b.dataset.act);});}
 function render(){
  const state=job?.state||'idle';root.dataset.state=state;root.toggleAttribute('data-long',['error','ask','pending','closed','voice-ask'].includes(state));let kids;
  if(state==='idle'){const who=readLabel(field);
   kids=[readOn(field)?el('button',{type:'button',class:'pos-dict-read','data-act':'read','aria-label':who,title:who,html:SPEAKER}):null,
    micOn()?el('button',{type:'button',class:'pos-dict-mic','data-act':pending?'pending':'start','aria-label':pending?'Speak instead of typing (an earlier recording is waiting)':'Speak instead of typing',title:pending?'An earlier recording is waiting':'Speak instead of typing',html:SVG}):null,micOn()&&pending?el('span',{class:'pos-dict-dot','aria-hidden':'true'}):null];}
  else if(state==='reading')kids=job.speaking?[el('span',{class:'pos-dict-wave','aria-hidden':'true'},el('i'),el('i'),el('i')),el('span',{class:'pos-dict-msg',role:'status'},'Reading'),btn('■','stop-read',{'aria-label':'Stop reading',title:'Stop reading (Escape)'})]
   :[el('span',{class:'pos-dict-spin','aria-hidden':'true'}),el('span',{class:'pos-dict-msg',role:'status'},job.loading!=null?voiceLoading(job.loading):'Getting ready…'),btn('■','stop-read',{'aria-label':'Stop reading',title:'Stop reading (Escape)'})];
  else if(state==='voice-ask')kids=[el('span',{class:'pos-dict-msg'},`The reading voice for ${here()} (about ${job.mb} MB) downloads once, then reads offline.${speech()?.stopNote?.()||''}`),btn('Download','voice-yes',{class:'pos-dict-go'}),btn('Not now','voice-no',{title:'Read with this device\'s own voice this time'})];
  else if(state==='recording')kids=[el('span',{class:'pos-dict-rec','aria-hidden':'true'}),el('span',{class:'pos-dict-time',role:'timer'},clock(Date.now()-job.started)),btn('Done','done',{class:'pos-dict-go','aria-label':'Done speaking: write it'}),btn('✕','cancel',{'aria-label':'Stop without writing',title:'Stop without writing'})];
  else if(state==='ask')kids=[el('span',{class:'pos-dict-msg'},`The voice model for ${here()} (about ${MODEL_MB} MB) downloads once, then works offline.${stopNote()}`),btn('Download','download',{class:'pos-dict-go'}),btn('Not now','later')];
  else if(state==='working')kids=[el('span',{class:'pos-dict-spin','aria-hidden':'true'}),el('span',{class:'pos-dict-msg',role:'status'},job.loading!=null?loadingText(job.loading):`Writing… (${job.where==='laptop'?'your computer':here()})`)];
  else if(state==='said')kids=[el('span',{class:'pos-dict-msg',role:'status'},job.message)];
  else if(state==='error')kids=[el('span',{class:'pos-dict-msg',role:'alert'},job.message),job.clip?btn('Try again','retry',{class:'pos-dict-go'}):null,btn(job.clip?'Discard':'Close','discard')];
  else if(state==='closed')kids=[el('span',{class:'pos-dict-msg',role:'alert'},'The field closed before the words were ready.'),btn('Copy text','copy',{class:'pos-dict-go'}),btn('Discard','discard')];
  else if(state==='pending')kids=[el('span',{class:'pos-dict-msg'},`An earlier recording (${clock(pending.ms)}) was not written yet.`),btn('Write it here','write-pending',{class:'pos-dict-go'}),btn('Discard','drop-pending'),btn('New','start')];
  root.replaceChildren(...kids.filter(Boolean));}
 function set(next){job=next;if(root){render();placed='';anchor();}}
 function end(){clearInterval(tick);tick=null;try{PersonalOSWriting.speaking(false);}catch{}job=null;if(!writable(field)||!field?.isConnected)field=writable(host(document.activeElement))?host(document.activeElement):null;show();}
 function fail(message,clip){clearInterval(tick);set({...job,state:'error',message,clip});}
 const said=(message,ms=2600)=>{set({...job,state:'said',message});setTimeout(()=>{if(job?.state==='said'&&job.message===message)end();},ms);};
 const why=e=>e?.name==='NotAllowedError'||e?.name==='SecurityError'?'The microphone is not allowed for this page. Allow it in the browser\'s settings for this site.':e?.name==='NotFoundError'?'No microphone was found.':'The microphone could not start: '+(e?.message||e);

 async function act(what){
  try{
   if(what==='start'){if(!field)return;await start();}
   else if(what==='done')await done();
   else if(what==='cancel'){job?.rec?.cancel();end();}
   else if(what==='pending'){set({state:'pending',el:field,caret:caretOf(field)});}
   else if(what==='write-pending'){const p=pending;pending=null;set({state:'working',el:field,caret:caretOf(field),clip:p});await write();}
   else if(what==='drop-pending'){const p=pending;pending=null;forget(p.id);end();}
   else if(what==='retry')await write();
   else if(what==='discard'){if(job?.clip)forget(job.clip.id);end();}
   else if(what==='copy'){try{await navigator.clipboard.writeText(job.text);}catch{}said('Copied. Paste it where you like.');}
   else if(what==='download'||what==='later')job?.answer?.(what==='download');
   else if(what==='read')read();
   else if(what==='stop-read'){job?.reader?.stop();end();}
   else if(what==='voice-yes'||what==='voice-no'){const answer=job?.answer;set({...job,state:'reading',answer:null,loading:what==='voice-yes'?0:null});answer?.(what==='voice-yes');}
  }catch(e){console.warn('Dictation',e);fail(String(e?.message||e),job?.clip);}}
 async function start(){
  const target=field,caret=caretOf(target);set({state:'recording',el:target,caret,started:Date.now()});
  try{PersonalOSWriting.speaking(true);}catch{}
  let rec;try{rec=await record();}catch(e){return fail(why(e));}
  if(job?.state!=='recording'){rec.cancel();return;}
  job.rec=rec;job.started=rec.started;
  tick=setInterval(()=>{if(job?.state!=='recording')return;const t=root?.querySelector('.pos-dict-time');if(t)t.textContent=clock(Date.now()-job.started);if(Date.now()-job.started>=MAX_MS)act('done');},1000);}
 async function done(){
  if(job?.state!=='recording'||!job.rec)return;clearInterval(tick);tick=null;
  const ms=Date.now()-job.started;set({...job,state:'working'});
  const blob=await job.rec.stop(),clip={id:'clip-'+Date.now().toString(36),blob,ms,at:new Date().toISOString()};
  job.clip=clip;await keep(clip);await write();}
 /* Read the selection, else from the cursor to the end, else the whole field (v0.9.141). Called in the tap (a phone
    plays sound only after one); pressing 🔊 keeps the cursor where it was. */
 const readLabel=el=>({selection:'Read the selection aloud',cursor:'Read aloud from the cursor'}[speech()?.readsFrom?.(el)]||'Read aloud');
 function read(){
  const target=field;if(!target||!speech())return;const text=speech().textOf(target);
  if(!text.trim())return said('Nothing to read here.');
  set({state:'reading',el:target,speaking:false,loading:null});try{PersonalOSWriting.speaking(true);}catch{}
  const mine=speech().read(text,{onState:(st,d)=>{
   if(!job||job.reader!==mine&&job.reader)return;
   if(st==='ask')set({...job,state:'voice-ask',answer:d.answer,mb:d.mb});
   else if(st==='loading'){job.loading=d||0;const m=root?.querySelector('.pos-dict-msg');if(m&&job.state==='reading')m.textContent=voiceLoading(job.loading);}
   else if(st==='speaking')set({...job,state:'reading',speaking:true,loading:null});
   else if(st==='done'){if(['reading','voice-ask'].includes(job.state))end();}
   else if(st==='error')fail(d);}});
  if(job&&['reading','voice-ask','said','error'].includes(job.state))job.reader=mine;}

 /* Words from sound (16 kHz, one channel) for other features: review by voice (src/voice-review.js).
    The same order as the microphone: the computer when it answers (looked for once a minute, while the last
    answer is used, so a word never waits for the look; v0.9.150), else this page's model. ask(mb) is called before that model's first download; without a yes,
    no download. language: 'en' and so on, or nothing to detect it. live (v0.9.155, review by voice): the computer is
    waited for 2.5 s at most, not 8, and maxTokens bounds how much this page's Whisper writes (a rating is a word; a
    loop of "Thank you." on a short sound no longer takes seconds). Returns {text, where}. */
 let reach={base:'',ok:false,at:0};
 const look=base=>reachable(base,1500).then(ok=>{reach={base,ok,at:Date.now()};return ok;});
 /* Before the first word (review by voice starts): the computer looked for, or this device's model loaded if it was
    downloaded before, so the first "final answer" does not wait for it (v0.9.150). Never a download. */
 async function prewarm({words=false}={}){const s=settings(),base=laptop();if(s.engine==='off')return;
  /* words: this device's own model, which scores the words waited for (spot), even with a computer near. */
  if(!(words&&s.modelReady)&&s.engine!=='device'&&base&&await look(base))return;
  if(s.engine!=='laptop'&&s.modelReady&&!Engine.worker&&!Engine.page)await(loadingNow??=Engine.load().finally(()=>{loadingNow=null;}));}
 let loadingNow=null;
 async function transcribe(audio,{ask,language,live=false,maxTokens=0}={}){
  const s=settings(),base=laptop();
  if(s.engine==='off')throw new Error('Voice to text is off (Spirit › Settings › Voice to text)');
  if(!heard(audio))return {text:'',where:'none'};
  let why='';
  if(s.engine!=='device'&&base){
   if(reach.base!==base||!reach.at)await look(base);else if(Date.now()-reach.at>60000){reach.at=Date.now();look(base);}
   if(reach.ok){try{return {text:await onLaptop(base,audio,language,live?2500:8000),where:'laptop'};}catch(e){why=e?.name==='TimeoutError'?'your computer did not answer':e.message;reach.ok=false;}}else why='your computer cannot be reached';
   if(s.engine==='laptop')throw new Error(why);}
  else if(s.engine==='laptop')throw new Error('No computer is set up for voice to text (Spirit › Settings › Voice to text)');
  if(!Engine.worker&&!Engine.page&&!settings().modelReady){if(!ask||!(await ask(MODEL_MB)))throw new Error('Whisper is not on this device yet');}
  if(loadingNow)await loadingNow.catch(()=>{});
  if(!Engine.worker&&!Engine.page)await Engine.load();
  const o={...(language?{language}:{}),...(maxTokens?{maxTokens}:{})},r=await Engine.run(audio,Object.keys(o).length?o:null);return {text:clean(r.text),where:'device',language:r.language};}

 /* One of a few words, scored by this device's Whisper (v0.9.156): a computer's Whisper only sends words back. */
 const spots=()=>{const s=settings();return s.engine!=='off'&&s.engine!=='laptop'&&!!(Engine.worker||Engine.page||s.modelReady);};
 async function spot(audio,opts){if(!heard(audio))return {word:null,score:-Infinity,free:null,silence:1,text:''};
  if(loadingNow)await loadingNow.catch(()=>{});if(!Engine.worker&&!Engine.page)await Engine.load();return Engine.spot(audio,opts);}

 /* Words from the kept recording: the computer first when it can be reached, then this page. */
 async function write(){
  const {clip}=job;set({...job,state:'working',loading:null,where:null});
  let audio;try{audio=await pcm(clip.blob);}catch(e){return fail('This recording could not be read ('+(e?.message||e)+').',clip);}
  if(!heard(audio)){forget(clip.id);return said('I did not hear anything.');}
  const s=settings(),base=laptop();let text=null,laptopWhy='';
  if(s.engine!=='device'&&base){
   set({...job,where:'laptop'});
   if(await reachable(base)){const t0=Date.now();try{text=await onLaptop(base,audio);last={where:'laptop',ms:Date.now()-t0};}catch(e){laptopWhy=e.message;}}
   else laptopWhy='your computer cannot be reached';
   if(text==null&&s.engine==='laptop')return fail(`Not written: ${laptopWhy}. The recording is kept.`,clip);}
  else if(s.engine==='laptop')return fail('No computer is set up for voice to text (Spirit › Settings › Voice to text). The recording is kept.',clip);
  if(text==null){
   if(!Engine.worker&&!Engine.page&&!settings().modelReady){
    const yes=await new Promise(answer=>set({...job,state:'ask',answer}));
    if(!yes)return fail('Not written yet. The recording is kept.',clip);}
   set({...job,state:'working',where:'device',loading:Engine.worker||Engine.page?null:0});
   try{if(!Engine.worker&&!Engine.page)await Engine.load(v=>{if(job){job.loading=v;const m=root?.querySelector('.pos-dict-msg');if(m)m.textContent=loadingText(v);}});
    set({...job,loading:null});const t0=Date.now(),r=await Engine.run(audio);text=clean(r.text);last={where:'device',device:Engine.device,language:r.language,ms:Date.now()-t0};}
   catch(e){Engine.stop();return fail(`Not written: ${e.message}.${laptopWhy?' (Computer: '+laptopWhy+'.)':''} The recording is kept.`,clip);}}
  if(!text){forget(clip.id);return said('I could not make out any words.');}
  if(!insert(job.el,job.caret,text)){forget(clip.id);clearInterval(tick);return set({...job,state:'closed',text});}
  forget(clip.id);end();}

 /* Following the cursor. */
 /* Ahead of the 🔊 (v0.9.124): when an editor gets the cursor, and when the owner pauses in it, the reading
    voice gets ready (PersonalOSSpeech.warm: loads Kokoro if it was downloaded before, makes the first piece).
    Then (v0.9.141) the rest of what the 🔊 would read, from the cursor, is made too, so a reading does not wait
    before each sentence where Kokoro is slower than speech: only while the owner is not using the OS (the same
    minute as Anki's preparing, PersonalOSBusy), up to about 3 minutes of speech on a phone and 12 elsewhere;
    a new cursor, other text, or leaving the editor starts it again or ends it. */
 let aheadT=0,aheadRun=0;
 const AHEAD_CHARS=()=>matchMedia('(pointer:coarse)').matches?3000:12000;
 function ahead(ms){clearTimeout(aheadT);aheadT=setTimeout(()=>{aheadT=0;if(job||!field||!readOn(field))return;
  const run=++aheadRun,el=field,gone=()=>run!==aheadRun||field!==el;let text='';try{text=speech().textOf(el);}catch{return;}
  const busy=()=>!!window.PersonalOSBusy?.active?.()||document.hidden||!!job;
  /* warm says whether Kokoro is here and ready ahead is on (no download, no other voice). */
  speech().warm(text).then(ok=>ok&&text.trim()&&!gone()?speech().prepare([text],{limit:AHEAD_CHARS(),pause:busy,cancel:gone}):null).catch(()=>{});},ms);}
 function focusin(e){const t=host(e.target);if(!writable(t))return;field=t;if(!job)show();else anchor();if(readOn(t))ahead(800);}
 function focusout(){setTimeout(()=>{const a=host(document.activeElement);if(writable(a)){field=a;}else if(!root?.contains(document.activeElement)){field=null;aheadRun++;}if(!job)show();},0);}
 async function boot(){
  document.addEventListener('focusin',focusin,true);document.addEventListener('focusout',focusout,true);
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;
   if(job?.state==='recording'){e.preventDefault();e.stopPropagation();act('cancel');}
   else if(job?.state==='reading'||job?.state==='voice-ask'){e.preventDefault();e.stopPropagation();act('stop-read');}},true);
  addEventListener('scroll',soon,true);addEventListener('resize',soon);visualViewport?.addEventListener('resize',soon);visualViewport?.addEventListener('scroll',soon);
  /* Typing moves the caret too: only a shown 🔊 is looked at, and only its label changes. */
  document.addEventListener('selectionchange',()=>{const b=!job&&root&&!root.hidden?root.querySelector('.pos-dict-read'):null;if(!b||!field)return;ahead(1500);
   const who=readLabel(field);if(b.getAttribute('aria-label')!==who){b.setAttribute('aria-label',who);b.title=who;}});
  try{const kept=(await clips('all'))||[];kept.sort((a,b)=>a.at<b.at?1:-1);pending=kept[0]||null;}catch{}
  const a=host(document.activeElement);if(writable(a))field=a;
  if(field)show();}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();

 /* Spirit › Settings › Voice to text. */
 function settingsCard(){
  const s=settings(),origin=location.origin==='null'?'*':location.origin;
  const label=(text,input,hint)=>el('label',{class:'sp-field'},el('span',{},text),input,hint?el('small',{class:'sp-muted'},hint):null);
  const engine=el('select',{onchange:e=>{save({engine:e.target.value});show();}},[['auto','Automatic: my computer first, this device otherwise'],['laptop','Only my computer'],['device','Only this device'],['off','Off (no microphone)']].map(([v,t])=>el('option',{value:v},t)));engine.value=s.engine;
  const url=el('input',{value:s.laptopUrl,spellcheck:'false',placeholder:'https://<computer>.<tailnet>.ts.net:8443',onchange:e=>save({laptopUrl:e.target.value.trim()})});
  const diag=el('p',{class:'sp-muted',role:'status'});
  const test=btn('Test connection','test',{onclick:async()=>{const base=laptop();if(!base){diag.textContent='No address yet.';return;}diag.textContent='Checking…';diag.textContent=await reachable(base,4000)?'Your computer answers at '+base+'.':'Not reachable at '+base+'. Is whisper-server running, and (from the phone) is Tailscale on?';}});
  const progress=el('progress',{max:1,value:0,hidden:true}),stat=el('p',{class:'sp-muted'},`Model on ${here()}: Whisper base, about ${MODEL_MB} MB, downloaded once${s.modelReady?' (downloaded)':''}. It writes in the language you speak; it is less accurate than Whisper large on your computer.`);
  const get=btn(s.modelReady?'Check the model':'Download now','get',{onclick:async()=>{get.disabled=true;progress.hidden=false;try{await Engine.load(v=>{progress.value=v;});stat.textContent=`Model ready on ${here()} (${Engine.device==='webgpu'?'using the graphics chip':'without the graphics chip, slower'}).`;}catch(e){stat.textContent='Could not download: '+e.message;get.disabled=false;}progress.hidden=true;}});
  return el('section',{class:'sp-card','data-pos-dictation-settings':''},el('h4',{},'Voice to text'),
   el('p',{class:'sp-muted'},'The microphone appears in the corner of any text field you are in. What you say is written where the cursor is, in the language you speak. Nothing you say leaves your devices.'),
   label('Write what I say with',engine),
   label('Whisper on my computer',url,'Whisper large on your computer, reached as Spirit reaches Ollama. On the computer itself: http://localhost:8178. Leave empty to use this device only.'),
   el('div',{class:'sp-actions'},test),diag,stat,progress,el('div',{class:'sp-actions'},get),
   el('details',{},el('summary',{},'Set up Whisper on your computer'),el('pre',{},
`# macOS with Homebrew (Windows and Linux: github.com/ggml-org/whisper.cpp)
brew install whisper-cpp
mkdir -p ~/whisper && curl -L -o ~/whisper/ggml-large-v3-turbo.bin \\
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin

# Start it (leave it running; -l auto writes in the language you speak):
whisper-server -m ~/whisper/ggml-large-v3-turbo.bin -l auto \\
  --host 127.0.0.1 --port 8178 --inference-path /v1/audio/transcriptions
# On this computer, the address is http://localhost:8178

# Phone access, on the computer (Tailscale, as for Ollama):
tailscale serve --bg --https=8443 8178
# Then on the phone: https://<computer>.<tailnet>.ts.net:8443

# large-v3-turbo is Whisper large with a faster decoder, nearly as accurate.
# For the full large-v3, download ggml-large-v3.bin instead (slower).
# This page's origin, if your server asks: ${origin}`)));}

 return Object.freeze({settings,save,settingsCard,writable,transcribe,spots,spot,prewarm,stopNote,refresh:()=>{if(!job)show();},
  get state(){return job?.state||(root&&!root.hidden?'idle':'hidden');},
  /* The last words written: where, and for this device's model the language it heard and how long it took. */
  get last(){return last;},
  /* For tests: the pieces that do not need a microphone. */
  _test:{wav,mono16k,clean,heard,insert,caretOf,Engine,reachable,onLaptop}});
})();
