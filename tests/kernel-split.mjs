// Splitting an entry around another (src/kernel/sessions.js splitInsert, v0.9.82): the time comes out of
// the entry and nothing else moves; pins follow the entry; a dragged entry is taken from where it was;
// too-short parts and groups are refused; a property check over random days.
import {splitInsert,SPLIT_MIN_PART,splitOffsetOk,nearestSplitOffset} from '../src/kernel/sessions.js';
import {plan} from '../src/kernel/schedule.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const ds='06:30';let n=0;const newId=()=>'new'+(++n);
const rows=day=>plan(day,ds).map(r=>[r.entry.id,r.entry.activityId,r.startMin,r.endMin]);
const read={id:'r',activityId:'read',durationMin:30};

// A flowing day: nothing pinned.
let day=[{id:'a',activityId:'admin',durationMin:60},{id:'w',activityId:'work',durationMin:120,note:'deep',cost:{amount:5},spiritRule:'x'},{id:'z',activityId:'gym',durationMin:60}];
let out=splitInsert(day,ds,'w',45,read,newId);
check('the entry is cut around the new one; the rest of the day does not move',JSON.stringify(rows(out.entries))===JSON.stringify([['a','admin',390,450],['w','work',450,495],['r','read',495,525],['new1','work',525,570],['z','gym',570,630]]),JSON.stringify(rows(out.entries)));
check('both parts keep the note; the cost and Spirit\'s rule stay with the first; the second records where it came from',out.first.note==='deep'&&out.second.note==='deep'&&out.first.cost.amount===5&&out.second.cost===null&&out.second.continuedFrom==='w'&&!('spiritRule' in out.second)&&out.first.spiritRule==='x');
check('in a flowing day the pieces stay unpinned',[out.first,out.middle,out.second].every(e=>!e.startTime));
// A pinned entry keeps its pieces pinned.
out=splitInsert([{id:'w',activityId:'work',startTime:'09:00',durationMin:120}],ds,'w',60,read,newId);
check('a pinned entry: its three pieces are pinned',out.entries.map(e=>e.startTime).join()==='09:00,10:00,10:30',out.entries.map(e=>e.startTime).join());
// Dragged from elsewhere in the day: taken out first, the cut lands where it was dropped.
day=[{id:'r',activityId:'read',durationMin:30},{id:'w',activityId:'work',durationMin:120},{id:'z',activityId:'gym',durationMin:60}];
out=splitInsert(day,ds,'w',60,day[0],newId);
check('a dragged entry moves inside: the cut is at the same point of the entry, even though the entry moved up',JSON.stringify(rows(out.entries))===JSON.stringify([['w','work',390,450],['r','read',450,480],['new3','work',480,510],['z','gym',510,570]]),JSON.stringify(rows(out.entries)));
day=[{id:'w',activityId:'work',startTime:'09:00',durationMin:120},{id:'r',activityId:'read',startTime:'15:00',durationMin:30}];
out=splitInsert(day,ds,'w',30,day[1],newId);
check('a pinned dragged entry loses its old time and takes the new one',out.middle.startTime==='09:30'&&out.entries.length===3);
// Refusals.
check('a piece is either gone or at least '+SPLIT_MIN_PART+' minutes',/Start at 9 AM, between 9:05 AM and 10:25 AM, or at 10:30 AM/.test(splitInsert([{id:'w',activityId:'work',startTime:'09:00',durationMin:120}],ds,'w',2,read,newId).error||''),splitInsert([{id:'w',activityId:'work',startTime:'09:00',durationMin:120}],ds,'w',2,read,newId).error);
// Flush with the start or the end (v0.9.90): the entry just gives up that end.
out=splitInsert([{id:'w',activityId:'work',startTime:'09:00',durationMin:120,cost:{amount:5}},{id:'z',activityId:'gym',durationMin:30}],ds,'w',0,read,newId);
check('at the very start: the new entry, then the rest of the entry (same id, cost kept); nothing after moves',JSON.stringify(rows(out.entries))===JSON.stringify([['r','read',540,570],['w','work',570,660],['z','gym',660,690]])&&out.second===null&&out.first.cost.amount===5&&out.entries.map(e=>e.startTime).join()==='09:00,09:30,',JSON.stringify(rows(out.entries)));
out=splitInsert([{id:'a',activityId:'admin',durationMin:30},{id:'w',activityId:'work',durationMin:120},{id:'z',activityId:'gym',durationMin:30}],ds,'w',90,read,newId);
check('at the very end: the entry stops earlier and the new one follows; nothing after moves',JSON.stringify(rows(out.entries))===JSON.stringify([['a','admin',390,420],['w','work',420,510],['r','read',510,540],['z','gym',540,570]])&&out.second===null,JSON.stringify(rows(out.entries)));
check('the entry always keeps at least '+SPLIT_MIN_PART+' minutes',/must keep at least/.test(splitInsert([{id:'w',activityId:'work',durationMin:32}],ds,'w',0,read,newId).error||''));
check('allowed places: flush with either end, or leaving 5 minutes on each side',[0,1,4,5,85,86,89,90].map(o=>splitOffsetOk(120,30,o)?1:0).join('')==='10011001');
check('the nearest allowed place snaps to an end',[nearestSplitOffset(120,30,2),nearestSplitOffset(120,30,3),nearestSplitOffset(120,30,60),nearestSplitOffset(120,30,88),nearestSplitOffset(38,30,5),nearestSplitOffset(34,30,0)].join()==='0,5,60,90,8,',[nearestSplitOffset(120,30,2),nearestSplitOffset(120,30,3),nearestSplitOffset(120,30,60),nearestSplitOffset(120,30,88),nearestSplitOffset(38,30,5),nearestSplitOffset(34,30,0)].join());
check('an entry too short for it is refused',/Too short/.test(splitInsert([{id:'w',activityId:'work',durationMin:33}],ds,'w',0,read,newId).error||''));
check('entries logged together are refused',/together/.test(splitInsert([{id:'w',activityId:'work',durationMin:120,groupId:'g'}],ds,'w',30,read,newId).error||''));
check('a missing entry is refused',/no longer/.test(splitInsert([],ds,'w',30,read,newId).error||''));
// Property: the new entry takes exactly its own time out of the host; everything else keeps its times.
let ok=true,detail='',tried=0;
for(let k=0;k<3000&&ok;k++){const len=2+Math.floor(Math.random()*5),d=[];for(let i=0;i<len;i++)d.push({id:'e'+i,activityId:'x'+i,durationMin:10+Math.floor(Math.random()*150),...(Math.random()<.3?{startTime:String(7+i*3).padStart(2,'0')+':00'}:{})});
 const host=d[Math.floor(Math.random()*len)],dur=5+Math.floor(Math.random()*60),hl=host.durationMin,off=[0,hl-dur,Math.floor(Math.random()*200)][k%3];const r=splitInsert(d,ds,host.id,off,{id:'ins',activityId:'new',durationMin:dur},newId);if(r.error)continue;tried++;
 const before=new Map(plan(d,ds).map(x=>[x.entry.id,x])),after=plan(r.entries,ds),h=before.get(host.id);
 for(const x of after){const b=before.get(x.entry.id);if(x.entry.id===host.id){const want=off===0?[h.startMin+dur,h.endMin]:[h.startMin,h.startMin+off];if(x.startMin!==want[0]||x.endMin!==want[1]){ok=false;detail='host piece '+JSON.stringify([x.startMin,x.endMin,want,off]);}}
  else if(x.entry.id==='ins'){if(x.startMin!==h.startMin+off||x.endMin!==h.startMin+off+dur){ok=false;detail='middle';}}
  else if(x.entry.continuedFrom===host.id){if(x.startMin!==h.startMin+off+dur||x.endMin!==h.endMin){ok=false;detail='second';}}
  else if(b.startMin!==x.startMin||b.endMin!==x.endMin){ok=false;detail='moved '+x.entry.id+' '+JSON.stringify(d)+' '+JSON.stringify([host.id,off,dur]);}}}
check(`the inserted entry takes exactly its own time out of the entry and nothing else moves, at either end too (${tried} random days)`,ok&&tried>500,detail);
if(results.some(x=>!x)){console.error('FAIL split');process.exit(1);}console.log('PASS split');
