// Typing in an entry while the clock runs (assessment, not pass/fail; v0.9.111). A year of entries
// with notes and 3,000 Anki records; today has an entry happening now with the clock running for it
// (⏳▶ on). Types into an existing entry's quick note (on its row since v0.9.125) and its long notes (Open editor),
// with the clock running and then stopped, at laptop speed and with the CPU 4x slower ("phone"), and
// prints per run: keys slower than one frame from key to paint, long tasks, whole-workspace copies
// (repository.snapshot), recovery-draft writes and commits. LOAF=1 adds long-animation-frame scripts.
//   CHROMIUM_PATH=... node tests/editor-typing-latency.cjs        (needs `npm run build -- --test`)
const path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const TAX=[node('work','Work','work',0,node('writing','Writing','work',1),node('deep','Deep work','work',1)),node('self','Self','self',0,node('gym','Exercise','self',1),node('read','Reading','self',1)),node('rel','Relationships','rel',0,node('spirit','With Spirit','rel',1)),node('overhead','Overhead','overhead',0)];
const TODAY='2026-11-10';
const pct=(a,q)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))];};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 const only=process.env.ONLY;
 try{
  for(const [device,rate] of [['laptop',1],['phone (CPU 4x)',4]]){
   if(only&&!device.startsWith(only))continue;
   const ctx=await browser.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'}),page=await ctx.newPage();
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install({time:new Date(TODAY+'T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));
   await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.evaluate(async ({t,today})=>{const app=stage2Test.app();app.set('taxonomy',t);const days=[];const acts=['writing','deep','gym','read','spirit'];
    const base=new Date(today+'T12:00:00');
    for(let i=364;i>=0;i--){const d=new Date(base);d.setDate(d.getDate()-i);const key=d.toISOString().slice(0,10);days.push(key);const rows=[];
     for(let k=0;k<8;k++){if(key===today&&k>=5)break;rows.push({id:key+'-'+k,activityId:acts[k%5],startTime:String(8+k).padStart(2,'0')+':00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note:'Worked on the thing number '+k+' and it went reasonably well, with a long note of the kind one writes at the end of the day '+i});}
     app.set('log:'+key,rows);}
    app.set('log-index',days);await stage2Test.repository.flush();
    /* 3,000 Anki records, as in tests/sync-latency.cjs */
    const A=PersonalOSAnki;const patch={meta:{crt:1580612400,rollover:4,creationOffset:-60,learnAhead:1200,currentDeck:'1',importedAt:Date.now(),source:'anki'},'deck:1':{name:'Default',presetId:'1',description:'',created:1},'preset:1':{name:'Default',learnSteps:[1,10],relearnSteps:[10],newPerDay:20,reviewsPerDay:200,initialEase:2.5,easyMult:1.3,hardMult:1.2,lapseMult:0,intervalMult:1,maxInterval:36500,minLapseInterval:1,gradGood:1,gradEasy:4,leechThreshold:8}};
    for(let i=0;i<1500;i++){patch['note:'+(1000+i)]={kind:'cloze',text:'Note '+i+' {{c1::answer}} with a reasonably long body of text so that the record has a realistic size for a cloze card in a collection',extra:'',tags:['t'],deckId:'1',created:1000+i,modified:1000+i};patch['card:'+(5000+i)]={noteId:String(1000+i),ord:1,deckId:'1',type:2,queue:2,due:2000+i,ivl:10,factor:2500,reps:3,lapses:0,left:0,created:5000+i,modified:5000+i,history:[[1700000000000+i,3,10,5,2500,4000,1]]};}
    A.write(patch,[],{now:true});await stage2Test.repository.flush();},{t:TAX,today:TODAY});
   await page.reload();await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&(()=>{try{return !!stage2Test.app();}catch{return false;}})());
   await page.waitForTimeout(8000);/* let Spirit's first pass settle */
   // Start the clock the way the owner does: ⏳▶ on, then save an entry happening now (13:58, 1h).
   const toggle=page.getByRole('button',{name:'Auto-start clock'});await toggle.waitFor();if(await toggle.getAttribute('aria-pressed')!=='true')await toggle.click();
   // A pick saves Writing at once (v0.9.124); its length and start are set on its stub.
   await page.getByRole('button',{name:'+ Add entry'}).click();const nf=page.locator('[data-pos-entry-form=new]');await nf.waitFor();await page.keyboard.type('writ');await page.keyboard.press('Enter');await nf.waitFor({state:'detached',timeout:5000});
   const wid=await page.evaluate(k=>stage2Test.repository.read('log:'+k).find(e=>e.activityId==='writing').id,TODAY),stub=page.locator('#entryrow-'+wid+' .pos-stub');
   await stub.locator('.pos-stub-duration').click();await page.locator('[data-pos-stub-editor=duration]').getByRole('button',{name:'1h',exact:true}).click();await page.locator('[data-pos-stub-editor]').waitFor({state:'detached'});
   await stub.locator('.pos-stub-start').click();await page.locator('[data-pos-stub-editor=start] input[type=time]').fill('13:58');await page.keyboard.press('Enter');await page.locator('[data-pos-stub-editor]').waitFor({state:'detached'});await page.waitForTimeout(1500);
   const live=await page.evaluate(()=>stage2Test.repository.read('timer-live'));if(!live?.running)throw new Error('the clock did not start');
   const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate});
   // Instruments: event timing (key to next paint), long tasks, long animation frames with scripts,
   // whole-workspace copies (repository.snapshot), session writes, and React renders of the app.
   await page.evaluate(()=>{window.__m={events:[],long:[],loaf:[],snap:0,snapMs:0,session:0,sessionMs:0,commits:0};
    const R=stage2Test.repository,snap=R.snapshot.bind(R);R.snapshot=(...a)=>{const t=performance.now();const r=snap(...a);window.__m.snap++;window.__m.snapMs+=performance.now()-t;return r;};
    const c=R.commit.bind(R);R.commit=(...a)=>{window.__m.commits++;return c(...a);};
    const S=stage2Test.session;if(S){const w=S.write.bind(S);S.write=(...a)=>{const t=performance.now();const r=w(...a);window.__m.session++;window.__m.sessionMs+=performance.now()-t;return r;};}
    new PerformanceObserver(l=>{for(const x of l.getEntries())if(['keydown','keypress','input','keyup'].includes(x.name))window.__m.events.push([x.name,Math.round(x.processingEnd-x.processingStart),Math.round(x.duration),Math.round(x.processingStart-x.startTime)]);}).observe({type:'event',durationThreshold:16,buffered:false});
    new PerformanceObserver(l=>{for(const x of l.getEntries())window.__m.long.push(Math.round(x.duration));}).observe({type:'longtask'});
    try{new PerformanceObserver(l=>{for(const x of l.getEntries())window.__m.loaf.push({d:Math.round(x.duration),block:Math.round(x.blockingDuration),scripts:x.scripts.map(s=>({inv:s.invoker,src:(s.sourceFunctionName||'')+'@'+(s.sourceCharPosition||0),d:Math.round(s.duration)}))});}).observe({type:'long-animation-frame'});}catch{}});
   const row=()=>page.locator('[data-pos-day]').first().locator('div[style*="cursor: pointer"]').filter({hasText:'Exercise'}).filter({hasText:/\b10\s*AM/}).first();
   const openQuick=async()=>{await row().click();const note=page.locator('.pos-row-note textarea');await note.waitFor({timeout:5000});await page.keyboard.press('End');};/* the row's own note since v0.9.125 */
   const closeQuick=async()=>{await page.keyboard.press('Enter');await page.locator('.pos-row-note textarea').waitFor({state:'detached',timeout:5000});await page.waitForTimeout(1500);};
   const openLong=async()=>{await row().getByRole('button',{name:/Open editor/}).click();const ed=page.getByRole('textbox',{name:'Activity long notes'});await ed.waitFor({timeout:5000});await ed.click();await page.keyboard.press('Control+End');};
   const closeLong=async()=>{await page.waitForTimeout(2500);await page.getByRole('button',{name:'Close activity editor'}).click();await page.getByRole('dialog',{name:'Activity notes editor'}).waitFor({state:'detached',timeout:5000});};
   const results=[];
   const run=async label=>{await page.evaluate(()=>{Object.assign(window.__m,{events:[],long:[],loaf:[],snap:0,snapMs:0,session:0,sessionMs:0,commits:0,t0:performance.now()});});
    const text=' and then I kept typing a longer sentence into the note to see how it feels';const t0=Date.now();
    for(const ch of text){await page.keyboard.type(ch);await page.waitForTimeout(80);}
    const wall=Date.now()-t0;await page.waitForTimeout(300);const m=await page.evaluate(()=>({...window.__m,span:performance.now()-window.__m.t0}));
    const keyd=m.events.filter(e=>e[0]==='keydown').map(e=>e[2]);
    console.log(`  ${label.padEnd(30)} ${text.length} keys; slow (>16 ms) ${String(keyd.length).padStart(2)}, key→paint p50/p95/max ${pct(keyd,.5)}/${pct(keyd,.95)}/${Math.max(0,...keyd)} ms | long tasks ${m.long.length} (sum ${m.long.reduce((a,b)=>a+b,0)}, max ${Math.max(0,...m.long)} ms) in ${(m.span/1000).toFixed(1)} s | workspace copies ${m.snap} (${Math.round(m.snapMs)} ms), session writes ${m.session} (${Math.round(m.sessionMs)} ms), commits ${m.commits}`);
    results.push([label,m]);return m;};
   const stopClock=async()=>{await page.locator('button[title="Stop"]').first().click();await page.waitForTimeout(800);if(await page.evaluate(()=>stage2Test.repository.read('timer-live')))throw new Error('clock still running');};
   console.log(`\n${device}`);
   await openQuick();await run('quick note, clock running');await closeQuick();
   await openLong();await run('long notes, clock running');await closeLong();
   await stopClock();
   await openQuick();await run('quick note, clock stopped');await closeQuick();
   await openLong();await run('long notes, clock stopped');await closeLong();
   if(process.env.LOAF)for(const [n,m] of results){const agg={};for(const f of m.loaf)for(const s of f.scripts){const k=s.inv+' '+s.src;agg[k]=(agg[k]||0)+s.d;}console.log('   LoAF '+n+':',Object.entries(agg).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,v])=>v+' ms '+k).join(' | '));}
   if(errors.length)console.log('  page errors:',errors.slice(0,3));
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
