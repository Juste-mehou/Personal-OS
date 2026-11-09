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
/* The yellow "Adjusted to fit" notices were removed at the owner's request (v0.9.27): each entry's
   time pill already shows its effective time, and the planner's adjustment stays visible there. */
function Stage2ScheduleNotice(){return null;}

