// lockedChanges (src/kernel/rules.js, v0.9.84): which locked entries a change to a day would move,
// shorten, split, unlock or remove; unlocked changes and additions in free time do not count.
import {lockedChanges} from '../src/kernel/rules.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const ds='06:30',L=(id,t,m,x={})=>({id,activityId:id,startTime:t,durationMin:m,locked:true,...x}),U=(id,m,x={})=>({id,activityId:id,durationMin:m,...x});
const day=[U('a',30),L('w','09:00',120),U('r',30)];
check('nothing changed',lockedChanges(day,day,ds).length===0);
check('an unlocked entry changed: not counted',lockedChanges(day,[U('a',45),day[1],day[2]],ds).length===0);
check('added in free time: not counted',lockedChanges(day,[...day,U('x',30,{startTime:'15:00'})],ds).length===0);
check('moved',lockedChanges(day,[day[0],L('w','09:30',120),day[2]],ds).map(x=>x.id).join()==='w');
check('shortened (cut around something)',lockedChanges(day,[day[0],L('w','09:00',60),U('s',10),L('w2','10:10',50),day[2]],ds).map(x=>x.id).join()==='w');
check('unlocked',lockedChanges(day,[day[0],{...day[1],locked:false},day[2]],ds).map(x=>x.id).join()==='w');
check('removed',lockedChanges(day,[day[0],day[2]],ds).map(x=>x.id).join()==='w');
check('its times are given',JSON.stringify(lockedChanges(day,[day[0],day[2]],ds)[0])==='{"id":"w","activityId":"w","startMin":540,"endMin":660}');
if(results.some(x=>!x)){console.error('FAIL locked');process.exit(1);}console.log('PASS locked');
