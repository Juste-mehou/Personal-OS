/* Busy: whether the owner is doing something in the OS right now (v0.9.138).
   Doing something is a key or an input anywhere in the OS (Spirit's window included), or a click, a tap or a
   drag. Scrolling and a mouse passing over the window are not (the owner's choices of 2026-12-07). It lasts a
   minute after the last such action, and ends at once when the page is hidden. Only the owner's own actions
   count: events the page makes itself are not trusted.
   A finger is a tap or a drag only once the browser has not taken it as a scroll: a touch counts when it is
   lifted (a scroll ends in pointercancel, never pointerup), or when it has moved for a quarter of a second
   without being cancelled (a drag the page handles, such as the seam's grip). A mouse counts when pressed,
   except on a scrollbar, and while it drags.
   Work that can wait reads active() and listens for 'pos-busy' (detail {busy}); the voice prepared ahead for
   Anki (src/voice-review.js) waits on it. Unlike PersonalOSWriting, which only Spirit's jobs wait on, this
   counts Spirit's window and every click. */
const PersonalOSBusy=(()=>{
 /* Tests shorten the minute: {"holdMs":…} in pos:busy:lab. */
 const HOLD=(()=>{try{return Number(JSON.parse(localStorage.getItem('pos:busy:lab')||'null')?.holdMs)||60000;}catch{return 60000;}})(),DRAG_MS=250,MODS=new Set(['Shift','Control','Alt','Meta','CapsLock','Fn','AltGraph','OS']);
 let on=false,last=0,timer=null;const fingers=new Map();
 const mark=value=>{if(on===value)return;on=value;try{dispatchEvent(new CustomEvent('pos-busy',{detail:{busy:value}}));}catch{}};
 function check(){
  clearTimeout(timer);timer=null;if(!on)return;
  const left=HOLD-(Date.now()-last);
  if(left>0&&document.visibilityState!=='hidden'){timer=setTimeout(check,left+50);return;}
  mark(false);}
 function act(){
  last=Date.now();if(document.visibilityState==='hidden')return;
  if(!on)mark(true);if(!timer)timer=setTimeout(check,HOLD+50);}
 /* A press on an element's own scrollbar: past its content box. */
 const onScrollbar=e=>{const t=e.target;if(!t||t.nodeType!==1)return false;const w=t.clientWidth,h=t.clientHeight;
  return (w>0&&e.offsetX>w&&t.scrollHeight>h)||(h>0&&e.offsetY>h&&t.scrollWidth>w);};
 const opts={capture:true,passive:true};
 addEventListener('keydown',e=>{if(e.isTrusted&&!MODS.has(e.key))act();},opts);
 addEventListener('input',e=>{if(e.isTrusted)act();},opts);
 addEventListener('pointerdown',e=>{if(!e.isTrusted)return;
  if(e.pointerType==='touch'){fingers.set(e.pointerId,Date.now());return;}
  if(!onScrollbar(e))act();},opts);
 addEventListener('pointermove',e=>{if(!e.isTrusted)return;
  if(e.pointerType==='touch'){const at=fingers.get(e.pointerId);if(at!=null&&Date.now()-at>=DRAG_MS)act();return;}
  if(e.buttons)act();},opts);
 addEventListener('pointerup',e=>{if(!e.isTrusted||e.pointerType!=='touch')return;if(fingers.delete(e.pointerId))act();},opts);
 addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);},opts);
 /* A drag the browser carries (draggable cards): no pointer events while it lasts. */
 addEventListener('drag',e=>{if(e.isTrusted)act();},opts);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){fingers.clear();check();}});
 return Object.freeze({
  active:()=>on,
  /* When the last action was (ms since the epoch; 0 if none yet). */
  get since(){return last;},
  /* How long until it ends without another action (0 when not busy). */
  left:()=>on?Math.max(0,HOLD-(Date.now()-last)):0,
  get holdMs(){return HOLD;}});
})();
window.PersonalOSBusy=PersonalOSBusy;
