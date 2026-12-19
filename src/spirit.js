const PersonalOSSpirit=(()=>{
 const STORE_PREFIX='pos:spirit:v1:',WEBLLM_URL='https://esm.run/@mlc-ai/web-llm@0.2.87';
 const isPhone=()=>matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<820;
 const DEFAULTS={runtime:'auto',serverUrl:'http://localhost:11434',serverModel:'',browserModel:'',browserReady:false,
  autoPlan:true,threshold:0.6,lookbackDays:56,halfLifeDays:21,minOccurrences:3,showOrb:true,nudges:true};
 const WEEKDAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const dayList=ds=>{const k=[...ds].sort().join('');return k==='0123456'?'every day':k==='12345'?'weekdays':k==='06'?'weekends':[...ds].sort().map(d=>WEEKDAYS[d].slice(0,3)).join(', ');};

 /* ── small utilities ─────────────────────────────────────────────────────── */
 const repo=()=>stage2Repository;
 const ready=()=>!!(stage2Repository?.active&&stage2Workspaces);
 const toMin=t=>PersonalOSKernel.parseTime(t),toTime=m=>PersonalOSKernel.formatTime(Math.round(m));
 let dayStartMemo=null;const dayStart=()=>{const ref=repo().ref('settings');if(dayStartMemo&&dayStartMemo.ref===ref)return dayStartMemo.value;const value=repo().read('settings')?.dayStart||J;dayStartMemo={ref,value};return value;};
 const dayStartMin=()=>toMin(dayStart());
 const today=()=>PersonalOSKernel.deviceLogicalToday(dayStart());
 const addDays=(date,n)=>{const [y,m,d]=date.split('-').map(Number),x=new Date(y,m-1,d+n,12);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
 const weekday=date=>new Date(date+'T12:00:00').getDay();
 const isWeekend=date=>[0,6].includes(weekday(date));
 const daysBetween=(a,b)=>Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5);
 const nowMin=()=>{const n=new Date();return PersonalOSSchedule.minute(PersonalOSKernel.formatTime(n.getHours()*60+n.getMinutes()),dayStartMin());};
 const round5=m=>Math.round(m/5)*5;
 const fmtDur=m=>{m=Math.round(m);const h=Math.floor(m/60),r=m%60;return h&&r?h+'h '+r+'m':h?h+'h':r+'m';};
 const log=date=>{const rows=repo().read('log:'+date);return Array.isArray(rows)?rows:[];};
 const planOf=entries=>PersonalOSSchedule.plan(entries,dayStart());
 function uuidFrom(text){let a=0xdeadbeef,b=0x41c6ce57,c=0x9e3779b9,d=0x85ebca6b;for(let i=0;i<text.length;i++){const k=text.charCodeAt(i);a=Math.imul(a^k,2654435761);b=Math.imul(b^k,1597334677);c=Math.imul(c^k,2246822507);d=Math.imul(d^k,3266489909);}
  for(let i=0;i<4;i++){a=Math.imul(a^(b>>>15),2246822507);b=Math.imul(b^(c>>>13),3266489909);c=Math.imul(c^(d>>>16),2654435761);d=Math.imul(d^(a>>>13),1597334677);}
  const hex=[a,b,c,d].map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-'+(8|(parseInt(hex[16],16)&3)).toString(16)+hex.slice(17,20)+'-'+hex.slice(20,32);}
 function h(tag,attrs={},...kids){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs||{})){if(v==null||v===false)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else n.setAttribute(k,v===true?'':v);}for(const kid of kids.flat())if(kid!=null&&kid!==false)n.append(kid);return n;}

 /* ── memory: learned state syncs with the workspace, device settings and chat stay here ──
    The workspace key `spirit-v1` (account scope) holds what Spirit learns, so every device
    sees the same dismissals, mutes and daily ledger. Each device writes only its own records
    (`dismissed:<device>`, `unmuted:<device>`, `ledger:<date>:<device>`), so two devices never
    edit the same record and no sync conflict can arise; reading combines all of them.
    Thresholds live in one shared `settings` record. Model choices, auto-planning, the orb,
    conversations and briefs stay in this device's localStorage, which also keeps a mirror of
    the learned state so that an older app version on another device cannot erase it. */
 const SYNC_KEY='spirit-v1',SHARED=['threshold','lookbackDays','halfLifeDays','minOccurrences','nudges'];
 const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)):x);
 /* The server requires that a record's payload carries no other id than the record's own, so a
    rule is stored without its id; the record name ('rule:<id>') carries it. */
 const ruleRecord=({id,...rest})=>rest;
 /* The same for to-dos, learned notes and recorded answers (v0.9.85): they were sent with their id, so the server refused them. */
 const bare=v=>v&&typeof v==='object'&&'id' in v?(({id,...rest})=>rest)(v):v;
 /* The to-dos' shared bookkeeping: lines already seen, activities learned, settings, repeating lines, declined swaps. */
 function todoMeta(s){return {baselined:s.todoBaselined||null,seen:s.todoSeen||{},learn:s.todoLearn||{},settings:s.todoSettings||null,repeats:s.todoRepeats||{},declines:s.todoDeclines||{},protectAsked:s.todoProtectAsked||{}};}
 function mergeTodoMeta(s,v){if(v.baselined&&(!s.todoBaselined||v.baselined<s.todoBaselined))s.todoBaselined=v.baselined;
  s.todoSeen={...(v.seen||{}),...(s.todoSeen||{})};s.todoLearn={...(s.todoLearn||{})};for(const [k,x] of Object.entries(v.learn||{}))if(!s.todoLearn[k]||(x?.at||'')>(s.todoLearn[k].at||''))s.todoLearn[k]=x;
  if(v.settings&&(!s.todoSettings||(v.settings.updatedAt||'')>(s.todoSettings.updatedAt||'')))s.todoSettings=v.settings;
  s.todoRepeats={...(s.todoRepeats||{})};for(const [k,x] of Object.entries(v.repeats||{}))s.todoRepeats[k]={...x,...(s.todoRepeats[k]||{}),answered:!!(x?.answered||s.todoRepeats[k]?.answered)};
  s.todoDeclines={...(s.todoDeclines||{})};for(const [k,d] of Object.entries(v.declines||{}))s.todoDeclines[k]=[...new Set([...(s.todoDeclines[k]||[]),...(Array.isArray(d)?d:[])])].sort();
  s.todoProtectAsked={...(v.protectAsked||{}),...(s.todoProtectAsked||{})};return s;}
 const Memory={
  key(){return STORE_PREFIX+repo().info().id;},
  device(){return String(repo().deviceId||'device').replace(/[^A-Za-z0-9-]/g,'').slice(0,64)||'device';},
  synced(){const v=repo().read(SYNC_KEY);return v&&typeof v==='object'&&!Array.isArray(v)?v:{};},
  mergeLedger(state,date,v){if(!v||!Array.isArray(v.planned))return;const cur=state.ledger[date]??={at:v.at||null,planned:[]};
   for(const p of v.planned){if(!p||!p.id)continue;const have=cur.planned.find(x=>x.id===p.id);if(!have)cur.planned.push({...p});else if(!have.outcome&&p.outcome)have.outcome=p.outcome;}
   if(v.at&&(!cur.at||v.at>cur.at))cur.at=v.at;},
  merge(state,synced){
   for(const [k,v] of Object.entries(synced||{})){
    if(k.startsWith('dismissed:')){for(const [key,dates] of Object.entries(v||{}))if(Array.isArray(dates))state.dismissed[key]=[...new Set([...(state.dismissed[key]||[]),...dates.filter(d=>typeof d==='string')])].sort();}
    else if(k.startsWith('unmuted:')){for(const [key,on] of Object.entries(v||{}))if(on===true)state.unmuted[key]=true;}
    else if(k.startsWith('ledger:')){const date=k.split(':')[1];if(/^\d{4}-\d{2}-\d{2}$/.test(date))this.mergeLedger(state,date,v);}
    else if(k==='settings'&&v&&typeof v==='object'){for(const f of SHARED)if(v[f]!==undefined)state.settings[f]=v[f];}
    /* One record per rule; the newest edit wins (a deleted rule is kept as a dated tombstone). */
    else if(k.startsWith('rule:')&&v&&typeof v==='object'){const id=k.slice(5),cur=state.rules[id];if(!cur||(v.updatedAt||'')>(cur.updatedAt||''))state.rules[id]={...v,id};}
    /* Owner to-dos (spirit-todos.js): one record per to-do, the newest edit wins; their bookkeeping merges by union. */
    else if(k.startsWith('todo:')&&v&&typeof v==='object'){const id=k.slice(5),cur=(state.todos??={})[id];if(!cur||(v.updatedAt||'')>(cur.updatedAt||''))state.todos[id]={...v,id};}
    else if(k==='todos-meta'&&v&&typeof v==='object')mergeTodoMeta(state,v);
    /* What Spirit learned about the owner from their answers (newest edit wins; forgetting is a dated tombstone), and the answers it learned from. */
    else if(k.startsWith('pref:')&&v&&typeof v==='object'){const id=k.slice(5),cur=(state.prefs??={})[id];if(!cur||(v.updatedAt||'')>(cur.updatedAt||''))state.prefs[id]={...v,id};}
    else if(k.startsWith('arec:')&&v&&typeof v==='object'&&(v.at||'')>=(state.arecCut||'')){const id=k.slice(5),cur=(state.arecs??={})[id];if(!cur||(v.updatedAt||'')>(cur.updatedAt||''))state.arecs[id]={...v,id};}
    /* Each device writes only its own decisions; the others are read to honour them everywhere. */
    else if(k.startsWith('decisions:')&&v&&typeof v==='object'){const dev=k.slice(10);
     if(dev===this.device()){for(const [date,ids] of Object.entries(v.rejected||{}))state.decisions.rejected[date]={...ids,...(state.decisions.rejected[date]||{})};
      for(const [key,x] of Object.entries(v.suggestions||{}))state.decisions.suggestions[key]??=x;
      for(const [date,j] of Object.entries(v.judged||{}))state.decisions.judged[date]??=j;
      for(const [date,ids] of Object.entries(v.dismissed||{}))state.decisions.dismissed[date]={...ids,...(state.decisions.dismissed[date]||{})};
      for(const [date,ids] of Object.entries(v.auto||{}))state.decisions.auto[date]={...ids,...(state.decisions.auto[date]||{})};}
     else state.peerDecisions[dev]=v;}
   }
   return state;},
  load(){let s={};try{s=JSON.parse(localStorage.getItem(this.key())||'{}');}catch{}
   s.settings={...DEFAULTS,...(s.settings||{})};s.ledger??={};s.dismissed??={};s.unmuted??={};s.chat??=[];s.briefs??={};s.sent??=[];
   s.calendars??={};s.undos??={};s.rules??={};s.decisions??={};s.decisions.rejected??={};s.decisions.suggestions??={};s.decisions.judged??={};s.decisions.dismissed??={};s.decisions.auto??={};s.exchanges??=[];s.qdrafts??={};s.qtyped??={};s.qrefine??={};s.prefs??={};s.arecs??={};s.later??={};s.peerDecisions={};s.todos??={};s.todoSeen??={};s.todoLearn??={};s.todoRepeats??={};s.todoDeclines??={};s.todoProtectAsked??={};
   this.lastSynced=canon(this.synced());return this.merge(s,this.synced());},
  prune(state){const cut=addDays(today(),-45);for(const d of Object.keys(state.ledger))if(d<cut)delete state.ledger[d];
   for(const [k,dates] of Object.entries(state.dismissed)){state.dismissed[k]=dates.filter(d=>d>=cut);if(!state.dismissed[k].length)delete state.dismissed[k];}
   for(const d of Object.keys(state.briefs))if(d<addDays(today(),-7))delete state.briefs[d];
   for(const k of ['rejected','judged','dismissed','auto'])for(const d of Object.keys(state.decisions[k]||{}))if(d<(k==='rejected'?cut:addDays(today(),-7)))delete state.decisions[k][d];
   for(const [id,r] of Object.entries(state.rules))if(r.deleted&&(r.updatedAt||'')<cut)delete state.rules[id];
   for(const [id,u] of Object.entries(state.undos||{}))if(u.at<Date.now()-30*864e5)delete state.undos[id];
   for(const id of Object.keys(state.calendars||{}))if(!state.rules[id]||state.rules[id].deleted)delete state.calendars[id];
   state.chat=state.chat.filter(m=>!m.at||m.at>=Date.now()-30*864e5).slice(-400);state.exchanges=(state.exchanges||[]).filter(x=>x.at>=Date.now()-30*864e5).slice(-EXCHANGE_MAX);for(const [k,d] of Object.entries(state.qrefine||{}))if(!d?.at||d.at<Date.now()-30*864e5)delete state.qrefine[k];for(const [k,d] of Object.entries(state.qtyped||{}))if(!d?.at||d.at<Date.now()-30*864e5)delete state.qtyped[k];for(const [k,d] of Object.entries(state.qdrafts||{}))if(d.at<Date.now()-30*864e5)delete state.qdrafts[k];for(const [k,t] of Object.entries(state.later||{}))if(t<Date.now())delete state.later[k];state.sent=state.sent.slice(-30);return cut;},
  save(state){try{const cut=this.prune(state);const {_sharedChanged,peerDecisions,...local}=state;localStorage.setItem(this.key(),JSON.stringify(local));this.commit(state,cut);}catch(e){console.warn('Spirit could not save its memory',e);}},
  commit(state,cut){
   const dev=this.device(),cur=this.synced(),next={};
   for(const [k,v] of Object.entries(cur)){const date=k.startsWith('ledger:')?k.split(':')[1]:null;
    if(k.startsWith('rule:')){const mine=state.rules[k.slice(5)];
     /* Keep what another device wrote unless this device holds a newer edit; drop old tombstones. */
     if(!mine){if(v?.deleted&&(v.updatedAt||'')<cut)continue;next[k]=v;}else next[k]=(mine.updatedAt||'')>=(v?.updatedAt||'')?ruleRecord(mine):v;continue;}
    if(k.endsWith(':'+dev)||date&&date<cut)continue;if(k.startsWith('arec:')&&!state.arecs?.[k.slice(5)]&&(v?.at||'')<(state.arecCut||''))continue;next[k]=/^(todo|pref|arec):/.test(k)?bare(v):v;}
   for(const [id,r] of Object.entries(state.rules))next['rule:'+id]??=ruleRecord(r);
   for(const [id,t] of Object.entries(state.todos||{})){const v=cur['todo:'+id];next['todo:'+id]=bare(!v||(t.updatedAt||'')>=(v.updatedAt||'')?t:v);}
   for(const [id,x] of Object.entries(state.prefs||{})){const v=cur['pref:'+id];next['pref:'+id]=bare(!v||(x.updatedAt||'')>=(v.updatedAt||'')?x:v);}
   for(const [id,x] of Object.entries(state.arecs||{})){const v=cur['arec:'+id];next['arec:'+id]=bare(!v||(x.updatedAt||'')>=(v.updatedAt||'')?x:v);}
   if(state.todoBaselined||cur['todos-meta']){const m={...state};if(cur['todos-meta'])mergeTodoMeta(m,cur['todos-meta']);next['todos-meta']=todoMeta(m);}
   if(['rejected','suggestions','judged','dismissed','auto'].some(k=>Object.keys(state.decisions[k]||{}).length))next['decisions:'+dev]=state.decisions;
   if(Object.keys(state.dismissed).length)next['dismissed:'+dev]=state.dismissed;
   if(Object.keys(state.unmuted).length)next['unmuted:'+dev]=state.unmuted;
   for(const [date,l] of Object.entries(state.ledger))if(l&&l.planned?.length)next['ledger:'+date+':'+dev]=l;
   if(state._sharedChanged||(!cur.settings&&SHARED.some(f=>state.settings[f]!==DEFAULTS[f])))next.settings=Object.fromEntries(SHARED.map(f=>[f,state.settings[f]]));
   delete state._sharedChanged;
   const c=canon(next);if(c===canon(cur))return;
   this.lastSynced=c;repo().commit({[SYNC_KEY]:next});},
  /* Called when the workspace changes, including changes pulled from other devices. */
  refresh(state){const synced=this.synced(),c=canon(synced);if(c===this.lastSynced)return false;this.lastSynced=c;this.merge(state,synced);return true;},
  /* What forgetting keeps: the owner's own writing and choices (rules, to-dos with their bookkeeping, settings), on every device. Everything else Spirit learned goes (v0.9.146). */
  kept(k){return /^(rule|todo):/.test(k)||k==='todos-meta'||k==='settings';},
  /* What Spirit has learned, counted, so the owner sees what forgetting removes and what stays (v0.9.146). */
  learned(state){const n=o=>Object.keys(o||{}).length;
   return {ledgerDays:n(state.ledger),dismissed:n(state.dismissed)+Object.values(state.decisions?.rejected||{}).reduce((s,ids)=>s+n(ids),0),
    answers:Object.values(state.arecs||{}).filter(a=>a&&!a.withdrawn).length,notes:Object.values(state.prefs||{}).filter(p=>p&&!p.forgotten&&p.text).length,
    messages:(state.chat||[]).length,rules:Object.values(state.rules||{}).filter(r=>r&&!r.deleted).length,todos:Object.values(state.todos||{}).filter(t=>t&&t.status==='open').length};},
  /* Forgets what Spirit learned, on every device. The owner's rules, to-dos and settings are the owner's own and stay (the to-dos' bookkeeping with them, so existing [] lines are not read again as new). */
  forget(){let settings=null;try{settings=JSON.parse(localStorage.getItem(this.key())||'{}').settings||null;}catch{}
   if(settings)localStorage.setItem(this.key(),JSON.stringify({settings}));else localStorage.removeItem(this.key());
   const all=this.synced(),keep=Object.fromEntries(Object.entries(all).filter(([k])=>this.kept(k)));if(canon(keep)!==canon(all)){this.lastSynced=canon(keep);repo().commit({[SYNC_KEY]:keep});}}
 };
 let mem=null;const settings=()=>mem.settings;
 /* The day pill and calendar marks redraw when Spirit's state changes or when Spirit has started. */
 const announce=()=>{try{dispatchEvent(new Event('pos-spirit-change'));}catch{}};
 const remember=()=>{Memory.save(mem);announce();};

 /* ── taxonomy ────────────────────────────────────────────────────────────── */
 function taxonomy(){const map=new Map();(function walk(nodes,parent,path,bucket,gone){for(const n of nodes||[]){const label=n.label||n.name||n.id,row={id:n.id,label,parentId:parent,path:[...path,label],bucket:n.bucket||bucket||null,archived:!!n.archived,gone:gone||!!n.archived,leaf:!!parent&&!(n.children||[]).some(c=>!c.archived),color:n.color};map.set(n.id,row);walk(n.children,n.id,row.path,row.bucket,row.gone);}})(repo().read('taxonomy')||[],null,[],null,false);return map;}
 /* Spirit only ever puts an activity at the last level into the day (v0.9.81): never a bucket, never
    a layer with activities under it, never an archived one. When it cannot tell which, it asks. */
 const choosable=(tax,id)=>{const r=id&&tax.get(id);return !!r&&r.leaf&&!r.gone;};
 const label=(tax,id)=>tax.get(id)?.label||'Unknown activity';
 const fullPath=(tax,id)=>tax.get(id)?.path.join(' › ')||id;
 const topOf=(tax,id)=>{let row=tax.get(id),seen=0;while(row?.parentId&&tax.has(row.parentId)&&seen++<20)row=tax.get(row.parentId);return row?.id||id;};
 function resolveActivity(tax,query){if(!query)return null;const only=id=>{const leaves=[...tax.values()].filter(r=>choosable(tax,r.id)&&r.path.length>tax.get(id).path.length&&r.path.slice(0,tax.get(id).path.length).join('\u0001')===tax.get(id).path.join('\u0001'));return leaves.length===1?leaves[0].id:null;};
  if(tax.has(query))return choosable(tax,query)?query:only(query);const q=String(query).toLowerCase().trim();if(!q)return null;
  /* By name: an activity's exact name; else a layer's exact name (the one activity under it, if
     only one); else the one activity whose name starts with, then contains, what was said. A tie
     means Spirit cannot tell, so it asks. */
  const leaves=[...tax.values()].filter(r=>choosable(tax,r.id)),named=f=>leaves.filter(r=>f(r.label.toLowerCase()));
  const exact=named(l=>l===q);if(exact.length)return exact.length===1?exact[0].id:null;
  const layer=[...tax.values()].find(r=>!r.gone&&!r.leaf&&r.label.toLowerCase()===q);if(layer)return only(layer.id);
  for(const f of [l=>l.startsWith(q),l=>l.includes(q)]){const hit=named(f);if(hit.length)return hit.length===1?hit[0].id:null;}
  return null;}
 /* What Spirit was told when it is not an activity it may use: a layer's name, so the picker opens on what is under it. */
 function layerHint(tax,...names){for(const x of names){if(!x)continue;const row=tax.get(x);if(row&&!row.gone)return row.label;const q=String(x).toLowerCase().trim();
   const hit=[...tax.values()].find(r=>!r.gone&&!r.leaf&&r.label.toLowerCase()===q)||[...tax.values()].find(r=>!r.gone&&r.label.toLowerCase()===q);if(hit)return hit.label;}return '';}

 /* ── recurrence awareness (so spirit never duplicates ↻ rules) ───────────── */
 function recurCovers(rule,date){if(!rule?.startDate||date<rule.startDate||rule.endDate&&date>rule.endDate||rule.exceptions?.[date])return false;
  const interval=Math.max(1,rule.interval||1);
  if(rule.unit==='day')return daysBetween(rule.startDate,date)%interval===0;
  if(rule.unit==='week')return (rule.weekdays||[]).includes(weekday(date))&&Math.floor(daysBetween(rule.startDate,date)/7)%interval===0;
  return true;/* month/quarter rules: be conservative and assume they may apply */}

 /* ── the pattern engine ───────────────────────────────────────────────────
    For a target date, look back N days. A day counts as an opportunity only
    if something real (non-pending) was logged on it, so empty days are not
    read as "you didn't do it". Occurrences of each activity are clustered by
    start time; support is recency-weighted (half-life) and shrunk toward 0 by
    a small prior so that 2-of-2 does not look like certainty.             */
 function history(date,lookback){const out=[];for(let k=1;k<=lookback;k++){const d=addDays(date,-k),rows=log(d);if(!rows.some(e=>!e.pending))continue;
  out.push({date:d,k,dow:weekday(d),weekend:isWeekend(d),items:planOf(rows).filter(r=>!r.entry.pending&&(r.endMin-r.startMin)>0).map(r=>({activityId:r.entry.activityId,start:r.startMin,dur:(r.endMin-r.startMin)}))});}return out;}
 function weightedMedian(pairs){const s=[...pairs].sort((a,b)=>a[0]-b[0]),total=s.reduce((t,p)=>t+p[1],0);let acc=0;for(const [v,w] of s){acc+=w;if(acc>=total/2)return v;}return s.at(-1)?.[0]??0;}
 let dataVersion=0;const cache=new Map();
 function memo(key,fn){const k=key+'|'+dataVersion;if(cache.has(k))return cache.get(k);if(cache.size>60)cache.clear();const v=fn();cache.set(k,v);return v;}
 function analyze(date=today(),opts={}){return memo('a|'+date+'|'+JSON.stringify(opts)+'|'+JSON.stringify(settings())+'|'+JSON.stringify(mem.dismissed)+JSON.stringify(mem.unmuted),()=>analyzeNow(date,opts));}
 function analyzeNow(date,opts){
  const st={...settings(),...opts},tax=taxonomy(),days=history(date,st.lookbackDays),half=st.halfLifeDays,dow=weekday(date),weekend=isWeekend(date);
  const weight=k=>Math.pow(0.5,k/half);
  const scopes=[{tag:'dow'+dow,name:WEEKDAYS[dow]+'s',days:days.filter(d=>d.dow===dow)},{tag:weekend?'weekend':'weekday',name:weekend?'weekend days':'weekdays',days:days.filter(d=>d.weekend===weekend)}];
  const scope=scopes[0].days.length>=4?scopes[0]:scopes[1];
  const opp=scope.days.reduce((t,d)=>t+weight(d.k),0);
  const byActivity=new Map();
  for(const d of scope.days)for(const it of d.items){if(!byActivity.has(it.activityId))byActivity.set(it.activityId,[]);byActivity.get(it.activityId).push({...it,date:d.date,w:weight(d.k)});}
  const patterns=[];
  for(const [activityId,occ] of byActivity){const row=tax.get(activityId);if(row?.archived)continue;
   occ.sort((a,b)=>a.start-b.start);const clusters=[];for(const o of occ){const c=clusters.at(-1);if(c&&o.start-c.at(-1).start<=90)c.push(o);else clusters.push([o]);}
   for(const c of clusters){const perDate=new Map();for(const o of c)if(!perDate.has(o.date))perDate.set(o.date,o);const uniq=[...perDate.values()];
    const support=uniq.reduce((t,o)=>t+o.w,0),p=(support+0.1)/(opp+0.5),n=uniq.length;
    const start=round5(weightedMedian(uniq.map(o=>[o.start,o.w]))),dur=Math.max(5,round5(weightedMedian(uniq.map(o=>[o.dur,o.w])))),spread=Math.round(weightedMedian(uniq.map(o=>[Math.abs(o.start-start),o.w])));
    const key=activityId+'|'+scope.tag+'|'+String(Math.floor(((start%1440)+1440)%1440/60)).padStart(2,'0');
    const recent=scope.days.slice(0,Math.min(scope.days.length,6)),hitsRecent=recent.filter(d=>perDate.has(d.date)).length;
    patterns.push({key,activityId,label:label(tax,activityId),path:fullPath(tax,activityId),start,dur,end:start+dur,spread,p,n,nOpp:scope.days.length,scope:scope.name,scopeTag:scope.tag,
     why:`${n} of the last ${scope.days.length} ${scope.name} you logged`+(recent.length?` (${hitsRecent} of the last ${recent.length})`:'')+`, usually ${toTime(start)}${spread?' ±'+spread+'m':''} for ${fmtDur(dur)}`});}}
  const rules=repo().read('recur-rules')||[];
  for(const pt of patterns){pt.recurring=rules.some(r=>r.activityId===pt.activityId&&recurCovers(r,date)&&(!r.startTimeStr||Math.abs(PersonalOSSchedule.minute(r.startTimeStr,dayStartMin())-pt.start)<=60));
   pt.dismissals=(mem.dismissed[pt.key]||[]).filter(d=>d>=addDays(date,-28)).length;pt.muted=pt.dismissals>=3&&!mem.unmuted[pt.key];
   pt.eligible=pt.n>=st.minOccurrences&&pt.p>=st.threshold&&!pt.recurring&&!pt.muted;}
  return patterns.sort((a,b)=>a.start-b.start||b.p-a.p);
 }

 /* ── writing to the day: only ever into free gaps, verified by the OS planner ── */
 function insertPlanned(date,{activityId,start,dur,key,note=null}){if(!choosable(taxonomy(),activityId))return {ok:false,reason:'not an activity at the last level'};
  const entries=log(date),before=planOf(entries);
  const clash=before.find(r=>r.entry.activityId===activityId&&r.endMin>start-90&&r.startMin<start+dur+90);
  if(clash)return {ok:false,reason:'already in the day around then'};
  const id=uuidFrom('spirit|'+date+'|'+key);if(entries.some(e=>e.id===id))return {ok:false,reason:'already planned'};
  const entry={id,activityId,durationMin:dur,requestedDurationMin:dur,startTime:toTime(start),locked:false,pending:true,note,cost:null,loggedAt:new Date().toISOString(),spiritKey:key,spiritAdded:true};
  let at=before.findIndex(r=>r.startMin>=start);const next=entries.slice();if(at<0)next.push(entry);else next.splice(at,0,entry);
  const after=planOf(next),old=new Map(before.map(r=>[r.entry.id,r]));
  const moved=after.some(r=>{const o=old.get(r.entry.id);return o&&(o.startMin!==r.startMin||o.endMin!==r.endMin);});
  const mine=after.find(r=>r.entry.id===id);
  if(moved||!mine||mine.startMin!==start||(mine.endMin-mine.startMin)!==dur||PersonalOSKernel.lockedChanges(entries,next,dayStart()).length)return {ok:false,reason:'no free gap (it would move something you already have)'};
  repo().commit({['log:'+date]:next});return {ok:true,id,entry};
 }
 function removeSpiritEntry(date,id,{asDismissal=true}={}){const entries=log(date),row=entries.find(e=>e.id===id);if(!row)return false;
  repo().commit({['log:'+date]:entries.filter(e=>e.id!==id)});
  if(asDismissal&&row.spiritKey){(mem.dismissed[row.spiritKey]??=[]).push(date);const l=mem.ledger[date];if(l)l.planned=l.planned.map(p=>p.id===id?{...p,outcome:'dismissed'}:p);remember();}return true;}

 /* Learn from what happened to earlier plans: deleted = "not that day", reconciled = accepted. */
 function reconcileLedger(){let changed=false;for(const [date,l] of Object.entries(mem.ledger)){const rows=log(date);
  for(const p of l.planned){if(p.outcome)continue;const row=rows.find(e=>e.id===p.id);
   /* Only the device that planned an entry saw it in the schedule; elsewhere its absence may just
      mean the schedule has not synced yet, so it is not evidence of a dismissal. */
   if(!row&&p.device&&p.device!==Memory.device())continue;
   if(!row){(mem.dismissed[p.key]??=[]).push(date);p.outcome='dismissed';changed=true;}
   else if(!row.pending){p.outcome=row.activityId===p.activityId?'accepted':'edited';changed=true;}}}
  if(changed)remember();}

 function planDay(date=today(),{force=false}={}){
  if(!force&&!settings().autoPlan)return {date,added:[],skipped:'Auto-planning is off on this device.'};
  reconcileLedger();
  const existing=log(date).filter(e=>e.spiritKey);
  if(!force&&mem.ledger[date]){return {date,added:[],skipped:'Already planned this day.'};}
  if(!force&&existing.length){mem.ledger[date]={at:new Date().toISOString(),planned:existing.map(e=>({device:Memory.device(),id:e.id,key:e.spiritKey,activityId:e.activityId,start:toMin(e.startTime),why:'Planned on another device'}))};remember();return {date,added:[],skipped:'Another device already planned this day.'};}
  const floor=date===today()?nowMin()+5:-Infinity,added=[],skipped=[];
  const candidates=analyze(date).filter(p=>p.eligible&&p.start>=floor&&!(mem.dismissed[p.key]||[]).includes(date)).sort((a,b)=>b.p-a.p);
  for(const c of candidates){const r=insertPlanned(date,{activityId:c.activityId,start:c.start,dur:c.dur,key:c.key});if(r.ok)added.push({id:r.id,key:c.key,activityId:c.activityId,start:c.start,dur:c.dur,p:c.p,why:c.why,label:c.label});else skipped.push({...c,reason:r.reason});}
  if(!added.length&&!force&&!mem.ledger[date])return {date,added,skipped};
  const l=mem.ledger[date]??={at:null,planned:[]};l.at=new Date().toISOString();l.planned.push(...added.map(a=>({device:Memory.device(),id:a.id,key:a.key,activityId:a.activityId,start:a.start,why:a.why,p:a.p})));remember();
  return {date,added,skipped};
 }
 function undoPlan(date=today()){const l=mem.ledger[date];if(!l)return 0;let n=0;for(const p of l.planned)if(!p.outcome&&removeSpiritEntry(date,p.id,{asDismissal:false})){p.outcome='undone';n++;}remember();return n;}

 /* ── graduation: stable habits become real ↻ recurring rules ───────────── */
 function graduationCandidates(){return memo('g|'+today()+'|'+JSON.stringify(mem.unmuted),graduationNow);}
 function graduationNow(){const date=today(),seen=new Map();
  for(let i=0;i<7;i++){const d=addDays(date,i);for(const p of analyze(d))if(p.scopeTag.startsWith('dow')&&p.p>=0.8&&p.n>=6&&!p.recurring&&!p.muted){
   const g=[...seen.values()].find(g=>g.activityId===p.activityId&&Math.abs(g.start-p.start)<=15&&Math.abs(g.dur-p.dur)<=10);
   if(g){if(!g.weekdays.includes(weekday(d))){g.weekdays.push(weekday(d));g.ps.push(p.p);}}else seen.set(p.key,{activityId:p.activityId,label:p.label,start:p.start,dur:p.dur,weekdays:[weekday(d)],ps:[p.p],why:p.why});}}
  return [...seen.values()].map(g=>({...g,weekdays:g.weekdays.sort(),p:Math.min(...g.ps)}));}
 function graduate(g){const rules=repo().read('recur-rules')||[],now=new Date().toISOString(),date=today();
  const rule={id:crypto.randomUUID(),activityId:g.activityId,durationMin:g.dur,startTimeStr:toTime(g.start),locked:false,note:null,unit:'week',interval:1,weekdays:g.weekdays,startDate:date,endDate:null,exceptions:{},createdAt:now,updatedAt:now};
  /* The recurring rule now owns this habit: lift spirit's own future copies so they do not double up. */
  const updates={'recur-rules':[...rules,rule]};
  for(let i=0;i<14;i++){const d=addDays(date,i),rows=log(d),keep=rows.filter(e=>!(e.spiritKey&&e.pending&&e.activityId===g.activityId&&g.weekdays.includes(weekday(d))));if(keep.length!==rows.length)updates['log:'+d]=keep;}
  repo().commit(updates);return rule;}

 /* ── Spirit's journal: everything it does, kept like the owner's own entries ─────
    One synced record per day and device ('spirit-journal-v1' › '<date>:<device>'), never pruned.
    Model calls are kept as summaries. Conversation text stays on the device that had it (30 days)
    and is shown in Activity there; the journal only records that a conversation took place. */
 const JOURNAL_KEY='spirit-journal-v1',JOURNAL_DAY_MAX=400;
 /* What was sent to the model and what came back, kept on this device only for 30 days (the last
    EXCHANGE_MAX calls), and shown under the journal line that summarises the call. */
 const EXCHANGE_MAX=60,EXCHANGE_TEXT=6000;let unjournaled=[];
 function recordExchange(messages,reply,label,t0,error=null){try{if(!mem)return;const clip=t=>{t=typeof t==='string'?t:JSON.stringify(t??'');return t.length>EXCHANGE_TEXT?t.slice(0,EXCHANGE_TEXT)+' …(cut)':t;};
   const x={id:crypto.randomUUID().slice(0,8),at:Date.now(),label:label||'',model:modelName(),ms:Date.now()-t0,messages:messages.map(m=>({role:m.role,content:clip(m.content||(m.tool_calls?JSON.stringify(m.tool_calls):''))})),reply:clip(reply),...(error?{error:String(error).slice(0,300)}:{})};
   mem.exchanges.push(x);if(mem.exchanges.length>EXCHANGE_MAX)mem.exchanges.splice(0,mem.exchanges.length-EXCHANGE_MAX);unjournaled.push(x.id);remember();}catch(e){console.warn('Spirit exchange',e);}}
 function journal(kind,text,data=null){try{if(!mem||!ready())return null;if((kind==='model'||kind==='conversation')&&unjournaled.length){data={...(data||{}),exchanges:unjournaled};unjournaled=[];}const now=new Date(),date=PersonalOSKernel.deviceLogicalToday(dayStart(),now),key=date+':'+Memory.device();
   const all=repo().read(JOURNAL_KEY),cur=all&&typeof all==='object'&&!Array.isArray(all)?all:{},rec=cur[key]?.items?cur[key]:{items:[]};
   if(rec.items.length>=JOURNAL_DAY_MAX)return null;const item={at:now.toISOString(),kind,text:String(text).slice(0,500),...(data?{data}:{})};
   repo().commit({[JOURNAL_KEY]:{...cur,[key]:{items:[...rec.items,item]}}});return item;}catch(e){console.warn('Spirit journal',e);return null;}}
 function journalItems(){const all=repo().read(JOURNAL_KEY)||{},out=[];
  for(const [k,v] of Object.entries(all))for(const it of v?.items||[])out.push({...it,day:k.slice(0,10),device:k.slice(11)});
  return out.sort((a,b)=>(b.at||'').localeCompare(a.at||''));}
 const seconds=ms=>ms<1000?ms+' ms':(ms/1000).toFixed(1)+' s';
 const whenOf=(date,min)=>`${date===today()?'today':date} at ${xe(min)}`;

 /* ── reconciling: confirming that planned entries happened ─────────────────
    An entry is "planned" (pending) until the owner confirms it. Two hours after a planned entry's
    end, Spirit asks about it in that day's pill; older ones are gathered for one review. Yes =
    confirmed as planned; No = deleted. Every batch can be undone from Activity or the chat. */
 const OVERDUE_MS=2*3600e3,SCAN_DAYS=60;
 /* The planned-but-unconfirmed rows of a day are kept per day until that day's stored value or the
    day start changes (an opaque store token says so), so scanning 60 days back does not re-read and
    re-plan 60 days on every change; only the time test runs each time. */
 const pendingPlanned=new Map();
 function plannedPending(date){const ref=repo().ref('log:'+date),ds=dayStart(),c=pendingPlanned.get(date);if(c&&c.ref===ref&&c.ds===ds)return c.rows;
  const rows=PersonalOSSchedule.plan(log(date),ds).filter(r=>r.entry.pending&&!r.entry.spiritSession).map(r=>({entry:r.entry,startMin:r.startMin,endMin:r.endMin,at:PersonalOSSchedule.timestamp(date,r.endMin)}));
  if(pendingPlanned.size>400)pendingPlanned.clear();pendingPlanned.set(date,{ref,ds,rows});return rows;}
 function overdueOn(date,tax=taxonomy()){if(date>today())return [];const now=Date.now();
  return plannedPending(date).filter(r=>r.at+OVERDUE_MS<=now)
   .map(r=>({date,id:r.entry.id,activityId:r.entry.activityId,label:label(tax,r.entry.activityId),path:fullPath(tax,r.entry.activityId),startMin:r.startMin,endMin:r.endMin,note:r.entry.note||''}));}
 function overdueBetween(from,to){const tax=taxonomy(),index=repo().read('log-index'),days=(Array.isArray(index)?index:[]).filter(d=>d>=from&&d<=to).sort().reverse();
  return days.flatMap(d=>overdueOn(d,tax));}
 const scanFrom=()=>addDays(today(),-SCAN_DAYS);
 /* ── the $ that still asks (v0.9.154) ───────────────────────────────────────
    As with a planned entry's "Did it happen?": two hours after an entry ends, if its $ still asks
    (Stage2Price.asks: no price and no answer), that day's pill asks about them in one card: a price
    for those that cost something, No cost for one, None cost anything for the rest. An entry still
    waiting to be confirmed is asked whether it happened first. Earlier days are gathered on today
    into one review. The answers are the entries' own (a price, or priceSeen), so every device sees
    them, and each batch can be undone. No amount goes into the journal or a note (§11.45). */
 const PRICE_FIELDS=['expenses','cost','categoryId','priceSeen'],priceFields=e=>Object.fromEntries(PRICE_FIELDS.filter(k=>e&&k in e).map(k=>[k,e[k]]));
 const askingRows=new Map();
 function unpricedOn(date,tax=taxonomy(),ws=withSpiritId()){const P=window.Stage2Price;if(!P||date>today())return [];
  const ref=repo().ref('log:'+date),ds=dayStart();let c=askingRows.get(date);
  if(!c||c.ref!==ref||c.ds!==ds||c.ws!==ws){c={ref,ds,ws,rows:PersonalOSSchedule.plan(log(date),ds).filter(r=>!r.entry.pending&&P.asks(r.entry)).map(r=>({entry:r.entry,startMin:r.startMin,endMin:r.endMin,at:PersonalOSSchedule.timestamp(date,r.endMin)}))};
   if(askingRows.size>400)askingRows.clear();askingRows.set(date,c);}
  const now=Date.now();
  return c.rows.filter(r=>r.at+OVERDUE_MS<=now).map(r=>({date,id:r.entry.id,activityId:r.entry.activityId,label:label(tax,r.entry.activityId),startMin:r.startMin,endMin:r.endMin}));}
 function unpricedBetween(from,to){const tax=taxonomy(),index=repo().read('log-index'),days=(Array.isArray(index)?index:[]).filter(d=>d>=from&&d<=to).sort().reverse();
  const ws=withSpiritId();return days.flatMap(d=>unpricedOn(d,tax,ws));}
 /* items: [{date,id,amount}]; an amount above 0 is the price (in the category this activity's last price had),
    anything else is "no cost". An entry answered meanwhile (a price or a click on another device) is left alone. */
 function answerPrices(items,source='pill'){const P=window.Stage2Price;if(!P)return {priced:0,none:0,undo:null,where:[]};
  const byDate=new Map();for(const it of items)(byDate.get(it.date)||byDate.set(it.date,[]).get(it.date)).push(it);
  const cats=new Map(P.categories().map(c=>[c.id,c.label])),updates={},undo={id:crypto.randomUUID(),at:Date.now(),prices:[]},where=new Set();let priced=0,none=0;
  for(const [date,list] of byDate){const next=log(date).slice();let changed=false;
   for(const it of list){const i=next.findIndex(e=>e.id===it.id);if(i<0||!P.asks(next[i]))continue;
    const was=next[i],amount=Number(it.amount)>0?Math.round(Number(it.amount)*100)/100:0;let entry;
    if(amount){const categoryId=P.lastCategory(was.activityId,date)||null;entry={...was,...ExpenseItems.fields([{id:crypto.randomUUID(),amount,categoryId,note:''}])};where.add(cats.get(categoryId)||'Uncategorized');priced++;}
    else{entry={...was,priceSeen:true};none++;}
    next[i]=entry;changed=true;undo.prices.push({date,id:it.id,before:priceFields(was),after:priceFields(entry)});}
   if(changed)updates['log:'+date]=next;}
  if(!priced&&!none)return {priced,none,undo:null,where:[]};
  repo().commit(updates);mem.undos[undo.id]=undo;remember();
  const days=[...byDate.keys()].sort(),span=days.length===1?days[0]:days[0]+' to '+days.at(-1);
  journal('action',`Prices for ${span}${source==='review'?' (review)':''}: ${priced} priced, ${none} with no cost`,{undo:undo.id,priced,none});
  return {priced,none,undo:undo.id,where:[...where]};}
 function reconcile(items,source='review'){const byDate=new Map();for(const it of items)(byDate.get(it.date)||byDate.set(it.date,[]).get(it.date)).push(it);
  const updates={},undo={id:crypto.randomUUID(),at:Date.now(),confirmed:[],deleted:[]};let confirmed=0,deleted=0;
  for(const [date,list] of byDate){const rows=log(date);let next=rows.slice();
   for(const it of list){const i=next.findIndex(e=>e.id===it.id);if(i<0||!next[i].pending)continue;
    if(it.happened){next[i]={...next[i],pending:false};undo.confirmed.push({date,id:it.id});confirmed++;}
    else{undo.deleted.push({date,index:i,entry:next[i]});next.splice(i,1);deleted++;}}
   if(next!==rows)updates['log:'+date]=next;}
  if(!confirmed&&!deleted)return {confirmed,deleted,undo:null};
  repo().commit(updates);mem.undos[undo.id]=undo;remember();
  const days=[...byDate.keys()].sort(),span=days.length===1?days[0]:days[0]+' to '+days.at(-1);
  journal('action',`Reconciled ${span}${source==='chat'?' (asked in Chat)':''}: ${confirmed} confirmed as planned, ${deleted} deleted as not done`,{undo:undo.id,confirmed,deleted});
  return {confirmed,deleted,undo:undo.id};}
 /* "Did it happen?" with a correction: its start, end and note, then confirmed. The entry moves to
    its place by time; entries after it follow as usual. Undo puts the old entry back. */
 function adjustEntry(date,id,{start,end,note}={}){const rows=log(date),i=rows.findIndex(e=>e.id===id);if(i<0)return {ok:false,reason:'That entry is no longer in the day.'};
  const ds=dayStartMin(),s0=PersonalOSSchedule.minute(String(start||''),ds),e0=PersonalOSSchedule.minute(String(end||''),ds);
  if(!/^\d{2}:\d{2}$/.test(String(start||''))||!/^\d{2}:\d{2}$/.test(String(end||'')))return {ok:false,reason:'Give a start and an end.'};
  const dur=e0>s0?e0-s0:e0+1440-s0;if(dur<1||dur>1440)return {ok:false,reason:'The end must come after the start.'};
  const before=rows[i],entry={...before,startTime:toTime(s0),durationMin:dur,requestedDurationMin:dur,note:note==null?before.note:String(note),pending:false};
  const rest=rows.filter(e=>e.id!==id),plan=planOf(rest);let at=plan.findIndex(r=>r.startMin>=s0);const next=rest.slice();if(at<0)next.push(entry);else next.splice(at,0,entry);
  repo().commit({['log:'+date]:next});const undo={id:crypto.randomUUID(),at:Date.now(),confirmed:[],deleted:[],edited:[{date,index:i,entry:before}]};mem.undos[undo.id]=undo;remember();
  journal('action',`Confirmed ${label(taxonomy(),before.activityId)} on ${date} as ${toTime(s0)}–${toTime(s0+dur)}${note!=null&&String(note)!==String(before.note||'')?' with a new note':''}`,{undo:undo.id});return {ok:true,undo:undo.id};}
 function undoBatch(id){const u=mem.undos[id];if(!u||u.undone)return false;const updates={};const day=d=>updates['log:'+d]||log(d);
  /* Price answers go back to asking; an entry whose price changed since is left as it is now. */
  if(u.prices){let back=0;for(const p of u.prices){const rows=day(p.date),i=rows.findIndex(e=>e.id===p.id);if(i<0||JSON.stringify(priceFields(rows[i]))!==JSON.stringify(p.after))continue;
    const n={...rows[i]};for(const k of PRICE_FIELDS){if(k in p.before)n[k]=p.before[k];else delete n[k];}const next=rows.slice();next[i]=n;updates['log:'+p.date]=next;back++;}
   if(Object.keys(updates).length)repo().commit(updates);u.undone=true;remember();journal('action',`Undid ${back} price ${back===1?'answer':'answers'}: ${back===1?'its $ asks':'their $ ask'} again`);return true;}
  /* Putting a day in time order is undone by restoring that order (entries changed since are kept as they are now). */
  /* Days Spirit put in order by itself go back to their order (kept as ids, entries as they are now), and are left that way (v0.9.153). */
  if(u.orders){const back={};for(const o of u.orders){const cur=new Map(log(o.date).map(e=>[e.id,e]));back['log:'+o.date]=[...o.ids.filter(id=>cur.has(id)).map(id=>cur.get(id)),...[...cur.values()].filter(e=>!o.ids.includes(e.id))];(mem.decisions.dismissed[o.date]??={})['order:auto']=true;}
   repo().commit(back);u.undone=true;dataVersion++;remember();journal('action',`Undid putting ${u.orders.length===1?u.orders[0].date:u.orders.length+' days'} in time order; Spirit leaves ${u.orders.length===1?'it':'them'} as you had ${u.orders.length===1?'it':'them'}`);return true;}
  if(u.order){const cur=new Map(log(u.order.date).map(e=>[e.id,e])),back=u.order.rows.filter(e=>cur.has(e.id)).map(e=>cur.get(e.id)),added=[...cur.values()].filter(e=>!u.order.rows.some(o=>o.id===e.id));repo().commit({['log:'+u.order.date]:[...back,...added]});u.undone=true;remember();journal('action',`Undid putting ${u.order.date} in time order`);return true;}
  for(const x of u.edited||[]){const rows=day(x.date).filter(e=>e.id!==x.entry.id);rows.splice(Math.min(x.index,rows.length),0,x.entry);updates['log:'+x.date]=rows;}
  for(const c of u.confirmed){const rows=day(c.date),i=rows.findIndex(e=>e.id===c.id);if(i>=0){const n=rows.slice();n[i]={...n[i],pending:true};updates['log:'+c.date]=n;}}
  for(const d of [...u.deleted].sort((a,b)=>a.index-b.index)){const rows=day(d.date);if(rows.some(e=>e.id===d.entry.id))continue;const n=rows.slice();n.splice(Math.min(d.index,n.length),0,d.entry);updates['log:'+d.date]=n;}
  if(Object.keys(updates).length)repo().commit(updates);u.undone=true;remember();journal('action',`Undid a reconciliation: ${u.confirmed.length} back to planned, ${u.deleted.length} restored`);return true;}
 /* "reconcile everything from last week" without a model: the common phrasings, acted on directly. */
 function reconcileIntent(q){const s=String(q||'').toLowerCase();if(!/\b(reconcile|confirm)\b/.test(s))return null;const t=today();
  if(/yesterday/.test(s))return {from:addDays(t,-1),to:addDays(t,-1),said:'yesterday'};
  if(/last week|past week|last 7 days/.test(s))return {from:addDays(t,-7),to:addDays(t,-1),said:'the last 7 days'};
  if(/this week/.test(s)){const back=(weekday(t)+6)%7;return {from:addDays(t,-back),to:t,said:'this week'};}
  if(/today/.test(s))return {from:t,to:t,said:'today'};
  if(/\b(all|everything|every)\b/.test(s))return {from:scanFrom(),to:t,said:'the last '+SCAN_DAYS+' days'};
  return null;}

 /* ── day rules: the owner's sentences, applied by kernel/rules.js ──────────
    Rules are the only thing Spirit plans from. Proposals are computed, never stored: every
    device derives the same ones from the synced rules and the synced day. Only the owner's
    answers (accepted = a real entry in the day; rejected = a dated decision) are kept. */
 const HORIZON=7,AHEAD=183; /* AHEAD (v0.9.87): rules, calendars and what a day shows reach about six months ahead; writing slots stay within 7 days. */
 const rulesList=()=>Object.values(mem.rules).filter(r=>r&&!r.deleted).sort((a,b)=>(a.kind==='judgment')-(b.kind==='judgment')||(a.start||'').localeCompare(b.start||'')||(a.createdAt||'').localeCompare(b.createdAt||''));
 function saveRule(rule,{quiet=false}={}){const now=new Date().toISOString(),id=rule.id||crypto.randomUUID(),old=mem.rules[id];
  mem.rules[id]={active:true,kind:'schedule',origin:'owner',...old,...rule,id,createdAt:old?.createdAt||now,updatedAt:now};dataVersion++;remember();followRule(old,mem.rules[id]);
  if(!quiet){const r=mem.rules[id];journal('action',!old||old.deleted?`Rule added: "${r.text}"`:old.active!==false&&r.active===false?`Rule paused: "${r.text}"`:old.active===false&&r.active!==false?`Rule resumed: "${r.text}"`:`Rule changed: "${r.text}"`);}
  return mem.rules[id];}
 function deleteRule(id){const old=mem.rules[id];if(!old)return;mem.rules[id]={id,deleted:true,updatedAt:new Date().toISOString()};dataVersion++;remember();followRule(old,null);journal('action',`Rule deleted: "${old.text||''}"`);}
 function rejectedOn(date){const ids=new Set();for(const d of [mem.decisions,...Object.values(mem.peerDecisions||{})])for(const id of Object.keys(d?.rejected?.[date]||{}))ids.add(id);return ids;}
 /* A rule speaks only for days from the day it was written, so a new rule does not report old days as missed. */
 const needsActivity=(r,tax=taxonomy())=>(r.kind||'schedule')==='schedule'&&r.active!==false&&!choosable(tax,r.activityId);
 const rulesFor=date=>{const tax=taxonomy();return rulesList().filter(r=>!stillRecurring(r)&&!needsActivity(r,tax)&&(!r.createdAt||PersonalOSKernel.deviceLogicalToday(dayStart(),new Date(r.createdAt))<=date));};
 /* The owner chose, for a rule, the activity Spirit could not use. */
 function setRuleActivity(ruleId,activityId){const rule=mem.rules[ruleId],tax=taxonomy();if(!rule||!choosable(tax,activityId))return {ok:false,reason:'Choose an activity at the last level.'};
  const was=rule.activityId;saveRule({...rule,activityId},{quiet:true});journal('action',`Rule "${rule.text}" now uses ${fullPath(tax,activityId)}${was&&tax.has(was)?' (it named '+fullPath(tax,was)+')':''}`);return {ok:true};}
 function evaluate(date){const t=today();return PersonalOSKernel.evaluateDay({date,rules:rulesFor(date),entries:log(date),dayStart:dayStart(),rejected:rejectedOn(date),now:date===t?nowMin():null,past:date<t});}
 function dayInfo(date){if(!mem||!ready())return null;const tax=taxonomy(),t=today(),last=addDays(t,AHEAD-1),r=evaluate(date),name=id=>label(tax,id),rows=new Map(log(date).map(e=>[e.id,e]));
  const proposals=date>=t&&date<=last?[...r.proposals.map(p=>({...p,label:name(p.activityId),path:fullPath(tax,p.activityId),endTime:toTime(p.start+p.minutes)})),...calendarProposals(date,tax)].sort((a,b)=>a.start-b.start):[];
  const notices=r.notices.filter(n=>n.kind==='missed'?date>=addDays(t,-6):date<=last).map(n=>{const rule=mem.rules[n.ruleId],c=n.conflictId&&rows.get(n.conflictId);
   return {...n,...(n.kind==='conflict'?(c0=>({overlapping:c0?.overlapping||[],start:c0?.start,minutes:c0?.rule?.minutes}))(ruleConflict(date,n.ruleId)):{}),ruleText:rule?.text||'',label:name(rule?.activityId),activityId:rule?.activityId||null,lock:!!rule?.lock,text:n.kind==='conflict'?`${name(rule?.activityId)} at ${xe(toMin(rule?.start))}: the time is taken${c?' by '+name(c.activityId):''}.`:`${name(rule?.activityId)} at ${xe(toMin(rule?.start))}: nothing logged.`};});
  for(const [key,hs] of Object.entries(mem.heldSessions||{}))if(hs.date===date)notices.push({kind:'session-locked',key,
   text:`You spent ${fmtDur(hs.end-hs.start)} with Spirit (${xe(hs.start)} – ${xe(hs.end)}) during ${hs.names.join(', ')}, which is locked. Log it there anyway? That cuts ${hs.names.length>1?'them':'it'} around it.`});
  if(date===t)for(const rule of rulesList().filter(r=>!stillRecurring(r)&&needsActivity(r,tax))){const was=rule.activityId&&tax.get(rule.activityId);
   notices.push({kind:'rule-activity',ruleId:rule.id,ruleText:rule.text,label:was?.label||'',hint:was&&!was.gone?was.label:'',
    text:!rule.activityId?`Your rule "${rule.text}" has no activity yet. Which one should it add?`:!was?`Your rule "${rule.text}" uses an activity that is no longer in your taxonomy. Which one should it add?`:was.gone?`Your rule "${rule.text}" uses ${was.path.join(' › ')}, which is archived. Which activity should it add?`:`Your rule "${rule.text}" names ${was.path.join(' › ')}, which has activities under it. Which one should it add?`});}
  /* Dismissed: hidden until you turn the rule down again or change it (dismissals are kept a week). */
  const hidden=new Set([mem.decisions,...Object.values(mem.peerDecisions||{})].flatMap(d=>Object.values(d?.dismissed||{}).flatMap(x=>Object.keys(x||{}))));
  if(date===t)for(const rule of rulesList().filter(r=>!stillRecurring(r))){let n=0,lastDay=null;for(let i=0;i<14;i++)if(rejectedOn(addDays(t,-i)).has(rule.id)){n++;lastDay??=addDays(t,-i);}
   const dismissKey='often:'+rule.id+':'+lastDay+':'+(rule.updatedAt||'');
   if(n>=3&&!hidden.has(dismissKey))notices.push({kind:'rejected-often',ruleId:rule.id,ruleText:rule.text,label:name(rule.activityId),dismissKey,text:`You turned down "${rule.text}" ${n} times in the last two weeks. Should the rule change?`});}
  const all=[mem.decisions,...Object.values(mem.peerDecisions||{})],judged=all.map(d=>d?.judged?.[date]).filter(Boolean).sort((a,b)=>(b.at||'').localeCompare(a.at||''))[0];
  const dismissed=new Set(all.flatMap(d=>Object.keys(d?.dismissed?.[date]||{})));
  for(const j of judged?.notes||[])if(!dismissed.has(j.id)&&judgedAgainst(j)){
   /* A suggestion stands only while its time is ahead; once passed, the note is just noted. */
   const ahead=j.add&&(date>t||date===t&&j.add.start>nowMin());
   const known=j.add&&(j.add.existing||choosable(tax,j.add.activityId)),add=ahead?{...j.add,...(known?{}:{activityId:null,hint:j.add.hint||layerHint(tax,j.add.activityId)}),label:known?name(j.add.activityId):'',startTime:toTime(j.add.start),endTime:toTime(j.add.start+j.add.minutes)}:null;
   notices.push({kind:'judgment',noteId:j.id,text:j.text,ruleText:j.rule||'',label:'',add,passed:!ahead});}
  /* Entry editors that could not save and close by themselves (after a reload or 10 idle minutes). */
  if(date===t)for(const f of window.Stage2EntryForms?.pending?.()||[])notices.push({kind:'form',formId:f.id,text:`Your edit of ${f.label} is still open: it could not be saved by itself (something is missing).`,label:f.label});
  const b=mem.briefs[date];let comments=[];
  const confirms=overdueOn(date,tax),prices=unpricedOn(date,tax);
  if(date>=t&&date<=last)notices.push(...calendarChanges(date,tax));
  {const o=orderIssues(date),dis=new Set(all.flatMap(d=>Object.keys(d?.dismissed?.[date]||{})));if(o.length&&date>=addDays(t,-1)&&!dis.has('order:'+canon(o.map(x=>x.id)))){const rows=log(date),sorted=PersonalOSKernel.timeOrder(rows,dayStart()),fixed=rows.filter((e,i)=>(e.locked||e.calendarKey||e.spiritRule)&&sorted[i]?.id!==e.id).map(e=>({label:label(tax,e.activityId),locked:!!e.locked,at:e.startTime?xe(PersonalOSKernel.minuteOfLogicalDay(e.startTime,dayStartMin())):null}));
   notices.push({kind:'order',count:o.length,text:'This day is not in time order: '+o.slice(0,3).map(x=>`${x.label}${x.requested!=null?' ('+xe(x.requested)+')':''} ${x.shownEnd>x.shown?'shows at '+xe(x.shown)+'–'+xe(x.shownEnd):'has no room (squeezed to nothing at '+xe(x.shown)+')'}`).join('; ')+(o.length>3?` and ${o.length-3} more`:'')+'.'+(fixed.length?' '+fixed.map(x=>x.label+(x.at?' ('+x.at+')':'')+(x.locked?', locked,':', anchored to a calendar or rule,')).join('; ')+' would move in the list and keep its time.':'')+' Put it in time order?',label:''});}}
  if(date===t){const cn=clockNotice();if(cn)notices.unshift(cn);const aw=awayNotice();if(aw)notices.unshift(aw);}
  /* What the companions are waiting on shows on today and the days either side (late nights, early mornings). */
  if(date>=addDays(t,-1)&&date<=addDays(t,1)&&(companionQ.items.length||companionQ.reviews.length||companionQ.idle.length||companionQ.needs.length||companionQ.results.length||companionQ.drafts.some(d=>d.draft)||(companionQ.notes||[]).length)){const n=companionQ.items.length+companionQ.needs.length,b=companionQ.items.filter(x=>x.q.blocking).length,m=companionQ.reviews.length+companionQ.results.length+companionQ.drafts.filter(d=>d.draft).length,fn=(companionQ.notes||[]).length,dr=companionQ.items.filter(x=>mem.qdrafts[x.companionId+':'+x.q.id]?.text).length,k=companionQ.idle.length;
   notices.unshift({kind:'questions',count:n+m+k,text:'Your companions need you: '+[n?`${n} ${n===1?'question':'questions'}${b?` (${b} blocking work)`:''}${dr?`, ${dr===n?(n===1?'its answer':'all answers'):dr} drafted and ready to review`:''}`:'',m?`${m} ${m===1?'thing':'things'} to review`:'',k?`${k} idle (${companionQ.idle.map(x=>x.companion).join(', ')})`:'',fn?`${fn} ${fn===1?'note':'notes'} on work that continues`:''].filter(Boolean).reduce((t,x,i,a)=>t+(i?i===a.length-1?' and ':', ':'')+x,'')+'.'});}
  if(date===t){const older=unpricedBetween(scanFrom(),addDays(t,-1)).length;if(older)notices.unshift({kind:'unpriced',count:older,text:`${older} ${older===1?'entry':'entries'} from earlier days ${older===1?'has':'have'} no price yet.`});}
  if(date===t){const older=overdueBetween(scanFrom(),addDays(t,-1)).length;if(older)notices.unshift({kind:'unreconciled',count:older,text:`${older} planned ${older===1?'entry':'entries'} from earlier days ${older===1?'was':'were'} never confirmed.`});}
  /* The brief is tied to the facts it was written from; once they change it is hidden at once, and
     a fresh one is written within seconds (see briefSoon). Dismissed comments stay hidden until then. */
  const basis=canon({p:proposals.map(p=>p.key||p.ruleId),c:confirms.map(c=>c.id),n:notices.map(n=>n.kind+':'+(n.count??'')+':'+(n.noteId||n.ruleId||''))});
  if(b?.text&&b.basis===basis&&b.v===BRIEF_V&&!b.dismissed)comments=[{kind:'brief',text:b.text,by:b.by,seen:!!b.seen}];
  let todos={suggestions:[],notices:[]};try{todos=Todos.day(date);}catch(e){console.warn('Spirit to-dos',e);}
  return {date,proposals,confirms,prices,notices,comments,basis,todos,count:proposals.length+confirms.length+prices.length+notices.length+comments.filter(c=>!c.seen).length+todos.suggestions.filter(x=>!x.candidate||x.candidate===1).length+todos.notices.length};}
 function dismissComment(date){const b=mem.briefs[date];if(b){b.dismissed=true;remember();journal('action',`Comment dismissed for ${date}`);}}
 function seeComments(date){const b=mem.briefs[date];if(b&&!b.seen){b.seen=true;remember();UI.signal();}}
 function acceptProposal(date,ruleId,{auto=false,drop=null}={}){const ev=evaluate(date);let p=ev.proposals.find(x=>x.ruleId===ruleId);
  /* Added without asking, a rule whose time is taken (a conflict, not a proposal) may still go in when only Spirit's own untouched blocks are there (withRoom). */
  if(!p&&auto&&ev.notices.some(n=>n.kind==='conflict'&&n.ruleId===ruleId)){const c=ruleConflict(date,ruleId);if(c)p={ruleId,activityId:c.rule.activityId,start:c.start,minutes:c.rule.minutes,startTime:toTime(c.start),rule:c.rule};}
  if(!p)return {ok:false,reason:'This proposal is no longer open.'};if(!choosable(taxonomy(),p.activityId))return {ok:false,reason:'Choose an activity at the last level for this rule first.'};const what=`${label(taxonomy(),p.activityId)} (your rule "${p.rule.text}")`;
  const entry={id:uuidFrom('rule|'+ruleId+'|'+date),activityId:p.activityId,durationMin:p.minutes,requestedDurationMin:p.minutes,startTime:p.startTime,locked:!!p.rule.lock,pending:true,note:null,cost:null,loggedAt:new Date().toISOString(),spiritRule:ruleId,spiritAdded:true,...(auto?{spiritAuto:true}:{})};if(auto)entry.spiritMade=madeOf(entry);
  /* Dragged into the day (v0.9.110): where it was dropped, not at the rule's time. */
  if(drop&&!auto){const r=placeEntry(date,entry,p.start,[],{drop});if(!r.ok)return r;journal('action',`Added ${label(taxonomy(),p.activityId)} ${whenOf(date,r.start)} for ${fmtDur(p.minutes)}, from your rule "${p.rule.text}"${r.how}`);return r;}
  const fit=PersonalOSKernel.fitEntry(log(date),dayStart(),entry,p.start);let entries=fit.ok&&!PersonalOSKernel.lockedChanges(log(date),fit.entries,dayStart()).length?fit.entries:null,moved=[];
  /* Added without asking: a fixed time wins over Spirit's own untouched flexible blocks (withRoom). */
  if(!entries&&auto){const w=withRoom(date,entry,p.start);if(w){entries=w.entries;moved=w.moved;}}
  if(!entries)return {ok:false,reason:orderReason(date)||'It no longer fits without moving something.'};
  repo().commit({['log:'+date]:entries});journal('action',`${auto?'Added without asking':'Added'} ${label(taxonomy(),p.activityId)} ${whenOf(date,p.start)} for ${fmtDur(p.minutes)}, from your rule "${p.rule.text}"`);madeRoom(date,moved,what,p.start,p.minutes);return {ok:true,entry};}
 /* Rules tagged "add without asking" are written into the next six months directly (v0.9.87; 7 days
    before), once per day and version of the rule: an entry deleted afterwards is not put back until
    the rule changes (the rule then shows as an ordinary proposal), and one that would not fit without
    moving something stays a proposal. */
 /* When Spirit added it (ms; older marks are ISO strings). Kept small: six months of marks sync in one record. */
 const markMs=v=>typeof v==='number'?v:Date.parse(v)||0;
 function autoMark(date,key){return Math.max(0,...[mem.decisions,...Object.values(mem.peerDecisions||{})].map(d=>markMs(d?.auto?.[date]?.[key])))||null;}
 function autoAdded(date,ruleId){const at=autoMark(date,ruleId),rule=mem.rules[ruleId];return !!at&&(!rule?.updatedAt||at>=Date.parse(rule.updatedAt));}
 /* What Spirit wrote, so it can tell later whether the owner changed the entry. */
 const madeOf=e=>({startTime:e.startTime??null,durationMin:e.durationMin??null,activityId:e.activityId??null,locked:!!e.locked});
 const asWritten=(e,rule=null)=>e.spiritMade?['startTime','durationMin','activityId'].every(k=>(e[k]??null)===(e.spiritMade[k]??null))&&!!e.locked===!!e.spiritMade.locked
  :!!rule&&e.startTime===rule.start&&e.durationMin===rule.minutes&&e.activityId===rule.activityId;
 /* Future entries Spirit wrote by itself and the owner has not touched follow their source (the owner
    chose so, locked ones too): when the rule changes they are taken out, and written again from the
    rule as it is now if it still adds without asking. Confirmed, edited or started entries stay. */
 function followRule(old,now){if(!old||old.deleted||(old.kind||'schedule')!=='schedule'||!mem)return 0;
  const key=r=>r&&!r.deleted&&r.active!==false&&r.auto&&(r.kind||'schedule')==='schedule'?JSON.stringify([r.start,r.minutes,r.activityId,!!r.lock,r.days,r.from||null,r.until||null,r.recurrence||null]):null;
  if(key(now)&&key(now)===key(old))return 0;
  const t=today(),nm=nowMin();let n=0;
  for(let i=0;i<AHEAD;i++){const date=addDays(t,i),rows=log(date);if(!rows.some(e=>e.spiritRule===old.id))continue;const pl=planOf(rows);
   const gone=new Set(rows.filter(e=>e.spiritRule===old.id&&e.spiritAuto&&e.pending!==false&&asWritten(e,old)&&!(date===t&&(pl.find(r=>r.entry.id===e.id)?.startMin??0)<=nm)).map(e=>e.id));
   if(!gone.size)continue;repo().commit({['log:'+date]:rows.filter(e=>!gone.has(e.id))});n+=gone.size;}
  if(n)journal('action',`Rule "${old.text||''}" ${now?'changed':'deleted'}: took out ${n} future ${n===1?'entry':'entries'} it had added and you had not changed${key(now)?'; they are written again from the rule as it is now':''}`);
  return n;}
 function autoAdd(){if(!mem||!ready())return 0;const t=today();let n=0;
  const autos=rulesList().filter(r=>r.auto&&r.active!==false&&(r.kind||'schedule')==='schedule');
  let pruned=false;for(const d of Object.keys(mem.decisions.auto||{}))if(d<addDays(t,-14)){delete mem.decisions.auto[d];pruned=true;}
  if(pruned)remember();if(!autos.length)return 0;
  for(let i=0;i<AHEAD;i++){const date=addDays(t,i);if(!autos.some(r=>PersonalOSKernel.ruleApplies(r,date)&&!autoAdded(date,r.id)))continue;
   const ev=evaluate(date);for(const ruleId of [...ev.proposals.map(p=>p.ruleId),...ev.notices.filter(x=>x.kind==='conflict').map(x=>x.ruleId)]){if(!mem.rules[ruleId]?.auto||autoAdded(date,ruleId))continue;
   const r=acceptProposal(date,ruleId,{auto:true});if(r.ok){(mem.decisions.auto[date]??={})[ruleId]=Date.now();n++;}}}
  if(n){dataVersion++;remember();UI.signal();}return n;}
 /* When a rule's time is taken: the entry there is the rule's (link), replace it, move it after, or another time. */
 function ruleEntry(date,rule,start){return {id:uuidFrom('rule|'+rule.id+'|'+date),activityId:rule.activityId,durationMin:rule.minutes,requestedDurationMin:rule.minutes,startTime:toTime(start),locked:!!rule.lock,pending:true,note:null,cost:null,loggedAt:new Date().toISOString(),spiritRule:rule.id};}
 function ruleConflict(date,ruleId){const rule=mem.rules[ruleId];if(!rule||!rule.start||!rule.minutes)return null;const start=PersonalOSKernel.minuteOfLogicalDay(rule.start,dayStartMin());
  return {rule,start,overlapping:overlapsAt(planOf(log(date)),start,rule.minutes,taxonomy())};}
 function resolveRuleConflict(date,ruleId,{mode,at=null,drop=null}){const c=ruleConflict(date,ruleId);if(!c)return {ok:false,reason:'This rule is no longer there.'};const tax=taxonomy();
  if(!choosable(tax,c.rule.activityId))return {ok:false,reason:'Choose an activity at the last level for this rule first.'};
  const r=placeEntry(date,ruleEntry(date,c.rule,c.start),c.start,c.overlapping,{mode,at,drop});if(!r.ok)return r;
  journal('action',`Added ${label(tax,c.rule.activityId)} ${whenOf(date,r.start)} for ${fmtDur(c.rule.minutes)}, from your rule "${c.rule.text}"${r.how}`);return drop?r:{ok:true};}
 function linkRuleEntry(date,ruleId,entryId){const rule=mem.rules[ruleId],rows=log(date),i=rows.findIndex(e=>e.id===entryId);if(!rule||i<0)return {ok:false,reason:'This rule or entry is no longer there.'};
  const next=rows.slice();next[i]={...next[i],spiritRule:ruleId};repo().commit({['log:'+date]:next});
  journal('action',`The ${label(taxonomy(),next[i].activityId)} entry on ${date} counts for your rule "${rule.text}"`);return {ok:true};}
 const REASONS={'not-today':'not today','wrong-time':'wrong time','rule-wrong':'the rule is wrong',ignored:'ignored'};
 function rejectProposal(date,ruleId,reason=null){(mem.decisions.rejected[date]??={})[ruleId]={reason,at:new Date().toISOString()};dataVersion++;remember();const r=mem.rules[ruleId];
  journal('action',reason==='ignored'?`Notice ignored for ${date}: "${r?.text||''}"`:`Proposal turned down for ${date}: "${r?.text||''}"${reason?' ('+REASONS[reason]+')':''}`);}
 function reasonFor(date,ruleId,reason){const d=mem.decisions.rejected[date]?.[ruleId];if(d){d.reason=reason;remember();journal('action',`Reason given for ${date}: ${REASONS[reason]||reason} ("${mem.rules[ruleId]?.text||''}")`);}}

 /* ── one plan for adding (v0.9.105) ──────────────────────────────────────
    What Spirit adds without asking comes from four places (calendars, rules, dated to-dos, writing
    slots), each on its own schedule. They see each other through two things:
     - Claimed times: a rule's proposal, a calendar event not added yet, a keep-in-mind note's
       suggestion and a to-do written with its own time ("at 14:00") count as taken for what can go
       anywhere (dated to-dos, writing slots). Turning one down for the day frees its time.
     - Fixed time wins: a calendar event or a rule added without asking may take the place of Spirit's
       own flexible blocks that nobody has touched since; they move to the next free time that day, or
       come off when there is none (a to-do is then proposed on its day, a writing slot finds another
       day). Whatever you added, edited, confirmed or locked is never moved: the event stays a proposal. */
 function pendingClaims(date,{except=null}={}){if(!mem||!ready()||date<today())return [];const tax=taxonomy(),nm=date===today()?nowMin():-Infinity,out=[];
  const push=(id,kind,start,minutes,what,why)=>{if(id===except||!(minutes>0)||start==null||start+minutes<=nm)return;out.push({id:'claim:'+id,kind,start,end:start+minutes,what,why});};
  try{for(const p of evaluate(date).proposals)push('rule:'+p.ruleId,'rule',p.start,p.minutes,label(tax,p.activityId),'your rule, not added yet');}catch(e){console.warn('Spirit claims (rules)',e);}
  try{for(const p of calendarProposals(date,tax))push('cal:'+p.key,'calendar',p.start,p.minutes,p.title||'A calendar event','calendar, not added yet');}catch(e){console.warn('Spirit claims (calendars)',e);}
  const all=[mem.decisions,...Object.values(mem.peerDecisions||{})],judged=all.map(d=>d?.judged?.[date]).filter(Boolean).sort((a,b)=>(b.at||'').localeCompare(a.at||''))[0],dismissed=new Set(all.flatMap(d=>Object.keys(d?.dismissed?.[date]||{})));
  for(const j of judged?.notes||[])if(j.add&&!dismissed.has(j.id)&&judgedAgainst(j))push('note:'+j.id,'note',j.add.start,j.add.minutes,j.add.activityId?label(tax,j.add.activityId):'An entry','suggested by a keep-in-mind note');
  for(const c of Todos.fixedClaims(date))push('todo:'+c.todoId,'todo',c.start,c.minutes,'"'+c.title+'"','a to-do at its own time');
  return out;}
 /* Spirit's own flexible block that nobody touched since it wrote it: a writing slot still empty, or a
    dated to-do's block added without asking (whose to-do has no time of its own). Older writing slots
    are recognised by their identity, which holds the time they were written at; older to-do blocks
    cannot be told from ones you accepted, so they never move. */
 function yields(date,e){if(!e||e.pending===false||e.locked)return false;
  if(e.continues){if(String(e.note||'').trim())return false;if(e.spiritMade)return asWritten(e);if(!e.startTime)return false;return e.id===uuidFrom('continue|'+e.continues.id+'|'+date+'|'+PersonalOSKernel.minuteOfLogicalDay(e.startTime,dayStartMin()));}
  return !!(e.todoAuto&&e.spiritMade&&asWritten(e)&&(e.note??null)===(e.spiritMade.note??null)&&Todos.flexible(e.todoId));}
 /* Adds a fixed-time entry when only such blocks are in its way: it goes in, then each block goes to the
    next free time that day (claimed times kept clear), else comes off. Null when anything else is in the way. */
 function withRoom(date,entry,start){const ds=dayStart(),rows=log(date),end=start+entry.durationMin,over=planOf(rows).filter(r=>r.endMin>r.startMin&&r.startMin<end&&r.endMin>start);
  if(!over.length||!over.every(r=>yields(date,r.entry)))return null;
  const gone=new Set(over.map(r=>r.entry.id)),fit=PersonalOSKernel.fitEntry(rows.filter(e=>!gone.has(e.id)),ds,entry,start);if(!fit.ok)return null;
  let next=fit.entries;const moved=[];
  for(const r of over){const e=r.entry,x=e.continues?moveSlot(date,e,next):Todos.moveBlock(date,e,next,pendingClaims(date,{except:'todo:'+e.todoId}));
   if(x)next=x.entries;moved.push({e,from:r.startMin,to:x?x.start:null});}
  if(PersonalOSKernel.lockedChanges(rows,next,ds).length)return null;
  return {entries:next,moved};}
 /* A writing slot moved aside: the first free time in the writing hours that day. */
 function moveSlot(date,e,rows){const s=mem.settings,m=e.durationMin,g=freeGaps(date,s.writingFrom||'08:00',s.writingTo||'22:00',{claims:true,rows}).find(([a,b])=>b-a>=m);if(!g)return null;
  const moved={...e,startTime:toTime(g[0])};moved.spiritMade=madeOf(moved);const f=PersonalOSKernel.fitEntry(rows,dayStart(),moved,g[0]);return f.ok?{entries:f.entries,start:g[0]}:null;}
 /* What moved, in the journal (and on the to-do's history). */
 function madeRoom(date,moved,what,start,minutes){if(!moved?.length)return;const span=`${xe(start)}–${xe(start+minutes)}`;
  for(const {e,from,to} of moved){const name=e.continues?`the writing slot for your note from ${e.continues.date}`:`"${Todos.get(e.todoId)?.title||label(taxonomy(),e.activityId)}"`;
   if(e.todoId)Todos.afterMove(e.todoId,date,to);
   journal('action',to!=null?`Moved ${name} on ${date} from ${xe(from)} to ${xe(to)}, to make room for ${what} at ${span}`
    :`Took ${name} off ${date}: ${what} needs ${span} and there is no other free time that day; ${e.continues?'another day will be found':'it is proposed on its day instead'}`);}}

 /* ── other calendars: events become proposals ─────────────────────────────
    A calendar is a Spirit rule of kind "calendar": its private iCal address, the activity its
    events go under, and whether they come in locked (default). Each device fetches the feeds
    through the owner's own backend (function calendar-feed) at most every 30 minutes and keeps
    only the next days' events, on the device. Accepted events carry their identity, so a moved
    or cancelled event is reported in the day's pill. */
 const CAL_EVERY=30*60e3;
 /* The meetings' details (v0.9.153: description, where to join, who) are kept in memory only, by
    calendar and event, as last read: six months of descriptions would crowd this device's storage.
    They go onto the entries for those events (keepCalendarInfo), which keep them. After the app opens,
    each calendar is read once at the next turn, so they are there again. */
 const calInfo=new Map();
 const calendarRules=()=>rulesList().filter(r=>r.kind==='calendar'&&r.active!==false&&!PersonalOSKernel.ruleProblems(r).length);
 function calendarTransport(){const t=stage2Sync?.transport;return t?.config?.url&&t.session?t:null;}
 async function fetchCalendar(rule){const t=calendarTransport();if(!t)throw Error('Sign in through Cloud sync to read calendars.');
  if(t.session.expires_at<Date.now()/1000+45)await t.refresh();
  const response=await fetch(t.config.url+'/functions/v1/calendar-feed',{method:'POST',headers:{'Content-Type':'application/json',apikey:t.config.key,Authorization:'Bearer '+t.session.access_token},body:JSON.stringify({url:rule.ics}),signal:AbortSignal.timeout(30000)});
  let data={};try{data=await response.json();}catch{}
  if(response.status===404&&!data.error)throw Error('The calendar-feed function is not deployed in your Supabase project yet.');
  if(!response.ok)throw Error(data.error||('The calendar could not be read ('+response.status+').'));
  return data.ics;}
 /* One read at a time: a forced read waits for any read in progress, so an older answer never lands last. */
 let calendarRead=Promise.resolve(),calendarReading=null;
 function refreshCalendars(opts={}){calendarRead=calendarRead.catch(()=>{}).then(()=>readCalendars(opts));return calendarRead;}
 async function readCalendars({force=false}={}){const rules=calendarRules();if(!rules.length)return;const now=Date.now();let changed=false;
  for(const rule of rules){const have=mem.calendars[rule.id];if(!force&&have&&now-have.at<CAL_EVERY&&have.ics===rule.ics&&calInfo.has(rule.id))continue;
   const t0=Date.now();calendarReading={label:`Reading calendar "${rule.name||'calendar'}"`,since:t0};ModelQueue.changed();
   try{const ics=await fetchCalendar(rule),from=new Date(addDays(today(),-1)+'T00:00:00').getTime(),to=new Date(addDays(today(),AHEAD+1)+'T00:00:00').getTime();
    const found=PersonalOSKernel.occurrences(ics,from,to),events=found.map(o=>({key:o.key,title:o.title.slice(0,200),location:(o.location||'').slice(0,200),start:o.start,end:o.end,allDay:o.allDay,date:o.date||null}));
    calInfo.set(rule.id,new Map(found.filter(o=>!o.allDay&&o.info).map(o=>[o.key,o.info])));
    mem.calendars[rule.id]={at:Date.now(),ok:true,ics:rule.ics,events,error:null};journal('action',`Read calendar "${rule.name||rule.text}": ${events.filter(e=>!e.allDay).length} timed ${events.filter(e=>!e.allDay).length===1?'event':'events'} in the next 6 months (${seconds(Date.now()-t0)})`);}
   catch(e){mem.calendars[rule.id]={...(have||{events:[]}),at:Date.now(),ok:false,ics:rule.ics,error:String(e.message||e).slice(0,200)};journal('action',`Could not read calendar "${rule.name||rule.text}": ${String(e.message||e).slice(0,120)}`);}
   finally{calendarReading=null;ModelQueue.changed();}
   changed=true;}
  if(changed){dataVersion++;remember();}}
 /* The timed events of one logical day, from every calendar whose feed was read. */
 function calendarEventsOn(date){const ds=dayStart(),dsMin=toMin(ds),out=[];
  for(const rule of calendarRules()){const c=mem.calendars[rule.id];if(!c?.events)continue;
   for(const ev of c.events){if(ev.allDay)continue;const s=new Date(ev.start);if(PersonalOSKernel.deviceLogicalToday(ds,s)!==date)continue;
    const clock=s.getHours()*60+s.getMinutes(),start=PersonalOSKernel.minuteOfLogicalDay(toTime(clock),dsMin),minutes=Math.max(5,Math.min(1440,Math.round((ev.end-ev.start)/60000)));
    out.push({rule,ev,start,minutes,startTime:toTime(start)});}}
  /* The same event in two calendars (v0.9.153): the same title (capitals and spaces aside), start and
     end, from different calendars, is one event. The first calendar in the list is its own; each other
     copy is linked beside it (links), so its entry stays while any copy is still at that time. */
  const merged=[],first=new Map();
  for(const x of out){const k=String(x.ev.title||'').trim().replace(/\s+/g,' ').toLowerCase()+'|'+x.ev.start+'|'+x.ev.end,m=first.get(k),link={calendarId:x.rule.id,calendarKey:x.ev.key};
   if(m&&!m.links.some(l=>l.calendarId===x.rule.id)){m.links.push(link);m.also.push({rule:x.rule,ev:x.ev});continue;}
   const item={...x,also:[],links:[link]};merged.push(item);if(!m)first.set(k,item);}
  return merged;}
 /* An entry's links to calendar events: the event it was added for, then any other copy (calendarAlso). */
 const calLinks=e=>e?.calendarKey?[{calendarId:e.calendarId,calendarKey:e.calendarKey},...(Array.isArray(e.calendarAlso)?e.calendarAlso.filter(l=>l&&l.calendarKey&&l.calendarKey!==e.calendarKey):[])]:[];
 const linkedTo=(e,links)=>{const mine=calLinks(e);return mine.length>0&&links.some(l=>mine.some(m=>m.calendarKey===l.calendarKey));};
 /* The event an entry is for, among one day's events: one at the entry's calendar time first. */
 function eventFor(e,evs){const hits=evs.filter(x=>linkedTo(e,x.links));return hits.find(x=>x.start===e.calendarAt?.start&&x.minutes===e.calendarAt?.minutes)||hits[0]||null;}
 /* The meeting's details for an event, from whichever copy was read, with its calendars' names. */
 function meetingOf(x){const names=[x.rule,...(x.also||[]).map(a=>a.rule)].map(r=>r.name||'calendar');
  for(const l of x.links){const info=calInfo.get(l.calendarId)?.get(l.calendarKey);if(info)return {...info,title:x.ev?.title??x.title,calendars:names};}return null;}
 /* What an entry for a calendar event carries (v0.9.153): its links to every copy, a note naming its calendars, and the meeting's details when read. */
 function calendarFields(p){const [own,...also]=p.links,info=meetingOf(p);
  return {note:`[Calendar · ${p.calendars.join(' + ')}] ${p.title}`,calendarKey:own.calendarKey,calendarId:own.calendarId,...(also.length?{calendarAlso:also}:{}),calendarAt:{start:p.start,minutes:p.minutes},...(info?{calendarInfo:info}:{})};}
 /* The activity for one event: what the owner chose before for this title in this calendar, else an
    activity named in the title, else the calendar's default, else none (the owner chooses). */
 const titleKey=t=>String(t||'').toLowerCase().replace(/\d+/g,'#').replace(/\s+/g,' ').trim().slice(0,120);
 const activityList=(tax=taxonomy())=>[...tax.values()].filter(r=>choosable(tax,r.id)).map(r=>({id:r.id,label:r.label,path:r.path}));
 function guessActivity(rule,title,tax){const learned=rule.titleMap?.[titleKey(title)];if(choosable(tax,learned))return {id:learned,how:'learned'};
  const named=PersonalOSKernel.matchActivity(title,activityList(tax));if(named)return {id:named,how:'name'};
  if(choosable(tax,rule.activityId))return {id:rule.activityId,how:'default'};return {id:null,how:null,hint:layerHint(tax,rule.activityId)};}
 /* The entries of a day that overlap [start, start+minutes). */
 const overlapsAt=(planned,start,minutes,tax)=>planned.filter(r=>r.endMin>r.startMin&&r.startMin<start+minutes&&r.endMin>start).map(r=>({id:r.entry.id,label:label(tax,r.entry.activityId),startMin:r.startMin,endMin:r.endMin,minutes:r.endMin-r.startMin,locked:!!r.entry.locked,confirmed:r.entry.pending===false}));
 /* Writes a new entry into a day beside what is already at its time. mode: add (only if it fits
    without moving anything, unless locked), replace (delete what overlaps), move (what overlaps
    starts when the new entry ends), at (the entry at another time, "HH:MM"). */
 /* What is already at a time: the planned entries overlapping [start, start+minutes). */
 function takenAt(date,start,minutes){return planOf(log(date)).filter(r=>r.endMin>r.startMin&&r.startMin<start+minutes&&r.endMin>start)
  .map(r=>({id:r.entry.id,label:label(taxonomy(),r.entry.activityId),startMin:r.startMin,endMin:r.endMin,locked:!!r.entry.locked,confirmed:r.entry.pending===false}));}
 /* Places a proposed entry at its time, or at another time the owner chose ("at", "HH:MM"), with
    what is already there handled by the owner's choice:
     add      only into free time;
     replace  removes what overlaps it, whatever its status (confirmed too; locked only once the
              owner has said yes, see lockGuard);
     move     puts it there and pushes what overlaps and follows later, as far as needed (a locked
              entry only once the owner has said yes; it keeps its lock at the new time);
     split    cuts the entry it lands in into two around it (notes on both parts, cost on the
              first); anything else it overlaps is pushed as with move. */
 /* Locked entries (v0.9.84): Spirit never moves, cuts, lengthens or removes one unless the owner
    has just said yes to exactly that, in the pill. Otherwise the change is refused with the names,
    so the pill can ask; "add without asking" never gets that far, since it only fills free time. */
 let lockOK={ids:new Set(),until:0};
 function allowLocked(ids){lockOK={ids:new Set(ids||[]),until:Date.now()+15000};}
 function lockGuard(before,next){const hit=PersonalOSKernel.lockedChanges(before,next,dayStart());if(!hit.length)return null;
  if(Date.now()<lockOK.until&&hit.every(x=>lockOK.ids.has(x.id))){lockOK={ids:new Set(),until:0};return null;}
  const tax=taxonomy(),names=hit.map(x=>label(tax,x.activityId)+' ('+xe(x.startMin)+' – '+xe(x.endMin)+')');
  return {ok:false,locked:{ids:hit.map(x=>x.id),names},reason:`${names.join(', ')} ${hit.length>1?'are':'is'} locked. Spirit changes a locked entry only when you say so.`};}
 function placeEntry(date,entry,start,overlapping,{mode='add',at=null,keepMark=false,drop=null}={}){
  if(drop)return dropEntry(date,{...entry,...(keepMark?{}:{spiritAdded:true})},drop);
  if(at!=null&&at!==''){if(!/^\d{1,2}:\d{2}$/.test(at))return {ok:false,reason:'Choose a time.'};start=PersonalOSKernel.minuteOfLogicalDay(at,dayStartMin());}
  if(mode==='at')mode='add';
  const dur=entry.durationMin,end=start+dur,rows=log(date),pl=planOf(rows),over=pl.filter(r=>r.endMin>r.startMin&&r.startMin<end&&r.endMin>start),tax=taxonomy(),name=r=>label(tax,r.entry.activityId);
  entry={...entry,startTime:toTime(start),...(keepMark?{}:{spiritAdded:true})};let how=at?` at ${xe(start)}`:'';
  if(mode==='add'&&over.length)return {ok:false,overlapping:over.map(r=>r.entry.id),reason:`At ${xe(start)} it overlaps ${over.map(r=>name(r)+' ('+xe(r.startMin)+'–'+xe(r.endMin)+(r.entry.locked?', locked':'')+')').join(', ')}. Choose Replace it, Move it after or Add then.`};
  /* Each row's start after the change; rows are then ordered by it. */
  const place=new Map(pl.map(r=>[r.entry.id,{e:r.entry,start:r.startMin,dur:r.requestedDurationMin}]));const extra=[];
  if(mode==='replace'){for(const r of over)place.delete(r.entry.id);if(over.length)how+=`, replacing ${over.map(name).join(', ')}`;}
  let pushFrom=[];
  if(mode==='split'){const host=over.find(r=>r.startMin<start&&r.endMin>start)||null;
   if(host){const h=place.get(host.entry.id),before=start-host.startMin,after=host.endMin-end;
    place.set(host.entry.id,{...h,e:{...h.e,startTime:toTime(host.startMin)},start:host.startMin,dur:before});
    if(after>0){const part={...host.entry,id:crypto.randomUUID(),cost:null,startTime:toTime(end),durationMin:after,requestedDurationMin:after,splitFrom:host.entry.id};delete part.spiritRule;extra.push({e:part,start:end,dur:after});}
    how+=`, splitting ${name(host)} around it`;}
   pushFrom=over.filter(r=>r.entry.id!==host?.entry.id);}
  if(mode==='move')pushFrom=over;
  /* Push what overlaps, and what follows it, later as far as needed. */
  if(pushFrom.length){const moved=new Set(pushFrom.map(r=>r.entry.id));let cursor=end;const pushed=[];
   const later=[...place.values()].filter(x=>moved.has(x.e.id)||x.start>=start).sort((a,b)=>a.start-b.start);
   for(const x of later){if(!moved.has(x.e.id)&&x.start>=cursor)break;const ns=Math.max(cursor,moved.has(x.e.id)?cursor:x.start);if(ns!==x.start){x.start=ns;x.e={...x.e,startTime:toTime(ns)};pushed.push(label(tax,x.e.activityId)+(x.e.locked?' (locked)':''));}cursor=ns+x.dur;}
   if(pushed.length)how+=`, moving ${pushed.join(', ')} later`;}
  const all=[...place.values(),...extra,{e:entry,start,dur}].filter(x=>x.dur>0||x.e.id===entry.id).sort((a,b)=>a.start-b.start||(a.e.id===entry.id?-1:1));
  const next=all.map(x=>x.dur!==(x.e.requestedDurationMin??x.e.durationMin)?{...x.e,durationMin:x.dur,requestedDurationMin:x.dur}:x.e);
  /* It must land exactly at its time: on a day whose entries are not in time order it could be pushed, so it is refused instead. */
  const mine=planOf(next).find(r=>r.entry.id===entry.id);if(!mine||mine.startMin!==start||mine.endMin-mine.startMin!==dur)return {ok:false,reason:orderReason(date)||`It would not land at ${xe(start)} without moving something.`};
  const held=lockGuard(rows,next);if(held)return held;
  const index=repo().read('log-index'),updates={['log:'+date]:next};if(Array.isArray(index)&&!index.includes(date))updates['log-index']=[...index,date].sort();
  repo().commit(updates);return {ok:true,entry,start,how};}
 /* A suggestion dragged from the pill into the day (v0.9.110) goes where it was dropped, by the rules for
    dragging an entry (reorder.js, split-insert.js), not at its own time:
     drop.before  above that entry (null: at the end of the day), starting where the entry above it ends.
                  Refused when that would push a pinned (📌) or locked entry later; before a locked entry it
                  is shortened to fit, as a dragged entry is, but never to nothing.
     drop.split   {hostId, offset}, from holding it on an entry: inside that entry, which is cut around it
                  (PersonalOSKernel.splitInsert). The owner picked that entry, so a locked one is cut too,
                  as when an entry is dragged onto it.
     drop.without an entry taken out first (a keep-in-mind note that moves an entry already in the day).
     drop.what    what to call it in a refusal (a calendar event by its title), else its activity.
    Wherever it lands, it is pinned there (the owner's choice, December 2): it holds that time as what
    ✓ Add writes does, and keeps its own lock. dry: only says where it would land (the drag's preview). */
 function dropEntry(date,entry,drop,{dry=false}={}){
  const ds=dayStart(),tax=taxonomy(),name=e=>label(tax,e.activityId),what=drop.what||name(entry),dur=entry.durationMin;
  const before=log(date),rows=drop.without?before.filter(e=>e.id!==drop.without):before;
  let target=drop.before||null;
  /* Dropped above the very entry it moves: above whatever came after that entry. */
  if(target&&target===drop.without){const i=before.findIndex(e=>e.id===target);target=before.slice(i+1).find(e=>e.id!==drop.without)?.id||null;}
  let next,how;
  if(drop.split){const r=PersonalOSKernel.splitInsert(rows,ds,drop.split.hostId,drop.split.offset,entry,()=>crypto.randomUUID());if(r.error)return {ok:false,reason:r.error};
   next=r.entries.slice();const i=next.indexOf(r.middle);next[i]={...r.middle,locked:!!entry.locked};
   how=r.second?`inside ${name(r.first)}, cut around it`:i<next.indexOf(r.first)?`at the start of ${name(r.first)}`:`at the end of ${name(r.first)}`;}
  else{const at=target?rows.findIndex(e=>e.id===target):rows.length;if(at<0)return {ok:false,reason:'That entry is no longer in the day.'};
   /* It lands where an unpinned, unlocked entry would: right after the entry above. */
   next=rows.slice();next.splice(at,0,{...entry,startTime:null,locked:false});
   how=target?`above ${name(rows[at])}`:rows.length?'at the end of the day':'into the day';}
  const land=planOf(next).find(r=>r.entry.id===entry.id);if(!land)return {ok:false,reason:'It could not be placed.'};
  next=next.map(e=>e.id===entry.id?{...e,startTime:toTime(land.startMin),locked:!!entry.locked}:e);
  const after=planOf(next),mine=after.find(r=>r.entry.id===entry.id);
  if(!mine||mine.startMin>=dayStartMin()+1440)return {ok:false,reason:`No time is left in this day after ${xe(land.startMin)}. Drop it higher up.`};
  if(entry.locked){const hit=after.find(r=>r.entry.id!==entry.id&&r.entry.locked&&r.startMin<mine.endMin&&r.endMin>mine.startMin);
   if(hit)return {ok:false,reason:`🔒 ${what} is locked for ${fmtDur(dur)}: from ${xe(mine.startMin)} it would run into ${name(hit.entry)} (${xe(hit.startMin)}, locked). Drop it somewhere else.`};}
  if(mine.endMin<=mine.startMin){const wall=after.find(r=>r.entry.locked&&r.startMin>=mine.startMin&&r.entry.id!==entry.id);
   return {ok:false,reason:`🔒 No time is left for ${what} there${wall?`: ${name(wall.entry)} is locked at ${xe(wall.startMin)}`:''}. Drop it somewhere else.`};}
  const pushed=window.Stage2Reorder?.pushed?.(planOf(before),after,entry.id);
  if(pushed)return {ok:false,reason:`📌 Not enough room: ${what} (${fmtDur(dur)}) would push ${name(pushed.entry)} (${xe(pushed.was)}) later. Drop it somewhere else.`};
  const held=PersonalOSKernel.lockedChanges(before,next,ds).filter(x=>x.id!==drop.split?.hostId);
  if(held.length)return {ok:false,reason:`🔒 ${held.map(x=>label(tax,x.activityId)).join(', ')} ${held.length>1?'are':'is'} locked, and this would change ${held.length>1?'them':'it'}. Unlock it first, or drop it somewhere else.`};
  if(mine.endMin-mine.startMin<dur){const wall=after.find(r=>r.entry.locked&&r.startMin>=mine.endMin&&r.entry.id!==entry.id);how+=`, shortened to ${fmtDur(mine.endMin-mine.startMin)}${wall?` to end before ${name(wall.entry)}`:''}`;}
  const out={ok:true,start:mine.startMin,end:mine.endMin,where:how,how:', dropped '+how};
  if(dry)return out;
  const index=repo().read('log-index'),updates={['log:'+date]:next};if(Array.isArray(index)&&!index.includes(date))updates['log-index']=[...index,date].sort();
  repo().commit(updates);return {...out,entry:next.find(e=>e.id===entry.id)};}
 /* Where a suggestion would land if dropped there (the drag's preview): {ok, start, end, how} or {ok:false, reason}. */
 function previewDrop(date,{activityId,minutes,locked=false,without=null},drop){if(!mem||!ready()||!(minutes>0))return {ok:false,reason:''};
  return dropEntry(date,{id:'spirit-drop-preview',activityId,durationMin:minutes,requestedDurationMin:minutes,locked:!!locked,pending:true},{...drop,without},{dry:true});}
 /* An entry you add from the Calendar tab (v0.9.108): yours, not Spirit's (no "added by Spirit" mark, no
    journal line), at its time; when the time is taken, by your choice: 'replace', 'move' (push what is
    there after it) or 'split' (cut what is there around it), as in the pill. It is planned, unless its whole
    time has already passed: then it happened. start is a minute of the logical day. */
 function addEntry(date,{activityId,start,minutes,note=''}={},{mode='add'}={}){
  if(!choosable(taxonomy(),activityId))return {ok:false,reason:'Choose an activity.'};
  if(!(minutes>0)||!(start>=dayStartMin())||start+minutes>dayStartMin()+1440)return {ok:false,reason:'Choose an end after the start, within the day.'};
  const past=date<today()||(date===today()&&start+minutes<=nowMin());
  const entry={id:crypto.randomUUID(),activityId,durationMin:minutes,requestedDurationMin:minutes,locked:false,pending:!past,note:String(note||'').trim()||null,cost:null,loggedAt:new Date().toISOString()};
  return placeEntry(date,entry,start,[],{mode,keepMark:true});}
 /* ── time order of a day ─────────────────────────────────────────────────
    A day is read in order: an entry listed after a later one is pushed past it. Spirit writes by time and
    never reorders the owner's entries by itself; when a day is out of order it says so and asks. */
 function orderIssues(date){const tax=taxonomy(),rows=log(date),byId=new Map(rows.map(e=>[e.id,e]));
  return PersonalOSKernel.orderProblems(rows,dayStart()).map(p=>({...p,label:label(tax,byId.get(p.id)?.activityId),anchored:!!(byId.get(p.id)?.calendarKey||byId.get(p.id)?.spiritRule)}));}
 function orderReason(date){const o=orderIssues(date);if(!o.length)return '';const x=o[0];return `This day is not in time order (${x.label}${x.requested!=null?' at '+xe(x.requested):''} ${x.shownEnd>x.shown?'shows at '+xe(x.shown):'has no room'}), so it would not land at its time. Put the day in time order first (Spirit strip for that day).`;}
 function putInOrder(date){const rows=log(date),next=PersonalOSKernel.timeOrder(rows,dayStart()),moved=orderIssues(date);if(!moved.length)return {ok:true};const held=lockGuard(rows,next);if(held)return held;
  repo().commit({['log:'+date]:next});const undo={id:crypto.randomUUID(),at:Date.now(),confirmed:[],deleted:[],edited:[],order:{date,rows}};mem.undos[undo.id]=undo;remember();
  journal('action',`Put ${date} in time order: ${moved.map(x=>x.label+(x.requested!=null?' back at '+xe(x.requested):'')).join(', ')}`,{undo:undo.id});return {ok:true,undo:undo.id};}
 /* Days after today in time order, by Spirit itself (v0.9.153, the owner's choice). A locked entry keeps its
    time wherever it sits in the list, and calendar events come in locked, so a day could read 2 PM, 9 AM,
    11 AM with every time right; the strip looks only for times the order changes, so it said nothing.
    Each day after today is put in order as "Put in order" does (an entry without a time follows the one
    above it), unless that would change a locked entry (the strip still asks). One Activity line with Undo
    per turn; a day undone, or one you chose to leave as it is, is left as you have it. Today is never
    reordered by itself: you are in it. */
 function orderAhead(){if(!mem||!ready())return 0;const t=today(),ds=dayStart(),tax=taxonomy(),index=repo().read('log-index'),all=[mem.decisions,...Object.values(mem.peerDecisions||{})],done=[],updates={};
  for(const date of Array.isArray(index)?index:[]){if(date<=t)continue;
   if(all.some(d=>Object.keys(d?.dismissed?.[date]||{}).some(k=>k.startsWith('order:'))))continue;
   const rows=log(date);if(rows.length<2)continue;const next=PersonalOSKernel.timeOrder(rows,ds);
   if(next.every((e,i)=>e.id===rows[i]?.id))continue;
   if(PersonalOSKernel.lockedChanges(rows,next,ds).length)continue;
   const at=new Map(planOf(next).map(r=>[r.entry.id,r.startMin])),moved=next.filter((e,i)=>e.startTime&&rows[i]?.id!==e.id).map(e=>label(tax,e.activityId)+' '+xe(at.get(e.id)));
   updates['log:'+date]=next;done.push({date,rows,moved});}
  if(!done.length)return 0;
  repo().commit(updates);const undo={id:crypto.randomUUID(),at:Date.now(),confirmed:[],deleted:[],edited:[],orders:done.map(d=>({date:d.date,ids:d.rows.map(e=>e.id)}))};mem.undos[undo.id]=undo;
  const shown=done.slice(0,3).map(d=>`${d.date}: ${d.moved.slice(0,3).join(', ')}${d.moved.length>3?` and ${d.moved.length-3} more`:''}`).join('; ');
  journal('action',`Put ${done.length===1?'a day':done.length+' days'} ahead in time order: ${shown}${done.length>3?` and ${done.length-3} more days`:''}`,{undo:undo.id});
  dataVersion++;remember();UI.signal();return done.length;}
 function leaveOrder(date){(mem.decisions.dismissed[date]??={})['order:'+canon(orderIssues(date).map(x=>x.id))]=true;dataVersion++;remember();journal('action',`Left ${date} as it is (not in time order)`);}
 function calendarProposals(date,tax){const rows=log(date),rejected=rejectedOn(date),planned=planOf(rows);
  return calendarEventsOn(date).filter(x=>!rows.some(e=>linkedTo(e,x.links))&&!x.links.some(l=>rejected.has('cal:'+l.calendarKey))).map(x=>{
   const over=planned.filter(r=>r.endMin>r.startMin&&r.startMin<x.start+x.minutes&&r.endMin>x.start),overlap=over[0];
   const guess=guessActivity(x.rule,x.ev.title,tax);
   return {source:'calendar',ruleId:x.rule.id,key:x.ev.key,activityId:guess.id,guessedBy:guess.how,hint:guess.hint||'',label:guess.id?label(tax,guess.id):'',title:x.ev.title,start:x.start,minutes:x.minutes,startTime:x.startTime,endTime:toTime(x.start+x.minutes),
    locked:x.rule.lock!==false,overlaps:overlap?label(tax,overlap.entry.activityId):null,
    overlapping:overlapsAt(planned,x.start,x.minutes,tax),rule:x.rule,links:x.links,also:x.also,calendars:[x.rule,...x.also.map(a=>a.rule)].map(r=>r.name||'calendar'),ev:x.ev};});}
 /* Accepted events that moved or disappeared since. Only reported when that calendar was just read successfully. */
 function calendarChanges(date,tax){const out=[],dismissed=new Set([mem.decisions,...Object.values(mem.peerDecisions||{})].flatMap(d=>Object.keys(d?.dismissed?.[date]||{})));
  const rows=log(date);if(!rows.some(e=>e.calendarKey))return out;const evs=calendarEventsOn(date),pl=planOf(rows);
  for(const e of rows){const ls=calLinks(e);if(!ls.length)continue;
   /* Only calendars still read, and only when each of them was just read successfully. */
   const live=ls.filter(l=>mem.calendars[l.calendarId]);if(!live.length||live.some(l=>!mem.calendars[l.calendarId].ok))continue;
   const now=eventFor(e,evs),planned=pl.find(r=>r.entry.id===e.id);
   if(!now){if(live.some(l=>mem.calendars[l.calendarId].events.some(ev=>ls.some(x=>x.calendarKey===ev.key))))continue;const id='calgone:'+e.calendarKey;if(dismissed.has(id))continue;
    out.push({kind:'calendar-gone',noteId:id,entryId:e.id,text:`${String(e.note||'').replace(/^\[Calendar · [^\]]*\]\s*/,'')||label(tax,e.activityId)} is no longer in your calendar.`});continue;}
   const was=e.calendarAt||(planned&&{start:planned.startMin,minutes:planned.endMin-planned.startMin});
   if(planned&&was&&(now.start!==was.start||now.minutes!==was.minutes)){const id='calmoved:'+e.calendarKey+':'+now.start+':'+now.minutes;if(dismissed.has(id))continue;
    out.push({kind:'calendar-moved',noteId:id,entryId:e.id,to:{startTime:now.startTime,minutes:now.minutes},text:`${now.ev.title} moved to ${xe(now.start)}–${xe(now.start+now.minutes)} (it is at ${xe(planned.startMin)}–${xe(planned.endMin)} in your day).`});}}
  return out;}
 function acceptCalendarEvent(date,key,activityId=null,{mode='add',at=null,drop=null}={}){const tax=taxonomy(),p0=calendarProposals(date,tax).find(x=>x.key===key);if(!p0)return {ok:false,reason:'This event is no longer open.'};
  const chosen=activityId||p0.activityId;if(!choosable(tax,chosen))return {ok:false,reason:'Choose the activity for this event first (one at the last level).'};
  const p={...p0,activityId:chosen,label:label(tax,chosen)};
  if(chosen!==p0.activityId||p0.guessedBy!=='learned'){const rule=mem.rules[p.rule.id];if(rule)saveRule({...rule,titleMap:{...(rule.titleMap||{}),[titleKey(p.title)]:chosen}},{quiet:true});}
  const entry={id:uuidFrom('cal|'+key),activityId:p.activityId,startTime:p.startTime,durationMin:p.minutes,requestedDurationMin:p.minutes,locked:p.locked,pending:true,cost:null,loggedAt:new Date().toISOString(),...calendarFields(p)};
  const r=placeEntry(date,entry,p.start,p.overlapping,{mode,at,drop});if(!r.ok)return r;
  journal('action',`Added "${p.title}" ${whenOf(date,r.start)} from calendar "${p.rule.name||''}" as ${p.label}${p.locked?' (locked)':''}${r.how}`);return drop?r:{ok:true,entry:r.entry};}
 /* Calendar events whose activity Spirit knows (what you chose before for that title, an activity named
    in it, or the calendar's default) are added by themselves, six months ahead (v0.9.87), unless the
    calendar is set to ask. Only into free time: one that would move something stays a proposal. Each
    event and time is added once; deleting the entry does not bring it back unless the event moves. */
 const calMark=p=>'cal:'+p.key+'@'+p.start+'/'+p.minutes;
 function autoAddCalendar(){if(!mem||!ready())return 0;if(!calendarRules().some(r=>r.auto!==false))return 0;const t=today(),tax=taxonomy(),nm=nowMin(),ds=dayStart();let n=0;
  for(let i=0;i<AHEAD;i++){const date=addDays(t,i);if(!calendarEventsOn(date).some(x=>x.rule.auto!==false))continue;
   for(const p of calendarProposals(date,tax)){if(p.rule.auto===false||!choosable(tax,p.activityId)||!['learned','name','default'].includes(p.guessedBy))continue;
    if(autoMark(date,calMark(p))||(date===t&&p.start<=nm))continue;
    /* An entry for the same event is already that day (one you added or changed, now elsewhere in the calendar): its notice asks, so this one stays a proposal. */
    const uid=k=>String(k||'').split('|')[0];if(log(date).some(e=>calLinks(e).some(l=>p.links.some(m=>m.calendarId===l.calendarId&&uid(m.calendarKey)===uid(l.calendarKey)))))continue;
    const entry={id:uuidFrom('cal|'+p.key),activityId:p.activityId,startTime:p.startTime,durationMin:p.minutes,requestedDurationMin:p.minutes,locked:p.locked,pending:true,
     cost:null,loggedAt:new Date().toISOString(),...calendarFields(p),spiritAdded:true,spiritAuto:true};
    entry.spiritMade=madeOf(entry);
    const fit=PersonalOSKernel.fitEntry(log(date),ds,entry,p.start);let entries=fit.ok&&!PersonalOSKernel.lockedChanges(log(date),fit.entries,ds).length?fit.entries:null,moved=[];
    if(!entries){const w=withRoom(date,entry,p.start);if(w){entries=w.entries;moved=w.moved;}}
    if(!entries)continue;
    repo().commit({['log:'+date]:entries});(mem.decisions.auto[date]??={})[calMark(p)]=Date.now();n++;madeRoom(date,moved,`${p.title} (calendar "${p.rule.name||'calendar'}")`,p.start,p.minutes);}}
  if(n){journal('action',`Added ${n} calendar ${n===1?'event':'events'} without asking, over the next 6 months`);dataVersion++;remember();UI.signal();}return n;}
 /* Calendar entries Spirit added by itself and you have not touched follow the calendar, locked ones
    too: moved or cancelled after a good read, they are taken out, and a moved one is added again at
    its new time. Ones you added or changed get a notice on their day instead, as before, and the
    event's new time stays a proposal beside it. */
 function followCalendars(){if(!mem)return 0;const t=today(),nm=nowMin();let n=0;
  for(let i=0;i<AHEAD;i++){const date=addDays(t,i),rows=log(date);if(!rows.some(e=>e.calendarKey&&e.spiritAuto))continue;const evs=calendarEventsOn(date),pl=planOf(rows),drop=new Set();
   for(const e of rows){if(!e.calendarKey||!e.spiritAuto||e.pending===false||!asWritten(e))continue;
    if(date===t&&(pl.find(r=>r.entry.id===e.id)?.startMin??0)<=nm)continue;
    /* Linked to two calendars (the same event in both), it stays while either still has it at its time. */
    const live=calLinks(e).filter(l=>{const rule=mem.rules[l.calendarId];return rule&&!rule.deleted;});if(!live.length){drop.add(e.id);continue;}
    if(live.some(l=>!mem.calendars[l.calendarId]?.ok))continue;
    const now=eventFor(e,evs);if(now&&now.start===e.calendarAt?.start&&now.minutes===e.calendarAt?.minutes)continue;drop.add(e.id);}
   if(drop.size){repo().commit({['log:'+date]:rows.filter(e=>!drop.has(e.id))});n+=drop.size;}}
  if(n){journal('action',`${n} calendar ${n===1?'event':'events'} Spirit had added moved or ${n===1?'was':'were'} cancelled: taken out, and added again where they are now`);dataVersion++;UI.signal();}return n;}
 /* Entries for calendar events keep the meeting's details as last read, and a link to each copy of the
    event in another calendar (v0.9.153). Only what changed is written, never removed when the event is
    gone; at most 80 entries a turn, nearest days first, so a first fill reaches six months over a few turns. */
 function keepCalendarInfo(){if(!mem||!ready()||!calInfo.size)return 0;const t=today();let n=0;
  for(let i=-1;i<AHEAD&&n<80;i++){const date=addDays(t,i),rows=log(date);if(!rows.some(e=>e.calendarKey))continue;const evs=calendarEventsOn(date);let next=null;
   rows.forEach((e,j)=>{if(!e.calendarKey||n>=80)return;const x=eventFor(e,evs);if(!x)return;const info=meetingOf(x),had=calLinks(e),add=x.links.filter(l=>!had.some(h=>h.calendarKey===l.calendarKey)),patch={};
    if(info&&canon(info)!==canon(e.calendarInfo||null))patch.calendarInfo=info;if(add.length)patch.calendarAlso=[...had.slice(1),...add];
    if(Object.keys(patch).length){(next??=rows.slice())[j]={...e,...patch};n++;}});
   if(next)repo().commit({['log:'+date]:next});}
  if(n){dataVersion++;UI.signal();}return n;}
 /* "Same event": the entry already in the day is this calendar event; link them so later changes are followed. */
 function linkCalendarEvent(date,key,entryId){const tax=taxonomy(),p=calendarProposals(date,tax).find(x=>x.key===key),rows=log(date),i=rows.findIndex(e=>e.id===entryId);
  if(!p||i<0)return {ok:false,reason:'This event or entry is no longer there.'};const next=rows.slice();
  /* An entry already linked to a calendar keeps that link and gains this event's (v0.9.153): before, the
     link moved, so the event it had been added for came back as a proposal. */
  const had=calLinks(next[i]),f=calendarFields(p);
  if(had.length){const add=p.links.filter(l=>!had.some(h=>h.calendarKey===l.calendarKey));next[i]={...next[i],calendarAlso:[...had.slice(1),...add],...(!next[i].calendarInfo&&f.calendarInfo?{calendarInfo:f.calendarInfo}:{})};}
  else next[i]={...next[i],...f,note:next[i].note||f.note};
  repo().commit({['log:'+date]:next});journal('action',`Linked "${p.title}" ${whenOf(date,p.start)} from calendar "${p.rule.name||''}" to the ${label(tax,next[i].activityId)} entry already in your day`);return {ok:true};}
 function rejectCalendarEvent(date,key,title){const x=calendarEventsOn(date).find(x=>x.links.some(l=>l.calendarKey===key));for(const k of x?x.links.map(l=>l.calendarKey):[key])(mem.decisions.rejected[date]??={})['cal:'+k]={reason:null,at:new Date().toISOString()};dataVersion++;remember();journal('action',`Calendar event not added for ${date}: "${title}"`);}
 function applyCalendarChange(date,notice,action){const rows=log(date),i=rows.findIndex(e=>e.id===notice.entryId);
  if(action==='keep'||i<0){(mem.decisions.dismissed[date]??={})[notice.noteId]=true;dataVersion++;remember();journal('action',`Kept your entry as it is: ${notice.text}`);return;}
  const next=rows.slice();
  if(action==='remove'){next.splice(i,1);repo().commit({['log:'+date]:next});journal('action',`Removed a cancelled calendar event from ${date}: ${notice.text}`);return;}
  if(action==='update'){next[i]={...next[i],startTime:notice.to.startTime,durationMin:notice.to.minutes,requestedDurationMin:notice.to.minutes,calendarAt:{start:PersonalOSKernel.minuteOfLogicalDay(notice.to.startTime,dayStartMin()),minutes:notice.to.minutes}};const moved=next.splice(i,1)[0];
   const plan=planOf(next),at=plan.findIndex(r=>r.startMin>=PersonalOSKernel.minuteOfLogicalDay(notice.to.startTime,dayStartMin()));if(at<0)next.push(moved);else next.splice(at,0,moved);
   repo().commit({['log:'+date]:next});journal('action',`Moved a calendar event on ${date} to match the calendar: ${notice.text}`);}}
 /* Calendars from "Other calendars" that Spirit does not read yet, so the Rules tab can offer them. */
 function unreadCalendars(){const cals=repo().read('reference-calendars');const have=new Set(rulesList().filter(r=>r.kind==='calendar').map(r=>r.referenceId));
  return (Array.isArray(cals)?cals:[]).filter(c=>c?.id&&!have.has(c.id));}

 /* Habits Spirit has seen become suggested rules; the owner decides. */
 function suggestions(){return memo('s|'+today()+'|'+canon(mem.rules)+canon(mem.decisions.suggestions)+canon(mem.peerDecisions),()=>{const st=settings(),date=today(),seen=new Map();
  for(let i=0;i<7;i++){const d=addDays(date,i);for(const p of analyze(d))if(p.scopeTag.startsWith('dow')&&p.p>=st.threshold&&p.n>=st.minOccurrences&&!p.recurring){
   const g=[...seen.values()].find(g=>g.activityId===p.activityId&&Math.abs(g.start-p.start)<=15&&Math.abs(g.minutes-p.dur)<=10);
   if(g){if(!g.days.includes(weekday(d))){g.days.push(weekday(d));g.ps.push(p.p);}}else seen.set(p.key,{activityId:p.activityId,label:p.label,start:round5(p.start),minutes:Math.max(5,round5(p.dur)),days:[weekday(d)],ps:[p.p],why:p.why});}}
  const rules=rulesList(),verdicts=[mem.decisions.suggestions,...Object.values(mem.peerDecisions||{}).map(d=>d?.suggestions||{})];
  return [...seen.values()].map(g=>({...g,days:g.days.sort(),p:Math.min(...g.ps),key:'s:'+g.activityId+':'+toTime(g.start)}))
   .filter(g=>!rules.some(r=>r.activityId===g.activityId&&r.start&&Math.abs(PersonalOSKernel.minuteOfLogicalDay(r.start,dayStartMin())-g.start)<=60&&(r.days||[]).some(d=>g.days.includes(d)))&&!verdicts.some(v=>v?.[g.key]))
   .map(g=>({...g,text:`${g.label} at ${toTime(g.start)}, ${dayList(g.days)}, for ${fmtDur(g.minutes)}`})).sort((a,b)=>b.p-a.p).slice(0,8);});}
 function decideSuggestion(g,verdict){mem.decisions.suggestions[g.key]={verdict,at:new Date().toISOString()};dataVersion++;remember();if(verdict==='rejected')journal('action',`Suggestion turned down: "${g.text}"`);}
 function acceptSuggestion(g,edits={}){const rule=saveRule({text:g.text,kind:'schedule',activityId:g.activityId,days:g.days,start:toTime(g.start),minutes:g.minutes,origin:'spirit',evidence:g.why,...edits},{quiet:true});decideSuggestion(g,'accepted');journal('action',`Suggestion made a rule: "${rule.text}"`);return rule;}

 /* "Keep in mind" rules: only a model can weigh them. On a device with a model server, Spirit checks
    today and tomorrow against them when the day or the rules change, and syncs its notes. */
 const judgmentRules=()=>rulesList().filter(r=>r.kind==='judgment'&&r.active!==false);
 function judgeKey(date){return canon({v:5,rules:judgmentRules().map(r=>r.text),day:log(date).map(e=>[e.activityId,e.startTime||'',e.durationMin,!!e.pending]),y:date===today()?summarize(addDays(date,-1),addDays(date,-1)).totalLogged:''});}
 /* A note must say the day breaks the guidance or is at risk of it; one that says the day meets it
    (small models write those: "meets the minimum but…") is dropped. */
 function judgedAgainst(n){const v=String(n.verdict||'').toLowerCase().trim();if(v&&!/^(breaks|at risk|risk)$/.test(v))return false;
  const t=String(n.text).toLowerCase();return !(/\b(meets|satisfies|complies with|fulfil+s|is within|respects|is consistent with)\b/.test(t)&&!/\b(does not|doesn't|not|fails to)\s+(meet|satisf|compl|fulfil|respect)/.test(t));}
 /* What a keep-in-mind note suggests adding: a known activity and a free time, repaired rather than
    dropped. The activity is matched from the model's name (leaf first, then each part of its path),
    else from an activity named in the note or its guidance; a missing, past or busy time moves to the
    nearest free slot that fits (minutes default to 30). Nothing fits: no suggestion. */
 /* Times for the model on a 12-hour clock, as the owner writes them ("8:30 PM"), and back. */
 const clock12=m=>{m=((Math.round(m)%1440)+1440)%1440;const h=Math.floor(m/60),mm=String(m%60).padStart(2,'0');return `${h%12||12}:${mm} ${h<12?'AM':'PM'}`;};
 function time24(t){t=String(t||'').trim();let m=t.match(/^(\d{1,2}):(\d{2})$/);if(m)return +m[1]<24&&+m[2]<60?m[1].padStart(2,'0')+':'+m[2]:null;
  m=t.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m?\.?$/i);if(!m||+m[1]<1||+m[1]>12)return null;const h=(+m[1]%12)+(/p/i.test(m[3])?12:0);return String(h).padStart(2,'0')+':'+(m[2]||'00');}
 /* An entry at the very start of the logical day that is the end of the night before (sleep past
    the day's start spills into the next day): it belongs to last night, not tonight. */
 function carriedOver(date,row,rows=null){const ds=dayStartMin();if(row.startMin!==ds)return false;const id=row.entry.activityId;
  rows??=planOf(log(date));return planOf(log(addDays(date,-1))).some(p=>p.entry.activityId===id)||rows.some(o=>o!==row&&o.entry.activityId===id&&o.startMin>row.startMin);}
 /* Every activity a sentence names (its label, whole words). */
 function namedActivities(tax,text){const t=' '+String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ',out=new Set();
  for(const row of tax.values()){if(row.archived)continue;const l=row.label.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(l.length>2&&t.includes(' '+l+' '))out.add(row.id);}return out;}
 /* A suggestion fixes the note only when it is about what the note is about: when the note names
    activities, the suggested one must be one of them or under one of them. */
 function fitsNote(tax,add,text){if(!add)return null;const named=namedActivities(tax,text);if(!named.size)return add;
  if(!add.activityId)return add.hint&&[...named].some(id=>tax.get(id)?.label===add.hint||tax.get(id)?.path.includes(add.hint))?add:null;
  for(let id=add.activityId;id;id=tax.get(id)?.parentId)if(named.has(id))return add;return null;}
 function namedActivity(tax,...texts){const t=' '+texts.join(' ').toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ';let best=null;
  for(const row of tax.values()){if(row.archived)continue;const l=row.label.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(l.length>2&&t.includes(' '+l+' ')&&(!best||l.length>best.l))best={id:row.id,l:l.length};}return best?.id||null;}
 function suggestedAdd(tax,a,date=null,texts=[]){if(!a||typeof a!=='object')a={};const parts=String(a.activity||'').split(/\s*›\s*/).filter(Boolean).reverse();
  const named=namedActivity(tax,...texts),id=parts.map(x=>resolveActivity(tax,x)).find(Boolean)||resolveActivity(tax,String(a.activity||''))||(choosable(tax,named)&&[...tax.values()].filter(r=>choosable(tax,r.id)&&r.label===tax.get(named).label).length===1?named:null);
  /* Not clear which activity: the suggestion stays, and you choose (it opens on the layer it named). */
  const hint=id?'':layerHint(tax,...parts,named);if(!id&&!hint&&!a.activity)return null;
  let m=Math.round(+a.minutes||0);if(!(m>=5&&m<=600))m=30;const ds=dayStartMin(),t=time24(a.start),want=t?PersonalOSSchedule.minute(t,ds):null;
  if(!id){if(want==null&&!date)return null;const gaps=date?freeGaps(date,toTime(ds),toTime(ds)).filter(([s,e])=>e-s>=m):[];if(date&&!gaps.length)return null;
   const from=want??gaps[0][0];return {activityId:null,hint,start:date&&!gaps.some(([s,e])=>s<=from&&from+m<=e)?gaps.map(([s,e])=>Math.min(Math.max(from,s),e-m)).sort((x,y)=>Math.abs(x-from)-Math.abs(y-from))[0]:from,minutes:m};}
  if(!date)return want==null?null:{activityId:id,start:want,minutes:m};
  /* The activity is already in the day (Sleep scheduled at the wrong time): the fix is to move that entry, keeping its length. */
  const rows=planOf(log(date)),same=rows.find(r=>r.entry.activityId===id&&!r.entry.locked&&!carriedOver(date,r,rows));
  if(same&&want!=null){const ds2=dayStartMin(),mm=Math.max(5,Math.min(same.endMin-same.startMin,ds2+1440-want));return {activityId:id,start:want,minutes:mm,existing:same.entry.id,existingAt:same.startMin};}
  const gaps=freeGaps(date,toTime(ds),toTime(ds)).filter(([s,e])=>e-s>=m);if(!gaps.length)return null;
  const from=want??gaps[0][0],fits=gaps.find(([s,e])=>s<=from&&from+m<=e);if(fits)return {activityId:id,start:from,minutes:m};
  const near=gaps.map(([s,e])=>{const st=Math.min(Math.max(from,s),e-m);return {st,d:Math.abs(st-from)};}).sort((x,y)=>x.d-y.d)[0];return {activityId:id,start:near.st,minutes:m};}
 /* Adds what a note suggested (into free time only), then the note is done. */
 /* An end at or before the start is the next morning; past the end of the logical day is refused. */
 function spanOf(start,end,fallbackStart,fallbackMinutes){const ds=dayStartMin(),s0=start?PersonalOSSchedule.minute(start,ds):fallbackStart;let e0=end?PersonalOSSchedule.minute(end,ds):s0+fallbackMinutes;
  if(end&&e0<=s0)e0+=1440;if(e0<=s0)return {reason:'The end must come after the start.'};if(e0>ds+1440)return {reason:`It would run past the end of this day (${xe(ds)}).`};return {s0,dur:e0-s0};}
 /* Adds what a note suggested, or moves the entry of that activity already in the day; a time that is taken offers Replace it, Move it after or Add then. */
 function addSuggested(date,noteId,{start,end,note,mode,activityId=null,drop=null}={}){const n=[mem.decisions,...Object.values(mem.peerDecisions||{})].map(d=>d?.judged?.[date]).filter(Boolean).flatMap(j=>j.notes||[]).find(x=>x.id===noteId);if(!n?.add)return {ok:false,reason:'That suggestion is gone.'};
  const sp=spanOf(start,end,n.add.start,n.add.minutes);if(sp.reason)return {ok:false,reason:sp.reason};const {s0,dur}=sp,rows=log(date),old=n.add.existing&&rows.find(e=>e.id===n.add.existing);
  const act=activityId||n.add.activityId;if(!old&&!choosable(taxonomy(),act))return {ok:false,reason:'Choose the activity first (one at the last level).'};
  const entry=old?{...old,startTime:toTime(s0),durationMin:dur,requestedDurationMin:dur,...(note?{note:String(note)}:{}),spiritMoved:'judge|'+noteId}
   :{id:uuidFrom('spirit|'+date+'|judge|'+noteId+'|'+s0),activityId:act,durationMin:dur,requestedDurationMin:dur,startTime:toTime(s0),locked:false,pending:true,note:note?String(note):null,cost:null,loggedAt:new Date().toISOString(),spiritKey:'judge|'+noteId};
  /* Dragged into the day (v0.9.110), an entry being moved is taken out by the drop itself. */
  if(old&&!drop)repo().commit({['log:'+date]:rows.filter(e=>e.id!==old.id)});
  const r=placeEntry(date,entry,s0,[],{mode:mode||'add',...(old?{keepMark:true}:{}),...(drop?{drop:{...drop,without:old?old.id:null}}:{})});if(!r.ok){if(old&&!drop)repo().commit({['log:'+date]:rows});return r;}
  const at=drop?r.start:s0;
  const l=mem.ledger[date]??={at:new Date().toISOString(),planned:[]};if(!old)l.planned.push({device:Memory.device(),id:entry.id,key:'judge|'+noteId,activityId:act,start:at,why:'Suggested by a keep-in-mind note: '+n.text});
  (mem.decisions.dismissed[date]??={})[noteId]=true;dataVersion++;remember();journal('action',`${old?'Moved':'Added'} ${label(taxonomy(),old?old.activityId:act)} ${old?'to':'at'} ${toTime(at)} on ${date}, as suggested: "${n.text}"${drop?r.how:''}`);return drop?r:{ok:true};}
 async function judgeDay(date){const rules=judgmentRules();if(!rules.length||Runtime.status.kind!=='server')return null;
  const key=judgeKey(date),have=mem.decisions.judged[date];if(have&&have.key===key)return have;
  const tax=taxonomy(),rows=planOf(log(date)),y=summarize(addDays(date,-1),addDays(date,-1)),ds=dayStartMin();
  const day=rows.map(r=>`${clock12(r.startMin)}–${clock12(r.endMin)} ${fullPath(tax,r.entry.activityId)} (${r.entry.pending?'planned':'done'})${carriedOver(date,r,rows)?' (continues from last night)':''}`).join('\n')||'(nothing yet)';
  const nowTime=date===today()?clock12(nowMin()):date<today()?'after the day':'before the day starts';
  const sys=`You check one day of the person's schedule against their own guidance. Reply with a single JSON object and nothing else: {"notes":[{"verdict":"breaks|at risk","text":"...","rule":"...","add":{"activity":"...","start":"h:mm AM/PM","minutes":30}}]}.
Times are on a 12-hour clock. Read times in the guidance the same way; when the guidance leaves out AM or PM, decide from the context (for example "sleep at 8:30, or 9 pm at the latest" means 8:30 PM). The person's day runs from ${clock12(ds)} to ${clock12(ds)} the next day. An entry marked "(continues from last night)" is the end of the previous night (for example sleep that ran past ${clock12(ds)}); it is not tonight's, so never judge it as this evening's entry.
Add a note only when the day clearly goes against a piece of guidance ("breaks"), or something already in the day clearly puts it at risk ("at risk"). A day that meets the guidance gets no note, even if it only just meets it; do not add notes about what might happen or what could be better. Each note is one short, concrete sentence in plain words; "rule" repeats the guidance it concerns. Give a note an "add" when one entry fixes it: the activity the note is about, as written in the list, at a time that meets the guidance, in free time that has not passed (now is ${nowTime}), and its minutes. When the fix is to move something already in the day, name that activity and the time to move it to. Never suggest an entry that the guidance itself forbids at that time, and never an activity the note is not about. Leave "add" out when no single entry fixes it. At most 3 notes. If nothing stands out, reply {"notes":[]}.`;
  const acts=activityList(tax).map(r=>r.path.join(' › ')).slice(0,150);
  const user=`Guidance:\n${rules.map(r=>'- '+r.text).join('\n')}\n\nActivities: ${acts.join('; ')}\n\nDay: ${WEEKDAYS[weekday(date)]} ${date}\n${day}\n\nDay before: ${y.totalLogged} logged; `+y.byCategory.slice(0,5).map(c=>c.activity+' '+c.time).join(', ');
  let notes=[];const t0=Date.now();try{const r=await Runtime.chatServer([{role:'system',content:sys},{role:'user',content:user}],{tools:false,json:true,background:true,ms:120000,maxTokens:400,label:`Weighing ${date} against your keep-in-mind rules`});
   const m=String(r.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').match(/\{[\s\S]*\}/);const j=m?JSON.parse(m[0]):{};
   notes=(Array.isArray(j.notes)?j.notes:[]).filter(n=>n&&typeof n.text==='string'&&n.text.trim()&&judgedAgainst(n)).slice(0,3).map(n=>({id:uuidFrom('judge|'+date+'|'+n.text).slice(0,8),text:n.text.trim().slice(0,240),rule:typeof n.rule==='string'?n.rule.slice(0,240):'',add:fitsNote(tax,suggestedAdd(tax,n.add,date,[n.text,n.rule||'']),n.text)}));}
  catch(e){if(e?.name==='AbortError')return null;console.info('Spirit could not weigh the day',e.message);journal('model',`Tried to weigh ${date} against your keep-in-mind rules with ${modelName()}; it failed (${String(e.message).slice(0,80)})`);return null;}
  mem.decisions.judged[date]={key,at:new Date().toISOString(),notes};dataVersion++;remember();journal('model',`Weighed ${date} against your keep-in-mind rules with ${modelName()} in ${seconds(Date.now()-t0)}: ${notes.length?notes.length+' '+(notes.length===1?'note':'notes'):'nothing stood out'}`);return mem.decisions.judged[date];}
 function dismissNotice(date,key,text){if(!key)return;(mem.decisions.dismissed[date]??={})[key]=true;dataVersion++;remember();journal('action',`Dismissed: ${text||key}`);}
 function dismissNote(date,id){(mem.decisions.dismissed[date]??={})[id]=true;dataVersion++;remember();const n=(mem.decisions.judged[date]?.notes||[]).find(x=>x.id===id);journal('action',`Note dismissed for ${date}: "${n?.text||''}"`);}

 /* The model turns the owner's sentence into the structured form; the owner confirms it. */
 async function translateRule(text,{signal=null,onStage=null}={}){
  const tax=taxonomy(),acts=activityList(tax);
  const local=PersonalOSKernel.readRuleSentence(text,acts),done=(x,how)=>({kind:x.kind,activityId:choosable(tax,x.activityId)?x.activityId:'',under:choosable(tax,x.activityId)?'':layerHint(tax,x.under,x.activityId,...String(text).split(/[^\p{L}\p{N}]+/u)),days:x.days||[],start:x.start||'',minutes:x.minutes||null,from:x.from||null,until:x.until||null,leftOut:x.leftOut||null,notes:x.notes||[],how});
  if(local.complete||local.kind==='judgment'){journal('action',`Read your sentence into a rule's fields (no model needed); the rule is kept once you press Save rule`);return done(local,'read');}
  const status=Runtime.status.kind==='none'||Runtime.status.kind==='browser-idle'?await Runtime.resolve():Runtime.status;
  if(status.kind==='none')return done(local,'partial-no-model');
  /* A short prompt: only the activities whose names share a word with the sentence (or all, if few). */
  const words=new Set(String(text).toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2));
  const near=acts.filter(a=>a.path.join(' ').toLowerCase().split(/[^a-z0-9]+/).some(w=>words.has(w)||words.has(w+'s')||words.has(w.replace(/s$/,''))));
  const list=(near.length?near:acts).slice(0,25).map(a=>`${a.id} = ${a.path.join(' › ')}`).join('\n');
  const sys=`Convert one sentence about the person's routine into JSON. Reply with one JSON object only.
Fields: "activityId" (id from the list below, or null), "days" (0 = Sunday ... 6 = Saturday), "start" ("HH:MM", 24-hour), "minutes" (whole number), "leftOut" (any condition the fields cannot hold, or null).
Activities (id = path):
${list}`;
  onStage?.('model');const t0=Date.now();let raw=null;
  try{raw=status.kind==='server'?(await Runtime.chatServer([{role:'system',content:sys},{role:'user',content:text}],{tools:false,json:true,ms:60000,maxTokens:250,signal,label:'Filling in a rule from your sentence'})).content:await Runtime.chatBrowser([{role:'system',content:sys},{role:'user',content:text}],null,{signal,label:'Filling in a rule from your sentence'});}
  catch(e){journal('model',`Tried to fill in a rule with ${modelName()}: ${e?.name==='AbortError'?'stopped':e?.name==='TimeoutError'?'no answer within 60 s':'failed'} after ${seconds(Date.now()-t0)}; kept what was read directly`);
   return {...done(local,e?.name==='AbortError'?'partial-stopped':'partial-timeout'),error:e?.message||String(e)};}
  journal('model',`Read your sentence into a rule's fields with ${modelName()} in ${seconds(Date.now()-t0)}; the rule is kept once you press Save rule`);
  let j={};try{j=JSON.parse(String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').match(/\{[\s\S]*\}/)?.[0]||'{}');}catch{}
  const days=Array.isArray(j.days)?[...new Set(j.days.map(Number).filter(d=>Number.isInteger(d)&&d>=0&&d<=6))].sort():[];
  const start=typeof j.start==='string'&&/^\d{1,2}:\d{2}$/.test(j.start)?toTime(toMin(j.start)):'';
  const modelAct=resolveActivity(tax,j.activityId)||'';
  /* What the sentence states plainly wins; the model fills the gaps. */
  return done({kind:'schedule',activityId:local.activityId||modelAct,under:j.activityId,days:local.days.length?local.days:days,start:local.start||start,minutes:local.minutes||(Number.isInteger(j.minutes)?j.minutes:Math.round(Number(j.minutes))||null),
   leftOut:local.leftOut||(typeof j.leftOut==='string'&&j.leftOut.trim()?j.leftOut.trim():null),notes:local.notes},'model');}

 /* ── companions' questions: Spirit drafts, the owner answers ─────────────────
    Read-only check of each companion's plan (signed in, main tab, every regular check and when the
    Questions tab opens). Drafts come only from evidence: the owner's own entries, notes, goals and
    reflections, other companions' work, and this companion's earlier validated answers, each cited.
    Nothing reaches a companion until the owner presses Share; the answer is then written into that
    question only, with the plan's version check, and recorded as validated by the owner. */
 const companionQ={items:[],reviews:[],idle:[],needs:[],results:[],drafts:[],notes:[],list:[],states:new Map(),docs:new Map(),names:new Map(),at:0,error:null,loading:null};
 const OPEN_Q=['open','proposed'];
 const planDoc=d=>CompanionLife.normalize({activities:[],goals:[],questions:[],roots:[],categories:[],...(d||{})});
 function companionClient(){const t=stage2Sync?.transport;if(!t?.config||!t.session)return null;return new CompanionClient(t);}
 async function refreshQuestions({force=false}={}){if(companionQ.loading)return companionQ.loading;if(!force&&Date.now()-companionQ.at<5*60000)return companionQ;
  const client=companionClient();if(!client){companionQ.error='Sign in through Settings › Cloud sync to see your companions\' questions.';companionQ.items=[];return companionQ;}
  companionQ.loading=(async()=>{try{const statuses=new Map(),drafts=[],list=(await client.list()).filter(c=>c?.config?.status!=='archived'),items=[],docs=new Map();
    for(const c of list){companionQ.names.set(c.id,c.config?.name||'Companion');let saved;try{saved=await client.call({action:'plan_get',companionId:c.id});}catch(e){if(/schema cache|PGRST202/.test(e.message))continue;throw e;}
     let status=null;try{status=await client.call({action:'work_status',companionId:c.id});}catch{}statuses.set(c.id,status);(companionQ.gens??=new Map()).set(c.id,workerGeneration(status));
     (companionQ.answerQueue??=new Map()).set(c.id,(status?.runs||[]).filter(r=>r.drive==='answer'&&['queued','generating','checkpointed'].includes(r.state)).sort((x,y)=>(x.state==='queued')-(y.state==='queued')||String(x.created_at).localeCompare(String(y.created_at))));
     for(const r of status?.runs||[])if(r.drive==='answer'&&r.questionId){const k=c.id+':'+r.questionId,o=(companionQ.answerRuns??=new Map()).get(k);if(!o||String(r.created_at)>=String(o.created_at))companionQ.answerRuns.set(k,r);}
     (companionQ.dayStarts??=new Map()).set(c.id,status?.settings?.day_start||'00:00');
     try{saved=await applyRunOutputs(client,c,saved,status)||saved;}catch(e){console.info('Spirit could not add a companion\'s questions or document',e.message);}
     const doc=planDoc(saved.document);docs.set(c.id,{doc,revision:saved.revision});drafts.push(...draftsFrom(doc,c,status?.runs||[]));if(status?.worker){const fresh=status.worker.ready&&Date.now()-Date.parse(status.worker.last_seen||0)<10*60000;companionQ.workerWarning=fresh&&status.worker.error?String(status.worker.error):'';(companionQ.oldWorker??=new Set())[fresh&&workerGeneration(status)<51?'add':'delete'](c.id);}
     for(const q of doc.questions||[])if(OPEN_Q.includes(q.status)&&!(mem.later?.[c.id+':'+q.id]>Date.now()))items.push({companionId:c.id,companion:c.config?.name||'Companion',q,
      linked:[...(doc.activities||[]).filter(a=>(q.activityIds||[]).includes(a.id)).map(a=>a.title),...(doc.goals||[]).filter(g=>(q.goalIds||[]).includes(g.id)).map(g=>g.title)].filter(Boolean)});}
    items.sort((a,b)=>(!!b.q.blocking-!!a.q.blocking)||(a.companion.localeCompare(b.companion)));
    /* What else is waiting on the owner: plans the companion drafted (tomorrow, next week) and
       versions its AI proposed, none of them applied yet. */
    const reviews=[],idle=[],needs=[],results=[],states=new Map(),t=today();
    for(const c of list){const plan=docs.get(c.id);if(!plan)continue;const doc=plan.doc,name=c.config?.name||'Companion',applied=id=>[...(doc.activities||[]),...(doc.reflections||[])].some(r=>r.sourcePlanningRunId===id);
     const status=statuses.get(c.id),seen=new Set((doc.seen||[]).map(x=>x.id));
     const i=status?idleOf(c,doc,status):null;if(i&&!(mem.later?.['idle:'+c.id]>Date.now()))idle.push(i);
     states.set(c.id,companionState(c,doc,status,i,items.filter(x=>x.companionId===c.id)));
     /* Runs that ended waiting on you, and results of the last 3 days you have not seen. */
     const describe=id=>{const a=(doc.activities||[]).find(x=>x.id===id);if(!a)return 'an entry';const n=String(a.note||'').split('\n').map(x=>x.trim()).find(Boolean)||'';return `"${a.title}"`+(n?` (${n.length>80?n.slice(0,79)+'…':n})`:'')+` on ${a.date}`;};
     for(const r of (status?.runs||[]).filter(r=>r.activityId&&r.checkpoint?.summary&&!seen.has(r.id)&&!(mem.later?.['seen:'+r.id]>Date.now()))){if(r.state==='waiting_for_owner'&&r.checkpoint.questions?.length)continue;/* its questions are listed as questions */
      const at=Date.parse(r.updated_at||r.created_at)||0;
      if(r.state==='waiting_for_owner')needs.push({companionId:c.id,companion:name,runId:r.id,activityId:r.activityId,what:describe(r.activityId),summary:r.checkpoint.summary,handover:r.checkpoint.handover||'',at});
      else if(['completed','partial'].includes(r.state)&&at>Date.now()-3*864e5&&!r.checkpoint?.taskDraft?.note)results.push({companionId:c.id,companion:name,runId:r.id,activityId:r.activityId,what:describe(r.activityId),summary:r.checkpoint.summary,handover:r.checkpoint.handover||'',document:r.checkpoint.document?.markdown?r.checkpoint.document:null,at});}
     const done=r=>['completed','partial'].includes(r.state)&&!applied(r.id)&&!seen.has(r.id)&&!(mem.later?.['run:'+r.id]>Date.now());
     const day=(status?.runs||[]).filter(r=>r.draftDay&&r.checkpoint?.draft&&r.draftDay>=t&&done(r)).sort((a,b)=>b.draftDay.localeCompare(a.draftDay))[0];
     if(day)reviews.push({companionId:c.id,companion:name,kind:'tomorrow',runId:day.id,title:`${name} drafted its plan for ${day.draftDay===addDays(t,1)?'tomorrow':day.draftDay}`,detail:day.checkpoint.summary||`${(day.checkpoint.draft.activities||[]).length} entries proposed`});
     /* 038: its drafted Brief, and what it proposes (objective reached, new objectives or duties, changes). */
     const bf=doc.brief||{};if(bf.status!=='approved'&&bf.draft&&!(mem.later?.['run:brief:'+c.id]>Date.now()))reviews.push({companionId:c.id,companion:name,kind:'brief',runId:'brief:'+c.id,title:`${name} drafted its Brief`,detail:String(bf.draft.summary||bf.draft.role||'').slice(0,300)});
     for(const p of (bf.proposals||[]).filter(p=>p.status==='open'&&!(mem.later?.['run:'+p.id]>Date.now())).slice(0,6))reviews.push({companionId:c.id,companion:name,kind:'proposal',runId:p.id,proposalId:p.id,proposalKind:p.kind,title:`${name}: ${CompanionBrief.describe(p)} ${p.title.replace(/^Objective reached: /,'')}`,detail:String(p.body||'').slice(0,300)});
     const week=(status?.runs||[]).filter(r=>r.weekStart&&r.checkpoint?.weekly&&r.weekStart>=addDays(t,-7)&&done(r)).sort((a,b)=>b.weekStart.localeCompare(a.weekStart))[0];
     if(week)reviews.push({companionId:c.id,companion:name,kind:'week',runId:week.id,title:`${name} drafted its review and priorities for the week of ${week.weekStart}`,detail:week.checkpoint.summary||''});
     for(const a of (doc.activities||[]).filter(a=>['critique','revision'].includes(a.productStage)).slice(0,6)){let r=null;try{r=await client.call({action:'plan_product_proposals',companionId:c.id,activityId:a.id});}catch{continue;}
      const p=(r?.proposals||[]).find(p=>p.stage===a.productStage&&p.baseVersionId===a.baseVersionId&&!(a.dismissedProposalRunIds||[]).includes(p.runId)&&!(doc.productVersions||[]).some(v=>v.sourceRunId===p.runId)&&!(mem.later?.['run:'+p.runId]>Date.now()));
      if(p){const prod=(doc.products||[]).find(x=>x.id===a.productId);reviews.push({companionId:c.id,companion:name,kind:'version',runId:p.runId,activityId:a.id,title:`${name}'s AI wrote a ${p.stage} of "${prod?.title||'a work product'}"`,detail:String(p.proposal?.changes||'').slice(0,300)});}}}
    /* A companion with ready tasks is checked again in 3 minutes, so one that did not start is caught. */
    try{clearTimeout(companionQ.dueTimer);if([...(companionQ.readySince||new Map()).keys()].length)companionQ.dueTimer=setTimeout(function due(){if(PersonalOSWriting.hold(due))return;refreshQuestions({force:true}).catch(()=>{});},3*60000+15000);}catch{}
    results.sort((a,b)=>b.at-a.at);const fresh=companionQ.pendingNotes||[];companionQ.pendingNotes=[];for(const n of fresh)(mem.companionNotes??=[]).push({at:Date.now(),text:n});mem.companionNotes=(mem.companionNotes||[]).filter(n=>n.at>Date.now()-3*864e5&&!n.seen).slice(-20);if(fresh.length)remember();
    Object.assign(companionQ,{items,reviews,idle,needs,results:results.slice(0,12),drafts,notes:mem.companionNotes,list,states,docs,at:Date.now(),error:null});try{dispatchEvent(new Event('pos-companion-status'));}catch{}}
   catch(e){companionQ.error='Could not read your companions: '+e.message;}finally{companionQ.loading=null;dataVersion++;UI.signal();}return companionQ;})();
  return companionQ.loading;}
 const STOP=new Set('a an the and or but if of to in on at for from by with about into over after before is are was were be been being do does did have has had i me my mine you your it its this that these those what which who whom when where why how can could should would will shall may might must not no yes any all some there their they them we our us as so than then also just only very more most up out'.split(' '));
 const words=t=>String(t||'').toLowerCase().replace(/[’']/g,'').split(/[^a-z0-9]+/).filter(w=>w.length>2&&!STOP.has(w)).map(w=>w.replace(/(ing|ed|es|s)$/,'')||w);
 /* Everything Spirit may draw on, as labelled passages. */
 function corpus(companionId){const out=[],tax=taxonomy(),push=(where,label,text,origin)=>{text=String(text||'').trim();if(text.length>=12)out.push({where,label,text,origin});};
  /* Read collection by collection (the Anki collection holds no writing of the owner's and is skipped), not as one clone of the whole workspace. */
  for(const k of Object.keys(repo().active?.data||{})){if(k==='anki-v1')continue;const v=repo().read(k);
   if(/^log:\d{4}-\d{2}-\d{2}$/.test(k))for(const e of v||[]){if(e?.note)push('entry',`Your entry ${k.slice(4)}${e.startTime?' '+e.startTime:''} · ${fullPath(tax,e.activityId)}`,e.note,'personal');}
   else if(k==='goals-v1'&&v){for(const n of v.nodes||[])push('goal',`Your goal "${n.title||''}" (${n.level||'goal'})`,[n.title,n.description,n.note].filter(Boolean).join('. '),'personal');
    for(const r of v.reflections||[])push('reflection',`Your reflection ${r.date||r.period||''}`.trim(),r.text||r.body||r.content,'personal');}
   else if(k==='node-notes'&&v&&typeof v==='object')for(const [id,n] of Object.entries(v))push('note',`Your notes on ${fullPath(tax,id)||'an activity'}`,typeof n==='string'?n:n?.text||n?.body||JSON.stringify(n),'personal');}
  for(const [cid,{doc}] of companionQ.docs){const name=companionQ.names.get(cid)||'Companion';
   if(cid===companionId){for(const q of doc.questions||[])if(q.status==='validated'&&q.answer)push('answer',`Your earlier answer to ${name}: "${q.title}"`,q.title+' → '+q.answer,'same');continue;}
   for(const q of doc.questions||[])if(q.answer)push('answer',`Your answer to ${name}: "${q.title}"`,q.title+' → '+q.answer,'other');
   for(const g of doc.goals||[])push('goal',`${name}'s goal "${g.title||''}"`,[g.title,g.note,g.description].filter(Boolean).join('. '),'other');
   for(const a of doc.activities||[])push('work',`${name}'s entry "${a.title||''}"${a.date?' ('+a.date+')':''}`,[a.note,a.result].filter(Boolean).join('\n'),'other');
   for(const pv of doc.productVersions||[]){const p=(doc.products||[]).find(x=>x.id===pv.productId);push('document',`${name}'s document "${p?.title||'work product'}" (${pv.stage||'version'})`,pv.content||pv.text,'other');}}
  return out;}
 function evidence(item,max=6){const qw=[...new Set(words(item.q.title+' '+(item.q.body||'')+' '+(item.q.basis||'')))];if(!qw.length)return [];const docs=corpus(item.companionId),df=new Map();
  for(const d of docs){d.w=new Set(words(d.text));for(const w of qw)if(d.w.has(w))df.set(w,(df.get(w)||0)+1);}
  const n=docs.length||1,scored=[];
  for(const d of docs){const hit=qw.filter(w=>d.w.has(w));if(!hit.length)continue;const score=hit.reduce((s,w)=>s+Math.log(1+n/(df.get(w)||1)),0);
   if(hit.length<Math.min(2,qw.length))continue;scored.push({...d,score,hit});}
  return scored.sort((a,b)=>b.score-a.score).slice(0,max).map((d,i)=>{const t=d.text,low=t.toLowerCase(),at=Math.max(0,d.hit.map(w=>low.indexOf(w)).filter(x=>x>=0).sort((a,b)=>a-b)[0]-120||0);
   return {n:i+1,where:d.where,label:d.label,origin:d.origin,excerpt:(at>0?'…':'')+t.slice(at,at+420).trim()+(t.length>at+420?'…':'')};});}
 /* A draft from the sources only; with no sources there is no draft. */
 async function draftAnswer(item,{signal=null,background=false}={}){const key=item.companionId+':'+item.q.id,sources=evidence(item);
  const save=d=>{mem.qdrafts[key]={...d,at:Date.now(),sources};remember();return mem.qdrafts[key];};
  if(!sources.length){journal('action',`Looked for an answer to ${item.companion}'s question "${item.q.title}": nothing reliable in your records`);return save({text:'',none:true});}
  const status=Runtime.status.kind==='none'||Runtime.status.kind==='browser-idle'?await Runtime.resolve():Runtime.status;
  if(status.kind==='none')return save({text:'',noModel:true});
  const sys=`You draft an answer for the owner to a question from their companion "${item.companion}". Use ONLY the numbered sources. Cite each fact with its number in brackets, like [2]. Be short and concrete. If the sources do not answer the question, reply exactly: NOT FOUND.`;
  const user=`Question: ${item.q.title}${item.q.body?'\n'+item.q.body:''}${item.q.basis?'\nWhat the companion knows so far: '+item.q.basis:''}${item.linked.length?'\nIt concerns: '+item.linked.join('; '):''}\n\nSources:\n`+sources.map(s=>`[${s.n}] ${s.label}: ${s.excerpt}`).join('\n');
  const t0=Date.now(),label=`Drafting an answer for ${item.companion}`;let text='';
  try{text=status.kind==='server'?(await Runtime.chatServer([{role:'system',content:sys},{role:'user',content:user}],{tools:false,ms:120000,maxTokens:400,signal,label,background})).content:await Runtime.chatBrowser([{role:'system',content:sys},{role:'user',content:user}],null,{signal,label,background});}
  catch(e){journal('model',`Tried to draft an answer for ${item.companion} with ${modelName()}: ${e?.name==='AbortError'?'stopped':'failed'} after ${seconds(Date.now()-t0)}`);throw e;}
  text=String(text||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();const none=!text||/^NOT FOUND\.?$/i.test(text);
  journal('model',`Drafted an answer for ${item.companion}'s question "${item.q.title}" with ${modelName()} in ${seconds(Date.now()-t0)}${none?': the sources did not answer it':` from ${sources.length} ${sources.length===1?'source':'sources'}`}`);
  return save({text:none?'':text,none,by:modelName()});}
 /* Writes the owner's answer into that question only. withSources adds the cited excerpts. */
 const TEXT_FILE=/\.(txt|md|csv|json)$/i,digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
 /* Files go into the companion's private files on the entry the question is linked to; text files
    (TXT, Markdown, CSV, JSON, up to 12,000 characters) are also put in that entry's AI context, so
    the companion reads them with the answer. Links are given with the answer. */
 async function uploadForAnswer(client,item,files){const activityId=item.q.activityIds?.[0];if(!activityId)throw Error('This question is not linked to an entry, so a document cannot be attached to it yet. Add a link instead.');
  const out=[];for(const file of files){if(!file.size||file.size>6291456)throw Error(`${file.name}: choose a nonempty file up to 6 MB.`);
   const sha256=await digest(file),ref={action:'files_register',companionId:item.companionId,activityId,versionId:'',filename:file.name,bytes:file.size,sha256};
   let saved=await client.call(ref);if(!saved.available){try{await client.fileObject(saved.path,file);}catch(e){saved=await client.call(ref);if(!saved.available)throw e;}}
   const back=await client.fileObject(saved.path);if(back.size!==file.size||await digest(back)!==sha256)throw Error(`${file.name}: the upload could not be verified.`);
   let text=null,note='';
   if(PersonalOSPdf.isPdf(file)){try{const r=await PersonalOSPdf.text(file);if(r.scanned)note='a scan with no text layer; the AI cannot read it yet';else{text=r.text.slice(0,12000);if(r.text.length>12000)note=`the AI reads the first 12,000 of ${r.text.length.toLocaleString('en-US')} characters`;}}catch(e){note='its text could not be read: '+e.message;}}
   else if(TEXT_FILE.test(file.name)){try{const t=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());if(t.trim()&&!t.includes('\0')){text=t.slice(0,12000);if(t.length>12000)note=`the AI reads the first 12,000 of ${t.length.toLocaleString('en-US')} characters`;}}catch{}}
   out.push({id:saved.path.split('/')[2],filename:file.name,sha256,text,note});}
  return {activityId,files:out};}
 /* Puts readable attached files in the entry's AI context and returns the lines that list what was attached. */
 function attachToEntry(doc,up,links,what){const att=[up?.files.length?'Documents attached to "'+((doc.activities||[]).find(a=>a.id===up.activityId)?.title||'the linked entry')+'": '+up.files.map(f=>f.filename+(f.note?` (${f.note})`:f.text?'':' (kept for you; its text is not readable by the AI yet)')).join(', '):null,links.length?'Links: '+links.join(' '):null].filter(Boolean);
  if(up){const entry=(doc.activities||[]).find(a=>a.id===up.activityId);const readable=up.files.filter(f=>f.text);
   if(entry&&readable.length){const now=new Date().toISOString(),sources=(entry.aiSources||[]).filter(s=>!readable.some(f=>f.id===s.id));
    for(const f of readable)sources.push({id:f.id,filename:f.filename,sha256:f.sha256,versionId:'',text:f.text,selection:'the whole file, attached to '+what,selectedAt:now});
    while(sources.length>4||sources.reduce((k,x)=>k+x.text.length,0)>16000)sources.shift();entry.aiSources=sources;}}
  return att;}
 const cleanLinks=links=>(links||[]).map(l=>{try{const u=new URL(String(l).trim());return u.protocol==='https:'||u.protocol==='http:'?u.href:null;}catch{return null;}}).filter(Boolean);
 /* After the owner answers, the companion continues: a task first in its list that carries the answer
    (and follows the task that asked, so its earlier result is in the history). Not when the task that
    asked is still in the list: that task runs next with the answer anyway. */
 function continueAfterAnswer(doc,companionId,{entryId,q,answer}){const src=(doc.activities||[]).find(a=>a.id===entryId);if(src&&CompanionLife.inQueue(src))return null;
  const c=companionQ.list.find(x=>x.id===companionId),day=CompanionLife.today(c?.config?.timezone||'America/New_York',companionQ.dayStarts?.get(companionId)||'00:00');
  const cats=[...(doc.categories||[]).filter(x=>!x.archived),...(doc.roots||[])],known=a=>a&&cats.some(x=>x.id===a.categoryId),recent=known(src)?src:[...(doc.activities||[])].reverse().find(known);
  const was=src?String(src.note||'').replace(/^Draft this task:\s*/,'').trim():'';
  const note=['Continue with the owner\'s answer.',src?'The task you were working on:\n\n'+was.slice(0,1500):null,'Your question: '+q.title,'The owner\'s answer:\n\n'+String(answer||'').slice(0,4000),
   src?'Your earlier result is in the history (the entry this one follows). Pick up where you stopped and use the answer.':'Use the answer to move the work forward.'].filter(Boolean).join('\n\n');
  const a={id:crypto.randomUUID(),title:'New activity',categoryId:recent?.categoryId||'work',goalId:src?.goalId||(q.goalIds||[])[0]||'',date:day,start:'00:00',duration:30,status:'planned',note,writing:'',result:'',locked:false,autoRun:true,recordId:'',spiritAdded:true,continuesQuestion:q.id,...(src?{followUpOfEntry:src.id}:{})};
  CompanionLife.queueInsert(doc,a,{first:true,date:day});q.activityIds=[...new Set([...(q.activityIds||[]),a.id])];return a;}
 async function answerQuestion(item,text,{withSources=false,decline=false,files=[],links=[]}={}){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  links=(links||[]).map(l=>{try{const u=new URL(String(l).trim());return u.protocol==='https:'||u.protocol==='http:'?u.href:null;}catch{return null;}}).filter(Boolean);
  let up=null;if(!decline&&files.length){try{up=await uploadForAnswer(client,item,files);}catch(e){return {ok:false,reason:e.message};}}
  text=String(text||'').trim();if(!decline&&!text)return {ok:false,reason:'Write the answer first.'};
  const d=mem.qdrafts[item.companionId+':'+item.q.id],used=d?.text&&text?(d.sources||[]).filter(s=>new RegExp('\\[≈?'+s.n+'\\]').test(text)):[];text=stripMarks(text);
  for(let attempt=0;attempt<2;attempt++){const saved=await client.call({action:'plan_get',companionId:item.companionId}),doc=planDoc(saved.document),q=(doc.questions||[]).find(x=>x.id===item.q.id);
   if(!q)return {ok:false,reason:'The companion removed this question.'};
   if(!OPEN_Q.includes(q.status)||q.title!==item.q.title)return {ok:false,changed:true,reason:'The question changed since you read it. It has been reloaded; check it again.'};
   const before={status:q.status,answer:q.answer??null,basis:q.basis??null};
   if(decline){q.status='declined';q.basis=[q.basis,'Declined by the owner.'].filter(Boolean).join('\n\n');}
   else{const att=attachToEntry(doc,up,links,'your answer to "'+q.title+'"');
    q.answer=[text,...att].join('\n\n');q.status='validated';var cont=continueAfterAnswer(doc,item.companionId,{entryId:(q.activityIds||[])[0],q,answer:q.answer});
    var rf=mem.qrefine[item.companionId+':'+item.q.id],sentDraft=q.ownerDraft||'';
    q.basis=['Answered and validated by the owner'+(d?.text&&(d.placed||used.length)&&!d.skeleton?' (drafted by Spirit'+(used.length?' from: '+used.map(s=>s.where==='learned'?'what Spirit learned about the owner':s.label).join('; '):'')+')':'')+(rf?.applied?` (with ${rf.applied} ${rf.applied===1?'edit':'edits'} suggested by ${item.companion})`:'')+'.',
     withSources&&used.length?'Sources shared for this answer:\n'+used.map(s=>`[${s.n}] ${s.label}: ${s.excerpt}`).join('\n'):null].filter(Boolean).join('\n\n');}
   try{const r=await client.call({action:'plan_save',companionId:item.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:doc});
    const undoId=crypto.randomUUID().slice(0,8);mem.undos[undoId]={at:Date.now(),kind:'answer',companionId:item.companionId,qid:q.id,before,after:{status:q.status,answer:q.answer??null},cont:decline?null:cont?.id||null};
    var rec=decline?null:recordAnswer(item,{final:text,sent:sentDraft,edits:rf?.applied||0});delete mem.qdrafts[item.companionId+':'+item.q.id];delete mem.qrefine[item.companionId+':'+item.q.id];remember();
    journal('action',decline?`Declined ${item.companion}'s question "${q.title}"`:`Sent your answer to ${item.companion}: "${q.title}"${withSources&&used.length?` with ${used.length} ${used.length===1?'source':'sources'}`:''}${up?.files.length?`, ${up.files.length} ${up.files.length===1?'document':'documents'}`:''}${links.length?`, ${links.length} ${links.length===1?'link':'links'}`:''}${!decline&&cont?'; it continues with it first in its list':''}${rec?.kept!=null?`. Spirit's draft: ${rec.kept}% kept`:''}`,{undo:undoId});if(rec)setTimeout(()=>learnPending(1).catch(()=>{}),0);
    companionQ.items=companionQ.items.filter(x=>!(x.companionId===item.companionId&&x.q.id===item.q.id));companionQ.docs.set(item.companionId,{doc,revision:r.revision});dataVersion++;UI.signal();return {ok:true};}
   catch(e){if(attempt===0&&/changed on another device|revision/i.test(e.message))continue;return {ok:false,reason:e.message};}}
  return {ok:false,reason:'The plan kept changing; try again.'};}
 async function undoAnswer(id){const u=mem.undos[id],client=companionClient();if(!u||u.kind!=='answer'||u.undone||!client)return false;
  const saved=await client.call({action:'plan_get',companionId:u.companionId}),doc=planDoc(saved.document),q=(doc.questions||[]).find(x=>x.id===u.qid);
  if(!q||q.status!==u.after.status||(q.answer??null)!==u.after.answer)return false;Object.assign(q,u.before);
  if(u.cont){const i=(doc.activities||[]).findIndex(a=>a.id===u.cont&&CompanionLife.inQueue(a));if(i>=0)doc.activities.splice(i,1);q.activityIds=(q.activityIds||[]).filter(id=>id!==u.cont);}
  await client.call({action:'plan_save',companionId:u.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:doc});u.undone=true;
  /* An answer taken back is not learned from: its record goes, and notes learned only from it are forgotten. */
  const rec=Object.values(mem.arecs||{}).filter(r=>r.companionId===u.companionId&&r.qid===u.qid).sort((a,b)=>b.at.localeCompare(a.at))[0];
  if(rec){const now=new Date().toISOString();Object.assign(rec,{withdrawn:true,updatedAt:now,final:'',spirit:'',sent:''});for(const p of Object.values(mem.prefs||{}))if((p.from||[]).includes(rec.id)){p.from=p.from.filter(x=>x!==rec.id);p.updatedAt=now;if(!p.from.length)p.forgotten=true;else p.confirmed=Math.max(0,(p.confirmed||1)-1);}}
  remember();journal('action',`Took back your answer to "${q.title}"`);await refreshQuestions({force:true});return true;}
 /* ── Spirit pre-drafts and learns (v0.9.74, docs/ANSWER_DRAFTING.md) ───────────────────────
    Every waiting question gets a draft in the owner's voice from their validated answers to all
    companions and from what Spirit has learned about them; each sentence says where it comes from:
    [A2] said in an earlier answer, [≈A2] or [≈P1] inferred, [? …] a gap for the owner. Spirit does
    not read the owner's entries, notes or reflections for this; that is "Check my notes". After each
    answer it keeps a record and, with the local model, notes what the answer teaches about the owner. */
 const MARK=/\s?\[≈?[AP]\d+\]/g,GAP=/\[\?[^\]]*\]/;
 const stripMarks=t=>String(t||'').replace(MARK,'').replace(/[ \t]+([.,;:])/g,'$1').trim();
 const livePrefs=()=>Object.values(mem.prefs||{}).filter(p=>p&&!p.forgotten&&!p.retired&&p.text);
 function pastAnswers(){const out=new Map();
  for(const [cid,{doc}] of companionQ.docs){const name=companionQ.names.get(cid)||'Companion';for(const q of doc.questions||[])if(q.status==='validated'&&String(q.answer||'').trim())out.set(cid+':'+q.id,{companionId:cid,companion:name,title:q.title,answer:stripMarks(q.answer)});}
  for(const r of Object.values(mem.arecs||{}))if(r?.final&&!r.withdrawn&&!out.has(r.companionId+':'+r.qid))out.set(r.companionId+':'+r.qid,{companionId:r.companionId,companion:r.companion,title:r.question,answer:r.final});
  return [...out.values()];}
 function rankBy(list,query,textOf,max){const qw=new Set(words(query));if(!qw.size)return [];
  return list.map(x=>{const w=new Set(words(textOf(x)));let n=0;for(const t of qw)if(w.has(t))n++;return {x,n};}).filter(z=>z.n>0).sort((a,b)=>b.n-a.n).slice(0,max).map(z=>z.x);}
 async function predraft(item,{signal=null,background=false}={}){const key=item.companionId+':'+item.q.id,q=item.q,ask=q.title+' '+(q.body||'')+' '+(q.basis||'');
  const answers=rankBy(pastAnswers().filter(a=>!(a.companionId===item.companionId&&a.title===q.title)),ask,a=>a.title+' '+a.answer,6);
  const prefs=livePrefs().length<=8?livePrefs():rankBy(livePrefs(),ask,p=>p.text,8);
  const sources=[...answers.map((a,i)=>({n:'A'+(i+1),where:'answer',label:`Your answer to ${a.companion}: "${a.title}"`,origin:a.companionId===item.companionId?'same':'other',excerpt:a.answer.slice(0,420)})),
   ...prefs.map((p,i)=>({n:'P'+(i+1),where:'learned',label:'What Spirit learned: '+p.text,origin:'learned',excerpt:p.text,prefId:p.id}))];
  const save=d=>{mem.qdrafts[key]={...d,kind:'predraft',at:Date.now(),sources};remember();return mem.qdrafts[key];};
  /* No basis: an outline of what the answer needs, for the owner to fill. */
  if(!sources.length)return save({text:`[? ${String(q.title||'your answer').replace(/\?\s*$/,'')}]`,skeleton:true});
  const status=Runtime.status.kind==='none'||Runtime.status.kind==='browser-idle'?await Runtime.resolve():Runtime.status;if(status.kind==='none')return save({text:'',noModel:true});
  const sys=`You draft the owner's own answer to a question from their companion "${item.companion}", in the owner's voice (first person), from what the owner has said before. [A#] sources are the owner's earlier answers (to this companion and to others); [P#] sources are what Spirit has learned about the owner. After each sentence put its basis: [A2] when an earlier answer states it; [≈A2] or [≈P1] when you infer it (a pattern, a stated preference, a close but different case). Write anything you cannot support as a gap: [? what is needed]. Never state a fact without a basis. Be short and concrete, with no preamble.`;
  const user=`Question: ${q.title}${q.body?'\n'+q.body:''}${q.basis?'\nWhy it asks: '+q.basis:''}\n\nSources:\n`+sources.map(s=>`[${s.n}] ${s.where==='learned'?s.excerpt:s.label.replace(/^Your answer to /,'Answer to ')+' → '+s.excerpt}`).join('\n');
  const t0=Date.now(),label=`Drafting your answer for ${item.companion}`;let text='';
  try{text=status.kind==='server'?(await Runtime.chatServer([{role:'system',content:sys},{role:'user',content:user}],{tools:false,ms:120000,maxTokens:400,signal,label,background})).content:await Runtime.chatBrowser([{role:'system',content:sys},{role:'user',content:user}],null,{signal,label,background});}
  catch(e){journal('model',`Tried to draft your answer for ${item.companion} with ${modelName()}: ${e?.name==='AbortError'?'stopped':'failed'} after ${seconds(Date.now()-t0)}`);throw e;}
  const known=new Set(sources.map(s=>s.n));text=String(text||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim().replace(/\[(≈?)([AP]\d+)\]/g,(m,a,n)=>known.has(n)?m:'[? check this]');
  journal('model',`Drafted your answer to ${item.companion}'s question "${q.title}" with ${modelName()} in ${seconds(Date.now()-t0)}, from ${answers.length} earlier ${answers.length===1?'answer':'answers'} and ${prefs.length} learned ${prefs.length===1?'note':'notes'}`);
  return save({text:text||`[? ${q.title}]`,by:modelName()});}
 /* How much of Spirit's draft the owner kept: the longest run of its words, in order, found in the final answer. */
 function kept(draft,final){const a=String(draft||'').toLowerCase().match(/[a-z0-9]+/g)||[],b=String(final||'').toLowerCase().match(/[a-z0-9]+/g)||[];if(!a.length)return null;
  const prev=new Array(b.length+1).fill(0);for(let i=1;i<=a.length;i++){let diag=0;for(let j=1;j<=b.length;j++){const t=prev[j];prev[j]=a[i-1]===b[j-1]?diag+1:Math.max(prev[j],prev[j-1]);diag=t;}}
  return Math.round(100*prev[b.length]/a.length);}
 function recordAnswer(item,{final,sent,edits}){const d=mem.qdrafts[item.companionId+':'+item.q.id],spirit=d?.kind==='predraft'&&!d.skeleton&&d.placed?stripMarks(d.text):'',id=crypto.randomUUID().slice(0,12),at=new Date().toISOString();
  const rec={id,at,updatedAt:at,companionId:item.companionId,companion:item.companion,qid:item.q.id,question:item.q.title,spirit,sent:String(sent||''),edits:edits||0,final:String(final||''),kept:spirit?kept(spirit,final):null,learned:false};
  mem.arecs[id]=rec;const all=Object.values(mem.arecs).sort((a,b)=>b.at.localeCompare(a.at));if(all.length>300){mem.arecCut=all[299].at;for(const r of all.slice(300))delete mem.arecs[r.id];}remember();return rec;}
 const overlap=(x,y)=>{const a=new Set(words(x)),b=new Set(words(y));if(!a.size||!b.size)return 0;let n=0;for(const w of a)if(b.has(w))n++;return n/Math.min(a.size,b.size);};
 /* With the local model: 0 to 3 notes about the owner from one answer, and which earlier notes it confirms or contradicts. */
 async function learnFrom(rec,{background=true}={}){const status=Runtime.status;if(status.kind!=='server')return null;
  const cands=rankBy(livePrefs(),rec.question+' '+rec.final,p=>p.text,12),numbered=cands.map((p,i)=>`${i+1}. ${p.text}`).join('\n');
  const sys=`You keep short notes about the owner so that their answers to their companions' questions can be drafted for them later. From the question and the owner's final answer${rec.spirit?', and the draft Spirit proposed (which the owner changed)':''}, write 0 to 3 notes. Each note is one sentence about the owner: a fact, a preference, a position, or how they like answers written; general enough to help with other questions; true according to the final answer.${rec.spirit?' Prefer notes that explain what the owner changed in Spirit\'s draft.':''} Do not repeat an existing note: give the numbers of the existing notes this answer confirms, and of those it contradicts. Reply with one JSON object and nothing else: {"notes":["..."],"confirms":[1],"contradicts":[2]}.`;
  const user=`Companion: ${rec.companion}\nQuestion: ${rec.question}\n${rec.spirit?'Spirit\'s draft: '+rec.spirit+'\n':''}Owner's final answer: ${rec.final}\n\nExisting notes:\n${numbered||'(none)'}`;
  let j={};const t0=Date.now();
  try{const r=await Runtime.chatServer([{role:'system',content:sys},{role:'user',content:user}],{tools:false,json:true,background,ms:120000,maxTokens:300,label:'Learning from your answer to '+rec.companion});
   const m=String(r.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').match(/\{[\s\S]*\}/);j=m?JSON.parse(m[0]):{};}
  catch(e){if(e?.name==='AbortError')return null;journal('model',`Tried to learn from your answer to ${rec.companion} with ${modelName()}; it failed (${String(e.message).slice(0,80)})`);return null;}
  const now=new Date().toISOString(),ids=v=>(Array.isArray(v)?v:[]).map(n=>cands[+n-1]).filter(Boolean),made=[];
  for(const p of ids(j.confirms)){const x=mem.prefs[p.id];x.confirmed=(x.confirmed||0)+1;x.from=[...new Set([...(x.from||[]),rec.id])].slice(-20);x.updatedAt=now;}
  for(const p of ids(j.contradicts)){const x=mem.prefs[p.id];x.contradicted=(x.contradicted||0)+1;x.updatedAt=now;if(x.contradicted>=2){x.retired=true;x.retiredAt=now;}}
  for(const t of (Array.isArray(j.notes)?j.notes:[]).filter(t=>typeof t==='string'&&t.trim().length>=8).slice(0,3)){const text=t.trim().slice(0,240),same=livePrefs().find(p=>overlap(p.text,text)>=0.8);
   if(same){same.confirmed=(same.confirmed||0)+1;same.from=[...new Set([...(same.from||[]),rec.id])].slice(-20);same.updatedAt=now;continue;}
   const id=crypto.randomUUID().slice(0,12);mem.prefs[id]={id,text,from:[rec.id],companions:[rec.companion],confirmed:1,contradicted:0,createdAt:now,updatedAt:now};made.push(text);}
  rec.learned=true;rec.updatedAt=now;dataVersion++;remember();UI.signal();if(stage2Workspaces.isActive('spirit')&&['questions','learned'].includes(UI.view))UI.render();
  journal('model',`Learned from your answer to ${rec.companion} with ${modelName()} in ${seconds(Date.now()-t0)}: ${made.length?made.length+' new '+(made.length===1?'note':'notes'):'no new note'}${ids(j.confirms).length?`, ${ids(j.confirms).length} confirmed`:''}${ids(j.contradicts).length?`, ${ids(j.contradicts).length} contradicted`:''}`);
  return {made,confirms:ids(j.confirms).length,contradicts:ids(j.contradicts).length};}
 async function learnPending(limit=2){if(Runtime.status.kind!=='server')return 0;let n=0;
  for(const r of Object.values(mem.arecs||{}).filter(r=>!r.learned&&!r.withdrawn).sort((a,b)=>a.at.localeCompare(b.at))){if(n>=limit||ModelQueue.ownerBusy())break;const x=await learnFrom(r).catch(()=>null);if(!x)break;n++;}
  return n;}
 /* 042: the owner asks the companion that asked to improve their draft before sending it. The draft
    is saved on the question (ownerDraft) and an "answer" run is queued on its deep model; its edits
    come back on the question (companionDraft), which stays open. Only the box's text is shared. */
 const REFINE_GEN=62;
 async function refineAnswer(item,text){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  const key=item.companionId+':'+item.q.id,gen=companionQ.gens?.get(item.companionId)||0;
  if(gen&&gen<REFINE_GEN)return {ok:false,reason:`${item.companion}'s worker is an older version. Redeploy the companion worker (generation ${REFINE_GEN} or later) and apply migration 042, then try again.`};
  text=String(text||'').trim();
  for(let attempt=0;attempt<2;attempt++){const saved=await client.call({action:'plan_get',companionId:item.companionId}),doc=planDoc(saved.document),q=(doc.questions||[]).find(x=>x.id===item.q.id);
   if(!q||!OPEN_Q.includes(q.status))return {ok:false,changed:true,reason:'This question is no longer open.'};
   q.ownerDraft=text.slice(0,8000);q.refine={status:'requested',at:new Date().toISOString()};delete q.companionDraft;
   let r;try{r=await client.call({action:'plan_save',companionId:item.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:doc});}
   catch(e){if(attempt===0&&/changed on another device|revision/i.test(e.message))continue;return {ok:false,reason:e.message};}
   companionQ.docs.set(item.companionId,{doc,revision:r.revision});Object.assign(item.q,{ownerDraft:q.ownerDraft,refine:q.refine});delete item.q.companionDraft;
   try{const run=await client.call({action:'work_refine',companionId:item.companionId,questionId:q.id,planningRevision:r.revision,requestId:crypto.randomUUID()});
    mem.qrefine[key]={at:Date.now(),runId:run.runId,asked:Date.now()};remember();}
   catch(e){const why=/Unsupported work action|Unknown work field/.test(e.message)?'Your Supabase project does not have migration 042 yet. Apply it, then try again.':e.message;mem.qrefine[key]={at:Date.now(),error:why};remember();
    journal('action',`Asked ${item.companion} to improve your draft answer to "${q.title}", but it could not start: ${why}`);return {ok:false,reason:why};}
   journal('action',`Asked ${item.companion} to improve your draft answer to "${q.title}"${text?'':' (the box was empty: it drafts one, with gaps for what only you know)'}`);
   dataVersion++;UI.signal();return {ok:true};}
  return {ok:false,reason:'The plan kept changing; try again.'};}
 /* Where an improvement stands: none, waiting, failed (with why) or ready. */
 function refineState(item){const key=item.companionId+':'+item.q.id,q=item.q,local=mem.qrefine[key],run=companionQ.answerRuns?.get(key);
  if(q.companionDraft&&q.refine?.status==='done')return {state:'ready',draft:q.companionDraft,key};
  if(q.refine?.status!=='requested')return {state:'none',key};
  if(local?.error)return {state:'failed',why:local.error,key};
  const asked=Date.parse(q.refine.at||0)||0;
  if(run&&Date.parse(run.created_at||0)>=asked-60000){if(['queued','generating','checkpointed'].includes(run.state)){const line=companionQ.answerQueue?.get(item.companionId)||[],i=line.findIndex(x=>x.id===run.id);return {state:'waiting',run,key,ahead:Math.max(0,i)};}
   if(['failed','partial','cancelled'].includes(run.state))return {state:'failed',why:run.error||'Its run stopped.',key};
   if(run.state==='completed')return {state:'waiting',run,key};}
  return Date.now()-asked>3*60000?{state:'failed',why:'It did not start. Check that the companion worker is running.',key}:{state:'waiting',key};}
 /* Applies the chosen edits to the owner's current text: each edit's passage is replaced where it is
    still found; an edit with no passage is added at the end. Returns the text and what was skipped. */
 function applyEdits(text,changes){let out=String(text||''),skipped=0,applied=0;
  for(const c of changes){if(!c.before){out=out.trim()?out.replace(/\s*$/,'')+(/^[\s.,;:]/.test(c.after)?'':' ')+c.after:c.after.trim();applied++;continue;}
   const i=out.indexOf(c.before);if(i<0){skipped++;continue;}out=out.slice(0,i)+c.after+out.slice(i+c.before.length);applied++;}
  return {text:out,applied,skipped};}
 /* Spirit keeps busy: questions without a draft are drafted in the background (the owner's own
    requests go first), so a draft is usually waiting when the owner opens Questions. Only with the
    model server; the in-browser model is kept for the owner. */
 async function draftWaiting(limit=Infinity){if(Runtime.status.kind!=='server')return 0;let n=0;if(companionQ.loading)await Promise.resolve(companionQ.loading).catch(()=>{});
  for(const item of companionQ.items.slice()){if(ModelQueue.ownerBusy())break;const d=mem.qdrafts[item.companionId+':'+item.q.id];if(d&&d.at>Date.now()-864e5)continue;
   if(n>=limit)break;try{await predraft(item,{background:true});n++;}catch(e){if(e?.name==='AbortError')break;}}
  await learnPending().catch(()=>{});
  if(n){dataVersion++;UI.signal();if(stage2Workspaces.isActive('spirit')&&UI.view==='questions')UI.render();}return n;}
 function openReview(r){const run=v=>{if(r.kind==='open')return;if(r.kind==='brief'||r.kind==='proposal'){v.openBrief?.();return;}if(r.kind==='draft')v.tomorrowDraft(true);else if(r.kind==='tomorrow')v.tomorrowDraft(false);else if(r.kind==='week')v.tomorrowDraft(false,true);else{const a=v.doc?.activities?.find(x=>x.id===r.activityId);if(a)v.reviewVersionProposal(a);}};
  for(const st of companionPlanningState.values())for(const v of st.views||[])if(v.id===r.companionId&&v.doc&&v.host?.isConnected){stage2Workspaces.select('companion-'+r.companionId);run(v);return;}
  (window.stage2CompanionPending??={})[r.companionId]=run;stage2OpenCompanions({companionId:r.companionId});}
 /* Accepts or declines what a companion proposed for its Brief. */
 async function decideProposal(r,accept){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  for(let attempt=0;attempt<3;attempt++){const saved=await client.call({action:'plan_get',companionId:r.companionId}),doc=planDoc(saved.document);
   try{const p=accept?CompanionBrief.accept(doc,r.proposalId):CompanionBrief.decline(doc,r.proposalId);
    await client.call({action:'plan_save',companionId:r.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});
    journal('action',`${accept?'Accepted':'Declined'} ${r.companion}'s proposal: ${p.title}`);companionQ.reviews=companionQ.reviews.filter(x=>x!==r);dataVersion++;UI.signal();return {ok:true};}
   catch(e){if(!/changed on another device|revision/i.test(e.message))return {ok:false,reason:e.message};}}
  return {ok:false,reason:'The plan kept changing; try again.'};}
 function reviewLater(r){(mem.later??={})['run:'+r.runId]=Date.now()+20*3600000;remember();companionQ.reviews=companionQ.reviews.filter(x=>x!==r);dataVersion++;UI.signal();}
 function questionLater(item){(mem.later??={})[item.companionId+':'+item.q.id]=Date.now()+20*3600000;remember();companionQ.items=companionQ.items.filter(x=>x!==item);dataVersion++;UI.signal();}
 /* ── no clock running ───────────────────────────────────────────────────────
    When no timer has run for the minutes set in Settings (15 by default, 0 turns it off), the pill
    asks whether that is on purpose. "Yes, on purpose" is remembered until a clock runs again;
    "Start the clock" times the entry scheduled now, until its end, the way the schedule does. */
 const appStartedAt=Date.now();let clockRunAt=null;
 function clockState(){const t=repo().read('timer-live'),now=Date.now();
  if(t&&t.running&&t.endTs>now){clockRunAt=now;return {running:true};}
  const since=Math.max(clockRunAt||0,mem?.clockSeenAt||0,t?.endTs&&t.endTs<=now?t.endTs:0)||appStartedAt;return {running:false,since};}
 function checkClock(){if(!mem||!ready())return;const s=clockState();if(s.running){if(mem.clockSeenAt!==clockRunAt&&Date.now()-(mem.clockSeenAt||0)>60000){mem.clockSeenAt=clockRunAt;remember();}return;}
  const limit=mem.settings.clockIdleMinutes??15;if(!limit)return;const over=Date.now()-s.since>=limit*60000;if(over!==checkClock.over){checkClock.over=over;dataVersion++;UI.signal();}}
 function clockNotice(){if(!mem)return null;const limit=mem.settings.clockIdleMinutes??15;if(!limit)return null;const s=clockState();if(s.running)return null;
  const mins=Math.floor((Date.now()-s.since)/60000);if(mins<limit||mem.clockAck===s.since)return null;
  /* The entry to run: the one scheduled now, or else the next one today (run from now for its length). */
  const rows=planOf(log(today())).filter(r=>r.endMin>r.startMin),n=nowMin(),cur=rows.find(r=>r.startMin<=n&&r.endMin>n),next=cur?null:rows.find(r=>r.startMin>n);
  const pick=cur||next,entry=pick?{id:pick.entry.id,activityId:pick.entry.activityId,label:label(taxonomy(),pick.entry.activityId),endMin:cur?cur.endMin:n+(pick.endMin-pick.startMin),current:!!cur}:null;
  return {kind:'clock',since:s.since,entry,
   text:`No clock has been running for ${mins<60?mins+' min':fmtDur(mins)} (since ${new Date(s.since).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}). Is that on purpose?`};}
 function clockOnPurpose(n){mem.clockAck=n.since;remember();journal('action',`You said the time without a clock since ${new Date(n.since).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} was on purpose`);dataVersion++;UI.signal();}
 function startClock(n){if(!n?.entry)return false;const endTs=PersonalOSSchedule.timestamp(today(),n.entry.endMin);if(!(endTs>Date.now()))return false;const sig='spirit-'+crypto.randomUUID().slice(0,8),at=new Date().toISOString();
  ne().set('timer-live',{sig,activityId:n.entry.activityId||null,label:n.entry.label,endTs,running:true,ticking:true,entryId:n.entry.id});
  ne().set('timer-signal',{sig,activityId:n.entry.activityId||null,label:n.entry.label,endTs,startedAt:at,state:'running',updatedAt:at});
  clockRunAt=Date.now();journal('action',`Started the clock for ${n.entry.label} until ${xe(n.entry.endMin)}, after ${Math.floor((Date.now()-n.since)/60000)} min without one`);dataVersion++;UI.signal();return true;}
 /* ── since you last looked ──────────────────────────────────────────────────
    Spirit keeps working while the app is closed or open on another device (calendars, rules,
    dated to-dos, companions' results). When you come back after a few hours away (4 by default in
    Settings, 0 turns it off), today's pill sums up what its journal recorded meanwhile, from every
    device, in one card: the newest lines, with a count of the rest. Nothing new happens and
    nothing is sent; the card is a doorway into Activity, and Got it closes it. The moment you last
    looked (last touched the app) is kept on this device only: each device has its own time away. */
 const AWAY_LINES=4;let lastInputAt=0;
 for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,()=>{lastInputAt=Date.now();},{capture:true,passive:true});
 /* Looking means touching the app: a tab left open all night counts as away. */
 function checkAway(){if(!mem||!ready())return;const now=Date.now(),seen=mem.awaySeenAt||0;
  if(!seen){mem.awaySeenAt=now;return;}/* saved with the next change of memory; no write just for this */
  const hours=+(mem.settings.awayHours??4);
  if(!mem.away&&hours>0&&now-seen>=hours*3600000&&document.visibilityState==='visible'){const since=new Date(seen).toISOString();if(journalItems().some(i=>i.kind==='action'&&(i.at||'')>since)){mem.away={since,at:now};dataVersion++;UI.signal();}}
  if(lastInputAt>seen+60000){mem.awaySeenAt=lastInputAt;remember();}}
 function awayNotice(){if(!mem?.away)return null;const me=Memory.device(),items=journalItems().filter(i=>i.kind==='action'&&(i.at||'')>mem.away.since);if(!items.length)return null;
  const others=items.filter(i=>i.device!==me).length,since=new Date(mem.away.since),sameDay=since.toDateString()===new Date().toDateString();
  const when=(sameDay?'':since.toLocaleDateString(undefined,{weekday:'short'})+' ')+since.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  return {kind:'away',count:items.length,since:mem.away.since,text:`Since you last looked (${when}): ${items.length===1?'one thing':items.length+' things'} in Spirit's journal${others?`, ${others} from another device`:''}.`,
   lines:items.slice(0,AWAY_LINES).reverse().map(i=>i.text),more:Math.max(0,items.length-AWAY_LINES)};}
 function awaySeen(){if(!mem)return;mem.away=null;mem.awaySeenAt=Date.now();remember();dataVersion++;UI.signal();}
 /* ── where an entry Spirit placed came from (v0.9.123) ─────────────────────
    An entry Spirit put in the day by itself says on its row, in one phrase, which recorded fact it
    came from: the rule, the calendar, the note the to-do was written in, the note it continues,
    the habit (with its count), or the request in Chat. Only what the entry records is named; when
    nothing is, the row says "added by Spirit" and no more (principle 6: an inference labelled with
    what it is inferred from, never dressed up). */
 const quote=(s,n=48)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?'“'+s.slice(0,n-1).trimEnd()+'…”':'“'+s+'”';};
 function placedFrom(e,date){if(!e||!mem||e.spiritSession)return null;
  if(e.spiritRule){const r=mem.rules[e.spiritRule];return r?.text?`from your rule ${quote(r.text)}`:'from a rule since removed';}
  if(e.calendarId||e.calendarKey){const names=calLinks(e).map(l=>mem.rules[l.calendarId]?.name).filter(Boolean),name=names[0]||String(e.note||'').match(/^\[Calendar · ([^\]]*)\]/)?.[1];
   if(names.length>1)return `from your calendars ${names.map(n=>quote(n)).join(' and ')}`;return name?`from your calendar ${quote(name)}`:'from a calendar since removed';}
  if(e.todoId){const t=Todos.get(e.todoId);if(!t)return 'from a to-do since removed';const where=t.source?.label;return (e.todoSwapped?'for your to-do':'from your to-do')+(where?' in '+where:'');}
  if(e.continues)return `to continue your note of ${e.continues.date||'another day'}`;
  const key=String(e.spiritKey||'');
  if(key.startsWith('chat|'))return 'as you asked in Chat';
  if(key.startsWith('judge|')){const id=key.slice(6),n=[mem.decisions,...Object.values(mem.peerDecisions||{})].map(d=>d?.judged?.[date]).filter(Boolean).flatMap(j=>j.notes||[]).find(x=>x.id===id);return n?.rule?`from your note ${quote(n.rule)}`:'from a keep-in-mind note';}
  if(key){const p=mem.ledger?.[date]?.planned?.find(x=>x.id===e.id||x.key===key),m=String(p?.why||'').match(/^(\d+) of the last (\d+) (.+?) you logged/);return m?`usual on ${m[3]}: ${m[1]} of the last ${m[2]}`:p?.why?'from what you usually do':null;}
  return null;}
 /* ── follow-ups and drafted tasks ───────────────────────────────────────────
    A finished entry whose companion says a concrete next step remains gets that step added to its
    plan at the next free time, running on its own, tagged as added by Spirit, and the owner is told
    in a note. Limits keep it from running away: at most 3 follow-ups in a row from one entry and 6
    a day per companion. A task the owner writes in one line is sent to the companion, whose own AI
    rewrites it as a full assignment; it waits for the owner's review before it can run. */
 const TASK_PREFIX='Draft this task:';
 /* The first free start of at least `minutes` in a companion's plan, from now, over 7 days. */
 function companionSlot(doc,tz,dayStart,minutes,from=null){const now=zoneNow(tz,dayStart),ds=hm(dayStart||'00:00'),lm=t=>{const v=hm(t);return v<ds?v+1440:v;};
  const first=Math.ceil((lm(now.time)+5)/5)*5;
  for(let i=0;i<7;i++){const date=addDays(now.date,i);if(from&&date<from.date)continue;let t=i===0?first:ds;if(from&&date===from.date)t=Math.max(t,from.min);const end=ds+1440;
   const busy=(doc.activities||[]).filter(a=>a.date===date&&!['cancelled'].includes(a.status)).map(a=>[lm(a.start||'00:00'),lm(a.start||'00:00')+(+a.duration||0)]).sort((x,y)=>x[0]-y[0]);
   for(const [s,e] of busy){if(e<=t)continue;if(s-t>=minutes)break;t=Math.max(t,e);}if(end-t>=minutes)return {date,start:hhmm(t%1440)};}
  return null;}
 /* Spirit's queue: tasks given through Spirit and follow-ups it added, not yet done. Each new one
    goes right after the last of them (or the first free time from now), never on top of another entry. */
 const queued=a=>(a.spiritQueued||a.taskDraft||a.followUpOf)&&a.status==='planned'&&!String(a.result||'').trim();
 function queueTail(doc,tz,dayStart){const now=zoneNow(tz,dayStart),ds=hm(dayStart||'00:00'),lm=t=>{const v=hm(t);return v<ds?v+1440:v;};let tail=null;
  for(const a of doc.activities||[]){if(!queued(a)||a.date<now.date)continue;const end=lm(a.start||'00:00')+(+a.duration||0);if(a.date===now.date&&end<=lm(now.time))continue;
   if(!tail||a.date>tail.date||(a.date===tail.date&&end>tail.min))tail={date:a.date,min:end};}
  return tail;}
 function queueSlot(doc,tz,dayStart,minutes){return companionSlot(doc,tz,dayStart,minutes,queueTail(doc,tz,dayStart));}
 /* After a queued task changes length, the ones after it move later so none overlap. */
 function reflowQueue(doc,tz,dayStart,fromId){const ds=hm(dayStart||'00:00'),lm=t=>{const v=hm(t);return v<ds?v+1440:v;};
  const q=(doc.activities||[]).filter(queued).sort((x,y)=>x.date.localeCompare(y.date)||lm(x.start)-lm(y.start));const i=q.findIndex(a=>a.id===fromId);if(i<0)return;
  for(let k=i+1;k<q.length;k++){const p=q[k-1],a=q[k],pend=lm(p.start)+(+p.duration||0);if(a.date>p.date||lm(a.start)>=pend)continue;
   const later=new Set(q.slice(k).map(x=>x.id)),others={...doc,activities:doc.activities.filter(x=>!later.has(x.id))},s=companionSlot(others,tz,dayStart,+a.duration||30,{date:p.date,min:pend});if(s)Object.assign(a,s);}}
 /* Sends a one-line task to the companion: an entry asking its AI to draft the assignment, run now. */
 async function draftTask(companionId,brief){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};brief=String(brief||'').trim();if(brief.length<3)return {ok:false,reason:'Write the task first.'};
  const saved=await client.call({action:'plan_get',companionId}),doc=planDoc(saved.document),c=companionQ.list.find(x=>x.id===companionId),status=await client.call({action:'work_status',companionId}).catch(()=>null);
  const cats=[...(doc.categories||[]).filter(x=>!x.archived),...(doc.roots||[])],recent=[...(doc.activities||[])].reverse().find(a=>cats.some(x=>x.id===a.categoryId)),categoryId=recent?.categoryId||cats[0]?.id;
  if(!categoryId)return {ok:false,reason:'This companion has no activities in its taxonomy yet.'};
  const a={id:crypto.randomUUID(),title:'New activity',categoryId,goalId:recent?.goalId||'',date:zoneNow(c?.config?.timezone,'00:00').date,start:'00:00',duration:30,status:'planned',note:TASK_PREFIX+' '+brief.slice(0,2000),writing:'',result:'',locked:false,autoRun:false,recordId:'',taskDraft:true,spiritQueued:true,spiritAdded:true,askedAt:new Date().toISOString()};
  CompanionLife.queueInsert(doc,a,{date:zoneNow(c?.config?.timezone,'00:00').date});const r=await client.call({action:'plan_save',companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});
  try{await client.call({action:'work_run',companionId,activityId:a.id,planningRevision:r.revision,requestId:crypto.randomUUID()});}
  catch(e){journal('action',`Gave ${c?.config?.name||'the companion'} the task "${brief.slice(0,80)}", but its AI could not start drafting it: ${e.message}`);return {ok:false,reason:'Saved in its plan, but its AI could not start drafting it: '+e.message};}
  journal('action',`Gave ${c?.config?.name||'the companion'} the task "${brief.slice(0,80)}" to draft`);companionQ.at=0;return {ok:true};}
 /* Drafts that came back and wait for review. */
 /* Where each drafted task stands: ready (a draft came back), pending (its AI is on it), failed,
    nodraft (its AI ran it but sent no draft, e.g. a worker deployed before drafts existed), or
    unsent (it never reached its AI). */
 const byNewest=(x,y)=>String(y.updated_at||y.created_at).localeCompare(String(x.updated_at||x.created_at));
 function draftsFrom(doc,c,runs){const out=[];for(const a of doc.activities||[]){if(!a.taskDraft||!String(a.note||'').startsWith(TASK_PREFIX))continue;
   const mine=runs.filter(x=>x.activityId===a.id).sort(byNewest),last=mine[0],r=mine.find(x=>x.checkpoint?.taskDraft?.note);
   const state=last&&['queued','generating','checkpointed'].includes(last.state)?'pending':r?'ready':last&&['failed','partial','cancelled'].includes(last.state)?'failed':String(a.result||'').trim()||last?.state==='completed'?'nodraft':last?'pending':'unsent';
   out.push({companionId:c.id,companion:c.config?.name||'Companion',entryId:a.id,brief:String(a.note).slice(TASK_PREFIX.length).trim(),date:a.date,start:a.start,draft:r?r.checkpoint.taskDraft:null,understood:r?.checkpoint?.summary||'',
    state,pending:state==='pending',failed:state==='failed',wrote:String(a.result||'').trim()||last?.checkpoint?.summary||'',error:last?.error||''});}
  return out;}
 /* The deployed worker's generation, from its status line ("… · g55"); 0 when it does not say (deployed before v0.9.55). */
 const workerGeneration=status=>{const m=/\bg(\d+)\b/.exec(String(status?.worker?.model||''));return m?+m[1]:0;};
 /* Ask its AI again (after a failure, a run that sent no draft, or one that never started). */
 async function redraftTask(d){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  const saved=await client.call({action:'plan_get',companionId:d.companionId}),doc=planDoc(saved.document),a=(doc.activities||[]).find(x=>x.id===d.entryId);if(!a)return {ok:false,reason:'That task is no longer in the plan.'};
  Object.assign(a,{result:'',askedAt:new Date().toISOString()});const r=await client.call({action:'plan_save',companionId:d.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});
  try{await client.call({action:'work_run',companionId:d.companionId,activityId:a.id,planningRevision:r.revision,requestId:crypto.randomUUID()});}catch(e){return {ok:false,reason:'Its AI could not start: '+e.message};}
  journal('action',`Asked ${d.companion} again to draft "${d.brief.slice(0,80)}"`);companionQ.at=0;return {ok:true};}
 /* Approve: the entry becomes the drafted assignment, ready to run on its own at its time. */
 async function reviewDraft(d,{approve,note,doneWhen,minutes,date,start}){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  for(let attempt=0;attempt<2;attempt++){const saved=await client.call({action:'plan_get',companionId:d.companionId}),doc=planDoc(saved.document),i=(doc.activities||[]).findIndex(a=>a.id===d.entryId);
   if(i<0)return {ok:false,reason:'That task is no longer in the plan.'};
   if(approve){const m=Math.max(5,Math.min(480,Math.round(+minutes||+d.draft?.minutes||30)));
    Object.assign(doc.activities[i],{note:String(note||d.draft?.note||'').trim()+(String(doneWhen||'').trim()?'\n\nDone when: '+String(doneWhen).trim():''),duration:m,result:'',autoRun:true,taskDraft:false,spiritQueued:true});}
   else doc.activities.splice(i,1);
   try{await client.call({action:'plan_save',companionId:d.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});}
   catch(e){if(attempt===0&&/changed on another device|revision/i.test(e.message))continue;return {ok:false,reason:e.message};}
   journal('action',approve?`Approved ${d.companion}'s draft of your task "${d.brief.slice(0,80)}"; it is in its list`:`Discarded the task "${d.brief.slice(0,80)}" for ${d.companion}`);
   companionQ.drafts=companionQ.drafts.filter(x=>x!==d);dataVersion++;UI.signal();return {ok:true};}
  return {ok:false,reason:'The plan kept changing; try again.'};}
 /* ── idle companions ────────────────────────────────────────────────────────
    A companion is idle when nothing of its is running, no entry's window is open now, and it has
    not worked for 15 minutes (night included). Spirit reads why from the state it already has and
    offers the fix; it asks before acting. "Start now" moves the next entry of the week to now, in
    the companion's own plan (so the plan shows what was done when), and starts it. */
 const idleMinutes=()=>{const v=mem?.settings?.companionIdleMinutes;return Number.isInteger(v)&&v>=5&&v<=720?v:15;},CONDITIONAL=/\b(after|once|when|until|unless|wait(?:ing)? for|depends? on|arriv\w*|receiv\w*|tomorrow|next (?:week|month)|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})\b/i;
 const zoneNow=(tz,dayStart)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:tz||undefined,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return {date:CompanionLife.today(tz,dayStart||'00:00'),time:p.hour+':'+p.minute};};
 const hhmm=m=>String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 /* Why a companion is not working (null when it is, or will start within a minute). It works through
    its list: the first ready task starts as soon as nothing else is running. */
 function idleOf(c,doc,status){const name=c.config?.name||'Companion',tz=c.config?.timezone,runs=status?.runs||[],s=status?.settings||{};
  if(runs.some(r=>['queued','generating'].includes(r.state)))return null;
  const last=Math.max(0,...runs.map(r=>Date.parse(r.updated_at||r.created_at)||0));
  const since=last?`Idle since ${new Date(last).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})}`:'Has not worked yet';
  const base={kind:'idle',companionId:c.id,companion:name,since};
  const waiting=runs.find(r=>r.state==='checkpointed');if(waiting)return {...base,reason:'review',text:`${name} finished a run that has not been saved yet.`,action:'open'};
  if(!status?.worker?.ready||Date.now()-Date.parse(status.worker.last_seen||0)>10*60000){const seen=Date.parse(status?.worker?.last_seen||0);
   return {...base,reason:'offline',text:`${name} cannot work: the companion worker ${seen?'last checked in '+new Date(seen).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'has never checked in'}${status?.worker?.error?' and reported: '+String(status.worker.error).slice(0,200):''}. In Supabase, check that the companion-worker function deployed and that its every-minute schedule runs (How to check, below).`};}
  if(c.config?.status==='paused')return {...base,reason:'paused',text:`${name} is paused.`,action:'open'};
  if(s.enabled===false)return {...base,reason:'routine',text:`${name}'s work routine is off (Menu › Work routine).`,action:'open'};
  const local=(()=>{const z=zoneNow(tz,'00:00');return z.date+'T'+z.time;})(),q=CompanionLife.queue(doc),by={};for(const a of q){const k=CompanionLife.readiness(doc,a,local,runs);(by[k]??=[]).push(a);}
  const what=a=>String(a.note||'').split('\n').map(x=>x.trim()).find(Boolean)?.slice(0,90)||a.title;
  /* 039: the account's limit, or the level's cap for work it started itself. */
  const tiers=status?.tiers,lvl=a=>a.tier==='routine'?'routine':'deep',self=a=>['drive','worker'].includes(a.addedBy),money=c=>'$'+(Math.max(0,+c||0)/100).toFixed(2);
  /* 043: the server reports what one run reserves on each model and the account's use: room is enough for a whole run, not just above zero. */
  const need=l=>Math.max(1,+status?.needs?.[l]||0),capOf=l=>tiers?.[l]&&tiers[l].capCents!=null&&+tiers[l].roomCents<need(l)?tiers[l]:null;
  const at=d=>d.toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'});
  const moneyFor=l=>{const n=+status?.needs?.[l]||0,per=+status?.needs?.perRunCents,u=status?.accountUse;if(!n)return null;
   if(per&&n>per)return {...base,reason:'limit',text:`${name} cannot start: one run on its ${l} model reserves ${money(n)}, more than its maximum per session (${money(per)}). Raise "Maximum reserved USD per session" in Menu › Work routine.`,action:'open'};
   if(u&&+u.dailyUsed+n>+u.dailyCents){const d=new Date();d.setUTCHours(24,0,0,0);return {...base,reason:'limit',text:`The daily spending limit for all companions is reached: ${money(u.dailyUsed)} of ${money(u.dailyCents)} used today, and a run needs ${money(n)}. It resets ${at(d)} (midnight UTC), or raise it in Menu › Work routine.`,action:'open'};}
   if(u&&+u.monthlyUsed+n>+u.monthlyCents){const d=new Date();d.setUTCMonth(d.getUTCMonth()+1,1);d.setUTCHours(0,0,0,0);return {...base,reason:'limit',text:`The monthly spending limit for all companions is reached: ${money(u.monthlyUsed)} of ${money(u.monthlyCents)} used this month, and a run needs ${money(n)}. It resets ${at(d)} (the 1st, UTC), or raise it in Menu › Work routine.`,action:'open'};}
   return null;};
  const resumes=t=>t?.resumesAt?new Date(t.resumesAt).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'tomorrow';
  if(!status?.needs&&status?.accountRoomCents!=null&&+status.accountRoomCents<=0)return {...base,reason:'limit',text:`The spending limit for all companions is reached. Raise it in Menu › Work routine, or it resumes at the next UTC day or month.`,action:'open'};
  const capped=l=>{const t=capOf(l);return {...base,reason:'capped',text:`${name} has used its ${l} budget for now (${money(t.spentCents)} of ${money(t.capCents)} today). It resumes ${resumes(t)}, or raise the cap in Menu › Work routine.`,action:'open'};};
  if(by.ready?.length){const m=moneyFor(lvl(by.ready[0]));if(m)return m;}
  if(by.ready?.length&&by.ready.every(a=>self(a)&&capOf(lvl(a))))return capped(lvl(by.ready[0]));
  /* Ready work and nothing started for 3 minutes (the worker checks every minute): stuck. */
  if(by.ready?.length){const seen=(companionQ.readySince??=new Map());if(!seen.has(c.id))seen.set(c.id,Date.now());
   const quiet=Date.now()-Math.max(last,seen.get(c.id));if(quiet<3*60000)return null;
   return {...base,reason:'stuck',text:`${name} has ${by.ready.length} ready ${by.ready.length===1?'task':'tasks'} (next: "${what(by.ready[0])}") but nothing has started for ${Math.round(quiet/60000)} minutes. Check that migrations 030 and 031 are applied, or use Run now in its list.`,action:'open'};}
  companionQ.readySince?.delete(c.id);
  /* 038: nothing ready. The server plans the next step within a minute or two; idle is only for the
     reasons it cannot work through on its own. */
  const brief=doc.brief||{},aims=(doc.goals||[]).filter(g=>['objective','duty'].includes(g.kind)&&g.status==='active');
  const drive=runs.filter(r=>r.drive).sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at)))[0];
  if(brief.status!=='approved'&&brief.draft)return {...base,reason:'brief',text:`${name} drafted its Brief. Review and approve it, and it plans its own work from then on.`,action:'brief'};
  if(drive&&['failed'].includes(drive.state)&&Date.now()-Date.parse(drive.updated_at||drive.created_at)<6*3600000)
   return {...base,reason:'failed',text:`${name} could not plan its next step${drive.error?': '+String(drive.error).slice(0,200):''}. It tries again (up to 3 times); after that, check the worker.`,action:'open'};
  if(brief.status==='approved'&&!aims.length)return {...base,reason:'done',text:`${name} has reached all its objectives and has no duties. Add an objective or a duty in its Brief to give it more.`,action:'brief'};
  if(brief.status==='approved'&&aims.length){const m=moneyFor('deep');if(m)return m;}
  if(brief.status==='approved'&&aims.length&&capOf('deep'))return capped('deep');
  if(brief.status==='approved'&&brief.waiting&&(!drive||drive.id===brief.waiting.runId))return {...base,reason:'blocked',text:`${name} is waiting on you: ${String(brief.waiting.text||'everything left needs your input').slice(0,300)}`,action:'answer'};
  if(last&&Date.now()-last<idleMinutes()*60000)return null;
  /* What is in its list and why none of it can start (the next step is planned around these). */
  const parts=[by.failed?.length&&`${by.failed.length} whose last try failed`,by.held?.length&&`${by.held.length} on hold`,by.blocked?.length&&`${by.blocked.length} waiting on your answer`,by.later?.length&&`${by.later.length} not before a later time`,by.draft?.length&&`${by.draft.length} being drafted`,(by['no-note']?.length||0)+(by['no-activity']?.length||0)&&`${(by['no-note']?.length||0)+(by['no-activity']?.length||0)} missing a note or an activity`].filter(Boolean);
  if(by.failed?.length){const t=CompanionLife.lastTry(by.failed[0],runs);
   if(/^Budget cap reached/.test(t?.error||''))return moneyFor(lvl(by.failed[0]))||{...base,reason:'limit',text:`${name}'s last try at "${what(by.failed[0])}" was refused by a spending limit. There is room again: it starts by itself within a minute or two (or use Try again).`,action:'open'};return {...base,reason:'failed',text:`${name} has nothing ready: ${parts.join(', ')}. Next: "${what(by.failed[0])}"${t?.error?' failed with: '+String(t.error).slice(0,160):''}. Use Try again in its list, or edit the task first.`,action:'open'};}
  if(by.held?.length)return {...base,reason:'held',text:`${name} has nothing ready: ${parts.join(', ')}. Resume one in its list.`,action:'open'};
  if(by.blocked?.length)return {...base,reason:'blocked',text:`${name} has nothing ready: ${parts.join(', ')}.`,action:'answer'};
  if(parts.length)return {...base,reason:'waiting',text:`${name} has nothing ready: ${parts.join(', ')}.`,action:'open'};
  if(!last&&!drive)return null;
  return {...base,reason:'stuck',text:`${name} has nothing ready and has not ${brief.status==='approved'?'planned its next step':'drafted its Brief'} for ${idleMinutes()} minutes or more. Check that migration 038 is applied and the companion worker is drive-1 or later (Menu › Work routine shows it).`,action:'open'};}
 /* Moves an entry to now (rounded up to five minutes) in the companion's plan, then starts it. */
 async function startNow(item){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};
  const saved=await client.call({action:'plan_get',companionId:item.companionId}),doc=planDoc(saved.document),a=(doc.activities||[]).find(x=>x.id===item.entry.id);
  if(!a||a.status!=='planned'||String(a.result||'').trim())return {ok:false,reason:'That entry changed; check again.'};
  const status=await client.call({action:'work_status',companionId:item.companionId}).catch(()=>null),c=companionQ.list?.find(x=>x.id===item.companionId),now=zoneNow(c?.config?.timezone,status?.settings?.day_start||'00:00');
  const before={date:a.date,start:a.start},start=item.due?a.start:hhmm(Math.ceil((hm(now.time)+1)/5)*5);if(!item.due){a.date=now.date;a.start=start;}
  if(item.fix==='autorun')a.autoRun=true;
  const r=item.due&&item.fix!=='autorun'?{revision:saved.revision}:await client.call({action:'plan_save',companionId:item.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:doc});
  try{await client.call({action:'work_run',companionId:item.companionId,activityId:a.id,planningRevision:r.revision,requestId:crypto.randomUUID()});}
  catch(e){let back='';try{const cur=await client.call({action:'plan_get',companionId:item.companionId}),d2=planDoc(cur.document),x=(d2.activities||[]).find(y=>y.id===a.id);if(x&&x.date===a.date&&x.start===start){x.date=before.date;x.start=before.start;await client.call({action:'plan_save',companionId:item.companionId,requestId:crypto.randomUUID(),expectedRevision:cur.revision,document:d2});back=' It was put back at its time.';}}catch{}
   journal('action',`Could not start "${a.title}" of ${item.companion} now: ${e.message}.${back}`);return {ok:false,reason:`${item.companion} could not start it: ${e.message}.${back}`};}
  journal('action',item.due?`Started "${a.title}" of ${item.companion} (due at ${a.start})${item.fix==='autorun'?' and set it to run on its own from now on':''}`:`Moved "${a.title}" of ${item.companion} from ${before.date} ${before.start} to now (${a.date} ${start}) and started it`);
  companionQ.idle=companionQ.idle.filter(x=>x!==item);dataVersion++;UI.signal();return {ok:true};}
 /* The sign each companion carries: working, idle (and why), waiting on you, or about to work. */
 function companionState(c,doc,status,idle,questions){const runs=status?.runs||[],run=runs.find(r=>['queued','generating'].includes(r.state));
  if(run){const a=(doc.activities||[]).find(x=>x.id===run.activityId);const what=a&&(String(a.note||'').split('\n').map(x=>x.trim()).find(Boolean)||a.title);return {state:'working',label:'Working',activityId:a?.id||null,title:a?`Working on: ${what.slice(0,140)}`:run.drive==='answer'?'Improving your draft answer':run.drive==='next'?'Planning its next step':run.drive==='brief'?'Drafting its Brief':run.draftDay?'Drafting its plan':run.weekStart?'Drafting its week':'Working'};}
  if(!status)return {state:'unknown',label:'Unknown',title:'Spirit could not read its work status.'};
  if(idle){const map={paused:['paused','Paused'],offline:['offline','Offline'],routine:['paused','Routine off'],limit:['limit','Limit reached'],blocked:['waiting','Waiting on you'],review:['waiting','Waiting on you'],held:['paused','On hold'],stuck:['offline','Stuck'],failed:['offline','Last try failed'],brief:['waiting','Waiting on you'],done:['done','Done'],capped:['limit','Capped']};const [state,label]=map[idle.reason]||['idle','Idle'];
   return {state,label:state==='idle'?'Idle':label,title:idle.since+'. '+idle.text};}
  const blocking=questions.filter(q=>q.q.blocking).length;
  return {state:'active',label:'Active',title:`Worked in the last ${idleMinutes()} minutes or has an entry under way.`+(blocking?` ${blocking} blocking ${blocking===1?'question':'questions'} waiting on you.`:'')};}
 /* A run that ended waiting on you: your reply is written into the companion's plan as an answered
    question linked to that entry, so the companion reads it on its next run. Not blocking. */
 async function replyToRun(n,text,{files=[],links=[]}={}){const client=companionClient();if(!client)return {ok:false,reason:'Sign in through Settings › Cloud sync first.'};text=String(text||'').trim();if(!text)return {ok:false,reason:'Write your reply first.'};
  links=cleanLinks(links);let up=null;if(files.length){try{up=await uploadForAnswer(client,{companionId:n.companionId,q:{activityIds:[n.activityId]}},files);}catch(e){return {ok:false,reason:e.message};}}
  for(let attempt=0;attempt<2;attempt++){const saved=await client.call({action:'plan_get',companionId:n.companionId}),doc=planDoc(saved.document);
   if(!(doc.activities||[]).some(a=>a.id===n.activityId))return {ok:false,reason:'That entry is no longer in the plan.'};
   const ask=(String(n.handover||n.summary).split('\n').map(x=>x.trim()).find(Boolean)||'What do you need from me?').slice(0,180);
   const att=attachToEntry(doc,up,links,'your reply about '+n.what);
   const rq={id:crypto.randomUUID(),title:('About '+n.what.slice(0,120)+': '+ask).slice(0,200),kind:'owner',status:'validated',blocking:false,activityIds:[n.activityId],goalIds:[],proposedAnswer:'',answer:[text,...att].join('\n\n'),basis:`Asked through AI run ${n.runId}, which ended waiting for the owner. Answered and validated by the owner through Spirit.`};
   doc.questions=[...(doc.questions||[]),rq];continueAfterAnswer(doc,n.companionId,{entryId:n.activityId,q:rq,answer:rq.answer});addSeen(doc,n.runId);
   try{await client.call({action:'plan_save',companionId:n.companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});}
   catch(e){if(attempt===0&&/changed on another device|revision/i.test(e.message))continue;return {ok:false,reason:e.message};}
   (mem.later??={})['seen:'+n.runId]=Date.now()+30*864e5;remember();journal('action',`Replied to ${n.companion} about ${n.what}${up?.files.length?`, ${up.files.length} ${up.files.length===1?'document':'documents'}`:''}${links.length?`, ${links.length} ${links.length===1?'link':'links'}`:''}`);
   companionQ.needs=companionQ.needs.filter(x=>x!==n);dataVersion++;UI.signal();return {ok:true};}
  return {ok:false,reason:'The plan kept changing; try again.'};}
 /* What the owner has dealt with (a result seen, a drafted plan declined) is kept in the companion's
    plan, so it is gone from Spirit on every device. */
 const seenRow=(runId,kind)=>({id:runId,title:kind==='declined'?'Declined':'Seen',kind,at:new Date().toISOString()});
 function addSeen(doc,runId,kind='seen'){doc.seen=[...(doc.seen||[]).filter(x=>x.id!==runId),seenRow(runId,kind)].slice(-500);}
 async function rememberSeen(companionId,runId,kind='seen'){const client=companionClient();if(!client)return false;
  for(let attempt=0;attempt<3;attempt++){const saved=await client.call({action:'plan_get',companionId}),doc=planDoc(saved.document);if((doc.seen||[]).some(x=>x.id===runId))return true;addSeen(doc,runId,kind);
   try{const r=await client.call({action:'plan_save',companionId,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:doc});companionQ.docs.set(companionId,{doc,revision:r.revision});return true;}
   catch(e){if(!/changed on another device|revision/i.test(e.message))throw e;}}return false;}
 function markSeen(r){(mem.later??={})['seen:'+r.runId]=Date.now()+30*864e5;remember();companionQ.results=companionQ.results.filter(x=>x!==r);companionQ.needs=companionQ.needs.filter(x=>x!==r);dataVersion++;UI.signal();
  rememberSeen(r.companionId,r.runId).catch(e=>console.info('Spirit could not keep "seen" for every device',e.message));}
 function declineReview(r){companionQ.reviews=companionQ.reviews.filter(x=>x!==r);dataVersion++;UI.signal();journal('action',`Declined ${r.title.replace(/^\S+ drafted /,r.companion+'\'s drafted ')}`);
  return rememberSeen(r.companionId,r.runId,'declined');}
 function readRun(r){const client=companionClient();stage2OpenReader({title:r.document?`${r.companion} · ${r.document.title||'Document'}`:`${r.companion} · ${r.what}`,text:r.document?r.document.markdown:r.summary+(r.handover?'\n\n---\n\n**Next:** '+r.handover:''),share:client?(name,text)=>stage2CompanionShareLink(client,{companionId:r.companionId,activityId:r.activityId},name,text):null});}
 /* Questions and documents a companion returned with its entry work become plan records, once each:
    questions start open and non-blocking (you decide blocking), linked to the entry; a document
    becomes a draft version of the work product with its title (made if needed), linked to the
    entry when it has none. Applied only while none of the companion's runs is under way, so a
    running entry's result is never dropped by a plan change. */
 async function applyRunOutputs(client,c,saved,status){const runs=status?.runs||[];if(runs.some(r=>['queued','generating'].includes(r.state)))return null;
  const doc=planDoc(structuredClone(saved.document)),acts=new Set((doc.activities||[]).map(a=>a.id));doc.products??=[];doc.productVersions??=[];let qn=0,dn=0,tn=0;const notes=[];
  for(const r of runs){if(!r.activityId||!['completed','waiting_for_owner','partial'].includes(r.state)||!acts.has(r.activityId))continue;const k=r.checkpoint||{};
   /* The record of what was done when: the run's start and end on the task. A run whose result could
      not be saved (the plan changed while it ran) gets its summary written here, so the task leaves the list. */
   const ta=doc.activities.find(x=>x.id===r.activityId);
   if(ta&&!ta.taskDraft&&!ta.ended&&(!ta.attemptAt||String(r.created_at||'')>=ta.attemptAt)&&!k.taskDraft?.note){ta.began=r.created_at||'';ta.ended=r.updated_at||'';tn++;if(!String(ta.result||'').trim()&&String(k.summary||'').trim())ta.result='AI run '+r.id+'\n'+String(k.summary).trim().slice(0,20000);}
   if(Array.isArray(k.questions)&&k.questions.length&&!doc.questions.some(q=>q.sourceRunId===r.id)){
    for(const x of k.questions.slice(0,3)){const title=String(x?.question||'').trim().slice(0,200);if(!title)continue;
     if(doc.questions.some(q=>OPEN_Q.includes(q.status)&&q.title.trim().toLowerCase()===title.toLowerCase()))continue;
     doc.questions.push({id:crypto.randomUUID(),title,kind:x.canInvestigate?'investigable':'owner',status:'open',blocking:false,activityIds:[r.activityId],goalIds:[],proposedAnswer:'',answer:'',basis:[String(x.why||'').trim().slice(0,1500),`(Asked by AI run ${r.id}.)`].filter(Boolean).join(' '),sourceRunId:r.id});qn++;}}
   const md=String(k.document?.markdown||'').trim();
   if(md&&!doc.productVersions.some(v=>v.sourceRunId===r.id+':document')){const title=(String(k.document.title||'').trim()||'Document').slice(0,200);
    let p=doc.products.find(x=>x.id===ta?.productId);const vid=crypto.randomUUID();
    if(!p){p={id:crypto.randomUUID(),title,currentVersionId:vid,readyVersionId:''};doc.products.push(p);}else{p.currentVersionId=vid;p.readyVersionId='';}
    doc.productVersions.push({id:vid,productId:p.id,title:'Written by AI run',stage:'draft',content:md,changes:'',openIssues:'',sourceActivityId:r.activityId,sourceRunId:r.id+':document',createdAt:new Date().toISOString()});
    const a=doc.activities.find(x=>x.id===r.activityId);if(a&&!a.productId)Object.assign(a,{productId:p.id,baseVersionId:vid,productStage:'reference',critiqueVersionId:''});
    dn++;notes.push(title);}}
  /* 038: follow-ups, questions and documents are applied by the server when a run ends; this only
     catches runs that ended before the server did it. */
  const fnotes=[];
  if(!qn&&!dn&&!tn&&!fnotes.length)return null;
  const next=await client.call({action:'plan_save',companionId:c.id,requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:CompanionLife.normalize(doc)});
  const name=c.config?.name||'Companion';if(qn||dn)journal('action',`Added from ${name}'s work: ${[qn?`${qn} ${qn===1?'question':'questions'} (not blocking)`:'',dn?`${dn===1?'the document':dn+' documents'} "${notes.join('", "')}"`:''].filter(Boolean).join(' and ')}`);
  return next;}
 function idleLater(item){(mem.later??={})['idle:'+item.companionId]=Date.now()+2*3600000;remember();companionQ.idle=companionQ.idle.filter(x=>x!==item);dataVersion++;UI.signal();}
 /* ── notes to be continued ──────────────────────────────────────────────────
    A note (quick or long) that holds "[to be continued]" gets a writing slot: Spirit adds it in the
    first free gap of 15 minutes or more in the next 7 days (between the writing hours in Settings),
    tagged as added by Spirit. What is written in the slot (its note or its longer notes) is moved
    into the original entry's longer notes, where the marker was, once the slot is confirmed; the
    slot keeps a one-line pointer. Finishing the original directly drops an empty planned slot. */
 const TBC=/\[\s*(?:to be continued|tbc)\s*\]|\bto be continued\s*(?:\.{3}|…)/i;
 const logKeys=()=>Object.keys(repo().active?.data||{}).filter(k=>/^log:\d{4}-\d{2}-\d{2}$/.test(k));
 const POINTER=/^Continued the note on .* from \d{4}-\d{2}-\d{2}\.$/;
 function openNotes(){const out=[],from=addDays(today(),-120),tax=taxonomy();
  for(const k of logKeys()){if(k.slice(4)<from)continue;const rows=repo().read(k);
   for(const e of rows||[])if(!e?.continues&&(TBC.test(e?.note||'')||TBC.test(e?.longNote||'')))out.push({date:k.slice(4),id:e.id,activityId:e.activityId,label:label(tax,e.activityId)});}
  return out.sort((a,b)=>a.date.localeCompare(b.date));}
 function slotsFor(origId){const out=[];for(const k of logKeys()){const rows=repo().read(k);for(const e of rows||[])if(e?.continues?.id===origId)out.push({date:k.slice(4),e});}return out;}
 const hm=t=>{const [h,m]=String(t).split(':').map(Number);return h*60+m;};
 /* Free gaps of a day, in the day's minutes (from the day start, past midnight counting on), inside [from,to] and after now for today. */
 /* Free time of a day between two clock times. claims: times claimed but not written yet count as taken
    (pendingClaims); rows: the day as it would be, instead of as it is. */
 function freeGaps(date,fromT,toT,{claims=false,rows=null}={}){const ds=dayStartMin(),lm=t=>{const v=hm(t);return v<ds?v+1440:v;};let lo=lm(fromT),hi=lm(toT);if(hi<=lo)hi+=1440;hi=Math.min(hi,ds+1440);
  if(date===today())lo=Math.max(lo,nowMin()+5);const busy=[...planOf(PersonalOSKernel.timeOrder(rows||log(date),dayStart())).filter(r=>r.endMin>r.startMin).map(r=>[r.startMin,r.endMin]),...(claims?pendingClaims(date).map(c=>[c.start,c.end]):[])].sort((a,b)=>a[0]-b[0]);
  const gaps=[];let t=lo;for(const [s,e] of busy){if(e<=t)continue;if(s>=hi)break;if(s-t>0)gaps.push([t,Math.min(s,hi)]);t=Math.max(t,e);}if(hi>t)gaps.push([t,hi]);return gaps;}
 function placeSlot(date,note,start,minutes,{auto=false}={}){const s=mem.settings,activityId=choosable(taxonomy(),s.writingActivity)?s.writingActivity:note.activityId;
  const entry={id:uuidFrom('continue|'+note.id+'|'+date+'|'+start),activityId,durationMin:minutes,requestedDurationMin:minutes,startTime:toTime(start),locked:false,pending:true,note:'',cost:null,loggedAt:new Date().toISOString(),spiritAdded:true,continues:{id:note.id,date:note.date}};
  if(auto)entry.spiritMade=madeOf(entry);
  const r=placeEntry(date,entry,start,[],{});if(!r.ok)return false;
  journal('action',`Added without asking: ${fmtDur(minutes)} ${whenOf(date,start)} to finish your note on ${note.label} from ${note.date}`);return true;}
 /* Each open note without a planned slot gets one, at most two new slots a day. */
 function scheduleWriting(){if(!mem||!ready()||mem.settings.continueNotes===false)return 0;const s=mem.settings,len=s.writingMinutes||15,from=s.writingFrom||'08:00',to=s.writingTo||'22:00',perDay={};let n=0;
  for(const note of openNotes()){if(slotsFor(note.id).some(x=>x.e.pending))continue;
   for(let i=0;i<HORIZON;i++){const date=addDays(today(),i);if((perDay[date]||0)>=2)continue;const g=freeGaps(date,from,to,{claims:true}).find(([a,b])=>b-a>=Math.max(15,len));
    if(g&&placeSlot(date,note,g[0],len,{auto:true})){perDay[date]=(perDay[date]||0)+1;n++;break;}}}
  if(n){dataVersion++;UI.signal();}return n;}
 /* "Add 3 of my writing between 7pm and 9pm, 20 minutes each" (today, or tomorrow when said). */
 function writingIntent(q){const s=String(q||'').toLowerCase();if(!/\bwrit|\bnotes?\b|to be continued/.test(s)||!/\bbetween\b/.test(s))return null;
  const T='(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?',m=s.match(new RegExp('between\\s+'+T+'\\s*(?:and|-|to)\\s*'+T));if(!m)return null;
  const tm=(h,mi,ap,fb)=>{h=+h;mi=+(mi||0);ap=ap||fb;if(ap==='pm'&&h<12)h+=12;if(ap==='am'&&h===12)h=0;return toTime(h*60+mi);};
  const n=+(s.match(/\b(?:add|plan|schedule|put|give me)\s+(\d+)/)?.[1]||s.match(/(\d+)\s+(?:slots?|of|blocks?|sessions?)/)?.[1]||1),min=+(s.match(/(\d+)\s*(?:min|minutes?)\b/)?.[1]||mem.settings.writingMinutes||15);
  return {date:/\btomorrow\b/.test(s)?addDays(today(),1):today(),from:tm(m[1],m[2],m[3],m[6]),to:tm(m[4],m[5],m[6],m[3]),n:Math.min(n,8),minutes:Math.max(5,Math.min(min,240))};}
 function writingInWindow({date,from,to,n,minutes}){const notes=openNotes().filter(x=>!slotsFor(x.id).some(s=>s.e.pending&&s.date===date)),placed=[];
  for(const note of notes){if(placed.length>=n)break;const g=freeGaps(date,from,to).find(([a,b])=>b-a>=minutes);if(!g)break;if(placeSlot(date,note,g[0],minutes))placed.push(note);}
  if(placed.length){dataVersion++;UI.signal();}return {placed,open:notes.length};}
 /* Moves what was written in a confirmed slot into the original, and drops slots no longer needed. */
 function settleWriting(){if(!mem||!ready())return 0;let n=0;const snap=Object.fromEntries(logKeys().map(k=>[k,repo().read(k)])),find=id=>{for(const [k,rows] of Object.entries(snap))if(/^log:/.test(k)){const i=(rows||[]).findIndex(e=>e?.id===id);if(i>=0)return {key:k,rows,i};}return null;};
  for(const [k,rows] of Object.entries(snap)){if(!/^log:/.test(k))continue;
   for(const slot of rows||[]){const c=slot?.continues;if(!c||c.kept)continue;const text=[slot.note,slot.longNote].map(x=>String(x||'').trim()).filter(x=>x&&!POINTER.test(x)).join('\n\n');
    const orig=find(c.id);
    if(slot.pending){if(!text&&orig&&!TBC.test(orig.rows[orig.i].note||'')&&!TBC.test(orig.rows[orig.i].longNote||'')&&k.slice(4)>=today()){const cur=log(k.slice(4));repo().commit({[k]:cur.filter(e=>e.id!==slot.id)});journal('action',`Removed the writing slot ${whenOf(k.slice(4),PersonalOSKernel.minuteOfLogicalDay(slot.startTime,dayStartMin()))}: the note is finished`);n++;}continue;}
    if(!text||!orig)continue;
    const o=orig.rows[orig.i],tax=taxonomy(),stamp=`(continued ${k.slice(4)})`,where=TBC.test(o.longNote||'')?'longNote':TBC.test(o.note||'')&&!o.longNote?'note':'longNote';
    const before={orig:{key:orig.key,id:o.id,note:o.note??null,longNote:o.longNote??null},slot:{key:k,id:slot.id,note:slot.note??null,longNote:slot.longNote??null}};
    const add=stamp+'\n'+text,base=String(o[where]||''),merged=TBC.test(base)?base.replace(TBC,add):(base?base+'\n\n':'')+add;
    const nextOrig=log(orig.key.slice(4)).map(e=>e.id===o.id?{...e,[where]:merged}:e);
    const pointer=`Continued the note on ${label(tax,o.activityId)} from ${orig.key.slice(4)}.`;
    const updates={[orig.key]:nextOrig};const slotRows=(orig.key===k?nextOrig:log(k.slice(4))).map(e=>e.id===slot.id?{...e,note:pointer,longNote:null}:e);updates[k]=slotRows;
    repo().commit(updates);const undoId=crypto.randomUUID().slice(0,8);mem.undos[undoId]={at:Date.now(),kind:'continue',before};remember();
    journal('action',`Moved what you wrote ${whenOf(k.slice(4),PersonalOSKernel.minuteOfLogicalDay(slot.startTime,dayStartMin()))} into your note on ${label(tax,o.activityId)} from ${orig.key.slice(4)}`,{undo:undoId});n++;}}
  if(n){dataVersion++;UI.signal();}return n;}
 function undoContinue(id){const u=mem.undos[id];if(!u||u.kind!=='continue'||u.undone)return false;const ups={};
  for(const b of [u.before.orig,u.before.slot]){const date=b.key.slice(4),rows=ups[b.key]||log(date);ups[b.key]=rows.map(e=>e.id===b.id?{...e,note:b.note,longNote:b.longNote,...(b===u.before.slot?{continues:{...e.continues,kept:true}}:{})}:e);}
  repo().commit(ups);u.undone=true;remember();journal('action','Put the written text back in its writing slot; it stays there');return true;}
 /* ── time with Spirit is logged as "With Spirit" entries ───────────────────
    Counted on this device: the Spirit tab while it is open and used, and the day strip when
    touched. Ends 5 minutes after the last sign of use (or on leaving); under 2 minutes is not
    logged; the entry is written into the day it started in, and the day makes room for it. */
 const IDLE=5*60000;let session=null,lastInput=0,stripRequest=null;
 /* Quick notes (v0.9.88): from the ✎ beside Spirit's pill, a note goes straight into the With Spirit
    log, stacked over time like a relationship's notes: a dated block "[day HH:MM]", newest last, in
    node-notes. Read there (History, Taxonomy) or under the ✎. No entry, activity or time to choose.
    If there is no Relationships › With Spirit yet, it is made under Relationships. */
 function quickNotes(){const id=withSpiritId(),text=id?repo().read('node-notes')?.[id]?.text||'':'';return {id,items:RelationshipEntryNotes.sections(text).reverse()};}
 function withSpiritEnsured(){const id=withSpiritId();if(id)return {ok:true,id};const tree=structuredClone(repo().read('taxonomy')||[]),rel=tree.find(n=>!n.archived&&(n.bucket==='rel'||/^relationship/i.test(String(n.label||''))));
  if(!rel)return {ok:false,reason:'There is no Relationships bucket to put "With Spirit" under.'};const node={id:crypto.randomUUID(),label:'With Spirit',bucket:rel.bucket||'rel',color:rel.color||'#888888',level:1,archived:false,children:[]};
  (rel.children??=[]).push(node);repo().commit({taxonomy:tree});journal('action','Activity created for quick notes: Relationships › With Spirit');return {ok:true,id:node.id};}
 function addQuickNote(text){text=String(text??'').trim();if(!text)return {ok:false,reason:'Write something first.'};const w=withSpiritEnsured();if(!w.ok)return w;
  const now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),notes=structuredClone(repo().read('node-notes')||{}),cur=notes[w.id]||{};
  notes[w.id]={...cur,text:[String(cur.text||'').trimEnd(),'['+today()+' '+time+']\n'+text].filter(Boolean).join('\n\n'),updatedAt:now.toISOString()};
  repo().commit({'node-notes':notes});journal('action','Quick note added to With Spirit');UI.signal?.();return {ok:true,id:w.id};}
 function withSpiritId(){const tax=taxonomy();let any=null;for(const r of tax.values()){if(r.archived||String(r.label).trim().toLowerCase()!=='with spirit')continue;if(String(r.path[0]||'').toLowerCase().startsWith('relationship'))return r.id;any??=r.id;}return any;}
 function touchSession(kind='input'){if(!mem||!ready())return;const now=Date.now();if(kind==='input')lastInput=now;
  if(session&&now-session.last>IDLE){endSession();}
  if(!session)session={start:now,last:now};else session.last=now;mem.session=session;}
 function endSession(){const s=session;session=null;mem.session=null;remember();if(!s)return null;return logSession(s.start,s.last);}
 /* A session that would cut into a locked entry is held, and the day's pill asks (v0.9.84). */
 function logSession(startMs,endMs,{force=false}={}){const activityId=withSpiritId();if(!activityId)return {ok:false,reason:'No Relationships › With Spirit category'};
  const ds=dayStart(),dsMin=toMin(ds),a=new Date(startMs),b=new Date(endMs),date=PersonalOSKernel.deviceLogicalToday(ds,a);
  const clock=d=>d.getHours()*60+d.getMinutes(),start=PersonalOSKernel.minuteOfLogicalDay(toTime(clock(a)),dsMin);
  let end=start+Math.round((endMs-startMs)/60000);end=Math.min(end,dsMin+1440);
  const entry={id:crypto.randomUUID(),activityId,note:null,cost:null,loggedAt:new Date().toISOString(),spiritSession:true};
  const next=PersonalOSKernel.carveSession(log(date),ds,start,end,entry,()=>crypto.randomUUID());if(!next)return {ok:false,reason:'Shorter than 2 minutes'};
  const hit=force?[]:PersonalOSKernel.lockedChanges(log(date),next,ds);
  if(hit.length){const tax=taxonomy(),key=date+'|'+start;(mem.heldSessions??={})[key]={date,start,end,startMs,endMs,names:hit.map(x=>label(tax,x.activityId))};remember();UI.signal?.();
   journal('action',`Held ${fmtDur(end-start)} With Spirit ${whenOf(date,start)}: it falls in ${hit.map(x=>label(tax,x.activityId)).join(', ')}, which is locked; asking you first`);return {ok:false,held:key};}
  const index=repo().read('log-index'),updates={['log:'+date]:next};if(Array.isArray(index)&&!index.includes(date))updates['log-index']=[...index,date].sort();
  const before=new Set(log(date).map(e=>e.id)),split=next.filter(e=>e.continuedFrom&&!before.has(e.id)).map(e=>label(taxonomy(),e.activityId));
  repo().commit(updates);journal('action',`Logged ${fmtDur(end-start)} With Spirit ${whenOf(date,start)}`+(split.length?`, splitting ${split.join(', ')} around it`:''),{minutes:end-start});return {ok:true,date,start,end};}
 function settleHeldSession(key,logIt){const h=mem.heldSessions?.[key];if(!h)return {ok:false,reason:'That session is no longer waiting.'};delete mem.heldSessions[key];remember();
  if(!logIt){journal('action',`Did not log ${fmtDur(h.end-h.start)} With Spirit ${whenOf(h.date,h.start)}, to keep ${h.names.join(', ')} as locked`);return {ok:true};}
  return logSession(h.startMs,h.endMs,{force:true});}
 function sessionHeartbeat(){if(!session&&!(stage2Workspaces?.isActive?.('spirit')))return;const now=Date.now();
  const watching=document.visibilityState==='visible'&&stage2Workspaces.isActive('spirit')&&now-lastInput<IDLE;
  if(watching){touchSession('heartbeat');remember();}else if(session&&now-session.last>IDLE)endSession();}
 function listenForSessions(){const inSpirit=e=>e.target?.closest?.('.sp-shell, section.sp-day');
  for(const type of ['pointerdown','keydown','input','wheel'])document.addEventListener(type,e=>{if(inSpirit(e))touchSession('input');},{capture:true,passive:true});
  setInterval(sessionHeartbeat,30000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&session){session.last=Math.min(Date.now(),session.last+30000);remember();}});
  /* A session left open when the page closed is finished on the next start. */
  if(mem.session&&Date.now()-mem.session.last>IDLE){session=mem.session;endSession();}else session=mem.session||null;}

 /* ── ↻ Recurring events, brought into Spirit's rules ───────────────────────
    Each recurring event gets a Spirit rule with the same repeat pattern (same id on every device,
    so two devices never create two copies). While the event still exists in ↻ Recurring, the app
    keeps adding its entries and the Spirit rule stays quiet; once it is deleted there, the rule
    takes over. Nothing already in the calendar is changed. Copied once; deleting the Spirit copy
    is respected. */
 const recurringRules=()=>{const r=repo().read('recur-rules');return Array.isArray(r)?r:[];};
 function recurringVerdicts(){return [mem.decisions.suggestions,...Object.values(mem.peerDecisions||{}).map(d=>d?.suggestions||{})];}
 function describeRecurring(rec,tax=taxonomy()){let pattern='';try{pattern=zn(rec);}catch{pattern='Repeats';}return `${label(tax,rec.activityId)}: ${pattern}${rec.durationMin?' for '+fmtDur(rec.durationMin):''}`;}
 function importRecurring(){if(!mem||!ready())return 0;const tax=taxonomy(),verdicts=recurringVerdicts(),now=new Date().toISOString();let n=0;
  for(const rec of recurringRules()){if(!rec?.id||!rec.activityId)continue;const key='recur:'+rec.id;if(verdicts.some(v=>v?.[key]))continue;
   const id=uuidFrom('recur|'+rec.id);
   if(!mem.rules[id]){const recurrence={unit:rec.unit,interval:rec.interval||1,weekdays:rec.weekdays||[],monthDays:rec.monthDays||[],monthOccurrences:rec.monthOccurrences||[],quarterDays:rec.quarterDays||[],startDate:rec.startDate,endDate:rec.endDate||null,exceptions:rec.exceptions||{}};
    mem.rules[id]={id,text:describeRecurring(rec,tax),kind:'schedule',activityId:rec.activityId,start:rec.startTimeStr||'',minutes:Number.isInteger(rec.durationMin)&&rec.durationMin>=5?rec.durationMin:null,
     days:rec.unit==='week'&&(rec.weekdays||[]).length?[...rec.weekdays].sort():[0,1,2,3,4,5,6],recurrence,origin:'recurring',recurId:rec.id,active:true,createdAt:now,updatedAt:now};n++;}
   mem.decisions.suggestions[key]={verdict:'imported',at:now};}
  if(n||recurringRules().some(r=>!mem.decisions.suggestions['recur:'+r.id])){dataVersion++;remember();}if(n)journal('action',`Copied ${n} ↻ Recurring ${n===1?'event':'events'} into your rules`);return n;}
 /* A rule copied from an event that is still in ↻ Recurring stays quiet: Recurring already adds those entries. */
 const stillRecurring=r=>!!r.recurId&&recurringRules().some(x=>x.id===r.recurId);
 /* ↻ Recurring has no button any more: an event that has been copied into a rule (or turned down
    as one) is taken out of it, so the rule takes over. Entries it already placed stay where they are.
    The events taken out are kept in the journal entry, so they can be restored. */
 function retireRecurring(){if(!mem||!ready())return 0;const verdicts=recurringVerdicts(),recs=recurringRules();
  const done=recs.filter(rec=>rec?.id&&verdicts.some(v=>v?.['recur:'+rec.id]));if(!done.length)return 0;
  try{ne().set('recur-rules',recs.filter(r=>!done.includes(r)));}catch(e){console.info('Spirit could not retire recurring events',e.message);return 0;}
  journal('action',`Took ${done.length} ${done.length===1?'event':'events'} out of ↻ Recurring; ${done.length===1?'its rule now proposes it':'their rules now propose them'}`,{recurring:done});return done.length;}

 /* ── things worth knowing right now (deterministic, no model needed) ────── */
 function nudges(){const out=[],date=today(),now=nowMin(),tax=taxonomy(),rows=planOf(log(date));
  for(const p of analyze(date))if(p.p>=0.75&&p.n>=4&&p.end+45<now&&!rows.some(r=>r.entry.activityId===p.activityId&&!r.entry.pending&&Math.abs(r.startMin-p.start)<=180))
   out.push({kind:'usual',text:`You usually do ${p.label} around ${toTime(p.start)} on ${p.scope}; nothing logged for it yet today.`});
  let stale=0;for(let k=1;k<=14;k++)stale+=log(addDays(date,-k)).filter(e=>e.pending).length;
  if(stale)out.push({kind:'stale',text:`${stale} planned ${stale===1?'entry':'entries'} from the last two weeks ${stale===1?'was':'were'} never reconciled, so ${stale===1?'it does':'they do'} not count in Analytics.`});
  for(const g of graduationCandidates().slice(0,3))out.push({kind:'graduate',grad:g,text:`${g.label} at ${toTime(g.start)} ${/day/.test(dayList(g.weekdays))?dayList(g.weekdays).replace(/^(weekdays|weekends)$/,'on $1'):'on '+dayList(g.weekdays)} has held for weeks (${Math.round(g.p*100)}%+). Make it a ↻ recurring rule?`});
  return out;}

 /* ── what the spirit can read: compact summaries for the model ─────────── */
 function dayView(date){const tax=taxonomy();return planOf(log(date)).map(r=>({id:r.entry.id,time:toTime(r.startMin)+'–'+toTime(r.endMin),activity:label(tax,r.entry.activityId),path:fullPath(tax,r.entry.activityId),minutes:(r.endMin-r.startMin),status:r.entry.pending?'planned':'done',...(r.entry.locked?{locked:true}:{}),...(r.entry.note?{note:String(r.entry.note).slice(0,200)}:{}),...(typeof r.entry.cost==='number'&&r.entry.cost?{cost:r.entry.cost}:{}),...(r.entry.spiritKey?{by:'spirit'}:{})}));}
 function summarize(start,end){const tax=taxonomy(),leaf=new Map(),top=new Map();let logged=0,minutes=0,cost=0,planned=0;
  for(let d=start;d<=end;d=addDays(d,1)){const rows=log(d);if(rows.some(e=>!e.pending))logged++;for(const e of rows){if(e.pending){planned++;continue;}const m=Number(e.durationMin)||0;minutes+=m;if(typeof e.cost==='number')cost+=e.cost;leaf.set(e.activityId,(leaf.get(e.activityId)||0)+m);const t=topOf(tax,e.activityId);top.set(t,(top.get(t)||0)+m);}}
  const list=m=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,15).map(([id,m])=>({activity:fullPath(tax,id),time:fmtDur(m),minutes:m}));
  return {period:start+' → '+end,daysWithLogs:logged,totalLogged:fmtDur(minutes),expenses:Math.round(cost*100)/100,unreconciledPlanned:planned,byCategory:list(top),byActivity:list(leaf)};}
 function briefing(){const date=today(),rows=dayView(date);
  const yesterday=summarize(addDays(date,-1),addDays(date,-1)),week=summarize(addDays(date,-7),addDays(date,-1));
  const pats=analyze(date).filter(p=>p.n>=settings().minOccurrences&&p.p>=0.45).slice(0,10);
  const goals=(repo().read('goals-v1')?.nodes||[]).filter(n=>n.status!=='archived'&&(n.level==='quarterly'||n.level==='annual')).slice(0,12);
  const lines=[`Now: ${new Date().toLocaleString('en-US',{weekday:'long',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})} · logical day ${date} (days start at ${dayStart()})`,
   `Today (${rows.length} entries): `+(rows.map(r=>`${r.time} ${r.activity} [${r.status}${r.by?', spirit':''}]`).join('; ')||'nothing yet'),
   `Yesterday: ${yesterday.totalLogged} logged; `+yesterday.byCategory.slice(0,5).map(c=>c.activity+' '+c.time).join(', '),
   `Last 7 days (${week.daysWithLogs} logged days): `+week.byCategory.slice(0,6).map(c=>c.activity+' '+c.time).join(', ')+(week.expenses?` · expenses ${week.expenses}`:''),
   `Your day rules: `+(rulesList().filter(r=>r.active!==false).map(r=>r.text+(r.kind==='judgment'?' (judgment)':'')).slice(0,15).join(' | ')||'none yet'),
   `Rule proposals for today: `+((dayInfo(date)?.proposals||[]).map(p=>p.startTime+' '+p.label).join('; ')||'none'),
   `Usual for today: `+(pats.map(p=>`${toTime(p.start)} ${p.label} ${Math.round(p.p*100)}%`).join('; ')||'no stable patterns yet'),
   `Nudges: `+(nudges().map(n=>n.text).join(' | ')||'none'),
   goals.length?`Goals: `+goals.map(g=>`[${g.period||g.level}] ${g.title}`).join('; '):''];
  return lines.filter(Boolean).join('\n');}

 /* ── the OS manual (what the spirit knows about the OS itself) ─────────── */
 const MANUAL={
  'daily schedule':'The Daily schedule is a single ordered list of entries per day. A day begins at the day start time (Settings, default 06:30); anything before it belongs to the previous day. Each entry starts when the previous one ends, unless it has a requested start time. Locked (🔒) entries are fixed anchors: unlocked entries are squeezed to fit before the next locked one, and the OS shows "Adjusted to fit" notices when that happens. You cannot save a change that pushes a locked entry off its time or makes two locked entries overlap. Spirit never moves, cuts, lengthens or removes a locked entry without asking you first, even for rules set to add without asking; time spent with Spirit during a locked entry is held until you say whether to log it there. A rule can add its entries locked ("Add them locked" in its form).',
  'planned entries':'Entries in the future are planned ("Planned, not yet reconciled"). Planned entries do not count in Analytics or Review until they are reconciled, which happens when the time passes and you confirm them. Spirit preloads are ordinary planned entries, so they behave exactly like ones you add yourself.',
  'recurring':'Repeating activities are Spirit day rules (Spirit › Rules). The old ↻ Recurring list was copied into rules and is no longer shown. A rule can be tagged "add without asking" so its entries are written into the next 6 months directly; otherwise each one is a proposal to accept, shown on its day up to 6 months ahead. Calendar events whose activity Spirit knows are added the same way, 6 months ahead. Entries Spirit added by itself and you have not changed follow their rule or calendar event when it changes (locked ones too); entries you changed are left alone.',
  'taxonomy':'Taxonomy is the tree of activities. Every entry points at one activity node; nodes have colors and belong to a bucket (Work, Relationships, Self). Archiving keeps history but hides the node from new entries. Analytics rolls time up the tree.',
  'views':'The schedule toolbar switches between Today, Upcoming, Calendar, Analytics, Taxonomy and Metrics. Ctrl+Z and Ctrl+Y undo and redo schedule and taxonomy edits. The Settings button at the top holds the day start, Cloud sync, Data & migration and the sound test. Other calendars are read by Spirit (Spirit › Rules › Calendars).',
  'metrics':'Metrics are numbers you track per day alongside time: counts (for example, how many times something happened) or values (for example, a daily measurement). Definitions live in the metrics taxonomy; observations are stored per date.',
  'anchors and focus':'Anchor rules check timing constraints, for example "Lunch: not after 14:00" for chosen activities. Daily focus is a per-day checklist whose items can tick themselves when a linked activity or bucket is logged.',
  'budget and expenses':'Entries can carry a cost and itemized expenses in expense categories. Budgets are set per period (for example Nov 1–15) with optional per-category allocations; the budget bar shows spend against the period. From Nov 16–30 2026 on, when a half month ends, what it was over (+) or under (−) its budget counts in the next half\'s spend as one line, "Carried from …", worked out from the record (never stored, never edited) and rolling from half to half.',
  'places and trips':'Places, stays (a place over a date range, shown with ✈) and visits (a place on a date, optionally linked to the entries that happened there) record where your time was spent.',
  'goals':'Goals & reflections holds a compass (direction and timeline), goals by level (annual, quarterly) and bucket (Work, Relationships, Self), each with a status, plus written reflections.',
  'review':'Review produces period reviews (start → end) from your logged time: totals per activity and category, logged days, and notes for the period.',
  'companions':'Companions are AI assistants that run on your sync server, not on this device. Each has matters, tasks, questions and memories, a work routine run by a server worker, and optional notifications. They need Cloud sync sign-in. The spirit never talks to them on its own: you choose what to send, to which companion, and confirm it.',
  'sync and data':'Everything is saved locally first (IndexedDB) and works offline. Settings › Cloud sync pushes changes to your backend when signed in. Settings › Data & migration exports or imports a portable backup. Some preferences are per device.',
  'spirit':'The spirit lives on this device. It learns what you usually do at each time by counting your logged days (recent weeks count more; empty days are ignored), preloads those as planned entries only into free gaps, learns from entries you delete (three dismissals in four weeks mutes a pattern), suggests turning stable habits into ↻ recurring rules, and answers questions using a local model: Ollama or LM Studio on your computer, or a small model running in this browser. What it learns (dismissals, mutes and its daily ledger) and its thresholds sync across your devices and are included in backups; model choices, auto-planning and conversations stay on each device.'
 };
 function manualFor(question){const q=String(question||'').toLowerCase(),words=q.split(/\W+/).filter(w=>w.length>3);let best=null,score=0;
  for(const [topic,text] of Object.entries(MANUAL)){const t=(topic+' '+text).toLowerCase();const s=words.reduce((n,w)=>n+(t.includes(w)?1:0),0)+(q.includes(topic)?3:0);if(s>score){score=s;best=topic;}}return score>=2?best:null;}

 /* ── tools the local model may call ─────────────────────────────────────── */
 const READABLE=/^(taxonomy|goals-v1|metrics-tax|anchor-defaults|anchor-rules|daily-focus|default-entries|recur-rules|places-v1|stays-v1|visits-v1|budgets-v1|cat-budgets|cat-notes|cat-period-notes|node-notes|expense-tax|expense-default|reference-calendars|settings|watch-list|log:\d{4}-\d{2}-\d{2}|mlog:\d{4}-\d{2}-\d{2})$/;
 const dateArg=v=>{v=String(v||'today').toLowerCase();return v==='today'?today():v==='yesterday'?addDays(today(),-1):v==='tomorrow'?addDays(today(),1):/^\d{4}-\d{2}-\d{2}$/.test(v)?v:today();};
 const TOOLS={
  get_day:{description:'Entries for one day with times, activity, status (done or planned) and notes.',parameters:{date:{type:'string',description:'YYYY-MM-DD, today, yesterday or tomorrow'}},run:a=>({date:dateArg(a.date),entries:dayView(dateArg(a.date))})},
  summarize_time:{description:'Time spent per category and activity over a date range, plus expenses.',parameters:{start:{type:'string',description:'YYYY-MM-DD'},end:{type:'string',description:'YYYY-MM-DD'}},required:['start','end'],run:a=>{const s=dateArg(a.start),e=dateArg(a.end);if(daysBetween(s,e)>400)return {error:'Use a range of 400 days or less.'};return summarize(s<=e?s:e,s<=e?e:s);}},
  find_activity:{description:'Search the activity taxonomy by name.',parameters:{query:{type:'string'}},required:['query'],run:a=>{const q=String(a.query||'').toLowerCase();return [...taxonomy().values()].filter(r=>r.path.join(' ').toLowerCase().includes(q)).slice(0,10).map(r=>({id:r.id,path:r.path.join(' › '),archived:r.archived}));}},
  activity_history:{description:'Recent occurrences of one activity (dates, times, durations).',parameters:{activity:{type:'string',description:'activity name or id'},days:{type:'integer'}},required:['activity'],run:a=>{const tax=taxonomy(),id=resolveActivity(tax,a.activity);if(!id)return {error:'No activity matches '+a.activity};const out=[],n=Math.min(Number(a.days)||30,180);
   for(let k=0;k<n;k++){const d=addDays(today(),-k);for(const r of planOf(log(d)))if(r.entry.activityId===id||topOf(tax,r.entry.activityId)===id)out.push({date:d,time:toTime(r.startMin),minutes:(r.endMin-r.startMin),status:r.entry.pending?'planned':'done'});}return {activity:fullPath(tax,id),occurrences:out.slice(0,60),count:out.length};}},
  get_patterns:{description:'What the user usually does on a date, with probabilities and the evidence behind them.',parameters:{date:{type:'string'}},run:a=>analyze(dateArg(a.date)).filter(p=>p.n>=2).slice(0,20).map(p=>({time:toTime(p.start),activity:p.path,minutes:p.dur,probability:Math.round(p.p*100)+'%',evidence:p.why,preloadable:p.eligible,...(p.recurring?{coveredByRecurringRule:true}:{}),...(p.muted?{muted:true}:{})}))},
  read_os_data:{description:'Raw stored OS data by key (taxonomy, goals-v1, budgets-v1, cat-budgets, metrics-tax, mlog:YYYY-MM-DD, places-v1, stays-v1, visits-v1, recur-rules, anchor-rules, daily-focus, expense-tax, settings, watch-list). Truncated.',parameters:{key:{type:'string'}},required:['key'],run:a=>{const key=String(a.key||'');if(!READABLE.test(key))return {error:'That key is not readable.'};const s=JSON.stringify(repo().read(key));return {key,json:s&&s.length>6000?s.slice(0,6000)+'…(truncated)':s};}},
  search_notes:{description:'Search notes written on entries.',parameters:{query:{type:'string'},days:{type:'integer'}},required:['query'],run:a=>{const q=String(a.query||'').toLowerCase(),tax=taxonomy(),out=[];for(let k=0;k<Math.min(Number(a.days)||120,730)&&out.length<25;k++){const d=addDays(today(),-k);for(const e of log(d)){const text=[e.note,e.longNote].filter(Boolean).join(' ');if(text.toLowerCase().includes(q))out.push({date:d,activity:label(tax,e.activityId),note:text.slice(0,300)});}}return out;}},
  os_manual:{description:'How a part of Personal OS works. Topics: '+Object.keys(MANUAL).join(', '),parameters:{topic:{type:'string'}},required:['topic'],run:a=>{const t=MANUAL[String(a.topic||'').toLowerCase()]?a.topic.toLowerCase():manualFor(a.topic);return t?{topic:t,text:MANUAL[t]}:{topics:Object.keys(MANUAL)};}},
  plan_entry:{description:'Add a planned entry to a day (only into free time; it never moves existing entries). Use only when the user asks you to plan something.',parameters:{date:{type:'string'},activity:{type:'string'},start:{type:'string',description:'HH:MM'},minutes:{type:'integer'}},required:['activity','start','minutes'],run:a=>{const tax=taxonomy(),id=resolveActivity(tax,a.activity);if(!id)return {error:'No activity matches '+a.activity+'. Use find_activity.'};
   const date=dateArg(a.date),start=PersonalOSSchedule.minute(String(a.start),dayStartMin()),dur=Math.max(5,Math.round(Number(a.minutes)||30));const r=insertPlanned(date,{activityId:id,start,dur,key:'chat|'+id+'|'+toTime(start)});
   if(r.ok){const l=mem.ledger[date]??={at:new Date().toISOString(),planned:[]};l.planned.push({device:Memory.device(),id:r.id,key:'chat|'+id+'|'+toTime(start),activityId:id,start,why:'Asked in chat'});remember();}return r.ok?{planned:fullPath(tax,id)+' '+toTime(start)+' for '+dur+'m on '+date}:{error:'Not planned: '+r.reason};}},
  reconcile_entries:{description:'Confirm planned entries that have ended (they become done as planned) over a date range. Entries listed in didNotHappen are deleted instead. Acts immediately; the person can undo it. Use when asked to reconcile or confirm entries.',parameters:{start:{type:'string',description:'YYYY-MM-DD, today or yesterday'},end:{type:'string',description:'YYYY-MM-DD, today or yesterday'},didNotHappen:{type:'array',items:{type:'string'},description:'ids of entries (from get_day) that did not happen'}},required:['start','end'],
   run:a=>{const from=dateArg(a.start),to=dateArg(a.end),skip=new Set(Array.isArray(a.didNotHappen)?a.didNotHappen.map(String):[]),items=overdueBetween(from,to);
    if(!items.length)return {result:'Nothing to reconcile: no planned entries that ended more than two hours ago in that range.'};
    const r=reconcile(items.map(i=>({date:i.date,id:i.id,happened:!skip.has(i.id)})),'chat');lastBatch=r.undo;
    return {confirmed:r.confirmed,deleted:r.deleted,entries:items.map(i=>`${i.date} ${toTime(i.startMin)} ${i.label}${skip.has(i.id)?' (deleted)':''}`),undo:'The person can undo this from the chat or Spirit › Activity.'};}},
  draft_for_companion:{description:'Prepare something to send to one of the user\'s companions. It is NOT sent: the user reviews and confirms it in the Send panel.',parameters:{companion:{type:'string',description:'companion name'},kind:{type:'string',enum:['memory','task']},title:{type:'string'},body:{type:'string'}},required:['title','body'],run:a=>{UI.openSend({companion:a.companion,kind:a.kind==='task'?'task':'memory',title:a.title,body:a.body});return {status:'Draft shown to the user for review. It will only be sent if they confirm.'};}}
 };
 const toolSchemas=()=>Object.entries(TOOLS).map(([name,t])=>({type:'function',function:{name,description:t.description,parameters:{type:'object',properties:t.parameters,required:t.required||[]}}}));
 function runTool(name,args){const t=TOOLS[name];if(!t)return {error:'Unknown tool '+name};try{if(typeof args==='string')args=JSON.parse(args||'{}');return t.run(args||{});}catch(e){return {error:e.message};}}

 /* ── runtimes: a model server on your machine, or a model in this browser ── */
 /* One model request at a time (a local model works through them one by one anyway), the owner's first.
    Background work (morning brief, "keep in mind" notes) waits while the owner is busy with Spirit, is
    dropped from the line when the owner asks something, and a background request already running is
    stopped so the owner's starts at once. */
 const ModelQueue={running:null,line:[],ownerAt:0,
  changed(){try{dispatchEvent(new Event('pos-spirit-work'));}catch{}},
  list(){const show=j=>({id:j.id,label:j.label,kind:j.kind,since:j.since});return {running:this.running?show(this.running):null,waiting:this.line.map(show)};},
  stop(id){if(this.running?.id===id){this.running.controller.abort(new DOMException('Stopped by you.','AbortError'));return true;}
   const i=this.line.findIndex(j=>j.id===id);if(i<0)return false;const [j]=this.line.splice(i,1);j.reject(Object.assign(new Error('Stopped by you.'),{name:'AbortError'}));this.changed();return true;},
  ownerBusy(){return Date.now()-this.ownerAt<60e3||this.line.some(j=>j.kind==='owner')||this.running?.kind==='owner';},
  run(kind,fn,signal,label='Using the model'){return new Promise((resolve,reject)=>{
   if(kind==='owner'){this.ownerAt=Date.now();for(const j of this.line.filter(j=>j.kind==='background'))j.reject(Object.assign(new Error('Postponed for your request.'),{name:'AbortError'}));
    this.line=this.line.filter(j=>j.kind!=='background');if(this.running?.kind==='background')this.running.controller.abort(new DOMException('Postponed for your request.','AbortError'));}
   else if(this.ownerBusy())return reject(Object.assign(new Error('Postponed: you are using Spirit.'),{name:'AbortError'}));
   const job={id:crypto.randomUUID(),kind,label,since:Date.now(),fn,resolve,reject,signal,controller:new AbortController()};
   if(signal)signal.addEventListener('abort',()=>{job.controller.abort(signal.reason);const i=this.line.indexOf(job);if(i>=0){this.line.splice(i,1);reject(Object.assign(new Error('Stopped.'),{name:'AbortError'}));}},{once:true});
   if(kind==='owner'){const i=this.line.findIndex(j=>j.kind!=='owner');this.line.splice(i<0?this.line.length:i,0,job);}else this.line.push(job);
   this.changed();this.next();});},
  async next(){if(this.running)return;const job=this.line.shift();if(!job)return;this.running=job;job.since=Date.now();this.changed();
   try{job.resolve(await job.fn(job.controller.signal));}catch(e){job.reject(e);}finally{if(job.kind==='owner')this.ownerAt=Date.now();this.running=null;this.changed();this.next();}}};
 const Runtime={
  status:{kind:'none',detail:'Not checked yet'},serverCheckedAt:0,serverInfo:null,engine:null,engineModel:null,loading:null,
  base(){return settings().serverUrl.replace(/\/+$/,'').replace(/\/v1$/,'');},
  async fetchJSON(url,init={},ms=4000){const c=new AbortController(),t=setTimeout(()=>c.abort(new DOMException('timeout','TimeoutError')),ms),outer=init.signal;
   if(outer){if(outer.aborted)c.abort(outer.reason);else outer.addEventListener('abort',()=>c.abort(outer.reason),{once:true});}
   try{const r=await fetch(url,{...init,signal:c.signal}).catch(e=>{if(c.signal.aborted){const why=c.signal.reason;throw Object.assign(new Error(why?.name==='TimeoutError'?'The model did not answer within '+Math.round(ms/1000)+' seconds.':'Stopped.'),{name:why?.name==='TimeoutError'?'TimeoutError':'AbortError'});}throw e;});const text=await r.text();let data;try{data=JSON.parse(text);}catch{data={raw:text};}if(!r.ok){const e=new Error((data.error?.message||data.error||text||'HTTP '+r.status).toString().slice(0,300));e.status=r.status;throw e;}return data;}finally{clearTimeout(t);}},
  async probeServer(force=false){if(!force&&this.serverInfo!==null&&Date.now()-this.serverCheckedAt<60000)return this.serverInfo;
   this.serverCheckedAt=Date.now();const base=this.base();
   try{const tags=await this.fetchJSON(base+'/api/tags');const models=(tags.models||[]).map(m=>m.name);this.serverInfo={kind:'ollama',models};}
   catch(e1){try{const list=await this.fetchJSON(base+'/v1/models');this.serverInfo={kind:'openai',models:(list.data||[]).map(m=>m.id)};}
    catch(e2){this.serverInfo={kind:null,models:[],error:e1.status===403||e2.status===403?'The server refused this page (403). Add this origin to OLLAMA_ORIGINS and restart Ollama.':'Not reachable at '+base+'. Is it running, and allowed for this page (CORS)?'};}}
   if(this.serverInfo.kind&&!this.serverInfo.models.length)this.serverInfo.error='Connected, but no models are installed. Run: ollama pull qwen3.5:4b';
   return this.serverInfo;},
  pickServerModel(models){const want=settings().serverModel;if(want&&models.includes(want))return want;const prefs=[/qwen3\.5/i,/qwen3/i,/llama3\.[13]/i,/qwen2\.5/i,/mistral|gemma3|gpt-oss/i];for(const re of prefs){const m=models.find(m=>re.test(m)&&!/embed/i.test(m));if(m)return m;}return models.find(m=>!/embed/i.test(m))||null;},
  defaultBrowserModel(){return settings().browserModel||(isPhone()?'Qwen3-1.7B-q4f16_1-MLC':'Qwen3-4B-q4f16_1-MLC');},
  async resolve(){const mode=settings().runtime;
   if(mode==='off')return this.set('none','The model is off. Patterns and preloading still work.');
   if(mode==='auto'||mode==='server'){const info=await this.probeServer();if(info.kind&&info.models.length){const model=this.pickServerModel(info.models);if(model)return this.set('server',`${info.kind==='ollama'?'Ollama':'Local server'} · ${model}`,{api:info.kind,model});}
    if(mode==='server')return this.set('none',info.error||'Server unavailable');}
   if(mode==='auto'||mode==='browser'){if(!('gpu' in navigator))return this.set('none','This browser has no WebGPU, so the in-browser model cannot run here.'+(mode==='auto'&&this.serverInfo?.error?' Server: '+this.serverInfo.error:''));
    if(this.engine)return this.set('browser','In this browser'+(this.engineWhere==='worker'?' (worker)':' (page)')+' · '+this.engineModel,{model:this.engineModel});
    if(settings().browserReady||mode==='browser')return this.set('browser-idle','In-browser model ready to load · '+this.defaultBrowserModel(),{model:this.defaultBrowserModel()});
    return this.set('none',(this.serverInfo?.error?this.serverInfo.error+' ':'')+'No in-browser model downloaded yet (Settings).');}
   return this.set('none','No runtime');},
  set(kind,detail,extra={}){this.status={kind,detail,...extra};UI.renderStatus();return this.status;},
  async loadBrowser(onProgress){if(this.engine)return this.engine;if(this.loading)return this.loading;const model=this.defaultBrowserModel();
   /* The model runs in a Web Worker when the browser allows it (WebGPU in workers), so its
      tokenizing and sampling never block typing on the page; otherwise on the page, as before. */
   this.loading=(async()=>{const webllm=await import(WEBLLM_URL);let engine=null,where='page';
    if(settings().browserWorker!==false&&typeof Worker!=='undefined'){let worker=null;try{
      worker=new Worker(URL.createObjectURL(new Blob([`import * as webllm from "${WEBLLM_URL}";const handler=new webllm.WebWorkerMLCEngineHandler();self.onmessage=msg=>handler.onmessage(msg);`],{type:'text/javascript'})),{type:'module'});
      const failed=new Promise((_,reject)=>{worker.addEventListener('error',e=>reject(Error(e.message||'The worker could not start')));});
      engine=await Promise.race([webllm.CreateWebWorkerMLCEngine(worker,model,{initProgressCallback:p=>onProgress?.(p)}),failed]);where='worker';}
     catch(e){console.info('In-browser model: not in a worker on this device ('+(e?.message||e)+'); running on the page.');try{worker?.terminate();}catch{}engine=null;}}
    if(!engine)engine=await webllm.CreateMLCEngine(model,{initProgressCallback:p=>onProgress?.(p)});
    this.engine=engine;this.engineModel=model;this.engineWhere=where;settings().browserReady=true;remember();await this.resolve();return engine;})();
   try{return await this.loading;}finally{this.loading=null;}},
  chatServer(messages,opts={}){return ModelQueue.run(opts.background?'background':'owner',async signal=>{const t0=Date.now();try{const r=await this.chatServerNow(messages,{...opts,signal});recordExchange(messages,r.toolCalls?.length?(r.content?r.content+'\n':'')+'Looked up: '+r.toolCalls.map(c=>c.name+' '+JSON.stringify(c.args||{})).join(', '):r.content,opts.label,t0);return r;}catch(e){recordExchange(messages,'',opts.label,t0,e?.name==='AbortError'?'stopped':e?.message||e);throw e;}},opts.signal,opts.label);},
  async chatServerNow(messages,{tools=true,json=false,signal=null,ms=180000,maxTokens=null}={}){const s=this.status,base=this.base();
   if(s.api==='ollama'){const body={model:s.model,messages,stream:false,think:false,keep_alive:'30m',options:{temperature:0.3,num_ctx:8192,...(maxTokens?{num_predict:maxTokens}:{})},...(tools?{tools:toolSchemas()}:{}),...(json?{format:'json'}:{})};
    let data;try{data=await this.fetchJSON(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal},ms);}
    catch(e){if(/think/i.test(e.message)){delete body.think;data=await this.fetchJSON(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal},ms);}else if(tools&&/tool/i.test(e.message)){return this.chatServerNow(messages,{tools:false,json,signal,ms,maxTokens});}else throw e;}
    const m=data.message||{};return {content:m.content||'',toolCalls:(m.tool_calls||[]).map((c,i)=>({id:'call_'+i,name:c.function?.name,args:c.function?.arguments})),raw:m};}
   const body={model:s.model,messages,temperature:0.3,...(maxTokens?{max_tokens:maxTokens}:{}),...(tools?{tools:toolSchemas()}:{})};
   const data=await this.fetchJSON(base+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal},ms);
   const m=data.choices?.[0]?.message||{};return {content:m.content||'',toolCalls:(m.tool_calls||[]).map(c=>({id:c.id,name:c.function?.name,args:c.function?.arguments})),raw:m};},
  chatBrowser(messages,onToken,opts={}){return ModelQueue.run(opts.background?'background':'owner',async()=>{const t0=Date.now();try{const r=await this.chatBrowserNow(messages,onToken);recordExchange(messages,r,opts.label,t0);return r;}catch(e){recordExchange(messages,'',opts.label,t0,e?.message||e);throw e;}},opts.signal,opts.label);},
  async chatBrowserNow(messages,onToken){const engine=await this.loadBrowser();let text='';
   const stream=await engine.chat.completions.create({messages,stream:true,temperature:0.3,max_tokens:500,extra_body:{enable_thinking:false}});
   for await(const chunk of stream){const t=chunk.choices?.[0]?.delta?.content||'';if(t){text+=t;onToken?.(text);}}return text.replace(/<think>[\s\S]*?<\/think>/g,'').trim();}
 };

 const PERSONA=`You are the Spirit of this person's Personal OS: a quiet presence that lives inside it and runs entirely on their own device. You know their days because you can read the OS. Be brief and concrete, like a perceptive friend who keeps good notes. Use 24-hour times. Ground every fact about their life in the briefing or a tool result; if you do not know, say so and offer to check. Never invent activities or numbers. Do not lecture or moralize. You can plan entries only when asked. You cannot contact Companions yourself: to send anything to a companion, call draft_for_companion and tell the person it is waiting for their confirmation.`;
 let lastBatch=null;
 async function askInner(question,{onToken,onTool,background=false,label}={}){
  const status=Runtime.status.kind==='none'||Runtime.status.kind==='browser-idle'?await Runtime.resolve():Runtime.status;
  if(status.kind==='none')return {text:fallbackAnswer(question),offline:true};
  const past=mem.chat.slice(-8).map(m=>({role:m.role,content:m.text}));
  if(status.kind==='server'){
   const messages=[{role:'system',content:PERSONA+'\n\nManual topics (use os_manual): '+Object.keys(MANUAL).join(', ')+'.\n\nBriefing:\n'+briefing()},...past,{role:'user',content:question}];
   for(let round=0;round<6;round++){const r=await Runtime.chatServer(messages,{background,ms:background?120000:180000,label:label+(round?` (step ${round+1})`:'')});
    if(!r.toolCalls.length)return {text:r.content.replace(/<think>[\s\S]*?<\/think>/g,'').trim()||'(no answer)'};
    messages.push({role:'assistant',content:r.content||'',tool_calls:r.raw.tool_calls});
    for(const c of r.toolCalls){onTool?.(c.name);const result=JSON.stringify(runTool(c.name,c.args)).slice(0,7000);messages.push(Runtime.status.api==='ollama'?{role:'tool',content:result,tool_name:c.name}:{role:'tool',tool_call_id:c.id,content:result});}}
   return {text:'I went in circles looking that up. Try asking more narrowly.'};}
  /* In-browser model: small context, no tool calling. Pack what matters into the prompt. */
  const topic=manualFor(question),wantsSend=/\b(send|share|tell|forward)\b.*\b(companion|coach|assistant)\b|\bcompanion\b/i.test(question);
  const sys=PERSONA+'\n\nBriefing:\n'+briefing()+(topic?'\n\nHow the OS works ('+topic+'): '+MANUAL[topic]:'')+(wantsSend?'\n\nThe person wants to send something to a companion. Write the exact text to send, under the heading "To send:". The app will open a review panel; they confirm before anything leaves.':'');
  let text;try{text=await Runtime.chatBrowser([{role:'system',content:sys},...past.slice(-4),{role:'user',content:question}],onToken,{background,label});}
  catch(e){if(e?.name==='AbortError')throw e;return {text:fallbackAnswer(question,'The in-browser model could not load ('+String(e.message||e).slice(0,120)+')'),offline:true};}
  if(wantsSend){const m=text.split(/To send:\s*/i)[1];if(m)UI.openSend({body:m.trim(),title:question.slice(0,80)});}
  return {text};
 }
 function fallbackAnswer(question,why='No model is connected'){const q=question.toLowerCase(),topic=manualFor(question);
  if(/\b(usual|usually|pattern|habit|normally|tend)/.test(q)||/what.*(today|tomorrow)/.test(q)&&!/how (do|does)/.test(q)){const ps=analyze(today()).filter(p=>p.n>=2).slice(0,8);return (ps.length?'What you usually do today:\n'+ps.map(p=>`• ${toTime(p.start)} ${p.label} (${Math.round(p.p*100)}%, ${p.why})`).join('\n'):'I have not seen enough logged days to know your patterns yet.')+'\n\n('+why+'; open Settings to connect one.)';}
  if(topic)return MANUAL[topic]+'\n\n('+why+', so this is straight from my manual.)';
  return why+' right now, so I can only report patterns and the manual. Open Settings to connect Ollama or download the in-browser model.';}
 /* Briefs written before v0.9.55 (which copied a notice into their text) are rewritten. */
 const BRIEF_V=2;
 async function morningBrief(){const date=today(),info=dayInfo(date);if(!info)return null;
  if(mem.briefs[date]?.basis===info.basis&&mem.briefs[date]?.v===BRIEF_V)return mem.briefs[date];
  let text=info.proposals.length?`Your rules and calendars suggest ${info.proposals.length} ${info.proposals.length===1?'thing':'things'} for today: `+info.proposals.map(p=>`${p.title||p.label||'an entry'} at ${xe(p.start)}`).join(', ')+'.':rulesList().length?'Your rules and calendars ask nothing more of today.':'You have no day rules yet. Add them under Spirit › Rules.';
  if(info.confirms.length)text+=` ${info.confirms.length} planned ${info.confirms.length===1?'entry ended':'entries ended'} today without being confirmed.`;
  if(info.notices.length)text+=` ${info.notices.length===1?'One notice':info.notices.length+' notices'} below.`;
  const seen=mem.briefs[date]?.seen||false,basis=info.basis;mem.briefs[date]={text,at:new Date().toISOString(),by:'rules',basis,seen,v:BRIEF_V};remember();
  if(Runtime.status.kind==='server'&&leader)ask('Write my morning brief in 3 short sentences: what my rules, calendars and plans hold for today, one thing worth noticing from the last week, and anything that needs my attention. No greetings.',{purpose:'brief'})
   .then(r=>{if(r.text&&!r.offline&&mem.briefs[date]?.basis===basis&&dayInfo(date)?.basis===basis){mem.briefs[date]={text:r.text,at:new Date().toISOString(),by:'model',basis,seen:mem.briefs[date]?.seen||false,v:BRIEF_V};remember();}}).catch(()=>{});
  return mem.briefs[date];}
 /* After any change to the day, the brief is brought up to date a few seconds later (not only on the 10-minute check). */
 let briefTimer=null;function briefSoon(){clearTimeout(briefTimer);briefTimer=setTimeout(()=>{if(PersonalOSWriting.hold(briefSoon))return;if(leader&&mem&&ready())morningBrief().catch(()=>{});},3000);}

 /* Every question goes through here: reconcile requests are acted on (with the model's tool when one
    is connected, directly otherwise), and each exchange is summarised in the journal. */
 const modelName=()=>Runtime.status.kind==='server'?Runtime.status.model||'the model server':Runtime.status.kind==='browser'?Runtime.engineModel||'the in-browser model':'no model';
 async function ask(question,{onToken,onTool,purpose='chat'}={}){const t0=Date.now(),used=[];lastBatch=null;
  /* To-dos said in chat ("todo: …", "done with …", "push … to …", "… needs 2h more", "what's due"): no model needed. */
  if(purpose==='chat'){let tc=null;try{tc=Todos.command(question);}catch(e){console.warn('Spirit to-do command',e);}if(tc){journal('conversation',question+' → '+tc.text);return {text:tc.text};}}
  const wi=purpose==='chat'?writingIntent(question):null;
  if(wi){const r=writingInWindow(wi),span=`between ${xe(PersonalOSKernel.minuteOfLogicalDay(wi.from,dayStartMin()))} and ${xe(PersonalOSKernel.minuteOfLogicalDay(wi.to,dayStartMin()))}${wi.date===today()?' today':' tomorrow'}`;
   const text=r.placed.length?`Added ${r.placed.length} writing ${r.placed.length===1?'slot':'slots'} of ${fmtDur(wi.minutes)} ${span}, for your notes on ${r.placed.map(x=>x.label+' ('+x.date+')').join(', ')}. What you write in them goes into those notes once you confirm them.${r.placed.length<wi.n?(r.open>r.placed.length?' There was no more free time in that window.':' That is every note waiting to be continued.'):''}`
    :r.open?`No free ${fmtDur(wi.minutes)} ${span}.`:'No note is waiting to be continued (marked [to be continued]).';
   journal('conversation','Conversation: you asked for writing time; Spirit did it directly (no model needed)');return {text};}
  const intent=purpose==='chat'?reconcileIntent(question):null;
  if(intent&&Runtime.status.kind!=='server'){const items=overdueBetween(intent.from,intent.to);
   const text=items.length?(()=>{const r=reconcile(items.map(i=>({date:i.date,id:i.id,happened:true})),'chat');lastBatch=r.undo;
     return `Done: I confirmed ${r.confirmed} planned ${r.confirmed===1?'entry':'entries'} from ${intent.said} as done as planned. If any of them did not happen, undo this and confirm them one by one in each day's Spirit pill, or delete them there.`;})()
    :`Nothing to reconcile for ${intent.said}: no planned entries that ended more than two hours ago.`;
   journal('conversation',`Conversation: you asked to reconcile ${intent.said}; Spirit did it directly (no model needed)`);return {text,undo:lastBatch};}
  let r,ok=true,postponed=false;try{r=await askInner(question,{onToken,onTool:n=>{used.push(n);onTool?.(n);},background:purpose==='brief',label:purpose==='brief'?'Writing the morning brief':`Answering "${String(question).slice(0,60)}${String(question).length>60?'…':''}"`});}catch(e){ok=false;postponed=purpose==='brief'&&e?.name==='AbortError';throw e;}
  finally{if(!postponed){const ms=Date.now()-t0,lookups=used.length?` using ${used.length} ${used.length===1?'lookup':'lookups'} (${[...new Set(used)].join(', ')})`:'';
   if(purpose==='brief')journal('model',`Wrote the morning brief with ${modelName()} in ${seconds(ms)}${ok?'':' (failed)'}`);
   else journal('conversation',r?.offline?`Conversation: answered without a model (built-in answers)`:`Conversation: answered by ${modelName()}${lookups} in ${seconds(ms)}${ok?'':' (failed)'}`,{ms,lookups:[...new Set(used)]});}}
  return {...r,undo:lastBatch};}

 /* ── sending to companions (explicit, previewed, confirmed) ─────────────── */
 const Companions={
  list:null,
  async load(){if(!stage2Sync?.transport?.session)throw Error('Sign in through Cloud sync to reach your companions.');const client=new CompanionClient(stage2Sync.transport);this.list=await client.list();return this.list;},
  match(name){if(!this.list||!name)return null;const q=name.toLowerCase();return this.list.find(c=>c.config.name.toLowerCase()===q)||this.list.find(c=>c.config.name.toLowerCase().includes(q))||null;},
  async send({companionId,kind,title,body,category}){const client=new CompanionClient(stage2Sync.transport);
   const source='Sent from the Personal OS spirit on this device, '+new Date().toISOString().slice(0,16).replace('T',' ');
   const payload=kind==='task'?{title,body,status:'open',priority:'normal',dueDate:'',dateKind:'target',source:''}:{title,body,status:'current',category:category||'fact',source};
   await client.call(CompanionClient.operation('save_record',{companionId,id:crypto.randomUUID(),kind,matterId:null,expectedRevision:0,payload}));
   mem.sent.push({at:new Date().toISOString(),companionId,name:this.list?.find(c=>c.id===companionId)?.config.name,kind,title});remember();}
 };

 /* ── interface ───────────────────────────────────────────────────────────── */
 const UI={host:null,view:'ask',editing:null,draft:null,busy:false,orb:null,launcher:null,
  icon(){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');
   const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d','M12 3c3.5 3 5 5.6 5 8.5A5 5 0 0 1 12 17a5 5 0 0 1-5-5.5C7 8.6 8.5 6 12 3Zm0 14v4m-4 0h8');svg.append(p);return svg;},
  install(){if(!this.nowHooked){this.nowHooked=true;addEventListener('pos-spirit-work',()=>{this.renderNow();if(this.view==='agenda'&&stage2Workspaces.isActive('spirit')&&!(this.host?.querySelector('.sp-agenda')?.contains(document.activeElement)&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))){clearTimeout(this.agendaTimer);this.agendaTimer=setTimeout(()=>this.render(),150);}});}const nav=document.querySelector('.pos-launchers');if(nav&&!this.launcher){this.launcher=stage2Workspaces.claim(nav,'spirit','Spirit','spirit',()=>this.open());this.launcher.classList.add('pos-launcher','sp-launcher');this.launcher.querySelector('svg')?.replaceWith(this.icon());this.launcher.append(h('i',{class:'sp-dot',hidden:true}));}
   /* The corner orb was removed at the owner's request (v0.9.29): Spirit lives in its tab and the day pill. */
   if(!stage2Workspaces.__spiritHooked){const update=stage2Workspaces.update.bind(stage2Workspaces);stage2Workspaces.update=(...args)=>{const was=stage2Workspaces.isActive('spirit');update(...args);if(this.orb)this.orb.hidden=!settings().showOrb||stage2Workspaces.isActive('spirit');if(was&&!stage2Workspaces.isActive('spirit')&&session)touchSession('heartbeat');else if(!was&&stage2Workspaces.isActive('spirit'))touchSession('input');};stage2Workspaces.__spiritHooked=true;}
   this.signal();},
  signal(){const info=dayInfo(today()),on=!!info?.count||suggestions().length>0;this.orb?.classList.toggle('sp-glow',on);const dot=this.launcher?.querySelector('.sp-dot');if(dot)dot.hidden=!on;},
  open(view){touchSession('input');if(view)this.view=view;if(!this.host){this.host=h('div',{class:'sp-shell'});}
   if(!stage2Workspaces.has('spirit'))stage2Workspaces.mount('spirit',this.host,{label:'Spirit',close:()=>stage2Workspaces.remove('spirit')});else stage2Workspaces.select('spirit');
   this.render();this.signal();},
  openSend(prefill){this.draft={kind:'memory',category:'fact',...this.draft,...prefill};this.open('send');},
  /* What Spirit is doing right now: the model request running (with how long), those waiting, and
     a calendar being read. Each model request can be stopped. Updates live while the tab is open. */
  renderNow(){const el=this.host?.querySelector('.sp-now');if(!el)return;const q=ModelQueue.list(),age=t=>{const s=Math.round((Date.now()-t)/1000);return s<60?s+' s':Math.floor(s/60)+' min '+(s%60)+' s';};
   const item=(j,running)=>h('li',{class:'sp-now-item','data-kind':j.kind},h('span',{text:(running?'Working on: ':'Waiting: ')+j.label+(j.kind==='background'?' (background)':'')}),
    h('small',{class:'sp-muted',text:running?' for '+age(j.since):' since '+age(j.since)}),h('button',{type:'button',class:'sp-mini',onclick:()=>{ModelQueue.stop(j.id);}},'Stop'));
   const rows=[...(q.running?[item(q.running,true)]:[]),...(calendarReading?[h('li',{class:'sp-now-item'},h('span',{text:'Working on: '+calendarReading.label}),h('small',{class:'sp-muted',text:' for '+age(calendarReading.since)}))]:[]),...q.waiting.map(j=>item(j,false))];
   el.replaceChildren(rows.length?h('ul',{class:'sp-now-list','aria-label':'What Spirit is doing'},rows):h('span',{class:'sp-muted',text:'Idle: nothing running or waiting.'}));
   clearTimeout(this.nowTimer);if(rows.length&&stage2Workspaces.isActive('spirit'))this.nowTimer=setTimeout(()=>this.renderNow(),1000);},
  renderStatus(){const el=this.host?.querySelector('.sp-runtime');if(el){el.textContent=Runtime.status.detail;el.dataset.kind=Runtime.status.kind;}},
  render(){if(!this.host)return;if(!this['view_'+this.view])this.view='ask';const nq=companionQ.items.length+companionQ.reviews.length+companionQ.idle.length+companionQ.needs.length+companionQ.results.length+companionQ.drafts.filter(d=>d.draft).length+(companionQ.notes||[]).length,tabs=[['ask','Chat'],['questions','Companions'+(nq?' · '+nq:'')],['todos','To-dos'],['agenda','Coming up'],['rules','Rules'],['activity','Activity'],['settings','Settings']];
   this.host.replaceChildren(h('header',{class:'sp-head'},h('div',{class:'sp-title'},this.icon(),h('strong',{text:'Spirit'}),h('span',{class:'sp-runtime','data-kind':Runtime.status.kind,text:Runtime.status.detail})),
    h('div',{class:'sp-now',role:'status','aria-live':'polite'}),
    h('nav',{class:'sp-tabs'},tabs.map(([id,t])=>h('button',{type:'button','aria-current':String(this.view===id||id==='ask'&&this.view==='send'||id==='activity'&&(this.view==='reconcile'||this.view==='prices')||id==='questions'&&this.view==='learned'),onclick:()=>{this.view=id;this.render();}},t)))),
    h('div',{class:'sp-body'},this['view_'+this.view]()));
   if(this.view==='ask')this.host.querySelector('.sp-log')?.scrollTo(0,1e9);this.renderNow();},
  /* Coming up: Spirit's jobs in the owner's order, what each does, when it runs next, and the line
     the model jobs wait in; plus the companion entries Spirit will check. */
  view_agenda(){const wrap=h('div',{class:'sp-agenda'}),now=Date.now(),line=Agenda.line(now),clock=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),dur=ms=>ms<1000?'under a second':ms<60000?Math.round(ms/1000)+' s':Math.round(ms/60000)+' min';
   clearTimeout(this.agendaTick);this.agendaTick=setTimeout(()=>{if(this.view==='agenda'&&stage2Workspaces.isActive('spirit')&&!(wrap.contains(document.activeElement)&&document.activeElement.tagName==='INPUT'))this.render();},15000);
   wrap.append(h('p',{class:'sp-muted',text:leader?'Jobs that use your local model take turns, one at a time: once one has run, every other job that is due runs before it runs again. This order settles who goes first; ↑ ↓ change it. The other jobs run on their own as soon as they are due, so they never wait.':'Another tab of the app is doing Spirit\'s background work; this tab only shows the list.'}));
   const jobs=Agenda.jobs(),list=h('ol',{class:'sp-jobs','aria-label':'Spirit\'s jobs, in order'});
   jobs.forEach((j,i)=>{const s=Agenda.st(j),why=Agenda.why(j),pos=line.indexOf(j);
    const status=why==='off'?'Off':why==='other-tab'?'Done by another tab':s.running?`Running for ${dur(now-s.running)}`:why==='hidden'?'Waits until the app is in view':
     s.dueAt<=now?(j.model?(Agenda.lane?`Due, waiting its turn (${pos+1} in line)`:'Due, starting'):'Due, starting'):`Next at ${clock(s.dueAt)}`;
    const last=s.last?(s.last.ok?`Last: ${clock(s.last.at)}, took ${dur(s.last.ms)}`:`Last: ${clock(s.last.at)}, failed: ${s.last.error}`):'Not run yet on this device';
    const every=h('input',{type:'number',min:'1',max:'1440',value:String(Agenda.every(j)),'aria-label':'Every how many minutes: '+j.label});every.onchange=()=>{if(!Agenda.setEvery(j.id,every.value)){every.value=String(Agenda.every(j));this.toast('Between 1 and 1440 minutes.');}};
    list.append(h('li',{class:'sp-job'+(why==='off'?' sp-job-off':''),'data-job':j.id},
     h('div',{class:'sp-job-order'},h('button',{type:'button',class:'sp-mini','aria-label':'Move up: '+j.label,disabled:i===0,onclick:()=>Agenda.move(j.id,-1)},'↑'),h('button',{type:'button',class:'sp-mini','aria-label':'Move down: '+j.label,disabled:i===jobs.length-1,onclick:()=>Agenda.move(j.id,1)},'↓')),
     h('div',{class:'sp-job-body'},h('b',{text:j.label+(j.model?' · model':'')}),h('small',{class:'sp-muted',text:j.what}),h('small',{class:'sp-job-status',text:status+' · '+last}),
      h('div',{class:'sp-row'},h('label',{},h('span',{text:'Every '}),every,h('span',{text:' min'})),
       why==='off'?h('button',{type:'button',onclick:()=>Agenda.toggle(j.id,true)},'Turn on'):h('button',{type:'button',onclick:()=>Agenda.toggle(j.id,false)},'Turn off'),
       why===''&&!s.running?h('button',{type:'button',onclick:()=>Agenda.runNow(j.id)},'Run now'):null))));});
   wrap.append(h('section',{class:'sp-card'},h('h4',{text:'Spirit\'s jobs'}),list));
   return wrap;},
  view_rules(){const wrap=h('div'),tax=taxonomy();
   if(this.editing){wrap.append(this.editing.kind==='calendar'?this.calendarForm(this.editing):this.ruleForm(this.editing));return wrap;}
   /* Each section and each rule folds away; what is open is remembered while the app is open. */
   const opened=this.opened??=new Set(['rules']);
   const fold=(id,title,count,...body)=>{const d=h('details',{class:'sp-card sp-fold','data-fold':id},h('summary',{},h('h4',{text:title}),count!=null?h('span',{class:'sp-count',text:String(count)}):null),...body);
    d.open=opened.has(id);d.addEventListener('toggle',()=>{d.open?opened.add(id):opened.delete(id);});return d;};
   const item=(id,title,tags,...body)=>{const d=h('details',{class:'sp-item sp-rule','data-fold':id},h('summary',{},h('b',{text:title}),...tags.filter(Boolean).map(t=>h('span',{class:'sp-tag',text:t}))),h('div',{class:'sp-rule-body'},...body));
    d.open=opened.has(id);d.addEventListener('toggle',()=>{d.open?opened.add(id):opened.delete(id);});return d;};
   const mine=rulesList().filter(r=>r.kind!=='calendar'),list=[];
   for(const r of mine){const el=item('rule:'+r.id,r.text||'(no sentence)',[r.auto&&r.kind!=='judgment'?'added without asking':null,r.lock&&r.kind!=='judgment'?'locked':null,r.active===false?'paused':null,r.kind==='judgment'?'kept in mind':null,stillRecurring(r)?'still in ↻ Recurring':null],
     h('small',{class:'sp-muted',text:this.ruleSummary(r,tax)+(r.origin==='spirit'?' · suggested by Spirit':'')}),
     h('div',{class:'sp-row'},h('button',{type:'button',onclick:()=>{saveRule({...r,active:r.active===false});this.render();}},r.active===false?'Resume':'Pause'),
      h('button',{type:'button',onclick:()=>{this.editing={...r};this.render();}},'Edit'),
      h('button',{type:'button',onclick:()=>{if(confirm('Delete this rule on all your devices?\n\n'+r.text)){deleteRule(r.id);this.render();}}},'Delete')));
    el.dataset.active=String(r.active!==false);el.dataset.kind=r.kind||'schedule';list.push(el);}
   const sec=fold('rules','Your day rules',mine.length,h('p',{class:'sp-muted',text:'Spirit proposes entries from these rules for the next 6 months, in the Daily schedule. Rules tagged "added without asking" are written in directly, 6 months ahead; when such a rule changes, the entries it added that you have not changed follow it.'}),
    ...(mine.length?list:[h('p',{class:'sp-muted',text:'No rules yet.'})]),
    h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-primary',onclick:()=>{this.editing={kind:'schedule',days:[],start:'',minutes:null,text:''};this.render();}},'Add a rule')));
   wrap.append(sec,this.calendarsCard(tax,fold,item));
   const sug=suggestions(),ss=fold('suggested','Suggested by Spirit',sug.length);
   if(!sug.length)ss.append(h('p',{class:'sp-muted',text:'Nothing new. Spirit suggests a rule when something has happened at the same time on the same weekdays for weeks.'}));
   for(const g of sug)ss.append(h('div',{class:'sp-item sp-suggestion'},h('div',{},h('b',{text:g.text}),h('small',{class:'sp-muted',text:g.why+` · ${Math.round(g.p*100)}%`})),
    h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-primary',onclick:()=>{acceptSuggestion(g);this.toast('Rule added.');this.render();}},'Make it a rule'),
     h('button',{type:'button',onclick:()=>{this.editing={kind:'schedule',text:g.text,activityId:g.activityId,days:g.days,start:toTime(g.start),minutes:g.minutes,origin:'spirit',evidence:g.why,fromSuggestion:g};this.render();}},'Edit first'),
     h('button',{type:'button',onclick:()=>this.discuss(g)},'Discuss'),
     h('button',{type:'button',onclick:()=>{decideSuggestion(g,'rejected');this.render();}},'Not a rule'))));
   wrap.append(ss);return wrap;},
  calendarsCard(tax,fold,item){const cals=rulesList().filter(x=>x.kind==='calendar'),card=fold('calendars','Calendars',cals.length,h('p',{class:'sp-muted',text:'Events from your other calendars, for the next 6 months. Those whose activity Spirit knows are added by themselves (unless a calendar is set to ask) and follow the calendar when they move or are cancelled; the others appear as proposals in the Daily schedule. Spirit reads each calendar through your own Supabase project.'}));
   for(const r of cals){const c=mem.calendars[r.id],when=c?.at?new Date(c.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):null;
    if(c&&!c.ok)this.opened.add('cal:'+r.id);/* a calendar that could not be read opens, to show why */
    const el=item('cal:'+r.id,r.name||'Calendar',[r.active===false?'paused':null,c&&!c.ok?'not read':null],
     h('small',{class:'sp-muted',text:`${r.activityId?'Usually '+fullPath(tax,r.activityId):'Activity chosen per event'}${Object.keys(r.titleMap||{}).length?` · ${Object.keys(r.titleMap).length} remembered`:''}${r.lock!==false?' · locked':''}`+(c?.ok?` · read at ${when}, ${c.events.filter(e=>!e.allDay).length} timed events ahead`:'')}),
     c&&!c.ok?h('small',{class:'sp-warn',text:c.error}):null,
     h('div',{class:'sp-row'},h('button',{type:'button',onclick:async ev=>{ev.target.disabled=true;await refreshCalendars({force:true});this.render();}},'Read now'),
      h('button',{type:'button',onclick:()=>{this.editing={...r};this.render();}},'Edit'),
      h('button',{type:'button',onclick:()=>{saveRule({...r,active:r.active===false});this.render();}},r.active===false?'Resume':'Pause'),
      h('button',{type:'button',onclick:()=>{if(confirm('Stop reading this calendar? Entries already added stay.')){deleteRule(r.id);this.render();}}},'Delete')));
    el.dataset.active=String(r.active!==false);card.append(el);}
   const unread=unreadCalendars();
   for(const c of unread)card.append(h('div',{class:'sp-item'},h('div',{},h('b',{text:c.name}),h('small',{class:'sp-muted',text:'Saved in the old Other calendars list, not read by Spirit yet.'})),
    h('button',{type:'button',onclick:()=>{this.editing={kind:'calendar',name:c.name,referenceId:c.id,ics:/outlook\.(office365|live|office)\.com\/owa\/calendar\/.+\/calendar\.html/i.test(c.url||'')?c.url.replace(/calendar\.html(\?.*)?$/i,'calendar.ics'):'',activityId:'',lock:true};this.render();}},'Read its events')));
   card.append(h('div',{class:'sp-actions'},h('button',{type:'button',onclick:()=>{this.editing={kind:'calendar',name:'',ics:'',activityId:'',lock:true};this.render();}},'Add a calendar')));
   return card;},
  calendarForm(d){const tax=taxonomy(),form=h('form',{class:'sp-card sp-rule-form'}),status=h('p',{class:'sp-muted',role:'status'});
   const field=(l,input,hint)=>h('label',{class:'sp-field'},h('span',{text:l}),input,hint?h('small',{class:'sp-muted',text:hint}):null);
   const name=h('input',{value:d.name||'','aria-label':'Calendar name'}),ics=h('input',{value:d.ics||'',spellcheck:'false',autocomplete:'off','aria-label':'Private iCal address',placeholder:'https://calendar.google.com/calendar/ical/…/basic.ics'});
   let actId=choosable(tax,d.activityId)?d.activityId:'';const act=ActivitySearch.picker({taxonomy:repo().read('taxonomy')||[],value:actId||null,query:actId?'':layerHint(tax,d.activityId),label:'Default activity',none:'Let Spirit choose for each event',onPick:o=>{actId=o?.id||'';}});
   const calAuto=h('input',{type:'checkbox',checked:d.auto!==false,'aria-label':'Add its events without asking'}),lock=h('input',{type:'checkbox',checked:d.lock!==false,'aria-label':'Add its events locked'});
   form.addEventListener('submit',async e=>{e.preventDefault();const r={...d,kind:'calendar',name:name.value.trim()||'Calendar',ics:ics.value.trim(),activityId:actId||null,lock:lock.checked,auto:calAuto.checked};
    r.text=`Events from "${r.name}"${r.activityId?' (usually '+fullPath(tax,r.activityId)+')':', activity chosen per event'}${r.lock?', locked':''}`;
    const problems=PersonalOSKernel.ruleProblems(r);if(problems.length){status.textContent=problems.join(' ');return;}
    const saved=saveRule(r);this.editing=null;this.opened?.add('calendars');this.opened?.add('cal:'+saved.id);status.textContent='Reading…';await refreshCalendars({force:true});const c=mem.calendars[saved.id];
    this.toast(c?.ok?'Calendar read.':'Saved, but the calendar could not be read: '+(c?.error||'unknown problem'));this.render();});
   form.append(h('h4',{text:d.id?'Edit calendar':'Read a calendar'}),field('Name',name),
    field('Private iCal address',ics,'Google Calendar: Settings › your calendar › Integrate calendar › "Secret address in iCal format". Outlook: Settings › Calendar › Shared calendars › Publish › ICS link. Apple: share the calendar publicly and copy the webcal link. Keep it private: anyone with it can read the calendar.'),
    h('div',{class:'sp-field'},h('span',{text:'Default activity'}),act,h('small',{class:'sp-muted',text:'Optional. For each event Spirit uses the activity you chose before for the same title, or one named in the title, then this default; otherwise it asks you in the day\'s pill.'})),h('label',{class:'sp-check'},calAuto,h('span',{text:'Add its events without asking when Spirit knows the activity (6 months ahead; they follow the calendar)'})),h('label',{class:'sp-check'},lock,h('span',{text:'Add its events locked (they keep their time)'})),status,
    h('div',{class:'sp-actions'},h('button',{type:'submit',class:'sp-primary'},'Save and read'),h('button',{type:'button',onclick:()=>{this.editing=null;this.render();}},'Cancel')));
   return form;},
  ruleSummary(r,tax=taxonomy()){if(r.kind==='judgment')return 'Kept in mind: Spirit weighs it with a model; it does not add entries by itself';
   if(r.recurrence){let p='';try{p=zn({...r.recurrence,startTimeStr:r.start||''});}catch{p='Repeats';}return [fullPath(tax,r.activityId),p,r.minutes?fmtDur(r.minutes):'no duration',r.start?'':'no time yet: add one to activate'].filter(Boolean).join(' · ');}
   return [needsActivity(r,tax)?'⚠ choose an activity at the last level ('+(tax.get(r.activityId)?fullPath(tax,r.activityId):'none yet')+')':fullPath(tax,r.activityId),r.days?.length?dayList(r.days):'no days',r.start?xe(toMin(r.start)):'no time',r.minutes?fmtDur(r.minutes):'no duration',r.from||r.until?`${r.from||'…'} to ${r.until||'…'}`:''].filter(Boolean).join(' · ');},
  ruleForm(d){/* A rule copied from ↻ Recurring keeps its repeat pattern; the weekday picker is not shown for it. */const tax=taxonomy(),form=h('form',{class:'sp-card sp-rule-form'}),status=h('p',{class:'sp-muted',role:'status'}),left=h('p',{class:'sp-warn',hidden:true});
   const field=(l,input,hint)=>h('label',{class:'sp-field'},h('span',{text:l}),input,hint?h('small',{class:'sp-muted',text:hint}):null);
   const text=h('textarea',{rows:3,placeholder:'For example: Weekdays, gym at 07:00 for an hour.','aria-label':'The rule in your words'});text.value=d.text||'';
   const kind=h('select',{'aria-label':'What Spirit does with it'},h('option',{value:'schedule'},'Spirit proposes entries from it'),h('option',{value:'judgment'},'Spirit keeps it in mind (no entries)'));kind.value=d.kind||'schedule';
   /* The activity: one at the last level, chosen by searching (v0.9.81). A rule that named a layer opens on what is under it. */
   let actId=choosable(tax,d.activityId)?d.activityId:'';const act=h('div',{class:'sp-act-pick'});
   const drawAct=(q='')=>act.replaceChildren(ActivitySearch.picker({taxonomy:repo().read('taxonomy')||[],value:actId||null,query:q,label:'Activity',placeholder:'Choose an activity: search…',onPick:o=>{actId=o?.id||'';this.editing=read();}}));
   if(!actId&&!d.under&&d.activityId)d.under=layerHint(tax,d.activityId)||null;drawAct(actId?'':d.under||'');
   const dayBoxes=WEEKDAYS.map((w,i)=>h('label',{class:'sp-wd'},h('input',{type:'checkbox',value:String(i),checked:(d.days||[]).includes(i)}),h('span',{text:w.slice(0,3)})));
   const start=h('input',{type:'time',value:d.start||'','aria-label':'Start time'}),minutes=h('input',{type:'number',min:5,max:720,step:5,value:d.minutes||'','aria-label':'Minutes'});
   const from=h('input',{type:'date',value:d.from||''}),until=h('input',{type:'date',value:d.until||''});
   let pattern='';if(d.recurrence){try{pattern=zn({...d.recurrence,startTimeStr:''});}catch{pattern='Repeats';}}
   const structured=h('div',{class:'sp-structured'},h('div',{class:'sp-field'},h('span',{text:'Activity'}),act),d.recurrence?h('div',{class:'sp-field'},h('span',{text:'Repeats'}),h('p',{class:'sp-muted',text:pattern+' (from ↻ Recurring)'})):h('div',{class:'sp-field'},h('span',{text:'Days'}),h('div',{class:'sp-days'},dayBoxes)),
    h('div',{class:'sp-row'},field('Start',start),field('Minutes',minutes)),h('details',{},h('summary',{text:'Only between dates'}),h('div',{class:'sp-row'},field('From',from),field('Until',until))));
   const lock=h('input',{type:'checkbox',checked:!!d.lock,'aria-label':'Add them locked'}),auto=h('input',{type:'checkbox',checked:!!d.auto,'aria-label':'Add without asking'}),autoRow=h('div',{class:'sp-checks'},h('label',{class:'sp-check'},auto,h('span',{text:'Add without asking: Spirit writes these entries into the next 6 months itself (for fixed things like sleep)'})),
    h('label',{class:'sp-check'},lock,h('span',{text:'Add them locked: fixed at their time; nothing (Spirit included) moves them without asking you'})));
   const showKind=()=>{structured.hidden=autoRow.hidden=kind.value==='judgment';};kind.addEventListener('change',showKind);showKind();
   const read=()=>({...d,auto:kind.value!=='judgment'&&auto.checked,lock:kind.value!=='judgment'&&lock.checked,text:text.value.trim(),kind:kind.value,activityId:actId||null,under:actId?null:d.under||null,days:dayBoxes.map(b=>b.querySelector('input')).filter(i=>i.checked).map(i=>Number(i.value)),start:start.value||'',minutes:Number(minutes.value)||null,from:from.value||null,until:until.value||null});
   let stop=null;const cancel=h('button',{type:'button',hidden:true,onclick:()=>stop?.abort()},'Stop');
   const fill=h('button',{type:'button',onclick:async()=>{if(!text.value.trim()){status.textContent='Write the rule first.';return;}fill.disabled=true;stop=new AbortController();
    try{const t=await translateRule(text.value.trim(),{signal:stop.signal,onStage:()=>{status.textContent='Asking your model for the rest (up to a minute)…';cancel.hidden=false;}});
     kind.value=t.kind;if(t.activityId){actId=t.activityId;drawAct();}else if(t.under&&!actId){d.under=t.under;drawAct(t.under);}for(const b of dayBoxes){const i=b.querySelector('input');if(t.days.length)i.checked=t.days.includes(Number(i.value));}
     if(t.start)start.value=t.start;if(t.minutes)minutes.value=t.minutes;if(t.from)from.value=t.from;if(t.until)until.value=t.until;showKind();
     left.hidden=!t.leftOut;left.textContent=t.leftOut?`Not captured by the fields: "${t.leftOut}". Spirit will not apply that part by itself; keep it in the sentence, or add it as a separate "keep in mind" rule.`:'';
     const missing=t.kind==='judgment'?[]:[!t.activityId&&'the activity',!t.days.length&&'the days',!t.start&&'the start time',!t.minutes&&'the duration'].filter(Boolean);
     const how={read:'Read from your sentence.',model:'Read from your sentence, with help from your model.','partial-no-model':'Read from your sentence; no model is connected for the rest.','partial-timeout':'Your model did not answer within a minute; kept what was read from your sentence.','partial-stopped':'Stopped; kept what was read from your sentence.'}[t.how]||'';
     status.textContent=[how,...(t.notes||[]),missing.length?'Still to choose: '+missing.join(', ')+'.':'Not saved yet: check the fields, then press Save rule.'].filter(Boolean).join(' ');
     this.editing=read();save.classList.add('sp-attention');save.scrollIntoView({block:'nearest'});}
    catch(e){status.textContent=e.message;}finally{fill.disabled=false;cancel.hidden=true;stop=null;}}},'Fill in from my sentence');
   /* The draft survives switching tabs; only Save or Cancel ends it. */
   form.addEventListener('input',()=>{this.editing=read();});form.addEventListener('change',()=>{this.editing=read();});
   form.addEventListener('submit',e=>{e.preventDefault();const r=read();if(!r.text){status.textContent='Write the rule in your words.';return;}
    if(r.kind!=='judgment'&&!r.activityId&&r.under){status.textContent='Choose an activity at the last level: Spirit never adds a bucket or a layer that has activities under it.';return;}
    const problems=r.kind==='judgment'?[]:PersonalOSKernel.ruleProblems(r);if(problems.length){status.textContent=problems.join(' ');return;}
    if(r.kind!=='judgment'&&!choosable(taxonomy(),r.activityId)){status.textContent='Choose an activity at the last level: Spirit never adds a bucket or a layer that has activities under it.';return;}
    const {fromSuggestion,under,...rule}=r;if(fromSuggestion)acceptSuggestion(fromSuggestion,rule);else saveRule(rule);this.editing=null;const n=rule.auto?autoAdd():0;this.toast(n?`Rule saved; ${n} ${n===1?'entry':'entries'} added.`:'Rule saved.');this.render();});
   const save=h('button',{type:'submit',class:'sp-primary'},'Save rule');
   form.append(h('h4',{text:d.id?'Edit rule':'New rule'}),field('The rule in your words',text),h('div',{class:'sp-actions'},fill,cancel),left,field('What Spirit does with it',kind),structured,autoRow,status,
    h('div',{class:'sp-actions'},save,h('button',{type:'button',onclick:()=>{this.editing=null;this.render();}},'Cancel')));
   return form;},
  discuss(g){mem.chat.push({role:'assistant',text:`I noticed a habit: ${g.text}. ${g.why}. Should this be one of your day rules, or is something about it different (other days, another time, a condition)?`,at:Date.now()});remember();this.view='ask';this.render();},
  editRule(id){const r=mem.rules[id];if(!r)return;this.editing={...r};this.open('rules');},
  view_reconcile(){const wrap=h('div'),t=today(),items=overdueBetween(scanFrom(),t);
   wrap.append(h('p',{class:'sp-muted',text:'Planned entries whose time ended more than two hours ago and that you have not confirmed. Ticked ones are confirmed as done as planned; unticked ones are deleted. You can undo the whole batch afterwards.'}));
   if(!items.length){wrap.append(h('section',{class:'sp-card'},h('p',{text:'Nothing to confirm. Every planned entry that has ended is reconciled.'})));return wrap;}
   const boxes=[],card=h('section',{class:'sp-card sp-review'});let day=null;
   for(const it of items){if(it.date!==day){day=it.date;card.append(h('h4',{text:new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})}));}
    const box=h('input',{type:'checkbox',checked:true,'aria-label':`${it.label} ${xe(it.startMin)} on ${it.date} happened`});boxes.push([box,it]);
    card.append(h('label',{class:'sp-item sp-check'},box,h('span',{},h('b',{text:`${xe(it.startMin)} – ${xe(it.endMin)} · ${it.label}`}),it.note?h('small',{class:'sp-muted',text:' '+String(it.note).slice(0,120)}):null)));}
   const status=h('p',{class:'sp-muted',role:'status'});
   wrap.append(card,h('div',{class:'sp-actions'},
    h('button',{type:'button',class:'sp-primary',onclick:()=>{const r=reconcile(boxes.map(([b,it])=>({date:it.date,id:it.id,happened:b.checked})),'review');
      this.lastUndo=r.undo;this.toast(`${r.confirmed} confirmed, ${r.deleted} deleted.`);this.render();}},`Confirm ${items.length} ${items.length===1?'entry':'entries'}`),
    h('button',{type:'button',onclick:()=>{for(const [b] of boxes)b.checked=true;}},'Tick all'),h('button',{type:'button',onclick:()=>{for(const [b] of boxes)b.checked=false;}},'Untick all')),status);
   return wrap;},
  /* The $ still asking, every day at once (v0.9.154): a price for each that cost something, empty = no cost. */
  view_prices(){const wrap=h('div'),P=window.Stage2Price,items=unpricedBetween(scanFrom(),today());
   wrap.append(h('p',{class:'sp-muted',text:'Entries whose $ still asks, more than two hours after they ended. Give a price to those that cost something (it goes to the category this activity\'s last price had); those left empty are saved as no cost. You can undo the whole batch afterwards.'}));
   if(!items.length||!P){wrap.append(h('section',{class:'sp-card'},h('p',{text:'Nothing to price. Every entry that has ended has its answer.'})));return wrap;}
   const boxes=[],card=h('section',{class:'sp-card sp-review sp-prices'});let day=null;
   for(const it of items){if(it.date!==day){day=it.date;card.append(h('h4',{text:new Date(day+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})}));}
    const box=h('input',{type:'text',inputmode:'decimal',autocomplete:'off',placeholder:'0.00',class:'sp-price-in','aria-label':`Price of ${it.label} at ${xe(it.startMin)} on ${it.date}`});boxes.push([box,it]);
    card.append(h('label',{class:'sp-item sp-price-line'},h('span',{},h('b',{text:`${xe(it.startMin)} – ${xe(it.endMin)} · ${it.label}`})),box));}
   const status=h('p',{class:'sp-muted',role:'status'});
   wrap.append(card,h('div',{class:'sp-actions'},
    h('button',{type:'button',class:'sp-primary',onclick:()=>{const bad=boxes.find(([b])=>Number.isNaN(P.amount(b.value)));
      if(bad){status.textContent='An amount is a number, like 12.50.';bad[0].setAttribute('aria-invalid','true');bad[0].focus();return;}
      const r=answerPrices(boxes.map(([b,it])=>({date:it.date,id:it.id,amount:P.amount(b.value)||0})),'review');
      this.lastUndo=r.undo;this.toast(`${r.priced} priced, ${r.none} with no cost.`);this.render();}},`Save ${items.length} ${items.length===1?'entry':'entries'}`)),status);
   return wrap;},
  /* Companions' questions: Spirit's draft (from cited sources only), the owner's answer, and what sharing reveals. */
  /* Attach a document / Add link, with the chosen items shown as removable chips. */
  attachControls(key,status){const att=(this.qAttach??={})[key]??={files:[],links:[]},chips=h('div',{class:'sp-q-attached'});
   const showChips=()=>{chips.replaceChildren(...att.files.map((f,i)=>h('span',{class:'sp-chip'},'📄 '+f.name,h('button',{type:'button','aria-label':'Remove '+f.name,onclick:()=>{att.files.splice(i,1);showChips();}},'✕'))),
    ...att.links.map((l,i)=>h('span',{class:'sp-chip'},'🔗 '+l,h('button',{type:'button','aria-label':'Remove '+l,onclick:()=>{att.links.splice(i,1);showChips();}},'✕'))));};showChips();
   const pick=h('input',{type:'file',multiple:'',hidden:'','aria-label':'Attach documents to your answer',onchange:e=>{att.files.push(...e.target.files);e.target.value='';showChips();}});
   const linkIn=h('input',{type:'url',placeholder:'https://…','aria-label':'Link to give with your answer'});
   const addLink=()=>{try{const u=new URL(linkIn.value.trim());if(!/^https?:$/.test(u.protocol))throw 0;att.links.push(u.href);linkIn.value='';showChips();}catch{status.textContent='Enter a full web address, starting with https://';}};
   linkIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addLink();}});
   return [h('div',{class:'sp-q-attach'},h('button',{type:'button',class:'sp-mini',onclick:()=>pick.click()},'Attach a document'),pick,linkIn,h('button',{type:'button',class:'sp-mini',onclick:addLink},'Add link')),chips,att];},
  view_questions(){const wrap=h('div');if(!this.qLoaded){this.qLoaded=true;refreshQuestions({force:true}).then(()=>{if(this.view==='questions')this.render();});}
   wrap.append(h('div',{class:'sp-row sp-q-head'},h('p',{class:'sp-muted',text:'Questions your companions are waiting on. Spirit drafts your answers from what you have answered before and marks where each sentence comes from; nothing is sent until you press Share.'}),
    h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-mini',onclick:()=>{this.view='learned';this.render();}},`What I've learned (${livePrefs().length})`),
     h('button',{type:'button',class:'sp-mini','aria-pressed':String(!!mem.foldAll),title:'Show every question and item open, or one line each',onclick:()=>{mem.foldAll=!mem.foldAll;remember();this.render();}},mem.foldAll?'Fold all':'Open all'),
     h('button',{type:'button',class:'sp-mini',onclick:async ev=>{ev.target.disabled=true;await refreshQuestions({force:true});this.render();}},companionQ.loading?'Checking…':'Check now'))));
   if(companionQ.error)wrap.append(h('p',{class:'sp-warn',text:companionQ.error}));
   /* Give a companion a task in one line; its AI writes the full assignment back for review. */
   if(companionQ.list.length){const pick=h('select',{'aria-label':'Companion for the new task'},...companionQ.list.map(c=>h('option',{value:c.id},c.config?.name||'Companion')));pick.value=this.taskFor||companionQ.list[0].id;pick.onchange=()=>{this.taskFor=pick.value;};
    const brief=h('textarea',{rows:2,'aria-label':'The task in a line',placeholder:'The task in a line, e.g. timeline of all USCIS notices as a table'}),st=h('small',{class:'sp-muted',role:'status'});brief.value=this.taskBrief||'';brief.oninput=()=>{this.taskBrief=brief.value;};
    wrap.append(h('section',{class:'sp-card sp-new-task'},h('h4',{text:'Give a task'}),h('div',{class:'sp-row'},pick),brief,st,
     h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;st.textContent='Sending to its AI to draft…';const r=await draftTask(pick.value,brief.value).catch(e=>({ok:false,reason:e.message}));
      if(r.ok){this.taskBrief='';this.toast('Sent. The draft comes back here for your review.');await refreshQuestions({force:true}).catch(()=>{});this.render();}else{st.textContent=r.reason;ev.target.disabled=false;}}},'Send for drafting'))));}
   if((companionQ.notes||[]).length){const sec=h('section',{class:'sp-card sp-notes'},h('h4',{text:'Notes'}));
    for(const n of companionQ.notes)sec.append(h('div',{class:'sp-item sp-note'},h('small',{text:n.text}),h('button',{type:'button',class:'sp-mini',onclick:()=>{n.seen=true;mem.companionNotes=(mem.companionNotes||[]).filter(x=>!x.seen);companionQ.notes=mem.companionNotes;remember();dataVersion++;UI.signal();this.render();}},'OK')));
    wrap.append(sec);}
   if(companionQ.workerWarning)wrap.append(h('section',{class:'sp-card sp-warn'},h('h4',{text:'The companion worker is running, with a warning'}),h('small',{text:companionQ.workerWarning})));
   if(companionQ.oldWorker?.size)wrap.append(h('section',{class:'sp-card sp-warn'},h('h4',{text:'Your companion worker needs redeploying'}),h('small',{text:'The worker running in Supabase is older than this app, so follow-ups and drafted tasks cannot come back. Paste supabase/functions/companion-worker/dashboard.ts into the companion-worker function in Supabase and deploy it.'})));
   if(companionQ.drafts.length){const sec=h('section',{class:'sp-card sp-drafts'},h('h4',{text:'Drafted tasks'}));
    for(const d of companionQ.drafts){const st=h('small',{class:'sp-muted',role:'status'});
     if(!d.draft){const old=companionQ.oldWorker?.has(d.companionId),again=label=>h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;st.textContent='Asking its AI…';const r=await redraftTask(d).catch(e=>({ok:false,reason:e.message}));if(r.ok){st.textContent='';await refreshQuestions({force:true}).catch(()=>{});this.render();}else{st.textContent=r.reason;ev.target.disabled=false;}}},label);
      const asIs=h('button',{type:'button',title:'Use your line as the task, without the AI\'s draft',onclick:async ev=>{ev.target.disabled=true;const r=await reviewDraft(d,{approve:true,note:d.brief,minutes:30}).catch(e=>({ok:false,reason:e.message}));if(r.ok){this.toast('Your line is the task now; it is in '+d.companion+'\'s list.');this.render();}else{st.textContent=r.reason;ev.target.disabled=false;}}},'Use my line as is');
      const text={pending:'Its AI is drafting it…',failed:'Its AI could not draft it'+(d.error?': '+String(d.error).slice(0,160):'.'),unsent:'It never reached its AI (the start was refused).',
       nodraft:'Its AI ran it but sent no draft back'+(old?'. Your companion worker is out of date: redeploy it (supabase/functions/companion-worker/dashboard.ts), then Ask again.':'. Ask again, or use your line as the task.')}[d.state]||'Waiting for its AI.';
      sec.append(h('div',{class:'sp-item sp-draft'},h('div',{},h('b',{text:`${d.companion}: ${d.brief}`}),h('small',{class:'sp-muted',text}),st),
       h('div',{class:'sp-row'},d.state==='pending'?null:again(d.state==='unsent'?'Send now':'Ask again'),d.state==='pending'?null:asIs,
        d.wrote&&d.state==='nodraft'?h('button',{type:'button',onclick:()=>stage2OpenReader({title:d.companion+' · what its AI wrote',text:d.wrote})},'Read what it wrote'):null,
        h('button',{type:'button',onclick:async()=>{await reviewDraft(d,{approve:false});this.render();}},'Discard'))));continue;}
     const note=h('textarea',{rows:6,'aria-label':'The drafted assignment'});note.value=d.draft.note;const done=h('input',{'aria-label':'Done when',value:d.draft.doneWhen||''});
     sec.append(h('div',{class:'sp-item sp-draft sp-draft-ready'},h('div',{},h('b',{text:`${d.companion} drafted your task "${d.brief}"`}),d.understood?h('small',{class:'sp-muted',text:'What it understood: '+d.understood.split('\n')[0].slice(0,300)}):null,
       note,h('label',{},h('span',{text:'Done when '}),done),st,
       h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;const r=await reviewDraft(d,{approve:true,note:note.value,doneWhen:done.value}).catch(e=>({ok:false,reason:e.message}));if(r.ok){this.toast('Approved: it is in '+d.companion+'\'s list.');this.render();}else{st.textContent=r.reason;ev.target.disabled=false;}}},'Approve'),
        h('button',{type:'button',onclick:()=>stage2OpenReader({title:d.companion+' · drafted task',text:d.draft.note+(d.draft.doneWhen?'\n\n**Done when:** '+d.draft.doneWhen:'')})},'Read'),
        h('button',{type:'button',onclick:async()=>{await reviewDraft(d,{approve:false});this.render();}},'Discard')))));}
    wrap.append(sec);}
   if(companionQ.idle.length){const sec=h('section',{class:'sp-card sp-idle'},h('h4',{text:'Idle'}));
    for(const r of companionQ.idle){const st=h('small',{class:'sp-muted',role:'status'});
     const act=r.action==='start'?h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;st.textContent=r.due?'Starting…':'Moving it to now and starting…';const x=await startNow(r).catch(e=>({ok:false,reason:e.message}));if(x.ok){this.toast(`Started "${r.entry.title}" now.`);this.render();}else{st.textContent=x.reason;ev.target.disabled=false;}}},r.fix==='autorun'?'Start it, and let it run on its own':'Start it now')
      :r.reason==='offline'?h('details',{class:'sp-howto'},h('summary',{text:'How to check'}),h('ol',{},
        h('li',{text:'Supabase › Edge Functions › companion-worker: the latest deployment succeeded, and its Logs show a call every minute without errors.'}),
        h('li',{text:'SQL editor: select last_seen, now()-last_seen as ago, ready, model, error from pos_companion.worker_health;'}),
        h('li',{text:'SQL editor: select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;  (the every-minute call runs)'}),
        h('li',{text:'SQL editor: select status_code, left(content::text,200), created from net._http_response order by created desc limit 5;  (401 = the worker token does not match; 5xx = the worker failed)'})))
      :r.action==='give'?h('button',{type:'button',class:'sp-primary',onclick:()=>{this.taskFor=r.companionId;const card=document.querySelector('.sp-new-task');if(card){const sel=card.querySelector('select');if(sel)sel.value=r.companionId;card.scrollIntoView({block:'center'});card.querySelector('textarea')?.focus();}}},'Give it a task')
      :r.action==='answer'?h('button',{type:'button',class:'sp-primary',onclick:()=>{document.querySelector('.sp-q-section')?.scrollIntoView({block:'start'});}},'See the questions')
      :r.action==='brief'?h('button',{type:'button',class:'sp-primary',onclick:()=>openReview({...r,kind:'brief'})},'Open its Brief')
      :r.action==='draft'?h('button',{type:'button',class:'sp-primary',onclick:()=>openReview({...r,kind:'draft'})},'Ask it to draft its plan')
      :r.action==='open'?h('button',{type:'button',class:'sp-primary',onclick:()=>openReview({...r,kind:'open'})},'Open '+r.companion):null;
     sec.append(h('div',{class:'sp-item sp-idle-item','data-reason':r.reason},h('div',{},h('b',{text:r.companion+' · '+r.since}),h('small',{class:'sp-muted',text:r.text}),st),
      h('div',{class:'sp-row'},act,h('button',{type:'button',onclick:()=>{idleLater(r);this.render();}},'Not now'))));}
    wrap.append(sec);}
   if(companionQ.needs.length){const sec=h('section',{class:'sp-card sp-needs'},h('h4',{text:'Waiting on you'}));
    for(const n of companionQ.needs){const box=h('textarea',{rows:3,'aria-label':'Your reply to '+n.companion,placeholder:'Your reply…'}),st=h('small',{class:'sp-muted',role:'status'});
     const [attachRow,chips,att]=this.attachControls('run:'+n.runId,st);
     const doc=PersonalOSMarkdown.render(n.handover||n.summary);doc.classList.add('sp-run-text');
     sec.append(h('div',{class:'sp-item sp-need'},h('div',{},h('b',{text:`${n.companion} stopped on ${n.what} and needs you`}),doc,
      h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-mini',onclick:()=>readRun(n)},'Read everything it wrote')),box,attachRow,chips,st,
      h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;st.textContent='Sending…';st.textContent=att.files.length?'Uploading and sending…':'Sending…';const r=await replyToRun(n,box.value,{files:att.files,links:att.links}).catch(e=>({ok:false,reason:e.message}));if(r.ok){delete this.qAttach?.['run:'+n.runId];this.toast('Reply sent to '+n.companion+'.');this.render();}else{st.textContent=r.reason;ev.target.disabled=false;}}},'Send reply'),
       h('button',{type:'button',onclick:()=>{markSeen(n);this.render();}},'Nothing to add')))));}
    wrap.append(sec);}
   if(companionQ.results.length){const sec=h('section',{class:'sp-card sp-results'},h('h4',{text:'New results'}));
    for(const r of companionQ.results)sec.append(h('div',{class:'sp-item sp-result'},h('div',{},h('b',{text:r.document?`${r.companion} wrote "${r.document.title||'a document'}" for ${r.what}`:`${r.companion} finished ${r.what}`}),h('small',{class:'sp-muted',text:new Date(r.at).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})})),
     h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-primary',onclick:()=>readRun(r)},r.document?'Read the document':'Read'),h('button',{type:'button',onclick:()=>{markSeen(r);this.render();}},'Seen'))));
    wrap.append(sec);}
   if(companionQ.reviews.length){const sec=h('section',{class:'sp-card sp-reviews'},h('h4',{text:'To review'}));
    for(const r of companionQ.reviews)sec.append(h('div',{class:'sp-item sp-review','data-kind':r.kind},h('div',{},h('b',{text:r.title}),r.detail?h('small',{class:'sp-muted',text:r.detail}):null),
     h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-primary',onclick:()=>openReview(r)},'Review'),h('button',{type:'button',onclick:()=>{reviewLater(r);this.render();}},'Not now'),
      r.kind==='proposal'?h('button',{type:'button',class:'sp-primary',onclick:async ev=>{ev.target.disabled=true;const x=await decideProposal(r,true).catch(e=>({ok:false,reason:e.message}));if(!x.ok){this.toast(x.reason);ev.target.disabled=false;}this.render();}},r.proposalKind==='reached'?'Yes, reached':'Accept'):null,
      r.kind==='proposal'?h('button',{type:'button',onclick:async ev=>{ev.target.disabled=true;const x=await decideProposal(r,false).catch(e=>({ok:false,reason:e.message}));if(!x.ok){this.toast(x.reason);ev.target.disabled=false;}this.render();}},'Decline'):null,
      ['tomorrow','week'].includes(r.kind)?h('button',{type:'button',onclick:async ev=>{ev.target.disabled=true;await declineReview(r).catch(e=>this.toast('Could not decline: '+e.message));this.render();}},'Decline'):null)));
    wrap.append(sec);}
   if(companionQ.items.length)wrap.append(h('h4',{class:'sp-q-section',text:'Questions'}));
   if(!companionQ.items.length&&!companionQ.reviews.length&&!companionQ.idle.length&&!companionQ.needs.length&&!companionQ.results.length&&!companionQ.error)wrap.append(h('p',{class:'sp-muted',text:companionQ.at?'Nothing from your companions is waiting for you.':'Checking your companions…'}));
   for(const item of companionQ.items){const key=item.companionId+':'+item.q.id,d=mem.qdrafts[key],q=item.q;
    /* The owner's text is never replaced: it is kept on this device as it is typed, and a draft goes
       into the box only when the box is empty; otherwise the draft waits beside it (Use it, Insert). */
    const typed=this.qText?.[key]??mem.qtyped[key]?.text??'',fresh=d?.text&&!d.placed;
    const box=h('textarea',{rows:5,'aria-label':'Your answer to '+q.title,placeholder:'Your answer…'});
    const keep=()=>{(this.qText??={})[key]=box.value;if(box.value.trim())mem.qtyped[key]={text:box.value,at:Date.now()};else delete mem.qtyped[key];clearTimeout(this.qSaveT);this.qSaveT=setTimeout(remember,400);};
    box.addEventListener('input',keep);box.addEventListener('change',()=>{clearTimeout(this.qSaveT);remember();});
    let pending=null;
    if(!typed.trim()&&fresh){box.value=d.text;d.placed=true;(this.qText??={})[key]=d.text;remember();}
    else{box.value=typed;if(fresh){const place=v=>{box.value=v;keep();d.placed=true;remember();this.render();};
     pending=h('div',{class:'sp-q-pending'},h('small',{class:'sp-muted',text:'Spirit\'s draft. Your text above is kept; take what you want from this.'}),h('p',{class:'sp-q-pending-text',text:d.text}),
      h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-mini',onclick:()=>place(d.text)},'Use it instead'),
       h('button',{type:'button',class:'sp-mini',onclick:()=>{const at=box.selectionStart??box.value.length,v=box.value;place(v.slice(0,at)+(at&&!/\s$/.test(v.slice(0,at))?'\n\n':'')+d.text+v.slice(at));}},'Insert'),
       h('button',{type:'button',class:'sp-mini sp-quiet',onclick:()=>{d.placed=true;remember();this.render();}},'Dismiss')));}}
    const status=h('p',{class:'sp-muted',role:'status'});
    /* Documents and links that go with the answer. */
    const [attachRow,chips,att]=this.attachControls(key,status);
    const send=async(opts)=>{if(!opts.decline&&/\[\?[^\]]*\]/.test(box.value)&&!confirm('Your answer still has gaps marked [? …]. Send it anyway?'))return;status.textContent=att.files.length?'Uploading and sending…':'Sending…';opts={...opts,files:att.files,links:att.links};const r=await answerQuestion(item,box.value,opts).catch(e=>({ok:false,reason:e.message}));if(r.ok){delete this.qText?.[key];delete this.qAttach?.[key];delete mem.qtyped[key];remember();this.toast(opts.decline?'Question declined.':'Answer sent to '+item.companion+'.');this.render();}else{status.textContent=r.reason;if(r.changed){await refreshQuestions({force:true});this.render();}}};
    const sources=d?.sources||[],others=sources.filter(s=>s.origin!=='same'),rs=refineState(item);if(rs.state==='waiting')this.pollRefine();
    const reveal=others.length?`Sharing with sources would show ${item.companion}: `+[...new Set(others.map(s=>s.origin==='personal'?'your own '+({entry:'entries',goal:'goals',reflection:'reflections',note:'notes',answer:'answers'}[s.where]||s.where):s.origin==='learned'?'what Spirit learned about you':'material from other companions'))].join(' and ')+'.':'';
    wrap.append(h('section',{class:'sp-card sp-question','data-blocking':String(!!q.blocking)},
     h('div',{class:'sp-q-meta'},h('b',{text:item.companion}),q.blocking?h('span',{class:'sp-tag sp-tag-warn',text:'blocking work'}):null,h('span',{class:'sp-tag',text:q.kind==='investigable'?'it can investigate':'needs you'}),q.status==='proposed'?h('span',{class:'sp-tag',text:'it proposed an answer'}):null),
     h('h4',{class:'sp-q-title',text:q.title||'(no question text)'}),q.body?h('p',{class:'sp-q-body',text:q.body}):null,
     q.basis&&!q.proposedAnswer?h('div',{class:'sp-q-context'},h('small',{class:'sp-muted',text:'What '+item.companion+' knows so far'}),h('p',{text:q.basis})):null,
     item.linked.length?h('small',{class:'sp-muted',text:'Waiting on it: '+item.linked.join(' · ')}):null,
     q.proposedAnswer?h('details',{class:'sp-q-proposed'},h('summary',{text:`${item.companion}'s own proposed answer`}),h('p',{text:q.proposedAnswer}),q.basis?h('small',{class:'sp-muted',text:q.basis}):null,
      h('button',{type:'button',class:'sp-mini',onclick:()=>{box.value=q.proposedAnswer;keep();}},'Use it as a start')):null,
     d?.kind==='predraft'&&!d.noModel?h('p',{class:'sp-muted sp-q-legend',text:d.skeleton?'Spirit has nothing to go on yet: fill in the gap marked [? …]. It learns from each answer you send.':'Spirit\'s draft from your earlier answers and what it has learned about you: [A1] you said it before, [≈A1] or [≈P1] Spirit inferred it, [? …] only you know. The marks are removed when you send.'}):
     d?h('p',{class:d.none||d.noModel?'sp-warn':'sp-muted',text:d.none?(sources.length?'Your records have related material (below), but not the answer. Answer it yourself.':'Nothing reliable in your records answers this. Answer it yourself.')+(typed.trim()?' Your text is kept.':''):d.noModel?'No model is connected, so there is no draft; the sources Spirit found are below.':'Drafted by Spirit from the sources below. Check it before sharing.'}):null,
     box,pending,
     h('div',{class:'sp-actions sp-q-tools'},
      h('button',{type:'button',class:'sp-primary-soft',disabled:rs.state==='waiting',title:`Send what is in the box to ${item.companion}, which suggests edits for you to take or leave. Nothing is answered yet.`,onclick:async ev=>{ev.target.disabled=true;status.textContent=`Asking ${item.companion}…`;
        const r=await refineAnswer(item,box.value).catch(e=>({ok:false,reason:e.message}));if(!r.ok){status.textContent=r.reason;ev.target.disabled=false;if(r.changed){await refreshQuestions({force:true});this.render();}return;}status.textContent='';await refreshQuestions({force:true}).catch(()=>{});this.render();}},rs.state==='ready'?`Improve again with ${item.companion}`:`Improve with ${item.companion}`),
      h('button',{type:'button',title:'Spirit looks in your entries, notes, reflections and goals, and in other companions\' work, and offers what it finds beside your text',onclick:async ev=>{ev.target.disabled=true;ev.target.textContent='Checking…';try{await draftAnswer(item);}catch(e){this.toast('Could not check: '+e.message);}this.render();}},d?'Check my notes again':'Check my notes')),
     this.refineView(item,rs,box,keep),
     sources.length?h('details',{class:'sp-q-sources',open:true},h('summary',{text:`Sources (${sources.length})`}),...sources.map(s=>h('div',{class:'sp-q-source','data-origin':s.origin},h('b',{text:`[${s.n}] ${s.label}`}),s.origin==='same'?null:h('span',{class:'sp-tag',text:s.origin==='personal'?'not visible to '+item.companion:s.origin==='learned'?'learned by Spirit':'from another companion'}),h('p',{text:s.excerpt})))):null,
     attachRow,chips,reveal?h('small',{class:'sp-muted',text:reveal}):null,status,
     h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-primary',onclick:()=>send({})},'Share answer'),
      sources.length?h('button',{type:'button',onclick:()=>send({withSources:true}),title:'Also give the excerpts you cited with [n], for this answer only'},'Share answer and sources'):null,
      h('button',{type:'button',onclick:()=>{questionLater(item);this.render();}},'Not now'),
      h('button',{type:'button',class:'sp-quiet',onclick:()=>{if(confirm('Decline this question? '+item.companion+' will see it as declined.'))send({decline:true});}},'Decline'))));}
   this.foldItems(wrap);return wrap;},
  /* Questions and things to review show as one line each (who, what, and whether you started writing);
     one opens at a time, so the one you write in has the room. Which one is open is kept while you work. */
  foldItems(wrap){if(mem.foldAll)return;const items=[...wrap.querySelectorAll('.sp-question,.sp-need,.sp-draft-ready,.sp-review,.sp-result')];if(!items.length)return;
   const keys=items.map(el=>{const title=el.matches('.sp-question')?el.querySelector('.sp-q-title'):el.querySelector('b');return (el.className.split(' ').find(c=>/^sp-(question|need|draft-ready|review|result)$/.test(c))||'')+':'+(title?.textContent||'');});
   if(this.foldOpen===undefined&&items.length===1)this.foldOpen=keys[0];
   items.forEach((el,i)=>{const key=keys[i],open=this.foldOpen===key;
    const head=h('button',{type:'button',class:'sp-tog-head','aria-expanded':String(open)});
    const started=[...el.querySelectorAll('textarea')].some(t=>t.value.trim()&&!t.closest('.sp-draft-ready')),tag=started?h('span',{class:'sp-tag sp-tag-draft',text:'your draft'}):null,chev=h('span',{class:'sp-tog-chev','aria-hidden':'true',text:open?'▾':'▸'});
    if(el.matches('.sp-question')){const meta=el.querySelector('.sp-q-meta'),title=el.querySelector('.sp-q-title');head.append(meta,tag||'',chev,title);}
    else{const b=el.querySelector('b');head.append(h('span',{class:'sp-tog-title'},b),tag||'',chev);}
    head.onclick=()=>{this.foldOpen=open?null:key;this.render();if(!open)requestAnimationFrame(()=>{const now=[...document.querySelectorAll('.sp-tog.sp-open')][0];now?.scrollIntoView({block:'start',behavior:'smooth'});now?.querySelector('textarea')?.focus({preventScroll:true});});};
    el.classList.add('sp-tog');if(open)el.classList.add('sp-open');el.prepend(head);});},
  /* What the companion made of the owner's draft: its edits to take one by one, what it still needs, its concerns. */
  refineView(item,rs,box,keep){const who=item.companion;
   if(rs.state==='waiting'){const ord=n=>n+(['th','st','nd','rd'][(n%100-20)%10]||['th','st','nd','rd'][n%100]||'th');
    return h('p',{class:'sp-muted sp-q-refine',role:'status',text:rs.ahead?`Queued: ${who} improves this after the ${rs.ahead===1?'one':rs.ahead} ahead of it (${ord(rs.ahead+1)} in line). You can keep editing.`:`${who} is improving your draft on its deep model. This usually takes a minute or two; you can keep editing.`});}
   if(rs.state==='failed')return h('p',{class:'sp-warn sp-q-refine',text:`${who} could not improve it: ${rs.why}`});
   if(rs.state!=='ready')return null;
   const dr=rs.draft,local=mem.qrefine[rs.key]||{};
   if(local.closed===dr.runId)return h('p',{class:'sp-muted sp-q-refine'},local.applied?`Took ${local.applied} of ${who}'s edits. `:`${who}'s edits are put aside. `,h('button',{type:'button',class:'sp-mini',onclick:()=>{delete local.closed;remember();this.render();}},'Show them again'));
   const KIND={fact:'From its records',domain:'From its field',wording:'Wording',gap:'Needs you'};
   const picks=(dr.changes||[]).map(()=>true);
   const rows=(dr.changes||[]).map((c,i)=>h('label',{class:'sp-q-edit','data-kind':c.kind},
    h('input',{type:'checkbox',checked:true,onchange:ev=>{picks[i]=ev.target.checked;}}),
    h('span',{class:'sp-q-edit-body'},h('span',{class:'sp-tag',text:KIND[c.kind]||c.kind}),' ',
     c.before?h('del',{text:c.before}):h('small',{class:'sp-muted',text:'Add: '}),c.before?' → ':'',c.after?h('ins',{text:c.after}):h('small',{class:'sp-muted',text:'(remove)'}),
     c.why?h('small',{class:'sp-muted sp-q-edit-why',text:c.why}):null)));
   const changed=String(dr.basedOn||'').trim()!==box.value.trim();
   return h('section',{class:'sp-q-improve','aria-label':who+'\'s improvements'},
    h('h5',{text:`${who}'s improvements`}),dr.summary?h('p',{class:'sp-muted',text:dr.summary}):null,
    changed?h('small',{class:'sp-muted',text:'Made for the draft you sent. An edit whose passage is no longer in your text is skipped.'}):null,
    rows.length?h('div',{class:'sp-q-edits'},...rows):h('p',{class:'sp-muted',text:`${who} suggests no changes.`}),
    dr.needs?.length?h('div',{class:'sp-q-needs'},h('small',{text:'Still needed from you'}),h('ul',{},...dr.needs.map(n=>h('li',{text:n})))):null,
    dr.concerns?.length?h('div',{class:'sp-q-concerns'},h('small',{text:'Its concerns'}),h('ul',{},...dr.concerns.map(n=>h('li',{text:n})))):null,
    h('div',{class:'sp-actions'},
     rows.length?h('button',{type:'button',class:'sp-primary-soft',onclick:()=>{const chosen=(dr.changes||[]).filter((c,i)=>picks[i]);const r=applyEdits(box.value,chosen);box.value=r.text;keep();
      mem.qrefine[rs.key]={...local,at:Date.now(),closed:dr.runId,applied:r.applied,edits:chosen.length};remember();
      this.toast(r.skipped?`Took ${r.applied} edits; ${r.skipped} skipped because that passage is no longer in your text.`:`Took ${r.applied} ${r.applied===1?'edit':'edits'} from ${who}.`);this.render();}},'Take the ticked edits'):null,
     h('button',{type:'button',class:'sp-quiet',onclick:()=>{mem.qrefine[rs.key]={...local,at:Date.now(),closed:dr.runId,applied:0};remember();this.render();}},'Put aside')));},
  /* While an improvement is on its way, check every 15 seconds; redraw only when something changed. */
  pollRefine(){if(this.qPollT)return;this.qPollT=setTimeout(async()=>{this.qPollT=null;if(!(stage2Workspaces.isActive('spirit')&&this.view==='questions'))return;
   const sig=()=>companionQ.items.map(i=>{const r=refineState(i);return i.companionId+':'+i.q.id+':'+r.state+':'+(r.draft?.runId||'');}).join('|'),before=sig();
   await refreshQuestions({force:true}).catch(()=>{});if(sig()!==before)this.render();else if(companionQ.items.some(i=>refineState(i).state==='waiting'))this.pollRefine();},15000);},
  /* What Spirit learned about the owner from their answers: every note, where it came from, Edit and Forget; how much of its drafts the owner kept. */
  view_learned(){const wrap=h('div');
   wrap.append(h('div',{class:'sp-row'},h('button',{type:'button',class:'sp-mini',onclick:()=>{this.view='questions';this.render();}},'← Companions')),
    h('p',{class:'sp-muted',text:'Spirit learns these from the answers you send your companions, with your local model, and drafts your next answers from them. They stay on your devices; companions never see them. Edit or forget anything here.'}));
   const live=livePrefs().sort((a,b)=>(b.confirmed||0)-(a.confirmed||0)||b.updatedAt.localeCompare(a.updatedAt)),recs=Object.values(mem.arecs||{}).filter(r=>!r.withdrawn);
   const sec=h('section',{class:'sp-card sp-learned'},h('h4',{text:`Notes about you (${live.length})`}));
   if(!live.length)sec.append(h('p',{class:'sp-muted',text:'Nothing yet. Spirit learns from each answer you send.'}));
   for(const p of live){const from=(p.from||[]).map(id=>mem.arecs[id]).filter(r=>r&&!r.withdrawn);
    const row=h('div',{class:'sp-pref'},h('p',{class:'sp-pref-text',text:p.text}),
     h('small',{class:'sp-muted',text:`From ${from.length?from.map(r=>`your answer to ${r.companion} ("${r.question.slice(0,60)}")`).join('; '):'an earlier answer'} · confirmed ${p.confirmed||0}${p.contradicted?`, contradicted ${p.contradicted}`:''}`}),
     h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-mini',onclick:()=>{const t=prompt('Edit what Spirit learned',p.text);if(t==null)return;const x=t.trim();if(!x)return;Object.assign(mem.prefs[p.id],{text:x.slice(0,240),updatedAt:new Date().toISOString(),edited:true});remember();journal('action',`Edited a note Spirit learned: "${x.slice(0,80)}"`);this.render();}},'Edit'),
      h('button',{type:'button',class:'sp-mini sp-quiet',onclick:()=>{Object.assign(mem.prefs[p.id],{forgotten:true,updatedAt:new Date().toISOString()});remember();journal('action',`Forgot a note Spirit learned: "${p.text.slice(0,80)}"`);this.render();}},'Forget')));
    sec.append(row);}
   wrap.append(sec);
   const retired=Object.values(mem.prefs||{}).filter(p=>p.retired&&!p.forgotten);
   if(retired.length)wrap.append(h('details',{class:'sp-card'},h('summary',{text:`Retired after two contradictions (${retired.length})`}),...retired.map(p=>h('p',{class:'sp-muted',text:p.text}))));
   const scored=recs.filter(r=>r.kept!=null).sort((a,b)=>b.at.localeCompare(a.at));
   if(scored.length){const avg=xs=>Math.round(xs.reduce((k,r)=>k+r.kept,0)/xs.length),last=scored.slice(0,10),before=scored.slice(10,20);
    wrap.append(h('section',{class:'sp-card'},h('h4',{text:'How much of Spirit\'s drafts you kept'}),
     h('p',{text:`${avg(last)}% on average over your last ${last.length} ${last.length===1?'answer':'answers'}`+(before.length?`, against ${avg(before)}% over the ${before.length} before.`:'.')}),
     ...last.map(r=>h('small',{class:'sp-muted sp-kept',text:`${r.kept}% · ${r.companion}: "${r.question.slice(0,70)}"`}))));}
   return wrap;},
  view_activity(){const wrap=h('div'),me=Memory.device();
   const items=[...journalItems().map(i=>({...i,mine:i.device===me})),...mem.chat.filter(m=>m.at).map(m=>({at:new Date(m.at).toISOString(),kind:'message',role:m.role,text:m.text,mine:true,undoId:m.undo}))]
    .sort((a,b)=>b.at.localeCompare(a.at)).slice(0,500);
   wrap.append(h('p',{class:'sp-muted',text:'Everything Spirit does is kept here, synced between your devices, like your own entries. Conversations and what was sent to the model stay on the device where they happened, for 30 days.'}));
   if(!items.length){wrap.append(h('p',{class:'sp-muted',text:'Nothing yet.'}));return wrap;}
   let day=null,card=null;
   for(const i of items){const d=new Date(i.at),key=d.toDateString();
    if(key!==day){day=key;card=h('section',{class:'sp-card sp-activity'},h('h4',{text:d.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})}));wrap.append(card);}
    const time=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}),undo=i.data?.undo||i.undoId;
    const tag=i.kind==='message'?(i.role==='user'?'You':'Spirit'):{action:'Spirit',model:'Model',conversation:'Chat'}[i.kind]||i.kind;
    card.append(h('div',{class:'sp-act','data-kind':i.kind},h('span',{class:'sp-act-time',text:time}),h('span',{class:'sp-act-tag',text:tag}),
     h('span',{class:'sp-act-text',text:i.text+(i.mine?'':' (another device)')}),
     undo&&mem.undos[undo]&&!mem.undos[undo].undone?h('button',{type:'button',class:'sp-mini',onclick:async ev=>{if(mem.undos[undo].kind==='continue'){undoContinue(undo);this.toast('Undone.');}else if(mem.undos[undo].kind==='answer'){ev.target.disabled=true;const ok=await undoAnswer(undo).catch(()=>false);this.toast(ok?'Answer taken back.':'Could not take it back: the companion already changed the question.');}else{undoBatch(undo);this.toast('Undone.');}this.render();}},'Undo'):null,
     i.mine?this.exchangeView(i.data?.exchanges):null));}
   return wrap;},
  /* The model calls behind one journal line: each message sent and the reply, folded away. */
  exchangeView(ids){const xs=(ids||[]).map(id=>mem.exchanges.find(x=>x.id===id)).filter(Boolean);if(!xs.length)return null;
   const role={system:'Instructions',user:'Asked',assistant:'Model',tool:'Looked up'};
   return h('details',{class:'sp-exchange'},h('summary',{text:xs.length===1?'Show what was sent and received':`Show the ${xs.length} calls to the model`}),
    ...xs.map(x=>h('div',{class:'sp-ex'},h('small',{class:'sp-muted',text:`${x.label||'Model call'} · ${x.model} · ${seconds(x.ms)}${x.error?' · '+x.error:''}`}),
     ...x.messages.map(m=>h('div',{class:'sp-ex-msg','data-role':m.role},h('b',{text:role[m.role]||m.role}),h('pre',{text:m.content}))),
     h('div',{class:'sp-ex-msg','data-role':'reply'},h('b',{text:'Reply'}),h('pre',{text:x.reply||(x.error?'(no reply)':'(empty)')})))));},
  view_todos(){return Todos.view(h,{rerender:()=>this.render(),toast:t=>this.toast(t)});},
  view_ask(){const wrap=h('div',{class:'sp-chat'}),logEl=h('div',{class:'sp-log'});
   if(!mem.chat.length)logEl.append(h('p',{class:'sp-muted',text:'Ask about your days, your patterns or how any part of the OS works. Examples: "How much did I sleep this week?", "What do I usually do on Fridays?", "How do locked entries work?", "Send Coach a summary of my training this week."'}));
   for(const m of mem.chat)logEl.append(this.bubble(m));
   const input=h('textarea',{rows:2,placeholder:'Ask the spirit…','aria-label':'Message to the spirit'}),send=h('button',{type:'submit',class:'sp-primary'},'Ask');
   const form=h('form',{class:'sp-compose',onsubmit:async e=>{e.preventDefault();const q=input.value.trim();if(!q||this.busy)return;this.busy=true;send.disabled=true;input.value='';
    mem.chat.push({role:'user',text:q,at:Date.now()});remember();logEl.append(this.bubble(mem.chat.at(-1)));const live=h('div',{class:'sp-msg sp-assistant sp-thinking',text:'…'});logEl.append(live);logEl.scrollTo(0,1e9);
    try{const r=await ask(q,{onToken:t=>{live.textContent=t;logEl.scrollTo(0,1e9);},onTool:name=>{live.textContent='Looking at '+name.replace(/_/g,' ')+'…';}});mem.chat.push({role:'assistant',text:r.text,at:Date.now(),...(r.undo?{undo:r.undo}:{})});}
    catch(err){mem.chat.push({role:'assistant',text:'Something went wrong talking to the model: '+err.message,at:Date.now(),error:true});}
    remember();this.busy=false;this.render();}},input,send);
   input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
   wrap.append(logEl,form,h('div',{class:'sp-actions'},h('button',{type:'button',onclick:()=>this.openSend({})},'Send something to a companion…'),mem.chat.length?h('button',{type:'button',onclick:()=>{mem.chat=[];remember();this.render();}},'Clear conversation'):null),this.waysToAsk(input));setTimeout(()=>input.focus(),0);return wrap;},
  /* Ways to ask (v0.9.91): every way to ask or tell Spirit something, folded under the chat. An example
     in quotes for this chat fills the message box (it is not sent), so it can be changed first. */
  waysToAsk(input){const d=h('details',{class:'sp-ways'},h('summary',null,'Ways to ask Spirit'));d.open=!!this.waysOpen;d.addEventListener('toggle',()=>{this.waysOpen=d.open;});
   const fill=t=>()=>{input.value=t;input.focus();input.setSelectionRange(t.length,t.length);};
   const ex=t=>h('button',{type:'button',class:'sp-ways-ex',title:'Put in the message box',onclick:fill(t)},t);
   const code=t=>h('code',{text:t});
   const part=(title,note,rows)=>h('section',{class:'sp-ways-part'},h('h4',{text:title}),note?h('p',{class:'sp-muted',text:note}):null,h('ul',null,rows.map(([what,...xs])=>h('li',null,h('span',{class:'sp-ways-what',text:what}),h('span',{class:'sp-ways-how'},...xs)))));
   d.append(
    part('In this chat, done at once','No model needed. Tap an example to put it in the box.',[
     ['Add a to-do',ex('todo: call the bank tomorrow')],
     ['Close one',ex('done with call the bank')],
     ['Move it',ex('move call the bank to fri')],
     ['More time',ex('report needs 1h more')],
     ['What is due',ex("what's due this week?"),ex('my to-dos')],
     ['Confirm planned entries',ex('reconcile yesterday'),ex('confirm this week')],
     ['Writing time for notes marked [to be continued]',ex('add 2 writing slots of 20 minutes between 7 and 9pm')]]),
    part('In this chat, with your model','Spirit looks things up in your OS to answer. It only acts when you ask, and you can undo it.',[
     ['Your time',ex('How much did I sleep this week?'),ex('What did I do last Tuesday?')],
     ['Patterns',ex('What do I usually do on Fridays?'),ex('When did I last go to the gym?')],
     ['Notes',ex('Find my notes about the visa')],
     ['How the OS works',ex('How do locked entries work?')],
     ['Plan something (free time only)',ex('Plan 1h of reading tomorrow at 8pm')],
     ['A companion',ex('Send Coach a summary of my training this week'),' (you review it before it is sent)']]),
    part('To-dos, anywhere you write','Start a line with [] in any note, reflection or goal.',[
     ['A date alone is the day: on the calendar that day, 30 minutes unless you give a length',code('[] dentist tomorrow at 3pm'),code('[] report thu 2h'),code('[] call mom next week thu')],
     ['A deadline needs a word; ! makes it hard',code('[] taxes by fri'),code('[] forms due nov30!'),code('[] reply within 3 days')],
     ['A start and a deadline',code('[] slides thu by fri'),code('[] slides thu–fri')],
     ['Proposed, not added',code('[] call grandma next week'),' and any day where something locked or anchored is in the way']
     ,['Also',code('@Sam'),code('#goal'),code('am'),code('pm'),code('eve'),code('wknd'),code('whole'),code('split'),' · a line with "every …" is offered as a rule']]),
    part('Rules','In the Rules tab, write it in your words; Spirit fills in the fields.',[
     ['Something that repeats',code('Gym every Mon, Wed, Fri at 7am for 1h')],
     ['How it is applied','Spirit proposes entries from it, or adds them without asking (optionally locked), or keeps it in mind with no entries (weighed by your model)']]),
    part('Elsewhere',null,[
     ['✎ beside the bubble','A quick note, kept in the With Spirit entry with the date and time'],
     ['[to be continued] in a note','Spirit adds a writing slot for it in the next free gap'],
     ['Each day\'s Spirit strip','Add, Adjust or Not now on what it proposes, and its questions'],
     ['Calendars (Rules tab)','Read six months ahead; events with a known activity go straight on the calendar']]));
   return d;},
  bubble(m){const b=h('div',{class:'sp-msg sp-'+m.role+(m.error?' sp-error':'')},h('div',{text:m.text}));
   if(m.undo&&mem.undos[m.undo]&&!mem.undos[m.undo].undone)b.append(h('button',{type:'button',class:'sp-mini',onclick:()=>{undoBatch(m.undo);this.toast('Undone.');this.render();}},'Undo these changes'));
   if(m.role==='assistant'&&!m.error)b.append(h('button',{type:'button',class:'sp-mini',onclick:()=>this.openSend({body:m.text,title:''})},'Send to a companion…'));return b;},
  view_send(){const d=this.draft||={kind:'memory',category:'fact',title:'',body:''},wrap=h('div');
   wrap.append(h('p',{class:'sp-muted',text:'This is the only way anything leaves this device. You pick the companion, see exactly what will be sent, and confirm.'}));
   const status=h('p',{class:'sp-muted',role:'status'}),select=h('select',{'aria-label':'Companion'},h('option',{value:''},'Loading companions…'));
   Companions.load().then(list=>{select.replaceChildren(...list.map(c=>h('option',{value:c.id},c.config.name)));const m=Companions.match(d.companion);if(m)select.value=m.id;else if(d.companionId)select.value=d.companionId;if(!list.length)status.textContent='You have no companions yet.';})
    .catch(e=>{select.replaceChildren(h('option',{value:''},'Unavailable'));status.textContent=e.message;});
   const kind=h('select',{'aria-label':'Send as'},h('option',{value:'memory'},'Information (saved to its memory)'),h('option',{value:'task'},'Request (added as a task)'));kind.value=d.kind;
   const category=h('select',{'aria-label':'Memory category'},['fact','preference','assumption','decision'].map(c=>h('option',{value:c},c)));category.value=d.category||'fact';
   const title=h('input',{maxlength:200,required:true,value:d.title||''}),body=h('textarea',{rows:9});body.value=d.body||'';
   const sync=()=>{Object.assign(d,{companionId:select.value,kind:kind.value,category:category.value,title:title.value,body:body.value});catWrap.hidden=kind.value!=='memory';};
   const field=(l,input)=>h('label',{class:'sp-field'},h('span',{text:l}),input);const catWrap=field('Memory category',category);
   for(const el of [select,kind,category,title,body])el.addEventListener('input',sync);
   const go=h('button',{type:'submit',class:'sp-primary'},'Review and send');
   const form=h('form',{class:'sp-card',onsubmit:async e=>{e.preventDefault();sync();if(!d.companionId){status.textContent='Choose a companion.';return;}if(!d.title.trim()||!d.body.trim()){status.textContent='Add a title and the text to send.';return;}
    const name=select.selectedOptions[0]?.textContent;if(!confirm(`Send this to ${name} as ${d.kind==='task'?'a task':'a memory'}?\n\n${d.title}\n\n${d.body.slice(0,600)}${d.body.length>600?'…':''}`))return;
    go.disabled=true;status.textContent='Sending…';try{await Companions.send({companionId:d.companionId,kind:d.kind,title:d.title.trim(),body:d.body.trim(),category:d.category});this.draft=null;this.toast('Sent to '+name+'.');this.render();}
    catch(err){status.textContent='Not sent: '+err.message;go.disabled=false;}}},
    field('Companion',select),field('Send as',kind),catWrap,field('Title',title),field('What to send',body),h('div',{class:'sp-actions'},go,h('button',{type:'button',onclick:()=>{this.draft=null;this.render();}},'Discard')),status);
   sync();wrap.append(form);
   if(mem.sent.length)wrap.append(h('section',{class:'sp-card'},h('h4',{text:'Recently sent'}),mem.sent.slice(-6).reverse().map(s=>h('div',{class:'sp-item'},h('small',{text:new Date(s.at).toLocaleString()+' · '+(s.name||'companion')+' · '+s.kind+' · '+s.title})))));
   return wrap;},
  view_settings(){const st=settings(),wrap=h('div'),origin=location.origin==='null'?'*':location.origin;
   const save=(k,v)=>{st[k]=v;if(SHARED.includes(k))mem._sharedChanged=true;remember();};
   const runtime=h('select',{onchange:async e=>{save('runtime',e.target.value);await Runtime.resolve();this.render();}},[['auto','Automatic: my computer first, this browser as fallback'],['server','Only the model server on my computer'],['browser','Only the in-browser model'],['off','No model (patterns and preloading only)']].map(([v,t])=>h('option',{value:v},t)));runtime.value=st.runtime;
   const url=h('input',{value:st.serverUrl,spellcheck:'false',onchange:e=>{save('serverUrl',e.target.value.trim()||DEFAULTS.serverUrl);Runtime.serverInfo=null;}});
   const modelSel=h('select',{onchange:e=>{save('serverModel',e.target.value);Runtime.resolve();}},h('option',{value:''},'Automatic'));
   const diag=h('p',{class:'sp-muted',role:'status'});
   const test=async()=>{diag.textContent='Checking…';const info=await Runtime.probeServer(true);modelSel.replaceChildren(h('option',{value:''},'Automatic'),...info.models.map(m=>h('option',{value:m},m)));modelSel.value=st.serverModel;diag.textContent=info.kind?`Connected (${info.kind==='ollama'?'Ollama':'OpenAI-compatible'}): ${info.models.length} model${info.models.length===1?'':'s'}.`+(info.error?' '+info.error:''):info.error;await Runtime.resolve();};
   const progress=h('progress',{max:1,value:0,hidden:true}),bstat=h('p',{class:'sp-muted',text:'gpu' in navigator?`Model: ${Runtime.defaultBrowserModel()} (about ${isPhone()?'2':'3.5'} GB, downloaded once and cached).`:'This browser does not support WebGPU, so the in-browser model is unavailable here.'});
   const loadBtn=h('button',{type:'button',disabled:!('gpu' in navigator),onclick:async()=>{loadBtn.disabled=true;progress.hidden=false;try{await Runtime.loadBrowser(p=>{progress.value=p.progress||0;bstat.textContent=p.text;});bstat.textContent='Loaded and ready.';}catch(e){bstat.textContent='Could not load: '+e.message;loadBtn.disabled=false;}}},Runtime.engine?'Loaded':st.browserReady?'Load now':'Download in-browser model');
   const bsel=h('select',{onchange:e=>{save('browserModel',e.target.value);this.render();}},[['','Recommended for this device'],['Qwen3-1.7B-q4f16_1-MLC','Qwen3 1.7B · ~2 GB · phones'],['Qwen3.5-2B-q4f16_1-MLC','Qwen3.5 2B · ~2.2 GB'],['Qwen3-4B-q4f16_1-MLC','Qwen3 4B · ~3.4 GB · laptops'],['Qwen3.5-4B-q4f16_1-MLC','Qwen3.5 4B · ~3.9 GB · laptops']].map(([v,t])=>h('option',{value:v},t)));bsel.value=st.browserModel;
   const num=(k,min,max,step)=>{const i=h('input',{type:'number',min,max,step,value:st[k],onchange:e=>{const v=Number(e.target.value);if(Number.isFinite(v)&&v>=min&&v<=max)save(k,v);}});return i;};
   const check=(k,text)=>h('label',{class:'sp-check'},h('input',{type:'checkbox',checked:!!st[k],onchange:e=>{save(k,e.target.checked);if(k==='showOrb')this.install();}}),h('span',{text}));
   const field=(l,input,hint)=>h('label',{class:'sp-field'},h('span',{text:l}),input,hint?h('small',{class:'sp-muted',text:hint}):null);
   wrap.append(
    h('section',{class:'sp-card'},h('h4',{text:'Model'}),field('Use',runtime),field('Model server address',url,'Ollama is usually http://localhost:11434, LM Studio http://localhost:1234. On your phone, use the https address that Tailscale gives your computer.'),field('Server model',modelSel),h('div',{class:'sp-actions'},h('button',{type:'button',onclick:test},'Test connection')),diag,
     h('details',{},h('summary',{text:'Set up Ollama for this page'}),h('pre',{text:
`# 1. Install Ollama (ollama.com), then pull a model that can use tools:
ollama pull qwen3.5:4b

# 2. Allow this page to talk to it (then quit and reopen Ollama):
#    macOS app:
launchctl setenv OLLAMA_ORIGINS "${origin}"
#    Windows (PowerShell, then restart Ollama from the tray):
setx OLLAMA_ORIGINS "${origin}"
#    Linux (systemd): sudo systemctl edit ollama, add under [Service]:
Environment="OLLAMA_ORIGINS=${origin}"

# 3. Phone access (optional), on the computer:
#    Ollama must accept the forwarded host name, so bind it beyond loopback
launchctl setenv OLLAMA_HOST "0.0.0.0"     # or setx / systemd as above
tailscale serve --bg 11434
#    Then on the phone, set the server address to https://<computer>.<tailnet>.ts.net
#    Keep port 11434 closed to your local network in the firewall.`}))),
    h('section',{class:'sp-card'},h('h4',{text:'In-browser model (fallback)'}),bstat,field('Model',bsel),progress,h('div',{class:'sp-actions'},loadBtn)),
    ...[window.PersonalOSDictation?.settingsCard?.(),window.PersonalOSSpeech?.settingsCard?.(),window.PersonalOSVoiceReview?.settingsCard?.()].filter(Boolean),
    h('section',{class:'sp-card'},h('h4',{text:'Suggested rules'}),
     field('Suggest a rule when I do something at least this often',num('threshold',0.3,0.95,0.05),'0.6 means about 3 of every 5 matching days, recent weeks counting more.'),
     field('Needs at least this many occurrences',num('minOccurrences',2,10,1)),field('Look back (days)',num('lookbackDays',14,180,7)),field('Recent weeks count more: half-life (days)',num('halfLifeDays',7,90,7))),
    h('section',{class:'sp-card'},h('h4',{text:'Time with Spirit'}),h('p',{class:withSpiritId()?'sp-muted':'sp-warn',text:withSpiritId()?'Time you spend in this tab or in a day\'s Spirit strip is logged as "'+fullPath(taxonomy(),withSpiritId())+'" entries (2 minutes or more; pauses under 5 minutes count as one session). An entry it overlaps is split around it.':'To log your time with Spirit, add a category named "With Spirit" under Relationships in Taxonomy. Until then, nothing is logged.'})),
    h('section',{class:'sp-card'},h('h4',{text:'Presence'}),h('p',{class:'sp-muted',text:'Drag a day\'s Spirit pill to put it anywhere on the screen. Each device remembers its own place.'}),h('div',{class:'sp-actions'},h('button',{type:'button',onclick:()=>{SpiritPlaces.set('pill',null);const pill=document.querySelector('section.sp-day');if(pill)SpiritPlaces.apply(pill,'pill');this.toast('The pill is back in its usual place.');}},'Put the pill back in its usual place'))),
    /* What Spirit has learned, counted, and what forgetting it keeps: the same words in the card and in the question, and the code holds to them (v0.9.146). */
    (()=>{const L=Memory.learned(mem),c=(n,one,many)=>n+' '+(n===1?one:many||one+'s'),list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0]||'';
     const learned=[L.ledgerDays&&c(L.ledgerDays,'day')+' of its ledger',L.dismissed&&c(L.dismissed,'dismissed suggestion'),L.answers&&c(L.answers,'answer')+' it learned from',L.notes&&c(L.notes,'note')+' about you',L.messages&&'this device\'s conversation ('+c(L.messages,'message')+')'].filter(Boolean);
     const goes=learned.length?list(learned)+', on all your devices':'',stays=list([L.rules&&'your '+c(L.rules,'rule'),L.todos&&'your '+c(L.todos,'open to-do'),'your settings','everything in your OS'].filter(Boolean));
     const text=(goes?`Forgetting removes ${goes}. It cannot be undone.`:'Spirit has learned nothing yet.')+` Forgetting keeps ${stays}.`;
     return h('section',{class:'sp-card','data-spirit-learned':''},h('h4',{text:'What Spirit has learned'}),h('p',{class:'sp-muted',text}),
      h('div',{class:'sp-actions'},h('button',{type:'button',onclick:()=>{if(confirm(`Forget what Spirit has learned? ${text}`)){Memory.forget();mem=Memory.load();this.render();}}},'Forget what Spirit has learned')));})());
   if(Runtime.serverInfo)setTimeout(()=>{modelSel.replaceChildren(h('option',{value:''},'Automatic'),...(Runtime.serverInfo.models||[]).map(m=>h('option',{value:m},m)));modelSel.value=st.serverModel;},0);
   /* Idle companions: after how many minutes without work a companion counts as idle. */
   {const m=h('input',{type:'number',min:'5',max:'720',step:'5','aria-label':'Minutes without work before a companion counts as idle',onchange:async e=>{const v=Math.round(+e.target.value);if(v>=5&&v<=720){save('companionIdleMinutes',v);await refreshQuestions({force:true}).catch(()=>{});}}});m.value=String(idleMinutes());
    wrap.append(h('section',{class:'sp-card'},h('h4',{text:'Idle companions'}),h('p',{class:'sp-muted',text:'A companion counts as idle when nothing of its is running, no entry of its is due now, and it has not worked for this many minutes (nights included). Spirit then tells you why and offers what would get it working.'}),h('label',{},h('span',{text:'Idle after '}),m,h('span',{text:' minutes'}))));}
   /* No clock running: after how many minutes Spirit asks (0 turns it off). */
   {const m=h('input',{type:'number',min:'0',max:'240',step:'5','aria-label':'Minutes without a clock before Spirit asks',onchange:e=>{const v=Math.round(+e.target.value);if(v>=0&&v<=240){save('clockIdleMinutes',v);checkClock();}}});m.value=String(st.clockIdleMinutes??15);
    wrap.append(h('section',{class:'sp-card'},h('h4',{text:'No clock running'}),h('p',{class:'sp-muted',text:'When no clock has run for this many minutes, the Spirit pill asks whether that is on purpose, and offers to start the clock for what is scheduled now. 0 turns it off.'}),h('label',{},h('span',{text:'Ask after '}),m,h('span',{text:' minutes'}))));}
   /* Since you last looked: after how many hours away the pill sums up Spirit's journal (0 turns it off). */
   {const m=h('input',{type:'number',min:'0',max:'72',step:'1','aria-label':'Hours away before the pill sums up what Spirit did',onchange:e=>{const v=Math.round(+e.target.value);if(v>=0&&v<=72){save('awayHours',v);checkAway();}}});m.value=String(st.awayHours??4);
    wrap.append(h('section',{class:'sp-card'},h('h4',{text:'Since you last looked'}),h('p',{class:'sp-muted',text:'When you come back after this many hours away, the Spirit pill sums up what its journal recorded meanwhile, on every device: calendar events brought in, entries added from rules and to-dos, companions\' work. Got it closes it; Activity has the whole list. 0 turns it off.'}),h('label',{},h('span',{text:'After '}),m,h('span',{text:' hours away'}))));}
   /* Notes to be continued: when writing slots go in, how long, and under which activity. */
   {const tax=taxonomy(),on=h('input',{type:'checkbox','aria-label':'Add writing slots for notes to be continued',onchange:e=>{save('continueNotes',e.target.checked);}});on.checked=st.continueNotes!==false;
    const time=(k,d,l)=>{const i=h('input',{type:'time','aria-label':l,onchange:e=>{if(e.target.value)save(k,e.target.value);}});i.value=st[k]||d;return i;};
    const mins=h('input',{type:'number',min:'5',max:'240',step:'5','aria-label':'Minutes per writing slot',onchange:e=>{const v=Math.round(+e.target.value);if(v>=5&&v<=240)save('writingMinutes',v);}});mins.value=String(st.writingMinutes||15);
    const act=h('select',{'aria-label':'Writing slots are logged under',onchange:e=>save('writingActivity',e.target.value)},h('option',{value:''},'The same activity as the note'),...[...tax.values()].filter(r=>choosable(tax,r.id)).sort((a,b)=>a.path.join(' › ').localeCompare(b.path.join(' › '))).map(r=>h('option',{value:r.id},r.path.join(' › '))));act.value=st.writingActivity||'';
    wrap.append(h('section',{class:'sp-card'},h('h4',{text:'Notes to be continued'}),
     h('p',{class:'sp-muted',text:'When a note says [to be continued], Spirit adds a writing slot in the first free gap of the next 7 days (tagged as added by Spirit). What you write in the slot moves into that note once you confirm the slot. In Chat you can also ask: "add 2 of my writing between 7pm and 9pm, 20 minutes each".'}),
     h('label',{class:'sp-check'},on,h('span',{text:'Add writing slots automatically'})),
     h('div',{class:'sp-row'},h('label',{},h('span',{text:'Between '}),time('writingFrom','08:00','Writing from')),h('label',{},h('span',{text:' and '}),time('writingTo','22:00','Writing until')),h('label',{},h('span',{text:' Minutes '}),mins)),
     h('label',{},h('span',{text:'Logged under '}),act)));}
   return wrap;},
  toast(text){stage2Workspaces.message(text);setTimeout(()=>stage2Workspaces.message(''),4000);}
 };

 /* ── life cycle ─────────────────────────────────────────────────────────── */
 let lastDay=null;
 /* One regular check at a time (a check that starts while one is running is skipped), and the
    background part (copying recurring events, reading calendars, the brief, weighing rules) only in
    this device's leader tab: browsers grant one tab an exclusive lock, and another tab takes over
    when it closes. Every tab still shows the pill and answers the owner. */

 /* ── agenda ─────────────────────────────────────────────────────────────────
    Spirit's background jobs, each with its own period (minutes). Jobs that do not use the model run
    as soon as they are due, each on its own, so none waits on another. Jobs that use the model share
    one line and run one at a time, taking turns: of the jobs that are due, the one that has waited
    longest since its last turn goes first, and the owner's order settles ties (on opening the app,
    when none has run yet, it is the whole order). So once a job has had its turn, every other due
    job gets its turn before it runs again: a job every 2 minutes cannot keep the others waiting,
    however slow or frequent it is. Order, periods and
    which jobs are off are settings; the Coming up tab shows them. */
 const JOBS=[
  {id:'companions',label:'Check the companions',what:'Questions, plans to review, idle companions, finished work, follow-ups and drafted tasks.',every:10,run:()=>refreshQuestions({force:true})},
  {id:'answers',label:'Draft answers to companion questions',what:'With your local model, 3 per turn; nothing is sent until you Share.',every:10,model:true,visible:true,run:()=>draftWaiting(3)},
  {id:'calendars',label:'Read calendars',what:'Six months ahead: events whose activity is known are added (moving Spirit\'s own untouched to-do blocks and writing slots aside), moved and cancelled ones followed; the others become proposals.',every:10,visible:true,run:()=>refreshCalendars().then(()=>{followCalendars();autoAddCalendar();keepCalendarInfo();})},
  {id:'rules',label:'Apply rules',what:'Recurring events, and rules that add entries without asking.',every:10,run:()=>{importRecurring();retireRecurring();autoAdd();}},
  {id:'todos',label:'Put dated to-dos on the calendar',what:'A to-do with its day goes on that day, up to six months ahead, in time no rule, calendar event or keep-in-mind suggestion has claimed, in progress ([~]) first; one with something locked or anchored in the way is proposed instead.',every:10,run:()=>Todos.placeDays()},
  {id:'writing',label:'Writing slots',what:'Slots for notes marked [to be continued], and moving what you wrote.',every:10,run:()=>{settleWriting();scheduleWriting();}},
  {id:'judge',label:'Weigh "keep in mind" rules',what:'Today and tomorrow, with your local model.',every:10,model:true,visible:true,run:async()=>{if(!judgmentRules().length)return;if(Runtime.status.kind==='none')await Runtime.resolve().catch(()=>{});const d=today();for(const x of [d,addDays(d,1)])await judgeDay(x);}},
  {id:'brief',label:'Morning brief',what:'Once a day, with your local model.',every:10,model:true,run:()=>morningBrief()},
  {id:'clock',label:'No clock running',what:'Asks whether it is on purpose.',every:1,all:true,run:()=>checkClock()},
  {id:'away',label:'Since you last looked',what:'When you come back after a few hours away, the pill sums up what Spirit did meanwhile.',every:1,all:true,run:()=>checkAway()},
  {id:'order',label:'Keep days ahead in time order',what:'Days after today are put in start-time order, as "Put in order" does, unless a locked entry would change; one line in Activity with Undo, and a day you undo or leave as it is stays as you have it.',every:10,run:()=>orderAhead()}];
 const Agenda={state:new Map(),lane:null,
  conf(){const a=(mem.settings.agenda??={});a.order=[...new Set([...(a.order||[]).filter(id=>JOBS.some(j=>j.id===id)),...JOBS.map(j=>j.id)])];a.off??={};a.every??={};return a;},
  jobs(){return this.conf().order.map(id=>JOBS.find(j=>j.id===id));},
  every(j){const v=+this.conf().every[j.id];return Number.isFinite(v)&&v>=1&&v<=1440?v:j.every;},
  st(j){let s=this.state.get(j.id);if(!s){s={dueAt:0,lastStart:0,running:0,last:null};this.state.set(j.id,s);}return s;},
  off(j){return !!this.conf().off[j.id];},
  why(j){if(this.off(j))return 'off';if(!j.all&&!leader)return 'other-tab';if(j.visible&&document.visibilityState!=='visible')return 'hidden';return '';},
  changed(){try{dispatchEvent(new Event('pos-spirit-work'));}catch{}},
  start(j){const s=this.st(j),t=Date.now();s.running=t;s.lastStart=t;s.dueAt=t+this.every(j)*60000;this.changed();
   return Promise.resolve().then(()=>j.run()).then(()=>{s.last={at:Date.now(),ms:Date.now()-t,ok:true};},e=>{s.last={at:Date.now(),ms:Date.now()-t,ok:false,error:e?.message||String(e)};}).finally(()=>{s.running=0;this.changed();});},
  /* The model line, in the order it would run now: longest since its last turn first, then the owner's order. */
  line(now=Date.now()){const order=this.jobs();return order.filter(j=>j.model&&!this.why(j)&&!this.st(j).running&&this.st(j).dueAt<=now).sort((x,y)=>this.st(x).lastStart-this.st(y).lastStart||order.indexOf(x)-order.indexOf(y));},
  /* While the owner writes (PersonalOSWriting, v0.9.111) no job starts; a job already under way finishes. */
  pump(){if(!mem||!ready())return;if(PersonalOSWriting.hold(agendaPump))return;const now=Date.now();
   for(const j of this.jobs())if(!j.model&&!this.why(j)&&!this.st(j).running&&this.st(j).dueAt<=now)this.start(j);
   if(!this.lane&&!ModelQueue.ownerBusy()){const j=this.line(now)[0];if(j)this.lane=this.start(j).finally(()=>{this.lane=null;setTimeout(()=>this.pump(),0);});}},
  /* Everything due or not, now, in order (on opening the app and coming back to it). */
  async runAll(){const jobs=this.jobs().filter(j=>!this.why(j)),plain=jobs.filter(j=>!j.model&&!this.st(j).running).map(j=>this.start(j));
   for(const j of jobs.filter(j=>j.model).sort((x,y)=>this.st(x).lastStart-this.st(y).lastStart||jobs.indexOf(x)-jobs.indexOf(y))){if(ModelQueue.ownerBusy())break;while(this.lane)await this.lane;if(PersonalOSWriting.hold(agendaPump))break;if(this.st(j).running)continue;this.lane=this.start(j);await this.lane;this.lane=null;}
   await Promise.all(plain);},
  runNow(id){const j=JOBS.find(x=>x.id===id);if(!j)return;this.st(j).dueAt=0;if(j.model)this.st(j).lastStart=0;this.pump();},
  move(id,by){const a=this.conf(),i=a.order.indexOf(id),k=i+by;if(i<0||k<0||k>=a.order.length)return;[a.order[i],a.order[k]]=[a.order[k],a.order[i]];remember();this.changed();},
  toggle(id,on){const a=this.conf();if(on)delete a.off[id];else a.off[id]=true;remember();if(on)this.runNow(id);this.changed();},
  setEvery(id,v){const a=this.conf(),j=JOBS.find(x=>x.id===id),n=Math.round(+v);if(!j||!(n>=1&&n<=1440))return false;if(n===j.every)delete a.every[id];else a.every[id]=n;const s=this.st(j);if(s.lastStart)s.dueAt=s.lastStart+n*60000;remember();this.pump();this.changed();return true;},
  /* Companion entries coming up today and tomorrow: Spirit checks 2 minutes after each start that it began. */
  companionChecks(){const out=[];for(const c of companionQ.list||[]){const plan=companionQ.docs?.get(c.id);if(!plan)continue;const ds=companionQ.dayStarts?.get?.(c.id)||'00:00',now=zoneNow(c.config?.timezone,ds),until=addDays(now.date,1);
    for(const a of plan.doc.activities||[]){if(a.status!=='planned'||String(a.result||'').trim()||a.taskDraft||a.date<now.date||a.date>until)continue;if(a.date===now.date&&hm(a.start||'00:00')+2<=hm(now.time))continue;
     const n=String(a.note||'').split('\n').map(x=>x.trim()).find(Boolean)||'';out.push({companionId:c.id,companion:c.config?.name||'Companion',id:a.id,date:a.date,start:a.start,duration:a.duration,what:n,autoRun:a.autoRun===true,spirit:!!(a.spiritAdded||a.spiritQueued),skipped:mem.later?.['due:'+c.id+':'+a.id]>Date.now(),today:a.date===now.date});}}
   return out.sort((x,y)=>x.date.localeCompare(y.date)||String(x.start).localeCompare(String(y.start)));},
  skipCheck(it,skip){(mem.later??={})['due:'+it.companionId+':'+it.id]=skip?Date.now()+2*864e5:0;remember();this.changed();}};
 const agendaPump=()=>Agenda.pump();
 let ticking=false,leader=!navigator.locks;
 function claimLeadership(){if(!navigator.locks)return;navigator.locks.request('pos-spirit-leader:'+repo().info().id,{mode:'exclusive'},()=>{leader=true;tick();return new Promise(()=>{});}).catch(()=>{leader=true;});}
 async function tick(){if(!ready()||ticking)return;if(PersonalOSWriting.hold(tick))return;ticking=true;try{const date=today(),changed=date!==lastDay;lastDay=date;await Agenda.runAll();
   UI.signal();if(changed&&stage2Workspaces.isActive('spirit'))UI.render();}catch(e){console.warn('Spirit tick failed',e);}finally{ticking=false;}}
 function pump(){try{if(PersonalOSWriting.hold(pump))return;if(ready()&&mem&&today()!==lastDay){tick();return;}Agenda.pump();}catch(e){console.warn('Spirit agenda',e);}}
 /* ── owner to-dos (spirit-todos.js, docs/OWNER_TODOS.md) ────────────────── */
 let todoChanged=false;
 const Todos=SpiritTodos({repo,mem:()=>mem,today,nowMin,dayStartMin,log,planOf,taxonomy,label,toTime,xe,addDays,uuidFrom,journal,version:()=>dataVersion,
  changed:()=>{dataVersion++;if(todoChanged)return;todoChanged=true;queueMicrotask(()=>{todoChanged=false;remember();UI.signal();if(stage2Workspaces.isActive('spirit')&&UI.view==='todos')UI.render();});},
  freeGaps:d=>{const ds=toTime(dayStartMin());return freeGaps(d,ds,ds);},claims:(d,o)=>pendingClaims(d,o),patterns:d=>{try{return analyze(d)||[];}catch{return [];}},placeEntry,
  openEntry:(date,id,field)=>{if(field==='longNote'&&typeof stage2OpenActivityNotes==='function'){stage2OpenActivityNotes(id);return;}const row=document.getElementById('entryrow-'+id);if(row){row.scrollIntoView({block:'center'});dispatchEvent(new CustomEvent(field==='note'?'pos-row-note':'pos-row-editor',{detail:id}));}else if(typeof stage2OpenActivityNotes==='function')stage2OpenActivityNotes(id);}});
 /* Lines are read 3 seconds after the last change (so after a save, never mid-word), and only when writing changed. */
 let todoTimer=null,todoRefs=null;
 function scanTodosSoon(){clearTimeout(todoTimer);todoTimer=setTimeout(()=>{if(PersonalOSWriting.hold(scanTodosSoon))return;try{const rev=repo().info().revision;if(todoRefs===rev&&mem.todoBaselined)return;todoRefs=rev;Todos.scan();if(leader)Todos.placeDays();}catch(e){console.warn('Spirit could not read to-dos',e);}},3000);}
 async function start(){for(let i=0;i<240&&!(ready()&&document.querySelector('.pos-launchers'));i++)await new Promise(r=>setTimeout(r,500));if(!ready()){stage2Workspaces?.release?.('spirit');return;}
  try{mem=Memory.load();Memory.save(mem);/* copies memory kept only on this device by earlier versions into synced records */if(leader)importRecurring();UI.install();Todos.installChip();listenForSessions();claimLeadership();announce();Runtime.resolve().catch(()=>{});
   /* Give ↻ recurring entries a moment to materialize before evaluating rules around them. */
   setTimeout(tick,6000);setTimeout(scanTodosSoon,4000);setInterval(pump,15000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')tick();});
   /* The store says which collections a commit changed. Nothing Spirit reads changed: nothing to do.
      Anki's records are never Spirit's business here; its own records refresh memory; days, notes
      and rules re-run the brief, the to-do scan and the day marks. */
   const SPIRIT_OWN=k=>k==='spirit-v1'||k==='spirit-journal-v1',FOREIGN=k=>k==='anki-v1'||k.startsWith('companion');
   let workspace=repo().info().id;repo().subscribe((store,change)=>{const keys=Array.isArray(change?.changed)?change.changed:null;if(keys&&!keys.length)return;
    const relevant=!keys||keys.some(k=>!SPIRIT_OWN(k)&&!FOREIGN(k)),own=!keys||keys.some(SPIRIT_OWN);if(!relevant&&!own)return;
    dataVersion++;if(relevant){briefSoon();scanTodosSoon();}
    try{const id=repo().info().id;if(id!==workspace){workspace=id;mem=Memory.load();Memory.save(mem);lastDay=null;tick();}else if(own&&mem&&Memory.refresh(mem)&&stage2Workspaces.isActive('spirit'))UI.render();if(relevant||own)UI.signal();}catch{}});}
  catch(e){console.warn('Spirit could not start',e);if(!UI.launcher)stage2Workspaces?.release?.('spirit');}}
 start();
 return {analyze:(d)=>analyze(d),planDay,undoPlan,nudges,briefing,ask,runTool,graduationCandidates,graduate,open:v=>UI.open(v),Runtime,get memory(){return mem;},
  rules:()=>rulesList(),takenAt,pendingClaims,addEntry,previewDrop,dayStartMin:()=>dayStartMin(),judgedAgainst,adjustEntry,answerPrices,addSuggested,suggestedAdd,redraftTask,workerGeneration,applyRunOutputs,draftTask,reviewDraft,companionSlot,companionClient,replyToRun,readRun,companionState:id=>companionQ.states.get(id)||null,startClock,clockOnPurpose,clockNotice,checkClock,awayNotice,awaySeen,checkAway,placedFrom,startNow,idleOf,openNotes,scheduleWriting,settleWriting,writingIntent,writingInWindow,refreshQuestions,predraft,learnFrom,learnPending,stripMarks,keptShare:kept,openReview,draftAnswer,draftWaiting,answerQuestion,companionQuestions:()=>companionQ,evidence,resolveRuleConflict,linkRuleEntry,importRecurring,retireRecurring,autoAdd,exchanges:()=>mem.exchanges.slice(),refreshCalendars,acceptCalendarEvent,linkCalendarEvent,activities:()=>activityList().sort((a,b)=>a.path.join(' › ').localeCompare(b.path.join(' › '))),taxonomyTree:()=>repo().read('taxonomy')||[],layers:()=>[...taxonomy().values()].filter(r=>!r.gone).sort((a,b)=>a.path.join(' › ').localeCompare(b.path.join(' › '))).map(r=>({id:r.id,label:r.label,path:r.path})),choosable:id=>choosable(taxonomy(),id),autoAddCalendar,followCalendars,keepCalendarInfo,orderAhead,quickNotes,addQuickNote,setRuleActivity,allowLocked,settleHeldSession,applyCalendarChange,rejectCalendarEvent,calendarProposals:d=>calendarProposals(d,taxonomy()),reconcile,undoBatch,overdueBetween,journalItems,saveRule,deleteRule,suggestions:()=>suggestions(),acceptSuggestion,decideSuggestion,translateRule,dayInfo,acceptProposal,rejectProposal,reasonFor,seeComments,editRule:id=>UI.editRule(id),
  putInOrder,leaveOrder,orderIssues,todos:Todos,newRule:text=>{UI.editing={kind:'schedule',days:[],start:'',minutes:null,text};UI.open('rules');},logSession,endSession,withSpiritId,get leader(){return leader;},ModelQueue,Agenda,JOBS,pump,tick,get session(){return session;},
  judgeDay,dismissNote,dismissNotice,dismissComment,now:()=>({...ModelQueue.list(),calendar:calendarReading}),openStrip:date=>{stripRequest=date;},takeStripRequest:date=>{if(stripRequest!==date)return false;stripRequest=null;return true;},
  discussNotice:(text)=>{mem.chat.push({role:'assistant',text,at:Date.now()});remember();UI.open('ask');}};
})();
window.PersonalOSSpirit=PersonalOSSpirit;


/* Dragging Spirit around the screen. A place is kept per device, as a share of the window, so it
   survives resizing; the element is always kept fully on screen. A press that moves less than
   6 pixels is an ordinary click. */
const SpiritPlaces={
 key:which=>'pos:spirit:place:'+which,
 get(which){try{return JSON.parse(localStorage.getItem(this.key(which))||'null');}catch{return null;}},
 set(which,place){try{if(place)localStorage.setItem(this.key(which),JSON.stringify(place));else localStorage.removeItem(this.key(which));}catch{}},
 clamp(el,x,y){const r=el.getBoundingClientRect(),m=6;return [Math.min(Math.max(m,x),Math.max(m,innerWidth-r.width-m)),Math.min(Math.max(m,y),Math.max(m,innerHeight-r.height-m))];},
 apply(el,which){const p=this.get(which);if(!el)return;
  if(!p){el.classList.remove('sp-placed');for(const k of ['left','top','right','bottom'])el.style[k]='';delete el.dataset.side;return;}
  el.classList.add('sp-placed');const [x,y]=this.clamp(el,p.x*innerWidth,p.y*innerHeight);el.style.left=x+'px';el.style.top=y+'px';el.style.right='auto';el.style.bottom='auto';
  el.dataset.side=(x+el.getBoundingClientRect().width/2<innerWidth/2?'left':'right')+' '+(y<innerHeight/2?'down':'up');},
 /* handle: what you grab; el: what moves. Returns a function that tells whether the last press was a drag. */
 draggable(el,handle,which){let start=null,moved=false,justDragged=false;
  handle.style.touchAction='none';
  handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;const r=el.getBoundingClientRect();start={x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,id:e.pointerId};moved=false;try{handle.setPointerCapture(e.pointerId);}catch{}});
  handle.addEventListener('pointermove',e=>{if(!start||e.pointerId!==start.id)return;
   if(!moved&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<6)return;
   if(!moved){moved=true;el.classList.add('sp-placed','sp-dragging');}
   const [x,y]=this.clamp(el,e.clientX-start.dx,e.clientY-start.dy);el.style.left=x+'px';el.style.top=y+'px';el.style.right='auto';el.style.bottom='auto';});
  const end=e=>{if(!start||e.pointerId!==start.id)return;if(moved){const r=el.getBoundingClientRect();this.set(which,{x:r.left/innerWidth,y:r.top/innerHeight});el.classList.remove('sp-dragging');this.apply(el,which);justDragged=true;setTimeout(()=>{justDragged=false;},0);}start=null;};
  handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  addEventListener('resize',()=>this.apply(el,which));
  return ()=>justDragged;}
};

/* Spirit in the Daily schedule: one strip at the top of a day, rendered by the day view itself.
   Collapsed it is a mark with a count; open it lists proposals (accept or reject), notices
   (something against a rule) and comments. Nothing here changes the day until the owner acts. */
function Stage2SpiritDay({dateKey}){
 const [,setVersion]=g.useState(0),[open,setOpen]=g.useState(false),[asked,setAsked]=g.useState(null),[message,setMessage]=g.useState(''),[lockAsk,setLockAsk]=g.useState(null);
 g.useEffect(()=>{if(!lockAsk)return;const box=document.querySelector('section.sp-day .sp-day-lock');box?.scrollIntoView?.({block:'nearest'});box?.querySelector('.sp-day-quiet')?.focus({preventScroll:true});},[lockAsk]);
 /* Runs an action; if it would change a locked entry, asks first (Yes retries it with permission for exactly those entries). */
 /* An answer on a "Did it happen?" card says what it did in the one note at the bottom, with Undo (§12.4): the
    same undo as the journal's "Undo these changes", one tap on every device (v0.9.130). */
 const said=(undo,text)=>{if(!undo)return;Stage2Split.note(text,()=>S.undoBatch(undo)?'':'This was already undone.');};
 const guarded=(fn,done)=>{const r=fn();if(r&&r.locked){setLockAsk({...r.locked,retry:fn,done});setMessage('');}else{setLockAsk(null);done?done(r):setMessage(r&&r.ok===false?r.reason||'':'');}refresh();return r;};
 /* While the owner writes elsewhere, the pill waits and redraws once when writing ends (v0.9.111);
    a job starting or ending still redraws it, so the halo stays a fact about what runs now. */
 g.useEffect(()=>{const bump=()=>{if(PersonalOSWriting.hold(bump))return;setVersion(v=>v+1);},work=()=>setVersion(v=>v+1),off=stage2Repository?.subscribe?.((store,change)=>{if(Array.isArray(change?.changed)&&!change.changed.length)return;bump();}),t=setInterval(bump,60000);addEventListener('pos-spirit-change',bump);addEventListener('pos-spirit-work',work);return ()=>{off?.();clearInterval(t);PersonalOSWriting.drop(bump);removeEventListener('pos-spirit-change',bump);removeEventListener('pos-spirit-work',work);};},[]);
 const self=g.useRef(null);
 /* What Spirit is doing right now (v0.9.106): the model job under way or a calendar being read. The
    ✦ breathes while it works and names the job for the screen reader and the tooltip; the facts come
    from the queue itself, the same ones the Spirit window's live view shows. Jobs waiting their turn
    do not count: nothing is happening yet. */
 const working=(()=>{try{const w=window.PersonalOSSpirit?.now?.();const j=w?.running||w?.calendar;return j?j.label:null;}catch{return null;}})();
 /* ✎ Quick note (v0.9.88): one tap, write, Save; the draft survives closing the box. */
 const [noting,setNoting]=g.useState(false),[note,setNoteText]=g.useState(()=>{try{return localStorage.getItem('pos-spirit-quick-note')||'';}catch{return '';}}),[noted,setNoted]=g.useState(false),[seeNotes,setSeeNotes]=g.useState(false),[noteError,setNoteError]=g.useState('');
 const setNote=v=>{setNoteText(v);setNoteError('');try{v?localStorage.setItem('pos-spirit-quick-note',v):localStorage.removeItem('pos-spirit-quick-note');}catch{}};
 const saveNote=()=>{const r=window.PersonalOSSpirit.addQuickNote(note);if(!r.ok){setNoteError(r.reason);return;}setNote('');setNoting(false);setSeeNotes(false);setNoted(true);setTimeout(()=>setNoted(false),1800);};
 g.useEffect(()=>{if(!noting)return;const away=e=>{if(self.current&&!self.current.contains(e.target))setNoting(false);},esc=e=>{if(e.key==='Escape')setNoting(false);};
  document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',esc);return ()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',esc);};},[noting]);
 /* The open panel floats over the day: a click elsewhere or Escape closes it. */
 g.useEffect(()=>{if(!open)return;const away=e=>{if(self.current&&!self.current.contains(e.target))setOpen(false);},esc=e=>{if(e.key==='Escape')setOpen(false);};
  document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',esc);return ()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',esc);};},[open]);
 const wasDrag=g.useRef(()=>false);
 g.useLayoutEffect(()=>{const el=self.current;if(!el)return;SpiritPlaces.apply(el,'pill');if(!el.__spiritDrag){el.__spiritDrag=true;wasDrag.current=SpiritPlaces.draggable(el,el.querySelector('.sp-day-toggle'),'pill');}
  /* The open panel has its own grip, so the window can be moved while working in it. */
  const grip=el.querySelector('.sp-day-grip');if(grip&&!grip.__spiritDrag){grip.__spiritDrag=true;SpiritPlaces.draggable(el,grip,'pill');}});
 g.useLayoutEffect(()=>{const panel=self.current?.querySelector('.sp-day-body');if(!panel)return;panel.style.transform='';const b=panel.getBoundingClientRect(),m=8;
  let dx=0,dy=0;if(b.right>innerWidth-m)dx=innerWidth-m-b.right;if(b.left+dx<m)dx=m-b.left;if(b.bottom>innerHeight-m&&self.current.classList.contains('sp-placed'))dy=innerHeight-m-b.bottom;if(b.top+dy<m)dy=m-b.top;
  if(dx||dy)panel.style.transform=`translate(${Math.round(dx)}px,${Math.round(dy)}px)`;});
 g.useEffect(()=>{const wanted=window.PersonalOSSpirit?.takeStripRequest?.(dateKey);setOpen(!!wanted);if(wanted)window.PersonalOSSpirit.seeComments(dateKey);setAsked(null);setMessage('');setAmounts({});setPriceError('');},[dateKey]);
 const [choice,setChoice]=g.useState({}),[otherTime,setOtherTime]=g.useState(null),[timeValue,setTimeValue]=g.useState('');
 const [adjust,setAdjust]=g.useState(null);
 /* What is typed in the price card, by entry, and why it was refused (v0.9.154). */
 const [amounts,setAmounts]=g.useState({}),[priceError,setPriceError]=g.useState('');
 /* The panel can be made larger (remembered on this device), and resized by its corner. */
 const [wide,setWide]=g.useState(()=>{try{return localStorage.getItem('pos-spirit-strip-wide')==='1';}catch{return false;}});
 const S=window.PersonalOSSpirit;let info=null;try{info=S?.dayInfo?.(dateKey);}catch(e){console.warn('Spirit day strip',e);}
 /* The pill's place is held from the first frame (v0.9.137): Spirit starts a beat after the day is drawn
    (up to half a second later, more on a phone), and until then an empty pill of the same size keeps its
    row, so the day's entries do not jump down when the pill arrives. It is not shown (a control that is
    seen must work, v0.9.111) and is skipped when the pill was dragged elsewhere, where it takes no row. */
 if(!info&&!S?.memory&&!SpiritPlaces.get('pill')){const c=g.createElement;return c('section',{className:'sp-day sp-day-hold','aria-hidden':'true','data-open':'false'},
  c('span',{className:'sp-day-toggle'},c('span',{className:'sp-day-mark'},'✦'),c('span',{className:'sp-day-name'},'Spirit'),c('span',{className:'sp-day-chevron'},'▾')),
  c('span',{className:'sp-day-note'},'✎'));}
 if(!info)return null;/* The pill stays, even when nothing is left to see, so it does not vanish under the hand. */
 const T=info.todos||{suggestions:[],notices:[]};
 const empty=!info.proposals.length&&!info.confirms.length&&!info.prices.length&&!info.notices.length&&!info.comments.length&&!asked&&!T.suggestions.length&&!T.notices.length;
 const e=g.createElement,refresh=()=>setVersion(v=>v+1),n=(k,one,many)=>k?k+' '+(k===1?one:many):null;
 const summary=[n(info.confirms.length,'to confirm','to confirm'),n(info.prices.length,'without a price','without a price'),n(info.proposals.length,'proposal','proposals'),n(T.suggestions.length,'to-do','to-dos'),n(info.notices.length+T.notices.length,'notice','notices'),n(info.comments.length,'comment','comments')].filter(Boolean).join(' · ');
 const btn=(label,onClick,extra={})=>e('button',{type:'button',onClick,...extra},label);
 /* ⠿ on a suggestion that would add an entry (v0.9.110): drag it into the day (spirit-drop.js), where it lands by
    the rules for dragging an entry and is pinned. A click on it only says how. */
 const HOW_DROP='Drag ⠿ into your day: it goes between the two entries nearest where you drop it (a green line shows where), or at the end below the last one, and is pinned there. Hold it on an entry for a moment to put it inside that entry.';
 const grip=({what,minutes,activityId,locked=false,without=null,run,disabled=null})=>e('button',{type:'button',className:'sp-day-drag','aria-disabled':disabled?'true':null,
   title:disabled||'Drag into your day: between the two entries nearest where you drop it, or below the last one. Hold it on an entry for a moment to put it inside.','aria-label':'Drag '+what+' into the day',
   onPointerDown:ev=>{if(disabled)return;SpiritDrop.start(ev,{date:dateKey,what,minutes,activityId,locked,without,section:self.current,run,
    done:r=>{if(r.ok){setOpen(false);setMessage('');SpiritDrop.note('Added '+what+' '+Stage2Split.span(r.start,r.end)+(r.where&&r.where!=='into the day'?', '+r.where:'')+'.');}else{setMessage(r.reason||'It could not be added there.');SpiritDrop.note(r.reason||'It could not be added there.');}refresh();}});},
   onClick:()=>{if(!SpiritDrop.wasDrag())setMessage(disabled||HOW_DROP);}},'⠿');
 /* The grip of a notice that proposes an entry: a rule whose time is taken, a keep-in-mind note's entry. */
 const noticeGrip=x=>{if(x.kind==='conflict'&&x.minutes>0&&x.activityId)return grip({what:x.label,minutes:x.minutes,activityId:x.activityId,locked:x.lock,run:drop=>S.resolveRuleConflict(dateKey,x.ruleId,{drop})});
  if(x.kind==='judgment'&&x.add&&x.add.minutes>0){const picked=choice['j'+x.noteId],act=x.add.activityId||picked?.id||null;
   return grip({what:x.add.label||picked?.label||'this',minutes:x.add.minutes,activityId:act,without:x.add.existing||null,run:drop=>S.addSuggested(dateKey,x.noteId,{activityId:picked?.id||null,drop}),disabled:act||x.add.existing?null:'Choose the activity first'});}
  return null;};
 /* Opens the entry itself (its editor), not its notes. */
 const edit=id=>{setOpen(false);const row=document.getElementById('entryrow-'+id);if(!row)return;row.scrollIntoView({block:'center'});dispatchEvent(new CustomEvent('pos-row-editor',{detail:id}));};
 /* A small in-place correction: start, end and note, then save. */
 const adjustForm=(key,init,save,label)=>adjust?.key===key&&e('div',{className:'sp-day-adjust'},
   e('label',null,'Start ',e('input',{type:'time',value:adjust.start,'aria-label':'Start','onChange':ev=>setAdjust({...adjust,start:ev.target.value})})),
   e('label',null,' End ',e('input',{type:'time',value:adjust.end,'aria-label':'End','onChange':ev=>setAdjust({...adjust,end:ev.target.value})})),
   e('textarea',{rows:2,value:adjust.note,placeholder:'Note (optional)','aria-label':'Note',onChange:ev=>setAdjust({...adjust,note:ev.target.value})}),
   formTail(save,label));
 /* The end of every adjust form: its button, then (in the form itself) why it was refused and, when the time is taken, the choices. */
 const formTail=(save,label)=>{const a0=adjust,go=mode=>guarded(()=>save({...a0,mode}),r=>{if(r.ok)setAdjust(null);else setAdjust({...a0,error:r.reason||'It could not be added.',overlapping:r.overlapping?.length?r.overlapping:null});});
  return [e('div',{key:'a',className:'sp-day-actions'},btn(label,()=>go(null),{className:'sp-day-accept'}),btn('Cancel',()=>setAdjust(null),{className:'sp-day-quiet'})),
   adjust?.error?e('p',{key:'e',className:'sp-day-form-error',role:'alert'},adjust.error):null,
   adjust?.overlapping?e('div',{key:'c',className:'sp-day-actions'},btn('Replace it',()=>go('replace'),{title:'Remove what is there and put this in its place'}),btn('Move it after',()=>go('move'),{title:'Push what is there to after this'}),btn('Add then',()=>go('split'),{title:'Cut what is there around this'})):null];};
 const openAdjust=(key,init)=>setAdjust(adjust?.key===key?null:{key,...init});
 /* When the time is taken: Replace it, Move it after, Add then (split) at the proposed time, or at
    another time the owner picks; for another time, what is already there is named first. */
 const conflictChoices=({key,what,start,minutes,overlapping,run,first})=>{const chosen=otherTime===key&&/^\d{1,2}:\d{2}$/.test(timeValue),at=chosen?timeValue:null;
   const s0=chosen?PersonalOSKernel.minuteOfLogicalDay(timeValue,S.dayStartMin()):start;
   const over=chosen?S.takenAt(dateKey,s0,minutes):overlapping,go=mode=>guarded(()=>run({mode,at}),r=>{setMessage(r.ok?'':r.reason);if(r.ok)setOtherTime(null);});
   const names=over.map(o=>o.label+' ('+xe(o.startMin)+' – '+xe(o.endMin)+(o.locked?', locked':'')+(o.confirmed?', confirmed':'')+')').join(', ');
   const host=over.find(o=>o.startMin<s0&&o.endMin>s0);
   return e('div',{className:'sp-day-overlap'},
    e('small',null,chosen?(over.length?'At '+xe(s0)+' there is already '+names+'. The choices below apply at '+xe(s0)+'.':xe(s0)+' is free.'):'Already at that time: '+names),
    e('div',{className:'sp-day-actions'},
     !chosen&&first?first:null,
     chosen&&!over.length?btn('✓ Add at '+xe(s0),()=>go('add'),{className:'sp-day-accept'}):null,
     over.length?btn('Replace it',()=>go('replace'),{'aria-label':'Replace '+over.map(o=>o.label).join(', ')+' with '+what+(chosen?' at '+xe(s0):''),title:'Removes '+over.map(o=>o.label).join(', ')+' (asks first if one is locked)'}):null,
     over.length?btn('Move it after',()=>go('move'),{'aria-label':'Add '+what+(chosen?' at '+xe(s0):'')+' and move '+over.map(o=>o.label).join(', ')+' after it',title:'Pushes what is there, and what follows, later (asks first if that moves a locked entry)'}):null,
     over.length?btn('Add then',()=>go('split'),{'aria-label':'Add '+what+(chosen?' at '+xe(s0):'')+(host?' inside '+host.label+', splitting it':''),title:host?'Splits '+host.label+' in two around it (notes on both parts, cost on the first)':'Adds it there and pushes what follows later'}):null,
     otherTime===key?e('span',{className:'sp-day-time'},e('input',{type:'time','aria-label':'Other time for '+what,value:timeValue,onChange:ev=>setTimeValue(ev.target.value)}),btn('Back',()=>setOtherTime(null),{className:'sp-day-quiet'}))
      :btn('Other time…',()=>{setOtherTime(key);setTimeValue('');},{'aria-label':'Add '+what+' at another time'})));};
 const body=open&&e('div',{className:'sp-day-body'+(wide?' sp-day-wide':'')},
  e('div',{className:'sp-day-head'},e('div',{className:'sp-day-grip',title:'Drag to move','aria-hidden':'true'},e('span',null,'⠿'),' Drag here to move'),
   btn(wide?'⤡ Smaller':'⤢ Larger',()=>{const v=!wide;setWide(v);try{localStorage.setItem('pos-spirit-strip-wide',v?'1':'');}catch{}},{className:'sp-day-quiet sp-day-size','aria-pressed':String(wide),'aria-label':wide?'Smaller panel':'Larger panel'})),
  info.confirms.map(c=>e('div',{key:'c'+c.id,className:'sp-day-item sp-day-confirm'},
   e('div',null,e('b',null,xe(c.startMin)+' – '+xe(c.endMin)+' · '+c.label),e('small',null,'Planned, not confirmed. Did it happen?')),
   e('div',{className:'sp-day-actions'},
    btn('✓ Yes',()=>{const r=S.reconcile([{date:dateKey,id:c.id,happened:true}],'pill');refresh();said(r.undo,c.label+', '+Stage2Split.span(c.startMin,c.endMin)+': happened.');},{className:'sp-day-accept','aria-label':'Yes, '+c.label+' at '+xe(c.startMin)+' happened'}),
    btn('✕ No',()=>{const r=S.reconcile([{date:dateKey,id:c.id,happened:false}],'pill');refresh();said(r.undo,'Removed '+c.label+', '+Stage2Split.span(c.startMin,c.endMin)+': it did not happen.');},{'aria-label':'No, '+c.label+' at '+xe(c.startMin)+' did not happen'}),
    btn('Adjust',()=>openAdjust('c'+c.id,{start:PersonalOSKernel.formatTime(((c.startMin%1440)+1440)%1440),end:PersonalOSKernel.formatTime(((c.endMin%1440)+1440)%1440),note:c.note||''}),{'aria-label':'Adjust '+c.label+' at '+xe(c.startMin),'aria-expanded':String(adjust?.key==='c'+c.id)}),
    btn('Edit',()=>edit(c.id),{'aria-label':'Edit entry '+c.label+' at '+xe(c.startMin)})),
   adjustForm('c'+c.id,null,a=>{const r=S.adjustEntry(dateKey,c.id,a);if(r.ok){const q=Stage2Split.row(dateKey,c.id);said(r.undo,c.label+(q?' saved as '+Stage2Split.span(q.startMin,q.endMin):' saved')+': happened.');}return r;},'Save, it happened'))),
  /* The $ still asking, two hours after the entry ended (v0.9.154): one card for the day. A line takes a price
     (Enter or Save) or No cost; None cost anything answers the rest, saving any price typed. Each answer leaves
     the one note with Undo; the note names the category, never the amount (§11.45). */
  info.prices.length?(()=>{const P=window.Stage2Price,ps=info.prices,what=p=>p.label+' at '+xe(p.startMin),typed=p=>P.amount(amounts[p.id]);
   const answer=list=>{const bad=list.find(p=>Number.isNaN(typed(p)));if(bad){setPriceError('An amount is a number, like 12.50.');return;}
    const r=S.answerPrices(list.map(p=>({date:dateKey,id:p.id,amount:typed(p)||0})),'pill');const left={...amounts};for(const p of list)delete left[p.id];setAmounts(left);setPriceError('');refresh();
    if(!r.undo)return;const one=list.length===1&&list[0];
    said(r.undo,one?(r.priced?one.label+', '+Stage2Split.span(one.startMin,one.endMin)+': price saved to '+r.where.join(', ')+'.':one.label+', '+Stage2Split.span(one.startMin,one.endMin)+': no cost.')
     :[r.priced?r.priced+' priced ('+r.where.join(', ')+')':'',r.none?(r.none===1?'1 entry':r.none+' entries')+' with no cost':''].filter(Boolean).join(', ')+'.');};
   const any=ps.some(p=>typed(p)>0);
   return e('div',{key:'prices',className:'sp-day-item sp-day-prices'},
    e('div',null,e('b',null,'No price yet'),e('small',null,ps.length===1?'Did it cost anything?':'Did they cost anything? A price for those that did.')),
    e('ul',{className:'sp-day-price-lines'},ps.map(p=>{const a=typed(p);return e('li',{key:p.id},
     e('span',{className:'sp-day-price-what'},xe(p.startMin)+' – '+xe(p.endMin)+' · '+p.label),
     e('span',{className:'sp-day-actions sp-day-price-answer'},
      e('input',{type:'text',inputMode:'decimal',autoComplete:'off',placeholder:'0.00',value:amounts[p.id]||'','aria-label':'Price of '+what(p),'aria-invalid':Number.isNaN(a)?'true':undefined,
       onChange:ev=>{setAmounts({...amounts,[p.id]:ev.target.value});setPriceError('');},onKeyDown:ev=>{if(ev.key==='Enter'){ev.preventDefault();answer([p]);}}}),
      btn(a>0?'Save':'No cost',()=>answer([p]),{className:a>0?'sp-day-accept':undefined,'aria-label':(a>0?'Save the price of ':'No cost: ')+what(p)})));})),
    priceError?e('p',{className:'sp-day-form-error',role:'alert'},priceError):null,
    ps.length>1?e('div',{className:'sp-day-actions'},btn(any?'✓ Save, the rest cost nothing':'✓ None cost anything',()=>answer(ps),{className:'sp-day-accept'})):null);})():null,
  info.proposals.map(p=>p.source==='calendar'?(()=>{const pick=choice[p.key]??p.activityId??'',acts=S.activities();
   return e('div',{key:'k'+p.key,className:'sp-day-item sp-day-proposal sp-day-calendar sp-day-draggable'},
   e('div',null,grip({what:p.title,minutes:p.minutes,activityId:pick||null,locked:p.locked,run:drop=>S.acceptCalendarEvent(dateKey,p.key,pick||null,{drop}),disabled:pick?null:'Choose the activity first'}),e('b',null,xe(p.start)+' – '+xe(p.start+p.minutes)+' · '+p.title),
    e('small',null,(p.calendars?.length>1?'From calendars '+p.calendars.map(n=>'"'+n+'"').join(' and '):'From calendar "'+(p.rule.name||'')+'"')+(p.locked?' · locked':'')+(p.overlaps?' · overlaps '+p.overlaps:'')+(pick&&!choice[p.key]&&p.guessedBy?{learned:' · as you chose before',name:' · matched by name',default:' · calendar default'}[p.guessedBy]:'')),
    e(Stage2ActivityPicker,{taxonomy:S.taxonomyTree(),value:pick||null,query:pick?'':p.hint||'',label:'Activity for '+p.title,onPick:o=>setChoice({...choice,[p.key]:o?.id||''})})),
   e('div',{className:'sp-day-actions'},
    btn('✓ Add',()=>{const r=S.acceptCalendarEvent(dateKey,p.key,pick||null);setMessage(r.ok?'':r.reason);refresh();},{className:'sp-day-accept','aria-label':'Add '+p.title+' at '+xe(p.start),disabled:!pick,title:pick?'':'Choose the activity first'}),
    btn('✕',()=>{S.rejectCalendarEvent(dateKey,p.key,p.title);refresh();},{className:'sp-day-reject','aria-label':'Not now: '+p.title+' at '+xe(p.start),title:'Not now'})),
   p.overlapping.length?(pick?conflictChoices({key:p.key,what:p.title,start:p.start,minutes:p.minutes,overlapping:p.overlapping,run:o=>S.acceptCalendarEvent(dateKey,p.key,pick,o),
     first:btn('Same event',()=>{const r=S.linkCalendarEvent(dateKey,p.key,p.overlapping[0].id);setMessage(r.ok?'':r.reason);refresh();},{'aria-label':'Same event: '+p.title+' is the '+p.overlapping[0].label+' entry'})})
    :e('div',{className:'sp-day-overlap'},e('small',null,'Already at that time: '+p.overlapping.map(o=>o.label+' ('+xe(o.startMin)+' – '+xe(o.endMin)+')').join(', ')+'. Choose the activity first.'),
      e('div',{className:'sp-day-actions'},btn('Same event',()=>{const r=S.linkCalendarEvent(dateKey,p.key,p.overlapping[0].id);setMessage(r.ok?'':r.reason);refresh();},{'aria-label':'Same event: '+p.title+' is the '+p.overlapping[0].label+' entry'})))):null);})()
  :e('div',{key:'p'+p.ruleId,className:'sp-day-item sp-day-proposal sp-day-draggable'},
   e('div',null,grip({what:p.label,minutes:p.minutes,activityId:p.activityId,locked:!!p.rule.lock,run:drop=>S.acceptProposal(dateKey,p.ruleId,{drop})}),e('b',null,xe(p.start)+' – '+xe(p.start+p.minutes)+' · '+p.label),e('small',null,'Proposed from your rule: '+p.rule.text)),
   e('div',{className:'sp-day-actions'},
    btn('✓ Add',()=>{const r=S.acceptProposal(dateKey,p.ruleId);setMessage(r.ok?'':r.reason);refresh();},{className:'sp-day-accept','aria-label':'Add '+p.label+' at '+xe(p.start)}),
    btn('✕',()=>{S.rejectProposal(dateKey,p.ruleId);setAsked({ruleId:p.ruleId,label:p.label});refresh();},{className:'sp-day-reject','aria-label':'Not now: '+p.label+' at '+xe(p.start),title:'Not now'})))),
  asked&&e('div',{className:'sp-day-item sp-day-why'},e('small',null,'Removed '+asked.label+'. Why? (optional)'),
   e('div',{className:'sp-day-actions'},
    btn('Not today',()=>{S.reasonFor(dateKey,asked.ruleId,'not-today');setAsked(null);}),
    btn('Wrong time',()=>{S.reasonFor(dateKey,asked.ruleId,'wrong-time');setAsked(null);}),
    btn('The rule is wrong',()=>{S.reasonFor(dateKey,asked.ruleId,'rule-wrong');setAsked(null);S.editRule(asked.ruleId);}),
    btn('Skip',()=>setAsked(null),{className:'sp-day-quiet'}))),
  info.notices.map((x,i)=>{const g0=noticeGrip(x);return e('div',{key:'n'+i,className:'sp-day-item sp-day-notice'+(g0?' sp-day-draggable':''),'data-kind':x.kind},
   e('div',null,g0,e('b',null,x.text),x.ruleText&&x.kind!=='rejected-often'&&x.kind!=='rule-activity'?e('small',null,'Rule: '+x.ruleText):null,
    x.kind==='away'?e('ul',{className:'sp-away-lines'},x.lines.map((l,j)=>e('li',{key:j},l)),x.more?e('li',{key:'more',className:'sp-away-more'},'and '+x.more+' more in Activity'):null):null,
    x.kind==='rule-activity'?e(Stage2ActivityPicker,{taxonomy:S.taxonomyTree(),query:x.hint,label:'Activity for the rule '+x.ruleText,onPick:o=>{if(!o)return;const r=S.setRuleActivity(x.ruleId,o.id);setMessage(r.ok?'':r.reason);refresh();}}):null,
    x.kind==='judgment'&&x.add&&!x.add.activityId&&!x.add.existing?e(Stage2ActivityPicker,{taxonomy:S.taxonomyTree(),value:choice['j'+x.noteId]?.id||null,query:choice['j'+x.noteId]?'':x.add.hint||'',label:'Activity to add for: '+x.text,onPick:o=>setChoice({...choice,['j'+x.noteId]:o})}):null),
   e('div',{className:'sp-day-actions'},
    x.kind==='unreconciled'?btn('Review',()=>S.open('reconcile'),{className:'sp-day-accept'}):null,
    x.kind==='unpriced'?btn('Review',()=>S.open('prices'),{className:'sp-day-accept'}):null,
    x.kind==='away'?btn('Open Activity',()=>{S.awaySeen();S.open('activity');refresh();},{className:'sp-day-accept'}):null,
    x.kind==='away'?btn('Got it',()=>{S.awaySeen();refresh();}):null,
    x.kind==='questions'?btn('Answer',()=>S.open('questions'),{className:'sp-day-accept'}):null,
    x.kind==='clock'&&x.entry?btn(x.entry.current?'Run current entry':'Run next entry now',()=>{S.startClock(x);refresh();},{className:'sp-day-accept','aria-label':(x.entry.current?'Run current entry: ':'Run next entry now: ')+x.entry.label+' until '+xe(x.entry.endMin),title:x.entry.label+' until '+xe(x.entry.endMin)}):null,
    x.kind==='clock'?btn('Yes, on purpose',()=>{S.clockOnPurpose(x);refresh();}):null,
    x.kind==='calendar-moved'?btn('Update',()=>{S.applyCalendarChange(dateKey,x,'update');refresh();},{className:'sp-day-accept'}):null,
    x.kind==='calendar-gone'?btn('Remove',()=>{S.applyCalendarChange(dateKey,x,'remove');refresh();},{className:'sp-day-accept'}):null,
    /^calendar-/.test(x.kind)?btn('Keep',()=>{S.applyCalendarChange(dateKey,x,'keep');refresh();}):null,
    x.kind==='session-locked'?btn('Log it there',()=>guarded(()=>S.settleHeldSession(x.key,true)),{className:'sp-day-accept'}):null,
    x.kind==='session-locked'?btn("Don't log it",()=>{S.settleHeldSession(x.key,false);refresh();}):null,
    x.kind==='order'?btn('Put in time order',()=>guarded(()=>S.putInOrder(dateKey)),{className:'sp-day-accept'}):null,
    x.kind==='order'?btn('Leave it',()=>{S.leaveOrder(dateKey);refresh();}):null,
    x.kind==='form'?btn('Show it',()=>{setOpen(false);window.Stage2EntryForms?.show(x.formId);},{className:'sp-day-accept'}):null,
    x.kind==='form'?btn('Dismiss',()=>{window.Stage2EntryForms?.dismiss(x.formId);refresh();},{title:'Hide this until you edit that entry again'}):null,
    x.kind==='missed'?btn('OK',()=>{S.rejectProposal(dateKey,x.ruleId,'ignored');refresh();},{title:'Noted'}):null,
    x.kind==='judgment'&&x.add&&adjust?.key!=='j'+x.noteId?btn('✓ '+(x.add.existing?'Move ':'Add ')+(x.add.label||choice['j'+x.noteId]?.label||'')+(x.add.existing?' to ':' ')+x.add.startTime+'–'+x.add.endTime,()=>{const r=S.addSuggested(dateKey,x.noteId,{activityId:choice['j'+x.noteId]?.id||null});if(!r.ok)openAdjust('j'+x.noteId,{start:x.add.startTime,end:x.add.endTime,note:'',error:r.reason,overlapping:r.overlapping?.length?r.overlapping:null});else setMessage('');refresh();},{className:'sp-day-accept',...(x.add.activityId||x.add.existing||choice['j'+x.noteId]?{}:{disabled:true,title:'Choose the activity first'})}):null,
    x.kind==='judgment'&&x.add&&adjust?.key!=='j'+x.noteId?btn('Adjust',()=>openAdjust('j'+x.noteId,{start:x.add.startTime,end:x.add.endTime,note:''}),{'aria-expanded':String(adjust?.key==='j'+x.noteId)}):null,
    x.kind==='conflict'?btn('Not today',()=>{S.rejectProposal(dateKey,x.ruleId,'not-today');refresh();},{'aria-label':'Not today: '+x.label}):null,
    x.kind==='judgment'?btn(x.add?'Not now':'OK',()=>{S.dismissNote(dateKey,x.noteId);refresh();}):x.kind==='unreconciled'||x.kind==='unpriced'||x.kind==='questions'||x.kind==='clock'||x.kind==='away'||x.kind==='missed'||x.kind==='form'||x.kind==='order'||x.kind==='session-locked'||/^calendar-/.test(x.kind)?null:btn('Edit rule',()=>S.editRule(x.ruleId),x.kind==='conflict'?{className:'sp-day-quiet'}:{}),
    x.kind==='rejected-often'?btn('Discuss',()=>S.discussNotice((x.kind==='judgment'?'About '+dateKey+': ':'')+x.text+(x.ruleText?' (your guidance: "'+x.ruleText+'")':''))):null,
    x.kind==='rejected-often'?btn('Dismiss',()=>{S.dismissNotice(dateKey,x.dismissKey,x.text);refresh();},{title:'Hide this until you turn the rule down again or change it'}):null),
   x.kind==='judgment'&&x.add?adjustForm('j'+x.noteId,null,a=>S.addSuggested(dateKey,x.noteId,{...a,activityId:choice['j'+x.noteId]?.id||null}),x.add.existing?'Move it here':'Add'):null,
   x.kind==='conflict'&&x.overlapping?.length?conflictChoices({key:'rule:'+x.ruleId,what:x.label,start:x.start,minutes:x.minutes,overlapping:x.overlapping,run:o=>S.resolveRuleConflict(dateKey,x.ruleId,o),
     first:btn('Already there',()=>{const r=S.linkRuleEntry(dateKey,x.ruleId,x.overlapping[0].id);setMessage(r.ok?'':r.reason);refresh();},{'aria-label':'Already there: the '+x.overlapping[0].label+' entry counts for '+x.label,title:'The entry already there counts for this rule'})}):null);}),
  /* Owner to-dos (spirit-todos.js): suggested blocks, two times to offer for someone, and what Spirit asks. */
  T.suggestions.map(x=>{const hm=m=>PersonalOSKernel.formatTime(((m%1440)+1440)%1440),key='t'+x.key,acts=S.activities(),fmtE=m=>m<60?m+'m':Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'');
   /* The days a block can go on: the next two weeks, starting today. */
   const dayLabel=d=>{const t=S.todos.today();if(d===t)return 'Today';if(d===PersonalOSKernel.addDays(t,1))return 'Tomorrow';return new Date(d+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});};
   const days=Array.from({length:14},(_,i)=>PersonalOSKernel.addDays(S.todos.today(),i));
   /* One Add while adjusting: the form's, which says where the block goes. */
   const save=a=>{const r=S.todos.adjust(a.date,x.todoId,{start:a.start,end:a.end,note:a.note,effort:a.effort.trim()&&a.effort.trim()!==a.effort0?a.effort.trim():null,deadline:a.deadline||null,hard:a.hard,activityId:a.activityId,mode:a.mode||null});
    if(r.ok)setMessage(a.date!==dateKey?'Added on '+dayLabel(a.date)+' at '+a.start+'.':'');return r;};
   const form=a=>adjust?.key===a.key&&e('div',{className:'sp-day-adjust'},
    e('label',null,'Day ',e('select',{value:adjust.date,'aria-label':'Day',onChange:ev=>setAdjust({...adjust,date:ev.target.value})},days.map(d=>e('option',{key:d,value:d},dayLabel(d))))),
    e('label',null,' Start ',e('input',{type:'time',value:adjust.start,'aria-label':'Start',onChange:ev=>setAdjust({...adjust,start:ev.target.value})})),
    e('label',null,' End ',e('input',{type:'time',value:adjust.end,'aria-label':'End',onChange:ev=>setAdjust({...adjust,end:ev.target.value})})),
    e('label',null,' Effort in all ',e('input',{value:adjust.effort,placeholder:'e.g. 6h','aria-label':'Effort in all',size:5,onChange:ev=>setAdjust({...adjust,effort:ev.target.value})})),
    e('label',null,' Due ',e('input',{type:'date',value:adjust.deadline,'aria-label':'Deadline',onChange:ev=>setAdjust({...adjust,deadline:ev.target.value})})),
    e('label',null,e('input',{type:'checkbox',checked:!!adjust.hard,'aria-label':'Hard deadline',onChange:ev=>setAdjust({...adjust,hard:ev.target.checked})}),' hard'),
    e(Stage2ActivityPicker,{taxonomy:S.taxonomyTree(),value:adjust.activityId||null,label:'Activity',onPick:o=>o&&setAdjust({...adjust,activityId:o.id})}),
    e('textarea',{rows:2,value:adjust.note,placeholder:'Note (optional)','aria-label':'Note',onChange:ev=>setAdjust({...adjust,note:ev.target.value})}),
    formTail(save,'Add on '+dayLabel(adjust.date)+' at '+(adjust.start||'…')));
   const init=(k,d,st,mi)=>{const eff=fmtE(x.effort||0);return {key:k,date:d,start:hm(st),end:hm(st+mi),note:'',effort:eff,effort0:eff,deadline:x.deadline||'',hard:!!x.hard,activityId:S.todos.get(x.todoId)?.activityId||''};};
   const adjusting=k=>adjust?.key===k;
   if(x.candidates)return e('div',{key:key,className:'sp-day-item sp-day-proposal sp-day-todo sp-day-draggable','data-kind':'with'},
    e('div',null,grip({what:x.title,minutes:x.candidates[0]?.minutes,activityId:S.todos.get(x.todoId)?.activityId||null,run:drop=>S.todos.accept(dateKey,x.todoId,x.candidates[0].start,x.candidates[0].minutes,{drop})}),e('b',null,x.title+' with '+x.people.map(p=>'@'+p).join(', ')),e('small',null,'Two times to offer; pick the one that works, then confirm when they agree. '+x.why)),
    x.candidates.map((c,i)=>e('div',{key:'c'+i},adjusting(key+':'+i)?form({key:key+':'+i}):e('div',{className:'sp-day-actions'},
     btn('✓ '+c.when+' '+xe(c.start)+' – '+xe(c.start+c.minutes),()=>{const r=S.todos.accept(c.date,x.todoId,c.start,c.minutes);setMessage(r.ok?(c.date!==dateKey?'Added on '+dayLabel(c.date)+' at '+hm(c.start)+', to confirm.':''):r.reason);refresh();},{className:'sp-day-accept','aria-label':'Offer '+c.when+' at '+xe(c.start)+' for '+x.title}),
     btn('Adjust',()=>openAdjust(key+':'+i,init(key+':'+i,c.date,c.start,c.minutes)),{'aria-label':'Adjust the '+c.when+' time for '+x.title,'aria-expanded':'false'})))),
    e('div',{className:'sp-day-actions'},btn('Not now',()=>{S.todos.notNow(dateKey,x.todoId);refresh();},{className:'sp-day-reject'})));
   return e('div',{key:key,className:'sp-day-item sp-day-proposal sp-day-todo sp-day-draggable'},
    e('div',null,grip({what:x.title,minutes:x.minutes,activityId:S.todos.get(x.todoId)?.activityId||null,run:drop=>S.todos.accept(dateKey,x.todoId,x.start,x.minutes,{drop})}),e('b',null,xe(x.start)+' – '+xe(x.start+x.minutes)+' · '+x.title),e('small',null,(x.of>1?'block '+x.index+' of ~'+x.of+' · ':'')+x.why+' · '+x.label)),
    adjusting(key)?form({key}):e('div',{className:'sp-day-actions'},
     btn('✓ Add',()=>{const r=S.todos.accept(dateKey,x.todoId,x.start,x.minutes);if(!r.ok)openAdjust(key,{...init(key,dateKey,x.start,x.minutes),error:r.reason,overlapping:r.overlapping?.length?r.overlapping:null});refresh();},{className:'sp-day-accept','aria-label':'Add '+x.title+' at '+xe(x.start)}),
     btn('Adjust',()=>openAdjust(key,init(key,dateKey,x.start,x.minutes)),{'aria-label':'Adjust '+x.title+' at '+xe(x.start),'aria-expanded':'false'}),
     btn('Not now',()=>{S.todos.notNow(dateKey,x.todoId);refresh();},{className:'sp-day-reject','aria-label':'Not now: '+x.title})));}),
  T.notices.map((x,i)=>{const Td=S.todos,go=f=>()=>guarded(f),dk='d'+(x.todoId||x.fp||i),newDate=choice[dk]||'',acts=S.activities();
   const dateIn=label=>e('span',{className:'sp-day-time'},e('input',{type:'date','aria-label':label,value:newDate,onChange:ev=>setChoice({...choice,[dk]:ev.target.value})}),btn('Set',go(()=>{if(!newDate)return {ok:false,reason:'Choose a date.'};Td.setDeadline(x.todoId,newDate,null);}),{disabled:!newDate}));
   const make=choice['m'+x.todoId];
   /* A swap proposes the to-do's block in place of an entry; dragged, the block goes where it is dropped instead. */
   const swapGrip=x.kind==='todo-swap'&&x.minutes>0?grip({what:Td.get(x.todoId)?.title||'the block',minutes:x.minutes,activityId:Td.get(x.todoId)?.activityId||null,run:drop=>Td.accept(dateKey,x.todoId,x.start,x.minutes,{drop})}):null;
   return e('div',{key:'tn'+i,className:'sp-day-item sp-day-notice sp-day-todo'+(swapGrip?' sp-day-draggable':''),'data-kind':x.kind},
    e('div',null,swapGrip,e('b',null,x.text),
     x.kind==='todo-activity'&&!make?e(Stage2ActivityPicker,{taxonomy:S.taxonomyTree(),query:x.hint||'',label:'Activity for '+x.title,onPick:o=>{if(o){const r=Td.setActivity(x.todoId,o.id);setMessage(r.ok?'':r.reason||'');refresh();}}}):null),
    e('div',{className:'sp-day-actions'},
     x.kind==='todo-activity'&&!make?btn('Create one…',()=>{const t=Td.get(x.todoId);setChoice({...choice,['m'+x.todoId]:{name:t?.title||'',parent:Td.guessParent(t||{})||''}});}):null,
     x.kind==='todo-missing'?btn('Done',go(()=>Td.done(x.todoId,{tickLine:false}))):null,
     x.kind==='todo-missing'?btn('Dropped',go(()=>Td.drop(x.todoId))):null,
     x.kind==='todo-missing'?btn('Keep it',go(()=>Td.keep(x.todoId)),{className:'sp-day-quiet'}):null,
     x.kind==='todo-overdue'||x.kind==='todo-short'||x.kind==='todo-slip'?dateIn((Td.get(x.todoId)?.day&&!Td.get(x.todoId)?.deadline?'New day for ':'New deadline for ')+(Td.get(x.todoId)?.title||'')):null,
     x.kind==='todo-slip'?btn('Make it hard',go(()=>{const t=Td.get(x.todoId);Td.setDeadline(x.todoId,t?.deadline,true);})):null,
     x.kind==='todo-short'?btn('To-dos',()=>S.open('todos')):null,
     ['todo-overdue','todo-check','todo-end'].includes(x.kind)?btn(x.kind==='todo-check'?'Finished':'Done',go(()=>Td.done(x.todoId)),{className:'sp-day-accept'}):null,
     ['todo-check','todo-end'].includes(x.kind)?btn('+30m',go(()=>{Td.more(x.todoId,30);if(x.entryId)Td.onTrack(x.todoId,x.entryId);})):null,
     ['todo-check','todo-end'].includes(x.kind)?btn('+1h',go(()=>{Td.more(x.todoId,60);if(x.entryId)Td.onTrack(x.todoId,x.entryId);})):null,
     x.kind==='todo-end'?btn('On track',go(()=>Td.onTrack(x.todoId,x.entryId))):null,
     x.kind==='todo-overdue'?btn('Drop',go(()=>Td.drop(x.todoId))):null,
     x.kind==='todo-twins'?btn('One to-do',go(()=>Td.twins(x.todoId,true))):null,
     x.kind==='todo-twins'?btn('Two',go(()=>Td.twins(x.todoId,false))):null,
     x.kind==='todo-confirm'?btn('Confirmed',go(()=>Td.confirmWith(x.date,x.entryId)),{className:'sp-day-accept'}):null,
     x.kind==='todo-confirm'?btn("Didn't work out",go(()=>Td.didntWork(x.date,x.entryId))):null,
     x.kind==='todo-for'?btn('Yes',go(()=>Td.answerFor(x.date,x.entryId,x.todoId,true)),{className:'sp-day-accept'}):null,
     x.kind==='todo-for'?btn('No',go(()=>Td.answerFor(x.date,x.entryId,x.todoId,false))):null,
     x.kind==='todo-repeat'?btn('Make it a rule',()=>{const t=Td.answerRepeat(x.fp,true);refresh();if(t)S.newRule(t);},{className:'sp-day-accept'}):null,
     x.kind==='todo-repeat'?btn('No',go(()=>Td.answerRepeat(x.fp,false))):null,
     x.kind==='todo-swap'?btn('Swap',go(()=>Td.acceptSwap(x.todoId,x.date,x.entryId,x.start,x.minutes)),{className:'sp-day-accept','aria-label':'Swap '+x.replaces+' for the to-do'}):null,
     x.kind==='todo-swap'?btn('Keep '+x.replaces,go(()=>Td.declineSwap(x.todoId,x.entryId,x.activityId))):null,
     x.kind==='todo-protect'?btn('Protect it',go(()=>Td.answerProtect(x.activityId,true)),{className:'sp-day-accept'}):null,
     x.kind==='todo-protect'?btn('No',go(()=>Td.answerProtect(x.activityId,false))):null),
    x.kind==='todo-activity'&&make?e('div',{className:'sp-day-adjust'},
     e('label',null,'Name ',e('input',{value:make.name,'aria-label':'New activity name',onChange:ev=>setChoice({...choice,['m'+x.todoId]:{...make,name:ev.target.value}})})),
     e('label',null,' Under ',e('select',{value:make.parent,'aria-label':'Under',onChange:ev=>setChoice({...choice,['m'+x.todoId]:{...make,parent:ev.target.value}})},e('option',{value:'',disabled:true},'Choose where it goes…'),S.layers().map(o=>e('option',{key:o.id,value:o.id},o.path.join(' › '))))),
     e('div',{className:'sp-day-actions'},btn('Create and use it',go(()=>{const r=Td.createActivity(make.name,make.parent||null);if(r.ok){Td.setActivity(x.todoId,r.id);setChoice({...choice,['m'+x.todoId]:null});}return r;}),{className:'sp-day-accept',disabled:!make.parent||!make.name.trim()}),btn('Cancel',()=>setChoice({...choice,['m'+x.todoId]:null}),{className:'sp-day-quiet'}))):null);}),
  info.comments.map((c,i)=>e('div',{key:'c'+i,className:'sp-day-item sp-day-comment'},
   e('div',null,e('span',null,c.text),e('small',null,c.by==='model'?'Written by your local model':'From your rules')),
   e('div',{className:'sp-day-actions'},btn('Ask about this',()=>S.discussNotice('About '+dateKey+': '+c.text+'\n\nWhat would you like to know or change?')),btn('Dismiss',()=>{S.dismissComment(dateKey);refresh();})))),
  empty?e('p',{className:'sp-day-empty'},'Nothing needs you on this day.'):null,
  lockAsk?e('div',{className:'sp-day-lock',role:'alertdialog','aria-label':'Change a locked entry?'},
   e('span',null,'🔒 ',lockAsk.names.join(', '),lockAsk.names.length>1?' are':' is',' locked. Change ',lockAsk.names.length>1?'them':'it',' anyway?'),
   e('div',{className:'sp-day-actions'},
    btn('Yes, change it',()=>{const a=lockAsk;setLockAsk(null);S.allowLocked(a.ids);const r=a.retry();if(r&&r.locked){setMessage(r.reason);}else a.done?a.done(r):setMessage(r&&r.ok===false?r.reason||'':'');refresh();},{className:'sp-day-accept'}),
    btn('Keep it as it is',()=>{setLockAsk(null);refresh();},{className:'sp-day-quiet'}))):null,
  message?e('p',{className:'sp-day-message',role:'status'},message):null);
 const fmtClock=t=>{const [h,m]=String(t).split(':').map(Number);return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+' '+(h<12?'AM':'PM');};
 const quickBox=()=>{const mine=S.quickNotes().items,count=mine.length,all=seeNotes?mine:[],fmt=n=>{const d=new Date(n.date+'T12:00:00');return d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})+(n.time?' · '+fmtClock(n.time):'');};
  return e('div',{className:'sp-day-quick',role:'group','aria-label':'Quick note'},
   e('textarea',{autoFocus:true,rows:3,value:note,placeholder:'A quick note… it goes to With Spirit, dated',
    'aria-label':'Your note',onChange:ev=>setNote(ev.target.value),onKeyDown:ev=>{if(ev.key==='Enter'&&(ev.metaKey||ev.ctrlKey)){ev.preventDefault();saveNote();}}}),
   noteError?e('p',{className:'sp-day-quick-error',role:'alert'},noteError):null,
   e('div',{className:'sp-day-quick-foot'},
    e('button',{type:'button',className:'sp-day-quick-all','aria-expanded':String(seeNotes),onClick:()=>setSeeNotes(!seeNotes)},seeNotes?'Hide notes':'Your notes'+(count?' ('+count+')':'')),
    e('button',{type:'button',className:'sp-day-quick-save',disabled:!note.trim(),onClick:saveNote},'Save')),
   seeNotes?(all.length?e('ol',{className:'sp-day-quick-list'},all.map((n,i)=>e('li',{key:i},e('small',null,fmt(n)),e('div',null,n.text)))):e('p',{className:'sp-muted'},'No notes yet.')):null);};
 return e('section',{ref:self,className:'sp-day','data-open':String(open),'aria-label':'Spirit for this day'},
  e('button',{type:'button',className:'sp-day-toggle','aria-expanded':String(open),title:(working?'Working on: '+working+'\n':'')+'Click to open · drag to move',onClick:()=>{if(wasDrag.current())return;const next=!open;setOpen(next);if(next)S.seeComments(dateKey);}},
   e('span',{className:'sp-day-mark','aria-hidden':'true','data-state':working?'working':'resting'},'✦'),e('span',{className:'sp-day-name'},'Spirit'),
   working?e('span',{className:'sp-sr'},'working on: '+working+','):null,empty?e('span',{className:'sp-day-summary sp-day-clear'},'all clear'):null,
   info.count?e('span',{className:'sp-day-count'},String(info.count)):null,e('span',{className:'sp-day-summary'},summary),e('span',{className:'sp-day-chevron','aria-hidden':'true'},open?'▴':'▾')),
  e('button',{type:'button',className:'sp-day-note','aria-label':'Quick note','aria-expanded':String(noting),title:'Quick note to Spirit',onClick:()=>{setOpen(false);setNoting(!noting);}},noted?'✓':'✎'),
  noting?quickBox():null,
  open?body:null);
}

/* Spirit's mark on a day in the Calendar and Upcoming views: shows that the day has something
   to see; in Upcoming it opens that day in the Daily schedule with the strip open. */
function Stage2SpiritMark({dateKey,corner,onOpen}){
 const [,setVersion]=g.useState(0);
 g.useEffect(()=>{const bump=()=>setVersion(v=>v+1),off=stage2Repository?.subscribe?.(bump);addEventListener('pos-spirit-change',bump);return ()=>{off?.();removeEventListener('pos-spirit-change',bump);};},[]);
 let info=null;try{info=window.PersonalOSSpirit?.dayInfo?.(dateKey);}catch{}
 if(!info?.count)return null;
 const label='Spirit: '+info.count+' to see on this day',e=g.createElement;
 if(onOpen)return e('button',{type:'button',className:'sp-mark'+(corner?' sp-mark-corner':''),'aria-label':label,title:label,onClick:ev=>{ev.stopPropagation();window.PersonalOSSpirit.openStrip(dateKey);onOpen();}},'✦ '+info.count);
 return e('span',{className:'sp-mark'+(corner?' sp-mark-corner':''),title:label,'aria-label':label},'✦'+(info.count>1?info.count:''));
}

