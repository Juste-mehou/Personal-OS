// The models on an iPhone (v0.9.130). On iOS 26, ONNX Runtime's asyncify build (which transformers.js picks on Safari
// 26) makes Safari's memory grow until iOS reloads the page; the owner's iPhone did so loading Whisper. On WebKit (every
// iPhone browser, Safari on a Mac) both models load ONNX Runtime's plain build on the processor. (1) WebKit is told
// apart from Chrome by the user agent. (2) Whisper and Kokoro are loaded with plain on WebKit, not elsewhere, and on
// WebKit Kokoro's size is the processor model's. (3) A load that stopped the page leaves a mark: the next question
// before a download says so, and a load that ends well clears it. The real models on the plain build are checked by
// tests/voice-review-lab.cjs with SPEECH_UA=iphone.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const UA={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1',
 iphoneChrome:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1',
 macSafari:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15',
 macChrome:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 async function open(ua,init){const ctx=await browser.newContext({userAgent:ua,viewport:{width:390,height:844}}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(init)await page.addInitScript(init);await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
  await page.waitForFunction(()=>window.PersonalOSSpeech&&window.PersonalOSDictation&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());return {ctx,page,errors};}
 try{
  /* (1) and (2). */
  for(const [name,ua,want] of [['iPhone Safari',UA.iphone,true],['iPhone Chrome (WebKit too)',UA.iphoneChrome,true],['Mac Safari',UA.macSafari,true],['Mac Chrome',UA.macChrome,false]]){
   const t=await open(ua);
   const got=await t.page.evaluate(async()=>{const out={webkit:PersonalOSSpeech.webkit(),mb:(await PersonalOSSpeech._test.plan()).mb};
    /* Capture what each engine is asked to load, without loading. */
    const S=PersonalOSSpeech._test.Engine;S.start=()=>{S.page={};};S.call=async(op,args)=>{if(op==='load')out.kokoro=args[0].plain;return 'wasm';};await S.load();
    const W=PersonalOSDictation._test.Engine;W.start=()=>{W.page={};};W.call=async(op,args)=>{if(op==='load')out.whisper=args[0].plain;return 'wasm';};await W.load();
    return out;});
   assert.equal(got.webkit,want,name+': WebKit');assert.equal(got.kokoro,want,name+': Kokoro on the plain build');assert.equal(got.whisper,want,name+': Whisper on the plain build');
   if(want)assert.equal(got.mb,92,name+': the processor model, not the graphics chip\'s');
   assert.deepEqual(t.errors,[]);await t.ctx.close();}
  console.log('PASS WebKit (iPhone Safari and Chrome, Mac Safari) loads the plain runtime on the processor; Chrome on a Mac does not');
  /* (3) A load that stopped the page. */
  let t=await open(UA.iphone,()=>{localStorage.setItem('pos:model-loading:whisper',JSON.stringify({at:Date.now(),plain:false}));localStorage.setItem('pos:dictation:v1',JSON.stringify({engine:'device'}));});
  const note=await t.page.evaluate(()=>({mark:localStorage.getItem('pos:model-loading:whisper'),last:PersonalOSDictation.settings().lastStop,note:PersonalOSDictation.stopNote()}));
  assert.equal(note.mark,null,'the mark is read once and removed');assert.ok(note.last&&note.last.plain===false);
  assert.match(note.note,/Last time, loading it stopped the page; it now loads the lighter way\./);
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  t=await open(UA.iphone,()=>{localStorage.setItem('pos:model-loading:kokoro',JSON.stringify({at:Date.now(),plain:true}));});
  assert.match(await t.page.evaluate(()=>PersonalOSSpeech.stopNote()),/this device may not have the memory for it/,'stopped even on the plain build: said plainly');
  /* A load that ends well clears the note. */
  await t.page.evaluate(async()=>{const S=PersonalOSSpeech._test.Engine;S.start=()=>{S.page={};};S.call=async()=>'wasm';await S.load();});
  assert.equal(await t.page.evaluate(()=>PersonalOSSpeech.stopNote()),'');
  assert.equal(await t.page.evaluate(()=>localStorage.getItem('pos:model-loading:kokoro')),null,'no mark left after a load');
  assert.deepEqual(t.errors,[]);await t.ctx.close();
  /* An old mark (more than six hours) is not news. */
  t=await open(UA.iphone,()=>{localStorage.setItem('pos:model-loading:whisper',JSON.stringify({at:Date.now()-7*3600e3,plain:false}));});
  assert.equal(await t.page.evaluate(()=>PersonalOSDictation.stopNote()),'');await t.ctx.close();
  console.log('PASS a load that stopped the page is said before the next download, and cleared by a load that ends well');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL ios-runtime:',e.message);process.exit(1);});
