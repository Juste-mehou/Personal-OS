class Stage2BStore extends Stage2Store {
  static version=2;
  static stores=[...Stage2Store.stores,'base_records','sync_state','sync_ops','conflicts','auth'];
  encode(data,id){return this.graphEnabled?GraphCodec.encode(this,data,id):super.encode(data,id);}
  decode(rows,layouts){return [...rows.values()].some(r=>r.locator||r.entityType==='collectionStructure')?GraphCodec.decode(rows):super.decode(rows,layouts);}
  async upgradeGraph(){
    if([...this.persistedRows.values()].some(r=>r.locator||r.entityType==='collectionStructure')){this.graphEnabled=true;return;}
    await this.flush();const original=this.snapshot(),encoded=GraphCodec.encode(this,original,this.info().id),decoded=GraphCodec.decode(encoded.rows);
    if(!this.hooks.equivalent(original,decoded))throw Error('Sync migration did not preserve the local workspace.');
    const tx=this.transaction(['records','layouts','archives','outbox','workspaces'],'readwrite'),done=Stage2Store.complete(tx);
    tx.objectStore('archives').put({key:'before-2b:'+this.info().id,workspaceId:this.info().id,data:original,createdAt:new Date().toISOString(),source:'stage2a-before-sync-migration'});
    for(const key of this.persistedRows.keys())tx.objectStore('records').delete(key);
    for(const row of encoded.rows.values())tx.objectStore('records').put(row);
    for(const row of encoded.layouts.values())tx.objectStore('layouts').put(row);
    await done;this.graphEnabled=true;await this.load(this.info().id);
  }
  async all(name){const tx=this.transaction([name]),done=Stage2Store.complete(tx),rows=await Stage2Store.request(tx.objectStore(name).getAll());await done;return rows;}
  async get(name,key){const tx=this.transaction([name]),done=Stage2Store.complete(tx),row=await Stage2Store.request(tx.objectStore(name).get(key));await done;return row;}
  async put(name,row){const tx=this.transaction([name],'readwrite'),done=Stage2Store.complete(tx);tx.objectStore(name).put(row);await done;}
  async remove(name,key){const tx=this.transaction([name],'readwrite'),done=Stage2Store.complete(tx);tx.objectStore(name).delete(key);await done;}
  // The base (what the server last acknowledged) is read from IndexedDB once per workspace and kept
  // in memory; atomic() replaces it when it writes a new one. A sync pass no longer deserializes
  // every base record.
  async context(){const id=this.info().id;
    const [state,conflicts,operation]=await Promise.all([this.get('sync_state',id),this.all('conflicts'),this.get('sync_ops',id)]);
    if(!this.baseCache||this.baseCache.id!==id){const bases=await this.all('base_records');this.baseCache={id,map:new Map(bases.filter(r=>r.workspaceId===id).map(r=>[r.identity,r.envelope]))};}
    return {state,base:new Map(this.baseCache.map),conflicts:conflicts.filter(r=>r.workspaceId===id),operation};}
  accountRows(){return new Map([...this.persistedRows.values()].filter(r=>r.scope==='account').map(r=>[GraphCodec.identity(r),GraphCodec.wire(r)]));}
  differences(base){const working=this.accountRows(),result=[];for(const id of new Set([...base.keys(),...working.keys()])){
    const b=base.get(id),row=working.get(id)||null,prior=b&&!b.deleted?b.row:null;
    if(!GraphCodec.equal(row,prior))result.push({identity:id,row,expectedRevision:b?.revision??null});
  }return result;}
  // A pass that found nothing to send or receive only records when it checked and clears the
  // acknowledged journals: no decode, no re-encode, no rewrite of records, no data event.
  async touch(state,{clearJournals=false}={}){
    const id=this.info().id;await this.flush();
    const tx=this.transaction(['sync_state','outbox','workspaces'],'readwrite'),done=Stage2Store.complete(tx),revision=this.durable.info.revision;let stale=false;
    tx.objectStore('workspaces').get(id).onsuccess=e=>{if(e.target.result?.info.revision!==revision){stale=true;tx.abort();return;}
      tx.objectStore('sync_state').put({...state,key:id});
      if(clearJournals)tx.objectStore('outbox').getAll().onsuccess=e=>{for(const row of e.target.result)if(row.workspaceId===id&&row.localRevision<=revision)tx.objectStore('outbox').delete(row.key);};};
    try{await done;}catch(e){if(stale)throw Error('Another tab changed this workspace. Reload before syncing.');throw e;}
  }
  async atomic(rows,base,state,conflicts,{clearOperation=false,clearJournals=false}={}){
    const defer=()=>Object.assign(Error('Sync will retry after your local edit is saved.'),{localEdit:true,delay:1000});
    const id=this.info().id,priorRows=this.persistedRows;
    await this.flush();
    if(this.info().id!==id||this.persistedRows!==priorRows||this.pending||this.syncApplying)throw defer();
    const captured=structuredClone(this.active);
    let edited=false,transaction;
    this.deferRemoteApply=()=>{edited=true;try{transaction?.abort();}catch{}};

    this.syncApplying=true;this.emit();
    try{
      if(edited)throw defer();
      const data=GraphCodec.decode(rows);this.hooks.validate(data);
      const info={...captured.info,revision:captured.info.revision+1},encoded=this.encode(data,id);
      // Keep all envelopes exactly as accepted remotely. Re-encoding is only for
      // the legacy screen layout; inferred ranks must not rewrite server rows.
      const tx=this.transaction(['records','layouts','workspaces','meta','base_records','sync_state','conflicts','sync_ops','outbox'],'readwrite'),done=Stage2Store.complete(tx);
      transaction=tx;let stale=false;
      tx.objectStore('workspaces').get(id).onsuccess=e=>{
        if(e.target.result?.info.revision!==captured.info.revision){stale=true;tx.abort();return;}
        for(const key of priorRows.keys())if(!rows.has(key))tx.objectStore('records').delete(key);
        for(const [key,row] of rows)if(!Stage2Store.equal(row,priorRows.get(key)))tx.objectStore('records').put(row);
        for(const row of encoded.layouts.values())tx.objectStore('layouts').put(row);
        tx.objectStore('workspaces').put({key:id,info});
        for(const [identity,envelope] of base)tx.objectStore('base_records').put({key:JSON.stringify([id,identity]),workspaceId:id,identity,envelope});
        tx.objectStore('sync_state').put({...state,key:id});
        tx.objectStore('conflicts').getAll().onsuccess=e=>{
          for(const row of e.target.result)if(row.workspaceId===id)tx.objectStore('conflicts').delete(row.key);
          for(const conflict of conflicts)tx.objectStore('conflicts').put({...conflict,key:JSON.stringify([id,conflict.identity]),workspaceId:id});
        };
        if(clearOperation)tx.objectStore('sync_ops').delete(id);
        if(clearJournals)tx.objectStore('outbox').getAll().onsuccess=e=>{for(const row of e.target.result)if(row.workspaceId===id&&row.localRevision<=captured.info.revision)tx.objectStore('outbox').delete(row.key);};
        this.hooks.beforeRemoteCommit?.(tx);
      };
      try{await done;}catch(e){if(edited)throw defer();if(stale)throw Error('Another tab changed this workspace. Reload before syncing.');throw e;}
      const late=this.active.info.revision!==captured.info.revision?this.encode(this.active.data,id).rows:null;
      this.persistedRows=rows;this.persistedLayouts=encoded.layouts;this.durable={info,data};this.active=structuredClone(this.durable);this.encodeCache=null;this.dirty=new Set();this.baseCache={id,map:new Map(base)};
      this.workspaces=this.workspaces.map(w=>w.id===id?info:w);
      if(late){const merged=new Map(rows);for(const key of new Set([...priorRows.keys(),...late.keys()]))if(!Stage2Store.equal(priorRows.get(key),late.get(key))){if(late.has(key))merged.set(key,late.get(key));else merged.delete(key);}
        this.active={info:{...info,revision:info.revision+1},data:GraphCodec.decode(merged)};this.pending=true;
      }else this.pending=false;
    }finally{this.deferRemoteApply=null;this.syncApplying=false;this.emit();}
  }
  async mergeRemote(envelopes,state,{acknowledgement=false,clearOperation=false}={}){
    await this.flush();const context=await this.context(),base=new Map(context.base),rows=new Map(this.persistedRows),conflicts=new Map(context.conflicts.map(c=>[c.identity,c])),id=this.info().id;
    // Upload receipts can acknowledge a newer per-record revision before the
    // download cursor catches up. Replaying that record's older change-log rows
    // must not move its base backwards or turn continued typing into a conflict.
    // Filter per identity: other records in the same transaction still apply.
    const incoming=envelopes.filter(raw=>{const prior=base.get(JSON.stringify(JSON.parse(raw.identity)));return !prior||BigInt(raw.revision)>BigInt(prior.revision);});
    let externalChange=false;
    for(const raw of incoming){const remote={...raw,identity:JSON.stringify(JSON.parse(raw.identity))},identity=remote.identity,[type,recordId]=JSON.parse(identity),key=Stage2Store.recordKey(id,type,recordId),local=GraphCodec.wire(rows.get(key)),prior=base.get(identity),old=prior&&!prior.deleted?prior.row:null,value=remote.deleted?null:remote.row;
      if(!acknowledgement&&!GraphCodec.equal(old,value))externalChange=true;
      base.set(identity,remote);
      if(GraphCodec.equal(local,old)||GraphCodec.equal(local,value)){if(value)rows.set(key,GraphCodec.local(value,id));else rows.delete(key);conflicts.delete(identity);}
      else if(!acknowledgement&&!GraphCodec.equal(value,old))conflicts.set(identity,{identity,base:old,local:local||null,remote:value,revision:remote.revision});
      // An acknowledgement advances the base while retaining a later local edit.
    }
    try{this.hooks.validateTransition(this.snapshot(),GraphCodec.decode(rows));}catch(error){
      // Preserve the entire atomic relationship group in the working projection.
      // Its server versions and download cursor still advance together.
      for(const raw of incoming){const identity=JSON.stringify(JSON.parse(raw.identity)),[type,recordId]=JSON.parse(identity),key=Stage2Store.recordKey(id,type,recordId),local=this.persistedRows.get(key);
        if(local)rows.set(key,local);else rows.delete(key);
        conflicts.set(identity,{identity,base:context.base.get(identity)?.row||null,local:GraphCodec.wire(local),remote:raw.deleted?null:raw.row,revision:raw.revision,relationshipError:error.message,group:incoming.map(e=>JSON.stringify(JSON.parse(e.identity)))});
      }
    }
    await this.atomic(rows,base,state,[...conflicts.values()],{clearOperation});
    // Inherited undo stores whole day snapshots. Retire that history when another
    // device changes its basis, so undo cannot erase independently received work.
    if(externalChange)window.dispatchEvent(new CustomEvent('pos:remote-applied'));
  }
  async resolve(identity,choice,combined,expectedRevision){
    await this.flush();const context=await this.context(),conflict=context.conflicts.find(c=>c.identity===identity);if(!conflict)throw Error('This conflict has already changed.');
    if(expectedRevision!==undefined&&expectedRevision!==conflict.revision)throw Error('The synced version changed during review. Close and reopen Cloud sync to review it again.');
    const group=conflict.group||[identity],rows=new Map(this.persistedRows),id=this.info().id;
    for(const member of group){const c=context.conflicts.find(c=>c.identity===member);if(!c)continue;const [type,recordId]=JSON.parse(member),key=Stage2Store.recordKey(id,type,recordId),local=GraphCodec.wire(rows.get(key));
      const value=choice==='remote'?c.remote:choice==='combined'?(member===identity?combined:local):local;
      if(value){if(GraphCodec.identity(value)!==member)throw Error('A resolution cannot change the record identity.');rows.set(key,GraphCodec.local(value,id));}else rows.delete(key);
    }
    this.hooks.validateTransition(this.snapshot(),GraphCodec.decode(rows));
    await this.atomic(rows,context.base,context.state,context.conflicts.filter(c=>!group.includes(c.identity)));
  }
  async createBootstrap(data,label,fingerprint,envelopes,state){
    const hooks=this.hooks;this.baseCache=null;
    this.hooks={...hooks,beforeImportCommit:(tx,{id,encoded})=>{
      const live=new Set();
      for(const raw of envelopes){const identity=JSON.stringify(JSON.parse(raw.identity)),envelope={...raw,identity};
        tx.objectStore('base_records').put({key:JSON.stringify([id,identity]),workspaceId:id,identity,envelope});
        if(!raw.deleted){const row=GraphCodec.local(raw.row,id);live.add(row.key);tx.objectStore('records').put(row);}
      }
      for(const row of encoded.rows.values())if(row.scope==='account'&&!live.has(row.key))tx.objectStore('records').delete(row.key);
      tx.objectStore('sync_state').put({...state,key:id});
      tx.objectStore('outbox').getAll().onsuccess=e=>{for(const row of e.target.result)if(row.workspaceId===id)tx.objectStore('outbox').delete(row.key);};
      hooks.beforeImportCommit?.(tx,{id,encoded});
    }};
    try{return await this.createAndActivate(data,label,fingerprint,'server-snapshot');}
    finally{this.hooks=hooks;}
  }
}
