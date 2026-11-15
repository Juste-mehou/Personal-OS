/* Search for an activity in the entry form (v0.9.80).
   The form's top line ("Choose activity", or where you are in the layers) is also a search field:
   typing lists the matching activities, each with the layers it sits under, in place of the layers.
   Enter (or Go on a phone) takes the first match, the arrow keys move through them, Escape clears.
   Only what the layered picker offers can be found: an activity with no sub-activities, a
   sub-activity with none of its own, or anything one level below that; archived ones never.
   On a computer the field takes the keyboard as soon as you open a form, except an editor brought
   back by a reload. Typing a search does not count as editing the entry. */
const ActivitySearch={
 fold(s){return String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();},
 /* Everything the layered picker can choose, with its bucket and first-level parent. */
 options(taxonomy,buckets){const out=[],live=n=>(n?.children||[]).filter(c=>!c.archived);
  const ids=buckets?Object.keys(buckets):(taxonomy||[]).map(n=>n.id);
  for(const id of ids){const b=(taxonomy||[]).find(n=>n.id===id);if(!b||b.archived)continue;const bl=buckets?.[id]?.label||b.label;
   for(const a of live(b)){const ac=live(a);if(!ac.length){out.push({node:a,bucket:id,parent:null,path:[bl]});continue;}
    for(const s of ac){const sc=live(s);if(!sc.length)out.push({node:s,bucket:id,parent:a,path:[bl,a.label]});
     else for(const t of sc)out.push({node:t,bucket:id,parent:a,path:[bl,a.label,s.label]});}}}
  return out;},
 /* Every word typed must appear in the activity or in a layer above it. Best first: the name
    itself, then names starting with it, then names with words starting with each word typed, then
    the rest; shorter names first among equals. */
 search(options,query,limit=8){const q=this.fold(query).trim().replace(/\s+/g,' ');if(!q)return {results:[],more:0,tokens:[]};const tokens=q.split(' ');
  const scored=[];
  for(const o of options){const label=this.fold(o.node.label),path=this.fold(o.path.join(' '));
   if(!tokens.every(t=>label.includes(t)||path.includes(t)))continue;
   const words=label.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
   const score=label===q?0:label.startsWith(q)?1:tokens.every(t=>words.some(w=>w.startsWith(t)))?2:tokens.every(t=>label.includes(t))?3:tokens.some(t=>label.includes(t))?4:5;
   scored.push({o,score});}
  scored.sort((a,b)=>a.score-b.score||a.o.node.label.length-b.o.node.label.length||a.o.node.label.localeCompare(b.o.node.label));
  return {results:scored.slice(0,limit).map(x=>x.o),more:Math.max(0,scored.length-limit),tokens};},
 /* The label with the typed words in bold (when folding kept its length, so positions line up). */
 marked(label,tokens){const el=g.createElement,f=this.fold(label);if(f.length!==label.length||!tokens.length)return label;
  const on=new Array(label.length).fill(false);for(const t of tokens){let i=f.indexOf(t);while(i>=0){for(let k=i;k<i+t.length;k++)on[k]=true;i=f.indexOf(t,i+t.length);}}
  const parts=[];let k=0;while(k<label.length){let e=k;while(e<label.length&&on[e]===on[k])e++;const text=label.slice(k,e);parts.push(on[k]?el('b',{key:k},text):text);k=e;}
  return parts;}};

/* The search field, in the form's top line. `find` is {q, i}: the text and the highlighted match. */
function Stage2ActivitySearch({find,setFind,taxonomy,buckets,placeholder,onPick,listId}){const el=g.createElement,ref=g.useRef(null);
 const options=g.useMemo(()=>ActivitySearch.options(taxonomy,buckets),[taxonomy,buckets]),{results}=ActivitySearch.search(options,find.q);
 g.useEffect(()=>{try{if(window.Stage2EntryForms?.userAt&&matchMedia('(pointer:fine)').matches)ref.current?.focus({preventScroll:true});}catch{}},[]);
 const i=Math.min(find.i,Math.max(0,results.length-1)),open=find.q.trim()!=='';
 const key=e=>{if(e.key==='ArrowDown'&&results.length){e.preventDefault();setFind({q:find.q,i:(i+1)%results.length});}
  else if(e.key==='ArrowUp'&&results.length){e.preventDefault();setFind({q:find.q,i:(i-1+results.length)%results.length});}
  else if(e.key==='Enter'){e.preventDefault();if(results[i])onPick(results[i]);}
  else if(e.key==='Escape'&&find.q){e.preventDefault();e.stopPropagation();setFind({q:'',i:0});}};
 return el('label',{className:'pos-activity-search'},
  el('svg',{viewBox:'0 0 16 16','aria-hidden':'true'},el('circle',{cx:7,cy:7,r:4.5}),el('path',{d:'M10.4 10.4 14 14'})),
  el('input',{ref,type:'search','data-pos-activity-search':'',value:find.q,placeholder,'aria-label':'Search activities',role:'combobox','aria-autocomplete':'list','aria-expanded':open,'aria-controls':listId,
   'aria-activedescendant':open&&results[i]?listId+'-'+i:undefined,enterKeyHint:'go',autoComplete:'off',autoCorrect:'off',autoCapitalize:'off',spellCheck:false,
   onChange:e=>setFind({q:e.target.value,i:0}),onKeyDown:key}));}

/* The matches, shown in place of the layers while there is text in the field. */
function Stage2ActivityResults({find,setFind,taxonomy,buckets,onPick,listId}){const el=g.createElement;
 const options=g.useMemo(()=>ActivitySearch.options(taxonomy,buckets),[taxonomy,buckets]),{results,more,tokens}=ActivitySearch.search(options,find.q);
 const i=Math.min(find.i,Math.max(0,results.length-1));
 if(!results.length)return el('p',{className:'pos-activity-none',role:'status'},'No activity matches “'+find.q.trim()+'”.');
 return el('div',{className:'pos-activity-results'},
  el('div',{id:listId,role:'listbox','aria-label':'Matching activities'},results.map((o,n)=>el('button',{type:'button',key:o.node.id,id:listId+'-'+n,role:'option','aria-selected':n===i,
   onMouseDown:e=>e.preventDefault(),onMouseEnter:()=>n!==i&&setFind({q:find.q,i:n}),onClick:()=>onPick(o)},
   el('span',{className:'pos-activity-dot',style:{background:o.node.color||buckets?.[o.bucket]?.col||'#888'}}),
   el('span',{className:'pos-activity-label'},ActivitySearch.marked(o.node.label,tokens)),
   el('span',{className:'pos-activity-path'},o.path.join(' › '))))),
  more?el('small',{className:'pos-activity-more'},more+' more: keep typing to narrow it down'):null);}
