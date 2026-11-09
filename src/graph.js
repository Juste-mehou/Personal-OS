/* Sync representation: stable identities, stable parent anchors, and ordering.
 * No array index is used as a globally unique record slot. Concurrent inserts
 * with the same rank are ordered by identity and both remain present. */
class GraphCodec {
  static identity(row) {return JSON.stringify([row.entityType,row.id]);}
  static cleanShape(shape) {
    if(shape.ref) return shape.overlay?Object.fromEntries(Object.entries(shape.overlay).map(([k,v])=>[k,GraphCodec.cleanShape(v)]).filter(([,v])=>v!==undefined)):undefined;
    if(shape.array) return [];
    if(shape.object) return Object.fromEntries(Object.entries(shape.object).map(([k,v])=>[k,GraphCodec.cleanShape(v)]).filter(([,v])=>v!==undefined));
    return shape.value;
  }
  static encode(store,snapshot,workspaceId) {
    const inherited=Stage2Store.prototype.encode.call(store,snapshot,workspaceId),rows=new Map(),byPath=new Map(),shapes=new Map();
    for(const row of inherited.rows.values())byPath.set(JSON.stringify([row.placement.key,row.placement.path]),row);
    function index(shape){if(shape.ref)shapes.set(shape.ref,shape);for(const child of shape.array||Object.values(shape.overlay||shape.object||{}))index(child);}
    for(const layout of inherited.layouts.values())index(layout.shape);
    for(const row of inherited.rows.values()) {
      const path=row.placement.path,locator={collection:row.placement.key,path:[],array:typeof path.at(-1)==='number'};
      for(let i=0;i<path.length-(locator.array?1:0);i++){
        const ancestor=typeof path[i]==='number'?byPath.get(JSON.stringify([row.placement.key,path.slice(0,i+1)])):null;
        if(typeof path[i]==='number'&&!ancestor)throw Error('An array parent has no stable identity.');
        locator.path.push(ancestor?{ref:GraphCodec.identity(ancestor)}:path[i]);
      }
      const result={...row,locator,shell:GraphCodec.cleanShape(shapes.get(row.key))};delete result.placement;
      if(result.shell===undefined)delete result.shell;
      if(locator.array)result.order=path.at(-1)*1024;
      rows.set(result.key,result);
    }
    // A compact collection scaffold preserves empty arrays/objects. It does not
    // change when entries are appended or removed from an existing array.
    for(const layout of inherited.layouts.values()) {
      const scope=store.hooks.scope(layout.name)||'archive';
      const key=Stage2Store.recordKey(workspaceId,'collectionStructure',layout.name);
      rows.set(key,{key,workspaceId,entityType:'collectionStructure',id:layout.name,schemaVersion:1,scope,payload:{scaffold:GraphCodec.cleanShape(layout.shape)??null}});
    }
    const groups=new Map();
    for(const row of rows.values())if(row.locator?.array){const group=JSON.stringify(GraphCodec.stable(row.locator));if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row);}
    for(const group of groups.values()) {
      group.sort((a,b)=>a.order-b.order);
      const old=group.map(r=>store.persistedRows?.get(r.key)).filter(r=>r?.locator&&GraphCodec.equal(r.locator,group[0].locator));
      const oldSorted=[...old].sort((a,b)=>a.order-b.order||GraphCodec.identity(a).localeCompare(GraphCodec.identity(b)));
      const reordered=!Stage2Store.equal(old.map(GraphCodec.identity),oldSorted.map(GraphCodec.identity));
      if(!reordered){
        let previous=-1024;
        for(let i=0;i<group.length;i++){
          const current=group[i],existing=store.persistedRows?.get(current.key);
          if(existing?.locator&&GraphCodec.equal(existing.locator,current.locator))current.order=existing.order;
          else{const next=group.slice(i+1).map(r=>store.persistedRows?.get(r.key)).find(r=>r?.locator&&GraphCodec.equal(r.locator,current.locator));current.order=next?(previous+next.order)/2:previous+1024;}
          previous=current.order;
        }
      }
    }
    return {rows,layouts:inherited.layouts};
  }
  static decode(rows) {
    const data={},instances=new Map(),items=[...rows.values()].filter(r=>r.entityType!=='collectionStructure');
    for(const row of rows.values())if(row.entityType==='collectionStructure')data[row.id]=structuredClone(row.payload.scaffold);
    for(const row of items){let value=structuredClone(row.payload);if(row.shell&&value&&typeof value==='object'&&!Array.isArray(value))value={...structuredClone(row.shell),...value};instances.set(GraphCodec.identity(row),value);}
    function target(row){let parent=data,path=[row.locator.collection,...row.locator.path];
      for(let i=0;i<path.length;i++){
        const part=path[i];if(part&&typeof part==='object'){parent=instances.get(part.ref);if(parent===undefined)throw Error('A record parent is missing. Resolve its conflict first.');continue;}
        if(i===path.length-1)return {parent,key:part};
        if(parent[part]==null)parent[part]={};parent=parent[part];
      }
    }
    // Root objects must be installed before their child fields. Parent instances
    // are shared objects, so nested array construction is independent of row order.
    items.sort((a,b)=>a.locator.path.length-b.locator.path.length);
    for(const row of items.filter(r=>!r.locator.array)){
      const {parent,key}=target(row),value=instances.get(GraphCodec.identity(row));
      if(row.entityType==='categoryAllocation')parent[key]=value.amount;
      else parent[key]=value;
    }
    const groups=new Map();for(const row of items.filter(r=>r.locator.array)){const id=JSON.stringify(GraphCodec.stable(row.locator));if(!groups.has(id))groups.set(id,[]);groups.get(id).push(row);}
    for(const group of groups.values()){
      group.sort((a,b)=>a.order-b.order||GraphCodec.identity(a).localeCompare(GraphCodec.identity(b)));
      const {parent,key}=target(group[0]);parent[key]=group.map(r=>instances.get(GraphCodec.identity(r)));
    }
    for(const [prefix,index] of [['log:','log-index'],['mlog:','mlog-idx']])data[index]=Object.keys(data).filter(k=>k.startsWith(prefix)&&Array.isArray(data[k])&&data[k].length).map(k=>k.slice(prefix.length)).sort();
    return data;
  }
  static wire(row){if(!row)return null;const result=structuredClone(row);delete result.key;delete result.workspaceId;return result;}
  static local(row,workspaceId){return {...structuredClone(row),workspaceId,key:Stage2Store.recordKey(workspaceId,row.entityType,row.id)};}
  static stable(value){if(Array.isArray(value))return value.map(GraphCodec.stable);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,GraphCodec.stable(value[k])]));return value;}
  static equal(a,b){return JSON.stringify(GraphCodec.stable(a??null))===JSON.stringify(GraphCodec.stable(b??null));}
  static links(row){if(!row)return [];const p=row.payload||{},links=(row.locator?.path||[]).filter(x=>x?.ref).map(x=>x.ref),add=(type,id)=>{if(id)links.push(JSON.stringify([type,id]));};
    if(row.entityType==='activity')add('activityDefinition',p.activityId);
    if(row.entityType==='metricObservation')add('metricDefinition',p.metricId);
    if(row.entityType==='stay')add('place',p.placeId);
    if(row.entityType==='visit'){add('place',p.placeId);add('stay',p.stayId);for(const id of p.entryIds||[])add('activity',id);}
    if(row.entityType==='goal'&&p.parentId&&p.parentId!=='compass')add('goal',p.parentId);
    return links;
  }
}
