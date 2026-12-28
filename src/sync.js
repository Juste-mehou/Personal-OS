class SyncProblem extends Error{constructor(message,{status=0,delay=0,fatal=false}={}){super(message);this.status=status;this.delay=delay;this.fatal=fatal;}}
class SupabaseTransport{
 constructor(store){this.store=store;this.session=null;this.config=null;this.refreshing=null;}
 async restore(){this.config=(await this.store.get('auth','config'))?.value||null;this.session=(await this.store.get('auth','session'))?.value||null;}
 async configure(url,key){
  const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=='/')throw Error('Use the HTTPS project URL without extra paths.');
  if(key.startsWith('sb_secret_'))throw Error('Use a publishable key, never a server secret key.');
  if(!key.startsWith('sb_publishable_')){try{if(JSON.parse(atob(key.split('.')[1].replaceAll('-','+').replaceAll('_','/'))).role!=='anon')throw Error();}catch{throw Error('Use the project publishable key or legacy anon key.');}}
  const next={url:parsed.origin,key};if(this.config&&!GraphCodec.equal(next,this.config)){const context=await this.store.context();if(context.state?.remoteWorkspaceId)throw Error('This workspace is linked to another project. Open a separate local workspace before changing projects.');}
  this.config=next;await this.store.put('auth',{key:'config',value:next});
 }
 async request(path,body,token){
  if(!this.config)throw new SyncProblem('Configure the backend project first.',{fatal:true});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);let response;
  try{response=await fetch(this.config.url+path,{method:'POST',headers:{'Content-Type':'application/json',apikey:this.config.key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:controller.signal});}
  catch{throw new SyncProblem('The server could not be reached. Local work is retained.');}finally{clearTimeout(timer);}
  const data=await response.json().catch(()=>({}));
  if(!response.ok){const message=data.message||data.msg||data.error_description||'Server request failed';throw new SyncProblem(message,{status:response.status,delay:Number(response.headers.get('Retry-After')||0)*1000,fatal:response.status!==429&&response.status<500});}
  return data;
 }
 async saveSession(value){this.session=value;await this.store.put('auth',{key:'session',value});}
 async signIn(email,password){const result=await this.request('/auth/v1/token?grant_type=password',{email,password});if(!result.access_token||!result.refresh_token||!result.user?.id)throw Error('The server did not return a complete session.');await this.saveSession({...result,expires_at:Math.floor(Date.now()/1000)+result.expires_in});}
 async refresh(){if(!this.session?.refresh_token)throw new SyncProblem('Sign in to resume syncing.',{status:401,fatal:true});if(!this.refreshing)this.refreshing=this.request('/auth/v1/token?grant_type=refresh_token',{refresh_token:this.session.refresh_token}).then(r=>this.saveSession({...r,expires_at:Math.floor(Date.now()/1000)+r.expires_in})).finally(()=>{this.refreshing=null;});return this.refreshing;}
 async rpc(body){if(!this.session)throw new SyncProblem('Sign in to resume syncing.',{status:401,fatal:true});if(this.session.expires_at<Date.now()/1000+45)await this.refresh();
  try{return await this.request('/rest/v1/rpc/pos_sync_v1',{p_request:body},this.session.access_token);}catch(e){if(e.status!==401)throw e;await this.refresh();return this.request('/rest/v1/rpc/pos_sync_v1',{p_request:body},this.session.access_token);}
 }
 async signOut(){await this.store.flush();if(this.session){try{await this.request('/auth/v1/logout?scope=local',{},this.session.access_token);}catch{}}
  this.session=null;await this.store.remove('auth','session');
 }
}
class SyncCoordinator{
 constructor(store,transport){this.store=store;this.transport=transport;this.running=null;this.status='Not connected';this.error=null;this.listeners=new Set();this.timer=null;this.attempt=0;this.lastCheck=null;this.stopped=false;}
 subscribe(fn){this.listeners.add(fn);return()=>this.listeners.delete(fn);}
 emit(){for(const fn of this.listeners)fn(this);}
 async rpc(action,state,extra={}){const result=await this.transport.rpc({action,workspaceId:state.remoteWorkspaceId,deviceId:this.store.deviceId,protocolVersion:1,epoch:state.epoch,...extra});if(result.status==='epoch-changed')throw new SyncProblem('The server was restored to another history. Export local work and reconnect through a fresh workspace; pending work has been retained.',{fatal:true});return result;}
 static async hash(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');}
 async immutable(action,state,mutations){
  const operation={operationId:crypto.randomUUID(),workspaceId:state.remoteWorkspaceId,deviceId:this.store.deviceId,epoch:state.epoch,mutations};
  const operationJson=JSON.stringify(operation),record={key:this.store.info().id,action,operationJson,payloadHash:await SyncCoordinator.hash(operationJson),localRevision:this.store.info().revision};
  await this.store.put('sync_ops',record);return record;
 }
 async send(record,state){
  try{return await this.rpc(record.action,state,{operationJson:record.operationJson,payloadHash:record.payloadHash});}
  catch(error){
   if(error.status===400&&record.action==='apply'){
    // A known validation rejection was not committed by PostgreSQL. Preserve
    // the candidate versions for review, then retire that rejected immutable ID.
    const context=await this.store.context(),conflicts=new Map(context.conflicts.map(c=>[c.identity,c])),request=JSON.parse(record.operationJson);
    const group=request.mutations.map(m=>JSON.stringify([m.entityType,m.id]));
    for(const mutation of request.mutations){const identity=JSON.stringify([mutation.entityType,mutation.id]),base=context.base.get(identity);conflicts.set(identity,{identity,base:base&&!base.deleted?base.row:null,local:this.store.accountRows().get(identity)||null,remote:base&&!base.deleted?base.row:null,revision:base?.revision??null,group,relationshipError:'Server rejected this change: '+error.message});}
    await this.store.atomic(new Map(this.store.persistedRows),context.base,context.state,[...conflicts.values()],{clearOperation:true});
   }
   throw error;
  }
 }
 async list(){return this.transport.rpc({action:'list',protocolVersion:1});}
 async seed(label){
  if(this.running)throw Error('Wait for the current sync to finish.');await this.store.flush();
  const context=await this.store.context();if(context.state?.remoteWorkspaceId)return this.sync();
  const snapshot=this.store.accountRows(),remoteWorkspaceId=crypto.randomUUID();
  const created=await this.rpc('create',{remoteWorkspaceId},{label,deviceLabel:'Personal OS browser'});
  const state={key:this.store.info().id,remoteWorkspaceId,epoch:created.epoch,cursor:'0',mode:'seeding',userId:this.transport.session.user.id};
  // Persist the linkage and exact seed request before sending any record data.
  await this.store.put('sync_state',state);
  const mutations=[...snapshot.values()].map(row=>({entityType:row.entityType,id:row.id,expectedRevision:null,row}));
  await this.immutable('seed',state,mutations);return this.next();
 }
 async join(remoteWorkspaceId){
  if(this.running)throw Error('Wait for the current sync to finish.');await this.store.flush();
  const current=await this.store.context();if(current.state?.remoteWorkspaceId===remoteWorkspaceId)throw Error('This device already syncs that cloud workspace.');
  const registration=await this.rpc('register',{remoteWorkspaceId},{deviceLabel:'Personal OS browser'}),state={remoteWorkspaceId,epoch:registration.epoch,cursor:'0',mode:'joined',userId:this.transport.session.user.id};
  if(!registration.seeded)throw Error('Initialize this cloud workspace from its original device first.');
  const snapshot=await this.rpc('snapshot',state);
  if(await SyncCoordinator.hash(snapshot.recordsJson)!==snapshot.checksum)throw Error('Snapshot checksum failed. Local work was not replaced.');
  const envelopes=JSON.parse(snapshot.recordsJson),localId=this.store.info().id;
  // Joining creates a new LOCAL workspace. Existing local work remains separately
  // selectable and never silently becomes an upload to the chosen cloud workspace.
  const rows=new Map(envelopes.filter(e=>!e.deleted).map(e=>{const row=GraphCodec.local(e.row,localId);return[row.key,row];}));
  for(const row of this.store.persistedRows.values())if(row.scope!=='account')rows.set(row.key,row);
  const fingerprint='server:'+remoteWorkspaceId;
  if(this.store.listWorkspaces().some(w=>w.importFingerprint===fingerprint))throw Error('This synced workspace is already saved locally. Open it through Data & migration.');
  const data=GraphCodec.decode(rows),info=await this.store.createBootstrap(data,'Synced workspace',fingerprint,envelopes,{...state,cursor:snapshot.cursor});
  this.lastCheck=new Date().toISOString();this.status='Up to date';this.emit();return info;
 }
 /* Opening a cloud workspace on this device: the local copy already linked to it is activated; otherwise
    a new local copy is created from the cloud snapshot (join). The current local workspace is kept and
    stays selectable. Resolves to true when the page must reload to show the opened workspace. */
 async open(remoteWorkspaceId){
  if(this.running)throw Error('Wait for the current sync to finish.');await this.store.flush();
  if((await this.store.context()).state?.remoteWorkspaceId===remoteWorkspaceId)return false;
  const linked=(await this.store.all('sync_state')).find(s=>s.remoteWorkspaceId===remoteWorkspaceId&&this.store.listWorkspaces().some(w=>w.id===s.key));
  const copy=linked?.key??this.store.listWorkspaces().find(w=>w.importFingerprint==='server:'+remoteWorkspaceId)?.id;
  if(copy){await this.store.activateWorkspace(copy);return true;}
  await this.join(remoteWorkspaceId);return true;}
 /* Follow mode, per device: when another of the owner's cloud workspaces changed more recently than
    the one this device syncs, the device opens that one by itself, once everything local is uploaded
    (only from Up to date). A workspace is followed at most once per page load, so two devices cannot
    chase each other. */
 async following(){return !!(await this.store.get('meta','follow-workspaces'))?.value;}
 async setFollowing(on){if(on)await this.store.put('meta',{key:'follow-workspaces',value:true});else await this.store.remove('meta','follow-workspaces');this.emit();}
 async followIfAsked(){const target=this.elsewhere;if(!target||this.stopped||!(await this.following()))return;this.followed??=new Set();if(this.followed.has(target.id))return;this.followed.add(target.id);
  this.status='Following '+target.label;this.emit();
  setTimeout(async()=>{try{if(await this.open(target.id))window.location.reload();}catch(error){this.error=error;this.status='Could not follow';this.emit();}},0);}
 /* On a backup (migration 054) no device stays: once what it had is sent (or cannot be), it goes to the live
    workspace, whatever its follow setting. The local copy is kept. */
 leaveBackup(){const target=this.archived&&this.elsewhere;if(!target||this.stopped||this.leaving)return false;this.leaving=true;this.status='Opening '+target.label;this.emit();
  setTimeout(async()=>{try{if(await this.open(target.id))window.location.reload();}catch(error){this.leaving=false;this.error=error;this.status='Could not open '+target.label;this.emit();}},0);return true;}
 /* A cloud workspace as a file that Data & migration can import, without this device joining it. */
 async backupFile(remoteWorkspaceId){
  const registration=await this.rpc('register',{remoteWorkspaceId},{deviceLabel:'Personal OS browser'}),snapshot=await this.rpc('snapshot',{remoteWorkspaceId,epoch:registration.epoch});
  if(await SyncCoordinator.hash(snapshot.recordsJson)!==snapshot.checksum)throw Error('The backup arrived damaged. Try again.');
  const rows=new Map(JSON.parse(snapshot.recordsJson).filter(e=>!e.deleted).map(e=>{const row=GraphCodec.local(e.row,remoteWorkspaceId);return[row.key,row];}));
  return (await Jt(GraphCodec.decode(rows),remoteWorkspaceId,false)).bytes;}
 async setBackup(remoteWorkspaceId,on){return this.rpc(on?'archive':'unarchive',{remoteWorkspaceId});}
 blocked(context){const blocked=new Set(context.conflicts.map(c=>c.identity));if(!blocked.size)return blocked;let changed=true;while(changed){changed=false;for(const [identity,row] of this.store.accountRows())if(!blocked.has(identity)&&GraphCodec.links(row).some(id=>blocked.has(id))){blocked.add(identity);changed=true;}}return blocked;}
 async download(state,target){
  let cursor=state.cursor;do{
   const page=await this.rpc('pull',state,{cursor,target,limit:25});
   if(!Array.isArray(page.groups)||page.epoch!==state.epoch||BigInt(page.nextCursor)<BigInt(cursor)||BigInt(page.nextCursor)>BigInt(target))throw new SyncProblem('Invalid download page.',{fatal:true});
   for(const group of page.groups){if(BigInt(group.cursor)<=BigInt(cursor))throw Error('Server changes are out of order.');await this.store.mergeRemote(group.rows,{...state,cursor:group.cursor});cursor=group.cursor;}
   if(cursor!==page.nextCursor)throw Error('Download cursor does not match its applied transactions.');
   if(!page.hasMore)break;if(!page.groups.length)throw Error('Server did not advance the download cursor.');
  }while(true);return {...state,cursor};
 }
 async pass(){
  await this.store.flush();let context=await this.store.context(),state=context.state;
  if(!state?.remoteWorkspaceId){this.status='Not connected';return;}
  if(state.userId!==this.transport.session?.user?.id)throw new SyncProblem('Sign in to the account that owns this local workspace.',{fatal:true,status:401});
  this.status='Syncing';this.error=null;this.emit();
  await this.rpc('register',state,{deviceLabel:'Personal OS browser'});
  // Unknown-response retry comes BEFORE pulls or derivation of another command.
  if(context.operation){const receipt=await this.send(context.operation,state);await this.consume(receipt,state,context.operation);context=await this.store.context();state=context.state;}
  const status=await this.rpc('status',state);if(status.epoch!==state.epoch)throw new SyncProblem('The server history changed. Pending local work is retained; export and reconnect.',{fatal:true});
  this.elsewhere=status.elsewhere||null;this.lastChangeAt=status.lastChangeAt||null;this.archived=!!status.archived;
  if(status.protocolVersion!==1)throw new SyncProblem('A compatible app update is required to sync.',{fatal:true});
  if(!status.seeded)throw new SyncProblem('Cloud workspace needs initial setup.',{fatal:true});
  state=await this.download(state,status.head);
  // Work committed while requests are in flight is included in the next immutable
  // operation. Its expected revisions come from the last acknowledged base.
  for(let pass=0;pass<12;pass++){
   await this.store.flush();context=await this.store.context();state=context.state;
   const blocked=this.blocked(context),diff=this.store.differences(context.base).filter(m=>!blocked.has(m.identity));
   if(!diff.length)break;
   /* More than 1,000 records at once is either an accident (a bad restore) or a declared bulk change
      (an Anki import). Undeclared, sync pauses; declared, the change goes up in server-sized parts
      (at most 1,000 records and under 2 MB each; collection scaffolds first), and the declaration
      is spent once everything is acknowledged. */
   const allowance=await this.store.get('meta','bulk-allowance');
   if(diff.length>1000&&!(allowance&&diff.length<=allowance.count))throw new SyncProblem('Sync paused: more than 1,000 records changed together. A backup download does not clear this pause. Restore a trusted backup through Data & migration, or review the pending changes before syncing.',{fatal:true});
   const mutations=diff.map(m=>{const [entityType,id]=JSON.parse(m.identity);return{entityType,id,expectedRevision:m.expectedRevision,row:m.row};}).sort((a,b)=>(a.entityType==='collectionStructure'?0:1)-(b.entityType==='collectionStructure'?0:1));
   for(const part of SyncCoordinator.parts(mutations)){const record=await this.immutable('apply',state,part),receipt=await this.send(record,state);await this.consume(receipt,state,record);context=await this.store.context();state=context.state;}
   if(allowance&&diff.length>1000)await this.store.remove('meta','bulk-allowance');
  }
  const head=await this.rpc('status',state);state=await this.download((await this.store.context()).state,head.head);
  await this.store.flush();context=await this.store.context();const pending=this.store.differences(context.base);
  if(!pending.length&&!context.conflicts.length&&!context.operation){await this.store.touch({...context.state,lastCheck:new Date().toISOString()},{clearJournals:true});this.status='Up to date';this.lastCheck=new Date().toISOString();}
  else this.status=context.conflicts.length?'Conflicts need review':'Changes pending';
  if(!this.leaveBackup()&&this.status==='Up to date'&&this.elsewhere)await this.followIfAsked();
  this.attempt=0;this.emit();
 }
 async consume(receipt,state,record){
  if(receipt.epoch!==state.epoch||!['accepted','conflict'].includes(receipt.status))throw new SyncProblem('Unexpected server receipt.',{fatal:true});
  if(receipt.status==='accepted'){
   if(record.action==='seed')state={...state,mode:'seeded'};
   // Do not advance the DOWNLOAD cursor on an upload receipt: intervening remote
   // transactions still need to be pulled even when an upload advances server head.
   await this.store.mergeRemote(receipt.records,state,{acknowledgement:true,clearOperation:true});
  }else{await this.store.mergeRemote(receipt.records,state,{clearOperation:true});}
 }
 // Declare that up to `count` records are about to change together on purpose (kept until spent).
 async expectBulk(count,reason){await this.store.put('meta',{key:'bulk-allowance',count:Math.max(0,Math.round(count)),reason:String(reason||''),at:new Date().toISOString()});}
 static parts(mutations,{maxCount=1000,maxBytes=1900000}={}){const out=[];let part=[],bytes=0;for(const m of mutations){const size=JSON.stringify(m).length;if(part.length&&(part.length>=maxCount||bytes+size>maxBytes)){out.push(part);part=[];bytes=0;}part.push(m);bytes+=size;}if(part.length)out.push(part);return out;}
 next(){return this.running?this.running.catch(()=>{}).then(()=>this.sync()):this.sync();}
 sync(){if(this.running)return this.running;clearTimeout(this.timer);this.running=this.pass().catch(error=>{if(this.leaveBackup())return;this.error=error.localEdit?null:error;this.status=error.localEdit?'Changes pending':error.status===401?'Sign in required':error.fatal?'Sync paused':'Offline or server unavailable';this.emit();if(!error.fatal&&!this.stopped){const delay=error.delay||Math.min(300000,2000*2**this.attempt++)*(0.75+Math.random()/2);this.timer=setTimeout(()=>this.sync(),delay);}throw error;}).finally(()=>{this.running=null;});return this.running;}
 /* Automatic passes (after a save, every minute, on resume) wait for a quiet moment: nothing typed,
    tapped or scrolled for 1.5 s, and idle time when the browser offers it. Input keeps a pass away for
    at most 10 s, then it runs anyway so continuous typing does not stop syncing. A pass asked for by
    hand (Sync now, sign in) runs at once. */
 quiet(fn){clearTimeout(this.quietTimer);const first=this.quietSince??=Date.now(),since=Date.now()-(this.lastInput||0);
  const capped=Date.now()-first>=10000;if(since<1500&&!capped){this.quietTimer=setTimeout(()=>this.quiet(fn),1500-since+50);return;}
  this.quietSince=null;const run=()=>{if(!this.stopped)fn();};
  if(!capped&&typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:2000});else setTimeout(run,0);}
 schedule(){if(this.stopped||this.running)return;if(!this.firstPending)this.firstPending=Date.now();clearTimeout(this.timer);this.timer=setTimeout(()=>{this.firstPending=null;this.quiet(()=>this.sync().catch(()=>{}));},Math.max(0,Math.min(2000,15000-(Date.now()-this.firstPending))));}
 start(){this.unsubscribe=this.store.subscribe(()=>{if(!this.store.pending&&!this.store.syncApplying&&!this.store.error)this.schedule();});this.interval=setInterval(()=>{if(document.visibilityState==='visible')this.quiet(()=>this.sync().catch(()=>{}));},60000);
  this.input=()=>{this.lastInput=Date.now();};for(const type of ['keydown','pointerdown','input','wheel','touchmove'])document.addEventListener(type,this.input,{capture:true,passive:true});this.online=()=>this.sync().catch(()=>{});window.addEventListener('online',this.online);this.resume=()=>{if(document.visibilityState==='visible')this.online();};document.addEventListener('visibilitychange',this.resume);this.online();}
 stop(){this.stopped=true;clearTimeout(this.timer);clearTimeout(this.quietTimer);clearInterval(this.interval);this.unsubscribe?.();if(this.input)for(const type of ['keydown','pointerdown','input','wheel','touchmove'])document.removeEventListener(type,this.input,{capture:true});window.removeEventListener('online',this.online);document.removeEventListener('visibilitychange',this.resume);}
}
