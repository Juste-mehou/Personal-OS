// Listening better (v0.9.156), in the built app: a rating said over the answer is taken at once and the reading stops;
// what is not surely a word is dropped then; something close to a word is asked back ("Good?") and answered yes, no,
// by another word, or not at all; a breath is never written; with this device's Whisper the sound is scored against
// the step's words (a stand-in here; the scores of real ones: docs/Personal_OS_Architecture.md §11.57). Kokoro and
// Whisper are stood in and sound is fed to the microphone, as in tests/voice-review-browser.cjs.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','A {{c1::ribosome}} reads mRNA.','{{c1::Water}} is H2O.','{{c1::Salt}} is NaCl.','{{c1::Iron}} is Fe.','{{c1::Gold}} is Au.','{{c1::Lead}} is Pb.','{{c1::Tin}} is Sn.'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 async function open(opts={viewport:{width:1280,height:900}},{mic=false,init=null,lab={}}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York',permissions:['microphone']}),page=await ctx.newPage(),errors=[];if(init)await ctx.addInitScript(init);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Review by voice/.test(m.text()))console.log('  page:',m.text());});
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,mic,lab})=>{
   await PersonalOSAnki.importText(deck);
   window.__rated=[];const S=PersonalOSAnki.Session,answer=S.answer;S.answer=function(n){__rated.push(n);return answer.call(this,n);};
   /* Kokoro stood in: each piece a short tone; what was said is kept. */
   const E=PersonalOSSpeech._test.Engine;window.__said=[];E.load=async()=>{E.__ready=true;return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=true;
   E.run=async text=>{__said.push(text);await new Promise(r=>setTimeout(r,15));const n=Math.round(24000*(window.__long&&/ is |makes|reads/.test(text)&&!/blank/.test(text)?6:.1)),a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.1*Math.sin(i/9);return {audio:a,rate:24000};};
   PersonalOSSpeech.save({engine:'kokoro',modelReady:true});
   /* Whisper stood in: the next scripted words for each piece heard. */
   window.__script=[];window.__looks=0;PersonalOSVoiceReview._test.hooks.transcribe=async()=>{__looks++;return {text:__script.shift()??''};};
   /* What is said aloud (Kokoro also makes pieces ahead, kept in __said). */
   window.__spoken=[];PersonalOSVoiceReview._test.hooks.speak=(text,opts)=>{__spoken.push(text);return PersonalOSSpeech.speak(text,opts);};
   /* Nothing prepared ahead here (tests/voice-prep-browser.cjs is about that). */
   localStorage.setItem('pos:voice-review:lab',JSON.stringify({...(mic?{noPrep:true}:{noMic:true,noPrep:true}),remindMs:60000,...lab}));
   /* Speech fed to the microphone: room noise, a word, then a pause (48 kHz, in the microphone's chunks). */
   window.__speak=words=>{__script.push(words);const R=48000,a=new Float32Array(Math.round(R*2.1));let seed=3;
    for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=0.002*(seed/2147483647-.5)+(i>R*0.3&&i<R*0.9?0.2*Math.sin(2*Math.PI*220*i/R):0);}
    for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);};
  },{deck:DECK,mic,lab});
  await page.getByRole('button',{name:'Anki',exact:true}).click();
  const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.getByRole('button',{name:'Study Bio'}).click();await tab.locator('.ak-review').waitFor();
  const st=()=>page.evaluate(()=>PersonalOSVoiceReview.state),said=()=>page.evaluate(()=>__spoken.slice());
  const stage=(want,timeout=20000)=>page.waitForFunction(w=>{const s=PersonalOSVoiceReview.state;return s&&!s.speaking&&s.stage===w;},want,{timeout}).catch(async e=>{console.log('waiting for '+want+': '+JSON.stringify(await page.evaluate(()=>({st:PersonalOSVoiceReview.state,spoken:__spoken.slice(-4),strip:document.querySelector('.vr-strip')?.textContent,done:PersonalOSAnki.Session.active?.done,side:PersonalOSAnki.Session.active?.side}))));throw e;});
  /* The microphone is deaf while the OS speaks and a moment after (so it never hears itself): speak after that. */
  const speak=async words=>{await page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0)&&!PersonalOSVoiceReview.state?.speaking);await page.evaluate(w=>__speak(w),words);};
  const card=()=>page.evaluate(()=>{const s=PersonalOSAnki.Session.active,c=s?.current,n=c&&PersonalOSAnki.model().notes.get(c.noteId);return c?{text:n.text,side:s.side,done:s.done}:null;});
  /* Said over the reading: the room, then a word, with no waiting for quiet. voice: false is a breath (noise). */
  const over=(words,voice=true)=>page.evaluate(([w,voice])=>{if(w!=null)__script.push(w);const R=48000,a=new Float32Array(Math.round(R*2.4));let seed=5;for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;const n=seed/2147483647-.5,on=i>R*.9&&i<R*1.4;a[i]=.002*n+(on?(voice?.2*Math.sin(2*Math.PI*200*i/R):.3*n):0);}for(let i=0;i<a.length;i+=4096)PersonalOSVoiceReview._test.feed(a.subarray(i,i+4096),R);},[words,voice]);
  const reading=()=>page.waitForFunction(()=>{const s=PersonalOSVoiceReview.state;return s?.stage==='tell'&&s.speaking&&Date.now()>PersonalOSVoiceReview._test.Mic.quietUntil;},null,{timeout:15000});
  const done=n=>page.waitForFunction(n=>PersonalOSAnki.Session.active.done===n,n,{timeout:8000}),last=()=>page.evaluate(()=>window.__rated.at(-1));
  return {over,reading,done,last,ctx,page,tab,errors,st,said,stage,speak,card};}
 try{
  let t=await open(undefined,{lab:{confirmMs:1200}});const {page,tab}=t;/* Long answers from the start: the first is made ahead while the owner thinks. */
  await page.evaluate(()=>{PersonalOSVoiceReview.save({introduced:true});window.__long=true;});
  await tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  /* (1) Over the answer. */
  await page.waitForTimeout(400);await t.speak('Done.');await t.reading();
  assert.match(await tab.locator('.vr-status').textContent(),/Reading the answer… \(you can rate it now\)/);
  await t.over('hmm the thing');await page.waitForTimeout(300);assert.ok(await page.evaluate(()=>PersonalOSVoiceReview.state.speaking&&PersonalOSVoiceReview.state.stage==='tell'),'other words do not stop the reading');
  await t.over('Goodish');await page.waitForTimeout(300);assert.ok(await page.evaluate(()=>PersonalOSVoiceReview.state.speaking),'nor something close: nothing is asked over the answer');
  const before=Date.now();await t.over('Good.');await t.done(1);const took=Date.now()-before;assert.ok(took<1500,'rated at once, not after the six seconds of the answer: '+took+' ms');
  assert.ok(!(await t.said()).some(x=>/catch that|Good\?/.test(x)),'nothing was said about the rest');
  await t.stage('answer');await t.speak('Done.');await t.reading();const n=(await t.said()).length;await t.over('Read again.');await page.waitForFunction(n=>__spoken.length>n,n);await t.reading();
  assert.equal((await t.said()).at(-1),(await t.said()).at(-2),'"read again" over the answer: from its start');assert.equal((await t.card()).done,1);
  await t.over('Hard, hard.');await t.done(2);
  console.log(`PASS while the answer is read: "good" stops it and rates (${took} ms), "read again" starts it over, other words do nothing`);

  /* (2) A breath. */
  await page.evaluate(()=>{window.__long=false;window.__looks=0;});await t.stage('answer');await page.waitForTimeout(300);
  await t.over(null,false);await t.over(null,false);await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>__looks),0,'a breath is not even written');
  assert.equal(await tab.locator('.vr-heard').textContent(),'');
  await t.speak('(air whooshing)');await page.waitForTimeout(400);assert.equal((await t.st()).said,'','a sound Whisper describes is not something said');
  console.log('PASS a breath is never written, and "(air whooshing)" is not shown as words');

  /* (3) Asked back. */
  await t.speak('Dome.');await t.stage('confirm');assert.equal((await t.said()).at(-1),'Done?');await t.speak('No.');await t.stage('answer');assert.equal((await t.card()).side,'front','no: go on thinking');
  await t.speak('Dome.');await page.waitForTimeout(500);assert.equal((await t.st()).stage,'answer','asked once on a card while thinking');
  await t.speak('Done.');await t.stage('rate');
  await t.speak('Hard, good.');await t.stage('confirm');assert.equal((await t.said()).at(-1),'Good?','two different ratings: asked, not taken');assert.equal((await t.card()).done,2);await t.speak('No, hard.');await t.done(3);
  await t.stage('answer');await t.speak('Done.');await t.stage('rate');
  await t.speak('Goot.');await t.stage('confirm');assert.equal((await t.said()).at(-1),'Good?');assert.equal(await tab.locator('.vr-status').textContent(),'Good? Say yes or no.');
  await t.speak('Yes.');await t.done(4);
  await t.stage('answer');await t.speak('Dome.');await t.stage('confirm');await t.speak('Yeah, done.');await t.stage('rate');assert.equal((await t.card()).side,'back');
  await t.speak('Goot.');await t.stage('confirm');await t.speak('So, easy.');await t.done(5);
  await t.stage('answer');await t.speak('Done.');await t.stage('rate');await t.speak('Goot.');await t.stage('confirm');await t.stage('rate',5000);assert.equal((await t.card()).done,5,'no answer: back to the rating, nothing rated');
  await t.speak('Goot.');await page.waitForFunction(()=>__spoken.at(-1).startsWith('Didn'));assert.equal((await t.card()).done,5,'the same guess is not asked twice on a card');
  await tab.getByRole('button',{name:'Stop review by voice'}).click();
  console.log('PASS close to a word: "Done?" and "Good?" are asked back; yes, no, another word, or silence each do what they say');
  assert.deepEqual(t.errors,[]);await t.ctx.close();

  /* (4) Scored by this device's Whisper. */
  t=await open(undefined,{lab:{confirmMs:1200}});await t.page.evaluate(()=>{PersonalOSVoiceReview.save({introduced:true});window.__asked=[];window.__score=[];
   PersonalOSVoiceReview._test.hooks.spot=async(a,o)=>{__asked.push(Object.keys(o.words).join());return __score.shift()||{word:null,score:-Infinity,free:null,silence:1,text:''};};});
  const says=async s=>{await t.page.waitForFunction(()=>Date.now()>(PersonalOSVoiceReview._test.Mic.quietUntil||0)&&!PersonalOSVoiceReview.state?.speaking);await t.page.evaluate(s=>{__score.push(s);__speak('');__script.length=0;},s);};
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();await t.stage('answer');
  await says({word:'done',score:-.4,free:null,silence:.1,text:'done'});await t.stage('rate');assert.equal(await t.page.evaluate(()=>__asked[0]),'done,final answer,read again');
  await says({word:'good',score:-6.5,free:-3,silence:.1,text:'Could.'});await t.stage('confirm');assert.equal((await t.said()).at(-1),'Good?');
  await says({word:'yes',score:-.3,free:null,silence:.1,text:'yes'});await t.done(1);await t.stage('answer');
  await says({word:'done',score:-14,free:-2,silence:.1,text:'The ribosome, done.'});await t.stage('rate');
  await says({word:'again',score:-9,free:-4,silence:.95,text:'(sighs)'});await t.page.waitForTimeout(400);assert.equal((await t.st()).stage,'rate');assert.equal((await t.card()).done,1);
  await says({word:'good',score:-9,free:-1,silence:.1,text:'Good, good.'});await t.done(2);
  await t.stage('answer');await t.page.evaluate(()=>{window.__long=true;});await says({word:'done',score:-9,free:-1,silence:.1,text:'Done, done.'});await t.stage('rate',20000);
  /* One rule (v0.9.160): the same phrase over the answer as after it; doubt is asked after it, dropped over it; and
     the words written win over a score that heard only the rating in them. */
  const overSays=(s)=>t.page.evaluate(s=>{__score.length=0;__score.push(s);},s).then(()=>t.over(null)),low={word:'again',score:-14,free:-2,silence:.1};
  await says({word:'good',score:-.4,free:null,silence:.1,text:'good'});await t.done(3);await t.stage('answer');await says({word:'done',score:-.4,free:null,silence:.1,text:'done'});
  await t.reading();await overSays({...low,text:'That is a good question.'});await t.page.waitForTimeout(300);assert.ok(await t.page.evaluate(()=>PersonalOSVoiceReview.state.speaking),'doubt over the answer: nothing');
  await overSays({...low,text:'Again, so again.'});await t.done(4);assert.equal(await t.last(),1);
  await t.page.evaluate(()=>{window.__long=false;});
  const turn=async()=>{await t.stage('answer');await says({word:'done',score:-.4,free:null,silence:.1,text:'done'});await t.stage('rate',20000);};
  await turn();await says({...low,text:'I said again.'});await t.done(5);assert.equal(await t.last(),1);
  await turn();await says({word:'good',score:-3,free:-2,silence:.1,text:'Not good.'});await t.page.waitForFunction(()=>__spoken.at(-1).startsWith('Didn'));assert.equal((await t.card()).done,5,'"not good" is not good, whatever the score');
  await says({word:'hard',score:-14,free:-2,silence:.1,text:'That is a hard question.'});await t.stage('confirm');assert.equal((await t.said()).at(-1),'Hard?');
  await says({word:'no',score:-14,free:-2,silence:.1,text:'No, that was easy.'});await t.done(6);assert.equal(await t.last(),4);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS with this device\'s Whisper: sure acts, close asks, a sentence ending in "done" still ends the answer, "Good, good" is good, a sigh does nothing');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-listen:',e.message);process.exit(1);});
