/* Portal into one registered workspace; no second Daily app, timer or sync loop. */
/* A goal's editor (its ✎) opens over the page in a portal on the body (v0.9.117). The bundle called a
 * global ReactDOM, which the single-file build never defines (react-dom is this module's m()), so the
 * ✎ took the whole app down to its error screen; inside the goal card the short name m is the card's
 * own state, so the card reaches react-dom through this name. */
function stage2CreatePortal(node,container){return m().createPortal(node,container);}
function stage2OpenGoals(){const entry=stage2EnsureGoals();window.dispatchEvent(new Event('pos:goals-open'));stage2Workspaces.select('goals');return entry;}
function stage2EnsureGoals(){
 const existing=stage2Workspaces.entries.get('goals');if(existing)return existing;
 const content=document.createElement('div');content.id='pos-goals-content';content.setAttribute('role','region');content.setAttribute('aria-label','Goals and reflections');
 const baselines=new Map(),value=node=>node.type==='checkbox'||node.type==='radio'?node.checked:node.value;
 const dirty=()=>[...baselines].some(([node,initial])=>content.contains(node)&&value(node)!==initial);
 const remember=event=>{const node=event.target;if(node.matches?.('input,textarea,select')&&!baselines.has(node))baselines.set(node,value(node));};
 let ownsDraft=false;
 let recovered=structuredClone(stage2Session.state.goalsFormFields||null),recoveredHistory=structuredClone(stage2Session.state.goalsRecoveredFields||[]);
 if(recovered?.fields?.length||recoveredHistory.length){const details=document.createElement('details');details.className='pos-recovered-goals';const summary=document.createElement('summary');summary.textContent='Recovered unfinished Goals writing';const pre=document.createElement('pre');pre.style.whiteSpace='pre-wrap';pre.style.font='inherit';pre.textContent=PersonalOSUpdateBackups.writing({goalsFormFields:recovered,goalsRecoveredFields:recoveredHistory});const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='pos-tool';dismiss.textContent='Dismiss recovered fields';dismiss.onclick=()=>{if(!confirm('Remove these recovered field copies? Saved goals and reflections stay unchanged.'))return;stage2Session.set('goalsRecoveredFields',[]);if(!ownsDraft)stage2Session.set('goalsFormFields',null);recovered=null;recoveredHistory=[];details.remove();};details.append(summary,pre,dismiss);content.append(details);}
 const persist=()=>{if(!ownsDraft){ownsDraft=true;if(recovered?.fields?.length)stage2Session.set('goalsRecoveredFields',[...recoveredHistory,recovered]);}const fields=[...baselines].filter(([node,initial])=>content.contains(node)&&value(node)!==initial&&node.type!=='password'&&node.type!=='file').map(([node,initial],index)=>({index,label:node.getAttribute('aria-label')||node.placeholder||node.title||node.tagName.toLowerCase(),type:node.type||node.tagName.toLowerCase(),value:value(node),initial}));stage2Session.set('goalsFormFields',fields.length?{view:stage2Session.state.goalsView||'reflections',capturedAt:new Date().toISOString(),fields}:null);};
 content.addEventListener('focusin',remember,true);content.addEventListener('beforeinput',remember,true);content.addEventListener('input',()=>{persist();stage2Workspaces.update();});content.addEventListener('change',()=>{persist();stage2Workspaces.update();});
 const unload=event=>{if(dirty()){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',unload);
 let observer;
 const entry=stage2Workspaces.mount('goals',content,{label:'Goals & reflections',content,guardLocalSave:true,state:()=>({dirty:dirty(),busy:stage2Repository.pending,error:!!stage2Repository.error}),close:async()=>{
  if(dirty()&&!confirm('Goals & reflections has unsaved form changes. Close this tab and discard them?'))return;
  await stage2Repository.flush();if(ownsDraft)stage2Session.set('goalsFormFields',null);observer?.disconnect();window.removeEventListener('beforeunload',unload);window.dispatchEvent(new Event('pos:goals-close'));stage2Workspaces.remove('goals');
 }});
 observer=new MutationObserver(()=>{for(const node of baselines.keys())if(!content.contains(node))baselines.delete(node);if(ownsDraft&&!dirty()){const savedDraft=stage2Session.state.goalsFormFields;stage2Repository.flush().then(()=>{if(stage2Session.valid()&&stage2Session.state.goalsFormFields===savedDraft&&!dirty())stage2Session.set('goalsFormFields',null);}).catch(()=>{});}stage2Workspaces.update();});observer.observe(content,{childList:true,subtree:true});
 return entry;
}
function Stage2GoalsPortal(){
 const [container,setContainer]=g.useState(()=>stage2Workspaces.entries.get('goals')?.content||null);
 g.useLayoutEffect(()=>{
  const open=()=>setContainer(stage2EnsureGoals().content),close=()=>setContainer(null);
  window.addEventListener('pos:goals-open',open);window.addEventListener('pos:goals-close',close);
  if(stage2Session.state.tabs.includes('goals')||stage2Workspaces.has('goals'))open();
  return()=>{window.removeEventListener('pos:goals-open',open);window.removeEventListener('pos:goals-close',close);};
 },[]);
 return container?m().createPortal(g.createElement(tn,null,g.createElement(Pr,null)),container):null;
}
