/* Dragging a Spirit suggestion into the day (v0.9.110). Every suggestion in the pill that would add an entry
   (a rule's proposal, a rule whose time is taken, a calendar event, a keep-in-mind note's entry or move, a
   to-do's block, the times to offer for one, a swap for a hard to-do) has a ⠿ grip. Dragged onto the day, it
   follows the rules for dragging an entry (reorder.js, split-insert.js):
   - released, it goes into the interstice between the two entries nearest the pointer (v0.9.142: the top half
     of an entry is the one above it, the bottom half the one below it; before, anywhere on an entry was above
     it) and starts where the entry above ends; below the last entry, or anywhere on an empty day, at the end;
   - held on an entry for 1.5 s, it goes inside it, and the entry is cut around it (Stage2Split draws where);
   - it never pushes a pinned or locked entry later.
   Where it lands, it is pinned (PersonalOSSpirit's dropEntry decides and writes; this file only finds the place).
   While it is carried, the pill's panel fades so the day shows, a chip follows the pointer and says where it
   would land or why it cannot, a line marks the place (green, or red where it cannot go), and the day scrolls
   near the top or bottom of its pane. Released anywhere else, or on Escape, nothing changes and the panel comes
   back. Mouse, touch and pen alike (pointer events). */
const SpiritDrop={
 active:null,recent:0,
 /* opts: {date, what, minutes, activityId, locked, without, section, run(drop) → result, done(result)} */
 start(ev,opts){
  if(this.active||!ev.isPrimary||ev.pointerType==='mouse'&&ev.button!==0)return;
  ev.preventDefault();ev.stopPropagation();
  const handle=ev.currentTarget;try{handle.setPointerCapture(ev.pointerId);}catch{}
  const a=this.active={...opts,pointer:ev.pointerId,touch:ev.pointerType!=='mouse',handle,x0:ev.clientX,y0:ev.clientY,x:ev.clientX,y:ev.clientY,moved:false,target:null,key:'',frame:0};
  a.on={move:e=>this.move(e),up:e=>this.up(e),cancel:e=>{if(e.pointerId===a.pointer)this.cancel();},key:e=>{if(e.key==='Escape'&&a.moved){e.preventDefault();e.stopImmediatePropagation();this.cancel();}}};
  addEventListener('pointermove',a.on.move,true);addEventListener('pointerup',a.on.up,true);addEventListener('pointercancel',a.on.cancel,true);addEventListener('keydown',a.on.key,true);
  a.frame=requestAnimationFrame(()=>this.tick(a));},
 move(e){const a=this.active;if(!a||e.pointerId!==a.pointer)return;a.x=e.clientX;a.y=e.clientY;
  if(!a.moved){if(Math.hypot(a.x-a.x0,a.y-a.y0)<6)return;a.moved=true;this.begin(a);}
  e.preventDefault();this.update(a);},
 begin(a){document.getElementById('sp-drop-note')?.remove();a.section?.classList.add('sp-day-dropping');document.body.classList.add('sp-drop-active');
  const g=a.ghost=document.createElement('div');g.className='sp-drop-ghost';g.setAttribute('aria-hidden','true');
  const head=document.createElement('b');head.textContent='⠿ '+a.what+' · '+this.dur(a.minutes);a.line=document.createElement('span');g.append(head,a.line);document.body.append(g);},
 dur(m){m=Math.round(m||0);const h=Math.floor(m/60),r=m%60;return h&&r?h+'h '+r+'m':h?h+'h':r+'m';},
 /* The place under the pointer: {kind:'on', id, row} on an entry (held there, it goes inside it), {kind:'gap'} between
    two, {kind:'end'} below the last entry (row null on an empty day); each with before, the entry it would go above
    (null: at the end), and line, where its line goes ({row, cls: 'above' or 'below'}; Stage2Split.gapAt, the
    interstice nearest the pointer, v0.9.142). Null: not over the day's list. */
 targetAt(a){const ids=(stage2Repository.read('log:'+a.date)||[]).map(e=>e.id),rows=ids.map(id=>document.getElementById('entryrow-'+id)).filter(Boolean);
  const hit=document.elementFromPoint(a.x,a.y);if(!hit||hit.closest('section.sp-day,.an-window'))return null;
  const row=hit.closest('[id^="entryrow-"]'),on=row&&rows.includes(row)?row:null;
  if(!on){const pane=document.getElementById('pos-panel-daily')?.getBoundingClientRect(),inPane=!pane||a.x>=pane.left&&a.x<=pane.right&&a.y>=pane.top&&a.y<=pane.bottom;
   if(!inPane)return null;if(!rows.length)return ids.length?null:{kind:'end',row:null,before:null,line:null};
   const first=rows[0].getBoundingClientRect(),last=rows.at(-1).getBoundingClientRect();
   if(a.x<first.left-28||a.x>first.right+8||a.y<first.top-16)return null;
   if(a.y>=last.bottom)return {kind:'end',row:rows.at(-1),before:null,line:{row:rows.at(-1),cls:'below'}};}
  const g=Stage2Split.gapAt(a.date,a.x,a.y);if(!g)return null;
  return {kind:on?'on':g.before?'gap':'end',id:on?on.id.slice('entryrow-'.length):g.before,row:on||g.row,before:g.before,line:{row:g.row,cls:g.cls}};},
 mark(a,t){const inside=t?.kind==='on'&&Stage2Split.held()?.hostId===t.id;
  a.marked=t?.line&&!inside?Stage2Split.bar({...t.line,before:t.before}):Stage2Split.bar(null);},
 update(a){const t=a.target=this.targetAt(a);
  if(t?.kind==='on')Stage2Split.over({row:t.row,hostId:t.id,date:a.date,dragged:{id:'spirit-drop',activityId:a.activityId,durationMin:a.minutes},x:a.x});else Stage2Split.leave();
  this.mark(a,t);this.say(a);this.place(a);},
 /* The chip: under and right of a mouse pointer, above a finger, always on screen. */
 place(a){const g=a.ghost;if(!g)return;const r=g.getBoundingClientRect(),m=8;
  let x=a.touch?a.x-r.width/2:a.x+16,y=a.touch?a.y-r.height-36:a.y+18;
  x=Math.min(Math.max(m,x),innerWidth-r.width-m);y=Math.min(Math.max(m,y),innerHeight-r.height-m);g.style.left=Math.round(x)+'px';g.style.top=Math.round(y)+'px';},
 /* Where it would land, from Spirit itself (the same code that writes it), worked out again only when the place changes. */
 say(a){const t=a.target,split=t?.kind==='on'?Stage2Split.held():null,d=Stage2Split.drag,short=t?.kind==='on'&&d.armed&&d.hostId===t.id&&!split;
  const key=t?t.kind+':'+(t.id||'')+':'+(t.before||'')+':'+(split?split.offset:short?'short':''):'';
  if(key===a.key&&a.ghost?.dataset.state)return;a.key=key;
  const drop=split?{split,what:a.what}:t?{before:t.before,what:a.what}:null;
  let state='none',text='Drop it on an entry in your day';
  if(drop){let r;try{r=window.PersonalOSSpirit.previewDrop(a.date,{activityId:a.activityId,minutes:a.minutes,locked:a.locked,without:a.without||null},drop);}catch(err){r={ok:false,reason:''};}
   if(r?.ok){state='ok';const w=r.where||'';text=(short?'Too short to go inside it. ':'')+(w?w[0].toUpperCase()+w.slice(1)+' · ':'')+Stage2Split.span(r.start,r.end);}else{state='no';text=r?.reason||'It cannot go there.';}}
  if(a.ghost){a.ghost.dataset.state=state;a.line.textContent=text;}a.marked?.classList.toggle('is-refused',state==='no');},
 /* Every frame: scroll the day near the edges of its pane, and notice when holding on an entry starts the split. */
 tick(a){if(this.active!==a)return;
  if(a.moved){const pane=document.getElementById('pos-panel-daily'),b=pane?.getBoundingClientRect(),top=Math.max(0,b?.top??0),bottom=Stage2NoteWindow.floor(Math.min(innerHeight,b?.bottom??innerHeight)),edge=48;
   const d=a.y<top+edge?-Math.ceil((top+edge-a.y)/4):a.y>bottom-edge?Math.ceil((a.y-bottom+edge)/4):0;
   const before=pane?pane.scrollTop:scrollY;if(d)(pane||window).scrollBy(0,Math.max(-14,Math.min(14,d)));
   const d0=Stage2Split.drag,hk=d0.armed?d0.hostId+':'+d0.offset:'';
   if((pane?pane.scrollTop:scrollY)!==before||hk!==a.heldKey){a.heldKey=hk;this.update(a);}}
  a.frame=requestAnimationFrame(()=>this.tick(a));},
 up(e){const a=this.active;if(!a||e.pointerId!==a.pointer)return;
  if(!a.moved){this.end(a);return;}
  e.preventDefault();e.stopPropagation();a.x=e.clientX;a.y=e.clientY;
  const t=this.targetAt(a),split=t?.kind==='on'?Stage2Split.take():(Stage2Split.leave(),null);this.end(a);this.recent=Date.now();
  if(!t)return;
  const drop=split?{split,what:a.what}:{before:t.before,what:a.what};
  let r;try{r=a.run(drop);}catch(err){console.warn('Spirit drop',err);r={ok:false,reason:'It could not be added there.'};}
  a.done?.(r||{ok:false,reason:''});},
 cancel(){const a=this.active;if(!a)return;Stage2Split.leave();if(a.moved)this.recent=Date.now();this.end(a);},
 end(a){cancelAnimationFrame(a.frame);removeEventListener('pointermove',a.on.move,true);removeEventListener('pointerup',a.on.up,true);removeEventListener('pointercancel',a.on.cancel,true);removeEventListener('keydown',a.on.key,true);
  try{a.handle.releasePointerCapture(a.pointer);}catch{}
  Stage2Split.bar(null);a.ghost?.remove();a.section?.classList.remove('sp-day-dropping');document.body.classList.remove('sp-drop-active');
  if(this.active===a)this.active=null;},
 /* A press on the grip that was the end of a drag is not a click. */
 wasDrag(){return Date.now()-this.recent<500;},
 /* A short line at the bottom of the screen; it has nothing to press, so it never stands in the way. */
 note(text){document.getElementById('sp-drop-note')?.remove();const box=document.createElement('div');box.id='sp-drop-note';box.className='pos-split-note';box.style.pointerEvents='none';box.setAttribute('role','status');box.textContent=text;document.body.append(box);setTimeout(()=>box.remove(),6000);}
};
window.SpiritDrop=SpiritDrop;
