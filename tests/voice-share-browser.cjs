// Kept speech shared between the owner's devices (v0.9.134), in the built app: a computer and a phone, the same
// deck, Kokoro stood in on the computer and never on the phone, and the owner's Supabase storage stood in (bucket
// pos-voice-clips, in memory, answering as Storage does). (1) The computer prepares and sends each piece once, as a
// 4-bit clip named <owner>/<key>.clip, signed in as the owner. (2) The phone, which has never downloaded Kokoro,
// takes them soon after it opens: every card ready, the line says they came from the computer. (3) Its session
// plays everything at once: no download question, Kokoro neither loaded nor run. (4) The phone set to another
// speed takes nothing, and says why. (5) Pieces no longer planned and older than two days are deleted from the
// server, once a day. (6) Without the bucket (migration 049 not applied) the computer says so. (7) Signed out:
// nothing is sent. (8) Sent as it is made (v0.9.151): a computer stopped half-way has already given the phone what it
// made, and the next run first sends what is left. A tab that Chrome had put to sleep says so.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const URL_='https://fixture.supabase.co',OWNER='11111111-1111-4111-8111-111111111111';
const DECK=['#separator:tab','#notetype:Cloze','#deck:Bio','The {{c1::mitochondria}} makes ATP.\tPowerhouse of the cell','Blood is pumped by the {{c1::heart}}.'].join('\n');
/* Storage, stood in: objects by name, with when each was added. */
const server={objects:new Map(),requests:[],bucket:true,cloud:null,hellos:[]};
async function storage(route){
 const req=route.request(),u=new URL(req.url()),p=decodeURIComponent(u.pathname),auth=req.headers()['authorization'];
 server.requests.push({method:req.method(),path:p,auth});
 const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 if(auth!=='Bearer owner-token')return json(400,{statusCode:'403',error:'Unauthorized',message:'invalid signature'});
 if(!server.bucket)return json(400,{statusCode:'404',error:'Bucket not found',message:'Bucket not found'});
 let m;
 if(req.method()==='POST'&&(m=/^\/storage\/v1\/object\/list\/pos-voice-clips$/.exec(p))){const b=JSON.parse(req.postData()||'{}');
  const names=[...server.objects.keys()].filter(n=>n.startsWith(b.prefix)).sort().slice(b.offset||0,(b.offset||0)+(b.limit||100));
  return json(200,names.map(n=>({name:n.slice(b.prefix.length),id:n,created_at:new Date(server.objects.get(n).at).toISOString(),metadata:{size:server.objects.get(n).bytes.length}})));}
 if(req.method()==='POST'&&(m=/^\/storage\/v1\/object\/pos-voice-clips\/(.+)$/.exec(p))){
  if(!m[1].startsWith(OWNER+'/'))return json(400,{statusCode:'403',error:'Unauthorized',message:'new row violates row-level security policy'});
  if(server.objects.has(m[1]))return json(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'});
  server.objects.set(m[1],{bytes:req.postDataBuffer(),type:req.headers()['content-type'],at:Date.now()});return json(200,{Key:'pos-voice-clips/'+m[1]});}
 if(req.method()==='GET'&&(m=/^\/storage\/v1\/object\/authenticated\/pos-voice-clips\/(.+)$/.exec(p))){const o=server.objects.get(m[1]);
  return o?route.fulfill({status:200,contentType:'application/octet-stream',body:o.bytes}):json(400,{statusCode:'404',error:'not_found',message:'Object not found'});}
 if(req.method()==='DELETE'&&/^\/storage\/v1\/object\/pos-voice-clips$/.test(p)){const b=JSON.parse(req.postData()||'{}'),gone=[];for(const n of b.prefixes||[])if(server.objects.delete(n))gone.push({name:n});return json(200,gone);}
 return json(400,{message:'unexpected '+req.method()+' '+p});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--autoplay-policy=no-user-gesture-required']});
 async function open(opts,{kokoro,signedIn=true,lab={}}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route(URL_+'/storage/v1/**',storage);await ctx.route(URL_+'/rest/v1/**',r=>r.fulfill({status:503,body:'{}'}));await ctx.route(URL_+'/rest/v1/rpc/pos_voice_work_v1',r=>{server.hellos.push(JSON.parse(r.request().postData()).p_request);return server.cloud?r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(server.cloud)}):r.fulfill({status:404,contentType:'application/json',body:'{"message":"no function"}'});});await ctx.route(URL_+'/auth/v1/**',r=>r.fulfill({status:503,body:'{}'}));
  await ctx.addInitScript(lab=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:300000,prepAfter:300,...lab}));localStorage.setItem('pos:busy:lab',JSON.stringify({holdMs:200}));},lab);
  await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&window.PersonalOSVoiceReview&&stage2Test.sync&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
  await page.evaluate(async({deck,kokoro,signedIn,url,owner})=>{
   const E=PersonalOSSpeech._test.Engine;window.__made=[];window.__loads=0;
   E.load=async p=>{__loads++;E.__ready=true;PersonalOSSpeech.save({modelReady:true});return 'wasm';};E.ready=()=>!!E.__ready;E.__ready=kokoro;
   E.run=async text=>{__made.push(text);await new Promise(r=>setTimeout(r,10));const n=4800,a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=0.3*Math.sin(i/7)*Math.sin(i/900);return {audio:a,rate:24000};};
   PersonalOSSpeech._test.Store.has=async()=>kokoro;PersonalOSSpeech.save({engine:'kokoro',modelReady:kokoro});PersonalOSVoiceReview.save({introduced:kokoro});
   /* Signed in as the owner (the sync itself is not under test: its server calls are refused). */
   if(signedIn){const t=stage2Test.sync.transport;t.config={url,key:'sb_publishable_fixture'};t.session={access_token:'owner-token',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:owner}};}
   await PersonalOSAnki.importText(deck);
   PersonalOSVoiceReview._test.hooks.transcribe=async()=>({text:''});},{deck:DECK,kokoro,signedIn,url:URL_,owner:OWNER});
  const line=page.locator('[data-pos-voice-ready]');
  const until=(re,timeout=15000)=>page.waitForFunction(r=>new RegExp(r).test(document.querySelector('[data-pos-voice-ready]')?.textContent||''),re.source,{timeout}).catch(async e=>{throw new Error(e.message.split('\n')[0]+' — the line says: '+await line.textContent().catch(()=>'(none)'));});
  return {ctx,page,errors,line,until,tick:()=>page.evaluate(()=>PersonalOSVoiceReview.prep.tick())};}
 const laptop={viewport:{width:1280,height:900}},phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 try{
  /* (1) The computer prepares and sends. */
  let c=await open(laptop,{kokoro:true});
  await c.page.getByRole('button',{name:'Anki',exact:true}).click();await c.until(/Voice ready: today 2 of 2 cards/);
  await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job,null,{timeout:15000});
  const made=await c.page.evaluate(()=>__made.slice()),names=[...server.objects.keys()];
  assert.equal(names.length,made.length,'each piece made was sent once: '+names.length+' of '+made.length);
  assert.ok(names.every(n=>new RegExp('^'+OWNER+'/[0-9a-f]{28}\\.clip$').test(n)),'named <owner>/<key>.clip');
  const one=server.objects.get(names[0]);assert.equal(one.type,'application/octet-stream');
  const clip=await c.page.evaluate(b=>{const u=stage2Test.Kernel.voiceClipUnpack(new Uint8Array(b));return {rate:u.rate,n:u.pcm.length};},[...one.bytes]);
  assert.deepEqual(clip,{rate:24000,n:4800},'a whole 4-bit clip');assert.equal(one.bytes.length,12+2400,'a quarter of 16-bit sound');
  assert.ok(server.requests.every(r=>r.auth==='Bearer owner-token'),'every request as the owner');
  /* Sent once: a second look sends nothing more. */
  const posts=()=>server.requests.filter(r=>r.method==='POST'&&!r.path.includes('/list/')).length,before=posts();
  await c.page.evaluate(()=>{PersonalOSVoiceReview.prep.share.upAt=0;});await c.tick();await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);
  assert.equal(posts(),before,'nothing is sent twice');
  console.log('PASS computer: prepares each card and sends each piece once, as a 4-bit clip named <owner>/<key>.clip, as the owner');

  /* (2) The phone, which never downloaded Kokoro, takes them when it shows (as when it is opened in the morning). */
  let p=await open(phone,{kokoro:false});
  await p.page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await p.page.waitForFunction(()=>PersonalOSVoiceReview.prep.share?.got>0&&!PersonalOSVoiceReview.prep.job,null,{timeout:15000});
  await p.page.getByRole('button',{name:'Anki',exact:true}).click();
  await p.until(/^🎧Voice ready: today 2 of 2 cards, tomorrow 0 of 0, the day after 0 of 0\./);
  assert.match(await p.line.textContent(),new RegExp(made.length+' pieces of speech came from your computer\\.'));
  assert.deepEqual(await p.page.evaluate(()=>[__made.length,__loads,PersonalOSSpeech.settings().modelReady]),[0,0,false],'the phone made nothing and has no Kokoro');
  console.log('PASS phone: takes what the computer prepared soon after it opens, with no Kokoro; the line says so');

  /* (3) The phone's session: everything at once, no question, no Kokoro. */
  await p.page.evaluate(()=>{window.__spoken=[];PersonalOSVoiceReview._test.hooks.speak=async text=>{__spoken.push(text);await PersonalOSSpeech.speak(text,{onState:st=>{if(st==='ask')__spoken.push('ASKED');}});};});
  const tab=p.page.getByRole('tabpanel',{name:'Anki'});await tab.getByRole('button',{name:'Study Bio'}).tap();await tab.locator('.ak-review').waitFor();
  await tab.getByRole('button',{name:'🎧 Voice'}).tap();
  for(let i=0;i<2;i++){await p.page.waitForFunction(()=>PersonalOSVoiceReview.state?.stage==='answer'&&!PersonalOSVoiceReview.state.speaking,null,{timeout:15000});
   const q=await p.page.evaluate(()=>__spoken.at(-1));await p.page.evaluate(w=>PersonalOSVoiceReview._test.piece(w),/ATP/.test(q)?'mitochondria, done':'heart, done');
   await p.page.waitForFunction(()=>PersonalOSVoiceReview.state?.stage==='rate'&&!PersonalOSVoiceReview.state.speaking);await p.page.evaluate(()=>PersonalOSVoiceReview._test.piece('easy'));
   await p.page.waitForFunction(n=>PersonalOSAnki.Session.active?.done>n||!PersonalOSVoiceReview.active,i);}
  await p.page.waitForFunction(()=>!PersonalOSVoiceReview.active,null,{timeout:15000});
  const spoken=await p.page.evaluate(()=>__spoken.slice());
  assert.ok(spoken.includes('Review by voice. After each question, say “done”, or tap the screen, and I will read the answer. Then rate it: again, hard, good, or easy. Say “read again” to hear it once more.')&&spoken.includes('The mitochondria makes ATP.')&&spoken.includes('Done for now.'),JSON.stringify(spoken));
  assert.ok(!spoken.includes('ASKED'),'no download question');
  assert.deepEqual(await p.page.evaluate(()=>[__made.length,__loads,PersonalOSSpeech.last.engine,PersonalOSSpeech.last.kept===PersonalOSSpeech.last.pieces]),[0,0,'kokoro',true],'all from the store, in Kokoro\'s voice, Kokoro never loaded');
  assert.deepEqual(p.errors,[]);await p.ctx.close();
  console.log('PASS phone: the whole session (the first instructions too) plays from what the computer sent: no question, Kokoro never loaded');

  /* (4) The phone at another speed: nothing matches, and it says why. */
  p=await open(phone,{kokoro:false});
  await p.page.evaluate(()=>{PersonalOSSpeech.save({speed:1.25});PersonalOSVoiceReview.save({introduced:true});});
  for(let i=0;i<20;i++)server.objects.set(OWNER+'/'+(i.toString(16).padStart(28,'a')).slice(-28)+'.clip',{bytes:Buffer.alloc(16),at:Date.now()});
  await p.page.getByRole('button',{name:'Anki',exact:true}).click();
  await p.until(/prepared with another voice, speed or read-back/);
  assert.deepEqual(await p.page.evaluate(()=>__made.length),0);await p.ctx.close();
  console.log('PASS phone at another speed: takes nothing and says the devices must read alike');

  /* (5) Once a day, pieces no longer planned and older than two days are deleted from the server. */
  const stale=OWNER+'/'+'b'.repeat(28)+'.clip',fresh=OWNER+'/'+'c'.repeat(28)+'.clip';
  server.objects.set(stale,{bytes:Buffer.alloc(16),at:Date.now()-3*864e5});server.objects.set(fresh,{bytes:Buffer.alloc(16),at:Date.now()});
  const planned=[...server.objects.keys()].filter(n=>!/aaaa|bbbb|cccc/.test(n));
  /* All recorded three days ago, and no card due now: a card's recording stays while the card does (v0.9.156). */
  for(const n of planned)server.objects.get(n).at=Date.now()-3*864e5;
  await c.page.evaluate(()=>{const P=PersonalOSVoiceReview.prep,plan=P.plan.bind(P);P.plan=()=>({...plan(),cards:[]});localStorage.removeItem('pos:voice-share:pruned');PersonalOSVoiceReview.prep.share.upAt=0;});await c.tick();await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);
  assert.ok(!server.objects.has(stale)&&server.objects.has(fresh),'the stale piece deleted, the recent one kept');
  assert.ok(planned.every(n=>server.objects.has(n)),'every card\'s pieces kept, due or not');
  const deletes=server.requests.filter(r=>r.method==='DELETE').length;
  await c.page.evaluate(()=>{PersonalOSVoiceReview.prep.share.upAt=0;});await c.tick();await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);
  assert.equal(server.requests.filter(r=>r.method==='DELETE').length,deletes,'once a day');
  console.log('PASS computer: once a day, pieces no card says any more, older than two days, are deleted from the server; what is recorded for a card stays, due or not');

  /* (6) Without the bucket: the computer says what the server needs. */
  server.bucket=false;await c.page.evaluate(()=>{const C=PersonalOSSpeech._test.Clips;return C.mark([...C.recent.keys()],{shared:false});});
  await c.page.evaluate(()=>{PersonalOSVoiceReview.prep.share.upAt=0;});await c.tick();
  await c.until(/the server needs migration 049/);server.bucket=true;
  assert.deepEqual(c.errors,[]);await c.ctx.close();
  console.log('PASS computer: without the bucket, the line says the server needs migration 049');

  /* (7) Signed out: nothing sent. */
  const n=server.requests.length;c=await open(laptop,{kokoro:true,signedIn:false});
  await c.page.getByRole('button',{name:'Anki',exact:true}).click();await c.until(/today 2 of 2 cards/);await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);
  assert.equal(server.requests.length,n,'no request to the server');assert.deepEqual(c.errors,[]);await c.ctx.close();
  console.log('PASS signed out: prepared here, nothing sent');

  /* (8) Stopped half-way. */
  server.objects.clear();c=await open(laptop,{kokoro:true,lab:{prepBatch:2}});
  await c.page.evaluate(()=>{const E=PersonalOSSpeech._test.Engine,run=E.run;let n=0;E.run=async text=>{if(/ATP|heart|blank/.test(text)&&++n>3)await new Promise(r=>{window.__go=r;});return run(text);};
   PersonalOSVoiceReview.prep.tick();});
  await c.page.waitForFunction(()=>window.__go,null,{timeout:15000});const half=server.objects.size,have=await c.page.evaluate(()=>__made.length);
  assert.ok(half>=have-1&&half>=2,'sent while the rest is still to be made: '+half+' of '+have);
  /* What fails to go is kept for the next run, which sends it before making anything. */
  await c.page.evaluate(()=>{Object.defineProperty(document,'wasDiscarded',{value:true,configurable:true});__go();});await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job,null,{timeout:15000});
  assert.ok(server.objects.size>half,'and the rest at the end');const whole=server.objects.size,lost=[...server.objects.keys()].slice(0,2);
  lost.forEach(n=>server.objects.delete(n));await c.page.evaluate(async names=>{await PersonalOSSpeech._test.Clips.mark(names.map(n=>n.split('/')[1].replace('.clip','')),{shared:false});PersonalOSVoiceReview.prep.share.upAt=0;__made.length=0;},lost);
  await c.tick();await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);assert.deepEqual([server.objects.size,await c.page.evaluate(()=>__made.length)],[whole,0],'only what is not there is sent, nothing made again');
  await c.page.getByRole('button',{name:'Anki',exact:true}).click();await c.until(/Chrome had put this tab to sleep.*pin the tab: right-click it, then Pin\./);
  assert.deepEqual(c.errors,[]);await c.ctx.close();
  console.log(`PASS computer: what is made is sent as it goes (${half} pieces there while the rest was still to be made); a tab Chrome had put to sleep says how to keep it awake`);

  /* (9) The cloud makes it (v0.9.157): a computer leaves the rest to it while it looks every hour, unless told to Start. */
  server.objects.clear();server.hellos.length=0;server.cloud={lookedAt:new Date(Date.now()-20*60e3).toISOString(),doneAt:null,stopped:null};
  c=await open(laptop,{kokoro:true});await c.page.getByRole('button',{name:'Anki',exact:true}).click();
  await c.until(/today 0 of 2 cards.*The rest is being made in the cloud, which looks every hour \(last at \d+:\d\d [AP]M\)/);assert.equal(await c.page.evaluate(()=>__made.length),0,'nothing made here');
  assert.deepEqual(server.hellos[0],{protocolVersion:'1',action:'hello',prefs:{voice:'af_heart',speed:'1',timeZone:'America/New_York',readBack:'sentence',code:'done'}},'it is told what this account uses');
  await c.page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);await c.line.getByRole('button',{name:'▶ Start'}).click();await c.until(/today 2 of 2 cards/);
  assert.deepEqual(c.errors,[]);await c.ctx.close();
  server.objects.clear();server.cloud.lookedAt=new Date(Date.now()-5*3600e3).toISOString();c=await open(laptop,{kokoro:true});await c.page.getByRole('button',{name:'Anki',exact:true}).click();await c.until(/today 2 of 2 cards/);
  assert.deepEqual(c.errors,[]);await c.ctx.close();
  console.log('PASS the cloud makes it: a computer leaves the rest to it and says so, Start makes it here now; not heard from for five hours, the computer makes it again');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL voice-share:',e.message);process.exit(1);});
