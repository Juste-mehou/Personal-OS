/* The seam between two entries (v0.9.135, v0.9.136): where one entry ends and the next one starts, a small grip on
   the stubs' column, between the two cards. Dragging it moves that minute. Down, the entry above ends later and the
   one below starts later, so the time is taken from the one below; up, the one below gets time back, or more. While it
   moves, the stubs show their new start, length and end (Stage2TimeStub reads Stage2Seam.use), and on a touch screen a
   chip above the finger says both, since the finger covers the stubs. Releasing saves at once, with the note that can
   undo it.
   Premises (the owner's choices, 2026-12-06 and 2026-12-07):
   - A locked entry (🔒) keeps its start and end, and a pinned entry (📌) its start: the grip never moves them. So a
     seam moves what can move, and stops where it meets one of those:
     · 'both': the entry above is not locked and the one below has no pin, so it follows the entry above and its start
       is that end by definition. Both move, as one minute; the entry below keeps its end.
     · 'above': the entry below is pinned or locked. Only the end above moves, up to that start and never past it; up
       shortens the entry above and leaves a gap. (A pinned entry pushed later than its pin by the entry above has no
       grip: the end above is already past its time.)
     · 'below': the entry above is locked and the one below follows it. Only the start below moves, never above the
       locked end; down shortens it, leaves a gap after the locked entry, and pins it there so it stays (a 📌).
     · Locked above and pinned below: nothing can move, so no grip, even if that pin came from the grip.
   - The entry below keeps its end, so nothing else in the day moves. A change that would move anything else is
     refused, checked against the whole day's plan (PersonalOSKernel.plan), not assumed.
   - Both ways: up gives the time to the entry below, or leaves a gap where the entry below keeps its time.
   - Each keeps at least 5 minutes. The seam moves in 5-minute steps of the clock, three pixels a minute (v0.9.139: one
     before), so a step is 15 px and an hour about two and a half rows: finer, so a time is easy to land on. Longer
     changes take more than one drag, or the stub's editors.
   - The entry happening now follows the drag (v0.9.139): if the seam crosses now, the stub's fill, the card's NOW,
     border and glow go to the entry now falls in with the moving times, and the fill keeps up at once.
   - The entry above keeps its start, and its pin if it has one; only lengths are written, as the stub's length editor
     writes them, and in 'below' the start of the entry below. This day only: like logging together, it does not ask
     about a recurring series.
   - The arrow keys move the focused grip by 5 minutes; Enter or leaving it saves, Escape cancels, as in the stub's
     editors. Escape also cancels a drag. */
const Stage2Seam=(()=>{
 const el=(...a)=>g.createElement(...a),K=()=>PersonalOSKernel,STEP=5,MIN=5,PX=3;
 let live=null,gesture=null;const subs=new Set();
 const show=v=>{live=v;for(const f of subs)f();};
 const clock=m=>Stage2Split.clock(m),name=e=>Stage2Split.label(e.activityId);
 const length=m=>{const h=Math.floor(m/60),n=m%60;return h&&n?h+'h '+n+'m':h?h+'h':n+'m';};
 const clamp=(s,m)=>Math.min(s.hi,Math.max(s.lo,m));

 /* The seam above rows[i] of a day's plan, or null: what moves (mode), where it is (at) and how far it can go (lo, hi). */
 function pair(rows,i,ds=Stage2Split.dayStart()){
  const a=rows?.[i-1],b=rows?.[i];if(!a||!b)return null;
  const aFixed=!!a.entry.locked,bFixed=!!(b.entry.locked||b.entry.startTime);
  const seam=(mode,at,lo,hi)=>lo<=hi?{a,b,mode,at,lo,hi}:null;
  if(aFixed&&bFixed)return null;
  if(!aFixed&&!bFixed)return a.endMin===b.startMin?seam('both',a.endMin,a.startMin+MIN,b.endMin-MIN):null;
  if(!aFixed){
   if(!b.entry.locked&&b.startMin!==K().minuteOfLogicalDay(b.entry.startTime,K().parseTime(ds)))return null;
   return a.endMin<=b.startMin?seam('above',a.endMin,a.startMin+MIN,b.startMin):null;}
  return b.startMin===a.endMin?seam('below',b.startMin,a.endMin,b.endMin-MIN):null;}

 /* Where the two entries would be with the seam at `at`: [start, end] of each. */
 function spans(p,at){const {a,b,mode}=p;
  return {a:[a.startMin,mode==='below'?a.endMin:at],b:[mode==='above'?b.startMin:at,b.endMin]};}
 /* The day's entries with the seam between aId and bId at minute `at`: {next, a, b, mode} (their new rows), or {error}. */
 function apply(log,ds,aId,bId,at){
  const rows=K().plan(log,ds),i=rows.findIndex(r=>r.entry.id===bId),p=i>0&&rows[i-1].entry.id===aId?pair(rows,i,ds):null;
  if(!p)return {error:'The day changed: this seam can no longer move, so nothing was changed.'};
  if(at<p.lo||at>p.hi)return {error:'It cannot go that far, so nothing was changed.'};
  const want=spans(p,at),length=([x,y])=>y-x;
  const next=log.map(e=>e.id===aId&&p.mode!=='below'?{...e,durationMin:length(want.a),requestedDurationMin:length(want.a)}
   :e.id===bId&&p.mode!=='above'?{...e,startTime:p.mode==='below'&&at>p.a.endMin?K().formatTime(at):e.startTime,durationMin:length(want.b),requestedDurationMin:length(want.b)}:e);
  const after=K().plan(next,ds),same=(n,[x,y])=>n.startMin===x&&n.endMin===y;
  const moved=rows.find((r,k)=>{const n=after[k],id=r.entry.id;return !same(n,id===aId?want.a:id===bId?want.b:[r.startMin,r.endMin]);});
  if(moved)return {error:`That would move ${name(moved.entry)} too, so nothing was changed.`};
  return {next,a:after[i-1],b:after[i],mode:p.mode};}

 /* A drag or a keyboard change starts from the day as it is now. */
 function begin(date,aId,bId){
  const ds=Stage2Split.dayStart(),log=Stage2Split.log(date),rows=K().plan(log,ds),i=rows.findIndex(r=>r.entry.id===bId);
  const p=i>0&&rows[i-1].entry.id===aId?pair(rows,i,ds):null;if(!p)return null;
  return {date,aId,bId,p,base:p.at,at:p.at,lo:p.lo,hi:p.hi};}
 /* Only the entries that change are shown changing ('a' above the seam, 'b' below), each with now (a minute of the
    day, or null when the day is not today), so its stub can fill to it. `held`: those whose being now differs from
    the day as drawn, for the card (useNow). */
 function preview(s){
  const w=spans(s.p,s.at),rows={},now=Stage2TimeStub.nowMin(s.date),held={},is=(x,y)=>now!=null&&x<=now&&now<y;
  const put=(id,side,[x,y],r)=>{rows[id]={startMin:x,endMin:y,side,now};if(is(x,y)!==is(r.startMin,r.endMin))held[id]=is(x,y);};
  if(s.p.mode!=='below')put(s.aId,'a',w.a,s.p.a);
  if(s.p.mode!=='above')put(s.bId,'b',w.b,s.p.b);
  show({date:s.date,seam:s.bId,at:s.at,rows,held:Object.keys(held).length?held:null});
  if(s.touch)chip(s);}
 const mark=e=>e.locked?'🔒 ':e.startTime?'📌 ':'';

 /* On a touch screen the finger covers the stubs: the same two lines above it. */
 function chip(s){
  let c=document.getElementById('pos-seam-chip');
  if(!c){c=document.createElement('div');c.id='pos-seam-chip';c.className='pos-seam-chip';c.setAttribute('aria-hidden','true');document.body.append(c);}
  const line=(e,fixed,[a,b])=>{const d=document.createElement('div'),w=document.createElement('b');w.textContent=(fixed?mark(e):'')+name(e);d.append(w,' '+Stage2Split.span(a,b)+' · '+length(b-a));return d;};
  const w=spans(s.p,s.at);c.replaceChildren(line(s.p.a.entry,s.p.mode==='below',w.a),line(s.p.b.entry,s.p.mode==='above',w.b));
  const cw=c.offsetWidth,h=c.offsetHeight;c.style.left=Math.round(Math.min(Math.max(8,s.x-cw/2),innerWidth-cw-8))+'px';c.style.top=Math.round(Math.max(8,s.y-h-48))+'px';}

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
  stage2PatchDay(s.date,()=>r.next,said(r));
  show(null);return true;}

 /* The grip, rendered by the day list above each row (`index`) with the day's plan (`rows`). */
 function Stage2Seam({rows,index,dateKey,editing}){
  const ref=g.useRef(null),p=!editing&&pair(rows,index),aId=p?p.a.entry.id:null,bId=p?p.b.entry.id:null,moving=useAt(bId);
  const me=g.useRef({}).current;
  g.useEffect(()=>()=>{if(gesture&&gesture.owner===me)finish(gesture,false);},[]);
  if(!p)return null;
  const at=moving??p.at,w=spans(p,at),an=name(p.a.entry),bn=name(p.b.entry),text=words(p,an,bn);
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
  return el('div',{ref,className:'pos-seam'+(moving!=null?' is-active':''),role:'separator',tabIndex:0,'aria-orientation':'horizontal',
   'aria-label':text.label,'aria-valuemin':p.lo,'aria-valuemax':p.hi,'aria-valuenow':at,'aria-valuetext':text.value(at,w),
   title:text.title,'data-pos-seam':bId,'data-pos-seam-mode':p.mode,
   onPointerDown:down,
   onKeyDown:key,onBlur:blur,onClick:ev=>ev.stopPropagation(),onContextMenu:ev=>ev.preventDefault()});
 }

 /* What a row's stub shows while a seam next to it moves: {startMin, endMin, side: 'a' above the seam, 'b' below},
    or null. Only the rows whose values change are rendered again. */
 function use(id){
  const pick=()=>live&&id?live.rows[id]||null:null,[v,set]=g.useState(pick);
  g.useEffect(()=>{if(!id){set(null);return;}const f=()=>{const n=pick();set(o=>o===n||(o&&n&&o.startMin===n.startMin&&o.endMin===n.endMin&&o.side===n.side&&o.now===n.now)?o:n);};
   subs.add(f);f();return()=>{subs.delete(f);};},[id]);
  return v;}

 /* For the day list (its NOW, border and glow): {id: happening now or not} for the moving entries whose answer differs
    from the day as drawn, or null. It changes only when an entry crosses now, so only then is the day drawn again. */
 function useNow(date){
  const pick=()=>live&&live.date===date?live.held:null,key=o=>o?Object.entries(o).map(([k,v])=>k+':'+v).join():'',[v,set]=g.useState(pick);
  g.useEffect(()=>{const f=()=>{const n=pick();set(o=>key(o)===key(n)?o:n);};subs.add(f);f();return()=>{subs.delete(f);};},[date]);
  return v;}

 /* Where this seam is while it moves, or null. */
 function useAt(id){
  const pick=()=>live&&id&&live.seam===id?live.at:null,[v,set]=g.useState(pick);
  g.useEffect(()=>{const f=()=>set(pick());subs.add(f);f();return()=>{subs.delete(f);};},[id]);
  return v;}

 /* What the grip and the note say, for each kind of seam. */
 function words(p,an,bn){const a=p.a.entry,b=p.b.entry,len=([x,y])=>length(y-x);
  if(p.mode==='above')return {label:`End of ${an} (${bn} keeps its time)`,title:`Drag to move where ${an} ends. ${bn} keeps its time (${mark(b)}${clock(p.b.startMin)}): ${an} can end up to then, not later.`,
   value:(at,w)=>`${clock(at)}: ${an} ${len(w.a)}; ${bn} stays at ${clock(p.b.startMin)}`};
  if(p.mode==='below')return {label:`Start of ${bn} (${an} is locked)`,title:`Drag to move where ${bn} starts. ${an} is locked (until ${clock(p.a.endMin)}): ${bn} can start then or later, and is pinned where you leave it.`,
   value:(at,w)=>`${clock(at)}: ${bn} ${len(w.b)}; ${an} stays until ${clock(p.a.endMin)}`};
  return {label:`End of ${an}, start of ${bn}`,title:`Drag to move where ${an} ends and ${bn} starts`,value:(at,w)=>`${clock(at)}: ${an} ${len(w.a)}, ${bn} ${len(w.b)}`};}
 function said(r){const an=name(r.a.entry),bn=name(r.b.entry),len=x=>length(x.endMin-x.startMin);
  if(r.mode==='above')return `${an} now ends at ${clock(r.a.endMin)} (${len(r.a)}); ${bn} keeps its time (${clock(r.b.startMin)}).`;
  if(r.mode==='below')return r.b.entry.startTime?`${bn} now starts at ${clock(r.b.startMin)} (${len(r.b)}), pinned there after the locked ${an}.`:`${bn} now starts when ${an} ends (${len(r.b)}).`;
  return `${an} now ends at ${clock(r.a.endMin)} (${len(r.a)}); ${bn} starts then (${len(r.b)}).`;}

 return Object.assign(Stage2Seam,{use,useNow,pair,apply,say,PX});
})();
window.Stage2Seam=Stage2Seam;
