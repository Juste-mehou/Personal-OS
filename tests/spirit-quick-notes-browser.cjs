// Quick notes to Spirit (v0.9.88), with the clock fixed on Monday 2026-11-23 17:35 New York.
// The ✎ beside Spirit's pill opens a box: write, Save (or Ctrl/⌘+Enter). The note goes into the With
// Spirit log, a dated block stacked after the earlier ones, like a relationship's notes; "Your notes"
// lists them newest first. A draft survives closing the box. With no With Spirit activity yet, one is
// made under Relationships. On a phone the box's text is 16px, so iOS does not zoom.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#D85A30',level,archived:false,children});
const withSpirit=[node('work','Work','work',0,node('deep','Deep work','work',1)),node('rel','Relationships','rel',0,node('laila','Laila','rel',1),node('spirit','With Spirit','rel',1))];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  const start=async(tax,opts={})=>{const ctx=await browser.newContext({viewport:{width:1100,height:900},timezoneId:'America/New_York',...opts}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   await page.clock.install({time:new Date('2026-11-23T17:35:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory);
   await page.evaluate(async t=>{const app=stage2Test.app();app.set('taxonomy',t);app.set('node-notes',{spirit:{text:'[2026-11-20 09:10]\nEarlier thought',updatedAt:'2026-11-20T14:10:00Z'}});await stage2Test.repository.flush();},tax);
   const pill=page.getByRole('region',{name:'Spirit for this day'});await pill.waitFor();return {ctx,page,errors,pill};};
  const log=(page,id)=>page.evaluate(id=>stage2Test.repository.read('node-notes')?.[id]?.text||'',id);
  const {ctx,page,errors,pill}=await start(withSpirit);
  const pen=pill.getByRole('button',{name:'Quick note',exact:true});await pen.click();
  const box=pill.getByRole('group',{name:'Quick note'}),text=box.getByLabel('Your note');
  assert.equal(await text.evaluate(x=>x===document.activeElement),true,'ready to type');
  assert.equal(await box.getByRole('button',{name:'Save'}).isDisabled(),true);
  await text.fill('Ask Spirit to remind me about the visa photos');await box.getByRole('button',{name:'Save'}).click();
  await box.waitFor({state:'detached'});assert.equal(await pen.textContent(),'✓','a tick says it is saved');
  assert.equal(await log(page,'spirit'),'[2026-11-20 09:10]\nEarlier thought\n\n[2026-11-23 17:35]\nAsk Spirit to remind me about the visa photos','stacked after the earlier notes, dated');
  // A draft survives closing; Ctrl+Enter saves.
  await pen.click();await text.fill('half a thought');await page.keyboard.press('Escape');await box.waitFor({state:'detached'});
  await pen.click();assert.equal(await text.inputValue(),'half a thought','the draft is kept');
  await text.fill('Second note\non two lines');await page.keyboard.press('Control+Enter');await box.waitFor({state:'detached'});
  assert.match(await log(page,'spirit'),/\n\n\[2026-11-23 17:35\]\nSecond note\non two lines$/);
  // Your notes: newest first.
  await pen.click();await box.getByRole('button',{name:'Your notes (3)'}).click();
  assert.deepEqual((await box.locator('.sp-day-quick-list li').allInnerTexts()).map(x=>x.replace(/\s+/g,' ')),
   ['Mon, Nov 23 · 5:35 PM Second note on two lines','Mon, Nov 23 · 5:35 PM Ask Spirit to remind me about the visa photos','Fri, Nov 20 · 9:10 AM Earlier thought']);
  assert.equal(errors.length,0,errors.join('\n'));await ctx.close();
  console.log('PASS ✎ beside the pill: write, Save or Ctrl+Enter; the note is stacked, dated, in the With Spirit log; the draft survives closing; Your notes lists them newest first');
  // No With Spirit yet: made under Relationships.
  const two=await start(withSpirit.map(n=>n.id==='rel'?{...n,children:n.children.filter(c=>c.id!=='spirit')}:n));
  await two.pill.getByRole('button',{name:'Quick note',exact:true}).click();await two.pill.getByLabel('Your note').fill('First one');await two.pill.getByRole('button',{name:'Save'}).click();
  const made=await two.page.evaluate(()=>{const rel=stage2Test.repository.read('taxonomy').find(n=>n.id==='rel'),n=rel.children.find(c=>c.label==='With Spirit');return n&&[n.bucket,stage2Test.repository.read('node-notes')[n.id].text];});
  assert.deepEqual(made,['rel','[2026-11-23 17:35]\nFirst one'],'With Spirit made under Relationships, note in its log');
  assert.equal(two.errors.length,0,two.errors.join('\n'));await two.ctx.close();
  console.log('PASS with no With Spirit activity yet, one is made under Relationships for the notes');
  // A phone.
  const ph=await start(withSpirit,{viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await ph.pill.getByRole('button',{name:'Quick note',exact:true}).tap();const t=ph.pill.getByLabel('Your note');await t.waitFor();
  assert.equal(await t.evaluate(x=>getComputedStyle(x).fontSize),'16px');
  const b=await ph.pill.getByRole('group',{name:'Quick note'}).boundingBox();assert.ok(b.x>=0&&b.x+b.width<=390,'fits the screen');
  assert.equal(ph.errors.length,0,ph.errors.join('\n'));await ph.ctx.close();
  console.log('PASS on a phone the box fits the screen and its text does not make iOS zoom');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
