// Read aloud (v0.9.122), in the built app with a stand-in for Kokoro (a tone per piece; the real model is
// checked by tests/speech-model-lab.cjs, where Whisper writes back what Kokoro said). (1) In an editor (long
// notes) the corner holds 🔊 beside 🎙; one-line fields (an entry's note) keep the microphone alone.
// (2) The first 🔊 asks before the voice downloads (its size said); Download, then the text is read in
// sentences, with "Reading" and ■ while it plays, and the corner comes back when it ends. Spirit waits while
// it reads. (3) A selection is read alone (the button says so). (4) ■ and Escape stop it. (5) Not now reads
// with the device's own voice, only a voice on the device. (6) What is read: no Markdown marks, cloze braces,
// links or emoji; "Dr." and "3.5" do not end a sentence; a long first sentence is cut at a comma so the first
// sound comes sooner. (7) Spirit › Settings › Read aloud: voice, speed, Off hides the 🔊 and leaves the 🎙.
// (8) On a phone, a tap on 🔊 keeps the cursor in the editor. (9) Ready ahead (v0.9.124): when an editor gets the
// cursor Kokoro is loaded, only if it was downloaded before and is still in the browser's storage (never a
// download); when the owner pauses, the first piece is made, so 🔊 starts at once; typing further on does not
// remake it, another voice does; Spirit › Settings › Read aloud says how long the last reading took to start.
// (10) Kept speech (v0.9.133): what was read once plays from the store with no model, even when Kokoro is not
// loaded or not downloaded; a changed sentence is made anew, the unchanged ones are not; another voice or speed
// is made anew; the settings say how much is kept, and Clear empties it. (11) From the cursor (v0.9.141): the word at
// the cursor to the end, lines kept; waits counted; the rest made ahead from the cursor in a pause.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1)),node('overhead','Overhead','overhead',0)];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 async function open(opts={viewport:{width:1280,height:900}},{busyHold}={}){
  const ctx=await browser.newContext(opts),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  const ready=()=>page.waitForFunction(()=>window.PersonalOSSpeech&&window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
  /* The day the app shows as today (its logical day), at any hour the test runs. Setting the day start to midnight
     instead was not enough: the first load remembers the day it showed (06:30 start), and a reload goes back to it. */
  await page.evaluate(async t=>{const app=stage2Test.app(),today=stage2Test.Kernel.deviceLogicalToday(stage2Test.repository.read('settings')?.dayStart);app.set('taxonomy',t);
   app.set('log:'+today,[{id:'gym-1',activityId:'gym',startTime:'10:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:today+'T15:00:00.000Z',note:'Legs'}]);
   app.set('log-index',[today]);localStorage.setItem('pos:dictation:v1',JSON.stringify({engine:'device'}));await stage2Test.repository.flush();},TAX);
  if(busyHold)await page.evaluate(h=>localStorage.setItem('pos:busy:lab',JSON.stringify({holdMs:h})),busyHold);
  await page.reload();await ready();await page.waitForTimeout(600);
  /* Kokoro, stood in: each piece is a short tone; what was asked is recorded. */
  await page.evaluate(()=>{const E=PersonalOSSpeech._test.Engine;window.__made=[];window.__delay=20;window.__len=0.25;
   E.load=async p=>{p?.(0.5);await new Promise(r=>setTimeout(r,50));E.device='wasm';E.__ready=true;PersonalOSSpeech.save({modelReady:true});return 'wasm';};
   E.ready=()=>!!E.__ready;
   E.run=async(text,voice,speed)=>{__made.push({text,voice,speed});await new Promise(r=>setTimeout(r,__delay));const n=Math.round(24000*__len),a=new Float32Array(n);
    for(let i=0;i<n;i++)a[i]=0.2*Math.sin(2*Math.PI*220*i/24000);return {audio:a,rate:24000};};
   /* The device's own voices, stood in: one on the device, one that is a cloud service. */
   window.__said=[];const local={name:'Samantha',lang:'en-US',localService:true,default:true},cloud={name:'Google US English',lang:'en-US',localService:false,default:false};
   Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[cloud,local],speak(u){__said.push({text:u.text,voice:u.voice?.name,rate:u.rate});setTimeout(()=>u.onend?.(),20);},cancel(){}}});
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   /* Sections (1)-(8) are about the 🔊 itself: nothing made ahead there (section 9 is). */
   localStorage.setItem('pos:speech:lab',JSON.stringify({noAhead:true}));});
  const state=()=>page.evaluate(()=>PersonalOSDictation.state);
  const until=want=>page.waitForFunction(w=>w.includes(PersonalOSDictation.state),[].concat(want),{timeout:15000});
  return {ctx,page,errors,state,until,speaker:page.locator('.pos-dict-read'),mic:page.locator('.pos-dict-mic')};}
 const forget=page=>page.evaluate(()=>PersonalOSSpeech._test.Clips.clear());
 const longNotes=async page=>{const row=page.locator('[data-pos-day]').first().locator('div[style*="cursor: pointer"]').filter({hasText:'Exercise'}).first();
  await row.getByRole('button',{name:/Open editor/}).click();const ed=page.getByRole('textbox',{name:'Activity long notes'});await ed.waitFor();await ed.click();return ed;};
 try{
  /* (1)-(4) On a laptop. */
  let t=await open();const {page}=t;
  // An entry's note, written on its row (v0.9.129): a one-line field.
  {const row=page.locator('[data-pos-day]').first().locator('div[style*="cursor: pointer"]').filter({hasText:'Exercise'}).first(),b=await row.locator('.pos-row-note').boundingBox();
   await page.mouse.click(b.x+b.width-8,b.y+b.height/2);await row.locator('.pos-row-note textarea').waitFor();}
  await t.mic.waitFor();
  assert.equal(await t.speaker.count(),0,'a one-line field keeps the microphone alone');
  await page.keyboard.press('Escape');await page.waitForTimeout(200);
  const ed=await longNotes(page);await page.keyboard.type('First sentence here. Then a second one.');
  await t.speaker.waitFor();await t.mic.waitFor();
  const [s,m]=[await t.speaker.boundingBox(),await t.mic.boundingBox()];assert.ok(s.x+s.width<=m.x+1&&Math.abs(s.y-m.y)<2,'🔊 sits just left of 🎙');
  assert.equal(await t.speaker.getAttribute('aria-label'),'Read aloud');
  await t.speaker.click();await t.until('voice-ask');
  assert.equal(await page.locator('.pos-dict-msg').textContent(),'The reading voice for this device (about 92 MB) downloads once, then reads offline.');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Activity long notes','pressing 🔊 keeps the cursor in the editor');
  await page.getByRole('button',{name:'Download',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.pos-dict-msg')?.textContent==='Reading',null,{timeout:5000});
  assert.ok(await page.evaluate(()=>PersonalOSWriting.active()),'Spirit waits while the OS reads');
  await page.getByRole('button',{name:'Stop reading'}).waitFor();
  await t.until('idle');
  assert.deepEqual(await page.evaluate(()=>__made.map(x=>x.text)),['First sentence here.','Then a second one.'],'read in sentences');
  assert.deepEqual(await page.evaluate(()=>[__made[0].voice,__made[0].speed]),['af_heart',1]);
  assert.equal(await page.evaluate(()=>PersonalOSSpeech.last.engine),'kokoro');
  assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('pos:speech:v1')).modelReady),'the voice is remembered as downloaded');
  console.log('PASS laptop: 🔊 beside 🎙 in an editor, not in one-line fields; asks before the download, then reads the text in sentences; Spirit waits');

  /* (3) A selection: read alone, and the button says so. */
  await page.evaluate(()=>{const ed=document.querySelector('[aria-label="Activity long notes"]'),w=document.createTreeWalker(ed,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())&&!n.data.includes('Then'));
   const r=document.createRange(),at=n.data.indexOf('Then');r.setStart(n,at);r.setEnd(n,n.data.length);getSelection().removeAllRanges();getSelection().addRange(r);});
  await page.waitForFunction(()=>document.querySelector('.pos-dict-read')?.getAttribute('aria-label')==='Read the selection aloud');
  await page.evaluate(()=>{__made.length=0;});await t.speaker.click();await t.until('reading');await t.until('idle');
  /* Read before, so kept: nothing is made, one piece is played. */
  assert.deepEqual(await page.evaluate(()=>[__made.length,PersonalOSSpeech.last.pieces,PersonalOSSpeech.last.kept]),[0,1,1],'only the selection is read, from what was kept');
  console.log('PASS laptop: a selection is read alone, and the button says "Read the selection aloud"');

  /* (4) ■ and Escape stop. Nothing kept, so pieces are made while it reads. */
  await forget(page);await ed.click();await page.keyboard.press('End');await page.evaluate(()=>{__delay=600;__len=2;});
  await t.speaker.click();await page.waitForFunction(()=>document.querySelector('.pos-dict-msg')?.textContent==='Reading');
  await page.getByRole('button',{name:'Stop reading'}).click();await t.until('idle');
  const n=await page.evaluate(()=>__made.length);await page.waitForTimeout(800);
  assert.equal(await page.evaluate(()=>__made.length),n,'nothing more is made after ■');assert.equal(await page.evaluate(()=>PersonalOSSpeech.reading),false);
  await t.speaker.click();await t.until('reading');await page.keyboard.press('Escape');await t.until('idle');
  assert.ok(await ed.isVisible(),'Escape stopped the reading, not the editor');assert.equal(await page.evaluate(()=>PersonalOSSpeech.reading),false);
  await page.evaluate(()=>{__delay=20;__len=0.25;});
  console.log('PASS laptop: ■ and Escape stop the reading');

  /* (5) Not now: the device's own voice, a voice on the device. */
  await forget(page);await page.evaluate(()=>{const E=PersonalOSSpeech._test.Engine;E.__ready=false;PersonalOSSpeech.save({modelReady:false});__made.length=0;});
  await t.speaker.click();await t.until('voice-ask');await page.getByRole('button',{name:'Not now',exact:true}).click();await t.until('idle');
  assert.deepEqual(await page.evaluate(()=>__said.map(x=>[x.text,x.voice])),[['First sentence here.','Samantha'],['Then a second one.','Samantha']],'the device\'s own voice, not a cloud one');
  assert.equal(await page.evaluate(()=>__made.length),0,'Kokoro was not downloaded');assert.equal(await page.evaluate(()=>PersonalOSSpeech.last.engine),'system');
  console.log('PASS laptop: Not now reads with the device\'s own voice (only one on the device), without downloading');

  /* (6) What is read. */
  const p=await page.evaluate(()=>({
   commas:['The stroma (outside the thylakoid) fixes carbon — slowly.','It binds – then leaves','A - long - pause.','Range 10–20, 5 - 3 and p(x) (x) of word(s).','Well-known (see above).','No marks here.'].map(x=>PersonalOSSpeech.pieces(x).join(' | ')),
   marks:PersonalOSSpeech.pieces('# Plan\n- **Buy** the {{c1::mitochondria::organelle}} book 📚 at https://example.com\n- [Call](https://x.y) Dr. Smith about 3.5 hours.'),
   long:PersonalOSSpeech.pieces('When the clock has been running for a long time and nothing was logged, the pill asks what happened, and it offers to fill the gap.'),
   dots:PersonalOSSpeech._test.sentences('It costs 3.5 dollars. Dr. Who said e.g. this. Done!')}));
  assert.deepEqual(p.marks,['Plan','Buy the mitochondria book at link','Call Dr. Smith about 3.5 hours.']);
  assert.deepEqual(p.commas,['The stroma, outside the thylakoid, fixes carbon, slowly.','It binds, then leaves','A - long, pause.','Range 10–20, 5 - 3 and p x, x, of words.','Well-known, see above.','No marks here.'],'dashes and parentheses are read as commas (v0.9.156)');
  assert.deepEqual(p.dots,['It costs 3.5 dollars.','Dr. Who said e.g. this.','Done!']);
  assert.ok(p.long.length===2&&p.long[0].length<=90&&p.long[0].endsWith(','),'a long first sentence is cut at a comma: '+JSON.stringify(p.long));
  console.log('PASS what is read: no marks, braces, links or emoji; "Dr." and "3.5" stay inside a sentence; a long first sentence is cut short');

  /* (7) Settings. */
  const dialog=page.locator('.activity-note-editor');await dialog.getByRole('button',{name:'Close activity editor'}).click();await dialog.waitFor({state:'detached'});
  await page.evaluate(()=>PersonalOSSpirit.open('settings'));const card=page.locator('[data-pos-speech-settings]');await card.waitFor();
  const [engine,voice,speed]=[card.locator('select').nth(0),card.locator('select').nth(1),card.locator('select').nth(2)];
  assert.equal(await engine.inputValue(),'kokoro');await voice.selectOption('bf_emma');await speed.selectOption('1.25');
  assert.deepEqual(await page.evaluate(()=>{const s=PersonalOSSpeech.settings();return [s.voice,s.speed];}),['bf_emma',1.25]);
  await page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=true;PersonalOSSpeech.save({modelReady:true});__made.length=0;});
  await card.getByRole('button',{name:'Hear it'}).click();await card.getByText('Kokoro is ready on this device.').waitFor();
  assert.deepEqual(await page.evaluate(()=>[__made[0].voice,__made[0].speed]),['bf_emma',1.25],'Hear it uses the chosen voice and speed');
  await engine.selectOption('off');await page.getByRole('tab',{name:'Daily schedule'}).click();
  await longNotes(page);await t.mic.waitFor();assert.equal(await t.speaker.count(),0,'Off: no 🔊, the 🎙 stays');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: Spirit › Settings › Read aloud sets the voice and speed (Hear it uses them); Off hides the 🔊 and keeps the 🎙');

  /* (9) Ready ahead. */
  t=await open();
  await t.page.evaluate(()=>{localStorage.removeItem('pos:speech:lab');const E=PersonalOSSpeech._test.Engine,load=E.load;window.__loads=0;E.load=async p=>{__loads++;return load(p);};
   window.__stored=true;PersonalOSSpeech._test.Store.has=async()=>__stored;PersonalOSSpeech.save({modelReady:true});__delay=1200;});
  let ed9=await longNotes(t.page);await t.page.keyboard.type('Alpha beta. Gamma delta.');
  await t.page.waitForFunction(()=>__made.some(m=>m.text==='Alpha beta.'),null,{timeout:8000});
  assert.equal(await t.page.evaluate(()=>__loads),1,'Kokoro was loaded when the editor got the cursor, without a 🔊');
  /* Kept once it is made (waitForFunction cannot wait on a promise, so ask until it is). */
  for(let i=0;i<50&&await t.page.evaluate(()=>PersonalOSSpeech.readyCount(['Alpha beta.']))!==1;i++)await t.page.waitForTimeout(100);
  assert.equal(await t.page.evaluate(()=>__made.length),1);
  let t0=Date.now();await t.speaker.click();await t.page.waitForFunction(()=>document.querySelector('.pos-dict-msg')?.textContent==='Reading');
  const startMs=Date.now()-t0;assert.ok(startMs<700,'🔊 starts at once although a piece takes 1.2 s to make: '+startMs+' ms');
  await t.until('idle');
  assert.equal(await t.page.evaluate(()=>__made.filter(m=>m.text==='Alpha beta.').length),1,'the first piece is not made twice');
  assert.deepEqual(await t.page.evaluate(()=>[PersonalOSSpeech.last.ahead,PersonalOSSpeech.last.pieces]),[true,2]);
  await t.page.keyboard.press('End');await t.page.keyboard.type(' Epsilon.');await t.page.waitForTimeout(2300);
  assert.equal(await t.page.evaluate(()=>__made.filter(m=>m.text==='Alpha beta.').length),1,'typing further on does not remake the first piece');
  await t.page.evaluate(()=>PersonalOSSpeech.save({voice:'am_michael'}));await t.page.keyboard.press('Home');
  await t.page.waitForFunction(()=>__made.some(m=>m.text==='Alpha beta.'&&m.voice==='am_michael'),null,{timeout:6000});
  /* The settings say how long the last reading took to start. */
  const dlg=t.page.locator('.activity-note-editor');await dlg.getByRole('button',{name:'Close activity editor'}).click();await dlg.waitFor({state:'detached'});
  await t.page.evaluate(()=>PersonalOSSpirit.open('settings'));const last=t.page.locator('[data-pos-speech-last]');await last.waitFor();
  assert.match(await last.textContent(),/^Last reading: the first sound came after 0\.\d s \(its first sentence was ready\); speech is made at [\d.]+× real time on the processor/);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  /* Never a download: not downloaded before, or cleared from the browser's storage. */
  for(const [ready,stored,why] of [[false,true,'never downloaded'],[true,false,'cleared by the browser']]){
   t=await open();
   await t.page.evaluate(([ready,stored])=>{localStorage.removeItem('pos:speech:lab');const E=PersonalOSSpeech._test.Engine,load=E.load;window.__loads=0;E.load=async p=>{__loads++;return load(p);};
    PersonalOSSpeech._test.Store.has=async()=>stored;PersonalOSSpeech.save({modelReady:ready});},[ready,stored]);
   await longNotes(t.page);await t.page.keyboard.type('Hello there.');await t.page.waitForTimeout(2600);
   assert.equal(await t.page.evaluate(()=>__loads+__made.length),0,'nothing loaded or made when '+why);
   assert.equal(await t.page.evaluate(()=>PersonalOSSpeech.settings().modelReady),false,'the next 🔊 asks before downloading ('+why+')');
   assert.deepEqual(t.errors,[]);await t.ctx.close();}
  console.log('PASS ready ahead: Kokoro loads when an editor gets the cursor and the first sentence is made in a pause, so 🔊 starts at once; never a download; the settings say how long the start took');

  /* (10) Kept speech. */
  t=await open();
  await t.page.evaluate(()=>{localStorage.removeItem('pos:speech:lab');PersonalOSSpeech._test.Engine.__ready=true;PersonalOSSpeech.save({modelReady:true});});
  await longNotes(t.page);await t.page.keyboard.type('Keep this. And this too.');await t.speaker.click();await t.until('reading');await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>__made.map(x=>x.text)),['Keep this.','And this too.']);
  /* Kokoro gone from this page and not downloaded: the kept reading still plays, in Kokoro's voice, without asking. */
  await t.page.evaluate(()=>{const E=PersonalOSSpeech._test.Engine,load=E.load;E.__ready=false;window.__loads=0;E.load=async p=>{__loads++;return load(p);};PersonalOSSpeech.save({modelReady:false});__made.length=0;__said.length=0;__delay=1200;});
  t0=Date.now();await t.speaker.click();await t.until('reading');const keptMs=Date.now()-t0;await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>[__made.length,__loads,__said.length,PersonalOSSpeech.last.engine,PersonalOSSpeech.last.kept]),[0,0,0,'kokoro',2],'played from the store: no model, no question, no other voice');
  assert.ok(keptMs<700,'kept speech starts at once (a piece would take 1.2 s to make): '+keptMs+' ms');console.log('  a kept reading started '+keptMs+' ms after the tap');
  /* A changed sentence is made anew (and asks first, since the model is not here); the unchanged one is not. */
  await t.page.keyboard.press('End');await t.page.keyboard.press('Backspace');await t.page.keyboard.type(', twice.');
  await t.speaker.click();await t.until('voice-ask');await t.page.getByRole('button',{name:'Download',exact:true}).click();await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>[__made.map(x=>x.text),__loads,PersonalOSSpeech.last.kept]),[['And this too, twice.'],1,1]);
  /* Another speed: made anew. */
  await t.page.evaluate(()=>{PersonalOSSpeech.save({speed:1.1});__made.length=0;});await t.speaker.click();await t.until('reading');await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>__made.map(x=>[x.text,x.speed])),[['Keep this.',1.1],['And this too, twice.',1.1]]);
  /* The settings say how much is kept; Clear empties it. */
  {const dlg=t.page.locator('.activity-note-editor');await dlg.getByRole('button',{name:'Close activity editor'}).click();await dlg.waitFor({state:'detached'});}
  await t.page.evaluate(()=>PersonalOSSpirit.open('settings'));const kept=t.page.locator('[data-pos-speech-kept]');
  await t.page.waitForFunction(()=>/^Kept on this device: 5 pieces of speech \(\d+ kB\), played at once when read again\./.test(document.querySelector('[data-pos-speech-kept]')?.textContent||''));
  await kept.getByRole('button',{name:'Clear'}).click();await t.page.waitForFunction(()=>document.querySelector('[data-pos-speech-kept]')?.textContent==='');
  assert.deepEqual(await t.page.evaluate(()=>PersonalOSSpeech.clipStats()),{count:0,bytes:0,fixed:0});
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS kept speech: what was read once plays at once from the store, with no model and no question; a changed sentence or another speed is made anew; the settings show it and Clear empties it');

  /* (11) From the cursor (v0.9.141): with nothing selected, from the word at the cursor to the end, lines kept; at
     the start or the end, everything. Where speech is made slower than it is spoken, the reading counts its waits;
     made ahead from the cursor while the owner pauses, the same reading waits for nothing. */
  t=await open(undefined,{busyHold:400});
  assert.deepEqual(await t.page.evaluate(()=>{const f=PersonalOSSpeech._test.fromCaret;return [f('Hello world. Bye.',8),f('Hello world. Bye.',0),f('Hello world. Bye. ',17),f('Hello world. Bye.',6)];}),
   ['world. Bye.','Hello world. Bye.','Hello world. Bye. ','world. Bye.'],'from the word at the cursor; everything at the start or the end');
  await t.page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=true;PersonalOSSpeech.save({modelReady:true});});
  await longNotes(t.page);await t.page.keyboard.type('One fish. Two fish.');await t.page.keyboard.press('Enter');await t.page.keyboard.type('Red fish. Blue fish');
  const label=()=>t.page.evaluate(()=>document.querySelector('.pos-dict-read')?.getAttribute('aria-label'));
  await t.page.waitForFunction(()=>document.querySelector('.pos-dict-read')?.getAttribute('aria-label')==='Read aloud');
  await t.page.keyboard.press('Control+Home');for(let i=0;i<11;i++)await t.page.keyboard.press('ArrowRight');
  await t.page.waitForFunction(()=>document.querySelector('.pos-dict-read')?.getAttribute('aria-label')==='Read aloud from the cursor');
  await t.page.evaluate(()=>{__made.length=0;__delay=600;});await t.speaker.click();await t.until('reading');await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>__made.map(x=>x.text)),['Two fish.','Red fish.','Blue fish'],'from "Two", the new line kept as a break');
  const slow=await t.page.evaluate(()=>PersonalOSSpeech.last);assert.ok(slow.waits>=1&&slow.waited>0,'made slower than spoken: it waited before a sentence '+JSON.stringify(slow));
  assert.equal(await t.page.evaluate(()=>getSelection().anchorOffset),11,'the cursor stays where it was (after the "T" of "Two")');
  await t.page.keyboard.press('Control+Home');await t.page.waitForFunction(()=>document.querySelector('.pos-dict-read')?.getAttribute('aria-label')==='Read aloud');
  /* Made ahead: Clear, put the cursor on "Red", and pause (the busy minute is 0.4 s here). */
  await forget(t.page);await t.page.evaluate(()=>{__made.length=0;localStorage.removeItem('pos:speech:lab');});
  await t.page.keyboard.press('ArrowDown');await t.page.keyboard.press('Home');
  await t.page.waitForFunction(()=>__made.length>=2,null,{timeout:10000});await t.page.waitForTimeout(700);
  assert.deepEqual(await t.page.evaluate(()=>__made.map(x=>x.text)),['Red fish.','Blue fish'],'the rest of the text from the cursor is made while the owner pauses, and nothing before it');
  await t.page.evaluate(()=>{__made.length=0;});await t.speaker.click();await t.until('reading');await t.until('idle');
  assert.deepEqual(await t.page.evaluate(()=>[__made.length,PersonalOSSpeech.last.kept,PersonalOSSpeech.last.waits]),[0,2,0],'the reading made nothing and waited for nothing');
  /* Spirit › Settings › Read aloud says so for a reading that waited. */
  await t.page.evaluate(()=>PersonalOSSpeech.save({lastReading:{...PersonalOSSpeech.last,kept:0,speed:0.42,waits:2,waited:1.3}}));
  {const dlg=t.page.locator('.activity-note-editor');await dlg.getByRole('button',{name:'Close activity editor'}).click();await dlg.waitFor({state:'detached'});}
  await t.page.evaluate(()=>PersonalOSSpirit.open('settings'));
  await t.page.waitForFunction(()=>/speech is made at 0\.42× real time on the processor, so it waited 2 times before a sentence \(1\.3 s in all\)\./.test(document.querySelector('[data-pos-speech-last]')?.textContent||''));
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS from the cursor: the word at the cursor to the end, lines kept, the cursor left in place; waits counted when speech is made slower than spoken; made ahead from the cursor in a pause, the reading waits for nothing');

  /* (8) Phone. */
  t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await t.page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=true;PersonalOSSpeech.save({modelReady:true});});
  await longNotes(t.page);await t.page.keyboard.type('One. Two.');await t.speaker.waitFor();
  assert.ok((await t.speaker.boundingBox()).width>=34,'a bigger 🔊 for a finger');
  await t.speaker.tap();await t.until('reading');
  assert.equal(await t.page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Activity long notes','a tap keeps the cursor, so the keyboard stays');
  await t.until('idle');assert.deepEqual(await t.page.evaluate(()=>__made.map(x=>x.text)),['One.','Two.']);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: a tap on 🔊 keeps the keyboard and reads the notes');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL read-aloud:',e.message);process.exit(1);});
