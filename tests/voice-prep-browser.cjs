// Prepare ahead for review by voice (v0.9.133), in the built app with a real deck and Kokoro stood in (each piece a
// short tone; what it was asked to make is recorded). (1) Under the decks a line says how many of the cards due
// today and in the next two days are ready, and on a computer they are prepared on their own: first the phrases every session
// says (kept for good), then each card's question and what is read after its answer. (2) A session then plays
// everything from the store: Kokoro makes nothing, even unloaded. (3) An edited card is made again, and only it.
// (4) It waits while the owner types. (5) A card due tomorrow is counted and prepared under tomorrow. (6) Set to
// "Only when I press Start": nothing on its own; Start downloads the voice if it is not here, then prepares;
// Pause stops. (7) On a phone, only while the Anki tab shows; a tap counts as using the OS, a scroll does not.
// (8) Using the OS (v0.9.138): a click or a key anywhere, Spirit's window included, pauses it before the next
// piece; scrolling, moving the mouse and the page's own events do not; it goes on by itself once the owner
// stops (the minute is 1.5 s here), with no ten-minute look; Start makes it go on while the owner works; Pause
// holds it for an hour (a few seconds here), a reload included, then it goes on by itself (v0.9.151), and wins over a
// Start still waiting for the run before (v0.9.141). (9) Nobody has to ask (v0.9.151): with a Pause left from an older
// version, Anki never opened, the tab hidden and its timers slowed as Chrome slows them, a computer packs what it
// kept and makes the rest by itself.
// Served over http (v0.9.141): under file:// headless Chrome sometimes came back from a reload with none of the
// page's localStorage (every key gone, sessionStorage kept), so Pause seemed not to hold across a reload.
const assert=require('assert/strict'),path=require('path'),fs=require('fs'),http=require('http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist');let app;
const serve=()=>new Promise(ok=>{const s=http.createServer((req,res)=>{const p=path.join(DIST,decodeURIComponent(req.url.split('?')[0]));
 if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');fs.createReadStream(p).pipe(res);});
 s.listen(0,'127.0.0.1',()=>ok(s));});
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','A {{c1::ribosome}} reads mRNA.','Blood is pumped by the {{c1::heart}}.'].join('\n');
(async()=>{
 const server=await serve();app='http://127.0.0.1:'+server.address().port+'/test.html';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 /* Kokoro stood in: made pieces recorded; loading counted. */
 const standIn=(page,modelReady)=>page.evaluate(modelReady=>{
  const E=PersonalOSSpeech._test.Engine;window.__made=[];window.__loads=0;window.__delay=10;
  E.load=async p=>{__loads++;p?.(0.5);E.__ready=true;PersonalOSSpeech.save({modelReady:true});return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=modelReady;
  E.run=async text=>{__made.push(text);await new Promise(r=>setTimeout(r,__delay));const n=2400,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.1*Math.sin(i/9);return {audio:a,rate:24000};};
  PersonalOSSpeech._test.Store.has=async()=>true;},modelReady);
 const loaded=page=>page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
 async function open(opts={viewport:{width:1280,height:900}},{lab={prepEvery:500},modelReady=true,introduced=true,busyHold=200}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(({lab,busyHold})=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:0,prepAfter:300,...lab}));localStorage.setItem('pos:busy:lab',JSON.stringify({holdMs:busyHold}));},{lab,busyHold});
  await page.goto(app);await loaded(page);await standIn(page,modelReady);
  await page.evaluate(async({deck,modelReady,introduced})=>{
   PersonalOSSpeech.save({engine:'kokoro',modelReady});PersonalOSVoiceReview.save({introduced});
   await PersonalOSAnki.importText(deck);
   const m=PersonalOSAnki.model(),img=[...m.notes.values()].find(n=>/ribosome/.test(n.text));
   PersonalOSAnki.write({['note:'+img.id]:{...img,kind:'occlusion',image:'cell.png',masks:[{n:1,shape:'rect',x:.1,y:.1,w:.2,h:.2}]}});
   /* Whisper stood in: nothing heard but what the test delivers. */
   PersonalOSVoiceReview._test.hooks.transcribe=async()=>({text:''});},{deck:DECK,modelReady,introduced});
  const line=page.locator('[data-pos-voice-ready]'),count=()=>line.locator('.vr-ready-count').textContent();
  const until=(re,timeout=15000)=>page.waitForFunction(r=>new RegExp(r).test(document.querySelector('[data-pos-voice-ready] .vr-ready-count')?.textContent||''),re.source,{timeout});
  const anki=async()=>{await page.getByRole('button',{name:'Anki',exact:true}).click();await line.waitFor();};
  return {ctx,page,errors,line,count,until,anki,tab:page.getByRole('tabpanel',{name:'Anki'})};}
 const made=page=>page.evaluate(()=>__made.slice());
 try{
  /* (1) On a computer: prepared on its own. */
  let t=await open();const {page}=t;await t.anki();
  await t.until(/^Voice ready: today 3 of 3 cards, tomorrow 0 of 0, the day after 0 of 0\.$/);
  const first=await made(page);
  for(const p of ['Review by voice.','Say “read again” to hear it once more.','Image card.','Look at the screen.','Done for now.','Again, hard, good, or easy?','This card has no extra.'])assert.ok(first.includes(p),'the fixed phrase "'+p+'" is made: '+JSON.stringify(first));
  const fixedAt=first.indexOf('This card has no extra.'),cardsAt=first.indexOf('The blank makes ATP.');
  assert.ok(fixedAt>=0&&cardsAt>fixedAt,'the fixed phrases first, then the cards');
  for(const p of ['The blank makes ATP.','The mitochondria makes ATP.','Blood is pumped by the blank.','Blood is pumped by the heart.'])assert.ok(first.includes(p),'"'+p+'" is made');
  assert.ok(!first.some(x=>/ribosome/.test(x)),'an image card has nothing of its own to say');
  assert.equal(new Set(first).size,first.length,'nothing is made twice');
  const kept=await page.evaluate(()=>PersonalOSSpeech.clipStats());
  assert.ok(kept.count===first.length&&kept.fixed>=6,'all kept, the phrases for good: '+JSON.stringify(kept));
  console.log('PASS computer: the line under the decks counts the cards due today and tomorrow; the phrases every session says, then each card, are made on their own and kept');

  /* (2) A session: everything from the store, with Kokoro unloaded. */
  await page.evaluate(()=>{__made.length=0;PersonalOSSpeech._test.Engine.__ready=false;window.__spoken=[];PersonalOSVoiceReview._test.hooks.speak=async text=>{__spoken.push(text);await PersonalOSSpeech.speak(text);};});
  await t.tab.getByRole('button',{name:'Study Bio'}).click();await t.tab.locator('.ak-review').waitFor();
  await t.tab.getByRole('button',{name:'🎧 Voice'}).click();
  const stage=(want,timeout=15000)=>page.waitForFunction(w=>{const s=PersonalOSVoiceReview.state;return s&&!s.speaking&&s.stage===w;},want,{timeout});
  for(let i=0;i<3;i++){
   await page.waitForFunction(()=>['answer','image'].includes(PersonalOSVoiceReview.state?.stage)&&!PersonalOSVoiceReview.state.speaking);
   if((await page.evaluate(()=>PersonalOSVoiceReview.state.stage))==='image'){await t.tab.getByRole('button',{name:/Show answer/}).click();await t.tab.getByRole('button',{name:/^Easy/}).click();continue;}
   const q=await page.evaluate(()=>__spoken.at(-1));await page.evaluate(w=>PersonalOSVoiceReview._test.piece(w),/ATP/.test(q)?'mitochondria final answer':'heart final answer');
   await stage('rate');await page.evaluate(()=>PersonalOSVoiceReview._test.piece('easy'));
   await page.waitForFunction(n=>PersonalOSAnki.Session.active?.done>n||!PersonalOSVoiceReview.active,i);}
  await page.waitForFunction(()=>!PersonalOSVoiceReview.active,null,{timeout:15000});
  const spoken=await page.evaluate(()=>__spoken.slice());
  assert.ok(spoken.includes('The mitochondria makes ATP.')&&!spoken.includes('Right.'),JSON.stringify(spoken));
  assert.deepEqual(await made(page),[],'nothing was made during the session: every word came from the store');
  assert.equal(await page.evaluate(()=>__loads),0,'Kokoro was not even loaded');
  console.log('PASS a session plays every question and answer from the store: Kokoro is not loaded and makes nothing');

  /* (3) An edited card is made again, and only it. (5) Tomorrow: a card due tomorrow. */
  await page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=true;__made.length=0;const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/heart/.test(n.text));
   PersonalOSAnki.write({['note:'+n.id]:{...n,text:'Blood is pumped by the {{c1::heart}} muscle.'}});
   /* Every card answered: the heart card moved to a review due tomorrow (as if answered yesterday). */
   const c=m.cards.find(c=>c.noteId===n.id),day=PersonalOSAnki.timing().daysElapsed;PersonalOSAnki.write({['card:'+c.id]:{...c,queue:2,type:2,due:day+1,ivl:3,history:[]}});});
  await page.getByRole('button',{name:'Decks',exact:true}).click().catch(()=>{});
  await page.evaluate(()=>PersonalOSAnki.open('decks'));
  await t.until(/tomorrow 1 of 1, the day after 0 of 0\.$/);
  assert.deepEqual(await made(page),['Blood is pumped by the blank muscle.','Blood is pumped by the heart muscle.'],'only the edited card, now due tomorrow, is made');
  console.log('PASS an edited card is made again, and only it; a card due tomorrow is counted and prepared under tomorrow');

  /* (4) Typing: it waits. */
  await page.evaluate(()=>{const i=document.createElement('textarea');i.id='scratch';i.setAttribute('data-no-dictation','');document.body.prepend(i);});
  await page.locator('#scratch').click();await page.keyboard.type('typing');
  /* The mitochondria card edited, and due today. */
  await page.evaluate(()=>{__made.length=0;const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/mitochondria/.test(n.text)),c=m.cards.find(c=>c.noteId===n.id);
   PersonalOSAnki.write({['note:'+n.id]:{...n,text:'The {{c1::mitochondria}} makes most ATP.'},['card:'+c.id]:{...c,queue:2,type:2,due:PersonalOSAnki.timing().daysElapsed,ivl:3,history:[]}});});
  await page.evaluate(()=>PersonalOSVoiceReview.prep.tick());await page.waitForTimeout(1500);
  assert.ok(await page.evaluate(()=>PersonalOSWriting.active()));
  assert.equal((await made(page)).length,0,'nothing is made while the owner types');
  assert.match(await t.line.textContent(),/today 0 of 1 card, tomorrow 1 of 1, the day after 0 of 0\./);
  await page.evaluate(()=>{document.getElementById('scratch').remove();document.body.focus();PersonalOSWriting.check();});
  await page.waitForFunction(()=>!PersonalOSWriting.active(),null,{timeout:70000});
  await page.waitForFunction(()=>__made.includes('The mitochondria makes most ATP.'),null,{timeout:15000});
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS it waits while the owner types, and goes on after');

  /* (6) Only when I press Start; the voice not on this device: Start downloads it, then prepares. */
  t=await open(undefined,{modelReady:false,introduced:true});
  await t.page.evaluate(()=>PersonalOSVoiceReview.save({prep:'manual'}));await t.anki();
  await t.until(/^Voice ready: today 1 of 3 cards, tomorrow 0 of 0, the day after 0 of 0\.$/);await t.page.waitForTimeout(1200);
  assert.deepEqual(await made(t.page),[],'nothing on its own');
  assert.equal(await t.line.getByRole('button',{name:/Pause/}).count(),0,'set to Only when I press Start: nothing to pause');
  await t.line.getByRole('button',{name:/Start/}).click();
  await t.until(/^Voice ready: today 3 of 3 cards/);
  assert.equal(await t.page.evaluate(()=>__loads),1,'the voice was downloaded on the tap');
  assert.equal(await t.line.getByRole('button',{name:/Start/}).count(),0,'nothing left to prepare');
  /* Pause: a long run stops, and stays stopped. */
  await t.page.evaluate(()=>{__delay=400;PersonalOSSpeech._test.Clips.clear();PersonalOSSpeech._test.Clips.recent.clear();});
  await t.page.evaluate(()=>PersonalOSVoiceReview.prep.tick());await t.line.getByRole('button',{name:/Start/}).click();
  await t.line.getByRole('button',{name:/Pause/}).click();const n=(await made(t.page)).length;await t.page.waitForTimeout(1500);
  assert.ok((await made(t.page)).length<=n+1,'stopped');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS set to "Only when I press Start": nothing on its own; Start downloads the voice once, then prepares; Pause stops');

  /* (7) A phone: only while the Anki tab shows. */
  t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true},{lab:{prepEvery:300}});
  if(!globalThis.onCards){/* (On the Cards page there is nothing else to be on.) */
  await t.page.waitForTimeout(1500);assert.deepEqual(await made(t.page),[],'the Anki tab is not open: nothing made');
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview.prep.waiting()),'while the Anki tab is closed');}
  await t.anki();await t.until(/^Voice ready: today 3 of 3 cards/);
  assert.ok((await made(t.page)).length>0);
  /* A tap counts as using the OS; a finger scrolling does not (the browser cancels it). */
  await t.page.waitForFunction(()=>!PersonalOSBusy.active());
  const cdp=await t.ctx.newCDPSession(t.page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:195,y:600}]});
  for(let i=1;i<=10;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:195,y:600-i*30}]});await t.page.waitForTimeout(30);}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await t.page.waitForTimeout(100);
  assert.equal(await t.page.evaluate(()=>PersonalOSBusy.active()),false,'a scroll by finger does not count');
  await t.page.touchscreen.tap(195,500);
  assert.equal(await t.page.evaluate(()=>PersonalOSBusy.active()),true,'a tap counts');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: prepared only while the Anki tab shows; a tap counts as using the OS, a scroll does not');

  /* (8) Using the OS. The minute is 1.5 s here; the ten-minute look is off (prepEvery 10 minutes), so going on
     after the owner stops is the run's own doing. */
  t=await open(undefined,{lab:{prepEvery:600000},busyHold:1500});
  {const {page,line}=t;await t.anki();await t.until(/^Voice ready: today 3 of 3 cards/);
   const busy=()=>page.evaluate(()=>PersonalOSBusy.active()),idle=()=>page.waitForFunction(()=>!PersonalOSBusy.active(),null,{timeout:10000});
   const poke=()=>line.locator('.vr-ready-icon').click(),doing=()=>line.locator('.vr-ready-doing').first().textContent();
   const fresh=()=>page.evaluate(async()=>{__made.length=0;await PersonalOSSpeech._test.Clips.clear();});
   await idle();
   await page.mouse.move(400,400);await page.mouse.move(600,500,{steps:5});await page.mouse.wheel(0,300);
   await page.evaluate(()=>{document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}));document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));document.body.click();});
   assert.equal(await busy(),false,'moving the mouse, scrolling and the page\'s own events do not count');
   await page.evaluate(()=>{const s=document.createElement('div');s.className='sp-shell';s.id='spirit-test';s.innerHTML='<input id="spirit-in" data-no-dictation>';document.body.append(s);document.getElementById('spirit-in').focus();});
   await page.keyboard.type('hi');
   assert.deepEqual(await page.evaluate(()=>[PersonalOSBusy.active(),PersonalOSWriting.active()]),[true,false],'a key in Spirit\'s window is using the OS (and still not writing, which Spirit waits for)');
   await page.evaluate(()=>{document.getElementById('spirit-test').remove();});await idle();
   console.log('PASS using the OS: a key anywhere, Spirit\'s window included, counts; moving the mouse, scrolling and the page\'s own events do not');

   /* Clicking: a run waits, with Start and Pause; it goes on by itself once the clicks stop. */
   await page.evaluate(()=>{__delay=250;});await fresh();await poke();
   await page.evaluate(()=>PersonalOSVoiceReview.prep.tick());
   await page.waitForFunction(()=>/waiting while you use the OS; it goes on a minute after you stop/.test(document.querySelector('[data-pos-voice-ready]').textContent));
   for(let i=0;i<4;i++){await page.waitForTimeout(400);await poke();}
   assert.deepEqual(await made(page),[],'nothing is made while the owner clicks');
   assert.equal(await line.getByRole('button',{name:/Start/}).count(),1,'Start shows while it waits');
   assert.equal(await line.getByRole('button',{name:/Pause/}).count(),1,'Pause shows while it waits');
   await page.waitForFunction(()=>__made.length>=3,null,{timeout:10000});
   /* A click while it makes: no new piece (the one being made is finished). */
   await poke();const atClick=(await made(page)).length;await page.waitForTimeout(1200);
   assert.ok((await made(page)).length<=atClick+1,'it pauses at the click: '+atClick+' then '+(await made(page)).length);
   await t.until(/^Voice ready: today 3 of 3 cards/);
   console.log('PASS clicking: a run waits while the owner clicks, shows Start and Pause, goes on by itself after, and pauses again at the next click');

   /* Nothing running and a card edited while the owner works: it starts once they stop, without the ten-minute look. */
   await poke();await page.evaluate(()=>{__made.length=0;const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/mitochondria/.test(n.text));PersonalOSAnki.write({['note:'+n.id]:{...n,text:'The {{c1::mitochondria}} makes ATP in cells.'}});});
   await page.waitForTimeout(600);assert.deepEqual(await made(page),[],'not while the owner works');
   await page.waitForFunction(()=>__made.includes('The blank makes ATP in cells.'),null,{timeout:8000});
   console.log('PASS an edited card is prepared as soon as the owner stops, not at the next ten-minute look');

   /* Start while it waits: it goes on while the owner clicks. */
   await page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job,null,{timeout:8000});await fresh();await poke();await page.evaluate(()=>PersonalOSVoiceReview.prep.tick());
   await page.waitForFunction(()=>/waiting while you use the OS/.test(document.querySelector('[data-pos-voice-ready]').textContent));
   await line.getByRole('button',{name:/Start/}).click();
   let got=0;for(let i=0;i<20&&got<3;i++){await poke();await page.waitForTimeout(250);got=(await made(page)).length;}
   assert.ok(got>=3&&await busy(),'Start: it makes while the owner clicks ('+got+')');
   assert.match(await doing(),/going on while you use the OS/);
   /* Pause: it stops, says so, and stays paused across a reload, idle included. */
   await line.getByRole('button',{name:/Pause/}).click();const atPause=(await made(page)).length;await page.waitForTimeout(1200);
   assert.ok((await made(page)).length<=atPause+1,'Pause stops it');
   await page.waitForFunction(()=>/^Paused until \d+:\d\d [AP]M, then it goes on by itself\.$/.test(document.querySelector('[data-pos-voice-ready] .vr-ready-doing')?.textContent||''));
   assert.equal(await line.getByRole('button',{name:/Pause/}).count(),0);
   await page.reload();await loaded(page);await standIn(page,true);await t.anki();await idle();await page.waitForTimeout(1500);
   assert.deepEqual([await page.evaluate(()=>!!PersonalOSVoiceReview.prep.job),await made(page)],[false,[]],'paused after a reload: nothing starts, even with the owner idle');
   assert.match(await doing(),/^Paused until \d+:\d\d [AP]M, then it goes on by itself\.$/);
   await line.getByRole('button',{name:/Start/}).click();await t.until(/^Voice ready: today 3 of 3 cards/);
   assert.equal(await page.evaluate(()=>PersonalOSVoiceReview.prep.paused),false,'Start ends the pause');
   /* Start pressed while the run before is still finishing its piece, then Pause: the Pause wins. */
   const race=await page.evaluate(async()=>{const P=PersonalOSVoiceReview.prep;__delay=400;__made.length=0;await PersonalOSSpeech._test.Clips.clear();
    const first=P.start({tap:true});await new Promise(r=>{const w=()=>__made.length?r():setTimeout(w,20);w();});
    P.stop();const second=P.start({tap:true});P.pause();await first;const started=await second;
    await new Promise(r=>setTimeout(r,900));return {started,paused:P.paused,job:!!P.job,made:__made.length};});
   assert.deepEqual([race.started,race.paused,race.job],[false,true,false],'a Pause pressed while a Start waits wins: '+JSON.stringify(race));
   assert.ok(race.made<=2,'nothing more is made after the Pause: '+JSON.stringify(race));
   assert.deepEqual(t.errors,[]);await t.ctx.close();
   console.log('PASS Start makes it go on while the owner works; Pause stops it and holds across a reload; Start ends it, and a Pause pressed while a Start waits wins');}

  /* A Pause ends by itself: no Start, no ten-minute look. */
  t=await open(undefined,{lab:{prepEvery:600000,pauseMs:2500}});await t.anki();await t.until(/^Voice ready: today 3 of 3 cards/);
  await t.page.evaluate(async()=>{PersonalOSVoiceReview.prep.pause();__made.length=0;await PersonalOSSpeech._test.Clips.clear();await PersonalOSVoiceReview.prep.tick();});
  await t.page.waitForTimeout(1200);assert.deepEqual(await made(t.page),[],'paused: nothing is made');
  await t.page.waitForFunction(()=>__made.length>0&&!PersonalOSVoiceReview.prep.paused,null,{timeout:8000});await t.until(/^Voice ready: today 3 of 3 cards/);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS a Pause ends by itself, and what is missing is made');

  /* (9) Nobody has to ask. */
  {const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await ctx.addInitScript(()=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:9e6,prepEvery:9e6,prepAfterBusy:9e6}));if(!localStorage.getItem('pos:voice-review:v1'))localStorage.setItem('pos:voice-review:v1',JSON.stringify({introduced:true,paused:true,pausedOn:1}));});
   await page.goto(app);await loaded(page);await standIn(page,true);
   assert.equal(await page.evaluate(()=>PersonalOSVoiceReview.prep.paused||'paused' in PersonalOSVoiceReview.settings()),false,'a Pause from an older version is over');
   /* Forty cards, most of them kept by an older version as 16-bit sound. */
   await page.evaluate(async()=>{PersonalOSSpeech.save({engine:'kokoro',modelReady:true});await PersonalOSAnki.importText(['#separator:tab','#notetype:Cloze','#deck:Bio',...Array.from({length:40},(_,i)=>`Fact ${i+1} is {{c1::answer ${i+1}}}.`)].join('\n'));
    const C=PersonalOSSpeech._test.Clips,S=PersonalOSSpeech;window.__old=0;for(const n of [...PersonalOSAnki.model().notes.values()].slice(0,35)){const c=stage2Test.Kernel.voiceCard(n.text,1,'');for(const p of [...S.pieces(c.front),...S.pieces(c.sentence)]){const pcm=new Int16Array(2400).fill(900);__old++;await C.tx('readwrite',st=>st.put({key:S._test.clipKey(p,'af_heart',1),text:p,voice:'af_heart',speed:1,rate:24000,format:'pcm16',pcm:pcm.buffer,bytes:pcm.byteLength,seconds:.1,madeAt:Date.now(),usedAt:Date.now(),fixed:false,shared:false,from:'device'}));}}
    /* Hidden, as behind other windows: a timer fires once a second at best. */
    Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));
    const real=window.setTimeout;__delay=0;const E=PersonalOSSpeech._test.Engine,run=E.run;E.run=async text=>{__made.push(text);const a=new Float32Array(2400).fill(.1);return {audio:a,rate:24000};};
    window.setTimeout=(f,ms,...a)=>real(f,Math.max(1000,ms||0),...a);
    const t=performance.now();await PersonalOSVoiceReview.prep.tick();while(PersonalOSVoiceReview.prep.job)await PersonalOSVoiceReview.prep.job.done;window.__took=performance.now()-t;});
   const r=await page.evaluate(async()=>{const C=PersonalOSSpeech._test.Clips,c=await PersonalOSVoiceReview.prep.count();let old=0;for(const k of await C.keys())if((await C.peek(k)).format!=='ima4')old++;return {c,old,was:__old,made:__made.length,took:Math.round(__took),opened:!!document.querySelector('[data-pos-voice-ready]')};});
   assert.deepEqual([r.c.today,r.c.tomorrow.ready,r.old,r.opened],[{ready:20,total:20},20,0,false],'every card due today and tomorrow ready, Anki never opened: '+JSON.stringify(r));
   assert.ok(r.was>=70&&r.made>=10,JSON.stringify(r));assert.ok(r.took<10000,'not slowed by the timers of a hidden tab: '+r.took+' ms');
   assert.deepEqual(errors,[]);await ctx.close();
   console.log(`PASS nobody has to ask: an old Pause is over, and with Anki never opened and the tab hidden, ${r.was} kept pieces are packed and the missing ones made in ${r.took} ms`);}
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error('FAIL voice-prep:',e.message);process.exit(1);});
