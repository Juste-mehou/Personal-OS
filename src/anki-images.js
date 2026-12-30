/* Images in Anki cards (v0.9.161, docs/ANKI.md): made small when added, seen where they sit while a card is
   written, and carried between the owner's devices.

   Premises:
   1. A note holds an image's name, not its bytes: a record stays small and syncs as before. A device can show
      only an image it has or can fetch, so the bytes need a place every device reaches: the owner's own private
      storage (bucket pos-anki-media, migration 053). A cards account (docs/CARDS.md) has no such place: the
      owner's choice of 2026-12-28; its images stay on the device where they were added.
   2. A name's bytes never change: every image added here gets a new name. So an image is sent once and taken
      once, and "which are missing" is a comparison of names.
   3. What cannot be made again is not deleted by itself: no image is ever removed from the storage here.
   4. Shrinking cannot be undone, so it stops where small labels are still readable (1600 px wide).
   5. The note's text stays what it was, Anki's HTML as written: the editor shows its <img> as pictures and its
      <br> as line breaks and gives everything else back letter for letter; a text nobody changed is given back
      exactly. */
const PersonalOSAnkiImages=(()=>{
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const lab=()=>{try{return JSON.parse(localStorage.getItem('pos:anki-images:lab')||'null')||{};}catch{return {};}};

 /* ---- Making an image small ---- */
 const WIDE=1600,TALL=2400,QUALITY=0.82,KEEP_SVG=500e3,KEEP_GIF=2e6,LARGE=500e3;
 const EXT={'image/webp':'webp','image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/svg+xml':'svg'};
 /* What the bytes are, whatever the name says. */
 function kindOf(b){const s=String.fromCharCode(...b.subarray(0,16));
  if(b[0]===0x89&&s.slice(1,4)==='PNG')return 'image/png';if(b[0]===0xff&&b[1]===0xd8)return 'image/jpeg';if(s.startsWith('GIF8'))return 'image/gif';
  if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'image/webp';
  return /<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0,2000)))?'image/svg+xml':'';}
 async function decode(blob){
  if(typeof createImageBitmap==='function'&&blob.type!=='image/svg+xml')try{const b=await createImageBitmap(blob,{imageOrientation:'from-image'});return {img:b,w:b.width,h:b.height,done:()=>b.close?.()};}catch{}
  const url=URL.createObjectURL(blob),img=new Image();
  try{await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});}catch{URL.revokeObjectURL(url);throw Error('This picture could not be read here. Save it as a JPEG or PNG and add it again.');}
  return {img,w:img.naturalWidth||WIDE,h:img.naturalHeight||WIDE,done:()=>URL.revokeObjectURL(url)};}
 const encode=(canvas,type,q)=>new Promise(r=>canvas.toBlob(r,type,q));
 /* {bytes, type, ext}: at most 1600 px wide (2400 tall), as WebP, or JPEG where the browser cannot write WebP
    (Safari). A drawing or a screenshot that is already smaller than that stays as it is. A photo is always
    written anew, which also drops where it was taken. */
 async function shrink(blob){
  const own=new Uint8Array(await blob.arrayBuffer()),type=kindOf(own)||blob.type||'',asIs=()=>({bytes:own,type,ext:EXT[type]});
  if(!own.length)throw Error('This picture is empty.');
  if(type==='image/svg+xml'&&own.length<=KEEP_SVG||type==='image/gif'&&own.length<=KEEP_GIF)return asIs();
  const src=await decode(new Blob([own],{type}));
  try{const k=Math.min(1,WIDE/src.w,TALL/src.h),w=Math.max(1,Math.round(src.w*k)),h=Math.max(1,Math.round(src.h*k));
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');c.imageSmoothingQuality='high';
   const draw=white=>{c.clearRect(0,0,w,h);if(white){c.fillStyle='#fff';c.fillRect(0,0,w,h);}c.drawImage(src.img,0,0,w,h);};
   const write=async q=>{draw(false);let b=await encode(canvas,'image/webp',q);if(b?.type!=='image/webp'){draw(true);b=await encode(canvas,'image/jpeg',q);}return b;};
   let out=await write(QUALITY);if(out&&out.size>LARGE)out=await write(0.68)||out;
   if(!out)throw Error('This picture could not be made smaller here.');
   if(k===1&&own.length<=out.size&&(type==='image/png'||type==='image/webp'))return asIs();
   const bytes=new Uint8Array(await out.arrayBuffer());return {bytes,type:out.type,ext:EXT[out.type]};}
  finally{src.done();}}
 let made=0;const newName=ext=>'os-'+Date.now()+'-'+(++made)+Math.random().toString(36).slice(2,6)+'.'+(ext||'img');

 /* ---- Pictures out of a paste, a drop or a file ---- */
 const files=dt=>[...(dt?.files||[])].filter(f=>/^image\//.test(f.type)||/\.(heic|heif)$/i.test(f.name));
 /* A paste with words is words: Word and Excel add a picture of the text beside it. */
 const picturesIn=dt=>(dt?.getData('text/plain')||'').trim()?[]:files(dt);
 /* A picture copied or dragged from a page may come only as its address. */
 function addressIn(dt){const html=dt?.getData('text/html')||'';if(!html)return '';const t=document.createElement('template');t.innerHTML=html;const found=t.content.querySelectorAll('img');return found.length===1&&!t.content.textContent.trim()?found[0].getAttribute('src')||'':'';}
 async function fetched(url){if(!/^(https:|data:image\/|blob:)/i.test(url))throw Error('That picture could not be copied. Save it, then add the file.');
  try{const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw 0;return await r.blob();}catch{throw Error('That site does not let its picture be copied this way. Save the picture, then add the file.');}}
 function pick(onFiles){const i=document.createElement('input');i.type='file';i.accept='image/*';i.multiple=true;i.style.display='none';i.setAttribute('aria-label','Choose pictures');i.onchange=()=>{const f=[...i.files];i.remove();if(f.length)onFiles(f);};i.oncancel=()=>i.remove();document.body.append(i);i.click();}

 /* ---- A text box that shows its pictures ---- */
 const TAG=/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>|<br\s*\/?>|\r?\n/gi;
 const srcOf=tag=>{const t=document.createElement('template');t.innerHTML=tag;return t.content.querySelector('img')?.getAttribute('src')||'';};
 const tagFor=name=>'<img src="'+name.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'">';
 const names=html=>[...String(html||'').matchAll(/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)].map(m=>srcOf(m[0])).filter(n=>n&&!/^(https?:|data:|blob:)/i.test(n));
 /* look(name): a promise of an address to show it from, or null. add(blob): the name of a new picture. The box
    speaks the source's language: value, sel() and select() count in the note's own text. */
 function field({label,value='',rows=3,placeholder='',look,add,onInput=()=>{},onError=()=>{}}){
  const box=document.createElement('div');box.className='ak-rich';box.contentEditable='true';box.setAttribute('role','textbox');box.setAttribute('aria-multiline','true');box.setAttribute('aria-label',label);box.dataset.placeholder=placeholder;box.style.minHeight=(rows*1.5+1.2)+'em';box.spellcheck=true;
  /* Inside <pre> a line break is a line break; elsewhere in HTML it is a space, and Enter means <br>. */
  const pre=/<pre\b/i.test(value),NL=pre?'\n':'<br>';
  function picture(tag){const img=document.createElement('img'),src=srcOf(tag);img.dataset.tag=tag;img.alt='';
   Promise.resolve(look(src)).then(u=>{if(u)img.src=u;else{img.alt='[image not on this device]';img.classList.add('ak-rich-missing');}});return img;}
  function build(source){const f=document.createDocumentFragment();let at=0;source=String(source||'');
   for(const m of source.matchAll(TAG)){if(m.index>at)f.append(source.slice(at,m.index));at=m.index+m[0].length;
    if(/^<img/i.test(m[0]))f.append(picture(m[0]));else if(/^<br/i.test(m[0])){const br=document.createElement('br');br.dataset.tag=m[0];f.append(br);}else f.append(pre?'\n':' ');}
   if(at<source.length)f.append(source.slice(at));return f;}
  /* The source of what a node holds. */
  function write(node){let out='';for(const n of node.childNodes){
    if(n.nodeType===3)out+=n.data.replace(/\n/g,NL);
    else if(n.nodeType!==1)continue;
    else if(n.tagName==='BR')out+=n.dataset.tag||NL;
    else if(n.tagName==='IMG')out+=n.dataset.tag||'';
    else{if(/^(DIV|P)$/.test(n.tagName)&&out&&!/(<br\s*\/?>|\n)$/i.test(out))out+=NL;out+=write(n);}}
   return out;}
  /* A browser keeps an empty last line as one break more than is seen. */
  const read=()=>write(box).replace(/(?:<br\s*\/?>|\n)+$/i,'');
  let original=String(value||''),first='';
  function set(v){original=String(v||'');box.replaceChildren(build(original));first=read();empty();}
  const empty=()=>box.classList.toggle('ak-rich-empty',!box.textContent&&!box.querySelector('img'));
  const get=()=>{const now=read();return now===first?original:now;};
  /* Where the cursor is, counted in the source; kept when a button takes the focus. */
  let kept=null;
  const lengthTo=(node,offset)=>{const r=document.createRange();r.selectNodeContents(box);r.setEnd(node,offset);const d=document.createElement('div');d.append(r.cloneContents());return write(d).length;};
  function note(){const s=getSelection();if(!s.rangeCount)return;const r=s.getRangeAt(0);if(box.contains(r.startContainer)&&box.contains(r.endContainer))kept=r.cloneRange();}
  const watch=()=>{if(!box.isConnected){document.removeEventListener('selectionchange',watch);return;}note();};
  box.addEventListener('focus',()=>{document.removeEventListener('selectionchange',watch);document.addEventListener('selectionchange',watch);});
  const range=()=>{if(kept&&box.contains(kept.startContainer)&&box.contains(kept.endContainer))return kept;const r=document.createRange();r.selectNodeContents(box);r.collapse(false);return r;};
  const sel=()=>{const r=range();return [lengthTo(r.startContainer,r.startOffset),lengthTo(r.endContainer,r.endOffset)];};
  function point(at){let left=at,found=null;(function walk(node){for(const n of [...node.childNodes]){if(found)return;
     if(n.nodeType===3){let used=0;for(let i=0;i<=n.data.length;i++){if(used>=left){found=[n,i];return;}if(i<n.data.length)used+=n.data[i]==='\n'?NL.length:1;}left-=used;}
     else if(n.tagName==='BR'||n.tagName==='IMG'){const size=n.tagName==='IMG'?(n.dataset.tag||'').length:(n.dataset.tag||NL).length;if(left<=0){found=[node,[...node.childNodes].indexOf(n)];return;}left-=size;if(left<=0&&n===node.lastChild){found=[node,node.childNodes.length];return;}}
     else walk(n);}})(box);return found||[box,box.childNodes.length];}
  function select(a,b=a){box.focus({preventScroll:true});const r=document.createRange(),p=point(a),q=point(b);r.setStart(...p);r.setEnd(...q);const s=getSelection();s.removeAllRanges();s.addRange(r);kept=r.cloneRange();}
  /* Put this source in place of the selection, as typing would (the browser's own undo keeps working). */
  function insert(source){const r=range();if(!box.isConnected){r.deleteContents();r.insertNode(build(source));changed();return;}box.focus({preventScroll:true});const s=getSelection();s.removeAllRanges();s.addRange(r);
   const d=document.createElement('div');d.append(build(source));const at=lengthTo(r.startContainer,r.startOffset);
   let ok=false;try{ok=document.execCommand('insertHTML',false,d.innerHTML);}catch{}
   if(!ok){r.deleteContents();r.insertNode(build(source));}
   /* A picture put in by its HTML is a copy: ask again for what it shows. */
   for(const img of box.querySelectorAll('img[data-tag]:not([src]):not(.ak-rich-missing)'))img.addEventListener('load',()=>follow(),{once:true}),look(srcOf(img.dataset.tag))&&Promise.resolve(look(srcOf(img.dataset.tag))).then(u=>{if(u)img.src=u;else{img.alt='[image not on this device]';img.classList.add('ak-rich-missing');}});
   select(at+source.length);changed();}
  /* The cursor stays in sight (v0.9.166). What is put in by a command, as Enter and a paste are here, is not scrolled
     to by the browser: the cursor went on below the box until the next letter. Looked at once per frame, as it is
     drawn, and against what is seen: the box, the panel around it, and the screen above a phone's keyboard. */
  function cursor(){const s=getSelection(),at=s.focusNode,o=s.focusOffset;if(!at||!box.contains(at))return null;
   const place=(n,from,to)=>{const r=document.createRange();r.setStart(n,from);r.setEnd(n,to);const c=r.getClientRects();return c[c.length-1]?.height?c[c.length-1]:null;};
   const seen=place(at,o,o);if(seen)return seen;
   /* On an empty line the cursor has no place of its own: it is on the line of what follows it (the break that ends this
      line, a <br> or a newline), or under the break before it. */
   const text=at.nodeType===3,blank=n=>n?.nodeType===3&&!n.data;let next=text?at.nextSibling:at.childNodes[o],last=text?at.previousSibling:at.childNodes[o-1];
   while(blank(next))next=next.nextSibling;while(blank(last))last=last.previousSibling;
   const after=text&&o<at.data.length?place(at,o,o+1):!next?null:next.nodeType===3?place(next,0,1):next.getBoundingClientRect();if(after?.height)return after;
   const from=text&&o?[at,o]:last?.nodeType===3?[last,last.data.length]:null,before=from?place(from[0],from[1]-1,from[1]):last?.getBoundingClientRect?.();if(!before?.height)return null;
   return (from?from[0].data[from[1]-1]==='\n':last.tagName==='BR')?{top:before.bottom,bottom:before.bottom+before.height}:before;}
  function reveal(){if(document.activeElement!==box)return;const c=cursor();if(!c)return;const v=window.visualViewport,high=v?v.offsetTop:0,low=v?v.offsetTop+v.height:innerHeight,room=10;let moved=0;
   for(let n=box;n&&n!==document.body;n=n.parentElement){if(n.scrollHeight<=n.clientHeight||!/auto|scroll/.test(getComputedStyle(n).overflowY))continue;
    const r=n.getBoundingClientRect(),under=c.bottom-moved-(Math.min(r.bottom,low)-room),over=Math.max(r.top,high)+room-(c.top-moved),by=under>0?under:over>0?-over:0;
    if(by){const was=n.scrollTop;n.scrollTop=was+by;moved+=n.scrollTop-was;}}}
  let frame=0;const follow=()=>{frame||=requestAnimationFrame(()=>{frame=0;reveal();});};
  const changed=()=>{empty();onInput(get());follow();};
  let adding=Promise.resolve(),jobs=0;
  /* Pictures one after the other, in the order they came, each at the cursor. */
  function addAll(blobs){const job=async()=>{for(const b of blobs)try{box.classList.add('ak-rich-adding');const name=await add(typeof b==='string'?await fetched(b):b);insert(tagFor(name));onError('');}catch(e){onError(e.message||String(e));}finally{box.classList.remove('ak-rich-adding');}jobs--;};
   jobs++;return adding=adding.then(job);}
  box.addEventListener('input',changed);
  box.addEventListener('beforeinput',e=>{if(/^format/.test(e.inputType))e.preventDefault();else if(e.inputType==='insertParagraph'){e.preventDefault();document.execCommand('insertLineBreak');}});
  const source=()=>{const s=getSelection();if(!s.rangeCount||s.isCollapsed||!box.contains(s.anchorNode))return null;const d=document.createElement('div');d.append(s.getRangeAt(0).cloneContents());return write(d);};
  const copy=e=>{const t=source();if(t==null)return;e.preventDefault();e.clipboardData.setData('text/plain',t);if(e.type==='cut'){document.execCommand('delete');changed();}};
  box.addEventListener('copy',copy);box.addEventListener('cut',copy);
  box.addEventListener('paste',e=>{const dt=e.clipboardData;if(!dt)return;e.preventDefault();note();
   const pics=picturesIn(dt);if(pics.length){addAll(pics);return;}
   const text=dt.getData('text/plain');if(text){insert(pre?text:text.replace(/\r?\n/g,'<br>'));return;}
   const url=addressIn(dt);if(url)addAll([url]);});
  /* A picture moved within the box is the browser's own move; one let go from elsewhere is added where it falls. */
  let inside=false;box.addEventListener('dragstart',()=>{inside=true;});box.addEventListener('dragend',()=>{inside=false;box.classList.remove('ak-drop');});
  box.addEventListener('dragover',e=>{if(!inside&&[...(e.dataTransfer?.types||[])].some(t=>t==='Files'||t==='text/html')){e.preventDefault();box.classList.add('ak-drop');}});
  box.addEventListener('dragleave',()=>box.classList.remove('ak-drop'));
  box.addEventListener('drop',e=>{box.classList.remove('ak-drop');if(inside){inside=false;setTimeout(changed,0);return;}
   const dt=e.dataTransfer,pics=files(dt),url=pics.length?'':addressIn(dt),text=dt?.getData('text/plain');e.preventDefault();
   const r=document.caretRangeFromPoint?.(e.clientX,e.clientY)||(()=>{const p=document.caretPositionFromPoint?.(e.clientX,e.clientY);if(!p)return null;const x=document.createRange();x.setStart(p.offsetNode,p.offset);return x;})();
   if(r&&box.contains(r.startContainer))kept=r;
   if(pics.length)addAll(pics);else if(url)addAll([url]);else if(text)insert(text.replace(/\r?\n/g,NL));});
  set(value);
  return {node:box,get value(){return get();},set value(v){set(v);},sel,select,insert,addAll,idle:()=>adding,busy:()=>jobs>0,focus:()=>box.focus()};}

 /* ---- The owner's images on every device ---- */
 const BUCKET='pos-anki-media',CAP=700e6,MAX=5e6;
 const server=()=>window.PersonalOSSpeech?.server;
 /* A cards account has no image storage (premise 1). */
 const cardsPage=()=>!!document.querySelector('meta[name=cards-build]');
 const Share={Media:null,wanted:null,keys:new Map(),absent:new Map(),asking:new Map(),sent:null,refused:new Set(),who:null,job:null,again:false,timer:null,seen:null,tries:0,looked:'',lookedAt:0,
  state:{sending:0,taking:0,missing:0,unsent:0,stopped:null},listeners:new Set(),
  /* A cards account keeps there only what its shared decks need (migration 055). */
  on(){return (!cardsPage()||!!window.PersonalOSAnkiShare?.sharedImages().length)&&!!server()?.auth();},
  say(patch){Object.assign(this.state,patch);for(const f of this.listeners)try{f(this.state);}catch{}},
  /* An object is named by a hash of the image's name: any name Anki allows, and nothing readable in the path. */
  async key(name){let k=this.keys.get(name);if(!k){const d=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(name)));k=[...d.subarray(0,20)].map(b=>b.toString(16).padStart(2,'0')).join('');this.keys.set(name,k);}return k;},
  path(key){return server().auth().id+'/'+key+'.img';},
  async list(){const id=server().auth().id,out=new Map();let bytes=0;
   for(let offset=0;;offset+=1000){const r=await server().call('object/list/'+BUCKET,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:id+'/',limit:1000,offset,sortBy:{column:'name',order:'asc'}})});
    if(!r.ok)throw await server().fail(r);const page=await r.json();
    for(const o of page){const m=/([0-9a-f]{40})\.img$/.exec(o.name||'');if(m){const size=Number(o.metadata?.size)||0;out.set(m[1],size);bytes+=size;}}
    if(page.length<1000)break;}
   out.bytes=bytes;return out;},
  /* One image from the storage, kept here; true when it came. Asked once at a time; one that is not there is not
     asked for again for 15 seconds (another device may still be sending it). */
  take(name){if(!this.on()||navigator.onLine===false||(Date.now()-(this.absent.get(name)||0))<15e3)return Promise.resolve(false);
   if(!this.asking.has(name))this.asking.set(name,(async()=>{try{const r=await server().call('object/authenticated/'+BUCKET+'/'+this.path(await this.key(name)));
     if(!r.ok){if(r.status<500)this.absent.set(name,Date.now());return false;}
     const bytes=new Uint8Array(await r.arrayBuffer()),type=kindOf(bytes);if(!type)return false;
     await this.Media.put([{name,bytes,type}]);dispatchEvent(new CustomEvent('pos-anki-image',{detail:{name}}));return true;}
     catch{return false;}finally{this.asking.delete(name);}})());
   return this.asking.get(name);},
  async send(name){const f=await this.Media.get(name);if(!f)return 0;let bytes=new Uint8Array(f.bytes);
   /* An image from an old import may be large: a small copy travels, and the one here stays as it is. */
   if(bytes.length>LARGE){try{const s=await shrink(new Blob([bytes],{type:f.type||''}));if(s.bytes.length<bytes.length)bytes=s.bytes;}catch{}await sleep(0);}
   if(bytes.length>MAX||!kindOf(bytes))return 0;
   const r=await server().call('object/'+BUCKET+'/'+this.path(await this.key(name)),{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:new Blob([bytes],{type:'application/octet-stream'})});
   if(!r.ok&&r.status!==409&&!(r.status===400&&/exist|duplicate/i.test(await r.clone().text().catch(()=>''))))throw await server().fail(r);
   return bytes.length;},
  /* Every image a note names, the ones due soon first: sent if only this device has it, taken if it lacks it. */
  async pass(light){
   const id=this.on()?server().auth().id:null;if(id!==this.who){this.who=id;this.sent=null;this.looked='';}
   const want=[...new Set(this.wanted?.()||[])],have=new Set(await this.Media.names()),lack=want.filter(n=>!have.has(n)),mine=want.filter(n=>have.has(n)),unsent=[];
   for(const n of mine)if(!this.sent?.has(await this.key(n)))unsent.push(n);
   this.say({missing:lack.length,unsent:this.sent||!this.on()?unsent.length:0,images:want.length,stopped:null});
   if(!this.on()){this.say({stopped:cardsPage()?null:'signed-out'});return;}
   if(!lack.length&&!unsent.length)return;
   /* A card answered changes the collection, not its images: the storage is asked again only for something new. */
   const now=lack.join('|')+'>'+unsent.join('|');if(light&&now===this.looked&&Date.now()-this.lookedAt<300e3)return;if(now!==this.looked)this.tries=0;this.looked=now;this.lookedAt=Date.now();
   try{const on=await this.list();this.sent=new Set(on.keys());this.absent.clear();let bytes=on.bytes;
    const up=[],down=[];for(const n of unsent)if(!on.has(await this.key(n)))up.push(n);for(const n of lack)if(on.has(await this.key(n)))down.push(n);
    let full=false;const many=async(list,n,fn)=>{let i=0;await Promise.all(Array.from({length:Math.min(n,list.length)},async()=>{while(i<list.length&&this.on())await fn(list[i++]);}));};
    this.say({sending:up.length,taking:down.length,unsent:up.length});
    await many(up,2,async n=>{if(bytes>CAP){full=true;return;}const size=await this.send(n);if(size){bytes+=size;this.sent.add(await this.key(n));}else{this.refused.add(n);this.sent.add(await this.key(n));}this.say({sending:this.state.sending-1,unsent:this.state.unsent-1});});
    await many(down,4,async n=>{if(await this.take(n))this.say({missing:this.state.missing-1});this.say({taking:this.state.taking-1});});
    this.say({refused:this.refused.size,stopped:full?'full':null});}
   catch(e){this.sent=null;this.say({stopped:e.why||String(e?.message||e)});}
   finally{this.say({sending:0,taking:0});}},
  /* Now, or once what runs is done. What is still missing is looked for again a few times: the other device may be
     sending it at this moment. */
  run(light=false){if(this.job){this.again=true;return this.job;}if(!light)clearTimeout(this.timer);
   return this.job=(async()=>{try{do{this.again=false;await this.pass(light);light=true;}while(this.again);}catch(e){this.say({stopped:String(e?.message||e)});}
    finally{this.job=null;if((this.state.missing||this.state.unsent)&&this.on()&&this.state.stopped!=='full'&&this.tries<4){clearTimeout(this.timer);this.timer=setTimeout(()=>{if(!document.hidden)this.run();},lab().retry??[15e3,30e3,60e3,240e3][this.tries++]);}}})();},
  noticed(){clearTimeout(this.seen);this.seen=setTimeout(()=>this.run(true),lab().soon??1500);},
  soon(ms=1500){this.tries=0;clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(),lab().soon??ms);},
  start(Media,wanted){this.Media=Media;this.wanted=wanted;this.soon(4000);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)this.soon();});addEventListener('online',()=>this.soon());},
  line(){const s=this.state,n=(k)=>k+' image'+(k===1?'':'s');if(cardsPage()||!s.images)return '';
   if(s.stopped==='needs-setup')return 'Images do not reach your other devices yet: migration 053 has to be run in Supabase.';
   if(s.stopped==='full')return 'Your image storage is full (700 MB): '+n(s.unsent)+' stay only on this device.';
   if(s.sending||s.unsent&&!s.stopped)return 'Sending '+n(s.sending||s.unsent)+' to your other devices…';if(s.taking)return 'Taking '+n(s.taking)+' from your other devices…';
   if(s.stopped==='signed-out')return s.missing?n(s.missing)+' not on this device. Sign in to sync to get them.':'';
   if(s.stopped)return s.missing||s.unsent?'Images wait for a connection ('+(s.stopped==='offline'?'the server could not be reached':s.stopped)+').':'';
   if(s.missing)return n(s.missing)+' not on this device yet. Open the OS on the device that has '+(s.missing===1?'it':'them')+'.';
   if(s.refused)return n(s.refused)+' too large or in a format that cannot travel: only on this device.';
   return 'All '+n(s.images)+' are on this device and in your storage.';}};
 return {shrink,kindOf,newName,pick,files,picturesIn,addressIn,fetched,field,tagFor,names,Share};
})();
window.PersonalOSAnkiImages=PersonalOSAnkiImages;
