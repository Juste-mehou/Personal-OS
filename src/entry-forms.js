/* Open entry editors close by themselves, saved (v0.9.57).
   An entry's editor stays open across reloads (editing recovery keeps it). Now an editor that was
   restored by a reload, or that has sat untouched for 10 minutes while you work elsewhere, is saved
   with its own Update button and closes. One that cannot be saved (something required is missing)
   stays open and is signalled in Spirit's pill on today. The editor you are typing in is never
   touched. */
const Stage2EntryForms={idleMs:10*60000,seen:new WeakMap(),touched:new WeakMap(),userAt:0,attention:new Map(),quiet:new Set(),
 install(){if(this.installed)return;this.installed=true;const boot=Date.now();
  /* Editing an entry again ends a dismissal: if it is left unsaveable again, it is signalled again.
     Searching for an activity is not editing (v0.9.80). */
  const mark=e=>{const f=e.target?.closest?.('[data-pos-entry-form]');if(f&&!e.target.closest('[data-pos-activity-search]')){this.touched.set(f,Date.now());if(e.type!=='focusin')this.quiet.delete(f.dataset.posEntryForm);}};
  document.addEventListener('input',mark,true);document.addEventListener('change',mark,true);document.addEventListener('focusin',mark,true);
  /* Editors that appear before the owner first clicks or types were restored by the reload. */
  const user=()=>{if(!this.userAt)this.userAt=Date.now();};document.addEventListener('pointerdown',user,true);document.addEventListener('keydown',user,true);
  for(const ms of [3000,8000,15000])setTimeout(()=>this.sweep({restored:true}),ms);
  setInterval(()=>this.sweep({}),60000);this.boot=boot;},
 label(f){return [...f.querySelectorAll('span')].map(s=>s.textContent.trim()).find(t=>t&&!/^(← Back|both optional)$/.test(t))||'an entry';},
 sweep({restored=false}={}){const now=Date.now();
  for(const f of document.querySelectorAll('[data-pos-entry-form]')){if(!this.seen.has(f))this.seen.set(f,now);if(f.contains(document.activeElement))continue;
   const id=f.dataset.posEntryForm,first=this.seen.get(f),last=this.touched.get(f)||first;
   const wasRestored=restored&&!this.touched.has(f)&&(!this.userAt||first<this.userAt);
   if(!wasRestored&&now-last<this.idleMs)continue;
   if(id==='new'&&!this.touched.has(f)&&!wasRestored)continue;
   this.close(f,id);}},
 close(f,id){const buttons=[...f.querySelectorAll('button')],save=buttons.find(b=>/^(Update entry|Save entry|Save duplicate|Save changes)$/.test(b.textContent.trim()));
  const label=this.label(f);
  if(!save||save.disabled){if(id!=='new'||this.touched.has(f))this.flag(id,label);return false;}
  save.click();setTimeout(()=>{const still=[...document.querySelectorAll('[data-pos-entry-form]')].some(x=>x.dataset.posEntryForm===id);if(still)this.flag(id,label);else this.unflag(id);},600);return true;},
 flag(id,label){if(this.quiet.has(id))return;this.attention.set(id,{id,label,at:Date.now()});try{dispatchEvent(new Event('pos-spirit-change'));}catch{}},
 unflag(id){if(this.attention.delete(id))try{dispatchEvent(new Event('pos-spirit-change'));}catch{}},
 /* The owner dismissed the notice: say nothing more about this editor until it is edited again. */
 dismiss(id){this.quiet.add(id);this.unflag(id);},
 /* For Spirit: editors that could not close by themselves. */
 pending(){for(const id of [...this.attention.keys()])if(![...document.querySelectorAll('[data-pos-entry-form]')].some(x=>x.dataset.posEntryForm===id))this.attention.delete(id);return [...this.attention.values()];},
 show(id){const f=[...document.querySelectorAll('[data-pos-entry-form]')].find(x=>x.dataset.posEntryForm===id);if(!f)return false;f.scrollIntoView({block:'center'});f.querySelector('input,textarea,select')?.focus({preventScroll:true});return true;}};
window.Stage2EntryForms=Stage2EntryForms;
if(typeof document!=='undefined')setTimeout(()=>Stage2EntryForms.install(),0);
