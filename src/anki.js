/* Anki in the OS (docs/ANKI.md, v0.9.95). One tab: decks with their counts, a review screen that
   works like Anki's (reveal, Again / Hard / Good / Easy with the next interval on each, undo back
   to the previous card, edit mid-review, Anki's keys), an editor for cloze and image occlusion
   notes, Browse with search, and the import of a .colpkg or .apkg with every card's schedule and
   history. The scheduler and the conversion live in the kernel (src/kernel/anki.js,
   ankiimport.js); this file is the screen and the storage glue.

   Premises:
   1. The collection is one synced record set, `anki-v1` (account scope): 'meta', 'deck:<id>',
      'preset:<id>', 'note:<id>', 'card:<id>'. Every device holds it and reviews offline; the
      server validates it (migration 046). A commit after each answer is what makes a review a
      saved fact; the whole set is small (about 1.5 MB for 1,650 cards with history).
   2. Media (images, sounds) are bytes, not records: they live in this device's IndexedDB under
      their Anki file names, filled by the import, the editor, or the owner's storage (images only:
      src/anki-images.js). A device without one shows the card's text and says so.
   3. Nothing here reads Spirit or the schedule; Spirit's lookups come later, on top of the same
      records. */
const PersonalOSAnki=(()=>{
 const K=PersonalOSKernel,KEY='anki-v1';
 const repo=()=>stage2Repository,ready=()=>!!(typeof stage2Repository!=='undefined'&&stage2Repository&&typeof stage2Workspaces!=='undefined'&&stage2Workspaces);
 const h=(tag,attrs={},...children)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v==null||v===false)continue;if(k.startsWith('on'))n.addEventListener(k.slice(2).toLowerCase(),v);else if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k==='html')n.innerHTML=v;else if(k==='style')n.style.cssText=v;else if(k==='value')n.value=v;else if(k in n&&typeof v!=='string'&&k!=='list')n[k]=v;else n.setAttribute(k,v===true?'':v);}for(const c of children.flat())if(c!=null&&c!==false)n.append(c.nodeType?c:document.createTextNode(String(c)));return n;};
 const now=()=>Date.now(),when=at=>new Date(at).toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
 /* Decks shared between friends (v0.9.165, src/anki-share.js): a friend's cards take their place in the model below,
    under ids that start with "sh."; only one's own answers to them are ever written here. */
 const Drafts=PersonalOSAnkiDrafts,Sharing=PersonalOSAnkiShare,own=m=>m.decks.filter(d=>!d.shared);

 /* ---- Records ---- */
 let cache={rev:-1,m:null};
 function raw(){return repo().read(KEY)||{};}
 function model(){const info=repo().info(),rev=info.id+':'+info.revision+':'+Sharing.rev;if(cache.rev===rev||(pending.size&&cache.m))return cache.m;const d=raw();
  const m={meta:d.meta||null,decks:[],presets:new Map(),notes:new Map(),cards:[],cardsById:new Map(),cardsByNote:new Map()};
  for(const [k,v] of Object.entries(d)){if(k.startsWith('deck:'))m.decks.push({...v,id:k.slice(5)});else if(k.startsWith('preset:'))m.presets.set(k.slice(7),{...K.ANKI_DEFAULT_PRESET,...v,id:k.slice(7)});else if(k.startsWith('note:'))m.notes.set(k.slice(5),{...v,id:k.slice(5)});else if(k.startsWith('card:')){const c={...v,id:k.slice(5)};m.cards.push(c);m.cardsById.set(c.id,c);if(!m.cardsByNote.has(c.noteId))m.cardsByNote.set(c.noteId,[]);m.cardsByNote.get(c.noteId).push(c);}}
  m.decks.sort((a,b)=>a.name.localeCompare(b.name));m.deckById=new Map(m.decks.map(d=>[d.id,d]));
  Sharing.merge(m);cache={rev,m};return m;}
 const strip=o=>{const {id,...rest}=o;return rest;};
 /* Writes are gathered for a moment and committed together: a commit re-encodes the whole workspace
    (about 150 ms with a real collection), so an answer updates the screen at once and the record a
    beat later (later still during a review by voice, v0.9.150: the next question starts first); closing or hiding
    the tab flushes first. The cached model is patched in place so
    every screen sees the change before the commit lands. */
 let writing=0,ownRevision=-1;const pending=new Map();let flushTimer=null;
 function write(patch,deletes=[],{now:immediate=false}={}){for(const [k,v] of Object.entries(patch))pending.set(k,v);for(const k of deletes)pending.set(k,undefined);patchCache(patch,deletes);
  if(immediate){flush();return;}clearTimeout(flushTimer);flushTimer=setTimeout(flush,window.PersonalOSVoiceReview?.active?900:120);}
 function flush(){clearTimeout(flushTimer);flushTimer=null;if(!pending.size)return;const d=raw();for(const [k,v] of pending)if(v===undefined)delete d[k];else d[k]=v;const keys=[...pending.keys()];pending.clear();writing++;try{repo().commit({[KEY]:d});ownRevision=repo().info().revision;}finally{writing--;}Sharing.wrote(keys);}
 function patchCache(patch,deletes){const m=cache.m;if(!m)return;const forget=(k)=>{if(k.startsWith('card:')){const id=k.slice(5),c=m.cardsById.get(id);if(!c)return;m.cardsById.delete(id);m.cards=m.cards.filter(x=>x.id!==id);const list=m.cardsByNote.get(c.noteId);if(list)m.cardsByNote.set(c.noteId,list.filter(x=>x.id!==id));}else if(k.startsWith('note:'))m.notes.delete(k.slice(5));else if(k.startsWith('deck:')){m.decks=m.decks.filter(d=>d.id!==k.slice(5));m.deckById.delete(k.slice(5));}else if(k.startsWith('preset:'))m.presets.delete(k.slice(7));};
  for(const k of deletes)forget(k);
  for(const [k,v] of Object.entries(patch)){if(k==='meta'){m.meta=v;continue;}forget(k);if(k.startsWith('card:')){const c={...v,id:k.slice(5)};m.cards.push(c);m.cardsById.set(c.id,c);if(!m.cardsByNote.has(c.noteId))m.cardsByNote.set(c.noteId,[]);m.cardsByNote.get(c.noteId).push(c);}
   else if(k.startsWith('note:'))m.notes.set(k.slice(5),{...v,id:k.slice(5)});else if(k.startsWith('deck:')){const d={...v,id:k.slice(5)};m.decks.push(d);m.decks.sort((a,b)=>a.name.localeCompare(b.name));m.deckById.set(d.id,d);}else if(k.startsWith('preset:'))m.presets.set(k.slice(7),{...K.ANKI_DEFAULT_PRESET,...v,id:k.slice(7)});}}
 addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')try{flush();}catch{}});addEventListener('pagehide',()=>{try{flush();}catch{}});
 function timing(m){const meta=m.meta||{crt:Math.floor(now()/1000),creationOffset:new Date().getTimezoneOffset(),rollover:4};return K.ankiTiming(meta.crt,meta.creationOffset,now(),meta.rollover);}
 function presetOf(m,deckId){const d=m.deckById.get(deckId);return (d&&m.presets.get(d.presetId))||m.presets.get('1')||{...K.ANKI_DEFAULT_PRESET,id:'1'};}
 function emptyMeta(){return {crt:Math.floor(now()/1000),rollover:4,creationOffset:new Date().getTimezoneOffset(),learnAhead:1200,currentDeck:'1',importedAt:null,source:'os'};}
 function ensureBase(){const d=raw();const patch={};if(!d.meta)patch.meta=emptyMeta();if(!d['preset:1'])patch['preset:1']={...K.ANKI_DEFAULT_PRESET,name:'Default'};if(!d['deck:1'])patch['deck:1']={name:'Default',presetId:'1',description:'',created:now()};if(Object.keys(patch).length)write(patch,[],{now:true});}

 /* ---- Media: bytes by Anki file name, on this device ---- */
 const Media={db:null,urls:new Map(),missing:new Set(),
  open(){if(this.db)return this.db;return this.db=new Promise((resolve,reject)=>{const r=indexedDB.open('personal-os-anki-media',1);r.onupgradeneeded=()=>{r.result.createObjectStore('files',{keyPath:'name'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},
  async put(entries){const db=await this.open();await new Promise((resolve,reject)=>{const tx=db.transaction('files','readwrite');for(const e of entries)tx.objectStore('files').put(e);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});for(const e of entries){this.missing.delete(e.name);const u=this.urls.get(e.name);if(u){URL.revokeObjectURL(u);this.urls.delete(e.name);}}},
  async get(name){const db=await this.open();return new Promise((resolve,reject)=>{const r=db.transaction('files').objectStore('files').get(name);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});},
  async names(){const db=await this.open();return new Promise((resolve,reject)=>{const r=db.transaction('files').objectStore('files').getAllKeys();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},
  async url(name){if(/^(https?:|data:|blob:)/.test(name))return name;if(this.urls.has(name))return this.urls.get(name);if(this.missing.has(name))return null;const f=await this.get(name);if(!f){this.missing.add(name);return null;}const u=URL.createObjectURL(new Blob([f.bytes],{type:f.type||''}));this.urls.set(name,u);return u;},
  async count(){return (await this.names()).length;}};

 /* ---- Rendering note HTML safely ---- */
 const ALLOWED=new Set('P DIV BR SPAN B STRONG I EM U S SUB SUP UL OL LI DL DT DD H1 H2 H3 H4 H5 H6 BLOCKQUOTE CODE PRE TABLE THEAD TBODY TR TH TD HR IMG A FONT SMALL MARK'.split(' '));
 function safeNode(html){const t=document.createElement('template');t.innerHTML=String(html||'');
  (function clean(parent){for(const node of [...parent.childNodes]){if(node.nodeType===3)continue;if(node.nodeType!==1||!ALLOWED.has(node.tagName)){if(node.nodeType===1&&node.childNodes.length&&!['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','INPUT','BUTTON','VIDEO','AUDIO','TEMPLATE'].includes(node.tagName)){const frag=document.createDocumentFragment();frag.append(...node.childNodes);node.replaceWith(frag);clean(parent);return;}node.remove();continue;}
   for(const a of [...node.attributes]){const n=a.name.toLowerCase();if(n.startsWith('on')||(n==='href'&&!/^(https?:|mailto:)/i.test(a.value.trim()))||n==='style'&&/url\(|expression/i.test(a.value))node.removeAttribute(a.name);}
   if(node.tagName==='A'){node.setAttribute('target','_blank');node.setAttribute('rel','noopener');}
   if(node.tagName==='IMG'){const src=node.getAttribute('src')||'';node.removeAttribute('src');node.dataset.media=src;node.setAttribute('alt','');node.loading='lazy';}
   clean(node);}})(t.content);
  // [sound:file] becomes a play button.
  const walker=document.createTreeWalker(t.content,NodeFilter.SHOW_TEXT),texts=[];while(walker.nextNode())if(/\[sound:[^\]]+\]/.test(walker.currentNode.data))texts.push(walker.currentNode);
  for(const tn of texts){const frag=document.createDocumentFragment();let rest=tn.data,m;while((m=/\[sound:([^\]]+)\]/.exec(rest))){frag.append(rest.slice(0,m.index));frag.append(h('button',{type:'button',class:'ak-sound','data-media':m[1],'aria-label':'Play '+m[1],text:'▶'}));rest=rest.slice(m.index+m[0].length);}frag.append(rest);tn.replaceWith(frag);}
  return t.content;}
 /* An image this device lacks is asked of the owner's storage, then said to be missing; it takes its place when it comes (v0.9.161). */
 const Images=PersonalOSAnkiImages;
 async function imageUrl(name){let u=await Media.url(name);if(!u&&name&&await(name.startsWith(Sharing.IMG)?Sharing.image(name):Images.Share.take(name)))u=await Media.url(name);return u;}
 const missingNote=name=>h('span',{class:'ak-missing','data-missing':name,text:'[image not on this device: '+(name.startsWith(Sharing.IMG)?name.split(':').slice(2).join(':'):name)+']'});
 addEventListener('pos-anki-image',async e=>{const name=e.detail.name;for(const n of document.querySelectorAll('.ak-missing[data-missing]'))if(n.dataset.missing===name&&!n.dataset.occlusion){const u=await Media.url(name);if(u)n.replaceWith(h('img',{alt:'',src:u,'data-media':name}));}
  for(const n of document.querySelectorAll('.ak-missing[data-occlusion]'))if(n.dataset.missing===name){const u=await Media.url(name),img=n.parentElement?.querySelector('img');if(u&&img){img.src=u;n.remove();}}});
 async function resolveMedia(root,look=imageUrl){await Promise.all([...root.querySelectorAll('img[data-media]')].map(async img=>{const u=await look(img.dataset.media);if(u)img.src=u;else img.replaceWith(missingNote(img.dataset.media));}));
  for(const b of root.querySelectorAll('button.ak-sound')){b.onclick=async()=>{const u=await Media.url(b.dataset.media);if(!u){b.textContent='sound not on this device';return;}new Audio(u).play().catch(()=>{});};}}
 function renderInto(target,html,look){target.replaceChildren(safeNode(html));resolveMedia(target,look).catch(()=>{});return target;}

 /* ---- Cards on screen ---- */
 // The front or back of a card as a DOM node. Cloze: the note text with deletion `ord` hidden or
 // shown, then the extra on the back. Occlusion: the image with masks over it.
 /* Lines that begin with a tab (v0.9.170) are read from the left, as a list is: each centered by itself, a tab could not be seen. */
 const tabbed=html=>/(?:^|>)\u2003/.test(html)?' ak-tabbed':'';
 function cardFace(m,card,side){const note=m.notes.get(card.noteId);if(!note)return h('p',{class:'ak-muted',text:'This card’s note is missing.'});
  const face=h('div',{class:'ak-face ak-face-'+side});
  if(note.kind==='occlusion'){const stage=h('div',{class:'ak-occlusion'}),img=h('img',{alt:'',draggable:false});stage.append(img);
   imageUrl(note.image||'').then(u=>{if(u)img.src=u;else{const n=missingNote(note.image||'?');n.dataset.occlusion='';stage.prepend(n);}});
   for(const mask of note.masks||[]){if(mask.shape==='pending')continue;const active=mask.n===card.ord,hidden=side==='front'?(note.occlude==='all'||active):false;
    if(!hidden&&!active)continue;const box=h('div',{class:'ak-mask'+(active?' ak-mask-active':'')+(hidden?'':' ak-mask-revealed'),style:`left:${mask.x*100}%;top:${mask.y*100}%;width:${mask.w*100}%;height:${mask.h*100}%;border-radius:${mask.shape==='ellipse'?'50%':'3px'}`});stage.append(box);}
   if((note.masks||[]).every(x=>x.shape==='pending'))stage.append(h('p',{class:'ak-missing',text:'Masks arrive with the media import.'}));
   face.append(stage);if(side==='back'&&note.extra){const ex=h('div',{class:'ak-extra'});face.append(ex);renderInto(ex,note.extra);}return face;}
  const text=K.ankiRenderCloze(note.text||'',card.ord,side);renderInto(face.appendChild(h('div',{class:'ak-text'+tabbed(text)})),text);
  if(side==='back'&&note.extra){face.append(h('hr'));renderInto(face.appendChild(h('div',{class:'ak-extra'+tabbed(note.extra)})),note.extra);}
  return face;}

 /* ---- The review session ---- */
 const Session={active:null,
  start(rootId){const m=model();const t=timing(m),q=K.ankiBuildQueue({cards:m.cards,decks:m.decks,presets:m.presets,rootId,timing:t,learnAhead:m.meta?.learnAhead||1200});
   this.active={rootId,queue:q,timing:t,current:null,side:'front',shownAt:0,undo:[],done:0};this.pick();return this.active;},
  pick(){const s=this.active;if(!s)return null;s.timing=timing(model());const c=K.ankiNextCard(s.queue,s.timing,model().meta?.learnAhead||1200);s.current=c?model().cardsById.get(c.id)||c:null;s.side='front';s.shownAt=now();return s.current;},
  counts(){const s=this.active,t=s.timing,ahead=model().meta?.learnAhead||1200;return {newCards:s.queue.main.filter(c=>c.queue===0).length,learning:s.queue.learning.filter(c=>c.due<=t.nowSecs+ahead).length+s.queue.main.filter(c=>c.queue===3).length,review:s.queue.main.filter(c=>c.queue===2).length};},
  labels(){const s=this.active,m=model();return K.ankiAnswerLabels(s.current,presetOf(m,s.current.deckId),s.timing);},
  answer(button){const s=this.active,m=model(),card=s.current;if(!card)return;
   const r=K.ankiAnswer(card,button,presetOf(m,card.deckId),s.timing,now(),now()-s.shownAt);
   Sharing.rated(button);s.undo.push({before:card,after:r.card});if(s.undo.length>50)s.undo.shift();
   write({['card:'+card.id]:strip(r.card)});
   s.queue.learning=s.queue.learning.filter(c=>c.id!==card.id);s.queue.main=s.queue.main.filter(c=>c.id!==card.id);
   if(r.card.queue===1){s.queue.learning.push(r.card);s.queue.learning.sort((a,b)=>a.due-b.due);}
   s.done++;this.pick();},
  moved(cardId){const s=this.active;if(!s)return;const m=model(),root=m.deckById.get(s.rootId),card=m.cardsById.get(cardId);
   const inside=card&&root&&m.deckById.get(card.deckId)&&K.ankiIsChild(root.name,m.deckById.get(card.deckId).name);
   if(inside){if(s.current?.id===cardId)s.current=card;return;}
   s.queue.learning=s.queue.learning.filter(c=>c.id!==cardId);s.queue.main=s.queue.main.filter(c=>c.id!==cardId);if(s.current?.id===cardId)this.pick();},
  undo(){const s=this.active;const u=s.undo.pop();if(!u)return false;write({['card:'+u.before.id]:strip(u.before)});
   s.queue.learning=s.queue.learning.filter(c=>c.id!==u.before.id);s.queue.main=s.queue.main.filter(c=>c.id!==u.before.id);
   if(u.before.queue===1){s.queue.learning.unshift(u.before);}else s.queue.main.unshift(u.before);
   s.current=u.before;s.side='front';s.shownAt=now();s.done=Math.max(0,s.done-1);return true;},
  refresh(){const s=this.active;if(!s)return;const m=model();const t=timing(m);const q=K.ankiBuildQueue({cards:m.cards,decks:m.decks,presets:m.presets,rootId:s.rootId,timing:t,learnAhead:m.meta?.learnAhead||1200});
   // Keep the current card where it is; take the fresh queue for the rest.
   s.queue=q;s.timing=t;if(s.current){const fresh=m.cardsById.get(s.current.id);if(fresh&&(fresh.queue===s.current.queue)){s.current=fresh;s.queue.main=s.queue.main.filter(c=>c.id!==fresh.id);s.queue.learning=s.queue.learning.filter(c=>c.id!==fresh.id);}else this.pick();}else this.pick();},
  end(){this.active=null;}};

 /* ---- Import ---- */
 const Vendor={async zstd(){if(window.fzstd)return window.fzstd;await new Promise((res,rej)=>{const s=document.createElement('script');s.src=new URL('vendor/anki/fzstd.js',location.href).href;s.onload=res;s.onerror=()=>rej(Error('The zstd decoder (vendor/anki/fzstd.js) is not next to the app. Import works from the hosted app.'));document.head.append(s);});return window.fzstd;},
  async sql(){if(window.__ankiSql)return window.__ankiSql;if(!window.initSqlJs)await new Promise((res,rej)=>{const s=document.createElement('script');s.src=new URL('vendor/anki/sql-wasm.js',location.href).href;s.onload=res;s.onerror=()=>rej(Error('The SQLite reader (vendor/anki/sql-wasm.js) is not next to the app. Import works from the hosted app.'));document.head.append(s);});
   return window.__ankiSql=await window.initSqlJs({locateFile:f=>new URL('vendor/anki/'+f,location.href).href});}};
 const ZSTD_MAGIC=[0x28,0xb5,0x2f,0xfd];const isZstd=b=>b.length>4&&ZSTD_MAGIC.every((x,i)=>b[i]===x);
 // Media list of a package: new format is a zstd protobuf (MediaEntries), legacy a JSON object.
 function mediaIndex(bytes,zstd){if(!bytes||!bytes.length)return [];let data=bytes;if(isZstd(bytes))data=zstd.decompress(bytes);
  const text=new TextDecoder().decode(data);if(text.trim().startsWith('{')){try{return Object.entries(JSON.parse(text)).map(([k,name])=>({key:k,name}));}catch{}}
  const fields=K.ankiProtoFields(data),entries=fields.get(1)||[];return entries.map((e,i)=>{const f=K.ankiProtoFields(e.bytes);const n=f.get(1)?.[0];return {key:String(i),name:n?new TextDecoder().decode(n.bytes):''};});}
 function svgMasks(svgText){const doc=new DOMParser().parseFromString(svgText,'image/svg+xml'),svg=doc.querySelector('svg');if(!svg)return {masks:[],active:-1};
  const vb=(svg.getAttribute('viewBox')||'').split(/[\s,]+/).map(Number);const W=vb.length===4&&vb[2]?vb[2]:parseFloat(svg.getAttribute('width'))||1,H=vb.length===4&&vb[3]?vb[3]:parseFloat(svg.getAttribute('height'))||1;
  const masks=[];let active=-1;for(const el of svg.querySelectorAll('rect,ellipse,polygon')){const cls=el.getAttribute('class')||'';if(/qshape|ashape/.test(cls)&&!(cls.includes('qshape')||cls.includes('ashape')))continue;
   let x,y,w,hh,shape='rect';if(el.tagName==='rect'){x=+el.getAttribute('x')||0;y=+el.getAttribute('y')||0;w=+el.getAttribute('width')||0;hh=+el.getAttribute('height')||0;}
   else if(el.tagName==='ellipse'){shape='ellipse';const cx=+el.getAttribute('cx')||0,cy=+el.getAttribute('cy')||0,rx=+el.getAttribute('rx')||0,ry=+el.getAttribute('ry')||0;x=cx-rx;y=cy-ry;w=2*rx;hh=2*ry;}
   else{const pts=(el.getAttribute('points')||'').trim().split(/[\s,]+/).map(Number);const xs=pts.filter((_,i)=>i%2===0),ys=pts.filter((_,i)=>i%2===1);x=Math.min(...xs);y=Math.min(...ys);w=Math.max(...xs)-x;hh=Math.max(...ys)-y;}
   if(!(w>0&&hh>0))continue;if(/qshape/.test(cls))active=masks.length;masks.push({shape,x:x/W,y:y/H,w:w/W,h:hh/H});}
  return {masks,active};}
 // Reads a .colpkg/.apkg: the collection, then the referenced media. progress(text) reports steps.
 async function importPackage(bytes,progress=()=>{}){
  progress('Opening the package…');const files=await K.ankiUnzip(bytes);
  let raw=files.get('collection.anki21b'),legacy=false;
  if(raw){const zstd=await Vendor.zstd();progress('Decompressing the collection…');raw=zstd.decompress(raw);}else{raw=files.get('collection.anki21')||files.get('collection.anki2');legacy=true;if(!raw)throw Error('This file holds no Anki collection.');}
  progress('Reading the database…');const SQL=await Vendor.sql();const db=new SQL.Database(K.ankiPatchCollation(raw));
  let tables;try{tables=K.ankiReadTables(db);}finally{db.close();}
  progress('Converting notes and cards…');const {records,report}=K.ankiConvertCollection(tables,{nowMs:now()});
  // Media referenced by notes only.
  const wanted=new Set(report.mediaNames.filter(n=>!/^(https?:|data:)/.test(n)));let stored=0,missing=[];const masks=new Map();
  const index=files.has('media')?mediaIndex(files.get('media'),isZstd(files.get('media'))?await Vendor.zstd():null):[];
  const byName=new Map(index.map(e=>[e.name,e.key]));
  const have=new Set(await Media.names());
  let batch=[],n=0;
  for(const name of wanted){const key=byName.get(name);if(key==null||!files.has(key)){if(!have.has(name))missing.push(name);continue;}
   let data=files.get(key);if(isZstd(data)){const zstd=await Vendor.zstd();data=zstd.decompress(data);}
   const type=/\.(png)$/i.test(name)?'image/png':/\.(jpe?g)$/i.test(name)?'image/jpeg':/\.gif$/i.test(name)?'image/gif':/\.webp$/i.test(name)?'image/webp':/\.svg$/i.test(name)?'image/svg+xml':/\.mp3$/i.test(name)?'audio/mpeg':/\.ogg$/i.test(name)?'audio/ogg':/\.m4a$/i.test(name)?'audio/mp4':/\.wav$/i.test(name)?'audio/wav':'';
   if(/\.svg$/i.test(name)&&/-(ao|oa)-\d+-Q\.svg$/.test(name))masks.set(name,new TextDecoder().decode(data));
   batch.push({name,bytes:data,type});n++;if(batch.length>=50){await Media.put(batch);stored+=batch.length;batch=[];progress('Storing media… '+n+' of '+wanted.size);}}
  if(batch.length){await Media.put(batch);stored+=batch.length;}
  // Image occlusion masks from the add-on's SVGs: one shape per card; "qshape" marks the card's own.
  for(const [k,note] of Object.entries(records)){if(!k.startsWith('note:')||note.kind!=='occlusion')continue;
   for(const mask of note.masks||[]){if(mask.shape!=='pending'||!mask.file)continue;let svg=masks.get(mask.file);if(!svg){const f=await Media.get(mask.file).catch(()=>null);if(f)svg=new TextDecoder().decode(f.bytes);}if(!svg)continue;
    const parsed=svgMasks(svg);const own=parsed.active>=0?parsed.masks[parsed.active]:parsed.masks[0];if(own)Object.assign(mask,own);}}
  progress('Saving…');ensureBase();const merged=K.ankiMergeRecords(raw_(),records);
  // An import changes thousands of records at once: tell sync so it sends them in parts instead of pausing.
  const changed=Object.keys(merged.records).length+8;if(typeof stage2Sync!=='undefined'&&stage2Sync?.expectBulk)await stage2Sync.expectBulk(changed,'Anki import');
  // Keep the OS's meta if the collection is already there (the same creation time, so the same day count).
  write(merged.records,[],{now:true});
  return {report,merge:merged.report,media:{stored,missing:missing.length,missingNames:missing.slice(0,10)}};}
 const raw_=()=>raw();

 /* ---- Editing notes ---- */
 function nextNewPosition(m){let p=0;for(const c of m.cards)if(c.type===0&&c.due>p)p=c.due;return p+1;}
 // Save a note (new or edited) and make cards for every deletion or mask it has but no card for.
 function saveNote(note,noteId){const m=model(),id=noteId||String(now()),patch={},existing=noteId?m.cardsByNote.get(noteId)||[]:[];
  const nums=note.kind==='occlusion'?(note.masks||[]).map(x=>x.n):K.ankiClozeNumbers(note.text||'');
  if(!nums.length)throw Error(note.kind==='occlusion'?'Draw at least one mask.':'Add at least one cloze deletion, like {{c1::answer}}.');
  patch['note:'+id]={...strip(note),modified:now(),created:note.created||now()};
  let pos=nextNewPosition(m),t=now();
  for(const n of nums){if(existing.some(c=>c.ord===n))continue;const cid=String(t++);patch['card:'+cid]={noteId:id,ord:n,deckId:note.deckId,type:0,queue:0,due:pos++,ivl:0,factor:0,reps:0,lapses:0,left:0,created:Number(cid),modified:Number(cid),history:[]};}
  for(const c of existing)if(c.deckId!==note.deckId)patch['card:'+c.id]={...strip(c),deckId:note.deckId,modified:now()};
  write(patch,[],{now:true});return id;}
 /* What a note says, to tell whether a writing changed it (v0.9.166); its schedule and dates are not part of it. */
 const SAID=['kind','text','extra','tags','deckId','image','masks','occlude'],pickSaid=n=>Object.fromEntries(SAID.filter(k=>n[k]!==undefined).map(k=>[k,structuredClone(n[k])]));
 const says=n=>JSON.stringify([n.kind||'cloze',n.text||'',n.extra||'',n.tags||[],n.deckId||'',...(n.kind==='occlusion'?[n.image||'',(n.masks||[]).filter(x=>x.shape!=='pending').map(x=>[x.n,x.shape,x.x,x.y,x.w,x.h]),n.occlude==='one'?'one':'all']:[])]);
 const imagesOf=n=>new Set([...(n.image?[n.image]:[]),...Images.names(n.text),...Images.names(n.extra)]);
 /* What was left in a card's editor goes into the card (v0.9.166, the owner's choice of 2026-12-30), unless the card
    was deleted or says something else than when it was opened: then the draft stays, and says why. */
 async function intoCard(d,fresh){const was=model().notes.get(d.noteId);if(!was)throw Error('The card was deleted meanwhile.');
  const said=says(was);if(said===says(d.note))return {id:d.noteId,same:true};if(said!==d.base)throw Error('The card was changed somewhere else meanwhile.');
  if(d.note.kind==='occlusion'&&!d.note.image)throw Error('Choose an image.');
  const put=[];for(const name of imagesOf(d.note)){const f=fresh?.get(name)||((d.images||[]).includes(name)?await Drafts.image(name):null);if(f)put.push({name,bytes:f.bytes,type:f.type});}
  if(put.length)await Media.put(put);const theirs=Sharing.is(d.noteId),note={...structuredClone(was),...pickSaid(d.note)},before=theirs?null:{note:strip(was),cards:(model().cardsByNote.get(d.noteId)||[]).map(c=>({...c}))};
  return {id:theirs?await Sharing.saveNote(note,d.noteId,new Map(put.map(f=>[f.name,f]))):saveNote(note,d.noteId),before,after:says(note)};}
 function outOfCard({id,before,after}){const m=model(),n=m.notes.get(id);if(!n||says(n)!==after)throw Error('The card has changed since.');
  const had=new Map(before.cards.map(c=>[c.id,c])),patch={['note:'+id]:{...before.note,modified:now()}},gone=[];
  for(const c of m.cardsByNote.get(id)||[]){const b=had.get(c.id);if(!b){if(!c.reps)gone.push('card:'+c.id);}else if(b.deckId!==c.deckId)patch['card:'+c.id]={...strip(c),deckId:b.deckId,modified:now()};}
  write(patch,gone,{now:true});}
 /* At the start: what an editor held when the page went away. An added card that reached the disk needs its draft no
    more; a changed card takes its changes; a new card waits in Add. A friend's cards arrive later, so this runs again
    when they do, once for each draft. */
 const tried=new Set();
 async function recover(again=true){await Drafts.load();const ws=repo().info().id,held=await Drafts.held(),found=[];let later=false;
  for(const {id} of Drafts.behind()){const d=Drafts.behind().find(x=>x.id===id);if(!d||d.workspace!==ws||d.kind==='import'||tried.has(d.id))continue;if(held.has(d.id)){later=true;continue;}
   if(d.saved){if(model().notes.has(d.saved))Drafts.drop(d.id);else Drafts.stays(d.id);continue;}
   if(d.kind!=='edit'||Sharing.is(d.noteId)&&!model().notes.has(d.noteId))continue;tried.add(d.id);
   try{const r=await intoCard(d);Drafts.finish(d.id,null,repo().flush());if(!r.same)found.push(d);}catch(e){Drafts.stays(d.id,e.message||String(e));}}
  if(later&&again)setTimeout(()=>recover(false).catch(()=>{}),5000);
  /* Each card once, with what it says now. */
  UI.recovered=[...new Map([...UI.recovered,...found].map(d=>[d.noteId,d])).values()];if((found.length||Drafts.waiting().length)&&UI.host&&!UI.editor&&UI.view==='decks'&&stage2Workspaces.isActive('anki'))UI.render();}
 function deleteNote(noteId){const m=model();write({},['note:'+noteId,...(m.cardsByNote.get(noteId)||[]).map(c=>'card:'+c.id)],{now:true});}

 /* ---- Text import (v0.9.119): Anki's text format, from a file or pasted (src/kernel/ankitext.js) ----
    Applies at once; the result offers Undo, which removes what the import added and gives an updated
    note its earlier extra and tags back, unless the note was edited since. */
 async function importText(text,{deckId,fileName=''}={}){ensureBase();const m=model(),stamp=now();
  const r=K.ankiTextRecords(K.ankiParseText(text,{fileName}),{notes:m.notes,cards:m.cards,decks:m.decks},{deckId,nowMs:stamp,presetId:m.presets.has('1')?'1':[...m.presets.keys()][0]||'1'});
  const n=Object.keys(r.patch).length;
  if(n>900&&typeof stage2Sync!=='undefined'&&stage2Sync?.expectBulk)await stage2Sync.expectBulk(n+8,'Anki text import');
  if(n)write(r.patch,[],{now:true});
  const decks=[...new Set(Object.entries(r.patch).filter(([k])=>k.startsWith('note:')).map(([,v])=>v.deckId))].map(id=>model().deckById.get(id)?.name).filter(Boolean);
  return {...r.report,decksUsed:decks,previous:r.previous,stamp};}
 function undoText(result){const m=model(),restore={},gone=[];
  for(const [k,v] of Object.entries(result.previous)){if(v===undefined)gone.push(k);else if(m.notes.get(k.slice(5))?.modified===result.stamp)restore[k]=v;}
  write(restore,gone,{now:true});}

 /* ---- Deck operations ---- */
 const subtree=(m,deck)=>m.decks.filter(d=>d.name===deck.name||d.name.startsWith(deck.name+'::'));
 // Rename a deck and its subdecks (a new parent path moves it under another deck).
 function renameDeck(deckId,newName){const m=model(),deck=m.deckById.get(deckId);newName=String(newName||'').trim().replace(/\s*::\s*/g,'::').replace(/^::|::$/g,'');if(!deck||!newName)throw Error('Give the deck a name.');
  if(m.decks.some(d=>d.id!==deckId&&d.name===newName))throw Error('A deck called "'+newName+'" already exists.');
  const patch={};for(const d of subtree(m,deck))patch['deck:'+d.id]={...strip(d),name:newName+d.name.slice(deck.name.length)};
  // Parents named in the new path must exist, as in Anki.
  for(const parent of K.ankiDeckParents(newName))if(!m.decks.some(d=>d.name===parent)&&!Object.values(patch).some(d=>d.name===parent))patch['deck:'+String(now()+Math.floor(Math.random()*1000))]={name:parent,presetId:deck.presetId,description:'',created:now()};
  write(patch,[],{now:true});}
 // Delete a deck, its subdecks and their cards; notes left without cards go too.
 function deleteDeck(deckId){const m=model(),deck=m.deckById.get(deckId);if(!deck)return;const decks=subtree(m,deck),ids=new Set(decks.map(d=>d.id)),cards=m.cards.filter(c=>ids.has(c.deckId));
  if(deck.shared)return;const deletes=[...decks.map(d=>'deck:'+d.id),...cards.map(c=>'card:'+c.id)];const gone=new Set(cards.map(c=>c.id));
  for(const [noteId,list] of m.cardsByNote)if(list.length&&list.every(c=>gone.has(c.id)))deletes.push('note:'+noteId);
  if(own(m).length===decks.length)deletes.length=0;// never delete the last deck
  write({},deletes,{now:true});return {decks:decks.length,cards:cards.length};}
 // Move one card to another deck (as Anki's Change Deck). The note's own deck follows when all its cards end up there.
 function moveCard(cardId,deckId){const m=model(),c=m.cardsById.get(cardId);if(!c||!m.deckById.has(deckId)||c.deckId===deckId||Sharing.is(cardId)||Sharing.is(deckId))return false;
  const patch={['card:'+cardId]:{...strip(c),deckId,modified:now()}};const siblings=(m.cardsByNote.get(c.noteId)||[]).map(x=>x.id===cardId?{...x,deckId}:x);
  const note=m.notes.get(c.noteId);if(note&&siblings.every(x=>x.deckId===deckId)&&note.deckId!==deckId)patch['note:'+c.noteId]={...strip(note),deckId,modified:now()};
  write(patch,[],{now:true});return true;}
 // Reset a deck (Anki's Forget): every card in it and its subdecks becomes new again, in its original
 // order. History is kept and a "manual" entry marks the reset; counts of reviews and lapses are
 // reset only when asked. Returns how many cards changed.
 function resetDeck(deckId,{resetCounts=false}={}){const m=model(),deck=m.deckById.get(deckId);if(!deck)return 0;const ids=new Set(subtree(m,deck).map(d=>d.id));
  const cards=m.cards.filter(c=>ids.has(c.deckId)&&(!Sharing.is(c.id)||c.history?.length)).sort((a,b)=>(a.created||0)-(b.created||0)||a.ord-b.ord);if(!cards.length)return 0;
  let pos=nextNewPosition(m);const t=now(),patch={},timing_=timing(m);
  for(const c of cards){const lastIvl=c.type===2||c.type===3?c.ivl:c.type===1?-Math.max(0,c.due-timing_.nowSecs):0;
   const history=[...(c.history||[])];if(c.type!==0||c.reps)history.push([t,0,0,lastIvl,0,0,4]);
   patch['card:'+c.id]={...strip(c),type:0,queue:c.queue===-1?-1:0,due:pos++,ivl:0,factor:0,left:0,reps:resetCounts?0:c.reps,lapses:resetCounts?0:c.lapses,history,modified:t};}
  write(patch,[],{now:true});return cards.length;}
 function savePreset(presetId,fields){const m=model(),old=m.presets.get(presetId)||K.ANKI_DEFAULT_PRESET;write({['preset:'+presetId]:{...strip(old),...fields}},[],{now:true});}
 function setDeckPreset(deckId,presetId){const m=model(),d=m.deckById.get(deckId);if(d)write({['deck:'+deckId]:{...strip(d),presetId}},[],{now:true});}

 /* ---- Export: a deck and its subdecks as an Anki package (legacy .apkg: SQLite + raw media) ----
    Cloze notes keep their text; image occlusion notes use Anki's built-in image occlusion note type
    (the Occlusion field holds the masks). Scheduling and history go along; Anki shifts review due
    days by the difference in collection creation dates when importing. */
 const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
 const crc32=b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=crcTable[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;};
 function zipStore(files){const enc=new TextEncoder(),parts=[],central=[];let offset=0;
  for(const [name,data] of files){const nb=enc.encode(name),lh=new DataView(new ArrayBuffer(30)),ch=new DataView(new ArrayBuffer(46)),crc=crc32(data);
   lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(8,0,true);lh.setUint16(10,0,true);lh.setUint16(12,0,true);lh.setUint32(14,crc,true);lh.setUint32(18,data.length,true);lh.setUint32(22,data.length,true);lh.setUint16(26,nb.length,true);lh.setUint16(28,0,true);
   ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(10,0,true);ch.setUint32(16,crc,true);ch.setUint32(20,data.length,true);ch.setUint32(24,data.length,true);ch.setUint16(28,nb.length,true);ch.setUint32(42,offset,true);
   parts.push(new Uint8Array(lh.buffer),nb,data);central.push(new Uint8Array(ch.buffer),nb);offset+=30+nb.length+data.length;}
  const cdLen=central.reduce((k,x)=>k+x.length,0),eocd=new DataView(new ArrayBuffer(22));eocd.setUint32(0,0x06054b50,true);eocd.setUint16(8,files.length,true);eocd.setUint16(10,files.length,true);eocd.setUint32(12,cdLen,true);eocd.setUint32(16,offset,true);
  return new Blob([...parts,...central,new Uint8Array(eocd.buffer)],{type:'application/zip'});}
 const IO_CSS='#image-occlusion-canvas{--inactive-shape-color:#ffeba2;--active-shape-color:#ff8e8e;--inactive-shape-border:1px #212121;--active-shape-border:1px #212121;--highlight-shape-color:#ff8e8e00;--highlight-shape-border:1px #ff8e8e}\n.card{font-family:arial;font-size:20px;text-align:center;color:black;background-color:white}';
 const CLOZE_CSS='.card{font-family:arial;font-size:20px;text-align:center;color:black;background-color:white}\n.cloze{font-weight:bold;color:blue}\n.nightMode .cloze{color:lightblue}';
 async function sha1hex(text){const d=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(text));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('');}
 async function exportDeck(deckId,progress=()=>{}){const m=model(),deck=m.deckById.get(deckId);if(!deck)throw Error('No such deck.');
  const decks=subtree(m,deck),ids=new Set(decks.map(d=>d.id)),cards=m.cards.filter(c=>ids.has(c.deckId)),noteIds=new Set(cards.map(c=>c.noteId)),notes=[...noteIds].map(id=>m.notes.get(id)).filter(Boolean);
  progress('Preparing '+cards.length+' cards…');const SQL=await Vendor.sql();const db=new SQL.Database();
  db.run(`create table col(id integer primary key,crt integer not null,mod integer not null,scm integer not null,ver integer not null,dty integer not null,usn integer not null,ls integer not null,conf text not null,models text not null,decks text not null,dconf text not null,tags text not null);
   create table notes(id integer primary key,guid text not null,mid integer not null,mod integer not null,usn integer not null,tags text not null,flds text not null,sfld integer not null,csum integer not null,flags integer not null,data text not null);
   create table cards(id integer primary key,nid integer not null,did integer not null,ord integer not null,mod integer not null,usn integer not null,type integer not null,queue integer not null,due integer not null,ivl integer not null,factor integer not null,reps integer not null,lapses integer not null,left integer not null,odue integer not null,odid integer not null,flags integer not null,data text not null);
   create table revlog(id integer primary key,cid integer not null,usn integer not null,ease integer not null,ivl integer not null,lastIvl integer not null,factor integer not null,time integer not null,type integer not null);
   create table graves(usn integer not null,oid integer not null,type integer not null);
   create index ix_notes_usn on notes(usn);create index ix_cards_usn on cards(usn);create index ix_revlog_usn on revlog(usn);create index ix_cards_nid on cards(nid);create index ix_cards_sched on cards(did,queue,due);create index ix_revlog_cid on revlog(cid);create index ix_notes_csum on notes(csum);`);
  const meta=m.meta||emptyMeta(),nowS=Math.floor(now()/1000),clozeMid=1700000000001,ioMid=1700000000002;
  const field=(name,ord)=>({name,ord,sticky:false,rtl:false,font:'Arial',size:20,media:[],description:'',plainText:false,collapsed:false,excludeFromSearch:false});
  const tmpl=(name,qfmt,afmt)=>({name,ord:0,qfmt,afmt,bqfmt:'',bafmt:'',did:null,bfont:'',bsize:0});
  const base=(id,name,flds,tmpls,css,kind)=>({id,name,type:1,mod:nowS,usn:-1,sortf:0,did:Number(deck.id)||1,tmpls,flds,css,latexPre:'\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',latexPost:'\\end{document}',latexsvg:false,req:[[0,'any',[0]]],tags:[],vers:[],originalStockKind:kind});
  const ioQ='{{#Header}}<div>{{Header}}</div>{{/Header}}\n<div style="display: none">{{cloze:Occlusion}}</div>\n<div id="err"></div>\n<div id="image-occlusion-container">\n    {{Image}}\n    <canvas id="image-occlusion-canvas"></canvas>\n</div>\n<script>\ntry {\n    anki.imageOcclusion.setup();\n} catch (exc) {\n    document.getElementById("err").innerHTML = `Error loading image occlusion. Is your Anki version up to date?<br><br>${exc}`;\n}\n<\/script>\n';
  const models={[clozeMid]:base(clozeMid,'Cloze (Personal OS)',[field('Text',0),field('Back Extra',1)],[tmpl('Cloze','{{cloze:Text}}','{{cloze:Text}}<br>\n{{Back Extra}}')],CLOZE_CSS,5),
   [ioMid]:base(ioMid,'Image Occlusion (Personal OS)',[field('Occlusion',0),field('Image',1),field('Header',2),field('Back Extra',3),field('Comments',4)],[tmpl('Image Occlusion',ioQ,ioQ+'<div><button id="toggle">Toggle Masks</button></div>\n{{#Back Extra}}<div>{{Back Extra}}</div>{{/Back Extra}}\n')],IO_CSS,6)};
  const presetIds=new Set(decks.map(d=>d.presetId));const dconf={};for(const pid of presetIds){const p=m.presets.get(pid)||{...K.ANKI_DEFAULT_PRESET,id:pid};dconf[pid]={id:Number(pid)||1,name:p.name,mod:nowS,usn:-1,maxTaken:60,autoplay:true,timer:0,replayq:true,dyn:false,new:{bury:!!p.buryNew,delays:p.learnSteps,initialFactor:Math.round(p.initialEase*1000),ints:[p.gradGood,p.gradEasy,0],order:p.newOrder||1,perDay:p.newPerDay,separate:true},rev:{bury:!!p.buryReviews,ease4:p.easyMult,ivlFct:p.intervalMult,maxIvl:p.maxInterval,perDay:p.reviewsPerDay,hardFactor:p.hardMult,fuzz:0.05,minSpace:1},lapse:{delays:p.relearnSteps,leechAction:1,leechFails:p.leechThreshold,minInt:p.minLapseInterval,mult:p.lapseMult}};}
  const decksJson={};for(const d of decks)decksJson[d.id]={id:Number(d.id),name:d.name,mod:nowS,usn:-1,lrnToday:[0,0],revToday:[0,0],newToday:[0,0],timeToday:[0,0],collapsed:false,browserCollapsed:false,desc:d.description||'',dyn:0,conf:Number(d.presetId)||1,extendNew:0,extendRev:0};
  const conf={nextPos:1,estTimes:true,activeDecks:[Number(deck.id)||1],sortType:'noteFld',timeLim:0,sortBackwards:false,addToCur:true,curDeck:Number(deck.id)||1,newBury:true,newSpread:0,dueCounts:true,curModel:String(clozeMid),collapseTime:meta.learnAhead||1200,schedVer:2,rollover:meta.rollover||4,creationOffset:meta.creationOffset||0};
  db.run('insert into col values(1,?,?,?,11,0,0,0,?,?,?,?,?)',[meta.crt,nowS,nowS*1000,JSON.stringify(conf),JSON.stringify(models),JSON.stringify(decksJson),JSON.stringify(dconf),'{}']);
  const mediaNames=new Set(),FS='\x1f';const refs=html=>{for(const x of String(html||'').matchAll(/<img[^>]*src=["']([^"']+)["']|\[sound:([^\]]+)\]/gi)){const n=x[1]||x[2];if(!/^(https?:|data:)/.test(n))mediaNames.add(n);}};
  const guid=()=>{const chars='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';const a=crypto.getRandomValues(new Uint8Array(10));return [...a].map(b=>chars[b%chars.length]).join('');};
  const ins=db.prepare('insert into notes values(?,?,?,?,-1,?,?,?,?,0,"")');
  for(const n of notes){let flds,mid;if(n.kind==='occlusion'){const occ=(n.masks||[]).filter(x=>x.shape!=='pending').map(x=>'{{c'+x.n+'::image-occlusion:'+(x.shape==='ellipse'?'ellipse':'rect')+':left='+(+x.x).toFixed(4)+':top='+(+x.y).toFixed(4)+':width='+(+x.w).toFixed(4)+':height='+(+x.h).toFixed(4)+(n.occlude!=='one'?':oi=1':'')+'}}').join('<br>');
    const img=n.image?'<img src="'+n.image.replace(/"/g,'&quot;')+'">':'';flds=[occ,img,'',n.extra||'',''];mid=ioMid;if(n.image)mediaNames.add(n.image);refs(n.extra);}
   else{flds=[n.text||'',n.extra||''];mid=clozeMid;refs(n.text);refs(n.extra);}
   const sfld=K.ankiPlainText(flds[0]).slice(0,200),csum=parseInt((await sha1hex(K.ankiPlainText(flds[0]))).slice(0,8),16);
   ins.run([Number(n.id),guid(),mid,Math.floor((n.modified||n.created||now())/1000),(n.tags||[]).length?' '+n.tags.join(' ')+' ':'',flds.join(FS),sfld,csum]);}
  ins.free();
  const inc=db.prepare('insert into cards values(?,?,?,?,?,-1,?,?,?,?,?,?,?,?,0,0,0,"")'),inr=db.prepare('insert into revlog values(?,?,-1,?,?,?,?,?,?)');
  for(const c of cards){inc.run([Number(c.id),Number(c.noteId),Number(c.deckId),Math.max(0,c.ord-1),Math.floor((c.modified||c.created||now())/1000),c.type,c.queue,c.due,c.ivl,c.factor,c.reps,c.lapses,c.left]);
   for(const e of c.history||[])inr.run([e[0],Number(c.id),e[1],e[2],e[3],e[4],e[5],e[6]]);}
  inc.free();inr.free();
  const bytes=db.export();db.close();
  progress('Packing media…');const files=[['collection.anki2',bytes]],index={};let i=0,missing=0;
  for(const name of mediaNames){const f=await Media.get(name).catch(()=>null);if(!f){missing++;continue;}index[String(i)]=name;files.push([String(i),new Uint8Array(f.bytes)]);i++;}
  files.push(['media',new TextEncoder().encode(JSON.stringify(index))]);
  return {blob:zipStore(files),notes:notes.length,cards:cards.length,media:i,missing,name:deck.name.split('::').pop().replace(/[\\/:*?"<>|]+/g,'_')+'.apkg'};}

 /* What is said when a card is saved (v0.9.168, the owner's choice: warm, and not always the same). They take turns, so the
    same one never comes twice in a row; the line under it says what was saved and where. */
 const CHEERS={new:['Nice one.','Got it. Future you says thanks.','That’s a keeper.','One more thing you won’t forget.','Well put. It’s in.','Locked in.'],
  edit:['All set.','Fresh and up to date.','Changed, and safe.','That’s sorted.'],copy:['And now there are two.','Twins, but not identical.','A good card deserves a second.']};

 /* ---- The screen ----
    editor: a dialog in front of this tab (Options, Import text). writer: the card being written, a window over whatever
    tab is open (v0.9.169), which holds nothing up. */
 const UI={host:null,view:'decks',launcher:null,deckId:null,browse:PersonalOSAnkiBrowse.fresh(),drawn:null,editor:null,writer:null,layer:null,importing:null,lastResult:null,lastText:null,recovered:[],
  icon(){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d','M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7m4 4h8m-8 4h5');svg.append(p);return svg;},
  install(){const nav=document.querySelector('.pos-launchers');if(nav&&!this.launcher){this.launcher=stage2Workspaces.claim(nav,'anki','Anki','anki',()=>this.open());this.launcher.classList.add('pos-launcher','ak-launcher');this.launcher.querySelector('svg')?.replaceWith(this.icon());}},
  open(view){if(view)this.view=view;if(!this.host){this.host=h('div',{class:'ak-shell'});this.host.addEventListener('keydown',e=>this.keys(e));
    /* A button that goes away as it is pressed (Share) takes the cursor with it: Escape is then still the open dialog's. */
    document.addEventListener('keydown',e=>{const at=document.activeElement;if(e.key==='Escape'&&this.editor?.isConnected&&!this.away()&&(!at||at===document.body))this.editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));});}
   if(!stage2Workspaces.has('anki'))stage2Workspaces.mount('anki',this.host,{label:'Anki',close:()=>{this.closeEditor();this.closeWriter();flush();Session.end();stage2Workspaces.remove('anki');}});else stage2Workspaces.select('anki');
   this.render();this.writer?.win.front();if(this.editor&&!this.editor.contains(document.activeElement))this.editor.focus({preventScroll:true});},
  render(){if(!this.host)return;this.host.dataset.view=this.view;this.closeMenu();const m=model();const hadFocus=this.host.contains(document.activeElement)&&!this.editor;
   /* The same screen drawn again stays where it was scrolled to; in a review the same card does, and the next one begins at
      its beginning. */
   const what=this.view==='review'?'review '+Session.active?.current?.id+' '+Session.active?.done:this.view,pane=this.host.parentElement,at=this.drawn===what?pane?.scrollTop:0;this.drawn=what;
   /* An open editor stays: until v0.9.166 the Anki button drew the screen again over a card being written, and it was gone. */
   for(const n of [...this.host.children])if(n!==this.editor)n.remove();const place=n=>this.host.insertBefore(n,this.editor?.parentNode===this.host?this.editor:null);
   const head=h('div',{class:'ak-head'},h('div',{class:'ak-title'},this.icon(),h('strong',{text:'Anki'}),m.meta?.importedAt?h('span',{class:'ak-muted',text:m.cards.length+' cards · '+m.notes.size+' notes'}):null));
   const tabs=h('div',{class:'ak-tabs',role:'tablist'});for(const [id,label] of [['decks','Decks'],['browse','Browse'],['add','Add']]){tabs.append(h('button',{type:'button',role:'tab','aria-current':String(this.view===id||((this.view==='review'||this.view==='watch')&&id==='decks')),onclick:()=>{if(id==='add'){this.openEditor(null);return;}if(this.view==='review'&&id==='decks')Session.end();this.view=id;this.render();},text:label}));}
   head.append(tabs);place(head);
   /* What stays in sight under the tabs has to know how tall they are. */
   const tall=()=>this.host.style.setProperty('--ak-head',head.offsetHeight+'px');tall();this.headSize?.disconnect();this.headSize=typeof ResizeObserver==='function'?new ResizeObserver(tall):null;this.headSize?.observe(head);
   const body=h('div',{class:'ak-body'});place(body);
   if(this.view==='review')this.renderReview(body);else if(this.view==='browse')PersonalOSAnkiBrowse.render(body,this.forBrowse);else if(this.view==='watch')Sharing.watch(this.watching,body);else this.renderDecks(body);
   Sharing.onScreen(Session.active,this.view==='review'&&!document.hidden&&stage2Workspaces.isActive('anki'));
   if(pane&&at!==undefined&&pane.scrollTop!==at)pane.scrollTop=at;
   if(hadFocus)(this.host.querySelector('.ak-review')||this.host.querySelector('.ak-search input')||this.host.querySelector('.ak-tabs [aria-current=true]'))?.focus({preventScroll:true});
   /* The voice hears at once that the card changed (v0.9.150). */
   window.PersonalOSVoiceReview?.changed?.();},
  /* Decks: the tree with today's counts; tap a deck to study it. */
  renderDecks(body){const m=model();body.append(...Sharing.invitations(),...this.waiting());if(this.lastText)body.append(this.textResultCard(this.lastText));if(!m.meta||!m.cards.length){body.append(h('div',{class:'ak-card'},h('h4',{text:'Bring your Anki collection here'}),h('p',{class:'ak-muted',text:'In Anki: sync, then File › Export › Anki Collection Package (.colpkg), with "Include media" ticked if your cards have images or sounds. Every card keeps its due date, interval and review history. Importing the same collection again merges; nothing is counted twice.'}),this.importButton(),h('p',{class:'ak-muted',text:'Or add notes written as text, one per line, from a file or pasted.'}),h('button',{type:'button',onclick:()=>this.textImport(),text:'Import text'})));}
   if(!m.cards.length)return;
   /* An import made before sync knew about bulk changes leaves sync paused: offer to send it now. */
   const sync=typeof stage2Sync!=='undefined'?stage2Sync:null;
   if(sync&&/more than 1,000 records/.test(sync.error?.message||'')){const n=Object.keys(raw()).length+8;
    body.append(h('div',{class:'ak-card ak-paused',role:'status'},h('h4',{text:'Cloud sync is paused'}),h('p',{text:'The import changed '+n+' records at once, more than sync sends unannounced. They are safe on this device. Send them to the cloud in parts?'}),
     h('button',{type:'button',class:'ak-primary',onclick:async e=>{e.target.disabled=true;try{await sync.expectBulk(n,'Anki import');sync.error=null;sync.status='Changes pending';sync.emit();await sync.sync();}catch(err){e.target.disabled=false;}this.render();},text:'Send the Anki records now'})));}
   const t=timing(m),rows=h('div',{class:'ak-decks',role:'list'});
   const counts=new Map();for(const d of m.decks){const q=K.ankiBuildQueue({cards:m.cards,decks:m.decks,presets:m.presets,rootId:d.id,timing:t,learnAhead:m.meta.learnAhead||1200,random:()=>0.5});counts.set(d.id,q.counts);}
   /* A deck with subdecks folds: ▸ hides them (its counts already include theirs). Folds are kept per device. */
   const collapsed=this.collapsed(),names=new Set(m.decks.map(d=>d.name));
   const friends=m.decks.filter(d=>d.shared);
   for(const d of [...own(m),...friends]){if(d===friends[0])rows.append(h('div',{class:'ak-deck-group',role:'presentation',text:'Shared with you'}));const depth=d.name.split('::').length-1,c=counts.get(d.id),leaf=d.name.split('::').pop(),total=c.newCards+c.learning+c.review;
    if(K.ankiDeckParents(d.name).some(p=>collapsed.has(p)))continue;
    const hasChildren=m.decks.some(x=>x.name.startsWith(d.name+'::')),folded=collapsed.has(d.name);
    const row=h('div',{class:'ak-deck',role:'listitem',style:'padding-left:'+(4+depth*18)+'px'},
     hasChildren?h('button',{type:'button',class:'ak-fold','aria-label':(folded?'Show':'Hide')+' the subdecks of '+d.name,'aria-expanded':String(!folded),onclick:()=>{const set=this.collapsed();if(folded)set.delete(d.name);else set.add(d.name);this.saveCollapsed(set);this.render();},text:folded?'▸':'▾'}):h('span',{class:'ak-fold ak-fold-none'}),
     h('button',{type:'button',class:'ak-deck-name',onclick:()=>{if(d.shared&&!Sharing.studyable(d.id)){this.browse=PersonalOSAnkiBrowse.fresh({deck:d.id});this.view='browse';this.render();}else this.study(d.id);},'aria-label':(d.shared&&!Sharing.studyable(d.id)?'Look at ':'Study ')+d.name,text:leaf}),
     h('span',{class:'ak-counts','aria-label':c.newCards+' new, '+c.learning+' learning, '+c.review+' to review'},h('b',{class:'ak-c-new',text:c.newCards}),h('b',{class:'ak-c-learn',text:c.learning}),h('b',{class:'ak-c-review',text:c.review})),
     h('button',{type:'button',class:'ak-gear','aria-label':'Actions for '+d.name,'aria-haspopup':'menu',onclick:e=>this.deckMenu(e.currentTarget,d)},'⚙'));
    if(!total)row.classList.add('ak-deck-done');rows.append(row,...Sharing.lines(d));}
   body.append(rows);
   /* Review by voice: how many of the cards due today and tomorrow are said and kept (v0.9.133). */
   const ready=window.PersonalOSVoiceReview?.readyLine?.();if(ready)body.append(ready);
   const tools=h('div',{class:'ak-tools'},h('button',{type:'button',onclick:()=>this.openEditor(null),text:'+ Add card'}),h('button',{type:'button',onclick:()=>this.textImport(),text:'Import text'}),this.importButton('Import another export'),h('button',{type:'button',onclick:()=>this.deckDialog(),text:'New deck'}));
   body.append(tools,h('p',{class:'ak-images ak-muted',role:'status',text:Images.Share.line()}));
   if(this.lastResult){body.append(this.resultCard(this.lastResult));}},
  /* What was left unfinished in an editor, and what was saved into its card after the app closed on it (v0.9.166). */
  drafts(){const ws=repo().info().id,cardsPage=!!document.querySelector('meta[name=cards-build]');return Drafts.waiting().filter(d=>d.id!==this.editor?.draft?.id&&d.id!==this.writer?.draft.id&&(!cardsPage||d.workspace===ws));},
  draftText(d,most=140){const n=d.note,t=(d.kind==='import'?n.text:K.ankiPlainText(n.text||'')||K.ankiPlainText(n.extra||'')).trim();return (t.length>most?t.slice(0,most).trimEnd()+'…':t)||(imagesOf(n).size?'[image]':'(no text)');},
  waiting(){const out=[],list=this.drafts();
   if(this.recovered.length)out.push(h('div',{class:'ak-card ak-result',role:'status'},h('p',{text:'What you were writing when the app closed is saved in '+(this.recovered.length===1?'its card':'their cards')+': '+this.recovered.map(d=>'“'+this.draftText(d,70)+'”').join(', ')+'.'}),h('button',{type:'button',onclick:()=>{this.recovered=[];this.render();},text:'Dismiss'})));
   if(list.length)out.push(h('div',{class:'ak-card ak-unfinished'},h('h4',{text:'Not finished yet'}),...list.map(d=>h('button',{type:'button',class:'ak-row',onclick:()=>this.openDraft(d)},h('span',{class:'ak-row-text',text:this.draftText(d)}),h('span',{class:'ak-row-meta ak-muted',text:[d.kind==='import'?'Text to import':d.kind==='edit'?'Changes to a card, not saved in it'+(d.why?': '+d.why.replace(/\.$/,''):''):'New card',when(d.at)].join(' · ')})))));
   return out;},
  openDraft(d){if(d.kind==='import')return this.textImport(d);const its=d.kind==='edit'&&d.workspace===repo().info().id&&model().notes.has(d.noteId)&&(!Sharing.is(d.noteId)||Sharing.editable(d.noteId));this.openEditor(its?d.noteId:null,{draft:d});},
  /* Under what is written: where it stands, in words. Its line is there from the start: a line that comes in later moves
     the buttons under a finger that is already pressing one, and the press is lost. */
  keptLine(texts,discard){const node=h('p',{class:'ak-kept ak-muted',role:'status'});return {node,show(text,bad){node.classList.toggle('ak-error',!!bad);node.classList.toggle('ak-muted',!bad);if(node.textContent!==text)node.textContent=text;},
    say(s){discard.hidden=s==='nothing';this.show(s==='nothing'?'':s==='kept'?texts.kept:'This device has no room to keep this. '+texts.lost,s==='lost');}};},
  toss(w,shut){w.flush(true);const d=Drafts.discard(w.id);shut();this.render();if(d)this.toast('Discarded.',{label:'Undo',run:()=>{Drafts.revive(d);this.openDraft(d);}});},
  /* A changed card, left: into the card, with a way back. */
  async settle(d,fresh){Drafts.hide(d.id);
   try{const r=await intoCard(d,fresh);Drafts.finish(d.id,null,repo().flush());this.afterEdit(r.id);
    if(!r.same)this.toast('Saved in the card.',r.before&&{label:'Undo',run:()=>{try{outOfCard(r);this.afterEdit(r.id);this.toast('The card is as it was.');}catch(e){this.toast(e.message||String(e));}}});}
   catch(e){const why=e.message||String(e);Drafts.stays(d.id,why);this.render();this.toast('Kept as a draft, not in the card yet. '+why,{label:'Open',run:()=>this.openDraft(Drafts.get(d.id)||d)});}},
  collapsed(){try{return new Set(JSON.parse(localStorage.getItem('pos:anki:collapsed')||'[]'));}catch{return new Set();}},
  saveCollapsed(set){try{localStorage.setItem('pos:anki:collapsed',JSON.stringify([...set]));}catch{}},
  importButton(label='Import .colpkg'){const input=h('input',{type:'file',accept:'.colpkg,.apkg,application/zip',style:'display:none','aria-label':'Anki package'});
   const btn=h('button',{type:'button',class:'ak-primary',onclick:()=>input.click(),text:label});const status=h('span',{class:'ak-muted',role:'status','aria-live':'polite'});
   input.onchange=async()=>{const file=input.files?.[0];if(!file)return;btn.disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer());const result=await importPackage(bytes,text=>{status.textContent=text;});this.lastResult={...result,file:file.name,at:now()};status.textContent='';this.render();}catch(e){status.textContent='Import failed: '+(e.message||e);btn.disabled=false;}};
   return h('span',{class:'ak-import'},btn,input,status);},
  resultCard(r){const lines=[`Imported ${r.file}: ${r.report.notes} notes, ${r.report.cards} cards, ${r.report.reviews} reviews, ${r.report.decks} decks.`,
    `${r.report.byKind.cloze} cloze notes and ${r.report.byKind.occlusion} image occlusion notes (from: ${Object.entries(r.report.byNotetype).map(([k,v])=>k+' '+v).join(', ')}).`,
    r.merge.newCards?`${r.merge.newCards} cards were new here; ${r.merge.updatedCards} updated from Anki; ${r.merge.keptCards} kept as reviewed in the OS.`:`${r.merge.updatedCards} cards updated from Anki; ${r.merge.keptCards} kept as reviewed in the OS.`,
    `Media: ${r.media.stored} files stored on this device`+(r.media.missing?`, ${r.media.missing} referenced files not in the package`+(r.media.missingNames.length?' ('+r.media.missingNames.join(', ')+(r.media.missing>10?', …':'')+')':'')+'. Export again with "Include media" to bring them.':'.')];
   if(r.report.skipped.length)lines.push('Notes: '+r.report.skipped.slice(0,5).join(' · ')+(r.report.skipped.length>5?' · and '+(r.report.skipped.length-5)+' more':''));
   return h('div',{class:'ak-card ak-result',role:'status'},h('h4',{text:'Import'}),...lines.map(l=>h('p',{text:l})),h('button',{type:'button',onclick:()=>{this.lastResult=null;this.render();},text:'Dismiss'}));},
  /* Import text (v0.9.119): a deck, then a file or pasted lines in Anki's text format. A file fills the
     box, so what is imported is always what is shown; the line under the box says what Import will add. */
  textImport(draft=null){this.closeEditor();ensureBase();draft??=this.drafts().find(d=>d.kind==='import')||null;const m=model();let fileName=draft?.note.fileName||'',parsed=null,timer=0,left=false;
   const dlg=h('div',{class:'ak-editor',role:'dialog','aria-modal':'true','aria-label':'Import text',tabIndex:-1}),panel=h('div',{class:'ak-editor-panel ak-text-import'});dlg.append(panel);
   const chosen=[draft?.note.deckId,this.deckId,m.meta?.currentDeck].find(id=>id&&m.deckById.has(id)&&!Sharing.is(id))||own(m)[0]?.id||'1';
   const deckSel=h('select',{'aria-label':'Deck'});for(const d of own(m))deckSel.append(h('option',{value:d.id,selected:d.id===chosen,text:d.name}));
   const area=h('textarea',{rows:10,spellcheck:false,'aria-label':'Notes',placeholder:'#separator:tab\n#notetype:Cloze\nThe {{c1::mitochondria}} makes ATP.\tExtra, shown on the back\n\nOr a Basic card: front, a tab, then the back.'});
   const input=h('input',{type:'file',accept:'.txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values',style:'display:none','aria-label':'Text file'}),fileLabel=h('span',{class:'ak-muted'});
   const summary=h('p',{class:'ak-muted ak-text-summary',role:'status','aria-live':'polite'}),message=h('p',{class:'ak-error',role:'alert'}),go=h('button',{type:'button',class:'ak-primary',disabled:true,text:'Import'});
   const plural=(n,w)=>n+' '+w+(n===1?'':'s');
   const check=()=>{clearTimeout(timer);parsed=area.value.trim()?K.ankiParseText(area.value,{fileName}):null;go.disabled=!parsed?.notes.length;if(!parsed){summary.textContent='';return;}
    const cards=parsed.notes.reduce((k,n)=>k+K.ankiClozeNumbers(n.text).length,0),parts=[plural(parsed.notes.length,'note')+', '+plural(cards,'card')];
    if(parsed.deck)parts.push('into '+(model().deckById.get(parsed.deck)?.name||parsed.deck)+', named in the text');
    if(parsed.skipped.length)parts.push(plural(parsed.skipped.length,'line')+' skipped: '+parsed.skipped.slice(0,3).map(x=>'line '+x.line+', '+x.reason).join('; ')+(parsed.skipped.length>3?'; …':''));
    summary.textContent=parts.join(' · ');};
   /* Kept while it is written or pasted (v0.9.166). */
   const discard=h('button',{type:'button',class:'ak-discard',hidden:!draft,onclick:()=>this.toss(w,shut),text:'Discard'}),kept=this.keptLine({kept:'Kept on this device until you import it.',lost:'Import it or copy it before you leave.'},discard);
   const w=Drafts.writer({id:draft?.id||Drafts.newId('import'),draft,say:s=>kept.say(s),snap:()=>area.value.trim()?{kind:'import',workspace:repo().info().id,note:{text:area.value,deckId:deckSel.value,fileName}}:null});
   const shut=()=>{left=true;clearTimeout(timer);w.stop();this.dropEditor(dlg);},leave=()=>{if(left)return;const d=w.flush(true);shut();if(d)this.render();};dlg.leave=leave;dlg.draft=w;
   if(draft){area.value=draft.note.text;fileLabel.textContent=fileName;kept.show('As you left it, '+when(draft.at)+'.');}
   /* Tab parts the front of a line from its back (v0.9.170). Shift+Tab goes on leaving the box. */
   area.addEventListener('keydown',e=>{if(e.key!=='Tab'||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;e.preventDefault();document.execCommand('insertText',false,'\t');});
   area.oninput=()=>{w.changed();clearTimeout(timer);timer=setTimeout(check,150);};deckSel.onchange=()=>w.changed();
   input.onchange=async()=>{const f=input.files?.[0];if(!f)return;fileName=f.name;fileLabel.textContent=f.name;area.value=await f.text();w.changed();check();};
   const run=async()=>{check();if(!parsed?.notes.length)return;go.disabled=true;
    try{w.flush(true);this.lastText=await importText(area.value,{deckId:deckSel.value,fileName});this.lastResult=null;Drafts.finish(w.id,null,repo().flush());shut();this.view='decks';this.render();}catch(e){message.textContent=e.message||String(e);go.disabled=false;}};
   go.onclick=run;
   panel.append(h('div',{class:'ak-editor-head'},h('strong',{text:'Import text'}),h('button',{type:'button',class:'ak-close','aria-label':'Close',onclick:leave,text:'×'})),
    h('label',{},'Into deck',deckSel),
    h('p',{class:'ak-muted',text:'One note per line, in Anki’s text format, so the same file also imports in Anki. A line with {{c1::…}} becomes a cloze note; front, a tab, then the back becomes a Basic card. A #deck: line takes the notes to that deck. A note already here with the same text is updated, not added twice.'}),
    h('div',{class:'ak-text-file'},h('button',{type:'button',onclick:()=>input.click(),text:'Choose a file'}),input,fileLabel),
    h('label',{},'Notes (from the file, or pasted)',area),summary,kept.node,message,
    h('div',{class:'ak-editor-actions'},discard,h('span',{style:'flex:1'}),h('button',{type:'button',onclick:leave,text:'Close'}),go));
   dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();leave();}if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();run();}});
   this.editor=dlg;this.host.append(dlg);if(draft)check();area.focus();},
  textResultCard(r){const dismiss=h('button',{type:'button',onclick:()=>{this.lastText=null;this.render();},text:'Dismiss'});
   if(r.undone)return h('div',{class:'ak-card ak-result',role:'status'},h('p',{text:'The text import was undone.'}),h('div',{class:'ak-tools'},dismiss));
   const n=(k,w)=>k+' '+w+(k===1?'':'s'),lines=[r.added?`Added ${n(r.added,'note')} (${n(r.cards,'card')}) to ${r.decksUsed.join(', ')}.`:'No new notes.'];
   if(r.decks.length)lines.push((r.decks.length===1?'New deck: ':'New decks: ')+r.decks.join(', ')+'.');
   if(r.updated)lines.push(`${n(r.updated,'note')} already here took the extra or tags from the text; their cards keep their schedule.`);
   if(r.unchanged)lines.push(`${n(r.unchanged,'line')} matched a note already here and changed nothing.`);
   if(r.skipped.length)lines.push(`Skipped ${n(r.skipped.length,'line')}: `+r.skipped.slice(0,5).map(x=>'line '+x.line+' ('+x.reason+')').join(', ')+(r.skipped.length>5?', …':'')+'.');
   const undo=r.added||r.updated||r.decks.length?h('button',{type:'button',onclick:()=>{undoText(r);this.lastText={undone:true};this.render();},text:'Undo'}):null;
   return h('div',{class:'ak-card ak-result',role:'status'},h('h4',{text:'Import text'}),...lines.map(l=>h('p',{text:l})),h('div',{class:'ak-tools'},undo,dismiss));},
  study(deckId){this.deckId=deckId;Session.start(deckId);this.view='review';this.render();const area=this.host.querySelector('.ak-review');area?.focus({preventScroll:true});},
  /* Review: the card, reveal, the four answers with their intervals, undo, edit. */
  renderReview(body){const s=Session.active,m=model();if(!s){this.view='decks';return this.renderDecks(body);}
   const deck=m.deckById.get(s.rootId),c=Session.counts();
   const bar=h('div',{class:'ak-review-bar'},h('span',{class:'ak-deckname',text:deck?.name||''}),h('span',{class:'ak-counts'},h('b',{class:'ak-c-new'+(s.current?.queue===0?' ak-c-on':''),text:c.newCards}),h('b',{class:'ak-c-learn'+(s.current&&(s.current.queue===1||s.current.queue===3)?' ak-c-on':''),text:c.learning}),h('b',{class:'ak-c-review'+(s.current?.queue===2?' ak-c-on':''),text:c.review})),
    h('span',{class:'ak-review-tools'},h('button',{type:'button',disabled:!s.undo.length,onclick:()=>{if(Session.undo())this.render();},title:'Back to the previous card (Ctrl+Z)',text:'↶ Previous'}),s.current&&(!Sharing.is(s.current.id)||Sharing.editable(s.current.id))?h('button',{type:'button',onclick:()=>this.openEditor(s.current.noteId),title:'Edit this card (E)',text:'Edit'}):null,s.current?h('button',{type:'button',onclick:e=>this.moveMenu(e.currentTarget,s.current),title:Sharing.is(s.current.id)?'Move a copy of this card to your own deck (D)':'Move this card to another deck (D)','aria-haspopup':'dialog',text:Sharing.is(s.current.id)?'Copy':'Move'}):null,
     window.PersonalOSVoiceReview?h('button',{type:'button',class:PersonalOSVoiceReview.active?'ak-voice-on':'','aria-pressed':String(PersonalOSVoiceReview.active),onclick:()=>PersonalOSVoiceReview.toggle(),title:'Review by voice: the question is read, you answer aloud (V)',text:PersonalOSVoiceReview.active?'■ Voice':'🎧 Voice'}):null,
     h('button',{type:'button',onclick:()=>{window.PersonalOSVoiceReview?.stop();Session.end();this.view='decks';this.render();},text:'Decks'})));
   const watchers=Sharing.onScreen(s,true);if(watchers.length)bar.insertBefore(h('span',{class:'ak-share-seen',title:'They see this card and how you rate it. ⚙ beside the deck, to stop.',text:'👁 '+[...new Set(watchers.map(x=>x.other.name))].join(', ')+(watchers.length===1?' can watch':' can watch')}),bar.lastChild);
   body.append(bar);const voice=window.PersonalOSVoiceReview?.strip?.();
   const area=h('div',{class:'ak-review',tabIndex:0,'aria-label':'Review'});body.append(area);
   /* What the voice is doing and the answers stay together at the bottom, under the thumb (v0.9.150). */
   const dock=h('div',{class:'ak-dock'},voice);
   if(!s.current){if(voice)body.insertBefore(voice,area);const learnLater=s.queue.learning.length?s.queue.learning[0]:null;area.append(h('div',{class:'ak-done'},h('h3',{text:s.done?'Done for now':'Nothing due'}),h('p',{class:'ak-muted',text:s.done?`You answered ${s.done} card${s.done===1?'':'s'} in ${deck?.name||'this deck'}.`:`No cards are due in ${deck?.name||'this deck'} right now.`}),learnLater?h('p',{class:'ak-muted',text:'A learning card comes back at '+new Date(learnLater.due*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'.'}):null,h('button',{type:'button',onclick:()=>{Session.end();this.view='decks';this.render();},text:'Back to decks'})));return;}
   const card=s.current;area.append(...[window.PersonalOSVoiceReview?.mark?.(card),cardFace(m,card,s.side==='front'?'front':'back'),dock].filter(Boolean));
   if(s.side==='front'){dock.append(h('div',{class:'ak-answers'},h('button',{type:'button',class:'ak-primary ak-show',onclick:()=>this.reveal(),text:'Show answer'})));}
   else{const labels=Session.labels();const names=['Again','Hard','Good','Easy'],cls=['again','hard','good','easy'];
    dock.append(h('div',{class:'ak-answers ak-four'},...names.map((n,i)=>h('button',{type:'button',class:'ak-ans ak-'+cls[i],onclick:()=>this.answer(i+1),'aria-label':n+', '+labels[i]},h('small',{text:labels[i]}),h('span',{text:n})))));}
   const info=h('p',{class:'ak-cardinfo ak-muted',text:(card.queue===0?'New card':card.queue===2?`Review · interval ${K.ankiDaysLabel(card.ivl)} · ease ${(card.factor/10).toFixed(0)}% · ${card.reps} reviews`:card.queue===3?'Learning (later today or tomorrow)':'Learning')+(m.deckById.get(card.deckId)&&card.deckId!==s.rootId?' · '+m.deckById.get(card.deckId).name:'')});area.append(info);},
  reveal(){const s=Session.active;if(!s||!s.current||s.side!=='front')return;s.side='back';this.render();this.host.querySelector('.ak-review')?.focus({preventScroll:true});},
  answer(button){const s=Session.active;if(!s||!s.current||s.side!=='back')return;Session.answer(button);this.render();this.host.querySelector('.ak-review')?.focus({preventScroll:true});},
  keys(e){/* Undo in this tab is never the day's, which nobody would see (until v0.9.168 "Previous" by its keys also took back the last change of the day). */if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key))e.stopPropagation();
   if(this.view!=='review'||this.editor)return;if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;const s=Session.active;if(!s)return;
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(Session.undo())this.render();return;}
   if(e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.key===' '||e.key==='Enter'){e.preventDefault();if(s.side==='front')this.reveal();else this.answer(3);return;}
   if(/^[1-4]$/.test(e.key)&&s.side==='back'){e.preventDefault();this.answer(+e.key);return;}
   if(e.key.toLowerCase()==='e'&&s.current){e.preventDefault();this.openEditor(s.current.noteId);return;}
   if(e.key.toLowerCase()==='v'&&window.PersonalOSVoiceReview){e.preventDefault();PersonalOSVoiceReview.toggle();return;}
   if(e.key.toLowerCase()==='r'&&window.PersonalOSVoiceReview?.active){e.preventDefault();PersonalOSVoiceReview.again();return;}
   if(e.key.toLowerCase()==='d'&&s.current){e.preventDefault();const b=this.host.querySelector('.ak-review-tools button[title^="Move"]');if(b)this.moveMenu(b,s.current);}},
  /* Browse is src/anki-browse.js: it reads the collection and writes through these. */
  get forBrowse(){return {h,model,timing,write,Sharing,UI};},
  /* The editor: cloze text or image masks, deck, tags. Saving makes cards for new deletions.
     Nothing written here is lost by leaving (v0.9.166): it is kept on the device as it is written. Left without Save, a
     card takes its changes (with Undo) and a new card waits in Add as it was; only Discard drops it, with Undo.
     The tools and Save stay in sight while the card between them scrolls (v0.9.167). A new card saved leaves an empty
     editor for the next one, of the same type, with the same deck and tags.
     draft: one to go on with; blank: a new card beside the one that waits; like: the card just saved. copy: the card this
     new one is a copy of (v0.9.168), and row, its place in Browse, where the copy comes out of it. A copy nobody changed
     is not the owner's writing, so leaving it leaves nothing; changed, it waits in Add as any new card.
     It is a window (v0.9.169): the tabs, the schedule and the review behind it work while it is open. There is one: another
     card asked for takes it over, where it stands, once the first is kept; the same card asked for brings it forward. */
  openEditor(noteId,{draft=null,blank=false,like=null,copy=null,row=null}={}){if(Sharing.is(noteId)&&!Sharing.editable(noteId))return this.lookAt(noteId);const on=this.writer;if(on&&!on.gone&&!draft&&!blank&&!copy&&(noteId?on.noteId===noteId:!on.noteId&&!on.copy)){on.win.front();on.win.show();on.toText();return;}
   const place=on?.win.place();if(!like){this.closeEditor();this.closeWriter();}ensureBase();const m=model(),from=copy?m.notes.get(copy):null;if(copy&&!from)return;if(!draft&&!blank&&!copy)draft=this.drafts().find(d=>noteId?d.kind==='edit'&&d.noteId===noteId&&d.workspace===repo().info().id:d.kind==='new')||null;const first=[this.deckId,m.meta?.currentDeck].find(id=>id&&m.deckById.has(id)&&(!Sharing.is(id)||Sharing.editable(id))),home=noteId?Sharing.shareOf(noteId):null;
   const note=noteId?structuredClone(m.notes.get(noteId)):from?{kind:'cloze',text:'',extra:'',tags:[],...pickSaid(from)}:{kind:like?.kind||'cloze',text:'',extra:'',tags:like?.tags||[],deckId:like?.deckId||first||own(m)[0]?.id||'1',...(like?.occlude?{occlude:like.occlude}:{})};
   if(!note)return;const homed=n=>{if(!model().deckById.has(n.deckId))n.deckId=own(model())[0]?.id||'1';return n;};let base=draft?.base??(noteId?says(note):'');
   /* What the editor shows before anything is written: a missing deck or a doubled space in the tags is not the owner's change. */
   homed(note);const words=t=>t.split(/\s+/).filter(Boolean),asOpened=n=>says({...n,tags:words((n.tags||[]).join(' '))});let opened=noteId||copy?asOpened(note):'',seen=noteId?pickSaid(note):null;if(draft){Object.assign(note,pickSaid(draft.note));homed(note);}
   const dlg=h('div',{class:'ak-editor ak-writer',role:'dialog','aria-label':noteId?'Edit note':copy?'Duplicate note':'Add note',tabIndex:-1});
   const panel=h('div',{class:'ak-editor-panel'}),life=new AbortController();dlg.append(panel);
   const message=h('p',{class:'ak-error',role:'alert'});
   const deckSel=h('select',{'aria-label':'Deck'});/* A friend's deck is offered where they allow changes; a card stays with the person whose deck it is in. */
   let listed='';const listDecks=want=>{const list=model().decks.filter(d=>noteId?d.shared===(home||undefined)&&(!home||d.id===note.deckId):!d.shared||Sharing.editable(d.id)),key=JSON.stringify(list.map(d=>[d.id,d.name]));if(key===listed)return;listed=key;deckSel.replaceChildren(...list.map(d=>h('option',{value:d.id,selected:d.id===want,text:d.name})));};listDecks(note.deckId);
   const kindRow=noteId||copy?null:h('div',{class:'ak-kind',role:'radiogroup','aria-label':'Card type'},...[['cloze','Cloze','Words to fill in, with pictures if you like'],['occlusion','Image','A picture with parts hidden']].map(([k,l,why])=>h('label',{},h('input',{type:'radio',name:'ak-kind',value:k,'aria-label':l,checked:note.kind===k,onchange:()=>{note.kind=k;fields.replaceChildren(...kindFields());w.changed();}}),h('span',{},h('strong',{text:l}),h('small',{text:why})))));
   const tagsIn=h('input',{type:'text',value:(note.tags||[]).join(' '),placeholder:'tags, separated by spaces','aria-label':'Tags',oninput:()=>w.changed()});deckSel.onchange=()=>{error('');w.changed();};
   const fields=h('div',{class:'ak-fields'});
   /* Pictures added while this editor is open: shown at once, kept with the draft, and among the cards' images only when the note is saved. */
   const fresh=new Map(),coming=new Map(),show=(name,f)=>{fresh.set(name,{...f,url:URL.createObjectURL(new Blob([f.bytes],{type:f.type}))});return fresh.get(name).url;};
   const look=name=>{if(fresh.has(name))return fresh.get(name).url;if(!draft?.images?.includes(name))return imageUrl(name);if(!coming.has(name))coming.set(name,Drafts.image(name).then(f=>f?show(name,f):imageUrl(name),()=>null));return coming.get(name);};
   const add=async blob=>{const s=await Images.shrink(blob),name=Images.newName(s.ext);if(left)throw Error('The editor was closed.');show(name,s);await Drafts.keepImage({name,bytes:s.bytes,type:s.type}).catch(()=>{noRoom=true;});return name;};
   /* What is written, as a draft: null while it is what the card says, or while a new card is empty. */
   let left=false,saving=false,late=false,waiting=false,noRoom=false;const writtenIn=repo().info().id;
   const written=()=>({...pickSaid(note),deckId:deckSel.value||note.deckId,tags:words(tagsIn.value)});
   const snap=()=>{const n=written();if(noteId||copy?says(n)===opened:!(n.text||'').replace(/<br\s*\/?>/gi,'').trim()&&!(n.extra||'').trim()&&!n.image&&(!n.tags.length||like&&n.tags.join(' ')===like.tags.join(' ')))return null;
    return {kind:noteId?'edit':'new',workspace:writtenIn,...(noteId?{noteId,base}:{}),note:n,images:[...new Set([...(draft?.images||[]),...fresh.keys()])]};};
   const discard=h('button',{type:'button',class:'ak-discard',hidden:!draft,onclick:()=>this.toss(w,shut),text:'Discard'});
   const kept=this.keptLine({kept:noteId?'Kept on this device. Closing saves it in the card.':'Kept on this device. Closing leaves it in Add.',lost:'Save it or copy it before you leave.'},discard);
   const w=Drafts.writer({id:draft?.id||(noteId?'edit-'+noteId:Drafts.newId('new')),draft,snap,say:s=>kept.say(s==='kept'&&noRoom?'lost':s)});
   const end=()=>{left=true;dlg.gone=true;life.abort();win?.detach();w.stop();for(const f of fresh.values())URL.revokeObjectURL(f.url);},shut=()=>{end();this.dropEditor(dlg);};
   const busy=()=>boxes.some(b=>b.busy())||!!occl?.busy(),idle=()=>Promise.all([...boxes.map(b=>b.idle()),occl?.idle()]);
   const leave=()=>{if(left)return;
    /* A picture on its way in is waited for, a few seconds at most; what is written is kept already. */
    if(busy()&&!late){w.flush();if(!waiting){waiting=true;kept.show('Adding the picture…');Promise.race([idle(),new Promise(r=>setTimeout(r,8000))]).then(()=>{late=true;leave();});}return;}
    const d=w.flush(true),pictures=new Map(fresh);shut();if(saving||!d)return;
    if(noteId)this.settle(d,pictures);else{this.render();if(this.view!=='decks'||this.away())this.toast('Kept as you left it. It waits in Add.');}};
   let win=null;Object.assign(dlg,{leave,draft:w,noteId,copy,toText:()=>(dlg.querySelector('.ak-rich')||dlg).focus({preventScroll:true})});
   /* The decks or the card changed behind the window: moved or tagged in Browse, or by another device. What was not touched here follows
      it, so that Save does not put it back; what was written here stays, and Save decides as before. */
   /* Another workspace: what is written stays a draft of the one it was written in. */
   dlg.quit=()=>{if(left)return;w.flush(true);shut();};
   dlg.follow=()=>{if(left||saving)return;const chosen=deckSel.value;listDecks(chosen);if(!noteId){if(deckSel.value!==chosen)error('The deck was deleted. The card will go in '+(deckSel.selectedOptions[0]?.text||'your deck')+', or choose another one.');return;}const its=model().notes.get(noteId);const lost='This card was deleted. Save makes it again, as a new card.';if(!its){error(lost);return;}if(message.textContent===lost)error('');
    const was=seen,held=pickSaid(its);if(says(held)===says(was))return;const deck=was.deckId!==held.deckId&&deckSel.value===was.deckId&&model().deckById.has(held.deckId),tags=words((was.tags||[]).join(' ')).join(' ')===words(tagsIn.value).join(' ');
    if(deck)deckSel.value=note.deckId=held.deckId;
    if(tags){note.tags=[...(held.tags||[])];tagsIn.value=note.tags.join(' ');}
    /* Its words are those it was opened with: what is written here goes on from the card as it is now. */
    if(says({...held,deckId:was.deckId,tags:was.tags})===says(was)&&base===says(was)){base=says(held);opened=asOpened(homed(structuredClone(held)));seen=held;w.changed();}};
   const error=t=>{message.textContent=t;};
   const rich=(label,key,rows,placeholder,then)=>Images.field({label,rows,placeholder,value:note[key]||'',look,add,onError:error,onInput:v=>{note[key]=v;w.changed();then?.();}});
   const extraField=()=>rich('Extra','extra',2,'Paste or drop a picture here too.');
   /* The extra has its own image button, on both kinds of card (v0.9.163). */
   const extraRow=extra=>h('div',{class:'ak-field'},h('div',{class:'ak-field-head'},h('span',{text:'Extra (shown on the back)'}),h('button',{type:'button','aria-label':'Add image to Extra',onclick:()=>Images.pick(f=>extra.addAll(f)),text:'🖼 Add image'})),extra.node);
   let occl=null,boxes=[],cloze=()=>{};const tools=this.writingTools({boxes:()=>boxes,cloze:same=>cloze(same),signal:life.signal});
   const kindFields=()=>{occl=null;tools.kind(note.kind);if(note.kind==='occlusion'){occl=this.occlusionEditor(note,{look,add,error,changed:()=>w.changed()});const extra=extraField();boxes=[extra];return [occl.node,extraRow(extra)];}
    const text=rich('Text','text',6,'Text with {{c1::deletions}}. Select words and press the cloze button or Ctrl+Shift+C. Paste or drop a picture where it goes.',()=>preview()),extra=extraField();boxes=[text,extra];
    cloze=same=>{const nums=K.ankiClozeNumbers(text.value),n=same&&nums.length?nums[nums.length-1]:(nums.length?Math.max(...nums):0)+1;text.wrap('{{c'+n+'::','}}');};
    text.node.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='c'){e.preventDefault();cloze(e.altKey);}});
    const pv=h('div',{class:'ak-preview','aria-label':'Preview'});/* Each card this text makes, by its place: "Card 1", "Card 2". Where a deletion's own number is another one (c1 and c3), it is said too. */
    const many=h('div',{class:'ak-muted ak-preview-head'}),preview=()=>{pv.replaceChildren();const nums=K.ankiClozeNumbers(note.text||'');many.textContent=nums.length>1?nums.length+' cards. The front of each:':'Card (front):';if(!nums.length){pv.append(h('span',{class:'ak-muted',text:'No deletion yet.'}));return;}nums.forEach((n,i)=>{const row=h('div',{class:'ak-preview-card'});renderInto(row,K.ankiRenderCloze(note.text,n,'front'),look);pv.append(nums.length>1?this.numbered(i+1,row,n):row);});};
    setTimeout(preview,0);
    return [h('div',{class:'ak-field'},h('div',{class:'ak-field-head'},h('span',{text:'Text'}),h('button',{type:'button','aria-label':'Add image to Text',onclick:()=>Images.pick(f=>text.addAll(f)),title:'Add a picture to the text where the cursor is (or paste it, or drop it in the box)',text:'🖼 Add image'})),text.node),extraRow(extra),many,pv];};
   fields.append(...kindFields());
   const keep=async()=>{const used=imagesOf(note);for(const n of used)if(draft?.images?.includes(n))await look(n);const put=[...fresh].filter(([n])=>used.has(n)).map(([name,f])=>({name,bytes:f.bytes,type:f.type}));if(put.length)await Media.put(put);};
   /* The second click of a double click on Save falls on the next card's: nothing is written there yet. */
   const born=now(),save=async()=>{if(saving||left||like&&now()-born<700&&!snap())return;saving=true;try{await idle();note.deckId=deckSel.value;note.tags=tagsIn.value.split(/\s+/).filter(Boolean);if(note.kind==='occlusion'&&occl)await occl.commit(note);
    /* Save is the owner's word over whatever the card says now, also if the page goes before the disk has it. */
    if(noteId){const its=model().notes.get(noteId);if(its)base=says(its);}w.changed();w.flush(true);await keep();const theirs=Sharing.is(note.deckId),id=theirs?await Sharing.saveNote(note,noteId,fresh):saveNote(note,noteId);Drafts.finish(w.id,noteId||theirs?null:id,theirs?null:repo().flush());
     const n=(note.kind==='occlusion'?note.masks:K.ankiClozeNumbers(note.text)).length,deck=model().deckById.get(note.deckId)?.name||'your deck';
     /* A copy is made from the list and goes back to it, beside the card it came from. */
     if(copy)this.browse.twin={of:copy,id,fresh:true};
     if(noteId||left||copy){if(!left)shut();this.afterEdit(id);this.cheer(noteId?'edit':copy?'copy':'new',noteId?'Saved in '+deck:n+' new card'+(n===1?'':'s')+' in '+deck);return;}
     /* The next card's editor is there, with the cursor in it, before this one goes: a phone keeps its keyboard up only
        while a text box has the cursor. */
     const tall=dlg.offsetHeight,at=win.place();end();this.openEditor(null,{blank:true,like:{kind:note.kind,deckId:note.deckId,tags:[...note.tags],occlude:note.occlude,tall,at}});dlg.remove();this.afterEdit(id);this.cheer('new',n+' new card'+(n===1?'':'s')+' in '+deck);}
    catch(e){message.textContent=e.message||String(e);if(left){this.render();this.toast('Kept as a draft. '+message.textContent);}}finally{saving=false;}};
   /* A picture pasted or dropped beside the boxes still counts: into the image card, or at the cursor. */
   const loose=(e,dt)=>{if(e.defaultPrevented)return;const pics=e.type==='drop'?Images.files(dt):Images.picturesIn(dt),url=pics.length?'':Images.addressIn(dt);if(!pics.length&&!url)return;e.preventDefault();if(occl)occl.take(pics[0]||url);else boxes[0].addAll(pics.length?pics:[url]);};
   dlg.addEventListener('paste',e=>loose(e,e.clipboardData));dlg.addEventListener('dragover',e=>{if([...(e.dataTransfer?.types||[])].includes('Files'))e.preventDefault();});dlg.addEventListener('drop',e=>loose(e,e.dataTransfer));
   /* A press on Save or a tool must not take the cursor out of the text (nor close a phone's keyboard). */
   const hold=n=>{for(const t of ['pointerdown','mousedown'])n.addEventListener(t,e=>{if(e.target.closest('button'))e.preventDefault();});return n;};
   const inside=h('div',{class:'ak-writer-body'},
    /* A new card that waited: go on with it, or leave it waiting and write another. */
    draft?h('div',{class:'ak-left'},h('span',{class:'ak-muted',text:noteId?'Your changes from '+when(draft.at)+', not in the card yet'+(draft.why?'. '+draft.why:'.'):'As you left it, '+when(draft.at)+'.'}),noteId?null:h('button',{type:'button',onclick:()=>{leave();if(left)this.openEditor(null,{blank:true});},text:'Start another card'})):null,kindRow,h('label',{},'Deck',deckSel),fields,h('label',{},'Tags',tagsIn),noteId?PersonalOSAnkiBrowse.dates(h,m.notes.get(noteId)):null);
   if(copy)dlg.classList.add('ak-copy');const large=h('button',{type:'button',class:'ak-enlarge'}),head=h('div',{class:'ak-editor-head'},h('strong',{text:noteId?'Edit note':copy?'Duplicate':'Add note'}),copy?h('span',{class:'ak-copy-of'},'Copy of ',h('q',{text:this.draftText({kind:'new',note:from},70)})):null,h('span',{class:'ak-head-buttons'},hold(large),h('button',{type:'button',class:'ak-close','aria-label':'Close',onclick:leave,text:'×'})));
   panel.append(head,hold(tools.node),inside,
    hold(h('div',{class:'ak-writer-foot'},message,kept.node,h('div',{class:'ak-editor-actions'},noteId?h('button',{type:'button',class:'ak-danger',onclick:async()=>{const theirs=Sharing.byId(home);if(confirm(theirs?'Delete this note and its cards from '+theirs.other.name+'’s deck, for everyone, with their history?':'Delete this note and its cards, with their history?')){if(theirs){try{await Sharing.deleteNote(noteId);}catch(e){message.textContent=e.message||String(e);return;}}else{saving=true;deleteNote(noteId);}shut();Drafts.drop(w.id);this.afterEdit(null);}},text:'Delete'}):null,discard,h('span',{class:'ak-gap'}),h('button',{type:'button',class:'ak-primary',title:'Save (Ctrl+Enter)',onclick:save,text:'Save'})))));
   inside.addEventListener('focusin',e=>{if(e.target.matches('input,select'))e.target.scrollIntoView({block:'nearest'});});
   /* A phone on its side leaves a strip over the keyboard: the writing has it. */
   const placed=({keys,seen})=>{dlg.classList.toggle('ak-keys',keys);dlg.classList.toggle('ak-tight',keys&&seen<320);for(const b of boxes)b.follow();const at=document.activeElement;if(keys&&at?.tagName==='INPUT'&&inside.contains(at))at.scrollIntoView({block:'nearest'});};
   dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();/* First the colors, if they are open. */if(!tools.shut())leave();}if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();save();}
    /* Undo on a button of this window is not the day's undo. */if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key))e.stopPropagation();});
   /* A press anywhere on the window is a press into it: Escape then closes it, not something in the tab behind. */
   dlg.addEventListener('pointerdown',()=>{if(!dlg.contains(document.activeElement))dlg.focus({preventScroll:true});},true);
   /* On its side with the keyboard up a phone has no room for the title, and the × with it: it stands with the tools. */
   tools.node.append(h('button',{type:'button',class:'ak-tool ak-bar-close','aria-label':'Close',onclick:leave,text:'×'}));
   this.writer=dlg;if(!this.layer?.isConnected){this.layer=h('div',{class:'ak-shell ak-layer'});document.body.append(this.layer);}this.layer.append(dlg);
   win=dlg.win=this.standing(dlg,panel,head,large,{like,place:like?.at||place,placed});if(copy)this.comeOut(row,dlg,panel);(note.kind==='cloze'&&panel.querySelector('.ak-rich')||dlg).focus({preventScroll:true});},
  /* One of several cards, with its number in sight beside it. */
  numbered(at,card,n=at){return h('div',{class:'ak-preview-one',role:'group','aria-label':'Card '+at},h('div',{class:'ak-preview-no'},h('strong',{text:'Card '+at}),n===at?null:h('small',{text:'c'+n})),card);},
  /* Where the editor stands (v0.9.169, the owner's choices of 2026-12-31): a window (src/note-window.js) that its title moves
     and its edges and corners resize, with a button for all the room under the tabs; on a phone a sheet from the bottom. Each
     device keeps the place and the size, because the next card's editor is a new window. Until it is moved it stands in the
     middle under the tabs, as tall as what is in it, and the next card's is as tall as the last, so Save stays under the
     pointer. */
  standing(dlg,panel,head,button,{like,place,placed}){const KEY='pos:anki:editor-size',keep=now=>{try{localStorage.setItem(KEY,JSON.stringify(now));}catch{}};
   const usual=()=>{const width=Math.min(720,innerWidth-24);return {left:(innerWidth-width)/2,top:Stage2NoteWindow.roof(),width,height:null};};
   let at=place;if(!at)try{at=JSON.parse(localStorage.getItem(KEY)||'null');/* Until v0.9.168 a size alone. */if(at?.w)at={box:{...usual(),left:(innerWidth-at.w)/2,width:at.w,height:at.h},big:at.big};}catch{}
   const icon=big=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 20 20');s.setAttribute('aria-hidden','true');s.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="'+(big?'M8.5 3.5v5h-5M11.5 16.5v-5h5M8.5 8.5 3 3M11.5 11.5 17 17':'M12 3.5h4.5V8M8 16.5H3.5V12M16.5 3.5 11.5 8.5M3.5 16.5l5-5')+'"/>';return s;};
   let win=null,shown=null;const look=info=>{const sized=dlg.dataset.mode==='window'&&dlg.style.height!=='auto',big=!!win?.big;panel.classList.toggle('ak-sized',sized);if(sized)panel.style.setProperty('--ak-h',dlg.offsetHeight+'px');
    if(big!==shown){shown=big;const label=big?'Make the window smaller':'Enlarge the window';button.setAttribute('aria-label',label);button.title=label;button.replaceChildren(icon(big));}placed(info);};
   win=Stage2NoteWindow.attach(dlg,head,at,{usual,placed:look,moved:keep});win.least=like?.tall||0;button.onclick=()=>{win.big=!win.big;win.apply();keep(win.place());};
   if(place)win.apply();else win.show();return win;},
  /* A copy is seen to be one: it comes out of its card's row as a second sheet, and grows into the editor. The editor is
     there from the first moment, so what is typed meanwhile is not lost. */
  comeOut(row,dlg,panel){if(!row||!panel.animate||matchMedia('(prefers-reduced-motion:reduce)').matches)return;const a=row.getBoundingClientRect(),b=panel.getBoundingClientRect(),sheet=row.cloneNode(true);
   sheet.inert=true;sheet.setAttribute('aria-hidden','true');sheet.classList.add('ak-sheet');sheet.style.cssText=`left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;this.layer.append(sheet);
   const x=b.left+b.width/2-(a.left+a.width/2),y=b.top+b.height/2-(a.top+a.height/2);
   sheet.animate([{transform:'none',opacity:1,easing:'cubic-bezier(.2,.8,.3,1)'},{transform:'translate(22px,20px) rotate(.8deg)',opacity:1,offset:.5,easing:'ease-in'},{transform:`translate(${x}px,${y}px) scale(${b.width/a.width},1.6)`,opacity:0}],{duration:620}).finished.catch(()=>{}).then(()=>sheet.remove());
   panel.animate([{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'none'}],{duration:260,delay:360,easing:'ease-out',fill:'backwards'});},
  /* A card was saved, said large in the middle of what is seen, and gone by itself. It takes no click and no cursor; whoever
     goes on writing or pressing sees it go sooner. */
  cheer(kind,fact){const list=CHEERS[kind],at=(this.cheers??={})[kind]=((this.cheers[kind]??Math.floor(Math.random()*list.length))+1)%list.length,view=window.visualViewport,born=now();this.cheering?.();for(const n of document.querySelectorAll('.ak-cheer'))n.remove();
   const tick=document.createElementNS('http://www.w3.org/2000/svg','svg');tick.setAttribute('viewBox','0 0 40 40');tick.setAttribute('aria-hidden','true');tick.innerHTML='<circle cx="20" cy="20" r="18"/><path d="M12 20.5l5.5 5.5L28.5 14.5"/>';
   const node=h('div',{class:'ak-cheer',role:'status'},tick,h('strong',{text:list[at]}),h('span',{text:fact}));node.style.top=(view?view.offsetTop+view.height*.42:innerHeight*.42)+'px';document.body.append(node);
   let timer=setTimeout(()=>leave(),2200);const life=new AbortController(),leave=()=>{clearTimeout(timer);life.abort();node.classList.add('ak-cheer-out');setTimeout(()=>node.remove(),320);if(this.cheering===gone)this.cheering=null;},gone=()=>{clearTimeout(timer);life.abort();node.remove();};this.cheering=gone;
   const sooner=()=>{clearTimeout(timer);timer=setTimeout(leave,Math.max(0,800-(now()-born)));};for(const e of ['beforeinput','pointerdown'])document.addEventListener(e,sooner,{capture:true,signal:life.signal});},
  /* The bar of tools over the text: the deletions, then what any text editor has. It works on the box the cursor is in, or
     was in last. The colors read on white and on the dark theme alike: a highlight is a veil over whatever is behind. */
  writingTools({boxes,cloze,signal}){const DARK=[['Red','#d64541'],['Orange','#c06810'],['Green','#18885c'],['Blue','#2f74d0'],['Purple','#8e5cd6']],VEIL=[['Yellow','rgba(255, 213, 0, 0.4)'],['Green','rgba(46, 204, 113, 0.35)'],['Blue','rgba(45, 127, 249, 0.3)'],['Pink','rgba(255, 92, 160, 0.35)']];
   let last=null,open=null;const states=new Map(),box=()=>{const all=boxes();return last=all.find(b=>b.node===document.activeElement)||(all.includes(last)?last:all[0]);};
   const mac=/Mac|iPhone|iPad/.test(navigator.platform||''),key=k=>' ('+(mac?'⌘':'Ctrl+')+k+')';
   const icon=d=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 20 20');s.setAttribute('aria-hidden','true');s.innerHTML=d;return s;};
   const tool=(label,run,face,extra={})=>h('button',{type:'button',class:'ak-tool','aria-label':label,title:label+(extra.key||''),onclick:run,...extra.attrs},face);
   const does=(label,command,face,k)=>{const b=tool(label,()=>{shutMenu();box()?.format(command);mark();},face,{key:k,attrs:{'aria-pressed':'false'}});states.set(b,command);return b;};
   const toggles=[does('Bold','bold',h('b',{text:'B'}),key('B')),does('Italic','italic',h('i',{text:'I'}),key('I')),does('Underline','underline',h('u',{text:'U'}),key('U')),
    does('Bulleted list','insertUnorderedList',icon('<g fill="currentColor"><circle cx="3.5" cy="5" r="1.6"/><circle cx="3.5" cy="10" r="1.6"/><circle cx="3.5" cy="15" r="1.6"/></g><path d="M8 5h9M8 10h9M8 15h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),key('Shift+8')),
    does('Numbered list','insertOrderedList',icon('<g fill="currentColor" font-size="7.5" font-weight="600" font-family="system-ui,sans-serif"><text x="1" y="7.4">1</text><text x="1" y="17.4">2</text></g><path d="M8 5h9M8 10h9M8 15h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),key('Shift+7'))];
   const shutMenu=()=>{if(!open)return false;open.menu.remove();open.button.setAttribute('aria-expanded','false');open=null;return true;};
   const palette=(label,command,colors,none,face)=>{const b=tool(label,()=>{const was=open?.button===b;shutMenu();if(was)return;
     const put=v=>()=>{shutMenu();const x=box();x?.format(command,v??(command==='foreColor'?getComputedStyle(x.node).color:'transparent'),true);mark();};
     const menu=h('div',{class:'ak-swatches',role:'group','aria-label':label},...colors.map(([name,c])=>h('button',{type:'button',class:'ak-swatch','aria-label':name,title:name,style:command==='foreColor'?'color:'+c:'background-image:linear-gradient('+c+','+c+')',onclick:put(c),text:'A'})),h('button',{type:'button',class:'ak-no-color',onclick:put(null),text:none}));
     open={menu,button:b};b.setAttribute('aria-expanded','true');node.append(menu);menu.style.left=Math.max(8,Math.min(b.offsetLeft,node.clientWidth-menu.offsetWidth-8))+'px';},face,{attrs:{'aria-expanded':'false'}});return b;};
   const clozes=[tool('[…] New cloze',()=>{shutMenu();cloze(false);},h('span',{},'[…]',h('sup',{text:'+'})),{key:key('Shift+C')}),tool('[…] Same cloze',()=>{shutMenu();cloze(true);},h('span',{text:'[…]'}),{key:key('Shift+Alt+C')})];for(const c of clozes)c.classList.add('ak-tool-wide');clozes[0].append(h('span',{class:'ak-wide-only',text:'New'}));clozes[1].append(h('span',{class:'ak-wide-only',text:'Same'}));
   const node=h('div',{class:'ak-bar',role:'toolbar','aria-label':'Writing tools'},...clozes,h('span',{class:'ak-bar-line'}),...toggles,
    palette('Highlight','hiliteColor',VEIL,'No highlight',h('span',{class:'ak-face-mark',text:'A'})),palette('Text color','foreColor',DARK,'Usual color',h('span',{class:'ak-face-color',text:'A'})),
    tool('Clear formatting',()=>{shutMenu();box()?.format('removeFormat');mark();},icon('<path d="M4 4h11M9.5 4 7.5 16M12.5 11.5l5 5M17.5 11.5l-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/>'),{key:key('\\')}));
   const mark=()=>{const b=box();for(const [t,command] of states)t.setAttribute('aria-pressed',String(!!b?.on(command)));};
   document.addEventListener('selectionchange',mark,{signal});document.addEventListener('pointerdown',e=>{if(open&&!open.menu.contains(e.target)&&!open.button.contains(e.target))shutMenu();},{signal,capture:true});
   return {node,shut:shutMenu,kind(k){for(const c of clozes)c.hidden=k==='occlusion';node.querySelector('.ak-bar-line').hidden=k==='occlusion';}};},
  /* Closing from anywhere goes through what the editor does when it is left, so no way out can lose the writing. */
  closeEditor(){const e=this.editor;if(e?.leave)e.leave();else this.dropEditor(e);},
  closeWriter(){this.writer?.leave();},
  /* The review has its keys back, unless the cursor is somewhere else by now. */
  dropEditor(dlg){const at=document.activeElement,mine=!at||at===document.body||!!dlg?.contains(at);dlg?.remove();if(this.writer===dlg)this.writer=null;if(this.editor===dlg||!dlg)this.editor=null;if(mine)this.host.querySelector('.ak-review')?.focus({preventScroll:true});},
  /* Whether this tab is out of sight, the card being written over another one. */
  away(){return !stage2Workspaces.isActive('anki');},
  afterEdit(id){if(this.view==='review'&&Session.active){Session.refresh();}this.render();},
  /* Image occlusion: an image and masks drawn by dragging. Tap a mask to remove it. */
  occlusionEditor(note,{look,add,error,changed}){const stage=h('div',{class:'ak-occlusion ak-occlusion-edit'}),img=h('img',{alt:'',draggable:false});stage.append(img);
   const masks=note.masks?note.masks.filter(x=>x.shape!=='pending').map(x=>({...x})):[];
   const empty=h('div',{class:'ak-drop-here'},h('p',{text:'Paste a picture, drop it here, or'}),h('button',{type:'button',onclick:()=>choose(),text:'🖼 Choose image'}));
   const show=async()=>{const has=!!note.image;empty.hidden=has;stage.hidden=!has;again.hidden=!has;if(!has)return;const u=await look(note.image);if(u)img.src=u;else error('This card’s image is not on this device.');};
   const take=async what=>{error('');stage.classList.add('ak-rich-adding');try{note.image=await add(typeof what==='string'?await Images.fetched(what):what);changed();await show();}catch(e){error(e.message||String(e));}finally{stage.classList.remove('ak-rich-adding');}};
   let busy=Promise.resolve(),jobs=0;const taking=what=>{jobs++;busy=busy.then(()=>take(what)).finally(()=>{jobs--;});return busy;},choose=()=>Images.pick(f=>taking(f[0]));
   /* A phone pastes only into a text box, so there is a button that reads what was copied. */
   const paste=h('button',{type:'button',hidden:!navigator.clipboard?.read,onclick:async()=>{try{for(const item of await navigator.clipboard.read()){const t=item.types.find(x=>x.startsWith('image/'));if(t){taking(await item.getType(t));return;}}error('No picture was copied.');}catch{error('The copied picture could not be read. Allow pasting, or choose the image.');}},text:'📋 Paste image'});empty.append(paste);
   const again=h('div',{class:'ak-cloze-tools'},h('button',{type:'button',onclick:()=>choose(),text:'🖼 Another image'}));
   const draw=()=>{for(const el of stage.querySelectorAll('.ak-mask'))el.remove();masks.forEach((mk,i)=>{stage.append(h('div',{class:'ak-mask ak-mask-edit',style:`left:${mk.x*100}%;top:${mk.y*100}%;width:${mk.w*100}%;height:${mk.h*100}%`,title:'Mask '+mk.n+' · tap to remove',onclick:e=>{e.stopPropagation();masks.splice(i,1);masks.forEach((x,j)=>x.n=j+1);draw();tell();}},h('span',{text:mk.n})));});};
   let start=null,box=null;const pos=e=>{const r=img.getBoundingClientRect();const p=e.touches?e.touches[0]:e;return {x:Math.min(1,Math.max(0,(p.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(p.clientY-r.top)/r.height))};};
   const down=e=>{if(!img.src||e.target.closest('.ak-mask'))return;e.preventDefault();start=pos(e);box=h('div',{class:'ak-mask ak-mask-drawing'});stage.append(box);};
   const move=e=>{if(!start)return;e.preventDefault();const p=pos(e);const x=Math.min(start.x,p.x),y=Math.min(start.y,p.y),w=Math.abs(p.x-start.x),hh=Math.abs(p.y-start.y);box.style.cssText=`left:${x*100}%;top:${y*100}%;width:${w*100}%;height:${hh*100}%`;box._m={x,y,w,h:hh};};
   const up=e=>{if(!start)return;const mk=box._m;box.remove();box=null;start=null;if(mk&&mk.w>0.01&&mk.h>0.01){masks.push({n:masks.length+1,shape:'rect',...mk});draw();tell();}};
   stage.addEventListener('mousedown',down);stage.addEventListener('mousemove',move);addEventListener('mouseup',up);stage.addEventListener('touchstart',down,{passive:false});stage.addEventListener('touchmove',move,{passive:false});stage.addEventListener('touchend',up);
   draw();
   const mode=h('select',{'aria-label':'What the front hides'},h('option',{value:'all',selected:note.occlude!=='one',text:'Hide all masks, guess one'}),h('option',{value:'one',selected:note.occlude==='one',text:'Hide one mask, see the others'}));mode.onchange=()=>tell();
   const tell=()=>{note.masks=masks.map((x,i)=>({...x,n:i+1}));note.occlude=mode.value;changed();};
   const node=h('div',{class:'ak-fields'},empty,h('p',{class:'ak-muted',text:'Drag on the image to hide a part. Each hidden part is one card; tap one to remove it.'}),stage,again,h('label',{},'Front',mode));
   show();
   return {node,take:taking,idle:()=>busy,busy:()=>jobs>0,async commit(n){await busy;if(!n.image)throw Error('Choose an image.');n.masks=masks.map((x,i)=>({...x,n:i+1}));n.occlude=mode.value;}};},
  /* The gear beside a deck: Rename, Options, Export, Delete, as in Anki. */
  deckMenu(anchor,deck){this.closeMenu();const menu=h('div',{class:'ak-menu',role:'menu','aria-label':'Actions for '+deck.name});
   const item=(label,fn,cls)=>menu.append(h('button',{type:'button',role:'menuitem',class:cls||'',onclick:()=>{this.closeMenu();fn();},text:label}));
   if(deck.shared){item('Sharing',()=>Sharing.friendDialog(deck.shared));if(Sharing.studyable(deck.id)){item('Options',()=>this.optionsDialog(deck));item('Reset',()=>this.resetDeckDialog(deck));}}else{
   item('Share',()=>Sharing.shareDialog(deck));item('Rename',()=>this.renameDeckDialog(deck));item('Options',()=>this.optionsDialog(deck));item('Export',()=>this.exportDeckNow(deck));item('Reset',()=>this.resetDeckDialog(deck));item('Delete',()=>this.deleteDeckDialog(deck),'ak-danger');}
   const r=anchor.getBoundingClientRect();menu.style.top=(r.bottom+window.scrollY+4)+'px';menu.style.left=Math.max(8,r.right+window.scrollX-160)+'px';document.body.append(menu);this.menu=menu;
   const close=e=>{if(!menu.contains(e.target))this.closeMenu();};setTimeout(()=>{document.addEventListener('pointerdown',close,{once:true});},0);menu.addEventListener('keydown',e=>{if(e.key==='Escape'){this.closeMenu();anchor.focus();}});menu.querySelector('button').focus();},
  closeMenu(){this.menu?.remove();this.menu=null;},
  /* Move the card on screen to another deck: a small list of decks under the Move button. */
  moveMenu(anchor,card){this.closeMenu();const theirs=Sharing.is(card.id),m=model(),from=m.deckById.get(card.deckId);const menu=h('div',{class:'ak-menu ak-move',role:'dialog','aria-label':theirs?'Copy this card to my deck':'Move this card to a deck'});
   menu.append(h('p',{class:'ak-muted',text:theirs?'A copy in your own deck, with your progress on it. The shared one is not asked any more while you keep the copy.':'Now in '+(from?.name||'?')}));if(theirs)menu.style.maxWidth='300px';const sel=h('select',{'aria-label':'Deck to move to',size:Math.min(8,Math.max(3,own(m).length))});
   for(const d of own(m))sel.append(h('option',{value:d.id,disabled:d.id===card.deckId,selected:d.id===card.deckId,text:d.name}));
   const go=async()=>{const to=sel.value;if(!to||to===card.deckId)return;this.closeMenu();if(theirs){try{await copyShared(card.noteId,to);if(Session.active)Session.refresh();this.closeEditor();this.render();this.toast('Copied to '+model().deckById.get(to).name+'.');}catch(e){this.toast(e.message||String(e));}return;}if(moveCard(card.id,to)){Session.moved(card.id);this.render();this.host.querySelector('.ak-review')?.focus({preventScroll:true});}};
   sel.addEventListener('dblclick',go);sel.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
   menu.append(sel,h('div',{class:'ak-editor-actions'},h('button',{type:'button',onclick:()=>{this.closeMenu();anchor.focus();},text:'Cancel'}),h('button',{type:'button',class:'ak-primary',onclick:go,text:theirs?'Copy':'Move'})));
   const r=anchor.getBoundingClientRect();menu.style.top=(r.bottom+window.scrollY+4)+'px';menu.style.left=Math.max(8,Math.min(r.left+window.scrollX,window.innerWidth-280))+'px';document.body.append(menu);this.menu=menu;
   const close=e=>{if(!menu.contains(e.target))this.closeMenu();};setTimeout(()=>{document.addEventListener('pointerdown',close,{once:true});},0);menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.closeMenu();anchor.focus();}});sel.focus();},
  renameDeckDialog(deck){const name=prompt('Rename "'+deck.name+'" (use :: for a subdeck; subdecks follow)',deck.name);if(name==null||name.trim()===deck.name)return;try{renameDeck(deck.id,name);this.render();}catch(e){alert(e.message);}},
  dialog(title,...body){const dlg=h('div',{class:'ak-editor',role:'dialog','aria-modal':'true','aria-label':title,tabIndex:-1}),panel=h('div',{class:'ak-editor-panel'},h('div',{class:'ak-editor-head'},h('strong',{text:title}),h('button',{type:'button',class:'ak-close','aria-label':'Close',onclick:()=>{this.closeEditor();this.render();},text:'×'})),...body);dlg.append(panel);
   dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.closeEditor();this.render();}});this.closeEditor();this.editor=dlg;this.host.append(dlg);dlg.focus();return dlg;},
  /* A card of a friend's deck that only they change: seen, and copied into one's own deck. */
  lookAt(noteId){const m=model(),note=m.notes.get(noteId),cards=m.cardsByNote.get(noteId)||[];if(!note||!cards.length)return;const deck=m.deckById.get(cards[0].deckId);
   const copy=h('button',{type:'button',class:'ak-primary',onclick:()=>this.moveMenu(copy,cards[0]),text:'Copy to my deck'});
   this.dialog(deck?.name||'Shared card',...cards.slice(0,20).map((c,i)=>{const row=h('div',{class:'ak-preview-card'},cardFace(m,c,'back'));return cards.length>1?this.numbered(i+1,row):row;}),h('p',{class:'ak-muted',text:(note.tags||[]).length?'Tags: '+note.tags.join(' '):'No tag'}),PersonalOSAnkiBrowse.dates(h,note),h('div',{class:'ak-editor-actions'},h('span',{class:'ak-muted',style:'flex:1',text:'Only '+(Sharing.byId(deck?.shared)?.other.name||'its owner')+' can change this card.'}),copy));},
  watch(id){Session.end();this.watching=id;this.view='watch';this.render();},
  /* A friend's progress or the card they are on: only what shows it is drawn again. */
  noticed(id){if(!this.host||this.editor||!stage2Workspaces.isActive('anki'))return;if(this.view==='watch'){if(this.watching===id)this.render();return;}const s=Sharing.byId(id);if(s)for(const n of this.host.querySelectorAll('.ak-share-line'))if(n.dataset.share===id)n.replaceWith(Sharing.line(s));},
  /* Reset: the deck's cards become new again (Anki's Forget), history kept; counts optional. */
  resetDeckDialog(deck){const m=model(),ids=new Set(subtree(m,deck).map(d=>d.id)),n=m.cards.filter(c=>ids.has(c.deckId)).length;
   const dlg=h('div',{class:'ak-editor',role:'dialog','aria-modal':'true','aria-label':'Reset '+deck.name,tabIndex:-1}),panel=h('div',{class:'ak-editor-panel'});dlg.append(panel);
   const counts=h('input',{type:'checkbox'});
   panel.append(h('div',{class:'ak-editor-head'},h('strong',{text:'Reset · '+deck.name}),h('button',{type:'button',class:'ak-close','aria-label':'Close',onclick:()=>this.closeEditor(),text:'×'})),
    h('p',{text:`All ${n} card${n===1?'':'s'} in this deck${ids.size>1?' and its subdecks':''} become new again, in their original order, as if never studied. Their review history is kept, and a reset is written in it.`}),
    h('label',{class:'ak-kind'},counts,' Also reset the counts of reviews and lapses'),
    h('div',{class:'ak-editor-actions'},h('span',{style:'flex:1'}),h('button',{type:'button',onclick:()=>this.closeEditor(),text:'Cancel'}),h('button',{type:'button',class:'ak-primary',onclick:()=>{const k=resetDeck(deck.id,{resetCounts:counts.checked});this.closeEditor();if(Session.active)Session.refresh();this.render();this.toast(`${k} card${k===1?'':'s'} reset in ${deck.name}.`);},text:'Reset deck'})));
   dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.closeEditor();}});this.editor=dlg;this.host.append(dlg);panel.querySelector('.ak-primary').focus();},
  toast(text,action){const away=this.away()&&!!this.layer;/* Said where it is seen: over another tab, at the bottom of the screen. */if(away)for(const n of this.layer.querySelectorAll('.ak-afar'))n.remove();
   const t=h('div',{class:'ak-card '+(away?'ak-afar':'ak-said')+(action?' ak-toast':''),role:'status'},h('span',{text}),action?h('button',{type:'button',onclick:()=>{t.remove();action.run();},text:action.label}):null);if(away)this.layer.append(t);else this.host.querySelector('.ak-body')?.prepend(t);setTimeout(()=>t.remove(),action?14000:6000);},
  deleteDeckDialog(deck){const m=model(),decks=subtree(m,deck),ids=new Set(decks.map(d=>d.id)),n=m.cards.filter(c=>ids.has(c.deckId)).length;
   const people=Sharing.people(deck.id);
   if(own(m).length===decks.length){alert('The last deck cannot be deleted.');return;}
   if(!confirm('Delete "'+deck.name+'"'+(decks.length>1?' and its '+(decks.length-1)+' subdeck'+(decks.length>2?'s':''):'')+' with '+n+' card'+(n===1?'':'s')+' and their history? This cannot be undone.'+(people.length?' '+people.map(p=>p.other.name).join(', ')+' will lose it too.':'')))return;
   for(const p of people)Sharing.end(p.id).catch(()=>{});deleteDeck(deck.id);if(this.deckId===deck.id)this.deckId=null;this.render();},
  async exportDeckNow(deck){const status=h('div',{class:'ak-card',role:'status',text:'Exporting '+deck.name+'…'});this.host.querySelector('.ak-body')?.prepend(status);
   try{const r=await exportDeck(deck.id,t=>{status.textContent=t;});const url=URL.createObjectURL(r.blob),a=h('a',{href:url,download:r.name,text:'Download '+r.name});a.click();
    status.replaceChildren(h('p',{text:`Exported ${r.notes} notes and ${r.cards} cards with their history, ${r.media} media file${r.media===1?'':'s'}`+(r.missing?` (${r.missing} not on this device)`:'')+'. Import it in Anki with "Import any learning progress" ticked.'}),a,h('button',{type:'button',onclick:()=>{status.remove();URL.revokeObjectURL(url);},text:'Dismiss'}));}
   catch(e){status.textContent='Export failed: '+(e.message||e);}},
  /* Deck options: the preset the deck uses (shared with the decks that use it), its values, or a new preset. */
  optionsDialog(deck){const m=model();let presetId=deck.presetId;const shared=deck.shared&&Sharing.preset(deck.shared);const dlg=h('div',{class:'ak-editor',role:'dialog','aria-modal':'true','aria-label':'Options for '+deck.name,tabIndex:-1}),panel=h('div',{class:'ak-editor-panel'});dlg.append(panel);
   const fields=[['newPerDay','New cards per day','int'],['reviewsPerDay','Maximum reviews per day','int'],['learnSteps','Learning steps (minutes, e.g. 1 10)','steps'],['relearnSteps','Relearning steps (minutes)','steps'],['gradGood','Graduating interval (days)','int'],['gradEasy','Easy interval (days)','int'],['initialEase','Starting ease (2.5)','float'],['easyMult','Easy bonus (1.3)','float'],['intervalMult','Interval modifier (1.0)','float'],['hardMult','Hard interval (1.2)','float'],['maxInterval','Maximum interval (days)','int'],['lapseMult','New interval after a lapse (0 to 1)','float'],['minLapseInterval','Minimum interval after a lapse (days)','int'],['leechThreshold','Leech threshold (lapses)','int']];
   const form=h('div',{class:'ak-fields'}),message=h('p',{class:'ak-error',role:'alert'}),sel=h('select',{'aria-label':'Preset'});
   const inputs=new Map();const fill=()=>{const p=m.presets.get(presetId)||{...K.ANKI_DEFAULT_PRESET};form.replaceChildren();inputs.clear();const users=m.decks.filter(d=>d.presetId===presetId).length;
    form.append(h('p',{class:'ak-muted',text:shared?'Yours alone, for this shared deck.':'Used by '+users+' deck'+(users===1?'':'s')+'. Changing a value changes it for all of them.'}));
    for(const [key,label,kind] of fields){const inp=h('input',{type:'text',inputmode:kind==='steps'?'text':'decimal','aria-label':label,value:kind==='steps'?(p[key]||[]).join(' '):String(p[key]??'')});inputs.set(key,[inp,kind]);form.append(h('label',{},label,inp));}
    form.append(h('label',{},'How new cards mix with reviews',(()=>{const s=h('select',{'aria-label':'New card mix'});for(const [v,t] of [[0,'Mixed with reviews'],[1,'After reviews'],[2,'Before reviews']])s.append(h('option',{value:String(v),selected:(p.newMix||0)===v,text:t}));inputs.set('newMix',[s,'int']);return s;})()));};
   const refreshSel=()=>{sel.replaceChildren();for(const p of model().presets.values())if(!Sharing.is(p.id)||p.id===shared)sel.append(h('option',{value:p.id,selected:p.id===presetId,text:p.name}));};refreshSel();sel.onchange=()=>{presetId=sel.value;fill();};
   const save=()=>{try{const out={};for(const [key,[inp,kind]] of inputs){const v=inp.value.trim();if(kind==='steps'){const steps=v.split(/[\s,]+/).filter(Boolean).map(Number);if(steps.some(x=>!(x>0)))throw Error('Steps are positive numbers of minutes.');out[key]=steps;}else{const n=Number(v);if(!Number.isFinite(n)||n<0)throw Error('"'+inp.getAttribute('aria-label')+'" needs a number.');out[key]=kind==='int'?Math.round(n):n;}}
     if(out.maxInterval<1)throw Error('The maximum interval is at least 1 day.');if(shared)savePreset(shared,{...out,name:deck.name});else savePreset(presetId,out);if(!shared&&deck.presetId!==presetId)setDeckPreset(deck.id,presetId);this.closeEditor();this.render();}catch(e){message.textContent=e.message;}};
   const addPreset=()=>{const name=prompt('Name of the new preset (a copy of the current one)');if(!name)return;const id=String(now());const p=m.presets.get(presetId)||K.ANKI_DEFAULT_PRESET;write({['preset:'+id]:{...strip(p),name:name.trim()}},[],{now:true});m.presets.set(id,{...p,id,name:name.trim()});presetId=id;refreshSel();fill();};
   fill();
   panel.append(h('div',{class:'ak-editor-head'},h('strong',{text:'Options · '+deck.name}),h('button',{type:'button',class:'ak-close','aria-label':'Close',onclick:()=>this.closeEditor(),text:'×'})),
    h('label',{},'Preset',h('div',{class:'ak-cloze-tools'},sel,shared?null:h('button',{type:'button',onclick:addPreset,text:'New preset'}))),form,message,
    h('div',{class:'ak-editor-actions'},h('span',{style:'flex:1'}),h('button',{type:'button',onclick:()=>this.closeEditor(),text:'Cancel'}),h('button',{type:'button',class:'ak-primary',onclick:save,text:'Save'})));
   dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();this.closeEditor();}});this.editor=dlg;this.host.append(dlg);sel.focus();},
  deckDialog(){const name=prompt('Deck name (use :: for a subdeck, like "Languages::Greek")');if(!name)return;const id=String(now());ensureBase();write({['deck:'+id]:{name:name.trim(),presetId:'1',description:'',created:now()}},[],{now:true});this.render();}};

 /* The images the notes name, those of the cards due first at the front: what the owner's devices share. */
 function wantedImages(){const m=model(),t=timing(m),soon=[],rest=[];const due=c=>c.queue===1||c.queue===2&&c.due<=t.daysElapsed+2||c.queue===3;
  const cardsPage=!!document.querySelector('meta[name=cards-build]'),notes=cardsPage?Sharing.sharedImages().map(id=>m.notes.get(id)).filter(Boolean):[...m.notes.values()].filter(n=>!Sharing.is(n.id));
  for(const n of notes){const names=[...(n.kind==='occlusion'&&n.image&&!/^(https?:|data:)/.test(n.image)?[n.image]:[]),...(/<img/i.test(n.text||'')?Images.names(n.text):[]),...(/<img/i.test(n.extra||'')?Images.names(n.extra):[])];
   if(names.length)((m.cardsByNote.get(n.id)||[]).some(due)?soon:rest).push(...names);}
  return [...soon,...rest];}

 /* The model changed from outside this screen (sync, another tab, a friend): shown, unless something is being written. */
 function elsewhere(shared){if(shared&&pending.size)flush();if(pending.size||!UI.host||!stage2Workspaces.isActive('anki')||UI.editor)return;const had=UI.host.contains(document.activeElement),at=document.activeElement?.getAttribute?.('type')==='search';if(at)return;if(Session.active)Session.refresh();UI.render();if(had)UI.host.querySelector('.ak-review')?.focus({preventScroll:true});}
 const copyShared=(noteId,deckId)=>Sharing.copyNote(noteId,deckId);

 /* ---- Start ---- */
 async function start(){for(let i=0;i<240&&!(ready()&&document.querySelector('.pos-launchers'));i++)await new Promise(r=>setTimeout(r,500));if(!ready()){stage2Workspaces?.release?.('anki');return;}
  try{UI.install();Sharing.start({visible:()=>!!UI.host&&stage2Workspaces.isActive('anki'),h,model,raw,write,flush,ensureBase,Media,Images,cardFace,timing:()=>timing(model()),toast:t=>UI.host?UI.toast(t):null,watch:id=>UI.watch(id),decks:()=>{UI.view='decks';UI.render();},closeDialog:()=>UI.closeEditor(),dialog:(...a)=>UI.dialog(...a),noticed:id=>UI.noticed(id),changed:()=>{elsewhere(true);if(Drafts.behind().some(d=>d.kind==='edit'&&Sharing.is(d.noteId)&&!tried.has(d.id)))recover(false).catch(()=>{});}});recover().catch(e=>console.warn('Drafts could not be looked through',e));Images.Share.start(Media,wantedImages);Images.Share.listeners.add(()=>{const line=UI.host?.querySelector('.ak-images');if(line)line.textContent=Images.Share.line();});if(typeof stage2Sync!=='undefined'&&stage2Sync?.subscribe){let last=null;stage2Sync.subscribe(()=>{const key=stage2Sync.status+'|'+(stage2Sync.error?.message||'');if(key===last)return;last=key;if(stage2Sync.status==='Up to date'&&Images.Share.state.stopped)Images.Share.soon();if(UI.host&&UI.view==='decks'&&stage2Workspaces.isActive('anki')&&!UI.editor)UI.render();});}
   let workspace=repo().info().id;repo().subscribe((store,change)=>{try{if(Array.isArray(change?.changed)&&!change.changed.some(k=>k===KEY))return;Images.Share.noticed();const id=repo().info().id;if(id!==workspace){workspace=id;UI.writer?.quit();Session.end();UI.view='decks';}UI.writer?.follow();/* Our own commits re-render where they happen; only changes from elsewhere (sync, another tab) redraw here. */
   if(!writing&&repo().info().revision!==ownRevision&&!pending.size&&UI.host&&stage2Workspaces.isActive('anki')&&!UI.editor){const had=UI.host.contains(document.activeElement);if(Session.active)Session.refresh();UI.render();if(had)UI.host.querySelector('.ak-review')?.focus({preventScroll:true});}}catch{}});}
  catch(e){console.warn('Anki could not start',e);if(!UI.launcher)stage2Workspaces?.release?.('anki');}}
 start();
 return {open:v=>UI.open(v),model,timing:()=>timing(model()),Session,importPackage,importText,undoText,saveNote,deleteNote,renameDeck,deleteDeck,exportDeck,savePreset,moveCard,resetDeck,Media,write,flush,svgMasks,get ui(){return UI;}};
})();
window.PersonalOSAnki=PersonalOSAnki;
