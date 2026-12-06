// Prepare ahead for review by voice (v0.9.131), in the built app with a real deck and Kokoro stood in (each piece a
// short tone; what it was asked to make is recorded). (1) Under the decks a line says how many of the cards due
// today and tomorrow are ready, and on a computer they are prepared on their own: first the phrases every session
// says (kept for good), then each card's question and what is read after its answer. (2) A session then plays
// everything from the store: Kokoro makes nothing, even unloaded. (3) An edited card is made again, and only it.
// (4) It waits while the owner types. (5) A card due tomorrow is counted and prepared under tomorrow. (6) Set to
// "Only when I press Prepare now": nothing on its own; Prepare now downloads the voice if it is not here, then
// prepares; Stop stops. (7) On a phone, only while the Anki tab shows.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','A {{c1::ribosome}} reads mRNA.','Blood is pumped by the {{c1::heart}}.'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 async function open(opts={viewport:{width:1280,height:900}},{lab={prepEvery:500},modelReady=true,introduced=true}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(lab=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:0,prepAfter:300,...lab}));},lab);
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,modelReady,introduced})=>{
   /* Kokoro stood in: made pieces recorded; loading counted. */
   const E=PersonalOSSpeech._test.Engine;window.__made=[];window.__loads=0;window.__delay=10;
   E.load=async p=>{__loads++;p?.(0.5);E.__ready=true;PersonalOSSpeech.save({modelReady:true});return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=modelReady;
   E.run=async text=>{__made.push(text);await new Promise(r=>setTimeout(r,__delay));const n=2400,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.1*Math.sin(i/9);return {audio:a,rate:24000};};
   PersonalOSSpeech._test.Store.has=async()=>true;PersonalOSSpeech.save({engine:'kokoro',modelReady});PersonalOSVoiceReview.save({introduced});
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
  await t.until(/^Voice ready: today 3 of 3 cards, tomorrow 0 of 0\.$/);
  const first=await made(page);
  for(const p of ['Review by voice.','Image card.','Look at the screen.','Done for now.','Again, hard, good, or easy?','Right.','Close.','Not quite.','I did not catch an answer.'])assert.ok(first.includes(p),'the fixed phrase "'+p+'" is made: '+JSON.stringify(first));
  const fixedAt=first.indexOf('Not quite.'),cardsAt=first.indexOf('The blank makes ATP.');
  assert.ok(fixedAt>=0&&cardsAt>fixedAt,'the fixed phrases first, then the cards');
  for(const p of ['The blank makes ATP.','The mitochondria makes ATP.','Blood is pumped by the blank.','Blood is pumped by the heart.'])assert.ok(first.includes(p),'"'+p+'" is made');
  assert.ok(!first.some(x=>/ribosome/.test(x)),'an image card has nothing of its own to say');
  assert.equal(new Set(first).size,first.length,'nothing is made twice');
  const kept=await page.evaluate(()=>PersonalOSSpeech.clipStats());
  assert.ok(kept.count===first.length&&kept.fixed>=9,'all kept, the phrases for good: '+JSON.stringify(kept));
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
  assert.ok(spoken.includes('The mitochondria makes ATP.')&&spoken.includes('Right.'),JSON.stringify(spoken));
  assert.deepEqual(await made(page),[],'nothing was made during the session: every word came from the store');
  assert.equal(await page.evaluate(()=>__loads),0,'Kokoro was not even loaded');
  console.log('PASS a session plays every question, verdict and answer from the store: Kokoro is not loaded and makes nothing');

  /* (3) An edited card is made again, and only it. (5) Tomorrow: a card due tomorrow. */
  await page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=true;__made.length=0;const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/heart/.test(n.text));
   PersonalOSAnki.write({['note:'+n.id]:{...n,text:'Blood is pumped by the {{c1::heart}} muscle.'}});
   /* Every card answered: the heart card moved to a review due tomorrow (as if answered yesterday). */
   const c=m.cards.find(c=>c.noteId===n.id),day=PersonalOSAnki.timing().daysElapsed;PersonalOSAnki.write({['card:'+c.id]:{...c,queue:2,type:2,due:day+1,ivl:3,history:[]}});});
  await page.getByRole('button',{name:'Decks',exact:true}).click().catch(()=>{});
  await page.evaluate(()=>PersonalOSAnki.open('decks'));
  await t.until(/tomorrow 1 of 1\.$/);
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
  assert.match(await t.line.textContent(),/today 0 of 1 card, tomorrow 1 of 1\./);
  await page.evaluate(()=>{document.getElementById('scratch').remove();document.body.focus();PersonalOSWriting.check();});
  await page.waitForFunction(()=>!PersonalOSWriting.active(),null,{timeout:70000});
  await page.waitForFunction(()=>__made.includes('The mitochondria makes most ATP.'),null,{timeout:15000});
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS it waits while the owner types, and goes on after');

  /* (6) Only when I press Prepare now; the voice not on this device: Prepare now downloads it, then prepares. */
  t=await open(undefined,{modelReady:false,introduced:true});
  await t.page.evaluate(()=>PersonalOSVoiceReview.save({prep:'manual'}));await t.anki();
  await t.until(/^Voice ready: today 1 of 3 cards, tomorrow 0 of 0\.$/);await t.page.waitForTimeout(1200);
  assert.deepEqual(await made(t.page),[],'nothing on its own');
  await t.line.getByRole('button',{name:'Prepare now'}).click();
  await t.until(/^Voice ready: today 3 of 3 cards/);
  assert.equal(await t.page.evaluate(()=>__loads),1,'the voice was downloaded on the tap');
  assert.equal(await t.line.getByRole('button',{name:'Prepare now'}).count(),0,'nothing left to prepare');
  /* Stop: a long run stops, and stays stopped. */
  await t.page.evaluate(()=>{__delay=400;PersonalOSSpeech._test.Clips.clear();PersonalOSSpeech._test.Clips.recent.clear();});
  await t.page.evaluate(()=>PersonalOSVoiceReview.prep.tick());await t.line.getByRole('button',{name:'Prepare now'}).click();
  await t.line.getByRole('button',{name:'Stop'}).click();const n=(await made(t.page)).length;await t.page.waitForTimeout(1500);
  assert.ok((await made(t.page)).length<=n+1,'stopped');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS set to "Only when I press Prepare now": nothing on its own; the tap downloads the voice once, then prepares; Stop stops');

  /* (7) A phone: only while the Anki tab shows. */
  t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true},{lab:{prepEvery:300}});
  await t.page.waitForTimeout(1500);assert.deepEqual(await made(t.page),[],'the Anki tab is not open: nothing made');
  assert.equal(await t.page.evaluate(()=>PersonalOSVoiceReview.prep.waiting()),'while the Anki tab is closed');
  await t.anki();await t.until(/^Voice ready: today 3 of 3 cards/);
  assert.ok((await made(t.page)).length>0);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: prepared only while the Anki tab shows');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-prep:',e.message);process.exit(1);});
