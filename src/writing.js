/* Writing: whether the owner is typing in a writing place right now (v0.9.111).
   A writing place is a text field, a textarea or a rich editor anywhere in the OS except Spirit's own
   window and pill, where Spirit answers what is typed. Writing starts with a key or an input there and
   lasts while the focus stays in a writing place, until a minute passes without typing (or the page is
   hidden). Work that can wait (Spirit's jobs and refreshes) asks hold(fn): while the owner writes it
   returns true and fn runs once, in idle time, when writing ends; otherwise it returns false and the
   caller goes on. While writing, <html> carries data-pos-writing (CSS pauses Spirit's halo).
   Speaking counts as writing (v0.9.121): while the microphone records or its words are being written,
   speaking(true) holds writing on whatever the focus does; speaking(false) hands back to the rules above. */
const PersonalOSWriting=(()=>{
 const HOLD=60000,NOT_TEXT=new Set(['checkbox','radio','range','button','submit','reset','file','color','image','hidden']);
 const SKIP_KEYS=new Set(['Tab','Escape','Shift','Control','Alt','Meta','CapsLock']);
 let on=false,lastKey=0,timer=null,talking=false;const waiting=new Set();
 const place=el=>{
  if(!el||el.nodeType!==1||el.closest('.sp-shell, section.sp-day'))return false;
  if(el.isContentEditable)return true;
  if(el.tagName==='TEXTAREA')return !el.readOnly&&!el.disabled;
  if(el.tagName==='INPUT')return !el.readOnly&&!el.disabled&&!NOT_TEXT.has((el.type||'text').toLowerCase());
  return false;};
 const mark=value=>{on=value;try{document.documentElement.toggleAttribute('data-pos-writing',value);dispatchEvent(new CustomEvent('pos-writing',{detail:{writing:value}}));}catch{}};
 const idle=fn=>typeof requestIdleCallback==='function'?requestIdleCallback(fn,{timeout:2000}):setTimeout(fn,0);
 const release=()=>idle(()=>{if(on)return;const fns=[...waiting];waiting.clear();for(const fn of fns){try{fn();}catch(error){console.warn('After writing',error);}}});
 function check(){
  clearTimeout(timer);timer=null;if(!on)return;
  if(talking){timer=setTimeout(check,5000);return;}
  const left=HOLD-(Date.now()-lastKey);
  if(left>0&&document.visibilityState!=='hidden'&&place(document.activeElement)){timer=setTimeout(check,left+50);return;}
  mark(false);release();}
 const touch=event=>{
  if(event.type==='keydown'&&SKIP_KEYS.has(event.key))return;
  if(!place(event.target))return;
  lastKey=Date.now();if(!on)mark(true);
  if(!timer)timer=setTimeout(check,HOLD+50);};
 const soon=()=>{if(on)setTimeout(check,0);};
 document.addEventListener('keydown',touch,true);document.addEventListener('input',touch,true);
 /* Focus moving, a click elsewhere, Escape (which may close the field), hiding the page: is it still writing? */
 document.addEventListener('focusout',soon,true);document.addEventListener('focusin',soon,true);
 document.addEventListener('pointerdown',event=>{if(on&&!place(event.target))setTimeout(check,0);},true);
 document.addEventListener('keydown',event=>{if(on&&event.key==='Escape')setTimeout(check,0);},true);
 document.addEventListener('visibilitychange',soon);
 return Object.freeze({
  active:()=>on,
  /* True while the owner writes: fn then runs once when writing ends (the same fn is queued once). */
  hold(fn){if(!on)return false;waiting.add(fn);return true;},
  drop(fn){waiting.delete(fn);},
  speaking(value){talking=!!value;lastKey=Date.now();if(talking&&!on)mark(true);if(on){clearTimeout(timer);timer=setTimeout(check,talking?5000:HOLD+50);}},
  check,place,
  get holdMs(){return HOLD;}});
})();
window.PersonalOSWriting=PersonalOSWriting;
