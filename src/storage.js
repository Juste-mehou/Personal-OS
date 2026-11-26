/* Stage 2A local persistence. No network, credentials, or library dependencies.
 * The inherited UI reads a synchronous projection. Only IDB transaction completion
 * establishes durability. Failed projections remain recoverable, never 'saved'. */
class Stage2Store {
  static databaseName = 'personal-os-stage2a';
  static stores = ['meta', 'workspaces', 'records', 'layouts', 'outbox', 'archives', 'import_runs'];
  constructor(db, hooks) {
    this.db = db; this.hooks = hooks; this.active = null; this.durable = null;
    this.workspaces = []; this.pending = false; this.error = null; this.running = null;
    this.listeners = new Set(); this.pendingCount = 0;
    db.onversionchange = () => { db.close(); this.error = new Error('A database update needs this tab to close. Export any unsaved work, then reload.'); this.emit(); };
  }
  static request(request) { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
  static complete(tx) { return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error || new Error('Local transaction was interrupted.')); tx.onerror = () => {}; }); }
  transaction(stores, mode = 'readonly') {
    try { return this.db.transaction(stores, mode, {durability: 'strict'}); }
    catch (error) { if (error instanceof TypeError) return this.db.transaction(stores, mode); throw error; }
  }
  static async open(hooks, name = Stage2Store.databaseName) {
    if (!globalThis.indexedDB) throw new Error('This browser does not provide IndexedDB. Use a regular browser window.');
    const request = indexedDB.open(name, this.version||1);
    request.onupgradeneeded = () => {
      for (const name of this.stores) if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name, {keyPath: 'key'});
    };
    request.onblocked = () => hooks.onBlocked?.();
    const db = await Stage2Store.request(request);
    const store = new this(db, hooks);
    let tx = store.transaction(['meta', 'workspaces']);
    const done = Stage2Store.complete(tx);
    const [active, device, workspaces] = await Promise.all([
      Stage2Store.request(tx.objectStore('meta').get('active')),
      Stage2Store.request(tx.objectStore('meta').get('device')),
      Stage2Store.request(tx.objectStore('workspaces').getAll())
    ]); await done;
    store.deviceId = device?.value || crypto.randomUUID(); store.workspaces = workspaces.map(w => w.info);
    if (active) await store.load(active.value);
    return store;
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  // Listeners get the store and, for a commit, {changed:[collection names]} so they can return early
  // when nothing they read has changed; loads and sync applies pass no names (everything may differ).
  emit(change) { for (const listener of this.listeners) listener(this, change); }
  info() { return structuredClone(this.active.info); }
  read(key) { return key === 'gist-settings' ? null : structuredClone(this.active.data[key] ?? null); }
  snapshot() { return structuredClone(this.active.data); }
  // An opaque token that changes exactly when a key's stored value changes (values are never mutated
  // in place). For change detection only: compare tokens with ===, never read through one.
  ref(key) { return this.active?.data?.[key] ?? null; }
  listWorkspaces() { return structuredClone(this.workspaces).sort((a,b) => b.createdAt.localeCompare(a.createdAt)); }
  sanitize(data) { return this.hooks.sanitize(data).snapshot; }
  static equal(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
  static recordKey(workspaceId, entityType, id) { return JSON.stringify([workspaceId, entityType, id]); }
  // Canonical payloads are stored once. Separate structural descriptors preserve
  // ordering, empty collections and the legacy screen projection losslessly.
  encode(snapshot, workspaceId) {
    const canonical = this.hooks.records(snapshot, workspaceId), rows = new Map(), roots = new Map();
    for (const record of canonical) {
      const key = Stage2Store.recordKey(workspaceId, record.entityType, record.id);
      if (rows.has(key)) throw new Error('Duplicate record identity. Import a validated backup first: ' + record.entityType);
      rows.set(key, {key, workspaceId, entityType:record.entityType, id:record.id,
        schemaVersion:record.schemaVersion, scope:record.scope, payload:record.payload,
        placement:structuredClone(record.source),
        ...(record.interpretation ? {interpretation:record.interpretation} : {})});
      let trie = roots.get(record.source.key);
      if (!trie) roots.set(record.source.key, trie = {children:new Map()});
      for (const part of record.source.path) {
        if (!trie.children.has(String(part))) trie.children.set(String(part), {children:new Map()});
        trie = trie.children.get(String(part));
      }
      if (trie.record) throw new Error('Ambiguous record path.');
      trie.record = {...record, key};
    }
    function shape(value, trie) {
      if (trie?.record) {
        const record = trie.record;
        if (record.entityType === 'categoryAllocation') return {ref:record.key, amount:true};
        const overlay = {};
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          for (const field of Object.keys(value)) {
            if (!Object.hasOwn(record.payload,field)) overlay[field] = shape(value[field],trie.children.get(field));
          }
        }
        return {ref:record.key, ...(Object.keys(overlay).length ? {overlay} : {})};
      }
      if (Array.isArray(value)) return {array:value.map((item,i)=>shape(item,trie?.children.get(String(i))))};
      if (value && typeof value === 'object') return {object:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,shape(v,trie?.children.get(k))]))};
      return {value};
    }
    const layouts = new Map();
    for (const [name,value] of Object.entries(snapshot)) {
      if (name === 'gist-settings' || this.hooks.scope(name) === 'derived') continue;
      const key = JSON.stringify([workspaceId,name]);
      layouts.set(key,{key,workspaceId,name,shape:shape(value,roots.get(name))});
    }
    return {rows,layouts};
  }
  // Encoding is separable by collection: every record and layout belongs to one collection, and the
  // order of a collection's rows depends only on that collection and what is already persisted. So a
  // save re-encodes only the collections it changed and reuses the rest from the last encoding. The
  // cache mirrors what is persisted; load() and sync applies drop it.
  encodeChanged(data, workspaceId, dirty) {
    const cache = this.encodeCache;
    if (!cache || cache.workspaceId !== workspaceId || !dirty) {
      const full = this.encode(data, workspaceId), collections = new Map();
      for (const [key, row] of full.rows) { const name = row.placement?.key ?? row.locator?.collection ?? row.id; if (!collections.has(name)) collections.set(name, {rows: new Map(), layout: null}); collections.get(name).rows.set(key, row); }
      for (const [key, layout] of full.layouts) { if (!collections.has(layout.name)) collections.set(layout.name, {rows: new Map(), layout: null}); collections.get(layout.name).layout = [key, layout]; }
      this.encodeCache = {workspaceId, collections, touched: new Set(collections.keys())};
      return full;
    }
    cache.touched = new Set();
    for (const name of dirty) {
      cache.touched.add(name);
      if (!(name in data)) { cache.collections.delete(name); continue; }
      const part = this.encode({[name]: data[name]}, workspaceId), entry = {rows: new Map(), layout: null};
      for (const [key, row] of part.rows) { const owner = row.placement?.key ?? row.locator?.collection ?? row.id; if (owner !== name) throw new Error('A record of ' + owner + ' was produced while encoding ' + name + '.'); entry.rows.set(key, row); }
      for (const [key, layout] of part.layouts) entry.layout = [key, layout];
      if (!entry.rows.size && !entry.layout) cache.collections.delete(name); else cache.collections.set(name, entry);
    }
    const rows = new Map(), layouts = new Map();
    for (const entry of cache.collections.values()) { for (const [key, row] of entry.rows) rows.set(key, row); if (entry.layout) layouts.set(entry.layout[0], entry.layout[1]); }
    return {rows, layouts};
  }
  decode(rows, layouts) {
    function value(node) {
      if (node.ref) {
        const row = rows.get(node.ref); if (!row) throw new Error('A local record is missing. No data has been replaced.');
        const result = structuredClone(node.amount ? row.payload.amount : row.payload);
        if (node.overlay) for (const [key,child] of Object.entries(node.overlay)) result[key] = value(child);
        return result;
      }
      if (node.array) return node.array.map(value);
      if (node.object) return Object.fromEntries(Object.entries(node.object).map(([key,v])=>[key,value(v)]));
      return node.value;
    }
    const data = Object.fromEntries([...layouts.values()].map(row=>[row.name,value(row.shape)]));
    for (const [prefix,index] of [['log:','log-index'],['mlog:','mlog-idx']]) {
      data[index] = Object.keys(data).filter(k=>k.startsWith(prefix)&&Array.isArray(data[k])&&data[k].length).map(k=>k.slice(prefix.length)).sort();
    }
    return data;
  }
  async load(id) {
    const tx = this.transaction(['workspaces','records','layouts','outbox']); const done = Stage2Store.complete(tx);
    const [workspace,records,layouts,outbox] = await Promise.all([
      Stage2Store.request(tx.objectStore('workspaces').get(id)),
      Stage2Store.request(tx.objectStore('records').getAll()),
      Stage2Store.request(tx.objectStore('layouts').getAll()),
      Stage2Store.request(tx.objectStore('outbox').getAll())
    ]); await done;
    if (!workspace) throw new Error('The selected workspace is missing.');
    this.persistedRows = new Map(records.filter(r=>r.workspaceId===id).map(r=>[r.key,r]));
    this.persistedLayouts = new Map(layouts.filter(r=>r.workspaceId===id).map(r=>[r.key,r]));
    const data = this.decode(this.persistedRows,this.persistedLayouts);
    this.hooks.validate(data);
    this.active = {info:workspace.info,data}; this.durable = structuredClone(this.active); this.encodeCache = null; this.dirty = new Set();
    this.pendingCount = outbox.filter(o=>o.workspaceId===id).length;
    this.pending = false; this.error = null; this.emit();
  }
  // Creation and activation are a single transaction; no orphan half-import can
  // become the current workspace. The sanitized source is retained for recovery.
  async createAndActivate(data, label, fingerprint, source = 'portable-import') {
    if (this.active) await this.flush();
    data = this.sanitize(data); this.hooks.validate(data);
    const id = crypto.randomUUID();
    const info = {id,label,createdAt:new Date().toISOString(),revision:0,...(fingerprint?{importFingerprint:fingerprint}:{})};
    const encoded = this.encode(data,id);
    const reconstructed = this.decode(encoded.rows,encoded.layouts);
    if (!this.hooks.equivalent(data,reconstructed)) throw new Error('Record conversion did not preserve the source. The previous workspace is still active.');
    const tx = this.transaction(this.constructor.stores,'readwrite'), done = Stage2Store.complete(tx);
    // Keep request callbacks in the same IDB transaction; no unrelated awaits.
    tx.objectStore('workspaces').getAll().onsuccess = event => {
      if (fingerprint && event.target.result.some(w=>w.info.importFingerprint===fingerprint)) { tx.abort(); return; }
      tx.objectStore('workspaces').put({key:id,info});
      for (const row of encoded.rows.values()) tx.objectStore('records').put(row);
      for (const row of encoded.layouts.values()) tx.objectStore('layouts').put(row);
      tx.objectStore('archives').put({key:id,workspaceId:id,createdAt:info.createdAt,source,data});
      tx.objectStore('import_runs').put({key:id,workspaceId:id,fingerprint:fingerprint||null,source,recordCount:encoded.rows.size});
      tx.objectStore('meta').put({key:'active',value:id});
      tx.objectStore('meta').put({key:'device',value:this.deviceId});
      const mutations = [...encoded.rows.values()].filter(r=>r.scope==='account').map(after=>({identity:after.key,before:null,after}));
      if (mutations.length) tx.objectStore('outbox').put(this.operation(id,0,mutations));
      this.hooks.beforeImportCommit?.(tx,{id,info,encoded});
    };
    await done;
    this.workspaces.push(info); await this.load(id); return info;
  }
  operation(workspaceId, revision, mutations) {
    return {key:crypto.randomUUID(),kind:'stage2a-local-command-v1',workspaceId,deviceId:this.deviceId,
      localRevision:revision,createdAt:new Date().toISOString(),state:'local-only',mutations};
  }
  async activateWorkspace(id) {
    await this.flush();
    const tx=this.transaction(['meta','workspaces'],'readwrite'),done=Stage2Store.complete(tx);
    tx.objectStore('workspaces').get(id).onsuccess = e=> { if (!e.target.result) tx.abort(); else tx.objectStore('meta').put({key:'active',value:id}); };
    await done; await this.load(id);
  }
  commit(updates, deletes=[]) {
    if (this.error) throw new Error('A local save failed. Retry or export the unsaved work before making more changes.');
    if (Object.hasOwn(updates,'gist-settings')) throw new Error('Cloud sync is not enabled in Stage 2A. GitHub credentials are not stored here.');
    // Only the keys being written are compared and copied; the rest of the workspace is shared by
    // reference (values are never mutated in place: read() and snapshot() hand out copies).
    const changed = [], data = {...this.active.data};
    for (const key of Object.keys(updates)) { if (Object.hasOwn(this.active.data,key) && Stage2Store.equal(updates[key],this.active.data[key])) continue; data[key] = structuredClone(updates[key]); changed.push(key); }
    for (const key of deletes) if (Object.hasOwn(data,key)) { delete data[key]; changed.push(key); }
    if (!changed.length) return;
    // Validate before showing the proposed projection. IDB remains authoritative.
    this.hooks.validateTransition(this.active.data,data);
    this.active = {info:{...this.active.info,revision:this.active.info.revision+1},data};
    this.dirty ??= new Set(); for (const key of changed) this.dirty.add(key);
    this.pending = true; this.deferRemoteApply?.(); this.emit({changed});
    if (!this.running) this.running = Promise.resolve().then(()=>this.pump()).finally(()=>{this.running=null;});
  }
  async pump() {
    while (this.pending && !this.error) {
      if(this.syncApplying){await new Promise(resolve=>{const unsubscribe=this.subscribe(()=>{if(!this.syncApplying){unsubscribe();resolve();}});});continue;}
      const candidate={info:{...this.active.info},data:this.active.data}, dirty=this.dirty?.size?new Set(this.dirty):null; this.dirty=new Set();
      try {
        const encoded=this.encodeChanged(candidate.data,candidate.info.id,dirty), touched=this.encodeCache.touched;
        // Rows of untouched collections are the persisted rows themselves; only touched collections can differ.
        const candidates=new Set(); for(const [key,row] of encoded.rows) if(touched.has(row.placement?.key??row.locator?.collection??row.id)) candidates.add(key);
        for(const [key,row] of this.persistedRows) if(touched.has(row.placement?.key??row.locator?.collection??row.id)) candidates.add(key);
        const changedRows=new Map(); for(const key of candidates){const before=this.persistedRows.get(key),after=encoded.rows.get(key); if(!Stage2Store.equal(before,after)) changedRows.set(key,{before,after});}
        const changedLayouts=new Map(); for(const [key,row] of encoded.layouts) if(touched.has(row.name)&&!Stage2Store.equal(row,this.persistedLayouts.get(key))) changedLayouts.set(key,row);
        const goneLayouts=[...this.persistedLayouts.keys()].filter(key=>!encoded.layouts.has(key));
        const mutations=[];
        for (const [key,{before,after}] of changedRows) { if (after&&after.scope==='account') mutations.push({identity:key,before:before||null,after}); else if (!after&&before.scope==='account') mutations.push({identity:key,before,after:null}); }
        const tx=this.transaction(['records','layouts','workspaces','meta','outbox'],'readwrite');
        const done=Stage2Store.complete(tx); let stale=false;
        tx.objectStore('meta').get('active').onsuccess=e=> {
          if(e.target.result?.value!==candidate.info.id) {stale=true;tx.abort();}
        };
        tx.objectStore('workspaces').get(candidate.info.id).onsuccess=e=> {
          if(e.target.result?.info.revision!==this.durable.info.revision) {stale=true;tx.abort();return;}
          for(const [key,{after}] of changedRows) if(after) tx.objectStore('records').put(after); else tx.objectStore('records').delete(key);
          for(const [key,row] of changedLayouts) tx.objectStore('layouts').put(row);
          for(const key of goneLayouts) tx.objectStore('layouts').delete(key);
          if(mutations.length) tx.objectStore('outbox').put(this.operation(candidate.info.id,candidate.info.revision,mutations));
          tx.objectStore('workspaces').put({key:candidate.info.id,info:candidate.info});
          this.hooks.beforeCommit?.(tx); // Dependency injection for fault tests only.
        };
        try {await done;} catch(e) {if(stale) throw new Error('Another tab changed this workspace. Export unsaved work, then reload.'); throw e;}
        this.durable=candidate; this.persistedRows=encoded.rows; this.persistedLayouts=encoded.layouts;
        if(mutations.length) this.pendingCount++;
        this.workspaces=this.workspaces.map(w=>w.id===candidate.info.id?candidate.info:w);
        this.pending=this.active.info.revision!==candidate.info.revision; this.emit({changed:[],persisted:true});
      } catch(error) {if(dirty)for(const key of dirty)this.dirty.add(key);else this.encodeCache=null; this.error=error;this.pending=true;this.emit({changed:[],persisted:true});}
    }
  }
  async flush() {
    if(this.running) await this.running;
    if(this.error) throw this.error;
    if(this.pending) {this.running=this.pump().finally(()=>{this.running=null;});await this.running;}
    if(this.error) throw this.error;
  }
  async retry() { this.error=null; this.emit(); await this.flush(); }
  close() { this.db.close(); }
}
