/* Local release backups. GitHub never receives browser data or credentials. */
const stage2AppVersion='__PERSONAL_OS_VERSION__';
const stage2AppBuild='__PERSONAL_OS_BUILD__';
let stage2UpdateBackups=null;
/* Bump when a release changes how data is stored (a new collection, a new record shape, or a
   migration the app depends on). Such releases always download an update backup once. */
const stage2DataFormat=1;
class PersonalOSUpdateBackups {
 constructor(repository,{existing=true,version=stage2AppVersion}={}){this.repository=repository;this.workspace=repository.info().id;this.version=version;this.build=stage2AppBuild;this.existing=existing;this.key='pos:update-backups:'+this.workspace;this.started=false;this.busy=false;this.message='';this.error=null;this.available=null;this.startup=null;try{this.startup=this.capture();}catch(error){this.error=error;this.message='The update backup could not be prepared. Your current data has not been cleared.';}}
 valid(){return this.repository.info().id===this.workspace;}
 capture(){stage2Session?.capture();return {capturedAt:new Date().toISOString(),snapshot:Ht(this.repository.snapshot()).snapshot,drafts:Ht(structuredClone(stage2Session?.state||{})).snapshot};}
 async start(){if(this.started||!this.valid())return;this.started=true;this.history=(await this.repository.get('meta',this.key))?.value||{requested:{}};this.history.requested||={};
  if(this.existing&&(this.history.lastSeenVersion!==this.version||this.history.lastSeenBuild!==this.build)){
   /* The download exists to protect data that lives only in this browser. When everything is
      already in the cloud workspace, a download on every release is noise, so it is skipped. */
   const formatChanged=(this.history.lastSeenDataFormat??1)!==stage2DataFormat,cloud=await this.cloudSafe();
   if(formatChanged||!cloud.safe){if(await this.request('after-update',this.version,{capture:this.startup})){this.history.lastSeenDataFormat=stage2DataFormat;try{await this.repository.put('meta',{key:this.key,value:this.history});}catch{}}
    if(!formatChanged)this.message+=' (Downloaded because '+cloud.reason+'.)';else this.message+=' (This release changes how data is stored.)';}
   else{this.history.lastSeenVersion=this.version;this.history.lastSeenBuild=this.build;this.history.lastSeenDataFormat=stage2DataFormat;await this.repository.put('meta',{key:this.key,value:this.history});
    this.message='Updated to v'+this.version+'. Your data is in your cloud workspace'+(cloud.last?' (synced '+new Date(cloud.last).toLocaleString()+')':'')+', so no backup download was needed.';this.skipped=true;this.render();}
  }else{if(!this.existing){this.history.lastSeenVersion=this.version;this.history.lastSeenBuild=this.build;await this.repository.put('meta',{key:this.key,value:this.history});}if(this.history.requested[this.version]){this.message='An update backup was requested for v'+this.version+'. Check your browser’s Downloads.';this.render();}}
  this.check();this.timer=setInterval(()=>{if(document.visibilityState!=='hidden')this.check();},60000);window.addEventListener('focus',()=>this.check());document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')this.check();});
 }
 static writing(drafts){const out=['UNFINISHED PERSONAL OS WRITING','Drafts are separate from saved schedule records. Copy these passages back into their editors if needed.',''];
  for(const draft of Object.values(drafts?.forms||{})){const v=draft.values||{};out.push('ACTIVITY '+draft.date+' · '+(v.activity?.label||draft.id));for(const [label,value] of [['Relationship/person notes',v.personNote],['Quick note',v.note]])if(value)out.push(label+':\n'+value);out.push('Form fields: '+JSON.stringify(v),'');}
  if(drafts?.activity?.html)out.push('ACTIVITY LONG NOTES · '+drafts.activity.id,reviewPlain(drafts.activity.html),'');
  if(drafts?.reviewDraft)out.push('REVIEW · '+(drafts.reviewDraft.title||drafts.reviewDraft.id),reviewPlain(drafts.reviewDraft.html),'');
  for(const draft of [...(drafts?.goalsRecoveredFields||[]),...(drafts?.goalsFormFields?[drafts.goalsFormFields]:[])]){out.push('GOALS & REFLECTIONS · '+draft.view+' · '+draft.capturedAt);for(const field of draft.fields||[])out.push((field.label||'Field '+field.index)+':\n'+String(field.value));out.push('');}
  return out.join('\n');
 }
 async make(capture,reason,target){const {snapshot,drafts,capturedAt}=capture,info={format:'personal-os-update-backup',version:1,workspaceId:this.workspace,appVersion:this.version,appBuild:this.build,targetVersion:target,reason,capturedAt,scope:'Current local workspace and local drafts; companion server records and login credentials are not included.'};
  try{const portable=await Jt(snapshot,this.workspace,true),files=It(portable.bytes),manifest=JSON.parse(kt(files['manifest.json']));
   files['unfinished-drafts.json']=Ot(JSON.stringify(drafts,null,2));files['unfinished-writing.txt']=Ot(PersonalOSUpdateBackups.writing(drafts));files['update-backup.json']=Ot(JSON.stringify(info,null,2));
   files['BACKUP_README.txt']=Ot('Saved records: import this ZIP through Data & migration. Import opens a separate workspace.\nUnfinished writing: read unfinished-writing.txt; full local draft fields are in unfinished-drafts.json. These extra drafts are not automatically applied by the normal workspace importer.\nThe browser cannot confirm that a requested download reached your disk. Check Downloads.\n');
   const checkpoint=(await this.repository.get('meta','pos:before-update:'+this.workspace))?.value;
   if(checkpoint?.targetVersion===target)files['previous-version-snapshot.json']=Ot(JSON.stringify(checkpoint,null,2));
   for(const [name,bytes] of Object.entries(files))if(name!=='manifest.json')manifest.checksums[name]=await zt(kt(bytes));
   manifest.updateBackup=info;files['manifest.json']=Ot(JSON.stringify(manifest,null,2));if(Object.values(files).reduce((total,bytes)=>total+bytes.length,0)>32*1024*1024)throw Error('The combined backup exceeds the portable importer size limit; a complete recovery JSON is provided instead.');const bytes=Ft(files,{level:6});if(bytes.length>32*1024*1024)throw Error('The backup exceeds the portable importer size limit.');return {bytes,extension:'zip',type:'application/zip'};
  }catch(error){return {bytes:Ot(JSON.stringify({format:'personal-os-browser-export',version:1,sourceId:this.workspace,values:snapshot,warnings:['Portable ZIP validation failed: '+error.message],unfinishedDrafts:drafts,unfinishedWriting:PersonalOSUpdateBackups.writing(drafts),updateBackup:info},null,2)),extension:'json',type:'application/json',fallback:error.message};}
 }
 async request(reason='manual',target=this.version,{capture=null}={}){if(!this.valid()||this.busy)return false;this.busy=true;this.error=null;this.message='Preparing an update backup…';this.render();
  try{const captured=capture||this.capture();try{await this.repository.flush();}catch{/* The current projection is still included in the recovery file. */}
   const file=await this.make(captured,reason,target);if(!this.valid())throw Error('The workspace changed while preparing the backup.');
   const nextURL=URL.createObjectURL(new Blob([file.bytes],{type:file.type}));if(this.url)URL.revokeObjectURL(this.url);this.filename='Personal_OS_'+captured.capturedAt.replace(/[:.]/g,'-')+'_v'+target+'_'+reason+'.'+file.extension;this.url=nextURL;
   const anchor=document.createElement('a');anchor.href=this.url;anchor.download=this.filename;document.body.append(anchor);anchor.click();anchor.remove();
   this.history||={requested:{}};this.history.requested||={};this.history.requested[target]={requestedAt:new Date().toISOString(),filename:this.filename,reason,fromVersion:this.version};if(target===this.version){this.history.lastSeenVersion=this.version;this.history.lastSeenBuild=this.build;}const versions=Object.keys(this.history.requested);for(const version of versions.slice(0,-12))delete this.history.requested[version];
   try{await this.repository.put('meta',{key:this.key,value:this.history});}catch(error){this.error=Error('The download was requested, but its version marker could not be saved. '+error.message);}
   this.message=(file.fallback?'Recovery JSON download requested. ':'Update backup download requested. ')+'Check your browser’s Downloads.';return true;
  }catch(error){this.error=error;this.message='The update backup could not be prepared. Your current data has not been cleared.';return false;}finally{this.busy=false;this.render();}
 }
 async check(){if(!this.valid()||this.checking||location.protocol==='file:')return;this.checking=true;try{const url=new URL('release.json',location.href);url.hash='';url.search='';const response=await fetch(url,{cache:'no-store',credentials:'same-origin'});if(!response.ok)return;const release=await response.json();if(release.build!=null&&(typeof release.build!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(release.build)))return;if(release.app!=='personal-os'||!/^\d+\.\d+\.\d+$/.test(release.version)||(release.version===this.version&&(!release.build||release.build===this.build))||(release.version===this.available&&release.build===this.availableBuild))return;
   const captured=this.capture();await this.repository.put('meta',{key:'pos:before-update:'+this.workspace,value:{...captured,sourceVersion:this.version,targetVersion:release.version,targetBuild:release.build||null}});this.available=release.version;this.availableBuild=release.build||null;this.render();
  }catch{/* Offline operation does not prevent local work or a manual backup. */}finally{this.checking=false;}}
 /* Data is safe without a download when this copy is linked to a cloud workspace, signed in,
    the last sync did not fail, and no local change is waiting to sync. */
 async cloudSafe(){try{const sync=stage2Sync;if(!sync?.transport?.session)return {safe:false,reason:'Cloud sync is not signed in'};
   const context=await this.repository.context();if(!context.state?.remoteWorkspaceId)return {safe:false,reason:'this copy is not linked to a cloud workspace'};
   if(sync.error)return {safe:false,reason:'the last sync did not succeed'};
   const pending=this.repository.differences(context.base).length;if(pending)return {safe:false,reason:pending+' change'+(pending===1?' is':'s are')+' not yet synced'};
   return {safe:true,last:context.state.lastCheck||null};}catch{return {safe:false,reason:'the sync status could not be checked'};}}
 async backupAndRefresh(){const cloud=await this.cloudSafe();if(cloud.safe){location.reload();return;}if(await this.request('before-refresh',this.available||this.version))location.reload();}
 render(){const chrome=document.getElementById('pos-update-backup-settings');if(!chrome)return;if(!this.node){this.node=document.createElement('details');this.node.open=!!stage2Session?.state.updateBackupExpanded;this.node.addEventListener('toggle',()=>stage2Session?.set('updateBackupExpanded',this.node.open));this.node.className='pos-update-backup';this.node.setAttribute('aria-label','Update backup');this.node.setAttribute('role','status');}if(this.node.parentNode!==chrome)chrome.append(this.node);this.node.replaceChildren();if(this.error)this.node.open=true;const summary=document.createElement('summary');summary.textContent=this.error?'Update backup needs attention':this.available?'Update available · v'+this.available:this.busy?'Preparing update backup…':this.skipped?'Updated · v'+this.version+' · data safe in the cloud':'Update backup · v'+this.version+' · download requested';this.node.append(summary);const body=document.createElement('div');body.className='pos-update-backup-actions';this.node.append(body);
  const text=document.createElement('span');text.textContent=(this.available?'Version '+this.available+' is available. ':'')+(this.error?this.error.message:this.message);body.append(text);this.node.dataset.error=String(!!this.error);
  if(this.url){const link=document.createElement('a');link.href=this.url;link.download=this.filename;link.className='pos-tool';link.textContent='Download this backup';body.append(link);}
  const fresh=document.createElement('button');fresh.type='button';fresh.className='pos-tool';fresh.textContent=this.error?'Retry update backup':'Create fresh backup';fresh.disabled=this.busy;fresh.onclick=()=>this.request();body.append(fresh);
  if(this.available){const reload=document.createElement('button');reload.type='button';reload.className='pos-tool';reload.textContent='Update now';reload.title='Downloads a backup first only if your data is not safely in the cloud';reload.disabled=this.busy;reload.onclick=()=>this.backupAndRefresh();body.append(reload);}
 }
}
