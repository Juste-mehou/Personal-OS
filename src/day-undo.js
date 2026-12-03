/* Removing an entry can be undone from the note that follows (v0.9.113).
   The day list's 🗑 is in the compiled bundle and removes at once; its only undo is Ctrl+Z (nothing on a
   phone, and nothing said). This module watches from outside, without touching the bundle: the owner's
   press on 🗑 arms it for that entry; when the store then reports that the entry left its day, a note says
   so, with Undo, which puts the day back exactly as it was while it has not changed since. Only the
   owner's own press arms it: what Spirit removes keeps its own undo in Activity, and sync applies show
   nothing. Ctrl+Z still works as before. */
const Stage2DayUndo=window.Stage2DayUndo={
 armed:null,
 log(day){return stage2Repository.read('log:'+day)||[];},
 /* A press on 🗑 in a day row. The open editor's ✕ is not 🗑; a locked entry's 🗑 asks to unlock and removes nothing, so its arming lapses. */
 press(ev){const b=ev.target?.closest?.('button');if(!b||b.textContent.trim()!=='🗑')return;
  const row=b.closest('[id^="entryrow-"]'),day=row?.closest('[data-pos-day]')?.dataset.posDay;if(!day)return;
  const id=row.id.slice('entryrow-'.length),rows=this.log(day),entry=rows.find(e=>e.id===id);if(!entry)return;
  clearTimeout(this.armed?.timer);const armed=this.armed={id,day,entry,rows};
  armed.timer=setTimeout(()=>{if(this.armed===armed)this.armed=null;},3000);},
 /* The store changed: did the armed entry leave its day? */
 changed(change){const a=this.armed;if(!a||!change?.changed?.includes('log:'+a.day))return;
  const after=this.log(a.day);if(after.some(e=>e.id===a.id))return;
  clearTimeout(a.timer);this.armed=null;
  const r=Stage2Split.row(a.day,a.id,a.rows),when=r?Stage2Split.span(r.startMin,r.endMin):'';
  Stage2Split.note(`Removed ${Stage2Split.label(a.entry.activityId)}${when?', '+when:''}.`,()=>{
   if(JSON.stringify(this.log(a.day))!==JSON.stringify(after))return 'The day has changed since, so this can no longer be undone here.';
   stage2Repository.commit({['log:'+a.day]:a.rows});return '';});},
 start(){if(this.started)return;this.started=true;document.addEventListener('click',ev=>this.press(ev),true);
  stage2Repository.subscribe((store,change)=>this.changed(change));}};
