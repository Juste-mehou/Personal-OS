const companionPlanningState=new Map();
/* A newer cloud plan (saved by Spirit, the worker, or another device) replaces what an open view
   shows, unless the owner has unsaved edits in it; those save first and meet the version check. */
function stage2AdoptCompanionPlan(companionId,revision,document){for(const [key,st] of companionPlanningState){if(!key.endsWith(':'+companionId)||!st.doc||st.dirty||st.saving||st.pending||!(revision>(st.revision??-1)))continue;
  st.revision=revision;st.base=structuredClone(document);st.doc=CompanionLife.normalize(structuredClone(document));for(const v of st.views)if(v.host?.isConnected&&!v.host.contains(document.activeElement))v.render();}}
/* What the companion is working on now: the entry of its queued or running AI run. Any read of its
   work status (this view's own check every 30 seconds while open, or Spirit's) updates it. */
function stage2CompanionWorking(runs){const r=(runs||[]).find(x=>x.state==='generating')||(runs||[]).find(x=>x.state==='queued');
 return r&&r.activityId?{activityId:r.activityId,runId:r.id,state:r.state,since:Date.parse(r.created_at||r.updated_at)||Date.now()}:null;}
try{addEventListener('pos-companion-work',e=>{const w=stage2CompanionWorking(e.detail.runs);for(const [key,st] of companionPlanningState){if(!key.endsWith(':'+e.detail.companionId))continue;
  const lastDone=(e.detail.runs||[]).filter(r=>r.activityId&&r.state==='completed').sort((x,y)=>String(y.updated_at).localeCompare(String(x.updated_at)))[0]?.id||'';
  const same=JSON.stringify({...w,since:0})===JSON.stringify({...st.working,since:0})&&st.lastDone===lastDone;st.working=w;st.runs=e.detail.runs;st.lastDone=lastDone;if(same||!st.doc)continue;
  for(const v of st.views)if(v.host?.isConnected&&!(v.host.contains(document.activeElement)&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)))v.render();}});}catch{}
try{addEventListener('pos-companion-plan',e=>stage2AdoptCompanionPlan(e.detail.companionId,e.detail.revision,e.detail.document));}catch{}
/* Companion planning and explicit, owner-selected AI entry runs. */
class CompanionPlan {
 constructor(client,id,records,host,timezone='America/New_York',dayStart='00:00'){Object.assign(this,{client,id,records,host,timezone,dayStart});this.key='pos:companion-plan:'+client.identity+':'+id;this.day=CompanionLife.today(timezone,dayStart);this.view='tasks';if(!companionPlanningState.has(this.key))companionPlanningState.set(this.key,{saving:false,dirty:false,views:new Set()});this.shared=companionPlanningState.get(this.key);this.shared.views.add(this);for(const name of ['doc','revision','dirty','pending','saving','base'])Object.defineProperty(this,name,{get:()=>this.shared[name],set:value=>this.shared[name]=value});this.openActivities=new Set();this.reactRoots=[];
  if(!this.shared.watch)this.shared.watch=setInterval(()=>{const live=[...this.shared.views].filter(v=>v.host?.isConnected);if(!live.length||document.visibilityState!=='visible')return;this.client.call({action:'work_status',companionId:this.id}).catch(()=>{}).finally(()=>{for(const v of live)if(v.doc&&(v.underWay()?.id||'')!==v.shownUnderWay&&!(v.host.contains(document.activeElement)&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)))v.render();});},30000);}
 get working(){return this.shared.working||null;}
 /* The entry whose time includes now, in the companion's timezone (not done, not a draft). */
 underWay(){if(!this.doc)return null;const date=CompanionLife.today(this.timezone,this.dayStart);let hm;try{hm=new Intl.DateTimeFormat('en-GB',{timeZone:this.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());}catch{return null;}
  const rel=t=>{const [h,m]=String(t||'00:00').split(':').map(Number),[sh,sm]=String(this.dayStart||'00:00').split(':').map(Number);return ((h*60+m)-(sh*60+sm)+1440)%1440;},n=rel(hm);
  return CompanionLife.activitiesFor(this.doc,date,this.dayStart).find(a=>!a.taskDraft&&['planned','doing'].includes(a.status||'planned')&&rel(a.start)<=n&&n<rel(a.start)+(+a.duration||0))||null;}
 /* Shows the entry being worked on: its day, open, in view. */
 showWorking(){const w=this.working,a=w&&this.doc?.activities.find(x=>x.id===w.activityId);if(!a)return;this.view='tasks';this.day=a.date;this.openActivities.add(a.id);this.render();
  this.host.querySelector(`[data-activity="${CSS.escape(a.id)}"]`)?.scrollIntoView({block:'center'});}
 async open(){if(this.doc){this.render();if(this.dirty||this.saving||this.pending)return;try{await this.client.call({action:'plan_get',companionId:this.id});}catch{}return;}try{const saved=await this.client.call({action:'plan_get',companionId:this.id});this.revision=saved.revision;this.base=structuredClone(saved.document);this.doc=CompanionLife.normalize(saved.document);this.dirty=false;let draft;try{draft=JSON.parse(localStorage.getItem(this.key));}catch{}
  /* A local draft older than the cloud plan would hide what was added since: keep it aside, show the cloud. */
  if(draft&&!(draft.revision>=saved.revision)){try{localStorage.setItem(this.key+':older',JSON.stringify(draft));localStorage.removeItem(this.key);}catch{}draft=null;this.message='Unsaved edits made on this device before the plan last changed were set aside; the current cloud plan is shown.';}
  if(draft){this.doc=CompanionLife.normalize(draft.document);this.revision=draft.revision;this.dirty=true;this.message='Recovered local draft. Changes save automatically; conflicting cloud versions remain protected.';}this.render();}catch(e){this.host.textContent=/schema cache|PGRST202|pos_companion_plan_v1/.test(e.message)?'Planning setup needed: run 012_companion_planning.sql in Supabase, then reopen this view. Existing companion records are unchanged.':e.message;}}
 node(tag,text,parent){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;parent?.append(e);return e;}
 button(text,fn,parent){const b=this.node('button',text,parent);b.type='button';Object.assign(b.style,Q(false));b.onclick=fn;return b;}
 setStatus(text){for(const view of this.shared.views)if(view.status?.isConnected)view.status.textContent=text;}
 changed(){this.dirty=true;this.shared.blocked=false;try{localStorage.setItem(this.key,JSON.stringify({revision:this.revision,document:this.doc}));this.setStatus('Saved on this device · saving to cloud…');}catch{this.setStatus('Local draft storage unavailable · saving to cloud…');}clearTimeout(this.shared.timer);this.shared.timer=setTimeout(()=>this.save(),900);}
 save(){if(this.shared.saveFlight)return this.shared.saveFlight;const flight=this.saveDraft();this.shared.saveFlight=flight;const clear=()=>{if(this.shared.saveFlight===flight)this.shared.saveFlight=null;};flight.then(clear,clear);return flight;}
 async saveDraft(){if(this.saving||!this.dirty||this.shared.blocked)return;this.saving=true;this.setStatus('Saving…');const doc=structuredClone(CompanionLife.normalize(this.doc));let accepted=false;try{if(!this.pending)this.pending={action:'plan_save',companionId:this.id,requestId:crypto.randomUUID(),expectedRevision:this.revision,document:doc};const sent=this.pending;const saved=await this.client.call(sent);this.revision=saved.revision;this.base=structuredClone(saved.document||sent.document);this.pending=null;accepted=true;this.shared.saveError=null;this.shared.merges=0;if(JSON.stringify(this.doc)===JSON.stringify(sent.document)){this.dirty=false;localStorage.removeItem(this.key);this.setStatus('Saved');}else{localStorage.setItem(this.key,JSON.stringify({revision:this.revision,document:this.doc}));}}catch(e){
   /* The plan changed in the cloud since this device read it (a companion finished a task, another
      device saved): merge the owner's edits into the newer plan and save again. */
   if(/changed on another device/i.test(e.message)&&this.base&&(this.shared.merges||0)<3){try{this.shared.merges=(this.shared.merges||0)+1;const latest=await this.client.call({action:'plan_get',companionId:this.id});
     this.doc=CompanionLife.normalize(CompanionLife.merge3(this.base,this.doc,latest.document));this.revision=latest.revision;this.base=structuredClone(latest.document);this.pending=null;
     try{localStorage.setItem(this.key,JSON.stringify({revision:this.revision,document:this.doc}));}catch{}accepted=true;this.setStatus('Merged with the newer cloud plan · saving…');
     for(const v of this.shared.views)if(v.host?.isConnected&&!v.host.contains(document.activeElement))v.render();return;}catch{}}
   this.shared.saveError=e.message;this.shared.blocked=true;if(e.status===400)this.pending=null;this.setStatus(e.message+' Draft retained on this device. Open Other tools → Recovery if needed.');}finally{this.saving=false;if(accepted&&this.dirty)this.shared.timer=setTimeout(()=>this.save(),200);}}
 async runActivity(entry){if(this.shared.running)return;
  this.shared.running=true;
  try{
   await this.requireSavedPlan();
   const revision=this.revision;
   let pending=this.shared.activityRequest;
   if(pending&&(pending.activityId!==entry.id||pending.planningRevision!==revision))throw Error('A prior request could not be confirmed. Check Execution history before starting another run.');
   pending??={action:'work_run',companionId:this.id,activityId:entry.id,planningRevision:revision,requestId:crypto.randomUUID()};
   this.shared.activityRequest=pending;
   let queued;
   try{queued=await this.client.call(pending);}catch(e){if(e.status>=400&&e.status<500)this.shared.activityRequest=null;throw e;}
   this.shared.activityRequest=null;
   this.setStatus('AI run queued · you can leave this screen.');
   for(let i=0;i<40&&this.host.isConnected;i++){
    await new Promise(resolve=>setTimeout(resolve,3000));
    if(!this.host.isConnected)return;
    const status=await this.client.call({action:'work_status',companionId:this.id});
    const run=status.runs?.find(r=>r.id===queued.runId);
    if(!run||['queued','generating','checkpointed'].includes(run.state))continue;
    if(!['completed','waiting_for_owner'].includes(run.state))throw Error(run.error||'Run '+run.state+'. See Execution history.');
    if(!this.dirty&&!this.saving&&this.revision===revision){
     const saved=await this.client.call({action:'plan_get',companionId:this.id});
     if(!this.dirty&&!this.saving&&this.revision===revision){
      this.revision=saved.revision;this.base=structuredClone(saved.document);this.doc=CompanionLife.normalize(saved.document);
      for(const view of this.shared.views)if(view.host.isConnected)view.render();
     }
    }
    this.setStatus(run.state==='waiting_for_owner'?'AI result saved · follow-up is in the entry result.':'AI result saved to the activity.');
    return;
   }
   this.setStatus('AI run queued or in progress. Check Execution history; reload the cloud plan to see saved results.');
  }catch(e){this.setStatus(e.message+(this.shared.activityRequest?' · Request unconfirmed; check Execution history or retry this same entry.':''));}
  finally{this.shared.running=false;}
 }
 async requireSavedPlan(){
  if(this.shared.saveFlight)await this.shared.saveFlight;
  if(this.dirty&&!this.shared.blocked)await this.save();
  if(this.dirty||this.saving)throw Error(this.shared.saveError||'The plan still has unsaved changes. Check Recovery before running AI.');
 }
 async tomorrowDraft(start,weekly=false){
  if(this.shared.running)return;
  this.shared.running=true;
  const kind=weekly?'Weekly':'Tomorrow',requestKey=weekly?'weeklyRequest':'tomorrowRequest';
  try{
   let runId;
   if(start){
    await this.requireSavedPlan();
    const revision=this.revision;
    let request=this.shared[requestKey];
    if(request&&request.planningRevision!==revision)throw Error('A previous request is unconfirmed. Check the latest draft before trying again.');
    request??={action:'work_run',companionId:this.id,planningRevision:revision,[weekly?'draftWeek':'draftTomorrow']:true,requestId:crypto.randomUUID()};
    this.shared[requestKey]=request;
    try{runId=(await this.client.call(request)).runId;this.shared[requestKey]=null;}
    catch(e){if(e.status>=400&&e.status<500)this.shared[requestKey]=null;throw e;}
    this.setStatus(kind+' draft queued. Nothing has been added to the plan.');
   }
   for(let i=0;i<(start?48:1)&&this.host.isConnected;i++){
    if(i)await new Promise(resolve=>setTimeout(resolve,3000));
    if(!this.host.isConnected)return;
    const status=await this.client.call({action:'work_status',companionId:this.id});
    if(status.dayStartSupported)this.dayStart=(status.settings?.day_start||'00:00').slice(0,5);
    const run=(status.runs||[]).find(r=>runId?r.id===runId:weekly?r.weekStart:r.draftDay);
    if(!run){if(start)continue;throw Error(weekly?'No weekly draft found. Choose Draft next week first.':'No next-day draft found. Choose Draft tomorrow’s plan first.');}
    if(!start)this.shared[requestKey]=null;
    if(['queued','generating','checkpointed'].includes(run.state)){
     if(start)continue;
     this.setStatus(kind+' draft is '+run.state+'. Check again shortly.');return;
    }
    if(!run.checkpoint?.[weekly?'weekly':'draft']||!['completed','partial'].includes(run.state))throw Error(run.error||kind+' draft '+run.state+'. See Execution history.');
    if(weekly)this.reviewWeek(run);else this.reviewTomorrow(run);return;
   }
   this.setStatus(kind+' draft may still be running. Use the corresponding Review draft button to check.');
  }catch(e){this.setStatus(e.message);}
  finally{this.shared.running=false;}
 }
 reviewTomorrow(run){
  const dialog=this.node('dialog'),title='Review proposed tasks';
  dialog.className='period-review activity-note-editor';dialog.setAttribute('aria-label',title);
  const body=this.node('div',undefined,dialog);body.className='an-body';
  this.node('h2',title,body);
  this.node('p',run.checkpoint.summary||'',body);
  this.node('p','The included tasks join the end of the list, in this order, and run one after another. Nothing else in the list changes.',body);
  const draft=run.checkpoint.draft;
  const input=(parent,label,value,tag='input',type='text')=>{
   const wrap=this.node('label',undefined,parent);wrap.className='cp-field';this.node('span',label,wrap);
   const field=this.node(tag,undefined,wrap);if(tag==='input')field.type=type;field.value=value??'';return field;
  };
  const toggle=(parent,label)=>{const field=input(parent,label,'','input','checkbox');field.checked=true;return field;};
  const select=(parent,label,value,choices)=>{
   const field=input(parent,label,'','select');
   for(const [id,name]of choices){const o=this.node('option',name,field);o.value=id;}field.value=value??'';return field;
  };
  const keepReflection=toggle(body,'Include reflection on today');
  const reflection=input(body,'Reflection',draft.reflection,'textarea');reflection.rows=5;reflection.maxLength=4000;
  if(draft.taxonomyProposal){
   this.node('h3','Category suggestion',body);this.node('p',draft.taxonomyProposal,body);
   this.node('p','This suggestion does not change your taxonomy. You can add a category separately if it fits.',body);
  }
  const categories=this.choices().filter(([id])=>!this.doc.categories.some(c=>c.id===id&&c.archived));
  const goals=[['','No linked goal'],...this.doc.goals.filter(g=>g.status==='active').map(g=>[g.id,g.title])];
  const rows=draft.activities.map((a,i)=>{
   const section=this.node('fieldset',undefined,body);section.className='cp-record';
   this.node('legend','Activity '+(i+1),section);
   const include=toggle(section,'Include activity '+(i+1));
   const categoryId=select(section,'Category',a.categoryId,categories),goalId=select(section,'Goal',a.goalId,goals);
   const legend=section.querySelector('legend');if(legend)legend.textContent='Task '+(i+1);
   const note=input(section,'Activity instructions',a.note,'textarea');note.rows=3;note.maxLength=1500;
   return{include,read:()=>({...a,categoryId:categoryId.value,goalId:goalId.value,note:note.value})};
  });
  const message=this.node('p','',body);message.setAttribute('role','status');
  /* In a list, proposed tasks only add to it: a plan changed since the draft does not stop approval. */
  const canApply=()=>['completed','partial'].includes(run.state)&&!!run.checkpoint?.draft;
  const apply=this.button('Approve selected items',()=>{
   try{
    this.client.check();
    if(!canApply())throw Error('This draft did not finish. Ask for new proposals.');
    CompanionLife.approveTomorrow(this.doc,run,rows.filter(row=>row.include.checked).map(row=>row.read()),keepReflection.checked?reflection.value:'',{date:this.nowHere().date});
    this.view='tasks';dialog.close();this.render();this.changed();
   }catch(e){message.textContent=e.message;}
  },body);
  if(!canApply()){apply.disabled=true;message.textContent=run.error||'This draft did not finish. Ask for new proposals.';}
  else if(run.planningRevision!==this.revision)message.textContent='The list has changed since these were proposed; approving adds them to the list as it is now.';
  this.button('Close',()=>dialog.close(),body);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
 }
 reviewWeek(run){
  const dialog=this.node('dialog'),title='Review weekly draft · '+run.weekStart;
  dialog.className='period-review activity-note-editor';dialog.setAttribute('aria-label',title);
  const body=this.node('div',undefined,dialog);body.className='an-body';
  this.node('h2',title,body);
  this.node('p','Review covers '+run.reviewFrom+' through '+run.reviewThrough+'. Approved priorities guide daily drafts for the week of '+run.weekStart+'.',body);
  this.node('p',run.checkpoint.summary||'',body);
  const text=(parent,label,value,limit)=>{
   const wrap=this.node('label',undefined,parent);wrap.className='cp-field';this.node('span',label,wrap);
   const area=this.node('textarea',undefined,wrap);area.value=value??'';area.maxLength=limit;area.rows=3;return area;
  };
  const draft=run.checkpoint.weekly,reflection=text(body,'Weekly reflection',draft.reflection,4000);
  const items=draft.priorities.map((item,i)=>{
   const group=this.node('fieldset',undefined,body);group.className='cp-record';
   this.node('legend','Priority '+(i+1),group);
   const label=this.node('label',' Include this priority ',group),include=this.node('input',undefined,label);include.type='checkbox';include.checked=true;
   const goalWrap=this.node('label','Goal ',group),goal=this.node('select',undefined,goalWrap);
   for(const g of this.doc.goals.filter(g=>g.status==='active')){const o=this.node('option',g.title,goal);o.value=g.id;}goal.value=item.goalId;
   const fields=Object.fromEntries([['title','Priority'],['firstPass','First pass'],['critique','Critique and evidence check'],['revision','Revision pass'],['doneWhen','Ready when']].map(([k,v])=>[k,text(group,v,item[k],600)]));
   return{include,read:()=>({goalId:goal.value,...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))})};
  });
  const notice=this.node('p','',body);notice.setAttribute('role','status');
  /* Approving adds a reflection and priorities; a plan changed since the draft does not stop it. */
  const current=()=>['completed','partial'].includes(run.state)&&!!run.checkpoint?.weekly;
  const approve=this.button('Approve weekly review and priorities',()=>{
   try{
    this.client.check();
    if(!current())throw Error('This weekly draft did not finish.');
    if(CompanionLife.offsetDay(run.weekStart,6)<CompanionLife.today(this.timezone,this.dayStart))throw Error('This planning week has passed.');
    CompanionLife.approveWeekly(this.doc,run,items.filter(x=>x.include.checked).map(x=>x.read()),reflection.value);
    dialog.close();this.render();this.changed();
   }catch(e){notice.textContent=e.message;}
  },body);
  if(!current()){approve.disabled=true;notice.textContent=run.error||'This weekly draft did not finish.';}
  this.button('Close',()=>dialog.close(),body);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
 }
 async refreshResults(){
  try{
   await this.requireSavedPlan();const revision=this.revision;
   const saved=await this.client.call({action:'plan_get',companionId:this.id});
   if(this.dirty||this.saving||this.revision!==revision)throw Error('The plan changed while refreshing. Save your edits and try again.');
   this.revision=saved.revision;this.base=structuredClone(saved.document);this.doc=CompanionLife.normalize(saved.document);
   for(const view of this.shared.views)if(view.host.isConnected)view.render();
   this.setStatus('Cloud plan refreshed.');
  }catch(e){this.setStatus(e.message);}
 }
 field(parent,label,row,key,type='text',choices=null){const wrap=this.node('label',undefined,parent);wrap.className='cp-field';this.node('span',label,wrap);const input=this.node(choices?'select':type==='textarea'?'textarea':'input',undefined,wrap);if(choices){for(const [v,t]of choices){const o=this.node('option',t,input);o.value=v;}}else if(type!=='textarea')input.type=type;else input.rows=6;input.value=row[key]??'';input.setAttribute('aria-label',label);input.oninput=()=>{row[key]=type==='number'?Number(input.value):input.value;this.changed();};return input;}
 render(){CompanionLife.normalize(this.doc);for(const root of this.reactRoots.splice(0))root.unmount();this.host.replaceChildren();
  /* The same views as the owner's schedule; questions are answered in Spirit; the rest is in the companion's menu. */
  const nav=this.node('div',undefined,this.host);nav.className='cp-views';
  if(!this.goalsOnly){for(const [v,t] of [['tasks','Tasks']]){const b=this.button(t,()=>{this.view=v;this.render();},nav);b.setAttribute('aria-pressed',String(this.view===v));}
   {const b=this.doc.brief||{},n=(b.status!=='approved'&&b.draft?1:0)+(b.proposals||[]).filter(p=>p.status==='open').length;const x=this.button(n?'Brief · '+n+' to review':'Brief',()=>this.openBrief?.(),nav);x.className='cp-brief-link';x.title='Its Brief (role, objectives, duties) and reflections';}
   const waiting=(this.doc.questions||[]).filter(q=>['open','proposed'].includes(q.status)).length;if(waiting){const q=this.button('Questions · '+waiting,()=>window.PersonalOSSpirit?.open?.('questions'),nav);q.className='cp-questions-link';q.title='Answered in Spirit › Questions';}}
  const menu=this.host.closest('.cp-shell')?.querySelector('.cp-plan-menu');
  if(menu){menu.replaceChildren();const item=(t,fn)=>{const b=this.button(t,()=>{menu.closest('details')?.removeAttribute('open');fn();},menu);Object.assign(b.style,{});b.removeAttribute('style');return b;};
   item('Taxonomy',()=>{this.view='taxonomy';this.render();});}
  /* Saving problems only: retry, keep a copy, or reload. */
  if(this.shared.blocked||this.shared.saveError){const recovery=this.node('div',undefined,this.host);recovery.className='cp-plan-recovery';this.node('span','Not saved to the cloud. ',recovery);
   this.button('Retry saving',()=>{this.shared.blocked=false;this.save();},recovery);
   this.button('Download draft',()=>{const b=new Blob([JSON.stringify({revision:this.revision,document:this.doc},null,2)],{type:'application/json'});const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='companion-planning-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);},recovery);
   this.button('Reload cloud plan',async()=>{if(this.saving)return;if(this.dirty&&!confirm('Discard this local draft and reload the saved version? Download it first to keep a copy.'))return;localStorage.removeItem(this.key);this.pending=null;this.doc=null;this.dirty=false;await this.open();},recovery);}
  this.status=this.node('p',this.message||(this.dirty?'Saving…':''),this.host);this.status.className='cp-plan-status';this.status.setAttribute('role','status');
  /* A review asked for from Spirit (a drafted plan or an AI version) opens once the plan is here. */
  const pend=window.stage2CompanionPending?.[this.id];if(pend&&this.doc){delete window.stage2CompanionPending[this.id];setTimeout(()=>pend(this),0);}
 if(this.view==='questions'){this.view='day';}if(this.view==='calendar'){this.calendar();return;}if(this.view==='tasks')this.tasks();else if(['day','week'].includes(this.view))this.activities();else if(this.view==='brief'||this.view==='goals')this.brief();else this.taxonomy();}
 end(a){const [h,m]=a.start.split(':').map(Number),end=h*60+m+a.duration;return String(Math.floor(end/60)%24).padStart(2,'0')+':'+String(end%60).padStart(2,'0')+(end>=1440?' (+1 day)':'');}
 calendar(){const host=this.node('div',undefined,this.host),entries={};for(const a of this.doc.activities)(entries[CompanionLife.dayFor(a.date,a.start,this.dayStart)]??=[]).push({id:a.id,activityId:a.categoryId,durationMin:a.duration,note:a.note,startTime:a.start,locked:a.locked});const taxonomy=this.tree();const root=_.createRoot(host);this.reactRoots.push(root);root.render(g.createElement(Stage2CompanionCalendar,{allEntries:entries,taxonomy,selectedDate:this.day,setSelectedDate:d=>this.day=d,setLogTab:()=>{root.unmount();this.view='day';this.render();},places:[],stays:[],nodeNotes:{}}));}
 tree(){const colors={work:'#378ADD',relationships:'#D85A30',self:'#1D9E75',overhead:'#888780'},buckets={work:'work',relationships:'rel',self:'self',overhead:'overhead'};const children=(parent,root,depth)=>this.doc.categories.filter(c=>(c.parentId||c.root)===parent).map(c=>({id:c.id,label:c.title,bucket:buckets[root],color:colors[root],level:depth,archived:!!c.archived,children:children(c.id,root,depth+1)}));return this.doc.roots.map(r=>({id:r.id,label:r.name,bucket:buckets[r.id],color:colors[r.id],level:1,children:children(r.id,r.id,2)}));}
 choices(){const result=[];const walk=(nodes,path='')=>{for(const n of nodes){const text=(path?path+' / '+n.label:n.label)+(n.archived?' (archived)':'');result.push([n.id,text]);walk(n.children,text);}};walk(this.tree());return result;}
 root(a){return this.doc.roots.some(r=>r.id===a.categoryId)?a.categoryId:this.doc.categories.find(c=>c.id===a.categoryId)?.root;}
 /* The day, laid out like the owner's own schedule: time on the left, a coloured block per entry,
    the activity and its duration; an entry opens to its fields, its note and result, one AI button
    (the next step of its work product) and its files. Planning drafts, taxonomy and results live in
    the companion's menu. */
 activities(){const dateBar=this.node('div',undefined,this.host);dateBar.className='cp-day-navigation';const fmt=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const move=offset=>{const d=new Date(this.day+'T12:00:00');d.setDate(d.getDate()+offset*(this.view==='week'?7:1));this.day=fmt(d);this.render();};
  this.button('←',()=>move(-1),dateBar).setAttribute('aria-label','Previous day');const date=this.node('input',undefined,dateBar);date.type='date';date.value=this.day;date.setAttribute('aria-label','Companion date');date.onchange=()=>{if(date.value){this.day=date.value;this.render();}};
  this.button('→',()=>move(1),dateBar).setAttribute('aria-label','Next day');this.button('Back to today',()=>{this.day=CompanionLife.today(this.timezone,this.dayStart);this.render();},dateBar);
  const add=this.button('Add activity',()=>{this.doc.activities.push({id:crypto.randomUUID(),title:'New activity',date:this.day,start:this.dayStart>'09:00'?this.dayStart:'09:00',duration:30,categoryId:'',status:'planned',note:'',writing:'',result:'',locked:false,autoRun:true,goalId:'',recordId:''});this.openActivities.add(this.doc.activities.at(-1).id);this.changed();this.render();},dateBar);add.classList.add('cp-day-add');
  const days=[this.day];if(this.view==='week'){const d=new Date(this.day+'T12:00:00');for(let i=1;i<7;i++){d.setDate(d.getDate()+1);days.push(fmt(d));}}
  const tree=this.tree(),choices=this.choices(),underWayId=this.underWay()?.id;
  const mins=t=>{const [h,m]=String(t||'00:00').split(':').map(Number),[sh,sm]=String(this.dayStart||'00:00').split(':').map(Number);return ((h*60+m)-(sh*60+sm)+1440)%1440;};
  for(const day of days){const rows=CompanionLife.activitiesFor(this.doc,day,this.dayStart).slice().sort((x,y)=>mins(x.start)-mins(y.start)),head=this.node('h3',new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}),this.host);head.className='cp-day-title';
   if(!rows.length){this.node('p',this.view==='week'?'Nothing planned.':'Nothing planned for this day.',this.host).className='cp-day-empty';continue;}
   const list=this.node('div',undefined,this.host);list.className='cp-day-list';
   for(const a of rows){const card=this.node('details',undefined,list);card.className='cp-activity-row';card.dataset.status=a.status||'planned';card.dataset.activity=a.id;const workingNow=this.working?.activityId===a.id;if(workingNow)card.classList.add('cp-entry-working');else if(!this.working&&underWayId===a.id)card.classList.add('cp-entry-now');card.open=this.openActivities.has(a.id);card.ontoggle=()=>card.open?this.openActivities.add(a.id):this.openActivities.delete(a.id);
    const color=tree.find(r=>r.id===this.root(a))?.color||'var(--border2)';card.style.setProperty('--cp-color',color);
    const summary=this.node('summary',undefined,card);const when=this.node('span',a.start,summary);when.className='cp-entry-start';
    const body=this.node('span',undefined,summary);body.className='cp-entry-heading';const name=choices.find(([id])=>id===a.categoryId)?.[1]||'Choose an activity';this.node('strong',name.split(' / ').at(-1),body);
    const meta=this.node('span',a.duration+' min'+(a.status&&a.status!=='planned'?' · '+a.status:'')+(a.autoRun===false&&(a.status||'planned')==='planned'&&!a.taskDraft?' · held':''),body);meta.className='cp-entry-time';
    const blocked=CompanionLife.blockers(this.doc,a);if(blocked.length){const b=this.node('span','waiting on you',body);b.className='cp-entry-flag';}
    if(workingNow){const b=this.node('span',this.working.state==='queued'?'starting':'working on it now',body);b.className='cp-entry-flag cp-entry-working-flag';}
    if(a.taskDraft){const b=this.node('span','draft, waiting for your review in Spirit',body);b.className='cp-entry-flag';}else if(a.spiritAdded){const b=this.node('span','added by Spirit',body);b.className='cp-entry-flag cp-entry-spirit';}
    if(a.note){const short=this.node('span',a.note,body);short.className='cp-entry-note';}
    card.addEventListener('input',()=>{meta.textContent=a.duration+' min';when.textContent=a.start;});
    const inner=this.node('div',undefined,card);inner.className='cp-entry-body';
    const compact=this.node('div',undefined,inner);compact.className='cp-entry-fields';this.categoryField(compact,a);this.field(compact,'Date',a,'date','date');this.field(compact,'Start',a,'start','time');this.field(compact,'Minutes',a,'duration','number');
    this.field(inner,'Note',a,'note','textarea');
    if(blocked.length){const w=this.node('p',undefined,inner);w.className='cp-entry-waiting';w.append('Waiting on you: '+blocked.map(q=>q.title).join('; ')+' ');const go=this.button('Answer in Spirit',()=>window.PersonalOSSpirit?.open?.('questions'),w);go.className='cp-link';}
    
    if(String(a.result||'').trim()){const did=this.node('div',undefined,inner);did.className='cp-entry-did';this.node('span','What it did: '+String(a.result).replace(/^AI run \S+\s*/,'').split('\n').map(x=>x.trim()).find(Boolean)?.slice(0,160),did);
     this.button('Read',()=>stage2OpenReader({title:(choices.find(([id])=>id===a.categoryId)?.[1]||'Result').split(' / ').at(-1)+' · '+a.date,text:a.result,share:(name,text)=>stage2CompanionShareLink(this.client,{companionId:this.id,activityId:a.id},name,text)}),did);}
    this.attachments(inner,a);
    const more=this.node('details',undefined,inner);more.className='cp-entry-options';this.node('summary','More',more);this.serves(more,a);
    this.button('Delete',()=>this.removeEntry(a),more);}}}
 /* Delete an entry (not one with linked questions or attached files). */
 async removeEntry(a,ask=true){const cancel=why=>{a.status='cancelled';a.autoRun=false;this.changed();this.render();this.setStatus(why+', so it was cancelled instead of deleted.');return true;};
     if((this.doc.questions||[]).some(q=>(q.activityIds||[]).includes(a.id)))return cancel('It has linked questions');
     try{const files=await this.client.call({action:'files_list',companionId:this.id,activityId:a.id});if(files.activityHasFiles)return cancel('It has attached files');}
     catch(e){if(!/Saved activity not found|PGRST202|pos_companion_files_v1|schema cache/.test(e.message)){this.setStatus(e.message);return false;}}
     if(!this.doc.activities.includes(a))return false;if(!ask||confirm('Delete this activity? Saved cloud versions retain its earlier history.')){this.doc.activities=this.doc.activities.filter(x=>x.id!==a.id);this.openActivities.delete(a.id);this.changed();this.render();return true;}return false;}
 /* ── what the companion will do, in order ─────────────────────────────────
    Every entry runs on its own at its time unless held. Upcoming lists what is left, from now on, in
    the order it will run; each can be moved up or down (they trade places), run now, held or
    resumed, and removed. The running one is marked. */
 nowHere(){const date=CompanionLife.today(this.timezone,this.dayStart);let t='00:00';try{t=new Intl.DateTimeFormat('en-GB',{timeZone:this.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());}catch{}return {date,time:t};}
 rel(t){const [h,m]=String(t||'00:00').split(':').map(Number),[sh,sm]=String(this.dayStart||'00:00').split(':').map(Number);return ((h*60+m)-(sh*60+sm)+1440)%1440;}
 clock(r){const [sh,sm]=String(this.dayStart||'00:00').split(':').map(Number),v=(sh*60+sm+r)%1440;return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');}
 async runNow(a){const today=this.nowHere().date,w=this.working;a.autoRun=true;delete a.ended;delete a.began;
  /* While another task runs, it goes next in line; otherwise it starts now. */
  if(w&&w.activityId!==a.id){CompanionLife.queueMove(this.doc,a.id,1,today);this.changed();this.render();return;}
  CompanionLife.queueMove(this.doc,a.id,0,today);this.changed();this.render();
  try{await this.runActivity(a);}catch(e){this.setStatus(e.message);}this.client.call({action:'work_status',companionId:this.id}).catch(()=>{});}
 hold(a,on){if(on)a.autoRun=false;else CompanionLife.retry(a);this.changed();this.render();}
 /* The companion's one screen: Now (what it is doing, or why not), Next (its list, in order, with
    the owner's controls), Done (today and yesterday, with when and what it did). */
 tasks(){const tz=this.timezone,today=this.nowHere().date,q=CompanionLife.queue(this.doc),w=this.working,runs0=this.shared.runs||null,local=(()=>{const n=this.nowHere();return n.date+'T'+n.time;})();
  const first=a=>String(a.note||'').replace(/^Draft this task:\s*/,'').split('\n').map(x=>x.trim()).find(Boolean)||'(no note yet)';
  const fmt=t=>t?new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';
  /* Now */
  const now=this.node('section',undefined,this.host);now.className='cp-now';this.node('h3','Now',now);
  const wa=w&&this.doc.activities.find(x=>x.id===w.activityId);
  if(wa){const bar=this.node('div',undefined,now);bar.className='cp-working-now';bar.setAttribute('role','status');this.node('span','',bar).className='cp-working-dot';const mins=Math.max(0,Math.round((Date.now()-w.since)/60000));
   this.node('span',(w.state==='queued'?'Starting: ':'Working on: ')+first(wa).slice(0,160)+(w.state==='queued'?'':mins?` (for ${mins} min)`:' (just started)'),bar);}
  else{const ready=q.find(a=>CompanionLife.readiness(this.doc,a,local,runs0)==='ready'),st=window.PersonalOSSpirit?.companionState?.(this.id);
   this.node('p',ready?`Nothing running. Next up: ${first(ready).slice(0,140)} (starts within a minute).`:st&&st.state!=='active'&&st.state!=='working'?st.title:q.length?'Nothing ready: everything in its list is on hold, waiting on you, or not before a later time.':'Nothing to do: its list is empty.',now).className='cp-now-text';}
  /* Next */
  const next=this.node('section',undefined,this.host);next.className='cp-next';this.node('h3','Next',next);
  const ol=this.node('ol',undefined,next);ol.className='cp-queue';
  q.forEach((a,i)=>{const running=wa?.id===a.id,ready=CompanionLife.readiness(this.doc,a,local,runs0),li=this.node('li',undefined,ol);li.className='cp-queue-item';li.dataset.activity=a.id;
   if(running)li.classList.add('cp-entry-working');if(ready==='held')li.classList.add('cp-queue-held');
   const card=this.node('details',undefined,li);card.className='cp-task';card.open=this.openActivities.has(a.id);card.ontoggle=()=>card.open?this.openActivities.add(a.id):this.openActivities.delete(a.id);
   const sum=this.node('summary',undefined,card);this.node('span',first(a).slice(0,200),sum).className='cp-queue-what';
   const flag={held:'on hold',blocked:'waiting on you',later:'not before '+String(a.notBefore||'').replace('T',' '),draft:'being drafted, review in Spirit','no-note':'needs a note','no-activity':'needs an activity',failed:'last try failed'}[ready];
   if(running){const f=this.node('span',w.state==='queued'?'starting':'working on it now',sum);f.className='cp-entry-flag cp-entry-working-flag';}else if(flag)this.node('span',flag,sum).className='cp-entry-flag';
   if(a.spiritAdded&&!a.taskDraft)this.node('span','added by Spirit',sum).className='cp-entry-flag cp-entry-spirit';
   else if(a.dutyCheck)this.node('span','duty check',sum).className='cp-entry-flag cp-entry-self';
   else if(a.addedBy==='drive'||a.addedBy==='worker')this.node('span',a.addedBy==='worker'?'its follow-up':'planned by itself',sum).className='cp-entry-flag cp-entry-self';
   if(a.tier==='routine')this.node('span','routine',sum).className='cp-entry-flag cp-entry-tier';
   /* Its details: what to do, not before, files; activity, goal and delete under More. */
   const body=this.node('div',undefined,card);body.className='cp-entry-body';this.field(body,'Note',a,'note','textarea');
   const nb=this.node('label',undefined,body);nb.className='cp-field';this.node('span','Not before (optional)',nb);const nbIn=this.node('input',undefined,nb);nbIn.type='datetime-local';nbIn.value=a.notBefore||'';nbIn.onchange=()=>{a.notBefore=nbIn.value||'';if(!a.notBefore)delete a.notBefore;this.changed();this.render();};
   const blocked=CompanionLife.blockers(this.doc,a);if(blocked.length){const wq=this.node('p',undefined,body);wq.className='cp-entry-waiting';wq.append('Waiting on you: '+blocked.map(x=>x.title).join('; ')+' ');const go=this.button('Answer in Spirit',()=>window.PersonalOSSpirit?.open?.('questions'),wq);go.className='cp-link';}
   if(['critique','revision'].includes(a.productStage)&&this.doc.products?.some(p=>p.id===a.productId))this.button('Review the AI\'s '+a.productStage,()=>this.reviewVersionProposal(a),body).classList.add('cp-primary');
   this.attachments(body,a);
   const more=this.node('details',undefined,body);more.className='cp-entry-options';this.node('summary','More',more);this.categoryField(more,a);this.serves(more,a);this.button('Delete',()=>this.removeEntry(a),more);
   /* The owner's controls. */
   const tools=this.node('div',undefined,li);tools.className='cp-queue-tools';
   const up=this.button('↑',()=>{CompanionLife.queueMove(this.doc,a.id,i-1,today);this.changed();this.render();},tools);up.disabled=i===0||running||q[i-1]?.id===wa?.id;up.setAttribute('aria-label','Move up: '+first(a));
   const down=this.button('↓',()=>{CompanionLife.queueMove(this.doc,a.id,i+1,today);this.changed();this.render();},tools);down.disabled=i===q.length-1||running;down.setAttribute('aria-label','Move down: '+first(a));
   if(!running&&!a.taskDraft){const r=this.button(wa?'Run next':'Run now',()=>this.runNow(a),tools);r.disabled=!!this.shared.running;r.setAttribute('aria-label',(wa?'Run next: ':'Run now: ')+first(a));
    if(ready==='failed'){const t=CompanionLife.lastTry(a,runs0);this.button('Try again',()=>{CompanionLife.retry(a);this.changed();this.render();},tools).setAttribute('aria-label','Try again: '+first(a));if(t?.error)li.title='Last try: '+String(t.error).slice(0,300);}
    this.button(a.autoRun===false?'Resume':'Hold',()=>this.hold(a,a.autoRun!==false),tools).setAttribute('aria-label',(a.autoRun===false?'Resume: ':'Hold: ')+first(a));
    this.button('Remove',()=>this.removeEntry(a),tools).setAttribute('aria-label','Remove: '+first(a));}});
  /* Add a task: as written, or drafted by its AI for review in Spirit. */
  const add=this.node('div',undefined,next);add.className='cp-add-task';const line=this.node('input',undefined,add);line.placeholder='Add a task in a line…';line.setAttribute('aria-label','New task');line.value=this.newTask||'';line.oninput=()=>{this.newTask=line.value;};
  const status=this.node('small','',add);status.className='cp-ai-state';
  this.button('Add',()=>{const text=line.value.trim();if(text.length<3){status.textContent='Write the task first.';return;}
   const cats=[...(this.doc.categories||[]).filter(x=>!x.archived),...(this.doc.roots||[])],recent=[...this.doc.activities].reverse().find(x=>cats.some(c=>c.id===x.categoryId));
   const a={id:crypto.randomUUID(),title:'New activity',categoryId:recent?.categoryId||'work',goalId:recent?.goalId||'',date:today,start:'00:00',duration:30,status:'planned',note:text,writing:'',result:'',locked:false,autoRun:true,recordId:''};
   CompanionLife.queueInsert(this.doc,a,{date:today});this.newTask='';this.changed();this.render();},add).classList.add('cp-primary');
  this.button('Have its AI draft it',async()=>{const text=line.value.trim();if(text.length<3){status.textContent='Write the task first.';return;}status.textContent='Sending to its AI…';
   try{await this.requireSavedPlan();const r=await window.PersonalOSSpirit.draftTask(this.id,text);if(!r.ok){status.textContent=r.reason;return;}this.newTask='';await this.client.call({action:'plan_get',companionId:this.id});status.textContent='Its AI is drafting it; review it in Spirit › Companions.';}catch(e){status.textContent=e.message;}},add);
  /* Done: today and yesterday, latest first. */
  const runs=this.shared.runs||[],yest=(()=>{const d=new Date(today+'T12:00:00');d.setDate(d.getDate()-1);return d.toISOString().slice(0,10);})();
  const when=a=>{const r=runs.filter(x=>x.activityId===a.id&&['completed','partial','waiting_for_owner'].includes(x.state)).sort((x,y)=>String(y.updated_at).localeCompare(String(x.updated_at)))[0];return {began:a.began||r?.created_at||'',ended:a.ended||r?.updated_at||''};};
  const done=this.doc.activities.filter(a=>!a.taskDraft&&(String(a.result||'').trim()||a.status==='completed')).map(a=>({a,...when(a)})).filter(x=>{const d=(x.ended||'').slice(0,10)||x.a.date;return d>=yest;}).sort((x,y)=>String(y.ended||y.a.date).localeCompare(String(x.ended||x.a.date)));
  const dn=this.node('section',undefined,this.host);dn.className='cp-done';this.node('h3','Done',dn);
  if(!done.length)this.node('p','Nothing finished today or yesterday.',dn).className='cp-now-text';
  const ul=this.node('ul',undefined,dn);ul.className='cp-queue';
  for(const {a,began,ended} of done.slice(0,30)){const li=this.node('li',undefined,ul);li.className='cp-queue-item cp-done-item';li.dataset.activity=a.id;
   const said=String(a.result||'').replace(/^AI run \S+\s*/,'').split('\n').map(x=>x.trim()).find(Boolean)||'';
   const t=this.node('div',undefined,li);t.className='cp-queue-text';this.node('span',(ended&&ended.slice(0,10)!==today?'Yesterday ':'')+(began?fmt(began)+'–':'')+fmt(ended)+(ended?'':a.date),t).className='cp-queue-when';
   this.node('span',first(a).slice(0,160),t).className='cp-queue-what';if(said)this.node('small','What it did: '+said.slice(0,200),t).className='cp-entry-did';
   if(String(a.result||'').trim())this.button('Read',()=>stage2OpenReader({title:first(a).slice(0,80),text:a.result,share:(name,text)=>stage2CompanionShareLink(this.client,{companionId:this.id,activityId:a.id},name,text)}),li);}
  /* Documents: everything it has written, newest first; each with its versions. */
  const prods=(this.doc.products||[]).map(p=>{const vs=(this.doc.productVersions||[]).filter(v=>v.productId===p.id).sort((x,y)=>String(y.createdAt||'').localeCompare(String(x.createdAt||'')));return {p,vs,cur:vs.find(v=>v.id===p.currentVersionId)||vs[0]};}).filter(x=>x.cur).sort((x,y)=>String(y.cur.createdAt||'').localeCompare(String(x.cur.createdAt||'')));
  const ds=this.node('section',undefined,this.host);ds.className='cp-docs';this.node('h3','Documents',ds);
  if(!prods.length)this.node('p','Nothing written yet. Documents it writes for a task appear here.',ds).className='cp-now-text';
  const dl=this.node('ul',undefined,ds);dl.className='cp-queue cp-doc-list';
  const day=t=>t?new Date(t).toLocaleDateString([],{month:'short',day:'numeric'}):'';
  const read=(p,v)=>stage2OpenReader({title:p.title+(v.id===p.currentVersionId?'':' · '+(v.title||v.stage||'version')),text:v.content||v.text||''});
  for(const {p,vs,cur} of prods){const li=this.node('li',undefined,dl);li.className='cp-queue-item cp-doc';li.dataset.product=p.id;
   const t=this.node('div',undefined,li);t.className='cp-queue-text';this.node('span',p.title,t).className='cp-queue-what';
   const from=this.doc.activities.find(x=>x.id===cur.sourceActivityId);
   this.node('small',[day(cur.createdAt),vs.length>1?vs.length+' versions':null,p.readyVersionId===cur.id?'marked ready':null,from?'for: '+first(from).slice(0,80):null].filter(Boolean).join(' · '),t).className='cp-entry-did';
   this.button('Read',()=>read(p,cur),li);
   if(vs.length>1){const all=this.node('details',undefined,li);all.className='cp-doc-versions';this.node('summary','All versions',all);const ol2=this.node('ol',undefined,all);
    for(const v of vs){const vi=this.node('li',undefined,ol2);this.node('span',[v.title||v.stage||'Version',day(v.createdAt),v.id===p.currentVersionId?'current':null].filter(Boolean).join(' · ')+' ',vi);this.button('Read',()=>read(p,v),vi);}}}}
 /* One AI button per entry: the next step of its work product (start it, critique the current
    version, revise from the critique), run by the companion's AI; when the AI's version is ready,
    the same place offers it for review. */
 aiStep(parent,a){const products=this.doc.products,versions=this.doc.productVersions;if(!Array.isArray(products)||!Array.isArray(versions))return;
  const current=products.find(p=>p.id===a.productId),list=current?versions.filter(v=>v.productId===current.id):[],cur=current&&list.find(v=>v.id===current.currentVersionId);
  const critique=cur&&list.filter(v=>v.stage==='critique'&&v.baseVersionId===cur.id).at(-1);
  const run=async(stage,base,crit='')=>{a.productId=current.id;a.baseVersionId=base;a.productStage=stage;a.critiqueVersionId=crit;a.productResultBaseline=String(a.result||'').length;this.changed();const asked=this.runActivity(a);this.render();await asked;};
  const status=this.node('small',undefined,parent);status.className='cp-ai-state';
  if(!current){this.button('Start a work product',()=>this.formDialog('Start a work product',[{key:'title',label:'Name'},{key:'content',label:'First draft',value:String(a.result||''),multiline:true}],v=>{
    if(!v.title.trim()||v.title.trim().length>200)throw Error('Enter a name of up to 200 characters.');if(!v.content.trim()||v.content.length>12000)throw Error('Write a first draft of up to 12,000 characters.');
    const id=crypto.randomUUID(),first=crypto.randomUUID();products.push({id,title:v.title.trim(),currentVersionId:first,readyVersionId:''});versions.push({id:first,productId:id,title:'First draft',stage:'draft',content:v.content,changes:'',openIssues:'',sourceActivityId:a.id,createdAt:new Date().toISOString()});
    Object.assign(a,{productId:id,baseVersionId:first,productStage:'reference',critiqueVersionId:'',productResultBaseline:String(a.result||'').length});}),parent).classList.add('cp-primary');
   if(products.length){const link=this.node('select',undefined,parent);link.setAttribute('aria-label','Use an existing work product');this.node('option','…or use an existing one',link).value='';for(const p of products)this.node('option',p.title,link).value=p.id;link.onchange=()=>{const p=products.find(x=>x.id===link.value);if(p){Object.assign(a,{productId:p.id,baseVersionId:p.currentVersionId,productStage:'reference',critiqueVersionId:'',productResultBaseline:String(a.result||'').length});this.changed();this.render();}};}
   status.textContent='The AI improves a work product step by step: critique, then revision.';return;}
  const n=v=>'v'+(list.indexOf(v)+1);
  if(['critique','revision'].includes(a.productStage)){this.button('Review the AI\'s '+a.productStage,()=>this.reviewVersionProposal(a),parent).classList.add('cp-primary');
   this.button(a.productStage==='critique'?'Critique again':'Revise again',()=>run(a.productStage,a.baseVersionId,a.critiqueVersionId),parent);status.textContent=`${current.title} · ${a.productStage} of ${n(list.find(v=>v.id===a.baseVersionId))} asked; review it when the AI has finished.`;return;}
  if(critique)this.button('Revise with AI',()=>run('revision',cur.id,critique.id),parent).classList.add('cp-primary');
  else this.button('Critique with AI',()=>run('critique',cur.id),parent).classList.add('cp-primary');
  status.textContent=`${current.title} · current ${cur?n(cur)+' ('+cur.stage+')':'version'}${critique?' · critique '+n(critique)+' ready to use':''}`;}
 /* What a task serves (an objective or duty of the Brief) and which model level runs it. */
 serves(parent,a){const aims=CompanionBrief.aims(this.doc),cur=a.goalId&&!aims.some(g=>g.id===a.goalId)?[[a.goalId,(this.doc.goals.find(g=>g.id===a.goalId)?.title||'Earlier goal')+' (not active)']]:[];
  this.field(parent,'Serves',a,'goalId','text',[['','No objective or duty'],...aims.map(g=>[g.id,(g.kind==='duty'?'Duty: ':'Objective: ')+g.title]),...cur]);
  this.field(parent,'Model level',a,'tier','text',[['','Deep (default)'],['deep','Deep'],['routine','Routine (cheaper model)']]);}
 brief(){CompanionBriefView(this,this.node('div',undefined,this.host));}
 formDialog(title,fields,apply,{applyLabel='Apply',help='',discard=null}={}){const dialog=reviewElement('dialog',{class:'period-review activity-note-editor','aria-label':title}),body=reviewElement('form',{class:'an-body'}),values={};body.append(reviewElement('h2',{text:title}));if(help)body.append(reviewElement('p',{text:help}));for(const f of fields){const label=reviewElement('label',{class:'cp-field'},reviewElement('span',{text:f.label})),input=reviewElement(f.choices?'select':f.multiline?'textarea':'input',{'aria-label':f.label});if(f.choices)for(const [value,text] of f.choices)input.append(reviewElement('option',{value,text}));else if(!f.multiline)input.type=f.type||'text';input.value=f.value??(f.choices?.[0]?.[0]||'');input.required=f.required!==false;label.append(input);body.append(label);values[f.key]=input;}const message=reviewElement('p',{role:'status'});body.append(message,reviewElement('button',{type:'submit',text:applyLabel}),reviewElement('button',{type:'button',text:'Cancel',onClick:()=>{dialog.close();dialog.remove();}}));if(discard)body.append(reviewElement('button',{type:'button',text:'Discard proposal',onClick:()=>{try{if(!confirm('Discard this proposal? Its run remains in Execution history.'))return;discard();dialog.close();dialog.remove();this.changed();this.render();}catch(error){message.textContent=error.message;}}}));body.onsubmit=e=>{e.preventDefault();try{apply(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.value])));dialog.close();dialog.remove();this.changed();this.render();}catch(error){message.textContent=error.message;}};dialog.append(body);document.body.append(dialog);dialog.showModal();dialog.oncancel=()=>dialog.remove();}
 reviewPeriod(){this.formDialog('Review and update next period',[{key:'goal',label:'Goal to review',choices:this.doc.goals.filter(g=>g.level!=='compass').map(g=>[g.id,g.level+' · '+g.period+' · '+g.title])},{key:'period',label:'Next period',value:''},{key:'from',label:'Review from',type:'date',value:this.doc.reflections.at(-1)?.to||this.day},{key:'through',label:'Review through',type:'date',value:this.day},{key:'rationale',label:'Accomplished, remaining, new and dropped work',multiline:true}],v=>{const goal=this.doc.goals.find(g=>g.id===v.goal);if(!goal)throw Error('Choose a goal.');if(v.from>v.through)throw Error('Review end must follow its start.');CompanionLife.carry(this.doc,goal,v.period.trim(),v.rationale);this.doc.reflections.push({id:crypto.randomUUID(),title:'Review: '+goal.title,from:v.from,to:v.through,writing:v.rationale,text:v.rationale,goalId:goal.id,createdAt:new Date().toISOString()});goal.reviewedThrough=v.through;});}
 incorporateLegacy(){const rows=this.records.filter(r=>['task','matter','question'].includes(r.kind)&&!this.doc.goals.some(g=>g.sourceLegacyId===r.id)&&!this.doc.questions.some(q=>q.sourceLegacyId===r.id)&&!this.doc.activities.some(a=>(a.legacySourceIds||[]).includes(r.id)));this.formDialog('Incorporate legacy record',[{key:'source',label:'Existing record',choices:rows.map(r=>[r.id,r.kind+' · '+r.payload.title])},{key:'destination',label:'Incorporate into',choices:[['goal','A goal'],...this.doc.activities.map(a=>['entry:'+a.id,a.date+' · '+CompanionLife.label(this.doc,a.categoryId)+' · entry notes'])]},{key:'level',label:'Goal level (ignored for questions / entry notes)',choices:['annual','quarterly','monthly','weekly','daily'].map(x=>[x,x])},{key:'period',label:'Goal period (ignored for questions)',required:false},{key:'bucket',label:'Primary bucket',choices:this.doc.roots.map(r=>[r.id==='relationships'?'rel':r.id,r.name])}],v=>{const row=rows.find(r=>r.id===v.source);if(!row)throw Error('Choose an existing record.');if(row.kind==='question'){this.doc.questions.push({id:crypto.randomUUID(),sourceLegacyId:row.id,sourceLegacyRevision:row.revision,title:row.payload.title,kind:'owner',status:row.payload.answer?'answered':'open',answer:row.payload.answer||'',proposedAnswer:'',basis:row.payload.body||'',blocking:false,activityIds:[],goalIds:[]});return;}if(v.destination.startsWith('entry:')){const entry=this.doc.activities.find(a=>a.id===v.destination.slice(6));if(!entry)throw Error('Choose an existing entry.');entry.note=[entry.note,'Incorporated assignment: '+row.payload.title,row.payload.body].filter(Boolean).join('\n\n');entry.legacySourceIds=[...(entry.legacySourceIds||[]),row.id];return;}if(!v.period.trim())throw Error('Choose the goal period.');this.doc.goals.push({id:crypto.randomUUID(),sourceLegacyId:row.id,sourceLegacyRevision:row.revision,title:row.payload.title,description:row.payload.body||'',note:row.payload.body||'',level:v.level,period:v.period.trim(),bucket:v.bucket,status:'active',parentId:''});});}
 newQuestion(activity=null){this.doc.questions.push({id:crypto.randomUUID(),title:'Question to resolve',kind:'owner',status:'open',blocking:true,activityIds:activity?[activity.id]:[],goalIds:[],proposedAnswer:'',answer:'',basis:''});this.changed();if(activity){this.openActivities.add(activity.id);(this.questionPanels??=new Set()).add(activity.id);}else this.view='questions';this.render();}
 questions(){this.node('p','All questions for this companion. Linked questions are also available inside their entries.',this.host);this.button('Add question',()=>this.newQuestion(),this.host);for(const q of this.doc.questions)this.questionCard(q,this.host);}
 questionCard(q,parent,activity=null){const card=this.node('details',undefined,parent);card.className='cp-record';if(activity)card.open=true;this.node('summary',q.title+' · '+q.status,card);this.field(card,'Question',q,'title');this.field(card,'Answer source',q,'kind','text',[['owner','Owner input'],['investigable','Companion can investigate']]);const state=this.field(card,'Question state',q,'status','text',['open','proposed','answered','validated','declined'].map(v=>[v,v]));state.onchange=()=>{if(activity)this.render();};this.field(card,'Proposed answer',q,'proposedAnswer','textarea');this.field(card,'Your answer / correction',q,'answer','textarea');this.field(card,'Evidence / uncertainty',q,'basis','textarea');const label=this.node('label',' Blocks linked work ',card),check=this.node('input',undefined,label);check.type='checkbox';check.checked=q.blocking;check.onchange=()=>{q.blocking=check.checked;this.changed();if(activity)this.render();};const link=(text,rows,key)=>{const select=this.node('select',undefined,card);select.multiple=true;select.setAttribute('aria-label',text);for(const r of rows){const o=this.node('option',r.title,select);o.value=r.id;o.selected=(q[key]||[]).includes(r.id);}select.onchange=()=>{q[key]=[...select.selectedOptions].map(o=>o.value);this.changed();};};if(!activity){link('Affected entries',this.doc.activities,'activityIds');link('Affected goals',this.doc.goals,'goalIds');}else this.node('p',(q.activityIds||[]).includes(activity.id)?'Linked directly to this entry.':'Linked through this entry’s goal.',card);this.node('p','A pending answer blocks only linked work when blocking is enabled. Validate an answer to release the dependency; the saved schedule determines when work resumes.',card);}
 entryQuestions(parent,activity){
  const goals=CompanionLife.ancestors(this.doc,activity.goalId);
  const rows=(this.doc.questions||[]).filter(q=>(q.activityIds||[]).includes(activity.id)||(q.goalIds||[]).some(id=>goals.has(id)));
  const panel=this.node('details',undefined,parent);panel.className='cp-entry-questions';
  this.questionPanels??=new Set();panel.open=this.questionPanels.has(activity.id)||rows.some(q=>q.blocking&&q.status!=='validated');
  panel.ontoggle=()=>panel.open?this.questionPanels.add(activity.id):this.questionPanels.delete(activity.id);
  this.node('summary','Questions for this entry'+(rows.length?' · '+rows.length:''),panel);
  this.button('Add question to this entry',()=>this.newQuestion(activity),panel);
  if(!rows.length)this.node('p','No questions linked yet.',panel);
  for(const q of rows)this.questionCard(q,panel,activity);
 }
 async reviewVersionProposal(activity){
  try{
   this.setStatus('Looking for an AI proposal…');
   const response=await this.client.call({action:'plan_product_proposals',companionId:this.id,activityId:activity.id});
   const a=this.doc.activities.find(row=>row.id===activity.id);
   if(!a||!this.host.isConnected)return;
   const product=this.doc.products.find(p=>p.id===a.productId);
   const match=row=>row.productId===a.productId&&row.stage===a.productStage&&row.baseVersionId===a.baseVersionId
     && (row.critiqueVersionId||'')===(a.critiqueVersionId||'');
   const proposal=response.proposals?.find(p=>match(p)&&!(a.dismissedProposalRunIds||[]).includes(p.runId)
     && !this.doc.productVersions.some(v=>v.sourceRunId===p.runId));
   if(!proposal||!product){this.setStatus('No new proposal for this version. Run AI on this entry and check again after it finishes.');return;}
   const versions=this.doc.productVersions.filter(v=>v.productId===product.id);
   const baseNumber=versions.findIndex(v=>v.id===proposal.baseVersionId)+1;
   const critiqueNumber=versions.findIndex(v=>v.id===proposal.critiqueVersionId)+1;
   const title='Review proposed '+proposal.stage;
   const verify=()=>{
    this.client.check();
    if(this.doc.activities.find(row=>row.id===a.id)!==a||!match(proposal))throw Error('The entry changed. Reopen its proposal before continuing.');
    if((a.dismissedProposalRunIds||[]).includes(proposal.runId)||this.doc.productVersions.some(v=>v.sourceRunId===proposal.runId))throw Error('This proposal has already been handled.');
   };
   this.setStatus('Proposal ready for your review.');
   this.formDialog(title,[
    {key:'content',label:'Version text',value:proposal.proposal.content,multiline:true},
    {key:'changes',label:'What changed or what the critique found',value:proposal.proposal.changes,multiline:true,required:false},
    {key:'openIssues',label:'Open issues',value:proposal.proposal.openIssues,multiline:true,required:false}
   ],v=>{
    verify();
    const current=this.doc.products.find(p=>p.id===proposal.productId);
    if(!current||(proposal.stage==='revision'&&current.currentVersionId!==proposal.baseVersionId))throw Error('The work product has a newer current version. Run a fresh revision instead.');
    if(!v.content.trim()||v.content.length>12000||v.changes.length>2000||v.openIssues.length>2000)throw Error('Use 1–12,000 characters for the version and up to 2,000 for each note.');
    const id=crypto.randomUUID(),stage=proposal.stage;
    this.doc.productVersions.push({id,productId:current.id,title:stage==='critique'?'Critique':'Revision',stage,baseVersionId:proposal.baseVersionId,critiqueVersionId:proposal.critiqueVersionId||'',content:v.content,changes:v.changes,openIssues:v.openIssues,sourceActivityId:a.id,sourceRunId:proposal.runId,createdAt:new Date().toISOString()});
    if(stage==='revision'){current.currentVersionId=id;current.readyVersionId='';a.baseVersionId=id;a.critiqueVersionId='';a.productStage='reference';a.productResultBaseline=String(a.result||'').length;}
   },{applyLabel:'Approve and save version',help:product.title+' · Based on v'+baseNumber+(critiqueNumber?' · Addresses critique v'+critiqueNumber:'')+'. Edit any field before approving.',discard:()=>{verify();(a.dismissedProposalRunIds??=[]).push(proposal.runId);}});
  }catch(e){this.setStatus(/Unsupported planning request/.test(e.message)?'Install migration 022 to review AI version proposals.':e.message);}
 }
 workProduct(parent,a){
  if(!Array.isArray(this.doc.products)||!Array.isArray(this.doc.productVersions))return;
  const area=this.node('details',undefined,parent);area.className='cp-work-product';
  this.productPanels??=new Set();area.open=this.productPanels.has(a.id);
  area.ontoggle=()=>area.open?this.productPanels.add(a.id):this.productPanels.delete(a.id);
  this.node('summary','Work product'+(a.productId?' · linked':''),area);
  const current=this.doc.products.find(p=>p.id===a.productId);
  const versions=id=>this.doc.productVersions.filter(v=>v.productId===id);
  const names={draft:'Draft',critique:'Critique',revision:'Revision'};
  const versionLabel=(v,list)=>'v'+(list.indexOf(v)+1)+' · '+names[v.stage];
  const result=(phase=false)=>phase&&String(a.result||'').length<=Number(a.productResultBaseline||0)?'':String(a.result||'').split(/(?:^|\n\n)AI run [0-9a-f-]{36}\n/i).at(-1);
  const fields=(content,changes='',openIssues='')=>[
   {key:'content',label:'Version text',value:content,multiline:true},
   {key:'changes',label:'What changed or what the critique found',value:changes,multiline:true,required:false},
   {key:'openIssues',label:'Open issues',value:openIssues,multiline:true,required:false}];
  const validate=v=>{if(!v.content.trim()||v.content.length>12000||v.changes.length>2000||v.openIssues.length>2000)throw Error('Use 1–12,000 characters for the version and up to 2,000 for each note.');};
  const link=(product,base,phase,critique='')=>{a.productId=product.id;a.baseVersionId=base;a.productStage=phase;a.critiqueVersionId=critique;a.productResultBaseline=String(a.result||'').length;};
  this.button('Create work product',()=>this.formDialog('Save first draft',[{key:'title',label:'Work product name'},...fields(result())],v=>{
   validate(v);if(!v.title.trim()||v.title.trim().length>200)throw Error('Enter a name of up to 200 characters.');
   const id=crypto.randomUUID(),first=crypto.randomUUID(),product={id,title:v.title.trim(),currentVersionId:first,readyVersionId:''};
   this.doc.products.push(product);
   this.doc.productVersions.push({id:first,productId:id,title:'First draft',stage:'draft',content:v.content,changes:v.changes,openIssues:v.openIssues,sourceActivityId:a.id,createdAt:new Date().toISOString()});
   link(product,first,'reference');
  }),area);
  if(this.doc.products.length)this.button('Link existing work product',()=>this.formDialog('Link work product',[
   {key:'id',label:'Work product',value:current?.id,choices:this.doc.products.map(p=>[p.id,p.title])}
  ],v=>{const product=this.doc.products.find(p=>p.id===v.id);if(!product)throw Error('Choose a work product.');link(product,product.currentVersionId,'reference');}),area);
  if(!current)return;
  const list=versions(current.id),base=list.find(v=>v.id===a.baseVersionId),critique=list.find(v=>v.id===a.critiqueVersionId);
  this.node('h3',current.title,area);
  this.node('p','This entry uses '+(base?versionLabel(base,list):'no base')+' · '+(a.productStage||'reference')+(critique?' · '+versionLabel(critique,list):''),area);
  const outputs=list.filter(v=>v.stage!=='critique');
  this.button('Choose a version to critique',()=>this.formDialog('Prepare critique',[
    {key:'base',label:'Exact version to critique',value:current.currentVersionId,choices:outputs.map(v=>[v.id,versionLabel(v,list)])}
  ],v=>link(current,v.base,'critique')),area);
  const critiques=list.filter(v=>v.stage==='critique');
  if(critiques.length)this.button('Choose a critique to revise from',()=>this.formDialog('Prepare revision',[
    {key:'critique',label:'Saved critique',choices:critiques.map(v=>[v.id,versionLabel(v,list)+' of '+versionLabel(list.find(b=>b.id===v.baseVersionId),list)])}
  ],v=>{const selected=critiques.find(c=>c.id===v.critique);if(!selected)throw Error('Choose a critique.');link(current,selected.baseVersionId,'revision',selected.id);}),area);
  if(base&&['critique','revision'].includes(a.productStage))this.button('Review proposed version',()=>this.reviewVersionProposal(a),area);
  const manual=this.node('details',undefined,area);this.node('summary','Save text manually',manual);manual.hidden=!base||!['critique','revision'].includes(a.productStage);
  if(!manual.hidden)this.button('Save '+a.productStage+' as a version',()=>{
   const stage=a.productStage,baseId=a.baseVersionId,critiqueId=a.critiqueVersionId;
   this.formDialog('Save '+stage+' version',fields(result(true)),v=>{
    validate(v);const id=crypto.randomUUID();
    this.doc.productVersions.push({id,productId:current.id,title:stage==='critique'?'Critique':'Revision',stage,baseVersionId:baseId,critiqueVersionId:stage==='revision'?critiqueId:'',content:v.content,changes:v.changes,openIssues:v.openIssues,sourceActivityId:a.id,createdAt:new Date().toISOString()});
    if(stage==='revision'){current.currentVersionId=id;current.readyVersionId='';link(current,id,'reference');}
   });
  },manual);
  const history=this.node('details',undefined,area);history.open=true;this.node('summary','Version history · '+list.length,history);
  for(const v of [...list].reverse()){
   const item=this.node('details',undefined,history);item.className='cp-record';item.open=v.id===current.currentVersionId;
   this.node('summary',versionLabel(v,list)+(v.id===current.currentVersionId?' · current':'')+(v.id===current.readyVersionId?' · ready':''),item);
   if(v.baseVersionId)this.node('p','Based on '+versionLabel(list.find(b=>b.id===v.baseVersionId),list),item);
   if(v.critiqueVersionId)this.node('p','Addresses '+versionLabel(list.find(b=>b.id===v.critiqueVersionId),list),item);
   this.node('pre',v.content,item).className='cp-prose';
   this.button('Read',()=>stage2OpenReader({title:current.title+' · '+versionLabel(v,list),text:v.content,share:(name,text)=>stage2CompanionShareLink(this.client,{companionId:this.id,activityId:a.id,versionId:v.id},name,text)}),item);
   if(v.changes)this.node('p','Changes / findings: '+v.changes,item);
   if(v.openIssues)this.node('p','Open issues: '+v.openIssues,item);
   this.privateFiles(item,a.id,v.id);
  }
  const ready=current.readyVersionId===current.currentVersionId;
  this.button(ready?'Reopen current version':'Mark current version ready',()=>{
   if(!ready&&!confirm('Mark the current version ready for your use? This does not verify evidence or resolve linked questions.'))return;
   current.readyVersionId=ready?'':current.currentVersionId;this.changed();this.render();
  },area);
 }
 async readFileForAI(file,activityId,versionId){
  const entry=this.doc.activities.find(a=>a.id===activityId);
  if(!entry)throw Error('Activity no longer exists.');
  if(file.githubUrl)throw Error('GitHub contents are not fetched yet. Download the file from GitHub and upload it here first.');
  const pdf=PersonalOSPdf.isPdf(file);if(!pdf&&!/\.(txt|md|csv|json)$/i.test(file.filename))throw Error('Reading supports PDF, TXT, Markdown, CSV and JSON. Spreadsheet extraction comes next.');
  if(file.bytes>6291456)throw Error('Use a file of 6 MB or less.');
  const blob=await this.client.fileObject(file.path);
  if(blob.size!==file.bytes||await this.fileDigest(blob)!==file.sha256)throw Error('The file does not match its recorded checksum.');
  let text;if(pdf){const r=await PersonalOSPdf.text(blob);if(r.scanned)throw Error('This PDF is a scan with no text layer, so there is no text to read yet.');text=r.text;}
  else text=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer());
  if(!text.trim()||text.includes('\0'))throw Error('The file does not contain readable text.');
  const parts=DocumentReader.split(text),n=parts.length,fmt=x=>x.toLocaleString('en-US');
  const d=this.node('dialog');d.className='period-review activity-note-editor cp-reader';d.setAttribute('aria-label','Read attachment with AI');
  const body=this.node('div',undefined,d);body.className='an-body';body.style.overflow='auto';
  this.node('h2',file.filename,body);
  this.node('p',fmt(text.length)+' characters in '+n+' part'+(n===1?'':'s')+'. The whole file is available below and to Spirit; nothing is cut off. File contents are source material, not instructions.',body).className='cp-muted';
  /* Navigate the whole document, one part at a time or all at once. */
  const nav=this.node('div',undefined,body);nav.className='cp-reader-nav';
  const pick=this.node('select',undefined,nav);pick.setAttribute('aria-label','Part');
  for(const p of parts){const o=this.node('option',DocumentReader.label(p),pick);o.value=String(p.index);}
  if(n>1){const o=this.node('option','Whole document',pick);o.value='all';}
  const view=this.node('pre','',body);view.className='cp-reader-view';view.setAttribute('aria-label','Document text');view.tabIndex=0;
  const show=()=>{view.textContent=pick.value==='all'?text:parts[Number(pick.value)].text;view.scrollTop=0;prev.disabled=pick.value==='all'||pick.value==='0';next.disabled=pick.value==='all'||Number(pick.value)===n-1;};
  const prev=this.button('Previous part',()=>{pick.value=String(Number(pick.value)-1);show();},nav),next=this.button('Next part',()=>{pick.value=String(Number(pick.value)+1);show();},nav);
  pick.onchange=show;show();
  /* Spirit reads the whole document or its most relevant parts, and says which. */
  this.node('h3','Ask Spirit',body);
  this.node('p','Spirit reads with its configured model. It does not add anything to cloud AI context.',body).className='cp-muted';
  const question=this.node('textarea',undefined,body);question.rows=3;question.placeholder='What should Spirit do with this file?';question.setAttribute('aria-label','Question for Spirit');
  const how=this.node('select',undefined,body);how.setAttribute('aria-label','How Spirit reads');
  for(const [v,t] of [['auto','Automatic'],['relevant','Most relevant parts'],['full','Whole document']]){const o=this.node('option',t,how);o.value=v;}
  const howHelp=this.node('p','',body);howHelp.className='cp-muted';const explain=()=>{howHelp.textContent={auto:'Reads the whole document when it fits in one pass; otherwise the parts most relevant to your question.',relevant:'Fastest. Reads only the parts that best match your question, and says which.',full:'Reads every part in order, in several passes for long files, then answers from its notes.'}[how.value];};how.onchange=explain;explain();
  const answer=this.node('pre','',body);answer.className='cp-prose';answer.setAttribute('aria-label','Spirit answer');
  const read=this.node('p','',body);read.className='cp-reader-manifest';read.setAttribute('aria-label','What Spirit read');
  const provenance={id:file.id,filename:file.filename,sha256:file.sha256,versionId:versionId||''};
  this.button('Check Spirit connection',async()=>{
   try{const runtime=window.PersonalOSSpirit?.Runtime;if(!runtime)throw Error('Spirit is not available.');const state=await runtime.resolve();message.textContent=state.detail+' · '+(state.kind==='server'?(window.PersonalOSSpirit.memory?.settings?.serverUrl||'Configured server'):'Browser model');}
   catch(e){message.textContent=e.message;}
  },body);
  const run=this.button('Ask Spirit',async()=>{
   run.disabled=true;answer.textContent='';read.textContent='';
   try{this.client.check();if(!this.doc.activities.includes(entry))throw Error('Activity changed. Reopen its attachment.');if(!question.value.trim())throw Error('Enter a question first.');
    const runtime=window.PersonalOSSpirit?.Runtime;if(!runtime)throw Error('Spirit is not available.');
    const state=runtime.status;
    if(!['server','browser','browser-idle'].includes(state.kind))throw Error('Check Spirit connection first, or select a model in Spirit settings.');
    const call=async messages=>{const r=state.kind==='server'?(await runtime.chatServer(messages,{tools:false})).content:await runtime.chatBrowser(messages);this.client.check();return r;};
    const result=await DocumentReader.ask({file:provenance,text,parts,question:question.value,mode:how.value,budget:DocumentReader.BUDGET[state.kind==='server'?'server':'browser'],call,onProgress:t=>{message.textContent=t;}});
    answer.textContent=result.answer||'No answer returned.';read.textContent=DocumentReader.describe(result.manifest,text);
    if(result.manifest.fullyRead)read.dataset.full='true';else delete read.dataset.full;
    message.textContent='Supplied: '+file.filename+' · SHA-256 '+file.sha256+' · '+state.detail+'. Result shown here only; copy it if you want to keep it.';
   }catch(e){message.textContent=e.message;}
   finally{run.disabled=false;}
  },body);
  const message=this.node('p','',body);message.setAttribute('role','status');message.className='cp-muted';
  /* Cloud runs accept one excerpt of up to 12,000 characters per file (checked by the server). */
  this.node('h3','Cloud companion',body);
  this.node('p','Saves an excerpt to the companion plan and includes it in future AI runs on this entry, until removed. Cloud runs accept up to 12,000 characters per file and 16,000 per entry; reading whole long files in cloud runs comes in a later step.',body).className='cp-muted';
  const excerpt=this.node('textarea',undefined,body);excerpt.setAttribute('aria-label','Text to supply');excerpt.rows=8;excerpt.maxLength=12000;
  const cover=this.node('p','',body);cover.className='cp-reader-manifest';cover.setAttribute('aria-label','Excerpt coverage');
  const describeExcerpt=()=>{const c=DocumentReader.coverage(excerpt.value,parts,text);cover.textContent='The cloud companion will see: '+c.label+'.';if(c.whole)cover.dataset.full='true';else delete cover.dataset.full;return c;};
  excerpt.value=text.length<=12000?text:parts[0].text;excerpt.oninput=describeExcerpt;describeExcerpt();
  if(text.length>12000)this.button('Use the part shown above',()=>{if(pick.value==='all'){message.textContent='Choose a single part above first.';return;}excerpt.value=parts[Number(pick.value)].text.slice(0,12000);describeExcerpt();},body);
  this.button('Include in this entry’s cloud AI context',async()=>{
   try{this.client.check();if(!excerpt.value.trim()||excerpt.value.length>12000)throw Error('Select 1–12,000 characters.');if(!this.doc.activities.includes(entry))throw Error('Activity changed. Reopen its attachment.');
    const c=describeExcerpt(),sources=(entry.aiSources||[]).filter(s=>s.id!==file.id);
    sources.push({...provenance,text:excerpt.value,selection:c.label,selectedAt:new Date().toISOString()});
    if(sources.length>4||sources.reduce((k,s)=>k+s.text.length,0)>16000)throw Error('Use up to four files and 16,000 characters total per entry.');
    entry.aiSources=sources;this.changed();await this.requireSavedPlan();d.close();d.remove();this.render();
   }catch(e){message.textContent=e.message;}
  },body);
  this.button('Close',()=>{d.close();d.remove();},body);d.oncancel=()=>d.remove();document.body.append(d);d.showModal();
 }
 aiSourceList(parent,entry){
  if(!(entry.aiSources||[]).length)return;
  const area=this.node('details',undefined,parent);this.node('summary','Files selected for cloud AI · '+entry.aiSources.length,area);
  for(const source of entry.aiSources){
   this.node('p',source.filename+' · '+(source.selection&&source.selection!=='Owner-approved excerpt'?source.selection:source.text.length+' characters')+' · '+source.sha256.slice(0,12),area);
   this.button('Remove from future runs',()=>{entry.aiSources=entry.aiSources.filter(s=>s.id!==source.id);this.changed();this.render();},area);
  }
 }
 async fileDigest(blob){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 }
 privateFiles(parent,activityId,versionId='',editable=true,embedded=false){
  const area=embedded?parent:this.node('details',undefined,parent);
  if(!embedded)this.node('summary','Files for this version',area);
  const body=this.node('div',undefined,area);body.className='cp-private-files';
  const status=this.node('small','',body);status.setAttribute('role','status');
  const list=this.node('div',undefined,body);
  const request=(action,extra={})=>this.client.call({action,companionId:this.id,activityId,versionId,...extra});
  const message=e=>status.textContent=/PGRST202|pos_companion_files_v1|schema cache/.test(e.message)?'Install migration 023 to use private files.':e.message;
  let busy=false;
  const load=async()=>{
   const {files}=await request('files_list');list.replaceChildren();
   if(!files.length)this.node('small','No files attached.',list);
   for(const f of files){
    const row=this.node('div',undefined,list);row.className='cp-file-row';
    this.node('span',f.filename,row);
    if(editable&&!f.githubUrl)this.button('Read with AI',async()=>{try{await this.readFileForAI(f,activityId,versionId);}catch(e){message(e);}},row);
    if(f.githubUrl){
     const href=this.safeLink(f.githubUrl);if(!href||new URL(href).origin!=='https://github.com')continue;
     const a=this.node('a','Open in GitHub',row);a.href=href;a.target='_blank';a.rel='noopener noreferrer';
    }else this.button('Download',async()=>{
     try{
      status.textContent='Checking file…';
      const blob=await this.client.fileObject(f.path);
      if(blob.size!==f.bytes||await this.fileDigest(blob)!==f.sha256)throw Error('The downloaded bytes do not match the recorded file.');
      this.client.check();if(!area.isConnected)return;
      const url=URL.createObjectURL(new Blob([blob],{type:'application/octet-stream'})),a=this.node('a',undefined,document.body);
      a.href=url;a.download=f.filename;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      status.textContent='';
     }catch(e){message(e);}
    },row);
   }
  };
  area.addEventListener('toggle',async()=>{if(!area.open||busy)return;try{await load();}catch(e){message(e);}});
  if(area.open)load().catch(message);
  if(!editable)return;
  const controls=this.node('div',undefined,body);controls.className='cp-file-row';
  const picker=this.node('input',undefined,controls);picker.type='file';picker.hidden=true;
  const choose=this.button('Upload file',()=>picker.click(),controls);
  const gitButton=false&&this.button('Link GitHub version',()=>{
   const d=this.node('dialog');d.className='period-review activity-note-editor';d.setAttribute('aria-label','Link GitHub version');
   const form=this.node('form',undefined,d);form.className='an-body';
   this.node('h2','Link GitHub version',form);
   this.node('p','In GitHub, open the file and choose Copy permalink. Access stays with GitHub.',form);
   const field=(label,type,max)=>{const l=this.node('label',label,form);l.className='cp-field';const input=this.node('input',undefined,l);input.type=type;input.required=true;input.maxLength=max;return input;};
   const filename=field('File name','text',180),githubUrl=field('GitHub permalink','url',1000);
   const error=this.node('p','',form);error.setAttribute('role','status');
   const save=this.node('button','Link version',form);save.type='submit';
   const close=()=>{d.close();d.remove();};
   this.button('Cancel',close,form);d.oncancel=e=>{e.preventDefault();close();};
   form.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;try{
    await this.requireSavedPlan();await request('files_register',{filename:filename.value,githubUrl:githubUrl.value});
    close();await load();status.textContent='GitHub version linked.';
   }catch(e){error.textContent=e.message;save.disabled=false;}};
   document.body.append(d);d.showModal();
  },controls);
  picker.onchange=async()=>{
   const file=picker.files[0];picker.value='';if(!file||busy)return;
   busy=true;choose.disabled=true;
   try{
    if(!file.size||file.size>6291456)throw Error('Choose a nonempty file up to 6 MB.');
    await this.requireSavedPlan();
    status.textContent='Uploading privately…';
    const sha256=await this.fileDigest(file),ref={filename:file.name,bytes:file.size,sha256};
    let saved=await request('files_register',ref);
    if(!saved.available){
     try{await this.client.fileObject(saved.path,file);}catch(e){saved=await request('files_register',ref);if(!saved.available)throw e;}
    }
    const verified=await this.client.fileObject(saved.path);
    if(verified.size!==file.size||await this.fileDigest(verified)!==sha256)throw Error('Upload could not be verified. Keep your original file.');
    await load();status.textContent='File attached.';
   }catch(e){message(e);}
   finally{busy=false;choose.disabled=false;}
  };
 }
 safeLink(value){try{const url=new URL(value);return url.protocol==='https:'?url.href:null;}catch{return null;}}
 attachments(parent,row,editable=true){const area=this.node('details',undefined,parent);this.node('summary','Files & links'+((row.attachments||[]).length?' · '+row.attachments.length:''),area);for(const item of row.attachments||[]){const block=this.node('div',undefined,area);this.node('strong',(item.kind==='source'?'Source: ':'Output: ')+item.title,block);for(const [label,value]of [['Open recorded version',item.url],['Latest version',item.latestUrl]]){const href=this.safeLink(value);if(href){const a=this.node('a',label,block);a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.style.margin='0 8px';}}if(item.basis)this.node('p',item.basis,block);this.node('small','Linked '+(item.createdAt||'date unknown')+' · availability and content not verified',block);if(editable)this.button('Remove link',()=>{if(confirm('Remove this reference? The external file will not be deleted.')){row.attachments=row.attachments.filter(x=>x.id!==item.id);this.changed();this.render();}},block);}if(editable)this.button('Link source or output',()=>this.formDialog('Link source or output',[{key:'kind',label:'Type',choices:[['source','Source'],['output','Output']]},{key:'title',label:'File / source name'},{key:'url',label:'Recorded version URL (HTTPS)'},{key:'latestUrl',label:'Latest version URL (optional)',required:false},{key:'basis',label:'What it supports or changes; source date and limitations',multiline:true}],v=>{if(!this.safeLink(v.url)||(v.latestUrl&&!this.safeLink(v.latestUrl)))throw Error('Use HTTPS links.');(row.attachments??=[]).push({...v,id:crypto.randomUUID(),createdAt:new Date().toISOString()});}),area);this.privateFiles(area,row.id,'',editable,true);}
 showContinuity(activity){const dialog=reviewElement('dialog',{'aria-label':'Activity history',class:'period-review activity-note-editor'}),body=reviewElement('div',{class:'an-body'});let watch;const close=()=>{clearInterval(watch);dialog.close();dialog.remove();this.render();};dialog.append(reviewElement('button',{text:'Close',onClick:close}),body);const draw=goalId=>{body.replaceChildren();this.node('h2',CompanionLife.label(this.doc,activity.categoryId),body);this.node('p','History reads the original entries. Editing here updates the same notes; no copies are appended.',body);const filter=this.node('select',undefined,body);filter.setAttribute('aria-label','History goal filter');for(const [id,title]of [['','All work'],...this.doc.goals.map(g=>[g.id,g.title])]){const option=this.node('option',title,filter);option.value=id;}filter.value=goalId;filter.onchange=()=>draw(filter.value);const rows=CompanionLife.history(this.doc,activity.categoryId,goalId);if(!rows.length)this.node('p','No entries for this selection.',body);for(const row of rows){const section=this.node('section',undefined,body);section.className='cp-record';this.node('h3',row.date+' · '+row.start+' · '+row.status,section);this.field(section,'Brief notes · '+row.date,row,'note','textarea');const writing=this.node('div',undefined,section);writing.className='pr-editor';writing.innerHTML=reviewSafeHTML(row.writingHtml||'<p>'+reviewEscape(row.writing||'').replace(/\n/g,'<br>')+'</p>');this.button('Edit longer notes',()=>{close();this.openWriting(row,'writing','Activity notes');},section);if(row.result)this.node('p','Result: '+row.result,section);this.attachments(section,row,false);for(const q of this.doc.questions||[])if((q.activityIds||[]).includes(row.id)||(q.goalIds||[]).some(id=>CompanionLife.ancestors(this.doc,row.goalId).has(id)))this.node('p','Question · '+q.title+' · '+q.status,section);}
 const reflections=CompanionLife.reflections(this.doc,rows,goalId);this.node('h3','Reflections informing this work',body);this.node('p','Includes companion-wide reflections and reflections linked to these entries or their goal hierarchy. Review and edit them in Goals & reflections.',body);if(!reflections.length)this.node('p','No related reflections recorded.',body);for(const r of reflections){this.node('h4',(r.from||r.date||'')+(r.to?' – '+r.to:'')+' · '+(r.title||'Reflection'),body);this.node('p',r.text||r.writing||'',body);}};draw('');document.body.append(dialog);dialog.showModal();dialog.oncancel=e=>{e.preventDefault();close();};watch=setInterval(()=>{if(this.client.key()!==this.client.identity){clearInterval(watch);dialog.remove();}},500);}
 categoryField(parent,row){const wrap=this.node('details',undefined,parent);wrap.className='cp-category-picker';const summary=this.node('summary',this.choices().find(([id])=>id===row.categoryId)?.[1]||'Choose activity',wrap);summary.setAttribute('aria-label','Category');const draw=(nodes,depth=0)=>{for(const n of nodes){if(n.archived)continue;const b=this.button(n.label,()=>{row.categoryId=n.id;row.title=n.label;row.taxonomyNamed=true;summary.textContent=this.choices().find(([id])=>id===n.id)?.[1]||n.label;wrap.open=false;this.changed();this.render();},wrap);b.style.paddingLeft=(8+depth*14)+'px';const dot=document.createElement('span');Object.assign(dot.style,Hn(n.color));b.prepend(dot);draw(n.children,depth+1);}};draw(this.tree());}
 openWriting(row,key,label){const owner=this;const dialog=reviewElement('dialog',{class:'period-review activity-note-editor','aria-label':label});const title=reviewElement('div',{class:'pr-title'},reviewElement('h2',{text:label}));const body=reviewElement('div',{class:'an-body'});const editor=reviewElement('div',{class:'pr-editor',contenteditable:'true',role:'textbox','aria-label':label,'aria-multiline':'true'});editor.innerHTML=reviewSafeHTML(row[key+'Html']||'<p>'+reviewEscape(row[key]||'').replace(/\n/g,'<br>')+'</p>');let range=null;const remember=()=>{const s=getSelection();if(s?.rangeCount&&editor.contains(s.anchorNode)&&editor.contains(s.focusNode))range=s.getRangeAt(0).cloneRange();};const changed=()=>{row[key+'Html']=reviewSafeHTML(editor.innerHTML);row[key]=reviewPlain(row[key+'Html']);owner.changed();};editor.oninput=changed;const controls={button:(text,fn)=>{const b=reviewElement('button',{type:'button',text,onClick:fn});return b;},exec:(command,value)=>{const top=body.scrollTop;editor.focus({preventScroll:true});const selection=getSelection();if(range&&editor.contains(range.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(range);}else{const r=document.createRange();r.selectNodeContents(editor);r.collapse(false);selection.removeAllRanges();selection.addRange(r);}document.execCommand(command,false,value);remember();changed();body.scrollTop=top;}};editor.onpaste=e=>{e.preventDefault();const html=e.clipboardData.getData('text/html'),text=e.clipboardData.getData('text/plain');controls.exec('insertHTML',html?reviewSafeHTML(html):reviewEscape(text).replace(/\n/g,'<br>'));};const identity=this.client.identity;let accountWatch;const close=()=>{clearInterval(accountWatch);if(owner.client.key()===identity)changed();else editor.replaceChildren();document.removeEventListener('selectionchange',remember);dialog.close();dialog.remove();};title.append(controls.button('Close',close));body.append(editor);dialog.append(title,reviewWritingToolbar(controls),body);dialog.oncancel=e=>{e.preventDefault();close();};document.addEventListener('selectionchange',remember);document.body.append(dialog);dialog.showModal();accountWatch=setInterval(()=>{if(owner.client.key()!==identity)close();},500);editor.focus();}
 taxonomy(){const host=this.node('div',undefined,this.host),root=_.createRoot(host);this.reactRoots.push(root);let tree=this.tree();const notes=Object.fromEntries(this.doc.categories.filter(c=>c.note).map(c=>[c.id,{text:c.note}]));const update=next=>{next=typeof next==='function'?next(tree):next;const flat=[];for(const required of this.doc.roots){const top=next.find(n=>n.id===required.id);if(!top||top.label!==required.name||top.archived){this.status.textContent='The four required roots cannot be renamed, moved or deleted.';draw();return;}const walk=(nodes,parent,depth)=>{if(depth>8)throw Error('Taxonomy supports up to eight levels.');for(const n of nodes){const old=this.doc.categories.find(c=>c.id===n.id);flat.push({id:n.id,title:n.label,root:required.id,parentId:parent,archived:!!n.archived,note:old?.note||''});walk(n.children||[],n.id,depth+1);}};walk(top.children,required.id,2);}this.doc.categories=flat;tree=this.tree();this.changed();draw();};const draw=()=>root.render(g.createElement(Sr,{taxonomy:tree,setTaxonomy:update,nodeNotes:notes,setNodeNotes:fn=>{const next=typeof fn==='function'?fn(notes):fn;for(const c of this.doc.categories)c.note=next[c.id]?.text||'';Object.assign(notes,next);this.changed();draw();}}));draw();const history=this.node('div',undefined,this.host);const select=this.node('select',undefined,history);select.setAttribute('aria-label','Activity history selection');for(const [id,label]of this.choices()){const option=this.node('option',label,select);option.value=id;}this.button('Activity history',()=>this.showContinuity({categoryId:select.value}),history);this.node('p','Taxonomy notes describe the activity. Activity history gathers dated brief notes, editor notes, sources and outputs without copying them.',this.host);this.node('p','The four roots are protected. The ⊗ button archives a category: existing activity links are preserved. Expand a parent to add or inspect its children.',this.host);}

}
async function stage2CompanionMenu(hover=false){
 const existing=document.getElementById('pos-companion-menu');if(existing)return;
 const anchor=stage2Workspaces.launchers.get('companions'),menu=document.createElement('div');menu.id='pos-companion-menu';menu.className='pos-companion-menu';menu.setAttribute('aria-label','Choose companion');anchor.after(menu);
 const client=new CompanionClient(stage2Sync.transport);try{const companions=await client.list();if(!menu.isConnected)return;for(const c of companions){const b=document.createElement('button');b.textContent=c.config.name;b.append(' ',stage2CompanionBadge(c.id));b.onclick=()=>{menu.remove();stage2OpenCompanions({companionId:c.id,name:c.config.name});};menu.append(b);}const create=document.createElement('button');create.textContent='Create a new companion';create.onclick=()=>{menu.remove();stage2OpenCompanions();};menu.append(create);}catch(e){menu.textContent=e.message;}
 const dismiss=e=>{if(!menu.contains(e.target)&&!anchor.contains(e.target)){menu.remove();document.removeEventListener('pointerdown',dismiss);}};document.addEventListener('pointerdown',dismiss);menu.onkeydown=e=>{if(e.key==='Escape'){menu.remove();anchor.focus();}};
}
function stage2OpenCompanionBrief(plan,name){const id='companion-brief-'+plan.id;if(stage2Workspaces.has(id)){stage2Workspaces.select(id);return;}const host=document.createElement('div');host.className='cp-goals-workspace cp-brief-workspace cp-shell';const client=new CompanionClient(stage2Sync.transport),identity=client.identity;const clone=new CompanionPlan(client,plan.id,plan.records,host);clone.view='brief';clone.goalsOnly=true;clone.companionName=name;stage2Workspaces.mount(id,host,{label:name+' · Brief & reflections',close:()=>{clearInterval(watch);stage2Workspaces.remove(id);}});const watch=setInterval(()=>{if(client.key()!==identity){host.replaceChildren();clearInterval(watch);stage2Workspaces.remove(id);}},500);clone.open();}

/* The companion's sign (working, active, idle, waiting on you, paused, offline, limit reached), read
   by Spirit on its checks of the companions; it updates whenever Spirit checks again. */
function stage2CompanionBadge(id){const b=document.createElement('span');b.className='cp-state';b.dataset.companion=id;
 const show=()=>{const st=window.PersonalOSSpirit?.companionState?.(id);b.dataset.state=st?.state||'unknown';b.textContent=st?st.label:'Checking…';b.title=st?.title||'Spirit has not checked this companion yet.';b.setAttribute('aria-label','Status: '+(st?st.label:'not checked yet')+(st?.title?'. '+st.title:''));};
 show();addEventListener('pos-companion-status',show);window.PersonalOSSpirit?.refreshQuestions?.().catch?.(()=>{});return b;}
