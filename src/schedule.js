/* Requested times remain input data; every consumer uses the same effective plan. */
const PersonalOSSchedule={
 minute(time,dayStart){let n=ye(time);if(n<dayStart)n+=1440;return n;},
 plan(entries,dayStart=J){const start=ye(dayStart||J),anchors=new Map();let legacy=start;
  for(const e of entries||[]){const requested=e.startTime?this.minute(e.startTime,start):legacy;if(e.locked)anchors.set(e.id,requested);legacy=Math.max(legacy,requested)+(e.requestedDurationMin??e.durationMin??0);}
  let cursor=start;return (entries||[]).map((original,index)=>{const requested=Math.max(0,original.requestedDurationMin??original.durationMin??0),manual=original.startTime?this.minute(original.startTime,start):null;
   const startMin=original.locked?anchors.get(original.id):Math.max(cursor,manual??cursor);
   let endMin=startMin+requested,boundary=null;
   if(!original.locked){for(let i=index+1;i<entries.length;i++)if(entries[i].locked){boundary=anchors.get(entries[i].id);break;}if(boundary!=null)endMin=Math.max(startMin,Math.min(endMin,boundary));}
   const durationMin=endMin-startMin,noRoom=!original.locked&&requested>0&&durationMin===0;
   const adjustment=!original.locked&&(durationMin<requested||manual!=null&&startMin!==manual)?(noRoom?'No available time before the next locked activity.':`Adjusted to fit: ${manual==null?'after previous activity':be(manual)} · ${requested}m → ${be(startMin)}–${be(endMin)} · ${durationMin}m.`):'';
   cursor=original.locked?endMin:Math.max(cursor,endMin);
   return {entry:{...original,durationMin},startMin,endMin,requestedDurationMin:requested,noRoom,adjustment};
  });
 },
 normalize(next,previous,dayStart){const result={...next};for(const [date,entries]of Object.entries(next)){if(!Array.isArray(entries))continue;const old=previous[date]||[],prior=new Map(old.map(e=>[e.id,e])),oldPlan=new Map(this.plan(old,dayStart).map(r=>[r.entry.id,r]));
   const prepared=entries.map(e=>{const before=prior.get(e.id);const requested=e.requestedDurationMin==null||before&&e.durationMin!==before.durationMin?e.durationMin:e.requestedDurationMin;const anchor=e.locked&&!e.startTime?be(oldPlan.get(e.id)?.startMin??this.plan(entries,dayStart).find(r=>r.entry.id===e.id).startMin):e.startTime;return {...e,requestedDurationMin:requested,startTime:anchor||null};});
   result[date]=this.plan(prepared,dayStart).map(r=>({...r.entry,requestedDurationMin:r.requestedDurationMin}));
  }return result;},
 formStart(date,id,requested,fallback){const rows=stage2Repository?.read('log:'+date)||[],index=rows.findIndex(r=>r.id===id),plan=this.plan(rows,J),floor=index>0?plan[index-1].endMin:index===0?ye(J):fallback?this.minute(fallback,ye(J)):ye(J);return be(Math.max(floor,requested?this.minute(requested,ye(J)):floor));},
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
