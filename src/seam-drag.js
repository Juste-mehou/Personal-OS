/* The seam between two entries (v0.9.135): where one entry ends and the next one starts, a small grip on the stubs'
   column, between the two cards. Dragging it moves that minute. Down, the entry above ends later and the one below
   starts later, so the time is taken from the one below; up, the one below gets time back, or more. While it moves,
   both stubs show their new start, length and end (Stage2TimeStub reads Stage2Seam.use), and on a touch screen a chip
   above the finger says both, since the finger covers the stubs. Releasing saves both at once, with the note that can
   undo it.
   Premises (the owner's choices, 2026-12-06):
   - The grip sits only between an entry that is not locked and the next one when that one is not pinned (📌): it
     follows the entry above, so its start is that end by definition, and its own end stays where it is. A pinned or
     locked next entry keeps its time; the stub's editors still change each entry alone.
   - The entry below keeps its end, so nothing else in the day moves. A change that would move anything else is
     refused, checked against the whole day's plan (PersonalOSKernel.plan), not assumed.
   - Both ways: up gives the time to the entry below.
   - Each keeps at least 5 minutes. The seam moves in 5-minute steps of the clock, one pixel a minute, so an hour is
     about the height of a row.
   - The entry above keeps its start, and its pin if it has one; only the two lengths are written, as the stub's
     length editor writes them. This day only: like logging together, it does not ask about a recurring series.
   - The arrow keys move the focused grip by 5 minutes; Enter or leaving it saves, Escape cancels, as in the stub's
     editors. Escape also cancels a drag. */
const Stage2Seam=(()=>{
 const el=(...a)=>g.createElement(...a),K=()=>PersonalOSKernel,STEP=5,MIN=5,PX=1;
 let live=null,gesture=null;const subs=new Set();
 const show=v=>{live=v;for(const f of subs)f();};
 const clock=m=>Stage2Split.clock(m),name=e=>Stage2Split.label(e.activityId);
 const length=m=>{const h=Math.floor(m/60),n=m%60;return h&&n?h+'h '+n+'m':h?h+'h':n+'m';};
 const clamp=(s,m)=>Math.min(s.hi,Math.max(s.lo,m));

 /* The seam above rows[i] of a day's plan, or null: where it is (at) and how far it can go (lo, hi). */
 function pair(rows,i){
  const a=rows?.[i-1],b=rows?.[i];if(!a||!b)return null;
  if(a.entry.locked||b.entry.locked||b.entry.startTime||a.endMin!==b.startMin)return null;
  const lo=a.startMin+MIN,hi=b.endMin-MIN;return lo<=hi?{a,b,at:a.endMin,lo,hi}:null;}

 /* The day's entries with the seam between aId and bId at minute `at`: {next, a, b} (their new rows), or {error}. */
 function apply(log,ds,aId,bId,at){
  const rows=K().plan(log,ds),i=rows.findIndex(r=>r.entry.id===bId),p=i>0&&rows[i-1].entry.id===aId?pair(rows,i):null;
  if(!p)return {error:'The day changed: these two entries no longer follow each other, so nothing was changed.'};
  if(at<p.lo||at>p.hi)return {error:`Each entry keeps at least ${MIN} minutes, so nothing was changed.`};
  const da=at-p.a.startMin,db=p.b.endMin-at;
  const next=log.map(e=>e.id===aId?{...e,durationMin:da,requestedDurationMin:da}:e.id===bId?{...e,durationMin:db,requestedDurationMin:db}:e);
  const after=K().plan(next,ds);
  const moved=rows.find((r,k)=>{const n=after[k],id=r.entry.id;
   return id===aId?n.startMin!==r.startMin||n.endMin!==at:id===bId?n.startMin!==at||n.endMin!==r.endMin:n.startMin!==r.startMin||n.endMin!==r.endMin;});
  if(moved)return {error:`That would move ${name(moved.entry)} too, so nothing was changed.`};
  return {next,a:after[i-1],b:after[i]};}

 /* A drag or a keyboard change starts from the day as it is now. */
 function begin(date,aId,bId){
  const log=Stage2Split.log(date),rows=K().plan(log,Stage2Split.dayStart()),i=rows.findIndex(r=>r.entry.id===bId);
  const p=i>0&&rows[i-1].entry.id===aId?pair(rows,i):null;if(!p)return null;
  return {date,aId,bId,base:p.at,at:p.at,lo:p.lo,hi:p.hi,aStart:p.a.startMin,bEnd:p.b.endMin,aName:name(p.a.entry),bName:name(p.b.entry)};}
 function preview(s){
  show({date:s.date,rows:{[s.aId]:{startMin:s.aStart,endMin:s.at,side:'a'},[s.bId]:{startMin:s.at,endMin:s.bEnd,side:'b'}}});
  if(s.touch)chip(s);}

 /* On a touch screen the finger covers the stubs: the same two lines above it. */
 function chip(s){
  let c=document.getElementById('pos-seam-chip');
  if(!c){c=document.createElement('div');c.id='pos-seam-chip';c.className='pos-seam-chip';c.setAttribute('aria-hidden','true');document.body.append(c);}
  const line=(who,a,b)=>{const d=document.createElement('div'),w=document.createElement('b');w.textContent=who;d.append(w,' '+Stage2Split.span(a,b)+' · '+length(b-a));return d;};
  c.replaceChildren(line(s.aName,s.aStart,s.at),line(s.bName,s.at,s.bEnd));
  const w=c.offsetWidth,h=c.offsetHeight;c.style.left=Math.round(Math.min(Math.max(8,s.x-w/2),innerWidth-w-8))+'px';c.style.top=Math.round(Math.max(8,s.y-h-48))+'px';}

 /* A short note at the bottom of the screen, without Undo (the note with Undo is Stage2Split.note). */
 function say(text){document.getElementById('pos-split-note')?.remove();const box=document.createElement('div');box.id='pos-split-note';box.className='pos-split-note';box.setAttribute('role','status');
  const span=document.createElement('span');span.textContent=text;box.append(span);document.body.append(box);setTimeout(()=>box.remove(),8000);}

 /* A drag listens on the window, not on the grip: if the day is drawn again while it moves (a change synced from
    another device) and the grip goes, the drag still ends, and apply() checks the day as it is then. */
 const escape=ev=>{if(ev.key==='Escape'&&gesture&&gesture.pointer!=null){ev.preventDefault();ev.stopPropagation();finish(gesture,false);}};
 const moved=ev=>{const s=gesture;if(!s||ev.pointerId!==s.pointer)return;ev.preventDefault();s.x=ev.clientX;s.y=ev.clientY;
  const dy=ev.clientY-s.y0,want=Math.abs(dy)<3?s.base:clamp(s,Math.round((s.base+dy/PX)/STEP)*STEP);
  if(want!==s.at){s.at=want;preview(s);}else if(s.touch)chip(s);};
 const ended=ev=>{const s=gesture;if(!s||ev.pointerId!==s.pointer)return;ev.stopPropagation();finish(s,ev.type==='pointerup');};
 const LISTEN=[['keydown',escape],['pointermove',moved],['pointerup',ended],['pointercancel',ended]];
 function finish(s,save){
  if(gesture!==s)return;gesture=null;
  document.getElementById('pos-seam-chip')?.remove();document.body.classList.remove('pos-seam-dragging');for(const [t,f] of LISTEN)removeEventListener(t,f,true);
  if(s.pointer!=null&&s.el?.hasPointerCapture?.(s.pointer))s.el.releasePointerCapture(s.pointer);
  if(!save||s.at===s.base){show(null);return false;}
  const r=apply(Stage2Split.log(s.date),Stage2Split.dayStart(),s.aId,s.bId,s.at);
  if(r.error){show(null);say(r.error);return false;}
  stage2PatchDay(s.date,()=>r.next,`${name(r.a.entry)} now ends at ${clock(r.a.endMin)} (${length(r.a.endMin-r.a.startMin)}); ${name(r.b.entry)} starts then (${length(r.b.endMin-r.b.startMin)}).`);
  show(null);return true;}

 /* The grip, rendered by the day list above each row (`index`) with the day's plan (`rows`). */
 function Stage2Seam({rows,index,dateKey,editing}){
  const ref=g.useRef(null),p=!editing&&pair(rows,index),aId=p?p.a.entry.id:null,bId=p?p.b.entry.id:null,below=use(bId),moving=below&&below.side==='b'?below:null;
  const me=g.useRef({}).current;
  g.useEffect(()=>()=>{if(gesture&&gesture.owner===me)finish(gesture,false);},[]);
  if(!p)return null;
  const at=moving?moving.startMin:p.at,a=p.a.entry,b=p.b.entry,an=name(a),bn=name(b);
  const down=ev=>{
   if(ev.pointerType==='mouse'&&ev.button!==0)return;ev.preventDefault();ev.stopPropagation();
   /* A change made with the keys on another grip is saved first, as leaving that grip would (a press does not move the focus). */
   if(gesture&&gesture.pointer==null)finish(gesture,!!gesture.el?.isConnected);
   if(gesture)return;const s=begin(dateKey,aId,bId);if(!s)return;
   Object.assign(s,{pointer:ev.pointerId,y0:ev.clientY,x:ev.clientX,y:ev.clientY,touch:ev.pointerType!=='mouse',el:ev.currentTarget,owner:me});
   ev.currentTarget.setPointerCapture(ev.pointerId);gesture=s;document.body.classList.add('pos-seam-dragging');for(const [t,f] of LISTEN)addEventListener(t,f,true);preview(s);};
  const key=ev=>{const k=ev.key;let s=gesture;
   if(k==='ArrowUp'||k==='ArrowDown'){ev.preventDefault();ev.stopPropagation();
    if(s&&s.pointer!=null)return;if(s&&s.owner!==me){finish(s,!!s.el?.isConnected);s=null;}
    if(!s){s=begin(dateKey,aId,bId);if(!s)return;s.el=ev.currentTarget;s.owner=me;gesture=s;}
    const want=clamp(s,k==='ArrowDown'?Math.floor(s.at/STEP)*STEP+STEP:Math.ceil(s.at/STEP)*STEP-STEP);if(want!==s.at){s.at=want;preview(s);}}
   else if((k==='Enter'||k==='Escape')&&s&&s.pointer==null){ev.preventDefault();ev.stopPropagation();finish(s,k==='Enter');}};
  const blur=()=>{const s=gesture;if(s&&s.pointer==null&&s.owner===me)finish(s,true);};
  return el('div',{ref,className:'pos-seam'+(moving?' is-active':''),role:'separator',tabIndex:0,'aria-orientation':'horizontal',
   'aria-label':`End of ${an}, start of ${bn}`,'aria-valuemin':p.lo,'aria-valuemax':p.hi,'aria-valuenow':at,
   'aria-valuetext':`${clock(at)}: ${an} ${length(at-p.a.startMin)}, ${bn} ${length(p.b.endMin-at)}`,
   title:`Drag to move where ${an} ends and ${bn} starts`,'data-pos-seam':bId,
   onPointerDown:down,
   onKeyDown:key,onBlur:blur,onClick:ev=>ev.stopPropagation(),onContextMenu:ev=>ev.preventDefault()});
 }

 /* What a row's stub shows while a seam next to it moves: {startMin, endMin, side: 'a' above the seam, 'b' below},
    or null. Only the rows whose values change are rendered again. */
 function use(id){
  const pick=()=>live&&id?live.rows[id]||null:null,[v,set]=g.useState(pick);
  g.useEffect(()=>{if(!id){set(null);return;}const f=()=>{const n=pick();set(o=>o===n||(o&&n&&o.startMin===n.startMin&&o.endMin===n.endMin&&o.side===n.side)?o:n);};
   subs.add(f);f();return()=>{subs.delete(f);};},[id]);
  return v;}

 return Object.assign(Stage2Seam,{use,pair,apply,say});
})();
window.Stage2Seam=Stage2Seam;
