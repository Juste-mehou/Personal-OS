// Nothing written in an Anki editor is lost (v0.9.166, src/anki-drafts.js), in the built app, on a laptop and a phone,
// and on the Cards page (node -r ./tests/support/voice-on-cards.cjs). (1) A new card left by every way out (Escape, ×,
// Close, another workspace, the Anki button over the open editor, the workspace closed, a reload the moment after the
// last key, a crash) is there again in Add, whole; it becomes a card only with Add, once. (2) A card changed and left
// takes its changes, with Undo; one that cannot be a card, or that changed elsewhere, stays a draft that says why.
// (3) Closed by a reload, a changed card takes its changes at the next start. (4) Discard, with Undo; another card beside
// the one that waits. (5) Pictures and masks stay with the draft. (6) Import text. (7) No room in localStorage; no room
// anywhere is said. (8) Two pages (Cards only): both writings are kept. (9) Enter, at the end and in the middle, and a
// long paste: the cursor's line stays in sight, in the box and on the screen; undo still goes back line by line.
const assert=require('assert/strict'),path=require('path'),http=require('http'),fs=require('fs'),{chromium}=require('playwright');
let app='file://'+path.resolve(__dirname,'../dist/test.html');const onCards=!!globalThis.onCards,shots=process.env.SHOTS;
const LONG=('The {{c1::proximal tubule}} takes back most of the sodium, because its cells carry the Na/K pump on one side and SGLT2 on the other. ').repeat(8).trim();
(async()=>{
 /* Over http: under file:// headless Chrome sometimes reloads without the page's localStorage. */
 const server=http.createServer((q,r)=>{const f=path.join(__dirname,'../dist',decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(path.join(__dirname,'../dist'))||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end();}r.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');r.end(fs.readFileSync(f));});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));app=`http://localhost:${server.address().port}/test.html`;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),errors=[];
   await ctx.addInitScript(()=>localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,noPrep:true})));
   const ready=page=>page.waitForFunction(()=>window.PersonalOSAnki&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   const start=async()=>{const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(app);await ready(page);return page;};
   let page=await start();
   const tab=()=>page.getByRole('tabpanel',{name:'Anki'}),add=()=>page.getByRole('dialog',{name:'Add note'}),edit=()=>page.getByRole('dialog',{name:'Edit note'}),text=d=>d.getByLabel('Text',{exact:true}),extra=d=>d.getByLabel('Extra',{exact:true});
   const anki=()=>page.getByRole('button',{name:'Anki',exact:true}).click(),toAdd=async()=>{await tab().getByRole('tab',{name:'Add'}).click();await add().waitFor();};
   const type=async(d,t)=>{await text(d).click();await page.keyboard.insertText(t);};
   const again=async()=>{/* What was saved is on the disk first; a page that goes before that is tried on its own below. */await page.evaluate(()=>stage2Test.repository.flush());await page.reload();await ready(page);await anki();};
   const notes=()=>page.evaluate(()=>Object.entries(stage2Test.repository.read('anki-v1')||{}).filter(([k])=>k.startsWith('note:')).map(([k,v])=>({...v,id:k.slice(5)})));
   const cards=id=>page.evaluate(id=>Object.values(stage2Test.repository.read('anki-v1')).filter(c=>c.noteId===id).length,id);
   const kept=()=>page.evaluate(()=>PersonalOSAnkiDrafts.waiting().map(d=>({kind:d.kind,text:d.note.text,why:d.why})));
   const until=async(fn,why)=>{for(let i=0;i<80;i++){if(await fn())return;await page.waitForTimeout(50);}assert.fail(name+': '+why+' · '+JSON.stringify(await kept()));};
   const shot=async n=>{if(shots)await page.screenshot({path:path.join(shots,name+'-'+n+'.png')});};
   /* Nothing waits, and what was saved is on the disk. */const gone=async()=>{await page.evaluate(()=>stage2Test.repository.flush());await until(async()=>!(await kept()).length,'no draft is left');};
   await anki();

   /* (1) Every way out of a new card. */
   const ways={
    'Escape':()=>page.keyboard.press('Escape'),
    '×':()=>add().locator('.ak-close').click(),
    'Close':()=>add().locator('.ak-editor-actions').getByRole('button',{name:'Close'}).click(),
    'a reload the moment after the last key':()=>page.reload(),
    ...(onCards?{}:{'the workspace closed':()=>page.evaluate(()=>document.querySelector('[aria-label="Close workspace Anki"]').click())}),
    'a crash':async()=>{await page.waitForTimeout(450);const c=await ctx.newCDPSession(page);c.send('Page.crash').catch(()=>{});await new Promise(r=>page.once('crash',r));const old=page;page=await start();await old.close();}};
   for(const [way,leave] of Object.entries(ways)){
    await toAdd();await type(add(),LONG);await extra(add()).click();await page.keyboard.insertText('Written '+way);await add().getByLabel('Tags').fill('renal '+way.split(' ')[0]);
    await leave();await ready(page);assert.equal((await notes()).length,0,way+': no card is made by leaving');
    await anki();if(way==='Close')await shot('1-waiting');
    assert.match(await tab().locator('.ak-unfinished').innerText(),/Not finished yet[\s\S]*proximal tubule[\s\S]*New card/,way+': the decks show what waits');
    await toAdd();assert.equal(await text(add()).textContent(),LONG,name+', '+way+': the whole text is back');assert.equal(await extra(add()).textContent(),'Written '+way);assert.equal(await add().getByLabel('Tags').inputValue(),'renal '+way.split(' ')[0]);
    assert.match(await add().locator('.ak-left').innerText(),/As you left it/);if(way==='Close')await shot('2-back');
    await add().getByRole('button',{name:'Discard'}).click();await add().waitFor({state:'detached'});assert.equal(await tab().locator('.ak-unfinished').count(),0);}
   /* The line that says it is kept comes while a button is being pressed: the button stays under the pointer. */
   {await toAdd();const button=add().locator('.ak-editor-actions').getByRole('button',{name:'Close'}),y=async()=>Math.round((await button.boundingBox()).y);await text(add()).click();const at=await y();await extra(add()).click();await page.keyboard.type('x');assert.equal(await add().locator('.ak-kept').textContent(),'');assert.equal(await y(),at);
    const b=await button.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.waitForFunction(()=>/Kept on this device/.test(document.querySelector('.ak-kept').textContent));assert.equal(await y(),at,'nothing moved');await page.mouse.up();await add().waitFor({state:'detached'});
    await toAdd();await add().getByRole('button',{name:'Discard'}).click();}
   /* The Anki button, over an editor that is open: the very same one, cursor and all. */
   await toAdd();await type(add(),'Half a tho');await page.evaluate(()=>{document.querySelector('.ak-editor').__same=true;});
   if(!onCards)await page.evaluate(()=>document.querySelector('[data-workspace=daily]').click());
   await page.evaluate(()=>PersonalOSAnki.open());assert.ok(await page.evaluate(()=>document.querySelector('.ak-editor')?.__same&&document.querySelectorAll('.ak-editor').length===1),'the open editor stays');
   await text(add()).click();await page.keyboard.press('Control+End');await page.keyboard.insertText('ught {{c1::kept}}');assert.equal(await text(add()).textContent(),'Half a thought {{c1::kept}}');
   /* Added: one card, and nothing waits any more, here and after a reload. */
   await add().getByRole('button',{name:'Add',exact:true}).click();await add().waitFor({state:'detached'});await gone();
   assert.equal((await notes()).length,1);await again();assert.equal((await notes()).length,1,'added once');assert.deepEqual(await kept(),[]);
   await toAdd();assert.equal(await text(add()).textContent(),'','Add is empty again');await page.keyboard.press('Escape');assert.deepEqual(await kept(),[],'an empty editor leaves nothing');
   console.log('PASS '+name+': a new card left by '+Object.keys(ways).join(', ')+' or the Anki button is whole again; added once');

   /* (2) A card that exists. */
   const id=(await notes())[0].id,open=async()=>{await tab().getByRole('tab',{name:'Browse'}).click();await tab().locator('.ak-row').first().click();await edit().waitFor();},note=async()=>(await notes()).find(n=>n.id===id);
   const before=await note();await open();await page.keyboard.press('Escape');assert.deepEqual(await note(),before,'looking changes nothing');
   /* Nor at a card whose deck is gone, with a double space among its tags: neither is something the owner wrote. */
   const odd=v=>page.evaluate(([id,v])=>{const d=stage2Test.repository.read('anki-v1');Object.assign(d['note:'+id],v);stage2Test.repository.commit({'anki-v1':d});},[id,v]);
   await odd({deckId:'gone',tags:['a  b']});const strange=await note();await open();await page.keyboard.press('Escape');await page.waitForTimeout(100);assert.deepEqual(await note(),strange,'nor of an odd card');assert.deepEqual(await kept(),[]);await odd({deckId:before.deckId,tags:before.tags});
   await open();await type(edit(),'');await page.keyboard.press('Control+End');await page.keyboard.insertText(' and {{c2::saved}}');await page.waitForFunction(()=>/Closing saves it in the card/.test(document.querySelector('.ak-kept').textContent));await shot('3-edit');
   await page.keyboard.press('Escape');await until(async()=>(await note()).text==='Half a thought {{c1::kept}} and {{c2::saved}}','the card took the change');assert.equal(await cards(id),2);await gone();
   await shot('4-saved');await tab().locator('.ak-toast').getByRole('button',{name:'Undo'}).click();assert.equal((await note()).text,before.text,'Undo puts it back');assert.equal(await cards(id),1,'and takes the new deletion’s card away');
   /* No deletion left: it cannot be a card, so it waits, and the card stays as it was. */
   await open();await text(edit()).fill('Rewritten, the deletion not chosen yet');await edit().locator('.ak-close').click();
   await until(async()=>(await kept())[0]?.why,'the draft says why');assert.equal((await note()).text,before.text);assert.match((await kept())[0].why,/at least one cloze deletion/);
   assert.match(await tab().locator('.ak-toast').innerText(),/Kept as a draft, not in the card yet/);
   await tab().getByRole('tab',{name:'Decks'}).click();assert.match(await tab().locator('.ak-unfinished').innerText(),/Changes to a card, not saved in it: Add at least one cloze/);
   await tab().locator('.ak-unfinished .ak-row').click();await edit().waitFor();assert.equal(await text(edit()).textContent(),'Rewritten, the deletion not chosen yet');
   await text(edit()).fill('Rewritten, {{c1::chosen}}');await edit().getByRole('button',{name:'Save'}).click();await edit().waitFor({state:'detached'});assert.equal((await note()).text,'Rewritten, {{c1::chosen}}');await gone();
   /* Changed on another device while it was open here: neither is written over. */
   await open();await text(edit()).fill('Mine {{c1::here}}');await page.evaluate(id=>{const d=stage2Test.repository.read('anki-v1');d['note:'+id].text='Theirs {{c1::there}}';d['note:'+id].modified++;stage2Test.repository.commit({'anki-v1':d});return stage2Test.repository.flush();/* as a sync does */},id);
   await page.keyboard.press('Escape');await until(async()=>/changed somewhere else/.test((await kept())[0]?.why),'it is kept beside');assert.equal((await note()).text,'Theirs {{c1::there}}');
   await tab().locator('.ak-toast').getByRole('button',{name:'Open'}).click();assert.equal(await text(edit()).textContent(),'Mine {{c1::here}}');await edit().getByRole('button',{name:'Save'}).click();await edit().waitFor({state:'detached'});assert.equal((await note()).text,'Mine {{c1::here}}','Save decides');await gone();
   /* In the middle of a review: the card on screen says the new text. */
   await page.evaluate(()=>{const m=PersonalOSAnki.model();PersonalOSAnki.ui.study(m.cards[0].deckId);});await page.keyboard.press('e');await edit().waitFor();await text(edit()).fill('In review {{c1::changed}}');await page.keyboard.press('Escape');
   await tab().locator('.ak-review .ak-face').filter({hasText:'In review [...]'}).waitFor();await gone();
   console.log('PASS '+name+': a changed card takes its changes when left, with Undo; without a deletion or changed elsewhere it waits and says why; also in a review');

   /* (3) The page goes away over a changed card. */
   await page.keyboard.press('e');await edit().waitFor();await text(edit()).fill('Saved at the {{c1::next start}}');await page.reload();await ready(page);
   await until(async()=>(await note()).text==='Saved at the {{c1::next start}}','the next start saves it in the card');await anki();await tab().getByText(/when the app closed is saved in its card/).waitFor();await tab().getByRole('button',{name:'Dismiss'}).click();await gone();

   /* The disk is slower than the page: a card changed twice, and one added, none of it on the disk when the page goes. The next start
      applies the changes in the order they were written, and the added card is back in Add; nothing twice. */
   {const stall=()=>page.evaluate(()=>{stage2Test.repository.running=new Promise(()=>{});}),was=(await notes()).length;await gone();await page.evaluate(()=>stage2Test.repository.flush());
    await stall();await open();await text(edit()).fill('Once {{c1::changed}}');await page.keyboard.press('Escape');await open();await text(edit()).fill('Twice {{c1::changed}}');await page.keyboard.press('Escape');await toAdd();await type(add(),'Added {{c1::too soon}}');await add().getByRole('button',{name:'Add',exact:true}).click();await add().waitFor({state:'detached'});
    assert.equal((await notes()).length,was+1);assert.deepEqual(await kept(),[]);page.once('dialog',d=>d.accept());await page.reload();await ready(page);
    await until(async()=>(await note()).text==='Twice {{c1::changed}}','both changes, in order');assert.equal((await notes()).length,was,'the added card had not reached the disk');await until(async()=>(await kept()).length===1,'so it waits');await anki();await toAdd();assert.equal(await text(add()).textContent(),'Added {{c1::too soon}}');
    await add().getByRole('button',{name:'Discard'}).click();assert.match(await tab().getByText(/when the app closed/).textContent(),/is saved in its card: “Twice changed”\.$/,'one card, said once');await tab().getByRole('button',{name:'Dismiss'}).click();await gone();}

   /* Save over a change made elsewhere is a decision: it holds although the page went before the disk had it. */
   {await page.evaluate(()=>stage2Test.repository.flush());await open();await text(edit()).fill('Mine {{c1::again}}');await page.evaluate(async id=>{const d=stage2Test.repository.read('anki-v1');d['note:'+id].text='Theirs {{c1::again}}';stage2Test.repository.commit({'anki-v1':d});await stage2Test.repository.flush();stage2Test.repository.running=new Promise(()=>{});},id);
    await edit().getByRole('button',{name:'Save'}).click();await edit().waitFor({state:'detached'});page.once('dialog',d=>d.accept());await page.reload();await ready(page);await until(async()=>(await note()).text==='Mine {{c1::again}}','Save still decides');await anki();await tab().getByRole('button',{name:'Dismiss'}).click();await gone();}

   /* (4) Discard with Undo; another card beside the one that waits. */
   await toAdd();await type(add(),'First {{c1::one}}');await add().getByRole('button',{name:'Discard'}).click();await tab().locator('.ak-toast').getByRole('button',{name:'Undo'}).click();await add().waitFor();assert.equal(await text(add()).textContent(),'First {{c1::one}}','Undo brings it back');
   await add().getByRole('button',{name:'Start another card'}).click();assert.equal(await text(add()).textContent(),'');await type(add(),'Second {{c1::two}}');await page.keyboard.press('Escape');
   await tab().getByRole('tab',{name:'Decks'}).click();assert.deepEqual((await tab().locator('.ak-unfinished .ak-row-text').allTextContents()).map(t=>t.split(' ')[0]),['Second','First'],'both wait');
   for(const _ of [1,2]){await toAdd();await add().getByRole('button',{name:'Add',exact:true}).click();await add().waitFor({state:'detached'});}await gone();assert.equal((await notes()).length,3);
   console.log('PASS '+name+': a reload over a changed card saves it at the next start; Discard has Undo; two new cards can wait');

   /* (5) Pictures, in the text and as an image card with its masks. */
   const paste=(loc,w,h)=>loc.evaluate(async(el,[w,h])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#1d4e89';x.fillRect(0,0,w,h);x.fillStyle='#fff';x.fillRect(w/4,h/4,w/2,h/3);const dt=new DataTransfer();dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'image.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},[w,h]);
   const seen=loc=>loc.evaluate(i=>i.complete&&i.naturalWidth>0||new Promise(r=>{i.onload=()=>r(true);setTimeout(()=>r(false),4000);})),media=()=>page.evaluate(()=>PersonalOSAnki.Media.names());
   await toAdd();await type(add(),'Seen {{c1::here}} ');await paste(text(add()),500,300);await page.keyboard.press('Escape');await add().waitFor({state:'detached'});
   await again();await toAdd();await text(add()).locator('img').waitFor();assert.ok(await seen(text(add()).locator('img')),'the picture came back, though Escape came while it was being added');assert.deepEqual(await media(),[],'not among the cards’ images yet');
   await add().getByRole('button',{name:'Add',exact:true}).click();await add().waitFor({state:'detached'});await gone();assert.equal((await media()).length,1);
   await until(async()=>await page.evaluate(()=>new Promise((ok,no)=>{const r=indexedDB.open('personal-os-anki-drafts');r.onsuccess=()=>{const q=r.result.transaction('images').objectStore('images').count();q.onsuccess=()=>{r.result.close();ok(q.result);};};r.onerror=no;}))===0,'the draft’s own copy is gone');
   await toAdd();await add().getByRole('radio',{name:'Image'}).check({force:true});await paste(add().locator('.ak-editor-panel'),600,400);const img=add().locator('.ak-occlusion-edit img');await img.waitFor();assert.ok(await seen(img));
   if(name==='laptop'){const b=await img.boundingBox();for(const [x,y] of [[.1,.1],[.6,.6]]){await page.mouse.move(b.x+b.width*x,b.y+b.height*y);await page.mouse.down();await page.mouse.move(b.x+b.width*(x+.2),b.y+b.height*(y+.2),{steps:4});await page.mouse.up();}
    await again();await toAdd();assert.ok(await seen(add().locator('.ak-occlusion-edit img')));assert.equal(await add().locator('.ak-mask-edit').count(),2,'the masks came back');await add().getByRole('button',{name:'Add',exact:true}).click();await add().waitFor({state:'detached'});
    const o=(await notes()).find(n=>n.kind==='occlusion');assert.equal(await cards(o.id),2);assert.ok((await media()).includes(o.image));}
   else{await again();await toAdd();assert.ok(await seen(add().locator('.ak-occlusion-edit img')),'the image came back');await add().getByRole('button',{name:'Discard'}).click();}
   await gone();

   /* (6) Import text. */
   const panel=page.getByRole('dialog',{name:'Import text'}),toImport=async()=>{await tab().getByRole('tab',{name:'Decks'}).click();await tab().getByRole('button',{name:'Import text'}).click();await panel.waitFor();};
   await toImport();await panel.getByRole('textbox',{name:'Notes'}).fill('Lima is in {{c1::Peru}}\nOslo is in {{c1::Norway}}');await page.reload();await ready(page);await anki();assert.match(await tab().locator('.ak-unfinished').innerText(),/Text to import/);
   await toImport();assert.match(await panel.getByRole('textbox',{name:'Notes'}).inputValue(),/Oslo/);await page.waitForFunction(()=>/2 notes, 2 cards/.test(document.querySelector('.ak-text-summary')?.textContent||''));
   await panel.getByRole('button',{name:'Import',exact:true}).click();await panel.waitFor({state:'detached'});await gone();
   console.log('PASS '+name+': pictures and masks stay with the draft; text to import too');

   /* (7) localStorage has no room: the database keeps it. Neither has: it is said, and nothing pretends. */
   await page.evaluate(()=>{const set=Storage.prototype.setItem;window.__room=()=>{Storage.prototype.setItem=set;};Storage.prototype.setItem=function(k,v){if(k.startsWith('pos:anki-draft:'))throw new DOMException('full','QuotaExceededError');return set.call(this,k,v);};});
   await toAdd();await type(add(),'No {{c1::room}}');await page.waitForFunction(()=>/Kept on this device/.test(document.querySelector('.ak-kept').textContent));await again();await until(async()=>(await kept()).length===1,'the database gives it back');await toAdd();assert.equal(await text(add()).textContent(),'No {{c1::room}}');
   await page.evaluate(()=>{Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError');};const t=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(n,...a){if(n==='drafts')throw Error('full');return t.call(this,n,...a);};});
   await text(add()).click();await page.keyboard.insertText(' at all');await page.locator('.ak-kept.ak-error').filter({hasText:'no room to keep this'}).waitFor();page.once('dialog',d=>d.accept());await again();await toAdd();await add().getByRole('button',{name:'Discard'}).click();

   /* (8) Two pages write a new card at once: only on the Cards page, the OS opens in one tab at a time. */
   if(onCards){await toAdd();await type(add(),'Page one ');await page.waitForTimeout(400);const one=page,two=await start();page=two;await anki();await toAdd();assert.equal(await text(add()).textContent(),'Page one ');await text(add()).fill('Page two');await two.waitForTimeout(400);
    page=one;await text(add()).click();await page.keyboard.press('Control+End');await page.keyboard.insertText('goes on');await page.keyboard.press('Escape');page=two;await page.keyboard.press('Escape');
    await until(async()=>(await kept()).length===2,'both are kept');assert.deepEqual((await kept()).map(d=>d.text).sort(),['Page one goes on','Page two']);await one.close();
    /* A card open in one page is not taken for left behind by another that starts. */
    await page.evaluate(()=>{for(const d of PersonalOSAnkiDrafts.all())PersonalOSAnkiDrafts.drop(d.id);});await open();const was=(await notes()).length;await text(edit()).fill('Still {{c1::writing}}');await page.waitForTimeout(400);const three=await start();await three.waitForTimeout(500);
    assert.equal(await three.evaluate(()=>Object.values(stage2Test.repository.read('anki-v1')).some(v=>v.text==='Still {{c1::writing}}')),false);assert.equal((await notes()).length,was);await three.close();await page.keyboard.press('Escape');await gone();}
   /* (9) The cursor's line, seen by a marker put there after the frame is drawn and taken out again. */
   await page.evaluate(()=>{for(const d of PersonalOSAnkiDrafts.all())PersonalOSAnkiDrafts.drop(d.id);});await toAdd();
   const below=box=>box.evaluate(box=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const s=getSelection(),r=s.getRangeAt(0).cloneRange(),was=[];for(let e=box;e;e=e.parentElement)was.push([e,e.scrollTop]);
     const m=document.createElement('span');m.textContent='x';r.insertNode(m);const q=m.getBoundingClientRect();let low=innerHeight,high=0;for(let e=box;e;e=e.parentElement)if(/auto|scroll/.test(getComputedStyle(e).overflowY)){const b=e.getBoundingClientRect();low=Math.min(low,b.bottom);high=Math.max(high,b.top);}
     const back=document.createRange();back.setStartBefore(m);back.collapse(true);m.remove();s.removeAllRanges();s.addRange(back);for(const [e,y] of was)e.scrollTop=y;done(q.bottom>low?q.bottom-low:q.top<high?q.top-high:0);}))));
   for(const box of [text(add()),extra(add())]){await box.click();await page.keyboard.type('Line');for(let i=1;i<=30;i++){await page.keyboard.press('Enter');assert.equal(await below(box),0,`${name}: in sight after Enter ${i}`);}
    await page.keyboard.type('End');assert.equal(await below(box),0);for(let i=0;i<12;i++)await page.keyboard.press('ArrowUp');for(let i=1;i<=14;i++){await page.keyboard.press('Enter');assert.equal(await below(box),0,`${name}: in the middle, after Enter ${i}`);}}
   const tall=await text(add()).evaluate(b=>b.scrollHeight);await text(add()).click();await page.keyboard.press('Control+End');for(let i=0;i<3;i++)await page.keyboard.press('Enter');await page.keyboard.press('Control+z');assert.ok(await text(add()).evaluate(b=>b.scrollHeight)>=tall,'undo takes back the last lines only');
   await text(add()).evaluate(b=>{const dt=new DataTransfer();dt.setData('text/plain',Array.from({length:40},(_,i)=>'Pasted '+i).join('\n'));b.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));});assert.equal(await below(text(add())),0,'and after a long paste');
   await page.keyboard.press('Escape');await toAdd();assert.match(await text(add()).evaluate(b=>b.innerText),/^Line\n[\s\S]*Pasted 39$/,'all the lines are kept');await add().getByRole('button',{name:'Discard'}).click();
   assert.deepEqual(errors,[]);await ctx.close();
   console.log('PASS '+name+': without room in localStorage the database keeps it, without any it is said'+(onCards?'; two pages keep both':'')+'; Enter keeps the cursor in sight');
  }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
