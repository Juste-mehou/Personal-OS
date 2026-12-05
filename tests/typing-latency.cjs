// Typing latency assessment (not a pass/fail test): with a year of entries, notes and the owner's Anki
// collection loaded, type into the main text fields and record, per keystroke: the input-event
// handler time, long tasks, repository commits, and what ran. Prints a table. Run from the repo:
//   CHROMIUM_PATH=... ANKI_COLPKG=... node tests/typing-latency.cjs
const path=require('path'),fs=require('fs'),http=require('http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist'),TYPES={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm'};
function serve(){return new Promise(resolve=>{const s=http.createServer((req,res)=>{const p=path.join(DIST,decodeURIComponent(req.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',TYPES[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(res);});s.listen(0,'127.0.0.1',()=>resolve({server:s,url:'http://127.0.0.1:'+s.address().port+'/test.html'}));});}
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#378ADD',archived:false,children});
const tax=[node('work','Work','work',node('writing','Writing','work'),node('deep','Deep work','work')),node('self','Self','self',node('gym','Exercise','self'),node('read','Reading','self')),node('rel','Relationships','rel',node('spirit','With Spirit','rel'))];
(async()=>{
 const {server,url}=await serve();const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 try{
  for(const [device,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({timezoneId:'America/New_York',...opts}),page=await ctx.newPage();
   await page.goto(url);await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSAnki);
   // A year of days, 8 entries each with notes; node notes; a few to-dos.
   await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);const days=[];const acts=['writing','deep','gym','read','spirit'];
    for(let i=0;i<365;i++){const d=new Date(2025,10,25+i);const key=d.toISOString().slice(0,10);days.push(key);const rows=[];for(let k=0;k<8;k++)rows.push({id:key+'-'+k,activityId:acts[k%5],startTime:String(8+k).padStart(2,'0')+':00',durationMin:45,requestedDurationMin:45,locked:false,pending:false,cost:null,loggedAt:key+'T12:00:00.000Z',note:'Worked on the thing number '+k+' and it went reasonably well, with a long note of the kind one writes at the end of the day '+i});app.set('log:'+key,rows);}
    app.set('log-index',days);await stage2Test.repository.flush();},tax);
   if(process.env.ANKI_COLPKG&&fs.existsSync(process.env.ANKI_COLPKG)){await page.getByRole('button',{name:'Anki',exact:true}).click();const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.locator('input[type=file]').first().setInputFiles(process.env.ANKI_COLPKG);await tab.locator('.ak-result').waitFor({timeout:120000});await page.getByRole('button',{name:'Close workspace Anki'}).click().catch(()=>{});}
   const size=await page.evaluate(()=>JSON.stringify(stage2Test.repository.snapshot()).length);
   // Instrument: commits, encodes, React commits (root re-renders), long tasks, input handler durations.
   await page.evaluate(()=>{const R=stage2Test.repository;window.__m={commits:0,encodes:0,long:[],events:[],spiritCalls:0};const c=R.commit.bind(R);R.commit=(...a)=>{window.__m.commits++;const t=performance.now();const r=c(...a);window.__m.commitMs=(window.__m.commitMs||0)+(performance.now()-t);return r;};
    const e=R.encode.bind(R);R.encode=(...a)=>{window.__m.encodes++;const t=performance.now();const r=e(...a);window.__m.encodeMs=(window.__m.encodeMs||0)+(performance.now()-t);return r;};
    new PerformanceObserver(l=>{for(const x of l.getEntries())window.__m.long.push(Math.round(x.duration));}).observe({type:'longtask',buffered:true});
    new PerformanceObserver(l=>{for(const x of l.getEntries())if(x.name==='keydown'||x.name==='input'||x.name==='keypress'||x.name==='beforeinput')window.__m.events.push([x.name,Math.round(x.processingEnd-x.processingStart),Math.round(x.duration)]);}).observe({type:'event',durationThreshold:0,buffered:true});});
   const measure=async(label,prepare,typeInto)=>{try{await prepare();}catch(e){console.log('  '+label+': could not open ('+(e.message||e).split('\n')[0].slice(0,80)+')');return;}
    await page.evaluate(()=>{window.__m.commits=0;window.__m.encodes=0;window.__m.long=[];window.__m.events=[];window.__m.commitMs=0;window.__m.encodeMs=0;});
    const text='The quick brown fox jumps over the lazy dog again';const t0=Date.now();await typeInto(text);const wall=Date.now()-t0;await page.waitForTimeout(800);
    const m=await page.evaluate(()=>window.__m);const handler=m.events.filter(e=>e[0]==='input').map(e=>e[1]);const dur=m.events.filter(e=>e[0]==='input').map(e=>e[2]);
    const p=(a,q)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))];};
    console.log(`  ${label.padEnd(34)} input handler p50 ${String(p(handler,.5)).padStart(4)} ms  p95 ${String(p(handler,.95)).padStart(4)} ms | to paint p95 ${String(p(dur,.95)).padStart(4)} ms | commits ${String(m.commits).padStart(3)} (${Math.round(m.commitMs)} ms) encodes ${String(m.encodes).padStart(3)} (${Math.round(m.encodeMs)} ms) | long tasks ${m.long.length} (max ${Math.max(0,...m.long)} ms) | ${text.length} keys in ${wall} ms`);};
   console.log(`\n${device}: snapshot ${(size/1e6).toFixed(1)} MB`);
   const type=async t=>{await page.keyboard.type(t,{delay:30});};
   await measure('New entry note (schedule)',async()=>{await page.getByRole('button',{name:'+ Add entry'}).click();const form=page.locator('[data-pos-entry-form=new]');await form.waitFor();await page.keyboard.type('writ');await page.keyboard.press('Enter');await form.waitFor({state:'detached'});/* saved on pick; its note is on its row */const row=page.locator('.pos-entry-row').filter({hasText:'Writing'}).last(),nb=await row.locator('.pos-row-note').boundingBox();await page.mouse.click(nb.x+nb.width-8,nb.y+nb.height/2);await row.locator('.pos-row-note textarea').waitFor();},type);
   await page.keyboard.press('Escape').catch(()=>{});await page.getByRole('button',{name:'Discard'}).click().catch(()=>{});
   await measure('Spirit chat message',async()=>{await page.getByRole('button',{name:'Spirit',exact:true}).click();const box=page.getByLabel('Message to the spirit');await box.waitFor();await box.click();},type);
   await measure('Anki editor text',async()=>{await page.getByRole('button',{name:'Anki',exact:true}).click();await page.getByRole('tab',{name:'Add'}).click();const t=page.getByRole('dialog',{name:'Add note'}).getByLabel('Text');await t.waitFor();await t.click();},type);
   await page.keyboard.press('Escape').catch(()=>{});
   await measure('Anki Browse search',async()=>{await page.getByRole('tab',{name:'Browse'}).click();const s=page.getByLabel('Search cards');await s.waitFor();await s.click();},type);
   await measure('Activity notes (node notes)',async()=>{await page.getByRole('button',{name:'Close workspace Anki'}).click().catch(()=>{});const b=page.getByRole('button',{name:/Notes/}).first();await b.click({timeout:3000});const ed=page.locator('[contenteditable=true]').first();await ed.waitFor({timeout:3000});await ed.click();},type);
   await page.getByRole('button',{name:'Close workspace Anki'}).click().catch(()=>{});await page.evaluate(()=>{window.__m.long=[];window.__m.commits=0;window.__m.encodes=0;});await page.waitForTimeout(20000);
   const idle=await page.evaluate(()=>window.__m);console.log(`  idle 20 s: long tasks ${idle.long.length} (${idle.long.join(', ')} ms), commits ${idle.commits}, encodes ${idle.encodes}`);
   await ctx.close();}
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
