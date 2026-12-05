/* An entry Spirit placed names its source on its row (v0.9.123).
   The day list (in the compiled bundle) marks an entry Spirit put in the day with data-spirit="added", and
   the stylesheet wrote "✦ added by Spirit" under it: true, but not where it came from, so the owner had to
   open Activity to know. This module watches the day list from outside, without touching the bundle, and
   gives each such row the phrase PersonalOSSpirit.placedFrom reads from the entry's own record (the rule,
   the calendar, the to-do's note, the habit with its count, the request in Chat); the stylesheet shows it.
   An entry whose record names nothing keeps "added by Spirit": nothing is guessed. */
const Stage2SpiritFrom=window.Stage2SpiritFrom={
 /* The row's entry, read from the store by the row's day and id. */
 entry(row){const day=row.closest('[data-pos-day]')?.dataset.posDay,id=row.id.slice('entryrow-'.length);if(!day||!id)return null;
  const e=(stage2Repository.read('log:'+day)||[]).find(x=>x.id===id);return e?{day,e}:null;},
 mark(row){const found=this.entry(row),from=found&&window.PersonalOSSpirit?.placedFrom?.(found.e,found.day);
  if(from){if(row.dataset.spiritFrom!==from)row.dataset.spiritFrom=from;}else if('spiritFrom' in row.dataset)delete row.dataset.spiritFrom;},
 sweep(root=document){if(root.matches?.('[data-spirit=added]'))this.mark(root);for(const r of root.querySelectorAll?.('[data-spirit=added]')||[])this.mark(r);},
 /* Rows arrive and change as the day renders; the store says when records changed. Both are folded into one pass per frame. */
 soon(){if(this.queued)return;this.queued=true;requestAnimationFrame(()=>{this.queued=false;this.sweep();});},
 start(){if(this.started)return;this.started=true;
  new MutationObserver(muts=>{for(const m of muts){if(m.type==='attributes'){this.sweep(m.target);continue;}for(const n of m.addedNodes)if(n.nodeType===1&&(n.matches('[data-spirit=added]')||n.querySelector('[data-spirit=added]'))){this.soon();return;}}})
   .observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-spirit']});
  stage2Repository.subscribe((store,change)=>{const keys=change?.changed;if(Array.isArray(keys)&&keys.length&&!keys.some(k=>k.startsWith('log:')||k==='spirit-v1'))return;this.soon();});
  this.sweep();}};
