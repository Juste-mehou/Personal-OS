// Anki tab (v0.9.95): import a package, scroll, study, answer, go back, edit mid-review, Browse, add a card,
// on desktop and phone. A small Anki collection is built here with sql.js (legacy schema, plain
// SQLite in the zip); set ANKI_COLPKG to also run the same flow on a real export. The page is served
// over http because sql.js fetches its wasm, which file:// forbids.
const assert=require('assert/strict'),path=require('path'),fs=require('fs'),http=require('http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist');
const TYPES={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json','.css':'text/css'};
function serve(){return new Promise(resolve=>{const s=http.createServer((req,res)=>{const p=path.join(DIST,decodeURIComponent(req.url.split('?')[0]));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',TYPES[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(res);});s.listen(0,'127.0.0.1',()=>resolve({server:s,url:'http://127.0.0.1:'+s.address().port+'/test.html'}));});}
// A legacy-format .apkg: SQLite with JSON decks/models on col, media as JSON. Three notes: a cloze with
// two deletions (one card due today, one new), a basic note (review card overdue), a reversed pair.
async function syntheticPackage(){
 const initSqlJs=require('sql.js');const SQL=await initSqlJs();const db=new SQL.Database();
 const crt=Math.floor(Date.parse('2024-01-10T04:00:00-05:00')/1000),today=Math.floor((Date.now()/1000-crt)/86400);
 db.run(`create table col(id integer primary key,crt integer,mod integer,scm integer,ver integer,dty integer,usn integer,ls integer,conf text,models text,decks text,dconf text,tags text);
 create table notes(id integer primary key,guid text,mid integer,mod integer,usn integer,tags text,flds text,sfld text,csum integer,flags integer,data text);
 create table cards(id integer primary key,nid integer,did integer,ord integer,mod integer,usn integer,type integer,queue integer,due integer,ivl integer,factor integer,reps integer,lapses integer,left integer,odue integer,odid integer,flags integer,data text);
 create table revlog(id integer primary key,cid integer,usn integer,ease integer,ivl integer,lastIvl integer,factor integer,time integer,type integer);`);
 const models={'1001':{id:1001,name:'Cloze',type:1,flds:[{name:'Text',ord:0},{name:'Back Extra',ord:1}],tmpls:[{name:'Cloze',ord:0,qfmt:'{{cloze:Text}}',afmt:'{{cloze:Text}}<br>{{Back Extra}}'}]},
  '1002':{id:1002,name:'Basic',type:0,flds:[{name:'Front',ord:0},{name:'Back',ord:1}],tmpls:[{name:'Card 1',ord:0,qfmt:'{{Front}}',afmt:'{{FrontSide}}<hr id=answer>{{Back}}'}]},
  '1003':{id:1003,name:'Basic (and reversed card)',type:0,flds:[{name:'Front',ord:0},{name:'Back',ord:1}],tmpls:[{name:'Card 1',ord:0,qfmt:'{{Front}}',afmt:'{{Back}}'},{name:'Card 2',ord:1,qfmt:'{{Back}}',afmt:'{{Front}}'}]}};
 const decks={'1':{id:1,name:'Default',conf:1,dyn:0},'2':{id:2,name:'Stats',conf:1,dyn:0},'3':{id:3,name:'Stats::SEM',conf:1,dyn:0}};
 const dconf={'1':{id:1,name:'Default',new:{delays:[1,10],perDay:20,ints:[1,4],initialFactor:2500,order:1},rev:{perDay:200,ease4:1.3,hardFactor:1.2,ivlFct:1,maxIvl:36500},lapse:{delays:[10],mult:0,minInt:1,leechFails:8}}};
 db.run('insert into col values(1,?,0,0,11,0,0,0,?,?,?,?,?)',[crt,JSON.stringify({rollover:4,collapseTime:1200,curDeck:2,creationOffset:300}),JSON.stringify(models),JSON.stringify(decks),JSON.stringify(dconf),'{}']);
 const FS='\x1f';
 db.run('insert into notes values(5001,"g1",1001,1700000000,0," stats ",?,"",0,0,"")',['The {{c1::standard error}} shrinks with {{c2::sample size}}'+FS+'SE = sd / sqrt(n)']);
 db.run('insert into notes values(5002,"g2",1002,1700000000,0,"",?,"",0,0,"")',['Capital of France'+FS+'Paris']);
 db.run('insert into notes values(5003,"g3",1003,1700000000,0,"",?,"",0,0,"")',['clairsemé'+FS+'sparse']);
 // c1 review due today (ivl 10, ease 2500), c2 new; basic overdue by 3 days; reversed pair: both review, due in future.
 db.run('insert into cards values(7001,5001,3,0,0,0,2,2,?,10,2500,8,1,0,0,0,0,"")',[today]);
 db.run('insert into cards values(7002,5001,3,1,0,0,0,0,1,0,0,0,0,0,0,0,0,"")');
 db.run('insert into cards values(7003,5002,2,0,0,0,2,2,?,4,2350,3,0,0,0,0,0,"")',[today-3]);
 db.run('insert into cards values(7004,5003,1,0,0,0,2,2,?,30,2500,5,0,0,0,0,0,"")',[today+12]);
 db.run('insert into cards values(7005,5003,1,1,0,0,2,2,?,22,2500,4,0,0,0,0,0,"")',[today+5]);
 let t=1700000000000;for(const [cid,n] of [[7001,8],[7003,3],[7004,5],[7005,4]])for(let i=0;i<n;i++)db.run('insert into revlog values(?,?,0,3,?,?,2500,4000,1)',[t++,cid,i+1,i]);
 const bytes=db.export();db.close();
 // zip, stored
 const files=[['collection.anki2',bytes],['media',new TextEncoder().encode('{}')]];const parts=[],central=[];let offset=0;
 const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c>>>0;});const crc32=b=>{let c=0xFFFFFFFF;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;};
 for(const [name,data] of files){const nb=Buffer.from(name);const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(0,8);lh.writeUInt32LE(crc32(data),14);lh.writeUInt32LE(data.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(nb.length,26);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(0,10);ch.writeUInt32LE(crc32(data),16);ch.writeUInt32LE(data.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(nb.length,28);ch.writeUInt32LE(offset,42);
  parts.push(lh,nb,Buffer.from(data));central.push(ch,nb);offset+=30+nb.length+data.length;}
 const cd=Buffer.concat(central),eocd=Buffer.alloc(22);eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(files.length,8);eocd.writeUInt16LE(files.length,10);eocd.writeUInt32LE(cd.length,12);eocd.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,cd,eocd]);}
(async()=>{
 const {server,url}=await serve();
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const open=async(opts={})=>{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.goto(url);await page.waitForFunction(()=>window.PersonalOSAnki&&document.querySelector('.ak-launcher'));return {ctx,page,errors};};
  const pkg=await syntheticPackage();const pkgPath=path.join(require('os').tmpdir(),'pos-anki-test.apkg');fs.writeFileSync(pkgPath,pkg);
  const {ctx,page,errors}=await open();
  await page.getByRole('button',{name:'Anki',exact:true}).click();
  const tab=page.getByRole('tabpanel',{name:'Anki'});await tab.getByText('Bring your Anki collection here').waitFor();
  // 1. Import.
  await tab.locator('input[type=file]').first().setInputFiles(pkgPath);
  await tab.locator('.ak-result').waitFor({timeout:60000});
  const result=await tab.locator('.ak-result').textContent();
  assert.match(result,/3 notes, 5 cards, 20 reviews, 3 decks/,result);assert.match(result,/3 cloze notes and 0 image occlusion/);
  const stored=await page.evaluate(()=>stage2Test.repository.read('anki-v1'));
  assert.equal(Object.keys(stored).filter(k=>k.startsWith('card:')).length,5,'cards are records');assert.equal(stored['card:7001'].history.length,8);assert.equal(stored['note:5003'].text,'{{c1::clairsemé}}<br>{{c2::sparse}}','reversed pair');
  // The tab scrolls by wheel when its content is taller than the window (v0.9.114: the panel was overflow hidden).
  {await tab.evaluate(p=>{const d=document.createElement('div');d.id='ak-tall';d.style.height='3000px';p.append(d);});const box=await tab.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,600);
   await page.waitForFunction(()=>document.getElementById('pos-panel-anki').scrollTop>0);await tab.evaluate(p=>{p.querySelector('#ak-tall').remove();p.scrollTop=0;});}
  assert.equal(stored['card:7003'].ord,1);assert.equal(stored['card:7004'].ord,2,'front-to-back is c2');assert.equal(stored['card:7005'].ord,1);
  assert.deepEqual(stored['preset:1'].learnSteps,[1,10]);assert.equal(stored.meta.rollover,4);
  // 2. Deck list with counts: Stats shows 1 new (c2) + 2 reviews (c1 and the basic card), SEM 1 new 1 review, Default nothing.
  const deckRow=name=>tab.locator('.ak-deck').filter({has:page.getByRole('button',{name:'Study '+name,exact:true})});
  assert.equal(await deckRow('Stats').locator('.ak-counts').textContent(),'102');
  assert.equal(await deckRow('Stats::SEM').locator('.ak-counts').textContent(),'101');
  assert.equal(await deckRow('Default').locator('.ak-counts').textContent(),'000');
  // 2b. Folding: ▸ on a parent hides its subdecks (its counts already include them); the fold is kept across renders.
  await tab.getByRole('button',{name:'Hide the subdecks of Stats'}).click();
  assert.equal(await deckRow('Stats::SEM').count(),0,'SEM is hidden');assert.equal(await deckRow('Stats').locator('.ak-counts').textContent(),'102','the parent still counts the subdeck');
  await tab.getByRole('tab',{name:'Browse'}).click();await tab.getByRole('tab',{name:'Decks'}).click();assert.equal(await deckRow('Stats::SEM').count(),0,'still folded after leaving and coming back');
  await tab.getByRole('button',{name:'Show the subdecks of Stats'}).click();await deckRow('Stats::SEM').waitFor();
  // 3. Study Stats: the most overdue review first (Capital of France), reveal with Space, answer Good with 3.
  await page.getByRole('button',{name:'Study Stats',exact:true}).click();
  const review=tab.getByLabel('Review',{exact:true});await review.waitFor();
  assert.match(await review.locator('.ak-face').textContent(),/Capital of France\s*\[\.\.\.\]/);
  await page.keyboard.press('Space');await review.locator('.ak-face-back').waitFor();
  assert.match(await review.locator('.ak-face').textContent(),/Capital of France\s*Paris/);
  const labels=await review.locator('.ak-ans small').allTextContents();assert.equal(labels.length,4);assert.equal(labels[0],'10m');assert.match(labels[2],/^\d+d$/,'good shows days');
  const t0=Date.now();await page.keyboard.press('3');await review.locator('.ak-face-front').waitFor();const answerMs=Date.now()-t0;
  await page.waitForFunction(()=>stage2Test.repository.read('anki-v1')['card:7003'].history.length===4);
  const c7003=await page.evaluate(()=>stage2Test.repository.read('anki-v1')['card:7003']);
  assert.equal(c7003.reps,4);assert.ok(c7003.ivl>=10&&c7003.ivl<=16,'overdue 4-day card at 235% goes to about 13 days: '+c7003.ivl);assert.equal(c7003.history.at(-1)[1],3);
  // 4. The next card: Anki mixes new cards among reviews (2 reviews, 1 new: review, new, review), so c2 comes now, c2 hidden and c1 shown.
  assert.match(await review.locator('.ak-face').textContent(),/The standard error shrinks with \[\.\.\.\]/);
  // 5. Previous card: undo restores the basic card's state and shows it again.
  await page.keyboard.press('Control+z');await review.locator('.ak-face').filter({hasText:'Capital of France'}).waitFor();
  await page.waitForFunction(()=>stage2Test.repository.read('anki-v1')['card:7003'].history.length===3,null,{timeout:5000});// the record follows the screen within a moment
  const back=await page.evaluate(()=>stage2Test.repository.read('anki-v1')['card:7003']);assert.equal(back.ivl,4,'the row is as before');
  await page.keyboard.press('Space');await page.keyboard.press('4');await review.locator('.ak-face').filter({hasText:'shrinks'}).waitFor();
  // 5b. Move mid-review: D opens the deck list; moving the card out of the studied decks shows the next card.
  await page.keyboard.press('d');const mv=page.getByRole('dialog',{name:'Move this card to a deck'});await mv.waitFor();assert.match(await mv.textContent(),/Now in Stats::SEM/);
  await mv.getByLabel('Deck to move to').selectOption({label:'Default'});await mv.getByRole('button',{name:'Move'}).click();await mv.waitFor({state:'detached'});
  await page.waitForFunction(()=>stage2Test.repository.read('anki-v1')['card:7002'].deckId==='1');
  assert.equal((await page.evaluate(()=>stage2Test.repository.read('anki-v1')['note:5001'].deckId)),'3','the note stays in SEM while its other card is there');
  assert.match(await review.locator('.ak-face').textContent(),/The \[\.\.\.\] shrinks with sample size/,'the next card (c1) shows');
  assert.equal(await tab.locator('.ak-review-bar .ak-counts').textContent(),'001');
  await tab.getByRole('button',{name:'Move'}).click();await mv.waitFor();await mv.getByLabel('Deck to move to').selectOption({label:'Stats'});await page.keyboard.press('Enter');await mv.waitFor({state:'detached'});
  assert.match(await review.locator('.ak-face').textContent(),/shrinks with sample size/,'moving within the studied decks keeps the card on screen');
  await page.keyboard.press('Space');await page.keyboard.press('3');await review.locator('.ak-done').waitFor();
  // c2 comes back to SEM and a fresh session shows it.
  await page.evaluate(()=>PersonalOSAnki.moveCard('7002','3'));await page.getByRole('button',{name:'Back to decks'}).click();await page.getByRole('button',{name:'Study Stats',exact:true}).click();await review.waitFor();
  await review.locator('.ak-face').filter({hasText:/shrinks with \[\.\.\.\]/}).waitFor();
  // 6. Edit mid-review: E opens the editor on the note; fix a word; the card re-renders.
  await page.keyboard.press('e');const editor=page.getByRole('dialog',{name:'Edit note'});await editor.waitFor();
  const text=editor.getByLabel('Text',{exact:true});assert.match(await text.textContent(),/standard error/);
  await text.fill('The {{c1::standard error}} shrinks with {{c2::sample size}} (n)');await editor.getByRole('button',{name:'Save'}).click();await editor.waitFor({state:'detached'});
  assert.match(await review.locator('.ak-face').textContent(),/shrinks with \[\.\.\.\] \(n\)/,'the edited text shows at once');
  // 7. The new card enters learning (steps 1m 10m); with nothing else left it comes back ahead of time; Good graduates it.
  await page.keyboard.press('Space');const newLabels=await review.locator('.ak-ans small').allTextContents();assert.deepEqual(newLabels.slice(0,3),['1m','6m','10m'],'learning steps 1m 10m');
  await page.keyboard.press('3');await review.locator('.ak-face').filter({hasText:/shrinks with \[\.\.\.\] \(n\)/}).waitFor();
  assert.equal(await tab.locator('.ak-review-bar .ak-counts').textContent(),'010','the learning card, within 20 minutes, is all that is left');
  await page.keyboard.press('Space');assert.deepEqual((await review.locator('.ak-ans small').allTextContents()).slice(0,2),['1m','10m']);await page.keyboard.press('3');
  await review.locator('.ak-done').waitFor();assert.match(await review.locator('.ak-done').textContent(),/Done for now/);
  await page.waitForFunction(()=>stage2Test.repository.read('anki-v1')['card:7002'].type===2,null,{timeout:5000});const grad=await page.evaluate(()=>stage2Test.repository.read('anki-v1')['card:7002']);assert.equal(grad.type,2);assert.equal(grad.ivl,1,'graduated to one day');assert.equal(grad.history.length,2);
  // 8. Browse finds notes; opening one edits it; Add makes a note and a new card in the chosen deck.
  await tab.getByRole('tab',{name:'Browse'}).click();await tab.getByLabel('Search cards').fill('sparse');
  const rows=tab.locator('.ak-row');assert.equal(await rows.count(),1);assert.match(await rows.first().textContent(),/clairsemé.*Default · 2 cards/s);
  await tab.getByRole('tab',{name:'Add'}).click();const add=page.getByRole('dialog',{name:'Add note'});await add.waitFor();
  await add.getByLabel('Deck').selectOption({label:'Stats::SEM'});
  const t2=add.getByLabel('Text',{exact:true});await t2.fill('Cronbach alpha rises with more items');await t2.evaluate(e=>{e.focus();const r=document.createRange();r.setStart(e.firstChild,0);r.setEnd(e.firstChild,14);const s=getSelection();s.removeAllRanges();s.addRange(r);});await page.waitForTimeout(50);await add.getByRole('button',{name:'[…] New cloze'}).click();
  assert.equal(await t2.textContent(),'{{c1::Cronbach alpha}} rises with more items');assert.equal(await add.locator('.ak-preview-card').count(),1);
  await add.getByLabel('Tags').fill('psychometrics');await page.keyboard.press('Control+Enter');await add.getByText('Saved: 1 card in Stats::SEM. Ready for the next one.').waitFor();assert.equal(await add.getByLabel('Tags').inputValue(),'psychometrics');await page.keyboard.press('Escape');await add.waitFor({state:'detached'});
  const after=await page.evaluate(()=>stage2Test.repository.read('anki-v1'));const added=Object.entries(after).filter(([k,v])=>k.startsWith('note:')&&/Cronbach/.test(v.text||''));
  assert.equal(added.length,1);const newCards=Object.values(after).filter(c=>c.noteId===added[0][0].slice(5));assert.equal(newCards.length,1);assert.equal(newCards[0].type,0);assert.equal(newCards[0].deckId,'3');assert.deepEqual(added[0][1].tags,['psychometrics']);
  await tab.getByRole('tab',{name:'Decks'}).click();assert.equal(await deckRow('Stats::SEM').locator('.ak-counts').textContent(),'100','one new card; the graduated card is due tomorrow');
  // 8b. Image Occlusion Enhanced masks: the card's own shape (qshape) in an SVG of the image's size becomes a normalized rectangle.
  const masks=await page.evaluate(()=>PersonalOSAnki.svgMasks('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><g><rect class="qshape" x="80" y="100" width="160" height="50" fill="#FFEBA2"/><ellipse class="ashape" cx="600" cy="300" rx="50" ry="25"/></g></svg>'));
  assert.equal(masks.active,0);assert.deepEqual(masks.masks[0],{shape:'rect',x:0.1,y:0.25,w:0.2,h:0.125});assert.deepEqual(masks.masks[1],{shape:'ellipse',x:0.6875,y:0.6875,w:0.125,h:0.125});
  // 8c. The gear menu: Rename (subdecks follow), Options (preset values apply to counts), Export (a round trip through a fresh page), Delete.
  await tab.getByRole('button',{name:'Actions for Stats::SEM'}).click();await page.getByRole('menuitem',{name:'Rename'}).waitFor();
  page.once('dialog',d=>d.accept('Stats::Psychometrics'));await page.getByRole('menuitem',{name:'Rename'}).click();await deckRow('Stats::Psychometrics').waitFor();
  assert.equal(await deckRow('Stats::SEM').count(),0);assert.equal((await page.evaluate(()=>Object.values(stage2Test.repository.read('anki-v1')).filter(c=>c.noteId&&c.deckId==='3').length)),3,'cards stay in the renamed deck');
  await tab.getByRole('button',{name:'Actions for Stats',exact:true}).click();await page.getByRole('menuitem',{name:'Options'}).click();
  const opts=page.getByRole('dialog',{name:'Options for Stats'});await opts.waitFor();assert.match(await opts.textContent(),/Used by 3 decks/);
  await opts.getByLabel('Maximum reviews per day').fill('1');await opts.getByLabel('Learning steps (minutes, e.g. 1 10)').fill('2 15');await opts.getByRole('button',{name:'Save'}).click();await opts.waitFor({state:'detached'});
  const preset=await page.evaluate(()=>stage2Test.repository.read('anki-v1')['preset:1']);assert.equal(preset.reviewsPerDay,1);assert.deepEqual(preset.learnSteps,[2,15]);
  assert.equal(await deckRow('Default').locator('.ak-counts').textContent(),'000');
  const [download]=await Promise.all([page.waitForEvent('download'),(async()=>{await tab.getByRole('button',{name:'Actions for Stats',exact:true}).click();await page.getByRole('menuitem',{name:'Export'}).click();})()]);
  const exported=path.join(require('os').tmpdir(),'pos-anki-export.apkg');await download.saveAs(exported);assert.equal(download.suggestedFilename(),'Stats.apkg');
  await tab.getByText(/Exported 3 notes and 4 cards with their history/).waitFor();// the Cronbach note added above is in Stats::Psychometrics
  {const fresh=await open();await fresh.page.getByRole('button',{name:'Anki',exact:true}).click();const ftab=fresh.page.getByRole('tabpanel',{name:'Anki'});
   await ftab.locator('input[type=file]').first().setInputFiles(exported);await ftab.locator('.ak-result').waitFor({timeout:60000});
   const r=await fresh.page.evaluate(()=>stage2Test.repository.read('anki-v1'));
   assert.equal(Object.keys(r).filter(k=>k.startsWith('card:')).length,4,'the export carried its 4 cards');assert.equal(r['card:7001'].history.length,(await page.evaluate(()=>stage2Test.repository.read('anki-v1')['card:7001'].history.length)),'history survives the round trip');assert.equal(r['card:7003'].ivl,(await page.evaluate(()=>stage2Test.repository.read('anki-v1')['card:7003'].ivl)));
   assert.ok(Object.values(r).some(d=>d.name==='Stats::Psychometrics'),'the renamed subdeck is in the export');assert.deepEqual(r['preset:1'].learnSteps,[2,15],'the preset travels');assert.match(r['note:5001'].text,/sample size/);
   assert.deepEqual(fresh.errors,[]);await fresh.ctx.close();}
  // Reset: every card in Stats and its subdecks is new again, in its original order; history kept with a reset entry; counts kept unless asked.
  await tab.getByRole('button',{name:'Actions for Stats',exact:true}).click();await page.getByRole('menuitem',{name:'Reset'}).click();
  const rs=page.getByRole('dialog',{name:'Reset Stats'});await rs.waitFor();assert.match(await rs.textContent(),/All 4 cards in this deck and its subdecks become new again/);
  await rs.getByRole('button',{name:'Reset deck'}).click();await rs.waitFor({state:'detached'});
  const reset=await page.evaluate(()=>{const r=stage2Test.repository.read('anki-v1');return ['7001','7002','7003'].map(id=>r['card:'+id]);});
  assert.ok(reset.every(c=>c.type===0&&c.queue===0&&c.ivl===0&&c.factor===0),JSON.stringify(reset.map(c=>[c.type,c.queue,c.ivl])));
  assert.ok(reset[0].reps>0&&reset[0].history.at(-1)[6]===4&&reset[0].history.at(-1)[1]===0,'history kept, reset entry appended');
  assert.deepEqual(reset.map(c=>c.due),[reset[0].due,reset[0].due+1,reset[0].due+2],'original order, after the existing new cards');
  assert.match(await tab.textContent(),/4 cards reset in Stats/);assert.equal(await deckRow('Stats').locator('.ak-counts').textContent(),'000','reviews done today already fill the review limit of 1, which also caps new cards');
  page.once('dialog',d=>d.accept());await tab.getByRole('button',{name:'Actions for Stats',exact:true}).click();await page.getByRole('menuitem',{name:'Delete'}).click();
  await page.waitForFunction(()=>!Object.values(stage2Test.repository.read('anki-v1')).some(d=>d.name==='Stats'));
  const left=await page.evaluate(()=>{const r=stage2Test.repository.read('anki-v1');return {decks:Object.keys(r).filter(k=>k.startsWith('deck:')).length,cards:Object.keys(r).filter(k=>k.startsWith('card:')).length,notes:Object.keys(r).filter(k=>k.startsWith('note:')).length};});
  assert.deepEqual(left,{decks:1,cards:2,notes:1},'Stats and Psychometrics gone with their 4 cards and 3 notes; Default keeps the reversed pair');
  assert.deepEqual(errors,[]);console.log('  answer round trip '+answerMs+' ms');
  await ctx.close();
  // 9. Phone: the four answers fit in one row; the editor fills the screen.
  const phone=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await phone.page.getByRole('button',{name:'Anki',exact:true}).click();const ptab=phone.page.getByRole('tabpanel',{name:'Anki'});
  await ptab.locator('input[type=file]').first().setInputFiles(pkgPath);await ptab.locator('.ak-result').waitFor({timeout:60000});
  await phone.page.getByRole('button',{name:'Study Stats',exact:true}).click();const prev=ptab.getByLabel('Review',{exact:true});await prev.waitFor();
  await ptab.getByRole('button',{name:'Show answer'}).click();const boxes=await prev.locator('.ak-ans').evaluateAll(els=>els.map(e=>e.getBoundingClientRect()));
  assert.equal(boxes.length,4);assert.ok(boxes.every(b=>Math.abs(b.top-boxes[0].top)<2&&b.width>70&&b.height>=56),JSON.stringify(boxes));
  await ptab.getByRole('button',{name:/^Good/}).click();await prev.locator('.ak-face-front').waitFor();
  assert.deepEqual(phone.errors,[]);await phone.ctx.close();
  // 10. A real export, when one is at hand: import it and study the first deck with cards due.
  const real=process.env.ANKI_COLPKG;
  if(real&&fs.existsSync(real)){const r=await open();await r.page.getByRole('button',{name:'Anki',exact:true}).click();const rtab=r.page.getByRole('tabpanel',{name:'Anki'});
   const t3=Date.now();await rtab.locator('input[type=file]').first().setInputFiles(real);await rtab.locator('.ak-result').waitFor({timeout:180000});
   console.log('  real import '+(Date.now()-t3)+' ms: '+(await rtab.locator('.ak-result p').first().textContent()));
   const due=rtab.locator('.ak-deck:not(.ak-deck-done) .ak-deck-name').first();const name=await due.textContent();await due.click();
   const rv=rtab.getByLabel('Review',{exact:true});await rv.waitFor();await r.page.keyboard.press('Space');await rv.locator('.ak-face-back').waitFor();
   const t4=Date.now();await r.page.keyboard.press('3');await rv.locator('.ak-face-front, .ak-done').first().waitFor();console.log('  real deck "'+name+'": answer round trip '+(Date.now()-t4)+' ms');
   await r.page.keyboard.press('Control+z');await rv.locator('.ak-face-front').waitFor();
   assert.deepEqual(r.errors,[]);await r.ctx.close();}
  console.log('PASS Anki tab: import (counts, histories, reversed pairs, presets), deck counts, review with Space/1-4, labels, undo, edit mid-review, learning steps, Browse, Add, phone layout');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
