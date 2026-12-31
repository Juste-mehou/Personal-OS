/* The long notes' editor as a window over the day, not a wall in front of it (v0.9.159). It is a dialog that is
   not modal, so everything behind it works while it is open: entries are added, dragged, resized, and their ⤢
   takes the window over. On a laptop it opens large, as before; the header drags it, its edges and corners
   resize it, and it never leaves the screen by more than its header can be caught by. On a phone (650 px or
   less) it is a sheet from the bottom, whose top edge or header sets its height. The place lasts while the
   window does, entry to entry; closing forgets it.
   A card's editor is such a window too (v0.9.169, src/anki.js), so there can be two: the one pressed or written in
   is in front. It says where it stands until it is moved (usual: a box, height null for as tall as what is in it),
   may fill the room there is (big), and is told each time it was placed (placed) and once it was moved (moved). */
const Stage2NoteWindow={
 MIN_W:340,MIN_H:240,KEEP:120,HEAD:48,SHEET:.6,SHEET_MIN:150,STRIP:52,NARROW:760,LOW:380,Z:11000,
 /* From the back to the front. */
 open:[],
 get current(){return this.open.at(-1)||null;},
 phone(){return matchMedia('(max-width:650px)').matches;},
 /* The front one has the place of a single one, so what the app opens over a window is over two. */
 stack(){this.open.forEach((s,i)=>{const under=this.open.length-1-i;s.dialog.style.zIndex=under?this.Z-under:'';});
  const root=document.documentElement,sheet=Math.max(0,...this.open.map(s=>s.room||0));
  if(sheet){root.dataset.posNoteSheet='';root.style.setProperty('--pos-note-sheet',Math.round(sheet)+'px');}else{delete root.dataset.posNoteSheet;root.style.removeProperty('--pos-note-sheet');}},
 front(state){const at=this.open.indexOf(state);if(at<0||at===this.open.length-1)return;this.open.push(...this.open.splice(at,1));this.stack();},
 /* Whether a window is over this point: a drag in the day must not aim at an entry hidden under it. */
 covers(x,y){return this.open.some(s=>{const r=s.dialog.getBoundingClientRect();return x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;});},
 /* The day's visible bottom: the sheet's top edge while there is one, so a drag scrolls before reaching it. */
 floor(bottom){return Math.min(bottom,...this.open.filter(s=>s.dialog.dataset.mode==='sheet').map(s=>s.dialog.getBoundingClientRect().top));},
 /* Where the tab that is open begins, under the header: a window that stands here leaves the tabs in reach. On a low
    screen it needs that room itself. */
 roof(){const top=document.querySelector('.pos-workspace-panel:not([hidden]),#cards-main')?.getBoundingClientRect().top||0;return Math.round(Math.max(8,Math.min(top+8,innerHeight-488)));},
 /* A box kept on screen: any size from the smallest to the screen's, its header always within reach. */
 fit(b){const width=Math.min(Math.max(b.width,this.MIN_W),innerWidth),height=b.height==null?null:Math.min(Math.max(b.height,this.MIN_H),innerHeight);
  return {width,height,left:Math.min(Math.max(b.left,this.KEEP-width),innerWidth-this.KEEP),top:Math.min(Math.max(b.top,0),innerHeight-this.HEAD)};},
 /* The box after an edge ('n','se'…) moved by dx, dy: the opposite edge stays where it is. */
 resized(b,edge,dx,dy){let {left,top,width,height}=b;const right=left+width,bottom=top+height;
  if(edge.includes('e'))width=Math.min(Math.max(width+dx,this.MIN_W),Math.max(this.MIN_W,innerWidth-left));
  if(edge.includes('s'))height=Math.min(Math.max(height+dy,this.MIN_H),Math.max(this.MIN_H,innerHeight-top));
  if(edge.includes('w')){left=Math.min(Math.max(left+dx,Math.min(0,b.left)),right-this.MIN_W);width=right-left;}
  if(edge.includes('n')){top=Math.min(Math.max(top+dy,0),bottom-this.MIN_H);height=bottom-top;}
  return {left,top,width,height};},
 attach(dialog,header,place,{usual=null,placed=null,moved=null}={}){
  const W=this,state={dialog,box:place?.box||null,sheet:place?.sheet||null,big:!!place?.big,room:0,least:0};
  const part=(cls,edge)=>{const n=document.createElement('div');n.className=cls;n.setAttribute('aria-hidden','true');if(edge)n.dataset.edge=edge;return n;};
  const grab=part('an-grab'),grips=['n','s','e','w','ne','nw','se','sw'].map(e=>part('an-grip',e));
  dialog.classList.add('an-window');dialog.prepend(grab);dialog.append(...grips);
  const set=styles=>{for(const k of ['left','top','right','bottom','width','height','margin','maxWidth','maxHeight','minHeight'])dialog.style[k]=styles[k]??'';};
  const px=n=>Math.round(n)+'px';
  /* Where it stands on a laptop: null for the place its styles give it. */
  const box=()=>{if(state.big){const top=W.roof();return {left:12,top,width:innerWidth-24,height:innerHeight-top-12};}return state.box?state.box=W.fit(state.box):usual?.()||null;};
  function apply(){
   /* The keyboard takes the bottom of the page without changing its height. */
   const v=window.visualViewport,shown=v&&Math.abs(v.scale-1)<.02?v:null,bottom=shown?Math.min(innerHeight,shown.offsetTop+shown.height):innerHeight,hidden=innerHeight-bottom,keys=hidden>120,mine=dialog.contains(document.activeElement);
   if(W.phone()){
    /* Writing here, the sheet stands on the keyboard; writing in the day, it steps down to its title so the field
       being written in is not under it. It ends under a phone's clock, where its header can still be caught. */
    const clock=parseFloat(getComputedStyle(document.body).paddingTop)||0;
    const want=Math.min(Math.max(state.sheet??innerHeight*W.SHEET,W.SHEET_MIN),innerHeight-clock);
    const height=!keys?want:mine?Math.min(want,shown.height):W.STRIP;
    dialog.dataset.mode='sheet';set({left:'0',right:'0',top:'auto',bottom:px(keys?hidden:0),width:'auto',height:px(height),margin:'0',maxWidth:'none',maxHeight:'none'});
    state.room=want;
   }else{
    dialog.dataset.mode='window';state.room=0;
    let b=box();
    if(b){
     /* Written in over a tablet's keyboard, it stands in what is left to see. */
     let end=innerHeight;if(keys&&mine){const lo=shown.offsetTop+4,hi=bottom-4;if(b.top<lo||b.top+(b.height??W.MIN_H)>hi)b={...b,top:lo,height:b.height==null?null:Math.min(b.height,hi-lo)};end=hi+8;}
     /* As tall as what is in it, down to the bottom of the screen: moved lower it is lower, so its last line stays in sight. */
     const most=Math.max(end-b.top-8,end<innerHeight?0:W.LOW);
     set({left:px(b.left),top:px(b.top),right:'auto',bottom:'auto',width:px(b.width),height:b.height==null?'auto':px(b.height),margin:'0',maxWidth:'none',maxHeight:b.height==null?px(most):'none',minHeight:b.height==null&&state.least?px(Math.min(state.least,most)):''});}
    else set({});
   }
   W.stack();dialog.toggleAttribute('data-narrow',dialog.getBoundingClientRect().width<W.NARROW);
   placed?.({keys:keys&&mine,seen:shown?.height??innerHeight});
   /* What follows the field on a scroll (the microphone) follows the window too. */
   dialog.dispatchEvent(new Event('scroll'));
  }
  let drag=null;
  const down=event=>{
   if(event.button!==0||!event.isPrimary||drag||event.target.closest('button,a,input,select,textarea,summary'))return;
   const sheet=W.phone(),r=dialog.getBoundingClientRect(),from=event.currentTarget;
   event.preventDefault();from.setPointerCapture(event.pointerId);
   drag={id:event.pointerId,from,sheet,edge:from.dataset.edge||'',x:event.clientX,y:event.clientY,start:{left:r.left,top:r.top,width:r.width,height:r.height},moved:false,free:!sheet&&box()?.height===null};};
  const move=event=>{
   if(event.pointerId!==drag?.id)return;event.preventDefault();
   const dx=event.clientX-drag.x,dy=event.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<4)return;
   if(!drag.moved){drag.moved=true;dialog.dataset.dragging='';
    /* One that fills the room, pulled by its header, is its own size again, under the pointer. */
    if(state.big&&!drag.sheet){state.big=false;const own=drag.edge?null:box();if(own){const r=drag.start;drag.start={left:drag.x-own.width*(drag.x-r.left)/r.width,top:r.top,width:own.width,height:own.height};drag.free=own.height==null;}}}
   const b=drag.start;
   if(drag.sheet)state.sheet=Math.min(Math.max(b.height-dy,W.SHEET_MIN),innerHeight);
   else state.box=drag.edge?W.resized(b,drag.edge,dx,dy):{...b,left:b.left+dx,top:b.top+dy};
   /* As tall as what is in it, until its height itself is pulled. */
   if(drag.free&&!/[ns]/.test(drag.edge))state.box.height=null;
   apply();};
  const up=event=>{if(event.pointerId!==drag?.id)return;const was=drag.moved;drag=null;delete dialog.dataset.dragging;if(was)moved?.(state.place());};
  const hold=event=>{if(!event.target.closest('button,a,input,select,textarea,summary'))event.preventDefault();};
  for(const n of [grab,header,...grips]){n.addEventListener('pointerdown',down);n.addEventListener('pointermove',move);n.addEventListener('pointerup',up);n.addEventListener('pointercancel',up);n.addEventListener('lostpointercapture',up);
   /* The caret stays in the writing while the window is moved. */
   n.addEventListener('mousedown',hold);}
  if(usual)for(const n of grips){n.title='Drag to resize; double click for the usual size';n.addEventListener('dblclick',()=>{const r=dialog.getBoundingClientRect(),u=usual();state.big=false;state.box={left:r.left+(r.width-u.width)/2,top:r.top,width:u.width,height:u.height};state.show();moved?.(state.place());});}
  /* An entry dragged in the day and let go over the window goes nowhere: without this its text would be
     dropped into the writing. Text moved within the writing, and files from outside, are untouched. */
  let foreign=false;
  const began=event=>{foreign=!dialog.contains(event.target);},ended=()=>{foreign=false;};
  const refuse=event=>{if(!foreign)return;event.preventDefault();event.stopPropagation();if(event.type==='drop')foreign=false;else event.dataTransfer.dropEffect='none';};
  dialog.addEventListener('dragover',refuse,true);dialog.addEventListener('drop',refuse,true);
  document.addEventListener('dragstart',began,true);document.addEventListener('dragend',ended,true);document.addEventListener('pointerdown',ended,true);
  const focus=()=>{const v=window.visualViewport;if(W.phone()||v&&innerHeight-v.offsetTop-v.height>120)setTimeout(()=>{if(W.open.includes(state))apply();},0);};
  state.front=()=>W.front(state);dialog.addEventListener('pointerdown',state.front,true);dialog.addEventListener('focusin',state.front);
  addEventListener('resize',apply);window.visualViewport?.addEventListener('resize',apply);window.visualViewport?.addEventListener('scroll',apply);
  document.addEventListener('focusin',focus);
  state.apply=apply;
  state.place=()=>({box:state.box,sheet:state.sheet,big:state.big});
  /* Wholly on the screen: a place kept from a larger one, or from a window let go of near the edge. */
  state.show=()=>{apply();if(state.box&&!state.big&&!W.phone()){const r=dialog.getBoundingClientRect(),h=state.box.height==null?Math.max(r.height,Math.min(480,innerHeight-16)):r.height;
    state.box={...state.box,left:Math.max(8,Math.min(r.left,innerWidth-8-r.width)),top:Math.max(0,Math.min(r.top,innerHeight-8-h))};apply();}};
  state.detach=()=>{removeEventListener('resize',apply);window.visualViewport?.removeEventListener('resize',apply);window.visualViewport?.removeEventListener('scroll',apply);
   document.removeEventListener('focusin',focus);document.removeEventListener('dragstart',began,true);document.removeEventListener('dragend',ended,true);document.removeEventListener('pointerdown',ended,true);
   const at=W.open.indexOf(state);if(at>=0){W.open.splice(at,1);W.stack();}};
  W.open.push(state);apply();return state;
 },
 /* On a phone, the entry being written about is brought above the sheet if the sheet covers it. */
 reveal(id){if(this.current?.dialog.dataset.mode!=='sheet')return;const row=document.getElementById('entryrow-'+id),pane=document.getElementById('pos-panel-daily');if(!row||!pane)return;
  const over=row.getBoundingClientRect().bottom+8-this.floor(innerHeight);if(over>0)pane.scrollBy(0,over);}
};
window.Stage2NoteWindow=Stage2NoteWindow;
