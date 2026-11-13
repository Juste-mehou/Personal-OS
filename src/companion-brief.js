/* The Brief (038): what a companion is for. Replaces the Goals tab; keeps Reflections.
   Objectives (achieve, with a "done when") and duties (keep true: watch, study, upkeep) are stored in
   the plan's goals collection with kind 'objective' or 'duty', so every existing link keeps working.
   The companion drafts its Brief once; the owner edits and approves it; later the companion may
   propose changes (new objectives or duties, a change, "objective reached"), which take effect only
   when the owner accepts them. Old goals are kept as legacy records and not shown. */
const CompanionBrief={
 brief(doc){return doc.brief||(doc.brief={status:'none',role:'',mayDoAlone:'',neverWithout:'',proposals:[]});},
 objectives(doc){return (doc.goals||[]).filter(g=>g.kind==='objective');},
 duties(doc){return (doc.goals||[]).filter(g=>g.kind==='duty');},
 /* Active objectives and duties, for linking tasks and questions. */
 aims(doc){return (doc.goals||[]).filter(g=>['objective','duty'].includes(g.kind)&&g.status==='active');},
 /* 041: buckets and balance (docs/COMPANION_BUCKETS.md). */
 BUCKETS:[['work','Work'],['self','Self'],['relationships','Relationships'],['overhead','Overhead']],
 RECORDS:[['playbook','Playbook','self'],['knowledge','Knowledge notes','self'],['errors','Error log','self'],['calibration','Calibration','self'],['exemplars','Exemplars','relationships'],['counterparts','Counterparts','relationships'],['people','People in this work','relationships'],['colleagues','Colleagues and tools','relationships'],['communities','Communities','relationships']],
 dutyBucket(d){return d.bucket||({watch:'relationships',upkeep:'overhead'})[d.dutyKind]||'self';},
 mix(doc){const m=this.brief(doc).mix||{};return {shares:{work:70,self:15,relationships:15,...(m.shares||{})},routine:{work:25,self:50,relationships:75,...(m.routine||{})},floor:m.floor!==false,records:m.records||this.RECORDS.map(r=>r[0])};},
 setMix(doc,m){this.brief(doc).mix=m;return doc;},
 openProposals(doc){return (this.brief(doc).proposals||[]).filter(p=>p.status==='open');},
 /* Applies the owner's edited draft. An objective that replaces an old goal keeps that goal's id. */
 approve(doc,form){const b=this.brief(doc),now=new Date().toISOString();
  const role=String(form.role||'').trim();if(!role)throw Error('Write its role first.');
  for(const o of (form.objectives||[]).filter(o=>o.include!==false)){const title=String(o.title||'').trim(),doneWhen=String(o.doneWhen||'').trim();if(!title)continue;if(!doneWhen)throw Error(`Say when "${title}" is done.`);
   const row={kind:'objective',bucket:['work','self','relationships'].includes(o.bucket)?o.bucket:'work',title:title.slice(0,200),doneWhen:doneWhen.slice(0,1000),priority:Math.max(1,Math.min(5,Math.round(+o.priority||3))),status:'active'};
   const old=o.fromGoalId&&(doc.goals||[]).find(g=>g.id===o.fromGoalId);
   if(old){for(const k of Object.keys(old))if(k!=='id')delete old[k];Object.assign(old,row);}else (doc.goals??=[]).push({id:crypto.randomUUID(),...row});}
  for(const d of (form.duties||[]).filter(d=>d.include!==false)){const title=String(d.title||'').trim();if(!title)continue;
   (doc.goals??=[]).push({id:crypto.randomUUID(),kind:'duty',dutyKind:['watch','study','upkeep'].includes(d.dutyKind)?d.dutyKind:'watch',bucket:this.dutyBucket(d),title:title.slice(0,200),instructions:String(d.instructions||'').trim().slice(0,3000),
    intervalDays:Math.max(0.04,Math.min(90,+d.intervalDays||1)),sources:[],status:'active'});}
  doc.brief={...b,status:'approved',role:role.slice(0,4000),mayDoAlone:String(form.mayDoAlone||'').trim().slice(0,3000),neverWithout:String(form.neverWithout||'').trim().slice(0,3000),approvedAt:now,proposals:b.proposals||[]};
  delete doc.brief.draft;delete doc.brief.waiting;return doc;},
 /* Asks the companion to draft again, with an optional note. */
 redraft(doc,note=''){const b=this.brief(doc);delete b.draft;b.status='none';b.round=(+b.round||0)+1;b.redraftNote=String(note||'').trim().slice(0,1500);return doc;},
 /* Writing it without a draft. */
 writeYourself(doc){const b=this.brief(doc);delete b.draft;Object.assign(b,{status:'approved',approvedAt:new Date().toISOString()});return doc;},
 accept(doc,id){const p=(this.brief(doc).proposals||[]).find(x=>x.id===id&&x.status==='open');if(!p)throw Error('This proposal is no longer open.');
  if(p.kind==='reached'){const g=(doc.goals||[]).find(x=>x.id===p.goalId);if(g)Object.assign(g,{status:'completed',reachedAt:new Date().toISOString(),reachedEvidence:String(p.body||'').slice(0,1000)});}
  else if(p.kind==='objective')(doc.goals??=[]).push({id:crypto.randomUUID(),kind:'objective',bucket:'work',title:p.title,doneWhen:String(p.body||p.title).slice(0,1000),priority:3,status:'active'});
  else if(p.kind==='duty')(doc.goals??=[]).push({id:crypto.randomUUID(),kind:'duty',dutyKind:['watch','study','upkeep'].includes(p.dutyKind)?p.dutyKind:'watch',bucket:this.dutyBucket(p),title:p.title,instructions:String(p.body||'').slice(0,3000),intervalDays:Math.max(0.04,Math.min(90,+p.intervalDays||7)),sources:[],status:'active'});
  Object.assign(p,{status:'accepted',decidedAt:new Date().toISOString()});return p;},
 decline(doc,id){const p=(this.brief(doc).proposals||[]).find(x=>x.id===id&&x.status==='open');if(!p)throw Error('This proposal is no longer open.');Object.assign(p,{status:'declined',decidedAt:new Date().toISOString()});return p;},
 describe(p){return {reached:'Objective reached?',objective:'New objective',duty:'New duty',change:'Change to its Brief'}[p.kind]||'Proposal';}
};

/* The Brief and Reflections screen, inside the companion's plan view (plan is a CompanionPlan). */
function CompanionBriefView(plan,host){
 const doc=plan.doc,b=CompanionBrief.brief(doc),name=plan.companionName||'This companion',node=(t,x,p)=>plan.node(t,x,p),btn=(t,f,p)=>plan.button(t,f,p);
 const saved=msg=>{plan.changed();plan.render();if(msg)plan.setStatus?.(msg);};
 const sec=node('section',undefined,host);sec.className='cp-brief';node('h3','Brief',sec);
 node('p','What this companion is for. It plans its own work from this: objectives close when their "done when" holds; duties are kept up for good. It never changes the Brief itself; it proposes, and you decide.',sec).className='cp-now-text';
 const area=(parent,label,value,set,rows=3)=>{const w=node('label',undefined,parent);w.className='cp-field';node('span',label,w);const t=node('textarea',undefined,w);t.rows=rows;t.value=value||'';t.setAttribute('aria-label',label);t.oninput=()=>set(t.value);return t;};
 const input=(parent,label,value,set,type='text')=>{const w=node('label',undefined,parent);w.className='cp-field';node('span',label,w);const t=node('input',undefined,w);t.type=type;t.value=value??'';t.setAttribute('aria-label',label);t.oninput=()=>set(type==='number'?+t.value:t.value);return t;};
 const pick=(parent,label,value,choices,set)=>{const w=node('label',undefined,parent);w.className='cp-field';node('span',label,w);const s=node('select',undefined,w);for(const [v,t] of choices){const o=node('option',t,s);o.value=v;}s.value=value;s.setAttribute('aria-label',label);s.onchange=()=>set(s.value);return s;};
 const kinds=[['watch','Watch (follow changes)'],['study','Study (build understanding)'],['upkeep','Upkeep (keep records coherent)']],buckets3=CompanionBrief.BUCKETS.slice(0,3);
 const when=t=>t?new Date(t).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'never';
 if(b.status!=='approved'&&b.draft){
  /* The companion's draft, editable, then approved. */
  const f=plan.briefForm??=structuredClone({role:b.draft.role,mayDoAlone:b.draft.mayDoAlone,neverWithout:b.draft.neverWithout,objectives:(b.draft.objectives||[]).map(o=>({...o,include:true})),duties:(b.draft.duties||[]).map(d=>({...d,include:true}))});
  const box=node('div',undefined,sec);box.className='cp-brief-draft';node('p',`${name} drafted its Brief${b.draft.summary?': '+b.draft.summary:'.'} Edit anything, untick what you don't want, then approve.`,box).className='cp-now-text';
  area(box,'Role',f.role,v=>f.role=v,4);area(box,'May do on its own',f.mayDoAlone,v=>f.mayDoAlone=v);area(box,'Never without you',f.neverWithout,v=>f.neverWithout=v);
  node('h4','Objectives',box);const legacy=new Map((doc.goals||[]).map(g=>[g.id,g.title]));
  f.objectives.forEach((o,i)=>{const row=node('fieldset',undefined,box);row.className='cp-brief-item';const inc=node('label',undefined,row);const c=node('input',undefined,inc);c.type='checkbox';c.checked=o.include!==false;c.onchange=()=>o.include=c.checked;c.setAttribute('aria-label','Include objective '+(i+1));inc.append(' Include');
   input(row,'Objective',o.title,v=>o.title=v);pick(row,'Bucket',o.bucket||'work',buckets3,v=>o.bucket=v);area(row,'Done when',o.doneWhen,v=>o.doneWhen=v,2);pick(row,'Priority',String(o.priority||3),[['1','1 (highest)'],['2','2'],['3','3'],['4','4'],['5','5']],v=>o.priority=+v);
   if(o.fromGoalId&&legacy.has(o.fromGoalId))node('small','Replaces your old goal "'+legacy.get(o.fromGoalId)+'" (its tasks and questions stay linked).',row).className='cp-muted';});
  btn('Add an objective',()=>{f.objectives.push({title:'',doneWhen:'',priority:3,fromGoalId:'',include:true});plan.render();},box);
  node('h4','Duties',box);
  f.duties.forEach((d,i)=>{const row=node('fieldset',undefined,box);row.className='cp-brief-item';const inc=node('label',undefined,row);const c=node('input',undefined,inc);c.type='checkbox';c.checked=d.include!==false;c.onchange=()=>d.include=c.checked;c.setAttribute('aria-label','Include duty '+(i+1));inc.append(' Include');
   input(row,'Duty',d.title,v=>d.title=v);pick(row,'Kind',d.dutyKind||'watch',kinds,v=>d.dutyKind=v);pick(row,'Bucket',CompanionBrief.dutyBucket(d),CompanionBrief.BUCKETS,v=>d.bucket=v);input(row,'Every (days)',d.intervalDays??1,v=>d.intervalDays=v,'number');area(row,'Instructions',d.instructions,v=>d.instructions=v,2);});
  btn('Add a duty',()=>{f.duties.push({title:'',dutyKind:'watch',intervalDays:1,instructions:'',include:true});plan.render();},box);
  const st=node('p','',box);st.className='cp-plan-status';st.setAttribute('role','status');
  const row=node('div',undefined,box);row.className='sp-row';
  btn('Approve the Brief',()=>{try{CompanionBrief.approve(doc,f);delete plan.briefForm;saved('Brief approved. It now plans its own work from it.');}catch(e){st.textContent=e.message;}},row).classList.add('cp-primary');
  let note='';const again=btn('Ask it to draft again',()=>{const n=prompt('What should it change? (optional)')??null;if(n===null)return;note=n;CompanionBrief.redraft(doc,note);delete plan.briefForm;saved('Asked it to draft its Brief again.');},row);again.title='It drafts a new Brief within a few minutes, with your note.';
 }else if(b.status!=='approved'){
  node('p',`${name} drafts its Brief on its own within a few minutes once its work routine is on, from its role and what it has done so far. You review and approve it here and in Spirit.`,sec).className='cp-now-text';
  btn('Write it yourself instead',()=>{CompanionBrief.writeYourself(doc);saved();},sec);
 }else{
  area(sec,'Role',b.role,v=>{b.role=v;plan.changed();},4);area(sec,'May do on its own',b.mayDoAlone,v=>{b.mayDoAlone=v;plan.changed();});area(sec,'Never without you',b.neverWithout,v=>{b.neverWithout=v;plan.changed();});
  /* What it proposed. */
  const open=CompanionBrief.openProposals(doc);if(open.length){const ps=node('div',undefined,sec);ps.className='cp-brief-proposals';node('h4','It proposes',ps);
   for(const p of open){const it=node('div',undefined,ps);it.className='cp-brief-proposal';it.dataset.kind=p.kind;node('b',CompanionBrief.describe(p)+': '+p.title.replace(/^Objective reached: /,''),it);if(p.body)node('p',p.body,it).className='cp-muted';
    const r=node('div',undefined,it);r.className='sp-row';btn(p.kind==='reached'?'Yes, mark it reached':p.kind==='change'?'Accept (then edit the Brief)':'Accept',()=>{CompanionBrief.accept(doc,p.id);saved();},r).classList.add('cp-primary');btn('Decline',()=>{CompanionBrief.decline(doc,p.id);saved();},r);}}
  /* Its card: what the owner's other companions see of it (written by its next-step runs). */
  if(b.card?.text){const c=node('div',undefined,sec);c.className='cp-brief-card';node('h4','What the other companions see',c);node('p',b.card.text,c);if(b.card.at)node('small','Written '+String(b.card.at).slice(0,16).replace('T',' ')+' UTC with its reflection; it rewrites it each day.',c).className='cp-muted';}
  if(b.waiting?.text){const w=node('p',undefined,sec);w.className='cp-entry-waiting';w.append('Waiting on you: '+b.waiting.text+' ');btn('Answer in Spirit',()=>window.PersonalOSSpirit?.open?.('questions'),w).className='cp-link';}
  /* Objectives */
  node('h4','Objectives',sec);const obs=CompanionBrief.objectives(doc).sort((x,y)=>(x.status!=='active')-(y.status!=='active')||(+x.priority||3)-(+y.priority||3));
  if(!obs.length)node('p','None yet.',sec).className='cp-muted';
  for(const o of obs){const card=node('details',undefined,sec);card.className='cp-brief-item cp-objective';card.dataset.status=o.status;const s=node('summary',undefined,card);node('span',o.title,s);node('span',(o.bucket||'work')+' · '+(o.status==='active'?'priority '+(o.priority||3):o.status==='completed'?'reached':'dropped'),s).className='cp-entry-flag';
   input(card,'Objective',o.title,v=>{o.title=v;plan.changed();});area(card,'Done when',o.doneWhen,v=>{o.doneWhen=v;plan.changed();},2);
   pick(card,'Bucket',o.bucket||'work',buckets3,v=>{o.bucket=v;plan.changed();});pick(card,'Priority',String(o.priority||3),[['1','1 (highest)'],['2','2'],['3','3'],['4','4'],['5','5']],v=>{o.priority=+v;plan.changed();});
   pick(card,'Status',o.status,[['active','Open'],['completed','Reached'],['archived','Dropped']],v=>{o.status=v;saved();});
   if(o.reachedEvidence)node('small','Evidence: '+o.reachedEvidence,card).className='cp-muted';}
  btn('Add an objective',()=>{(doc.goals??=[]).push({id:crypto.randomUUID(),kind:'objective',title:'New objective',doneWhen:'Describe when it is done.',priority:3,status:'active'});saved();},sec);
  /* Duties */
  node('h4','Duties',sec);const ds=CompanionBrief.duties(doc);if(!ds.length)node('p','None yet.',sec).className='cp-muted';
  for(const d of ds){const card=node('details',undefined,sec);card.className='cp-brief-item cp-duty';card.dataset.status=d.status;const s=node('summary',undefined,card);node('span',d.title,s);
   node('span',d.status!=='active'?'stopped':`${CompanionBrief.dutyBucket(d)} · ${d.dutyKind}, every ${+d.intervalDays||1} ${+d.intervalDays===1?'day':'days'} · last checked ${when(d.lastChecked)}${d.nextDue?' · next '+when(d.nextDue):''}${+d.quietChecks?` · ${d.quietChecks} quiet ${+d.quietChecks===1?'check':'checks'}, so less often`:''}`,s).className='cp-entry-flag';
   input(card,'Duty',d.title,v=>{d.title=v;plan.changed();});pick(card,'Kind',d.dutyKind||'watch',kinds,v=>{d.dutyKind=v;plan.changed();});pick(card,'Bucket',CompanionBrief.dutyBucket(d),CompanionBrief.BUCKETS,v=>{d.bucket=v;plan.changed();});
   input(card,'Every (days)',d.intervalDays??1,v=>{d.intervalDays=Math.max(0.04,Math.min(90,+v||1));plan.changed();},'number');area(card,'Instructions',d.instructions,v=>{d.instructions=v;plan.changed();},2);
   area(card,'Sources to check first (one address per line)',(d.sources||[]).join('\n'),v=>{d.sources=v.split('\n').map(x=>x.trim()).filter(x=>/^https:\/\//.test(x)).slice(0,5);plan.changed();},2);
   pick(card,'Status',d.status,[['active','Kept up'],['archived','Stopped']],v=>{d.status=v;saved();});
   btn('Check it now',()=>{delete d.nextDue;saved('It checks this duty within a minute or two.');},card);}
  btn('Add a duty',()=>{(doc.goals??=[]).push({id:crypto.randomUUID(),kind:'duty',dutyKind:'watch',bucket:'relationships',title:'New duty',instructions:'',intervalDays:1,sources:[],status:'active'});saved();},sec);
  /* Balance: shares of its daily spending, the routine share within each bucket, the floor, the records. */
  const m=CompanionBrief.mix(doc),bal=node('div',undefined,sec);bal.className='cp-balance';node('h4','Balance',bal);
  node('p','How its own work is shared between buckets, as shares of what it spends each day (your tasks always come first). Among its own ready tasks, it starts the one from the bucket furthest behind. Adjust these with the numbers below.',bal).className='cp-muted';
  const set=()=>{CompanionBrief.setMix(doc,m);plan.changed();};
  const grid=node('div',undefined,bal);grid.className='cp-balance-grid';
  for(const [b,label] of buckets3){const cell=node('div',undefined,grid);node('b',label,cell);
   input(cell,label+': share of spending (%)',m.shares[b],v=>{m.shares[b]=Math.max(0,Math.min(100,Math.round(+v||0)));set();},'number');
   input(cell,label+': routine share (%)',m.routine[b],v=>{m.routine[b]=Math.max(0,Math.min(100,Math.round(+v||0)));set();},'number');}
  const fl=node('label',undefined,bal),fc=node('input',undefined,fl);fc.type='checkbox';fc.checked=m.floor;fc.onchange=()=>{m.floor=fc.checked;set();};fl.append(' At least one meaningful task in Work, Self and Relationships each day, when worthwhile work exists');
  const data=node('div',undefined,bal);data.className='cp-balance-data';node('p','Loading the last 7 days…',data).className='cp-muted';
  plan.client.call({action:'work_status',companionId:plan.id}).then(st=>{data.replaceChildren();if(!st?.buckets){node('p','Spending by bucket appears once migration 041 is applied.',data).className='cp-muted';return;}
   const tbl=node('table',undefined,data);tbl.className='cp-balance-table';const hr=node('tr',undefined,node('thead',undefined,tbl));for(const h of ['Day','Work','Self','Relationships','Overhead','Total'])node('th',h,hr);
   const body=node('tbody',undefined,tbl),$=c=>'$'+(c/100).toFixed(2),sum=x=>(+x?.routine||0)+(+x?.deep||0);
   for(const day of st.buckets){const tr=node('tr',undefined,body),tot=['work','self','relationships','overhead'].reduce((a,b)=>a+sum(day.cents[b]),0),own=['work','self','relationships'].reduce((a,b)=>a+sum(day.cents[b]),0);node('td',day.day,tr);
    for(const b of ['work','self','relationships','overhead']){const c=day.cents[b],v=sum(c);node('td',v?`${$(v)}${b!=='overhead'&&own?` · ${Math.round(100*v/own)}%`:''} (${Math.round(100*(+c.routine||0)/v)}% routine)`:'·',tr);}
    node('td',tot?$(tot):'·',tr);}}).catch(e=>{data.replaceChildren();node('p','Could not load spending: '+e.message,data).className='cp-muted';});
  /* Records: its lasting memory, kept as documents. */
  const rec=node('div',undefined,sec);rec.className='cp-records';node('h4','Records it keeps',rec);
  node('p','Its memory is its body: what it learns only lasts in these. Each is a document (see Documents), updated by its own tasks.',rec).className='cp-muted';
  for(const [k,label,b] of CompanionBrief.RECORDS){const row=node('label',undefined,rec);row.className='cp-record';const c=node('input',undefined,row);c.type='checkbox';c.checked=m.records.includes(k);c.setAttribute('aria-label','Keep '+label);
   c.onchange=()=>{m.records=c.checked?[...new Set([...m.records,k])]:m.records.filter(x=>x!==k);set();};
   const docs=(doc.products||[]).filter(p=>p.record===k),ver=p=>(doc.productVersions||[]).find(v=>v.id===p.currentVersionId);
   row.append(` ${label} (${b})`+(docs.length?`: ${docs.length>1?docs.length+' notes, ':''}updated ${new Date(Math.max(...docs.map(p=>Date.parse(ver(p)?.createdAt||0)))).toLocaleDateString()}`:': not started'));}
 }
 /* Reflections: its own daily notes and yours; it plans forward from them. */
 const rs=node('section',undefined,host);rs.className='cp-reflections';node('h3','Reflections',rs);
 node('p',`${name} writes one each day: what it did and produced, what moved, what is stuck, what it will try next. It reads the latest ones whenever it plans. You can add your own.`,rs).className='cp-now-text';
 const mount=node('div',undefined,rs),root=_.createRoot(mount);plan.reactRoots.push(root);
 const reflections=(doc.reflections||[]).map(r=>({...r,text:r.text??r.writing??'',tags:r.tags||(r.source==='drive'?['companion']:[]),createdAt:r.createdAt||(r.to||r.from)+'T12:00:00'}));
 const tags=[...new Set(reflections.flatMap(r=>r.tags||[]))];
 root.render(g.createElement(Nr,{reflections,allTags:tags,
  onAdd:r=>{const date=(r.createdAt||new Date().toISOString()).slice(0,10);(doc.reflections??=[]).push({...r,title:r.text.trim().slice(0,100)||'Reflection',from:date,to:date,writing:r.text});plan.changed();},
  onUpdate:(id,value)=>{const row=doc.reflections.find(r=>r.id===id);if(row){Object.assign(row,typeof value==='string'?{text:value,writing:value}:{...value,...(value.text!==undefined?{writing:value.text}:{})});row.updatedAt=new Date().toISOString();plan.changed();}},
  onAddTag:tag=>tag.trim().toLowerCase().replace(/\s+/g,'-'),
  onDelete:id=>{doc.reflections=doc.reflections.filter(r=>r.id!==id);plan.changed();plan.render();}}));
}
