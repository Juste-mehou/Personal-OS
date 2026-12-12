// Speak instead of typing (v0.9.121), in the built app with a fake microphone (a tone, or silence) and a
// stand-in for Whisper on the owner's computer (whisper.cpp's server API). (1) The microphone appears in
// the corner of the text field that has the cursor, not in number or time fields; pressing it keeps the
// cursor in the field. (2) What was said is written where the cursor was, with a space where needed, in
// an entry's note (written on its row since v0.9.129, a React field: Enter saves it) and in an activity's long notes (a rich editor);
// the computer gets a 16 kHz mono WAV and Whisper's silence markers are dropped. (3) ✕ and Escape stop
// without writing. (4) Spirit waits while the owner speaks. (5) The computer out of reach: the recording
// is kept (Try again works once it answers), and kept across a reload (Write it here). (6) This device's
// model is downloaded only after the owner says yes. (7) Silence writes nothing. (8) The settings card.
// (9) On a phone, a tap on the microphone keeps the field focused (the keyboard stays) and writes. On an iPhone the
// audio session stays play-and-record while recording, whatever the app's sounds ask; it is switched before the
// microphone is asked for, since Safari refuses the microphone in a 'playback' session, which every tap sets
// (v0.9.123: a second recording in a row used to fail).
const assert=require('assert/strict'),fs=require('fs'),http=require('http'),os=require('os'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1)),node('overhead','Overhead','overhead',0)];
const SAID=' Call the plumber tomorrow. [BLANK_AUDIO]',WRITTEN='Call the plumber tomorrow.';
function tone(file,amp){const rate=48000,n=rate*3,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(amp*0x7fff*Math.sin(2*Math.PI*330*i/rate)),44+i*2);fs.writeFileSync(file,b);return file;}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pos-dict-')),TONE=tone(path.join(dir,'tone.wav'),0.3),SILENCE=tone(path.join(dir,'silence.wav'),0);
const heard=[];
const server=http.createServer((req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','content-type');
 if(req.method==='OPTIONS'){res.statusCode=204;return res.end();}
 if(req.method==='GET'){res.end('<html>whisper.cpp</html>');return;}
 const parts=[];req.on('data',c=>parts.push(c));req.on('end',()=>{const body=Buffer.concat(parts),at=body.indexOf('RIFF');
  heard.push({path:req.url,wave:at>=0&&body.toString('latin1',at+8,at+12)==='WAVE',channels:at>=0?body.readUInt16LE(at+22):0,rate:at>=0?body.readUInt32LE(at+24):0,form:body.toString('latin1').includes('name="response_format"')});
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({text:SAID}));});});
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const LAPTOP='http://127.0.0.1:'+server.address().port;
 const launch=audio=>chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+audio]});
 async function open(browser,opts={viewport:{width:1280,height:900}},settings={engine:'auto',laptopUrl:LAPTOP}){
  const ctx=await browser.newContext({...opts,permissions:['microphone']}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  const ready=()=>page.waitForFunction(()=>window.PersonalOSDictation&&window.PersonalOSWriting&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await ready();
  /* The day the app shows as today (its logical day: before the 06:30 day start, the calendar day before), at any
     hour the test runs. CI runs in UTC, so between midnight and 06:30 UTC the calendar date was a day ahead. */
  await page.evaluate(async ({t,s})=>{const app=stage2Test.app(),today=stage2Test.Kernel.deviceLogicalToday(stage2Test.repository.read('settings')?.dayStart);app.set('taxonomy',t);
   app.set('log:'+today,[{id:'gym-1',activityId:'gym',startTime:'10:00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:today+'T15:00:00.000Z',note:'Legs'},
    // priceSeen: logged today, so without it the $ would ask and its first click would answer instead of opening (v0.9.145).
    {id:'w-1',activityId:'writing',startTime:'11:00',durationMin:30,requestedDurationMin:30,locked:false,pending:false,cost:null,loggedAt:today+'T15:00:00.000Z',note:null,priceSeen:true}]);
   app.set('log-index',[today]);localStorage.setItem('pos:dictation:v1',JSON.stringify(s));await stage2Test.repository.flush();},{t:TAX,s:settings});
  await page.reload();await ready();await page.waitForTimeout(600);
  const state=()=>page.evaluate(()=>PersonalOSDictation.state);
  const until=want=>page.waitForFunction(w=>w.includes(PersonalOSDictation.state),[].concat(want),{timeout:15000});
  const kept=()=>page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('personal-os-dictation',1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>{const q=r.result.transaction('clips').objectStore('clips').count();q.onsuccess=()=>{ok(q.result);r.result.close();};};}));
  const setting=s=>page.evaluate(s=>localStorage.setItem('pos:dictation:v1',JSON.stringify({...JSON.parse(localStorage.getItem('pos:dictation:v1')||'{}'),...s})),s);
  /* Writing's note, written on its row (v0.9.129: no entry form has a note): the one open, or opened empty with a
     click on the row. */
  const newEntry=async()=>{const form=page.locator('#entryrow-w-1'),note=form.locator('.pos-row-note textarea');
   if(!await note.count()){const b=await form.locator('.pos-row-note').boundingBox();await page.mouse.click(b.x+b.width-8,b.y+b.height/2);await note.waitFor();await note.fill('');}
   return {form,note};};
  return {ctx,page,errors,state,until,kept,setting,newEntry,mic:page.locator('.pos-dict-mic')};}
 const say=async(t,ms=1300)=>{await t.mic.click();await t.until('recording');await t.page.waitForTimeout(ms);await t.page.getByRole('button',{name:'Done speaking: write it'}).click();};

 let browser=await launch(TONE);
 try{
  /* (1)-(4) On a laptop. */
  let t=await open(browser);const {page}=t;
  await page.locator('#entryrow-w-1 .pos-row-price').click();await page.getByRole('textbox',{name:'Amount'}).waitFor();await page.waitForTimeout(100);assert.equal(await t.state(),'hidden','no microphone in a number field (a price)');
  await page.keyboard.press('Escape');
  let {form,note}=await t.newEntry();
  await note.click();await t.mic.waitFor();
  // Inside the field, at its right end (checked in the page, once the microphone has settled).
  await page.waitForFunction(()=>{const f=document.activeElement.getBoundingClientRect(),m=document.querySelector('.pos-dict-mic')?.getBoundingClientRect();
   return m&&m.width&&m.right<=f.right+1&&m.right>=f.right-12&&m.top>=f.top-1&&m.bottom<=f.bottom+1;},null,{timeout:3000});
  // Safari's audio session, stood in: recording holds play-and-record even when a tap wakes the app's sounds; it is given back after.
  // Like Safari, the microphone is refused while the session is 'playback' (which every tap sets, src/audio.js).
  await page.evaluate(()=>{Object.defineProperty(navigator,'audioSession',{value:{type:'playback'},configurable:true});window.__asked=[];
   const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=c=>{__asked.push(navigator.audioSession.type);return navigator.audioSession.type==='playback'?Promise.reject(new DOMException('AudioSession category is not compatible with audio capture.','InvalidStateError')):real(c);};});
  await note.fill('Ring');await t.mic.click();await t.until('recording');
  await note.click();assert.equal(await page.evaluate(()=>navigator.audioSession.type),'play-and-record','an iPhone keeps recording through a tap');
  assert.equal(await page.evaluate(()=>document.activeElement?.placeholder),'Add a note','pressing the microphone keeps the cursor in the field');
  assert.ok(await page.evaluate(()=>PersonalOSWriting.active()),'Spirit waits while the owner speaks');
  assert.match(await page.locator('.pos-dict-time').textContent(),/^0:0\d$/);
  await page.waitForTimeout(1300);await page.getByRole('button',{name:'Done speaking: write it'}).click();await t.until('idle');
  assert.equal(await note.inputValue(),'Ring '+WRITTEN,'the words are written after what was typed, with a space');
  assert.equal(await page.evaluate(()=>navigator.audioSession.type),'playback','the audio session is given back');
  // A second recording right after (the ✓ tap set 'playback' again): it starts, in play-and-record, and gives the session back.
  await t.mic.click();await t.until('recording');await page.getByRole('button',{name:'Stop without writing'}).click();await t.until('idle');
  assert.deepEqual(await page.evaluate(()=>__asked),['play-and-record','play-and-record'],'the microphone is asked for in play-and-record, every time');
  assert.equal(await page.evaluate(()=>navigator.audioSession.type),'playback');
  assert.equal(heard.length,1);assert.deepEqual(heard[0],{path:'/v1/audio/transcriptions',wave:true,channels:1,rate:16000,form:true},'the computer gets a 16 kHz mono WAV');
  assert.equal(await page.evaluate(()=>PersonalOSDictation.last.where),'laptop');
  await page.keyboard.press('Enter');await note.waitFor({state:'detached'});
  await page.waitForFunction(w=>{const today=stage2Test.Kernel.deviceLogicalToday(stage2Test.repository.read('settings')?.dayStart);return (stage2Test.repository.read('log:'+today)||[]).some(e=>e.note==='Ring '+w);},WRITTEN);
  assert.equal(await t.kept(),0,'nothing is kept once written');
  console.log('PASS laptop: the microphone sits in the focused text field and writes what was said into an entry\'s note, which saves it');

  /* Long notes: a rich editor. Then ✕ and Escape write nothing. */
  const row=page.locator('[data-pos-day]').first().locator('div[style*="cursor: pointer"]').filter({hasText:'Exercise'}).first();
  await row.getByRole('button',{name:/Open editor/}).click();const ed=page.getByRole('textbox',{name:'Activity long notes'});await ed.waitFor();await ed.click();
  await page.keyboard.type('Squats');await t.mic.waitFor();await say(t);await t.until('idle');
  assert.equal((await ed.textContent()).trim(),'Squats '+WRITTEN,'long notes: written at the cursor');
  await page.waitForFunction(w=>{const today=stage2Test.Kernel.deviceLogicalToday(stage2Test.repository.read('settings')?.dayStart);return ((stage2Test.repository.read('log:'+today)||[]).find(e=>e.id==='gym-1')?.longNote?.text||'').includes(w);},WRITTEN,{timeout:8000});
  const n=heard.length;await t.mic.click();await t.until('recording');await page.getByRole('button',{name:'Stop without writing'}).click();await t.until('idle');
  await t.mic.click();await t.until('recording');await page.keyboard.press('Escape');await t.until('idle');
  await page.waitForTimeout(300);assert.equal(heard.length,n,'✕ and Escape send nothing');assert.equal((await ed.textContent()).trim(),'Squats '+WRITTEN);
  assert.ok(await ed.isVisible(),'Escape stopped the microphone, not the editor');
  console.log('PASS laptop: long notes get the words at the cursor; ✕ and Escape stop without writing; Spirit waited while speaking');
  const dialog=page.locator('.activity-note-editor');await dialog.getByRole('button',{name:'Close activity editor'}).click();await dialog.waitFor({state:'detached'});

  /* (5) The computer out of reach: kept, Try again; and across a reload. */
  await t.setting({engine:'laptop',laptopUrl:'http://127.0.0.1:9'});
  ({form,note}=await t.newEntry());await note.click();await say(t);await t.until('error');
  assert.match(await page.locator('.pos-dict-msg').textContent(),/^Not written: your computer cannot be reached\. The recording is kept\.$/);
  assert.equal(await t.kept(),1,'the recording is kept');
  await t.setting({laptopUrl:LAPTOP});await page.getByRole('button',{name:'Try again'}).click();await t.until('idle');
  assert.equal(await note.inputValue(),WRITTEN,'Try again writes it once the computer answers');assert.equal(await t.kept(),0);
  await note.fill('');await t.setting({laptopUrl:'http://127.0.0.1:9'});await say(t);await t.until('error');assert.equal(await t.kept(),1);
  await page.reload();await page.waitForFunction(()=>window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());await page.waitForTimeout(600);
  await t.setting({laptopUrl:LAPTOP});({form,note}=await t.newEntry());await note.click();await t.mic.waitFor();
  assert.match(await t.mic.getAttribute('aria-label'),/earlier recording is waiting/,'after a reload the microphone says a recording is waiting');
  await t.mic.click();await t.until('pending');assert.match(await page.locator('.pos-dict-msg').textContent(),/An earlier recording \(0:0\d\) was not written yet\./);
  await page.getByRole('button',{name:'Write it here'}).click();await t.until('idle');
  assert.equal(await note.inputValue(),WRITTEN,'the earlier recording is written here');assert.equal(await t.kept(),0);
  console.log('PASS laptop: with the computer out of reach the recording is kept, Try again writes it, and after a reload it can be written in any field');

  /* (6) This device's model: asked first. */
  await note.fill('');await t.setting({engine:'device'});await say(t);await t.until('ask');
  assert.match(await page.locator('.pos-dict-msg').textContent(),/The voice model for this device \(about 120 MB\) downloads once, then works offline\./);
  await page.getByRole('button',{name:'Not now'}).click();await t.until('error');assert.equal(await page.locator('.pos-dict-msg').textContent(),'Not written yet. The recording is kept.');
  assert.equal(await t.kept(),1);await page.getByRole('button',{name:'Discard'}).click();await t.until(['idle','hidden']);assert.equal(await t.kept(),0,'Discard forgets the recording');
  assert.equal(await note.inputValue(),'');
  console.log('PASS laptop: this device\'s model downloads only after the owner says yes; Discard forgets the recording');

  /* (8) Settings. */
  await page.keyboard.press('Escape');await page.evaluate(()=>PersonalOSSpirit.open('settings'));const card=page.locator('[data-pos-dictation-settings]');await card.waitFor();
  assert.equal(await card.locator('select').inputValue(),'device');await card.locator('select').selectOption('auto');
  await card.locator('input').fill(LAPTOP);await card.locator('input').press('Tab');await card.getByRole('button',{name:'Test connection'}).click();
  await card.getByText('Your computer answers at '+LAPTOP+'.').waitFor();
  assert.match(await card.locator('pre').textContent(),/whisper-server -m ~\/whisper\/ggml-large-v3-turbo\.bin -l auto/);
  await card.locator('select').selectOption('off');await page.getByRole('tab',{name:'Daily schedule'}).click();
  ({note}=await t.newEntry());await note.click();await page.waitForTimeout(150);assert.equal(await t.state(),'hidden','Off: no microphone');
  assert.deepEqual(JSON.parse(await page.evaluate(()=>localStorage.getItem('pos:dictation:v1'))).engine,'off');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS laptop: Spirit › Settings › Voice to text chooses the engine, tests the computer, shows the setup; Off hides the microphone');

  /* (9) Phone. */
  t=await open(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  ({note}=await t.newEntry());await note.tap();await t.mic.waitFor();
  assert.ok((await t.mic.boundingBox()).width>=34,'a bigger microphone for a finger');
  await t.mic.tap();await t.until('recording');
  assert.equal(await t.page.evaluate(()=>document.activeElement?.placeholder),'Add a note','a tap keeps the field focused, so the keyboard stays');
  await t.page.waitForTimeout(1300);await t.page.getByRole('button',{name:'Done speaking: write it'}).tap();await t.until('idle');
  assert.equal(await note.inputValue(),WRITTEN);assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS phone: a tap on the microphone keeps the keyboard and writes in the note');
 }finally{await browser.close();}

 /* (7) Silence. */
 browser=await launch(SILENCE);
 try{const t=await open(browser),n=heard.length;const {note}=await t.newEntry();await note.click();await say(t);await t.until('said');
  assert.equal(await t.page.locator('.pos-dict-msg').textContent(),'I did not hear anything.');await t.until('idle');
  assert.equal(heard.length,n,'silence is not sent');assert.equal(await note.inputValue(),'');assert.equal(await t.kept(),0);assert.deepEqual(t.errors,[]);
  console.log('PASS silence writes nothing and keeps nothing');
 }finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error('FAIL dictation:',e.message);server.close();process.exit(1);});
