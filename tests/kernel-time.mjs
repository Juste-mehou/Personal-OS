// Kernel tests: the shared time rules and planner (src/kernel) against
//  1. the implementations they replaced (tests/fixtures/schedule-v0.9.23.mjs), on random days;
//  2. the database's SQL copies (pos_companion.logical_day, review_due), on random inputs;
//  3. properties that must always hold (anchors, ordering, calendar arithmetic, time zones).
// Usage: node tests/kernel-time.mjs
import * as K from '../src/kernel/time.js';import {plan} from '../src/kernel/schedule.js';
import old,{oldDayFor} from './fixtures/schedule-v0.9.23.mjs';
import {emptyDatabase,migrate} from './support/supabase-db.mjs';

let seed=20261109;const rnd=()=>((seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff);
const pick=(a)=>a[Math.floor(rnd()*a.length)],int=(lo,hi)=>lo+Math.floor(rnd()*(hi-lo+1));
const hhmm=()=>String(int(0,23)).padStart(2,'0')+':'+String(int(0,59)).padStart(2,'0');
const day=()=>K.addDays('2024-01-01',int(0,1500));
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// 1. Same answers as before.
const randomDay=()=>Array.from({length:int(0,9)},(_,i)=>({id:'e'+i,
 ...(rnd()<0.7?{startTime:pick([hhmm(),hhmm(),'06:30','05:00','00:15','23:59',''])}:{}),
 durationMin:pick([0,5,15,30,45,60,90,120,240,int(0,600)]),
 ...(rnd()<0.3?{requestedDurationMin:int(0,300)}:{}),...(rnd()<0.25?{locked:true}:{})}));
let mismatch=null;
for(let n=0;n<5000&&!mismatch;n++){const entries=randomDay(),start=pick(['06:30','00:00','04:00','07:15','23:00',hhmm()]);
 if(!same(plan(entries,start),old.plan(entries,start)))mismatch={entries,start};}
check('planner gives the same plan as v0.9.23 on 5,000 random days',!mismatch,JSON.stringify(mismatch));
let minuteOk=true;for(let n=0;n<5000;n++){const t=hhmm(),s=int(0,1439);if(K.minuteOfLogicalDay(t,s)!==old.minute(t,s))minuteOk=false;}
check('minute within the logical day matches v0.9.23',minuteOk);
let dayOk=true;for(let n=0;n<5000;n++){const d=day(),t=hhmm(),c=pick(['00:00','06:30',hhmm()]);if(K.logicalDay(d,t,c)!==oldDayFor(d,t,c))dayOk=false;}
check('logical day matches the companion planner\'s previous rule (zero-padded times)',dayOk);
check('unpadded times are compared as times, not text (9:00 is before a 10:00 day start)',K.logicalDay('2026-11-09','9:00','10:00')==='2026-11-08'&&oldDayFor('2026-11-09','9:00','10:00')==='2026-11-09');

// 2. Same answers as the database.
const db=await emptyDatabase();const {failed}=await migrate(db,{upTo:'019'});if(failed)throw Error('migration '+failed);
const cases=Array.from({length:2000},()=>({d:day(),t:hhmm(),c:pick(['00:00','06:30','04:00',hhmm()]),r:pick(['21:00','02:00','06:30',hhmm()])}));
const sql=`select pos_companion.logical_day((x->>'d')::date,(x->>'t')::time,(x->>'c')::time)::text ld,
 pos_companion.review_due(((x->>'d')||' '||(x->>'t'))::timestamp,(x->>'r')::time,(x->>'c')::time) due
 from jsonb_array_elements($1::jsonb) with ordinality as e(x,n) order by n`;
const rows=(await db.query(sql,[JSON.stringify(cases)])).rows;
const badDay=cases.findIndex((x,i)=>K.logicalDay(x.d,x.t,x.c)!==rows[i].ld);
check('logical day equals SQL pos_companion.logical_day on 2,000 random inputs',rows.length===cases.length&&badDay<0,JSON.stringify(cases[badDay])+' sql '+rows[badDay]?.ld);
const badDue=cases.findIndex((x,i)=>K.reviewDue(x.d+'T'+x.t,x.r,x.c)!==rows[i].due);
check('review due equals SQL pos_companion.review_due on 2,000 random inputs',badDue<0,JSON.stringify(cases[badDue])+' sql '+rows[badDue]?.due);
const nulls=(await db.query("select pos_companion.logical_day('2026-11-09','01:00',null)::text a")).rows[0].a;
check('a missing day start means midnight, as in SQL',K.logicalDay('2026-11-09','01:00',null)===nulls&&nulls==='2026-11-09');

// 3. Properties.
let anchorsOk=true,orderOk=true,lengthOk=true;
for(let n=0;n<3000;n++){const entries=randomDay(),start=pick(['06:30','00:00',hhmm()]),p=plan(entries,start),s=K.parseTime(start);
 entries.forEach((e,i)=>{if(e.locked){const want=e.startTime?K.minuteOfLogicalDay(e.startTime,s):null;if(want!=null&&p[i].startMin!==want)anchorsOk=false;}});
 let cursor=s;p.forEach((r,i)=>{if(!entries[i].locked){if(r.startMin<cursor)orderOk=false;cursor=Math.max(cursor,r.endMin);}else cursor=r.endMin;
  if(r.endMin<r.startMin||(!entries[i].locked&&r.endMin-r.startMin>r.requestedDurationMin))lengthOk=false;});}
check('a locked entry with a start time always keeps it',anchorsOk);
check('an unlocked entry never starts before the previous one ends',orderOk);
check('no entry gets negative time, and unlocked ones never grow',lengthOk);
check('calendar arithmetic crosses months, leap days and years',K.addDays('2024-02-28',1)==='2024-02-29'&&K.addDays('2024-03-01',-1)==='2024-02-29'&&K.addDays('2026-12-31',1)==='2027-01-01'&&K.addDays('2026-03-08',1)==='2026-03-09');
const ny=(iso)=>K.logicalToday('America/New_York','06:30',new Date(iso));
check('time zones: 01:30 New York after a late night is still the previous day, across a DST change',ny('2026-03-08T06:30:00Z')==='2026-03-07'&&ny('2026-11-01T05:30:00Z')==='2026-10-31'&&ny('2026-11-09T16:00:00Z')==='2026-11-09');
check('the logical day starts exactly at the day start',K.logicalDay('2026-11-09','06:29','06:30')==='2026-11-08'&&K.logicalDay('2026-11-09','06:30','06:30')==='2026-11-09');
check('format and parse round-trip every minute of the day',Array.from({length:1440},(_,m)=>K.parseTime(K.formatTime(m))===m).every(Boolean)&&K.formatTime(-30)==='23:30'&&K.formatTime(1500)==='01:00');

if(results.some(r=>!r)){console.error('FAIL kernel');process.exit(1);}console.log('PASS kernel');
