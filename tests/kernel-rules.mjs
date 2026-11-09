// Spirit's day rules (src/kernel/rules.js): which days a rule applies to, proposals that never
// move anything, notices for taken slots and missed rules, rejections, and the "already there" rule.
// Usage: node tests/kernel-rules.mjs
import {weekdayOf,ruleProblems,ruleApplies,evaluateDay,fitEntry,dateRange,recurrenceCovers} from '../src/kernel/rules.js';
import appRecurs from './fixtures/recurrence-app.mjs';
import {plan} from '../src/kernel/schedule.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const gym={id:'r-gym',text:'Weekdays, gym at 07:00 for an hour',activityId:'gym',days:[1,2,3,4,5],start:'07:00',minutes:60};
const call={id:'r-call',text:'Sunday call at 18:00',activityId:'call',days:[0],start:'18:00',minutes:30};
const late={id:'r-late',text:'Read before bed',activityId:'read',days:[0,1,2,3,4,5,6],start:'00:30',minutes:20};
const judge={id:'r-j',kind:'judgment',text:'Keep evenings light after long workdays'};
const ds='06:30';

check('weekday is independent of time zone (2026-11-09 is a Monday)',weekdayOf('2026-11-09')===1&&weekdayOf('2026-11-08')===0);
check('a complete rule has no problems; an incomplete one lists them',!ruleProblems(gym).length&&ruleProblems({days:[],start:'7',minutes:2}).length===4);
check('applies on its weekdays, within its date range, unless paused or deleted',ruleApplies(gym,'2026-11-09')&&!ruleApplies(gym,'2026-11-08')&&!ruleApplies({...gym,from:'2026-12-01'},'2026-11-09')&&!ruleApplies({...gym,until:'2026-11-01'},'2026-11-09')&&!ruleApplies({...gym,active:false},'2026-11-09')&&!ruleApplies({...gym,deleted:true},'2026-11-09'));
check('judgment rules are never applied by code',!ruleApplies(judge,'2026-11-09'));

let r=evaluateDay({date:'2026-11-09',rules:[gym,call,judge],entries:[],dayStart:ds});
check('an empty Monday gets the gym proposal only',r.proposals.length===1&&r.proposals[0].ruleId==='r-gym'&&r.proposals[0].startTime==='07:00'&&r.proposals[0].minutes===60&&!r.notices.length,JSON.stringify(r));

const day=[{id:'w',activityId:'work',startTime:'07:00',durationMin:120}];
r=evaluateDay({date:'2026-11-09',rules:[gym],entries:day,dayStart:ds});
check('a taken slot gives a conflict notice naming the entry, not a proposal',!r.proposals.length&&r.notices[0]?.kind==='conflict'&&r.notices[0].conflictId==='w',JSON.stringify(r));

r=evaluateDay({date:'2026-11-09',rules:[gym],entries:[{id:'g',activityId:'gym',startTime:'07:45',durationMin:45}],dayStart:ds});
check('the same activity near the slot already satisfies the rule',!r.proposals.length&&!r.notices.length,JSON.stringify(r));

r=evaluateDay({date:'2026-11-09',rules:[gym],entries:[],dayStart:ds,rejected:new Set(['r-gym'])});
check('a rejected rule proposes nothing that day',!r.proposals.length&&!r.notices.length);

r=evaluateDay({date:'2026-11-09',rules:[gym],entries:[],dayStart:ds,now:600});
check('after the slot has passed with nothing logged: a missed notice, unless it was rejected for that day',r.notices[0]?.kind==='missed'&&!r.proposals.length&&!evaluateDay({date:'2026-11-09',rules:[gym],entries:[],dayStart:ds,now:600,rejected:new Set(['r-gym'])}).notices.length);
r=evaluateDay({date:'2026-11-09',rules:[gym],entries:[],dayStart:ds,now:440});
check('during the slot: no proposal (too late) and no missed notice yet',!r.proposals.length&&!r.notices.length,JSON.stringify(r));
r=evaluateDay({date:'2026-11-02',rules:[gym],entries:[],dayStart:ds,past:true});
check('a past day reports missed rules',r.notices[0]?.kind==='missed');

r=evaluateDay({date:'2026-11-09',rules:[late],entries:[],dayStart:ds});
check('a slot after midnight belongs to the end of the logical day',r.proposals[0]?.start===1470&&r.proposals[0].startTime==='00:30',JSON.stringify(r.proposals));

// Accepting never moves anything: insert every proposal and compare the rest of the plan.
let seed=7;const rnd=()=>((seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff),int=(a,b)=>a+Math.floor(rnd()*(b-a+1));
const hhmm=()=>String(int(6,23)).padStart(2,'0')+':'+String(int(0,59)).padStart(2,'0');
let stable=true,inserted=0;
for(let n=0;n<2000;n++){
 const entries=Array.from({length:int(0,7)},(_,i)=>({id:'e'+i,activityId:'a'+int(0,4),durationMin:int(10,180),...(rnd()<0.8?{startTime:hhmm()}:{}),...(rnd()<0.3?{locked:true}:{})}));
 const rule={id:'r'+n,activityId:'z',days:[0,1,2,3,4,5,6],start:hhmm(),minutes:int(10,120)};
 const {proposals}=evaluateDay({date:'2026-11-10',rules:[rule],entries,dayStart:ds});
 for(const p of proposals){const fit=fitEntry(entries,ds,{id:'new',activityId:'z',startTime:p.startTime,durationMin:p.minutes,requestedDurationMin:p.minutes},p.start);
  if(!fit.ok){stable=false;break;}inserted++;
  const before=new Map(plan(entries,ds).map(x=>[x.entry.id,x])),after=plan(fit.entries,ds);
  for(const x of after){const b=before.get(x.entry.id);if(b&&(b.startMin!==x.startMin||b.endMin!==x.endMin))stable=false;if(x.entry.id==='new'&&(x.startMin!==p.start||x.endMin!==p.start+p.minutes))stable=false;}}
}
check(`accepting a proposal never moves or shortens anything (${inserted} random acceptances)`,stable&&inserted>200);
check('date ranges cover 7 days across a month end',JSON.stringify(dateRange('2026-11-28',7))===JSON.stringify(['2026-11-28','2026-11-29','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04']));
// Repeat patterns brought over from ↻ Recurring behave exactly as the app's own recurring events.
{let seed2=99;const r=()=>((seed2=(seed2*1103515245+12345)&0x7fffffff)/0x7fffffff),pick=a=>a[Math.floor(r()*a.length)],i=(a,b)=>a+Math.floor(r()*(b-a+1));
 const day=()=>{const d=new Date(Date.UTC(2025,0,1)+i(0,900)*864e5);return d.toISOString().slice(0,10);};
 let same=true,bad=null,hits=0;
 for(let k=0;k<6000&&same;k++){const unit=pick(['day','week','month','quarter','year']),start=day();
  const rec={unit,interval:pick([1,1,1,2,3]),startDate:start,endDate:r()<0.3?day():null,weekdays:[...new Set([i(0,6),i(0,6)])],
   monthDays:r()<0.5?[i(1,31)]:[],monthOccurrences:r()<0.5?[{rank:pick([1,2,3,4,'last']),weekday:i(0,6)}]:[],quarterDays:[i(1,92)],exceptions:r()<0.3?{[day()]:true}:{}};
  for(let t=0;t<20;t++){const d=day(),a=recurrenceCovers(rec,d),b=appRecurs(rec,d);if(a)hits++;if(a!==b){same=false;bad={rec,d,a,b};break;}}}
 check(`repeat patterns match the app's recurring events (120,000 random checks, ${hits} occurrences)`,same&&hits>1000,JSON.stringify(bad));}
const monthly={id:'m',activityId:'rent',start:'09:00',minutes:15,recurrence:{unit:'month',interval:1,startDate:'2026-01-01',monthOccurrences:[{rank:'last',weekday:5}]}};
check('a rule with a repeat pattern applies on its dates only (last Friday of the month)',ruleApplies(monthly,'2026-11-27')&&!ruleApplies(monthly,'2026-11-20')&&!ruleProblems(monthly).length);
if(results.some(x=>!x)){console.error('FAIL rules');process.exit(1);}console.log('PASS rules');
