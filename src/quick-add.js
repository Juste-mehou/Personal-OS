/* Adding saves at once (v0.9.124). Picking an activity for a new entry (with + Add entry, or the + between two
   entries) saves it there and then: it follows the entry above, with the length that activity had the last time
   it was logged, or 30 minutes if it never was. Its times are changed on its stub afterwards, as any entry's.
   The form still opens for what is not a single pick: an entry brought back from a carried-over timer, and
   several activities logged together, which "+ with…" beside the search starts (pick the first, then the
   others; Cancel there leaves the form with the first one). */
const Stage2QuickAdd={fallbackMin:30,
 /* The length the activity had last time: the nearest day on or before this one, the last entry of it that day;
    when it has none there, the nearest later day. Its requested length, as the stub's duration editor uses. */
 lastLength(activityId,dateKey){
  const days=[...new Set([...(stage2Repository.read('log-index')||[]),dateKey].filter(Boolean))].sort();
  const length=day=>{const rows=Stage2Split.log(day);for(let i=rows.length-1;i>=0;i--){const e=rows[i];if(e&&e.activityId===activityId){const n=e.requestedDurationMin??e.durationMin;if(n>0)return n;}}return 0;};
  const at=days.findIndex(d=>d>dateKey),split=at<0?days.length:at;
  for(let i=split-1;i>=0;i--){const n=length(days[i]);if(n)return n;}
  for(let i=split;i<days.length;i++){const n=length(days[i]);if(n)return n;}
  return this.fallbackMin;},
 /* Called by the new entry's form when an activity is picked; `save` is the form's own save (with its
    arguments: activity, minutes, note, planned, start, cost, locked, together, weights, person note,
    category), so the day's checks, the draft and the closing of the form are the same as Save entry's. */
 pick(activity,dateKey,save){if(!activity)return false;save(activity.id,this.lastLength(activity.id,dateKey),null,true,null,0,false,null,null,null,null);return true;}};
window.Stage2QuickAdd=Stage2QuickAdd;
