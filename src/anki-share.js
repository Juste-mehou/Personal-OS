/* Decks shared between friends, live (v0.9.165, docs/DECK_SHARING.md, migration 055).

   Premises:
   1. A card is two things: what it says, which can be shared, and how well one person knows it, which cannot: a
      schedule measures one memory. What it says is read from its owner; the schedule stays with whoever answers.
   2. One source of truth. A friend's app keeps a copy to work offline, and the owner's cards replace it whenever
      they differ; nothing of a shared deck is ever written into the friend's own records but their answers
      (`card:sh.<share>.<note>.<ord>`).
   3. The server decides what is seen. This file only shows it, and sends progress and the card on screen for the
      decks where this person said yes.
   4. The live signal says that something changed; the truth is asked for. So a lost signal costs seconds, never
      correctness, and without the live channel the same questions are asked every few seconds.
   5. Shared cards take their place in the Anki model (merge), so study, voice, search and image cards work on them
      unchanged. Their ids start with "sh.", which nothing else here does. */
const PersonalOSAnkiShare=(()=>{
 const P='sh.',IMG='shared:',sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const lab=()=>{try{return JSON.parse(localStorage.getItem('pos:anki-share:lab')||'null')||{};}catch{return {};}};
 let A=null,h=null,shares=[],content=new Map(),rev=0,who=null,trouble='',loaded=false,seen=false;
 const is=id=>String(id||'').startsWith(P),shareOf=id=>is(id)?String(id).slice(3).split('.')[0]:null;
 const theirs=id=>{const s=shareOf(id);return s?String(id).slice(P.length+s.length+1):String(id);};
 const byId=id=>shares.find(s=>s.id===id),incoming=()=>shares.filter(s=>s.role==='friend'&&s.state==='active'),outgoing=()=>shares.filter(s=>s.role==='owner'&&s.state==='active'&&s.workspaceId===here);
 const editable=id=>!!byId(shareOf(id))?.canEdit,studyable=id=>!!byId(shareOf(id))?.canStudy;
 let here=null;

 /* ---- The server ---- */
 const transport=()=>{const t=typeof stage2Sync!=='undefined'?stage2Sync?.transport:null;return t?.config?.url&&t.session?.user?.id?t:null;};
 async function call(action,more={}){const t=transport();if(!t)throw Error('Sign in to cloud sync first.');
  if(t.session.expires_at<Date.now()/1000+45)await t.refresh();
  const send=()=>t.request('/rest/v1/rpc/pos_deck_share_v1',{p_request:{protocolVersion:1,action,...more}},t.session.access_token);
  try{return await send();}catch(e){if(e.status===404)throw Object.assign(Error('Sharing is not set up on the server yet: migration 055 has to be run in Supabase.'),{setup:true});if(e.status!==401)throw e;await t.refresh();return send();}}

 /* ---- What friends share, kept on this device ---- */
 const DB={db:null,open(){return this.db??=new Promise((ok,no)=>{const r=indexedDB.open('personal-os-anki-shared',1);r.onupgradeneeded=()=>r.result.createObjectStore('kept',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>{this.db=null;no(r.error);};});},
  async run(mode,fn){const db=await this.open();return new Promise((ok,no)=>{const tx=db.transaction('kept',mode),q=fn(tx.objectStore('kept'));tx.oncomplete=()=>ok(q?.result);tx.onerror=()=>no(tx.error);});},
  put(v){return this.run('readwrite',s=>s.put(v));},get(k){return this.run('readonly',s=>s.get(k));},del(k){return this.run('readwrite',s=>s.delete(k));}};
 async function restore(id){who=id;shares=[];content=new Map();loaded=false;seen=false;
  try{const kept=await DB.get('shares:'+id);if(who!==id)return;shares=kept?.shares||[];for(const s of incoming()){const c=await DB.get('deck:'+id+':'+s.id);if(c)content.set(s.id,c);}}catch(e){console.warn('Shared decks could not be read here',e);}
  if(who===id){loaded=true;changed();}}
 /* What happened to a shared deck, said above the decks until it is read. */
 const news=[],left=new Set(),tell=text=>{if(!news.includes(text))news.push(text);};
 let open=null;/* the Share dialog on screen, drawn again when a friend answers (never over a choice being made) */
 function changed(){rev++;open?.();A?.changed();}

 /* ---- Keeping up: the list, then only what differs ---- */
 let job=null,again=false;
 function refresh(){if(job){again=true;return job;}return job=(async()=>{try{do{again=false;await pass();}while(again);trouble='';}catch(e){trouble=e.setup?'setup':e.message||String(e);if(!e.setup&&e.status===401)trouble='signed-out';}finally{job=null;}})();}
 async function pass(){const t=transport();if(!t)return;
  const id=t.session.user.id;if(who!==id||!loaded)await restore(id);
  here=(await stage2Repository.context()).state?.remoteWorkspaceId||null;
  const got=(await call('list'))?.shares;if(!Array.isArray(got))throw Error('The server gave no answer about shared decks.');if(who!==id)return;const before=JSON.stringify(shares);
  const gone=[...content.keys()].filter(k=>!got.some(s=>s.id===k&&s.state==='active')),was=shares;for(const k of gone){const s=was.find(x=>x.id===k);if(s&&!left.has(k)&&!got.some(x=>x.id===k))tell(s.other.name+' stopped sharing “'+leaf(s.deck)+'”. Your progress is kept, in case it is shared again.');}shares=got;seen=true;
  for(const k of gone){content.delete(k);await DB.del('deck:'+id+':'+k).catch(()=>{});}
  if(before!==JSON.stringify(got)||gone.length){await DB.put({key:'shares:'+id,shares:got.map(s=>({...s,theirs:{...s.theirs,now:null}}))}).catch(()=>{});changed();}
  for(const s of incoming())if(content.get(s.id)?.version!==s.version)await take(s,id);
  for(const s of got)if(s.role==='friend'&&s.state==='copy')await keepCopy(s).catch(e=>console.warn('The copy of a shared deck waits',e));
  measure();}
 async function take(s,id){const had=content.get(s.id),index=await call('index',{id:s.id}),notes={...had?.notes},want=new Map();
  for(const [n,r] of index.cards)want.set(n,r);for(const n of Object.keys(notes))if(!want.has(n))delete notes[n];
  const need=[...want].filter(([n,r])=>notes[n]?.rev!==r).map(([n])=>n);
  for(let i=0;i<need.length;i+=250)for(const [n,v] of Object.entries((await call('notes',{id:s.id,ids:need.slice(i,i+250)})).notes))notes[n]=v;
  if(who!==id)return;const c={key:'deck:'+id+':'+s.id,version:index.version,decks:index.decks,cards:index.cards,notes};
  content.set(s.id,c);await DB.put(c).catch(e=>console.warn('A shared deck could not be kept for offline use',e));if(index.cards.length)A.ensureBase();changed();pictures(s,c);}

 /* ---- In the Anki model ---- */
 const TAG=/(<img\b[^>]*?\ssrc\s*=\s*)("[^"]*"|'[^']*'|[^\s>"']+)/gi;
 const mapImages=(html,fn)=>String(html||'').replace(TAG,(all,head,q)=>{const quoted=/^["']/.test(q),raw=quoted?q.slice(1,-1):q,t=document.createElement('textarea');t.innerHTML=raw;const name=t.value;if(!name||/^(https?:|data:|blob:)/i.test(name))return all;
  return head+'"'+fn(name).replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"';});
 /* Someone else's HTML: what a card may contain is cleaned where it is drawn (safeNode); here it also loses the means
    to cover the page around it. */
 const tame=t=>String(t||'').replace(/position\s*:\s*(fixed|absolute|sticky)/gi,'');
 const inward=(s,n)=>({...n,text:mapImages(tame(n.text),x=>IMG+s+':'+x),extra:mapImages(tame(n.extra),x=>IMG+s+':'+x),...(n.image?{image:/^(https?:|data:)/i.test(n.image)?n.image:IMG+s+':'+n.image}:{})});
 const outward=(s,n)=>{const off=x=>x.startsWith(IMG+s+':')?x.slice(IMG.length+s.length+1):x;return {...n,text:mapImages(n.text,off),extra:mapImages(n.extra,off),...(n.image?{image:off(n.image)}:{})};};
 const leaf=name=>String(name||'').split('::').pop();
 const drawn=new Map();
 function merge(m){
  const orphans=m.cards.some(c=>is(c.id));if(!orphans&&!incoming().length)return m;
  const mine=new Map(m.cards.filter(c=>is(c.id)).map(c=>[c.id,c]));m.cards=m.cards.filter(c=>!is(c.id));for(const id of mine.keys())m.cardsById.delete(id);for(const n of [...m.cardsByNote.keys()])if(is(n))m.cardsByNote.delete(n);
  const copied=new Set();for(const n of m.notes.values())if(n.origin?.share)copied.add(n.origin.share+'.'+n.origin.note);
  const names=new Set(m.decks.map(d=>d.name));
  for(const s of incoming()){const c=content.get(s.id);if(!c)continue;const top=c.decks.find(d=>d.id===s.deckId);if(!top)continue;
   let label=leaf(top.name)+' · '+s.other.name.replace(/:{2,}/g,':');for(let i=2;names.has(label);i++)label=leaf(top.name)+' · '+s.other.name+' ('+i+')';names.add(label);
   const pre=P+s.id+'.',preset=m.presets.has(P+s.id)?P+s.id:'1';
   for(const d of c.decks){const deck={id:pre+d.id,name:label+d.name.slice(top.name.length),presetId:preset,description:'',shared:s.id,root:d.id===s.deckId};m.decks.push(deck);m.deckById.set(deck.id,deck);}
   let at=0;for(const [n,r,ord,deck] of c.cards){at++;const note=c.notes[n];if(!note||copied.has(s.id+'.'+n))continue;const nid=pre+n;
    if(!m.notes.has(nid)){const k=nid+'@'+r;let v=drawn.get(k);if(!v){v=inward(s.id,note.note);drawn.set(k,v);}m.notes.set(nid,{...v,id:nid,deckId:pre+deck});}
    const id=nid+'.'+ord,own=mine.get(id),card={...(own||{type:0,queue:0,due:at,ivl:0,factor:0,reps:0,lapses:0,left:0,created:0,modified:0,history:[]}),id,noteId:nid,ord,deckId:pre+deck};
    if(!s.canStudy)card.queue=-1;m.cards.push(card);m.cardsById.set(id,card);if(!m.cardsByNote.has(nid))m.cardsByNote.set(nid,[]);m.cardsByNote.get(nid).push(card);}}
  return m;}

 /* ---- Images of shared cards ---- */
 const absent=new Map(),asking=new Map(),BUCKET='pos-anki-media';
 const parts=name=>{const r=name.slice(IMG.length),i=r.indexOf(':');return [r.slice(0,i),r.slice(i+1)];};
 function image(name){if(Date.now()-(absent.get(name)||0)<15e3||navigator.onLine===false)return Promise.resolve(false);
  if(!asking.has(name))asking.set(name,(async()=>{try{const [sid,file]=parts(name),s=byId(sid);if(!s)return false;
    const r=await window.PersonalOSSpeech.server.call('object/authenticated/'+BUCKET+'/'+s.folder+'/'+await A.Images.Share.key(file)+'.img');
    if(!r.ok){absent.set(name,Date.now());return false;}const bytes=new Uint8Array(await r.arrayBuffer()),type=A.Images.kindOf(bytes);if(!type)return false;
    await A.Media.put([{name,bytes,type}]);dispatchEvent(new CustomEvent('pos-anki-image',{detail:{name}}));return true;}catch{absent.set(name,Date.now());return false;}finally{asking.delete(name);}})());
  return asking.get(name);}
 const imagesOf=n=>[...(n.kind==='occlusion'&&n.image?[n.image]:[]),...A.Images.names(n.text),...A.Images.names(n.extra)];
 /* Taken ahead, so the deck also works offline. */
 async function pictures(s,c){try{const have=new Set(await A.Media.names()),want=[...new Set(Object.values(c.notes).flatMap(v=>imagesOf(inward(s.id,v.note))))].filter(n=>n.startsWith(IMG)&&!have.has(n));
   let i=0;await Promise.all([1,2,3].map(async()=>{while(i<want.length&&byId(s.id))await image(want[i++]);}));}catch{}}

 /* ---- Changing a friend's deck, where they allow it ---- */
 async function saveNote(note,noteId,fresh=new Map()){const sid=shareOf(noteId||note.deckId),s=byId(sid);if(!s?.canEdit)throw Error('Only '+(s?.other.name||'its owner')+' can change this deck.');
  const out=outward(sid,note),used=new Set(imagesOf(out));
  for(const [name,f] of fresh)if(used.has(name)){const {path}=await call('image',{id:sid,key:await A.Images.Share.key(name)});
   const r=await window.PersonalOSSpeech.server.call('object/'+BUCKET+'/'+path,{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:new Blob([f.bytes],{type:'application/octet-stream'})});
   if(!r.ok)throw Error('The picture could not be sent to '+s.other.name+'’s deck.');await A.Media.put([{name:IMG+sid+':'+name,bytes:f.bytes,type:f.type}]);}
  const have=noteId?content.get(sid)?.notes[theirs(noteId)]:null;
  try{const r=await call('save',{id:sid,noteId:noteId?theirs(noteId):null,revision:have?.rev,deckId:theirs(note.deckId),note:{kind:out.kind,text:out.text,extra:out.extra,tags:out.tags||[],image:out.image,masks:out.masks,occlude:out.occlude}});await refresh();return P+sid+'.'+r.noteId;}
  catch(e){refresh();throw e;}}
 async function deleteNote(noteId){const sid=shareOf(noteId);try{await call('remove',{id:sid,noteId:theirs(noteId),revision:content.get(sid)?.notes[theirs(noteId)]?.rev});}finally{await refresh();}}

 /* ---- Into one's own decks ---- */
 async function ownImages(note,nameFor,strict){const names=[...new Set(imagesOf(note))].filter(n=>n.startsWith(IMG)),to=new Map(),put=[];
  for(const n of names){let f=await A.Media.get(n);if(!f&&await image(n))f=await A.Media.get(n);if(!f){if(strict)throw Error('A picture of this card is not here yet. Try again when you are online.');continue;}
   const name=await nameFor(n,f);to.set(n,name);put.push({name,bytes:f.bytes,type:f.type});}
  if(put.length)await A.Media.put(put);const turn=x=>to.get(x)||x;return {...note,text:mapImages(note.text,turn),extra:mapImages(note.extra,turn),...(note.image?{image:turn(note.image)}:{})};}
 const EXT={'image/webp':'webp','image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/svg+xml':'svg'};
 /* A card carried over: its words, its pictures and what this person already knows of it. The shared one steps aside
    while the copy exists (merge), so nothing is asked twice; deleting the copy brings it back. */
 async function copyNote(noteId,deckId){const m=A.model(),note=m.notes.get(noteId),cards=m.cardsByNote.get(noteId)||[];if(!note||!m.deckById.has(deckId)||is(deckId))throw Error('Choose one of your own decks.');
  const {id,...n}=await ownImages(note,(x,f)=>A.Images.newName(EXT[f.type]),true),t=Date.now(),patch={['note:'+t]:{...n,deckId,created:t,modified:t,origin:{share:shareOf(noteId),note:theirs(noteId)}}};
  let i=0;for(const c of cards){const {id:_,...rest}=c;patch['card:'+(t+i++)]={...rest,queue:rest.queue===-1?(rest.type===2?2:0):rest.queue,noteId:String(t),deckId,created:t,modified:t};}
  A.write(patch,[],{now:true});rev++;return String(t);}
 /* Anki numbers everything; the same number on each of this person's devices, so two that take the copy make one. */
 async function number(text){const d=new DataView(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));return String(1e12+(d.getUint32(0)*0x100000+(d.getUint32(4)>>>12))%6e11);}
 /* The owner stopped and lets this person keep the cards: they become ordinary cards, with their schedule. */
 async function keepCopy(s){const id=who,snap=await call('take',{id:s.id});if(!snap?.decks)return;A.ensureBase();A.flush();
  const m=A.model(),d=A.raw(),pre=P+s.id+'.',patch={},drop=[],top=snap.decks.find(x=>x.id===s.deckId)||snap.decks[0],names=new Set(m.decks.map(x=>x.name)),deckIds=new Map();
  const first=top&&await number('d|'+s.id+'|'+top.id);
  if(top){let label=leaf(top.name);if(names.has(label)&&m.deckById.get(first)?.name!==label){label=leaf(top.name)+' (from '+s.other.name+')';for(let i=2;names.has(label)&&m.deckById.get(first)?.name!==label;i++)label=leaf(top.name)+' (from '+s.other.name+' '+i+')';}
   for(const x of snap.decks){const k=await number('d|'+s.id+'|'+x.id);deckIds.set(x.id,k);if(!d['deck:'+k])patch['deck:'+k]={name:label+x.name.slice(top.name.length),presetId:d['preset:'+P+s.id]?P+s.id:'1',description:'',created:Date.now()};}}
  const copied=new Set([...m.notes.values()].filter(n=>n.origin?.share===s.id).map(n=>String(n.origin.note))),noteIds=new Map(),home=new Map(snap.cards.map(([n,,k])=>[n,k]));
  for(const [n,note] of Object.entries(snap.notes)){const k=await number('n|'+s.id+'|'+n);if(copied.has(n)&&!d['note:'+k])continue;noteIds.set(n,k);if(d['note:'+k])continue;
   const own=await ownImages(inward(s.id,note),async(x,f)=>'sh-'+s.id+'-'+(await A.Images.Share.key(x)).slice(0,12)+'.'+(EXT[f.type]||'img'),navigator.onLine===false);
   patch['note:'+k]={...own,deckId:deckIds.get(home.get(n)),origin:{share:s.id,note:n}};}
  let due=0;for(const c of m.cards)if(c.type===0&&!is(c.id)&&c.due>due)due=c.due;
  for(const [n,ord,deck] of snap.cards){if(!noteIds.has(n))continue;const k=await number('c|'+s.id+'|'+n+'|'+ord);due++;if(d['card:'+k])continue;const own=d['card:'+pre+n+'.'+ord];
   patch['card:'+k]={...(own||{type:0,queue:0,due,ivl:0,factor:0,reps:0,lapses:0,left:0,modified:Date.now(),history:[]}),noteId:noteIds.get(n),ord,deckId:deckIds.get(deck),created:own?.created||Number(k)};}
  for(const k of Object.keys(d))if(k.startsWith('card:'+pre))drop.push(k);
  if(who!==id)return;const size=Object.keys(patch).length+drop.length;if(size>900&&stage2Sync.expectBulk)await stage2Sync.expectBulk(size+8,'A shared deck kept');
  if(size)A.write(patch,drop,{now:true});
  /* The server forgets its copy only once this one is in the cloud too. */
  await stage2Repository.flush();await stage2Sync.next();if(stage2Sync.status!=='Up to date')return;
  await call('taken',{id:s.id});shares=shares.filter(x=>x.id!==s.id);tell(s.other.name+' stopped sharing “'+leaf(top?.name||s.deck)+'” and let you keep it. It is your own deck now, with your progress.');changed();}

 /* ---- What this person lets a friend see ---- */
 /* The cards of one share, on either side of it. */
 function cardsIn(s){const m=A.model();if(s.role==='friend')return m.cards.filter(c=>shareOf(c.id)===s.id);
  const top=m.deckById.get(s.deckId);if(!top||s.workspaceId!==here)return [];const held=new Set(s.hidden||[]),ids=new Set(m.decks.filter(d=>!d.shared&&PersonalOSKernel.ankiIsChild(top.name,d.name)).map(d=>d.id));
  return m.cards.filter(c=>ids.has(c.deckId)&&!held.has(c.noteId));}
 function count(s){const cards=cardsIn(s),m=A.model(),t=A.timing(),root=s.role==='friend'?P+s.id+'.'+s.deckId:s.deckId;if(!m.deckById.has(root))return null;
  const q=PersonalOSKernel.ankiBuildQueue({cards,decks:m.decks,presets:m.presets,rootId:root,timing:t,learnAhead:m.meta?.learnAhead||1200,random:()=>0.5}).counts,day=t.todayStartSecs*1000,month=Date.now()-30*864e5;let today=0,known=0,asked=0,right=0;
  for(const c of cards){if(c.type===2&&c.ivl>=21)known++;for(let i=(c.history||[]).length-1;i>=0;i--){const e=c.history[i];if(e[0]<month)break;if(e[6]===4)continue;if(e[0]>=day)today++;if(e[6]===1){asked++;if(e[1]>1)right++;}}}
  return {due:q.learning+q.review,fresh:q.newCards,today,known,total:cards.length,right,asked};}
 const told=new Map();let measuring=null;
 function measure(){clearTimeout(measuring);measuring=setTimeout(async()=>{if(!transport()||!seen)return;for(const s of [...incoming(),...outgoing()]){if(!s.mine.progress){told.delete(s.id);continue;}
   try{const v=count(s);if(!v)continue;const key=JSON.stringify(v);if(told.get(s.id)===key)continue;told.set(s.id,key);if((await call('stats',{id:s.id,stats:{...v,at:Date.now()}})).ok===false)told.delete(s.id);}catch{told.delete(s.id);}}},lab().measure??1500);}
 /* The card on screen, to those allowed to watch. Only the latest matters: one request at a time for each share. */
 const showing=new Map(),wanted=new Map(),sending=new Set();let last=null;
 const watchedBy=card=>card&&seen?[...incoming(),...outgoing()].filter(s=>s.mine.live&&(is(card.id)?shareOf(card.id)===s.id:s.role==='owner'&&cardsIn(s).some(c=>c.id===card.id))):[];
 function onScreen(session,visible){const card=visible?session?.current:null,to=watchedBy(card);
  for(const s of to)say(s.id,{noteId:theirs(card.noteId),ord:card.ord,side:session.side,done:session.done,last});
  for(const id of showing.keys())if(!to.some(s=>s.id===id))say(id,null);return to;}
 function say(id,now){const key=JSON.stringify(now);if((showing.has(id)?showing.get(id):'null')===key)return;if(now)showing.set(id,key);else showing.delete(id);wanted.set(id,now);if(!sending.has(id))deliver(id);}
 async function deliver(id){sending.add(id);try{while(wanted.has(id)){const now=wanted.get(id);wanted.delete(id);try{await call('now',{id,now});}catch{showing.delete(id);}}}finally{sending.delete(id);}}
 const rated=n=>{last=n;};

 /* ---- The live channel (Supabase Realtime, its plain JSON protocol) ---- */
 const Live={ws:null,joined:false,ref:0,tries:0,beat:null,retry:null,user:null,heard:0,
  open(){const t=transport();if(this.ws||!t||!concerned()||navigator.onLine===false||trouble==='setup'||lab().noLive)return;const id=t.session.user.id,topic='realtime:anki:'+id;let ws;
   try{ws=new WebSocket(t.config.url.replace(/^http/,'ws')+'/realtime/v1/websocket?apikey='+encodeURIComponent(t.config.key)+'&vsn=1.0.0');}catch{return;}
   this.ws=ws;this.user=id;this.heard=Date.now();const send=(topic,event,payload)=>{if(ws.readyState===1)ws.send(JSON.stringify({topic,event,payload,ref:String(++this.ref),join_ref:'1'}));};let token=t.session.access_token;
   ws.onopen=()=>{send(topic,'phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[],private:true},access_token:token});
    this.beat=setInterval(async()=>{if(Date.now()-this.heard>70e3){ws.close();return;}send('phoenix','heartbeat',{});const now=transport();if(!now||now.session.user.id!==id){ws.close();return;}
     try{if(now.session.expires_at<Date.now()/1000+90)await now.refresh();}catch{}if(transport()?.session.access_token!==token&&transport()){token=transport().session.access_token;send(topic,'access_token',{access_token:token});}},25e3);};
   ws.onmessage=e=>{this.heard=Date.now();let m;try{m=JSON.parse(e.data);}catch{return;}if(m.topic!==topic)return;
    if(m.event==='phx_reply'&&!this.joined){if(m.payload?.status==='ok'){this.joined=true;this.tries=0;refresh();}else{this.tries=Math.max(this.tries,5);ws.close();}}
    else if(m.event==='phx_error'||m.event==='phx_close')ws.close();
    else if(m.event==='broadcast')hear(m.payload?.payload||{});};
   ws.onclose=ws.onerror=()=>{if(this.ws!==ws)return;this.ws=null;this.joined=false;clearInterval(this.beat);try{ws.close();}catch{}clearTimeout(this.retry);this.retry=setTimeout(()=>{this.retry=null;this.open();},Math.min(300e3,1500*2**this.tries++));};},
  close(){const ws=this.ws;this.ws=null;this.joined=false;clearInterval(this.beat);clearTimeout(this.retry);this.retry=null;try{ws?.close();}catch{}}};
 function hear(x){if(x.t==='sync'){stage2Sync.next().catch(()=>{});return;}
  const s=byId(x.id);if(x.t==='now'&&s){s.theirs.now=x.now;A.noticed(s.id);return;}if(x.t==='stats'&&s){s.theirs.stats=x.stats;A.noticed(s.id);return;}
  refresh();}
 /* Asked again now and then in any case; every few seconds when the channel is not there and a deck is shared. */
 /* Someone who shares nothing and is elsewhere in the app needs no channel, and is asked about rarely. */
 const concerned=()=>shares.length>0||A.visible();
 let asked=0;function tick(){if(document.hidden||!transport())return;if(who&&transport().session.user.id!==who){Live.close();showing.clear();told.clear();}
  if(!Live.ws&&!Live.retry)Live.open();const active=shares.some(s=>s.state!=='declined'),every=trouble==='setup'?600e3:Live.joined?60e3:active?(lab().ask??4000):concerned()?30e3:600e3;if(Date.now()-asked<every)return;asked=Date.now();refresh();}

 /* ---- On the screen ---- */
 const person=s=>s.other.name,plural=(n,w)=>n.toLocaleString()+' '+w+(n===1?'':'s');
 const failed=(where,e)=>{where.textContent=e.message||String(e);};
 function toggle(label,hint,checked,onChange){const box=h('input',{type:'checkbox',checked,'aria-label':label});box.onchange=()=>onChange(box.checked,box);return h('label',{class:'ak-share-switch'},box,h('span',{},h('strong',{text:label}),hint?h('small',{text:hint}):null));}
 /* Someone offers a deck: nothing of it is here until this person says yes. */
 function invitations(){return [...news.map(text=>h('div',{class:'ak-card ak-result',role:'status'},h('p',{text}),h('button',{type:'button',onclick:()=>{news.splice(news.indexOf(text),1);A.changed();},text:'Dismiss'}))),...shares.filter(s=>s.role==='friend'&&s.state==='offered').map(s=>{const me={progress:false,live:false},message=h('p',{class:'ak-error',role:'alert'});
   const act=a=>async e=>{const b=e.currentTarget;b.disabled=true;try{await call(a,{id:s.id,...me});await refresh();}catch(x){failed(message,x);b.disabled=false;}};
   return h('div',{class:'ak-card ak-invite',role:'group','aria-label':person(s)+' shares a deck with you'},h('h4',{text:person(s)+' shares “'+leaf(s.deck)+'” with you'}),
    h('p',{class:'ak-muted',text:(s.other.email?s.other.email+'. ':'')+(s.canStudy?'You study it on your own schedule; your answers never touch theirs.':'To look at, not to study.')+(s.canEdit?' You may also add, change and delete its cards.':'')}),
    s.canStudy?toggle('Show '+person(s)+' my progress','Cards due, answered today, how many you know',false,v=>{me.progress=v;}):null,s.canStudy?toggle('Let '+person(s)+' watch me review','The card on your screen and how you rate it, while you review this deck',false,v=>{me.live=v;}):null,message,
    h('div',{class:'ak-tools'},h('button',{type:'button',class:'ak-primary',onclick:act('accept'),text:'Accept'}),h('button',{type:'button',onclick:act('decline'),text:'Decline'})));})];}
 function statsText(v){if(!v)return '';const out=[v.today?plural(v.today,'answer')+' today':'nothing yet today',v.due+v.fresh?(v.due+v.fresh).toLocaleString()+' still due':'nothing due'];if(v.total)out.push(Math.round(100*v.known/v.total)+'% known well');if(v.asked>=10)out.push(Math.round(100*v.right/v.asked)+'% right');
  if(v.at&&Date.now()-v.at>36e5)out.push('as of '+new Date(v.at).toLocaleString([],{weekday:'short',hour:'2-digit',minute:'2-digit'}));return out.join(' · ');}
 const reviewing=s=>s.state==='active'&&s.theirs.live&&s.theirs.now&&Date.now()-s.theirs.now.at<600e3;
 function line(s){const now=reviewing(s),text=s.state==='offered'?'waiting for an answer':s.state==='declined'?'declined':s.theirs.progress?statsText(s.theirs.stats)||'no progress sent yet':s.role==='owner'?'shared':s.canStudy?'':'to look at, not to study';
  if(!text&&!now)return h('div',{class:'ak-share-line ak-share-none','data-share':s.id});
  return h('div',{class:'ak-share-line','data-share':s.id},h('span',{class:'ak-share-who',text:(s.role==='owner'?'→ ':'')+person(s)}),text?h('span',{class:'ak-muted',text}):null,now?h('button',{type:'button',class:'ak-share-live',onclick:()=>A.watch(s.id),text:'● Reviewing now · Watch'}):null);}
 /* Under a deck in the list: the people it is shared with, or whose it is. */
 function lines(deck){const list=deck.shared?(deck.root?shares.filter(s=>s.id===deck.shared):[]):shares.filter(s=>s.role==='owner'&&s.deckId===deck.id&&s.workspaceId===here);return list.map(line);}
 function dialog(title,...body){return A.dialog(title,...body);}

 /* The owner's side: who, and what each may do and see. A switch applies at once. */
 function shareDialog(deck){const list=h('div',{class:'ak-share-people'}),message=h('p',{class:'ak-error',role:'alert'}),email=h('input',{type:'text',inputmode:'email',autocapitalize:'none',spellcheck:'false','data-no-dictation':'',placeholder:'friend@example.com','aria-label':'Email of your friend'}),add={canStudy:true,canEdit:false,progress:false,live:false};
  const rules=(name,v,set)=>[toggle('They can study it','On their own schedule. Off: they can only look.',v.canStudy,x=>set({canStudy:x})),toggle('They can add, change and delete cards','In your deck, for everyone. Deleting a card also deletes your progress on it.',v.canEdit,x=>set({canEdit:x})),
   toggle('Show '+name+' my progress','Cards due, answered today, how many you know',v.progress,x=>set({progress:x})),toggle('Let '+name+' watch me review','The card on your screen and how you rate it, while you review this deck',v.live,x=>set({live:x}))];
  const draw=()=>{const inside=list.contains(document.activeElement);more.hidden=!shares.some(s=>s.role==='owner'&&s.deckId===deck.id&&s.workspaceId===here&&s.state!=='declined');if(!more.hidden&&!email.value)form.hidden=true;else if(more.hidden)form.hidden=false;list.replaceChildren(...shares.filter(s=>s.role==='owner'&&s.deckId===deck.id&&s.workspaceId===here).map(s=>{const note=h('p',{class:'ak-error',role:'alert'});
    const set=async patch=>{try{const r=await call('set',{id:s.id,...patch});shares=shares.map(x=>x.id===r.id?r:x);told.delete(s.id);changed();measure();draw();}catch(e){failed(note,e);}};
    const stop=h('div',{class:'ak-share-stop',hidden:true},h('p',{text:'What happens to '+person(s)+'’s cards?'}),...[[false,'The deck disappears','Their progress is kept, and returns if you share it again.'],[true,'They keep a copy as it is now','It becomes their own deck and no longer changes with yours.']].map(([keep,l,why])=>h('button',{type:'button',class:'ak-share-choice',onclick:async()=>{try{await call('stop',{id:s.id,keep});await refresh();draw();}catch(e){failed(note,e);}}},h('strong',{text:l}),h('small',{text:why}))));
    const gone=s.state==='declined';
    return h('section',{class:'ak-share-person','aria-label':s.other.email||person(s)},h('div',{class:'ak-share-head'},h('div',{},h('strong',{text:person(s)}),h('small',{class:'ak-muted',text:(s.other.email||'')+(s.state==='offered'?' · waiting for their answer':gone?' · declined':'')})),
      h('button',{type:'button',onclick:async()=>{if(s.state==='active'){stop.hidden=!stop.hidden;return;}try{await call('stop',{id:s.id});await refresh();draw();}catch(e){failed(note,e);}},text:s.state==='active'?'Stop sharing':gone?'Remove':'Take back'})),
     stop,...(gone?[]:[...rules(person(s),{canStudy:s.canStudy,canEdit:s.canEdit,...s.mine},set),choose(s,set)]),note);}));if(inside)list.closest('[role=dialog]')?.focus({preventScroll:true});};
  const choose=(s,set)=>{const held=new Set(s.hidden||[]),m=A.model(),box=h('div',{class:'ak-share-cards',hidden:true}),top=m.deckById.get(deck.id),ids=new Set(m.decks.filter(d=>!d.shared&&PersonalOSKernel.ankiIsChild(top.name,d.name)).map(d=>d.id));
   const notes=[...new Set(m.cards.filter(c=>ids.has(c.deckId)).map(c=>c.noteId))].map(id=>m.notes.get(id)).filter(Boolean),still=()=>notes.filter(n=>held.has(n.id)).length;
   const say=()=>(notes.length-still()).toLocaleString()+' of '+plural(notes.length,'note')+' shared',button=h('button',{type:'button','aria-expanded':'false',onclick:()=>{box.hidden=!box.hidden;button.setAttribute('aria-expanded',String(!box.hidden));if(!box.hidden)fill();},text:'Choose cards'}),label=h('span',{class:'ak-muted',text:say()});
   const rows=h('div',{class:'ak-share-list'}),search=h('input',{type:'search',placeholder:'Search these cards…','aria-label':'Search the cards to share',oninput:()=>fill()}),save=h('button',{type:'button',class:'ak-primary',onclick:()=>set({hidden:[...held]}),text:'Save the choice'});
   const text=n=>PersonalOSKernel.ankiPlainText(n.text||'')||PersonalOSKernel.ankiPlainText(n.extra||'')||'[image]';
   const fill=()=>{const words=search.value.toLowerCase().split(/\s+/).filter(Boolean),found=notes.filter(n=>{const t=(text(n)+' '+(n.tags||[]).join(' ')).toLowerCase();return words.every(w=>t.includes(w));}).sort((a,b)=>held.has(b.id)-held.has(a.id)||(b.modified||0)-(a.modified||0));
    rows.replaceChildren(...found.slice(0,200).map(n=>h('label',{class:'ak-share-card'},h('input',{type:'checkbox',checked:!held.has(n.id),onchange:e=>{if(e.target.checked)held.delete(n.id);else held.add(n.id);label.textContent=say();}}),h('span',{text:text(n).slice(0,140)}))),found.length>200?h('p',{class:'ak-muted',text:'First 200 of '+found.length+'. Search to find the others.'}):'');};
   box.append(h('p',{class:'ak-muted',text:'Untick what '+person(s)+' should not get. A note goes with all its cards, because they share the same text. Cards you add later are shared.'}),search,rows,h('div',{class:'ak-tools'},save));
   return h('div',{class:'ak-share-choose'},h('div',{class:'ak-share-head'},label,button),box);};
  const offer=h('button',{type:'button',class:'ak-primary',text:'Share',onclick:async()=>{message.textContent='';if(!email.value.trim()){message.textContent='Write your friend’s email.';email.focus();return;}offer.disabled=true;offer.textContent='One moment…';
   try{if(!transport())throw Error('Sign in to cloud sync first: a shared deck travels through it.');A.flush();await stage2Sync.next().catch(()=>{});here=(await stage2Repository.context()).state?.remoteWorkspaceId||null;if(!here)throw Error('Turn on cloud sync first: a shared deck travels through it.');
    await call('offer',{workspaceId:here,deckId:deck.id,email:email.value,...add});email.value='';await refresh();draw();}catch(e){failed(message,e);}finally{offer.disabled=false;offer.textContent='Share';}}});
  const form=h('section',{class:'ak-share-person','aria-label':'Share with someone'},h('label',{},'Share with (the email of their account)',email),...rules('them',add,x=>Object.assign(add,x)),message,h('div',{class:'ak-tools'},offer)),more=h('button',{type:'button',hidden:true,onclick:()=>{form.hidden=false;more.hidden=true;email.focus();},text:'+ Share with someone else'});
  draw();open=()=>{if(!list.isConnected){open=null;return;}if(!list.querySelector('.ak-share-cards:not([hidden]),.ak-share-stop:not([hidden])')){draw();}};
  return dialog('Share · '+deck.name,h('p',{class:'ak-muted',text:'The deck and its subdecks. Your friend sees each change within seconds, and can copy cards into their own decks. They never see your due dates or history.'}),list,form,h('div',{},more),status());}
 /* The friend's side of a share. */
 function friendDialog(sid){const s=byId(sid);if(!s)return;const message=h('p',{class:'ak-error',role:'alert'});
  const set=async(patch,box)=>{try{const r=await call('set',{id:s.id,...patch});shares=shares.map(x=>x.id===r.id?r:x);told.delete(s.id);changed();measure();}catch(e){box.checked=!box.checked;failed(message,e);}};
  let sure=false;const leave=h('button',{type:'button',class:'ak-danger',text:'Leave this deck',onclick:async()=>{if(!sure){sure=true;leave.textContent='Leave: it disappears here. Sure?';return;}try{left.add(s.id);await call('leave',{id:s.id});A.closeDialog();await refresh();}catch(e){failed(message,e);}}});
  return dialog(leaf(s.deck)+' · '+person(s),h('p',{class:'ak-muted',text:'This deck belongs to '+person(s)+(s.other.email?' ('+s.other.email+')':'')+'. '+(s.canStudy?'You study it on your own schedule. ':'You can look at it. ')+(s.canEdit?'You may change its cards, for both of you.':'Only they change its cards.')}),
   toggle('Show '+person(s)+' my progress','Cards due, answered today, how many you know',s.mine.progress,(v,b)=>set({progress:v},b)),toggle('Let '+person(s)+' watch me review','The card on your screen and how you rate it, while you review this deck',s.mine.live,(v,b)=>set({live:v},b)),message,h('div',{class:'ak-tools'},leave),status());}
 const status=()=>h('p',{class:'ak-muted ak-share-status',text:trouble==='setup'?'Sharing is not set up on the server yet: migration 055 has to be run in Supabase.':trouble?'The server could not be asked just now. It is tried again by itself.':Live.joined?'Live: changes arrive at once.':'Changes arrive within a few seconds.'});
 /* Watching: the card on the friend's screen, turned when they turn it. */
 function watch(sid,body){const s=byId(sid),back=h('button',{type:'button',onclick:()=>A.decks(),text:'Decks'});if(!s||s.state!=='active'){body.append(h('p',{class:'ak-muted',text:'This deck is not shared any more.'}),back);return;}
  const now=reviewing(s)?s.theirs.now:null,names=['Again','Hard','Good','Easy'];
  body.append(h('div',{class:'ak-review-bar'},h('span',{class:'ak-deckname',text:person(s)+' · '+leaf(s.deck)}),h('span',{class:'ak-review-tools'},back)));
  const area=h('div',{class:'ak-review ak-watch','aria-live':'polite'});body.append(area);
  if(!s.theirs.live)area.append(h('div',{class:'ak-done'},h('p',{class:'ak-muted',text:person(s)+' does not show their reviews.'})));
  else if(!now)area.append(h('div',{class:'ak-done'},h('h3',{text:person(s)+' is not reviewing right now'}),h('p',{class:'ak-muted',text:'Stay here: the card appears when they start.'})));
  else if(now.held)area.append(h('div',{class:'ak-done'},h('p',{class:'ak-muted',text:person(s)+' is on a card that is not shared.'})));
  else{const m=A.model(),noteId=s.role==='friend'?P+s.id+'.'+now.noteId:now.noteId;area.append(m.notes.has(noteId)?A.cardFace(m,{noteId,ord:now.ord},now.side):h('div',{class:'ak-done'},h('p',{class:'ak-muted',text:'This card is not on this device yet.'})),
    h('p',{class:'ak-cardinfo ak-muted',text:[now.side==='back'?'Answer shown':'Thinking…',plural(now.done,'card')+' done',now.last?'last one: '+names[now.last-1]:''].filter(Boolean).join(' · ')}));}}

 /* ---- Start ---- */
 function start(api){A=api;h=api.h;const t=transport();if(t)restore(t.session.user.id).then(()=>refresh());
  setInterval(tick,lab().tick??1000);addEventListener('online',()=>{asked=0;Live.close();tick();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){for(const id of [...showing.keys()])say(id,null);}else{asked=0;if(Date.now()-Live.heard>40e3)Live.close();tick();A.changed();}});}
 /* This person changed their own cards: those who share them should not wait for the next pass. */
 function wrote(keys){measure();if(keys.some(k=>/^(note|deck):/.test(k))&&outgoing().length)setTimeout(()=>stage2Sync.next().catch(()=>{}),250);}
 return {IMG,is,shareOf,editable,studyable,merge,start,refresh,wrote,image,saveNote,deleteNote,copyNote,invitations,lines,line,shareDialog,friendDialog,watch,onScreen,rated,byId,sharedImages:()=>[...new Set(outgoing().flatMap(s=>cardsIn(s).map(c=>c.noteId)))],
  people:deckId=>shares.filter(s=>s.role==='owner'&&s.state!=='declined'&&s.deckId===deckId&&s.workspaceId===here),end:id=>call('stop',{id}),preset:sid=>P+sid,get rev(){return rev;},get shares(){return shares;},get live(){return Live.joined;},get trouble(){return trouble;}};
})();
window.PersonalOSAnkiShare=PersonalOSAnkiShare;
