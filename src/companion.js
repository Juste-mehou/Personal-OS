/* Server-authoritative Companion workspace; hidden panels retain drafts, not a private browser cache. */
class CompanionClient {
 constructor(transport){this.transport=transport;this.identity=this.key();}
 key(){return (this.transport.config?.url||'')+'|'+(this.transport.session?.user?.id||'');}
 check(){if(this.key()!==this.identity)throw Error('The signed-in account changed. Close Companions and reopen it.');if(!this.transport.session)throw Error('Sign in through Cloud sync first.');}
 async call(body){
  this.check();const t=this.transport;
  if(t.session.expires_at<Date.now()/1000+45)await t.refresh();this.check();
  const request={protocolVersion:1,...body};let result;
  const send=()=>t.request('/rest/v1/rpc/'+(body.action?.startsWith('files_')?'pos_companion_files_v1':body.action?.startsWith('plan_')?'pos_companion_plan_v1':body.action?.startsWith('notify_')?'pos_companion_notify_v1':body.action?.startsWith('work_')?'pos_companion_work_v1':'pos_companion_v1'),{p_request:request},t.session.access_token);
  try{result=await send();}catch(e){if(e.status!==401)throw e;await t.refresh();this.check();result=await send();}
  this.check();
  if(body.action==='work_status'&&Array.isArray(result?.runs))try{dispatchEvent(new CustomEvent('pos-companion-work',{detail:{companionId:body.companionId,runs:result.runs}}));}catch{}
  if((body.action==='plan_get'||body.action==='plan_save')&&result&&Number.isInteger(result.revision)&&result.document)try{dispatchEvent(new CustomEvent('pos-companion-plan',{detail:{companionId:body.companionId,revision:result.revision,document:result.document}}));}catch{}
  return result;
 }
 async fileObject(path,file){
  this.check();
  if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(path)||!path.startsWith(this.transport.session.user.id+'/'))throw Error('Invalid private file path.');
  const t=this.transport;
  if(t.session.expires_at<Date.now()/1000+45)await t.refresh();
  const send=async()=>{
   this.check();
   const response=await fetch(t.config.url+'/storage/v1/object/'+(file?'':'authenticated/')+'pos-companion-files/'+path,{
    method:file?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000),
    headers:{apikey:t.config.key,Authorization:'Bearer '+t.session.access_token,...(file?{'x-upsert':'false'}:{})},
    ...(file?{body:(()=>{const data=new FormData();data.append('cacheControl','0');data.append('',new Blob([file],{type:'application/octet-stream'}),'file');return data;})()}:{})
   });
   this.check();return response;
  };
  let response=await send();
  if(response.status===401){await t.refresh();response=await send();}
  if(!response.ok)throw Object.assign(Error(file?'Upload could not be confirmed. Choose the same file to retry.':'Private file could not be downloaded.'),{status:response.status});
  if(file)return;
  const blob=await response.blob();this.check();return blob;
 }
 async list(){const data=await this.call({action:'list'});this.configSchemaVersion=data.configSchemaVersion||1;return data.companions;}
 snapshot(id){return this.call({action:'snapshot',companionId:id});}
 history(id,before){return this.call({action:'history',companionId:id,...(before?{before}:{})});}
 static operation(action,data){return {action,...data,requestId:crypto.randomUUID()};}
}
function stage2OpenCompanions(link=null){
 if(!link?.companionId)link=null;
 const workspaceId=link?.companionId?'companion-'+link.companionId:'companion-create';
 if(stage2Workspaces.has(workspaceId)){stage2Workspaces.select(workspaceId);return;}
 const opener=document.activeElement,client=new CompanionClient(stage2Sync.transport);
 const backdrop=document.createElement('div');backdrop.className='cp-backdrop';
 const shell=document.createElement('section');shell.className='cp-shell';shell.setAttribute('role','region');shell.setAttribute('aria-label','Companions');backdrop.append(shell);
 let planning=null;let closed=false,busy=false,dirty=false,mode='plan',selected=null,snapshot=null,companions=[],pending=null,historyBefore=null,historyEvents=[],generation=0,workData=null,runRequest=null,noticeData=null,focusedRun=null,deviceRequest=null;
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const button=(label,fn,parent,cls)=>{const b=el('button',label,cls);b.type='button';b.onclick=fn;parent?.append(b);return b;};
 const header=el('header',undefined,'cp-header'),heading=el('div');heading.append(el('h2','Companions'));header.append(heading);const backToDay=button('Return to day',()=>{mode='plan';render();},header);backToDay.hidden=true;
 const close=heading;close.tabIndex=-1;shell.append(header);
 /* One header: the companion (a menu when there are several), the way back to the day, and one menu
    for everything that is not daily work. Connection messages appear only when something is wrong. */
 const notice=el('p');const tools=el('div');const picker=el('select','','cp-picker');picker.setAttribute('aria-label','Choose companion');heading.append(picker);picker.hidden=true;
 const status=el('p','Connecting…','cp-status');status.setAttribute('role','status');shell.append(status);
 const legacy=el('details',undefined,'cp-menu');const menuSummary=el('summary','⋯ Menu');menuSummary.setAttribute('aria-label','Companion menu');legacy.append(menuSummary);header.append(legacy);
 const tabs=el('nav',undefined,'cp-menu-list');tabs.setAttribute('aria-label','Companion tools');legacy.append(tabs);const planMenu=el('div',undefined,'cp-plan-menu');tabs.append(planMenu);
 const content=el('div',undefined,'cp-content');shell.append(content);
 const names={plan:'Day & goals',desk:'Overview',matter:'Legacy goals',task:'Legacy assignments',question:'Legacy questions',memory:'Legacy memory',work:'Work routine',runs:'Work history',notifications:'Notifications',settings:'Instructions',history:'Change history'};
 for(const key of ['settings','work','runs','history'])button(names[key],()=>{legacy.removeAttribute('open');navigate(async()=>{mode=key;if(key==='history'){historyBefore=null;historyEvents=[];await loadHistory();}else render();});},tabs);
 button('New companion',()=>{legacy.removeAttribute('open');navigate(()=>editConfig());},tabs);
 function message(text,error=false){status.textContent=text;status.dataset.error=String(error);status.hidden=!error&&!/^Loading|^Connecting|^Saving|^Wait/.test(text);stage2Workspaces.update();}
 function keepDraft(){return !dirty||confirm('Discard this unsaved companion draft?');}
 async function navigate(fn){if(busy){message('Wait for the current request to finish.');return;}if(!keepDraft())return;dirty=false;pending=null;try{await fn();}catch(e){fail(e);}}
 function finish(force=false){if(!force&&(busy||!keepDraft())){if(busy)message('Wait for the current request to finish.');return;}closed=true;generation++;clearInterval(authWatch);clearInterval(workWatch);window.removeEventListener('beforeunload',unload);backdrop.remove();stage2Workspaces.remove(workspaceId);}
 function unload(event){if(dirty||busy||pending){event.preventDefault();event.returnValue='';}}window.addEventListener('beforeunload',unload);
 const workWatch=setInterval(async()=>{if(!stage2Workspaces.isActive(workspaceId)||closed||dirty||busy||!selected||!['desk','runs','notifications'].includes(mode))return;try{const next=await client.call({action:'work_status',companionId:selected});if(stage2Workspaces.isActive(workspaceId)&&!closed&&!dirty&&!busy&&JSON.stringify(next)!==JSON.stringify(workData)){workData=next;await load(selected);}}catch{}},15000);
 const authWatch=setInterval(()=>{if(client.key()!==client.identity){content.replaceChildren();snapshot=null;companions=[];finish(true);}},500);
 function fail(e){const missing=/pos_companion_v1|schema cache|PGRST202/.test(e.message);message(missing?'Companion setup is needed. Run 005_companions_stage_a.sql in your existing Supabase SQL Editor, then refresh.':e.message,true);}
 function setBusy(value){busy=value;stage2Workspaces.update();picker.disabled=value;shell.querySelectorAll('.cp-menu-list button').forEach(b=>b.disabled=value);}
 async function load(id){
  const seq=++generation;setBusy(true);message('Loading companions…');
  try{const list=await client.list();if(closed||seq!==generation)return;companions=list;selected=list.some(c=>c.id===id)?id:list[0]?.id||null;
   const next=selected?await client.snapshot(selected):null;if(closed||seq!==generation)return;snapshot=next;workData=null;noticeData=null;if(selected){try{workData=await client.call({action:'work_status',companionId:selected});}catch{}}if(closed||seq!==generation)return;
   picker.replaceChildren();for(const c of list){const option=el('option',c.config.name);option.value=c.id;picker.append(option);}picker.value=selected||'';picker.hidden=list.length<2;
   if(selected){try{noticeData=await client.call({action:'notify_status',companionId:selected});}catch{}}if(closed||seq!==generation)return;
   message('Loaded from your private backend · '+(client.transport.session?.user?.email||'Signed-in account'));render();return true;
  }catch(e){if(!closed){content.replaceChildren(el('p','Use Cloud sync to configure and sign in to your existing backend. Companion records require an internet connection.'));fail(e);}return false;}
  finally{if(!closed&&seq===generation)setBusy(false);}
 }
 picker.onchange=()=>{const id=picker.value;picker.value=selected||'';navigate(()=>{mode='plan';return load(id);});};
 function render(){
  content.replaceChildren();backToDay.hidden=mode==='plan';tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.textContent===names[mode])));
  if(!snapshot){content.append(el('h3','Your first companion'),el('p','Create the Legal companion and record its responsibilities. AI work stays disabled until you configure and enable its work routine.'));button('Create Legal companion',()=>editConfig(null,'legal'),content,'cp-primary');return;}
  const c=snapshot.companion;heading.querySelector('h2').textContent=c.config.name;heading.querySelector('h2').hidden=!picker.hidden;heading.querySelector('.cp-state')?.remove();heading.append(stage2CompanionBadge(c.id));
  if(mode==='plan'){const dayStart=(workData?.settings?.day_start||'00:00').slice(0,5);if(!planning||planning.id!==selected)planning=new CompanionPlan(client,selected,snapshot.records,content,c.config.timezone,dayStart);else if(workData?.dayStartSupported){if(planning.day===CompanionLife.today(planning.timezone,planning.dayStart))planning.day=CompanionLife.today(c.config.timezone,dayStart);planning.dayStart=dayStart;planning.timezone=c.config.timezone;}planning.host=content;planning.companionName=c.config.name;planning.openBrief=()=>stage2OpenCompanionBrief(planning,c.config.name);planning.open();return;}
  if(mode==='notifications'){renderNotifications();return;}if(mode==='briefing'){renderFocusedRun();return;}if(mode==='work'){editWork();return;}if(mode==='runs'){renderRuns();return;}
  if(mode==='settings'){editConfig(c);return;}
  if(mode==='history'){renderHistory();return;}
  if(mode==='desk'){
   content.append(el('p',c.config.purpose,'cp-prose'));if(c.config.priority)content.append(el('p','Current priority: '+c.config.priority,'cp-prose'));
   const cards=el('div',undefined,'cp-cards');for(const kind of ['matter','task','question','memory']){const list=snapshot.records.filter(r=>r.kind===kind),open=list.filter(r=>!['done','cancelled','closed','answered','declined','archived'].includes(r.payload.status));const card=button(names[kind]+' · '+open.length+' active / '+list.length,()=>{mode=kind;render();},cards);card.className='cp-card';}content.append(cards);
   const section=el('section');section.append(el('h4','Start with what you know'),el('p','Add a matter for an ongoing issue, tasks for next steps, questions to resolve, and memory with its source. Records may be entered by you or created by the worker. History records their origin; none is independently verified automatically.'));
   section.append(el('p','New work is organized through goals and taxonomy-named activity entries. Existing legacy records remain available for review.'));content.append(section);
   renderWorkSummary();content.append(el('p','Connected sources and web research are not available yet. Configure owner delivery in Notifications.','cp-muted'));
   button('Download companion snapshot',()=>download(),content);return;
  }
  const kind=mode,items=snapshot.records.filter(r=>r.kind===kind);if(!['task','matter'].includes(kind))button('Add '+kind,()=>editRecord(kind),content,'cp-primary');
  if(!items.length)content.append(el('p','No '+names[kind].toLowerCase()+' yet.'));
  for(const r of items){const article=el('article',undefined,'cp-record');article.append(el('h4',r.payload.title));const matter=snapshot.records.find(m=>m.id===r.matter_id);article.append(el('p',[r.payload.status,r.payload.priority,matter?'Matter: '+matter.payload.title:null].filter(Boolean).join(' · '),'cp-muted'));
   if(r.payload.body)article.append(el('p',r.payload.body,'cp-prose'));if(kind==='task'&&r.payload.dueDate)article.append(el('p',(r.payload.dateKind==='verified'?'Verified deadline':r.payload.dateKind==='followup'?'Follow-up':'Working target')+': '+r.payload.dueDate));
   if(r.payload.answer)article.append(el('p','Answer: '+r.payload.answer,'cp-prose'));if(r.payload.source)article.append(el('p','Source: '+r.payload.source,'cp-prose'));if(kind==='memory')article.append(el('p','Category: '+r.payload.category+' · Not independently verified; see source and History','cp-muted'));
   button(kind==='question'?'Answer or edit':'Edit '+kind,()=>editRecord(kind,r),article);
   if(workData?.availableProfiles&&['task','matter'].includes(kind)){
    const route=r.payload.providerProfile||(kind==='task'?matter?.payload.providerProfile:null)||workData.settings?.provider_profile||'cloud.openai';
    article.append(el('p','AI route: '+route+(r.payload.providerProfile?' · override':' · inherited'),'cp-muted'));
    button('Run AI for this '+kind,()=>navigate(()=>queueRun(r.id)),article);
   }content.append(article);
  }
 }
 function field(form,label,value='',opts={}){
  const wrap=el('label',undefined,'cp-field');wrap.append(el('span',label));const input=opts.choices?el('select'):el(opts.multiline?'textarea':'input');input.setAttribute('aria-label',label);
  if(opts.choices)for(const item of opts.choices){const option=el('option',typeof item==='string'?item:item[1]);option.value=typeof item==='string'?item:item[0];input.append(option);}else if(!opts.multiline)input.type=opts.type||'text';
  input.value=value;if(opts.type==='number'){input.min='0.01';input.step='0.01';}if(opts.required)input.required=true;input.maxLength=opts.max||20000;if(opts.multiline)input.rows=opts.rows||4;input.oninput=()=>{dirty=true;stage2Workspaces.update();};wrap.append(input);form.append(wrap);return input;
 }
 function formBase(title){content.replaceChildren(el('h3',title));const form=el('form',undefined,'cp-form');content.append(form);const feedback=el('p',undefined,'cp-status');feedback.setAttribute('role','status');form.append(feedback);return {form,feedback};}
 function editConfig(row=null,defaultKind='legal'){
  const {form,feedback}=formBase(row?'Companion instructions':'New companion');const template=companionDefaults[defaultKind],p=row?.config||{...template,kind:defaultKind,timezone:'America/New_York',status:'draft'};
  const name=field(form,'Companion name',p.name,{required:true,max:120}),kind=field(form,'Companion type',p.kind,{choices:['legal','content','general']});kind.disabled=!!row;
  const purpose=field(form,'Responsibilities',p.purpose,{multiline:true,required:true}),priority=field(form,'Current priority',p.priority,{multiline:true}),timezone=field(form,'Timezone',p.timezone,{required:true}),state=field(form,'Companion state',p.status,{choices:[['draft','Setup'],['paused','Paused']]});
  const hasDomainInstructions=client.configSchemaVersion>=2;
  const domain=hasDomainInstructions?field(form,'Companion-specific instructions',p.domainInstructions??companionDefaults[p.kind].domainInstructions,{multiline:true,rows:9,max:20000}):null;
  if(domain)form.append(el('p','Saved with this companion and supplied to every AI provider it uses. Describe its role and domain-specific standards here. These instructions cannot grant tools or override shared permissions. Instructions are versioned in History.','cp-muted'));
  else form.append(el('p','Install 011_companion_domain_instructions.sql to edit companion-specific instructions. Existing settings remain editable.','cp-muted'));
  let previousKind=p.kind;
  if(!row)kind.onchange=()=>{const old=companionDefaults[previousKind],next=companionDefaults[kind.value];for(const [node,key] of [[name,'name'],[purpose,'purpose'],[priority,'priority'],[domain,'domainInstructions']])if(node&&node.value===old[key])node.value=next[key];previousKind=kind.value;dirty=true;};
  form.append(el('p','Internal workspace only. No access to your activities, writings, email, documents, or other companions is granted by creating this companion. AI work is controlled separately in Work routine. Owner notifications are configured separately in Notifications.','cp-muted'));
  attachSave(form,feedback,()=>CompanionClient.operation(row?'update_config':'create',{companionId:row?.id||crypto.randomUUID(),...(row?{expectedRevision:row.revision}:{}),config:{name:name.value.trim(),kind:kind.value,purpose:purpose.value.trim(),priority:priority.value.trim(),timezone:timezone.value.trim(),status:state.value,...(domain?{domainInstructions:domain.value.trim()}:{})}}),'Save companion');
 }
 function editRecord(kind,row=null){
  const {form,feedback}=formBase((row?'Edit ':'Add ')+kind),p=row?.payload||{};
  const title=field(form,'Title',p.title||'',{required:true,max:200}),body=field(form,'Details',p.body||'',{multiline:true,rows:5}),fields={};
  const choices={matter:['open','closed'],task:['open','doing','done','cancelled'],question:['open','answered','declined'],memory:['current','needs-review','archived']};fields.status=field(form,'Status',p.status||choices[kind][0],{choices:choices[kind]});
  if(['matter','task'].includes(kind))fields.priority=field(form,'Priority',p.priority||'normal',{choices:['high','normal','low']});
  let matter;
  if(kind!=='matter')matter=field(form,'Related matter',row?.matter_id||'',{choices:[['','No linked matter'],...snapshot.records.filter(r=>r.kind==='matter').map(r=>[r.id,r.payload.title])]});
  if(workData?.availableProfiles&&['task','matter'].includes(kind)){
   const options=[['',kind==='task'?'Inherit matter / companion default':'Inherit companion default'],...workData.availableProfiles.map(p=>[p.id,p.provider+' · '+p.model+(p.webSearch?' · web lookup':'')+' · '+p.executorId+(p.ready?'':' (offline)')])];
   if(p.providerProfile&&!options.some(([id])=>id===p.providerProfile))options.push([p.providerProfile,p.providerProfile+' (not configured)']);
   fields.providerProfile=field(form,'AI override for this '+kind,p.providerProfile||'',{choices:options});
  }
  if(kind==='question'){fields.answer=field(form,'Your answer',p.answer||'',{multiline:true});form.append(el('p','To resolve a question, enter your answer and choose answered. Earlier answers remain in History.','cp-muted'));}
  if(kind==='task'){fields.dueDate=field(form,'Date',p.dueDate||'',{type:'date'});fields.dateKind=field(form,'Date type',p.dateKind||'target',{choices:[['target','Working target'],['followup','Follow-up'],['verified','Verified deadline']]});fields.source=field(form,'Deadline source',p.source||'');form.append(el('p','A verified deadline requires a date and source. Working targets are your planning dates.','cp-muted'));}
  if(kind==='memory'){fields.category=field(form,'Memory category',p.category||'assumption',{choices:['fact','preference','assumption','decision']});fields.source=field(form,'Source or basis',p.source||'',{multiline:true});form.append(el('p','Record where this came from. A fact label does not mean the record has been independently verified.','cp-muted'));}
  attachSave(form,feedback,()=>CompanionClient.operation('save_record',{companionId:selected,id:row?.id||crypto.randomUUID(),kind,matterId:matter?.value||null,expectedRevision:row?.revision||0,payload:{title:title.value.trim(),body:body.value.trim(),...Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.value]))}}),'Save '+kind);
 }
 function attachSave(form,feedback,makeOperation,label){
  pending=null;let conflictRevision=null,saveError=false;
  const actions=el('div',undefined,'cp-actions'),save=el('button',label);save.type='submit';actions.append(save);button('Cancel',()=>navigate(()=>render()),actions);form.append(actions);
  form.onsubmit=async event=>{
   event.preventDefault();if(busy)return;try{client.check();}catch(e){feedback.textContent=e.message;return;}if(!form.reportValidity())return;
   if(!pending){pending=makeOperation();if(conflictRevision!==null)pending.expectedRevision=conflictRevision;}
   const op=pending;setBusy(true);save.disabled=true;feedback.textContent='Saving to your private backend…';
   const inputs=[...form.querySelectorAll('input,textarea,select')];inputs.forEach(n=>n.disabled=true);
   try{const result=await client.call(op);if(closed)return;
    if(result.conflict){pending=null;saveError=false;feedback.replaceChildren(el('p','Another device changed this record. Your draft is retained. Review the saved version before applying your draft.'));
     const details=el('details'),summary=el('summary','Current saved version'),pre=el('pre',JSON.stringify(result.current,null,2));details.append(summary,pre);feedback.append(details);
     button('Apply this draft over the shown version',()=>{if(busy)return;conflictRevision=result.current?.revision||0;feedback.textContent='Shown version acknowledged. Save again to apply your draft.';},feedback);
    }else{pending=null;dirty=false;selected=result.companion?.id||selected;mode=op.action==='save_record'?op.kind:op.action==='notify_settings'?'notifications':'desk';const reloaded=await load(selected);if(reloaded)message('Saved to your private backend.');else message('Saved, but the refreshed workspace could not be loaded. Refresh companions when connected.',true);}
   }catch(e){
    saveError=true;const uncertain=!e.status||e.status>=500;feedback.textContent=e.message+(uncertain?' The result is uncertain. Retry Save to resend the same operation, or cancel and refresh to check the saved version.':' Your draft is retained.');
    if(!uncertain){pending=null;saveError=false;}
   }finally{if(!closed){setBusy(false);save.disabled=false;const freeze=!!pending&&saveError;inputs.forEach(n=>n.disabled=freeze);if(op.action==='update_config'){const type=form.querySelector('[aria-label="Companion type"]');if(type)type.disabled=true;}}}
  };
  form.querySelector('input,textarea')?.focus({preventScroll:true});
 }

 function renderWorkSummary(){
  const section=el('section');section.append(el('h4','Continuing work'));
  if(!workData){section.append(el('p','Stage B backend setup is needed before AI work can run. Manual records remain available.'));}
  else{
   const chosen=workData.availableProfiles?.find(p=>p.id===(workData.settings?.provider_profile||'cloud.openai'));const ready=workData.availableProfiles?!!chosen?.ready:workData.worker?.ready&&new Date(workData.worker.last_seen).getTime()>Date.now()-600000;if(chosen)section.append(el('p','AI: '+chosen.provider+' · '+chosen.model+' · '+chosen.executorId,'cp-muted'));
   section.append(el('p',snapshot.companion.config.status==='paused'?'Companion paused · no new work will start':workData.settings?.enabled?(ready?'Worker connected · AI work enabled':'AI work enabled · worker not ready or heartbeat stale'):'AI work is disabled'));
   if(workData.worker?.error)section.append(el('p','Worker setup: '+workData.worker.error));
   if(workData.settings?.scheduled&&workData.settings?.enabled)section.append(el('p','Next work session: '+new Date(workData.settings.next_run).toLocaleString()+' ('+workData.settings.timezone+')'));
   const latest=workData.runs?.[0];if(latest){section.append(el('p','Latest session: '+latest.state));if(latest.checkpoint?.summary)section.append(el('p',latest.checkpoint.summary,'cp-prose'));if(latest.error)section.append(el('p',latest.error,'cp-prose'));}
   button('Run now',()=>navigate(()=>queueRun()),section,'cp-primary');
  }
  button('Configure work routine',()=>navigate(()=>{mode='work';render();}),section);content.append(section);
 }
 async function queueRun(targetId=null){
  if(runRequest?.companionId!==selected||(runRequest?.targetId??null)!==targetId)runRequest=null;
  runRequest??=CompanionClient.operation('work_run',{companionId:selected,...(workData.availableProfiles?{targetId}: {})});setBusy(true);message('Queuing work…');
  try{await client.call(runRequest);runRequest=null;await load(selected);message('Work queued. The server worker will pick it up; you can close Personal OS.');}
  catch(e){if(e.status&&e.status<500)runRequest=null;message(e.message+' If the result is uncertain, Run now retries the same request.',true);}
  finally{setBusy(false);}
 }
 function editWork(){
  if(!workData){content.append(el('p','Run 006_companions_stage_b.sql and deploy the worker using the Stage B setup guide.'));return;}
  const {form,feedback}=formBase('Work routine'),p=workData.settings,account=workData.account;
  form.append(el('p','Enabling AI work authorizes sending this companion’s instructions and a bounded selection of its saved records to the configured model provider. Other companions and your Personal OS writings are not included.','cp-muted'));
  const profileChoices=(workData.availableProfiles||[]).map(p=>[p.id,p.provider+' · '+p.model+(p.serviceTier==='flex'?' · Flex (half price, slower)':'')+' · '+p.executorId+(p.ready?'':' (offline)')]);
  const profileId=p?.provider_profile||'cloud.openai';if(!profileChoices.some(p=>p[0]===profileId))profileChoices.unshift([profileId,profileId+' (not configured)']);
  const providerProfile=field(form,'AI provider and model',profileId,{choices:profileChoices});providerProfile.disabled=!workData.availableProfiles;
  form.append(el('p','Applies to future AI runs.','cp-muted'));
  /* 039: a second, cheaper model for routine work, and caps per level that fill through the day. */
  const tiers=!!workData.tiersSupported,routineProfile=tiers?field(form,'Routine work model (duty checks, tidying, summaries)',p?.routine_profile||'',{choices:[['','Same as the model above'],...profileChoices]}):null;
  if(tiers)form.append(el('p','The model above does the deep work: planning, analysis, documents. Each OpenAI model is also offered with "-flex": the same model on OpenAI Flex processing, at half the price and slower; when Flex is busy, it runs at the normal price.','cp-muted'));
  if(!workData.availableProfiles)form.append(el('p','Install migration 008 and update the worker to enable provider selection.'));
  const enabled=field(form,'Allow AI work',p?.enabled?'yes':'no',{choices:[['no','Disabled'],['yes','Enabled']]});
  const dayStart=workData.dayStartSupported?field(form,'Companion day starts at',(p?.day_start||'00:00').slice(0,5),{type:'time',required:true}):null;
  if(dayStart)form.append(el('p','Activities before this time belong to the previous planning day. Their actual dates and run times stay the same.','cp-muted'));
  const reviewEnabled=workData.dailyReviewSupported?field(form,'Daily review and tomorrow draft',p?.daily_review_time?'yes':'no',{choices:[['no','Off'],['yes','Draft automatically each day']]}):null;
  const reviewTime=reviewEnabled?field(form,'Daily review time',(p?.daily_review_time||'20:00').slice(0,5),{type:'time',required:true}):null;
  if(reviewEnabled)form.append(el('p','Uses '+snapshot.companion.config.timezone+' every day, including weekends. The draft needs your approval. Find it in Today → Review latest draft.','cp-muted'));
  const limits=el('details');limits.className='cp-settings-group';limits.append(el('summary','Spending limits'));form.append(limits);
  const perRun=field(limits,'Maximum reserved USD per session',((p?.per_run_cents||10)/100).toFixed(2),{type:'number',required:true}),daily=field(limits,'Daily estimated USD cap, all companions',((account?.daily_cents||50)/100).toFixed(2),{type:'number',required:true}),monthly=field(limits,'Monthly estimated USD cap, all companions',((account?.monthly_cents||500)/100).toFixed(2),{type:'number',required:true});
  limits.append(el('p','Estimates use your configured rates. Daily and monthly limits reset at UTC boundaries.','cp-muted'));
  const cents=v=>v==null?'':(v/100).toFixed(2),routineCap=tiers?field(limits,'Routine work: daily USD cap for this companion (empty: none)',cents(p?.routine_daily_cents),{type:'number'}):null,deepCap=tiers?field(limits,'Deep work: daily USD cap for this companion (empty: none)',cents(p?.deep_daily_cents),{type:'number'}):null;
  if(tiers)limits.append(el('p','These two caps hold only the work the companion starts by itself, and they fill through its day: it can spend one hour\'s share at once, so it keeps working through the night. Tasks you give count only against the caps above.','cp-muted'));
  const advanced=el('details');advanced.className='cp-settings-group';advanced.open=!!p?.scheduled;
  advanced.append(el('summary','Legacy scheduled sessions'));form.append(advanced);
  advanced.append(el('p','This older schedule is separate from daily reviews and approved activities.','cp-muted'));
  const scheduled=field(advanced,'Scheduled sessions',p?.scheduled?'yes':'no',{choices:[['no','Off'],['yes','Use the schedule']]}),
    time=field(advanced,'Work time',(p?.local_time||'07:00').slice(0,5),{type:'time',required:true}),
    timezone=field(advanced,'Work timezone',p?.timezone||snapshot.companion.config.timezone,{required:true}),
    days=field(advanced,'Work days (1=Monday, 7=Sunday)',(p?.days||[1,2,3,4,5]).join(','),{required:true}),
    assignment=field(advanced,'Standing work assignment',p?.assignment||'Advance the highest-priority unblocked work. Ask focused questions when context is missing.',{multiline:true,required:true,max:4000}),
    workScope=field(advanced,'Scheduled / desk work scope',p?.target_id||'',{choices:[['','Whole companion (default model)'],...snapshot.records.filter(r=>['matter','task'].includes(r.kind)).map(r=>[r.id,r.kind+': '+r.payload.title])]});
  workScope.disabled=!workData.availableProfiles;
  if(p?.scheduled&&p?.next_run){const preview=el('div');preview.append(el('p','Upcoming legacy sessions · '+p.timezone));const list=el('ol');for(const date of workData.nextOccurrences||[p.next_run])list.append(el('li',new Date(date).toLocaleString()));preview.append(list);advanced.append(preview);}
  attachSave(form,feedback,()=>CompanionClient.operation('work_settings',{companionId:selected,expectedRevision:p?.revision||0,settings:{...(dayStart?{dayStart:dayStart.value}:{}),...(reviewEnabled?{dailyReviewTime:reviewEnabled.value==='yes'?reviewTime.value:null}:{}),...(workData.availableProfiles?{providerProfile:providerProfile.value,targetId:workScope.value||null}:{}),enabled:enabled.value==='yes',scheduled:scheduled.value==='yes',time:time.value,timezone:timezone.value.trim(),days:days.value.split(',').map(x=>Number(x.trim())),assignment:assignment.value.trim(),perRunCents:Math.round(Number(perRun.value)*100),dailyCents:Math.round(Number(daily.value)*100),monthlyCents:Math.round(Number(monthly.value)*100),...(tiers?{routineProfile:routineProfile.value||null,routineDailyCents:routineCap.value===''?null:Math.round(Number(routineCap.value)*100),deepDailyCents:deepCap.value===''?null:Math.round(Number(deepCap.value)*100)}:{})}}),'Save work routine');
 }
 async function openBriefing(runId){
  setBusy(true);try{const result=await client.call({action:'notify_item',companionId:selected,runId});focusedRun=result.run;mode='briefing';render();message('Briefing opened. This records acknowledgement, not approval of any proposal.');}catch(e){fail(e);}finally{setBusy(false);}
 }
 function renderFocusedRun(){
  if(!focusedRun)return;content.append(el('h4','Session · '+focusedRun.state),el('p',new Date(focusedRun.created_at).toLocaleString(),'cp-muted'));
  if(focusedRun.checkpoint?.summary)content.append(el('p',focusedRun.checkpoint.summary,'cp-prose'));if(focusedRun.error)content.append(el('p',focusedRun.error,'cp-prose'));
  button('See companion questions',()=>{mode='question';render();},content);button('See work history',()=>{mode='runs';render();},content);
 }
 function renderNotifications(){
  if(!noticeData){content.append(el('p','Install 009_companion_communications.sql and deploy companion-notify using the Stage C guide. Existing work and manual records remain available.'));return;}
  const {form,feedback}=formBase('Notifications'),p=noticeData.settings,h=noticeData.worker;
  form.append(el('p','Only you receive these alerts. Email goes to the verified login email of your Supabase account: '+(client.transport.session.user.email||'not available')+'. Sensitive text stays inside Personal OS.','cp-muted'));
  const live=h&&Date.now()-new Date(h.last_seen).getTime()<600000;
  form.append(el('p',live?'Notification worker connected':'Notification worker missing or stale'));
  if(h?.error)form.append(el('p',h.error));
  form.append(el('p','Email server: '+(h?.email_ready?'configured':'not configured')+' · Push server: '+(h?.push_ready?'configured':'not configured'),'cp-muted'));
  const email=field(form,'Email updates',p?.email_enabled?'yes':'no',{choices:[['no','Disabled'],['yes','Enabled']]}),push=field(form,'Phone / browser updates',p?.push_enabled?'yes':'no',{choices:[['no','Disabled'],['yes','Enabled']]}),quiet=field(form,'Quiet hours',p?.quiet_enabled===false?'no':'yes',{choices:[['yes','Enabled'],['no','Disabled']]}),start=field(form,'Quiet hours start',(p?.quiet_start||'21:00').slice(0,5),{type:'time',required:true}),end=field(form,'Quiet hours end',(p?.quiet_end||'08:00').slice(0,5),{type:'time',required:true}),timezone=field(form,'Notification timezone',p?.timezone||snapshot.companion.config.timezone,{required:true});
  form.append(el('p','Future completed sessions, requests for your input, partial results and failures generate updates. Quiet hours delay every alert, including tests. Enabling does not send old briefings. Disabling cancels waiting alerts; an external request already in flight can still arrive.','cp-muted'));
  attachSave(form,feedback,()=>CompanionClient.operation('notify_settings',{companionId:selected,expectedRevision:p?.revision||0,settings:{email:email.value==='yes',push:push.value==='yes',quiet:quiet.value==='yes',start:start.value,end:end.value,timezone:timezone.value.trim()}}),'Save notifications');
  const device=el('section',undefined,'cp-record');device.append(el('h4','Push devices'),el('p','On iPhone: open the hosted app in Safari, Share → Add to Home Screen, then open its icon. Prepare the device, allow notifications, save the settings above, and send a test.','cp-muted'));
  device.append(el('p','Browser permission: '+(typeof Notification==='undefined'?'unavailable':Notification.permission)));
  const label=field(device,'This device name',/iPhone|iPad/.test(navigator.userAgent)?'My iPhone / iPad':'My browser',{max:80});label.oninput=()=>{};
  button('Prepare this device',async()=>{try{client.check();await stage2PreparePush();client.check();message('Device prepared. Select Allow notifications on this device.');}catch(e){fail(e);}},device);
  button('Allow notifications on this device',async()=>{
   if(busy||!keepDraft())return;dirty=false;
   if(!stage2PushRegistration){message('Select Prepare this device first.',true);return;}
   if(!h?.push_ready||!h.vapid_public){message('Configure push on the server first.',true);return;}
   // Permission request happens directly in the tap handler, after registration is ready.
   const permissionPromise=Notification.requestPermission();setBusy(true);
   try{if(await permissionPromise!=='granted')throw Error('Notification permission was not granted. Change it in device/browser settings, or use email.');client.check();
    const manager=stage2PushRegistration.pushManager;let sub=await manager.getSubscription();
    if(sub?.options?.applicationServerKey&&btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')!==h.vapid_public)throw Error('The server push key changed. Reset push on this device, then reconnect.');
    if(!sub)sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:stage2PushKey(h.vapid_public)});
    client.check();deviceRequest??=CompanionClient.operation('notify_subscribe',{companionId:selected,label:label.value.trim()||'My device',subscription:sub.toJSON()});
    await client.call(deviceRequest);deviceRequest=null;await load(selected);mode='notifications';render();message('Push device connected. Enable phone / browser updates, save, then send a test.');
   }catch(e){fail(e);}finally{setBusy(false);}
  },device,'cp-primary');
  button('Reset push on this device',()=>navigate(async()=>{client.check();const reg=stage2PushRegistration||await navigator.serviceWorker?.getRegistration(new URL('./companion-service-worker.js',location.href));const sub=await reg?.pushManager.getSubscription();if(sub)await sub.unsubscribe();deviceRequest=null;message('Local push subscription reset. Remove the old named device below, then allow notifications again.');}),device);
  for(const d of noticeData.devices){const row=el('div',undefined,'cp-record');row.append(el('p',d.label+' · '+(d.active?'connected':'inactive')+(d.error?' · '+d.error:'')));if(d.active)button('Remove '+d.label,()=>navigate(async()=>{await client.call(CompanionClient.operation('notify_revoke',{companionId:selected,deviceId:d.id}));await load(selected);mode='notifications';render();message('Device removed from all companion alerts for this account.');}),row);device.append(row);}content.append(device);
  button('Send test notification',()=>navigate(async()=>{await client.call(CompanionClient.operation('notify_test',{companionId:selected}));await load(selected);mode='notifications';render();message('Test queued. Quiet hours apply; delivery history updates when refreshed.');}),content,'cp-primary');
  button('Refresh delivery history',()=>navigate(async()=>{await load(selected);mode='notifications';render();}),content);
  content.append(el('h4','Recent delivery attempts'),el('p','Accepted means the provider accepted the request; it does not prove inbox delivery or phone display. Opened means you opened the linked briefing. An unknown result is kept visible and is not blindly resent.','cp-muted'));
  for(const n of noticeData.notices){const row=el('article',undefined,'cp-record');row.append(el('p',n.channel+' · '+n.kind+' · '+n.state+(n.ack_at?' · opened':'')),el('p',new Date(n.created_at).toLocaleString()+' · attempts '+n.attempts,'cp-muted'));if(n.state==='queued')row.append(el('p','Eligible after '+new Date(n.available_at).toLocaleString()));if(n.error)row.append(el('p',n.error));if(n.run_id)button('Open linked briefing',()=>navigate(()=>openBriefing(n.run_id)),row);content.append(row);}
 }
 function renderRuns(){
  if(!workData){content.append(el('p','Stage B backend setup is needed.'));return;}
  content.append(el('p','Most recent 30 sessions. Briefings use saved records only; they are not independently verified legal research.','cp-muted'));
  for(const run of workData.runs||[]){const section=el('article',undefined,'cp-record');if(run.targetId)section.append(el('p','Scope: '+(snapshot.records.find(r=>r.id===run.targetId)?.payload.title||run.targetId),'cp-muted'));section.append(el('h4',(run.weekStart?'Weekly review · ':run.dailyReview?'Daily review · ':run.automatic?'Automatic · ':'')+run.state+' · '+new Date(run.created_at).toLocaleString()));
   section.append(el('p','AI: '+(run.providerProfile?run.providerProfile+' · ':'')+(run.model||'not called')+' · '+(run.charged_cents===null?'Reserved/uncertain: $'+(run.reservation_cents/100).toFixed(2):'Estimated model cost: $'+(run.charged_cents/100).toFixed(2)),'cp-muted'));
   if(run.checkpoint?.summary)section.append(el('p',run.checkpoint.summary,'cp-prose'));if(run.error)section.append(el('p',run.error,'cp-prose'));
   if(run.checkpoint?.handover){const details=el('details');details.append(el('summary','Next-session handover'),el('p',run.checkpoint.handover,'cp-prose'));section.append(details);}
   if(['queued','generating','checkpointed'].includes(run.state))button('Cancel session',()=>navigate(async()=>{await client.call(CompanionClient.operation('work_cancel',{companionId:selected,runId:run.id}));await load(selected);}),section);
   content.append(section);
  }
  if(!workData.runs?.length)content.append(el('p','No sessions yet. Configure Work routine, then Run now.'));
 }
 async function loadHistory(before){setBusy(true);message('Loading history…');try{const data=await client.history(selected,before);historyEvents=before?[...historyEvents,...data.events]:data.events;historyBefore=data.nextBefore;render();message('History records owner and worker changes. Work history contains session briefings and failures.');}finally{setBusy(false);}}
 function renderHistory(){
  content.append(el('p','Previous instructions, answers and record versions are retained here.','cp-muted'));
  for(const event of historyEvents){const details=el('details',undefined,'cp-record'),summary=el('summary',event.kind+' · '+new Date(event.created_at).toLocaleString()+' · '+event.actor),pre=el('pre',JSON.stringify({before:event.before_value,after:event.after_value},null,2));details.append(summary,pre);content.append(details);}
  if(!historyEvents.length)content.append(el('p','No history yet.'));if(historyBefore)button('Load older history',()=>loadHistory(historyBefore).catch(fail),content);
 }
 function download(){const blob=new Blob([JSON.stringify({format:'personal-os-companion-stage-b',exportedAt:new Date().toISOString(),...snapshot,work:workData},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='personal-os-companion-snapshot.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Snapshot downloaded. History is retained separately on the backend; see the Stage A backup guide.');}
 stage2Workspaces.mount(workspaceId,backdrop,{label:link?.name||'New companion',close:()=>finish(),state:()=>({dirty,busy,error:!!pending&&!busy})});
 close.focus();load(link?.companionId).then(async ok=>{if(!ok)return;const entry=stage2Workspaces.entries.get(workspaceId);if(entry&&snapshot){entry.label=snapshot.companion.config.name;entry.tab.setAttribute('aria-label',entry.label);entry.tab.querySelector('.pos-tab-label').textContent=entry.label;}if(!link){editConfig();return;}if(selected!==link.companionId){message('This notification belongs to a different account or an unavailable companion.',true);return;}if(link.runId){await openBriefing(link.runId);}else{mode='plan';render();}}).catch(fail);
}
