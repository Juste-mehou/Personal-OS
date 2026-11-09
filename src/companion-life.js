/* One activity identity in taxonomy; dated entries record its use of time. */
const CompanionLife={
 label(doc,id){return doc.roots.find(r=>r.id===id)?.name||doc.categories.find(c=>c.id===id)?.title||'';},
 bucket(doc,id){const root=doc.roots.find(r=>r.id===id)?.id||doc.categories.find(c=>c.id===id)?.root;return root==='relationships'?'rel':root;},
 normalize(doc){doc.questions??=[];for(const a of doc.activities){const name=this.label(doc,a.categoryId);if(name&&a.title!==name){if(!a.taxonomyNamed&&a.title&&a.title!=='New activity'){a.note=[a.note,'Original assignment: '+a.title].filter(Boolean).join('\n\n');a.legacyTitle=a.title;}a.title=name;a.taxonomyNamed=true;}}return doc;},
 history(doc,categoryId,goalId=''){return doc.activities.filter(a=>a.categoryId===categoryId&&(!goalId||this.ancestors(doc,a.goalId).has(goalId))).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));},
 reflections(doc,rows,goalId=''){const goals=new Set(rows.flatMap(a=>[...this.ancestors(doc,a.goalId)]));if(goalId)for(const id of this.ancestors(doc,goalId))goals.add(id);const ids=new Set(rows.map(a=>a.id));return(doc.reflections||[]).filter(r=>!(r.goalId||r.activityId)||goals.has(r.goalId)||ids.has(r.activityId)).sort((a,b)=>(a.to||a.date||a.from||'').localeCompare(b.to||b.date||b.from||''));},
 ancestors(doc,id){const seen=new Set();while(id&&!seen.has(id)){seen.add(id);id=doc.goals.find(g=>g.id===id)?.parentId;}return seen;},
 blockers(doc,a){const goals=this.ancestors(doc,a.goalId);return(doc.questions||[]).filter(q=>q.blocking&&q.status!=='validated'&&((q.activityIds||[]).includes(a.id)||(q.goalIds||[]).some(id=>goals.has(id))));},
 offsetDay(day,offset){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);},
 dayFor(date,start,cutoff='00:00'){return start<cutoff?this.offsetDay(date,-1):date;},
 today(zone,cutoff='00:00',now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
  return this.dayFor(parts.year+'-'+parts.month+'-'+parts.day,parts.hour+':'+parts.minute,cutoff);
 },
 activitiesFor(doc,day,cutoff='00:00'){return doc.activities.filter(a=>this.dayFor(a.date,a.start,cutoff)===day).sort((a,b)=>a.date.localeCompare(b.date));},
 next(doc,day,cutoff='00:00'){const rows=this.activitiesFor(doc,day,cutoff).filter(a=>['planned','doing'].includes(a.status));const independent=rows.filter(a=>!this.blockers(doc,a).length);if(independent.length)return{activity:independent[0],provisional:false};const fallback=rows.find(a=>a.reversible===true&&this.blockers(doc,a).length&&this.blockers(doc,a).every(q=>q.kind==='investigable'&&q.status==='proposed'&&q.proposedAnswer?.trim()));return{activity:fallback||null,provisional:!!fallback};},
 approveTomorrow(doc,run,items,reflection,{autoRun=false}={}){
  if([...doc.activities,...doc.reflections].some(row=>row.sourcePlanningRunId===run.id))throw Error('This draft has already been added to the plan.');
  const date=run.draftDay;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||items.length>8)throw Error('Invalid draft date or activity count.');
  const cutoff=run.draftDayStart||'00:00',reviewDay=this.offsetDay(date,-1),nextDay=this.offsetDay(date,1);
  const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5)),occupied=[];
  for(const a of doc.activities)if(a.status!=='cancelled'&&[date,reviewDay,nextDay].includes(a.date)){
   const start=mins(a.start)+(a.date===reviewDay?-1440:a.date===nextDay?1440:0);occupied.push([start,start+a.duration]);
  }
  const rows=items.map(item=>{
   const title=this.label(doc,item.categoryId),start=mins(item.start)+(item.start<cutoff?1440:0),duration=Number(item.duration);
   if(!title||doc.categories.some(c=>c.id===item.categoryId&&c.archived))throw Error('Choose an active category for each included activity.');
   if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(item.start)||!Number.isInteger(duration)||duration<1||duration>480||start+duration>1440+mins(cutoff))throw Error('Choose a valid time and duration within the draft day.');
   if(occupied.some(([a,b])=>start<b&&start+duration>a))throw Error('An included activity overlaps another entry. Adjust its start or duration.');
   occupied.push([start,start+duration]);
   const goalId=item.goalId||'';
   if(goalId&&!doc.goals.some(g=>g.id===goalId&&g.status==='active'))throw Error('Choose an active goal or no goal.');
   if(!item.note?.trim()||item.note.length>1500)throw Error('Give each included activity a note of 1–1500 characters.');
   const source=item.sourceActivityId&&doc.activities.find(a=>a.id===item.sourceActivityId);
   if((item.sourceActivityId&&(!source||this.dayFor(source.date,source.start,cutoff)!==reviewDay||this.blockers(doc,source).length))||this.blockers(doc,{goalId}).length)throw Error('An included activity is blocked by an unresolved question.');
   return{id:crypto.randomUUID(),title,categoryId:item.categoryId,goalId,date:item.start<cutoff?nextDay:date,start:item.start,duration,status:'planned',note:item.note.trim(),taxonomyNamed:true,sourcePlanningRunId:run.id,autoRun:!!autoRun,...(source?{continuesFromActivityId:source.id}:{})};
  });
  reflection=reflection.trim();
  if(reflection.length>4000||(!reflection&&!rows.length))throw Error('Include a reflection or at least one activity.');
  doc.activities.push(...rows);
  if(reflection)doc.reflections.push({id:crypto.randomUUID(),title:'Daily reflection · '+reviewDay,from:reviewDay,to:reviewDay,writing:reflection,text:reflection,sourcePlanningRunId:run.id,createdAt:new Date().toISOString()});
  return rows.length;
 },
 approveWeekly(doc,run,items,reflection){
  if(doc.reflections.some(row=>row.sourcePlanningRunId===run.id))throw Error('This weekly draft has already been approved.');
  const date=/^\d{4}-\d{2}-\d{2}$/;
  if(![run.weekStart,run.reviewFrom,run.reviewThrough].every(v=>typeof v==='string'&&date.test(v))||run.reviewFrom>run.reviewThrough||run.reviewThrough>=run.weekStart||items.length>5)throw Error('Invalid weekly draft period.');
  reflection=reflection.trim();if(!reflection||reflection.length>4000)throw Error('Write a reflection of 1–4000 characters.');
  const fields=['title','firstPass','critique','revision','doneWhen'];
  const priorities=items.map(item=>{
   if(!doc.goals.some(g=>g.id===item.goalId&&g.status==='active'))throw Error('Choose an active goal for each priority.');
   const priority={goalId:item.goalId};
   for(const key of fields){const value=item[key]?.trim();if(!value||value.length>600)throw Error('Each selected priority needs all of its iteration steps and a finish criterion.');priority[key]=value;}
   return priority;
  });
  const weekEnd=this.offsetDay(run.weekStart,6);
  const guidance=priorities.map(p=>[p.title,'First pass: '+p.firstPass,'Critique: '+p.critique,'Revision: '+p.revision,'Ready when: '+p.doneWhen].join('\n')).join('\n\n');
  const writing=reflection+(guidance?'\n\nPriorities for '+run.weekStart+' through '+weekEnd+'\n'+guidance:'');
  doc.reflections.push({id:crypto.randomUUID(),title:'Weekly review · '+run.reviewThrough,from:run.reviewFrom,to:run.reviewThrough,writing,text:writing,sourcePlanningRunId:run.id,createdAt:new Date().toISOString(),...(priorities.length?{weeklyPlan:{weekStart:run.weekStart,weekEnd,priorities}}:{})});
 },
 carry(doc,goal,period,rationale){if(!rationale?.trim())throw Error('Record the review rationale before carrying work forward.');const existing=doc.goals.find(g=>g.continuesFrom===goal.id&&g.period===period);if(existing)return existing;const next={...structuredClone(goal),id:crypto.randomUUID(),period,status:'active',uiStatus:'active',continuesFrom:goal.id,note:[goal.note,'Review: '+rationale].filter(Boolean).join('\n\n'),description:rationale,updatedAt:new Date().toISOString()};doc.goals.push(next);return next;}
};
