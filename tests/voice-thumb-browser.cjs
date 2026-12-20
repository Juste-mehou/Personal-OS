// Review by voice with the thumb, on a phone (v0.9.150), in the built app with a real deck and Kokoro stood in (each
// piece 0.3 s of silence, a tone as long as its words take, 0.35 s of silence, as Kokoro's are). What is played is
// read off the sound itself: every piece's start is recorded.
// (1) The thumb is heard at once: Hard while the answer is read stops it, rates, and the next question starts; Show
// answer during the question stops it and the answer is read; a tap on the card during the question does the same,
// and during the answer makes quiet, so the rating can be said. (2) Read again: the button, R, and the words, for the
// question and for the answer; it never rates. (3) The strip keeps its buttons and its height, so the rating buttons
// do not move. (4) Between sentences 0.15 s, between lines 0.25 s, in place of Kokoro's own silence; the setting.
// (5) The sound stops as an iPhone stops it: if the phone lets it go on, it goes on; if the old sound context never
// comes back but a new one can start (an iPhone lets one start while the microphone records), the sentence is said
// again in a new one, with no tap; if nothing starts without a tap, the strip asks for one, and the tap makes a new
// one and goes on from the sentence it was saying. (6, v0.9.155) The app left and opened again: nothing is stopped
// on leaving and nothing counted while away; back, the reading goes on from where it was, or, if the phone keeps the
// old sound context, from the sentence it was saying in a new one; listening goes on listening, nothing read again;
// a microphone that ended is opened again. (7) No microphone: the cards are still read, and the thumb does the rest. (8) A card that is
// only a picture asks to look.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const DECK=['#separator:tab','#notetype:Cloze','#deck:Law','First sentence here. Second sentence {{c1::there}}.<br>A new line.<br>The last line of this long answer, which goes on for a good while so that a thumb has time to rate it.','The {{c1::mitochondria}} makes ATP.','Water is {{c1::H2O}}.','Blood is pumped by the {{c1::heart}}.','Kigali is in {{c1::Rwanda}}.'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 const phone={viewport:{width:430,height:860},isMobile:true,hasTouch:true};
 async function open(opts=phone,{mic=false,deck=DECK,settings={}}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York',permissions:['microphone']}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(mic=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:!mic,noPrep:true}));
   /* Every sound played: when, for how long; and the sound contexts, to stop them as a phone does. */
   window.__played=[];window.__contexts=[];
   const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
   AudioBufferSourceNode.prototype.start=function(at,...r){if(this.buffer?.duration>0.2){this.__p={at:at||0,dur:this.buffer.duration,ctx:this.context,stopped:false};__played.push(this.__p);}return start.call(this,at,...r);};
   AudioBufferSourceNode.prototype.stop=function(...a){if(this.__p)this.__p.stopped=true;return stop.apply(this,a);};
   /* __shut: as an iPhone with no tap: nothing resumes (resume() never answers) and a new context does not start.
      __shutOld: only the contexts made so far never come back (a new one starts, as while the microphone records). */
   const Real=window.AudioContext;window.AudioContext=class extends Real{constructor(...a){super(...a);__contexts.push(this);if(window.__shut)super.suspend();}resume(){return window.__shut||this.__old?new Promise(()=>{}):super.resume();}};
   window.__shutOld=()=>__contexts.forEach(c=>{c.__old=true;if(c.state!=='closed')c.suspend();});},mic);
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,settings})=>{
   await PersonalOSAnki.importText(deck);
   const E=PersonalOSSpeech._test.Engine;E.load=async()=>'wasm';E.ready=()=>true;PersonalOSSpeech._test.Store.has=async()=>true;window.__made=[];
   E.run=async text=>{__made.push(text);const R=24000,v=Math.round(R*Math.max(0.5,text.length*0.04)),a=new Float32Array(v+Math.round(R*0.65));for(let i=0;i<v;i++)a[i+R*0.3]=0.2*Math.sin(i/9);return {audio:a,rate:R};};
   PersonalOSSpeech.save({engine:'kokoro',modelReady:true});PersonalOSVoiceReview.save({introduced:true,...settings});
   window.__script=[];PersonalOSVoiceReview._test.hooks.transcribe=async()=>({text:__script.shift()??''});
   /* What is asked to be said, and when; the cards' words are made first, as a computer does overnight. */
   window.__said=[];PersonalOSVoiceReview._test.hooks.speak=(text,opts)=>{__said.push({text,t:performance.now(),n:__played.length,from:opts.from||0});return PersonalOSSpeech.speak(text,opts);};
   const texts=PersonalOSVoiceReview.prep.fixed();for(const n of PersonalOSAnki.model().notes.values()){const c=stage2Test.Kernel.voiceCard(n.text,1,n.extra);texts.push(c.front,c.sentence);}
   await PersonalOSSpeech.prepare(texts);__made.length=0;},{deck,settings});
  await page.getByRole('button',{name:'Anki',exact:true}).click();
  const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.getByRole('button',{name:'Study Law'}).click();await tab.locator('.ak-review').waitFor();
  const t={ctx,page,tab,errors,
   st:()=>page.evaluate(()=>PersonalOSVoiceReview.state),said:()=>page.evaluate(()=>__said.map(x=>x.text)),done:()=>page.evaluate(()=>PersonalOSAnki.Session.active.done),
   stage:(want,speaking=false)=>page.waitForFunction(([w,sp])=>{const s=PersonalOSVoiceReview.state;return s&&s.stage===w&&s.speaking===sp;},[want,speaking],{timeout:30000}).catch(async e=>{throw new Error(`waiting for ${want}${speaking?' (speaking)':''}: `+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,said:__said.slice(-4),strip:document.querySelector('.vr-strip')?.textContent}))));}),
   playing:()=>page.waitForFunction(()=>__played.length>(__said.at(-1)?.n??0)),
   hear:words=>page.evaluate(w=>PersonalOSVoiceReview._test.piece(w),words),
   start:async()=>{await tab.getByRole('button',{name:'🎧 Voice'}).click();},
   /* The card whose answer is long, first: whatever order the deck gives. */
   to:async re=>{for(let i=0;i<12;i++){const text=await page.evaluate(()=>{const c=PersonalOSAnki.Session.active.current;return c?PersonalOSAnki.model().notes.get(c.noteId).text:'';});if(re.test(text))return;await page.evaluate(()=>{PersonalOSAnki.ui.reveal();PersonalOSAnki.ui.answer(4);});}throw new Error('no such card: '+re);}};
  return t;}
 try{
  /* (1) The thumb. */
  let t=await open();const {page,tab}=t;await t.to(/First sentence/);
  const t0=await page.evaluate(()=>performance.now());await t.start();await t.stage('ask',true);await t.playing();
  assert.ok(await page.evaluate(()=>__said.length===1&&/^First sentence here\./.test(__said[0].text)),'the question is the first thing said: no cue before it');
  /* Show answer while the question is read. */
  await tab.getByRole('button',{name:'Show answer'}).tap();await t.stage('tell',true);
  assert.ok(await page.evaluate(()=>__played.slice(0,__said[1].n).some(p=>p.stopped)),'the question stopped');
  assert.match((await t.said()).at(-1),/Second sentence there\./,'and the answer is read');assert.equal(await t.done(),0,'nothing rated');
  /* Hard while the answer is read. */
  await t.playing();await page.waitForTimeout(300);
  const tap=await page.evaluate(()=>{addEventListener('click',()=>{window.__tapped=performance.now();},{capture:true,once:true});return true;});
  await tab.locator('.ak-four button').nth(1).tap();await t.stage('ask',true);
  const r=await page.evaluate(()=>({done:PersonalOSAnki.Session.active.done,rated:PersonalOSAnki.Session.active.undo.at(-1).after.history.at(-1)[1],ms:Math.round(__said.at(-1).t-__tapped),left:__played.slice(0,__said.at(-1).n).filter(p=>!p.stopped&&p.at+p.dur>p.ctx.currentTime).length,text:__said.at(-1).text}));
  assert.ok(tap);assert.deepEqual([r.done>0,r.rated,r.left],[true,2,0],'rated Hard, and nothing of the answer is still playing: '+JSON.stringify(r));
  assert.ok(!/First sentence/.test(r.text),'the next question');assert.ok(r.ms<400,'the next question is asked for '+r.ms+' ms after the tap');
  /* A tap on the card: during the question, the answer; during the answer, quiet, and the rating is listened for. */
  await t.playing();const face=async()=>{const b=await tab.locator('.ak-face').boundingBox();await page.touchscreen.tap(b.x+30,b.y+b.height-20);};
  await face();await t.stage('tell',true);const before=await t.done();await t.playing();await face();await t.stage('rate');assert.equal(await t.done(),before,'quiet, nothing rated');
  await t.hear('Good.');await page.waitForFunction(n=>PersonalOSAnki.Session.active.done===n+1,before);
  console.log(`PASS phone, the thumb: Hard while the answer is read stops it and the next question is asked for ${r.ms} ms later; Show answer or a tap on the card during the question goes to the answer; a tap during the answer makes quiet and "good" rates`);

  /* (2) Read again. */
  await t.stage('answer');let n=(await t.said()).length,q=(await t.said()).at(-1);
  await tab.getByRole('button',{name:'Read again'}).tap();await t.stage('ask',true);assert.deepEqual((await t.said()).slice(n),[q],'the button reads the question again');
  await tab.getByRole('button',{name:'Read again'}).tap();await page.waitForFunction(n=>__said.length===n+2,n);assert.equal((await t.said()).at(-1),q,'again, from its start, while it is being read');
  await t.stage('answer');n=(await t.said()).length;await t.hear('hmm, read again');await page.waitForFunction(n=>__said.length===n+1,n);assert.equal((await t.said()).at(-1),q,'said: the question again');
  await t.stage('answer');await t.hear('final answer');await t.stage('rate');const a=(await t.said()).at(-1),rated=await t.done();n=(await t.said()).length;
  await t.hear('Red again.');await page.waitForFunction(n=>__said.length===n+1,n);assert.equal((await t.said()).at(-1),a,'said while rating: the answer again');
  await t.stage('rate');await tab.getByRole('button',{name:'Read again'}).tap();await page.waitForFunction(n=>__said.length===n+2,n);assert.equal((await t.said()).at(-1),a,'the button: the answer again');
  await t.stage('rate');assert.equal(await t.done(),rated,'read again never rates');
  console.log('PASS read again: the button and the words read the question again while answering and the answer again while rating, and never rate');

  /* (3) The buttons stay where they are, and are the same buttons. */
  const where=async()=>page.evaluate(()=>{const b=document.querySelectorAll('.ak-four button')[1].getBoundingClientRect();return [Math.round(b.top),Math.round(b.left)];});
  const at=await where();await page.evaluate(()=>{window.__stop=document.querySelector('.vr-actions button:last-child');});
  await page.evaluate(()=>{PersonalOSVoiceReview._test.piece('I am not sure about this one at all, let me think about it for a moment longer');});
  await page.waitForFunction(()=>/not sure/.test(document.querySelector('.vr-heard').textContent));assert.deepEqual(await where(),at,'long words heard move nothing');
  assert.ok(await page.evaluate(()=>window.__stop===document.querySelector('.vr-actions button:last-child')&&window.__stop.isConnected),'the strip keeps its buttons: a press is never lost to a new one');
  await t.stage('rate');const low=await page.evaluate(()=>innerHeight-document.querySelector('.ak-dock').getBoundingClientRect().bottom);assert.ok(low>=0&&low<60,'the answers are at the bottom of the screen: '+low);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.ak-head')).display),'none','a review has the screen to itself');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'nothing is wider than the phone');
  assert.equal(await tab.locator('.vr-mark').getAttribute('aria-label'),'Voice ready','the dot: this card\'s voice is here');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS the strip keeps its height and its buttons, so the rating buttons stay under the thumb at the bottom of the screen');

  /* (4) The pauses. */
  const gaps=async settings=>{const t=await open(phone,{settings});await t.to(/First sentence/);await t.start();await t.stage('answer');await t.page.evaluate(()=>{__played.length=0;});await t.hear('final answer');await t.stage('tell',true);await t.page.waitForFunction(()=>__played.length>=4);
   const g=await t.page.evaluate(()=>({gaps:__played.slice(1,4).map((p,i)=>Math.round((p.at-__played[i].at-__played[i].dur)*100)/100),dur:__played[0].dur}));await t.ctx.close();return g;};
  let g=await gaps({});assert.deepEqual(g.gaps,[0.15,0.25,0.25],'0.15 s between sentences, 0.25 s between lines: '+JSON.stringify(g));
  assert.ok(g.dur<0.9+0.15,'the silence around a piece is not played (0.8 s of voice, 1.45 s made): '+g.dur);
  g=await gaps({breaks:'long'});assert.deepEqual(g.gaps,[0.4,0.6,0.6],'the setting: '+JSON.stringify(g));
  console.log('PASS pauses: 0.15 s between sentences and 0.25 s between lines, in place of the silence inside each piece; the setting changes them');

  /* (5) The phone stops the sound (a call, Siri), the app in front. */
  t=await open();await t.to(/First sentence/);await t.start();await t.stage('ask',true);await t.playing();await t.page.waitForTimeout(200);
  await t.page.evaluate(()=>__contexts.forEach(c=>c.state!=='closed'&&c.suspend()));await t.stage('answer');assert.equal((await t.said()).length,1,'the sound let go on: the question ends as if nothing had happened');
  /* The old context never comes back; a new one starts. */
  await t.hear('final answer');await t.stage('tell',true);await t.playing();
  /* Which piece is playing when the sound stops, by the sound's own clock. */
  const playingNow=()=>t.page.evaluate(()=>{const s=__said.at(-1),mine=__played.slice(s.n).filter(p=>p.ctx===__played[s.n].ctx),now=mine[0].ctx.currentTime;return s.from+Math.max(0,mine.findIndex(p=>p.at+p.dur>now));});
  await t.page.waitForFunction(()=>{const s=__said.at(-1),p=__played.slice(s.n);return p.length>=2&&p[1].at<p[1].ctx.currentTime;});
  let k=await playingNow();n=(await t.said()).length;
  await t.page.evaluate(()=>__shutOld());await t.page.waitForFunction(n=>__said.length===n+1,n,{timeout:8000});
  let again=await t.page.evaluate(()=>__said.at(-1));
  assert.ok(/Second sentence there/.test(again.text)&&again.from===k&&k>=1,'said again in a new sound context, from the sentence it was saying ('+k+'): '+JSON.stringify({from:again.from,k}));
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview.state.asleep),false,'no tap needed');
  assert.ok(await t.page.evaluate(()=>__contexts.at(-1).state==='running'&&__contexts.filter(c=>c.state!=='closed').length===1),'one sound context, the new one, running');
  await t.stage('rate');
  console.log('PASS the sound stopped by the phone: it goes on when it can; when the old sound context never comes back, the sentence it was saying is said again in a new one, with no tap');
  /* Nothing starts without a tap. */
  await t.hear('easy');await t.stage('ask',true);await t.page.evaluate(()=>PersonalOSAnki.ui.reveal());await t.stage('tell',true);await t.playing();
  await t.page.evaluate(()=>{window.__shut=true;__contexts.forEach(c=>c.state!=='closed'&&c.suspend());});
  await t.page.waitForFunction(()=>PersonalOSVoiceReview.state.asleep,null,{timeout:15000});
  assert.match(await t.tab.locator('.vr-status').textContent(),/^Sound paused\. Tap anywhere to go on\.$/,'it says so instead of waiting for good');
  assert.ok(await t.page.evaluate(()=>{const s=document.querySelector('.vr-status');return s.scrollWidth<=s.clientWidth;}),'the whole message fits the phone');
  const cut5=await t.page.evaluate(()=>__said.at(-1).from);
  await t.page.evaluate(()=>{window.__shut=false;});n=(await t.said()).length;const d5=await t.done(),box=await t.tab.locator('.ak-face').boundingBox();await t.page.touchscreen.tap(box.x+30,box.y+30);
  await t.page.waitForFunction(n=>__said.length>n&&PersonalOSVoiceReview.state.stage==='tell'&&PersonalOSVoiceReview.state.speaking,n);
  assert.equal(await t.done(),d5,'the tap only opens the sound');again=await t.page.evaluate(()=>__said.at(-1));
  assert.ok(again.from>=cut5,'and the answer goes on from the sentence it was saying: '+JSON.stringify(again));
  assert.ok(await t.page.evaluate(()=>__contexts.at(-1).state==='running'),'in a new sound context, made in the tap');
  await t.stage('rate');
  console.log('PASS when nothing starts without a tap, the strip asks for one, and the tap makes a new sound context and goes on from the sentence it was saying');

  /* (6) The app left, then opened again. */
  const away=hidden=>t.page.evaluate(h=>{Object.defineProperty(document,'visibilityState',{value:h?'hidden':'visible',configurable:true});Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'));},hidden);
  /* While the question is read: the phone holds the clock while away (longer than the old 2.5 s), and gives it back. */
  assert.deepEqual(t.errors,[]);await t.ctx.close();t=await open();await t.to(/First sentence/);await t.start();await t.stage('ask',true);await t.playing();await t.page.waitForTimeout(300);
  n=(await t.said()).length;const left=await t.page.evaluate(()=>__played.length);
  await away(true);await t.page.evaluate(()=>__contexts.forEach(c=>c.state!=='closed'&&c.suspend()));await t.page.waitForTimeout(3200);
  assert.equal((await t.said()).length,n,'nothing said again while away');assert.ok(await t.page.evaluate(()=>PersonalOSVoiceReview.state.speaking&&!__played.some(p=>p.stopped)),'nothing stopped while away');
  await away(false);await t.page.evaluate(()=>__contexts.forEach(c=>c.state!=='closed'&&c.resume()));await t.stage('answer');
  assert.equal((await t.said()).length,n,'back: the question went on where it was, not read again');
  assert.ok(await t.page.evaluate(l=>!__played.slice(l-1).some(p=>p.stopped),left),'its sound was never stopped');
  console.log('PASS the app left while reading: nothing stopped and nothing counted while away; back, the reading goes on from where it was');
  /* While the answer is read, and the phone keeps the old sound context: from the sentence it was saying, in a new one. */
  await t.hear('done');await t.stage('tell',true);await t.page.waitForFunction(()=>{const s=__said.at(-1),p=__played.slice(s.n);return p.length>=2&&p[1].at<p[1].ctx.currentTime;});
  k=await playingNow();n=(await t.said()).length;
  await away(true);await t.page.evaluate(()=>{__shutOld();});await t.page.waitForTimeout(1500);assert.equal((await t.said()).length,n,'nothing while away');
  const back=Date.now();await away(false);await t.page.waitForFunction(n=>__said.length===n+1,n,{timeout:8000});const ms6=Date.now()-back;
  again=await t.page.evaluate(()=>__said.at(-1));assert.ok(/Second sentence there/.test(again.text)&&again.from===k,'back: from the sentence it was saying: '+JSON.stringify({from:again.from,k}));
  assert.ok(ms6<2500,'within a moment of coming back: '+ms6+' ms');await t.stage('rate');
  /* While listening: nothing read again. */
  n=(await t.said()).length;await away(true);await t.page.evaluate(()=>__contexts.forEach(c=>c.state!=='closed'&&c.suspend()));await t.page.waitForTimeout(800);await away(false);await t.page.waitForTimeout(1500);
  assert.equal((await t.said()).length,n,'back while listening: nothing read again');assert.equal((await t.st()).stage,'rate','still waiting for the rating');
  await t.hear('good');await t.stage('ask',true);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log(`PASS the app left while the answer was read and the phone kept the old sound context: back, from the sentence it was saying, ${ms6} ms later; left while listening: nothing read again`);
  t=await open(phone,{mic:true});await t.start();await t.stage('answer');
  await t.page.evaluate(()=>{window.__first=PersonalOSVoiceReview._test.Mic.stream;__first.getTracks().forEach(x=>x.stop());});
  await away(true);await away(false);await t.page.waitForFunction(()=>{const s=PersonalOSVoiceReview._test.Mic.stream;return s&&s!==__first&&s.getAudioTracks()[0].readyState==='live';},null,{timeout:10000});
  await t.stage('answer');assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS a microphone that ended while away is opened again');

  /* (7) No microphone. */
  t=await open(phone,{mic:true});await t.page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError');};});
  await t.start();await t.stage('answer');assert.match(await t.tab.locator('.vr-problem').textContent(),/The microphone is not allowed for this page\. Tap to answer and rate\./);
  await t.tab.getByRole('button',{name:'Show answer'}).tap();await t.stage('rate');const d7=await t.done();await t.tab.locator('.ak-four button').nth(2).tap();await t.stage('ask',true);assert.equal(await t.done(),d7+1);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS without the microphone the cards are read and the thumb answers and rates');

  /* (8) A picture. And R on a computer. */
  t=await open({viewport:{width:1280,height:900}},{deck:'#separator:tab\n#notetype:Cloze\n#deck:Law\n{{c1::donkey}}<br><img src="donkey.jpg">'});
  await t.start();await t.stage('answer');assert.equal((await t.said()).at(-1),'Image card. Look at the screen.','a picture has no words: look');
  await t.tab.locator('.ak-review').press('r');await t.page.waitForFunction(()=>__said.length===2);await t.stage('answer');
  await t.hear('final answer');await t.stage('rate');assert.equal((await t.said()).at(-1),'donkey','its answer is read');
  await t.tab.locator('.ak-review').press('r');await t.page.waitForFunction(()=>__said.length===4);assert.equal((await t.said()).at(-1),'donkey');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: a card that is only a picture says to look, then its answer is read; R reads again');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-thumb:',e.message);process.exit(1);});
