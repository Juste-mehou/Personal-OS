/* Review by voice (v0.9.125). In a deck's review, 🎧 Voice turns the review into a conversation: the OS
   reads the card's front (the deletion said as "blank"), listens while the owner answers, for as long
   as they think, until they say the code word ("final answer" unless changed), checks the words, says
   whether they were right and reads the answer back, then listens for the rating: again, hard, good or
   easy. Image occlusion cards are said to be image cards and wait for a tap. Taps and keys keep working
   throughout; the voice follows them.

   Premises (the owner's choices of 2026-12-04 and 2026-12-05; docs/Personal_OS_Architecture.md §11.25):
   1. The rating is always the owner's: the check is said, never applied. A misheard word cannot reach
      the schedule; what the owner says or taps is what a tap would have done (Session.answer).
   2. Nothing said leaves the owner's devices: Whisper on the owner's computer, else on this device
      (PersonalOSDictation.transcribe); Kokoro on this device, else its own voice (PersonalOSSpeech).
   3. One side talks at a time: the microphone stays open for the session, but what it hears while the
      OS speaks (and just after) is dropped, so the OS never answers itself.
   4. On an iPhone the audio session stays 'play-and-record' for the whole session (Safari refuses the
      microphone otherwise, v0.9.123); it is given back at the end. The screen is kept awake.
   5. Waiting is the cost: the verdicts, the answer and the likely next question are made ahead while
      the owner speaks (PersonalOSSpeech.warm). The pure parts are in the kernel (src/kernel/voice.js). */
const PersonalOSVoiceReview=window.PersonalOSVoiceReview=(()=>{
 const KEY='pos:voice-review:v1',LAB='pos:voice-review:lab';
 const DEFAULTS={code:'final answer',readBack:'sentence',language:'en',introduced:false};
 const settings=()=>{try{return {...DEFAULTS,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{return {...DEFAULTS};}};
 const save=patch=>{const s={...settings(),...patch};try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}return s;};
 const lab=()=>{try{return JSON.parse(localStorage.getItem(LAB)||'null');}catch{return null;}};
 const K=()=>PersonalOSKernel,A=()=>window.PersonalOSAnki,S=()=>window.PersonalOSSpeech,D=()=>window.PersonalOSDictation;
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 const VERDICT={right:'Right.',close:'Close.',wrong:'Not quite.',unclear:'I did not catch an answer.',pass:''};
 const LIKELY=['right','close','wrong'];
 const SHOWN={right:'Right',close:'Close',wrong:'Not it',unclear:'Nothing heard',pass:'Passed'};
 const hooks={};let run=null,strip=null;

 /* The microphone, open for the whole session; the kernel's segmenter cuts what it hears at pauses. */
 const Mic={
  async open(onPiece){
   this.seg=K().voiceSegmenter();this.onPiece=onPiece;this.quietUntil=0;
   if(lab()?.noMic)return;
   const session=navigator.audioSession;this.session=session;this.before=session?.type;try{if(session)session.type='play-and-record';}catch{}
   try{this.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}catch(e){this.restore();throw e;}
   let ctx=null;try{ctx=typeof stage2AudioContext==='function'?stage2AudioContext():null;}catch{}
   if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();}this.ctx=ctx;try{ctx.resume?.();}catch{}
   this.src=ctx.createMediaStreamSource(this.stream);this.node=ctx.createScriptProcessor(4096,1,1);this.sink=ctx.createGain();this.sink.gain.value=0;
   this.node.onaudioprocess=e=>this.push(e.inputBuffer.getChannelData(0),ctx.sampleRate);
   this.src.connect(this.node);this.node.connect(this.sink);this.sink.connect(ctx.destination);},
  /* While the OS speaks, and a moment after, nothing heard counts (premise 3). */
  push(data,rate){if(!this.seg||!run)return;if(run.speaking||Date.now()<this.quietUntil){this.seg.reset();return;}
   for(const piece of this.seg.push(new Float32Array(data),rate))this.onPiece?.(piece,rate);},
  restore(){try{if(this.session?.type==='play-and-record')this.session.type=this.before&&this.before!=='play-and-record'?this.before:'auto';}catch{}this.session=null;},
  close(){try{if(this.node)this.node.onaudioprocess=null;this.src?.disconnect();this.node?.disconnect();this.sink?.disconnect();}catch{}
   try{this.stream?.getTracks().forEach(t=>t.stop());}catch{}this.stream=this.src=this.node=this.sink=null;this.seg=null;this.restore();}};

 /* What was heard, in order: each piece is written by Whisper, then handed to whoever is listening, if
    it was said in the same step (a piece from the answer is not a rating). */
 function heardPiece(audio,rate){if(!run)return;const step=run.step,a16=K().voiceResample(audio,rate,16000);run.writing++;paint();
  run.words=run.words.then(async()=>{let text='';
   try{const r=await(hooks.transcribe?hooks.transcribe(a16):D().transcribe(a16,{ask:askWhisper,language:settings().language==='auto'?undefined:settings().language}));text=(r?.text||'').trim();if(run)run.problem='';}
   catch(e){if(run){run.problem='Could not write what you said: '+(e?.message||e)+'.';}}
   if(!run)return;run.writing--;paint();if(text&&run.step===step)deliver({kind:'piece',text});});}
 function deliver(ev){if(!run)return;const w=run.waiter;if(w){run.waiter=null;w(ev);}else if(ev.kind==='piece')run.inbox.push(ev);else run.interrupt=ev;}
 /* The next piece heard, or what interrupted (a tap changed the card, a button, Stop). */
 function next(){if(!run)return Promise.resolve({kind:'stopped'});
  if(run.interrupt){const e=run.interrupt;run.interrupt=null;return Promise.resolve(e);}
  if(run.inbox.length)return Promise.resolve(run.inbox.shift());
  return new Promise(ok=>{run.waiter=ok;});}
 /* A new step: what was heard before it no longer counts. */
 function step(name,status){if(!run)return;run.step++;run.stage=name;run.status=status||'';run.inbox=[];paint();}

 /* Speaking: Kokoro, or the device's voice, through PersonalOSSpeech; the microphone deaf meanwhile. */
 async function say(text){
  if(!run||!text||!text.trim())return;run.speaking=true;paint();
  try{const sp=S();if(hooks.speak)await hooks.speak(text);
   else if(sp?.enabled())await sp.speak(text,{onState:(st,d)=>{if(st==='ask')ask(`The reading voice for this device (about ${d.mb} MB) downloads once, then reads offline.${S()?.stopNote?.()||''}`,'Download',"This device's voice").then(yes=>d.answer(yes));}});
   else await sleep(400);}
  finally{if(run){run.speaking=false;Mic.quietUntil=Date.now()+350;paint();}}}
 const ready=text=>{try{if(text)S()?.warm?.(text);}catch{}};
 /* A question in the strip, answered by a tap. */
 function ask(message,yes,no){return new Promise(ok=>{if(!run)return ok(false);run.question={message,yes,no,answer:v=>{if(run)run.question=null;paint();ok(v);}};paint();});}
 const askWhisper=mb=>ask(`Whisper (about ${mb} MB) downloads once, to write what you say on this device.${D()?.stopNote?.()||''}`,'Download','Stop');

 /* The card as the screen has it: deck session, card and side. A change the loop did not make is a tap. */
 const keyNow=()=>{const s=A()?.Session?.active;return s?(s.current?.id??'none')+'|'+s.side:'none';};
 function watch(){if(!run)return;const k=keyNow();if(k!==run.key){run.key=k;deliver({kind:'changed'});}}
 const ui=()=>A()?.ui;
 const isImage=note=>note.kind==='occlusion'||!!note.masks?.length;
 function reveal(){ui()?.reveal();if(run)run.key=keyNow();}
 function rate(n){ui()?.answer(n);if(run)run.key=keyNow();}
 /* The card most likely next (the queue as it will be once this one is answered), to make its question ahead. */
 function likelyNext(){try{const s=A().Session.active,cur=s.current,m=A().model(),q={main:s.queue.main.filter(c=>c.id!==cur?.id),learning:s.queue.learning.filter(c=>c.id!==cur?.id)};
  const c=K().ankiNextCard(q,s.timing,m.meta?.learnAhead||1200);const card=c&&(m.cardsById.get(c.id)||c),note=card&&m.notes.get(card.noteId);
  if(!note||isImage(note))return '';return K().voiceCard(note.text||'',card.ord,note.extra||'').front;}catch{return '';}}
 const back=c=>{const mode=settings().readBack,answer=(c.answers.join(' and ')||c.sentence).replace(/[\s.]*$/,'.');
  return mode==='answer'?answer:mode==='extra'&&c.extra?c.sentence.replace(/[\s.]*$/,'.')+'\n'+c.extra:c.sentence;};

 async function loop(){
  const first=!settings().introduced;save({introduced:true});
  await say(first?`Review by voice. After each question, say your answer, then “${settings().code}”. Then rate it: again, hard, good, or easy.`:'Review by voice.');
  while(run){
   const s=A()?.Session?.active;if(!s){end();return;}
   /* The card as it is now; a tap after this point is news (watch), and so is any change seen after speaking. */
   const card=s.current;let expect=run.key=keyNow();run.interrupt=null;run.said='';run.verdict=null;const moved=()=>!run||keyNow()!==expect;
   if(!card){step('done','Done for now.');await say('Done for now.');end();return;}
   const m=A().model(),note=m.notes.get(card.noteId);
   if(!note||isImage(note)){
    step('image','Image card: look at the screen, then tap Show answer and your rating.');await say('Image card. Look at the screen.');
    for(;;){if(moved())break;const e=await next();if(!run)return;if(e.kind==='stopped'||e.kind==='stop'){end();return;}if(e.kind==='changed')break;
     if(e.kind==='piece'&&K().voiceCommand(e.text,['stop'])){end();return;}}
    continue;}
   const c=K().voiceCard(note.text||'',card.ord,note.extra||'');run.card=c;
   if(s.side==='front'){
    step('ask','Reading the question…');await say(c.front);if(moved())continue;
    /* While the owner thinks and answers: the verdicts and this card's answer are made ahead. */
    step('answer',`Listening. Say “${settings().code}” when you are done.`);for(const v of LIKELY)ready(VERDICT[v]);ready(back(c));
    const got=await answer(c);if(!run)return;
    if(got.kind==='stop'||got.kind==='stopped'){end();return;}
    if(got.kind==='changed'||moved())continue;
    run.verdict=got.kind==='pass'?{verdict:'pass'}:K().voiceMatch(got.text,c.answers);
    reveal();expect=run.key;step('tell','Reading the answer…');ready(likelyNext());
    await say(VERDICT[run.verdict.verdict]);if(moved())continue;
    await say(back(c));if(moved())continue;}
   /* The rating. */
   step('rate','Say again, hard, good, or easy.');ready(likelyNext());let asked=false;
   for(;;){
    if(moved())break;const e=await next();if(!run)return;
    if(e.kind==='stopped'||e.kind==='stop'){end();return;}
    if(e.kind==='changed')break;
    if(e.kind!=='piece')continue;
    run.said=e.text;paint();
    const cmd=K().voiceCommand(e.text,['rate','repeat','more','previous','stop']);
    if(!cmd){if(!asked){asked=true;await say('Again, hard, good, or easy?');}continue;}
    if(cmd.kind==='stop'){end();return;}
    if(cmd.kind==='rate'){rate(cmd.value);break;}
    if(cmd.kind==='previous'){if(A().Session.undo()){ui()?.render();run.key=keyNow();}break;}
    if(cmd.kind==='repeat')await say(back(c));
    if(cmd.kind==='more')await say(c.extra||'This card has no extra.');}}}
 /* The answer: pieces gathered until one ends with the code word. "Pass" or "repeat" alone act at once;
    Done takes what was said so far. */
 async function answer(c){
  for(;;){
   const e=await next();if(!run)return {kind:'stopped'};
   if(e.kind==='done')return run.said?{kind:'answer',text:run.said}:{kind:'pass'};
   if(e.kind!=='piece')return e;
   const cmd=K().voiceCommand(e.text,['pass','repeat','stop']);
   if(cmd&&(cmd.kind!=='repeat'||!run.said)){if(cmd.kind==='repeat'){step('ask','Reading the question…');await say(c.front);step('answer',`Listening. Say “${settings().code}” when you are done.`);continue;}return {kind:cmd.kind};}
   run.said=(run.said+' '+e.text).trim();paint();
   const end=K().voiceEnd(run.said,settings().code);if(end){run.said=end.answer;return end.answer?{kind:'answer',text:end.answer}:{kind:'pass'};}}}

 /* Start, in the tap on 🎧 Voice (a phone opens the microphone and plays sound only after a tap). */
 async function start(){
  if(run||!A()?.Session?.active)return;
  run={step:0,stage:'start',status:'Starting…',key:keyNow(),inbox:[],waiter:null,interrupt:null,speaking:false,writing:0,said:'',verdict:null,problem:'',question:null,words:Promise.resolve()};
  try{typeof stage2AudioContext==='function'&&stage2AudioContext();}catch{}
  paint();ui()?.render();try{PersonalOSWriting.speaking(true);}catch{}
  try{await Mic.open(heardPiece);}catch(e){const why=e?.name==='NotAllowedError'?'The microphone is not allowed for this page.':'The microphone could not start: '+(e?.message||e);end(why);return;}
  wake();run.timer=setInterval(watch,250);
  loop().catch(e=>{console.warn('Review by voice',e);end('Review by voice stopped: '+(e?.message||e));});}
 function end(message){
  if(!run)return;const r=run;run=null;clearInterval(r.timer);r.waiter?.({kind:'stopped'});r.question?.answer(false);
  try{S()?.stop();}catch{}Mic.close();sleepAgain();try{PersonalOSWriting.speaking(false);}catch{}
  last=message||null;paint();ui()?.render();}
 let last=null,lock=null;
 async function wake(){try{lock=await navigator.wakeLock?.request('screen');}catch{}}
 function sleepAgain(){try{lock?.release();}catch{}lock=null;}
 document.addEventListener('visibilitychange',()=>{if(run&&document.visibilityState==='visible'&&!lock)wake();});

 /* The strip under the review bar: what the voice is doing, what it heard, the verdict, and the buttons. */
 const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))n[k]=v;else if(k==='text')n.textContent=v;else if(v!=null&&v!==false)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
 function paint(){
  if(!strip)strip=el('div',{class:'vr-strip',role:'region','aria-label':'Review by voice'});
  if(!run){strip.replaceChildren(...(last?[el('span',{class:'vr-status',role:'status',text:last}),el('button',{type:'button',class:'vr-btn',onclick:()=>{last=null;paint();ui()?.render();},text:'Close'})]:[]));strip.hidden=!last;return;}
  strip.hidden=false;const st=run.speaking?'speaking':run.writing?'writing':run.stage;
  const status=run.speaking?(run.stage==='tell'?'Reading the answer…':run.stage==='ask'?'Reading the question…':'Speaking…'):run.writing&&run.stage!=='rate'?'Writing what you said…':run.status;
  const kids=[el('span',{class:'vr-dot','data-state':st,'aria-hidden':'true'}),el('span',{class:'vr-status',role:'status',text:status})];
  if(run.said)kids.push(el('span',{class:'vr-heard',text:'“'+run.said+'”'}));
  if(run.verdict&&['tell','rate'].includes(run.stage))kids.push(el('span',{class:'vr-verdict vr-'+run.verdict.verdict,text:SHOWN[run.verdict.verdict]}));
  if(run.problem)kids.push(el('span',{class:'vr-problem',text:run.problem}));
  const acts=el('span',{class:'vr-actions'});
  if(run.question){kids.push(el('span',{class:'vr-question',text:run.question.message}));const q=run.question;
   acts.append(el('button',{type:'button',class:'vr-btn vr-go',onclick:()=>q.answer(true),text:q.yes}),el('button',{type:'button',class:'vr-btn',onclick:()=>q.no==='Stop'?(q.answer(false),end()):q.answer(false),text:q.no}));}
  else if(run.stage==='answer')acts.append(el('button',{type:'button',class:'vr-btn',onclick:()=>deliver({kind:'done'}),title:'End your answer here (as the code word does)',text:'Done'}),el('button',{type:'button',class:'vr-btn',onclick:()=>deliver({kind:'pass'}),title:'Show the answer without one',text:'Pass'}));
  acts.append(el('button',{type:'button',class:'vr-btn',onclick:()=>end(),'aria-label':'Stop review by voice',text:'Stop'}));
  kids.push(acts);strip.replaceChildren(...kids);}
 /* The Anki screen puts the strip under its review bar (it renders its body again on every change). */
 function stripNode(){if(!run&&!last)return null;paint();return strip;}

 /* Spirit › Settings › Review by voice. */
 function settingsCard(){
  const s=settings(),label=(text,input,hint)=>el('label',{class:'sp-field'},el('span',{text}),input,hint?el('small',{class:'sp-muted',text:hint}):null);
  const code=el('input',{type:'text',value:s.code,autocomplete:'off',spellcheck:'false','data-no-dictation':'',onchange:e=>{const v=e.target.value.trim().replace(/\s+/g,' ');if(K().voiceWords(v).length){save({code:v});e.target.value=v;}else e.target.value=settings().code;}});
  const readBack=el('select',{onchange:e=>save({readBack:e.target.value})},[['answer','The answer only'],['sentence','The sentence with the answer'],['extra','The sentence and the extra']].map(([v,t])=>el('option',{value:v,text:t})));readBack.value=s.readBack;
  const lang=el('select',{onchange:e=>save({language:e.target.value})},[['en','English'],['auto','Detected for each answer']].map(([v,t])=>el('option',{value:v,text:t})));lang.value=s.language;
  return el('section',{class:'sp-card','data-pos-voice-review-settings':''},el('h4',{text:'Review by voice'}),
   el('p',{class:'sp-muted',text:'In the Anki tab, study a deck and press 🎧 Voice (or V). The question is read; say your answer, then the code word; the OS says whether it heard the answer and reads it back; then say again, hard, good, or easy. Taps still work. Whisper writes what you say (your computer first), Kokoro reads; nothing leaves your devices.'}),
   label('Code word that ends your answer',code,'Something you would never say in an answer. Pauses never end it.'),
   label('After your answer, read',readBack),label('Your answers are in',lang,'English is surer for one-word answers; detection can mistake a word for another language.'));}

 return Object.freeze({settings,save,settingsCard,start,stop:()=>end(),toggle:()=>run?end():start(),strip:stripNode,
  get active(){return !!run;},get state(){return run?{stage:run.stage,step:run.step,said:run.said,verdict:run.verdict?.verdict||null,speaking:run.speaking,question:run.question?.message||null}:null;},
  /* For tests: stand-ins for Whisper and the voice, and sound fed as if heard. */
  _test:{hooks,Mic,feed:(samples,rate)=>Mic.push(samples,rate),piece:text=>run&&deliver({kind:'piece',text}),heardPiece}});
})();
