/* Touch/pen reordering uses the same domain callback as desktop drag/drop. */
function Stage2ReorderHandle({entry,entries,onReorder,dateKey}) {
  const latest=g.useRef();latest.current={entry,entries,onReorder,dateKey};
  const gesture=g.useRef(null),suppressClick=g.useRef(false);
  const [message,setMessage]=g.useState('');
  const signature=rows=>JSON.stringify(rows.map(row=>[row.id,!!row.locked]));
  function clear() {
    const active=gesture.current;if(!active)return;
    cancelAnimationFrame(active.frame);
    active.source?.classList.remove('pos-reorder-source');
    active.target?.classList.remove('pos-reorder-target');
    gesture.current=null;
  }
  g.useEffect(()=>()=>clear(),[]);
  function targetAt(active) {
    const row=document.elementFromPoint(active.x,active.y)?.closest('[id^="entryrow-"]');
    const id=row?.id.slice('entryrow-'.length);
    const valid=row&&latest.current.entries.some(entry=>entry.id===id);
    if(active.target!==row||!valid) {
      active.target?.classList.remove('pos-reorder-target');active.target=valid?row:null;
      active.target?.classList.add('pos-reorder-target');
    }
    active.targetId=valid?id:null;
    /* Held over another entry: split it around this one (v0.9.82). */
    if(active.moved&&latest.current.dateKey)Stage2Split.over({row:valid?row:null,hostId:active.targetId,date:latest.current.dateKey,dragged:latest.current.entry,x:active.x});
  }
  function scroll(active) {
    if(gesture.current!==active)return;
    if(active.moved) {
      const pane=document.getElementById('pos-panel-daily'),bounds=pane?.getBoundingClientRect();
      const top=bounds?.top||document.getElementById('stage2-status')?.getBoundingClientRect().bottom||0,bottom=bounds?.bottom||window.innerHeight;
      const delta=active.y<top+45?-9:active.y>bottom-60?9:0;
      if(delta) {(pane||window).scrollBy(0,delta);targetAt(active);}
    }
    active.frame=requestAnimationFrame(()=>scroll(active));
  }
  function down(event) {
    event.stopPropagation();
    if(event.pointerType==='mouse'||!event.isPrimary||entry.locked||gesture.current)return;
    event.preventDefault();suppressClick.current=false;
    const active={pointer:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,signature:signature(entries),source:event.currentTarget.closest('[id^="entryrow-"]'),moved:false};
    gesture.current=active;event.currentTarget.setPointerCapture(event.pointerId);
    active.frame=requestAnimationFrame(()=>scroll(active));
  }
  function move(event) {
    const active=gesture.current;if(!active||event.pointerId!==active.pointer)return;
    event.preventDefault();event.stopPropagation();active.x=event.clientX;active.y=event.clientY;
    if(!active.moved&&Math.hypot(active.x-active.startX,active.y-active.startY)>8) {
      active.moved=true;suppressClick.current=true;active.source?.classList.add('pos-reorder-source');
      setMessage('Drag to another entry, then release to move. Hold it on an entry to split that entry around it.');
    }
    if(active.moved)targetAt(active);
  }
  function finish(event,cancelled=false) {
    const active=gesture.current;if(!active||event.pointerId!==active.pointer)return;
    event.stopPropagation();const current=latest.current;
    const from=current.entries.findIndex(row=>row.id===current.entry.id),to=current.entries.findIndex(row=>row.id===active.targetId);
    const changed=active.signature!==signature(current.entries);
    clear();
    if(active.moved&&!cancelled&&!changed&&Stage2Split.drop()){suppressClick.current=true;setMessage('Split the entry around this one.');return;}
    Stage2Split.leave();
    if(active.moved) {
      suppressClick.current=true;
      if(!cancelled&&!changed&&from>=0&&to>=0&&from!==to&&!current.entry.locked)current.onReorder(from,to);
      setMessage(changed?'The list changed during the drag. Try again.':cancelled?'Move cancelled.':'Drag finished.');
    }
  }
  function menu(event) {
    event.stopPropagation();
    if(suppressClick.current){suppressClick.current=false;return;}
    if(entry.locked)return;
    const current=latest.current,index=current.entries.findIndex(row=>row.id===current.entry.id),original=signature(current.entries);
    const dialog=document.createElement('dialog');dialog.className='pos-reorder-menu';
    const title=document.createElement('h3');title.textContent='Move entry';
    const hint=document.createElement('p');hint.textContent='Choose a direction, or close and drag the ⠿ handle.';
    dialog.append(title,hint);
    for(const [label,offset] of [['Move up',-1],['Move down',1]]) {
      const button=document.createElement('button');button.textContent=label;
      button.disabled=index+offset<0||index+offset>=current.entries.length;
      button.onclick=()=>{
        const fresh=latest.current;
        if(signature(fresh.entries)===original&&!fresh.entry.locked)fresh.onReorder(index,index+offset);
        else setMessage('The list changed. Open the move menu again.');
        dialog.close();
      };dialog.append(button);
    }
    const close=document.createElement('button');close.textContent='Cancel';close.onclick=()=>dialog.close();dialog.append(close);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }
  return g.createElement(g.Fragment,null,
    g.createElement('button',{type:'button',className:'pos-reorder-handle',disabled:entry.locked,title:entry.locked?'Unlock this entry to reorder':'Drag to reorder, or tap for move options','aria-label':entry.locked?'Entry locked':'Reorder entry',onPointerDown:down,onPointerMove:move,onPointerUp:event=>finish(event),onPointerCancel:event=>finish(event,true),onLostPointerCapture:event=>finish(event,true),onClick:menu,onContextMenu:event=>event.preventDefault()},'⠿'),
    g.createElement('span',{className:'pos-screen-reader',role:'status'},message));
}

/* Moving an entry (v0.9.93) must not push a pinned (📌) or locked entry later: before and after are the day's
   plans (rows with entry, startMin), moved the id of the entry that moved. Returns the first pinned or locked
   entry that would start later, with where it was ({entry, was, now}), or null. */
const Stage2Reorder={pushed(before,after,moved){const was=new Map(before.map(r=>[r.entry.id,r.startMin]));
 const me=after.find(r=>r.entry.id===moved);
 for(const r of after){const e=r.entry;if(e.id===moved||!(e.startTime||e.locked)||!was.has(e.id))continue;if(r.startMin>was.get(e.id))return {entry:e,was:was.get(e.id),now:r.startMin};
  /* A locked entry stays put, so the moved one would run into it instead. */
  if(e.locked&&me&&me.startMin<r.endMin&&me.endMin>r.startMin)return {entry:e,was:r.startMin,now:r.startMin};}
 return null;},
 label(taxonomy,id){const find=list=>{for(const n of list||[]){if(n.id===id)return n;const x=find(n.children);if(x)return x;}return null;};return find(taxonomy)?.label||'this entry';}};
window.Stage2Reorder=Stage2Reorder;

/* The 📌 beside an entry's time is a switch (v0.9.110). Pinned, the entry keeps that start whatever comes before it,
   and a move that would push it later is refused (Stage2Reorder.pushed); unpinned, it starts where the entry above
   ends. A click pins it at the time it shows now, or unpins it, which can move it earlier (never anything later);
   the note that follows says where it is and can undo it. A locked entry keeps its time anyway: its pin is shown,
   as before, but is not a switch. Faint while unpinned, so there is something to press.
   A locked entry shows 🔒 in its place (v0.9.124); the lock's switch is among the row's buttons (src/entry-lock.js). */
function Stage2PinToggle({entry,dateKey,row}){
 const el=g.createElement,pinned=!!entry.startTime,name=Stage2Split.label(entry.activityId);
 if(entry.locked)return el('span',{className:'pos-lock-mark',title:'Locked: it keeps this time',role:'img','aria-label':'Locked'},'\xA0🔒');
 const at=row?Stage2Split.clock(row.startMin):'';
 const toggle=ev=>{ev.stopPropagation();ev.preventDefault();
  const ds=Stage2Split.dayStart(),before=Stage2Split.log(dateKey),i=before.findIndex(e=>e.id===entry.id);if(i<0)return;
  const was=PersonalOSKernel.plan(before,ds).find(r=>r.entry.id===entry.id);if(!was)return;
  const next=before.slice(),pin=!before[i].startTime;next[i]={...before[i],startTime:pin?PersonalOSKernel.formatTime(was.startMin):null};
  stage2Repository.commit({['log:'+dateKey]:next});
  const now=PersonalOSKernel.plan(next,ds).find(r=>r.entry.id===entry.id)||was;
  Stage2Split.note(pin?`Pinned ${name} at ${Stage2Split.clock(now.startMin)}: it keeps this time.`
   :`Unpinned ${name}: it follows the entry above${now.startMin!==was.startMin?`, so it now starts at ${Stage2Split.clock(now.startMin)}`:''}.`,
   ()=>{if(JSON.stringify(Stage2Split.log(dateKey))!==JSON.stringify(next))return 'The day has changed since, so this can no longer be undone here.';stage2Repository.commit({['log:'+dateKey]:before});return '';});};
 return el('button',{type:'button',className:'pos-pin','aria-pressed':String(pinned),onClick:toggle,onKeyDown:ev=>ev.stopPropagation(),
  title:pinned?`Pinned at ${at}: it keeps this time. Click to unpin it, so it follows the entry above.`:`Not pinned: it follows the entry above. Click to pin it at ${at}.`,
  'aria-label':pinned?`Unpin ${name} (pinned at ${at})`:`Pin ${name} at ${at}`},'📌');
}
