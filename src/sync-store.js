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
  // Comparing the working rows with the base used to clone and stable-stringify every row on every
  // pass. Rows and base envelopes are never mutated in place, so each object's comparison string is
  // computed once (WeakMap keyed by the object) and a pass only looks at identities whose string moved.
  static comparable(value){return JSON.stringify(GraphCodec.stable(value??null));}
  rowString(row){let s=this.rowStrings.get(row);if(s===undefined){const {key,workspaceId,...rest}=row;s=Stage2BStore.comparable(rest);this.rowStrings.set(row,s);}return s;}
  baseString(envelope){let s=this.rowStrings.get(envelope);if(s===undefined){s=envelope.deleted?'null':Stage2BStore.comparable(envelope.row);this.rowStrings.set(envelope,s);}return s;}
  differences(base){
    // A pass asks several times while neither the persisted rows nor the base changed: same answer.
    const c=this.diffCache;if(c&&c.rows===this.persistedRows&&c.base===this.baseCache?.map&&c.size===base.size)return structuredClone(c.result);
    const result=this.computeDifferences(base);this.diffCache={rows:this.persistedRows,base:this.baseCache?.map,size:base.size,result:structuredClone(result)};return result;}
  computeDifferences(base){
    this.rowStrings??=new WeakMap();const working=new Map();for(const r of this.persistedRows.values())if(r.scope==='account')working.set(GraphCodec.identity(r),r);
    const result=[];for(const id of new Set([...base.keys(),...working.keys()])){
      const b=base.get(id),r=working.get(id);
      if((r?this.rowString(r):'null')!==(b?this.baseString(b):'null'))result.push({identity:id,row:r?GraphCodec.wire(r):null,expectedRevision:b?.revision??null});
    }return result;}
  static collectionOf(row){return row.locator?.collection??row.placement?.key??row.id;}
  // Decoding is separable by collection like encoding: a record's locator only references records of
  // its own collection. Project the collections whose rows changed onto the current data and
  // recompute the day indexes; untouched collections are shared with the current data.
  project(rows,priorRows,data){
    const touched=new Set();
    for(const [key,row] of rows)if(priorRows.get(key)!==row)touched.add(Stage2BStore.collectionOf(row));
    for(const [key,row] of priorRows)if(!rows.has(key))touched.add(Stage2BStore.collectionOf(row));
    if(!touched.size)return {data,touched};
    const subset=new Map();for(const [key,row] of rows)if(touched.has(Stage2BStore.collectionOf(row)))subset.set(key,row);
    const partial=GraphCodec.decode(subset),next={...data};
    for(const name of touched)delete next[name];
    for(const [name,value] of Object.entries(partial))if(name!=='log-index'&&name!=='mlog-idx')next[name]=value;
    for(const [prefix,index] of [['log:','log-index'],['mlog:','mlog-idx']])next[index]=Object.keys(next).filter(k=>k.startsWith(prefix)&&Array.isArray(next[k])&&next[k].length).map(k=>k.slice(prefix.length)).sort();
    return {data:next,touched};
  }
  // A pass that found nothing to send or receive only records when it checked and clears the
  // acknowledged journals: no decode, no re-encode, no rewrite of records, no data event.
  async touch(state,{clearJournals=false,clearOperation=false}={}){
    const id=this.info().id;await this.flush();
    const tx=this.transaction(['sync_state','outbox','workspaces','sync_ops'],'readwrite'),done=Stage2Store.complete(tx),revision=this.durable.info.revision;let stale=false;
    tx.objectStore('workspaces').get(id).onsuccess=e=>{if(e.target.result?.info.revision!==revision){stale=true;tx.abort();return;}
      tx.objectStore('sync_state').put({...state,key:id});if(clearOperation)tx.objectStore('sync_ops').delete(id);
      if(clearJournals)tx.objectStore('outbox').getAll().onsuccess=e=>{for(const row of e.target.result)if(row.workspaceId===id&&row.localRevision<=revision)tx.objectStore('outbox').delete(row.key);};};
    try{await done;}catch(e){if(stale)throw Error('Another tab changed this workspace. Reload before syncing.');throw e;}
  }
  // Applies rows and base envelopes received from the server. Work scales with what changed: only the
  // collections with changed rows are decoded and have their layout re-encoded, and only changed
  // records, layouts and base envelopes are written. Listeners are told which collections changed.
  async atomic(rows,base,state,conflicts,{clearOperation=false,clearJournals=false}={}){
    const defer=()=>Object.assign(Error('Sync will retry after your local edit is saved.'),{localEdit:true,delay:1000});
    const id=this.info().id,priorRows=this.persistedRows;
    await this.flush();
    if(this.info().id!==id||this.persistedRows!==priorRows||this.pending||this.syncApplying)throw defer();
    const captured={info:structuredClone(this.active.info),data:this.active.data};
    let edited=false,transaction;
    this.deferRemoteApply=()=>{edited=true;try{transaction?.abort();}catch{}};

    this.syncApplying=true;this.emit({changed:[]});
    try{
      if(edited)throw defer();
      const {data,touched}=this.project(rows,priorRows,captured.data);if(touched.size)this.hooks.validate(data);
      const info={...captured.info,revision:captured.info.revision+1};
      // Keep all envelopes exactly as accepted remotely. Re-encoding is only for the legacy screen
      // layout of the touched collections; inferred ranks must not rewrite server rows.
      const layouts=new Map(this.persistedLayouts),goneLayouts=[];
      if(touched.size){
        const encoded=this.encodeChanged(data,id,touched);
        for(const name of touched){const key=JSON.stringify([id,name]);if(encoded.layouts.has(key))layouts.set(key,encoded.layouts.get(key));else if(layouts.has(key)){layouts.delete(key);goneLayouts.push(key);}}
      }
      const changedRows=new Map(),goneRows=[];
      for(const [key,row] of rows)if(priorRows.get(key)!==row&&!Stage2Store.equal(row,priorRows.get(key)))changedRows.set(key,row);
      for(const key of priorRows.keys())if(!rows.has(key))goneRows.push(key);
      const priorBase=this.baseCache?.id===id?this.baseCache.map:new Map(),changedBase=[];
      for(const [identity,envelope] of base)if(priorBase.get(identity)!==envelope)changedBase.push([identity,envelope]);
      const tx=this.transaction(['records','layouts','workspaces','meta','base_records','sync_state','conflicts','sync_ops','outbox'],'readwrite'),done=Stage2Store.complete(tx);
      transaction=tx;let stale=false;
      tx.objectStore('workspaces').get(id).onsuccess=e=>{
        if(e.target.result?.info.revision!==captured.info.revision){stale=true;tx.abort();return;}
        for(const key of goneRows)tx.objectStore('records').delete(key);
        for(const [key,row] of changedRows)tx.objectStore('records').put(row);
        for(const name of touched){const key=JSON.stringify([id,name]);if(layouts.has(key))tx.objectStore('layouts').put(layouts.get(key));}
        for(const key of goneLayouts)tx.objectStore('layouts').delete(key);
        tx.objectStore('workspaces').put({key:id,info});
        for(const [identity,envelope] of changedBase)tx.objectStore('base_records').put({key:JSON.stringify([id,identity]),workspaceId:id,identity,envelope});
        for(const identity of priorBase.keys())if(!base.has(identity))tx.objectStore('base_records').delete(JSON.stringify([id,identity]));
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
      this.persistedRows=rows;this.persistedLayouts=layouts;this.durable={info,data};this.active={info:structuredClone(info),data};this.dirty=new Set();this.baseCache={id,map:new Map(base)};
      // The encode cache mirrors what is persisted: the server rows, grouped by collection.
      if(this.encodeCache?.workspaceId===id){const cache=this.encodeCache;for(const entry of cache.collections.values())entry.rows=new Map();
        for(const [key,row] of rows){const name=Stage2BStore.collectionOf(row);let entry=cache.collections.get(name);if(!entry)cache.collections.set(name,entry={rows:new Map(),layout:null});entry.rows.set(key,row);}
        for(const [name,entry] of cache.collections){const key=JSON.stringify([id,name]);entry.layout=layouts.has(key)?[key,layouts.get(key)]:null;if(!entry.rows.size&&!entry.layout)cache.collections.delete(name);}}
      this.workspaces=this.workspaces.map(w=>w.id===id?info:w);
      if(late){const merged=new Map(rows);for(const key of new Set([...priorRows.keys(),...late.keys()]))if(!Stage2Store.equal(priorRows.get(key),late.get(key))){if(late.has(key))merged.set(key,late.get(key));else merged.delete(key);}
        this.active={info:{...info,revision:info.revision+1},data:GraphCodec.decode(merged)};this.encodeCache=null;this.pending=true;this.applied=null;
      }else{this.pending=false;this.applied=[...touched];}
    }finally{this.deferRemoteApply=null;this.syncApplying=false;const applied=this.applied;this.applied=null;this.emit(applied?{changed:applied}:undefined);}
  }
  async mergeRemote(envelopes,state,{acknowledgement=false,clearOperation=false}={}){
    await this.flush();const context=await this.context(),base=new Map(context.base),rows=new Map(this.persistedRows),conflicts=new Map(context.conflicts.map(c=>[c.identity,c])),id=this.info().id;
    // Upload receipts can acknowledge a newer per-record revision before the
    // download cursor catches up. Replaying that record's older change-log rows
    // must not move its base backwards or turn continued typing into a conflict.
    // Filter per identity: other records in the same transaction still apply.
    const incoming=envelopes.filter(raw=>{const prior=base.get(JSON.stringify(JSON.parse(raw.identity)));return !prior||BigInt(raw.revision)>BigInt(prior.revision);});
    // Nothing newer than the base (typically the pull that echoes this device's own upload): record
    // the cursor and retire the operation without touching records.
    if(!incoming.length){await this.touch(state,{clearOperation});return;}
    let externalChange=false;
    for(const raw of incoming){const remote={...raw,identity:JSON.stringify(JSON.parse(raw.identity))},identity=remote.identity,[type,recordId]=JSON.parse(identity),key=Stage2Store.recordKey(id,type,recordId),local=GraphCodec.wire(rows.get(key)),prior=base.get(identity),old=prior&&!prior.deleted?prior.row:null,value=remote.deleted?null:remote.row;
      if(!acknowledgement&&!GraphCodec.equal(old,value))externalChange=true;
      base.set(identity,remote);
      if(GraphCodec.equal(local,old)||GraphCodec.equal(local,value)){if(value)rows.set(key,GraphCodec.local(value,id));else rows.delete(key);conflicts.delete(identity);}
      else if(!acknowledgement&&!GraphCodec.equal(value,old))conflicts.set(identity,{identity,base:old,local:local||null,remote:value,revision:remote.revision});
      // An acknowledgement advances the base while retaining a later local edit.
    }
    try{const {data,touched}=this.project(rows,this.persistedRows,this.active.data);if(touched.size)this.hooks.validateTransition(this.active.data,data);}catch(error){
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
    {const {data,touched}=this.project(rows,this.persistedRows,this.active.data);if(touched.size)this.hooks.validateTransition(this.active.data,data);}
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
