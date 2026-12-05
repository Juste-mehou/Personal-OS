/* The activity, on the row (v0.9.126). A click on an entry's name (or Enter on it) opens a small popover: the
   activity's place in the taxonomy, a search to change it, and the activities logged together with it.
   - Changing the activity saves at once through the day's onEdit (long form, the rest unchanged): validation,
     Ctrl+Z and the question about recurring entries apply.
   - Logged together: entries that share a `groupId` split one block of time, the first holding its start
     (as "+ Log together with…" has always saved them). Each part shows its share in fifths of the block. "+ with…"
     adds an activity to the block with 1/5, taken from the largest part; − and + move a fifth between a part and
     the first one; ✕ gives a part's time back to the first. The block's length never changes, so nothing else in
     the day moves. At most five parts. An entry that was alone becomes the first part of a new block, so any
     entry can be logged together, not only a new one. These go directly to the day, with a note that can undo.
   A locked entry's name asks for "unlock" first, as its times do. */
const Stage2Together={MAX:5,
 len(e){return e.requestedDurationMin??e.durationMin??0;},
 members(rows,entry){return entry?.groupId?rows.filter(e=>e.groupId===entry.groupId):entry?[entry]:[];},
 /* Shares in fifths: each later part rounded (at least 1), the first gets what is left (at least 1). */
 fifths(parts){const total=parts.reduce((s,e)=>s+this.len(e),0)||1,rest=parts.slice(1).map(e=>Math.max(1,Math.round(5*this.len(e)/total)));
  let first=5-rest.reduce((s,w)=>s+w,0);while(first<1){const k=rest.indexOf(Math.max(...rest));rest[k]--;first++;}return [first,...rest];},
 /* Lengths for these shares: the later parts their fifths of the block, the first the rest. */
 lengths(total,weights){const rest=weights.slice(1).map(w=>Math.round(total*w/5));return [total-rest.reduce((s,n)=>s+n,0),...rest];},
 apply(rows,parts,weights){const total=parts.reduce((s,e)=>s+this.len(e),0),lens=this.lengths(total,weights),byId=new Map(parts.map((e,i)=>[e.id,lens[i]]));
  return rows.map(e=>byId.has(e.id)?{...e,durationMin:byId.get(e.id),requestedDurationMin:byId.get(e.id)}:e);},
 add(rows,entry,activityId,dateKey){
  const parts=this.members(rows,entry);if(parts.length>=this.MAX)return null;
  const gid=entry.groupId||'grp'+crypto.randomUUID(),w=this.fifths(parts),big=w.indexOf(Math.max(...w));if(w[big]<2)return null;w[big]--;
  const fresh={id:crypto.randomUUID(),date:dateKey,activityId,durationMin:0,requestedDurationMin:0,note:null,planned:true,startTime:null,cost:null,locked:false,categoryId:null,groupId:gid,loggedAt:new Date().toISOString()};
  const tagged=rows.map(e=>parts.some(p=>p.id===e.id)?{...e,groupId:gid}:e),last=tagged.findIndex(e=>e.id===parts.at(-1).id);
  const withNew=[...tagged.slice(0,last+1),fresh,...tagged.slice(last+1)];
  return this.apply(withNew,[...parts.map(p=>withNew.find(e=>e.id===p.id)),fresh],[...w,1]);},
 move(rows,entry,partId,step){const parts=this.members(rows,entry),i=parts.findIndex(e=>e.id===partId);if(i<1)return null;
  const w=this.fifths(parts);if(w[i]+step<1||w[0]-step<1)return null;w[i]+=step;w[0]-=step;return this.apply(rows,parts,w);},
 remove(rows,entry,partId){const parts=this.members(rows,entry),i=parts.findIndex(e=>e.id===partId);if(i<1)return null;
  const first=parts[0],gone=parts[i],left=parts.length-1,len=this.len(first)+this.len(gone);
  return rows.filter(e=>e.id!==partId).map(e=>{if(e.id===first.id){const n={...e,durationMin:len,requestedDurationMin:len};if(left<2)delete n.groupId;return n;}if(left<2&&e.groupId===first.groupId){const n={...e};delete n.groupId;return n;}return e;});}};
window.Stage2Together=Stage2Together;

/* One day's entries changed at once, with the note that can undo it while the day is as it left it. */
function stage2PatchDay(dateKey,change,text){
 const before=Stage2Split.log(dateKey),next=change(before);if(!next)return false;
 stage2Repository.commit({['log:'+dateKey]:next});
 if(text)Stage2Split.note(text,()=>{if(JSON.stringify(Stage2Split.log(dateKey))!==JSON.stringify(next))return 'The day has changed since, so this can no longer be undone here.';stage2Repository.commit({['log:'+dateKey]:before});return '';});
 return true;
}
window.stage2PatchDay=stage2PatchDay;

/* Rendered beside each row's name; opens when the row says its name was pressed (pos-row-activity). */
function Stage2RowActivity({entry,dateKey,onEdit,openEditor}){
 const [open,setOpen]=g.useState(false),anchor=g.useRef(null),latest=g.useRef(openEditor);latest.current=openEditor;
 g.useEffect(()=>{const on=ev=>{if(ev.detail!==entry.id)return;anchor.current=document.querySelector('#entryrow-'+CSS.escape(entry.id)+' [data-pos-name]');setOpen(o=>!o);};
  /* Spirit's "Edit" opens the entry's editor (until the editor goes, v0.9.127). */
  const full=ev=>{if(ev.detail===entry.id)latest.current?.();};
  addEventListener('pos-row-activity',on);addEventListener('pos-row-editor',full);return()=>{removeEventListener('pos-row-activity',on);removeEventListener('pos-row-editor',full);};},[entry.id]);
 return open?g.createElement(Stage2ActivityPop,{entry,dateKey,onEdit,openEditor,anchor,onDone:()=>setOpen(false)}):null;
}
window.Stage2RowActivity=Stage2RowActivity;

function Stage2ActivityPop({entry,dateKey,onEdit,openEditor,anchor,onDone}){
 const hm=m=>{const h=Math.floor(m/60),n=m%60;return h&&n?h+'h '+n+'m':h?h+'h':n+'m';};
 const el=g.createElement,taxonomy=stage2Repository.read('taxonomy')||[],[adding,setAdding]=g.useState(false);
 const rows=Stage2Split.log(dateKey),parts=Stage2Together.members(rows,entry),w=Stage2Together.fifths(parts);
 const name=id=>Stage2Split.label(id),path=id=>{const o=ActivitySearch.options(taxonomy).find(o=>o.node.id===id);return o?[...o.path,o.node.label].join(' › '):name(id);};
 const close=()=>{onDone();};
 const change=o=>{if(!o||o.id===entry.activityId)return;close();anchor.current?.focus();
  onEdit(entry.id,o.id,Stage2Together.len(entry),entry.note||null,entry.planned!==false,entry.startTime||null);};
 const day=(fn,text)=>stage2PatchDay(dateKey,fn,text);
 const add=o=>{if(!o)return;setAdding(false);const done=day(rs=>Stage2Together.add(rs,rs.find(e=>e.id===entry.id),o.id,dateKey),
  `${name(o.id)} is now logged together with ${parts.map(p=>name(p.activityId)).join(', ')}.`);if(!done)Stage2Split.note('A block holds at most five activities, each at least a fifth.',()=>'');};
 const move=(p,step)=>day(rs=>Stage2Together.move(rs,rs.find(e=>e.id===entry.id),p.id,step),null);
 const remove=p=>{day(rs=>Stage2Together.remove(rs,rs.find(e=>e.id===entry.id),p.id),`${name(p.activityId)} is no longer logged with ${name(parts[0].activityId)}; its time went back to it.`);if(p.id===entry.id)close();};
 const full=parts.length>=Stage2Together.MAX||Math.max(...w)<2;
 return el(Stage2RowPop,{anchor,title:'Activity',label:name(entry.activityId),name:'activity',wide:true,onOutside:close,onEscape:close},
  el('div',{className:'pos-act-path'},path(entry.activityId)),
  el(Stage2ActivityPicker,{taxonomy,label:'Change the activity',placeholder:'Change to… search',onPick:change}),
  el('div',{className:'pos-act-together',role:'group','aria-label':'Logged together'},
   parts.length>1&&el('div',{className:'pos-act-head'},'Logged together, one block of '+hm(parts.reduce((s,e)=>s+Stage2Together.len(e),0))),
   parts.length>1&&parts.map((p,i)=>el('div',{key:p.id,className:'pos-act-part'+(p.id===entry.id?' is-this':'')},
    el('span',{className:'pos-act-name'},name(p.activityId)),
    i>0&&el('button',{type:'button','aria-label':'Less of '+name(p.activityId),disabled:w[i]<=1,onClick:()=>move(p,-1)},'−'),
    el('span',{className:'pos-act-share','aria-label':w[i]+' fifths'},w[i]+'/5'),
    i>0&&el('button',{type:'button','aria-label':'More of '+name(p.activityId),disabled:w[0]<=1,onClick:()=>move(p,1)},'+'),
    i===0?el('span',{className:'pos-act-first'},'first'):el('button',{type:'button',className:'pos-act-x','aria-label':'Stop logging '+name(p.activityId)+' together',onClick:()=>remove(p)},'✕'))),
   adding?el(Stage2ActivityPicker,{taxonomy,label:'Log together with',placeholder:'Log together with… search',autoFocus:true,onPick:add})
    :el('button',{type:'button',className:'pos-price-add',disabled:full,title:full?'A block holds at most five activities, each at least a fifth':undefined,onClick:()=>setAdding(true)},'+ with…')),
  openEditor&&el('button',{type:'button',className:'pos-act-full',onClick:()=>{close();openEditor();}},'All fields…'));
}
