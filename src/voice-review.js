/* Review by voice (v0.9.125; simpler since v0.9.140). In a deck's review, 🎧 Voice turns the review into a
   conversation: the OS reads the card's front (the deletion said as "blank"), waits while the owner thinks,
   for as long as they like, until they say the code word ("done" unless changed, v0.9.155) or tap the screen,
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
      than one look behind, however long the owner thinks aloud. A tap needs no Whisper at all.
   8. The thumb and the voice are one control (v0.9.150, §11.50): whatever the thumb does is known at once (the
      Anki screen says so when it draws a card, it is not looked for four times a second), what is being said stops
      there, and the next thing is said. A tap on the card means "go on": during or after the question, the answer;
      during the answer, quiet, so the rating can be said.
   9. A card is always read, or the strip says why (v0.9.150). What an iPhone takes away while the app is left (the
      sound, the microphone, the storage) is opened again on return.
   10. Back in the app, it goes on from where it was (v0.9.155, the owner's ask of 2026-12-20: "when I'm out and I come
      back, it starts again immediately from where it was"). Nothing is stopped when the app is left: the phone holds
      the sound's clock and gives it back, and the sentence goes on. When it does not within a second, the sentence
      being said is said again in a new sound context (an iPhone lets one start while the microphone records), and
      only then is a tap asked for, which makes a new context itself. Listening goes on listening; nothing is read
      again. v0.9.150 stopped the reading on leaving and read the card again on return, through a sound context that
      an iPhone may never give back: the app had to be closed.
   11. "done" is the code word (v0.9.155, the owner's choice), heard when it is the last thing said. Done and the
      ratings are acted on as soon as Whisper has written them, written when the speaker has been quiet for 200 ms,
      before the pause is over (an early look); what is not understood is said at once ("Didn't catch that."), so the
      owner knows it still listens, and a microphone that went deaf is opened again.
   12. It listens for the few words a step waits for (v0.9.156, the owner's ask of 2026-12-26), not for whatever was
      said: this device's Whisper says which of them it is, and how surely (PersonalOSDictation.spot, voiceVerdict).
      Sure: done. Close: asked back in a word, "Good?", answered yes, no, or by the word again. Neither: nothing. A
      sound without a voice in it (a breath, a rustle) is never written (voiceVoiced).
   13. While the answer is read, a rating, "read again" or "stop" is taken at once and the reading stops (v0.9.156;
      it changes premise 3 for the answer only). Only a sure word counts then, nothing is asked, and a word that
      is in the answer itself does not count (a loudspeaker says it too).
   14. The voice is always Kokoro's (v0.9.156): a card with no recording yet is read on the screen, by eye, and
      answered and rated as any other.
   15. One rule for a rating, in every step (v0.9.160, the owner's ask of 2026-12-27, "draw a rule that you can apply
      to the whole thing"): what counts is which rating was named, not the sentence around it (voiceNamed). One
      named: it is taken. Doubt: asked back. The rule is in the kernel and every step asks it; no step has its own
      list of phrases. */
const PersonalOSVoiceReview=window.PersonalOSVoiceReview=(()=>{
 const KEY='pos:voice-review:v1',LAB='pos:voice-review:lab';
 const DEFAULTS={code:'done',readBack:'sentence',language:'en',introduced:false,prep:'auto',breaks:'short'};
 /* The pause after a sentence, a line, or a long sentence cut in two, in seconds (v0.9.150). Kokoro's own silence
    around each piece (about 0.65 s in all) is left out; about 0.1 s of it is kept, so words do not collide. */
 const BREAKS={shorter:{clause:0,sentence:.05,line:.1},short:{clause:.02,sentence:.15,line:.25},long:{clause:.1,sentence:.4,line:.6}};
 const settings=()=>{try{return {...DEFAULTS,...JSON.parse(localStorage.getItem(KEY)||'{}')};}catch{return {...DEFAULTS};}};
 const save=patch=>{const s={...settings(),...patch};try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}return s;};
 const lab=()=>{try{return JSON.parse(localStorage.getItem(LAB)||'null');}catch{return null;}};
 const K=()=>PersonalOSKernel,A=()=>window.PersonalOSAnki,S=()=>window.PersonalOSSpeech,D=()=>window.PersonalOSDictation;
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 /* "final answer" was the code word until v0.9.155: one still at that old default becomes "done" (the owner's choice
    of 2026-12-20), once, and "final answer" is still heard (codes). */
 if(settings().code==='final answer'&&!settings().codeDone)save({code:'done',codeDone:true});
 const codes=()=>[...new Set([settings().code,'final answer'])];
 const heardCode=text=>codes().some(c=>K().voiceCodeHeard(text,c));
 /* The phrases every session says: the kernel's, read when needed (it loads first). */
 const say_=()=>K().voicePhrases(settings().code);
 const hooks={};let run=null,strip=null;
 const soundCtx=()=>{try{return typeof stage2AudioContext==='function'?stage2AudioContext():null;}catch{return null;}};
 /* A promise that gives up: an iPhone's getUserMedia or resume() can stay unanswered after the app was left. */
 const within=(p,ms,why)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(why)),ms))]);

 /* The microphone, open for the whole session; the kernel's segmenter cuts what it hears at pauses. Its graph lives
    on the sound context of the moment and is made again on a new one (attach), with the same stream while that
    stream still hears. */
 const Mic={frameAt:0,
  async open(onPiece){
   this.seg=K().voiceSegmenter({onEarly:a=>this.onEarly?.(a,this.rate||48000)});this.onPiece=onPiece;this.quietUntil=0;
   if(lab()?.noMic)return;
   const session=navigator.audioSession;this.session=session;this.before=session?.type;
   try{this.stream=await this.ask();}catch(e){this.restore();throw e;}
   this.attach();},
  /* In a play-and-record session: Safari refuses the microphone otherwise (v0.9.123). */
  ask(){try{if(navigator.audioSession)navigator.audioSession.type='play-and-record';}catch{}
   return navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});},
  attach(){this.unhook();if(!this.stream)return;let ctx=soundCtx();
   if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();}this.ctx=ctx;try{ctx.resume?.()?.catch?.(()=>{});}catch{}
   this.src=ctx.createMediaStreamSource(this.stream);this.node=ctx.createScriptProcessor(4096,1,1);this.sink=ctx.createGain();this.sink.gain.value=0;
   this.node.onaudioprocess=e=>this.push(e.inputBuffer.getChannelData(0),ctx.sampleRate);
   this.src.connect(this.node);this.node.connect(this.sink);this.sink.connect(ctx.destination);this.frameAt=Date.now();},
  unhook(){try{if(this.node)this.node.onaudioprocess=null;this.src?.disconnect();this.node?.disconnect();this.sink?.disconnect();}catch{}this.src=this.node=this.sink=null;},
  track(){return this.stream?.getAudioTracks()[0]||null;},
  /* While the OS speaks, and a moment after, nothing heard counts (premise 3), but for a word said over the answer
     (premise 13), which may end after it; nor while the app is away. */
  push(data,rate){this.frameAt=Date.now();this.rate=rate;if(!this.seg||!run)return;
   if(document.hidden&&phone()||run.speaking&&!run.over||Date.now()<this.quietUntil&&!(this.seg.speaking&&this.seg.startedOver)){this.seg.reset();return;}
   if(this.seg.over!==run.speaking)this.seg.over=run.speaking;
   for(const piece of this.seg.push(new Float32Array(data),rate))this.onPiece?.(piece,rate);},
  /* Hearing again after the phone took it (the app left, a call, its own voice): a track the phone mutes is given
     back by itself, so it is waited for a moment; one that ended or stays muted is asked for again (at most 4 s);
     one that hears is moved onto a new sound context. False when it did not come back. The audio session stays
     as it is. */
  revive(opts){if(lab()?.noMic||!run||run.deaf)return Promise.resolve(true);return this.reviving??=this.revive_(opts).finally(()=>{this.reviving=null;});},
  async revive_({wait=1000}={}){const r=run;let t=this.track();
   for(let w=0;t&&t.readyState==='live'&&t.muted&&w<wait;w+=100)await sleep(100);
   if(run!==r)return false;
   if(t&&t.readyState==='live'&&!t.muted){if(this.ctx!==soundCtx()||!this.node)this.attach();return true;}
   this.unhook();try{this.stream?.getTracks().forEach(x=>x.stop());}catch{}this.stream=null;
   try{const s=await within(this.ask(),4000,'it did not answer');if(run!==r){s.getTracks().forEach(x=>x.stop());return false;}this.stream=s;this.attach();this.seg?.reset();r.micOff=r.micSaid=false;if(r.problem.startsWith('The microphone'))r.problem='';return true;}
   catch(e){if(run===r){r.micOff=true;r.problem='The microphone did not come back ('+(e?.message||e)+'): tap to answer and rate, or stop and start the voice again.';paint();}return false;}},
  restore(){try{if(this.session?.type==='play-and-record')this.session.type=this.before&&this.before!=='play-and-record'?this.before:'auto';}catch{}this.session=null;},
  drop(){this.unhook();try{this.stream?.getTracks().forEach(t=>t.stop());}catch{}this.stream=null;this.seg=null;},
  close(){this.drop();this.restore();}};

 /* What was heard, in order: each piece is written by Whisper, then handed to whoever is listening, if
    it was said in the same step (a piece from the answer is not a rating); a piece whose step has passed is
    not written at all. While the owner answers only the code word matters (premise 7): Whisper writes the
    last few seconds before the pause, and pieces heard while it is busy are joined first. */
 const tailSamples=()=>Math.round(16000*Math.max(3.5,...codes().map(c=>1.5+0.6*K().voiceWords(c).length)));
 function heardPiece(audio,rate){if(!run)return;const r=run,step=r.step,look=r.early,over=!!Mic.seg?.startedOver;r.early=null;
  /* The sound an early look already took: its words are these, written once (premise 11). */
  if(look&&look.step===step&&look.len===audio.length){r.pending.push({step,look});pump(r);return;}
  const a16=K().voiceResample(audio,rate,16000);
  if(r.stage==='answer'){const last=r.pending.at(-1),prev=last?.tail&&last.step===step?r.pending.pop().audio:null;
   let a=a16;if(prev){a=new Float32Array(prev.length+a16.length);a.set(prev);a.set(a16,prev.length);}
   const n=tailSamples();r.pending.push({step,tail:true,audio:a.length>n?a.slice(a.length-n):a});}
  /* Over the answer, only the last thing said is worth a look: the loudspeaker may have started several. */
  else{if(over)r.pending=[];r.pending.push({step,over,audio:a16});}
  pump(r);}
 /* The early look (premise 11): the speaker has been quiet for 200 ms, so what they said is written now, if Whisper
    is free and the piece is short (done, a rating, "read again"; thinking aloud waits for its pause as before). What
    it writes is acted on at once only when it is what the step waits for; anything else waits for the pause to end,
    and is then these same words, not written twice. */
 const WAITS={answer:2.2,tell:2,rate:2.5,confirm:2.5,image:2.5};
 function early(audio,rate){const r=run;if(!r||r.speaking&&!r.over||r.asked||r.pending.length||!WAITS[r.stage]||audio.length>WAITS[r.stage]*rate)return;
  const look={step:r.step,stage:r.stage,len:audio.length,used:false};r.early=look;
  look.heard=hear(r,K().voiceResample(audio,rate,16000),!!Mic.seg?.startedOver).then(h=>{
   if(run===r&&r.step===look.step&&h.act){look.used=true;took(r,h);}
   return h;});}
 Mic.onEarly=(a,rate)=>early(a,rate);
 /* Something heard, for whoever waits. Over the answer, only a word to act on counts, and it stops the reading. */
 function took(r,h){if(r.speaking){if(!h.act)return;cut();}deliver({kind:'piece',...h});}
 /* What a step makes of words: what to do (act), or a word it was close to (ask), or neither. A step waits for: the
    code word or "read again"; a rating or a command; yes or no, or the word again; Stop. */
 const RATES=['again','hard','good','easy'],COMMANDS=['rate','repeat','more','previous','stop'];
 const ofWord=(w,stage)=>w==='yes'||w==='no'?{kind:w}:codes().includes(w)?{kind:'done'}:K().voiceCommand(w,stage==='image'?['stop']:COMMANDS);
 function ofText(text,stage){const k=K();
  if(stage==='answer')return heardCode(text)?{act:{kind:'done'}}:k.voiceReadAgain(text)?{act:{kind:'repeat'}}:{ask:k.voiceNearly(text,[settings().code])};
  /* "No, hard" after "Good?" names another rating; "not good" is a no. */
  if(stage==='confirm'){const n=run?.asking==='answer'?null:k.voiceNamed(text);if(n?.sure)return {act:k.voiceCommand(text,['rate'])};
   const w=k.voiceOnce(k.voiceWords(text)),yes=/^(yes|yeah|yep|yup|yea|sure|correct|right)$/,no=/^(no|nope|nah)$/;
   if(w.length&&w.length<4){if(yes.test(w[0])||yes.test(w.at(-1)))return {act:{kind:'yes'}};if(no.test(w[0])||no.test(w.at(-1))||w[0]==='not')return {act:{kind:'no'}};}
   if(run?.asking==='answer')return heardCode(text)?{act:{kind:'done'}}:{};}
  const act=k.voiceCommand(text,stage==='image'?['stop']:COMMANDS);if(act)return {act};
  return stage==='image'?{}:{ask:k.voiceNearly(text,RATES)};}
 /* Words that are others said nearly alike: this device's Whisper, which weighs the sound, was not sure of them. */
 const OUTRIGHT=new Set([...RATES,'reread','repeat','more','previous','stop']);
 const LIKE=new Set(['heart','hart','could','goods','for','what','sorry','pardon']);
 /* What was said (premise 12): {text, act, ask}. No voice in it: nothing. Short, with Whisper on this device: scored
    against the words of the step; what it writes freely is still read, for "I would say good" or "ribosome, done".
    Else the words alone (a computer's Whisper gives no scores). */
 function hear(r,audio,over=false){const stage=r.stage==='tell'?'rate':r.stage,d=D();
  if(!K().voiceVoiced(audio,16000))return Promise.resolve({text:''});
  const spot=hooks.spot||(!hooks.transcribe&&d?.spots?.()?d.spot:null);
  if(!spot||audio.length>16000*(WAITS[stage]||2.5)+8000)return write(r,audio).then(t=>{const text=K().voiceSpoken(t);const h=ofText(text,stage),n=h.act?.kind==='rate'?K().voiceNamed(text):null;return text?own_(n?.sure?n.word:text,{text,...h},over):{text:''};});
  return turn(r,async()=>{const out=await spot(audio,{words:K().voiceChoices(stage==='confirm'&&r.asking==='answer'?'code':stage,codes()),sure:K().VOICE_SURE,maxTokens:stage==='answer'?24:12}),v=K().voiceVerdict(out),text=K().voiceSpoken(out.text);
   const named=text&&stage!=='answer'?K().voiceNamed(text):null;
   /* The scores say "good", the words written say "not good" or "so easy": the words are the whole of it. */
   const other=out.free!=null&&RATES.includes(v.word)&&K().voiceWords(text).length>1&&(named?named.word!==v.word:K().voiceWords(text).includes(v.word));
   if(v.kind==='sure'&&!other)return own_(v.word,{text:v.word,act:ofWord(v.word,stage)},over);
   /* The scores are for the word said alone; what it writes shows it in a phrase ("Good, good", "so, again"). Over the
      answer the same rule holds (premise 15), and nothing in doubt counts. */
   const said=K().voiceWords(text),once=K().voiceOnce(said),t=text?ofText(text,stage):{};
   if(over){
    return t.act?.kind==='rate'&&named?.sure?own_(named.word,{text,act:t.act},over):t.act?.kind==='repeat'&&K().voiceReadAgain(text)?own_('read again',{text,act:t.act},over):
     t.act&&once.length<said.length&&once.length===1?own_(once[0],{text,act:t.act},over):{text:''};}
   if(t.act&&!(once.length===1&&LIKE.has(once[0])))return {text,...t};
   if(named&&!named.sure&&stage!=='image'&&r.asking!=='answer')return {text,ask:named.word};
   if(other)return {text};
   if(v.kind==='ask'){if(stage==='confirm'&&(v.word==='yes'||v.word==='no'))return {text:v.word,act:{kind:v.word}};if(stage!=='image')return {text,ask:v.word};}
   return {text,ask:t.act?wordOf(t.act):null};},{text:''});}
 const wordOf=act=>act.kind==='rate'?RATES[act.value-1]:act.kind==='repeat'?'read again':null;
 /* On a loudspeaker the microphone hears the answer too: a word that is in it may be the answer's own (say it after). */
 function own_(word,h,over){if(!over||!h.act||!run)return h;
  /* Over the answer, only the words themselves, not those said nearly alike ("for", "heart"). */
  if(!K().voiceWords(word).some(w=>OUTRIGHT.has(w)))return {text:''}; const said=new Set(K().voiceWords(run.reading||''));
  return K().voiceWords(word).every(w=>said.has(w))?{text:''}:h;}
 /* Words from sound, one at a time (one model on one processor). Bounded in review (v0.9.155): Whisper writes at most
    a few words (a rating needs one; a loop of "Thank you." no longer takes seconds), and a computer that does not
    answer within 2.5 s is not waited for longer. */
 const write=(r,audio)=>turn(r,async()=>{const out=await(hooks.transcribe?hooks.transcribe(audio):D().transcribe(audio,{ask:askWhisper,live:true,maxTokens:r.stage==='rate'?12:40,language:settings().language==='auto'?undefined:settings().language}));return (out?.text||'').trim();},'');
 function turn(r,work,none){r.asked=(r.asked||0)+1;const go=async()=>{if(run!==r)return none;r.writing++;paint();
   try{const out=await work();r.problem=r.problem.startsWith('Could not write')?'':r.problem;return out;}
   catch(e){r.problem='Could not write what you said: '+(e?.message||e)+'.';return none;}
   finally{r.writing--;r.asked--;if(run===r)paint();}};
  const p=(r.chain||Promise.resolve()).then(go,go);r.chain=p.catch(()=>{});return p;}
 async function pump(r){if(r.pumping)return;r.pumping=true;
  try{while(run===r&&r.pending.length){const p=r.pending.shift();if(p.step!==r.step)continue;
   const h=p.look?await p.look.heard:await hear(r,p.audio,p.over);if(run!==r)return;paint();
   if(r.step!==p.step||p.look?.used)continue;
   if(h.text||h.act||h.ask)took(r,h);}}
  finally{r.pumping=false;}}
 function deliver(ev){if(!run)return;
  /* While a tap is awaited to open the sound, anything else that comes (the card changed, Stop) ends that wait. */
  if(run.woke&&ev.kind!=='piece'){const w=run.woke;run.woke=null;run.interrupt=ev;w(false);return;}
  const w=run.waiter;if(w){run.waiter=null;w(ev);}else if(ev.kind==='piece')run.inbox.push(ev);else run.interrupt=ev;}
 /* The next piece heard, or what interrupted (a tap changed the card, a button, Stop). */
 function next(ms=0){if(!run)return Promise.resolve({kind:'stopped'});
  if(run.interrupt){const e=run.interrupt;run.interrupt=null;return Promise.resolve(e);}
  if(run.inbox.length)return Promise.resolve(run.inbox.shift());
  return new Promise(ok=>{const r=run;r.waiter=ok;
   /* Nothing within ms, and nothing being said or written: 'late'. */
   const late=()=>{if(run!==r||r.waiter!==ok)return;if(r.asked||r.pending.length||Mic.seg?.speaking)return void setTimeout(late,200);r.waiter=null;ok({kind:'late'});};if(ms)setTimeout(late,ms);});}
 /* A new step: what was heard before it no longer counts. */
 /* How long a pause ends what is heard: a rating is one word (short); an answer ends with the code word, so its
    pieces can be cut sooner too; anything else as before. */
 const PAUSE={rate:450,answer:600,image:600,tell:400,confirm:400};
 /* on: the same step goes on (the rating after the answer): what was said over the answer still counts. */
 function step(name,status,on=false){if(!run)return;run.stage=name;run.status=status||'';if(!on){run.step++;run.inbox=[];run.early=null;}if(Mic.seg)Mic.seg.silenceMs=PAUSE[name]||800;paint();}

 /* Speaking: what is kept, or Kokoro, or the device's own voice, through PersonalOSSpeech; the microphone deaf
    meanwhile. It ends early when cut() stops it. When the device cut the sound (premise 10), the sound is brought
    back and the text is said again from the sentence it was saying; if only a tap can bring it back, the strip asks
    for one. (Not the device's own voice: on an iPhone it can leave the microphone muted, WebKit bug 321436.) */
 async function say(text,{over=false}={}){
  const r=run;if(!r||!text||!text.trim())return;
  if(r.back)await r.back;if(run!==r)return;
  if(r.asleep&&!(await asleep(r)))return;
  let from=0,auto=0;
  while(run===r){
   r.speaking=true;r.over=over&&!r.deaf;r.reading=text;paint();let out=null;
   const opts={live:true,from,pause:BREAKS[settings().breaks]||BREAKS.short,onState:(st,d)=>{if(st==='ask')ask(`The reading voice for this device (about ${d.mb} MB) downloads once, then reads offline.${S()?.stopNote?.()||''}`,'Download',"This device's voice").then(yes=>d.answer(yes));}};
   try{const sp=S();if(hooks.speak)out=await hooks.speak(text,opts);else if(sp?.enabled())out=await sp.speak(text,opts);else await sleep(400);}
   catch(e){out={end:'error',why:'',message:String(e?.message||e)};}
   if(run!==r)return;
   r.speaking=r.over=false;Mic.quietUntil=Date.now()+250;
   if(out?.end!=='error'){r.problem='';r.unread=false;paint();return;}
   /* No recording yet (premise 14): the owner reads it; a prompt with none is only shown. */
   if(out.why==='unmade'){if(r.stage==='ask'||r.stage==='tell'){r.unread=true;r.problem='No recording of this card yet: read it on the screen.';}paint();return;}
   if(out.why!=='cut'){r.problem='This could not be read aloud: '+(out.message||'no reason given').replace(/[.\s]*$/,'.');paint();return;}
   /* From the sentence it was saying; a reading that got further may bring the sound back by itself again. */
   if(out.at>from)auto=0;from=out.at??from;
   if(auto++<2&&await sound(true))continue;
   if(run!==r||!(await asleep(r)))return;}}
 /* What is being said stops now. */
 function cut(){if(run?.speaking)try{S()?.stop();}catch{}}
 /* Is the sound running: its clock moving, within ms. Nothing waits on resume(), which a phone may never answer. */
 async function moving(ctx,ms){if(!ctx)return true;const at=ctx.currentTime;try{if(ctx.state!=='running')ctx.resume?.()?.catch?.(()=>{});}catch{}
  for(let t=0;t<ms;t+=50){await sleep(50);if(ctx.state==='running'&&ctx.currentTime>at)return true;}return false;}
 const fresh=()=>{try{return typeof stage2FreshAudio==='function'?stage2FreshAudio():null;}catch{return null;}};
 /* The sound back, and the microphone with it (premise 10): as it was, if the phone gives it back within 0.7 s (not
    waited for again when a reading already saw it stand still); else a new sound context, which an iPhone lets start
    without a tap while the microphone records, so the microphone is made ready first. False when only a tap can
    open it. */
 async function sound(stalled=false){const r=run;if(!r)return false;const mic=Mic.revive();
  if(!stalled&&await moving(soundCtx(),700)){await mic;return run===r;}
  await mic;if(run!==r)return false;
  const ctx=lab()?.noFresh?null:fresh();if(ctx&&await moving(ctx,700)){Mic.attach();return run===r;}
  return false;}
 /* The sound shut until a tap: the strip says so. True when a tap opened it and what was being said should be said;
    false when something else came first (the card changed, Stop). */
 async function asleep(r){r.asleep=true;paint();
  const ok=await new Promise(done=>{r.woke=done;});if(run!==r)return false;
  paint();return ok;}
 /* The tap that opens the sound (premise 10): a new sound context made in the tap itself (a phone starts sound only
    in one; before v0.9.155 the tap only asked the old one to resume, which an iPhone may never do), the microphone
    moved onto it, and what was being said goes on. */
 for(const type of ['touchend','click','keydown'])addEventListener(type,e=>{const r=run;if(!r?.asleep||!e.isTrusted||r.waking)return;
  r.waking=true;fresh();try{if(typeof stage2ActivateAudio==='function')stage2ActivateAudio();}catch{}
  (async()=>{try{if(await moving(soundCtx(),700)&&run===r){await Mic.revive();if(run!==r)return;r.asleep=false;paint();const w=r.woke;r.woke=null;w?.(true);}}finally{r.waking=false;}})();},{capture:true,passive:true});
 /* Texts in memory, ready to play: from the store, else from the server; with make, a computer makes the rest. */
 const ready=(texts,make=false)=>{try{texts=texts.filter(t=>t&&t.trim());if(texts.length)S()?.preload?.(texts,{make}).catch?.(()=>{});}catch{}};
 /* A question in the strip, answered by a tap. */
 function ask(message,yes,no){return new Promise(ok=>{if(!run)return ok(false);run.question={message,yes,no,answer:v=>{if(run)run.question=null;paint();ok(v);}};paint();});}
 const askWhisper=mb=>ask(`Whisper (about ${mb} MB) downloads once, to write what you say on this device.${D()?.stopNote?.()||''}`,'Download','Stop');

 /* The card as the screen has it: deck session, card and side. A change the loop did not make is the owner's (a tap,
    a key, an edit): what is being said stops, and the loop follows. The Anki screen calls this each time it draws
    (v0.9.150; before, it was looked for every 250 ms and the voice went on to the end of what it was saying). */
 const keyNow=()=>{const s=A()?.Session?.active;return s?(s.current?.id??'none')+'|'+s.side:'none';};
 function watch(){if(!run||run.own)return;const k=keyNow();if(k!==run.key){run.key=k;cut();deliver({kind:'changed'});}}
 function own(fn){if(run)run.own=true;try{return fn();}finally{if(run){run.own=false;run.key=keyNow();}}}
 const ui=()=>A()?.ui;
 const isImage=note=>note.kind==='occlusion'||!!note.masks?.length;
 function reveal(){own(()=>ui()?.reveal());}
 /* Read again (v0.9.150): the button, R, or the words: the question, or the answer once it has been turned. */
 function again(){if(!run)return;cut();deliver({kind:'repeat'});}
 /* A tap on the screen ends the answer, as the code word does (v0.9.140): anywhere in the Anki tab but on its
    other controls and dialogs (Show answer counts; a scroll, which ends in pointercancel, does not). During the
    question it goes to the answer too, and during the answer it makes quiet, to listen (v0.9.150). The click
    that follows is swallowed, so a rating button that takes Show answer's place under the finger is not
    pressed by the same tap; only that click (where the tap was, before the next touch or press), since the
    card drawn again may take it away from the page. */
 const Tap={id:null,x:0,y:0,until:0};
 function tapMeans(t){const host=ui()?.host;if(!run||run.asleep||!host||!(t instanceof Element)||!host.contains(t)||t.closest('.vr-strip'))return null;
  const c=t.closest('button,a,input,select,textarea,label,summary,[role=button],[role=dialog],[contenteditable]:not([contenteditable=false])');
  if(run.stage==='ask'||run.stage==='answer'||run.stage==='confirm'&&run.asking==='answer')return !c||c.classList.contains('ak-show')?'done':null;
  return run.stage==='tell'&&run.speaking&&!c?'quiet':null;}
 addEventListener('pointerdown',e=>{Tap.until=0;Tap.id=e.isPrimary&&tapMeans(e.target)?e.pointerId:null;Tap.x=e.clientX;Tap.y=e.clientY;},true);
 addEventListener('pointercancel',e=>{if(e.pointerId===Tap.id)Tap.id=null;},true);
 addEventListener('pointerup',e=>{if(e.pointerId!==Tap.id)return;Tap.id=null;const kind=tapMeans(e.target);
  if(!kind||Math.hypot(e.clientX-Tap.x,e.clientY-Tap.y)>12)return;if(kind==='done')Tap.until=Date.now()+500;cut();deliver({kind});},true);
 addEventListener('click',e=>{if(Date.now()<Tap.until&&Math.hypot(e.clientX-Tap.x,e.clientY-Tap.y)<=12){Tap.until=0;e.preventDefault();e.stopImmediatePropagation();}},true);
 function rate(n){own(()=>ui()?.answer(n));}
 /* What is said for a card: its question and what is read after its answer (nothing for an image card, which the
    owner looks at; its question is then the phrase that says so). */
 function textsOf(card){const m=A()?.model?.(),note=card&&m?.notes.get(card.noteId);if(!note||isImage(note))return [];
  const c=K().voiceCard(note.text||'',card.ord,note.extra||'');return [c.look?'':c.front,back(c)].filter(t=>t&&t.trim());}
 /* The next cards, in the order they will come once this one is answered (an answer can bring one back sooner). */
 function upcoming(n){const out=[];try{const s=A().Session.active,ahead=A().model().meta?.learnAhead||1200,no=c=>x=>x.id!==c?.id;let {main,learning}=s.queue;
   main=main.filter(no(s.current));learning=learning.filter(no(s.current));
   while(out.length<n){const c=K().ankiNextCard({main,learning},s.timing,ahead);if(!c)break;out.push(A().model().cardsById.get(c.id)||c);main=main.filter(no(c));learning=learning.filter(no(c));}}catch{}
  return out;}
 /* Ahead of time: the next card's words made if they are nowhere (a computer), three cards' in memory. */
 const ahead=()=>{const n=upcoming(3);if(n[0])ready(textsOf(n[0]),true);ready(n.slice(1).flatMap(textsOf));};
 const back=c=>K().voiceBack(c,settings().readBack);

 async function loop(){
  /* The first time, how it works. After that the first question itself says that it has started (v0.9.150: the cue
     "Review by voice." took a second and a half before it). */
  if(!settings().introduced){save({introduced:true});await say(say_().intro);}
  while(run){
   const s=A()?.Session?.active;if(!s){end();return;}
   /* The card as it is now; a tap after this point is news (watch), and so is any change seen after speaking. */
   const card=s.current,expect=run.key=keyNow();run.interrupt=null;run.said='';const moved=()=>!run||keyNow()!==expect;
   if(!card){step('done','Done for now.');await say(say_().done);end();return;}
   const m=A().model(),note=m.notes.get(card.noteId);
   if(!note||isImage(note)){
    step('image','Image card: look, then tap.');if(run.looked!==card.id){run.looked=card.id;ahead();await say(say_().image);}
    for(;;){if(moved())break;const e=await next();if(!run)return;if(e.kind==='stopped'||e.kind==='stop'){end();return;}if(e.kind==='changed')break;
     if(e.kind==='repeat'){run.looked=null;break;}
     if(e.kind==='piece'&&meant(e,'image').act){end();return;}}
    continue;}
   const c=K().voiceCard(note.text||'',card.ord,note.extra||'');run.card=c;
   if(s.side==='front'){
    run.told=null;ready([back(c)]);
    step('ask','Reading the question…');await say(c.look?say_().image:c.front);if(moved())continue;
    /* While the owner thinks: this card's answer is made ahead (if it is not kept already), and the next cards. */
    step('answer',`Say “${settings().code}” or tap`);ready([back(c)],true);ahead();
    const got=await answer(card.id);if(!run)return;
    if(got.kind==='stopped'){end();return;}
    /* Read again, or another card (a tap on Previous, an edit): start again from what the screen shows. */
    if(got.kind==='done'&&A()?.Session?.active?.current?.id===card.id&&A().Session.active.side==='front')reveal();
    continue;}
   /* Turned, by the voice or by the thumb, even during the question: the answer is read once. */
   if(run.told!==card.id){run.told=card.id;step('tell','Reading the answer…');ahead();await say(back(c),{over:true});if(moved())continue;}
   /* The rating. */
   /* Not understood: said at once, each time (premise 11; before, only the first time on a card), so the owner knows
      to say it again. Nothing heard for five seconds: the choices said once (guard). */
   const listen=on=>{step('rate','Again, hard, good or easy?',on);run.remindAt=run.unread?Infinity:Date.now()+(lab()?.remindMs??REMIND_MS);};
   listen(run.stage==='tell');let missed=0,no=new Set();run.reminded=false;
   for(;;){
    if(moved())break;let e=await next();if(!run)return;
    /* Close to a rating (premise 12): "Good?". */
    let h=e.kind==='piece'?meant(e,'rate'):null;
    if(h&&!h.act&&h.ask&&!no.has(h.ask)){const a=await confirm(h.ask,'rate');if(!run)return;
     if(a?.event){e=a.event;h=null;}else if(a?.act)h={act:a.act};else{no.add(h.ask);listen();continue;}}
    if(e.kind==='stopped'||e.kind==='stop'){end();return;}
    if(e.kind==='changed')break;
    if(e.kind==='repeat'){run.told=null;break;}
    if(e.kind==='remind'){await say(say_().rateAgain);if(run)run.remindAt=Infinity;continue;}
    if(e.kind==='micLost'){await say(say_().micLost);continue;}
    if(e.kind!=='piece')continue;
    if(e.text){run.said=e.text;paint();}
    const cmd=h.act;
    /* "Um" before the word (a short pause now cuts it apart) is not a wrong word. */
    if(!cmd){if(K().voiceWords(e.text).some(w=>!FILLERS.has(w))&&Date.now()-missed>2500){missed=Date.now();/* Said again over these words, it counts: this is when the owner repeats it (v0.9.160). */await say(say_().missed,{over:true});if(run)run.reminded=true;}continue;}
    if(cmd.kind==='stop'){end();return;}
    if(cmd.kind==='rate'){rate(cmd.value);break;}
    if(cmd.kind==='previous'){own(()=>{if(A().Session.undo())ui()?.render();});break;}
    if(cmd.kind==='repeat'){run.told=null;break;}
    if(cmd.kind==='more')await say(c.extra||say_().noExtra,{over:true});}}}
 const meant=(e,stage)=>e.act||e.ask?e:ofText(e.text||'',stage);
 /* "Good?" (premise 12). The answer: {act} (yes is that word; or another word said outright), {event} (a tap, Stop, the
    card changed), or null: no, or nothing said for four seconds. */
 async function confirm(word,from){
  const r=run;run.asking=from;
  for(let n=0;;n++){const q=say_().ask[word]||word+'?';
   step('confirm',`${q} Say yes or no.`);await say(q);if(run!==r)return null;
   let other=null;
   while(!other){const e=await next(lab()?.confirmMs??4000);if(run!==r)return null;
    if(e.kind==='late'||e.kind==='micLost')return null;if(e.kind==='remind')continue;
    if(e.kind!=='piece')return {event:e};
    const h=meant(e,'confirm');if(e.text){run.said=e.text;paint();}
    if(h.act)return h.act.kind==='yes'?{act:ofWord(word,from)}:h.act.kind==='no'?null:{act:h.act};
    if(h.ask&&h.ask!==word&&n<1)other=h.ask;else if(h.ask===word)return {act:ofWord(word,from)};}
   word=other;}}
 const REMIND_MS=5000;
 const FILLERS=new Set(['um','uh','umm','uhm','hmm','hm','mm','er','erm','ah','so','okay','ok','well','let','me','see','think','i']);
 /* The owner thinks, for as long as they like (v0.9.140): the answer ends with the code word, a tap on the
    screen (Tap), or the card turned to its answer (Show answer, Space). "Read again" reads the question once more
    (v0.9.150); nothing else said counts. */
 async function answer(cardId){let asked=false;
  for(;;){
   let e=await next(),h=e.kind==='piece'?meant(e,'answer'):null;if(!run)return {kind:'stopped'};
   /* Close to the code word (premise 12): "Done?"; no, or nothing: go on thinking, and not asked again on this card. */
   if(h&&!h.act&&h.ask&&!asked){asked=true;const a=await confirm(h.ask,'answer');if(!run)return {kind:'stopped'};
    if(a?.event)e=a.event;else if(a?.act)return {kind:a.act.kind==='repeat'?'repeat':'done'};else{step('answer',`Say “${settings().code}” or tap`);continue;}}
   if(e.kind==='done'||e.kind==='stopped'||e.kind==='repeat')return e;
   if(e.kind==='changed'){const s=A()?.Session?.active;return s?.current?.id===cardId&&s.side==='back'?{kind:'done'}:e;}
   if(e.kind==='micLost'){await say(say_().micLost);continue;}
   if(e.kind!=='piece')continue;
   if(e.text){run.said=e.text;paint();}
   if(h?.act)return {kind:h.act.kind};}}

 /* Start, in the tap on 🎧 Voice (a phone opens the microphone and plays sound only after a tap). */
 async function start(){
  if(run||!A()?.Session?.active)return;
  run={step:0,stage:'start',status:'Starting…',key:keyNow(),inbox:[],waiter:null,interrupt:null,speaking:false,writing:0,said:'',problem:'',question:null,pending:[],pumping:false,own:false,left:false,back:null,asleep:false,woke:null,waking:false,early:null,chain:null,asked:0,offAt:0,remindAt:Infinity,reminded:false,micOff:false,micSaid:false,deaf:false,told:null,looked:null,over:false,reading:'',asking:null,unread:false};
  try{typeof stage2AudioContext==='function'&&stage2AudioContext();}catch{}
  const r=run;
  /* The reading voice's model gives its memory to Whisper. */
  try{if(phone())S()?.rest?.();}catch{}
  paint();own(()=>ui()?.render());try{PersonalOSWriting.speaking(true);}catch{}
  /* Meanwhile: this card in memory, and Whisper ready for the first "done". */
  ready(textsOf(A().Session.active.current));try{D()?.prewarm?.({words:true}).catch?.(()=>{});}catch{}
  /* Without the microphone the cards are still read, and the thumb answers and rates (v0.9.150). */
  try{await Mic.open(heardPiece);}catch(e){if(run!==r)return;r.deaf=true;r.note=(e?.name==='NotAllowedError'?'The microphone is not allowed for this page':'The microphone could not start: '+(e?.message||e))+'. Tap to answer and rate.';}
  if(run!==r){Mic.close();return;}
  wake();run.timer=setInterval(()=>{watch();guard();},1000);Prep.soon(lab()?.prepFirst??2500);
  loop().catch(e=>{console.warn('Review by voice',e);end('Review by voice stopped: '+(e?.message||e));});}
 function end(message){
  if(!run)return;const r=run;r.question?.answer(false);run=null;clearInterval(r.timer);r.waiter?.({kind:'stopped'});r.woke?.(false);
  try{S()?.stop();}catch{}Mic.close();sleepAgain();try{PersonalOSWriting.speaking(false);}catch{}
  last=message||null;paint();ui()?.render();
  /* Cards were answered: look again once writing has let go (a minute after speaking). */
  Prep.soon(lab()?.prepAfter??65e3);}
 let last=null,lock=null;
 async function wake(){try{lock=await navigator.wakeLock?.request('screen');}catch{}}
 function sleepAgain(){try{lock?.release();}catch{}lock=null;}
 /* Left and come back (premise 10). Nothing is stopped on leaving: a phone holds the sound and the microphone while the
    app is away and gives them back, and what was being said goes on. On return, recover() sees that they did, or brings
    them back. A computer goes on reading in a hidden tab. */
 document.addEventListener('visibilitychange',()=>{if(!run)return;
  if(document.visibilityState!=='visible'){lock=null;run.left=true;return;}
  if(!lock)wake();if(!run.left)return;run.left=false;recover(run);});
 /* Back in the app, or the microphone stopped hearing: while it reads, the reading itself sees whether its sound goes
    on (src/speech.js) and says from where if not, and the microphone is made ready meanwhile; while it listens, the
    sound and the microphone are brought back now, and if only a tap can do it, the strip asks for one. */
 function recover(r){if(r.back)return r.back;
  r.back=(async()=>{if(r.speaking){await Mic.revive();return;}
   if(!(await sound())){if(run===r&&!r.asleep){r.asleep=true;paint();}return;}
   if(run===r&&r.micOff&&!r.micSaid){r.micSaid=true;deliver({kind:'micLost'});}})()
   .catch(e=>console.warn('Review by voice',e)).finally(()=>{if(run===r)r.back=null;});
  return r.back;}
 /* Every second (premise 11), with the app in front: a microphone that stopped hearing (its track muted or ended, or no
    sound coming in for 1.5 s, which means the sound context stopped) is brought back as on return; a rating not heard
    for five seconds is asked for once. */
 function guard(){const r=run;if(!r||document.hidden||r.speaking||r.asleep||r.back)return;
  if(!r.deaf&&!lab()?.noMic){const t=Mic.track(),off=!t||t.readyState!=='live'||t.muted||Date.now()-Mic.frameAt>1500;
   if(off){if(!r.offAt)r.offAt=Date.now();else if(Date.now()-r.offAt>=1500){r.offAt=0;recover(r);}return;}r.offAt=0;}
  if(r.stage==='rate'&&!r.reminded&&!r.deaf&&Date.now()>=r.remindAt&&!r.writing&&!r.pending.length&&!Mic.seg?.speaking){r.reminded=true;deliver({kind:'remind'});}}

 /* The strip under the review bar: what the voice is doing, what it heard, and the buttons. */
 const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))n[k]=v;else if(k==='text')n.textContent=v;else if(v!=null&&v!==false)n.setAttribute(k,v===true?'':v);}n.append(...kids.flat().filter(x=>x!=null&&x!==false));return n;};
 /* Its parts are made once and changed in place (v0.9.150): a button made anew under the finger loses the tap, and
    the strip keeps its height, so the rating buttons below it do not move. */
 const P={};
 function build(){
  strip=el('div',{class:'vr-strip',role:'region','aria-label':'Review by voice'});
  P.dot=el('span',{class:'vr-dot','aria-hidden':'true'});P.status=el('span',{class:'vr-status',role:'status'});P.heard=el('span',{class:'vr-heard'});
  P.again=el('button',{type:'button',class:'vr-btn vr-again',onclick:again,title:'Read it again (R), or say “read again”',text:'↻ Read again'});
  P.stop=el('button',{type:'button',class:'vr-btn',onclick:()=>end(),'aria-label':'Stop review by voice',text:'Stop'});
  P.main=el('div',{class:'vr-main'},P.dot,el('span',{class:'vr-words'},P.status,P.heard),el('span',{class:'vr-actions'},P.again,P.stop));
  P.more=el('div',{class:'vr-more'});strip.append(P.main,P.more);}
 const put=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
 function paint(){
  if(!strip)build();
  P.main.hidden=!run;
  if(!run){P.asked=null;P.more.replaceChildren(...(last?[el('span',{class:'vr-status',role:'status',text:last}),el('button',{type:'button',class:'vr-btn',onclick:()=>{last=null;paint();ui()?.render();},text:'Close'})]:[]));strip.hidden=!last;return;}
  strip.hidden=false;P.dot.dataset.state=run.asleep?'asleep':run.speaking?'speaking':run.writing?'writing':run.stage;
  put(P.status,run.asleep?'Sound paused. Tap anywhere to go on.':run.speaking?(run.stage==='tell'?'Reading the answer… (you can rate it now)':run.stage==='confirm'?run.status:run.stage==='ask'?'Reading the question…':'Speaking…'):run.status);
  put(P.heard,run.said&&!run.asleep?'“'+run.said+'”':'');
  P.again.hidden=run.asleep||run.stage==='confirm'||run.stage==='done'||run.stage==='start';
  const q=run.question,note=run.problem||run.note||'',sig=q?'q'+q.message:'n'+note;if(P.asked===sig&&P.q===q)return;P.asked=sig;P.q=q;
  P.more.replaceChildren(...(q?[el('span',{class:'vr-question',text:q.message}),el('button',{type:'button',class:'vr-btn vr-go',onclick:()=>q.answer(true),text:q.yes}),el('button',{type:'button',class:'vr-btn',onclick:()=>q.no==='Stop'?end():q.answer(false),text:q.no})]:note?[el('span',{class:'vr-problem',text:note})]:[]));}
 /* The Anki screen puts the strip above the answer buttons, near the thumb (it renders its body again on every
    change). */
 function stripNode(){if(!run&&!last)return null;paint();return strip;}

 /* ---- The small dot at the card's corner (v0.9.150): is this card's voice here? ----
    Filled: its question and answer are kept on this device and play at once. Hollow: not (a phone then
    shows it to be read by eye, a computer makes it while it is read). Pulsing: being fetched. Drawing it also brings the
    card into memory, and asks the server for what is missing. An image card has no voice, so no dot. */
 const DOT={ready:'Voice ready',getting:'Getting this card’s voice…',none:'No recording of this card here yet'};
 const Mark={node:null,texts:null,at:0,
  show(state){const n=this.node;if(!n||n.dataset.state===state)return;n.dataset.state=state;n.title=DOT[state];n.setAttribute('aria-label',DOT[state]);},
  make(card){this.node=null;const sp=S();if(!sp?.preload||!(run||Prep.usable()))return null;const texts=textsOf(card);if(!texts.length)return null;
   this.node=el('span',{class:'vr-mark',role:'img'});this.texts=texts;this.show(sp.held(texts)?'ready':'getting');if(this.node.dataset.state!=='ready')this.look(true);return this.node;},
  async look(fetch){const n=this.node,t=this.texts,sp=S();if(!n)return;this.at=Date.now();
   let ok=await sp.preload(t,{wait:0}).catch(()=>false);if(!ok&&fetch)ok=await sp.preload(t,{wait:8000}).catch(()=>false);
   if(this.node===n)this.show(ok?'ready':'none');},
  /* Something was made or taken: look again, at most once a second. */
  news(){if(this.node?.isConnected&&this.node.dataset.state==='none'&&Date.now()-this.at>1000)this.look(false);}};

 /* ---- Prepare ahead (v0.9.133): every card due today and in the next two days (v0.9.151), said once and kept.
    A computer does it by itself whenever the OS is open and not being used; nobody has to start it. ---- */
 const phone=()=>{try{return matchMedia('(pointer: coarse)').matches&&Math.min(screen.width,screen.height)<700;}catch{return false;}};
 /* The owner is doing something in the OS (src/busy.js): a key, an input, a click, a tap or a drag in the last minute. */
 const busy=()=>{try{return !!window.PersonalOSBusy?.active();}catch{return false;}};
 const PACKED='pos:speech:packed',packed=()=>{try{return localStorage.getItem(PACKED)==='1';}catch{return true;}};
 const dayOf=ms=>new Date(ms).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
 const pauseMs=()=>lab()?.pauseMs??3600e3;
 /* A Pause from before v0.9.151 held for good: it is over. */
 if('paused' in settings())save({paused:undefined,pausedOn:undefined});
 const Prep={job:null,state:null,counts:null,last:null,timer:0,line:null,
  /* What every session may say, kept for good. */
  fixed(){return K().voiceFixed(settings().code);},
  /* Everything any card says, due or not: what the server keeps (v0.9.156). Nothing when the cards are not here. */
  every(){const m=A()?.model?.();return m?.cards?.length?[...this.fixed(),...m.cards.flatMap(c=>textsOf(c))]:null;},
  plan(){const m=A()?.model?.();if(!m?.meta||!m.cards?.length)return null;
   return K().voicePlan({cards:m.cards,decks:m.decks,presets:m.presets,notes:m.notes,meta:m.meta,nowMs:Date.now(),readBack:settings().readBack,learnAhead:m.meta.learnAhead||1200});},
  /* Cards whose every word is kept, today, tomorrow and the day after. */
  async count(plan=this.plan()){if(!plan||!S()?.kept)return null;const k=await S().kept(plan.cards.flatMap(c=>c.texts));let i=0;
   const out={today:{ready:0,total:0},tomorrow:{ready:0,total:0},after:{ready:0,total:0}};
   for(const c of plan.cards){let ok=true;for(const _ of c.texts)ok=k[i++]&&ok;out[c.day].total++;if(ok)out[c.day].ready++;}return out;},
  /* Kokoro is the reading voice, and review by voice has been used here, or the voice is on this device, or another
     device's speech came here: then the line shows and speech may be made here. */
  usable(){const sp=S();return !!sp&&!lab()?.noPrep&&sp.settings().engine!=='off'&&(settings().introduced||!!sp.modelReady||this.share?.got>0||this.share?.matched>0);},
  /* A phone takes what the computer prepared whenever it is signed in (that is what the owner prepared it for). */
  takes(){const sp=S();return this.usable()||phone()&&!!sp&&!lab()?.noPrep&&sp.settings().engine!=='off'&&!!sp.signedIn;},
  onAnki(){const h=A()?.ui?.host;return !!h&&h.isConnected&&h.offsetParent!==null;},
  /* Paused by the owner: nothing runs here on its own for an hour, a reload included, then it goes on by itself
     (v0.9.151). Before, a Pause held until Start: one pressed on 2026-12-11 was forgotten, and the cards due since
     had no speech five days later. "I don't want to have to remind the OS to make the audio." To have nothing made
     on its own for good, Spirit › Settings › Review by voice has "Only when I press Start". */
  get pausedUntil(){const t=settings().pausedUntil||0;return t>Date.now()&&t<=Date.now()+pauseMs()?t:0;},
  get paused(){return this.pausedUntil>0;},
  /* Is the cloud at work: it looked within three hours (it does every hour) and was not stopped by a full folder. */
  get clouded(){const c=this.cloud;return !!c&&Date.now()-c.at<3*3600e3&&c.stopped!=='full';},
  /* When the pause ends, look at once, not at the next ten minutes. */
  resumeLater(){clearTimeout(this.resumeTimer);const t=this.pausedUntil;if(t)this.resumeTimer=setTimeout(()=>{this.paint();if(!this.job&&!this.paused)this.soon(0);},t-Date.now()+50);},
  /* Why speech may not be made here now, so a run does not start making it: a session (Whisper and Kokoro would
     share the processor), and on a phone a hidden page or another tab (a computer goes on, overnight included). */
  blocked(){if(run)return 'during a review';if(phone()&&(document.hidden||!this.onAnki()))return 'while the Anki tab is closed';return '';},
  /* Why it waits now, before the next piece, if it does: the above; the owner using the OS (v0.9.138: a minute
     after their last key, click, tap or drag, Spirit's window included); typing (the cursor still in a field,
     or dictating). A run started with Start goes on while the owner works; only a session stops it. */
  waiting(tap){if(run)return 'during a review';if(tap)return '';const b=this.blocked();if(b)return b;
   if(busy())return 'while you use the OS';try{if(PersonalOSWriting.active())return 'while you type';}catch{}return '';},
  missing(){const c=this.counts;return !c||['today','tomorrow','after'].some(d=>c[d].ready<c[d].total);},
  /* Automatically (when allowed and not paused), or on Start, which may download Kokoro. Three steps (v0.9.134):
     take what another device prepared (any device, signed in); make what is still missing (a computer, Start, or
     a phone that already has Kokoro, never during a session); send what this computer made to the phone. Making
     and sending wait while the owner uses the OS (v0.9.138), so a run that starts then waits and goes on a
     minute after they stop; taking does not wait (a phone needs it before a session, and it is light).
     Start during a run that waits makes that run go on while the owner works.
     During a session (v0.9.150) it only takes, this session's cards first: a review started right after the app
     opened used to keep everything from coming until it ended.
     What is made is sent as it goes, twenty pieces at a time (v0.9.151): sent only at the end, a tab that Chrome put to
     sleep, or a computer closed, half-way had given the phone nothing. */
  async start({tap=false}={}){
   if(!this.takes()||run&&tap)return false;
   if(this.job){if(!tap||this.job.tap&&!this.job.cancelled)return false;
    if(!this.job.cancelled&&(this.job.making||S().modelReady)){this.job.tap=true;if(this.paused)save({pausedUntil:0});this.paint();return true;}
    /* The run before must end first (its piece is finished): a Pause pressed meanwhile wins (v0.9.141). */
    const asked=Date.now();this.job.cancelled=true;await this.job.done;if(this.job||run||this.pausedAt>=asked)return false;}
   if(tap){if(this.paused)save({pausedUntil:0});}
   else if(settings().prep!=='auto'||this.paused)return false;
   const plan=this.plan();if(!plan)return false;
   const now=A()?.Session?.active?[A().Session.active.current,...upcoming(400)].flatMap(c=>c?textsOf(c):[]):[],texts=[...this.fixed(),...now,...plan.cards.flatMap(c=>c.texts)];
   /* The store keeps all of these, whatever else it has to let go. */
   S().planned(texts);
   let finished;const job={cancelled:false,tap,making:false,done:new Promise(ok=>{finished=ok;})};
   this.job=job;this.state={left:null,made:0};this.last=null;this.paint();
   const opts={pause:()=>!!this.waiting(job.tap),cancel:()=>job.cancelled,onProgress:p=>{this.state={...this.state,...p};this.paint();}};
   let made=0,stopped=null,full=false;
   const take=async()=>{this.state={taking:0};this.paint();
     const d=await S().shareDown(texts,{cancel:opts.cancel,onProgress:p=>{this.state={taking:p.got};this.paint();}});
     this.share={...this.share,got:(full?this.share?.got||0:0)+d.got,matched:d.matched,at:Date.now(),setup:d.stopped==='needs-setup',other:d.onServer>=20&&d.matched===0,newest:d.newest||this.share?.newest||0};full=d.stopped==='full';
     if(d.got)this.counts=await this.count().catch(()=>this.counts);};
   let sent=0;const send=async()=>{if(run||phone()||!S().signedIn||job.cancelled)return null;this.state={...this.state,sending:true};this.paint();
     const u=await S().shareUp(texts,{cancel:opts.cancel,pause:opts.pause});sent+=u.sent||0;this.share={...this.share,sent,upAt:Date.now(),setup:u.sent||u.stopped?u.stopped==='needs-setup':!!this.share?.setup};
     this.state={...this.state,sending:false};return u;};
   try{
    if(S().signedIn&&!document.hidden)await take();
    /* Once: what was kept as 16-bit sound takes a quarter of the room (v0.9.150); then what did not fit is taken. */
    if(!run&&!job.cancelled&&!packed()){this.state={packing:true};this.paint();
     const p=await S().compact({cancel:()=>job.cancelled||!!run,pause:phone()?null:opts.pause}).catch(()=>({done:false}));if(p.done)try{localStorage.setItem(PACKED,'1');}catch{}
     if(full&&p.packed&&!job.cancelled)await take();}
    /* What an earlier run made and could not send. */
    await send();
    /* The cloud makes it (v0.9.157): when it looked within three hours, a computer leaves the rest to it, whatever it
       lacks now (Start still makes it here, now). */
    this.cloud=S().signedIn&&S().cloud?await S().cloud({readBack:settings().readBack,code:settings().code}):null;
    const mayMake=!run&&(job.tap||!this.clouded&&this.usable()&&!this.blocked()&&(!phone()||S().modelReady));
    if(mayMake&&!job.cancelled&&(job.tap||this.missing())){job.making=true;
     if(job.tap&&!S().modelReady){this.state={loading:0};this.paint();await S().load(v=>{this.state={loading:v||0};this.paint();});}
     this.state={left:null,made:0};this.paint();
     let r=await S().prepare(this.fixed(),{...opts,fixed:true});made=r.made;
     if(!r.stopped)for(;;){const before=made;r=await S().prepare(texts,{...opts,batch:lab()?.prepBatch??20,onProgress:p=>opts.onProgress({...p,made:before+p.made})});made+=r.made;if(r.stopped!=='batch')break;await send();}
     stopped=r.stopped==='cancelled'?null:r.stopped;}
    /* A phone clears what is no longer said when the cloud, not a computer, fills the folder. */
    const u=await send()||(phone()&&this.cloud&&!run&&!job.cancelled?{stopped:null}:null);if(u){
     /* Once a day: what no card says any more (changed or deleted), older than two days, deleted from the server. What
        is recorded for a card stays, due or not (v0.9.156, the owner's rule: "until they are updated or deleted"). */
     const day=new Date().toDateString(),every=this.every();if(every&&(!u.stopped||u.stopped==='refused')&&localStorage.getItem('pos:voice-share:pruned')!==day){await S().sharePrune(every,u.stopped==='refused'||this.cloud?.stopped==='full'?{room:texts}:{});try{localStorage.setItem('pos:voice-share:pruned',day);}catch{}}}
    this.last={at:Date.now(),made,stopped};}
   catch(e){this.last={at:Date.now(),made,stopped:String(e?.message||e)};}
   finally{if(this.job===job)this.job=null;this.state=null;finished();}
   this.counts=await this.count().catch(()=>null);this.paint();return true;},
  /* Pause: the run stops (a piece being made is finished first) and nothing starts on its own for an hour. */
  pause(){this.pausedAt=Date.now();save({pausedUntil:Date.now()+pauseMs()});if(this.job)this.job.cancelled=true;this.resumeLater();this.paint();},
  /* The run stops, without pausing (set to "Only when I press Start", nothing starts on its own anyway). */
  stop(){if(this.job)this.job.cancelled=true;},
  /* Look again (counts, and start if allowed): every 10 minutes on a computer; on a phone each minute while the
     Anki tab shows, and when it is opened. */
  async tick(){clearTimeout(this.timer);this.timer=0;
   try{if(this.takes()&&!this.job){this.counts=await this.count();this.paint();
    const send=!phone()&&S()?.signedIn&&Date.now()-(this.share?.upAt||0)>3600e3;if(this.missing()||send)this.start();}}catch(e){console.warn('Prepare ahead',e);}
   const every=lab()?.prepEvery??(phone()?(this.onAnki()?60e3:0):600e3);if(every&&(!phone()||this.onAnki())&&(!run||this.missing()))this.timer=setTimeout(()=>this.tick(),every);},
  soon(ms=1500){clearTimeout(this.timer);this.timer=setTimeout(()=>this.tick(),ms);},
  /* The line under the decks: how much is ready, what it is doing, Prepare now. */
  node(){if(!this.line){this.line=el('div',{class:'vr-ready','data-pos-voice-ready':''});this.paint();}if(!this.job&&!this.timer)this.soon(400);return this.line;},
  paint(){Mark.news();const l=this.line;if(!l)return;if(!this.usable()){l.hidden=true;return;}l.hidden=false;
   const c=this.counts,st=this.state,kids=[el('span',{class:'vr-ready-icon','aria-hidden':'true',text:'🎧'})];
   const card=n=>n===1?'card':'cards';
   const said=!c?'Voice: counting the cards due…':!c.today.total&&!c.tomorrow.total&&!c.after.total?'Voice: no cards due in the next two days.':
    `Voice ready: today ${c.today.ready} of ${c.today.total} ${card(c.today.total)}, tomorrow ${c.tomorrow.ready} of ${c.tomorrow.total}, the day after ${c.after.ready} of ${c.after.total}.`;
   kids.push(el('span',{class:'vr-ready-count',role:'status',text:said}));
   /* Start: prepare now, even while the owner uses the OS (downloads the voice once if needed). Pause: stop for an
      hour. Neither is ever needed: a computer prepares on its own. */
   const acts=el('span',{class:'vr-ready-acts'}),auto=settings().prep==='auto';
   const go=()=>el('button',{type:'button',class:'vr-btn vr-go','data-pos-voice-start':'',onclick:()=>{this.start({tap:true});},title:'Prepare the speech for every card due today and in the next two days now, even while you use the OS (downloads the voice once if needed)',text:'▶ Start'});
   const hold=()=>el('button',{type:'button',class:'vr-btn','data-pos-voice-pause':'',onclick:()=>this.pause(),title:'Stop preparing for an hour; then it goes on by itself',text:'⏸ Pause 1 h'});
   if(st&&this.job?.cancelled){kids.push(el('span',{class:'vr-ready-doing',text:'Stopping after the piece being made…'}));if(this.paused)acts.append(go());}
   else if(st){const job=this.job,wait=this.waiting(job?.tap);
    const why=wait==='while you use the OS'?' (waiting while you use the OS; it goes on a minute after you stop)':wait?' (waiting '+wait+')':job?.tap&&busy()?' (going on while you use the OS)':'';
    kids.push(el('span',{class:'vr-ready-doing',text:st.taking!=null?`Taking what your ${phone()?'computer':'other device'} prepared… ${st.taking||''}`.trim():st.packing?'Making room: the speech kept here is being packed smaller (once)…':st.sending?`Sending to your phone…${why}`:st.loading!=null?`Getting the voice (once)… ${Math.round(st.loading*100)}%`:st.left==null?'Preparing…':`Preparing: ${st.left} ${st.left===1?'piece':'pieces'} of speech left${why}.`}));
    if(wait&&!run&&!job?.tap)acts.append(go());acts.append(hold());}
   else if(this.paused){
    kids.push(el('span',{class:'vr-ready-doing',text:`Paused until ${new Date(this.pausedUntil).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}, then it goes on by itself.`}));acts.append(go());}
   else{const sh=this.share;
    /* Chrome put this tab to sleep while it was behind others (Memory Saver): nothing ran meanwhile, and only the owner
       can tell Chrome not to (v0.9.151). */
    if(!phone()&&document.wasDiscarded)kids.push(el('span',{class:'vr-ready-doing vr-ready-warn',text:'Chrome had put this tab to sleep, so no voice was prepared meanwhile. To keep it awake, pin the tab: right-click it, then Pin.'}));
    if(sh?.setup)kids.push(el('span',{class:'vr-ready-doing',text:'To share with your phone, the server needs migration 049 (supabase/migrations/049_voice_clips.sql).'}));
    else if(sh?.other)kids.push(el('span',{class:'vr-ready-doing',text:'Your other device prepared with another voice, speed or read-back: make them the same (Spirit › Settings › Read aloud and Review by voice) to use its work.'}));
    else if(sh?.got&&Date.now()-sh.at<36e5)kids.push(el('span',{class:'vr-ready-doing',text:`${sh.got} ${sh.got===1?'piece':'pieces'} of speech came from your ${phone()?'computer':'other device'}.`}));
    /* A phone whose computer has gone quiet: the cards that came due since have no voice (v0.9.150; on 2026-12-16
       the computer had sent nothing for five days and nothing said so). */
    if(this.clouded&&this.missing())kids.push(el('span',{class:'vr-ready-doing',text:`The rest is being made in the cloud, which looks every hour (last at ${new Date(this.cloud.at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}).`}));
    if(phone()&&!this.clouded&&c&&c.today.ready<c.today.total&&sh?.newest&&Date.now()-sh.newest>20*3600e3)kids.push(el('span',{class:'vr-ready-doing vr-ready-warn',text:`${c.today.total-c.today.ready} of today’s cards ${c.today.total-c.today.ready===1?'has':'have'} no voice yet, and your computer last sent some on ${dayOf(sh.newest)}. Leave the OS open there: it makes the rest by itself a minute after you stop using it.`}));
    if(this.last?.stopped)kids.push(el('span',{class:'vr-ready-doing',text:/not on this device/.test(this.last.stopped)?'The voice is not on this device yet.':'Stopped: '+this.last.stopped+'.'}));
    if(this.missing()){acts.append(go());if(auto)acts.append(hold());}}
   if(acts.firstChild)kids.push(acts);
   if(!pressed)l.replaceChildren(...kids);}};
 /* A computer prepares whenever the OS is open: the first look a minute after it starts. A phone looks soon after
    it opens and whenever it shows again, to take what the computer prepared (it makes only on the Anki tab). */
 setTimeout(()=>Prep.soon(0),lab()?.prepFirst??(phone()?8e3:60e3));Prep.resumeLater();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&phone())Prep.soon(Prep.onAnki()?1500:4000);});
 /* The owner starts or stops using the OS (v0.9.138): the line says so; a minute after they stop, a look at once
    (a run that waits goes on by itself; this starts one when none is running, counting afresh, since cards may
    have changed meanwhile), not at the next ten minutes. */
 /* Not between a press on the line and its release (v0.9.156): the press itself starts "using the OS", and the button
    made anew under the finger lost it, so the first Start or Pause after a minute away did nothing. A second at most. */
 let pressed=null;const release=()=>{if(!pressed)return;clearTimeout(pressed);pressed=null;Prep.paint();};
 addEventListener('pointerdown',e=>{if(e.target.closest?.('.vr-ready')){clearTimeout(pressed);pressed=setTimeout(release,1000);}},{capture:true,passive:true});
 for(const k of ['pointerup','pointercancel'])addEventListener(k,()=>setTimeout(release,30),{capture:true,passive:true});
 addEventListener('pos-busy',e=>{setTimeout(()=>Prep.paint());
  if(!e.detail?.busy&&!Prep.job&&!Prep.paused&&settings().prep==='auto'&&(!phone()||Prep.onAnki()))Prep.soon(lab()?.prepAfterBusy??1500);});

 /* Spirit › Settings › Review by voice. */
 function settingsCard(){
  const s=settings(),label=(text,input,hint)=>el('label',{class:'sp-field'},el('span',{text}),input,hint?el('small',{class:'sp-muted',text:hint}):null);
  const code=el('input',{type:'text',value:s.code,autocomplete:'off',spellcheck:'false','data-no-dictation':'',onchange:e=>{const v=e.target.value.trim().replace(/\s+/g,' ');if(K().voiceWords(v).length){save({code:v});e.target.value=v;}else e.target.value=settings().code;}});
  const readBack=el('select',{onchange:e=>save({readBack:e.target.value})},[['answer','The answer only'],['sentence','The sentence with the answer'],['extra','The sentence and the extra']].map(([v,t])=>el('option',{value:v,text:t})));readBack.value=s.readBack;
  const lang=el('select',{onchange:e=>save({language:e.target.value})},[['en','English'],['auto','Detected for each answer']].map(([v,t])=>el('option',{value:v,text:t})));lang.value=s.language;
  const breaks=el('select',{onchange:e=>save({breaks:e.target.value})},[['shorter','Almost none'],['short','Short'],['long','Longer']].map(([v,t])=>el('option',{value:v,text:t})));breaks.value=BREAKS[s.breaks]?s.breaks:'short';
  const prep=el('select',{onchange:e=>{save({prep:e.target.value});if(e.target.value==='auto')Prep.soon();else Prep.stop();}},[['auto','Automatically'],['manual','Only when I press Start']].map(([v,t])=>el('option',{value:v,text:t})));prep.value=s.prep;
  return el('section',{class:'sp-card','data-pos-voice-review-settings':''},el('h4',{text:'Review by voice'}),
   el('p',{class:'sp-muted',text:'In the Anki tab, study a deck and press 🎧 Voice (or V). The question is read; think for as long as you like, then say the code word or tap the screen; the answer is read; then say again, hard, good, or easy, or press it, even while the answer is being read: the voice stops and goes on to the next card at once. When it is not sure, it asks (“Good?”): say yes, no, or the word again. A rating it did not catch, it says so. Leave the app and come back: it goes on from where it was. Say “read again”, or press ↻ Read again (or R), to hear it once more. Nothing checks your answer: you know whether you knew it. The small dot at the card’s corner is filled when the card’s voice is ready on this device. Whisper listens for the code word and the rating (on this device when it is there, else your computer), Kokoro reads, always (a card with no recording yet is shown for you to read); nothing leaves your devices.'}),
   label('Code word that ends your answer',code,'Heard when it is the last thing you say (“it’s done by the ribosome” goes on thinking; “ribosome, done” ends it). Pauses never end it; a tap on the screen does. “Final answer” also works.'),
   label('After your answer, read',readBack),label('Pause between sentences and lines',breaks),label('You speak in',lang,'English is surer for the code word and the ratings; detection can mistake a short phrase for another language.'),
   label('Prepare the cards due today and in the next two days',prep,'Each card is said once and kept on the device, so it plays at once. A computer prepares by itself while the OS is open, in front or behind other windows, and you are not using it: it waits at your first key, click or tap, and goes on a minute after your last. Chrome can put a tab behind others to sleep: pin the OS’s tab (right-click, Pin) to keep it going. A phone takes what the computer made. Start (now, even while you work) and Pause (for an hour) are under the decks.'));}

 return Object.freeze({settings,save,settingsCard,start,stop:()=>end(),toggle:()=>run?end():start(),strip:stripNode,again,changed:watch,mark:card=>Mark.make(card),
  get active(){return !!run;},readyLine:()=>Prep.node(),prep:Prep,get state(){return run?{stage:run.stage,step:run.step,said:run.said,speaking:run.speaking,asleep:run.asleep,question:run.question?.message||null}:null;},
  /* For tests: stand-ins for Whisper and the voice, and sound fed as if heard. */
  _test:{hooks,Mic,feed:(samples,rate)=>Mic.push(samples,rate),piece:text=>run&&deliver({kind:'piece',text}),heardPiece}});
})();
