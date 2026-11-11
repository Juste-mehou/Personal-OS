/* One activity identity in taxonomy; dated entries record its use of time. Day rules: kernel/time.js. */
const CompanionLife={
 label(doc,id){return doc.roots.find(r=>r.id===id)?.name||doc.categories.find(c=>c.id===id)?.title||'';},
 bucket(doc,id){const root=doc.roots.find(r=>r.id===id)?.id||doc.categories.find(c=>c.id===id)?.root;return root==='relationships'?'rel':root;},
 normalize(doc){doc.questions??=[];for(const a of doc.activities){const name=this.label(doc,a.categoryId);if(name&&a.title!==name){if(!a.taxonomyNamed&&a.title&&a.title!=='New activity'){a.note=[a.note,'Original assignment: '+a.title].filter(Boolean).join('\n\n');a.legacyTitle=a.title;}a.title=name;a.taxonomyNamed=true;}}return doc;},
 history(doc,categoryId,goalId=''){return doc.activities.filter(a=>a.categoryId===categoryId&&(!goalId||this.ancestors(doc,a.goalId).has(goalId))).sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));},
 reflections(doc,rows,goalId=''){const goals=new Set(rows.flatMap(a=>[...this.ancestors(doc,a.goalId)]));if(goalId)for(const id of this.ancestors(doc,goalId))goals.add(id);const ids=new Set(rows.map(a=>a.id));return(doc.reflections||[]).filter(r=>!(r.goalId||r.activityId)||goals.has(r.goalId)||ids.has(r.activityId)).sort((a,b)=>(a.to||a.date||a.from||'').localeCompare(b.to||b.date||b.from||''));},
 ancestors(doc,id){const seen=new Set();while(id&&!seen.has(id)){seen.add(id);id=doc.goals.find(g=>g.id===id)?.parentId;}return seen;},
 blockers(doc,a){const goals=this.ancestors(doc,a.goalId);return(doc.questions||[]).filter(q=>q.blocking&&q.status!=='validated'&&((q.activityIds||[]).includes(a.id)||(q.goalIds||[]).some(id=>goals.has(id))));},
 /* ── the list (v0.9.56) ────────────────────────────────────────────────────
    A companion works through its tasks in order, one at a time, as soon as the previous one is done.
    The order is kept in each task's date and start (the server takes ready tasks by date, then
    start); they are no longer times. A task is in the list while planned and not done. */
 inQueue(a){return (a.status||'planned')==='planned'&&!String(a.result||'').trim();},
 queueKey(a){return String(a.date||'')+' '+String(a.start||'');},
 queue(doc){return (doc.activities||[]).filter(a=>this.inQueue(a)).sort((x,y)=>this.queueKey(x).localeCompare(this.queueKey(y))||String(x.id).localeCompare(String(y.id)));},
 /* Writes the list's order into its tasks: date = the given day, start = 00:00, 00:01, … */
 rekey(list,date){list.forEach((a,i)=>{a.date=date;a.start=String(Math.floor(i/60)%24).padStart(2,'0')+':'+String(i%60).padStart(2,'0');if(!(+a.duration>0))a.duration=30;});return list;},
 /* Puts a task in the list: at the end, first, or right after another task. */
 queueInsert(doc,entry,{after=null,first=false,date}={}){const q=this.queue(doc).filter(a=>a.id!==entry.id);let i=first?0:q.length;if(after){const k=q.findIndex(a=>a.id===after);if(k>=0)i=k+1;}
  q.splice(i,0,entry);if(!doc.activities.includes(entry))doc.activities.push(entry);return this.rekey(q,date);},
 /* Moves a task to a position in the list (0 = first). */
 queueMove(doc,id,to,date){const q=this.queue(doc),k=q.findIndex(a=>a.id===id);if(k<0)return q;const [a]=q.splice(k,1);q.splice(Math.max(0,Math.min(q.length,to)),0,a);return this.rekey(q,date);},
 /* Whether a task can start now: not held, not a draft, not waiting on a blocking question, has a note and an activity, and past its "not before" (companion's local time, "YYYY-MM-DDTHH:MM"). */
 /* Three-way merge of a plan: base is what this device last read from the cloud, local is it with the
    owner's edits, latest is the cloud's newer version (a companion's result, another device). What
    only one side changed is taken from that side; where both changed the same field, the owner's
    edit wins. Lists of records with ids merge record by record: a record added on either side is
    kept; one removed on one side is removed unless the other side changed it, except that the
    owner's removal always wins. */
 merge3(base,local,latest){const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y),obj=v=>v&&typeof v==='object'&&!Array.isArray(v),byId=v=>Array.isArray(v)&&v.length>0&&v.every(x=>obj(x)&&typeof x.id==='string');
  if(same(local,base))return structuredClone(latest);if(same(latest,base)||same(local,latest))return structuredClone(local);
  if(Array.isArray(local)&&Array.isArray(latest)&&(byId(local)||byId(latest))&&[local,latest,base||[]].every(a=>!a.length||byId(a))){
   const B=new Map((base||[]).map(x=>[x.id,x])),L=new Map(local.map(x=>[x.id,x])),out=[];
   for(const r of latest){const l=L.get(r.id),b=B.get(r.id);if(l)out.push(this.merge3(b,l,r));else if(!b)out.push(structuredClone(r));}
   for(const l of local)if(!latest.some(r=>r.id===l.id)){const b=B.get(l.id);if(!b||!same(l,b))out.push(structuredClone(l));}
   return out;}
  if(obj(local)&&obj(latest)){const out={};for(const k of new Set([...Object.keys(latest),...Object.keys(local)])){const b=obj(base)?base[k]:undefined,l=local[k],r=latest[k];
    if(!(k in local)&&obj(base)&&k in base)continue;/* the owner removed it */
    const v=!(k in latest)?(obj(base)&&k in base&&same(l,b)?undefined:l):!(k in local)?r:this.merge3(b,l,r);if(v!==undefined)out[k]=v;}return out;}
  return structuredClone(local);},
 /* The last try of this attempt (031: the server tries a task once per attempt; Resume and Try again raise it). */
 lastTry(a,runs){return (runs||[]).filter(r=>r.activityId===a.id&&(!a.attemptAt||String(r.created_at||'')>=a.attemptAt)).sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at)))[0]||null;},
 /* Raises the attempt so the server tries the task again. */
 retry(a){a.attempt=(+a.attempt||0)+1;a.attemptAt=new Date().toISOString();a.autoRun=true;return a;},
 readiness(doc,a,localNow,runs=null){const cats=new Set([...(doc.roots||[]).map(r=>r.id),...(doc.categories||[]).filter(x=>!x.archived).map(x=>x.id)]);
  if(a.taskDraft)return 'draft';if(a.autoRun===false)return 'held';if(this.blockers(doc,a).length)return 'blocked';if(!String(a.note||'').trim())return 'no-note';if(!cats.has(a.categoryId))return 'no-activity';
  if(a.notBefore&&localNow&&String(a.notBefore)>localNow)return 'later';
  if(runs){const t=this.lastTry(a,runs);if(t&&['failed','partial','cancelled'].includes(t.state))return 'failed';if(t&&t.state==='waiting_for_owner')return 'blocked';}return 'ready';},
 offsetDay(day,offset){return PersonalOSKernel.addDays(day,offset);},
 dayFor(date,start,cutoff='00:00'){return PersonalOSKernel.logicalDay(date,start,cutoff);},
 today(zone,cutoff='00:00',now=new Date()){return PersonalOSKernel.logicalToday(zone,cutoff,now);},
 activitiesFor(doc,day,cutoff='00:00'){return doc.activities.filter(a=>this.dayFor(a.date,a.start,cutoff)===day).sort((a,b)=>a.date.localeCompare(b.date));},
 next(doc,day,cutoff='00:00'){const rows=this.activitiesFor(doc,day,cutoff).filter(a=>['planned','doing'].includes(a.status));const independent=rows.filter(a=>!this.blockers(doc,a).length);if(independent.length)return{activity:independent[0],provisional:false};const fallback=rows.find(a=>a.reversible===true&&this.blockers(doc,a).length&&this.blockers(doc,a).every(q=>q.kind==='investigable'&&q.status==='proposed'&&q.proposedAnswer?.trim()));return{activity:fallback||null,provisional:!!fallback};},
 /* Proposed tasks join the end of the list in the proposed order (their times only gave the order). */
 approveTomorrow(doc,run,items,reflection,{date}={}){
  if([...doc.activities,...doc.reflections].some(row=>row.sourcePlanningRunId===run.id))throw Error('These proposals have already been added.');
  if(items.length>8)throw Error('At most 8 tasks.');date=date||run.draftDay;const reviewDay=this.offsetDay(run.draftDay,-1);
  const rows=items.map(item=>{
   const title=this.label(doc,item.categoryId);
   if(!title||doc.categories.some(c=>c.id===item.categoryId&&c.archived))throw Error('Choose an active category for each included task.');
   const goalId=item.goalId||'';
   if(goalId&&!doc.goals.some(g=>g.id===goalId&&g.status==='active'))throw Error('Choose an active goal or no goal.');
   if(!item.note?.trim()||item.note.length>1500)throw Error('Give each included task a note of 1–1500 characters.');
   if(this.blockers(doc,{goalId}).length)throw Error('An included task is blocked by an unresolved question.');
   const source=item.sourceActivityId&&doc.activities.find(a=>a.id===item.sourceActivityId);
   if(item.sourceActivityId&&(!source||this.blockers(doc,source).length))throw Error('An included task is blocked by an unresolved question.');
   const duration=Number.isInteger(+item.duration)&&+item.duration>0&&+item.duration<=480?+item.duration:30;
   return{id:crypto.randomUUID(),title,categoryId:item.categoryId,goalId,date,start:'00:00',duration,status:'planned',note:item.note.trim(),taxonomyNamed:true,sourcePlanningRunId:run.id,autoRun:true,...(source?{continuesFromActivityId:source.id}:{})};
  });
  reflection=reflection.trim();
  if(reflection.length>4000||(!reflection&&!rows.length))throw Error('Include a reflection or at least one task.');
  for(const a of rows)this.queueInsert(doc,a,{date});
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
