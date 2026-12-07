/* Review by voice (v0.9.125; simpler since v0.9.140). In a deck's review, 🎧 Voice turns the review into a
   conversation: the OS reads the card's front (the deletion said as "blank"), waits while the owner thinks,
   for as long as they like, until they say the code word ("final answer" unless changed) or tap the screen,
   reads the answer, then listens for the rating: again, hard, good or easy. Image occlusion cards are said
   to be image cards and wait for a tap. Taps and keys keep working throughout; the voice follows them.

   Premises (the owner's choices of 2026-12-04, 2026-12-05 and 2026-12-07; docs/Personal_OS_Architecture.md
   §11.25 and §11.40):
   1. The rating is always the owner's, and so is knowing whether they knew it (2026-12-07): nothing is
      checked. A misheard word cannot reach the schedule; what the owner says or taps is what a tap would
      have done (Session.answer).
   2. Nothing said leaves the owner's devices: Whisper on the owner's computer, else on this device
      (PersonalOSDictation.transcribe); Kokoro on this device, else its own voice (PersonalOSSpeech).
   3. One side talks at a time: the microphone stays open for the session, but what it hears while the
      OS speaks (and just after) is dropped, so the OS never answers itself.
   4. On an iPhone the audio session stays 'play-and-record' for the whole session (Safari refuses the
      microphone otherwise, v0.9.123); it is given back at the end. The screen is kept awake.
   5. Waiting is the cost: this card's answer and the likely next question are made ahead while the owner
      thinks (PersonalOSSpeech.warm). The pure parts are in the kernel (src/kernel/voice.js).
   6. Ready before the session (v0.9.133, the owner's choices of 2026-12-06): what the voice says is made
      once and kept on the device (PersonalOSSpeech's store), so the second time a card comes it plays at
      once. The fixed phrases (the start, the prompts) are kept for good. Every card due today
      and tomorrow, in every deck, is made ahead (Prep): on a computer whenever the OS is open and the owner
      is not using it (v0.9.138: a minute after their last key, click, tap or drag), overnight included; on a
      phone while the Anki tab is open. Start runs it even while the owner works; Pause holds it until Start.
      Keys are the words themselves, so an edited card is simply made again. Not during a session: Whisper
      and Kokoro would share the processor, and the answer would come later.
   7. While the owner answers only the code word matters (v0.9.140), so Whisper writes only the last few
      seconds before each pause, and what is heard while it is busy is joined to that: it is never more
      than one look behind, however long the owner thinks aloud. A tap needs no Whisper at all. */
const PersonalOSVoiceReview=window.PersonalOSVoiceReview=(()=>{
 const KEY='pos:voice-review:v1',LAB='pos:voice-review:lab';
 const DEFAULTS={code:'final answer',readBack:'sentence',language:'en',introduced:false,prep:'auto'};
 const settings=()=>{try{return {...DEFAULTS,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{return {...DEFAULTS};}};
 const save=patch=>{const s={...settings(),...patch};try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}return s;};
 const lab=()=>{try{return JSON.parse(localStorage.getItem(LAB)||'null');}catch{return null;}};
 const K=()=>PersonalOSKernel,A=()=>window.PersonalOSAnki,S=()=>window.PersonalOSSpeech,D=()=>window.PersonalOSDictation;
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 /* The phrases every session says: the kernel's, read when needed (it loads first). */
 const say_=()=>K().voicePhrases(settings().code);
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
    it was said in the same step (a piece from the answer is not a rating); a piece whose step has passed is
    not written at all. While the owner answers only the code word matters (premise 7): Whisper writes the
    last few seconds before the pause, and pieces heard while it is busy are joined first. */
 const tailSamples=()=>Math.round(16000*Math.max(3.5,1.5+0.6*K().voiceWords(settings().code).length));
 function heardPiece(audio,rate){if(!run)return;const r=run,step=r.step,a16=K().voiceResample(audio,rate,16000);
  if(r.stage==='answer'){const last=r.pending.at(-1),prev=last?.tail&&last.step===step?r.pending.pop().audio:null;
   let a=a16;if(prev){a=new Float32Array(prev.length+a16.length);a.set(prev);a.set(a16,prev.length);}
   const n=tailSamples();r.pending.push({step,tail:true,audio:a.length>n?a.slice(a.length-n):a});}
  else r.pending.push({step,audio:a16});
  pump(r);}
 async function pump(r){if(r.pumping)return;r.pumping=true;
  try{while(run===r&&r.pending.length){const p=r.pending.shift();if(p.step!==r.step)continue;
   r.writing++;paint();let text='';
   try{const out=await(hooks.transcribe?hooks.transcribe(p.audio):D().transcribe(p.audio,{ask:askWhisper,language:settings().language==='auto'?undefined:settings().language}));text=(out?.text||'').trim();r.problem='';}
   catch(e){r.problem='Could not write what you said: '+(e?.message||e)+'.';}
   r.writing--;if(run!==r)return;paint();if(text&&r.step===p.step)deliver({kind:'piece',text});}}
  finally{r.pumping=false;}}
 function deliver(ev){if(!run)return;const w=run.waiter;if(w){run.waiter=null;w(ev);}else if(ev.kind==='piece')run.inbox.push(ev);else run.interrupt=ev;}
 /* The next piece heard, or what interrupted (a tap changed the card, a button, Stop). */
 function next(){if(!run)return Promise.resolve({kind:'stopped'});
  if(run.interrupt){const e=run.interrupt;run.interrupt=null;return Promise.resolve(e);}
  if(run.inbox.length)return Promise.resolve(run.inbox.shift());
  return new Promise(ok=>{run.waiter=ok;});}
 /* A new step: what was heard before it no longer counts. */
 /* How long a pause ends what is heard: a rating is one word (short); an answer ends with the code word, so its
    pieces can be cut sooner too; anything else as before. */
 const PAUSE={rate:450,answer:600,image:600};
 function step(name,status){if(!run)return;run.step++;run.stage=name;run.status=status||'';run.inbox=[];if(Mic.seg)Mic.seg.silenceMs=PAUSE[name]||800;paint();}

 /* Speaking: Kokoro, or the device's voice, through PersonalOSSpeech; the microphone deaf meanwhile. */
 async function say(text){
  if(!run||!text||!text.trim())return;run.speaking=true;paint();
  try{const sp=S();if(hooks.speak)await hooks.speak(text);
   else if(sp?.enabled())await sp.speak(text,{onState:(st,d)=>{if(st==='ask')ask(`The reading voice for this device (about ${d.mb} MB) downloads once, then reads offline.${S()?.stopNote?.()||''}`,'Download',"This device's voice").then(yes=>d.answer(yes));}});
   else await sleep(400);}
  finally{if(run){run.speaking=false;Mic.quietUntil=Date.now()+350;paint();}}}
 const ready=(text,fixed=false)=>{try{if(text)S()?.warm?.(text,{fixed});}catch{}};
 /* A question in the strip, answered by a tap. */
 function ask(message,yes,no){return new Promise(ok=>{if(!run)return ok(false);run.question={message,yes,no,answer:v=>{if(run)run.question=null;paint();ok(v);}};paint();});}
 const askWhisper=mb=>ask(`Whisper (about ${mb} MB) downloads once, to write what you say on this device.${D()?.stopNote?.()||''}`,'Download','Stop');

 /* The card as the screen has it: deck session, card and side. A change the loop did not make is a tap. */
 const keyNow=()=>{const s=A()?.Session?.active;return s?(s.current?.id??'none')+'|'+s.side:'none';};
 function watch(){if(!run)return;const k=keyNow();if(k!==run.key){run.key=k;deliver({kind:'changed'});}}
 const ui=()=>A()?.ui;
 const isImage=note=>note.kind==='occlusion'||!!note.masks?.length;
 function reveal(){ui()?.reveal();if(run)run.key=keyNow();}
 /* A tap on the screen ends the answer, as the code word does (v0.9.140): anywhere in the Anki tab but on its
    other controls and dialogs (Show answer counts; a scroll, which ends in pointercancel, does not). The click
    that follows is swallowed, so a rating button that takes Show answer's place under the finger is not
    pressed by the same tap; only that click (where the tap was, before the next touch or press), since the
    card drawn again may take it away from the page. */
 const Tap={id:null,x:0,y:0,until:0};
 function tapEnds(t){const host=ui()?.host;if(!run||run.stage!=='answer'||!host||!(t instanceof Element)||!host.contains(t))return false;
  const c=t.closest('button,a,input,select,textarea,label,summary,[role=button],[role=dialog],[contenteditable]:not([contenteditable=false])');return !c||c.classList.contains('ak-show');}
 addEventListener('pointerdown',e=>{Tap.until=0;Tap.id=e.isPrimary&&tapEnds(e.target)?e.pointerId:null;Tap.x=e.clientX;Tap.y=e.clientY;},true);
 addEventListener('pointercancel',e=>{if(e.pointerId===Tap.id)Tap.id=null;},true);
 addEventListener('pointerup',e=>{if(e.pointerId!==Tap.id)return;Tap.id=null;
  if(!tapEnds(e.target)||Math.hypot(e.clientX-Tap.x,e.clientY-Tap.y)>12)return;Tap.until=Date.now()+500;deliver({kind:'done'});},true);
 addEventListener('click',e=>{if(Date.now()<Tap.until&&Math.hypot(e.clientX-Tap.x,e.clientY-Tap.y)<=12){Tap.until=0;e.preventDefault();e.stopImmediatePropagation();}},true);
 function rate(n){ui()?.answer(n);if(run)run.key=keyNow();}
 /* The card most likely next (the queue as it will be once this one is answered), to make its question ahead. */
 function likelyNext(){try{const s=A().Session.active,cur=s.current,m=A().model(),q={main:s.queue.main.filter(c=>c.id!==cur?.id),learning:s.queue.learning.filter(c=>c.id!==cur?.id)};
  const c=K().ankiNextCard(q,s.timing,m.meta?.learnAhead||1200);const card=c&&(m.cardsById.get(c.id)||c),note=card&&m.notes.get(card.noteId);
  if(!note||isImage(note))return '';return K().voiceCard(note.text||'',card.ord,note.extra||'').front;}catch{return '';}}
 const back=c=>K().voiceBack(c,settings().readBack);

 async function loop(){
  const first=!settings().introduced;save({introduced:true});
  await say(first?say_().intro:say_().start);
  while(run){
   const s=A()?.Session?.active;if(!s){end();return;}
   /* The card as it is now; a tap after this point is news (watch), and so is any change seen after speaking. */
   const card=s.current;let expect=run.key=keyNow();run.interrupt=null;run.said='';const moved=()=>!run||keyNow()!==expect;
   if(!card){step('done','Done for now.');await say(say_().done);end();return;}
   const m=A().model(),note=m.notes.get(card.noteId);
   if(!note||isImage(note)){
    step('image','Image card: look at the screen, then tap Show answer and your rating.');await say(say_().image);
    for(;;){if(moved())break;const e=await next();if(!run)return;if(e.kind==='stopped'||e.kind==='stop'){end();return;}if(e.kind==='changed')break;
     if(e.kind==='piece'&&K().voiceCommand(e.text,['stop'])){end();return;}}
    continue;}
   const c=K().voiceCard(note.text||'',card.ord,note.extra||'');run.card=c;
   if(s.side==='front'){
    step('ask','Reading the question…');await say(c.front);if(moved())continue;
    /* While the owner thinks: this card's answer is made ahead (if it is not kept already). */
    step('answer',`Say “${settings().code}” or tap the screen when you are ready.`);ready(back(c));
    const got=await answer(card.id);if(!run)return;
    if(got.kind==='stopped'){end();return;}
    /* Another card (a tap on Previous, an edit): start again from what the screen shows. */
    if(got.kind!=='done'||A()?.Session?.active?.current?.id!==card.id)continue;
    reveal();expect=run.key;run.said='';step('tell','Reading the answer…');ready(likelyNext());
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
    /* "Um" before the word (a short pause now cuts it apart) is not a wrong word. */
    if(!cmd){if(!asked&&K().voiceWords(e.text).some(w=>!FILLERS.has(w))){asked=true;await say(say_().rateAgain);}continue;}
    if(cmd.kind==='stop'){end();return;}
    if(cmd.kind==='rate'){rate(cmd.value);break;}
    if(cmd.kind==='previous'){if(A().Session.undo()){ui()?.render();run.key=keyNow();}break;}
    if(cmd.kind==='repeat')await say(back(c));
    if(cmd.kind==='more')await say(c.extra||say_().noExtra);}}}
 const FILLERS=new Set(['um','uh','umm','uhm','hmm','hm','mm','er','erm','ah','so','okay','ok','well','let','me','see','think','i']);
 /* The owner thinks, for as long as they like (v0.9.140): the answer ends with the code word, a tap on the
    screen (Tap), or the card turned to its answer (Show answer, Space). Nothing else said counts. */
 async function answer(cardId){
  for(;;){
   const e=await next();if(!run)return {kind:'stopped'};
   if(e.kind==='done'||e.kind==='stopped')return e;
   if(e.kind==='changed'){const s=A()?.Session?.active;return s?.current?.id===cardId&&s.side==='back'?{kind:'done'}:e;}
   if(e.kind!=='piece')continue;
   run.said=e.text;paint();
   if(K().voiceCodeHeard(e.text,settings().code))return {kind:'done'};}}

 /* Start, in the tap on 🎧 Voice (a phone opens the microphone and plays sound only after a tap). */
 async function start(){
  if(run||!A()?.Session?.active)return;
  run={step:0,stage:'start',status:'Starting…',key:keyNow(),inbox:[],waiter:null,interrupt:null,speaking:false,writing:0,said:'',problem:'',question:null,pending:[],pumping:false};
  try{typeof stage2AudioContext==='function'&&stage2AudioContext();}catch{}
  paint();ui()?.render();try{PersonalOSWriting.speaking(true);}catch{}
  try{await Mic.open(heardPiece);}catch(e){const why=e?.name==='NotAllowedError'?'The microphone is not allowed for this page.':'The microphone could not start: '+(e?.message||e);end(why);return;}
  wake();run.timer=setInterval(watch,250);
  loop().catch(e=>{console.warn('Review by voice',e);end('Review by voice stopped: '+(e?.message||e));});}
 function end(message){
  if(!run)return;const r=run;run=null;clearInterval(r.timer);r.waiter?.({kind:'stopped'});r.question?.answer(false);
  try{S()?.stop();}catch{}Mic.close();sleepAgain();try{PersonalOSWriting.speaking(false);}catch{}
  last=message||null;paint();ui()?.render();
  /* Cards were answered: look again once writing has let go (a minute after speaking). */
  Prep.soon(lab()?.prepAfter??65e3);}
 let last=null,lock=null;
 async function wake(){try{lock=await navigator.wakeLock?.request('screen');}catch{}}
 function sleepAgain(){try{lock?.release();}catch{}lock=null;}
 document.addEventListener('visibilitychange',()=>{if(run&&document.visibilityState==='visible'&&!lock)wake();});

 /* The strip under the review bar: what the voice is doing, what it heard, and the buttons. */
 const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))n[k]=v;else if(k==='text')n.textContent=v;else if(v!=null&&v!==false)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
 function paint(){
  if(!strip)strip=el('div',{class:'vr-strip',role:'region','aria-label':'Review by voice'});
  if(!run){strip.replaceChildren(...(last?[el('span',{class:'vr-status',role:'status',text:last}),el('button',{type:'button',class:'vr-btn',onclick:()=>{last=null;paint();ui()?.render();},text:'Close'})]:[]));strip.hidden=!last;return;}
  strip.hidden=false;const st=run.speaking?'speaking':run.writing?'writing':run.stage;
  const status=run.speaking?(run.stage==='tell'?'Reading the answer…':run.stage==='ask'?'Reading the question…':'Speaking…'):run.writing&&!['rate','answer'].includes(run.stage)?'Writing what you said…':run.status;
  const kids=[el('span',{class:'vr-dot','data-state':st,'aria-hidden':'true'}),el('span',{class:'vr-status',role:'status',text:status})];
  if(run.said)kids.push(el('span',{class:'vr-heard',text:'“'+run.said+'”'}));
  if(run.problem)kids.push(el('span',{class:'vr-problem',text:run.problem}));
  const acts=el('span',{class:'vr-actions'});
  if(run.question){kids.push(el('span',{class:'vr-question',text:run.question.message}));const q=run.question;
   acts.append(el('button',{type:'button',class:'vr-btn vr-go',onclick:()=>q.answer(true),text:q.yes}),el('button',{type:'button',class:'vr-btn',onclick:()=>q.no==='Stop'?(q.answer(false),end()):q.answer(false),text:q.no}));}
  acts.append(el('button',{type:'button',class:'vr-btn',onclick:()=>end(),'aria-label':'Stop review by voice',text:'Stop'}));
  kids.push(acts);strip.replaceChildren(...kids);}
 /* The Anki screen puts the strip under its review bar (it renders its body again on every change). */
 function stripNode(){if(!run&&!last)return null;paint();return strip;}

 /* ---- Prepare ahead (v0.9.133): every card due today and tomorrow, said once and kept. ---- */
 const phone=()=>{try{return matchMedia('(pointer: coarse)').matches&&Math.min(screen.width,screen.height)<700;}catch{return false;}};
 /* The owner is doing something in the OS (src/busy.js): a key, an input, a click, a tap or a drag in the last minute. */
 const busy=()=>{try{return !!window.PersonalOSBusy?.active();}catch{return false;}};
 const Prep={job:null,state:null,counts:null,last:null,timer:0,line:null,
  /* What every session may say, kept for good. */
  fixed(){const p=say_();return [p.start,p.intro,p.image,p.done,p.rateAgain,p.noExtra];},
  plan(){const m=A()?.model?.();if(!m?.meta||!m.cards?.length)return null;
   return K().voicePlan({cards:m.cards,decks:m.decks,presets:m.presets,notes:m.notes,meta:m.meta,nowMs:Date.now(),readBack:settings().readBack,learnAhead:m.meta.learnAhead||1200});},
  /* Cards whose every word is kept, today and tomorrow. */
  async count(plan=this.plan()){if(!plan||!S()?.kept)return null;const k=await S().kept(plan.cards.flatMap(c=>c.texts));let i=0;
   const out={today:{ready:0,total:0},tomorrow:{ready:0,total:0}};
   for(const c of plan.cards){let ok=true;for(const _ of c.texts)ok=k[i++]&&ok;out[c.day].total++;if(ok)out[c.day].ready++;}return out;},
  /* Kokoro is the reading voice, and review by voice has been used here, or the voice is on this device, or another
     device's speech came here: then the line shows and speech may be made here. */
  usable(){const sp=S();return !!sp&&!lab()?.noPrep&&sp.settings().engine==='kokoro'&&(settings().introduced||!!sp.modelReady||this.share?.got>0||this.share?.matched>0);},
  /* A phone takes what the computer prepared whenever it is signed in (that is what the owner prepared it for). */
  takes(){const sp=S();return this.usable()||phone()&&!!sp&&!lab()?.noPrep&&sp.settings().engine==='kokoro'&&!!sp.signedIn;},
  onAnki(){const h=A()?.ui?.host;return !!h&&h.isConnected&&h.offsetParent!==null;},
  /* Paused by the owner (v0.9.138): nothing runs here on its own until Start, a reload included. */
  get paused(){return !!settings().paused;},
  /* Why speech may not be made here now, so a run does not start making it: a session (Whisper and Kokoro would
     share the processor), and on a phone a hidden page or another tab (a computer goes on, overnight included). */
  blocked(){if(run)return 'during a review';if(phone()&&(document.hidden||!this.onAnki()))return 'while the Anki tab is closed';return '';},
  /* Why it waits now, before the next piece, if it does: the above; the owner using the OS (v0.9.138: a minute
     after their last key, click, tap or drag, Spirit's window included); typing (the cursor still in a field,
     or dictating). A run started with Start goes on while the owner works; only a session stops it. */
  waiting(tap){if(run)return 'during a review';if(tap)return '';const b=this.blocked();if(b)return b;
   if(busy())return 'while you use the OS';try{if(PersonalOSWriting.active())return 'while you type';}catch{}return '';},
  missing(){const c=this.counts;return !c||c.today.ready<c.today.total||c.tomorrow.ready<c.tomorrow.total;},
  /* Automatically (when allowed and not paused), or on Start, which may download Kokoro. Three steps (v0.9.134):
     take what another device prepared (any device, signed in); make what is still missing (a computer, Start, or
     a phone that already has Kokoro, never during a session); send what this computer made to the phone. Making
     and sending wait while the owner uses the OS (v0.9.138), so a run that starts then waits and goes on a
     minute after they stop; taking does not wait (a phone needs it before a session, and it is light).
     Start during a run that waits makes that run go on while the owner works. */
  async start({tap=false}={}){
   if(!this.takes()||run)return false;
   if(this.job){if(!tap||this.job.tap&&!this.job.cancelled)return false;
    if(!this.job.cancelled&&(this.job.making||S().modelReady)){this.job.tap=true;if(this.paused)save({paused:false});this.paint();return true;}
    /* The run before must end first (its piece is finished): a Pause pressed meanwhile wins (v0.9.141). */
    const asked=Date.now();this.job.cancelled=true;await this.job.done;if(this.job||run||this.pausedAt>=asked)return false;}
   if(tap){if(this.paused)save({paused:false});}
   else if(settings().prep!=='auto'||this.paused)return false;
   const plan=this.plan();if(!plan)return false;
   const texts=[...this.fixed(),...plan.cards.flatMap(c=>c.texts)];
   let finished;const job={cancelled:false,tap,making:false,done:new Promise(ok=>{finished=ok;})};
   this.job=job;this.state={left:null,made:0};this.last=null;this.paint();
   const opts={pause:()=>!!this.waiting(job.tap),cancel:()=>job.cancelled,onProgress:p=>{this.state={...this.state,...p};this.paint();}};
   let made=0,stopped=null;
   try{
    if(S().signedIn&&!document.hidden){this.state={taking:0};this.paint();
     const d=await S().shareDown(texts,{cancel:opts.cancel,onProgress:p=>{this.state={taking:p.got};this.paint();}});
     this.share={...this.share,got:d.got,matched:d.matched,at:Date.now(),setup:d.stopped==='needs-setup',other:d.onServer>=20&&d.matched===0};
     if(d.got)this.counts=await this.count().catch(()=>this.counts);}
    const mayMake=job.tap||this.usable()&&!this.blocked()&&(!phone()||S().modelReady);
    if(mayMake&&!job.cancelled&&(job.tap||this.missing())){job.making=true;
     if(job.tap&&!S().modelReady){this.state={loading:0};this.paint();await S().load(v=>{this.state={loading:v||0};this.paint();});}
     this.state={left:null,made:0};this.paint();
     let r=await S().prepare(this.fixed(),{...opts,fixed:true});made=r.made;
     if(!r.stopped){r=await S().prepare(texts,opts);made+=r.made;}stopped=r.stopped==='cancelled'?null:r.stopped;}
    if(!phone()&&S().signedIn&&!job.cancelled){this.state={sending:true};this.paint();
     const u=await S().shareUp(texts,{cancel:opts.cancel,pause:opts.pause});this.share={...this.share,sent:(u.sent||0),setup:u.stopped==='needs-setup',upAt:Date.now()};
     /* Once a day: pieces no longer planned, older than two days, deleted from the server. */
     const day=new Date().toDateString();if(!u.stopped&&localStorage.getItem('pos:voice-share:pruned')!==day){await S().sharePrune(texts);try{localStorage.setItem('pos:voice-share:pruned',day);}catch{}}}
    this.last={at:Date.now(),made,stopped};}
   catch(e){this.last={at:Date.now(),made,stopped:String(e?.message||e)};}
   finally{if(this.job===job)this.job=null;this.state=null;finished();}
   this.counts=await this.count().catch(()=>null);this.paint();return true;},
  /* Pause: the run stops (a piece being made is finished first) and nothing starts on its own until Start. */
  pause(){this.pausedAt=Date.now();save({paused:true});if(this.job)this.job.cancelled=true;this.paint();},
  /* The run stops, without pausing (set to "Only when I press Start", nothing starts on its own anyway). */
  stop(){if(this.job)this.job.cancelled=true;},
  /* Look again (counts, and start if allowed): every 10 minutes on a computer; on a phone each minute while the
     Anki tab shows, and when it is opened. */
  async tick(){clearTimeout(this.timer);this.timer=0;
   try{if(this.takes()&&!this.job){this.counts=await this.count();this.paint();
    const send=!phone()&&S()?.signedIn&&Date.now()-(this.share?.upAt||0)>3600e3;if(this.missing()||send)this.start();}}catch(e){console.warn('Prepare ahead',e);}
   const every=lab()?.prepEvery??(phone()?(this.onAnki()?60e3:0):600e3);if(every&&(!phone()||this.onAnki()))this.timer=setTimeout(()=>this.tick(),every);},
  soon(ms=1500){clearTimeout(this.timer);this.timer=setTimeout(()=>this.tick(),ms);},
  /* The line under the decks: how much is ready, what it is doing, Prepare now. */
  node(){if(!this.line){this.line=el('div',{class:'vr-ready','data-pos-voice-ready':''});this.paint();}if(!this.job&&!this.timer)this.soon(400);return this.line;},
  paint(){const l=this.line;if(!l)return;if(!this.usable()){l.hidden=true;return;}l.hidden=false;
   const c=this.counts,st=this.state,kids=[el('span',{class:'vr-ready-icon','aria-hidden':'true',text:'🎧'})];
   const card=n=>n===1?'card':'cards';
   const said=!c?'Voice: counting the cards due…':!c.today.total&&!c.tomorrow.total?'Voice: no cards due today or tomorrow.':
    `Voice ready: today ${c.today.ready} of ${c.today.total} ${card(c.today.total)}, tomorrow ${c.tomorrow.ready} of ${c.tomorrow.total}.`;
   kids.push(el('span',{class:'vr-ready-count',role:'status',text:said}));
   /* Start: prepare now, even while the owner uses the OS (downloads the voice once if needed). Pause: stop, and
      nothing starts on its own until Start. */
   const acts=el('span',{class:'vr-ready-acts'}),auto=settings().prep==='auto';
   const go=()=>el('button',{type:'button',class:'vr-btn vr-go','data-pos-voice-start':'',onclick:()=>{this.start({tap:true});},title:'Prepare the speech for every card due today and tomorrow now, even while you use the OS (downloads the voice once if needed)',text:'▶ Start'});
   const hold=()=>el('button',{type:'button',class:'vr-btn','data-pos-voice-pause':'',onclick:()=>this.pause(),title:'Stop preparing; nothing starts on its own until you press Start',text:'⏸ Pause'});
   if(st&&this.job?.cancelled){kids.push(el('span',{class:'vr-ready-doing',text:'Stopping after the piece being made…'}));if(this.paused)acts.append(go());}
   else if(st){const job=this.job,wait=this.waiting(job?.tap);
    const why=wait==='while you use the OS'?' (waiting while you use the OS; it goes on a minute after you stop)':wait?' (waiting '+wait+')':job?.tap&&busy()?' (going on while you use the OS)':'';
    kids.push(el('span',{class:'vr-ready-doing',text:st.taking!=null?`Taking what your ${phone()?'computer':'other device'} prepared… ${st.taking||''}`.trim():st.sending?`Sending to your phone…${why}`:st.loading!=null?`Getting the voice (once)… ${Math.round(st.loading*100)}%`:st.left==null?'Preparing…':`Preparing: ${st.left} ${st.left===1?'piece':'pieces'} of speech left${why}.`}));
    if(wait&&!run&&!job?.tap)acts.append(go());acts.append(hold());}
   else if(this.paused){kids.push(el('span',{class:'vr-ready-doing',text:'Paused: nothing is prepared on this device until you press Start.'}));acts.append(go());}
   else{const sh=this.share;
    if(sh?.setup)kids.push(el('span',{class:'vr-ready-doing',text:'To share with your phone, the server needs migration 049 (supabase/migrations/049_voice_clips.sql).'}));
    else if(sh?.other)kids.push(el('span',{class:'vr-ready-doing',text:'Your other device prepared with another voice, speed or read-back: make them the same (Spirit › Settings › Read aloud and Review by voice) to use its work.'}));
    else if(sh?.got&&Date.now()-sh.at<36e5)kids.push(el('span',{class:'vr-ready-doing',text:`${sh.got} ${sh.got===1?'piece':'pieces'} of speech came from your ${phone()?'computer':'other device'}.`}));
    if(this.last?.stopped)kids.push(el('span',{class:'vr-ready-doing',text:/not on this device/.test(this.last.stopped)?'The voice is not on this device yet.':'Stopped: '+this.last.stopped+'.'}));
    if(this.missing()){acts.append(go());if(auto)acts.append(hold());}}
   if(acts.firstChild)kids.push(acts);
   l.replaceChildren(...kids);}};
 /* A computer prepares whenever the OS is open: the first look a minute after it starts. A phone looks soon after
    it opens and whenever it shows again, to take what the computer prepared (it makes only on the Anki tab). */
 setTimeout(()=>Prep.soon(0),lab()?.prepFirst??(phone()?8e3:60e3));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&phone())Prep.soon(Prep.onAnki()?1500:4000);});
 /* The owner starts or stops using the OS (v0.9.138): the line says so; a minute after they stop, a look at once
    (a run that waits goes on by itself; this starts one when none is running, counting afresh, since cards may
    have changed meanwhile), not at the next ten minutes. */
 addEventListener('pos-busy',e=>{Prep.paint();
  if(!e.detail?.busy&&!Prep.job&&!Prep.paused&&settings().prep==='auto'&&(!phone()||Prep.onAnki()))Prep.soon(lab()?.prepAfterBusy??1500);});

 /* Spirit › Settings › Review by voice. */
 function settingsCard(){
  const s=settings(),label=(text,input,hint)=>el('label',{class:'sp-field'},el('span',{text}),input,hint?el('small',{class:'sp-muted',text:hint}):null);
  const code=el('input',{type:'text',value:s.code,autocomplete:'off',spellcheck:'false','data-no-dictation':'',onchange:e=>{const v=e.target.value.trim().replace(/\s+/g,' ');if(K().voiceWords(v).length){save({code:v});e.target.value=v;}else e.target.value=settings().code;}});
  const readBack=el('select',{onchange:e=>save({readBack:e.target.value})},[['answer','The answer only'],['sentence','The sentence with the answer'],['extra','The sentence and the extra']].map(([v,t])=>el('option',{value:v,text:t})));readBack.value=s.readBack;
  const lang=el('select',{onchange:e=>save({language:e.target.value})},[['en','English'],['auto','Detected for each answer']].map(([v,t])=>el('option',{value:v,text:t})));lang.value=s.language;
  const prep=el('select',{onchange:e=>{save({prep:e.target.value});if(e.target.value==='auto')Prep.soon();else Prep.stop();}},[['auto','Automatically'],['manual','Only when I press Start']].map(([v,t])=>el('option',{value:v,text:t})));prep.value=s.prep;
  return el('section',{class:'sp-card','data-pos-voice-review-settings':''},el('h4',{text:'Review by voice'}),
   el('p',{class:'sp-muted',text:'In the Anki tab, study a deck and press 🎧 Voice (or V). The question is read; think for as long as you like, then say the code word or tap the screen; the answer is read; then say again, hard, good, or easy. Nothing checks your answer: you know whether you knew it. Taps still work. Whisper listens for the code word and the rating (your computer first), Kokoro reads; nothing leaves your devices.'}),
   label('Code word that ends your answer',code,'Something you would never say while thinking. Pauses never end it; a tap on the screen does.'),
   label('After your answer, read',readBack),label('You speak in',lang,'English is surer for the code word and the ratings; detection can mistake a short phrase for another language.'),
   label('Prepare the cards due today and tomorrow',prep,'Each card is said once and kept on the device, so it plays at once. A computer prepares while the OS is open and you are not using it: it pauses at your first key, click or tap, and goes on a minute after your last (leave it open overnight). A phone prepares while the Anki tab is open. Start and Pause are under the decks.'));}

 return Object.freeze({settings,save,settingsCard,start,stop:()=>end(),toggle:()=>run?end():start(),strip:stripNode,
  get active(){return !!run;},readyLine:()=>Prep.node(),prep:Prep,get state(){return run?{stage:run.stage,step:run.step,said:run.said,speaking:run.speaking,question:run.question?.message||null}:null;},
  /* For tests: stand-ins for Whisper and the voice, and sound fed as if heard. */
  _test:{hooks,Mic,feed:(samples,rate)=>Mic.push(samples,rate),piece:text=>run&&deliver({kind:'piece',text}),heardPiece}});
})();
