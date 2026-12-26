// Cards (docs/CARDS.md), the Anki part alone, served over HTTP and run against the real migrations in an in-memory
// Postgres: a friend with a cards account, on a laptop and a phone, and the owner's account beside it.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist'),API='https://sync.test',owner='11111111-1111-4111-8111-111111111111',friend='22222222-2222-4222-8222-222222222222',third='33333333-3333-4333-8333-333333333333';
const shots=process.env.SHOTS;const pass=t=>console.log('PASS '+t);
(async()=>{
 const {emptyDatabase,migrate}=await import('./support/supabase-db.mjs'),{assembleCards,connection}=await import('../scripts/assemble-cards.mjs');
 assert.throws(()=>connection({CARDS_SUPABASE_URL:API,CARDS_SUPABASE_KEY:'sb_secret_x'}),/never a secret/);assert.equal(connection({}),null);
 const built=assembleCards({env:{CARDS_SUPABASE_URL:API,CARDS_SUPABASE_KEY:'sb_publishable_test'}}).html;
 /* The one thing added for the test: a name for the sync, which the page keeps to itself. */
 const html=built.replace('const Cards=(()=>{',()=>'Object.defineProperty(window,"stage2SyncForTest",{get:()=>stage2Sync});const Cards=(()=>{');assert.notEqual(html,built);
 for(const word of ['pos_companion','companionDefaults','createRoot','calendar-feed','Stage2DayUndo'])assert.ok(!html.includes(word),'not in the page: '+word);
 const db=await emptyDatabase();const {failed}=await migrate(db);assert.ok(!failed,failed);
 const users={'owner@x.test':{id:owner,password:'owner-password'},'friend@x.test':{id:friend,password:'first-password'},'third@x.test':{id:third,password:'third-password'}};
 for(const [email,u] of Object.entries(users))await db.query('insert into auth.users(id,email) values($1,$2)',[u.id,email]);
 await db.query('insert into pos_private.owner_access values($1)',[owner]);await db.query('insert into pos_private.cards_access(user_id) values($1),($2)',[friend,third]);
 const user=(email)=>({id:users[email].id,email,user_metadata:users[email].meta||{}});
 let confirming=false,old051=false;const rpc=(uid,body,fn='pos_sync_v1')=>db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);return (await tx.query(`select public.${fn}($1::jsonb) r`,[JSON.stringify(body)])).rows[0].r;});
 const clips=new Map();let room=99;
 async function api(route){const req=route.request(),url=new URL(req.url()),json=(status,body)=>route.fulfill({status,json:body}),email=(req.headers().authorization||'').replace('Bearer token:','');
  if(url.pathname==='/auth/v1/token'){const b=req.postDataJSON(),u=users[b.email];return u&&u.password===b.password?json(200,{access_token:'token:'+b.email,refresh_token:'r:'+b.email,expires_in:3600,user:user(b.email)}):json(400,{msg:'Invalid login credentials'});}
  if(url.pathname==='/auth/v1/signup'){const b=req.postDataJSON();if(users[b.email])return json(422,{code:422,error_code:'user_already_exists',msg:'User already registered'});
   users[b.email]={id:'55555555-5555-4555-8555-555555555555',password:b.password,meta:b.data};await db.query('insert into auth.users(id,email) values($1,$2)',[users[b.email].id,b.email]);
   return confirming?json(200,user(b.email)):json(200,{access_token:'token:'+b.email,refresh_token:'r:'+b.email,expires_in:3600,user:user(b.email)});}
  if(url.pathname==='/rest/v1/rpc/pos_cards_account_v1'){if(old051)return json(404,{code:'PGRST202',message:'Could not find the function'});
   try{return json(200,await rpc(users[email].id,req.postDataJSON().p_request,'pos_cards_account_v1'));}catch(e){return json(e.code==='42501'?403:400,{message:e.message});}}
  if(url.pathname==='/auth/v1/logout')return json(200,{});
  if(url.pathname==='/auth/v1/user'&&req.method()==='PUT'){const b=req.postDataJSON();users[email].password=b.password;users[email].meta=b.data;return json(200,user(email));}
  if(url.pathname==='/rest/v1/rpc/pos_sync_v1'){try{return json(200,await rpc(users[email].id,req.postDataJSON().p_request));}catch(e){return json(e.code==='42501'?403:400,{message:e.message});}}
  /* Voice clips, as Storage answers; the rules themselves are tested in cards-accounts.mjs. */
  const p=decodeURIComponent(url.pathname),mine=users[email]?.id+'/';let m;
  if(p.endsWith('/object/list/pos-voice-clips'))return json(200,[...clips.keys()].filter(n=>n.startsWith(mine)).map(n=>({name:n.slice(mine.length),created_at:new Date(clips.get(n)).toISOString()})));
  if(req.method()==='POST'&&(m=/\/object\/pos-voice-clips\/(.+)$/.exec(p))){if(!m[1].startsWith(mine)||clips.size>=room)return json(400,{statusCode:'403',error:'Unauthorized',message:'new row violates row-level security policy'});clips.set(m[1],Date.now());return json(200,{});}
  if(req.method()==='DELETE'){for(const n of req.postDataJSON().prefixes)clips.delete(n);return json(200,[]);}
  return json(400,{message:'unexpected '+p});}
 const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.wasm':'application/wasm','.png':'image/png','.webmanifest':'application/manifest+json'};
 const server=http.createServer((req,res)=>{const p=decodeURIComponent(req.url.split('?')[0]);if(p==='/'){res.setHeader('Content-Type',TYPES['.html']);return res.end(html);}
  const file=path.join(DIST,'cards',p);if(!file.startsWith(DIST)||!fs.existsSync(file)){res.statusCode=404;return res.end();}res.setHeader('Content-Type',TYPES[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://localhost:'+server.address().port+'/';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-gpu']});
 const errors=[];
 async function device(options){const ctx=await browser.newContext(options),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await ctx.route(API+'/**',api);
  await ctx.addInitScript(()=>localStorage.setItem('pos:voice-review:lab',JSON.stringify({noPrep:true})));await page.goto(base);
  const d={ctx,page,shot:n=>shots&&page.screenshot({path:path.join(shots,n+'.png')}),
   signIn:async(email,password)=>{await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill(password);await page.getByRole('button',{name:'Sign in'}).click();},
   synced:()=>page.waitForFunction(()=>document.getElementById('cards-status').textContent==='Saved and synced',null,{timeout:20000}),
   sync:async()=>{await page.evaluate(()=>dispatchEvent(new Event('online')));await page.waitForTimeout(250);await d.synced();},
   ready:()=>page.locator('.ak-shell').waitFor({timeout:20000}),
   card:()=>page.evaluate(()=>{const m=PersonalOSAnki.model();return m.cards.map(c=>({id:c.id,note:c.noteId,h:(c.history||[]).length,ivl:c.ivl,due:c.due}));}),
   change:label=>page.getByRole('button',{name:label,exact:true}).click()};return d;}
 try{
  const laptop=await device({viewport:{width:1280,height:850}}),{page}=laptop;
  await page.getByRole('heading',{name:'Sign in to your cards'}).waitFor();await laptop.shot('1-sign-in');
  await laptop.signIn('friend@x.test','wrong');await page.getByText('That email and password do not match.').waitFor();
  old051=true;await laptop.signIn('owner@x.test','owner-password');await page.getByText('This account uses the full Personal OS. Open it there instead.').waitFor();old051=false;
  assert.equal((await db.query('select count(*)::int n from pos_private.workspaces')).rows[0].n,0);
  pass('sign-in: a wrong password and the owner\'s full account are both refused in plain words, and nothing is made');

  await laptop.signIn('friend@x.test','first-password');await laptop.ready();await laptop.synced();await laptop.shot('2-empty');
  await page.evaluate(()=>PersonalOSAnki.importText('#separator:tab\n#notetype:Cloze\n#deck:Bio\nThe {{c1::mitochondria}} makes ATP.\tPowerhouse\nBlood is pumped by the {{c1::heart}}.\t'));
  await page.evaluate(()=>PersonalOSAnki.ui.open('decks'));await page.waitForTimeout(2500);await laptop.sync();
  const rows=(await db.query("select r.row_data from pos_private.records r join pos_private.workspaces w on w.id=r.workspace_id where w.owner_id=$1 and not r.deleted",[friend])).rows.map(r=>r.row_data);
  assert.ok(rows.length>=8&&rows.every(r=>r.entityType==='ankiRecord'||(r.entityType==='collectionStructure'&&r.id==='anki-v1')),JSON.stringify(rows.map(r=>r.id)));
  await laptop.shot('3-decks');pass('first sign-in makes the one workspace; notes added reach the server, and only card records are there');

  /* What the OS itself would write for the same cards. */
  const data=await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('personal-os-cards');r.onsuccess=()=>{const out=[],t=r.result.transaction('records').objectStore('records').getAll();t.onsuccess=()=>{r.result.close();ok(t.result);};};}));
  const collection=Object.fromEntries(data.filter(r=>r.entityType==='ankiRecord').map(r=>[r.locator.path[0],r.payload]));
  const os=await browser.newPage();await os.goto('file://'+path.join(DIST,'test.html'));await os.waitForFunction(()=>window.stage2Test?.repository?.active&&stage2Test.sync);
  const same=await os.evaluate(async c=>{const r=stage2Test.repository;r.commit({'anki-v1':c});await r.flush();return [...r.accountRows().values()].filter(x=>x.entityType==='ankiRecord'||x.id==='anki-v1');},collection);await os.close();
  const plain=list=>list.map(({key,workspaceId,...r})=>r).sort((a,b)=>(a.entityType+a.id).localeCompare(b.entityType+b.id));
  assert.deepEqual(plain(data),plain(same));pass('each record is exactly what the OS writes for the same card');

  const phone=await device({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await phone.signIn('friend@x.test','first-password');await phone.ready();await phone.synced();
  assert.deepEqual((await phone.card()).map(c=>c.id).sort(),(await laptop.card()).map(c=>c.id).sort());
  await phone.page.getByRole('button',{name:'Study Bio'}).tap();await phone.page.locator('.ak-review').waitFor();await phone.page.locator('.ak-show').tap();await phone.shot('4-phone-review');
  const box=await phone.page.evaluate(()=>({wide:document.documentElement.scrollWidth>innerWidth,dock:document.querySelector('.ak-dock').getBoundingClientRect().bottom<=innerHeight+1}));assert.deepEqual(box,{wide:false,dock:true});
  await phone.page.getByRole('button',{name:/Easy/}).tap();await phone.page.waitForTimeout(2500);await phone.sync();await laptop.sync();
  assert.equal((await laptop.card()).reduce((n,c)=>n+c.h,0),1,'the phone\'s review came to the laptop');
  pass('a phone signs in and takes the same cards; a review there reaches the laptop; the answers are in reach');

  /* The same card answered on both while apart. */
  const target=(await laptop.card()).find(c=>c.h===0).id;
  await laptop.ctx.setOffline(true);await phone.ctx.setOffline(true);for(const d of [laptop,phone])await d.ctx.route(API+'/**',r=>r.abort());
  const review=(d,button,at)=>d.page.evaluate(({id,button,at})=>{const m=PersonalOSAnki.model(),c=m.cardsById.get(id),{id:_,...row}=c;PersonalOSAnki.write({['card:'+id]:{...row,type:2,queue:2,ivl:button*10,reps:1,modified:at,history:[[at,button,button*10,0,2500,1000,0]]}},[],{now:true});},{id:target,button,at});
  const t=Date.now();await review(laptop,2,t-60000);await review(phone,3,t);await laptop.page.waitForTimeout(300);
  for(const d of [laptop,phone]){await d.ctx.unroute(API+'/**');await d.ctx.route(API+'/**',api);await d.ctx.setOffline(false);}
  await laptop.sync();await phone.sync();await laptop.sync();
  for(const d of [laptop,phone]){const c=(await d.card()).find(c=>c.id===target);assert.deepEqual([c.h,c.ivl],[2,30],'both reviews kept, the later one decides');}
  assert.ok(await phone.page.locator('#cards-notice').isHidden());pass('a card answered on both while offline: both answers kept, the later one sets the date, no question asked');

  /* An Anki package, through the readers next to the page. */
  const pack=await page.evaluate(async()=>{const id=PersonalOSAnki.model().decks.find(d=>d.name==='Bio').id,x=await PersonalOSAnki.exportDeck(id,()=>{});return [...new Uint8Array(await x.blob.arrayBuffer())];});
  const merged=await phone.page.evaluate(async b=>{const r=await PersonalOSAnki.importPackage(new Uint8Array(b));return [r.report.notes,r.merge.newCards];},pack);assert.deepEqual(merged,[2,0]);
  pass('a deck exported as an Anki package imports again on the other device and merges, nothing twice');

  /* An import past the account's share is refused before anything is written. */
  assert.match(await page.evaluate(()=>stage2SyncForTest.expectBulk(30001,'Anki import').then(()=>'',e=>e.message)),/holds up to 30,000/);

  /* Voice: made on the computer, sent to the friend's own folder; a full folder is cleared of what is no longer planned. */
  const old=friend+'/'+'b'.repeat(28)+'.clip';clips.set(old,Date.now()-3*864e5);room=1;
  const voice=await page.evaluate(async()=>{localStorage.setItem('pos:voice-review:lab',JSON.stringify({noMic:true,prepFirst:300000}));localStorage.setItem('pos:busy:lab','{}');
   const S=PersonalOSSpeech,E=S._test.Engine;E.load=async()=>'wasm';E.ready=()=>true;E.run=async()=>({audio:new Float32Array(4800).map((_,i)=>0.3*Math.sin(i/7)),rate:24000});S._test.Store.has=async()=>true;
   S.save({engine:'kokoro',modelReady:true});PersonalOSVoiceReview.save({introduced:true});
   await PersonalOSAnki.importText('#separator:tab\n#notetype:Cloze\n#deck:New\nWater is {{c1::wet}}.\t');await PersonalOSVoiceReview.prep.start({tap:true});return document.querySelector('[data-pos-voice-ready]')?.textContent||'';});
  assert.ok(!clips.has(old),'the old piece made room');room=99;
  await page.evaluate(()=>PersonalOSVoiceReview.prep.start({tap:true}));assert.ok(clips.size>1&&[...clips.keys()].every(n=>n.startsWith(friend+'/')),[...clips.keys()].join());
  pass('voice prepared on the computer goes to the friend\'s own folder; when it is full, old pieces are cleared and the rest follows');

  /* The first press after a while away, held as long as a finger holds it (it was lost in the OS's version). */
  await page.evaluate(()=>{const S=PersonalOSSpeech;PersonalOSVoiceReview.save({prep:'manual'});localStorage.setItem('pos:busy:lab','{"holdMs":300}');S._test.Clips.clear();S._test.Clips.recent.clear();window.__pressed=0;const P=PersonalOSVoiceReview.prep;return P.tick();});
  await page.waitForFunction(()=>!PersonalOSBusy.active()&&document.querySelector('[data-pos-voice-start]'));
  const at=await page.locator('[data-pos-voice-start]').boundingBox();await page.evaluate(()=>addEventListener('click',e=>{if(e.target.closest('[data-pos-voice-start]'))window.__pressed++;},true));
  await page.mouse.move(at.x+at.width/2,at.y+at.height/2);await page.mouse.down();await page.waitForTimeout(120);await page.mouse.up();
  await page.waitForFunction(()=>window.__pressed===1);await page.waitForFunction(()=>!PersonalOSVoiceReview.prep.job);
  pass('the first press on Start after a while away counts');

  /* Settings and the password. */
  await page.getByRole('button',{name:'Settings'}).click();const dlg=page.getByRole('dialog',{name:'Settings'});await dlg.waitFor();await laptop.shot('5-settings');
  for(const name of ['Review by voice','Read aloud','Voice to text'])assert.equal(await dlg.getByRole('heading',{name}).count(),1,name+' has its settings here');assert.ok(!/Spirit|the OS\b/.test(await dlg.innerText()),'it speaks of this page');
  await dlg.getByRole('button',{name:'Change password'}).click();const pw=page.getByRole('dialog',{name:'Change password'});
  const fill=async(a,b,c)=>{await pw.getByLabel('Current password').fill(a);await pw.getByLabel('New password',{exact:true}).fill(b);await pw.getByLabel('New password again').fill(c);await pw.getByRole('button',{name:'Change password'}).click();};
  await fill('nope','my-own-password','my-own-password');await pw.getByText('do not match').waitFor();
  await fill('first-password','my-own-password','other-password');await pw.getByText('are not the same').waitFor();
  assert.equal(users['friend@x.test'].password,'first-password');await fill('first-password','my-own-password','my-own-password');
  await page.getByRole('dialog',{name:'Password changed'}).getByRole('button',{name:'Close'}).click();assert.equal(users['friend@x.test'].password,'my-own-password');assert.equal(await page.locator('#cards-own').count(),0);
  pass('the friend sets a password only they know; the current one is asked for; the reminder goes');

  /* Signing out, keeping the copy: nobody else gets in on top of it. */
  const signOut=async(d,name)=>{await d.page.getByRole('button',{name:'Settings'}).click();await d.page.getByRole('button',{name:'Sign out',exact:true}).click();await d.page.getByRole('button',{name}).click();await d.page.getByRole('heading',{name:'Sign in to your cards'}).waitFor();};
  await signOut(laptop,'Sign out, keep the copy');await laptop.shot('6-signed-out');
  await laptop.signIn('third@x.test','third-password');await page.getByText('This device still holds the cards of friend@x.test').waitFor();
  await laptop.signIn('friend@x.test','my-own-password');await laptop.ready();await laptop.synced();assert.equal((await laptop.card()).length,3);
  await page.reload();await laptop.ready();
  await signOut(laptop,'Sign out and remove everything here');
  const left=await page.evaluate(async()=>[(await indexedDB.databases()).map(d=>d.name).filter(n=>/anki-media|speech|dictation/.test(n)),Object.keys(localStorage).filter(k=>k!=='pos:voice-review:lab')]);assert.deepEqual(left,[[],[]]);
  assert.equal(await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('personal-os-cards');r.onsuccess=()=>{const q=r.result.transaction('records').objectStore('records').count();q.onsuccess=()=>{r.result.close();ok(q.result);};};})),0,'no card left on the device');
  /* The next account's first set-up stops half-way (its workspace made, never filled), then is tried again. */
  let cut=true;await laptop.ctx.unroute(API+'/**');await laptop.ctx.route(API+'/**',r=>cut&&/"action":"seed"/.test(r.request().postData()||'')?r.abort():api(r));
  await laptop.signIn('third@x.test','third-password');await page.locator('.cards-message',{hasText:'could not be reached'}).waitFor();
  assert.equal((await db.query('select seeded from pos_private.workspaces where owner_id=$1',[third])).rows[0].seeded,false);cut=false;
  await page.reload();await laptop.ready();await laptop.synced();assert.equal((await laptop.card()).length,0,'the next person starts empty');
  assert.deepEqual((await db.query('select seeded from pos_private.workspaces where owner_id=$1',[third])).rows,[{seeded:true}]);
  pass('signing out: a kept copy lets only its owner back in; a removed one leaves nothing, and the next account starts empty, even when its first set-up was cut off');

  /* A server without migration 050, or an account taken off the list. */
  await db.query('delete from pos_private.cards_access where user_id=$1',[friend]);await phone.page.evaluate(()=>dispatchEvent(new Event('online')));
  await phone.page.getByText('Sync is paused: This account is not set up for cards').waitFor();await phone.ctx.close();
  pass('an account taken off the list stops syncing and says so');

  /* Someone new asks; the owner, on another computer, lets them in. */
  const visitor=await device({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),v=visitor.page,ask=async(name,email,a,b=a)=>{await v.getByLabel('Your name').fill(name);await v.getByLabel('Email').fill(email);await v.getByLabel('Password',{exact:true}).fill(a);await v.getByLabel('Password again').fill(b);await v.getByRole('button',{name:'Ask for an account'}).tap();};
  await v.getByRole('button',{name:'Create an account'}).tap();await visitor.shot('7-create');
  await ask('Ana','third@x.test','long-password-1');await v.getByText('already an account with this email').waitFor();
  await ask('Ana','ana@x.test','long-password-1','long-password-2');await v.getByText('are not the same').waitFor();assert.ok(!users['ana@x.test']);
  await ask('Ana <b>B</b>','ana@x.test','long-password-1');await v.getByRole('heading',{name:'Almost there'}).waitFor();await visitor.shot('8-waiting');
  await v.reload();await v.getByRole('heading',{name:'Almost there'}).waitFor();assert.equal((await db.query('select count(*)::int n from pos_private.workspaces where owner_id=$1',[users['ana@x.test'].id])).rows[0].n,0);
  const boss=await device({viewport:{width:1280,height:850}}),o=boss.page;o.on('dialog',d=>d.accept());await boss.signIn('owner@x.test','owner-password');
  await o.getByRole('heading',{name:'Who has cards'}).waitFor();await o.getByText('Ana <b>B</b>',{exact:true}).waitFor();await boss.shot('9-people');
  assert.equal(await o.evaluate(()=>!!stage2SyncForTest.store.active),false,'the owner gets no copy of anything on this page');
  await o.getByRole('button',{name:'Decline ana@x.test'}).click();await o.getByRole('heading',{name:'Declined or removed'}).waitFor();
  await v.getByRole('button',{name:'Check again'}).tap();await v.getByRole('heading',{name:'This account is not open'}).waitFor();
  await o.getByRole('button',{name:'Approve ana@x.test'}).click();await o.getByRole('button',{name:'Remove ana@x.test'}).waitFor();
  await v.getByRole('button',{name:'Check again'}).tap();await visitor.ready();await visitor.synced();assert.equal(await v.locator('#cards-own').count(),0,'they chose their password themselves');
  pass('someone new creates an account and waits; the owner sees them, declines, approves; the cards then open');
  await o.reload();await o.getByRole('button',{name:'Remove ana@x.test'}).click();await o.getByRole('heading',{name:'Declined or removed'}).waitFor();
  await v.evaluate(()=>dispatchEvent(new Event('online')));await v.getByText('Sync is paused: This account is not set up for cards').waitFor();
  await o.getByRole('button',{name:'Sign out'}).click();await o.getByRole('heading',{name:'Sign in to your cards'}).waitFor();
  delete users['ana@x.test'];await db.query("delete from auth.users where email='ana@x.test'");confirming=true;await o.getByRole('button',{name:'Create an account'}).click();
  await o.getByLabel('Your name').fill('Bo');await o.getByLabel('Email').fill('bo@x.test');await o.getByLabel('Password',{exact:true}).fill('long-password-1');await o.getByLabel('Password again').fill('long-password-1');await o.getByRole('button',{name:'Ask for an account'}).click();await o.getByText('wants the email confirmed first').waitFor();
  pass('the owner removes someone and their sync stops; a server that still confirms emails is said plainly');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();server.close();await db.close();}
})().catch(e=>{console.error(e);process.exit(1);});
