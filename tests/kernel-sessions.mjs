// Spirit sessions as entries (src/kernel/sessions.js): splitting, shortening, merging, minimums,
// and a property check that the session takes exactly its own time and nothing else moves.
import {carveSession,sessionsFromSignals} from '../src/kernel/sessions.js';
import {plan} from '../src/kernel/schedule.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const ds='06:30',S={id:'s1',activityId:'spirit'};let n=0;const newId=()=>'new'+(++n);
const rows=(day)=>plan(day,ds).map(r=>[r.entry.id,r.entry.activityId,r.startMin,r.endMin,r.entry.note??null]);
const work={id:'w',activityId:'work',startTime:'09:00',durationMin:120,note:'deep work',longNote:'Longer notes.',cost:{amount:12}};

let out=carveSession([work],ds,9*60+20,9*60+35,S,newId);
check('a session in the middle of an entry splits it; both parts keep the notes',JSON.stringify(rows(out))===JSON.stringify([['w','work',540,560,'deep work'],['s1','spirit',560,575,null],['new1','work',575,660,'deep work']])&&out[2].longNote==='Longer notes.',JSON.stringify(rows(out)));
check('the cost stays on the first part only',out[0].cost?.amount===12&&out[2].cost===null);
check('the second part records where it came from, and the session is marked',out[2].continuedFrom==='w'&&out[1].spiritSession===true&&out[1].pending===false);
out=carveSession([work],ds,8*60+50,9*60+10,S,newId);
check('overlapping the start of an entry pushes its start back and shortens it',JSON.stringify(rows(out))===JSON.stringify([['s1','spirit',530,550,null],['w','work',550,660,'deep work']]),JSON.stringify(rows(out)));
out=carveSession([work],ds,10*60+50,11*60+10,S,newId);
check('overlapping the end of an entry shortens it',JSON.stringify(rows(out))===JSON.stringify([['w','work',540,650,'deep work'],['s1','spirit',650,670,null]]),JSON.stringify(rows(out)));
check('a session under 2 minutes is not logged',carveSession([work],ds,600,601,S,newId)===null);
const first=carveSession([work],ds,600,604,S,newId);
out=carveSession(first,ds,607,612,{id:'s2',activityId:'spirit'},newId);
check('a session starting less than 5 minutes after the last one extends it',out.filter(e=>e.spiritSession).length===1&&JSON.stringify(rows(out).find(r=>r[0]==='s1'))===JSON.stringify(['s1','spirit',600,612,null]),JSON.stringify(rows(out)));
out=carveSession(first,ds,615,618,{id:'s3',activityId:'spirit'},newId);
check('a session 11 minutes later is a new entry',out.filter(e=>e.spiritSession).length===2);
check('signals: gaps over 5 minutes split sessions; short ones are dropped',JSON.stringify(sessionsFromSignals([0,60e3,180e3,240e3,900e3,960e3]))===JSON.stringify([{start:0,end:240e3}]));

// Property: on random days, the session occupies exactly [start,end]; every other entry's time
// is what it was minus its overlap with the session; nothing outside the session moves.
let seed=11;const rnd=()=>((seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff),int=(a,b)=>a+Math.floor(rnd()*(b-a+1));
let ok=true,tried=0,detail='';
for(let k=0;k<3000&&ok;k++){
 const day=[];let t=int(400,600);for(let i=0;i<int(1,6);i++){const d=int(10,150);day.push({id:'e'+i,activityId:'a'+i,startTime:String(Math.floor(t/60)%24).padStart(2,'0')+':'+String(t%60).padStart(2,'0'),durationMin:d,note:'n'+i});t+=d+int(0,40);}
 const before=plan(day,ds),start=int(400,t),end=start+int(2,60);
 if(before.some(r=>r.startMin>=start&&r.endMin<=end&&r.endMin>r.startMin))continue; // "entirely inside" is the documented exception
 const after=carveSession(day,ds,start,end,{id:'S',activityId:'spirit'},newId);tried++;
 const p=plan(after,ds),s=p.find(r=>r.entry.id==='S');
 if(!s||s.startMin!==start||s.endMin!==end){ok=false;detail='session at '+JSON.stringify(s&&[s.startMin,s.endMin]);break;}
 for(const r of before){const overlap=Math.max(0,Math.min(r.endMin,end)-Math.max(r.startMin,start));
  const pieces=p.filter(x=>x.entry.id===r.entry.id||x.entry.continuedFrom===r.entry.id);
  const minutes=pieces.reduce((a,x)=>a+x.endMin-x.startMin,0);
  if(minutes!==r.endMin-r.startMin-overlap){ok=false;detail=`${r.entry.id} ${minutes} vs ${r.endMin-r.startMin-overlap}`;break;}
  for(const x of pieces){if(x.startMin<end&&x.endMin>start){ok=false;detail='overlaps the session';break;}
   if(x.startMin<r.startMin||x.endMin>r.endMin){ok=false;detail='moved outside its old time';break;}}}
}
check(`the session takes exactly its own time and nothing else moves (${tried} random days)`,ok&&tried>1000,detail);
if(results.some(x=>!x)){console.error('FAIL sessions');process.exit(1);}console.log('PASS sessions');
