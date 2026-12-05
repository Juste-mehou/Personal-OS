/* Integration boundary for the supplied Stage 1 build. Symbols below are the
 * inherited mapper/validator/application functions, not vendor internals. */
const stage2Hooks = {
  sanitize: Ht,
  records: Gt,
  scope: key => x(key)?.scope,
  validate(data) {
    const errors = Xt(data).filter(issue=>issue.code!=='legacy-invalid-duration');
    if (errors.length) throw new Error(errors[0].message);
  },
  validateTransition: L,
  equivalent(a,b) {
    const strip = value => Object.fromEntries(Object.entries(value).filter(([key])=>x(key)?.scope!=='derived'));
    return Rt(strip(a)) === Rt(strip(b));
  },
  onBlocked() {document.getElementById('stage2-status').textContent='Close other Personal OS tabs to finish opening the local database.';}
};
let stage2Repository;
function stage2DownloadUnsaved() {
  const data=Ht(stage2Repository.snapshot()).snapshot;
  Lr(JSON.stringify({format:'personal-os-browser-export',version:1,sourceId:stage2Repository.info().id,
    values:data,warnings:['Recovery export includes changes not yet saved to the database. Import through Data & migration.']},null,2),
    'personal-os-unsaved-recovery.json','application/json');
}
// A save under way is shown only once it has lasted STAGE2_PENDING_SHOWN_AFTER (session.js; v0.9.120):
// a routine save takes 10-50 ms, so the line and its dot would flash yellow and settle before they could
// be read. Saved and errors show at once. What is shown is always true: until the wait is over the line
// keeps the last settled state, and the browser's unload guard protects the save meanwhile.
let stage2StatusWait=null;
function stage2Status() {
  const repository=stage2Repository, status=document.getElementById('stage2-status');
  const state=repository.error?'error':repository.pending?'pending':'saved';
  if(state==='pending'&&status.dataset.state!=='pending'){
    if(!stage2StatusWait)stage2StatusWait=setTimeout(()=>{stage2StatusWait=null;if(stage2Repository.pending&&!stage2Repository.error)stage2StatusRender('pending');},STAGE2_PENDING_SHOWN_AFTER);
    stage2Session?.renderStatus(status);stage2Workspaces?.update();return;
  }
  clearTimeout(stage2StatusWait);stage2StatusWait=null;
  stage2StatusRender(state);
}
function stage2StatusRender(state) {
  const repository=stage2Repository, status=document.getElementById('stage2-status');
  status.replaceChildren();
  const text=document.createElement('span');
  text.textContent=repository.error ? 'Not saved · '+repository.error.message : repository.pending ? 'Saving locally… Keep this tab open.' : 'Saved locally · '+(stage2Sync?.status||'Not connected')+(stage2Sync?.elsewhere&&stage2Sync.status==='Up to date'?' · another device moved':'');
  status.dataset.state=state; status.append(text);
  stage2Session?.renderStatus(status);
  const root=document.getElementById('root'); root.inert=!!repository.error;
  stage2Workspaces?.update();
  if (repository.error) {
    const explanation=document.createElement('p'); explanation.textContent='Your latest changes are still in this tab, but are not saved to the database. Keep the tab open and retry, or download them for recovery.';status.append(explanation);
    for(const [label,action] of [
      ['Retry save',async()=>{try{await repository.retry();}catch{}stage2Status();}],
      ['Download unsaved changes',stage2DownloadUnsaved],
      ['Reload last saved data',()=>{if(confirm('Unsaved changes will be lost unless you download them first. Reload the last saved data?')) {repository.pending=false;location.reload();}}]
    ]) {const button=document.createElement('button');button.textContent=label;button.onclick=action;status.append(button);}
  }
}
async function stage2Initialize() {
  stage2InitializeWorkspaces();
  stage2Repository=await Stage2BStore.open(stage2Hooks);
  const stage2HadExistingWorkspace=!!stage2Repository.active;
  stage2Repository.subscribe((store,change)=>{stage2Status();if(ee?.repository===stage2Repository)ee.notify(change);});
  if(!stage2Repository.active) {
    // Read the old application, never instantiate its mutating adapter.
    const activeId=localStorage.getItem('pos:stage1:active');
    let snapshot,label,source;
    if(activeId) {
      const raw=localStorage.getItem('pos:stage1:workspace:'+activeId);
      if(!raw) throw new Error('Your Stage 1 workspace could not be read. Export it from Stage 1 first.');
      const workspace=JSON.parse(raw);
      if(workspace.format!=='personal-os-stage1'||workspace.version!==1||workspace.info?.id!==activeId||!k(workspace.data)) throw new Error('The Stage 1 workspace has an unsupported format.');
      snapshot=workspace.data;label=workspace.info.label+' (Stage 2B)';source='stage1-localStorage';
    } else {
      snapshot=D(localStorage);label=Object.keys(snapshot).length?'Migrated local workspace':'New workspace';source='legacy-localStorage';
    }
    const plan=await qt(snapshot,source,activeId||'local-browser');
    if(plan.report.errors.length) throw new Error(plan.report.errors[0].message);
    await stage2Repository.createAndActivate(plan.snapshot,label,plan.fingerprint,source);
  }
  await stage2Repository.upgradeGraph();
  stage2Session=await PersonalOSEditingSession.open(stage2Repository);
  stage2UpdateBackups=new PersonalOSUpdateBackups(stage2Repository,{existing:stage2HadExistingWorkspace});
  ee=new z(stage2Repository);
  const transport=new SupabaseTransport(stage2Repository);await transport.restore();stage2Sync=new SyncCoordinator(stage2Repository,transport);stage2Sync.subscribe(stage2Status);stage2Sync.start();
  window.addEventListener('beforeunload',event=>{if(stage2Repository.pending) {event.preventDefault();event.returnValue='';}});
  stage2InstallAudioGestures();
  await stage2UpdateBackups.start().catch(error=>{stage2UpdateBackups.error=error;stage2UpdateBackups.render();});
  stage2Status();
  stage2Workspaces.ready();
  Stage2DayUndo.start();
  Stage2SpiritFrom.start();
  stage2InitNotifications();

  return ee;
}
class Stage2Migration {
  constructor(repository) {this.repository=repository;}
  async prepareExport(includeDevice=true) {await this.repository.flush();return Jt(this.repository.snapshot(),this.repository.info().id,includeDevice);}
  async activateImport(plan,label,revision) {
    await this.repository.flush();
    if(this.repository.info().revision!==revision) throw new Error('The current workspace changed during preview. Refresh the preview.');
    const checked=await qt(plan.snapshot,plan.report.sourceFormat,plan.sourceId);
    if(checked.report.errors.length) throw new Error(checked.report.errors[0].message);
    if(checked.fingerprint!==plan.fingerprint) throw new Error('The import changed after preview.');
    if(this.repository.listWorkspaces().some(w=>w.importFingerprint===plan.fingerprint)) throw new Error('This backup has already been imported. Open the saved workspace below.');
    if(this.repository.info().revision!==revision) throw new Error('The workspace changed during validation. Try again.');
    return this.repository.createAndActivate(checked.snapshot,label.trim()||'Imported workspace',plan.fingerprint);
  }
}
async function stage2Finish() {
 try {await stage2Repository.flush();const context=await stage2Repository.context();if(context.state?.remoteWorkspaceId){await stage2Sync.sync();if(stage2Sync.status!== 'Up to date'){stage2OpenSync();return;}alert('Saved locally and synced. You can close this tab.');}else alert('Saved locally. This workspace is not connected to the cloud. You can close this tab.');}
 catch {stage2OpenSync();}
}
function Stage2StorageInfo() {
  g.useEffect(()=>{stage2UpdateBackups?.render();},[]);
  const [message,setMessage]=g.useState('Keep portable backups: clearing browser data also removes this database.');
  return (0,Z.jsxs)('section',{children:[
    (0,Z.jsx)('div',{id:'pos-update-backup-settings'}),
    (0,Z.jsx)('h3',{children:'Local storage'}),
    (0,Z.jsx)('p',{children:message}),
    navigator.storage?.persist && (0,Z.jsx)('button',{onClick:async()=>{
      try {const granted=await navigator.storage.persist();setMessage(granted
        ? 'Persistent storage is enabled. Keep portable backups; manually clearing browser data still deletes saved records.'
        : 'The browser has not granted persistent storage. Local saves still work; keep portable backups.');}
      catch {setMessage('This browser could not grant persistent storage. Local saves still work; keep portable backups.');}
    },children:'Request persistent storage'})
  ]});
}

function stage2ClearGlobalUndo(){on.u=[];on.r=[];on.onchange&&on.onchange();}
