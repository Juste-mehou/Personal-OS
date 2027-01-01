// Anki text import (v0.9.119), in the built app, on a laptop and a phone. Checks: Import text from the
// empty Anki tab; pasted lines in Anki's text format show what Import will add before it is pressed;
// Import adds the notes and cards to the deck named in the text (made, with its parent), says what it
// skipped and why (under #notetype:Cloze a front-tab-back line has no deletion, as in Anki), and the deck is studied with the text shown as typed; the same text again adds
// nothing; a .csv chosen as a file fills the box and goes to the deck chosen on screen; Undo removes
// what that import added; the records are in the workspace after a reload.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
const TEXT=['#separator:tab','#notetype:Cloze','#deck:Biology::Cells','The {{c1::mitochondria}} makes {{c2::ATP}}.\tPowerhouse','If {{c1::x < y}} & y > 0, then x < 0 is possible','No deletion on this line','#notetype:Basic is a comment here','Capital of France\tParis'].join('\n');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>window.PersonalOSAnki&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   await page.goto(app);await ready();
   await page.getByRole('button',{name:'Anki',exact:true}).click();
   const tab=page.getByRole('tabpanel',{name:'Anki'}),panel=page.getByRole('dialog',{name:'Import text'}),notes=()=>page.evaluate(()=>Object.keys(stage2Test.repository.read('anki-v1')||{}).filter(k=>k.startsWith('note:')).length);
   await tab.getByRole('button',{name:'Import text'}).click();
   await panel.waitFor();
   const box=await panel.locator('.ak-editor-panel').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=opts.viewport.width+1,name+': the panel fits the screen');
   // Tab parts the front of a line from its back (v0.9.170).
   await panel.getByRole('textbox',{name:'Notes'}).click();await page.keyboard.insertText('Capital of Peru');await page.keyboard.press('Tab');await page.keyboard.insertText('Lima');
   assert.equal(await panel.getByRole('textbox',{name:'Notes'}).inputValue(),'Capital of Peru\tLima');await page.waitForFunction(()=>/1 note, 1 card/.test(document.querySelector('.ak-text-summary')?.textContent||''));
   // Pasted text: the line under the box says what Import will add.
   await panel.getByRole('textbox',{name:'Notes'}).fill(TEXT);
   await page.waitForFunction(()=>/2 notes, 3 cards/.test(document.querySelector('.ak-text-summary')?.textContent||''));
   const summary=await panel.locator('.ak-text-summary').textContent();
   assert.match(summary,/into Biology::Cells, named in the text/);assert.match(summary,/2 lines skipped: line 6, no cloze deletion like \{\{c1::…\}\}; line 8, no cloze deletion/,'under #notetype:Cloze a front-tab-back line is a cloze without a deletion, as in Anki');
   await panel.getByRole('button',{name:'Import',exact:true}).click();await panel.waitFor({state:'detached'});
   const result=tab.locator('.ak-result');
   assert.match(await result.innerText(),/Added 2 notes \(3 cards\) to Biology::Cells\./);
   assert.match(await result.innerText(),/New decks: Biology, Biology::Cells\./);
   assert.match(await result.innerText(),/Skipped 2 lines: line 6 \(no cloze deletion.*line 8 \(/);
   assert.equal(await notes(),2);
   // The deck is there with its four new cards; studying it shows the text as typed.
   await tab.getByRole('button',{name:'Study Biology::Cells'}).waitFor();
   assert.equal(await tab.locator('.ak-deck',{has:page.getByRole('button',{name:'Study Biology::Cells'})}).locator('.ak-c-new').textContent(),'3');
   const shown=await page.evaluate(()=>{const m=PersonalOSAnki.model();return [...m.notes.values()].map(n=>n.text).sort();});
   assert.deepEqual(shown,['If {{c1::x &lt; y}} &amp; y &gt; 0, then x &lt; 0 is possible','The {{c1::mitochondria}} makes {{c2::ATP}}.']);
   await tab.getByRole('button',{name:'Study Biology::Cells'}).click();
   const faces=[];for(let i=0;i<3;i++){const t=await tab.locator('.ak-review .ak-face').textContent();faces.push(t);await tab.getByRole('button',{name:'Show answer'}).click();await tab.locator('.ak-answers button').nth(2).click();}
   assert.ok(faces.some(f=>f.includes('then x < 0 is possible')),name+': < and & show as typed: '+faces.join(' | '));
   await tab.getByRole('button',{name:'Decks',exact:true}).first().click();
   // The same text again adds nothing; there is nothing to undo.
   await tab.getByRole('button',{name:'Dismiss'}).click();
   await tab.getByRole('button',{name:'Import text'}).click();await panel.getByRole('textbox',{name:'Notes'}).fill(TEXT);
   await panel.getByRole('button',{name:'Import',exact:true}).click();await panel.waitFor({state:'detached'});
   assert.match(await result.innerText(),/No new notes\.\s+2 lines matched a note already here and changed nothing\./);
   assert.equal(await result.getByRole('button',{name:'Undo'}).count(),0);assert.equal(await notes(),2);
   await tab.getByRole('button',{name:'Dismiss'}).click();
   // A .csv file fills the box and goes to the deck chosen on screen; Undo takes it back.
   await tab.getByRole('button',{name:'Import text'}).click();
   await panel.getByRole('combobox',{name:'Deck'}).selectOption({label:'Default'});
   await panel.locator('input[type=file]').setInputFiles({name:'capitals.csv',mimeType:'text/csv',buffer:Buffer.from('Capital of Peru,Lima\nCapital of Chile,Santiago\n')});
   await page.waitForFunction(()=>/2 notes, 2 cards/.test(document.querySelector('.ak-text-summary')?.textContent||''));
   assert.match(await panel.getByRole('textbox',{name:'Notes'}).inputValue(),/^Capital of Peru,Lima/);
   assert.match(await panel.locator('.ak-text-summary').textContent(),/^2 notes, 2 cards$/,'a .csv: commas split front and back, a Basic card each');
   await panel.getByRole('button',{name:'Import',exact:true}).click();await panel.waitFor({state:'detached'});
   assert.match(await result.innerText(),/Added 2 notes \(2 cards\) to Default\./);assert.equal(await notes(),4);
   await result.getByRole('button',{name:'Undo'}).click();
   assert.match(await result.innerText(),/The text import was undone\./);
   await page.waitForFunction(()=>Object.keys(stage2Test.repository.read('anki-v1')).filter(k=>k.startsWith('note:')).length===2);
   assert.equal(await page.evaluate(()=>Object.values(stage2Test.repository.read('anki-v1')).filter(v=>v.noteId&&v.deckId==='1').length),0,'Undo removed the cards it added');
   // After a reload the import is still there.
   await page.evaluate(async()=>{PersonalOSAnki.flush();await stage2Test.repository.flush();});
   await page.reload();await ready();
   assert.equal(await notes(),2,name+': the notes are kept');
   assert.deepEqual(errors,[]);
   console.log('PASS anki text import '+name+': paste shows what will be added; adds to the deck named in the text; skips with reasons; text shown as typed; again adds nothing; a .csv to the chosen deck; Undo; kept after reload');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
