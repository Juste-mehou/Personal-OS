// Owner to-dos (src/kernel/todos.js): reading `[]` lines without a model, and planning them.
import {timeOrder,orderProblems} from '../src/kernel/schedule.js';
import {todoDaySlot,readTodoText,readTodoLines,todoLine,setTodoDone,setTodoState,todoMarkState,findTodoLine,todoFingerprint,todoKind,planTodos,swapCandidates,todoCalibration,guessEffort} from '../src/kernel/todos.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const T='2026-11-12';// a Thursday

// 1. The syntax table, one case per form.
const cases=[
 ['call lawyer',{title:'call lawyer',effort:null,deadline:null,hard:false}],
 ['NIW cover letter 6h nov30',{title:'NIW cover letter',effort:360,day:'2026-11-30',hard:false}],
 ['NIW cover letter 6h nov30!',{title:'NIW cover letter',effort:360,deadline:'2026-11-30',hard:true}],
 ['taxes 3h fri',{title:'taxes',effort:180,day:'2026-11-13'}],
 ['taxes 3h in 2w',{title:'taxes',effort:180,day:'2026-11-26'}],
 ['taxes in 3d',{title:'taxes',day:'2026-11-15'}],
 ['report eom',{title:'report',deadline:'2026-11-30'}],
 ['report eow',{title:'report',deadline:'2026-11-13'}],
 ['read chapter 30m',{title:'read chapter',effort:30}],
 ['draft 1h30',{title:'draft',effort:90}],
 ['draft 1.5h',{title:'draft',effort:90}],
 ['draft ~2h',{title:'draft',effort:120}],
 ['draft 2 hours',{title:'draft',effort:120}],
 ['draft 45 min',{title:'draft',effort:45}],
 ['pay rent today',{title:'pay rent',day:T}],
 ['call mom tmrw',{title:'call mom',day:'2026-11-13'}],
 ['call mom tomorrow',{title:'call mom',day:'2026-11-13'}],
 ['send forms 11/30',{title:'send forms',day:'2026-11-30'}],
 ['send forms 30nov',{title:'send forms',day:'2026-11-30'}],
 ['send forms nov 30',{title:'send forms',day:'2026-11-30'}],
 ['send forms by dec 3',{title:'send forms',deadline:'2026-12-03'}],
 ['send forms due jan 5',{title:'send forms',deadline:'2027-01-05'}],
 ['renew passport by mar 1 2027',{title:'renew passport',deadline:'2027-03-01'}],
 ['plan trip from dec1',{title:'plan trip',notBefore:'2026-12-01',deadline:null}],
 ['plan trip after fri',{title:'plan trip',notBefore:'2026-11-14'}],
 ['plan trip from dec1 by dec10 3h',{title:'plan trip',notBefore:'2026-12-01',deadline:'2026-12-10',effort:180}],
 ['email am',{title:'email',window:'am'}],
 ['gym pm',{title:'gym',window:'pm'}],
 ['read eve',{title:'read',window:'eve'}],
 ['clean garage wknd',{title:'clean garage',window:'wknd'}],
 ['dentist at 14:00 fri',{title:'dentist',at:840,day:'2026-11-13'}],
 ['dentist at 2pm',{title:'dentist',at:840}],
 ['dentist at 9',{title:'dentist',at:540}],
 ['dinner @Sam fri',{title:'dinner',people:['Sam'],day:'2026-11-13'}],
 ['@Sam',{title:'With Sam',people:['Sam']}],
 ['coffee @Ana @Joe',{title:'coffee',people:['Ana','Joe']}],
 ['evidence map #niw 4h',{title:'evidence map',goalTag:'niw',effort:240}],
 ['inbox whole 2h',{title:'inbox',shape:'whole',effort:120}],
 ['call mom every sun',{repeat:true}],
 ['finish report tonight',{title:'finish report',day:T,window:'eve'}],
 ['NIW cover letter, 6h, by Nov 30!',{title:'NIW cover letter',effort:360,deadline:'2026-11-30',hard:true}],
 ['Call the IRS mon',{title:'Call the IRS',day:'2026-11-16'}],
 ['Call the IRS next mon',{title:'Call the IRS',day:'2026-11-23'}],
 ['meet thu',{title:'meet',day:T}],
 ['fix bug 5/3',{title:'fix bug',day:'2027-05-03'}],
 ['file taxes nov10',{title:'file taxes',day:'2026-11-10'}],
 ['prepare deck in 1 month',{title:'prepare deck',day:'2026-12-12'}],
 ['vote 2026-11-20',{title:'vote',day:'2026-11-20'}],
 // v0.9.91: a date alone is the day; a deadline needs a deadline word, a "!" or end of week/month.
 ['dentist tomorrow',{title:'dentist',day:'2026-11-13',deadline:null,notBefore:null}],
 ['report thu by fri',{title:'report',day:null,notBefore:T,deadline:'2026-11-13'}],
 ['prep thu-fri',{title:'prep',day:null,notBefore:T,deadline:'2026-11-13'}],
 ['prep thu – fri',{title:'prep',day:null,notBefore:T,deadline:'2026-11-13'}],
 ['prep from thu to fri',{title:'prep',day:null,notBefore:T,deadline:'2026-11-13'}],
 ['prep thu to fri',{title:'prep',day:null,notBefore:T,deadline:'2026-11-13'}],
 ['call mom next week',{title:'call mom',day:null,week:true,notBefore:'2026-11-16',deadline:'2026-11-20'}],
 ['call mom next week thursday',{title:'call mom',day:'2026-11-19',week:false}],
 ['call mom next week on fri',{title:'call mom',day:'2026-11-20'}],
 ['call mom thursday next week',{title:'call mom',day:'2026-11-19'}],
 ['call mom by next week',{title:'call mom',day:null,deadline:'2026-11-16',week:false}],
 ['taxes within 2 days',{title:'taxes',day:null,deadline:'2026-11-14'}],
 ['taxes within a week',{title:'taxes',deadline:'2026-11-19'}],
 ['letter nov30!',{title:'letter',day:null,deadline:'2026-11-30',hard:true}],
 ['report before mon',{title:'report',day:null,deadline:'2026-11-16'}],
 ['report until fri',{title:'report',day:null,deadline:'2026-11-13'}],
 ['follow-up tomorrow',{title:'follow-up',day:'2026-11-13'}],
 ['report thu 2h',{title:'report',day:T,effort:120,deadline:null}],
 ['dentist tomorrow at 3pm',{title:'dentist',day:'2026-11-13',at:900}],
 ['go to the gym on sat',{title:'go to the gym',day:'2026-11-14'}],
];
for(const [text,want] of cases){const got=readTodoText(text,T);const bad=Object.entries(want).filter(([k,v])=>JSON.stringify(got[k])!==JSON.stringify(v));
 check(`reads "${text}"`,!bad.length,JSON.stringify(got));}

// 2. Several hundred generated lines: every field read in any order, with phone-style variations.
const titles=['call lawyer','NIW cover letter','buy groceries','Draft petition','review contract'];
const efforts=[['2h',120],['45m',45],['1h30',90],['~3h',180],['90 min',90],[null,null]];
// The third field: whether the date is a deadline on its own (a deadline word or end of month); else it is the day, unless "!" makes it a deadline.
const deadlines=[['fri','2026-11-13',false],['nov30','2026-11-30',false],['Dec 3','2026-12-03',false],['12/15','2026-12-15',false],['in 2w','2026-11-26',false],['eom','2026-11-30',true],['by tmrw','2026-11-13',true],[null,null,false]];
const hards=[['',false],['!',true]],orders=[0,1,2];let n=0,bad=0;
for(const t of titles)for(const [e,em] of efforts)for(const [d,dd,due] of deadlines)for(const [h,hh] of hards)for(const o of orders){
 if(hh&&!d)continue;const dpart=d?(h&&o!==2?d+h:d):'',parts=[t,e,dpart,o===2&&h?h:''].filter(Boolean);
 const line=o===1?[parts[0],...parts.slice(1).reverse()].join(' '):parts.join(' ');
 const variants=[line,line.replace(/ /g,'  '),line+' ',line.toUpperCase().replace(t.toUpperCase(),t)];
 for(const v of variants){n++;const g=readTodoText(v,T);const wd=due||hh?dd:null,wy=due||hh?null:dd;if(g.title!==t||g.effort!==em||g.deadline!==wd||g.day!==wy||g.hard!==hh){bad++;if(bad<6)console.log('  misread',JSON.stringify(v),JSON.stringify(g));}}}
check(`${n} generated lines read correctly`,bad===0,bad+' misread');

// 3. Lines in writing: markers, done, parts, fingerprints, ticking.
check('marker forms',['[] a','[ ] a','- [ ] a','* [] a','[x] a','[X] a','  [] a'].every(l=>todoLine(l))&&!todoLine('[a] b')&&!todoLine('see [] here'));
const w='Notes from today\n[] NIW cover letter 6h nov30!\n    [] gather letters 2h\n    [x] outline 30m\nsome text\n- [ ] dinner @Sam fri\n[]\n';
const lines=readTodoLines(w,T);
check('reads every to-do line of a note, with parts',lines.length===4&&lines[1].parent===0&&lines[2].parent===0&&lines[3].parent===null&&lines[2].done&&lines[0].hard,JSON.stringify(lines.map(l=>[l.line,l.parent,l.done,l.title])));
check('fingerprint ignores the done mark and spacing',todoFingerprint('outline  30m')===todoFingerprint('Outline 30m'));
const ticked=setTodoDone(w,1,true);check('ticking changes only the brackets',ticked===w.replace('[] NIW','[x] NIW'));
check('unticking',setTodoDone(ticked,1,false)===w);
// The third mark: [~] is in progress (the half-filled square); it is still open for planning.
check('[~] is a to-do line in progress',(()=>{const l=todoLine('[~] draft 2h');return l&&l.state==='doing'&&!l.done&&l.text==='draft 2h';})());
check('states of the marks',['','x','X','✓','~','/'].map(todoMarkState).join()==='open,done,done,done,doing,doing');
check('readTodoLines carries the state',readTodoLines('[] a\n[~] b\n[x] c',T).map(l=>l.state).join()==='open,doing,done');
const doing=setTodoState(w,1,'doing');check('setting in progress changes only the brackets',doing===w.replace('[] NIW','[~] NIW'));
check('done from in progress, and back to open',setTodoState(doing,1,'done')===ticked&&setTodoState(doing,1,'open')===w);
check('the fingerprint ignores the mark',todoFingerprint(todoLine('[~] x 2h').text)===todoFingerprint(todoLine('[] x 2h').text));
check('finds a line by fingerprint, then by similar title',findTodoLine(w,todoFingerprint('NIW cover letter 6h nov30!'),'x')===1&&findTodoLine(w.replace('6h','8h'),'nope','NIW cover letter')===1&&findTodoLine(w,'nope','something else')===null);

// 4. Kinds.
check('kinds',todoKind({people:['Sam']})==='with'&&todoKind({effort:60})==='session'&&todoKind({effort:240})==='effort'&&todoKind({effort:240,shape:'whole'})==='session'&&todoKind({effort:60,shape:'split'})==='effort'&&todoKind({effort:30,at:600})==='session');

// 5. Planning.
const ds=360;// day starts 06:00
const day=(free=[[9*60,17*60]])=>({free});const daysOf=(n,f)=>Object.fromEntries(Array.from({length:n},(_,i)=>{const d=new Date(Date.parse(T+'T12:00:00Z')+i*864e5).toISOString().slice(0,10);return [d,f?f(d,i):day()];}));
let p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'a',kind:'effort',remaining:360,deadline:'2026-11-17'}]});
const am=p.blocks.filter(b=>b.todoId==='a');
check('effort is spread across the days before the deadline',am.reduce((n,b)=>n+b.minutes,0)===360&&new Set(am.map(b=>b.date)).size>=4&&am.every(b=>b.date<='2026-11-17'&&b.minutes<=90),JSON.stringify(am));
check('blocks are numbered',am.every((b,i)=>b.index===i+1&&b.of===am.length));
check('comfortable when it fits easily',p.status.a.state==='comfortable',JSON.stringify(p.status.a));
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'a',kind:'effort',remaining:360,deadline:'2026-11-17',hard:true}]});
check('a hard deadline finishes a day early',p.blocks.every(b=>b.date<='2026-11-16'),JSON.stringify(p.blocks.map(b=>b.date)));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[9*60,10*60]])),todos:[{id:'a',kind:'effort',remaining:600,deadline:'2026-11-14',hard:true}]});
check('a hard deadline that cannot fit needs a swap, with the shortfall',p.status.a.state==='needs-swap'&&p.status.a.shortBy>0&&p.short[0]?.deadline==='2026-11-14',JSON.stringify(p.status.a));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[9*60,10*60]])),todos:[{id:'a',kind:'effort',remaining:600,deadline:'2026-11-14'}]});
check('a soft one that cannot fit will slide',p.status.a.state==='wont-fit'&&p.status.a.slipDays>0);
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'late',kind:'effort',remaining:120,deadline:'2026-11-30'},{id:'soon',kind:'effort',remaining:120,deadline:'2026-11-13'}],settings:{dailyMinutes:120}});
check('the tightest deadline gets the time first',p.blocks.filter(b=>b.todoId==='soon').every(b=>b.date<='2026-11-13')&&p.status.soon.placed===120,JSON.stringify(p.blocks));
check('the daily to-do limit holds',Object.values(p.load).every(m=>m<=120),JSON.stringify(p.load));
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'s',kind:'session',remaining:45},{id:'w',kind:'with',remaining:60,people:['Sam']}]});
const ws=p.blocks.filter(b=>b.todoId==='w');
check('a session is one whole block',p.blocks.filter(b=>b.todoId==='s').length===1&&p.blocks.find(b=>b.todoId==='s').minutes===45);
check('with someone: two candidates on different days',ws.length===2&&ws[0].date!==ws[1].date&&ws.every(b=>b.candidate),JSON.stringify(ws));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[6*60,23*60]])),todos:[{id:'e',kind:'session',remaining:60,window:'eve'}]});
check('a time-of-day window is respected',p.blocks[0].start>=17*60,JSON.stringify(p.blocks));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[6*60,23*60]])),todos:[{id:'k',kind:'session',remaining:30,window:'wknd'}]});
check('weekend only',[0,6].includes(new Date(p.blocks[0].date+'T12:00:00Z').getUTCDay()));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[6*60,23*60]])),todos:[{id:'f',kind:'session',remaining:30,at:14*60,deadline:'2026-11-13'}]});
check('a fixed time is kept',p.blocks[0].start===840);
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'n',kind:'session',remaining:30,notBefore:'2026-11-20'}]});
check('not before is respected',p.blocks[0].date==='2026-11-20');
p=planTodos({today:T,dayStart:ds,nowMin:16*60,days:daysOf(28),todos:[{id:'x',kind:'session',remaining:60}]});
check('nothing is placed in the past today',p.blocks[0].date!==T||p.blocks[0].start>=16*60+5,JSON.stringify(p.blocks));
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[6*60,23*60]])),todos:[{id:'pr',kind:'session',remaining:60,preferred:[[19*60,21*60]]}]});
check('preferred hours come first',p.blocks[0].start===19*60,JSON.stringify(p.blocks));
const prev={pr:[{date:T,start:12*60,minutes:60}]};
p=planTodos({today:T,dayStart:ds,days:daysOf(28,()=>day([[6*60,23*60]])),todos:[{id:'pr',kind:'session',remaining:60}],previous:prev});
check('a previous suggestion still valid is kept',p.blocks[0].start===720&&p.blocks[0].date===T,JSON.stringify(p.blocks));
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'o',kind:'session',remaining:30,deadline:'2026-11-10'}]});
check('overdue',p.status.o.state==='overdue');
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'e1',kind:'effort',remaining:300}],settings:{spread:'early'}});
check('early spreading fills from the start',p.blocks[0].date===T);
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'e2',kind:'effort',remaining:180,deadline:'2026-11-20'}],settings:{spread:'late'}});
check('late spreading fills from the deadline back',p.blocks.every(b=>b.date>='2026-11-19'),JSON.stringify(p.blocks.map(b=>b.date)));
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'nd1',kind:'session',remaining:60,importance:1,createdAt:'2026-11-01'},{id:'nd2',kind:'session',remaining:60,importance:5,createdAt:'2026-11-05'}],settings:{dailyMinutes:60}});
check('without deadlines, importance first',p.blocks.find(b=>b.todoId==='nd2').date===T);
p=planTodos({today:T,dayStart:ds,days:daysOf(28),todos:[{id:'sk',kind:'session',remaining:30,skipDays:[T]}]});
check('a day turned down is skipped for that to-do',p.blocks[0].date==='2026-11-13');
p=planTodos({today:T,dayStart:ds,days:daysOf(28,(d,i)=>day(i===0?[[9*60,10*60]]:[[9*60,17*60]])),todos:[{id:'hb',kind:'effort',remaining:240,deadline:'2026-11-13',hard:true}]});
check('a hard deadline aims a day early, then uses the last day when it must',p.status.hb.placed===240&&p.blocks.some(b=>b.date==='2026-11-13'),JSON.stringify(p.blocks));
// A random property check: blocks never overlap, stay in free time and under the daily limit.
let overlap=0;for(let r=0;r<60;r++){const rnd=(a,b)=>a+Math.floor(((r*9301+49297*(a+b))%233280)/233280*(b-a));
 const todos=Array.from({length:6},(_,i)=>({id:'t'+i,kind:['effort','session','effort'][i%3],remaining:30+((r+i)*37%300),deadline:i%2?'2026-11-'+String(13+((r+i)%10)).padStart(2,'0'):null,hard:!!(i%4===1)}));
 const q=planTodos({today:T,dayStart:ds,days:daysOf(28,(d,i)=>day([[8*60+(i*13%60),12*60],[13*60,18*60+(i*7%60)]])),todos,settings:{dailyMinutes:240}});
 const byDay={};for(const b of q.blocks.filter(b=>!b.candidate))(byDay[b.date]??=[]).push(b);
 for(const [d,bs] of Object.entries(byDay)){bs.sort((a,b)=>a.start-b.start);for(let i=1;i<bs.length;i++)if(bs[i].start<bs[i-1].start+bs[i-1].minutes)overlap++;
  if(bs.reduce((n,b)=>n+b.minutes,0)>240)overlap++;const i=Object.keys(byDay).indexOf(d);
  for(const b of bs){const inGap=[[8*60,12*60],[13*60,19*60]].some(([a,e])=>b.start>=a&&b.start+b.minutes<=e);if(!inGap)overlap++;}}}
check('60 random plans: no overlaps, inside free time, under the daily limit',overlap===0,overlap+' problems');

// 6. Swaps.
const st={shortBy:120,due:'2026-11-14'};
const entries=[{id:'gym',date:'2026-11-13',start:1080,minutes:60,protection:'normal',importance:1},{id:'tv',date:'2026-11-13',start:1260,minutes:90,protection:'flexible'},{id:'mtg',date:'2026-11-13',start:600,minutes:60,protection:'fixed'},{id:'din',date:'2026-11-13',start:1140,minutes:60,protection:'protected'},{id:'late',date:'2026-11-20',start:600,minutes:60,protection:'flexible'}];
let sw=swapCandidates({todo:{hard:true,deadline:'2026-11-15'},status:st,entries,today:T});
check('swaps: flexible first, then normal; never fixed or protected or after the deadline',sw.map(s=>s.entryId).join()==='tv,gym'&&sw[0].minutes===90&&sw[1].minutes===30,JSON.stringify(sw));
sw=swapCandidates({todo:{hard:true,deadline:'2026-11-15'},status:st,entries,today:T,declined:['tv']});
check('a declined swap brings the next one',sw[0].entryId==='gym');
check('soft deadlines never swap',swapCandidates({todo:{hard:false},status:st,entries,today:T}).length===0);

// 7. Calibration and effort guesses.
const closed=[{activityId:'w',estimate:60,actual:90},{activityId:'w',estimate:120,actual:150},{activityId:'w',estimate:60,actual:84},{activityId:'r',estimate:60,actual:60}];
const cal=todoCalibration(closed);
check('calibration: median ratio, from 3 to-dos on',cal.w?.factor===1.4&&cal.w.n===3&&!cal.r,JSON.stringify(cal));
check('effort guess from similar to-dos, else the default',guessEffort('w',closed)===90&&guessEffort('z',closed)===60);

// 8. Time order of a day (src/kernel/schedule.js).
const E=(id,s,m,x={})=>({id,startTime:s,durationMin:m,requestedDurationMin:m,...x});
const unordered=[E('read','18:00',60),E('gym','12:00',60),E('flow',null,30),E('doc','15:00',30,{locked:true})];
check('timeOrder: by start time, untimed entries follow their predecessor',timeOrder(unordered,'06:00').map(e=>e.id).join()==='gym,flow,doc,read');
const pr=orderProblems(unordered,'06:00');
check('orderProblems: names what shows elsewhere only because of the order',pr.some(x=>x.id==='gym'&&x.requested===720)&&!pr.some(x=>x.id==='doc'),JSON.stringify(pr));
check('a day in order has no problems, even with overlaps',orderProblems([E('a','09:00',90),E('b','10:00',60)],'06:00').length===0);
check('after midnight belongs to the end of the day',timeOrder([E('late','00:30',30),E('eve','22:00',60)],'06:00').map(e=>e.id).join()==='eve,late');
// 9. Where a to-do with its day goes (v0.9.91).
const R=(id,a,b,x={})=>({id,start:a*60,end:b*60,...x}),D0=6*60,base={dayStart:D0,dayEnd:D0+1440};
let ds9=todoDaySlot({...base,rows:[R('sleep',6,8),R('work',9,17)],minutes:30});
check('free time first, earliest',ds9.mode==='add'&&ds9.start===8*60,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('sleep',6,8),R('work',9,17)],minutes:30,after:10*60});
check('after now on today',ds9.mode==='add'&&ds9.start===17*60,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('all',6,30)],minutes:30});
check('no free time: at the end of an entry that can give it, nothing else moving',ds9.mode==='inside'&&ds9.hostId==='all'&&ds9.start===29.5*60&&ds9.offset===1410,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('lock',6,30,{locked:true})],minutes:30});
check('only a locked entry: proposed',ds9.blocked?.join()==='lock'&&ds9.start===null,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('cal',6,30,{anchored:true})],minutes:30});
check('only an anchored entry: proposed',ds9.blocked?.join()==='cal',JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('other',6,30,{todo:true})],minutes:30});
check('another to-do\'s block never gives way',!!ds9.blocked,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('work',9,17)],minutes:60,at:15*60});
check('a fixed time inside a movable entry: cut around it',ds9.mode==='inside'&&ds9.start===900&&ds9.offset===360,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('work',9,17)],minutes:30,at:18*60});
check('a fixed time in free time: added there',ds9.mode==='add'&&ds9.start===1080);
ds9=todoDaySlot({...base,rows:[R('dr',15,16,{locked:true})],minutes:30,at:15.5*60});
check('a fixed time on a locked entry: proposed',ds9.blocked?.join()==='dr'&&ds9.start===930);
ds9=todoDaySlot({...base,rows:[R('a',14,15.5),R('b',15.5,16),R('c',16,17,{anchored:true})],minutes:60,at:15*60});
check('a fixed time that would push an anchored entry: proposed',ds9.blocked?.join()==='c',JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[R('a',14,15.5),R('b',15.5,16),R('c',18,19,{anchored:true})],minutes:60,at:15*60});
check('a fixed time over movable entries: they move later',ds9.mode==='split'&&ds9.start===900,JSON.stringify(ds9));
ds9=todoDaySlot({...base,rows:[],minutes:30,at:9*60,after:10*60});
check('a fixed time already past: not added',ds9.past===true);
ds9=todoDaySlot({...base,rows:[R('w',6,17)],minutes:60,win:[17*60,23*60]});
check('a window: inside it',ds9.mode==='add'&&ds9.start===1020);

const failed=results.filter(x=>!x).length;console.log(`${results.length-failed}/${results.length} to-do kernel checks pass`);if(failed)process.exit(1);
