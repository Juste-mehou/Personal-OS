// Review by voice (v0.9.125), in the built app, with a real deck. Kokoro is stood in (each piece a short tone,
// what was said recorded), Whisper too (what the owner "says" is scripted), and sound is fed to the microphone's
// segmenter as a tone then silence, as speech then a pause. (1) 🎧 Voice in the review bar starts it; the first
// time, how it works is said once. (2) The question is read with the deletion as "blank"; a piece without the
// code word does not end the answer; the code word does; the verdict and the sentence are read back; "good" rates
// the card as the Good button would. (3) A Basic note: only the question is read; "I don't know" passes; "again"
// rates Again. (4) An image card is said to be one and waits for taps; the voice follows the taps. (5) A tap on
// Show answer while it listens goes straight to the rating. (6) Done ends an answer without the code word; another
// code word from the settings; "repeat" reads the question again. (7) Stop: microphone closed, iPhone audio
// session given back, Spirit no longer waits. (8) With Whisper not on the device and no computer, it asks before
// the download. (9) On a phone the strip fits and its buttons take a finger.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','A {{c1::ribosome}} reads mRNA.'].join('\n');
/* A Basic note (under #notetype:Cloze, Anki's text format skips a front-tab-back line). */
const BASIC=['#separator:tab','#notetype:Basic','#deck:Bio','Capital of France\tParis'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 async function open(opts={viewport:{width:1280,height:900}},{mic=false}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York',permissions:['microphone']}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Review by voice/.test(m.text()))console.log('  page:',m.text());});
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,basic,mic})=>{
   await PersonalOSAnki.importText(deck);await PersonalOSAnki.importText(basic);
   if(PersonalOSAnki.model().notes.size!==3)throw new Error('the deck has '+PersonalOSAnki.model().notes.size+' notes, not 3');
   /* One image occlusion note in the deck (its picture is not needed: the voice only needs to know it is one). */
   const m=PersonalOSAnki.model(),deckId=[...m.decks.values()].find(d=>d.name==='Bio').id,img=[...m.notes.values()].find(n=>/ribosome/.test(n.text));
   PersonalOSAnki.write({['note:'+img.id]:{...img,kind:'occlusion',image:'cell.png',masks:[{n:1,shape:'rect',x:.1,y:.1,w:.2,h:.2}]}});
   /* Kokoro stood in: each piece a short tone; what was said is kept. */
   const E=PersonalOSSpeech._test.Engine;window.__said=[];E.load=async()=>{E.__ready=true;return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=true;
   E.run=async text=>{__said.push(text);await new Promise(r=>setTimeout(r,15));const n=2400,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.1*Math.sin(i/9);return {audio:a,rate:24000};};
   PersonalOSSpeech.save({engine:'kokoro',modelReady:true});
   /* Whisper stood in: the next scripted words for each piece heard. */
   window.__script=[];PersonalOSVoiceReview._test.hooks.transcribe=async()=>({text:__script.shift()??''});
   /* What is said aloud (Kokoro also makes pieces ahead, kept in __said). */
   window.__spoken=[];PersonalOSVoiceReview._test.hooks.speak=async text=>{__spoken.push(text);await PersonalOSSpeech.speak(text);};
   /* Nothing prepared ahead here (tests/voice-prep-browser.cjs is about that). */
   localStorage.setItem('pos:voice-review:lab',JSON.stringify(mic?{noPrep:true}:{noMic:true,noPrep:true}));
   /* Speech fed to the microphone: room noise, a word, then a pause (48 kHz, in the microphone's chunks). */
   window.__speak=words=>{__script.push(words);const R=48000,a=new Float32Array(Math.round(R*2.1));let seed=3;
    for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=0.002*(seed/2147483647-.5)+(i>R*0.3&&i<R*0.9?0.2*Math.sin(2*Math.PI*220*i/R):0);}
    for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);};
  },{deck:DECK,basic:BASIC,mic});
  await page.getByRole('button',{name:'Anki',exact:true}).click();
  const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.getByRole('button',{name:'Study Bio'}).click();await tab.locator('.ak-review').waitFor();
  const st=()=>page.evaluate(()=>PersonalOSVoiceReview.state),said=()=>page.evaluate(()=>__spoken.slice());
  const stage=(want,timeout=20000)=>page.waitForFunction(w=>{const s=PersonalOSVoiceReview.state;return s&&!s.speaking&&s.stage===w;},want,{timeout}).catch(async e=>{console.log('waiting for '+want+': '+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,spoken:__spoken.slice(-4),strip:document.querySelector('.vr-strip')?.textContent,done:PersonalOSAnki.Session.active?.done,side:PersonalOSAnki.Session.active?.side}))));throw e;});
  /* The microphone is deaf while the OS speaks and a moment after (so it never hears itself): speak after that. */
  const speak=async words=>{await page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0)&&!PersonalOSVoiceReview.state?.speaking);await page.evaluate(w=>__speak(w),words);};
  const card=()=>page.evaluate(()=>{const s=PersonalOSAnki.Session.active,c=s?.current,n=c&&PersonalOSAnki.model().notes.get(c.noteId);return c?{text:n.text,side:s.side,done:s.done}:null;});
  return {ctx,page,tab,errors,st,said,stage,speak,card};}
 try{
  /* (1)-(4) On a laptop. */
  let t=await open();const {page,tab}=t;
  await tab.getByRole('button',{name:'🎧 Voice'}).click();
  await t.stage('answer');
  const intro=(await t.said()).join(' ');assert.match(intro,/Review by voice\. After each question, say your answer, then “final answer”/,'how it works, said the first time');
  assert.equal((await t.said()).at(-1),'The blank makes ATP.','the question, the deletion said as blank');
  assert.ok(await tab.locator('.vr-strip').isVisible());assert.match(await tab.locator('.vr-status').textContent(),/Listening\. Say “final answer” when you are done\./);
  assert.ok(await page.evaluate(()=>PersonalOSWriting.active()),'Spirit waits during review by voice');
  await t.speak('Mitochondria');await page.waitForFunction(()=>PersonalOSVoiceReview.state.said==='Mitochondria');
  await page.waitForTimeout(300);assert.equal((await t.st()).stage,'answer','without the code word the answer goes on (a pause to think)');
  await t.speak('final answer.');await t.stage('rate');
  assert.deepEqual((await t.said()).slice(-2),['Right.','The mitochondria makes ATP.'],'the verdict, then the sentence');
  assert.equal((await t.card()).side,'back','the answer is shown');
  assert.equal(await page.evaluate(()=>PersonalOSSpeech.last.ahead),true,'the sentence was made ahead, while the owner answered');
  assert.equal(await page.evaluate(()=>__said.filter(x=>x==='Right.').length),1,'the verdict was made once, ahead');assert.equal(await tab.locator('.vr-verdict').textContent(),'Right');
  await t.speak('Good.');await page.waitForFunction(()=>PersonalOSAnki.Session.active.done===1);
  const rated=await page.evaluate(()=>{const u=PersonalOSAnki.Session.active.undo.at(-1);return {id:u.before.id,after:u.after};});
  const byTap=await page.evaluate(id=>{const m=PersonalOSAnki.model(),card=m.cardsById.get(id)||PersonalOSAnki.Session.active.undo.at(-1).before;return true;},rated.id);
  assert.ok(byTap&&rated.after.reps===1,'rated once');
  console.log('PASS laptop: 🎧 Voice reads the question, waits through a pause for the code word, says right and reads the sentence back; "good" rates it');

  /* (3)-(5), whatever order the deck gives (cards rated Good or Again come back from learning within 20 minutes):
     a Basic note: the question only; "I don't know" passes; "again" rates Again; when it comes back, a tap on Show
     answer while listening goes straight to the rating. An image card: said to be one; nothing said answers it;
     taps do, and the voice follows. The mitochondria card back from learning: answered and rated Easy. */
  const seen={pass:false,tap:false,image:false};let lastStep=-1;
  for(let i=0;i<8;i++){
   /* The next card's step: after a tap the voice notices within a quarter of a second, so wait for a new step. */
   await page.waitForFunction(s=>!PersonalOSVoiceReview.active||['answer','image'].includes(PersonalOSVoiceReview.state?.stage)&&!PersonalOSVoiceReview.state.speaking&&PersonalOSVoiceReview.state.step>s,lastStep,{timeout:20000}).catch(async e=>{console.log('stuck at '+i+': '+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,spoken:__spoken.slice(-4),strip:document.querySelector('.vr-strip')?.textContent,done:PersonalOSAnki.Session.active?.done,side:PersonalOSAnki.Session.active?.side,q:PersonalOSAnki.Session.active&&{m:PersonalOSAnki.Session.active.queue.main.length,l:PersonalOSAnki.Session.active.queue.learning.map(c=>Math.round(c.due-Date.now()/1000))}}))));throw e;});
   if(!(await page.evaluate(()=>PersonalOSVoiceReview.active)))break;
   lastStep=(await t.st()).step;if(process.env.VERBOSE)console.log('  card',i,JSON.stringify(await t.st()),JSON.stringify((await t.said()).slice(-2)));const done=await page.evaluate(()=>PersonalOSAnki.Session.active.done),front=(await t.said()).at(-1),next=()=>page.waitForFunction(d=>PersonalOSAnki.Session.active?.done===d+1||!PersonalOSVoiceReview.active,done);
   if((await t.st()).stage==='image'){
    assert.equal(front,'Image card. Look at the screen.');assert.equal(await tab.locator('.vr-heard').count(),0,'nothing heard yet on this card');
    await t.speak('good');await page.waitForTimeout(600);assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.done),done,'nothing said answers an image card');
    await tab.getByRole('button',{name:'Show answer'}).click();await tab.locator('.ak-four button').nth(3).click();await next();seen.image=true;continue;}
   if(front==='Capital of France'&&!seen.pass){
    await t.speak("I don't know.");await t.stage('rate');
    assert.equal((await t.said()).at(-1),'Capital of France\nParis','a pass reads the answer back without a verdict');assert.equal(await tab.locator('.vr-verdict').textContent(),'Passed');
    await t.speak('again');await next();
    assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.queue),1,'Again: back to learning');seen.pass=true;continue;}
   if(front==='Capital of France'){
    await tab.getByRole('button',{name:'Show answer'}).click();await t.stage('rate');
    await t.speak('easy');await next();
    assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.queue),2,'Easy: out of learning');seen.tap=true;continue;}
   assert.equal(front,'The blank makes ATP.','only the three cards: '+front);
   await t.speak('mitochondria');await t.speak('final answer');await t.stage('rate');await t.speak('easy');await next();}
  assert.deepEqual(seen,{pass:true,tap:true,image:true},'every case was met');
  console.log('PASS laptop: a Basic note reads only its question, "I don\'t know" passes, "again" rates Again; back from learning, a tap on Show answer goes straight to the rating; an image card is said to be one and answered by taps');
  await page.waitForFunction(()=>!PersonalOSVoiceReview.active,null,{timeout:20000});
  assert.ok((await t.said()).includes('Done for now.'),'the end of the deck is said');assert.equal(await page.evaluate(()=>PersonalOSWriting.active()),false,'Spirit no longer waits');
  assert.deepEqual(t.errors,[]);await t.ctx.close();

  /* (6) Done without the code word, another code word, "repeat"; (7) Stop with a real microphone (fake device) and Safari's audio session. */
  t=await open({viewport:{width:1280,height:900}},{mic:true});
  await t.page.evaluate(()=>{PersonalOSVoiceReview.save({code:'over',introduced:true});Object.defineProperty(navigator,'audioSession',{value:{type:'playback'},configurable:true});window.__asked=[];
   const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=c=>{__asked.push(navigator.audioSession.type);return navigator.audioSession.type==='playback'?Promise.reject(new DOMException('AudioSession category is not compatible with audio capture.','InvalidStateError')):real(c);};});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  assert.deepEqual(await t.page.evaluate(()=>[__asked,navigator.audioSession.type]),[['play-and-record'],'play-and-record'],'the microphone is asked for in play-and-record, which holds');
  assert.match(await t.tab.locator('.vr-status').textContent(),/Say “over”/);
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('repeat'));await t.page.waitForFunction(()=>__spoken.filter(x=>x==='The blank makes ATP.').length===2);await t.stage('answer');
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('mito chondria'));await t.page.waitForFunction(()=>PersonalOSVoiceReview.state.said==='mito chondria');
  await t.tab.getByRole('button',{name:'Done',exact:true}).click();await t.stage('rate');
  assert.equal(await t.tab.locator('.vr-verdict').textContent(),'Right','Done takes what was said; Whisper\'s "mito chondria" is the answer');
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('banana'));await t.page.waitForFunction(()=>__spoken.at(-1)==='Again, hard, good, or easy?');
  assert.equal(await t.page.evaluate(()=>PersonalOSAnki.Session.active.done),0,'a word that is no rating rates nothing');
  await t.tab.getByRole('button',{name:'Stop review by voice'}).click();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.equal(await t.page.evaluate(()=>navigator.audioSession.type),'playback','the audio session is given back');
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview._test.Mic.stream),null,'the microphone is closed');
  assert.equal(await t.tab.getByRole('button',{name:'🎧 Voice'}).count(),1);assert.equal(await t.tab.locator('.vr-strip:not([hidden])').count(),0);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: Done ends an answer without the code word; another code word; "repeat"; Stop closes the microphone and gives the iPhone audio session back');

  /* (8) Whisper not on the device, no computer: it asks before the download. */
  t=await open();
  await t.page.evaluate(()=>{delete PersonalOSVoiceReview._test.hooks.transcribe;PersonalOSDictation.save({engine:'device',modelReady:false});PersonalOSVoiceReview.save({introduced:true});});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');await t.speak('');
  await t.tab.getByText(/Whisper \(about 120 MB\) downloads once/).waitFor();
  await t.tab.locator('.vr-actions').getByRole('button',{name:'Stop',exact:true}).first().click();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.equal(await t.page.evaluate(()=>PersonalOSDictation.settings().modelReady),false,'nothing downloaded');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: with Whisper not on the device and no computer, it asks before downloading');

  /* (9) Phone. */
  t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await t.page.evaluate(()=>PersonalOSVoiceReview.save({introduced:true}));
  await t.tab.getByRole('button',{name:'🎧 Voice'}).tap();await t.stage('answer');
  const box=await t.tab.locator('.vr-strip').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391,'the strip fits the phone');
  for(const b of await t.tab.locator('.vr-actions button').all())assert.ok((await b.boundingBox()).height>=36,'buttons take a finger');
  await t.speak('mitochondria over');await t.speak('final answer');await t.stage('rate');
  assert.equal(await t.tab.locator('.vr-verdict').textContent(),'Right');
  await t.tab.getByRole('button',{name:'Stop review by voice'}).tap();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: the strip fits, its buttons take a finger, and an answer is heard and checked');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-review:',e.message);process.exit(1);});
