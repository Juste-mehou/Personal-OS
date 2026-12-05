/* Search for an activity (v0.9.80; a picker for Spirit since v0.9.81).
   The entry form's top line ("Choose activity", or where you are in the layers) is also a search
   field: typing lists the matching activities, each with the layers it sits under, in place of the
   layers. Enter (or Go on a phone) takes the first match, the arrow keys move, Escape clears.
   Only activities at the last level can be found (no sub-activities under them), never a bucket,
   never an archived one or one under an archived layer: the same activities Spirit may use.
   On a computer the entry form's field takes the keyboard as soon as the form opens, except an
   editor brought back by a reload. Typing a search does not count as editing the entry.
   ActivitySearch.picker() is the same search as a field of its own, for Spirit: wherever it needs
   you to choose (it does not know, or was told a layer rather than an activity), it shows this,
   started with what it was told so that what is under it is already listed. */
const ActivitySearch={
 fold(s){return String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();},
 /* Every activity at the last level, with its bucket, its first-level parent and the layers above it. */
 options(taxonomy,buckets){const out=[],live=n=>(n?.children||[]).filter(c=>!c.archived);
  const ids=buckets?Object.keys(buckets):(taxonomy||[]).map(n=>n.id);
  for(const id of ids){const b=(taxonomy||[]).find(n=>n.id===id);if(!b||b.archived)continue;const bl=buckets?.[id]?.label||b.label;
   const walk=(n,first,path)=>{const kids=live(n);if(!kids.length){out.push({node:n,bucket:id,parent:first,path});return;}for(const c of kids)walk(c,first,[...path,n.label]);};
   for(const a of live(b)){const ac=live(a);if(!ac.length)out.push({node:a,bucket:id,parent:null,path:[bl]});else for(const c of ac)walk(c,a,[bl,a.label]);}}
  return out;},
 /* Is this activity one that can be chosen (last level, not a bucket, nothing archived above it)? */
 choosable(taxonomy,id){return !!id&&this.options(taxonomy).some(o=>o.node.id===id);},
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
  return parts;},
 /* A search field of its own, with its matches under it. The chosen activity reads as the field's
    placeholder ("Self › Exercise"); typing searches, a pick calls onPick({id, label, path}). `query`
    starts the search (what Spirit was told: a layer lists what is under it). `none` names the empty
    choice when there is one (a calendar's default: "Let Spirit choose"). */
 picker({taxonomy,value=null,query='',placeholder='Which activity? Search…',label='Activity',none=null,onPick}){
  const make=(tag,props={},...kids)=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props))if(v!=null&&v!==false)k==='text'?n.textContent=v:k==='class'?n.className=v:n.setAttribute(k,v===true?'':v);n.append(...kids);return n;};
  const svgNS='http://www.w3.org/2000/svg',svg=document.createElementNS(svgNS,'svg'),c=document.createElementNS(svgNS,'circle'),l=document.createElementNS(svgNS,'path');
  svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');Object.entries({cx:7,cy:7,r:4.5}).forEach(([k,v])=>c.setAttribute(k,v));l.setAttribute('d','M10.4 10.4 14 14');svg.append(c,l);
  const options=this.options(taxonomy),listId='pos-ap-'+Math.random().toString(36).slice(2,9);let cur=value,q=query,i=0;
  const full=id=>{const o=options.find(o=>o.node.id===id);return o?[...o.path,o.node.label].join(' › '):'';};
  const input=make('input',{type:'search','data-pos-activity-search':'','aria-label':label,role:'combobox','aria-autocomplete':'list','aria-controls':listId,enterkeyhint:'go',autocomplete:'off',autocorrect:'off',autocapitalize:'off',spellcheck:'false'});input.value=q;
  const list=make('div',{class:'pos-activity-results'}),clear=none?make('button',{type:'button',class:'pos-activity-none-pick',text:none}):null;
  const box=make('div',{class:'pos-activity-picker'},make('label',{class:'pos-activity-search'},svg,input),clear||'',list);
  const pick=o=>{cur=o?o.node.id:null;q='';i=0;input.value='';draw();onPick?.(o?{id:o.node.id,label:o.node.label,path:[...o.path,o.node.label]}:null);};
  const draw=()=>{const {results,more,tokens}=this.search(options,q);i=Math.min(i,Math.max(0,results.length-1));
   input.placeholder=cur?full(cur)||placeholder:none&&!q?none:placeholder;box.dataset.chosen=String(!!cur);box.dataset.value=cur||'';input.setAttribute('aria-expanded',String(!!q.trim()));
   if(results[i]&&q.trim())input.setAttribute('aria-activedescendant',listId+'-'+i);else input.removeAttribute('aria-activedescendant');
   if(clear)clear.hidden=!cur||!!q.trim();
   if(!q.trim()){list.replaceChildren();return;}
   if(!results.length){list.replaceChildren(make('p',{class:'pos-activity-none',role:'status',text:'No activity matches “'+q.trim()+'”.'}));return;}
   const lb=make('div',{id:listId,role:'listbox','aria-label':'Matching activities'});
   results.forEach((o,n)=>{const b=make('button',{type:'button',id:listId+'-'+n,role:'option','aria-selected':String(n===i)},make('span',{class:'pos-activity-dot',style:'background:'+(o.node.color||'#888')}));
    const lab=make('span',{class:'pos-activity-label'});const f=this.fold(o.node.label);
    if(f.length===o.node.label.length&&tokens.length){const on=new Array(f.length).fill(false);for(const t of tokens){let k=f.indexOf(t);while(k>=0){for(let m=k;m<k+t.length;m++)on[m]=true;k=f.indexOf(t,k+t.length);}}
     let k=0;while(k<f.length){let e=k;while(e<f.length&&on[e]===on[k])e++;const t=o.node.label.slice(k,e);lab.append(on[k]?make('b',{text:t}):t);k=e;}}else lab.textContent=o.node.label;
    b.append(lab,make('span',{class:'pos-activity-path',text:o.path.join(' › ')}));
    b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('mouseenter',()=>{if(i!==n){i=n;draw();}});b.addEventListener('click',()=>pick(o));lb.append(b);});
   list.replaceChildren(lb,...(more?[make('small',{class:'pos-activity-more',text:more+' more: keep typing to narrow it down'})]:[]));};
  input.addEventListener('input',()=>{q=input.value;i=0;draw();});
  input.addEventListener('keydown',e=>{const {results}=this.search(options,q);
   if(e.key==='ArrowDown'&&results.length){e.preventDefault();i=(i+1)%results.length;draw();}
   else if(e.key==='ArrowUp'&&results.length){e.preventDefault();i=(i-1+results.length)%results.length;draw();}
   else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(results[i]&&q.trim())pick(results[i]);}
   else if(e.key==='Escape'&&q){e.preventDefault();e.stopPropagation();q='';input.value='';draw();}});
  clear?.addEventListener('click',()=>pick(null));
  draw();box.value=()=>cur;return box;}};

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

/* The picker inside React (Spirit's day panel). */
function Stage2ActivityPicker(props){const host=g.useRef(null),latest=g.useRef(props);latest.current=props;
 g.useEffect(()=>{const el=ActivitySearch.picker({...props,onPick:o=>latest.current.onPick?.(o)});host.current.replaceChildren(el);if(props.autoFocus)el.querySelector('input')?.focus({preventScroll:true});},[props.value||'',props.query||'',JSON.stringify(props.taxonomy||[])]);
 return g.createElement('div',{ref:host,className:'pos-activity-picker-host'});}
