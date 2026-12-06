/* The note, written on the row (v0.9.127). A click on an entry's row (anywhere but its stub, its name and its
   buttons), or Enter on it, writes its note in place, under the name: Enter or a click elsewhere saves, Escape
   leaves it as it was, and nothing changed saves nothing. Saving is the same as changing the note in the entry's
   editor and pressing Update entry (the day's onEdit, short form, as the time stub's editors): validation, Ctrl+Z,
   the question about recurring entries and the auto-start clock apply. A locked entry's note is written without
   unlocking, as its "✎ note" allowed. With a mouse, an empty note line says "Add a note" while the pointer is on
   the row. The long notes' editor opens from the ⤢ at the end of the line. Each writing starts from the note as it
   is saved: the field is a component of its own, made anew each time (v0.9.129). */
function Stage2RowNote({entry,label,person,editing,onOpen,onClose,onEdit}){
 const el=g.createElement,opener=g.useRef(onOpen);opener.current=onOpen;
 /* Spirit opens a note from elsewhere (a to-do written in it): pos-row-note with the entry's id. */
 g.useEffect(()=>{const on=ev=>{if(ev.detail===entry.id)opener.current?.();};addEventListener('pos-row-note',on);return()=>removeEventListener('pos-row-note',on);},[entry.id]);
 const notes=el(Stage2ActivityNoteButton,{entry,label,person});
 if(editing)return el('div',{className:'pos-row-note is-writing',onClick:ev=>ev.stopPropagation()},el(Stage2RowNoteField,{entry,label,onClose,onEdit}),notes);
 return el('div',{className:'pos-row-note'+(entry.note?'':' is-empty')},entry.note?el('span',{className:'pos-row-note-text'},entry.note):null,notes);
}
function Stage2RowNoteField({entry,label,onClose,onEdit}){
 const el=g.createElement,field=g.useRef(null),[text,setText]=g.useState(()=>entry.note||''),done=g.useRef(false);
 const grow=()=>{const f=field.current;if(f){f.style.height='auto';f.style.height=f.scrollHeight+'px';}};
 g.useLayoutEffect(()=>{const f=field.current;if(!f)return;if(document.activeElement!==f)f.focus({preventScroll:true});f.setSelectionRange(f.value.length,f.value.length);grow();},[]);
 const finish=(save,blur)=>{if(done.current)return;done.current=true;
  const down=Stage2RowNote.down;if(blur&&down&&Date.now()-down.at<400&&down.el?.closest?.('#entryrow-'+CSS.escape(entry.id)))Stage2RowNote.closed={id:entry.id,at:Date.now()};
  const next=text.replace(/\s*\n+\s*/g,' ').trim();onClose();
  if(save&&next!==(entry.note||'').trim())onEdit(entry.id,entry.requestedDurationMin??entry.durationMin,next||null,entry.planned!==false,entry.startTime||null);};
 const stop=ev=>ev.stopPropagation();
 return el('textarea',{ref:field,rows:1,autoFocus:true,'data-one-line':'',value:text,placeholder:'Add a note','aria-label':'Note on '+label,
  onChange:ev=>{setText(ev.target.value);grow();},onBlur:()=>finish(true,true),onPointerDown:stop,
  onKeyDown:ev=>{ev.stopPropagation();if(ev.key==='Escape'){ev.preventDefault();finish(false);}else if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();finish(true);}}});
}
/* A click on the same row that ends the writing (the field loses the focus on the press, before the click) must
   not start it again: the row's click handler asks once, and the answer is used up. A press anywhere else leaves
   nothing behind. */
Stage2RowNote.closed=null;Stage2RowNote.down=null;
if(typeof document!=='undefined')document.addEventListener('pointerdown',ev=>{Stage2RowNote.down={el:ev.target,at:Date.now()};},true);
Stage2RowNote.justClosed=id=>{const c=Stage2RowNote.closed;Stage2RowNote.closed=null;return !!c&&c.id===id&&Date.now()-c.at<1000;};
window.Stage2RowNote=Stage2RowNote;
