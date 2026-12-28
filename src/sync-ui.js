let stage2Sync;
function stage2OpenSync(){
 const existing=document.querySelector('[aria-label="Cloud sync"][role="dialog"]');if(existing){existing.focus();return;}
 const backdrop=document.createElement('div');backdrop.className='migration-backdrop';
 const panel=document.createElement('section');panel.className='migration-dialog';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Cloud sync');backdrop.append(panel);document.body.append(backdrop);
 const title=document.createElement('h2');title.textContent='Cloud sync';panel.append(title);
 const close=document.createElement('button');close.textContent='Close';close.onclick=()=>{unsubscribe();backdrop.remove();};panel.append(close);
 const status=document.createElement('p');status.setAttribute('role','status');panel.append(status);
 const content=document.createElement('div');panel.append(content);
 let busy=false,backupRevision=null;
 function paragraph(text){const p=document.createElement('p');p.textContent=text;content.append(p);return p;}
 function field(label,type,value=''){const wrapper=document.createElement('label'),span=document.createElement('span'),input=document.createElement('input');span.textContent=label+' ';input.type=type;input.value=value;input.setAttribute('aria-label',label);wrapper.append(span,input);const p=document.createElement('p');p.append(wrapper);content.append(p);return input;}
 function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{if(busy)return;busy=true;content.querySelectorAll('button').forEach(x=>x.disabled=true);status.textContent='Working…';try{await fn();await render();}catch(error){status.textContent=error.message;}finally{busy=false;content.querySelectorAll('button').forEach(x=>x.disabled=false);}};content.append(b);return b;}
 async function render(){
  content.replaceChildren();status.textContent=stage2Sync.error?.message||stage2Sync.status;
  const transport=stage2Sync.transport,context=await stage2Repository.context();
  if(!transport.config){
   paragraph('Connect your private Supabase project. The project must first have the supplied backend migration and your owner account enabled.');
   const url=field('Project URL','url'),key=field('Publishable key','text');
   button('Save backend connection',()=>transport.configure(url.value.trim(),key.value.trim()));return;
  }
  if(!transport.session){
   paragraph('Sign in with the account enabled for this project. Local editing remains available when signed out.');
   const email=field('Email','email'),password=field('Password','password');password.autocomplete='current-password';
   button('Sign in',async()=>{try{await transport.signIn(email.value.trim(),password.value);await stage2Sync.sync();}finally{password.value='';}});return;
  }
  paragraph('Signed in as '+transport.session.user.email);
  if(!context.state?.remoteWorkspaceId){
   paragraph('This copy is saved only on this device. Enable cloud sync to create a new cloud workspace from it; this does not replace an older cloud workspace. On other devices, open this same cloud workspace.');
   button('Download local backup',async()=>{const bundle=await new Stage2Migration(stage2Repository).prepareExport(true);Lr(bundle.bytes,'personal-os-before-cloud.zip','application/zip');backupRevision=stage2Repository.info().revision;});
   const label=field('Workspace name','text',stage2Repository.info().label);
   button('Enable cloud sync for this copy',async()=>{if(backupRevision!==stage2Repository.info().revision)throw Error('Download a current local backup before initializing the cloud.');await stage2Sync.seed(label.value.trim()||'Personal OS');});
   const result=await stage2Sync.list();
   result.workspaces=result.workspaces.filter(w=>!w.archivedAt);if(result.workspaces.length){paragraph('Available synced workspaces: opening one creates a separate local workspace and preserves the current one.');
    for(const w of result.workspaces){const p=paragraph(w.label);if(w.seeded)button('Open '+w.label,async()=>{await stage2Sync.join(w.id);window.location.reload();});}
   }
  }else{
   paragraph('This device syncs: '+stage2Repository.info().label+(stage2Sync.lastChangeAt?' · last change '+new Date(stage2Sync.lastChangeAt).toLocaleString():''));
   paragraph('Last successful check: '+(context.state.lastCheck?new Date(context.state.lastCheck).toLocaleString():'not yet completed'));
   /* Another cloud workspace of yours changed more recently than this one: a device moved. Follow it here
      once, or let this device always follow the most recently changed workspace. */
   const following=await stage2Sync.following();
   if(stage2Sync.elsewhere){const e=stage2Sync.elsewhere,notice=paragraph('Another device is working in "'+e.label+'" (last change '+new Date(e.lastChangeAt).toLocaleString()+'), more recently than this workspace.');notice.className='sync-elsewhere';notice.setAttribute('role','alert');
    button('Open '+e.label+' on this device',async()=>{if(await stage2Sync.open(e.id))window.location.reload();});}
   const follow=document.createElement('label'),followBox=document.createElement('input');followBox.type='checkbox';followBox.checked=following;followBox.setAttribute('aria-label','Always follow the most recently changed workspace on this device');follow.append(followBox,document.createTextNode(' Always follow the most recently changed cloud workspace on this device (switches by itself once local changes are uploaded)'));const followP=document.createElement('p');followP.append(follow);content.append(followP);
   followBox.onchange=async()=>{try{await stage2Sync.setFollowing(followBox.checked);if(followBox.checked&&stage2Sync.elsewhere)await stage2Sync.followIfAsked();}catch(error){status.textContent=error.message;}};
   const pending=stage2Repository.differences(context.base).length;paragraph(pending+' local record changes pending.');
   if(pending>1000)paragraph('Automatic sync is paused because more than 1,000 records changed together. Downloading a backup preserves your data but does not clear this pause. To restore a trusted backup, open Data & migration → Upload backup. It opens a separate local copy; it does not overwrite this cloud workspace.');
   button('Sync now',()=>stage2Sync.sync());
   const elsewhere=(await stage2Sync.list()).workspaces.filter(w=>w.seeded&&w.id!==context.state.remoteWorkspaceId),others=elsewhere.filter(w=>!w.archivedAt),backups=elsewhere.filter(w=>w.archivedAt);
   /* Backups are for a computer: a phone neither opens nor lists them (v0.9.162). */
   const phone=matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<820;
   const act=(parent,label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{if(busy)return;busy=true;status.textContent='Working…';try{await fn();await render();}catch(error){status.textContent=error.message;}finally{busy=false;}};parent.append(b);};
   if(backups.length&&!phone){const list=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Backups ('+backups.length+')';list.append(summary);const note=document.createElement('p');note.textContent='Older copies. No device works in them. Download one to keep it on this computer; Data & migration can open the file.';list.append(note);content.append(list);
    for(const w of backups){const p=document.createElement('p');p.textContent=w.label+(w.lastChangeAt?' · last change '+new Date(w.lastChangeAt).toLocaleString():'');list.append(p);
     act(list,'Download '+w.label,async()=>Lr(await stage2Sync.backupFile(w.id),'personal-os-backup-'+w.label.replace(/[^\w.-]+/g,'_')+'.zip','application/zip'));act(list,'Use '+w.label+' again',()=>stage2Sync.setBackup(w.id,false));}}
   if(others.length){const list=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Other cloud workspaces ('+others.length+')';list.append(summary);const note=document.createElement('p');note.textContent='Opening one switches this device to it; the current local copy is kept and can be opened again the same way.';list.append(note);content.append(list);
    for(const w of others.sort((a,b)=>String(b.lastChangeAt||'').localeCompare(String(a.lastChangeAt||'')))){const p=document.createElement('p');p.textContent=w.label+(w.lastChangeAt?' · last change '+new Date(w.lastChangeAt).toLocaleString():' · no change recorded yet');list.append(p);
     const b=document.createElement('button');b.textContent='Open '+w.label;b.onclick=async()=>{if(busy)return;busy=true;status.textContent='Working…';try{if(await stage2Sync.open(w.id))window.location.reload();}catch(error){status.textContent=error.message;}finally{busy=false;}};list.append(b);
     if(!phone)act(list,'Make '+w.label+' a backup',async()=>{if(confirm('Make "'+w.label+'" a backup? Any device on it will move to the live workspace. Nothing is deleted.'))await stage2Sync.setBackup(w.id,true);});}}
   for(const savedConflict of context.conflicts){
    const conflict={...savedConflict,local:stage2Repository.accountRows().get(savedConflict.identity)||null};
    const section=document.createElement('section');section.className='sync-conflict';content.append(section);const heading=document.createElement('h3');heading.textContent=JSON.parse(conflict.identity)[0]+' · '+JSON.parse(conflict.identity)[1];section.append(heading);
    const explain=document.createElement('p');explain.textContent=conflict.relationshipError||'Both versions are preserved. Choose a version or edit a combined one.';section.append(explain);
    for(const [label,value] of [['Before both edits',conflict.base],['This device',conflict.local],['Synced version',conflict.remote]]){
     const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent=label;pre.textContent=JSON.stringify(value?.payload??null,null,2);details.append(summary,pre);section.append(details);
    }
    const editor=document.createElement('textarea');editor.setAttribute('aria-label','Combined record '+JSON.parse(conflict.identity)[1]);editor.value=JSON.stringify(conflict.local||conflict.remote,null,2);editor.rows=8;editor.style.width='100%';
    const advanced=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Edit a combined record';advanced.append(summary,editor);section.append(advanced);
    for(const [label,choice] of [['Use this device','local'],['Use synced version','remote'],['Save combined version','combined']]){
     const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{if(busy)return;busy=true;try{await stage2Repository.resolve(conflict.identity,choice,choice==='combined'?JSON.parse(editor.value):undefined,conflict.revision);stage2Sync.error=null;stage2Sync.status='Changes pending';await stage2Sync.sync();await render();}catch(e){status.textContent=e.message;}finally{busy=false;}};section.append(b);
    }
   }
  }
  const account=document.createElement('details'),accountLabel=document.createElement('summary');accountLabel.textContent='Account';account.append(accountLabel);content.append(account);
  const signOut=button('Sign out',async()=>{if(stage2Sync.running)throw Error('Wait for the current sync to finish before signing out.');await transport.signOut();stage2Sync.status='Sign in required';stage2Sync.emit();});account.append(signOut);
 }
 const unsubscribe=stage2Sync.subscribe(()=>{status.textContent=stage2Sync.error?.message||stage2Sync.status;});
 render().catch(e=>{status.textContent=e.message;});
}
