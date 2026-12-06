/* Owner to-dos (docs/OWNER_TODOS.md): `[]` lines anywhere the owner writes become to-dos that Spirit
   plans across the coming days and suggests as entries. Reading and planning are pure kernel code
   (kernel/todos.js); this module finds the lines, keeps the to-dos (in Spirit's synced store, one
   record per to-do, like rules), and turns the plan into suggestions, notices and write-backs.
   spirit.js creates it with SpiritTodos(ctx) and shows what it returns. */
function SpiritTodos(ctx){
 const K=PersonalOSKernel,{repo,today,nowMin,dayStartMin,log,planOf,taxonomy,label,toTime,xe,addDays}=ctx,mem=()=>ctx.mem();
 const DEFAULTS={dailyMinutes:[480,480,480,480,480,480,480],blockMinutes:90,bufferDays:1,spread:'steady',protected:[],flexible:[],rootBlocks:{}};
 const DAY_MINUTES=30,AHEAD=183,WIN={am:[6*60,12*60],pm:[12*60,18*60],eve:[17*60,23*60]};
 const LEVEL={compass:6,annual:5,yearly:5,year:5,quarterly:4,quarter:4,monthly:3,month:3,weekly:2,week:2,daily:1,day:1};
 /* Keys that are copies (versions, imports, exports) or not writing: never scanned, so a line is not counted twice. */
 const SKIP=/^(spirit-v1|settings|log-index|timer-live|reference-calendars|recur-rules|reviewed|review-version-|review-import-|personal-os-browser-export|seen:|idle:|due:|run:|recur:)/;
 const ANY=/(^|\n)[ \t]*(?:[-*+]\s+)?\[[ xX✓~/]?\]/;
 const settings=()=>({...DEFAULTS,...(mem().todoSettings||{})});
 const now=()=>new Date().toISOString();
 const words=t=>new Set(String(t||'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2));
 const similar=(a,b)=>{const x=words(a),y=words(b);if(!x.size||!y.size)return 0;const n=[...x].filter(w=>y.has(w)).length;return n/new Set([...x,...y]).size;};
 const fmt=m=>m==null?'':m<60?m+'m':Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'');
 const dayName=d=>{const t=today();if(d===t)return 'today';if(d===addDays(t,1))return 'tomorrow';const w=new Date(d+'T12:00:00Z');return w.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});};

 /* ── storage ───────────────────────────────────────────────────────────── */
 const all=()=>Object.values(mem().todos||{}).filter(t=>t&&!t.deleted);
 const get=id=>mem().todos?.[id]&&!mem().todos[id].deleted?mem().todos[id]:null;
 function save(t,what){const m=mem();m.todos??={};t.updatedAt=now();if(what){t.history=[...(t.history||[]),{at:t.updatedAt,what}].slice(-30);}m.todos[t.id]=t;ctx.changed();return t;}
 function learn(title,activityId){const m=mem();m.todoLearn??={};const k=[...words(title)].sort().join(' ');if(k)m.todoLearn[k]={activityId,at:now()};}

 /* ── where the owner writes ─────────────────────────────────────────────── */
 function where(key,path,root){const tax=taxonomy();
  if(key.startsWith('log:')){const id=String(path[0]||'').replace(/^#/,''),e=(root||[]).find(x=>x?.id===id),f=writingField(path);return (e?label(tax,e.activityId):'Entry')+' · '+key.slice(4)+(f==='longNote'?' (long note)':f==='note'?' (note)':'');}
  if(key==='goals-v1')return path[0]==='reflections'?'Reflection':path[0]==='compass'?'Compass':'Goal writing';
  return {taxonomy:'Activity writing','node-notes':'Goal note',review:'Review',reflections:'Reflection',compass:'Compass'}[key]||key;}
 /* Every piece of writing with a checkbox line. Walked per collection and kept until that collection's
    stored value changes (an opaque store token says so), so a scan after one edit walks one collection,
    not the whole workspace (the Anki collection included). Anki records never hold to-do lines. */
 const writingMemo=new Map();
 function writings(){const out=[],seen=new Set();
  for(const key of Object.keys(repo().active?.data||{})){if(SKIP.test(key)||key==='anki-v1')continue;seen.add(key);const ref=repo().ref(key),tax=repo().ref('taxonomy'),m=writingMemo.get(key);
   if(m&&m.ref===ref&&m.tax===tax){out.push(...m.items);continue;}
   const items=[],value=repo().read(key);
   (function walk(v,path){if(typeof v==='string'){if(ANY.test(v))items.push({key,path,text:v,label:where(key,path,value)});return;}
    if(Array.isArray(v)){v.forEach((x,i)=>walk(x,[...path,x&&typeof x==='object'&&x.id?'#'+x.id:i]));return;}
    if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,[...path,k]);})(value,[]);
   writingMemo.set(key,{ref,tax,items});out.push(...items);}
  for(const key of writingMemo.keys())if(!seen.has(key))writingMemo.delete(key);
  return out;}
 const pathKey=(key,path)=>key+'|'+path.join('/');
 function at(root,path){let v=root;for(const p of path){if(v==null)return undefined;v=typeof p==='string'&&p.startsWith('#')&&Array.isArray(v)?v.find(x=>x?.id===p.slice(1)):v[p];}return v;}
 function put(root,path,value){const copy=structuredClone(root);let v=copy;for(let i=0;i<path.length-1;i++){const p=path[i];v=typeof p==='string'&&p.startsWith('#')&&Array.isArray(v)?v.find(x=>x?.id===p.slice(1)):v[p];if(v==null)return null;}
  const last=path.at(-1);v[last]=value;return copy;}

 /* ── activity, goal, effort ─────────────────────────────────────────────── */
 /* Only activities at the last level: never a bucket or a layer with activities under it (v0.9.81). */
 const usable=id=>{const r=id&&taxonomy().get(id);return !!r&&r.leaf&&!r.gone;};
 function activities(){return [...taxonomy().values()].filter(r=>r.leaf&&!r.gone).map(r=>({id:r.id,label:r.label,path:r.path}));}
 function resolveActivity(title,people){const m=mem(),k=words(title);let best=null,score=0;
  for(const [key,v] of Object.entries(m.todoLearn||{})){const s=similar(key,[...k].join(' '));if(s>score&&s>=0.5&&usable(v.activityId)){best=v.activityId;score=s;}}
  if(best)return {id:best,by:'learned'};
  const named=K.matchActivity(title,activities());if(named)return {id:named,by:'name'};
  if(people?.length){const p=String(people[0]).toLowerCase();for(const [key,v] of Object.entries(m.todoLearn||{}))if(key.split(' ').includes(p)&&usable(v.activityId))return {id:v.activityId,by:'person'};}
  return null;}
 function goals(){const g=repo().read('goals-v1');const out=[];for(const n of g?.nodes||[])if(n&&n.title&&n.status!=='archived'&&n.status!=='dropped')out.push({id:n.id,title:n.title,level:String(n.level||'').toLowerCase(),status:n.status});return out;}
 function resolveGoal(t){const gs=goals();if(t.goalTag){const tag=t.goalTag.toLowerCase();const hit=gs.find(g=>g.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'').includes(tag))||gs.find(g=>words(g.title).has(tag));if(hit)return {id:hit.id,by:'tag'};}
  let best=null,score=0;for(const g of gs){const s=similar(t.title,g.title);if(s>score&&s>=0.4){best=g;score=s;}}return best?{id:best.id,by:'guess'}:null;}
 const importance=t=>{const g=t.goalId&&goals().find(x=>x.id===t.goalId);return g?(LEVEL[g.level]||1)+1:t.hard?1:0;};
 function closed(){const out=[];for(const t of all())if(t.status==='done'&&t.activityId){const p=progress(t);if(p.done>0)out.push({activityId:t.activityId,estimate:t.effort?.given?t.effort.minutes:0,actual:p.done});}return out;}
 function calibration(){return K.todoCalibration(closed());}
 function blockFor(t){const s=settings(),root=t.activityId&&taxonomy().get(t.activityId)?.path?.[0];const rootId=root&&[...taxonomy().values()].find(r=>!r.parentId&&r.label===root)?.id;
  const learned=learnedBlock(t.activityId);return s.rootBlocks?.[rootId]||learned||s.blockMinutes;}
 function learnedBlock(activityId){if(!activityId)return null;const xs=[...(index().adjusted.get(activityId)||[])];
  if(xs.length<3)return null;xs.sort((a,b)=>a-b);return Math.max(25,Math.round(xs[Math.floor(xs.length/2)]/5)*5);}
 /* A to-do on a given day is a block of the length written (no calibration): it is a time on the calendar, not an estimate. */
 const total=t=>t.day?(t.effort?.minutes||DAY_MINUTES)+(t.extra||0):Math.round((t.effort?.minutes||60)*(t.effort?.given?(t.effort.factor||1):1))+(t.extra||0);

 /* ── capture ────────────────────────────────────────────────────────────── */
 function fromLine(L,src,date){const t={id:crypto.randomUUID(),title:L.title||L.text,text:L.text,source:src,kind:null,shape:L.shape,activityId:null,activityBy:null,effort:{minutes:L.effort,given:L.effort!=null},extra:0,
  day:L.day||null,week:!!L.week,deadline:L.deadline,hard:L.hard,notBefore:L.notBefore,window:L.window,at:L.at,people:L.people,goalTag:L.goalTag,goalId:null,goalBy:null,parentId:null,who:'me',status:L.done?'done':'open',...(L.state==='doing'?{doing:true}:{}),createdAt:now(),writtenOn:date,skip:{},notFor:{},checked:{},swapsDeclined:[],notes:L.notes};
  fill(t);return t;}
 /* Activity, goal, effort guess and calibration factor, when not set by the owner. */
 function fill(t){if(!usable(t.activityId)){const a=resolveActivity(t.title,t.people);if(a){t.activityId=a.id;t.activityBy=a.by;}}
  if(!t.goalId||t.goalBy!=='owner'){const g=resolveGoal(t);if(g){t.goalId=g.id;t.goalBy=g.by;}}
  /* A to-do on a given day without a length takes 30 minutes (v0.9.91). */
  if(t.day&&!t.effort.given&&!t.effort.owner)t.effort.minutes=DAY_MINUTES;
  else if(t.activityId){if(!t.effort.given&&!t.effort.owner)t.effort.minutes=K.guessEffort(t.activityId,closed());}
  if(t.activityId){if(t.effort.given&&t.effort.factor==null&&!progress(t).done)t.effort.factor=calibration()[t.activityId]?.factor||1;}
  else if(!t.effort.given&&!t.day)t.effort.minutes??=K.TODO_DEFAULTS.effortMinutes;
  t.kind=K.todoKind({...t,effort:total(t)},blockFor(t));return t;}
 function update(t,L){const before=JSON.stringify([t.title,t.effort?.minutes,t.deadline,t.day,t.hard]);
  /* The line's dates win when it has any; without one, a deadline set by hand stays. */
  const dated=!!(L.day||L.deadline||L.notBefore);if(L.day!==t.day)delete t.placed;
  Object.assign(t,{title:L.title||L.text,text:L.text,shape:L.shape,day:L.day||null,week:!!L.week,deadline:dated?L.deadline:t.day?null:t.deadline,hard:L.hard,notBefore:L.notBefore,window:L.window,at:L.at,people:L.people,goalTag:L.goalTag});
  if(L.effort!=null)t.effort={...t.effort,minutes:L.effort,given:true};fill(t);return before!==JSON.stringify([t.title,t.effort?.minutes,t.deadline,t.day,t.hard]);}
 /* Reads every writing place: new and edited `[]` lines become or change to-dos; a line ticked or
    unticked by hand changes its to-do; lines that existed before to-dos were turned on are ignored. */
 function scan(){const m=mem();if(!m)return 0;m.todoSeen??={};const date=today();let changes=0;
  const places=writings();
  if(!m.todoBaselined){for(const w of places)for(const L of K.readTodoLines(w.text,date))m.todoSeen[L.fingerprint]=1;m.todoBaselined=now();ctx.changed();ctx.journal('action',`To-dos are on: ${Object.keys(m.todoSeen).length} existing [] lines are left as they are; new ones become to-dos`);return 0;}
  const byPlace=new Map();for(const t of all())if(t.source?.key&&t.source.key!=='chat'){const k=pathKey(t.source.key,t.source.path);if(!byPlace.has(k))byPlace.set(k,[]);byPlace.get(k).push(t);}
  const present=new Set();
  for(const w of places){const lines=K.readTodoLines(w.text,date),mine=byPlace.get(pathKey(w.key,w.path))||[],ids=[];
   for(const L of lines){const src={key:w.key,path:w.path,label:w.label,fp:L.fingerprint,line:L.line};
    let t=mine.find(x=>x.source.fp===L.fingerprint);
    if(t){present.add(t.id);if(t.missing){delete t.missing;save(t);}ids[lines.indexOf(L)]=t.id;
     if(L.done&&t.status==='open'){t.status='done';t.doneAt=now();delete t.doing;save(t,'ticked in the note');changes++;}
     else if(!L.done&&t.status==='done'){t.status='open';delete t.doneAt;save(t,'unticked in the note');changes++;}
     /* The half-filled square ([~]) means in progress: shown on the to-do, nothing else changes. */
     if(t.status==='open'&&!!t.doing!==(L.state==='doing')){if(L.state==='doing')t.doing=true;else delete t.doing;save(t,L.state==='doing'?'in progress in the note':'no longer in progress in the note');changes++;}
     if(t.source.line!==L.line){t.source={...t.source,line:L.line,label:w.label};save(t);}continue;}
    if(m.todoSeen[L.fingerprint]&&!mine.some(x=>!present.has(x.id)&&x.source.line===L.line)){ids[lines.indexOf(L)]=null;continue;}
    m.todoSeen[L.fingerprint]=1;
    if(L.repeat){m.todoRepeats??={};m.todoRepeats[L.fingerprint]={text:L.text,label:w.label,at:now()};ctx.changed();continue;}
    /* An edit: the to-do of this place whose line is gone, at the same line or most similar. */
    t=mine.find(x=>!present.has(x.id)&&!lines.some(y=>y.fingerprint===x.source.fp)&&(x.source.line===L.line||similar(x.title,L.title)>=0.5));
    if(t){present.add(t.id);update(t,L);t.source=src;delete t.missing;if(L.state==='doing')t.doing=true;else delete t.doing;save(t,'edited in the note');ids[lines.indexOf(L)]=t.id;changes++;continue;}
    /* The same line already tracked in another place: ask once whether it is one to-do or two. */
    const twin=all().find(x=>x.status==='open'&&x.source?.fp===L.fingerprint);
    if(twin){twin.twins=[...(twin.twins||[]).filter(s=>pathKey(s.key,s.path)!==pathKey(w.key,w.path)),src];save(twin,'found again in '+w.label);present.add(twin.id);ids[lines.indexOf(L)]=twin.id;continue;}
    t=fromLine(L,src,date);if(L.parent!=null&&ids[L.parent])t.parentId=ids[L.parent];save(t,'written in '+w.label);present.add(t.id);ids[lines.indexOf(L)]=t.id;changes++;
    ctx.journal('action',`To-do from ${w.label}: "${t.title}"${t.day?' on '+t.day:''}${t.deadline?' by '+t.deadline+(t.hard?' (hard)':''):''}`);}}
  /* Lines that are gone: the place still exists but the line does not, or the place is gone. */
  for(const t of all())if(t.status==='open'&&t.source?.key&&t.source.key!=='chat'&&!present.has(t.id)&&!(t.twins||[]).length){if(!t.missing){t.missing=at(repo().read(t.source.key),t.source.path)==null?'place':'line';save(t);changes++;}}
  /* A parent is done when all its parts are, unless it has work of its own beyond them (its own effort). */
  for(const t of all())if(t.status==='open'&&!t.effort?.given){const parts=all().filter(x=>x.parentId===t.id);if(parts.length&&parts.every(x=>x.status==='done')){t.status='done';t.doneAt=now();save(t,'all parts done');tick(t,true);changes++;}}
  if(changes)ctx.changed();return changes;}
 /* Chat or a direct call: a to-do with no note behind it. */
 function create(text,{source='chat'}={}){const L={...K.readTodoText(text,today()),text,line:0,fingerprint:K.todoFingerprint(text),done:false,parent:null};
  if(L.repeat)return {repeat:true,text};const t=fromLine(L,{key:source,path:[],label:source==='chat'?'Spirit chat':source,fp:L.fingerprint,line:0},today());save(t,'written in chat');ctx.journal('action',`To-do from chat: "${t.title}"`);return {todo:t};}

 /* ── progress ──────────────────────────────────────────────────────────── */
 /* Entries linked to to-dos, indexed once per data version: by to-do, and adjusted block lengths by activity. */
 let indexMemo=null;
 function index(){const v=ctx.version();if(indexMemo?.v===v)return indexMemo;const byTodo=new Map(),adjusted=new Map(),from=addDays(today(),-120),to=addDays(today(),35);
  for(const k of Object.keys(repo().active?.data||{})){if(!k.startsWith('log:')||k.slice(4)<from||k.slice(4)>to)continue;const rows=repo().read(k);if(!Array.isArray(rows))continue;
   for(const e of rows)if(e?.todoId){if(!byTodo.has(e.todoId))byTodo.set(e.todoId,[]);byTodo.get(e.todoId).push({date:k.slice(4),e});if(e.todoAdjusted){if(!adjusted.has(e.activityId))adjusted.set(e.activityId,[]);adjusted.get(e.activityId).push(e.durationMin);}}}
  indexMemo={v,byTodo,adjusted};return indexMemo;}
 const linked=t=>index().byTodo.get(t.id)||[];
 /* Done: entries that happened (confirmed). Committed: planned ones, past or future, until they are confirmed or removed. */
 function progress(t){let done=0,committed=0,pendingWith=null;
  for(const {date,e} of linked(t)){const m=e.durationMin||0;if(e.pending){committed+=m;if(e.todoWith&&!e.todoConfirmed)pendingWith={date,e};}else done+=m;}
  return {done,committed,left:Math.max(0,total(t)-done),toPlace:Math.max(0,total(t)-done-committed),pendingWith};}

 /* ── the plan ──────────────────────────────────────────────────────────── */
 let planMemo=null;
 function plan(){const key=ctx.version()+'|'+today()+'|'+Math.floor(nowMin()/10)+'|'+JSON.stringify(mem().todoSettings||{});if(planMemo?.key===key)return planMemo.value;
  const s=settings(),t0=today(),ds=dayStartMin(),days={};
  for(let i=0;i<K.TODO_DEFAULTS.horizonDays;i++){const d=addDays(t0,i);days[d]={free:ctx.freeGaps(d),todoMinutes:log(d).filter(e=>e?.todoId).reduce((n,e)=>n+(e.durationMin||0),0)};}
  const pats=ctx.patterns(t0);const open=all().filter(t=>t.status==='open'&&!t.missing),parents=new Set(open.map(t=>t.parentId).filter(Boolean));
  /* A parent with parts: only what its own effort leaves beyond its parts is planned on it (nothing when it has no effort of its own). */
  const partsTotal=id=>all().filter(x=>x.parentId===id&&x.status!=='dropped').reduce((n,x)=>n+total(x),0);
  const input=open.filter(t=>t.activityId&&!t.day).map(t=>{const p=progress(t),own=parents.has(t.id)?(t.effort?.given?Math.max(0,p.toPlace-partsTotal(t.id)):0):null;
   return {id:t.id,title:t.title,kind:own!=null?'effort':t.kind,remaining:own!=null?own:t.kind==='with'?(p.pendingWith||p.done>0?0:total(t)):t.kind==='session'?(p.done+p.committed>0?0:total(t)):p.toPlace,deadline:t.deadline,hard:t.hard,notBefore:t.notBefore,window:t.window,at:t.at,
    blockMinutes:blockFor(t),importance:importance(t),createdAt:t.createdAt,people:t.people,skipDays:Object.keys(t.skip||{}),preferred:t.window||t.at!=null?null:pats.filter(x=>x.activityId===t.activityId).map(x=>[((x.start%1440)+1440)%1440,((x.end%1440)+1440)%1440])};});
  const previous=mem().todoPrev||{};
  const r=K.planTodos({today:t0,nowMin:nowMin(),dayStart:ds,days,todos:input,previous,settings:{dailyMinutes:d=>s.dailyMinutes[new Date(d+'T12:00:00Z').getUTCDay()]??480,blockMinutes:s.blockMinutes,bufferDays:s.bufferDays,spread:s.spread}});
  /* Keep this plan's suggestions as the "previous" ones, so the next plan keeps what is still valid. */
  const prev={};for(const b of r.blocks)(prev[b.todoId]??=[]).push({date:b.date,start:b.start,minutes:b.minutes});mem().todoPrev=prev;
  planMemo={key,value:{...r,input:new Map(input.map(x=>[x.id,x]))}};return planMemo.value;}
 function state(t){if(t.status!=='open')return t.status;if(t.missing)return 'missing';if(!usable(t.activityId))return 'needs-activity';const p=progress(t);if(t.kind==='with'&&p.pendingWith)return 'to-confirm';
  if(t.day){const on=p.done+p.committed>0;if(t.day<today())return on?'check':'overdue';return on?'scheduled':'proposed';}
  const st=plan().status[t.id];if(st)return st.state;if(t.deadline&&t.deadline<today())return 'overdue';return p.left>0||all().some(x=>x.parentId===t.id)?'comfortable':'check';}
 const STATE={scheduled:'on the calendar',proposed:'proposed',comfortable:'comfortable',tight:'tight','needs-swap':'needs a swap','wont-fit':"won't fit",overdue:'overdue','needs-activity':'needs an activity',missing:'line gone','to-confirm':'to confirm',check:'more needed?',done:'done',dropped:'dropped'};

 /* ── to-dos on a given day (v0.9.91) ───────────────────────────────────── */
 /* Where it goes that day: free time, or inside an entry that can give the time; a locked entry, one
    anchored to a calendar or a rule, or another to-do in the way makes it a proposal instead. */
 /* Times claimed but not written yet (a rule's proposal, a calendar event, a keep-in-mind suggestion, a to-do
    at its own time: spirit.js pendingClaims) are fixed rows too, so a to-do does not take them (v0.9.105). */
 const rowsOf=(rows,skip=null)=>planOf(rows).filter(r=>!skip||r.entry.todoId!==skip).map(r=>({id:r.entry.id,start:r.startMin,end:r.endMin,locked:!!r.entry.locked,anchored:!!(r.entry.calendarKey||r.entry.spiritRule),todo:!!r.entry.todoId}));
 const claimRows=claims=>(claims||[]).map(c=>({id:c.id,start:c.start,end:c.end,anchored:true,claim:c}));
 const windowOf=t=>{const ds=dayStartMin(),lm=m=>m<ds?m+1440:m,w=WIN[t.window];return w?[lm(w[0]),Math.max(lm(w[1]),lm(w[0]))]:null;};
 function daySlot(t){const date=t.day,ds=dayStartMin(),lm=m=>m<ds?m+1440:m,rows=[...rowsOf(log(date),t.id),...claimRows(ctx.claims?.(date,{except:'todo:'+t.id}))];
  return {rows,...K.todoDaySlot({rows,minutes:total(t),at:t.at!=null?lm(t.at):null,win:windowOf(t),after:date===today()?nowMin()+5:-Infinity,dayStart:ds,dayEnd:ds+1440})};}
 /* To-dos written with their own time, on a day, not on the calendar yet: claimed times for the others. */
 function fixedClaims(date){const ds=dayStartMin(),lm=m=>m<ds?m+1440:m;return all().filter(t=>t.status==='open'&&!t.missing&&t.day===date&&t.at!=null&&usable(t.activityId)&&!t.skip?.[date]&&!onCalendar(t)).map(t=>({todoId:t.id,title:t.title,start:lm(t.at),minutes:total(t)}));}
 /* Only a to-do without a time of its own can be moved aside for a fixed time. */
 const flexible=todoId=>{const t=get(todoId);return !!t&&t.status==='open'&&t.at==null;};
 /* What Spirit wrote, so it can tell later whether you changed the block. */
 const madeOf=e=>({startTime:e.startTime??null,durationMin:e.durationMin??null,activityId:e.activityId??null,locked:!!e.locked,note:e.note??null});
 /* A block Spirit added without asking, moved aside for a fixed time (spirit.js withRoom): to where it would
    have put it in the first place that day, in the day as it will be, claimed times kept clear. */
 function moveBlock(date,e,rows,claims){const t=get(e.todoId);if(!t)return null;const ds=dayStartMin(),m=e.durationMin;
  const x=K.todoDaySlot({rows:[...rowsOf(rows),...claimRows(claims)],minutes:m,win:windowOf(t),after:date===today()?nowMin()+5:-Infinity,dayStart:ds,dayEnd:ds+1440});
  if(x.blocked||x.start==null||!['add','inside'].includes(x.mode))return null;
  const moved={...e,startTime:toTime(x.start)};moved.spiritMade=madeOf(moved);
  if(x.mode==='inside'){const r=K.splitInsert(rows,toTime(ds),x.hostId,x.offset,moved,()=>crypto.randomUUID());return r.error?null:{entries:r.entries,start:x.start};}
  const f=K.fitEntry(rows,toTime(ds),moved,x.start);return f.ok?{entries:f.entries,start:x.start}:null;}
 /* After a move: its history; taken off, the day is free again for placeDays, which proposes it when there is no room. */
 function afterMove(todoId,date,to){const t=get(todoId);if(!t)return;if(to==null&&t.placed?.day===date)delete t.placed;save(t,to==null?'taken off '+date+' for a fixed time':'moved on '+date+' for a fixed time');}
 const onCalendar=t=>{const p=progress(t);return p.done+p.committed>0;};
 /* Every open to-do with its day, today to six months ahead, that is not on the calendar yet and was not
    taken off it by the owner: added directly when nothing fixed is in the way. */
 /* When several want the same day, a to-do in progress ([~]) goes first, then a hard deadline, the nearest deadline, the oldest. */
 const firstOrder=(a,b)=>(b.doing?1:0)-(a.doing?1:0)||(b.hard?1:0)-(a.hard?1:0)||(a.deadline||'9999').localeCompare(b.deadline||'9999')||(a.createdAt||'').localeCompare(b.createdAt||'');
 function placeDays(){if(!mem()?.todoBaselined)return 0;const t0=today(),last=addDays(t0,AHEAD);let n=0;
  for(const t of all().slice().sort(firstOrder)){if(t.status!=='open'||t.missing||!t.day||t.day<t0||t.day>last||!usable(t.activityId))continue;
   if(onCalendar(t)||t.placed?.day===t.day||t.skip?.[t.day])continue;
   const x=daySlot(t);if(x.blocked)continue;const r=putOnDay(t,x);
   if(r.ok){t.placed={day:t.day,at:now()};save(t,'added on '+t.day+' without asking');ctx.journal('action',`Added without asking: "${t.title}" ${dayName(t.day)} at ${toTime(x.start)}`);n++;}}
  return n;}
 function putOnDay(t,x){const date=t.day,m=total(t);
  if(x.mode==='inside'){const id=ctx.uuidFrom('todo|'+t.id+'|'+date+'|'+x.start),with_=t.kind==='with';
   const entry={id,activityId:t.activityId,durationMin:m,requestedDurationMin:m,startTime:toTime(x.start),locked:false,pending:true,note:with_?`[to confirm with ${(t.people||[]).join(', ')}] ${t.title}`:t.title,cost:null,loggedAt:now(),todoId:t.id,spiritAdded:true,todoAuto:true,...(with_?{todoWith:true}:{})};entry.spiritMade=madeOf(entry);
   const before=log(date),r=K.splitInsert(before,toTime(dayStartMin()),x.hostId,x.offset,entry,()=>crypto.randomUUID());if(r.error)return {ok:false,reason:r.error};
   if(K.lockedChanges(before,r.entries,toTime(dayStartMin())).length)return {ok:false,reason:'locked'};repo().commit({['log:'+date]:r.entries});return {ok:true,id,date,start:x.start};}
  return accept(date,t.id,x.start,m,{mode:x.mode==='split'?'split':'add',quiet:true,auto:true});}
 function blockedWhy(t,x){const tax=taxonomy(),names=(x.blocked||[]).map(id=>x.rows.find(r=>r.id===id)).filter(Boolean).map(r=>{if(r.claim)return r.claim.what+' '+toTime(r.start)+'–'+toTime(r.end)+' ('+r.claim.why+')';const e=log(t.day).find(y=>y.id===r.id);return (e?label(tax,e.activityId):'An entry')+' '+toTime(r.start)+'–'+toTime(r.end)+(r.locked?' (locked)':r.anchored?' (anchored)':r.todo?' (another to-do)':'');});
  return x.past?'its time has passed':names.length?'in the way: '+names.join(', '):'no room that day';}

 /* ── suggestions and notices for a day ─────────────────────────────────── */
 function day(date){const out={suggestions:[],notices:[]};if(!mem()?.todoBaselined)return out;const t0=today(),s=settings(),tax=taxonomy();
  const within=date>=t0&&date<=addDays(t0,K.TODO_DEFAULTS.suggestDays-1),p=plan();
  if(within)for(const b of p.blocks){if(b.candidate>1)continue;if(b.date!==date)continue;const t=get(b.todoId);if(!t)continue;const pr=progress(t),st=p.status[t.id];
   /* With someone: both candidate times show together, on the first one's day. */
   const candidates=b.candidate?p.blocks.filter(x=>x.todoId===t.id&&x.candidate).map(x=>({date:x.date,start:x.start,minutes:x.minutes,when:dayName(x.date)})):null;
   out.suggestions.push({key:'todo:'+t.id+':'+b.start,todoId:t.id,title:t.title,label:label(tax,t.activityId),start:b.start,minutes:b.minutes,index:b.index,of:b.of,candidate:b.candidate||null,candidates,people:t.people||[],
    deadline:t.deadline,hard:t.hard,left:pr.left,state:STATE[st?.state]||'',rough:!t.effort?.given,effort:total(t),why:[t.deadline?'due '+dayName(t.deadline)+(t.hard?', hard':''):'no deadline',fmt(pr.left)+' left'+(t.effort?.given?'':' (rough guess)'),STATE[st?.state]].filter(Boolean).join(' · ')});}
  /* A to-do with its day that could not go on the calendar by itself: proposed on that day. */
  if(date>=t0)for(const t of all()){if(t.status!=='open'||t.missing||t.day!==date||!usable(t.activityId)||onCalendar(t)||t.skip?.[date])continue;
   const x=daySlot(t),m=total(t),ds=dayStartMin(),nine=9*60<ds?9*60+1440:9*60,start=x.start!=null?x.start:Math.max(ds,Math.min(ds+1440-m,date===t0?Math.max(nine,Math.ceil((nowMin()+5)/5)*5):nine));
   out.suggestions.push({key:'todo:'+t.id+':'+start,todoId:t.id,title:t.title,label:label(tax,t.activityId),start,minutes:m,index:1,of:1,candidate:null,candidates:null,people:t.people||[],deadline:t.deadline,hard:t.hard,left:m,state:STATE.proposed,rough:false,effort:m,
    why:[x.blocked?blockedWhy(t,x):t.placed?.day===date?'you took it off the calendar':'for '+dayName(date),fmt(m)+(t.effort?.given?'':' (30m when no length is given)')].join(' · ')});}
  if(date!==t0)return out;
  for(const t of all()){if(t.status!=='open')continue;const st=state(t),pr=progress(t);
   if(st==='needs-activity')out.notices.push({kind:'todo-activity',todoId:t.id,text:`"${t.title}": which activity is this? It is not planned until it has one.`,title:t.title,hint:t.activityId&&taxonomy().get(t.activityId)&&!taxonomy().get(t.activityId).gone?taxonomy().get(t.activityId).label:''});
   else if(st==='missing')out.notices.push({kind:'todo-missing',todoId:t.id,text:t.missing==='place'?`The note with "${t.title}" (${t.source.label}) is gone. Keep the to-do?`:`The line "${t.title}" is no longer in ${t.source.label}. Dropped or done?`});
   else if(st==='overdue')out.notices.push({kind:'todo-overdue',todoId:t.id,text:t.day?`"${t.title}" was for ${dayName(t.day)}. New day, done or drop?`:`"${t.title}" was due ${dayName(t.deadline)}${t.hard?' (hard)':''}. New date, done or drop?`});
   else if(st==='needs-swap'){const sh=p.status[t.id];out.notices.push({kind:'todo-short',todoId:t.id,text:`"${t.title}" won't fit by ${dayName(t.deadline)} (hard): ${fmt(sh.shortBy)} short. Swaps are suggested on the days below, or move the deadline, cut scope, or accept a long day.`,shortBy:sh.shortBy});}
   else if(st==='wont-fit'){const sh=p.status[t.id];out.notices.push({kind:'todo-slip',todoId:t.id,text:`"${t.title}" will slip past ${dayName(t.deadline)}: ${fmt(sh.shortBy)} does not fit. Make the deadline hard, or a new date?`});}
   else if(st==='check')out.notices.push({kind:'todo-check',todoId:t.id,text:`"${t.title}": the planned ${fmt(total(t))} is done. Finished, or more needed?`});
   if(t.twins?.length&&!t.twinsAnswered)out.notices.push({kind:'todo-twins',todoId:t.id,text:`"${t.title}" is written in ${[t.source.label,...t.twins.map(x=>x.label)].join(' and ')}. One to-do or two?`});
   if(pr.pendingWith){const {date:d,e}=pr.pendingWith;out.notices.push({kind:'todo-confirm',todoId:t.id,entryId:e.id,date:d,text:`${t.title} with ${(t.people||[]).map(x=>'@'+x).join(', ')} ${dayName(d)} at ${toTime(K.minuteOfLogicalDay(e.startTime,dayStartMin()))}: confirmed?`});}}
  /* Blocks that have ended today: how is it going? And time logged on a to-do's activity: was it for it? */
  const n=nowMin(),rows=log(date),open=all().filter(t=>t.status==='open'&&t.activityId).sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'));
  for(const e of rows){if(!e?.startTime)continue;const s0=K.minuteOfLogicalDay(e.startTime,dayStartMin()),end=s0+(e.durationMin||0);if(end>n)continue;
   if(e.todoId){const t=get(e.todoId);if(t&&t.status==='open'&&!t.checked?.[e.id]&&t.kind==='effort')out.notices.push({kind:'todo-end',todoId:t.id,entryId:e.id,text:`${t.title}: the ${toTime(s0)} block is over. How is it going?`});continue;}
   if(e.pending||e.spiritKey||e.calendarKey)continue;
   /* Only time logged after the to-do was written can be for it; the one due soonest is asked about. */
   const t=open.find(x=>x.activityId===e.activityId&&!x.notFor?.[e.id]&&x.kind!=='with'&&(e.loggedAt||'')>=(x.createdAt||''));
   if(t)out.notices.push({kind:'todo-for',todoId:t.id,entryId:e.id,date,text:`${label(tax,e.activityId)} ${toTime(s0)}–${toTime(end)}: was it for "${t.title}"?`});}
  for(const [fp,r] of Object.entries(mem().todoRepeats||{}))if(!r.answered)out.notices.push({kind:'todo-repeat',fp,text:`"${r.text}" (${r.label}) repeats: make it a rule?`,ruleText:r.text});
  for(const sw of swaps())out.notices.push(sw);
  for(const x of protectSuggestions())out.notices.push(x);
  return out;}

 /* ── acting on suggestions ─────────────────────────────────────────────── */
 function accept(date,todoId,start,minutes,{note=null,adjusted=false,mode=null,quiet=false,auto=false,drop=null}={}){const t=get(todoId);if(!t)return {ok:false,reason:'That to-do is gone.'};if(!usable(t.activityId))return {ok:false,reason:'Choose its activity first (one at the last level).'};
  const id=ctx.uuidFrom('todo|'+todoId+'|'+date+'|'+start),with_=t.kind==='with';
  const entry={id,activityId:t.activityId,durationMin:minutes,requestedDurationMin:minutes,startTime:toTime(start),locked:false,pending:true,note:note??(with_?`[to confirm with ${(t.people||[]).join(', ')}] ${t.title}`:t.title),cost:null,loggedAt:now(),todoId,spiritAdded:true,...(with_?{todoWith:true}:{}),...(adjusted?{todoAdjusted:true}:{})};
  if(auto){entry.todoAuto=true;entry.spiritMade=madeOf(entry);}
  /* Dragged into the day (v0.9.110): where it was dropped (r.start), not at the suggested time. */
  const r=ctx.placeEntry(date,entry,start,[],{mode:mode||'add',drop});if(!r.ok)return r;const at=drop?r.start:start;delete t.skip?.[date];if(!quiet){save(t,'block added '+date+' '+toTime(at));ctx.journal('action',`Added ${fmt(minutes)} for "${t.title}" ${dayName(date)} at ${toTime(at)}${drop?r.how:''}`);}return {ok:true,id,date,start:at,...(drop?{end:r.end,where:r.where}:{})};}
 function notNow(date,todoId){const t=get(todoId);if(!t)return;t.skip={...(t.skip||{}),[date]:true};save(t,'not now on '+date);}
 function adjust(date,todoId,a){const t=get(todoId);if(!t)return {ok:false,reason:'That to-do is gone.'};
  if(a.effort!=null&&a.effort!==''){const m=K.readTodoText('x '+a.effort,today()).effort;if(!m)return {ok:false,reason:'Effort: write it like 2h or 45m.'};t.effort={...t.effort,minutes:m,given:true,owner:true};t.extra=0;}
  if(a.deadline!==undefined){t.deadline=a.deadline||null;if(a.hard!==undefined)t.hard=!!a.hard;}
  if(a.activityId&&!usable(a.activityId))return {ok:false,reason:'Choose an activity at the last level.'};
  if(a.activityId&&a.activityId!==t.activityId){t.activityId=a.activityId;t.activityBy='owner';learn(t.title,a.activityId);}
  fill(t);save(t,'adjusted in a suggestion');if(!a.start)return {ok:true};
  /* An end at or before the start is the next morning; past the end of the logical day is refused. */
  const ds=dayStartMin(),s0=K.minuteOfLogicalDay(a.start,ds);let e0=a.end?K.minuteOfLogicalDay(a.end,ds):s0+60;if(a.end&&e0<=s0)e0+=1440;
  if(!(e0>s0))return {ok:false,reason:'The end must come after the start.'};if(e0>ds+1440)return {ok:false,reason:`It would run past the end of this day (${toTime(ds)}).`};
  return accept(date,todoId,s0,e0-s0,{note:a.note||null,adjusted:true,mode:a.mode||null});}
 function confirmWith(date,entryId){const rows=log(date),e=rows.find(x=>x.id===entryId);if(!e)return {ok:false};const t=get(e.todoId);
  repo().commit({['log:'+date]:rows.map(x=>x.id===entryId?{...x,todoConfirmed:true,note:String(x.note||'').replace(/^\[to confirm with [^\]]*\]\s*/,'')}:x)});if(t)save(t,'confirmed with '+(t.people||[]).join(', '));return {ok:true};}
 function didntWork(date,entryId){const rows=log(date),e=rows.find(x=>x.id===entryId);if(!e)return {ok:false};repo().commit({['log:'+date]:rows.filter(x=>x.id!==entryId)});const t=get(e.todoId);if(t){t.skip={...(t.skip||{}),[date]:true};save(t,'did not work out on '+date);}return {ok:true};}
 function setActivity(todoId,activityId){const t=get(todoId);if(!t||!usable(activityId))return {ok:false,reason:'Choose an activity at the last level.'};t.activityId=activityId;t.activityBy='owner';learn(t.title,activityId);for(const p of t.people||[])learn(p,activityId);fill(t);save(t,'activity chosen');return {ok:true};}
 /* A new activity under a parent (or at the top), with the to-do's name prefilled by the caller. */
 function createActivity(name,parentId=null){name=String(name||'').trim();if(!name)return {ok:false,reason:'Give it a name.'};if(!parentId)return {ok:false,reason:'Choose what it goes under: a new activity cannot be a bucket.'};const tree=structuredClone(repo().read('taxonomy')||[]),id=crypto.randomUUID(),row=parentId&&taxonomy().get(parentId),par=parentId&&(function find(ns){for(const n of ns||[]){if(n.id===parentId)return n;const f=find(n.children);if(f)return f;}return null;})(tree);
  /* The day view colours entries by their activity's own bucket, so a new activity carries its parent's bucket and colour. */
  const node={id,label:name,bucket:row?.bucket||'overhead',color:par?.color||'#888888',archived:false,children:[]};
  if(parentId){let placed=false;(function walk(nodes){for(const n of nodes||[]){if(placed)return;if(n.id===parentId){(n.children??=[]).push(node);placed=true;return;}walk(n.children);}})(tree);if(!placed)return {ok:false,reason:'That parent is gone.'};}else tree.push(node);
  repo().commit({taxonomy:tree});ctx.journal('action',`Activity created for a to-do: ${name}`);return {ok:true,id};}
 function guessParent(t){const tax=taxonomy(),roots=[...tax.values()].filter(r=>!r.parentId&&!r.archived);const rel=roots.find(r=>/relation|other|people/i.test(r.label)),work=roots.find(r=>/^work/i.test(r.label));return t.people?.length?rel?.id||null:work?.id||roots[0]?.id||null;}

 /* ── done, dropped, write-back ─────────────────────────────────────────── */
 /* Ticks (or unticks) the to-do's line where it was written: in an open editor first, so its next save keeps it, then in the stored note.
    Rich writing keeps html next to its text: the square in the html is set too (todo-boxes.js), else the editor's next save would undo the tick. */
 function tick(t,done){let ok=true;const state=done?'done':'open';for(const src of [t.source,...(t.twins||[])]){if(!src?.key||src.key==='chat')continue;
   /* This writing open in a rich editor: the square is set there and the editor's own save (2 s later) writes it; writing the store too would make the editor refuse to save. */
   let open=false;for(const el of document.querySelectorAll('.pr-editor[data-todo-place]'))if(pathKey(src.key,src.path).startsWith(el.dataset.todoPlace+'/')&&PersonalOSTodoBoxes.setState(el,src.fp,state)){el.dispatchEvent(new Event('input',{bubbles:true}));open=true;}
   if(open)continue;
   for(const el of document.querySelectorAll('textarea')){const lines=el.value.split('\n'),i=lines.findIndex(l=>{const x=K.todoLine(l);return x&&K.todoFingerprint(x.text)===src.fp;});if(i<0)continue;const next=K.setTodoDone(el.value,i,done);if(next&&next!==el.value){const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;set.call(el,next);el.dispatchEvent(new Event('input',{bubbles:true}));}}
   const root=repo().read(src.key),text=at(root,src.path);if(typeof text!=='string'){ok=false;continue;}const i=K.findTodoLine(text,src.fp,t.title);if(i==null){ok=false;continue;}
   const next=K.setTodoDone(text,i,done);if(next&&next!==text){let r=put(root,src.path,next);
    const holder=src.path.at(-1)==='text'?at(root,src.path.slice(0,-1)):null,html=typeof holder?.html==='string'?PersonalOSTodoBoxes.setStateInHTML(holder.html,src.fp,state):null;
    if(r&&html!=null)r=put(r,[...src.path.slice(0,-1),'html'],reviewSafeHTML(html))||r;
    if(r){mem().todoSeen[K.todoFingerprint(K.todoLine(next.split('\n')[i]).text)]=1;repo().commit({[src.key]:r});}}}
  return ok;}
 function done(todoId,{tickLine=true}={}){const t=get(todoId);if(!t)return {ok:false};t.status='done';t.doneAt=now();delete t.missing;delete t.doing;const ok=tickLine?tick(t,true):true;
  for(const p of all().filter(x=>x.parentId===t.id&&x.status==='open')){p.status='done';p.doneAt=t.doneAt;tick(p,true);save(p,'done with its parent');}
  save(t,'done');ctx.journal('action',`To-do done: "${t.title}"`);return {ok:true,ticked:ok,place:t.source?.label};}
 function reopen(todoId){const t=get(todoId);if(!t)return {ok:false};t.status='open';delete t.doneAt;delete t.doing;tick(t,false);save(t,'reopened');return {ok:true};}
 function drop(todoId){const t=get(todoId);if(!t)return {ok:false};t.status='dropped';t.doneAt=now();save(t,'dropped');ctx.journal('action',`To-do dropped: "${t.title}"`);return {ok:true};}
 function keep(todoId){const t=get(todoId);if(!t)return;delete t.missing;t.source={key:'chat',path:[],label:'kept after its note was removed',fp:t.source?.fp};save(t,'kept without its note');}
 function more(todoId,minutes){const t=get(todoId);if(!t)return;t.extra=(t.extra||0)+minutes;save(t,'needs '+fmt(minutes)+' more');}
 function onTrack(todoId,entryId){const t=get(todoId);if(!t)return;t.checked={...(t.checked||{}),[entryId]:true};save(t);}
 function answerFor(date,entryId,todoId,yes){const t=get(todoId);if(!t)return;if(yes){const rows=log(date);repo().commit({['log:'+date]:rows.map(x=>x.id===entryId?{...x,todoId}:x)});t.checked={...(t.checked||{}),[entryId]:true};save(t,'logged time counted');}else{t.notFor={...(t.notFor||{}),[entryId]:true};save(t);}}
 function twins(todoId,one){const t=get(todoId);if(!t)return;if(!one){for(const src of t.twins||[]){const c={...structuredClone(t),id:crypto.randomUUID(),source:src,twins:[],createdAt:now(),history:[]};save(c,'split from a twin');}t.twins=[];}t.twinsAnswered=true;save(t);}
 function setDeadline(todoId,deadline,hard){const t=get(todoId);if(!t)return;
  /* A to-do with its day moves to the new day (and goes on the calendar there by itself). */
  if(t.day&&deadline&&!t.deadline){t.day=deadline;delete t.placed;save(t,'moved to '+deadline);placeDays();return;}
  t.deadline=deadline||null;if(hard!=null)t.hard=!!hard;save(t,'deadline '+(deadline||'none')+(t.hard?' (hard)':''));}
 function answerRepeat(fp,makeRule){const r=mem().todoRepeats?.[fp];if(!r)return null;r.answered=true;ctx.changed();return makeRule?r.text:null;}

 /* ── swaps (phase 2) and protection ─────────────────────────────────────── */
 function protection(e){const s=settings();if(e.locked||e.calendarKey)return 'fixed';if(s.protected.includes(e.activityId)||ancestorIn(e.activityId,s.protected))return 'protected';
  if(e.todoId)return 'protected';if(s.flexible.includes(e.activityId)||ancestorIn(e.activityId,s.flexible)||e.spiritKey)return 'flexible';return 'normal';}
 function ancestorIn(id,list){if(!list?.length)return false;const tax=taxonomy();let r=tax.get(id);while(r?.parentId){if(list.includes(r.parentId))return true;r=tax.get(r.parentId);}return false;}
 function swaps(onDate=null){const p=plan(),out=[],t0=today(),tax=taxonomy(),n=nowMin();
  for(const t of all()){if(t.status!=='open'||!t.hard)continue;const st=p.status[t.id];if(!(st?.shortBy>0))continue;
   const entries=[];for(let i=0;i<K.TODO_DEFAULTS.horizonDays;i++){const d=addDays(t0,i);if(d>(t.deadline||st.due))break;for(const r of planOf(log(d))){const e=r.entry;if(!e.pending||d===t0&&r.startMin<n+5)continue;if(e.activityId===t.activityId)continue;
     entries.push({id:e.id,date:d,start:r.startMin,minutes:r.endMin-r.startMin,activityId:e.activityId,protection:protection(e),importance:0,label:label(tax,e.activityId)});}}
   for(const c of K.swapCandidates({todo:t,status:st,entries,today:t0,declined:t.swapsDeclined||[],blockMinutes:blockFor(t)})){if(onDate&&c.date!==onDate)continue;const e=entries.find(x=>x.id===c.entryId);
    out.push({kind:'todo-swap',todoId:t.id,entryId:c.entryId,activityId:e.activityId,date:c.date,start:c.start,minutes:c.minutes,replaces:e.label,text:`Swap ${e.label} ${dayName(c.date)} ${toTime(c.start)} for "${t.title}"? (hard, due ${dayName(t.deadline)}, ${fmt(st.shortBy)} short)`});}}
  return out;}
 function acceptSwap(todoId,date,entryId,start,minutes){const t=get(todoId),rows=log(date),e=rows.find(x=>x.id===entryId);if(!t||!e)return {ok:false,reason:'That swap is no longer open.'};
  const id=ctx.uuidFrom('todo|'+todoId+'|'+date+'|'+start);const entry={id,activityId:t.activityId,durationMin:minutes,requestedDurationMin:minutes,startTime:toTime(start),locked:false,pending:true,note:t.title,cost:null,loggedAt:now(),todoId,spiritAdded:true,todoSwapped:e.activityId};
  const r=ctx.placeEntry(date,entry,start,[entryId],{mode:'replace'});if(!r.ok)return r;save(t,'swapped in for '+label(taxonomy(),e.activityId));ctx.journal('action',`Swapped ${label(taxonomy(),e.activityId)} ${date} ${toTime(start)} for "${t.title}"`);return {ok:true};}
 function declineSwap(todoId,entryId,activityId){const t=get(todoId);if(!t)return;t.swapsDeclined=[...(t.swapsDeclined||[]),entryId];save(t,'swap declined');const m=mem();m.todoDeclines??={};(m.todoDeclines[activityId]??=[]).push(today());ctx.changed();}
 /* Declined three times in four weeks: offer to protect that activity (the owner decides). */
 function protectSuggestions(){const m=mem(),s=settings(),out=[],cut=addDays(today(),-28),tax=taxonomy();
  for(const [id,dates] of Object.entries(m.todoDeclines||{})){const n=dates.filter(d=>d>=cut).length;if(n>=3&&!s.protected.includes(id)&&!(m.todoProtectAsked||{})[id]&&tax.has(id))out.push({kind:'todo-protect',activityId:id,text:`You kept ${label(tax,id)} ${n} times when a deadline asked for its time. Protect it from swaps?`});}return out;}
 function answerProtect(activityId,yes){const m=mem();m.todoProtectAsked={...(m.todoProtectAsked||{}),[activityId]:true};if(yes)setSettings({protected:[...new Set([...settings().protected,activityId])]});ctx.changed();}
 function setSettings(patch){const m=mem();m.todoSettings={...(m.todoSettings||{}),...patch,updatedAt:now()};planMemo=null;ctx.changed();}

 /* ── chat ──────────────────────────────────────────────────────────────── */
 function find(q){const scored=all().filter(t=>t.status==='open').map(t=>({t,s:Math.max(similar(q,t.title),t.title.toLowerCase().includes(q.toLowerCase().trim())&&q.trim().length>3?0.9:0)})).filter(x=>x.s>=0.34).sort((a,b)=>b.s-a.s);
  if(!scored.length)return {none:true};if(scored.length>1&&scored[0].s-scored[1].s<0.1)return {ambiguous:scored.slice(0,4).map(x=>x.t)};return {todo:scored[0].t};}
 const which=r=>r.none?'I could not find that to-do among your open ones.':`Which one: ${r.ambiguous.map(t=>'"'+t.title+'"').join(', ')}?`;
 function command(text){const q=String(text||'').trim();let m;
  if((m=q.match(/^(?:todo|to-do|to do|\[\s?\])\s*:?\s+(.+)$/i))){const r=create(m[1]);if(r.repeat)return {text:`"${m[1]}" repeats, so it is a rule rather than a to-do. Add it under Spirit › Rules.`};const t=r.todo;
   return {text:`To-do: ${describe(t)}.${t.activityId?'':' Which activity is it? Choose it on today\'s Spirit strip or in To-dos.'}`};}
  if((m=q.match(/^(?:i'?m |i am )?(?:done|finished|completed?)\s+(?:with\s+)?(.+?)\.?$/i))||(m=q.match(/^(.+?)\s+is\s+done\.?$/i))){const r=find(m[1]);if(!r.todo)return {text:which(r)};const d=done(r.todo.id);return {text:`Done: "${r.todo.title}".`+(r.todo.source?.key==='chat'?'':d.ticked?` Ticked in ${d.place}.`:` I could not find its line in ${d.place} to tick it.`)};}
  if((m=q.match(/^(?:push|move|postpone|delay|reschedule)\s+(.+?)\s+(?:to|until|till)\s+(.+?)\.?$/i))){const r=find(m[1]);if(!r.todo)return {text:which(r)};const d=K.readTodoText('x '+m[2],today()),when=d.day||d.deadline;if(!when)return {text:`I could not read "${m[2]}" as a date.`};
   if(r.todo.day&&!r.todo.deadline){setDeadline(r.todo.id,when,null);return {text:`"${r.todo.title}" is now on ${dayName(when)}.`};}
   setDeadline(r.todo.id,when,d.hard||r.todo.hard);return {text:`"${r.todo.title}" is now due ${dayName(when)}${d.hard||r.todo.hard?' (hard)':''}.`};}
  if((m=q.match(/^(.+?)\s+needs\s+(.+?)\s+more\.?$/i))){const r=find(m[1]);if(!r.todo)return {text:which(r)};const e=K.readTodoText('x '+m[2],today()).effort;if(!e)return {text:`I could not read "${m[2]}" as time, like 2h or 45m.`};more(r.todo.id,e);return {text:`"${r.todo.title}": ${fmt(e)} more, ${fmt(progress(get(r.todo.id)).left)} left in all.`};}
  if(/^(what'?s|what is|what do i have)\s+(due|on my plate|to do)|^(my |show (me )?(my )?)?to-?dos\??$|^what'?s due/i.test(q)){const open=all().filter(t=>t.status==='open').sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'));
   const week=addDays(today(),7),list=/week/i.test(q)?open.filter(t=>t.deadline&&t.deadline<=week):open;if(!list.length)return {text:/week/i.test(q)?'Nothing is due this week.':'You have no open to-dos.'};
   return {text:list.slice(0,15).map(t=>`• ${describe(t)} — ${STATE[state(t)]}`).join('\n')};}
  return null;}
 function describe(t){const pr=progress(t);return [t.title,t.doing?'in progress':null,t.day?'on '+dayName(t.day)+(t.at!=null?' at '+toTime(t.at):''):null,t.notBefore&&!t.day?'from '+dayName(t.notBefore):null,t.deadline?'due '+dayName(t.deadline)+(t.hard?' (hard)':''):null,t.activityId?label(taxonomy(),t.activityId):'no activity yet',t.day?fmt(total(t))+(t.effort?.given?'':' (no length given)'):fmt(pr.left)+' left'+(t.effort?.given?'':' (rough)'),t.people?.length?'with '+t.people.map(p=>'@'+p).join(', '):null].filter(Boolean).join(' · ');}

 /* ── the read-back chip under what is being written ─────────────────────── */
 let chip=null,chipFor=null,chipTimer=null;
 function readBack(text){const lines=K.readTodoLines(text,today()),tax=taxonomy(),cal=calibration();
  return lines.map(L=>{const t=all().find(x=>x.source?.fp===L.fingerprint);const a=t?.activityId?{id:t.activityId}:resolveActivity(L.title,L.people);
   const g=resolveGoal(L),f=a&&L.effort?cal[a.id]?.factor:null;
   return {fp:L.fingerprint,title:L.title,repeat:L.repeat,done:L.done,tracked:!!t,todoId:t?.id,parts:[L.effort?fmt(L.effort)+(f&&f!==1&&!L.day?` (×${f} → ${fmt(Math.round(L.effort*f))})`:''):L.day?'30m':'effort: a guess',L.day?'on '+dayName(L.day)+(L.at!=null?'':', goes on the calendar'):null,L.week?'next week: Spirit proposes times':L.notBefore?'from '+dayName(L.notBefore):null,L.deadline&&!L.week?'by '+dayName(L.deadline)+(L.hard?', hard':''):null,L.window||null,L.at!=null?'at '+toTime(L.at):null,L.people.length?'with '+L.people.map(p=>'@'+p).join(', '):null,g?'goal: '+(goals().find(x=>x.id===g.id)?.title||''):null].filter(Boolean),activity:a?label(tax,a.id):null};});}
 function installChip(){if(installChip.done)return;installChip.done=true;
  const show=el=>{const items=ANY.test(el.value)?readBack(el.value):[];if(!items.length){hide();return;}
   chip??=Object.assign(document.createElement('div'),{className:'sp-todo-chip',role:'status'});chip.setAttribute('aria-live','polite');if(!chip.isConnected)document.body.append(chip);chipFor=el;
   chip.replaceChildren(...items.map(x=>{const row=document.createElement('div');row.className='sp-todo-chip-row';const b=document.createElement('b');b.textContent=(x.done?'✓ ':'')+x.title;row.append(b);
    const s=document.createElement('span');s.textContent=x.repeat?' · repeats: Spirit will offer to make it a rule':' · '+[...x.parts,x.activity||'activity?'].join(' · ');row.append(s);
    if(!x.activity&&!x.repeat){const sel=document.createElement('select');sel.setAttribute('aria-label','Activity for '+x.title);sel.append(new Option('Choose the activity…',''),...activities().map(a=>new Option(a.path.join(' › '),a.id)));
     sel.onchange=()=>{if(!sel.value)return;learn(x.title,sel.value);if(x.todoId)setActivity(x.todoId,sel.value);ctx.changed();show(el);};row.append(sel);}
    return row;}),Object.assign(document.createElement('small'),{textContent:'Spirit reads these as to-dos when the note is saved.'}));
   const r=el.getBoundingClientRect();Object.assign(chip.style,{left:Math.max(8,r.left)+'px',top:Math.min(window.innerHeight-60,r.bottom+6)+'px',maxWidth:Math.max(260,r.width)+'px'});chip.hidden=false;};
  const hide=()=>{if(chip)chip.hidden=true;chipFor=null;};
  document.addEventListener('input',ev=>{const el=ev.target;if(!(el instanceof HTMLTextAreaElement))return;clearTimeout(chipTimer);chipTimer=setTimeout(()=>show(el),600);},true);
  document.addEventListener('focusin',ev=>{const el=ev.target;if(el instanceof HTMLTextAreaElement&&ANY.test(el.value))show(el);},true);
  document.addEventListener('focusout',ev=>{if(ev.target!==chipFor)return;setTimeout(()=>{if(!chip?.contains(document.activeElement)&&document.activeElement!==chipFor)hide();},300);},true);
  window.addEventListener('scroll',()=>{if(chipFor&&!chip.hidden)show(chipFor);},true);}

 /* ── the To-dos view ───────────────────────────────────────────────────── */
 function view(h,{rerender,toast,openRule}){const wrap=h('div',{class:'sp-todos'}),tax=taxonomy(),s=settings(),p=plan(),filter=view.filter||'';
  if(!mem().todoBaselined){wrap.append(h('p',{class:'sp-muted',text:'To-dos start shortly: Spirit is noting the [] lines you already have, which it leaves alone.'}));return wrap;}
  if(view.flash&&view.flash.until>Date.now())wrap.append(h('p',{class:'sp-todo-flash',role:'status',text:view.flash.text}));
  wrap.append(h('p',{class:'sp-muted',text:'Write [] at the start of a line anywhere you write (notes, reflections, goals) or "todo: …" in chat. A date on its own is the day it happens (tomorrow, fri, next week thu, nov30): it goes straight on the calendar that day, 30 minutes unless you give a length (2h), and is only proposed when something locked or anchored is in the way. A deadline needs a word: by fri, due nov30, within 2 days (! makes it hard). Both: thu by fri, or thu–fri. "next week" alone is proposed. Also @someone, #goal, at 3pm.'}));
  /* Load, next 14 days. */
  const max=Math.max(...Object.values(p.load),60),bars=h('div',{class:'sp-todo-load','aria-label':'To-do time per day, next 14 days'});
  for(const [d,m] of Object.entries(p.load)){const cap=s.dailyMinutes[new Date(d+'T12:00:00Z').getUTCDay()]??480;bars.append(h('div',{class:'sp-todo-bar',title:dayName(d)+': '+fmt(m)+' of to-dos (limit '+fmt(cap)+')'},h('span',{style:`height:${Math.round(m/max*100)}%`,'data-full':String(m>=cap)}),h('small',{text:new Date(d+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',timeZone:'UTC'}).slice(0,3)+(d===today()?'•':'')})));}
  wrap.append(h('h4',{text:'Next 14 days'}),bars);
  if(p.short.length)wrap.append(h('p',{class:'sp-todo-short',text:p.short.map(x=>`${dayName(x.deadline)} is ${fmt(x.minutes)} short`).join(' · ')}));
  const sel=h('select',{'aria-label':'Show',onchange:ev=>{view.filter=ev.target.value;rerender();}},h('option',{value:''},'All open'),h('option',{value:'goal'},'By goal'),h('option',{value:'people'},'With someone'),h('option',{value:'closed'},'Done and dropped'));sel.value=filter;wrap.append(h('div',{class:'sp-row'},sel));
  const list=all().filter(t=>filter==='closed'?t.status!=='open':t.status==='open').filter(t=>filter!=='people'||t.people?.length).sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')||(b.hard?1:0)-(a.hard?1:0));
  const groups=filter==='goal'?Object.entries(list.reduce((o,t)=>{const g=goals().find(x=>x.id===t.goalId)?.title||'No goal';(o[g]??=[]).push(t);return o;},{})):[['',list]];
  if(!list.length)wrap.append(h('p',{class:'sp-muted',text:filter==='closed'?'Nothing closed yet.':'No open to-dos.'}));
  for(const [g,ts] of groups){if(g)wrap.append(h('h4',{text:g}));for(const t of ts){const st=state(t),pr=progress(t),parts=all().filter(x=>x.parentId===t.id);
   const row=h('div',{class:'sp-todo','data-state':st},
    h('div',null,h('b',{text:(t.parentId?'↳ ':'')+t.title}),h('small',{text:[t.day?'on '+dayName(t.day):t.deadline?'due '+dayName(t.deadline)+(t.hard?' (hard)':''):'no deadline',t.activityId?label(tax,t.activityId):'no activity',fmt(pr.left)+' left'+(t.effort?.given?'':' (rough)'),t.doing?'in progress':null,parts.length?parts.filter(x=>x.status==='done').length+' of '+parts.length+' parts done':null,STATE[st],'from '+(t.source?.label||'chat')].filter(Boolean).join(' · ')})),
    h('div',{class:'sp-actions'},
     t.status==='open'?h('button',{type:'button',class:'sp-mini',onclick:()=>{const r=done(t.id);toast(r.ticked===false?'Done. Its line was not found to tick.':'Done.');rerender();}},'Done'):h('button',{type:'button',class:'sp-mini',onclick:()=>{reopen(t.id);rerender();}},'Reopen'),
     t.status==='open'?h('button',{type:'button',class:'sp-mini',onclick:()=>{view.editing=view.editing===t.id?null:t.id;rerender();}},'Edit'):null,
     t.source?.key&&t.source.key!=='chat'?h('button',{type:'button',class:'sp-mini',onclick:()=>openNote(t)},'Open note'):null,
     t.status==='open'?h('button',{type:'button',class:'sp-mini',onclick:()=>{drop(t.id);rerender();}},'Drop'):null));
   wrap.append(row);if(view.editing===t.id)wrap.append(editor(h,t,rerender));}}
  wrap.append(settingsForm(h,rerender));return wrap;}
 function editor(h,t,rerender){const f={day:h('input',{type:'date',value:t.day||'','aria-label':'Day it happens'}),effort:h('input',{value:t.effort?.given?fmt(t.effort.minutes):'','aria-label':'Effort',placeholder:'e.g. 2h'}),deadline:h('input',{type:'date',value:t.deadline||'','aria-label':'Deadline'}),hard:h('input',{type:'checkbox','aria-label':'Hard deadline'}),
   activity:h('select',{'aria-label':'Activity'},h('option',{value:''},'Choose the activity…'),...activities().map(a=>h('option',{value:a.id},a.path.join(' › ')))),newName:h('input',{'aria-label':'New activity name',value:t.title}),parent:h('select',{'aria-label':'Under'},h('option',{value:''},'At the top'),...activities().map(a=>h('option',{value:a.id},a.path.join(' › '))))};
  f.hard.checked=!!t.hard;f.activity.value=t.activityId||'';f.parent.value=guessParent(t)||'';
  /* Plan a block now: a day in the next two weeks, a start and an end. */
  const b={day:h('select',{'aria-label':'Day of the block'},...Array.from({length:14},(_,i)=>{const d=addDays(today(),i);return h('option',{value:d},d===today()?'Today':dayName(d).replace(/^./,c=>c.toUpperCase()));})),start:h('input',{type:'time','aria-label':'Block start'}),end:h('input',{type:'time','aria-label':'Block end'}),msg:h('small',{class:'sp-muted',role:'status'})};
  const plan=h('div',{class:'sp-field'},h('span',{text:'Plan a block'}),h('div',{class:'sp-row'},b.day,b.start,b.end,h('button',{type:'button',onclick:()=>{if(!b.start.value||!b.end.value){b.msg.textContent='Give a start and an end.';return;}
   const r=adjust(b.day.value,t.id,{start:b.start.value,end:b.end.value});if(!r.ok){b.msg.textContent=r.reason;return;}
   /* The view redraws on every change, so the confirmation is kept in its state and shown above the list. */
   view.flash={text:`"${t.title}": added on ${dayName(b.day.value)} at ${b.start.value}.`,until:Date.now()+8000};view.editing=null;rerender();}},'Add the block')),b.msg);
  return h('div',{class:'sp-todo-edit'},h('label',{class:'sp-field'},h('span',{text:'Day (on the calendar)'}),f.day),h('label',{class:'sp-field'},h('span',{text:'Effort'}),f.effort),h('label',{class:'sp-field'},h('span',{text:'Deadline'}),f.deadline),h('label',null,f.hard,' Hard deadline'),h('label',{class:'sp-field'},h('span',{text:'Activity'}),f.activity),
   h('details',null,h('summary',null,'Or create a new activity'),h('label',{class:'sp-field'},h('span',{text:'Name'}),f.newName),h('label',{class:'sp-field'},h('span',{text:'Under'}),f.parent),
    h('button',{type:'button',onclick:()=>{const r=createActivity(f.newName.value,f.parent.value||null);if(r.ok){setActivity(t.id,r.id);view.editing=null;rerender();}}},'Create and use it')),
   plan,
   h('div',{class:'sp-actions'},h('button',{type:'button',class:'sp-primary',onclick:()=>{const day=f.day.value||null;if(day!==(t.day||null)){t.day=day;delete t.placed;save(t,day?'day set to '+day:'day removed');}adjust(today(),t.id,{effort:f.effort.value.trim()||null,deadline:f.deadline.value||null,hard:f.hard.checked,activityId:f.activity.value||null});placeDays();view.editing=null;rerender();}},'Save'),h('button',{type:'button',onclick:()=>{view.editing=null;rerender();}},'Cancel')));}
 function settingsForm(h,rerender){const s=settings(),WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],d=h('details',{class:'sp-todo-settings'},h('summary',null,'To-do settings'));
  const hours=WD.map((n,i)=>{const x=h('input',{type:'number',min:'0',max:'16',step:'0.5',value:String((s.dailyMinutes[i]??480)/60),'aria-label':'To-do hours on '+n});x.onchange=()=>{const v=[...s.dailyMinutes];v[i]=Math.round(+x.value*60);setSettings({dailyMinutes:v});};return h('label',null,n+' ',x);});
  const num=(title,key,min,max,unit)=>{const x=h('input',{type:'number',min:String(min),max:String(max),value:String(s[key]),'aria-label':title});x.onchange=()=>setSettings({[key]:+x.value});return h('label',{class:'sp-field'},h('span',{text:title+(unit?' ('+unit+')':'')}),x);};
  const spread=h('select',{'aria-label':'Spreading'},h('option',{value:'steady'},'Steady: even across the days'),h('option',{value:'early'},'Early: as soon as possible'),h('option',{value:'late'},'Late: close to the deadline'));spread.value=s.spread;spread.onchange=()=>setSettings({spread:spread.value});
  const acts=activities(),pick=(title,key)=>{const sel=h('select',{'aria-label':'Add to '+title},h('option',{value:''},'Add an activity…'),...acts.map(a=>h('option',{value:a.id},a.path.join(' › '))));sel.onchange=()=>{if(sel.value)setSettings({[key]:[...new Set([...s[key],sel.value])]});rerender();};
   return h('div',{class:'sp-field'},h('span',{text:title}),h('div',{class:'sp-chips'},...s[key].map(id=>h('button',{type:'button',class:'sp-mini',title:'Remove',onclick:()=>{setSettings({[key]:s[key].filter(x=>x!==id)});rerender();}},label(taxonomy(),id)+' ✕'))),sel);};
  d.append(h('p',{class:'sp-muted',text:'What you type in a line, or change in a suggestion, always wins over these.'}),h('div',{class:'sp-field'},h('span',{text:'To-do time per day (hours)'}),h('div',{class:'sp-row'},...hours)),
   num('Longest block','blockMinutes',25,480,'minutes'),num('Finish hard deadlines early by','bufferDays',0,7,'days'),h('label',{class:'sp-field'},h('span',{text:'Spreading'}),spread),
   pick('Protected (never swapped)','protected'),pick('Flexible (swapped first)','flexible'),h('p',{class:'sp-muted',text:'Locked entries and calendar events are never swapped. A deadline at risk only ever suggests a swap; you decide.'}));
  const cal=calibration();if(Object.keys(cal).length)d.append(h('p',{class:'sp-muted',text:'Your estimates, from finished to-dos: '+Object.entries(cal).map(([id,c])=>`${label(taxonomy(),id)} ×${c.factor} (${c.n})`).join(', ')+'. New estimates are multiplied by these.'}));
  return d;}
 /* Which writing of an entry a path is in: its long notes (also a person's relationship note and its copy,
    one writing since v0.9.130: path ['#id','longNote','html'], ['#id','relationshipNote'], ['#id','relationshipLogRef','block']), else the last key. */
 function writingField(path){return path.some(p=>p==='longNote'||p==='relationshipNote'||p==='relationshipLogRef')?'longNote':path.at(-1);}
 function openNote(t){const src=t.source;if(!src?.key)return;if(src.key.startsWith('log:')){const id=String(src.path[0]||'').replace(/^#/,'');ctx.openEntry(src.key.slice(4),id,writingField(src.path));return;}
  if(/^goals|^node-notes|^compass|^reflections/.test(src.key)&&typeof stage2OpenGoals==='function'){stage2OpenGoals();return;}
  if(src.key==='review'&&window.PersonalOSReview?.open)window.PersonalOSReview.open();}

 return {today,scan,create,plan,state,day,placeDays,daySlot,fixedClaims,flexible,moveBlock,afterMove,accept,notNow,adjust,confirmWith,didntWork,setActivity,createActivity,guessParent,done,reopen,drop,keep,more,onTrack,answerFor,twins,setDeadline,answerRepeat,acceptSwap,declineSwap,answerProtect,setSettings,settings,command,installChip,view,list:all,get,progress,describe,openNote,readBack,calibration,STATE};
}
