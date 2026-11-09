/* Requested times remain input data; every consumer uses the same effective plan (kernel/schedule.js). */
const PersonalOSSchedule={
 minute(time,dayStart){return PersonalOSKernel.minuteOfLogicalDay(time,dayStart);},
 plan(entries,dayStart=J){return PersonalOSKernel.plan(entries,dayStart||J);},
 normalize(next,previous,dayStart){const result={...next};for(const [date,entries]of Object.entries(next)){if(!Array.isArray(entries))continue;const old=previous[date]||[],prior=new Map(old.map(e=>[e.id,e])),oldPlan=new Map(this.plan(old,dayStart).map(r=>[r.entry.id,r]));
   const prepared=entries.map(e=>{const before=prior.get(e.id);const requested=e.requestedDurationMin==null||before&&e.durationMin!==before.durationMin?e.durationMin:e.requestedDurationMin;const anchor=e.locked&&!e.startTime?PersonalOSKernel.formatTime(oldPlan.get(e.id)?.startMin??this.plan(entries,dayStart).find(r=>r.entry.id===e.id).startMin):e.startTime;return {...e,requestedDurationMin:requested,startTime:anchor||null};});
   result[date]=this.plan(prepared,dayStart).map(r=>({...r.entry,requestedDurationMin:r.requestedDurationMin}));
  }return result;},
 formStart(date,id,requested,fallback){const rows=stage2Repository?.read('log:'+date)||[],index=rows.findIndex(r=>r.id===id),plan=this.plan(rows,J),floor=index>0?plan[index-1].endMin:index===0?PersonalOSKernel.parseTime(J):fallback?this.minute(fallback,PersonalOSKernel.parseTime(J)):PersonalOSKernel.parseTime(J);return PersonalOSKernel.formatTime(Math.max(floor,requested?this.minute(requested,PersonalOSKernel.parseTime(J)):floor));},
 timestamp(date,minutes){const [y,m,d]=date.split('-').map(Number);return new Date(y,m-1,d,0,minutes,0,0).getTime();}
};
function Stage2ScheduleNotice({entries,dayStart,taxonomy,dateKey}){
 const [dismissed,setDismissed]=g.useState(()=>stage2Session?.state.scheduleDismissals||[]);
 const key=r=>JSON.stringify([dateKey||r.entry.date,r.entry.id,r.startMin,r.endMin,r.requestedDurationMin,r.adjustment]);
 const adjusted=PersonalOSSchedule.plan(entries,dayStart).filter(r=>r.adjustment&&!dismissed.includes(key(r)));
 if(!adjusted.length)return null;
 return g.createElement('div',{role:'status',className:'pos-schedule-adjustments'},adjusted.map(r=>{
  const label=bn(taxonomy||[],r.entry.activityId)?.label||r.entry.activityId;
  return g.createElement('button',{key:key(r),type:'button',className:'pos-dismiss-adjustment',title:'Click to dismiss','aria-label':'Dismiss adjustment for '+label,onClick:()=>{const next=[...dismissed,key(r)].slice(-200);setDismissed(next);stage2Session?.set('scheduleDismissals',next);}},label+': '+r.adjustment+' ×');
 }));
}
