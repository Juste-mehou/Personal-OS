/* Split an entry and insert another inside it (v0.9.82), or at its very start or end (v0.9.90).
   The time comes out of the entry, so the rest of the day does not move: what Spirit does to log
   the time you spend with it (PersonalOSKernel.splitInsert does the cutting).
   Three ways in: the ✂ on an entry's row, "Split and insert inside…" in its editor, and dragging an
   entry onto another one and holding it there 1.5 s (HOLD_MS; 0.55 s until v0.9.142). While held, a
   dashed block shows where it will go and the times; moving along the entry moves the cut.
   Until then (v0.9.142), only the interstice between the two entries nearest the pointer is marked,
   a green line, and releasing puts the entry there: the top half of an entry is the interstice above
   it, the bottom half the one below it. Released on an entry too short for it, it goes there too.
   The panel: an activity search, a bar of the entry with the new block on it (drag it, or use the
   arrow keys on it), its start and length, then Insert. Every split can be undone from the note
   that follows, as long as the day has not changed since. */
const Stage2Split=window.Stage2Split={
 HOLD_MS:1500,SNAP:5,
 log(date){return stage2Repository.read('log:'+date)||[];},
 dayStart(){return stage2Repository.read('settings')?.dayStart||J;},
 node(id){let hit=null;(function walk(nodes){for(const n of nodes||[]){if(hit)return;if(n.id===id){hit=n;return;}walk(n.children);}})(stage2Repository.read('taxonomy'));return hit;},
 /* Times as the day list shows them: 9:15 AM. */
 clock(m){const t=((m%1440)+1440)%1440,h=Math.floor(t/60),n=t%60;return (h%12||12)+(n?':'+String(n).padStart(2,'0'):'')+' '+(h<12?'AM':'PM');},
 span(a,b){return this.clock(a)+' – '+this.clock(b);},
 label(id){return this.node(id)?.label||id||'entry';},
 color(id){return this.node(id)?.color||'var(--text3)';},
 row(date,id,entries){return PersonalOSKernel.plan(entries||this.log(date),this.dayStart()).find(r=>r.entry.id===id)||null;},
 /* Where a block of `dur` minutes centred on `minute` sits inside [s,e], snapped and kept clear of the ends. */
 /* Where a block of `dur` minutes centred on `minute` goes in [s,e]: flush with either end, or
    anywhere between that leaves 5 minutes on each side (v0.9.90), snapped to 5 minutes. */
 place(s,e,dur,minute){return PersonalOSKernel.nearestSplitOffset(e-s,dur,Math.round((minute-dur/2-s)/this.SNAP)*this.SNAP);},
 apply(date,hostId,offset,inserted){const before=this.log(date),r=PersonalOSKernel.splitInsert(before,this.dayStart(),hostId,offset,inserted,()=>crypto.randomUUID());
  if(r.error)return {ok:false,reason:r.error};
  stage2Repository.commit({['log:'+date]:r.entries});
  const m=this.row(date,r.middle.id,r.entries),when=this.span(m?.startMin??0,m?.endMin??0),host=this.label(r.first.activityId),what=this.label(r.middle.activityId);
  this.note(r.second?`Split ${host} around ${what}, ${when}.`:r.entries.indexOf(r.middle)<r.entries.indexOf(r.first)?`Added ${what} at the start of ${host}, ${when}.`:`Added ${what} at the end of ${host}, ${when}.`,
   ()=>{if(JSON.stringify(this.log(date))!==JSON.stringify(r.entries))return 'The day has changed since, so this split can no longer be undone here.';stage2Repository.commit({['log:'+date]:before});return '';});
  return {ok:true,...r};},
 /* A short note at the bottom of the screen, with Undo. */
 note(text,undo){document.getElementById('pos-split-note')?.remove();const box=document.createElement('div');box.id='pos-split-note';box.className='pos-split-note';box.setAttribute('role','status');
  const span=document.createElement('span');span.textContent=text;const b=document.createElement('button');b.type='button';b.textContent='Undo';
  b.onclick=()=>{const why=undo();if(why){span.textContent=why;b.remove();}else box.remove();};box.append(span,b);document.body.append(box);
  setTimeout(()=>box.remove(),10000);},

 /* Dragging an entry onto another: hold to split. */
 drag:{},gap:null,line:false,
 /* The interstice between two entries nearest the pointer (v0.9.142), where a drag released before the split turns on
    puts what it carries: inside a row, its top half is the interstice above it and its bottom half the one below it;
    in the 4 px between two rows, that one. {index: how many of the day's entries are above it, before: the id of the
    entry under it (null below the last), row and cls: the entry under it ('above') or the last ('below'), prev: the
    row over it (null above the first)}. Null on an empty day, or away from the list (beside it, or well above or below it). */
 gapAt(date,x,y){if(Stage2NoteWindow.covers(x,y))return null;const ids=this.log(date).map(e=>e.id),rows=[];
  for(const id of ids){const el=document.getElementById('entryrow-'+id);if(el)rows.push({id,el,r:el.getBoundingClientRect()});}
  if(!rows.length)return null;const first=rows[0].r,last=rows.at(-1).r;
  if(x<first.left-28||x>first.right+8||y<first.top-16||y>last.bottom+16)return null;
  const k=rows.findIndex(o=>y<o.r.top+o.r.height/2);
  return k<0?{index:ids.length,before:null,row:rows.at(-1).el,cls:'below',prev:rows.at(-1).el}:{index:ids.indexOf(rows[k].id),before:rows[k].id,row:rows[k].el,cls:'above',prev:rows[k-1]?.el||null};},
 /* The green line in an interstice (v0.9.142): one bar over the page, in the middle of the 4 px between two rows (just
    above the first, just under the last), a little wider than the rows, never in the way of the pointer. Its data-before
    is the entry under it ('' at the end). g null takes it away. Drawn again on each call, so it follows a scroll. */
 bar(g){let el=document.getElementById('pos-gap-line');if(!g){el?.remove();return null;}
  if(!el){el=document.createElement('div');el.id='pos-gap-line';el.className='pos-gap-line';el.setAttribute('aria-hidden','true');document.body.append(el);}
  const r=g.row.getBoundingClientRect(),p=g.cls==='above'&&g.prev?g.prev.getBoundingClientRect():null;
  const mid=g.cls==='below'?r.bottom+2:p?(p.bottom+r.top)/2:r.top-2;
  el.style.left=(r.left-6)+'px';el.style.width=(r.width+12)+'px';el.style.top=(mid-1.5)+'px';el.dataset.before=g.before||'';return el;},
 /* Over the day while dragging; row is the entry under the pointer, or null. Given y (an entry's own drag, by mouse or
    touch), it also follows the interstice nearest the pointer (follow) and marks it (mark). Returns whether the split is on. */
 over({row,hostId,date,dragged,x,y}){if(y!=null)this.follow(date,dragged,x,y);const d=this.drag;
  if(!row||!dragged||!hostId||dragged.id===hostId||dragged.groupId){this.unhold();this.mark();return false;}
  if(d.hostId!==hostId){this.unhold();const n=this.drag={hostId,row,date,dragged,x,armed:false};n.timer=setTimeout(()=>{if(this.drag===n){n.armed=true;this.draw();this.mark();}},this.HOLD_MS);this.mark();return false;}
  d.x=x;d.row=row;if(d.armed)this.draw();this.mark();return !!d.armed;},
 /* Where releasing would move the dragged entry: gap.move = {from, to} for the day's reorder, or null where it already is
    (the interstices just above and below it: gap.still). */
 follow(date,dragged,x,y){const g=date&&dragged?this.gapAt(date,x,y):null;
  if(g){const from=this.log(date).findIndex(e=>e.id===dragged.id);g.still=from>=0&&(g.index===from||g.index===from+1);g.move=from<0||g.still?null:{from,to:g.index>from?g.index-1:g.index};}
  this.gap=g;},
 /* The line in that interstice: until the split is on (and fits), and never where the entry already is. (A Spirit
    suggestion's drag draws its own, spirit-drop.js; this.line says this drag drew it.) */
 mark(){const g=this.gap,d=this.drag,want=g&&!g.still&&!(d.armed&&d.offset!=null);
  if(want){this.bar(g);this.line=true;}else if(this.line){this.bar(null);this.line=false;}},
 draw(){const d=this.drag,host=this.row(d.date,d.hostId);if(!host){this.unhold();return;}
  const s=host.startMin,e=host.endMin,dur=Math.round(d.dragged.durationMin||0),rect=d.row.getBoundingClientRect(),frac=Math.min(1,Math.max(0,(d.x-rect.left)/Math.max(1,rect.width)));
  d.offset=dur>0?this.place(s,e,dur,s+frac*(e-s)):null;d.row.classList.add('pos-split-host');
  let ghost=d.row.querySelector(':scope > .pos-split-ghost');if(!ghost){ghost=document.createElement('div');ghost.className='pos-split-ghost';ghost.setAttribute('aria-hidden','true');d.row.append(ghost);}
  if(d.offset==null){ghost.dataset.fits='false';ghost.style.left='0';ghost.style.width='100%';ghost.textContent=`Too short to hold ${this.label(d.dragged.activityId)} (${dur} min) and keep ${PersonalOSKernel.SPLIT_MIN_PART} min of its own`;return;}
  const at=s+d.offset;ghost.dataset.fits='true';ghost.style.left=(d.offset/(e-s)*100)+'%';ghost.style.width=(dur/(e-s)*100)+'%';
  ghost.textContent=this.label(d.dragged.activityId)+' · '+this.span(at,at+dur);},
 /* No entry held any more (the line stays). */
 unhold(){const d=this.drag;clearTimeout(d.timer);d.row?.classList.remove('pos-split-host');d.row?.querySelector(':scope > .pos-split-ghost')?.remove();this.drag={};},
 /* The drag is over, or has left the day: nothing held, no line. */
 leave(){this.unhold();this.gap=null;this.mark();},
 /* The day list's own mouse drag and drop (v0.9.142): the list takes the drag, so the 4 px between two rows and the margin
    beside them count too. dragged: the entry being dragged (null for anything else, which the list does not take). */
 listOver(ev,date,dragged){if(!dragged)return;ev.preventDefault();const row=ev.target.closest?.('[id^="entryrow-"]')||null;
  this.over({row,hostId:row?row.id.slice('entryrow-'.length):null,date,dragged,x:ev.clientX,y:ev.clientY});},
 /* dragleave also fires when crossing into a child element (with no related element in Chrome): only leave when the pointer is really outside the list. */
 listLeave(ev){const r=ev.currentTarget.getBoundingClientRect(),x=ev.clientX,y=ev.clientY;if(x<r.left||x>=r.right||y<r.top||y>=r.bottom||Stage2NoteWindow.covers(x,y))this.leave();},
 /* For what is dragged in from elsewhere (a Spirit suggestion, v0.9.110): where it would go inside the entry it is
    held on ({hostId, offset}), or null; take() also ends the hold, as drop() does, but applies nothing. */
 held(){const d=this.drag;return d.armed&&d.offset!=null?{hostId:d.hostId,offset:d.offset}:null;},
 take(){const go=this.held();this.leave();return go;},
 /* On release: split if held long enough and it fits; otherwise false, and the drag is an ordinary move. */
 drop(){const d=this.drag;const go=d.armed&&d.offset!=null;const args=go&&[d.date,d.hostId,d.offset,this.log(d.date).find(x=>x.id===d.dragged.id)||d.dragged];this.leave();
  if(!go)return false;const r=this.apply(...args);if(!r.ok)this.note(r.reason,()=>'');return true;},
 /* An entry's own drag released (mouse or touch): 'split' when the split was on and is done; else where to move it
    ({from, to}, the interstice marked), or null to leave it where it is. Ends the drag either way. */
 release(){const m=this.gap?.move||null;if(this.drop())return 'split';return m;}};

/* The panel under an entry: what to insert, and where. */
function Stage2SplitPanel({entry,entries,dateKey,onClose}){const el=g.createElement,K=PersonalOSKernel;
 const host=Stage2Split.row(dateKey,entry.id,entries),s=host?.startMin??0,e=host?.endMin??0,len=e-s,min=K.SPLIT_MIN_PART;
 const first=Math.max(5,Math.min(30,Math.floor((len-min)/5)*5));
 const [act,setAct]=g.useState(null),[dur,setDur]=g.useState(first),[off,setOff]=g.useState(()=>K.nearestSplitOffset(len,first,Math.round((len-first)/2/5)*5)??0),[error,setError]=g.useState('');
 const bar=g.useRef(null),drag=g.useRef(false),ds=K.parseTime(Stage2Split.dayStart());
 g.useEffect(()=>{const esc=ev=>{if(ev.key==='Escape'&&!ev.defaultPrevented)onClose();};addEventListener('keydown',esc);return()=>removeEventListener('keydown',esc);},[]);
 if(!host)return null;
 const fits=K.splitOffsetOk(len,dur,off),lo=s+min,hi=e-min-dur,name=Stage2Split.label(entry.activityId),hostColor=Stage2Split.color(entry.activityId),t=K.formatTime,c=m=>Stage2Split.clock(m),sp=(a,b)=>Stage2Split.span(a,b);
 const moveTo=clientX=>{const r=bar.current.getBoundingClientRect(),o=Stage2Split.place(s,e,dur,s+(clientX-r.left)/r.width*len);if(o!=null){setOff(o);setError('');}};
 const pct=m=>(m/len*100)+'%';
 const insert=()=>{if(!act){setError('Choose what to insert.');return;}
  const r=Stage2Split.apply(dateKey,entry.id,off,{id:crypto.randomUUID(),date:dateKey,activityId:act.id,durationMin:dur,requestedDurationMin:dur,note:null,planned:true,startTime:null,cost:null,locked:false,...(entry.pending!=null?{pending:entry.pending}:{}),loggedAt:new Date().toISOString()});
  if(!r.ok)setError(r.reason);else onClose();};
 return el('div',{className:'pos-split-panel',role:'group','aria-label':'Split '+name+' and insert inside it'},
  el('div',{className:'pos-split-head'},el('span',null,'Insert inside ',el('b',null,name),' ',el('small',null,sp(s,e))),el('button',{type:'button',className:'pos-split-close','aria-label':'Close',onClick:onClose},'✕')),
  el(Stage2ActivityPicker,{taxonomy:stage2Repository.read('taxonomy')||[],value:act?.id||null,label:'Activity to insert',placeholder:'What goes in between? Search…',onPick:o=>{setAct(o);setError('');}}),
  el('div',{ref:bar,className:'pos-split-bar',onPointerDown:ev=>{if(ev.button)return;drag.current=true;ev.currentTarget.setPointerCapture(ev.pointerId);moveTo(ev.clientX);},onPointerMove:ev=>drag.current&&moveTo(ev.clientX),onPointerUp:()=>{drag.current=false;},onPointerCancel:()=>{drag.current=false;}},
   el('span',{className:'pos-split-part',style:{width:pct(off),background:hostColor}}),
   el('span',{className:'pos-split-new',role:'slider',tabIndex:0,'aria-label':'Where it goes inside '+name,'aria-valuemin':s,'aria-valuemax':e-dur,'aria-valuenow':s+off,'aria-valuetext':sp(s+off,s+off+dur),
    style:{left:pct(off),width:pct(dur),...(act?{background:Stage2Split.color(act.id)}:{})},
    onKeyDown:ev=>{const k=ev.key,want=k==='Home'?0:k==='End'?len-dur:k==='ArrowLeft'||k==='ArrowDown'?off-5:k==='ArrowRight'||k==='ArrowUp'?off+5:null;if(want==null)return;ev.preventDefault();const o=K.nearestSplitOffset(len,dur,want);if(o!=null&&o!==off){setOff(o);setError('');}}}),
   el('span',{className:'pos-split-part',style:{left:pct(off+dur),width:pct(len-off-dur),background:hostColor}})),
  el('div',{className:'pos-split-times'},off>0?el('span',null,sp(s,s+off)):null,el('span',{className:'pos-split-times-new'},(act?act.label+' · ':'')+sp(s+off,s+off+dur)),off+dur<len?el('span',null,sp(s+off+dur,e)):null),
  el('div',{className:'pos-split-fields'},
   el('label',null,'From ',el('input',{type:'time',value:t(s+off),'aria-label':'Starts at',onChange:ev=>{if(!ev.target.value)return;setOff(K.minuteOfLogicalDay(ev.target.value,ds)-s);setError('');}})),
   el('label',null,'for ',el('input',{type:'number',min:1,step:5,value:dur,'aria-label':'Minutes',onChange:ev=>{const v=Math.round(+ev.target.value);if(v>0){setDur(v);setError('');}}}),' min'),
   el('span',{className:'pos-split-spacer'}),
   el('button',{type:'button',className:'pos-split-cancel',onClick:onClose},'Cancel'),
   el('button',{type:'button',className:'pos-split-go',disabled:!act||!fits,title:!act?'Choose what to insert first':!fits?`No piece of ${name} can be shorter than ${min} minutes`:undefined,onClick:insert},'Insert')),
  !fits&&!error?el('p',{className:'pos-split-error',role:'status'},len-dur<min?`${name} is too short for ${dur} minutes: it must keep at least ${min} of its own.`:`Start at ${c(s)}${hi>=lo?`, between ${c(lo)} and ${c(hi)},`:''} or at ${c(e-dur)}.`):null,
  error?el('p',{className:'pos-split-error',role:'alert'},error):null);}
