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
   5. The note's text stays what it was, Anki's HTML as written: the editor shows its <img> as pictures, its <br> as
      line breaks and, since v0.9.167, its formatting and lists as they look, and gives the rest back letter for
      letter; a text nobody changed is given back exactly. */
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
 const srcOf=tag=>{const t=document.createElement('template');t.innerHTML=tag;return t.content.querySelector('img')?.getAttribute('src')||'';};
 const SOURCE='text/x-pos-card';
 /* What the Tab key writes (v0.9.170): two em spaces, as wide as a browser's own tab. HTML draws a tab character as one
    space, and in Anki's text format it parts one field from the next. */
 const TAB='\u2003\u2003',LIST=/^(UL|OL)$/;
 const tagFor=name=>'<img src="'+name.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'">';
 const names=html=>[...String(html||'').matchAll(/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)].map(m=>srcOf(m[0])).filter(n=>n&&!/^(https?:|data:|blob:)/i.test(n));
 /* What the box shows as it looks (v0.9.167): these tags, where each has its end. Anything else (a table, a link, an end
    without a beginning) stays in sight as it is written, as before. Of a style only what the owner's own tools make is
    shown. A tag that says more than that is kept and given back: its element carries it (data-tag), with how it looked
    then (data-was). One that says no more carries nothing, because the browser's own commands treat an element with
    any attribute they do not know as a stranger, and put things inside it that belong beside it. */
 const INLINE=new Set('B STRONG I EM U S STRIKE DEL INS SUB SUP SPAN FONT MARK SMALL BIG CODE'.split(' ')),BLOCKS=new Set('DIV P UL OL LI'.split(' '));
 const LOOKS=['color','background-color','font-weight','font-style','text-decoration-line','vertical-align'];
 const TOKEN=/<(\/?)([a-z][a-z0-9]*)\b(?:"[^"]*"|'[^']*'|[^'">])*>|\r?\n|&nbsp;/gi;
 const inert=document.implementation.createHTMLDocument('');
 const parse=tag=>{const t=document.createElement('template');t.innerHTML=tag;return t.content.firstElementChild;};
 const looks=el=>el.tagName+'|'+(el.tagName==='FONT'&&el.getAttribute('color')||'')+'|'+LOOKS.map(p=>el.style.getPropertyValue(p)).join('|');
 function shown(tag){const from=parse(tag),el=document.createElement(from.tagName);for(const p of LOOKS){const v=from.style.getPropertyValue(p);if(v)el.style.setProperty(p,v);}
  if(from.tagName==='FONT'&&from.getAttribute('color'))el.setAttribute('color',from.getAttribute('color'));if(!el.getAttribute('style'))el.removeAttribute('style');const more=[...from.attributes].some(a=>a.name!=='style'&&!(a.name==='color'&&from.tagName==='FONT'))||[...from.style].some(p=>!LOOKS.includes(p)&&!/^text-decoration/.test(p))||from.getAttribute('style')&&!from.style.length;
  if(more||/^(DIV|P)$/.test(from.tagName)){el.dataset.tag=tag;el.dataset.was=looks(el);}return el;}
 /* The source in pieces, each beginning of a shown element knowing its end. */
 function pieces(source){const out=[];let at=0;const text=t=>{if(t)out.push({text:t});};
  for(const m of source.matchAll(TOKEN)){text(source.slice(at,m.index));at=m.index+m[0].length;const name=(m[2]||'').toUpperCase();
   if(!name)out.push(/^&/.test(m[0])?{text:'\u00a0'}:{line:true});else if(name==='IMG'||name==='BR')m[1]?text(m[0]):out.push({tag:m[0],name});
   else if(INLINE.has(name)||BLOCKS.has(name))out.push({tag:m[0],name,end:!!m[1]});else text(m[0]);}
  text(source.slice(at));
  const open=[];out.forEach((p,i)=>{if(p.end===undefined)return;if(!p.end){if(!/\/>$/.test(p.tag))open.push(i);return;}
   const from=open.findLastIndex(j=>out[j].name===p.name);if(from<0)return;out[open[from]].to=i;p.from=open[from];open.length=from;});
  for(const p of out)if(p.end!==undefined&&(p.end?p.from:p.to)===undefined){p.text=p.tag;delete p.name;delete p.end;}
  return out;}
 /* look(name): a promise of an address to show it from, or null. add(blob): the name of a new picture. sel() and
    select() count what is in the box: a letter, a line break and a picture are one each, a tag is nothing. */
 function field({label,value='',rows=3,placeholder='',look,add,onInput=()=>{},onError=()=>{}}){
  const box=document.createElement('div');box.className='ak-rich';box.contentEditable='true';box.setAttribute('role','textbox');box.setAttribute('aria-multiline','true');box.setAttribute('aria-label',label);box.dataset.placeholder=placeholder;box.style.minHeight=(rows*1.5+1.2)+'em';box.spellcheck=true;
  /* Inside <pre> a line break is a line break; elsewhere in HTML it is a space, and Enter means <br>. */
  const pre=/<pre\b/i.test(value),NL=pre?'\n':'<br>';
  function picture(tag){const img=document.createElement('img'),src=srcOf(tag);img.dataset.tag=tag;img.alt='';
   Promise.resolve(look(src)).then(u=>{if(u)img.src=u;else{img.alt='[image not on this device]';img.classList.add('ak-rich-missing');}});return img;}
  function build(source){const all=pieces(String(source||'')),top=document.createDocumentFragment(),stack=[top];
   /* Between lists and lines a line break or spaces of the source show nothing on the card, so nothing here. */
   const edge=p=>!p||BLOCKS.has(p.name),quiet=i=>edge(all[i-1])&&edge(all[i+1]);
   all.forEach((p,i)=>{const here=stack[stack.length-1];
    if(p.line){if(pre)here.append('\n');else if(!edge(all[i-1])&&!edge(all[i+1])&&all[i-1].name!=='BR')here.append(' ');}
    else if(p.text!==undefined){if(pre||/[\u00a0\u2003]/.test(p.text)||p.text.trim()||!quiet(i)||!all[i-1]&&!all[i+1])here.append(p.text);}
    else if(p.name==='IMG')here.append(picture(p.tag));else if(p.name==='BR'){const br=document.createElement('br');br.dataset.tag=p.tag;here.append(br);}
    else if(p.end)stack.pop();else{const el=shown(p.tag);here.append(el);stack.push(el);}});
   top.normalize();
   /* A list in a list stands after the line it belongs to, not in it: the only way the browser's own commands move a line
      in and out. apart: the card had it so (Anki's editor writes it), and gets it back so; a property, not an attribute
      (see shown). */
   for(const l of top.querySelectorAll('ul,ol'))if(LIST.test(l.parentNode.tagName))l.apart=true;
   for(const li of [...top.querySelectorAll('li')].reverse())while(LIST.test(li.lastChild?.tagName)&&li.firstChild!==li.lastChild&&LIST.test(li.parentNode.tagName))li.after(li.lastChild);
   return top;}
  /* An element's tags now: as they were if it looks as it did; else the ones it came with, changed by what it shows. */
  function tags(el){const own=el.dataset.tag;if(own&&el.dataset.was===looks(el))return [own,'</'+/^<([a-z0-9]+)/i.exec(own)[1]+'>'];
   const from=own?parse(own):null,name=el.tagName.toLowerCase(),out=inert.createElement(name);if(from)for(const a of from.attributes)try{out.setAttribute(a.name,a.value);}catch{}
   for(const p of LOOKS){const v=el.style.getPropertyValue(p);out.style.removeProperty(p);if(v&&!(p==='background-color'&&/^(transparent|rgba\(.*, ?0\))$/.test(v))&&!(p==='color'&&v===getComputedStyle(box).color))out.style.setProperty(p,v);}
   if(name==='font'){if(el.getAttribute('color'))out.setAttribute('color',el.getAttribute('color'));else out.removeAttribute('color');}
   if(!out.getAttribute('style'))out.removeAttribute('style');if(/^(span|font)$/.test(name)&&!out.attributes.length)return ['',''];
   const html=out.outerHTML,end='</'+name+'>';return [html.slice(0,-end.length),end];}
  /* The source of what a node holds. */
  const ENDS=/(?:<br\s*\/?>|\n|<\/(?:div|p|ul|ol|li)>)$/i,STARTS=/^<(?:div|p|ul|ol|li)\b/i;
  const same=(el,open)=>{if(!/^<(?:(?:b|strong|i|em|u|s)|(?:span style|font color)="[^"]*")>$/.test(open))return false;for(let e=el.parentElement;e&&e!==box&&INLINE.has(e.tagName);e=e.parentElement)if(tags(e)[0]===open)return true;return false;};
  function write(node){let out='',owed=false,last=null;
   /* A line the browser made ends where it ends: what follows it begins on a line of its own. */
   const put=s=>{if(!s)return;if(owed&&!STARTS.test(s))out+=NL;owed=false;out+=s;last=null;};
   for(const n of node.childNodes){
    if(n.nodeType===3){put(n.data.replace(/\n/g,NL).replace(/\u00a0/g,'&nbsp;'));continue;}if(n.nodeType!==1)continue;const name=n.tagName,own=n.dataset.tag;
    if(name==='BR')put(own||NL);else if(name==='IMG')put(own||'');
    else if(/^(DIV|P)$/.test(name)&&!own){if(owed||out&&!ENDS.test(out))out+=NL;out+=within(n);owed=true;last=null;}
    else if(INLINE.has(name)||BLOCKS.has(name)){const block=BLOCKS.has(name);let [open,end]=tags(n);if(!block&&same(n,open))open=end='';let inner=block?within(n):write(n);
     if(!inner&&(name==='LI'?n===node.lastElementChild:name==='UL'||name==='OL'||!block&&!(own&&!n.childNodes.length&&n.dataset.was===looks(n))))continue;if(!inner&&/^(DIV|P)$/.test(name)&&n.firstChild)inner=NL;
     /* Two of the same side by side, as the browser leaves them after a change in the middle, are one. */
     if(!block&&open&&last?.open===open){out=out.slice(0,-end.length)+inner+end;continue;}
     if(LIST.test(name)&&!n.apart&&LIST.test(node.tagName)&&/<\/li>$/i.test(out)){out=out.slice(0,-5)+open+inner+end+out.slice(-5);continue;}
     put(open+inner+end);if(!block)last={open};}
    else put(write(n));}
   return out;}
  /* What a line holds, without the break a browser keeps at the end of one that is empty or was just broken. */
  function within(n){const last=n.lastChild;let out=write(n);if(last?.tagName==='BR'&&!last.dataset.tag||last?.nodeType===3&&/\n$/.test(last.data))while(out.endsWith(NL))out=out.slice(0,-NL.length);return out;}
  /* A browser keeps an empty last line as one break more than is seen. */
  const read=()=>write(box).replace(/(?:<br\s*\/?>|\n)+$/i,'');
  let original=String(value||''),first='';
  function set(v){original=String(v||'');box.replaceChildren(build(original));first=read();empty();}
  const empty=()=>box.classList.toggle('ak-rich-empty',!box.textContent&&!box.querySelector('img,li'));
  const get=()=>{const now=read();return now===first?original:now;};
  /* Where the cursor is, counted in the box; kept when a button takes the focus. */
  let kept=null;
  const size=n=>n.nodeType===3?n.data.length:n.tagName==='BR'||n.tagName==='IMG'?1:[...n.childNodes].reduce((k,c)=>k+size(c),0);
  const lengthTo=(node,offset)=>{const r=document.createRange();r.selectNodeContents(box);r.setEnd(node,offset);return size(r.cloneContents());};
  function note(){const s=getSelection();if(!s.rangeCount)return;const r=s.getRangeAt(0);if(box.contains(r.startContainer)&&box.contains(r.endContainer))kept=r.cloneRange();}
  const watch=()=>{if(!box.isConnected){document.removeEventListener('selectionchange',watch);return;}note();};
  box.addEventListener('focus',()=>{document.removeEventListener('selectionchange',watch);document.addEventListener('selectionchange',watch);});
  const range=()=>{note();if(kept&&box.contains(kept.startContainer)&&box.contains(kept.endContainer))return kept;const r=document.createRange();r.selectNodeContents(box);r.collapse(false);return r;};
  const sel=()=>{const r=range();return [lengthTo(r.startContainer,r.startOffset),lengthTo(r.endContainer,r.endOffset)];};
  /* forward: where one line ends and the next begins is one place in the count; a selection begins in the next. */
  function point(at,forward=false){let left=at,found=null,ended=null;(function walk(node){for(const n of [...node.childNodes]){if(found)return;
     if(n.nodeType===3){if(left<n.data.length||left===n.data.length&&!forward){found=[n,left];return;}left-=n.data.length;ended=left?null:[n,n.data.length];}
     else if(n.tagName==='BR'||n.tagName==='IMG'){if(left<=0){found=[node,[...node.childNodes].indexOf(n)];return;}left--;if(left<=0&&n===node.lastChild){found=[node,node.childNodes.length];return;}}
     else walk(n);}})(box);return found||ended||[box,box.childNodes.length];}
  function select(a,b=a){box.focus({preventScroll:true});const r=document.createRange(),p=point(a,b>a),q=point(b);r.setStart(...p);r.setEnd(...q);const s=getSelection();s.removeAllRanges();s.addRange(r);kept=r.cloneRange();}
  /* Put this source in place of the selection, as typing would (the browser's own undo keeps working). Words alone, put
     among formatted ones, look like them; a command that puts in HTML would break out of the formatting. */
  const dressed=n=>{const out=[];for(let e=n.nodeType===1?n:n.parentElement;e&&e!==box&&!BLOCKS.has(e.tagName);e=e.parentElement)if(INLINE.has(e.tagName))out.push(e);return out;};
  function insert(source,at=range()){const r=at,what=build(source),long=size(what);if(!box.isConnected){r.deleteContents();r.insertNode(what);changed();return;}
   const from=lengthTo(r.startContainer,r.startOffset),words=dressed(r.commonAncestorContainer).length&&!/[<&\n]/.test(source);
   box.focus({preventScroll:true});const s=getSelection();s.removeAllRanges();s.addRange(r);
   const d=document.createElement('div');d.append(what);
   let ok=false;try{ok=words?document.execCommand('insertText',false,source):document.execCommand('insertHTML',false,d.innerHTML);}catch{}
   if(!ok){r.deleteContents();r.insertNode(build(source));}
   /* A picture put in by its HTML is a copy: ask again for what it shows. */
   for(const img of box.querySelectorAll('img[data-tag]:not([src]):not(.ak-rich-missing)'))img.addEventListener('load',()=>follow(),{once:true}),look(srcOf(img.dataset.tag))&&Promise.resolve(look(srcOf(img.dataset.tag))).then(u=>{if(u)img.src=u;else{img.alt='[image not on this device]';img.classList.add('ak-rich-missing');}});
   select(from+long);changed();}
  /* The selection between two marks, a deletion's {{c1:: and }}, with its formatting around them. In a list each line has
     marks of its own: marks that begin in one line and end in another would take the list apart. */
  const line=n=>{const li=(n.nodeType===1?n:n.parentElement).closest('li');return li&&box.contains(li)?li:null;};
  function wrap(open,close,blank='…'){const r=range(),parts=[];
   if(line(r.startContainer)!==line(r.endContainer)){const w=document.createTreeWalker(box,NodeFilter.SHOW_ALL,n=>n.nodeType===3?n.data.trim()?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT:n.tagName==='IMG'?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP);
    while(w.nextNode()){const n=w.currentNode;if(!r.intersectsNode(n))continue;const text=n.nodeType===3,at=text?n:n.parentNode,i=text?0:[...at.childNodes].indexOf(n),a=n===r.startContainer?r.startOffset:i,b=n===r.endContainer?r.endOffset:text?n.data.length:i+1;if(a>=b)continue;
     const its=line(n),part=parts[parts.length-1];if(part&&part.line===its)part.end=[at,b];else parts.push({line:its,start:[at,a],end:[at,b]});}}
   const each=(range,single)=>{const d=document.createElement('div');d.append(range.cloneContents());const around=dressed(range.commonAncestorContainer).map(tags),inner=write(d)||blank,from=lengthTo(range.startContainer,range.startOffset);
    insert(around.reduceRight((t,[a])=>t+a,'')+open+inner+close+around.map(([,b])=>b).join(''),range);if(single)select(from+open.length,from+open.length+size(build(inner)));};
   if(!parts.length)return each(r,true);
   const places=parts.map(p=>[lengthTo(...p.start),lengthTo(...p.end)]);for(const [a,b] of places.reverse()){select(a,b);each(getSelection().getRangeAt(0).cloneRange(),places.length===1);}}
  /* Bold, a list, a color: the browser's own commands, so its undo knows them. A selection already in the box is left
     alone: putting it back would forget a bold just turned on for the next letters. */
  function format(command,value=null,css=false){const s=getSelection();if(document.activeElement!==box||!s.rangeCount||!box.contains(s.anchorNode)){const r=range();box.focus({preventScroll:true});s.removeAllRanges();s.addRange(r);}
   try{document.execCommand('styleWithCSS',false,css);document.execCommand(command,false,value);document.execCommand('styleWithCSS',false,false);}catch{}empty();note();follow();}
  /* Tab (v0.9.170) belongs to the writing and never leaves the box. In a list the line goes one level in, with Shift one
     level out, as far as the outer list. Elsewhere it puts a tab at the cursor, and Shift takes one back. With words
     selected, each of their lines moves from its beginning, and nothing selected is written over. */
  const levels=n=>{let k=0;for(let e=n.nodeType===1?n:n.parentElement;e&&e!==box;e=e.parentElement)if(LIST.test(e.tagName))k++;return k;};
  /* Each line that holds something: where it begins and ends, counted as sel() does; its first place; its words; how deep in
     lists; whether a break ends it, so that what comes after is the next line. */
  function lines(){const out=[];let at=0,now=null;
   const more=(n,o,text,long)=>{if(!now)out.push(now={at,start:[n,o],text:'',deep:levels(n)});now.text+=text;now.end=at+=long;},stop=broken=>{if(broken)now.broken=true;now=null;};
   (function walk(node){[...node.childNodes].forEach((n,i)=>{
     if(n.nodeType===3){let o=0;for(const t of n.data.match(/[^\n]*\n|[^\n]+/g)||[]){more(n,o,t,t.length);o+=t.length;if(t.endsWith('\n'))stop(true);}}
     else if(n.tagName==='IMG')more(node,i,'\ufffc',1);else if(n.tagName==='BR'){more(node,i,'',1);stop(true);}
     else if(BLOCKS.has(n.tagName)){stop();walk(n);stop();}else walk(n);});})(box);
   return out;}
  const type=text=>document.execCommand('insertText',false,text);
  /* Takes away the tab that ends at this place of the count. */
  const untab=to=>{select(to-TAB.length,to);document.execCommand('delete');};
  /* One level in or out, by the browser's own command. Where a line of a list holds a block of its own, the command would
     quote it instead of moving it: that is taken back, and the line gets a tab. */
  function shift(back){format(back?'outdent':'indent');if(!box.querySelector('blockquote'))return;document.execCommand('undo');if(!back){getSelection().collapseToStart();type(TAB);}}
  function tab(back){const [a,b]=sel(),moves=deep=>deep>(back?1:0);let r=range();
   /* After the last line of a list, but not in it: in that line, where the cursor is seen. */
   if(r.collapsed&&(r.startContainer===box||LIST.test(r.startContainer.tagName))){select(a);r=range();}
   if(r.collapsed){if(line(r.startContainer)&&moves(levels(r.startContainer)))return shift(back);if(!back)return void type(TAB);
    const l=lines().findLast(l=>r.comparePoint(...l.start)<=0);if(!l||a>l.end||a===l.end&&l.broken)return;
    if(l.text.slice(0,a-l.at).endsWith(TAB))untab(a);else if(l.text.startsWith(TAB)){untab(l.at+TAB.length);select(Math.max(l.at,a-TAB.length));}return;}
   const runs=[];let run=null,from=a,to=b;
   for(const l of lines().filter(l=>l.at<b&&l.end>a)){
    if(moves(l.deep)){if(run)run.end=l.end;else runs.push(run={list:true,at:l.at,end:l.end});continue;}run=null;
    if(back?!l.text.startsWith(TAB):!l.text.trim())continue;runs.push({at:l.at});
    if(back){from-=Math.min(TAB.length,Math.max(0,a-l.at));to-=Math.min(TAB.length,b-l.at);}else{if(l.at<=a)from+=TAB.length;to+=TAB.length;}}
   /* From the last to the first, so that the places counted still hold. */
   for(const m of runs.reverse())if(m.list){select(m.at,m.end);shift(back);}else if(back)untab(m.at+TAB.length);else{select(m.at,m.at+1);getSelection().collapseToStart();type(TAB);}
   if(runs.length)select(from,to);}
  const on=command=>{try{return document.activeElement===box&&document.queryCommandState(command);}catch{return false;}};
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
  /* Enter is a line break, and in a list the next line of the list. */
  box.addEventListener('beforeinput',e=>{const s=getSelection(),at=s.anchorNode;if(e.inputType==='deleteContentBackward'&&s.isCollapsed&&box.contains(at)){
    /* One press takes back what one press of Tab wrote; on an empty line of a list in a list, the level. */
    if(at.nodeType===3&&at.data.slice(0,s.anchorOffset).endsWith(TAB)){e.preventDefault();untab(sel()[0]);return;}
    const li=line(at);if(li&&levels(li)>1&&!li.textContent&&!li.querySelector('img,br+br')){e.preventDefault();shift(true);return;}}
   if(/^format(?!Bold$|Italic$|Underline$)/.test(e.inputType))e.preventDefault();else if(e.inputType==='insertParagraph'&&!line(getSelection().anchorNode||box)){e.preventDefault();document.execCommand('insertLineBreak');}});
  box.addEventListener('keydown',e=>{if(e.key!=='Tab'||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;e.preventDefault();tab(e.shiftKey);});
  box.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey)return;const c=e.shiftKey?{Digit7:'insertOrderedList',Digit8:'insertUnorderedList'}[e.code]:e.code==='Backslash'?'removeFormat':null;if(c){e.preventDefault();format(c);}});
  /* Copied: the source, for these boxes; plain words and what a page can show, for anywhere else. */
  const source=()=>{const s=getSelection();if(!s.rangeCount||s.isCollapsed||!box.contains(s.anchorNode))return null;const r=s.getRangeAt(0),d=document.createElement('div');d.append(r.cloneContents());const at=r.commonAncestorContainer,around=(/^(UL|OL)$/.test(at.tagName)?[at]:dressed(at)).map(tags);return around.reduceRight((t,[a])=>t+a,'')+write(d)+around.map(([,b])=>b).join('');};
  const words=html=>{const d=document.createElement('div');d.append(build(html));for(const n of d.querySelectorAll('br'))n.replaceWith('\n');for(const n of d.querySelectorAll('div,p,li'))if(n.nextSibling||n.parentElement.nextSibling)n.append('\n');return d.textContent;};
  const copy=e=>{const t=source();if(t==null)return;e.preventDefault();e.clipboardData.setData(SOURCE,t);e.clipboardData.setData('text/plain',words(t));e.clipboardData.setData('text/html',t);if(e.type==='cut'){document.execCommand('delete');changed();}};
  box.addEventListener('copy',copy);box.addEventListener('cut',copy);
  box.addEventListener('paste',e=>{const dt=e.clipboardData;if(!dt)return;e.preventDefault();note();const own=dt.getData(SOURCE);if(own){insert(own);return;}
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
  return {node:box,get value(){return get();},set value(v){set(v);},sel,select,insert,wrap,format,on,follow,addAll,idle:()=>adding,busy:()=>jobs>0,focus:()=>box.focus()};}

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
