/* One activity identity in taxonomy; dated entries record its use of time. */
const CompanionLife={
 label(doc,id){return doc.roots.find(r=>r.id===id)?.name||doc.categories.find(c=>c.id===id)?.title||'';},
 bucket(doc,id){const root=doc.roots.find(r=>r.id===id)?.id||doc.categories.find(c=>c.id===id)?.root;return root==='relationships'?'rel':root;},
 normalize(doc){doc.questions??=[];for(const a of doc.activities){const name=this.label(doc,a.categoryId);if(name&&a.title!==name){if(!a.taxonomyNamed&&a.title&&a.title!=='New activity'){a.note=[a.note,'Original assignment: '+a.title].filter(Boolean).join('\n\n');a.legacyTitle=a.title;}a.title=name;a.taxonomyNamed=true;}}return doc;},
 history(doc,categoryId,goalId=''){return doc.activities.filter(a=>a.categoryId===categoryId&&(!goalId||this.ancestors(doc,a.goalId).has(goalId))).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));},
 reflections(doc,rows,goalId=''){const goals=new Set(rows.flatMap(a=>[...this.ancestors(doc,a.goalId)]));if(goalId)for(const id of this.ancestors(doc,goalId))goals.add(id);const ids=new Set(rows.map(a=>a.id));return(doc.reflections||[]).filter(r=>!(r.goalId||r.activityId)||goals.has(r.goalId)||ids.has(r.activityId)).sort((a,b)=>(a.to||a.date||a.from||'').localeCompare(b.to||b.date||b.from||''));},
 ancestors(doc,id){const seen=new Set();while(id&&!seen.has(id)){seen.add(id);id=doc.goals.find(g=>g.id===id)?.parentId;}return seen;},
 blockers(doc,a){const goals=this.ancestors(doc,a.goalId);return(doc.questions||[]).filter(q=>q.blocking&&q.status!=='validated'&&((q.activityIds||[]).includes(a.id)||(q.goalIds||[]).some(id=>goals.has(id))));},
 next(doc,day){const rows=doc.activities.filter(a=>a.date===day&&['planned','doing'].includes(a.status));const independent=rows.filter(a=>!this.blockers(doc,a).length);if(independent.length)return{activity:independent[0],provisional:false};const fallback=rows.find(a=>a.reversible===true&&this.blockers(doc,a).length&&this.blockers(doc,a).every(q=>q.kind==='investigable'&&q.status==='proposed'&&q.proposedAnswer?.trim()));return{activity:fallback||null,provisional:!!fallback};},
 approveTomorrow(doc,run,items,reflection){
  if([...doc.activities,...doc.reflections].some(row=>row.sourcePlanningRunId===run.id))throw Error('This draft has already been added to the plan.');
  const date=run.draftDay;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||items.length>8)throw Error('Invalid draft date or activity count.');
  const today=new Date(date+'T12:00:00Z');today.setUTCDate(today.getUTCDate()-1);const reviewDay=today.toISOString().slice(0,10);
  const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5)),occupied=[];
  for(const a of doc.activities)if(a.status!=='cancelled'&&[date,reviewDay].includes(a.date)){
   const start=mins(a.start)+(a.date===reviewDay?-1440:0);occupied.push([start,start+a.duration]);
  }
  const rows=items.map(item=>{
   const title=this.label(doc,item.categoryId),start=mins(item.start),duration=Number(item.duration);
   if(!title||doc.categories.some(c=>c.id===item.categoryId&&c.archived))throw Error('Choose an active category for each included activity.');
   if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(item.start)||!Number.isInteger(duration)||duration<1||duration>480||start+duration>1440)throw Error('Choose a valid time and duration within the draft day.');
   if(occupied.some(([a,b])=>start<b&&start+duration>a))throw Error('An included activity overlaps another entry. Adjust its start or duration.');
   occupied.push([start,start+duration]);
   const goalId=item.goalId||'';
   if(goalId&&!doc.goals.some(g=>g.id===goalId&&g.status==='active'))throw Error('Choose an active goal or no goal.');
   if(!item.note?.trim()||item.note.length>1500)throw Error('Give each included activity a note of 1–1500 characters.');
   const source=item.sourceActivityId&&doc.activities.find(a=>a.id===item.sourceActivityId);
   if((item.sourceActivityId&&(!source||source.date!==reviewDay||this.blockers(doc,source).length))||this.blockers(doc,{goalId}).length)throw Error('An included activity is blocked by an unresolved question.');
   return{id:crypto.randomUUID(),title,categoryId:item.categoryId,goalId,date,start:item.start,duration,status:'planned',note:item.note.trim(),taxonomyNamed:true,sourcePlanningRunId:run.id,...(source?{continuesFromActivityId:source.id}:{})};
  });
  reflection=reflection.trim();
  if(reflection.length>4000||(!reflection&&!rows.length))throw Error('Include a reflection or at least one activity.');
  doc.activities.push(...rows);
  if(reflection)doc.reflections.push({id:crypto.randomUUID(),title:'Daily reflection · '+reviewDay,from:reviewDay,to:reviewDay,writing:reflection,text:reflection,sourcePlanningRunId:run.id,createdAt:new Date().toISOString()});
  return rows.length;
 },
 carry(doc,goal,period,rationale){if(!rationale?.trim())throw Error('Record the review rationale before carrying work forward.');const existing=doc.goals.find(g=>g.continuesFrom===goal.id&&g.period===period);if(existing)return existing;const next={...structuredClone(goal),id:crypto.randomUUID(),period,status:'active',uiStatus:'active',continuesFrom:goal.id,note:[goal.note,'Review: '+rationale].filter(Boolean).join('\n\n'),description:rationale,updatedAt:new Date().toISOString()};doc.goals.push(next);return next;}
};
