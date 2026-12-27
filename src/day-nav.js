/* Moving between days (v0.9.94): ← and → on a keyboard, a swipe left or right on a phone. Neither acts while
   typing, inside an open entry editor or Spirit, on something that already uses the arrows (a slider, a list,
   a menu), on a drag, or on something that scrolls sideways. */
const Stage2DayNav={
 shift(date,days){const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+days);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');},
 busy(target){const el=target instanceof Element?target:null;if(!el)return false;
  if(el.closest('input,textarea,select,[contenteditable=""],[contenteditable=true],[role=slider],[role=listbox],[role=menu],[role=tablist],[role=radiogroup],[role=dialog],[role=alertdialog],dialog,[data-pos-entry-form],.sp-shell,.pos-split-panel,.pos-reorder-handle'))return true;
  return false;},
 sideways(el,stop){for(let x=el instanceof Element?el:null;x&&x!==stop;x=x.parentElement){const o=getComputedStyle(x).overflowX;if((o==='auto'||o==='scroll')&&x.scrollWidth>x.clientWidth+2)return true;}return false;},
 key(event,go){if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return false;
  if(this.busy(event.target)||this.busy(document.activeElement))return false;
  if(document.querySelector('dialog[open]:not(.an-window),[aria-modal=true]'))return false;
  event.preventDefault();go(event.key==='ArrowRight'?1:-1);return true;},
 /* A swipe: mostly sideways, at least 60 px, within 1.2 s, one finger. Left is the next day, right the day before. */
 swipe(start,end){if(!start||!end)return 0;const dx=end.x-start.x,dy=end.y-start.y,dt=end.t-start.t;
  return Math.abs(dx)>=60&&Math.abs(dx)>Math.abs(dy)*2&&dt<=1200?(dx<0?1:-1):0;},
 use(ref,go){const latest=g.useRef(go);latest.current=go;
  g.useEffect(()=>{const onKey=e=>Stage2DayNav.key(e,d=>latest.current(d));document.addEventListener('keydown',onKey);
   /* Listened to on the page and checked against the day's element as it is now, so a re-rendered day keeps it. */
   let start=null;
   const down=e=>{const el=ref.current;if(e.touches.length!==1||!el||!el.contains(e.target)||Stage2DayNav.busy(e.target)||Stage2DayNav.sideways(e.target,el)||window.Stage2Split?.drag?.armed){start=null;return;}const t=e.touches[0];start={x:t.clientX,y:t.clientY,t:Date.now()};};
   const up=e=>{if(!start)return;const t=e.changedTouches[0],d=Stage2DayNav.swipe(start,{x:t.clientX,y:t.clientY,t:Date.now()});start=null;if(d)latest.current(d);};
   const cancel=()=>{start=null;};
   document.addEventListener('touchstart',down,{passive:true});document.addEventListener('touchend',up,{passive:true});document.addEventListener('touchcancel',cancel,{passive:true});
   return ()=>{document.removeEventListener('keydown',onKey);document.removeEventListener('touchstart',down);document.removeEventListener('touchend',up);document.removeEventListener('touchcancel',cancel);};},[]);}
};
window.Stage2DayNav=Stage2DayNav;

/* Overspill (v0.9.94): on a day whose last entries run past the next day's start, even by 5 minutes, it asks
   to add the rest to the next day. Dismissing it is remembered for that amount, shared with the next day's
   "carried over" line. */
function Stage2SpillAsk({dateKey,minutes,onMove,dayStart}){
 const next=Stage2DayNav.shift(dateKey,1),acked=()=>(stage2Repository.read('overflow-ack')||{})[next]===minutes;
 const [hidden,setHidden]=g.useState(acked);g.useEffect(()=>setHidden(acked()),[dateKey,minutes]);
 if(!(minutes>0)||hidden)return null;
 const fmt=m=>m>=60?Math.floor(m/60)+'h'+(m%60?' '+(m%60)+'m':''):m+'m';
 const label=new Date(next+'T12:00:00').toLocaleDateString('en-US',{weekday:'long'});
 const dismiss=()=>{stage2Repository.commit({'overflow-ack':{...(stage2Repository.read('overflow-ack')||{}),[next]:minutes}});setHidden(true);};
 return g.createElement('div',{className:'pos-spill-ask',role:'group','aria-label':'Runs into the next day'},
  g.createElement('span',null,'⏱ ',g.createElement('b',null,fmt(minutes)),' of this day runs past '+dayStart+' into '+label+'. Add it to '+label+'?'),
  g.createElement('button',{type:'button',className:'pos-spill-move',onClick:()=>{if(onMove&&onMove())setHidden(true);}},'Add to '+label),
  g.createElement('button',{type:'button',className:'pos-spill-dismiss','aria-label':'Not now',title:'Not now',onClick:dismiss},'×'));}
