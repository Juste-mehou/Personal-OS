// Reading rule sentences without a model (src/kernel/ruleparse.js).
import {readRuleSentence} from '../src/kernel/ruleparse.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const acts=[{id:'gym',label:'Gym',path:['Health','Gym']},{id:'walk',label:'Walk',path:['Health','Walk']},{id:'read',label:'Reading',path:['Self','Reading']},
 {id:'call',label:'Call family',path:['Relationships','Call family']},{id:'deep',label:'Deep work',path:['Work','Deep work']},{id:'work',label:'Work',path:['Work']},{id:'pray',label:'Prayer',path:['Self','Prayer']},{id:'sleep',label:'Sleeping',path:['Health','Sleeping']}];
const cases=[
 ['Weekdays, gym at 7am for an hour',{days:[1,2,3,4,5],start:'07:00',minutes:60,activityId:'gym'}],
 ['Tuesdays and Thursdays 18:30 to 19:15 reading',{days:[2,4],start:'18:30',minutes:45,activityId:'read'}],
 ['every day walk at noon for 30 minutes unless it rains',{days:[0,1,2,3,4,5,6],start:'12:00',minutes:30,activityId:'walk',leftOut:'unless it rains'}],
 ['Sundays call family at 6:30 pm for half an hour',{days:[0],start:'18:30',minutes:30,activityId:'call'}],
 ['Mon to Thu deep work from 9 to 11:30',{days:[1,2,3,4],start:'09:00',minutes:150,activityId:'deep'}],
 ['Weekends: reading 21:00 for 1.5 hours',{days:[0,6],start:'21:00',minutes:90,activityId:'read'}],
 ['Monday, Wednesday and Friday gym 6:15 AM 45 min',{days:[1,3,5],start:'06:15',minutes:45,activityId:'gym'}],
 ['Daily prayer at 5:30am for 20 minutes',{days:[0,1,2,3,4,5,6],start:'05:30',minutes:20,activityId:'pray'}],
 ['Saturdays, a long walk at 9 for an hour and a half',{days:[6],start:'09:00',minutes:90,activityId:'walk'}],
 ['Sleep every night 11pm-7am',{days:[0,1,2,3,4,5,6],start:'23:00',minutes:480,activityId:'sleep'}],
 ['Every night I go to sleep at 10:30pm and wake up at 6:30',{days:[0,1,2,3,4,5,6],start:'22:30',minutes:480,activityId:'sleep'}],
];
for(const [text,want] of cases){const got=readRuleSentence(text,acts);const bad=Object.entries(want).filter(([k,v])=>JSON.stringify(got[k])!==JSON.stringify(v));
 check(`"${text}"`,!bad.length&&got.complete,JSON.stringify(got));}
let r=readRuleSentence('Gym at 7 for an hour on weekdays',acts);
check('"at 7" without am/pm is read as 07:00 and flagged for checking',r.start==='07:00'&&/at 7/.test(r.notes[0]||''),JSON.stringify(r));
r=readRuleSentence('Weekdays, call family at 5 for 15 minutes',acts);
check('"at 5" is read as 17:00 and flagged',r.start==='17:00'&&r.notes.length===1);
r=readRuleSentence('Keep evenings light after long workdays',acts);
check('a sentence with no activity, day or time is a "keep in mind" rule',r.kind==='judgment'&&!r.complete);
r=readRuleSentence('Weekdays, piano at 8pm for an hour',acts);
check('an activity not in the taxonomy is left for the owner (or the model)',r.activityId===null&&r.start==='20:00'&&r.minutes===60&&!r.complete);
r=readRuleSentence('Weekdays work at 9',acts);
check('"Work" alone is matched, and a missing duration leaves the rule incomplete',r.activityId==='work'&&r.minutes===null&&!r.complete);
r=readRuleSentence('Weekdays deep work at 9 for 2 hours',acts);
check('the longest matching name wins ("Deep work" over "Work")',r.activityId==='deep'&&r.minutes===120);
const t0=performance.now();for(let i=0;i<500;i++)readRuleSentence('Mon to Thu deep work from 9 to 11:30 unless traveling',acts);
check(`instant (${((performance.now()-t0)/500).toFixed(2)} ms per sentence)`,(performance.now()-t0)/500<5);
if(results.some(x=>!x)){console.error('FAIL ruleparse');process.exit(1);}console.log('PASS ruleparse');
