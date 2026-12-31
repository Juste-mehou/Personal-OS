// Images in cards (v0.9.161, src/anki-images.js), in the built app: a computer and a phone of the owner, with the
// owner's storage stood in (bucket pos-anki-media, in memory, answering as Storage does). (1) The cloze box: a big
// picture pasted, dropped and chosen goes in small, where the cursor is, and shows there; a paste with words stays
// words; a picture can be the hidden part; undo; discard keeps nothing. (2) A text nobody changed is given back letter
// for letter; Enter is a line break. (3) The image card: paste, drag a mask, save. (4) Every image is sent once, under
// <owner>/<hash>.img, and the phone takes it, shows it in a review and keeps it offline. (5) Images arriving after
// their card take their place on screen. (6) Without the bucket the decks page says so; signed out nothing is asked.
// (7) On the Cards page (another account) images are added and nothing is sent.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist'),URL_='https://fixture.supabase.co',OWNER='11111111-1111-4111-8111-111111111111',shots=process.env.SHOTS;
const server={objects:new Map(),requests:[],bucket:true};
async function storage(route){
 const req=route.request(),p=decodeURIComponent(new URL(req.url()).pathname),auth=req.headers()['authorization'];if(!p.includes('pos-anki-media'))return route.fulfill({status:400,contentType:'application/json',body:'{"message":"not here"}'});
 server.requests.push({method:req.method(),path:p,auth});const json=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 if(auth!=='Bearer owner-token')return json(400,{statusCode:'403',message:'invalid signature'});
 if(!server.bucket)return json(400,{statusCode:'404',error:'Bucket not found',message:'Bucket not found'});let m;
 if(/\/object\/list\/pos-anki-media$/.test(p)){const b=JSON.parse(req.postData());return json(200,[...server.objects].filter(([n])=>n.startsWith(b.prefix)).slice(b.offset,b.offset+b.limit).map(([n,o])=>({name:n.slice(b.prefix.length),metadata:{size:o.length}})));}
 if(req.method()==='POST'&&(m=/\/object\/pos-anki-media\/(.+)$/.exec(p))){if(server.objects.has(m[1]))return json(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'});server.objects.set(m[1],req.postDataBuffer());return json(200,{});}
 if(req.method()==='GET'&&(m=/\/object\/authenticated\/pos-anki-media\/(.+)$/.exec(p))){const o=server.objects.get(m[1]);return o?route.fulfill({status:200,contentType:'application/octet-stream',body:o}):json(400,{statusCode:'404',message:'Object not found'});}
 return json(400,{message:'unexpected '+p});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']});
 async function open(opts,{signedIn=true,file='test.html'}={}){
  const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route(URL_+'/**',r=>r.fulfill({status:503,body:'{}'}));await ctx.route(URL_+'/storage/v1/**',storage);
  await ctx.addInitScript(()=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,noPrep:true}));localStorage.setItem('pos:anki-images:lab',JSON.stringify({soon:60,retry:400}));});
  await page.goto('file://'+path.join(DIST,file));await page.waitForFunction(()=>window.PersonalOSAnki&&stage2Test.sync&&document.querySelector('.ak-launcher'));
  await page.evaluate(({signedIn,url,owner})=>{
   if(signedIn){const t=stage2Test.sync.transport;t.config={url,key:'sb_publishable_fixture'};t.session={access_token:'owner-token',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:owner}};}
   /* A picture of this size, with the detail of a photo or flat like a drawing. */
   window.pic=async(w,h,photo,type='image/png')=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#dfe9f5';x.fillRect(0,0,w,h);if(photo){const d=x.getImageData(0,0,w,h);for(let i=0;i<d.data.length;i+=4){const y=Math.floor(i/4/w),q=(i/4)%w;d.data[i]=128+90*Math.sin(q/90)+Math.random()*14;d.data[i+1]=128+90*Math.sin(y/70)+Math.random()*14;d.data[i+2]=150;}x.putImageData(d,0,0);}
    x.fillStyle='#1d4e89';x.fillRect(w*.1,h*.2,w*.3,h*.2);x.font=Math.round(h/12)+'px sans-serif';x.fillText('Mitochondria',w*.45,h*.33);return new File([await new Promise(r=>c.toBlob(r,type))],'image.png',{type});};
   window.give=async(el,type,files,texts={})=>{const dt=new DataTransfer();for(const f of files)dt.items.add(f);for(const [k,v] of Object.entries(texts))dt.setData(k,v);const r=el.getBoundingClientRect();
    el.dispatchEvent(type==='paste'?new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}):new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true,clientX:r.right-4,clientY:r.bottom-4}));};},{signedIn,url:URL_,owner:OWNER});
  await page.getByRole('button',{name:'Anki',exact:true}).click();const tab=page.getByRole('tabpanel',{name:'Anki'});
  return {ctx,page,errors,tab,records:()=>page.evaluate(()=>stage2Test.repository.read('anki-v1')||{}),media:()=>page.evaluate(()=>PersonalOSAnki.Media.names()),
   shot:async n=>{if(shots)await page.screenshot({path:path.join(shots,n+'.png')});},
   add:async()=>{await tab.getByRole('tab',{name:'Add'}).click();const d=page.getByRole('dialog',{name:'Add note'});await d.waitFor();return d;}};}
 const size=(page,name)=>page.evaluate(async name=>{const f=await PersonalOSAnki.Media.get(name),b=await createImageBitmap(new Blob([f.bytes]));return {w:b.width,h:b.height,bytes:f.bytes.length,type:f.type};},name);
 const seen=loc=>loc.evaluate(i=>i.complete&&i.naturalWidth>0||new Promise(r=>{i.onload=()=>r(true);i.onerror=()=>r(false);setTimeout(()=>r(false),4000);}));
 const laptop={viewport:{width:1280,height:900}},phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
 try{
  /* (1) The cloze box. */
  await require('fs').promises.mkdir(shots||DIST,{recursive:true});
  const c=await open(laptop),{page}=c;let d=await c.add();const text=d.getByLabel('Text',{exact:true}),extra=d.getByLabel('Extra',{exact:true});
  assert.equal(await d.getByRole('radio').count(),2,'both kinds are offered');
  await text.click();await page.keyboard.type('This organelle  is the {{c1::mitochondria}}.');
  for(let i=0;i<'is the {{c1::mitochondria}}.'.length+1;i++)await page.keyboard.press('ArrowLeft');
  await text.evaluate(async el=>give(el,'paste',[await pic(3000,2000,true)]));await text.locator('img').waitFor();
  const src=async loc=>loc.evaluate(i=>/src="([^"]+)"/.exec(i.dataset.tag)[1]);assert.ok(await seen(text.locator('img')),'the picture shows in the text');
  assert.match(await text.evaluate(e=>[...e.childNodes].map(n=>n.nodeType===3?n.data:'<'+n.tagName+'>').join('')),/^This organelle <IMG> is the \{\{c1::mitochondria\}\}\.$/,'where the cursor was');
  await page.keyboard.type('here');assert.match(await text.evaluate(e=>e.innerHTML),/<img[^>]*>here/,'the cursor is after it');for(let i=0;i<4;i++)await page.keyboard.press('Backspace');
  assert.ok(await seen(d.locator('.ak-preview-card img')),'and in the preview');
  assert.deepEqual(await c.media(),[],'nothing is kept before saving');
  await extra.click();await extra.evaluate(async el=>give(el,'paste',[await pic(600,300,false)],{'text/plain':'Copied from Word'}));
  assert.equal(await extra.textContent(),'Copied from Word');assert.equal(await extra.locator('img').count(),0,'a paste with words is words');
  await extra.evaluate(async el=>give(el,'drop',[await pic(600,300,false)]));await extra.locator('img').waitFor();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),d.getByRole('button',{name:'Add image to Extra'}).click()]);
  const file=Buffer.from(await page.evaluate(async()=>[...new Uint8Array(await (await pic(900,1200,true,'image/jpeg')).arrayBuffer())]));
  await chooser.setFiles({name:'IMG_1.jpg',mimeType:'image/jpeg',buffer:file});await extra.locator('img').nth(1).waitFor();await c.shot('1-cloze');
  { /* Text's own button puts it in the text, wherever the cursor was. */
   const [t]=await Promise.all([page.waitForEvent('filechooser'),d.getByRole('button',{name:'Add image to Text'}).click()]);await t.setFiles({name:'IMG_2.jpg',mimeType:'image/jpeg',buffer:file});await text.locator('img').nth(1).waitFor();assert.equal(await extra.locator('img').count(),2);await text.focus();await page.keyboard.press('Control+z');assert.equal(await text.locator('img').count(),1);}
  await d.getByLabel('Text',{exact:true}).focus();await page.keyboard.press('Control+Enter');await page.locator('.ak-cheer').waitFor();await page.keyboard.press('Escape');await d.waitFor({state:'detached'});
  let r=await c.records(),note=Object.values(r).find(x=>x.kind==='cloze'&&/organelle/.test(x.text||''));
  assert.match(note.text,/^This organelle <img src="os-[\w.-]+"> is the \{\{c1::mitochondria\}\}\.$/,note.text);assert.match(note.extra,/^Copied from Word<img src="os-[^"]+"><img src="os-[^"]+">$/,note.extra);
  const names=[...(note.text+note.extra).matchAll(/src="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual((await c.media()).sort(),[...names].sort());
  const big=await size(page,names[0]);assert.equal(big.w,1600);assert.equal(big.h,1067);assert.equal(big.type,'image/webp');assert.ok(big.bytes<600e3,'made small: '+big.bytes);
  const flat=await size(page,names[1]);assert.equal(flat.w,600);
  console.log(`PASS cloze box: pasted, dropped and chosen pictures go in at the cursor; 3000x2000 became ${big.w}x${big.h}, ${Math.round(big.bytes/1000)} KB; words stay words; nothing kept before saving`);

  /* A picture as the hidden part, by the cloze button; undo; discard. */
  d=await c.add();const t2=d.getByLabel('Text',{exact:true});await t2.click();await page.keyboard.type('Krebs cycle: ');await t2.evaluate(async el=>give(el,'paste',[await pic(500,300,false)]));await t2.locator('img').waitFor();
  await page.keyboard.press('Shift+ArrowLeft');await d.getByRole('button',{name:'New cloze'}).click();
  assert.match(await t2.evaluate(e=>[...e.childNodes].map(n=>n.nodeType===3?n.data:'<'+n.tagName+'>').join('')),/^Krebs cycle: \{\{c1::<IMG>\}\}$/);assert.ok(await seen(t2.locator('img')));
  assert.match(await d.locator('.ak-preview-card').textContent(),/Krebs cycle: \[\.\.\.\]/);assert.equal(await d.locator('.ak-preview-card img').count(),0,'hidden on the front');
  await t2.focus();await page.keyboard.press('Control+z');assert.ok(!/c1/.test(await t2.textContent()),'undo takes the deletion off');
  /* Copied and pasted within the box, picture and all. */
  await page.keyboard.press('Control+a');await page.keyboard.press('Control+c');await page.keyboard.press('End');await page.keyboard.press('Control+End');await page.keyboard.press('Control+v');await page.waitForFunction(()=>document.querySelectorAll('.ak-rich[aria-label=Text] img').length===2);
  await d.getByRole('button',{name:'Discard'}).click();assert.equal((await c.media()).length,3,'discard keeps nothing');
  console.log('PASS a picture can be the hidden part, undo and copy work on pictures, discard keeps nothing');

  /* (2) Text not touched is given back exactly; a change keeps the rest; Enter is a line break. */
  const old='<div><b>Rate</b> &lt; 5</div>\n<ul>\n<li>{{c1::a &amp; b::hint}}</li></ul>x<br />y&nbsp;<img class="z" src="a b\'s.png" width=20><br><br>';
  const same=await page.evaluate(old=>{const f=PersonalOSAnkiImages.field({label:'t',value:old,look:async()=>null,add:null});document.body.append(f.node);const before=f.value;f.select(5);f.insert('Q');const after=f.value,sel=f.sel();f.node.remove();return {before,after,sel};},old);
  assert.equal(same.before,old,'letter for letter');assert.equal(same.after,'<div><b>Rate</b> Q&lt; 5</div><ul><li>{{c1::a &amp; b::hint}}</li></ul>x<br />y&nbsp;<img class="z" src="a b\'s.png" width=20>');assert.deepEqual(same.sel,[6,6]);
  d=await c.add();const t3=d.getByLabel('Text',{exact:true});await t3.click();await page.keyboard.type('First line');await page.keyboard.press('Enter');await page.keyboard.type('{{c1::second}} line');await page.locator('.ak-cheer').waitFor({state:'detached'});await d.getByRole('button',{name:'Save'}).click();await page.locator('.ak-cheer').waitFor();await page.keyboard.press('Escape');await d.waitFor({state:'detached'});
  r=await c.records();assert.ok(Object.values(r).some(x=>x.text==='First line<br>{{c1::second}} line'),'Enter is <br>');
  console.log('PASS a text nobody changed comes back letter for letter; a change leaves the rest; Enter is a line break');

  /* (3) The image card. */
  d=await c.add();await d.getByRole('radio',{name:'Image'}).check();await d.getByText('Paste a picture, drop it here, or').waitFor();await c.shot('2-image-empty');
  await d.evaluate(async el=>give(el,'paste',[await pic(1200,800,false)]));const stage=d.locator('.ak-occlusion-edit');await stage.waitFor();assert.ok(await seen(stage.locator('img')));
  await stage.scrollIntoViewIfNeeded();const b=await stage.locator('img').boundingBox();await page.mouse.move(b.x+b.width*.42,b.y+b.height*.2);await page.mouse.down();await page.mouse.move(b.x+b.width*.95,b.y+b.height*.4,{steps:4});await page.mouse.up();assert.equal(await stage.locator('.ak-mask').count(),1);await c.shot('3-image-mask');
  await page.locator('.ak-cheer').waitFor({state:'detached'});await d.getByRole('button',{name:'Save'}).click();await page.locator('.ak-cheer').waitFor();await page.keyboard.press('Escape');await d.waitFor({state:'detached'});r=await c.records();const image=Object.values(r).find(x=>x.kind==='occlusion');assert.match(image.image,/^os-/);assert.equal(image.masks.length,1);
  /* Its copy (v0.9.168): the same picture and hidden part, a second part hidden, nothing stored twice. */
  {const had=(await c.media()).length;await c.tab.getByRole('tab',{name:'Browse'}).click();await c.tab.locator('.ak-note').first().getByRole('button',{name:'Duplicate this card'}).click();const two=page.getByRole('dialog',{name:'Duplicate note'}),stage=two.locator('.ak-occlusion-edit');await stage.waitFor();assert.ok(await seen(stage.locator('img')));assert.equal(await stage.locator('.ak-mask').count(),1);await page.waitForTimeout(750);
   await stage.scrollIntoViewIfNeeded();const b=await stage.locator('img').boundingBox();await page.mouse.move(b.x+b.width*.05,b.y+b.height*.55);await page.mouse.down();await page.mouse.move(b.x+b.width*.3,b.y+b.height*.7,{steps:4});await page.mouse.up();assert.equal(await stage.locator('.ak-mask').count(),2);await page.locator('.ak-cheer').waitFor({state:'detached'});await two.getByRole('button',{name:'Save'}).click();await two.waitFor({state:'detached'});
   const twins=Object.values(await c.records()).filter(x=>x.kind==='occlusion');assert.equal(twins.length,2);assert.equal(twins[0].image,twins[1].image);assert.deepEqual(twins.map(x=>x.masks.length).sort(),[1,2]);assert.equal((await c.media()).length,had);await c.tab.getByRole('tab',{name:'Decks'}).click();}
  console.log('PASS image card: a pasted picture, a part hidden by dragging, saved, and copied with its picture');

  /* (4) Sent once each; the phone takes them. */
  await page.waitForFunction(()=>/^All 4 images are on this device and in your storage/.test(document.querySelector('.ak-images')?.textContent||''),null,{timeout:10000});
  assert.equal(server.objects.size,4);assert.ok([...server.objects.keys()].every(n=>new RegExp('^'+OWNER+'/[0-9a-f]{40}\\.img$').test(n)));
  const posts=()=>server.requests.filter(q=>q.method==='POST'&&!q.path.includes('/list/')).length,asked=()=>server.requests.length;assert.equal(posts(),4);
  const before=asked();await page.evaluate(()=>PersonalOSAnkiImages.Share.run());assert.equal(asked(),before,'nothing new: the storage is not asked');
  const p=await open(phone);await p.page.evaluate(r=>stage2Test.repository.commit({'anki-v1':r}),r);
  await p.page.waitForFunction(async()=>(await PersonalOSAnki.Media.names()).length===4,null,{timeout:10000});assert.equal(posts(),4,'the phone sends nothing back');
  await p.page.evaluate(()=>PersonalOSAnki.ui.render());await p.page.waitForFunction(()=>/^All 4 images/.test(document.querySelector('.ak-images')?.textContent||''));await p.shot('4-phone-decks');
  /* Offline from here on, after a reload: still there. */
  await p.ctx.setOffline(true);await p.tab.getByRole('button',{name:/^Study /}).first().tap();const face=p.tab.locator('.ak-face');let pictures=0;
  for(let i=0;i<3;i++){await face.waitFor();await p.tab.getByRole('button',{name:'Show answer'}).tap();for(const img of await face.locator('img').all()){assert.ok(await seen(img),'shown on the phone, offline');pictures++;}await p.shot('5-phone-card-'+i);await p.tab.getByRole('button',{name:/^Easy/}).tap();}
  assert.equal(pictures,4);assert.equal(await p.page.locator('.ak-missing').count(),0);assert.deepEqual(p.errors,[]);
  console.log('PASS sync: four images sent once each, named <owner>/<hash>.img; the phone takes them and shows them offline');

  /* The phone adds one: the camera or library by the button, a mask by finger; the laptop gets it. */
  await p.ctx.setOffline(false);await p.tab.getByRole('button',{name:'Back to decks'}).tap();const pd=await p.add();await pd.getByRole('radio',{name:'Image'}).check();await p.shot('6-phone-add');
  const [pc]=await Promise.all([p.page.waitForEvent('filechooser'),pd.getByRole('button',{name:'Choose image'}).tap()]);await pc.setFiles({name:'photo.jpg',mimeType:'image/jpeg',buffer:file});await pd.locator('.ak-occlusion-edit img').waitFor();
  await pd.locator('.ak-occlusion-edit').scrollIntoViewIfNeeded();await pd.locator('.ak-occlusion-edit').evaluate(el=>{const r=el.querySelector('img').getBoundingClientRect(),at=(x,y)=>new Touch({identifier:1,target:el,clientX:r.left+r.width*x,clientY:r.top+r.height*y});const go=(t,x,y)=>el.dispatchEvent(new TouchEvent(t,{touches:t==='touchend'?[]:[at(x,y)],changedTouches:[at(x,y)],bubbles:true,cancelable:true}));go('touchstart',.2,.2);go('touchmove',.6,.5);go('touchend',.6,.5);});
  {const [x]=await Promise.all([p.page.waitForEvent('filechooser'),pd.getByRole('button',{name:'Add image to Extra'}).tap()]);await x.setFiles({name:'extra.jpg',mimeType:'image/jpeg',buffer:file});await pd.getByLabel('Extra',{exact:true}).locator('img').waitFor();}
  await p.shot('7-phone-mask');await pd.getByRole('button',{name:'Save'}).tap();await p.page.locator('.ak-cheer').waitFor();await pd.getByRole('button',{name:'Close',exact:true}).tap();await pd.waitFor({state:'detached'});
  for(let i=0;i<50&&server.objects.size<6;i++)await p.page.waitForTimeout(100);assert.equal(server.objects.size,6,'the phone sends its own, the one in the extra too');
  console.log('PASS phone: a picture from the library, a part hidden by finger, sent for the laptop');

  /* (5) The card is here before its image: it says so, then the image takes its place. */
  const late='late one.png',key=await page.evaluate(n=>PersonalOSAnkiImages.Share.key(n),late);
  await page.evaluate(late=>{const d=stage2Test.repository.read('anki-v1');PersonalOSAnki.saveNote({kind:'cloze',text:'{{c1::Late}} <img src="'+late+'">',extra:'',tags:[],deckId:Object.keys(d).find(k=>k.startsWith('deck:')).slice(5)});},late);
  await page.evaluate(()=>{PersonalOSAnki.Session.end();const m=PersonalOSAnki.model();PersonalOSAnki.ui.study(m.decks[0].id);const c=m.cards.find(c=>/late/.test(m.notes.get(c.noteId).text));PersonalOSAnki.Session.active.current=c;PersonalOSAnki.ui.render();});
  await c.tab.getByText('[image not on this device: '+late+']').waitFor();server.objects.set(OWNER+'/'+key+'.img',[...server.objects.values()][0]);await c.tab.locator('.ak-face img').waitFor({timeout:20000});assert.ok(await seen(c.tab.locator('.ak-face img')));
  assert.deepEqual(c.errors,[]);console.log('PASS an image that comes after its card takes its place on the screen');

  /* (6) No bucket; signed out. */
  server.bucket=false;const n=await open(laptop);await n.page.evaluate(r=>stage2Test.repository.commit({'anki-v1':r}),r);await n.page.evaluate(()=>PersonalOSAnki.ui.render());
  await n.tab.getByText('migration 053 has to be run in Supabase').waitFor();server.bucket=true;
  const quiet=asked(),o=await open(laptop,{signedIn:false});await o.page.evaluate(r=>stage2Test.repository.commit({'anki-v1':r}),r);await o.page.evaluate(()=>PersonalOSAnki.ui.render());await o.tab.getByText('4 images not on this device. Sign in to sync to get them.').waitFor();
  assert.ok(server.requests.slice(quiet).every(q=>q.auth==='Bearer owner-token'));
  /* (7) The Cards page says it is one with this mark: nothing is sent from it. */
  await o.page.evaluate(()=>{const m=document.createElement('meta');m.name='cards-build';document.head.append(m);});assert.equal(await o.page.evaluate(()=>PersonalOSAnkiImages.Share.on()||PersonalOSAnkiImages.Share.line()),'');
  console.log('PASS without the bucket the decks page says what to do; signed out it says so; the Cards page sends nothing');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
