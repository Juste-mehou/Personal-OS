// The speech a phone keeps (v0.9.150), in the built app, with the owner's storage stood in (as in voice-share) and a
// stand-in for Kokoro. On 2026-12-16 the owner's phone held none of the morning deck's speech when he reviewed it: it
// had taken the morning deck first, then 1,600 pieces for the other decks, and to make room deleted the oldest.
// (1) With room for only some of what is planned, the deck that comes first stays, whole, and looking again takes
// nothing again. (2) Speech kept as 16-bit sound by an older version is packed to a quarter, once, and still plays;
// nothing is left out then. (3) The phone loses its connection to its storage while the app is away: the cards are
// still found. (4) A card whose speech the server has and the phone lacks is taken when it comes on the screen: its
// dot pulses, then fills. One nobody has: a hollow dot, and the phone reads it with its own voice, without Kokoro.
// (5) The line says when the computer has sent nothing for days. (6) A review started at once, before the phone
// looked: what is missing comes during the review. (7) On a computer, a piece that never gets an answer (a graphics
// chip lost in sleep) does not hold the others, and is made the next time. (8) A kept clip the browser can no longer
// read (it comes back empty, as 16 did on the owner's laptop, v0.9.151) does not end the count or the sweep: it is
// removed, and its card made again.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const URL_='https://fixture.supabase.co',OWNER='11111111-1111-4111-8111-111111111111',DAY=864e5;
const MORNING=['The {{c1::mitochondria}} makes ATP.','Blood is pumped by the {{c1::heart}}.','Water is {{c1::H2O}}.'];
const OTHER=Array.from({length:20},(_,i)=>`Fact number ${i+1} of the other deck is {{c1::answer ${i+1}}}.`);
const text=(deck,notes)=>['#separator:tab','#notetype:Cloze','#deck:'+deck,...notes].join('\n');
const server={objects:new Map(),gets:0,hold:0};
async function storage(route){
 const req=route.request(),p=decodeURIComponent(new URL(req.url()).pathname),json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});let m;
 if(/\/object\/list\/pos-voice-clips$/.test(p)){const b=JSON.parse(req.postData()||'{}');return json(200,b.offset?[]:[...server.objects].map(([k,o])=>({name:k+'.clip',id:k,created_at:new Date(o.at).toISOString(),metadata:{size:o.bytes.length}})));}
 if(req.method()==='GET'&&(m=/\/([0-9a-f]{28})\.clip$/.exec(p))){server.gets++;const o=server.objects.get(m[1]);if(server.hold)await new Promise(r=>setTimeout(r,server.hold));return o?route.fulfill({status:200,contentType:'application/octet-stream',body:o.bytes}):json(400,{statusCode:'404',error:'not_found',message:'Object not found'});}
 return json(200,[]);}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 const phone={viewport:{width:430,height:860},isMobile:true,hasTouch:true};
 async function open(opts,{lab={},speechLab=null,decks=[['00 - Morning',MORNING],['Zoo',OTHER]],signedIn=true,modelReady=false}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route(URL_+'/storage/v1/**',storage);await ctx.route(URL_+'/rest/v1/**',r=>r.fulfill({status:503,body:'{}'}));await ctx.route(URL_+'/auth/v1/**',r=>r.fulfill({status:503,body:'{}'}));
  await ctx.addInitScript(([lab,sl])=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:9e6,prepEvery:9e6,prepAfter:9e6,prepAfterBusy:9e6,...lab}));localStorage.setItem('pos:busy:lab',JSON.stringify({holdMs:200}));if(sl)localStorage.setItem('pos:speech:lab',JSON.stringify(sl));},[lab,speechLab]);
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&stage2Test.sync&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({texts,signedIn,modelReady,url,owner})=>{
   const E=PersonalOSSpeech._test.Engine;window.__made=[];window.__loads=0;E.load=async()=>{__loads++;E.__ready=true;return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=modelReady;
   window.__tone=n=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.3*Math.sin(i/7);return a;};
   E.run=async text=>{__made.push(text);return {audio:__tone(4800),rate:24000};};PersonalOSSpeech._test.Store.has=async()=>true;
   PersonalOSSpeech.save({engine:'kokoro',modelReady:true});PersonalOSVoiceReview.save({introduced:true});
   /* The phone's own voice. */
   window.__own=[];Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[{name:'Samantha',lang:'en-US',localService:true,default:true}],speak(u){if(u.text.trim())__own.push(u.text);setTimeout(()=>u.onend?.(),40);},cancel(){}}});window.SpeechSynthesisUtterance=class{constructor(t){this.text=t;}};
   if(signedIn){const t=stage2Test.sync.transport;t.config={url,key:'sb_publishable_fixture'};t.session={access_token:'owner-token',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:owner}};}
   for(const t of texts)await PersonalOSAnki.importText(t);
   window.__said=[];const hooks=PersonalOSVoiceReview._test.hooks;hooks.transcribe=async()=>({text:''});hooks.speak=async(text,opts)=>{const out=await PersonalOSSpeech.speak(text,opts);__said.push({text,...out});return out;};
   /* Which cards of a deck are wholly kept. */
   window.__kept=async name=>{const m=PersonalOSAnki.model(),d=m.decks.find(d=>d.name===name).id,out=[];for(const c of m.cards.filter(c=>c.deckId===d)){const v=stage2Test.Kernel.voiceCard(m.notes.get(c.noteId).text,c.ord,'');out.push((await PersonalOSSpeech.kept([v.front,v.sentence])).every(Boolean));}return out.filter(Boolean).length+'/'+out.length;};
  },{texts:decks.map(([d,n])=>text(d,n)),signedIn,modelReady,url:URL_,owner:OWNER});
  const tab=page.getByRole('tabpanel',{name:'Anki'});
  return {ctx,page,errors,tab,anki:()=>page.getByRole('button',{name:'Anki',exact:true}).click(),
   look:async()=>{await page.evaluate(async()=>{const P=PersonalOSVoiceReview.prep;await P.start();});await page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);},
   kept:name=>page.evaluate(n=>__kept(n),name),study:async name=>{await tab.getByRole('button',{name:'Study '+name}).click();await tab.locator('.ak-review').waitFor();},
   stage:w=>page.waitForFunction(w=>{const s=PersonalOSVoiceReview.state;return s&&s.stage===w&&!s.speaking;},w,{timeout:20000}),dot:()=>page.evaluate(()=>document.querySelector('.vr-mark')?.dataset.state)};}
 try{
  /* What the computer made: every piece of both decks and the phrases, on the server. */
  let t=await open(phone,{signedIn:false});
  const made=await t.page.evaluate(()=>{const S=PersonalOSSpeech,out=[],seen=new Set();const add=x=>{for(const p of S.pieces(x)){const k=S._test.clipKey(p,'af_heart',1);if(!seen.has(k)){seen.add(k);out.push([k,[...stage2Test.Kernel.voiceClipPack(Int16Array.from(__tone(4800),v=>Math.round(v*32767)),24000)],p]);}}};
   for(const x of PersonalOSVoiceReview.prep.fixed())add(x);for(const n of PersonalOSAnki.model().notes.values()){const c=stage2Test.Kernel.voiceCard(n.text,1,'');add(c.front);add(c.sentence);}return out;});
  await t.ctx.close();const keyOf=p=>made.find(x=>x[2]===p)[0],put=(at=Date.now())=>{server.objects.clear();for(const [k,b] of made)server.objects.set(k,{bytes:Buffer.from(b),at});};put();
  const clip=made[0][1].length,fixed=made.findIndex(x=>/mitochondria|ATP/.test(x[2]));

  /* (1) Room for the phrases and about a third of the cards. */
  t=await open(phone,{speechLab:{storeMb:clip*(fixed+16)/1e6}});await t.anki();await t.look();
  assert.equal(await t.kept('00 - Morning'),'3/3','the deck that comes first is whole');
  const some=await t.kept('Zoo');assert.ok(!/^(0|20)\//.test(some),'and as much of the rest as fits: '+some);
  server.gets=0;await t.look();await t.look();assert.equal(server.gets,0,'looking again takes nothing again');assert.equal(await t.kept('00 - Morning'),'3/3');
  /* Something else heard fills the room: the plan stays. */
  await t.page.evaluate(async()=>{await PersonalOSSpeech.prepare(Array.from({length:30},(_,i)=>`A long note read aloud, part ${i}.`));await PersonalOSSpeech._test.Clips.sweep();});
  assert.equal(await t.kept('00 - Morning'),'3/3','other speech goes before what is planned');assert.equal(await t.kept('Zoo'),some);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log(`PASS with room for only part of the plan, the first deck is kept whole (3 of 3, and ${some} of the other), and nothing is taken twice`);

  /* (2) Kept as 16-bit sound before. */
  t=await open(phone);await t.anki();
  await t.page.evaluate(async()=>{const C=PersonalOSSpeech._test.Clips,S=PersonalOSSpeech;for(const n of PersonalOSAnki.model().notes.values()){const c=stage2Test.Kernel.voiceCard(n.text,1,'');for(const p of [...S.pieces(c.front),...S.pieces(c.sentence)]){const pcm=Int16Array.from(__tone(4800),v=>Math.round(v*32767));await C.tx('readwrite',st=>st.put({key:S._test.clipKey(p,'af_heart',1),text:p,voice:'af_heart',speed:1,rate:24000,format:'pcm16',pcm:pcm.buffer,bytes:pcm.byteLength,seconds:.2,madeAt:Date.now(),usedAt:Date.now(),fixed:false,from:'device'}));}}});
  const was=await t.page.evaluate(()=>PersonalOSSpeech.clipStats());server.gets=0;await t.look();const is=await t.page.evaluate(()=>PersonalOSSpeech.clipStats());
  assert.equal(server.gets,fixed,'only the phrases had to come');assert.ok((is.bytes-fixed*clip)/was.bytes<0.26,'a quarter of the room: '+JSON.stringify([was,is]));
  assert.ok(await t.page.evaluate(async()=>{const C=PersonalOSSpeech._test.Clips;for(const k of await C.keys())if((await C.peek(k)).format!=='ima4')return false;return localStorage.getItem('pos:speech:packed')==='1';}),'every piece packed, once');
  assert.equal(await t.kept('Zoo'),'20/20');

  /* (3) The storage connection lost while the app was away. */
  await t.page.evaluate(async()=>{const C=PersonalOSSpeech._test.Clips;C.recent.clear();(await C.open()).close();});
  const heard=await t.page.evaluate(()=>PersonalOSSpeech.speak('The mitochondria makes ATP.',{live:true}));
  assert.deepEqual([heard.end,heard.voice,await t.page.evaluate(()=>[PersonalOSSpeech.last.kept,__made.length,__loads].join())],['done','kokoro','1,0,0'],'found again in the store, and played');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS speech kept by an older version is packed to a quarter once and still plays, also after the phone lost its connection to its storage');

  /* (4) The card on the screen. (5) The computer has been quiet for five days. */
  put(Date.now()-5*DAY);server.objects.delete(keyOf('Water is blank.'));
  t=await open(phone);await t.anki();server.hold=700;await t.study('00 - Morning');
  assert.equal(await t.dot(),'getting','the dot pulses while the card\'s voice comes');await t.page.waitForFunction(()=>document.querySelector('.vr-mark').dataset.state==='ready');server.hold=0;
  assert.equal(await t.tab.locator('.vr-mark').getAttribute('aria-label'),'Voice ready');
  for(let i=0;i<3;i++){const c=await t.page.evaluate(()=>PersonalOSAnki.model().notes.get(PersonalOSAnki.Session.active.current.noteId).text);if(/Water/.test(c))break;await t.page.evaluate(()=>{PersonalOSAnki.ui.reveal();PersonalOSAnki.ui.answer(4);});}
  await t.page.waitForFunction(()=>document.querySelector('.vr-mark').dataset.state==='none');assert.match(await t.tab.locator('.vr-mark').getAttribute('aria-label'),/No recording of this card here yet/);
  await t.tab.getByRole('button',{name:'🎧 Voice'}).tap();await t.stage('answer');
  assert.deepEqual(await t.page.evaluate(()=>[__said.some(x=>x.voice==='system'),__own.length,__made.length,__loads]),[false,0,0,0],'never read by the phone\'s own voice; Kokoro neither loaded nor run');
  assert.match(await t.tab.locator('.vr-problem').textContent(),/No recording of this card yet: read it on the screen/);
  await t.page.evaluate(()=>PersonalOSVoiceReview._test.piece('final answer'));await t.stage('rate');assert.deepEqual(await t.page.evaluate(()=>[__said.at(-1).voice,__said.at(-1).text]),['kokoro','Water is H2O.'],'its answer, which the server has, in the usual voice');
  await t.tab.getByRole('button',{name:'Stop review by voice'}).tap();await t.page.evaluate(()=>{PersonalOSSpeech._test.Engine.__ready=false;PersonalOSSpeech.save({modelReady:false});});
  await t.tab.getByRole('button',{name:'Decks',exact:true}).last().click();await t.look();
  const line=await t.page.locator('[data-pos-voice-ready]').textContent();
  assert.match(line,/1 of today’s cards has no voice yet, and your computer last sent some on [A-Z][a-z]{2}, [A-Z][a-z]{2} \d+\. Leave the OS open there/,line);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS the card on the screen: its dot pulses while its voice comes, then fills; hollow when nobody has it, and it is then read by eye, never in the phone\'s own voice; the line says since when the computer has been quiet');

  /* (6) A review started before the phone looked. */
  put();t=await open(phone,{lab:{prepFirst:200}});await t.anki();await t.study('Zoo');await t.tab.getByRole('button',{name:'🎧 Voice'}).tap();await t.stage('answer');
  await t.page.waitForFunction(async()=>await __kept('Zoo')==='20/20'&&await __kept('00 - Morning')==='3/3',null,{timeout:20000,polling:300});
  assert.ok(await t.page.evaluate(()=>PersonalOSVoiceReview.active&&!__made.length),'during the review, and nothing made here');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS a review started at once: what the phone lacks comes during the review');

  /* (7) A computer whose voice never answers for one piece. */
  t=await open({viewport:{width:1280,height:900}},{signedIn:false,modelReady:true,decks:[['00 - Morning',MORNING]],speechLab:{limitMs:500}});await t.anki();
  await t.page.evaluate(()=>{const E=PersonalOSSpeech._test.Engine,run=E.run;window.__stuck=0;E.run=text=>/heart/.test(text)&&!window.__well?(__stuck++,new Promise(()=>{})):run(text);});
  await t.look();assert.equal(await t.kept('00 - Morning'),'2/3','the others are made');assert.equal(await t.page.evaluate(()=>__stuck),1);
  await t.page.evaluate(()=>{window.__well=true;});await t.look();assert.equal(await t.kept('00 - Morning'),'3/3','and that one the next time');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS computer: a piece that never gets an answer holds nothing else and is made the next time');

  /* (8) A clip that cannot be read. */
  t=await open({viewport:{width:1280,height:900}},{signedIn:false,modelReady:true,decks:[['00 - Morning',MORNING]]});await t.anki();await t.look();assert.equal(await t.kept('00 - Morning'),'3/3');
  const bad=await t.page.evaluate(async()=>{const C=PersonalOSSpeech._test.Clips,key=PersonalOSSpeech._test.clipKey('Water is H2O.','af_heart',1),V=Object.getOwnPropertyDescriptor(IDBCursorWithValue.prototype,'value'),R=Object.getOwnPropertyDescriptor(IDBRequest.prototype,'result');
   let gone=false;const del=IDBObjectStore.prototype.delete;IDBObjectStore.prototype.delete=function(k){if(k===key)gone=true;return del.call(this,k);};
   Object.defineProperty(IDBCursorWithValue.prototype,'value',{configurable:true,get(){const v=V.get.call(this);return !gone&&v?.key===key?null:v;}});
   C.recent.clear();C.mended=null;__made.length=0;const first=await C.stats(),keys=await C.keys();return {count:first.count,keys:keys.size,has:keys.has(key),gone};});
  assert.deepEqual([bad.gone,bad.has,bad.count===bad.keys&&bad.count>5],[true,false,true],'the others are counted, the broken one removed: '+JSON.stringify(bad));
  await t.page.evaluate(()=>PersonalOSVoiceReview.prep.tick());await t.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job&&__made.length,null,{timeout:8000});assert.deepEqual([await t.kept('00 - Morning'),await t.page.evaluate(()=>__made)],['3/3',['Water is H2O.']],'and made again');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  console.log('PASS a kept clip that can no longer be read is removed and made again, and the rest of the store is counted');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-keep:',e.message);process.exit(1);});
