/* The small popover a row's control opens (v0.9.126), shared by the lock, the price and the activity: the time
   stub's own editor look (.pos-stub-pop), placed under its button or above it when there is no room, following
   the page as it scrolls. A press anywhere else calls onOutside (the caller decides whether that saves or
   cancels); Escape calls onEscape and gives the focus back to the button. Events stay inside, so the row under
   it does not take them as a click on the entry. */
function Stage2RowPop({anchor,title,label,name,wide,onOutside,onEscape,children}){
 const el=g.createElement,box=g.useRef(null),[pos,setPos]=g.useState(null),latest=g.useRef({});
 latest.current={onOutside,onEscape};
 const stop=ev=>ev.stopPropagation();
 g.useLayoutEffect(()=>{
  const place=()=>{const a=anchor.current,b=box.current;if(!a||!b)return;const r=a.getBoundingClientRect(),w=b.offsetWidth,h=b.offsetHeight;
   const left=Math.min(Math.max(8,r.left+r.width/2-w/2),innerWidth-w-8),below=r.bottom+8,above=r.top-h-8,up=below+h>innerHeight-8&&above>8;
   setPos({left,top:up?above:below,up,caret:Math.min(Math.max(14,r.left+r.width/2-left),w-14)});};
  place();const field=box.current?.querySelector('input,select,textarea,button');field?.focus({preventScroll:true});
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(place):null;ro?.observe(box.current);
  addEventListener('resize',place);addEventListener('scroll',place,true);
  return()=>{ro?.disconnect();removeEventListener('resize',place);removeEventListener('scroll',place,true);};},[]);
 g.useEffect(()=>{const down=ev=>{if(box.current?.contains(ev.target)||anchor.current?.contains(ev.target))return;latest.current.onOutside?.();};
  /* Escape with the focus nowhere in particular (a button inside was just removed) closes it too. */
  const esc=ev=>{if(ev.key==='Escape'&&!ev.defaultPrevented&&(document.activeElement===document.body||!document.activeElement)){ev.preventDefault();latest.current.onEscape?.();anchor.current?.focus();}};
  document.addEventListener('pointerdown',down,true);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('pointerdown',down,true);document.removeEventListener('keydown',esc);};},[]);
 const key=ev=>{ev.stopPropagation();if(ev.key==='Escape'){ev.preventDefault();latest.current.onEscape?.();anchor.current?.focus();}};
 return m().createPortal(el('div',{ref:box,role:'dialog','aria-label':title+(label?' of '+label:''),className:'pos-stub-pop pos-row-pop'+(wide?' is-wide':'')+(pos?.up?' is-up':''),
   style:{left:pos?pos.left:-9999,top:pos?pos.top:-9999,'--caret':(pos?pos.caret:24)+'px'},onClick:stop,onMouseDown:stop,onPointerDown:stop,onKeyDown:key,'data-pos-row-pop':name},
  el('div',{className:'pos-stub-pop-head'},el('b',null,title),label?el('span',null,label):null),children),document.body);
}
window.Stage2RowPop=Stage2RowPop;

/* Changing one entry of a day directly, with the note that follows offering Undo while the day is as it left it
   (the pin's way, v0.9.110). `patch` is the fields to change, or a function from the entry to the whole new entry.
   Returns the entry as saved, or null when it is no longer in the day. */
function stage2PatchEntry(dateKey,id,patch,text){
 const before=Stage2Split.log(dateKey),i=before.findIndex(e=>e.id===id);if(i<0)return null;
 const next=before.slice();next[i]=typeof patch==='function'?patch(before[i]):{...before[i],...patch};
 stage2Repository.commit({['log:'+dateKey]:next});
 if(text)Stage2Split.note(text,()=>{if(JSON.stringify(Stage2Split.log(dateKey))!==JSON.stringify(next))return 'The day has changed since, so this can no longer be undone here.';stage2Repository.commit({['log:'+dateKey]:before});return '';});
 return next[i];
}
window.stage2PatchEntry=stage2PatchEntry;
