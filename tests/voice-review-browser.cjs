// Review by voice (v0.9.125; simpler since v0.9.140), in the built app, with a real deck. Kokoro is stood in (each
// piece a short tone, what was said recorded), Whisper too (what the owner "says" is scripted), and sound is fed to
// the microphone's segmenter as a tone then silence, as speech then a pause. Nothing checks the answer: the owner
// thinks, then says the code word or taps the screen, the answer is read, and the owner rates.
// (1) 🎧 Voice in the review bar starts it; the first time, how it works is said once. The question is read with
// the deletion as "blank"; thinking aloud does not end the answer; the code word does; the sentence is read back
// with no verdict; "good" rates the card as the Good button would. (2) A Basic note: a tap on the card ends the
// answer and rates nothing; "again" rates Again; back from learning, a tap on Show answer reads the answer too.
// Space on the mitochondria card reads its answer. An image card is said to be one, then goes as the others: "done", the rating. (3) Thinking
// aloud through five pauses while Whisper is slow: Whisper looks twice, the second time at the last 3.5 s only;
// another code word. (4) Only the code word and "read again" count while answering; a word that is no
// rating is asked about; Stop: microphone closed, iPhone audio session given back. (5) With Whisper not on the
// device and no computer, it asks before the download, and a tap still ends the answer. (6) On a phone the strip
// fits, its buttons take a finger, a finger's scroll is no tap, and a tap on Show answer does not press the
// rating button that takes its place. (7, v0.9.155) "done" is the code word, and an old "final answer" becomes it; done
// and a rating are acted on 200 ms into the pause (an early look), Whisper writing each piece once; a rating not
// caught is said at once, each time; a rating not heard for a while is asked for once.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','A {{c1::ribosome}} reads mRNA.'].join('\n');
/* A Basic note (under #notetype:Cloze, Anki's text format skips a front-tab-back line). */
const BASIC=['#separator:tab','#notetype:Basic','#deck:Bio','Capital of France\tParis'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 async function open(opts={viewport:{width:1280,height:900}},{mic=false,init=null,lab={}}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York',permissions:['microphone']}),page=await ctx.newPage(),errors=[];if(init)await ctx.addInitScript(init);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Review by voice/.test(m.text()))console.log('  page:',m.text());});
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,basic,mic,lab})=>{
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
   window.__spoken=[];PersonalOSVoiceReview._test.hooks.speak=(text,opts)=>{__spoken.push(text);return PersonalOSSpeech.speak(text,opts);};
   /* Nothing prepared ahead here (tests/voice-prep-browser.cjs is about that). */
   localStorage.setItem('pos:voice-review:lab',JSON.stringify({...(mic?{noPrep:true}:{noMic:true,noPrep:true}),remindMs:60000,...lab}));
   /* Speech fed to the microphone: room noise, a word, then a pause (48 kHz, in the microphone's chunks). */
   window.__speak=words=>{__script.push(words);const R=48000,a=new Float32Array(Math.round(R*2.1));let seed=3;
    for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=0.002*(seed/2147483647-.5)+(i>R*0.3&&i<R*0.9?0.2*Math.sin(2*Math.PI*220*i/R):0);}
    for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);};
  },{deck:DECK,basic:BASIC,mic,lab});
  await page.getByRole('button',{name:'Anki',exact:true}).click();
  const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.getByRole('button',{name:'Study Bio'}).click();await tab.locator('.ak-review').waitFor();
  const st=()=>page.evaluate(()=>PersonalOSVoiceReview.state),said=()=>page.evaluate(()=>__spoken.slice());
  const stage=(want,timeout=20000)=>page.waitForFunction(w=>{const s=PersonalOSVoiceReview.state;return s&&!s.speaking&&s.stage===w;},want,{timeout}).catch(async e=>{console.log('waiting for '+want+': '+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,spoken:__spoken.slice(-4),strip:document.querySelector('.vr-strip')?.textContent,done:PersonalOSAnki.Session.active?.done,side:PersonalOSAnki.Session.active?.side}))));throw e;});
  /* The microphone is deaf while the OS speaks and a moment after (so it never hears itself): speak after that. */
  const speak=async words=>{await page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0)&&!PersonalOSVoiceReview.state?.speaking);await page.evaluate(w=>__speak(w),words);};
  const card=()=>page.evaluate(()=>{const s=PersonalOSAnki.Session.active,c=s?.current,n=c&&PersonalOSAnki.model().notes.get(c.noteId);return c?{text:n.text,side:s.side,done:s.done}:null;});
  return {ctx,page,tab,errors,st,said,stage,speak,card};}
 try{
  /* (1) On a laptop. */
  let t=await open();const {page,tab}=t;
  await tab.getByRole('button',{name:'🎧 Voice'}).click();
  await t.stage('answer');
  const intro=(await t.said()).join(' ');assert.match(intro,/Review by voice\. After each question, say “done”, or tap the screen, and I will read the answer\./,'how it works, said the first time');
  assert.equal((await t.said()).at(-1),'The blank makes ATP.','the question, the deletion said as blank');
  assert.ok(await tab.locator('.vr-strip').isVisible());assert.match(await tab.locator('.vr-status').textContent(),/^Say “done” or tap$/);
  assert.deepEqual(await tab.locator('.vr-actions button').allTextContents(),['↻ Read again','Stop'],'Read again and Stop: no Done, no Pass');
  assert.ok(await page.evaluate(()=>PersonalOSWriting.active()),'Spirit waits during review by voice');
  await t.speak('Mitochondria, I think');await page.waitForFunction(()=>PersonalOSVoiceReview.state.said==='Mitochondria, I think');
  await page.waitForTimeout(300);assert.equal((await t.st()).stage,'answer','without the code word the owner goes on thinking');
  await t.speak('Mitochondria. Done.');await t.stage('rate');
  assert.equal((await t.said()).at(-1),'The mitochondria makes ATP.','the sentence is read');
  assert.ok(!(await t.said()).some(x=>/^(Right|Close|Not quite)\./.test(x)),'no verdict');assert.equal(await tab.locator('.vr-verdict').count(),0);
  assert.equal((await t.card()).side,'back','the answer is shown');
  assert.equal(await page.evaluate(()=>PersonalOSSpeech.last.ahead),true,'the sentence was made ahead, while the owner thought');
  await t.speak('Good.');await page.waitForFunction(()=>PersonalOSAnki.Session.active.done===1);
  assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.reps),1,'rated once');
  console.log('PASS laptop: 🎧 Voice reads the question, waits through thinking aloud for "done", reads the sentence with no verdict; "good" rates it');

  /* (2) Whatever order the deck gives (cards rated Good or Again come back from learning within 20 minutes). */
  const seen={card:false,show:false,space:false,image:false};let lastStep=-1;
  const before=async()=>(await page.evaluate(()=>PersonalOSAnki.Session.active.done));
  for(let i=0;i<8;i++){
   await page.waitForFunction(s=>!PersonalOSVoiceReview.active||PersonalOSVoiceReview.state?.stage==='answer'&&!PersonalOSVoiceReview.state.speaking&&PersonalOSVoiceReview.state.step>s,lastStep,{timeout:20000}).catch(async e=>{console.log('stuck at '+i+': '+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,spoken:__spoken.slice(-4),strip:document.querySelector('.vr-strip')?.textContent,done:PersonalOSAnki.Session.active?.done,side:PersonalOSAnki.Session.active?.side}))));throw e;});
   if(!(await page.evaluate(()=>PersonalOSVoiceReview.active)))break;
   lastStep=(await t.st()).step;const done=await before(),front=(await t.said()).at(-1),next=()=>page.waitForFunction(d=>PersonalOSAnki.Session.active?.done===d+1||!PersonalOSVoiceReview.active,done);
   if(front==='Image card. Look at the screen.'){
    /* As any other card, hands free (v0.9.164): a rating before "done" is not one; "done" shows the answer, with
       nothing to read; the rating is said. */
    assert.match(await tab.locator('.vr-status').textContent(),/^Say “done” or tap$/);const words=(await t.said()).length;
    await t.speak('good');await page.waitForTimeout(600);assert.equal(await before(),done,'a rating before the answer rates nothing');assert.equal((await t.st()).stage,'answer');
    await t.speak('Done.');await t.stage('rate');await tab.locator('.ak-face-back').waitFor();assert.equal((await t.said()).length,words,'nothing is read: the picture is the answer');
    await t.speak('easy');await next();assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.queue),2,'Easy, said, rates it');seen.image=true;continue;}
   if(front==='Capital of France'&&!seen.card){
    /* A tap on the card itself, not on a button. */
    const box=await tab.locator('.ak-review').boundingBox();await page.mouse.click(box.x+12,box.y+12);await t.stage('rate');
    assert.equal((await t.said()).at(-1),'Capital of France\nParis','a tap ends the answer and the answer is read');
    assert.equal(await before(),done,'the tap rated nothing');
    await t.speak('again');await next();
    assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.queue),1,'Again: back to learning');seen.card=true;continue;}
   if(front==='Capital of France'){
    await tab.getByRole('button',{name:'Show answer'}).click();await t.stage('rate');
    assert.equal((await t.said()).at(-1),'Capital of France\nParis','Show answer while it listens reads the answer too');
    assert.equal(await before(),done,'and the click rated nothing');
    await t.speak('easy');await next();
    assert.equal(await page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.queue),2,'Easy: out of learning');seen.show=true;continue;}
   assert.equal(front,'The blank makes ATP.','only the three cards: '+front);
   await tab.locator('.ak-review').press('Space');await t.stage('rate');
   assert.equal((await t.said()).at(-1),'The mitochondria makes ATP.','Space turns the card and the answer is read');seen.space=true;
   await t.speak('easy');await next();}
  assert.deepEqual(seen,{card:true,show:true,space:true,image:true},'every case was met');
  console.log('PASS laptop: a tap on the card, Show answer or Space ends the answer, the answer is read and nothing is rated by it; "again" and "easy" rate; an image card is said to be one, turned by "done" and rated by voice');
  await page.waitForFunction(()=>!PersonalOSVoiceReview.active,null,{timeout:20000});
  assert.ok((await t.said()).includes('Done for now.'),'the end of the deck is said');assert.equal(await page.evaluate(()=>PersonalOSWriting.active()),false,'Spirit no longer waits');
  assert.deepEqual(t.errors,[]);await t.ctx.close();

  /* (3) Thinking aloud through five pauses while Whisper takes half a second a look; another code word. */
  t=await open();
  await t.page.evaluate(()=>{PersonalOSVoiceReview.save({code:'over',introduced:true});window.__looks=[];
   PersonalOSVoiceReview._test.hooks.transcribe=async a=>{__looks.push(a.length);await new Promise(r=>setTimeout(r,500));return {text:__looks.length===1?'hmm, let me see':'it is the mitochondria, over'};};});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  assert.match(await t.tab.locator('.vr-status').textContent(),/Say “over”/);
  await t.page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0));
  await t.page.evaluate(()=>{for(let k=0;k<5;k++){__script.length=0;__speak('');}});
  await t.stage('rate');
  const looks=await t.page.evaluate(()=>__looks.slice());
  assert.equal(looks.length,2,'Whisper looked twice, not five times: '+JSON.stringify(looks));
  assert.ok(looks[0]<16000*3.5&&looks[1]===56000,'the second look is the last 3.5 s of the four pieces joined: '+JSON.stringify(looks));
  assert.equal((await t.said()).at(-1),'The mitochondria makes ATP.');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: thinking aloud through five pauses, a slow Whisper looks twice, the second time at the last 3.5 s only; another code word');

  /* (4) Only the code word counts while answering; a word that is no rating; Stop with a real microphone (fake device) and Safari's audio session. */
  t=await open({viewport:{width:1280,height:900}},{mic:true});
  await t.page.evaluate(()=>{PersonalOSVoiceReview.save({introduced:true});Object.defineProperty(navigator,'audioSession',{value:{type:'playback'},configurable:true});window.__asked=[];
   const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=c=>{__asked.push(navigator.audioSession.type);return navigator.audioSession.type==='playback'?Promise.reject(new DOMException('AudioSession category is not compatible with audio capture.','InvalidStateError')):real(c);};});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  assert.deepEqual(await t.page.evaluate(()=>[__asked,navigator.audioSession.type]),[['play-and-record'],'play-and-record'],'the microphone is asked for in play-and-record, which holds');
  for(const w of ['again','pass',"I don't know",'stop']){await t.page.evaluate(w=>PersonalOSVoiceReview._test.piece(w),w);await t.page.waitForFunction(w=>PersonalOSVoiceReview.state.said===w,w);}
  await t.page.waitForTimeout(300);
  assert.equal((await t.st()).stage,'answer','nothing but the code word ends the answer');assert.equal(await t.page.evaluate(()=>__spoken.filter(x=>x==='The blank makes ATP.').length),1,'"again" does nothing while answering');
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('Final answer.'));await t.stage('rate');
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('banana'));await t.page.waitForFunction(()=>__spoken.at(-1)==='Didn’t catch that.');
  assert.equal(await t.page.evaluate(()=>PersonalOSAnki.Session.active.done),0,'a word that is no rating rates nothing');
  await t.tab.getByRole('button',{name:'Stop review by voice'}).click();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.equal(await t.page.evaluate(()=>navigator.audioSession.type),'playback','the audio session is given back');
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview._test.Mic.stream),null,'the microphone is closed');
  assert.equal(await t.tab.getByRole('button',{name:'🎧 Voice'}).count(),1);assert.equal(await t.tab.locator('.vr-strip:not([hidden])').count(),0);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: only the code word ends the answer; a word that is no rating is said not caught; Stop closes the microphone and gives the iPhone audio session back');

  /* (5) Whisper not on the device, no computer: it asks before the download, and a tap needs no Whisper. */
  t=await open();
  await t.page.evaluate(()=>{delete PersonalOSVoiceReview._test.hooks.transcribe;PersonalOSDictation.save({engine:'device',modelReady:false});PersonalOSVoiceReview.save({introduced:true});});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');await t.speak('');
  await t.tab.getByText(/Whisper \(about 120 MB\) downloads once/).waitFor();
  const card5=await t.tab.locator('.ak-review').boundingBox();await t.page.mouse.click(card5.x+12,card5.y+12);await t.stage('rate');
  assert.equal((await t.card()).side,'back','a tap ends the answer while Whisper is not there');
  await t.tab.locator('.vr-more').getByRole('button',{name:'Stop',exact:true}).click();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.equal(await t.page.evaluate(()=>PersonalOSDictation.settings().modelReady),false,'nothing downloaded');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: with Whisper not on the device and no computer, it asks before downloading, and a tap still ends the answer');

  /* (6) Phone. */
  t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await t.page.evaluate(()=>PersonalOSVoiceReview.save({introduced:true}));
  await t.tab.getByRole('button',{name:'🎧 Voice'}).tap();await t.stage('answer');
  const box=await t.tab.locator('.vr-strip').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=391,'the strip fits the phone');
  for(const b of await t.tab.locator('.vr-actions button').all())assert.ok((await b.boundingBox()).height>=40,'buttons take a finger');
  /* A finger that moves is a scroll, not a tap. */
  const area=await t.tab.locator('.ak-review').boundingBox(),cdp=await t.ctx.newCDPSession(t.page),x=area.x+area.width/2,y=area.y+40;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+i*15}]});await t.page.waitForTimeout(20);}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await t.page.waitForTimeout(300);
  assert.equal((await t.st()).stage,'answer','a finger that moved does not end the answer');
  /* A tap on Show answer: the answer is read, and the rating button now under the finger is not pressed. */
  const show=await t.tab.getByRole('button',{name:'Show answer'}).boundingBox();await t.page.touchscreen.tap(show.x+show.width/2,show.y+show.height/2);
  await t.stage('rate');assert.equal((await t.said()).at(-1),'The mitochondria makes ATP.');
  assert.equal(await t.page.evaluate(()=>PersonalOSAnki.Session.active.done),0,'the tap pressed no rating');
  await t.speak('good');await t.page.waitForFunction(()=>PersonalOSAnki.Session.active.done===1);
  await t.tab.getByRole('button',{name:'Stop review by voice'}).tap();await t.page.waitForFunction(()=>!PersonalOSVoiceReview.active);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: the strip fits, its buttons take a finger, a scroll is no tap, and a tap on Show answer reads the answer without pressing a rating');

  /* (7) "done", the early look, and what is not caught. An old default "final answer" becomes "done", once. */
  t=await open({viewport:{width:1280,height:900}},{init:()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('pos:voice-review:v1',JSON.stringify({code:'final answer',introduced:true}));}},lab:{remindMs:1500}});
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview.settings().code),'done','"final answer", the old default, is now "done"');
  await t.page.evaluate(()=>{window.__looks=0;PersonalOSVoiceReview._test.hooks.transcribe=async()=>{__looks++;await new Promise(r=>setTimeout(r,120));return {text:__script[0]??''};};
   /* A word, then only `quiet` seconds of the pause (48 kHz, the microphone's chunks). */
   window.__word=(words,quiet)=>{__script.length=0;__script.push(words);const R=48000,a=new Float32Array(Math.round(R*(0.3+0.5+quiet)));let seed=5;
    for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=0.002*(seed/2147483647-.5)+(i>R*0.3&&i<R*0.8?0.2*Math.sin(2*Math.PI*220*i/R):0);}
    for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);};
   window.__quiet=sec=>{const R=48000,a=new Float32Array(Math.round(R*sec));let seed=9;for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=0.002*(seed/2147483647-.5);}for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);};});
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  assert.match(await t.tab.locator('.vr-status').textContent(),/^Say “done” or tap$/);
  const quietOk=()=>t.page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0)&&!PersonalOSVoiceReview.state?.speaking);
  /* Past the image card, by the thumb, whatever order the deck gives. */
  const toText=async()=>{await t.stage('answer');
   if((await t.said()).at(-1)==='Image card. Look at the screen.'){await t.tab.getByRole('button',{name:'Show answer'}).click();await t.tab.locator('.ak-four button').nth(3).click();await t.stage('answer');}};
  /* Thinking aloud with "done" in it: not the last thing said, so it goes on. */
  await quietOk();await t.page.evaluate(()=>{__word('It is done in the mitochondria',0.9);});await t.page.waitForFunction(()=>PersonalOSVoiceReview.state.said==='It is done in the mitochondria');
  await t.page.waitForTimeout(300);assert.equal((await t.st()).stage,'answer','"done" said while thinking does not end the answer');
  /* "Done" then only 0.3 s of the pause (less than the 0.6 s that ends a piece): acted on already. */
  await t.page.evaluate(()=>{__looks=0;__word('Done.',0.3);});await t.stage('rate');
  assert.equal(await t.page.evaluate(()=>__looks),1,'written once, 200 ms into the pause');
  await t.page.evaluate(()=>__quiet(0.8));await t.page.waitForTimeout(400);assert.equal(await t.page.evaluate(()=>__looks),1,'the piece that then ends is not written again');
  /* A rating, then 0.3 s of the pause. */
  const d7=await t.page.evaluate(()=>PersonalOSAnki.Session.active.done);await quietOk();
  await t.page.evaluate(()=>{__looks=0;__word('Hard.',0.3);});await t.page.waitForFunction(d=>PersonalOSAnki.Session.active.done===d+1,d7);
  assert.equal(await t.page.evaluate(()=>PersonalOSAnki.Session.active.undo.at(-1).after.history.at(-1)[1]),2,'rated Hard before the pause was over');
  /* Next card: to its rating, then a word that is no rating. The early look does not act on it; when the pause ends
     it is said not caught, written once; and again the next time. */
  await toText();await quietOk();await t.page.evaluate(()=>{__word('done',0.9);});await t.stage('rate');
  const n7=(await t.said()).length;await quietOk();
  await t.page.evaluate(()=>{__looks=0;__word('banana',0.3);});await t.page.waitForTimeout(500);
  assert.equal((await t.said()).length,n7,'nothing said while the pause may still go on');
  await t.page.evaluate(()=>__quiet(0.6));await t.page.waitForFunction(n=>__spoken.length===n+1&&__spoken.at(-1)==='Didn’t catch that.',n7);
  assert.equal(await t.page.evaluate(()=>__looks),1,'written once');
  await quietOk();await t.page.waitForTimeout(2600);await t.page.evaluate(()=>{__word('banana split',0.9);});
  await t.page.waitForFunction(n=>__spoken.length===n+2&&__spoken.at(-1)==='Didn’t catch that.',n7);
  /* Nothing heard for a while: the choices, once. */
  const n7b=(await t.said()).length;await t.page.waitForTimeout(400);
  await t.stage('rate');await t.page.evaluate(()=>{__word('easy',0.9);});await toText();await quietOk();await t.page.evaluate(()=>{__word('done',0.9);});await t.stage('rate');
  const n7c=(await t.said()).length;await t.page.waitForFunction(n=>__spoken.length===n+1&&__spoken.at(-1)==='Again, hard, good, or easy?',n7c,{timeout:6000});
  await t.page.waitForTimeout(2500);assert.equal((await t.said()).length,n7c+1,'asked once');assert.ok(n7b>0);
  await t.page.evaluate(()=>PersonalOSVoiceReview.stop());
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS "done": an old "final answer" becomes it; said while thinking it goes on; "done" and "hard" are acted on 200 ms into the pause, each written once; a word that is no rating is said not caught, each time; silence is asked about once');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-review:',e.message);process.exit(1);});
