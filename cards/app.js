/* The frame: sign in, take or make this account's one cloud workspace, then the Anki screen. */
const CARDS_CONNECTION=@@CONNECTION@@,CARDS_MAX=30000,CARDS_WIPE='cards:remove',CARDS_DB='personal-os-cards';
/* Signed in with a full account, or one that is on no list: said in words the reader can act on. */
const cardsWhy=e=>{const m=String(e?.message||e);
 return /not enabled for this account/.test(m)?'This account is not set up for cards yet. Ask the person who gave it to you.':
  /full Personal OS/.test(m)?'This account uses the full Personal OS. Open it there instead.':
  /invalid login credentials/i.test(m)?'That email and password do not match.':
  /already (been )?registered|user_already_exists/i.test(m)?'There is already an account with this email. Sign in instead.':
  /signups? (are )?(not allowed|disabled)/i.test(m)?'New accounts are closed for now. Ask the person who runs this page.':
  /rate limit|too many requests/i.test(m)?'Too many tries for now. Wait a few minutes, then try again.':m;};
class CardsTransport extends SupabaseTransport{
 /* The server refuses an owner's account to this page (migration 050): it knows only cards, and must never sync a whole OS. */
 rpc(body){return super.rpc({...body,client:'cards'});}
 /* A new login. By itself it opens nothing: the owner lets the account in (migration 051). */
 async signUp(email,password,name){
  const r=await this.request('/auth/v1/signup',{email,password,data:{name,cards_own_password:true}});
  if(!r.access_token||!r.refresh_token||!r.user?.id)throw Error('The account was made, but the server wants the email confirmed first. Open the message it sent, then sign in here. If none came, tell the person who runs this page.');
  await this.saveSession({...r,expires_at:Math.floor(Date.now()/1000)+r.expires_in});}
 /* Where this account stands, and the owner's answers. null: the server is older than migration 051. */
 async account(action,more={}){
  if(this.session.expires_at<Date.now()/1000+45)await this.refresh();
  const send=()=>this.request('/rest/v1/rpc/pos_cards_account_v1',{p_request:{protocolVersion:1,action,...more}},this.session.access_token);
  try{return await send();}catch(e){if(e.status===404)return null;if(e.status!==401)throw e;await this.refresh();return send();}}
 /* A new password: the current one is checked first, which also gives the fresh session some projects ask for. */
 async changePassword(current,next){
  await this.signIn(this.session.user.email,current);
  const send=()=>fetch(this.config.url+'/auth/v1/user',{method:'PUT',headers:{'Content-Type':'application/json',apikey:this.config.key,Authorization:'Bearer '+this.session.access_token},body:JSON.stringify({password:next,data:{cards_own_password:true}}),signal:AbortSignal.timeout(30000)});
  let r;try{r=await send();}catch{throw Error('The server could not be reached. The password is unchanged.');}
  const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.msg||data.message||'The password was not changed.');
  await this.saveSession({...this.session,user:{...this.session.user,user_metadata:data.user_metadata||{cards_own_password:true}}});}
}
class CardsSync extends SyncCoordinator{
 /* The first upload, into a workspace of the given id: a new one, or one whose first set-up stopped half-way
    (create answers the same for a workspace that is already this account's). */
 async seedInto(remoteWorkspaceId=crypto.randomUUID()){
  await this.store.flush();const created=await this.rpc('create',{remoteWorkspaceId},{label:'Cards',deviceLabel:'Cards'});
  const state={key:this.store.info().id,remoteWorkspaceId,epoch:created.epoch,cursor:'0',mode:'seeding',userId:this.transport.session.user.id};
  await this.store.put('sync_state',state);
  await this.immutable('seed',state,[...this.store.accountRows().values()].map(row=>({entityType:row.entityType,id:row.id,expectedRevision:null,row})));
  return this.next();}
 /* An import larger than the account holds is refused before anything is written. */
 async expectBulk(count,reason){if(count>CARDS_MAX)throw Error(`this account holds up to ${CARDS_MAX.toLocaleString('en-US')} notes and cards together, and this would make about ${count.toLocaleString('en-US')}. Export fewer decks and import those.`);return super.expectBulk(count,reason);}
 /* The same record changed on two devices before they met. There is one right answer for cards, so nobody is asked:
    both histories are kept and the later review decides the schedule (the rule of a second import); the later
    edit of a note wins; a deletion wins. */
 async pass(){await super.pass();
  for(let turn=0;turn<3;turn++){const open=(await this.store.context()).conflicts.filter(c=>!c.relationshipError);if(!open.length)return;
   for(const c of open){const k=c.local?.locator?.path?.[0];
    if(!c.local||!c.remote||typeof k!=='string'){await this.store.resolve(c.identity,c.local&&!c.remote?'remote':!c.local?'local':'remote',undefined,c.revision);continue;}
    const payload=PersonalOSKernel.ankiMergeRecords({[k]:c.remote.payload},{[k]:c.local.payload}).records[k];
    await this.store.resolve(c.identity,'combined',{...c.remote,payload},c.revision);}
   await super.pass();}}
}
/* The part of the OS's workspaces the Anki screen uses: one place, always open. */
const cardsPlace={
 panel:null,
 claim(parent){const b=document.createElement('button');b.append(document.createElementNS('http://www.w3.org/2000/svg','svg'));parent.append(b);return b;},
 release(){},remove(){},has(){return !!this.panel;},isActive(){return !!this.panel;},select(){return true;},
 mount(id,element){this.panel=document.createElement('section');this.panel.id='pos-panel-'+id;this.panel.setAttribute('aria-label','Cards');this.panel.append(element);document.getElementById('cards-main').replaceChildren(this.panel);}
};
const Cards=(()=>{
 const $=id=>document.getElementById(id);
 const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v==null||v===false)continue;if(k==='text')n.textContent=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,v===true?'':v);}n.append(...kids.filter(Boolean));return n;};
 const repo=()=>stage2Repository,transport=()=>stage2Sync.transport;
 const linked=async()=>repo().active?(await repo().context()).state:null;
 const field=(label,type,autocomplete,value='')=>{const input=el('input',{type,autocomplete,value,required:true,'data-no-dictation':'',...(type==='email'?{autocapitalize:'none',spellcheck:'false'}:{})});return {input,node:el('label',{},el('span',{text:label}),input)};};
 /* A form that says what it is doing and what went wrong, and can be sent once at a time. */
 function form(fields,label,run,extra){const message=el('p',{class:'cards-message',role:'alert'}),send=el('button',{type:'submit',class:'cards-primary',text:label});
  const f=el('form',{onsubmit:async e=>{e.preventDefault();if(send.disabled)return;send.disabled=true;message.textContent='';send.textContent='One moment…';try{await run(message);}catch(error){message.textContent=cardsWhy(error);}finally{send.disabled=false;send.textContent=label;}}},...fields.map(x=>x.node),message,el('div',{class:'cards-actions'},send,extra));return f;}
 function dialog(title,...body){const d=el('dialog',{class:'cards-dialog','aria-label':title}),close=el('button',{type:'button',text:'Close',onclick:()=>d.close()});
  d.append(el('div',{class:'cards-dialog-head'},el('h2',{text:title}),close),...body);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();return d;}

 /* ---- What the line at the top says ---- */
 let wait=null;
 function status(){const r=repo(),s=stage2Sync;let text;
  if(r.error)text='Not saved';
  else if(r.pending){if(!wait)wait=setTimeout(()=>{wait=null;if(repo().pending&&!repo().error)$('cards-status').textContent='Saving…';},500);return;}
  else text={'Up to date':'Saved and synced','Syncing':'Syncing…','Changes pending':'Saved here, syncing soon','Offline or server unavailable':'Offline: saved on this device','Sign in required':'Signed out: saved on this device'}[s.status]||'Saved on this device';
  clearTimeout(wait);wait=null;$('cards-status').textContent=text;notice();}
 let shown='';
 async function notice(){const r=repo(),s=stage2Sync,box=$('cards-notice'),message=s.error?.message||'';
  const refused=s.status==='Conflicts need review'?(await r.context()).conflicts.filter(c=>c.relationshipError):[];
  const signIn=s.status==='Sign in required'||/refresh token|jwt|session/i.test(message),paused=s.status==='Sync paused'&&!/more than 1,000 records/.test(message);
  const kind=r.error?'save:'+r.error.message:refused.length?'refused:'+refused.length+refused[0].relationshipError:signIn?'signin':paused?'paused:'+message:'';
  if(kind===shown)return;shown=kind;box.hidden=!kind;if(!kind){box.replaceChildren();return;}
  if(r.error)box.replaceChildren(el('span',{text:'Your last change is not saved on this device: '+r.error.message}),el('button',{type:'button',text:'Try again',onclick:()=>r.retry().catch(()=>{}).then(()=>{shown='';status();})}));
  else if(refused.length)box.replaceChildren(el('span',{text:`${refused.length===1?'A change was':refused.length+' changes were'} not accepted: ${refused[0].relationshipError.replace(/^Server rejected this change: /,'')}.`}),el('button',{type:'button',text:'Undo '+(refused.length===1?'it':'them'),onclick:async()=>{for(;;){const c=(await r.context()).conflicts.find(x=>x.relationshipError);if(!c)break;await r.resolve(c.identity,'remote',undefined,c.revision);}shown='';s.error=null;await s.sync().catch(()=>{});}}));
  else if(signIn)box.replaceChildren(el('span',{text:'You are signed out. Your cards are on this device; sign in to sync them.'}),el('button',{type:'button',text:'Sign in',onclick:()=>again()}));
  else box.replaceChildren(el('span',{text:'Sync is paused: '+cardsWhy(message)}),el('button',{type:'button',text:'Try again',onclick:()=>s.sync().catch(()=>{})}));}
 async function again(){const who=await repo().get('auth','who'),password=field('Password','password','current-password');
  const d=dialog('Sign in',el('p',{text:who?.email||''}),form([password],'Sign in',async()=>{await transport().signIn(who.email,password.input.value);stage2Sync.error=null;d.close();await stage2Sync.sync().catch(()=>{});}));password.input.focus();}

 /* ---- Signing in ---- */
 async function signInScreen(note=''){$('cards-status').textContent='Signed out';$('cards-settings').hidden=true;
  const state=await linked(),who=(await repo().get('auth','who')),email=field('Email','email','username',state?who?.email||'':''),password=field('Password','password','current-password');
  $('cards-main').replaceChildren(el('div',{class:'cards-signin'},el('h1',{text:'Sign in to your cards'}),note?el('p',{class:'cards-message',role:'alert',text:note}):null,
   form([email,password],'Sign in',async()=>{const t=transport();await t.signIn(email.input.value.trim(),password.input.value);password.input.value='';
    if(state&&state.userId!==t.session.user.id){await t.signOut();throw Error(`This device still holds the cards of ${who?.email||'someone else'}. Sign in as them, or remove those cards first.`);}
    await repo().put('auth',{key:'who',email:t.session.user.email});
    if(state)return location.reload();await enter();}),
   state?null:el('p',{class:'cards-quiet'},'No account yet? ',el('button',{type:'button',text:'Create an account',onclick:signUpScreen})),
   state?el('p',{class:'cards-quiet'},`The cards of ${who?.email||'an earlier account'} are still on this device. `,el('button',{type:'button',text:'Remove them',onclick:()=>{if(confirm('Remove these cards, with their images and voice, from this device? What had synced stays in the account.'))remove();}})):el('p',{class:'cards-quiet',text:'Forgot the password? Ask the person who runs this page for a new one.'})));
  (email.input.value?password:email).input.focus();}
 /* A new account: a login, then a request the owner answers. */
 function signUpScreen(){$('cards-status').textContent='Signed out';
  const name=field('Your name','text','name'),email=field('Email','email','username'),password=field('Password','password','new-password'),twice=field('Password again','password','new-password');password.input.minLength=10;name.input.maxLength=80;
  $('cards-main').replaceChildren(el('div',{class:'cards-signin'},el('h1',{text:'Create an account'}),
   el('p',{text:'Learn with Anki cards on your phone and computer. The person who runs this page lets each new account in, so it opens once they say yes.'}),
   form([name,email,password,twice],'Ask for an account',async()=>{if(!name.input.value.trim())throw Error('Write your name, so they know who is asking.');if(password.input.value!==twice.input.value)throw Error('The two passwords are not the same.');
    await transport().signUp(email.input.value.trim(),password.input.value,name.input.value.trim());password.input.value=twice.input.value='';
    await repo().put('auth',{key:'who',email:transport().session.user.email});await enter();}),
   el('p',{class:'cards-quiet',text:'At least 10 characters. Check the email for typing mistakes: nothing is sent to it. Your cards sync through a server run by the same person, who could read them there.'}),
   el('p',{class:'cards-quiet'},'Have one already? ',el('button',{type:'button',text:'Sign in',onclick:()=>signInScreen()}))));name.input.focus();}
 /* Signed in, with no cards on this device yet: where does this account stand? */
 async function enter(){clearTimeout(looking);const t=transport();let a=await t.account('status');
  if(a?.access==='none')a=await t.account('ask',{name:t.session.user.user_metadata?.name||t.session.user.email.split('@')[0]});
  if(a?.access==='full')return people();
  if(a?.access==='waiting'||a?.access==='declined')return waitingScreen(a.access);
  try{await connect();}catch(e){if(e.status===403)await t.signOut();throw e;}
  location.reload();}
 /* Looks again by itself while the page is open, and at once when it comes back in front. */
 let looking=null;
 function waitingScreen(access){const t=transport(),email=t.session.user.email,message=el('p',{class:'cards-message',role:'alert'}),declined=access==='declined';$('cards-status').textContent=declined?'Not open':'Waiting';$('cards-settings').hidden=true;
  const look=async e=>{message.textContent='';try{await enter();}catch(error){if(e)message.textContent=cardsWhy(error);if(!t.session)return signInScreen(cardsWhy(error));if(!declined)again();}},again=()=>{clearTimeout(looking);looking=setTimeout(()=>document.visibilityState==='visible'?look():again(),30000);};
  $('cards-main').replaceChildren(el('div',{class:'cards-signin',id:'cards-waiting'},el('h1',{text:declined?'This account is not open':'Almost there'}),
   el('p',{text:declined?'The person who runs this page has not let this account in, or has closed it. If that seems wrong, ask them.':'Your account is made. The person who runs this page has to let you in. They get no message about it, so tell them you asked.'}),el('p',{class:'cards-quiet',text:'Signed in as '+email}),message,
   el('div',{class:'cards-actions'},el('button',{type:'button',class:'cards-primary',text:'Check again',onclick:look}),el('button',{type:'button',text:'Sign out',onclick:async()=>{clearTimeout(looking);await t.signOut();signInScreen();}}))));
  if(!declined)again();}
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&$('cards-waiting')&&transport()?.session)enter().catch(()=>{});});
 /* The owner's account has no cards here (its Anki is in the OS). It answers the requests instead. */
 async function people(known){const t=transport();$('cards-settings').hidden=true;$('cards-status').textContent='People';
  const box=el('div',{class:'cards-people'}),message=el('p',{class:'cards-message',role:'alert'}),day=v=>new Date(v).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const answer=(action,p,question)=>async e=>{if(question&&!confirm(question))return;e.currentTarget.disabled=true;message.textContent='';try{draw(await t.account(action,{userId:p.id}));}catch(error){message.textContent=cardsWhy(error);draw(await t.account('people').catch(()=>last));}};
  const person=(title,line,...buttons)=>el('div',{class:'cards-row'},el('div',{},el('strong',{text:title}),el('small',{text:line})),...buttons);
  const group=(title,rows,empty)=>rows.length||empty?el('section',{'aria-label':title},el('h2',{text:title}),...(rows.length?rows:[el('p',{class:'cards-quiet',text:empty})])):null;let last;
  function draw(data){last=data;const waiting=data.requests.filter(r=>r.state==='waiting'),declined=data.requests.filter(r=>r.state==='declined');
   box.replaceChildren(...[
    group('Waiting for you',waiting.map(p=>person(p.name,`${p.email} · asked ${day(p.at)}`,el('button',{type:'button',class:'cards-primary',text:'Approve','aria-label':'Approve '+p.email,onclick:answer('approve',p)}),el('button',{type:'button',text:'Decline','aria-label':'Decline '+p.email,onclick:answer('decline',p)}))),'Nobody is waiting.'),
    waiting.length?el('p',{class:'cards-quiet',text:'Nobody has checked these emails. Approve someone only if they told you they asked.'}):null,
    group('Have cards',data.members.map(p=>person(p.email,`${p.records.toLocaleString()} record${p.records===1?'':'s'} · ${p.lastChangeAt?'last change '+day(p.lastChangeAt):'not used yet'}`,el('button',{type:'button',text:'Remove','aria-label':'Remove '+p.email,onclick:answer('remove',p,`Remove ${p.email}? Their page stops syncing at once. Their cards stay on the server, and approving them again brings everything back.`)}))),'Nobody yet.'),
    group('Declined or removed',declined.map(p=>person(p.name,p.email,el('button',{type:'button',text:'Approve','aria-label':'Approve '+p.email,onclick:answer('approve',p)}))))].filter(Boolean));}
  $('cards-main').replaceChildren(el('div',{class:'cards-owner'},el('h1',{text:'Who has cards'}),el('p',{class:'cards-quiet',text:'Your own cards are in Personal OS. Here you decide who else gets the Cards page. Nobody listed here can reach your data or your paid AI.'}),message,box,
   el('div',{class:'cards-actions'},el('button',{type:'button',text:'Refresh',onclick:async()=>{message.textContent='';try{draw(await t.account('people'));}catch(e){message.textContent=cardsWhy(e);}}}),el('button',{type:'button',text:'Sign out',onclick:async()=>{await t.signOut();signInScreen();}}))));
  draw(known||await t.account('people'));}
 /* This account's workspace on this device: the one in the cloud, or a first empty one. */
 async function connect(){
  const listed=await stage2Sync.list();
  /* An older server knows neither kind of account; it must not be given a full one. */
  if(listed.access!=='cards')throw Object.assign(Error('The server is not ready for cards accounts yet (migration 050).'),{status:403});
  if(!repo().active){await repo().createAndActivate({[CARDS_KEY]:{}},'Cards',null,'cards');}
  await repo().upgradeGraph();if((await linked())?.remoteWorkspaceId)return;
  const [mine]=listed.workspaces;if(mine?.seeded)await stage2Sync.open(mine.id);
  else await stage2Sync.seedInto(mine?.id).catch(async e=>{
   /* Another device was first by a moment: take what it made. */
   const now=(await stage2Sync.list()).workspaces[0];if(!now?.seeded)throw e;
   await repo().remove('sync_state',repo().info().id);await repo().remove('sync_ops',repo().info().id);await stage2Sync.open(now.id);});}

 /* ---- Settings ---- */
 function settings(){const t=transport(),user=t.session?.user;
  const row=(title,hint,...controls)=>el('div',{class:'cards-row'},el('div',{},el('strong',{text:title}),el('small',{text:hint})),...controls);
  const d=dialog('Settings',
   row('Account',user?.email||'Signed out',el('button',{type:'button',text:'Change password',disabled:!user,onclick:()=>{d.close();password();}}),el('button',{type:'button',text:'Sign out',onclick:()=>{d.close();signOut();}})),
   row('On your phone','Open this page in Safari, tap Share, then Add to Home Screen. It opens like an app, and the iPhone is less likely to clear what it keeps.'),
   row('Images and sounds','They stay on the device where they were added or imported; pictures in a deck you share also go to the server, for your friend. To have them on another device, export the deck here (⚙ beside it) and import that file there: nothing is counted twice.'),
   row('Who can see your cards','Your cards and the voice made for them sync through a server run by the person who gave you this account, who could read them there. Nobody else can, except a friend you share a deck with, who sees that deck.'),
   PersonalOSVoiceReview.settingsCard(),PersonalOSSpeech.settingsCard(),PersonalOSDictation.settingsCard(),el('p',{class:'cards-quiet',text:'Cards '+document.querySelector('meta[name=cards-build]').content}));}
 function password(){const now=field('Current password','password','current-password'),next=field('New password','password','new-password'),twice=field('New password again','password','new-password');next.input.minLength=10;
  const d=dialog('Change password',form([now,next,twice],'Change password',async()=>{if(next.input.value!==twice.input.value)throw Error('The two new passwords are not the same.');
   await transport().changePassword(now.input.value,next.input.value);d.close();$('cards-own')?.remove();dialog('Password changed',el('p',{text:'Use the new one from now on. Only you know it.'}));}),el('p',{class:'cards-quiet',text:'At least 10 characters.'}));}
 function signOut(){const message=el('p',{class:'cards-message',role:'alert'});
  const leave=removing=>async e=>{const b=e.currentTarget;b.disabled=true;message.textContent='Syncing first…';
   try{window.PersonalOSAnki?.flush();await repo().flush();await stage2Sync.next().catch(()=>{});const context=await repo().context(),left=repo().differences(context.base).length+(context.operation?1:0);
    if(removing&&left&&!confirm(`${left} change${left===1?' has':'s have'} not reached the cloud, and removing the cards now loses ${left===1?'it':'them'}. Remove anyway?`)){message.textContent='Nothing was removed.';b.disabled=false;return;}
    await transport().signOut();if(removing)remove();else location.reload();}
   catch(error){message.textContent=cardsWhy(error);b.disabled=false;}};
  dialog('Sign out',el('p',{text:'Your cards stay in your account. What about the copy on this device?'}),
   el('div',{class:'cards-choice'},el('button',{type:'button',class:'cards-primary',onclick:leave(false),text:'Sign out, keep the copy'}),el('small',{text:'For your own device. Images and sounds stay too.'})),
   el('div',{class:'cards-choice'},el('button',{type:'button',onclick:leave(true),text:'Sign out and remove everything here'}),el('small',{text:'For a shared or borrowed device. Images and sounds are only on devices, so you would import the Anki file again to have them here.'})),message);}
 /* Removal happens on the next load, before anything opens the databases, so nothing holds them. */
 function remove(){localStorage.setItem(CARDS_WIPE,'1');location.reload();}
 async function removeNow(){$('cards-status').textContent='Removing the cards from this device…';
  for(const name of [CARDS_DB,'personal-os-anki-media','personal-os-anki-shared','personal-os-anki-drafts','personal-os-speech','personal-os-dictation'])await new Promise((ok,no)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=ok;r.onerror=()=>no(r.error);r.onblocked=()=>{$('cards-status').textContent='Close this page\'s other tabs to finish removing the cards.';};});
  localStorage.clear();}

 async function start(){try{
  if(localStorage.getItem(CARDS_WIPE))await removeNow();
  if(!CARDS_CONNECTION){$('cards-status').textContent='Not connected';$('cards-main').replaceChildren(el('div',{class:'cards-signin'},el('h1',{text:'This copy is not connected'}),el('p',{text:'It was built without a server address (docs/CARDS.md, "Hosting").'})));return;}
  stage2Repository=await Stage2BStore.open(cardsHooks,CARDS_DB);
  const t=new CardsTransport(repo());await t.restore();if(!GraphCodec.equal(t.config,CARDS_CONNECTION))await t.configure(CARDS_CONNECTION.url,CARDS_CONNECTION.key);
  stage2Sync=new CardsSync(repo(),t);
  if(repo().active)await repo().upgradeGraph();
  if(!t.session)return await signInScreen();
  if(!(await linked())?.remoteWorkspaceId){$('cards-status').textContent='Signing in…';try{return await enter();}catch(e){return await signInScreen(cardsWhy(e));}}
  stage2Workspaces=cardsPlace;repo().subscribe(status);stage2Sync.subscribe(status);stage2InstallAudioGestures();
  addEventListener('beforeunload',e=>{if(repo().pending){e.preventDefault();e.returnValue='';}});
  PersonalOSAnki.open('decks');$('cards-settings').hidden=false;$('cards-settings').onclick=settings;
  if(!t.session.user.user_metadata?.cards_own_password)$('cards-main').before(el('div',{id:'cards-own'},el('span',{text:'Someone else chose your password. Make it yours.'}),el('button',{type:'button',text:'Change password',onclick:password})));
  stage2Sync.start();status();navigator.storage?.persist?.().catch(()=>{});
 }catch(e){console.error(e);$('cards-status').textContent='Could not open';$('cards-main').replaceChildren(el('div',{class:'cards-signin'},el('h1',{text:'The cards could not open'}),el('p',{text:e.message}),el('button',{type:'button',text:'Try again',onclick:()=>location.reload()})));}}
 start();
 return Object.freeze({status,settings});
})();
