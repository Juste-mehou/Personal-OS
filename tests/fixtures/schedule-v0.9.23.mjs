// The planner and day rule exactly as they were in v0.9.23, before the kernel (reference for tests/kernel-time.mjs).
const J='06:30';
const ye=function(e){if(!e)return 0;var t=e.split(':');return parseInt(t[0])*60+parseInt(t[1]||'0')};
const be=function(e){var t=(e%1440+1440)%1440;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')};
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
};
export default PersonalOSSchedule;
export const oldDayFor=(date,start,cutoff='00:00')=>{const offsetDay=(day,offset)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);};return start<cutoff?offsetDay(date,-1):date;};
