/* The long notes' editor as a window over the day, not a wall in front of it (v0.9.159). It is a dialog that is
   not modal, so everything behind it works while it is open: entries are added, dragged, resized, and their ⤢
   takes the window over. On a laptop it opens large, as before; the header drags it, its edges and corners
   resize it, and it never leaves the screen by more than its header can be caught by. On a phone (650 px or
   less) it is a sheet from the bottom, whose top edge or header sets its height. The place lasts while the
   window does, entry to entry; closing forgets it. */
const Stage2NoteWindow={
 MIN_W:340,MIN_H:240,KEEP:120,HEAD:48,SHEET:.6,SHEET_MIN:150,STRIP:52,NARROW:760,
 current:null,
 phone(){return matchMedia('(max-width:650px)').matches;},
 /* Whether the window is over this point: a drag in the day must not aim at an entry hidden under it. */
 covers(x,y){const r=this.current?.dialog.getBoundingClientRect();return !!r&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;},
 /* The day's visible bottom: the sheet's top edge while there is one, so a drag scrolls before reaching it. */
 floor(bottom){const d=this.current?.dialog;return d?.dataset.mode==='sheet'?Math.min(bottom,d.getBoundingClientRect().top):bottom;},
 /* A box kept on screen: any size from the smallest to the screen's, its header always within reach. */
 fit(b){const width=Math.min(Math.max(b.width,this.MIN_W),innerWidth),height=Math.min(Math.max(b.height,this.MIN_H),innerHeight);
  return {width,height,left:Math.min(Math.max(b.left,this.KEEP-width),innerWidth-this.KEEP),top:Math.min(Math.max(b.top,0),innerHeight-this.HEAD)};},
 /* The box after an edge ('n','se'…) moved by dx, dy: the opposite edge stays where it is. */
 resized(b,edge,dx,dy){let {left,top,width,height}=b;const right=left+width,bottom=top+height;
  if(edge.includes('e'))width=Math.min(Math.max(width+dx,this.MIN_W),Math.max(this.MIN_W,innerWidth-left));
  if(edge.includes('s'))height=Math.min(Math.max(height+dy,this.MIN_H),Math.max(this.MIN_H,innerHeight-top));
  if(edge.includes('w')){left=Math.min(Math.max(left+dx,Math.min(0,b.left)),right-this.MIN_W);width=right-left;}
  if(edge.includes('n')){top=Math.min(Math.max(top+dy,0),bottom-this.MIN_H);height=bottom-top;}
  return {left,top,width,height};},
 attach(dialog,header,place){
  const W=this,state={dialog,box:place?.box||null,sheet:place?.sheet||null},root=document.documentElement;
  const part=(cls,edge)=>{const n=document.createElement('div');n.className=cls;n.setAttribute('aria-hidden','true');if(edge)n.dataset.edge=edge;return n;};
  const grab=part('an-grab'),grips=['n','s','e','w','ne','nw','se','sw'].map(e=>part('an-grip',e));
  dialog.classList.add('an-window');dialog.prepend(grab);dialog.append(...grips);
  const set=styles=>{for(const k of ['left','top','right','bottom','width','height','margin','maxWidth','maxHeight'])dialog.style[k]=styles[k]??'';};
  const px=n=>Math.round(n)+'px';
  function apply(){
   if(W.phone()){
    /* The keyboard takes the bottom of the page without changing its height. Writing here, the sheet stands on the
       keyboard; writing in the day, it steps down to its title so the field being written in is not under it. */
    const v=window.visualViewport,shown=v&&Math.abs(v.scale-1)<.02?v:null,bottom=shown?Math.min(innerHeight,shown.offsetTop+shown.height):innerHeight,hidden=innerHeight-bottom,keys=hidden>120;
    const want=Math.min(Math.max(state.sheet??innerHeight*W.SHEET,W.SHEET_MIN),innerHeight),mine=dialog.contains(document.activeElement);
    const height=!keys?want:mine?Math.min(want,shown.height):W.STRIP;
    dialog.dataset.mode='sheet';set({left:'0',right:'0',top:'auto',bottom:px(keys?hidden:0),width:'auto',height:px(height),margin:'0',maxWidth:'none',maxHeight:'none'});
    root.dataset.posNoteSheet='';root.style.setProperty('--pos-note-sheet',px(want));
   }else{
    dialog.dataset.mode='window';delete root.dataset.posNoteSheet;root.style.removeProperty('--pos-note-sheet');
    if(state.box){const b=state.box=W.fit(state.box);set({left:px(b.left),top:px(b.top),right:'auto',bottom:'auto',width:px(b.width),height:px(b.height),margin:'0',maxWidth:'none',maxHeight:'none'});}else set({});
   }
   dialog.toggleAttribute('data-narrow',dialog.getBoundingClientRect().width<W.NARROW);
   /* What follows the field on a scroll (the microphone) follows the window too. */
   dialog.dispatchEvent(new Event('scroll'));
  }
  let drag=null;
  const down=event=>{
   if(event.button!==0||!event.isPrimary||drag||event.target.closest('button,a,input,select,textarea,summary'))return;
   const sheet=W.phone(),r=dialog.getBoundingClientRect(),from=event.currentTarget;
   event.preventDefault();from.setPointerCapture(event.pointerId);
   drag={id:event.pointerId,from,sheet,edge:from.dataset.edge||'',x:event.clientX,y:event.clientY,start:{left:r.left,top:r.top,width:r.width,height:r.height},moved:false};};
  const move=event=>{
   if(event.pointerId!==drag?.id)return;event.preventDefault();
   const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<4)return;
   if(!drag.moved){drag.moved=true;dialog.dataset.dragging='';}
   const b=drag.start;
   if(drag.sheet)state.sheet=Math.min(Math.max(b.height-dy,W.SHEET_MIN),innerHeight);
   else state.box=drag.edge?W.resized(b,drag.edge,dx,dy):{...b,left:b.left+dx,top:b.top+dy};
   apply();};
  const up=event=>{if(event.pointerId!==drag?.id)return;drag=null;delete dialog.dataset.dragging;};
  const hold=event=>{if(!event.target.closest('button,a,input,select,textarea,summary'))event.preventDefault();};
  for(const n of [grab,header,...grips]){n.addEventListener('pointerdown',down);n.addEventListener('pointermove',move);n.addEventListener('pointerup',up);n.addEventListener('pointercancel',up);n.addEventListener('lostpointercapture',up);
   /* The caret stays in the writing while the window is moved. */
   n.addEventListener('mousedown',hold);}
  /* An entry dragged in the day and let go over the window goes nowhere: without this its text would be
     dropped into the writing. Text moved within the writing, and files from outside, are untouched. */
  let foreign=false;
  const began=event=>{foreign=!dialog.contains(event.target);},ended=()=>{foreign=false;};
  const refuse=event=>{if(!foreign)return;event.preventDefault();event.stopPropagation();if(event.type==='drop')foreign=false;else event.dataTransfer.dropEffect='none';};
  dialog.addEventListener('dragover',refuse,true);dialog.addEventListener('drop',refuse,true);
  document.addEventListener('dragstart',began,true);document.addEventListener('dragend',ended,true);document.addEventListener('pointerdown',ended,true);
  const focus=()=>{if(W.phone())setTimeout(()=>{if(W.current===state)apply();},0);};
  addEventListener('resize',apply);window.visualViewport?.addEventListener('resize',apply);window.visualViewport?.addEventListener('scroll',apply);
  document.addEventListener('focusin',focus);
  state.apply=apply;
  state.place=()=>({box:state.box,sheet:state.sheet});
  state.detach=()=>{removeEventListener('resize',apply);window.visualViewport?.removeEventListener('resize',apply);window.visualViewport?.removeEventListener('scroll',apply);
   document.removeEventListener('focusin',focus);document.removeEventListener('dragstart',began,true);document.removeEventListener('dragend',ended,true);document.removeEventListener('pointerdown',ended,true);
   if(W.current===state){W.current=null;delete root.dataset.posNoteSheet;root.style.removeProperty('--pos-note-sheet');}};
  W.current=state;apply();return state;
 },
 /* On a phone, the entry being written about is brought above the sheet if the sheet covers it. */
 reveal(id){if(this.current?.dialog.dataset.mode!=='sheet')return;const row=document.getElementById('entryrow-'+id),pane=document.getElementById('pos-panel-daily');if(!row||!pane)return;
  const over=row.getBoundingClientRect().bottom+8-this.floor(innerHeight);if(over>0)pane.scrollBy(0,over);}
};
window.Stage2NoteWindow=Stage2NoteWindow;
