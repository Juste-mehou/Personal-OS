// Writing a card (v0.9.167), in the built app, on a laptop and a phone, and on the Cards page (node -r
// ./tests/support/voice-on-cards.cjs). (1) The text box: bold, lists, colors and deletions, as typed and by the tools, give
// Anki's HTML, one undo each; what a card said before comes back letter for letter, and nothing in it runs. (2) The tools and
// Save stay in sight over a long card, over a phone's keyboard too, and a press on them leaves the cursor in the text.
// (3) A new card saved leaves an empty editor of the same type, with the deck and the tags; those alone are no draft.
// (7) Tab writes a tab, or makes a bullet one of the line above it, and never leaves the text (v0.9.170).
// (4) An existing card says Save, shows its dates, and closes. (5) The card in a review looks as written. (6) Down a long card the review's bar stays in sight.
const assert=require('assert/strict'),path=require('path'),http=require('http'),fs=require('fs'),{chromium}=require('playwright');
const onCards=!!globalThis.onCards,shots=process.env.SHOTS;
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(__dirname,'../dist',decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(path.join(__dirname,'../dist'))||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end();}r.setHeader('Content-Type',f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');r.end(fs.readFileSync(f));});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const app=`http://localhost:${server.address().port}/test.html`;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 const open=async opts=>{const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'});await ctx.addInitScript(()=>localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,noPrep:true})));
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(app);await page.waitForFunction(()=>window.PersonalOSAnki&&document.querySelector('.ak-launcher')&&!document.getElementById('pos-workspace-chrome').dataset.opening);return {ctx,page,errors};};
 try{
  /* (1) The box alone. t(name, a card's text, what to select, what to do, what the card says then). */
  if(!onCards){const {ctx,page,errors}=await open({viewport:{width:900,height:700}});let done=0;
  const t=async(name,html,sel,steps,want)=>{await page.evaluate(html=>{window.F?.node.remove();window.F=PersonalOSAnkiImages.field({label:'t',value:html,look:async()=>null,add:null});F.node.style.cssText='position:fixed;inset:0;z-index:99999';document.body.append(F.node);F.node.focus();},html);
   assert.equal(await page.evaluate(()=>F.value),html,name+': untouched, letter for letter');
   if(sel)await page.evaluate(sel=>{const x=F.node,find=(t,end)=>{const w=document.createTreeWalker(x,NodeFilter.SHOW_TEXT);while(w.nextNode()){const i=w.currentNode.data.indexOf(t);if(i>=0)return [w.currentNode,i+(end?t.length:0)];}};const s=getSelection(),r=document.createRange();r.setStart(...find(sel[0],sel[2]));r.setEnd(...find(sel[1]||sel[0],true));s.removeAllRanges();s.addRange(r);},sel);else await page.evaluate(()=>F.select(1e6));
   for(const k of steps){if(Array.isArray(k))await page.evaluate(([m,...a])=>F[m](...a),k);else if(k.startsWith('t:'))await page.keyboard.insertText(k.slice(2));else await page.keyboard.press(k);}
   assert.equal(await page.evaluate(()=>F.value),want,name);assert.equal(await page.evaluate(()=>document.activeElement===F.node),true,name+': the cursor is still in the box');done++;};
  const C=['wrap','{{c1::','}}'];
  await t('bold','one two three',['two'],[['format','bold']],'one <b>two</b> three');
  await t('bold undone','one two three',['two'],[['format','bold'],'Control+z'],'one two three');
  await t('ctrl b','one two three',['two'],['Control+b'],'one <b>two</b> three');
  await t('ctrl i u','one two three',['two'],['Control+i','Control+u'],'one <i><u>two</u></i> three');
  await t('unbold middle','one <b>two three four</b>',['three'],[['format','bold']],'one <b>two </b>three<b> four</b>');
  await t('unbold strong','one <strong class="q">two</strong> x',['two'],[['format','bold']],'one <span class="q">two</span> x');await t('styles canonical','<SPAN STYLE="color:red">a</SPAN> b',['b'],['t:c'],'<span style="color: red;">a</span> c');
  await t('type B then letters','ab ',null,[['format','bold'],'t:cd'],'ab <b>cd</b>');
  await t('color','one two three',['two'],[['format','foreColor','#e0443e',true]],'one <span style="color: rgb(224, 68, 62);">two</span> three');
  await t('mark','one two three',['two'],[['format','hiliteColor','rgba(255, 213, 0, 0.4)',true]],'one <span style="background-color: rgba(255, 213, 0, 0.4);">two</span> three');
  await t('mark off','one <span style="background-color:yellow">two</span> three',['two'],[['format','hiliteColor','transparent',true]],'one two three');
  await t('mark off keeps rest','one <span style="background-color:yellow;font-size:20px">two</span> three',['two'],[['format','hiliteColor','transparent',true]],'one <span style="font-size: 20px;">two</span> three');
  await t('font color changed','one <font color="#ff0000" size="4">two</font> x',['two'],[['format','foreColor','rgb(26, 25, 23)',true]],'one <font size="4">two</font> x');
  await t('clear','a <b><i>two</i></b> <span style="color:red">x</span>',['two','x'],[['format','removeFormat']],'a two x');
  await t('list','a<br>b<br>c',['a','c'],[['format','insertUnorderedList']],'<ul><li>a</li><li>b</li><li>c</li></ul>');
  await t('list line','a<br>b<br>c',['b'],[['format','insertOrderedList']],'a<br><ol><li>b</li></ol>c');
  await t('list typed','',null,[['format','insertUnorderedList'],'t:one','Enter','t:two','Enter','Enter','t:after','Enter','t:next'],'<ul><li>one</li><li>two</li></ul>after<br>next');
  await t('list trailing empty','',null,[['format','insertUnorderedList'],'t:one','Enter'],'<ul><li>one</li></ul>');
  await t('list only empty','',null,[['format','insertUnorderedList']],'');
  await t('list exit twice','',null,[['format','insertUnorderedList'],'t:one','Enter','Enter','Enter','t:x'],'<ul><li>one</li></ul><br>x');
  await t('unlist','<ul><li>a</li><li>b</li></ul>',['a','b'],[['format','insertUnorderedList']],'a<br>b');
  await t('ul to ol by key','<ul><li>a</li><li>b</li></ul>',['a','b'],['Control+Shift+Digit7'],'<ol><li>a</li><li>b</li></ol>');
  await t('shift enter in li','<ul><li>a</li></ul>',null,['Shift+Enter','t:b'],'<ul><li>a<br>b</li></ul>');
  await t('enter','First',null,['Enter','t:b','Enter','Enter','t:c'],'First<br>b<br><br>c');
  await t('cloze plain','one two three',['two'],[C],'one {{c1::two}} three');
  await t('cloze plain undone at once','one two three',['two'],[C,'Control+z'],'one two three');
  await t('cloze in bold','one <b>two three four</b>',['three'],[C],'one <b>two {{c1::three}} four</b>');
  await t('cloze in bold undone at once','one <b>two three four</b>',['three'],[C,'Control+z'],'one <b>two three four</b>');
  await t('cloze in color','one <span style="color: red;">two three four</span>',['three'],[C],'one <span style="color: red;">two {{c1::three}} four</span>');
  await t('cloze whole bold','one <b>two</b> x',['two'],[C],'one <b>{{c1::two}}</b> x');
  await t('cloze then type over','one <b>two</b> x',['two'],[C,'t:NEW'],'one <b>{{c1::NEW}}</b> x');
  await t('cloze across','one <b>two three</b>',['one','two'],[C],'{{c1::one <b>two</b>}}<b> three</b>');
  await t('cloze across 2','<b>one two</b> three four',['two','three'],[C],'<b>one </b>{{c1::<b>two</b> three}} four');
  await t('cloze in li','<ul><li>aa bb cc</li><li>d</li></ul>',['bb'],[C],'<ul><li>aa {{c1::bb}} cc</li><li>d</li></ul>');
  await t('cloze li whole','<ul><li>aa</li><li>d</li></ul>',['aa'],[C],'<ul><li>{{c1::aa}}</li><li>d</li></ul>');
  await t('cloze across lis','<ul><li>aa</li><li>b <b>c</b></li><li>d</li></ul>x',['aa','d'],[C],'<ul><li>{{c1::aa}}</li><li>{{c1::b <b>c</b>}}</li><li>{{c1::d}}</li></ul>x');
  await t('cloze text and li','x y<ul><li>aa</li><li>d</li></ul>',['y','aa'],[C],'x {{c1::y}}<ul><li>{{c1::aa}}</li><li>d</li></ul>');
  await t('cloze empty','ab ',null,[C,'t:q'],'ab {{c1::q}}');
  await t('cloze across br','a b<br>c d',['b','c'],[C],'a {{c1::b<br>c}} d');
  await t('copy paste bold','one <b>two</b> x',['two'],['Control+c','Control+End','Control+v'],'one <b>two</b> x<b>two</b>');
  await t('cut paste list','<ul><li>a</li><li>b</li></ul>x',['a','b'],['Control+c','Control+End','Control+v'],'<ul><li>a</li><li>b</li></ul>x<ul><li>a</li><li>b</li></ul>');
  await t('insert words in bold','one <b>tw</b> x',['w','w',true],[['insert','O']],'one <b>twO</b> x');
  const anki='<div><b>Rate</b> &lt; 5&nbsp;%</div>\n<ul>\n<li class="z">{{c1::a &amp; b::hint}}</li></ul>x<br />y&nbsp;<img class="z" src="a b\'s.png" width=20><a href="https://x.y">l</a><table><tr><td>1</td></tr></table><b>loose<br><br>';
  await t('anki html','' +anki,['x'],['t:Q'],'<div><b>Rate</b> &lt; 5&nbsp;%</div><ul><li class="z">{{c1::a &amp; b::hint}}</li></ul>Q<br />y&nbsp;<img class="z" src="a b\'s.png" width=20><a href="https://x.y">l</a><table><tr><td>1</td></tr></table><b>loose');
  await t('divs','<div>a</div><div><br></div><div>b</div>',['b'],['t:c'],'<div>a</div><div><br></div><div>c</div>');
  await t('div line emptied','<div>a</div><div>b</div><div>c</div>',['b'],['Delete'],'<div>a</div><div><br></div><div>c</div>');
  await t('misnested','<b>a<i>b</b>c</i>',['c'],['t:d'],'<b>a<i>b</b>d</i>');
  await t('unsafe','<span onclick="alert(1)" style="position:fixed;color:red">a</span><script>1</script><img src=x onerror="window.HACK=1">b',['b'],['t:c'],'<span onclick="alert(1)" style="position:fixed;color:red">a</span><script>1</script><img src=x onerror="window.HACK=1">c');
  assert.deepEqual(await page.evaluate(()=>[window.HACK,F.node.querySelector('span').getAttribute('onclick'),F.node.querySelector('span').style.position]),[undefined,null,''],'nothing of a card runs, or leaves the box');
  await t('pre','<pre>a\n b</pre>',['b'],['t:c'],'<pre>a\n c</pre>');
  await t('newline source','a\nb <b>x</b>\n<b>y</b>',['a'],['t:c'],'c b <b>x</b> <b>y</b>');
  await t('mac nbsp','a',null,['t:\u00a0b'],'a&nbsp;b');
  await t('select all, type','<ul><li>a</li><li>b</li></ul>',null,['Control+a','t:q'],'<ul><li>q</li></ul>');
  await t('clear a list by selecting it','<ul><li>a</li></ul>',null,['Control+a','Backspace','Backspace','t:q'],'q');
  /* Tab (v0.9.170): a tab, or in a list one level in; Shift takes it back; nothing selected is lost, and the cursor stays in the box. */
  const T='\u2003\u2003',UL=['format','insertUnorderedList'];
  await t('tab','ab',null,['Tab','t:c'],'ab'+T+'c');
  await t('tab in the middle','ab',['a','a',true],['Tab','t:c'],'a'+T+'cb');
  await t('tab is one undo','ab',null,['Tab','Control+z'],'ab');
  await t('tab: typed, tab, undone','',null,['t:ab','Tab','Control+z'],'ab');
  await t('tab, one backspace','ab',null,['Tab','Backspace','t:c'],'abc');
  await t('tab, backspace, undone','ab',null,['Tab','Backspace','Control+z'],'ab'+T);
  await t('tab and back','ab',null,['Tab','Shift+Tab','t:c'],'abc');
  await t('tab: back from inside the line',T+'ab',null,['Shift+Tab','t:c'],'abc');
  await t('tab: back with no tab','a<br>b',null,['Shift+Tab','t:c'],'a<br>bc');
  await t('tab: back on an empty line','',null,['Tab','t:a','Enter','Shift+Tab','t:b'],T+'a<br>b');
  await t('tab in bold','<b>ab</b>',null,['Tab','t:c'],'<b>ab'+T+'c</b>');
  await t('tab on words keeps them','one two',['two'],['Tab'],T+'one two');
  await t('tab on words, then type','one two',['two'],['Tab','t:X'],T+'one X');
  await t('tab on lines','a<br>b<br><br>c<br>d',['b','c'],['Tab'],'a<br>'+T+'b<br><br>'+T+'c<br>d');
  await t('tab on lines and back','a<br>b<br>c',['a','c'],['Tab','Shift+Tab'],'a<br>b<br>c');
  await t('tab on lines, type over','a<br>b<br>c',['b','c'],['Tab','t:X'],'a<br>'+T+'X');
  await t('tab on div lines','<div>a</div><div>b</div><div>c</div>',['b','c'],['Tab'],'<div>a</div><div>'+T+'b</div><div>'+T+'c</div>');
  await t('tab: sub','<ul><li>a</li><li>b</li><li>c</li></ul>',['b','b',true],['Tab','t:x'],'<ul><li>a<ul><li>bx</li></ul></li><li>c</li></ul>');
  await t('tab: sub at the end','<ul><li>a</li><li>b</li></ul>',null,['Tab','t:x'],'<ul><li>a<ul><li>bx</li></ul></li></ul>');
  await t('tab: sub undone','<ul><li>a</li><li>b</li></ul>',null,['Tab','Control+z'],'<ul><li>a</li><li>b</li></ul>');
  await t('tab: sub and back','<ul><li>a</li><li>b</li></ul>',null,['Tab','Shift+Tab','t:x'],'<ul><li>a</li><li>bx</li></ul>');
  await t('tab: sub typed','',null,[UL,'t:one','Enter','Tab','t:two','Enter','Tab','t:three','Enter','Shift+Tab','t:four','Enter','Shift+Tab','t:five'],'<ul><li>one<ul><li>two<ul><li>three</li></ul></li><li>four</li></ul></li><li>five</li></ul>');
  await t('tab: sub, enter twice','',null,[UL,'t:one','Enter','Tab','t:two','Enter','Enter','t:x','Enter','Enter','t:y'],'<ul><li>one<ul><li>two</li></ul></li><li>x</li></ul>y');
  await t('tab: empty sub, backspace','',null,[UL,'t:one','Enter','Tab','Backspace','t:x'],'<ul><li>one</li><li>x</li></ul>');
  await t('tab: first bullet','<ul><li>a</li><li>b</li></ul>',['a','a',true],['Tab'],'<ul><ul><li>a</li></ul><li>b</li></ul>');
  await t('tab: outer bullet stays','<ul><li>a</li><li>b</li></ul>',null,['Shift+Tab','t:x'],'<ul><li>a</li><li>bx</li></ul>');
  await t('tab: several bullets','<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>',['b','c'],['Tab'],'<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>');
  await t('tab: several bullets and back','<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>',['b','c'],['Tab','Shift+Tab'],'<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>');
  await t('tab: numbers','<ol><li>a</li><li>b</li><li>c</li></ol>',['b','b',true],['Tab'],'<ol><li>a<ol><li>b</li></ol></li><li>c</li></ol>');
  await t('tab: words and bullets','x<ul><li>a</li><li>b</li></ul>y',['x','y'],['Tab'],T+'x<ul><ul><li>a</li><li>b</li></ul></ul>'+T+'y');
  await t('tab: bullets and words','<ul><li>z</li><li>a</li><li>b</li></ul>y<br>w',['a','y'],['Tab'],'<ul><li>z<ul><li>a</li><li>b</li></ul></li></ul>'+T+'y<br>w');
  await t('tab: and back','<ul><li>z</li><li>a</li><li>b</li></ul>y<br>w',['a','y'],['Tab','Shift+Tab'],'<ul><li>z</li><li>a</li><li>b</li></ul>y<br>w');
  await t('tab: two lines in a bullet','<ul><li>a</li><li>b<br>c</li></ul>',null,['Tab'],'<ul><li>a<ul><li>b<br>c</li></ul></li></ul>');
  await t('tab: bold, cloze','<ul><li>a</li><li>x <b>{{c1::b}}</b> <span style="color: red;">y</span></li></ul>',null,['Tab'],'<ul><li>a<ul><li>x <b>{{c1::b}}</b> <span style="color: red;">y</span></li></ul></li></ul>');
  await t('tab: picture','<ul><li>a</li><li><img src="x.png"></li></ul>',null,['Tab'],'<ul><li>a<ul><li><img src="x.png"></li></ul></li></ul>');
  await t('tab: class','<ul class="q"><li class="y">a</li><li class="z">b</li></ul>',null,['Tab'],'<ul class="q"><li class="y">a<ul><li class="z">b</li></ul></li></ul>');
  await t('tab: in the line, kept','<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>',null,['t:x'],'<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>dx</li></ul>');
  await t('tab: beside, kept','<ul><li>a</li><ul><li>b</li><li>c</li></ul><li>d</li></ul>',null,['t:x'],'<ul><li>a</li><ul><li>b</li><li>c</li></ul><li>dx</li></ul>');
  await t('tab: in the line, class and words after','<ul><li>a<ul class="k"><li>b</li></ul></li><li>c<ol><li>e</li></ol>after</li><li>d</li></ul>',null,['t:x'],'<ul><li>a<ul class="k"><li>b</li></ul></li><li>c<ol><li>e</li></ol>after</li><li>dx</li></ul>');
  await t('tab: in the line, spaced','<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul>\n</li>\n<li>d</li></ul>',null,['t:x'],'<ul><li>a<ul><li>b</li></ul></li><li>dx</li></ul>');
  await t('tab: in the line, back','<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>',['b','b',true],['Shift+Tab'],'<ul><li>a</li><li>b<ul><li>c</li></ul></li><li>d</li></ul>');
  await t('tab: in the line, back c','<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>',['c','c',true],['Shift+Tab'],'<ul><li>a<ul><li>b</li></ul></li><li>c</li><li>d</li></ul>');
  await t('tab: joins the one above','<ul><li>a<ul><li>b</li></ul></li><li>d</li></ul>',null,['Tab'],'<ul><li>a<ul><li>b</li><li>d</li></ul></li></ul>');
  await t('tab: a block in a bullet','<ul><li>a</li><li><div>b</div></li></ul>',null,['Tab','t:x'],'<ul><li>a</li><li><div>b'+T+'x</div></li></ul>');
  await t('tab: empty list in line','<ul><li><ul><li>b</li></ul></li></ul>',null,['t:x'],'<ul><li><ul><li>bx</li></ul></li></ul>');
  await t('tab: copy and paste sub','<ul><li>a</li><ul><li>b</li></ul></ul>x',['a','b'],['Control+c','Control+End','Control+v'],'<ul><li>a</li><ul><li>b</li></ul></ul>x<ul><li>a<ul><li>b</li></ul></li></ul>');
  await t('tab: cloze over sub','<ul><li>a</li><li>b</li></ul>',null,['Tab','Control+a',C],'<ul><li>{{c1::a}}<ul><li>{{c1::b}}</li></ul></li></ul>');
  await t('tab first','ab',null,['Home','Tab','t:c'],T+'cab');
  await t('tab in an empty box','',null,['Tab','t:c'],T+'c');
  await t('tab: bullet, cursor first','<ul><li>a</li><li>bb</li></ul>',['bb'],['Home','Tab','t:x'],'<ul><li>a<ul><li>xbb</li></ul></li></ul>');
  await t('tab: whole words of a bullet','<ul><li>a</li><li>b c</li></ul>',['c'],['Tab','t:x'],'<ul><li>a<ul><li>b x</li></ul></li></ul>');
  await t('tab: three deep and out','',null,[UL,'t:a','Enter','Tab','t:b','Enter','Tab','t:c','Shift+Tab','Shift+Tab','Shift+Tab','t:x'],'<ul><li>a<ul><li>b</li></ul></li><li>cx</li></ul>');
  await t('tab: after a list','<ul><li>a</li></ul>b',null,['Tab','t:x'],'<ul><li>a</li></ul>b'+T+'x');
  await t('tab: select all in a list','<ul><li>a</li><li>b</li></ul>',null,['Control+a','Tab','Shift+Tab'],'<ul><li>a</li><li>b</li></ul>');
  await page.evaluate(()=>F.node.remove());assert.deepEqual(errors,[]);await ctx.close();console.log('PASS the text box: '+done+' ways of writing, formatting, undoing and pasting give the text they should');}

  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:800}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const {ctx,page,errors}=await open(opts),phone=name==='phone',tab=page.getByRole('tabpanel',{name:'Anki'}),add=page.getByRole('dialog',{name:'Add note'}),edit=page.getByRole('dialog',{name:'Edit note'}),text=d=>d.getByLabel('Text',{exact:true});
   const press=l=>phone?l.tap():l.click(),shot=async n=>{if(shots)await page.screenshot({path:path.join(shots,'write-'+(onCards?'cards-':'')+name+'-'+n+'.png')});},notes=()=>page.evaluate(()=>[...PersonalOSAnki.model().notes.values()].sort((a,b)=>a.created-b.created));
   const focused=()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),cheer=page.locator('.ak-cheer'),said=[],tool=(d,n)=>d.getByRole('toolbar',{name:'Writing tools'}).getByRole('button',{name:n,exact:true});
   /* Wholly seen: inside the window that is seen, and nothing drawn over it. */
   const inSight=l=>l.evaluate(b=>{const r=b.getBoundingClientRect(),v=visualViewport,x=r.left+r.width/2,y=r.top+r.height/2;return r.width>0&&r.top>=v.offsetTop&&r.bottom<=v.offsetTop+v.height&&r.left>=0&&r.right<=innerWidth&&b.contains(document.elementFromPoint(x,y));});
   const keyboard=px=>page.evaluate(px=>{const v=window.visualViewport;if(px)Object.defineProperty(v,'height',{configurable:true,get:()=>innerHeight-px});else delete v.height;v.dispatchEvent(new Event('resize'));},px);
   await page.getByRole('button',{name:'Anki',exact:true}).click();await page.evaluate(()=>{PersonalOSAnki.write({'deck:7':{name:'Med::Renal',presetId:'1',description:'',created:1}},[],{now:true});PersonalOSAnki.open('decks');});

   /* (2) A long card with many deletions. */
   await press(tab.getByRole('tab',{name:'Add'}));await add.waitFor();const save=add.getByRole('button',{name:'Save',exact:true});assert.equal(await add.getByRole('button',{name:'Add',exact:true}).count(),0,'the word is Save');
   await add.getByLabel('Deck').selectOption({label:'Med::Renal'});await add.getByLabel('Tags').fill('renal  pharm');await text(add).click();
   if(phone)await keyboard(336);
   for(let i=1;i<=9;i++){await page.keyboard.insertText('Line '+i+' of a long card, with {{c'+i+'::a deletion}} in it, that goes on for a while.');await page.keyboard.press('Enter');}
   await page.keyboard.insertText('Last');await page.waitForTimeout(120);
   for(const b of [save,add.getByRole('button',{name:'Close',exact:true}),tool(add,'Bold'),tool(add,'[…] New cloze'),tool(add,'Clear formatting')])assert.ok(await inSight(b),name+': in sight while writing: '+await b.evaluate(x=>x.getAttribute('aria-label')||x.textContent));
   assert.ok(await page.evaluate(()=>{const s=getSelection(),r=document.createRange();r.setStart(s.focusNode,Math.max(0,s.focusOffset-1));r.setEnd(s.focusNode,s.focusOffset);const c=r.getBoundingClientRect(),b=document.querySelector('.ak-writer-body').getBoundingClientRect();return c.height>0&&c.top>=b.top&&c.bottom<=b.bottom;}),name+': the cursor is between the two bars');await shot('1-long');
   assert.ok(await page.evaluate(()=>{return ['.ak-bar','.ak-writer-body','.ak-writer-foot'].every(q=>{const p=document.querySelector(q);return p.scrollWidth<=p.clientWidth;});}),'the tools fit the width');
   await add.locator('.ak-writer-body').evaluate(b=>{b.scrollTop=1e6;});assert.ok(await inSight(save),'and at the end of the card');await add.locator('.ak-writer-body').evaluate(b=>{b.scrollTop=0;});assert.ok(await inSight(save),'and at its beginning');

   /* Several cards from one text are told apart by their number. */
   const numbers=()=>add.locator('.ak-preview-no').allTextContents();assert.deepEqual(await numbers(),[1,2,3,4,5,6,7,8,9].map(i=>'Card '+i));assert.equal(await add.locator('.ak-preview-head').textContent(),'9 cards. The front of each:');assert.match(await add.getByRole('group',{name:'Card 2',exact:true}).locator('.ak-preview-card').textContent(),/with a deletion in it.*with \[\.\.\.\] in it/s);
   await add.getByRole('group',{name:'Card 2',exact:true}).evaluate(n=>{const b=n.closest('.ak-writer-body');b.scrollTop+=n.getBoundingClientRect().top-b.getBoundingClientRect().top+20;});await page.waitForTimeout(500);await shot('8-numbers');assert.ok(await inSight(add.getByRole('group',{name:'Card 2',exact:true}).locator('strong')),'the number stays while its card scrolls by');assert.ok(await inSight(add.getByRole('button',{name:'Close',exact:true})),'nothing stands over the ×');assert.equal(await page.locator('.pos-dict').isVisible(),false,'the microphone waits for its text to be in sight');await text(add).click();await page.keyboard.press('Control+a');await page.keyboard.insertText('One {{c1::a}}, two {{c3::b}}');await page.waitForTimeout(60);assert.deepEqual(await numbers(),['Card 1','Card 2c3']);await page.keyboard.press('Control+a');await page.keyboard.insertText('One {{c1::a}}');await page.waitForTimeout(60);assert.deepEqual(await numbers(),[],'one card alone needs no number');assert.equal(await add.locator('.ak-preview-head').textContent(),'Card (front):');
   /* A larger window, by its button and by its edges; the text has the room, and the next card's window is as large. */
   const enlarge=add.getByRole('button',{name:'Enlarge the window'}),panel=add.locator('.ak-editor-panel'),wide=async()=>Math.round((await panel.boundingBox()).width);if(phone)assert.equal(await enlarge.isVisible(),false,'a phone has a sheet, its height set by its edge');else{
    const w=await wide();await text(add).click();await press(enlarge);assert.ok(await wide()>=1250);assert.equal(await focused(),'Text');assert.ok((await text(add).boundingBox()).height>250);assert.ok(await inSight(save));await shot('7-large');await press(add.getByRole('button',{name:'Make the window smaller'}));assert.equal(await wide(),w);
    const corner=add.locator('.an-grip[data-edge=se]'),c=await corner.boundingBox();await page.mouse.move(c.x+10,c.y+10);await page.mouse.down();await page.mouse.move(c.x+110,c.y-90,{steps:5});await page.mouse.up();const d=await corner.boundingBox();assert.deepEqual([Math.round(d.x-c.x),Math.round(d.y-c.y)],[100,-100],'the corner follows the pointer');assert.equal(await wide(),w+100);}
   /* The tools, with the cursor where it was. */
   await text(add).click();await page.keyboard.press('Control+a');await page.keyboard.press('Delete');await page.keyboard.insertText('Loop ');await press(tool(add,'Bold'));assert.equal(await tool(add,'Bold').getAttribute('aria-pressed'),'true');assert.equal(await focused(),'Text','the cursor stays in the text');
   await page.keyboard.insertText('diuretics');await press(tool(add,'Bold'));await page.keyboard.insertText(' cause:');await page.keyboard.press('Enter');await press(tool(add,'Bulleted list'));await page.keyboard.insertText('low potassium');await page.keyboard.press('Enter');await page.keyboard.insertText('ototoxicity');
   await page.keyboard.press('Shift+Home');await press(tool(add,'Highlight'));await press(add.getByRole('group',{name:'Highlight'}).getByRole('button',{name:'Yellow'}));assert.equal(await add.getByRole('group',{name:'Highlight'}).count(),0,'the colors go once one is chosen');assert.equal(await focused(),'Text');
   await press(tool(add,'Text color'));await shot('2-colors');assert.equal(await add.getByRole('group',{name:'Text color'}).count(),1);await page.keyboard.press('Escape');assert.equal(await add.getByRole('group',{name:'Text color'}).count(),0);assert.equal(await add.count(),1,'Escape closes the colors, not the editor');
   await press(tool(add,'[…] New cloze'));
   const want='Loop <b>diuretics</b> cause:<br><ul><li>low potassium</li><li><span style="background-color: rgba(255, 213, 0, 0.4);">{{c1::ototoxicity}}</span></li></ul>';
   /* (3) Saved: an empty one, the same deck and tags, the cursor in the text. */
   await press(save);await cheer.getByText('1 new card in Med::Renal').waitFor();assert.ok(await cheer.locator('strong').evaluate(n=>parseFloat(getComputedStyle(n).fontSize))>=24,'said large');said.push(await cheer.locator('strong').textContent());let all=await notes();assert.equal(all.length,1);assert.equal(all[0].text,want);assert.deepEqual([all[0].deckId,all[0].tags],['7',['renal','pharm']]);
   assert.equal(await page.getByRole('dialog').count(),1);if(!phone){assert.equal(await wide(),820,'as large as the last one');await add.locator('.an-grip[data-edge=e]').dblclick();assert.equal(await wide(),720,'a double click on an edge: the usual size');}assert.equal(await text(add).textContent(),'');assert.equal(await add.getByLabel('Deck').evaluate(s=>s.selectedOptions[0].text),'Med::Renal');assert.equal(await add.getByLabel('Tags').inputValue(),'renal pharm');assert.equal(await focused(),'Text');await shot('3-next');
   await page.waitForTimeout(750);await press(save);await add.getByText(/Add at least one cloze deletion/).waitFor();assert.ok(await inSight(add.getByText(/Add at least one cloze deletion/)),'what is wrong is said beside Save');assert.equal((await notes()).length,1);
   await text(add).click();await page.keyboard.insertText('Aldosterone acts on the principal cells');await page.keyboard.press('Shift+Control+ArrowLeft');await page.keyboard.press('Shift+Control+ArrowLeft');await page.keyboard.press('Control+Shift+c');await page.keyboard.press('Control+Enter');await page.waitForFunction(()=>PersonalOSAnki.model().notes.size===2);
   assert.equal((await notes())[1].text,'Aldosterone acts on the {{c1::principal cells}}');await cheer.getByText('1 new card in Med::Renal').waitFor();said.push(await cheer.locator('strong').last().textContent());assert.notEqual(said[0],said[1],'not the same words twice in a row');if(phone)await keyboard(0);
   /* A double click on Save saves once, and the next card is not told off for being empty. */
   {await text(add).click();await page.keyboard.insertText('Twice {{c1::clicked}}');const b=await save.boundingBox();await page.mouse.dblclick(b.x+b.width/2,b.y+b.height/2);const next=await save.boundingBox();assert.ok(Math.abs(next.y-b.y)<2&&Math.abs(next.x-b.x)<2,'Save stays under the pointer for the next card');await page.waitForFunction(()=>PersonalOSAnki.model().notes.size===3);await page.waitForTimeout(150);assert.equal(await add.locator('.ak-error').first().textContent(),'');assert.equal(await cheer.count(),1);await cheer.waitFor({state:'detached',timeout:4000});assert.equal(await focused(),'Text','it came and went, and the cursor stayed');await page.evaluate(()=>PersonalOSAnki.deleteNote([...PersonalOSAnki.model().notes.values()].find(n=>/Twice/.test(n.text)).id));}
   /* (7) Tab stays in Text and in Extra; the card shows the tab and the levels. */
   {await text(add).click();await page.keyboard.insertText('Causes of {{c1::AKI}}:');await page.keyboard.press('Enter');await page.keyboard.press('Tab');await page.keyboard.insertText('by place');await page.keyboard.press('Enter');await press(tool(add,'Bulleted list'));await page.keyboard.insertText('Prerenal');await page.keyboard.press('Enter');await page.keyboard.press('Tab');assert.equal(await focused(),'Text','Tab stays in the text');
    await page.keyboard.insertText('low volume');await page.keyboard.press('Enter');await page.keyboard.press('Shift+Tab');await page.keyboard.insertText('Postrenal');assert.equal(await focused(),'Text');await shot('9-tab');
    const seen=await add.locator('.ak-preview-card').first().evaluate(c=>{const left=t=>{const w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT);while(w.nextNode()){const i=w.currentNode.data.indexOf(t);if(i>=0){const r=document.createRange();r.setStart(w.currentNode,i);r.setEnd(w.currentNode,i+1);return r.getBoundingClientRect().left;}}};return ['Causes','by place','Prerenal','low volume','Postrenal'].map(left);});
    assert.ok(seen[1]>seen[0]+15&&seen[3]>seen[2]+15&&seen[4]===seen[2],name+': seen on the card: '+seen);
    await add.getByLabel('Extra',{exact:true}).click();await page.keyboard.insertText('a');await page.keyboard.press('Tab');await page.keyboard.insertText('b');assert.equal(await focused(),'Extra');
    await press(save);await page.waitForFunction(()=>PersonalOSAnki.model().notes.size===3);const n=(await notes())[2];assert.deepEqual([n.text,n.extra],['Causes of {{c1::AKI}}:<br>\u2003\u2003by place<br><ul><li>Prerenal<ul><li>low volume</li></ul></li><li>Postrenal</li></ul>','a\u2003\u2003b']);
    await page.evaluate(id=>PersonalOSAnki.deleteNote(id),n.id);await cheer.waitFor({state:'detached',timeout:4000});}
   if(phone){/* On its side, with the keyboard up. */await page.setViewportSize({width:844,height:390});await keyboard(200);await text(add).click();await page.keyboard.insertText('Side');await page.waitForTimeout(80);assert.ok(await inSight(save));assert.ok(await inSight(tool(add,'Bold')));assert.ok(await inSight(add.getByRole('button',{name:'Close',exact:true})),'and the way out');assert.ok(await page.evaluate(()=>document.querySelector('.ak-writer-body').clientHeight)>=70,'room for lines');await shot('5-side');await page.keyboard.press('Control+a');await page.keyboard.press('Delete');await keyboard(0);await page.setViewportSize({width:390,height:844});}
   await page.keyboard.press('Escape');await add.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>PersonalOSAnkiDrafts.waiting().length),0,'an empty card with the last one\'s tags is not kept');
   /* A letter more, and it is. */
   await press(tab.getByRole('tab',{name:'Add'}));await text(add).click();await page.keyboard.insertText('Half');await page.keyboard.press('Escape');await add.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>PersonalOSAnkiDrafts.waiting().length),1);await press(tab.getByRole('tab',{name:'Add'}));await add.getByRole('button',{name:'Discard'}).click();

   /* (4) A card that exists. */
   await press(tab.getByRole('tab',{name:'Browse'}));await press(tab.locator('.ak-row').filter({hasText:'Loop diuretics'}));await edit.waitFor();assert.deepEqual(await edit.locator('.ak-writer-foot button:visible').allTextContents(),['Delete','Save'],'no Close beside the ×, and nothing to discard yet');assert.match(await edit.locator('.ak-dates').textContent(),/^Added today, \d+:\d\d [AP]M · Edited today, \d+:\d\d [AP]M$/);
   assert.equal(await text(edit).locator('li').count(),2,'the list is a list');assert.ok(!/[<>]/.test(await text(edit).textContent()),'no code in sight');await text(edit).click();await page.keyboard.press('Control+End');await page.keyboard.insertText(', gout');await edit.getByRole('button',{name:'Discard'}).waitFor();await press(edit.getByRole('button',{name:'Save',exact:true}));await edit.waitFor({state:'detached'});await cheer.getByText('Saved in Med::Renal').waitFor();
   assert.equal((await notes())[0].text,want.replace('}}</span>','}}, gout</span>'));

   /* (5) As written, when it is asked. */
   await press(tab.getByRole('tab',{name:'Decks'}));await press(tab.getByRole('button',{name:'Study Med::Renal',exact:true}));const face=tab.locator('.ak-face');await face.locator('li').nth(1).waitFor();assert.equal(await face.locator('b').textContent(),'diuretics');
   const [li,box]=await face.evaluate(f=>[f.querySelector('li').getBoundingClientRect(),f.getBoundingClientRect()].map(r=>[r.left,r.right]));assert.ok(li[0]>box[0]+20,'the list is in the middle, its lines from the left');await shot('4-review');
   /* (6) A long card in a review: its bar stays, turning it keeps the place, the next one begins at its beginning. */
   await page.evaluate(async()=>{const L=Array.from({length:45},(_,i)=>'Line '+i).join('<br>');for(let i=0;i<2;i++){PersonalOSAnki.saveNote({kind:'cloze',text:'Long {{c1::one}}<br>'+L,extra:L,tags:[],deckId:'1'});await new Promise(r=>setTimeout(r,5));}PersonalOSAnki.Session.end?.();PersonalOSAnki.ui.view='decks';PersonalOSAnki.open('decks');});
   await press(tab.getByRole('button',{name:'Study Default',exact:true}));const pane=()=>page.evaluate(()=>document.querySelector('.ak-shell').parentElement.scrollTop),to=y=>page.evaluate(y=>{document.querySelector('.ak-shell').parentElement.scrollTop=y;},y);await to(500);await page.waitForTimeout(80);
   for(const n of ['Edit','Move','Decks'])assert.ok(await inSight(tab.locator('.ak-review-bar').getByRole('button',{name:n,exact:true})),name+': '+n+' stays in sight down a long card');await shot('6-review-bar');
   await press(tab.locator('.ak-review-bar').getByRole('button',{name:'Edit',exact:true}));await edit.waitFor();await page.keyboard.press('Escape');await edit.waitFor({state:'detached'});assert.equal(await pane(),500,'edited, at the same place');await press(tab.getByRole('button',{name:'Show answer'}));assert.equal(await pane(),500,'turned, at the same place');await press(tab.getByRole('button',{name:/^Good/}));assert.equal(await pane(),0,'the next card from its beginning');
   /* (7) In a review too the tab is seen, and the levels, in both ways a card may hold them. */
   await page.evaluate(()=>{PersonalOSAnki.write({'deck:8':{name:'Tabs',presetId:'1',description:'',created:1}},[],{now:true});PersonalOSAnki.saveNote({kind:'cloze',text:'A longer first line, {{c1::AKI}}:<br>\u2003\u2003tabbed<br>flat<ul><li>in<ul><li>inner</li></ul></li><li>out</li><ul><li>beside</li></ul></ul>',extra:'',tags:[],deckId:'8'});PersonalOSAnki.Session.end?.();PersonalOSAnki.ui.view='decks';PersonalOSAnki.open('decks');});
   await press(tab.getByRole('button',{name:'Study Tabs',exact:true}));await face.getByText('inner').waitFor();await cheer.waitFor({state:'detached',timeout:4000});await shot('10-tab-review');
   assert.ok(await face.evaluate(c=>{const r=document.createRange(),t=[...c.querySelector('.ak-text').childNodes].find(n=>/^flat/.test(n.data||''));r.selectNode(t);return c.querySelector('li').getBoundingClientRect().top>=r.getBoundingClientRect().bottom-2;}),name+': the list is under the words before it');
   const at=await face.evaluate(c=>Object.fromEntries(['A longer','tabbed','flat','in','inner','out','beside'].map(t=>{const w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT);while(w.nextNode()){const s=w.currentNode.data,i=s.search(/\S/);if(s.trim().startsWith(t)&&(t!=='in'||s.trim()==='in')){const r=document.createRange();r.setStart(w.currentNode,i);r.setEnd(w.currentNode,i+1);return [t,Math.round(r.getBoundingClientRect().left)];}}return [t,null];})));
   assert.equal(at.flat,at['A longer'],name+': '+JSON.stringify(at));assert.ok(at.tabbed>=at.flat+30&&at.inner>=at.in+20&&at.out===at.in&&at.beside===at.inner,name+': '+JSON.stringify(at));
   assert.deepEqual(errors,[]);await ctx.close();
   console.log('PASS '+name+': the tools and Save stay in sight'+(phone?', over the keyboard too':'')+'; the window as large as wanted; what was saved said large, and gone; the next card with the same deck and tags; formatting is on the card as written');}
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
