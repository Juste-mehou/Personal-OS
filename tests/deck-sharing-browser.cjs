// Decks shared between friends (docs/DECK_SHARING.md), as they are used: the owner in Personal OS, a friend on the Cards
// page (a phone), a second friend, all against the real migrations in an in-memory Postgres. The live channel is stood in
// with Realtime's own messages: what the database sends reaches the account whose channel it is. One friend has no live
// channel at all, so everything must also work by asking.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist'),API='https://sync.test',shots=process.env.SHOTS,pass=t=>console.log('PASS '+t);
const PEOPLE={'juste@x.test':['11111111-1111-4111-8111-111111111111','Juste'],'ana@x.test':['22222222-2222-4222-8222-222222222222','Ana'],'ben@x.test':['33333333-3333-4333-8333-333333333333','Ben']};
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs'),{assembleCards}=await import('../scripts/assemble-cards.mjs');
 const cards=assembleCards({env:{CARDS_SUPABASE_URL:API,CARDS_SUPABASE_KEY:'sb_publishable_test'}}).html.replace('const Cards=(()=>{',()=>'Object.defineProperty(window,"stage2Test",{get:()=>({sync:stage2Sync,repository:stage2Repository})});const Cards=(()=>{');
 const db=await emptyDatabase();
 await db.exec(`alter table auth.users add column raw_user_meta_data jsonb;create schema realtime;create table realtime.messages(id bigserial,payload jsonb,event text,topic text,private boolean,extension text);alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')$$;
  create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language sql as $$insert into realtime.messages(payload,event,topic,private,extension) values(payload,event,topic,private,'broadcast')$$;`);
 const {failed,error}=await migrate(db);assert.ok(!failed,failed+' '+error?.message);
 for(const [mail,[id,name]] of Object.entries(PEOPLE)){await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[id,mail,JSON.stringify({name})]);await db.query(name==='Juste'?'insert into pos_private.owner_access values($1)':'insert into pos_private.cards_access(user_id) values($1)',[id]);}
 const user=mail=>({id:PEOPLE[mail][0],email:mail,user_metadata:{cards_own_password:true,name:PEOPLE[mail][1]}}),files=new Map(),sockets=new Map(),calls=[];
 async function news(){const r=(await db.query('delete from realtime.messages returning id,payload,topic')).rows.sort((a,b)=>Number(a.id)-Number(b.id));for(const x of r)for(const ws of sockets.get(x.topic)||[])ws.send(JSON.stringify({topic:'realtime:'+x.topic,event:'broadcast',payload:{type:'broadcast',event:'anki',payload:x.payload},ref:null}));}
 const as=(uid,sql,args)=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);return (await tx.query(sql,args)).rows;});
 async function api(route){const q=route.request(),p=decodeURIComponent(new URL(q.url()).pathname),json=(status,body)=>route.fulfill({status,json:body}),mail=(q.headers().authorization||'').replace('Bearer token:',''),uid=PEOPLE[mail]?.[0];
  if(p==='/auth/v1/token'){const b=q.postDataJSON(),m=b.email||b.refresh_token.slice(2);return json(200,{access_token:'token:'+m,refresh_token:'r:'+m,expires_in:36000,user:user(m)});}
  const fn=/\/rpc\/(pos_\w+)$/.exec(p)?.[1];
  if(fn){const body=q.postDataJSON().p_request;calls.push(mail+':'+fn+':'+body.action);try{const r=(await as(uid,`select public.${fn}($1::jsonb) r`,[JSON.stringify(body)]))[0].r;await json(200,r);await news();return;}catch(e){return json(e.code==='42501'?403:400,{message:e.message});}}
  let m;if(!p.includes('pos-anki-media'))return json(400,{message:'Bucket not found'});
  if(p.endsWith('/object/list/pos-anki-media')){const b=q.postDataJSON(),r=await as(uid,'select name,metadata from storage.objects where bucket_id=$1 and starts_with(name,$2)',['pos-anki-media',b.prefix]);return json(200,r.map(x=>({name:x.name.slice(b.prefix.length),metadata:x.metadata})));}
  if(q.method()==='POST'&&(m=/\/object\/pos-anki-media\/(.+)$/.exec(p))){try{await as(uid,"insert into storage.objects(bucket_id,name,metadata) values('pos-anki-media',$1,$2) returning name",[m[1],JSON.stringify({size:q.postDataBuffer().length})]);}catch(e){return json(400,{message:e.message});}files.set(m[1],q.postDataBuffer());return json(200,{});}
  if(m=/\/object\/authenticated\/pos-anki-media\/(.+)$/.exec(p)){const r=await as(uid,'select 1 from storage.objects where name=$1',[m[1]]);return r.length?route.fulfill({status:200,contentType:'application/octet-stream',body:files.get(m[1])}):json(400,{message:'Object not found'});}
  return json(400,{message:'unexpected '+p});}
 /* Realtime: a private channel opens only for the account it is named after. */
 function realtime(ws){let mine=null;ws.onMessage(raw=>{const m=JSON.parse(raw),reply=status=>ws.send(JSON.stringify({topic:m.topic,event:'phx_reply',payload:{status,response:{}},ref:m.ref}));
   if(m.event==='phx_join'){const uid=PEOPLE[(m.payload.access_token||'').replace('token:','')]?.[0];if(!m.payload.config.private||m.topic!=='realtime:anki:'+uid)return reply('error');mine='anki:'+uid;if(!sockets.has(mine))sockets.set(mine,new Set());sockets.get(mine).add(ws);return reply('ok');}
   if(m.event==='heartbeat')reply('ok');});ws.onClose(()=>sockets.get(mine)?.delete(ws));}
 const TYPES={'.js':'text/javascript','.wasm':'application/wasm','.png':'image/png'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]);if(p==='/cards'||p==='/os'){r.setHeader('Content-Type','text/html; charset=utf-8');return r.end(p==='/cards'?cards:fs.readFileSync(path.join(DIST,'test.html')));}const f=path.join(DIST,p);if(!f.startsWith(DIST)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end();}r.setHeader('Content-Type',TYPES[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://localhost:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']}),errors=[];
 async function device(mail,options,{live=true}={}){const os=mail==='juste@x.test',ctx=await browser.newContext({...options,timezoneId:'America/New_York'}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(mail+': '+e.message));page.on('dialog',d=>d.accept());
  await ctx.route(API+'/**',api);await ctx.routeWebSocket(/^wss:\/\/sync\.test\/realtime/,realtime);
  await ctx.addInitScript(live=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,noPrep:true}));localStorage.setItem('pos:anki-images:lab',JSON.stringify({soon:60,retry:400}));localStorage.setItem('pos:anki-share:lab',JSON.stringify({measure:150,ask:700,tick:200,noLive:!live}));},live);
  await page.goto(base+(os?'/os':'/cards'));
  if(os){await page.waitForFunction(()=>window.PersonalOSAnki&&stage2Test.sync&&document.querySelector('.ak-launcher'));
   await page.evaluate(async({url})=>{const t=stage2Test.sync.transport;await t.configure(url,'sb_publishable_test');await t.signIn('juste@x.test','x');await stage2Test.sync.seed('OS');},{url:API});await page.getByRole('button',{name:'Anki',exact:true}).click();}
  else{await page.getByLabel('Email').fill(mail);await page.getByLabel('Password').fill('x');await page.getByRole('button',{name:'Sign in'}).click();await page.locator('.ak-shell').waitFor();}
  const d={ctx,page,shell:page.locator('.ak-shell'),shot:n=>shots&&page.screenshot({path:path.join(shots,n+'.png')}),text:t=>page.locator('.ak-shell').getByText(t).first().waitFor({timeout:8000}),
   notes:()=>page.evaluate(()=>[...PersonalOSAnki.model().notes.values()].map(n=>({id:n.id,text:n.text,extra:n.extra,deckId:n.deckId}))),records:()=>page.evaluate(()=>stage2Test.repository.read('anki-v1')||{}),
   until:(f,a,what)=>page.waitForFunction(f,a,{timeout:9000,polling:50}).catch(()=>{throw Error('waited in vain: '+what);}),decks:async()=>{await page.locator('.ak-shell').getByRole('tab',{name:'Decks'}).click();},
   menu:async(deck,item)=>{await page.getByRole('button',{name:'Actions for '+deck,exact:true}).click();await page.getByRole('menuitem',{name:item,exact:true}).click();}};return d;}
 try{
  const juste=await device('juste@x.test',{viewport:{width:1280,height:900}}),ana=await device('ana@x.test',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}),ben=await device('ben@x.test',{viewport:{width:900,height:800}},{live:false});
  const J=juste.page,A=ana.page,B=ben.page;
  await J.evaluate(async()=>{const c=document.createElement('canvas');c.width=300;c.height=160;const x=c.getContext('2d');x.fillStyle='#8cb4e8';x.fillRect(0,0,300,160);x.fillStyle='#123';x.fillRect(40,40,90,50);const b=await new Promise(r=>c.toBlob(r,'image/png'));
   await PersonalOSAnki.Media.put([{name:'heart.png',bytes:new Uint8Array(await b.arrayBuffer()),type:'image/png'}]);
   await PersonalOSAnki.importText('#separator:tab\n#notetype:Cloze\n#deck:Bio\nThe {{c1::heart}} pumps blood.\tExtra one\nThe {{c1::mitochondria}} makes ATP.\t\nMy private {{c1::mnemonic}}.\t\n');await PersonalOSAnki.importText('#notetype:Cloze\n#deck:Bio::Cells\nA {{c1::ribosome}} makes protein.');await PersonalOSAnki.importText('#notetype:Cloze\n#deck:Other\nNobody sees {{c1::this}}.');
   const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/heart/.test(n.text));PersonalOSAnki.saveNote({...n,extra:'Extra one <img src="heart.png">'},n.id);PersonalOSAnki.ui.open('decks');});
  await juste.until(()=>stage2Test.sync.status==='Up to date'&&PersonalOSAnkiShare.live,null,'the live channel');

  /* The owner shares. */
  await juste.menu('Bio','Share');const dlg=J.getByRole('dialog',{name:'Share · Bio'});await dlg.getByLabel('Email of your friend').fill('nobody@x.test');await dlg.getByRole('button',{name:'Share',exact:true}).click();await dlg.getByText('Nobody with cards here uses that email').waitFor();
  await dlg.getByLabel('Email of your friend').fill('ana@x.test');await dlg.getByRole('button',{name:'Share',exact:true}).click();const her=dlg.getByRole('region',{name:'ana@x.test'});await her.getByText('waiting for their answer').waitFor();
  assert.equal(await her.getByLabel('They can study it').isChecked(),true);assert.equal(await her.getByLabel('They can add, change and delete cards').isChecked(),false);assert.equal(await her.getByLabel('Show Ana my progress').isChecked(),false);
  await her.getByRole('button',{name:'Choose cards'}).click();await her.getByLabel('Search the cards to share').fill('mnemonic');await her.locator('.ak-share-card input').uncheck();await her.getByText('3 of 4 notes shared').waitFor();await juste.shot('1-share');await her.getByRole('button',{name:'Save the choice'}).click();
  await her.getByLabel('Show Ana my progress').check();await juste.until(()=>PersonalOSAnkiShare.shares[0].mine.progress&&PersonalOSAnkiShare.shares[0].hidden.length===1,null,'the choices kept');await J.keyboard.press('Escape');
  pass('the owner shares a deck by email, holds one card back, and shows their progress; each switch is off or on as said');

  /* The friend, who has no cards of her own yet. */
  await ana.text('Juste shares “Bio” with you');assert.equal((await ana.notes()).length,0,'nothing before a yes');await ana.shot('2-invitation');
  const inv=ana.shell.getByRole('group');await inv.getByLabel('Show Juste my progress').check();await inv.getByLabel('Let Juste watch me review').check();await inv.getByRole('button',{name:'Accept'}).click();
  await A.getByRole('button',{name:'Study Bio · Juste',exact:true}).waitFor();await ana.until(()=>PersonalOSAnki.model().notes.size===3,null,'the shared cards');
  assert.ok(!(await ana.notes()).some(n=>/mnemonic|this/.test(n.text)));assert.deepEqual(Object.keys(await ana.records()).filter(k=>/note:|deck:sh/.test(k)),[],'the cards are not written into her records');
  await ana.text('Shared with you');await ana.shot('3-shared-with-you');pass('the friend accepts and has the deck with its subdeck, without the card held back or any other deck');

  /* A change, there within moments. */
  const edit=async(from,to)=>J.evaluate(([from,to])=>{const n=[...PersonalOSAnki.model().notes.values()].find(n=>n.text.includes(from));PersonalOSAnki.saveNote({...n,text:n.text.replace(from,to)},n.id);},[from,to]);
  let t=Date.now();await edit('pumps blood','moves the blood');await ana.until(()=>[...PersonalOSAnki.model().notes.values()].some(n=>/moves the blood/.test(n.text)),null,'the change');const took=Date.now()-t;assert.ok(took<6000,'took '+took);
  await J.evaluate(()=>PersonalOSAnki.importText('#notetype:Cloze\n#deck:Bio\nBrand {{c1::new}}.'));await ana.until(()=>PersonalOSAnki.model().notes.size===4,null,'the new card');
  await J.evaluate(()=>{const n=[...PersonalOSAnki.model().notes.values()].find(n=>/Brand/.test(n.text));PersonalOSAnki.deleteNote(n.id);});await ana.until(()=>PersonalOSAnki.model().notes.size===3,null,'the deletion');
  pass(`an edited, a new and a deleted card reach the friend by themselves (the edit in ${took} ms here)`);

  /* She studies; he watches. */
  await A.getByRole('button',{name:'Study Bio · Juste',exact:true}).click();await A.locator('.ak-share-seen').getByText('Juste can watch').waitFor();await juste.text('● Reviewing now · Watch');await juste.shot('4-owner-decks');
  await J.getByRole('button',{name:'● Reviewing now · Watch'}).click();const front=(await A.locator('.ak-face').textContent()).trim();assert.match(front,/\[\.\.\.\]/);await juste.until(x=>document.querySelector('.ak-watch .ak-face-front')?.textContent.trim()===x,front,'her card');await juste.shot('5-watching');
  await A.getByRole('button',{name:'Show answer'}).click();await juste.until(()=>!!document.querySelector('.ak-watch .ak-face-back'),null,'turned with hers');await ana.shot('6-friend-review');
  if(/moves/.test(front)){await ana.until(()=>document.querySelector('.ak-extra img')?.naturalWidth===300,null,'the picture');}
  await A.getByRole('button',{name:/^Good/}).click();await juste.text('last one: Good');
  await ana.until(()=>Object.keys(stage2Test.repository.read('anki-v1')).some(k=>k.startsWith('card:sh.')),null,'her answer');const kept=Object.entries(await ana.records()).filter(([k])=>k.startsWith('card:sh.'));assert.equal(kept.length,1);assert.equal(kept[0][1].history.length,1);assert.ok(!('shared' in kept[0][1]));
  assert.ok(Object.entries(await juste.records()).filter(([k])=>k.startsWith('card:')).every(([,c])=>!c.history.length),'his schedule is his');
  await A.getByRole('button',{name:'Decks',exact:true}).last().click();await juste.text('Ana is not reviewing right now');await juste.decks();await juste.text('1 answer today');await ana.text('nothing yet today');
  pass('she studies on her own schedule; he sees her card, its turn, her rating and her progress, and she sees his');

  /* Pictures: hers to see, from his storage. */
  await ana.until(async()=>(await PersonalOSAnki.Media.names()).some(n=>/^shared:.*:heart\.png$/.test(n)),null,'the picture kept here');pass('the picture of a shared card is on the friend\'s device');

  /* Whose cards, in Browse (v0.9.167): hers are to see, with their tags and dates, and not to tick. */
  await ana.shell.getByRole('tab',{name:'Browse'}).click();const found=async d=>(await d.shell.locator('.ak-row-text').allTextContents()).sort().join(' | '),whose=async(d,v)=>{const s=d.shell.getByLabel('Personal or shared',{exact:true});if(await s.isHidden())await d.shell.getByRole('button',{name:/^Filters/}).click();await s.selectOption({label:v});return found(d);};
  assert.match(await whose(ana,'Shared with me'),/^A ribosome.* \| The mitochondria .* \| \[image\] The heart /);assert.equal(await whose(ana,'Personal'),'');assert.equal(await whose(ana,'Shared by me'),'');await ana.text('You share no deck yet.');
  await whose(ana,'All');assert.equal(await ana.shell.getByRole('checkbox',{name:'Tick this card'}).first().isDisabled(),true);assert.equal(await ana.shell.getByRole('button',{name:/^Tick all/}).count(),0);assert.equal(await ana.shell.getByRole('button',{name:'Duplicate this card'}).count(),0,'hers are copied to her own deck instead');assert.match(await ana.shell.locator('.ak-dates').first().textContent(),/^Added today, .* · Edited today, /);
  await juste.shell.getByRole('tab',{name:'Browse'}).click();assert.match(await whose(juste,'Shared by me'),/^A ribosome.* \| The mitochondria .* \| \[image\] The heart /);assert.equal(await whose(juste,'Personal'),'My private mnemonic. | Nobody sees this.','the card held back is personal');assert.equal(await whose(juste,'Shared with me'),'');await juste.text('No deck is shared with you yet.');await whose(juste,'All');await juste.decks();
  pass('Browse tells personal cards, those shared by me and those shared with me apart; a friend’s are not to tick');

  /* She may not change it until he says so. */
  await ana.shell.getByRole('tab',{name:'Browse'}).click();await A.getByRole('listitem').filter({hasText:'mitochondria'}).click();let look=A.getByRole('dialog',{name:'Bio · Juste'});await look.getByText('Only Juste can change this card.').waitFor();await ana.shot('7-look');
  await A.evaluate(()=>{const d=PersonalOSAnki;d.write({'deck:77':{name:'Mine',presetId:'1',description:'',created:1}},[],{now:true});});await look.getByRole('button',{name:'Copy to my deck'}).click();const to=A.getByRole('dialog',{name:'Copy this card to my deck'});await to.getByLabel('Deck to move to').selectOption({label:'Mine'});await to.getByRole('button',{name:'Copy',exact:true}).click();
  await ana.until(()=>{const m=PersonalOSAnki.model();return [...m.notes.values()].filter(n=>/mitochondria/.test(n.text)).length===1&&[...m.notes.values()].some(n=>/mitochondria/.test(n.text)&&n.deckId==='77');},null,'the copy, once');
  await edit('makes ATP','gives ATP');await A.waitForTimeout(1500);assert.ok((await ana.notes()).some(n=>/makes ATP/.test(n.text))&&!(await ana.notes()).some(n=>/gives ATP/.test(n.text)),'the copy is hers');
  pass('a card copied into her own deck is hers: it no longer changes, and is not asked twice');
  await juste.menu('Bio','Share');await dlg.getByLabel('They can add, change and delete cards').first().check();await ana.until(()=>PersonalOSAnkiShare.shares[0].canEdit,null,'the permission');await J.keyboard.press('Escape');
  await A.getByRole('listitem').filter({hasText:'ribosome'}).click();const ed=A.getByRole('dialog',{name:'Edit note'}),tx=ed.getByLabel('Text',{exact:true});await tx.click();await A.keyboard.press('Control+End');await A.keyboard.type(' In {{c2::every}} cell.');await ed.getByRole('button',{name:'Save',exact:true}).click();
  await juste.until(()=>{const m=PersonalOSAnki.model(),n=[...m.notes.values()].find(n=>/every/.test(n.text));return n&&m.cardsByNote.get(n.id).length===2&&n.deckId===m.decks.find(d=>d.name==='Bio::Cells').id;},null,'her change in his deck');
  const heart=(await ana.notes()).find(n=>/moves/.test(n.text));await A.evaluate(async id=>{const m=PersonalOSAnki.model(),n=m.notes.get(id);await PersonalOSAnkiShare.saveNote({...n,text:n.text+' Always.'},id);},heart.id);await juste.until(()=>[...PersonalOSAnki.model().notes.values()].some(n=>/Always/.test(n.text)&&n.extra.includes('src="heart.png"')),null,'his picture still named as he named it');
  await juste.until(()=>stage2Test.sync.status==='Up to date',null,'no conflict');pass('once allowed, her change is in his deck, with its new card and his picture, and his sync goes on');
  /* Left without Save (v0.9.166): online it goes into his deck; offline it waits with her, his card as it was, and goes at the next start. */
  const open=async()=>{await A.getByRole('listitem').filter({hasText:'every'}).click();await ed.waitFor();await tx.click();await A.keyboard.press('Control+End');},his=re=>juste.until(re=>[...PersonalOSAnki.model().notes.values()].some(n=>new RegExp(re).test(n.text)),re,'in his deck: '+re),waits=()=>A.evaluate(()=>PersonalOSAnkiDrafts.waiting().map(d=>d.note.text+' | '+d.why));
  await open();await A.keyboard.type(' Left.');await A.keyboard.press('Escape');await his('cell\\. Left\\.');await ana.until(()=>!PersonalOSAnkiDrafts.waiting().length,null,'nothing waits');
  await A.route(API+'/rest/v1/rpc/pos_deck_share_v1',r=>r.abort());await open();await A.keyboard.type(' No network.');await A.keyboard.press('Escape');await ana.until(()=>PersonalOSAnkiDrafts.waiting()[0]?.why,null,'it waits with her');assert.match((await waits())[0],/No network\. \| ./);
  assert.ok(!(await juste.notes()).some(n=>/No network/.test(n.text)));await A.unroute(API+'/rest/v1/rpc/pos_deck_share_v1');await A.reload();await ana.until(()=>!!document.querySelector('.ak-shell'),null,'open again');await his('Left\\. No network\\.');await ana.until(()=>!PersonalOSAnkiDrafts.waiting().length,null,'and nothing waits any more');
  await ana.shell.getByRole('tab',{name:'Browse'}).click();pass('a friend’s card left without Save takes her change; offline it waits with her and goes at the next start');

  /* Without the live channel, and the other way round. */
  await B.evaluate(async()=>{await PersonalOSAnki.importText('#notetype:Cloze\n#deck:French\nBonjour is {{c1::hello}}.');PersonalOSAnki.ui.open('decks');});await ben.until(()=>stage2Test.sync.status==='Up to date',null,'his cards synced');
  await ben.menu('French','Share');const bd=B.getByRole('dialog',{name:'Share · French'});await bd.getByLabel('Email of your friend').fill('juste@x.test');await bd.getByLabel('They can study it').uncheck();await bd.getByRole('button',{name:'Share',exact:true}).click();await bd.getByText('Changes arrive within a few seconds.').waitFor();await B.keyboard.press('Escape');
  await juste.text('Ben shares “French” with you');await J.getByRole('button',{name:'Accept'}).click();await J.getByRole('button',{name:'Look at French · Ben'}).click();await juste.text('Bonjour is hello');await juste.text('to look at');await juste.decks();await juste.shot('8-both-ways');
  assert.equal(await B.evaluate(()=>PersonalOSAnkiShare.live),false);await ben.until(()=>PersonalOSAnkiShare.shares[0].state==='active',null,'the answer, by asking');pass('a friend shares back, to look at only, and one without the live channel follows by asking');

  /* Offline, and after a reload. */
  await ana.ctx.setOffline(true);await A.evaluate(()=>PersonalOSAnkiShare.refresh());assert.ok((await ana.notes()).some(n=>/moves/.test(n.text)));await ana.ctx.setOffline(false);await A.reload();await ana.until(()=>!!document.querySelector('.ak-shell')&&PersonalOSAnki.model().notes.size===3,null,'the deck after a reload');pass('a shared deck is kept on the device');

  /* The end, both ways of it. */
  const learned=await A.evaluate(()=>{const c=PersonalOSAnki.model().cards.find(c=>c.id.startsWith('sh.')&&c.history.length);return {ivl:c.ivl,due:c.due,reps:c.reps,h:c.history};});
  await juste.menu('Bio','Share');await dlg.getByRole('region',{name:'ana@x.test'}).getByRole('button',{name:'Stop sharing'}).click();await juste.shot('9-stop');await dlg.getByRole('button',{name:/They keep a copy/}).click();await dlg.getByRole('region',{name:'ana@x.test'}).waitFor({state:'detached'});await J.keyboard.press('Escape');await dlg.waitFor({state:'detached'});
  await ana.until(()=>{const m=PersonalOSAnki.model();return !m.decks.some(d=>d.shared)&&m.decks.some(d=>d.name==='Bio')&&m.decks.some(d=>d.name==='Bio::Cells');},null,'the copy as her own deck');
  const now=await A.evaluate(()=>{const m=PersonalOSAnki.model(),c=m.cards.find(c=>c.history.length);return {card:{ivl:c.ivl,due:c.due,reps:c.reps,h:c.history},notes:m.notes.size,left:m.cards.length,shared:Object.keys(stage2Test.repository.read('anki-v1')).filter(k=>k.includes('sh.'))};});
  assert.deepEqual(now.card,learned);assert.equal(now.notes,3);assert.deepEqual(now.shared,[]);await ana.text('It is your own deck now');await ana.until(()=>stage2Test.sync.status==='Up to date',null,'synced');
  await ana.until(async()=>!PersonalOSAnkiShare.shares.length,null,'taken');assert.equal((await db.query("select snapshot is null s,state from pos_private.deck_shares where friend_id=$1",[PEOPLE['ana@x.test'][0]])).rows[0].state,'ended');
  pass('stopped with a copy: the cards are hers, with her progress, and the server keeps none');
  await ben.menu('French','Share');await bd.getByRole('button',{name:'Stop sharing'}).click();await bd.getByRole('button',{name:/The deck disappears/}).click();await juste.until(()=>!PersonalOSAnki.model().decks.some(d=>d.shared),null,'the deck gone');await juste.text('Ben stopped sharing “French”');pass('stopped without: the deck disappears');
  assert.deepEqual(errors,[]);console.log('PASS deck-sharing-browser');
 }catch(e){console.error('FAIL',e.message,'\n',errors,calls.slice(-12));if(shots)for(const [i,c] of browser.contexts().entries())await c.pages()[0]?.screenshot({path:path.join(shots,'fail-'+i+'.png')}).catch(()=>{});process.exitCode=1;}
 finally{await browser.close();server.close();}
})();
