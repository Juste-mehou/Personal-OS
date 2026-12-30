/* What is written in an Anki editor is kept while it is written (v0.9.166, docs/ANKI.md).

   Premises:
   1. A text is safe only once it is out of the page: whatever lives in the page alone goes with it (a reload, a
      crash, a phone that closes the app). So it is written to the device a moment after each change, and at once
      when the page is hidden, left or closed.
   2. The last write must not wait for anything: a closing page gives no time to a database. So the text goes to
      localStorage, which is written before the call returns. But a browser may clear that, or refuse a long text, so
      the text goes to IndexedDB too, and the newer of the two is read. Pictures go to IndexedDB as they are added.
   3. Nothing here decides what a draft becomes. A draft goes away when it is saved for good (the card is on the
      disk, not only on the screen) or when the owner discards it; never because an editor closed.
   4. Two pages may write at once. Whoever finds that the kept copy is not the one it last saw keeps its own beside
      it: two drafts are a small nuisance, a lost one is not.

   A draft: {v, id, rev, at, kind: 'new' | 'edit' | 'import', workspace, noteId, base, note, images, why, saved,
   discarded}. `base` is what the card said when it was opened; `why` is why it is not in its card yet; `saved` is the
   note it became, until that note is on the disk. Drafts belong to the device and do not sync. */
const PersonalOSAnkiDrafts=(()=>{
 const PRE='pos:anki-draft:',DB='personal-os-anki-drafts',EVERY=300,UNDO=15e3,DAY=864e5;
 const all=new Map(),hidden=new Set(),big=new Set(),writers=new Set(),tossed=new Map(),behind=new Set();
 const token=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
 const read=text=>{try{const d=JSON.parse(text);return d?.v===1&&d.id&&d.note?d:null;}catch{return null;}};
 const local=id=>{try{return read(localStorage.getItem(PRE+id));}catch{return null;}};
 const Disk={db:null,open(){return this.db??=new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore('drafts',{keyPath:'id'});r.result.createObjectStore('images',{keyPath:'name'});};
    r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();this.db=null;};ok(r.result);};r.onerror=()=>{this.db=null;no(r.error);};});},
  async run(store,mode,fn){const db=await this.open();return new Promise((ok,no)=>{const tx=db.transaction(store,mode),q=fn(tx.objectStore(store));tx.oncomplete=()=>ok(q?.result);tx.onerror=tx.onabort=()=>no(tx.error||Error('The draft could not be kept.'));});}};

 /* A promise of whether it is kept. In localStorage it already is when this returns; `big` are those it refused. */
 function put(d){all.set(d.id,d);behind.delete(d.id);const slow=Disk.run('drafts','readwrite',s=>s.put(d)).then(()=>true,()=>false);
  try{localStorage.setItem(PRE+d.id,JSON.stringify(d));big.delete(d.id);return Promise.resolve(true);}catch{big.add(d.id);return slow;}}
 function drop(id){const d=all.get(id);all.delete(id);hidden.delete(id);big.delete(id);clearTimeout(tossed.get(id));tossed.delete(id);try{localStorage.removeItem(PRE+id);}catch{}
  Disk.run('drafts','readwrite',s=>s.delete(id)).catch(()=>{});
  const others=new Set([...all.values()].flatMap(x=>x.images||[])),gone=(d?.images||[]).filter(n=>!others.has(n));
  if(gone.length)Disk.run('images','readwrite',s=>{for(const n of gone)s.delete(n);}).catch(()=>{});}

 /* What an earlier page left: the texts at once, then what only the database holds. */
 try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(PRE)){const d=local(k.slice(PRE.length));if(d)all.set(d.id,d);}}}catch{}
 let loading=null;const touched=new Set();
 const load=()=>loading??=(async()=>{try{
   for(const d of await Disk.run('drafts','readonly',s=>s.getAll())){const have=all.get(d.id);if(!have||have.at<d.at){all.set(d.id,d);if(!local(d.id))big.add(d.id);}}
   const used=new Set([...all.values()].flatMap(d=>d.images||[])),old=(await Disk.run('images','readonly',s=>s.getAllKeys())).filter(n=>!used.has(n)&&Date.now()-(+/^os-(\d+)-/.exec(n)?.[1]||0)>DAY);
   if(old.length)await Disk.run('images','readwrite',s=>{for(const n of old)s.delete(n);});}catch(e){console.warn('Drafts kept in the database could not be read',e);}
  for(const d of [...all.values()])if(d.discarded)drop(d.id);else if(!touched.has(d.id))behind.add(d.id);})();
 addEventListener('storage',e=>{if(!e.key?.startsWith(PRE))return;const id=e.key.slice(PRE.length),d=read(e.newValue);if(d)all.set(id,d);else if(!big.has(id))all.delete(id);});

 /* While an editor is open its draft is held, so another page does not take it for one left behind. */
 function hold(id){let free=null,over=false;try{navigator.locks?.request(PRE+id,{ifAvailable:true},lock=>lock&&!over?new Promise(done=>{free=done;}):null).catch(()=>{});}catch{}return ()=>{over=true;free?.();};}
 async function held(){const out=new Set([...writers].map(w=>w.id));try{for(const l of (await navigator.locks.query()).held)if(l.name.startsWith(PRE))out.add(l.name.slice(PRE.length));}catch{}return out;}

 /* One open editor. snap() gives what is written, or null when there is nothing to keep; say('kept' | 'lost' |
    'nothing') tells the editor where it stands. */
 function writer({id,draft=null,snap,say=()=>{}}){touched.add(id);behind.delete(id);const own=new Set(draft?[draft.rev]:[]);let timer=null,dirty=false,free=hold(id);
  const w={get id(){return id;},lost:false,
   changed(){dirty=true;if(!timer)timer=setTimeout(()=>w.flush(),EVERY);},
   /* What is kept now. always: on leaving, also when nothing changed since (another page may have taken it away). */
   flush(always=false){clearTimeout(timer);timer=null;if(!dirty&&!always)return null;
    const d=snap();let there=(big.has(id)?all.get(id):local(id))||null;
    if(d&&!dirty&&there&&own.has(there.rev))return there;
    dirty=false;if(there&&!own.has(there.rev)){free();id=id.split('~')[0]+'~'+token();free=hold(id);there=null;}
    if(!d){if(there)drop(id);w.lost=false;say('nothing');return null;}
    const next={v:1,...d,id,rev:token(),at:Date.now()};own.add(next.rev);
    put(next).then(ok=>{w.lost=!ok;say(ok?'kept':'lost');});return next;},
   stop(){clearTimeout(timer);timer=null;free();writers.delete(w);}};
  writers.add(w);return w;}
 const flush=()=>{for(const w of writers)try{w.flush();}catch(e){console.warn('A draft could not be kept',e);}};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});
 addEventListener('pagehide',flush);addEventListener('blur',flush);document.addEventListener('freeze',flush);
 /* The browser asks before leaving only when something written here could not be kept. */
 addEventListener('beforeunload',e=>{flush();if([...writers].some(w=>w.lost)){e.preventDefault();e.returnValue='';}});

 return {load,held,writer,flush,drop,newId:kind=>kind+'-'+token(),
  get:id=>all.get(id)||null,all:()=>[...all.values()],
  /* Those an earlier page left, untouched by this one: the only ones a start may act on. In the order they were written:
     two changes to one card that were both still on their way to the disk build on each other. */
  behind:()=>[...behind].map(id=>all.get(id)).filter(Boolean).sort((a,b)=>a.at-b.at),
  /* What is waiting, the latest first. */
  waiting:()=>[...all.values()].filter(d=>!d.saved&&!d.discarded&&!hidden.has(d.id)).sort((a,b)=>b.at-a.at),
  /* On its way into a card: not offered again meanwhile. */
  hide(id){hidden.add(id);},
  stays(id,why){hidden.delete(id);const d=all.get(id);if(d){const {saved,...rest}=d;put(why?{...rest,why}:rest);}},
  /* It became a card (or an import): it goes once that is on the disk, and is back if the disk refuses. */
  finish(id,saved,durable){const d=all.get(id);if(!d)return Promise.resolve();hidden.add(id);if(saved)put({...d,saved});
   return Promise.resolve(durable).then(()=>{const now=local(id);if(!now||big.has(id)||now.rev===d.rev)drop(id);},()=>{hidden.delete(id);put(d);});},
  discard(id){const d=all.get(id);if(!d)return null;put({...d,discarded:true});tossed.set(id,setTimeout(()=>drop(id),UNDO));return d;},
  revive(d){clearTimeout(tossed.get(d.id));tossed.delete(d.id);put(d);},
  image:name=>Disk.run('images','readonly',s=>s.get(name)).then(f=>f||null),
  keepImage:f=>Disk.run('images','readwrite',s=>s.put(f))};
})();
window.PersonalOSAnkiDrafts=PersonalOSAnkiDrafts;
