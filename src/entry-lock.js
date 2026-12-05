/* The lock on the row (v0.9.124). A locked entry keeps its time, and nothing moves, changes or removes it until
   it is unlocked. Its stub shows 🔒 where an entry shows its 📌 (a locked entry always keeps its time, so its pin
   was never a switch). Among the row's buttons:
   - a faint 🔓 locks the entry where it is now, pinning it at the start it shows;
   - a 🔒 asks for "unlock" to be typed, as a click on a locked entry's times or name does, then unlocks it.
     It stays pinned at its time; the 📌 unpins it.
   The note that follows says what happened and can undo it while the day is as it left it. */
function Stage2LockToggle({entry,dateKey,row}){
 const el=g.createElement,anchor=g.useRef(null),[asking,setAsking]=g.useState(false),[typed,setTyped]=g.useState('');
 const name=Stage2Split.label(entry.activityId),at=row?Stage2Split.clock(row.startMin):'',locked=!!entry.locked;
 const close=()=>{setAsking(false);setTyped('');};
 const lock=()=>stage2PatchEntry(dateKey,entry.id,e=>({...e,locked:true,startTime:e.startTime||(row?PersonalOSKernel.formatTime(row.startMin):null)}),
  `Locked ${name} at ${at}: nothing moves, changes or removes it until you unlock it.`);
 const unlock=()=>{close();Stage2LockToggle.unlock(dateKey,entry,row);};
 const ok=typed.trim().toLowerCase()==='unlock';
 return el(g.Fragment,null,
  el('button',{type:'button',ref:anchor,className:'pos-row-lock','aria-pressed':String(locked),'aria-haspopup':locked?'dialog':undefined,'aria-expanded':locked?String(asking):undefined,
    title:locked?`Locked at ${at}. Unlock it (you type “unlock”)`:`Lock ${name} at ${at}: nothing can move, change or remove it until you unlock it`,
    'aria-label':locked?`Unlock ${name}`:`Lock ${name} at ${at}`,
    onClick:ev=>{ev.stopPropagation();if(!locked)lock();else if(asking)close();else setAsking(true);},onKeyDown:ev=>ev.stopPropagation()},locked?'🔒':'🔓'),
  asking&&el(Stage2RowPop,{anchor,title:'Unlock',label:name,name:'lock',onOutside:close,onEscape:close},
   el('div',{className:'pos-stub-why',style:{marginTop:0,marginBottom:8}},'Type “unlock” to let it be moved, changed or removed.'),
   el('div',{className:'pos-stub-field'},el('input',{'aria-label':'Type unlock',autoComplete:'off',autoCapitalize:'none',spellCheck:false,value:typed,placeholder:'unlock',
    onChange:ev=>setTyped(ev.target.value),onKeyDown:ev=>{if(ev.key==='Enter'&&ok){ev.preventDefault();ev.stopPropagation();unlock();anchor.current?.focus();}}})),
   el('div',{className:'pos-stub-actions'},el('button',{type:'button',onClick:()=>{close();anchor.current?.focus();}},'Cancel'),
    el('button',{type:'button',className:'is-primary',disabled:!ok,onClick:()=>{unlock();anchor.current?.focus();}},'Unlock'))));
}
/* Unlocking, from the 🔒 or from the prompt a click on a locked entry's times or name opens (v0.9.127: there is no
   editor to open once unlocked, so typing "unlock" unlocks it). */
Stage2LockToggle.unlock=function(dateKey,entry,row){const name=Stage2Split.label(entry.activityId),at=row?Stage2Split.clock(row.startMin):'';
 return stage2PatchEntry(dateKey,entry.id,{locked:false},`Unlocked ${name}. It stays pinned at ${at}; the 📌 unpins it.`);};
window.Stage2LockToggle=Stage2LockToggle;
