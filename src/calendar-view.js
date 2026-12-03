/* The Daily schedule's Calendar tab, Events and Week (v0.9.107). The legacy month grid colours each day by
   how full it is (Fullness, Buckets); these two show what is in the days, like a desk calendar:
   - Events: a month, Monday first. Each day lists its entries in time order, as many as the cell holds;
     the rest are behind "+N", which unfolds the day over the cells below it.
   - Week: seven columns on a time axis from the day start, with a line at the current time.
   Every entry is shown at its effective time (the kernel's plan, the same one every screen uses): solid
   once it happened, light while planned. What Spirit would add but has not (a rule's proposal, a calendar
   event not added yet, a keep-in-mind suggestion, a to-do at its own time) is hatched, like a tentative
   event. A click on a day's number opens that day in Today; a click on an entry lands on that entry in its
   day (v0.9.109: scrolled to the middle, highlighted, focused); on a proposal, the day opens with Spirit's
   strip, where proposals are.
   Adding (v0.9.108): + on a day of the month (or a double click on it, or Add in an unfolded day), a click
   or a drag on the week opens a small form (activity, start, end, note), written as your own entry through
   PersonalOSSpirit.addEntry; a time that is taken offers Replace it, Move it after or Add then. */
function Stage2Calendar({span,setSpan,allEntries,taxonomy,selectedDate,openDay}){
 const el=g.createElement,K=PersonalOSKernel;
 const ds=(()=>{try{return stage2Repository?.read?.('settings')?.dayStart||'06:30';}catch{return '06:30';}})(),dsMin=K.parseTime(ds);
 const today=K.deviceLogicalToday(ds);
 const [anchor,setAnchor]=g.useState(selectedDate||today),[unfolded,setUnfolded]=g.useState(null),[,bump]=g.useState(0),[fit,setFit]=g.useState(3),[narrow,setNarrow]=g.useState(false),[adding,setAdding]=g.useState(null);
 const gridRef=g.useRef(null),weekRef=g.useRef(null);
 /* Spirit's proposals change without the entries changing; the current-time line moves every minute. */
 g.useEffect(()=>{const b=()=>bump(v=>v+1),t=setInterval(b,60000);addEventListener('pos-spirit-change',b);return ()=>{clearInterval(t);removeEventListener('pos-spirit-change',b);};},[]);
 /* How many entries a month cell holds: measured, so it follows the screen. */
 g.useLayoutEffect(()=>{const grid=gridRef.current;if(!grid)return;const measure=()=>{const body=grid.querySelector('.pc-cell-body'),w=grid.clientWidth;setNarrow(w<560);if(!body)return;const h=body.clientHeight,row=w<560?9:23;setFit(Math.max(1,Math.floor((h+3)/row)));};
  measure();const ro=new ResizeObserver(measure);ro.observe(grid);return ()=>ro.disconnect();},[span]);
 /* An unfolded day folds back on Escape or a click elsewhere. */
 g.useEffect(()=>{if(!unfolded)return;const away=e=>{if(!e.target.closest?.('.pc-unfold,.pc-more')&&!(narrow&&e.target.closest?.('.pc-cell-body')))setUnfolded(null);},esc=e=>{if(e.key==='Escape')setUnfolded(null);};
  document.addEventListener('mousedown',away);document.addEventListener('keydown',esc);return ()=>{document.removeEventListener('mousedown',away);document.removeEventListener('keydown',esc);};},[unfolded,narrow]);
 /* Activities by id: label, path and colour (a child without its own colour takes its parent's). */
 const nodes=g.useMemo(()=>{const map=new Map();(function walk(list,parent){for(const n of list||[]){const color=n.color||parent?.color||'#378add',path=[...(parent?.path||[]),n.label];map.set(n.id,{label:n.label,color,path});walk(n.children,{color,path});}})(taxonomy,null);return map;},[taxonomy]);
 const dayOf=date=>{let rows=[];try{rows=K.plan(allEntries?.[date]||[],ds);}catch{}
  const items=rows.filter(r=>r.endMin>r.startMin||r.entry.durationMin>0||r.requestedDurationMin>0).map(r=>{const e=r.entry,n=nodes.get(e.activityId),note=String(e.note||'').split('\n')[0].trim();
   /* A calendar event or a to-do is known by its own title (its note, less a leading tag such as [Calendar · Work]); anything else by its activity. */
   const title=(e.calendarKey||e.todoId)&&note?note.replace(/^\[[^\]]*\]\s*/,'')||note:(n?.label||'Entry');
   return {key:e.id,date,start:r.startMin,end:Math.max(r.endMin,r.startMin+5),title,color:n?.color||'var(--blue)',kind:e.pending===false?'done':'planned',locked:!!e.locked,
    tip:`${clock(r.startMin)}–${clock(r.endMin)} · ${n?n.path.join(' › '):'No activity'}${note&&note!==title?' · '+note:''}${e.pending===false?'':' · planned'}${e.locked?' · locked':''}`};});
  let claims=[];if(date>=today)try{claims=(window.PersonalOSSpirit?.pendingClaims?.(date)||[]);}catch{}
  for(const c of claims)items.push({key:c.id,date,start:c.start,end:c.end,title:c.what.replace(/^"|"$/g,''),color:'var(--text2)',kind:'proposed',tip:`${clock(c.start)}–${clock(c.end)} · ${c.what} · ${c.why}`});
  return items.sort((a,b)=>a.start-b.start||(a.kind==='proposed')-(b.kind==='proposed'));};
 const clock=m=>{const v=((m%1440)+1440)%1440;return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
 const parts=d=>{const [y,m,x]=d.split('-').map(Number);return new Date(y,m-1,x,12);};
 const monday=d=>{const w=(parts(d).getDay()+6)%7;return K.addDays(d,-w);};
 const fmt=(d,o)=>parts(d).toLocaleDateString('en-US',o);
 const isMonth=span!=='week';
 /* Adding: a day's default time is the next quarter hour today, 9:00 on other days; an hour long. */
 const nowLogical=(()=>{const n=new Date();let m=n.getHours()*60+n.getMinutes();if(m<dsMin)m+=1440;return m;})();
 const defaultStart=date=>{if(date===today)return Math.min(dsMin+1440-60,Math.ceil((nowLogical+5)/15)*15);const v=540;return v<dsMin?v+1440:v;};
 const openAdd=(date,start,end,col)=>{setUnfolded(null);setAdding({date,start,end,col,key:date+'|'+start+'|'+Date.now()});};
 const addForm=(extra={})=>adding?el(Stage2CalendarAdd,{key:adding.key,date:adding.date,start:adding.start,end:adding.end,taxonomy,dsMin,dateLabel:fmt(adding.date,{weekday:'short',month:'short',day:'numeric'}),onClose:()=>setAdding(null),...extra}):null;
 const shift=n=>{setUnfolded(null);setAdding(null);if(!isMonth)return setAnchor(a=>K.addDays(a,7*n));const p=parts(anchor),x=new Date(p.getFullYear(),p.getMonth()+n,1,12);setAnchor(x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-01');};
 const first=isMonth?monday(anchor.slice(0,8)+'01'):monday(anchor);
 /* "Dec 7 – 13, 2026", "Nov 30 – Dec 6, 2026", "Dec 28, 2026 – Jan 3, 2027". */
 const title=isMonth?fmt(anchor,{month:'long',year:'numeric'}):(()=>{const last=K.addDays(first,6),md=d=>fmt(d,{month:'short',day:'numeric'}),y=d=>d.slice(0,4);
  return first.slice(0,4)!==last.slice(0,4)?md(first)+', '+y(first)+' – '+md(last)+', '+y(last):first.slice(0,7)===last.slice(0,7)?md(first)+' – '+(+last.slice(8))+', '+y(last):md(first)+' – '+md(last)+', '+y(last);})();
 const go=it=>{if(it.kind==='proposed'){try{window.PersonalOSSpirit?.openStrip?.(it.date);}catch{}openDay(it.date);return;}openDay(it.date);stage2LandOnEntry(it.key);};
 const chip=(it,{full=false}={})=>el('button',{key:it.key,type:'button',className:'pc-chip pc-'+it.kind+(full?' pc-chip-full':''),style:{'--c':it.color},title:it.tip,'aria-label':`${it.title}, ${it.tip}`,
   onClick:e=>{e.stopPropagation();go(it);}},el('span',{className:'pc-time'},clock(it.start)),el('span',{className:'pc-title'},it.title));
 const segment=(id,label)=>el('button',{type:'button',className:'pc-seg'+(span===id?' pc-on':''),'aria-pressed':span===id,onClick:()=>setSpan(id)},label);
 const header=el('div',{className:'pc-head'},
  el('div',{className:'pc-nav'},el('button',{type:'button',className:'pc-arrow','aria-label':isMonth?'Previous month':'Previous week',onClick:()=>shift(-1)},'‹'),el('button',{type:'button',className:'pc-arrow','aria-label':isMonth?'Next month':'Next week',onClick:()=>shift(1)},'›'),
   el('h3',{className:'pc-title-main'},title),el('button',{type:'button',className:'pc-today',onClick:()=>{setUnfolded(null);setAdding(null);setAnchor(today);}},'Today')),
  el('div',{className:'pc-segs',role:'group','aria-label':'Calendar view'},segment('events','Month'),segment('week','Week'),el('span',{className:'pc-seg-gap'}),segment('fullness','Fullness'),segment('buckets','Buckets')));
 const weekdays=Array.from({length:7},(_,i)=>K.addDays(first,i));
 if(isMonth){
  const month=anchor.slice(0,7),weeks=[];let d=first;do{weeks.push(Array.from({length:7},(_,i)=>K.addDays(d,i)));d=K.addDays(d,7);}while(d.slice(0,7)===month);
  return el('div',{className:'pc-cal pc-month'+(narrow?' pc-narrow':'')},header,
   el('div',{className:'pc-dow'},weekdays.map(w=>el('div',{key:w},fmt(w,{weekday:narrow?'narrow':'short'})))),
   el('div',{className:'pc-grid',ref:gridRef},weeks.flat().map((date,i)=>{const items=dayOf(date),out=date.slice(0,7)!==month,col=i%7,open=unfolded===date;
    const room=items.length>fit?Math.max(0,fit-1):items.length,hidden=items.length-room;
    const add=()=>openAdd(date,defaultStart(date),defaultStart(date)+60,col),addingHere=adding?.date===date;
    return el('div',{key:date,style:{'--col':col},className:'pc-cell'+(out?' pc-out':'')+(date<today?' pc-past':'')+(date===today?' pc-is-today':'')+(col>4?' pc-weekend':'')+(date===selectedDate?' pc-selected':'')+(open||addingHere?' pc-open':''),
      onDoubleClick:narrow?undefined:e=>{if(!e.target.closest('button,.pc-unfold,.pc-add-pop'))add();}},
     el('button',{type:'button',className:'pc-daynum','aria-label':'Open '+fmt(date,{weekday:'long',month:'long',day:'numeric'}),onClick:()=>openDay(date)},date.slice(8)==='01'&&!narrow?fmt(date,{month:'short',day:'numeric'}):String(+date.slice(8))),
     /* Spirit's mark: the day has something to see; it opens the day with Spirit's strip open. */
     el(Stage2SpiritMark,{dateKey:date,corner:true,onOpen:()=>openDay(date)}),
     narrow?null:el('button',{type:'button',className:'pc-add-btn','aria-label':'Add an entry on '+fmt(date,{weekday:'long',month:'long',day:'numeric'}),title:'Add an entry',onClick:add},'+'),
     el('div',{className:'pc-cell-body',onClick:narrow?()=>{setAdding(null);setUnfolded(open?null:date);}:undefined},items.slice(0,room).map(it=>chip(it)),
      hidden>0?el('button',{type:'button',className:'pc-more','aria-expanded':open,'aria-label':`Show all ${items.length} entries of ${fmt(date,{month:'long',day:'numeric'})}`,onClick:e=>{e.stopPropagation();setUnfolded(open?null:date);}},'+'+hidden):null),
     open?el('div',{className:'pc-unfold'+(col>3?' pc-unfold-left':''),role:'dialog','aria-label':'Entries of '+fmt(date,{weekday:'long',month:'long',day:'numeric'})},
      el('div',{className:'pc-unfold-head'},el('button',{type:'button',className:'pc-unfold-day',onClick:()=>openDay(date)},fmt(date,{weekday:'short',month:'short',day:'numeric'})),
       el('span',{className:'pc-unfold-tools'},el('button',{type:'button',className:'pc-add-inline',onClick:add},'+ Add'),el('button',{type:'button',className:'pc-fold','aria-label':'Fold',onClick:()=>setUnfolded(null)},'⌃'))),
      items.length?items.map(it=>chip(it,{full:true})):el('p',{className:'pc-empty'},'Nothing on this day yet.')):null,
     addingHere?addForm({className:'pc-pop-month'+(col>3?' pc-pop-left':'')}):null);})));
 }
 /* Week: a time axis from the day start, 24 hours. */
 const PX=44/60,days=weekdays.map(date=>({date,items:dayOf(date)})),nowMin=(()=>{const n=new Date();let m=n.getHours()*60+n.getMinutes();if(m<dsMin)m+=1440;return m;})();
 return el('div',{className:'pc-cal pc-week'},header,
  el('div',{className:'pc-week-head'},el('div',{className:'pc-gutter'}),days.map(({date})=>el('button',{key:date,type:'button',className:'pc-week-day'+(date===today?' pc-is-today':''),onClick:()=>openDay(date),'aria-label':'Open '+fmt(date,{weekday:'long',month:'long',day:'numeric'})},
   el('span',{className:'pc-wd'},fmt(date,{weekday:'short'})),el('span',{className:'pc-wn'},String(+date.slice(8)))))),
  el(Stage2CalendarWeekBody,{days,dsMin,PX,clock,today,nowMin,openDay,go,weekKey:first,adding,onAdd:(date,start,end,col)=>openAdd(date,start,end,col),form:addForm}));
}
/* The scrolling part of the week, apart so it can scroll to the morning when the week changes. */
function Stage2CalendarWeekBody({days,dsMin,PX,clock,today,nowMin,openDay,go,weekKey,adding,onAdd,form}){
 const el=g.createElement,ref=g.useRef(null),[drag,setDrag]=g.useState(null);
 /* A click on empty time adds an hour from that quarter hour; a drag chooses the length. */
 const minuteAt=(col,y)=>{const r=col.getBoundingClientRect();return dsMin+Math.max(0,Math.min(1440-15,Math.floor((y-r.top)/PX/15)*15));};
 const down=(date,i)=>e=>{if(e.button!==0||e.target.closest('.pc-block'))return;const m=minuteAt(e.currentTarget,e.clientY);if(e.pointerType==='mouse')e.currentTarget.setPointerCapture?.(e.pointerId);setDrag({date,i,a:m,b:m,moved:false});};
 const move=date=>e=>{if(drag?.date!==date)return;const m=minuteAt(e.currentTarget,e.clientY);if(m!==drag.b)setDrag({...drag,b:m,moved:true});};
 const up=date=>e=>{if(drag?.date!==date)return;const lo=Math.min(drag.a,drag.b),hi=Math.max(drag.a,drag.b)+15;setDrag(null);onAdd(date,lo,drag.moved?hi:Math.min(lo+60,dsMin+1440),drag.i);};
 const ghost=(a,b)=>el('i',{className:'pc-ghost',style:{top:(a-dsMin)*PX+'px',height:Math.max(12,(b-a)*PX-2)+'px'}});
 g.useLayoutEffect(()=>{const box=ref.current;if(!box)return;const earliest=Math.min(...days.flatMap(d=>d.items.map(i=>i.start)),dsMin+120);box.scrollTop=Math.max(0,(Math.min(earliest,dsMin+180)-dsMin-30)*PX);},[weekKey]);
 const hours=Array.from({length:24},(_,i)=>dsMin-dsMin%60+60*(i+(dsMin%60?1:0)));
 return el('div',{className:'pc-week-scroll',ref},el('div',{className:'pc-week-body',style:{height:1440*PX+'px'}},
  el('div',{className:'pc-gutter'},hours.map(h=>el('span',{key:h,className:'pc-hour',style:{top:(h-dsMin)*PX+'px'}},clock(h)))),
  days.map(({date,items})=>{const entries=items.filter(i=>i.kind!=='proposed');
   const col=days.findIndex(d=>d.date===date);
   return el('div',{key:date,className:'pc-col'+(date<today?' pc-past':'')+(date===today?' pc-is-today':''),onPointerDown:down(date,col),onPointerMove:move(date),onPointerUp:up(date),onPointerCancel:()=>setDrag(null)},
    hours.map(h=>el('i',{key:h,className:'pc-line',style:{top:(h-dsMin)*PX+'px'}})),
    items.map(it=>{const top=(it.start-dsMin)*PX,height=Math.max(16,(it.end-it.start)*PX-2),over=it.kind==='proposed'&&entries.some(e=>e.start<it.end&&e.end>it.start);
     return el('button',{key:it.key,type:'button',className:'pc-block pc-'+it.kind+(height<34?' pc-short':height<50?' pc-mid':'')+(over?' pc-aside':'')+(date===today&&it.end<=nowMin?' pc-past':''),style:{'--c':it.color,top:top+'px',height:height+'px'},title:it.tip,'aria-label':`${it.title}, ${it.tip}`,onClick:()=>go(it)},
      el('span',{className:'pc-title'},it.title),el('span',{className:'pc-time'},clock(it.start)+'–'+clock(it.end)));}),
    drag?.date===date&&drag.moved?ghost(Math.min(drag.a,drag.b),Math.max(drag.a,drag.b)+15):adding?.date===date?ghost(adding.start,adding.end):null,
    date===today&&nowMin>=dsMin&&nowMin<dsMin+1440?el('i',{className:'pc-now',style:{top:(nowMin-dsMin)*PX+'px'}}):null);}),
  adding&&days.some(d=>d.date===adding.date)?form({className:'pc-pop-week'+(adding.col>3?' pc-pop-left':''),style:{top:Math.max(0,Math.min((adding.start-dsMin)*PX,1440*PX-340))+'px','--col':adding.col}}):null));
}
/* The quick add (v0.9.108): activity, start, end, an optional note. Written as your own entry by
   PersonalOSSpirit.addEntry; a time that is taken offers Replace it, Move it after or Add then (Spirit's pill
   does the same). Escape, Cancel or a click elsewhere closes it. */
function Stage2CalendarAdd({date,start,end,taxonomy,dsMin,dateLabel,className,style,onClose}){
 const el=g.createElement,K=PersonalOSKernel,ref=g.useRef(null);
 const hhmm=m=>{const v=((m%1440)+1440)%1440;return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');};
 const logical=t=>{const v=K.parseTime(t);return v<dsMin?v+1440:v;};
 const [activity,setActivity]=g.useState(null),[from,setFrom]=g.useState(hhmm(start)),[to,setTo]=g.useState(hhmm(end)),[note,setNote]=g.useState(''),[problem,setProblem]=g.useState(null);
 g.useEffect(()=>{const box=ref.current;if(!box)return;box.querySelector('input[data-pos-activity-search]')?.focus({preventScroll:true});box.scrollIntoView?.({block:'nearest'});
  const away=e=>{if(!box.contains(e.target))onClose();},esc=e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};
  document.addEventListener('mousedown',away);document.addEventListener('keydown',esc,true);return ()=>{document.removeEventListener('mousedown',away);document.removeEventListener('keydown',esc,true);};},[]);
 const span=(()=>{if(!from||!to)return null;const m=logical(to)-logical(from);return m>0?m:null;})();
 const dur=m=>m==null?'':m<60?m+'m':Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'');
 /* Moving the start keeps the length. */
 const setStart=v=>{const keep=span;setFrom(v);setProblem(null);if(v&&keep)setTo(hhmm(Math.min(logical(v)+keep,dsMin+1440)));};
 const submit=mode=>{if(!activity){setProblem({reason:'Choose an activity.'});ref.current?.querySelector('input[data-pos-activity-search]')?.focus();return;}
  if(!span){setProblem({reason:'The end must be after the start.'});return;}
  let r;try{r=window.PersonalOSSpirit?.addEntry?.(date,{activityId:activity.id,start:logical(from),minutes:span,note},{mode});}catch(err){r={ok:false,reason:String(err?.message||err)};}
  if(!r)r={ok:false,reason:'Spirit is not ready yet: try again in a moment.'};
  if(r.ok)onClose();else setProblem(r);};
 const choice=(label,mode,title)=>el('button',{type:'button',className:'pc-add-choice',title,onClick:()=>submit(mode)},label);
 return el('form',{ref,className:'pc-add-pop '+(className||''),style,role:'dialog','aria-label':'New entry on '+dateLabel,onSubmit:e=>{e.preventDefault();submit('add');}},
  el('div',{className:'pc-add-head'},el('strong',null,'New entry'),el('span',{className:'pc-add-date'},dateLabel),el('button',{type:'button',className:'pc-fold','aria-label':'Cancel',onClick:onClose},'×')),
  el(Stage2ActivityPicker,{taxonomy,value:activity?.id||null,label:'Activity',placeholder:'Which activity? Search…',onPick:o=>{setActivity(o);setProblem(null);}}),
  el('div',{className:'pc-add-times'},
   el('label',null,el('span',null,'Start'),el('input',{type:'time',value:from,step:300,required:true,onChange:e=>setStart(e.target.value)})),
   el('span',{className:'pc-add-dash'},'–'),
   el('label',null,el('span',null,'End'),el('input',{type:'time',value:to,step:300,required:true,onChange:e=>{setTo(e.target.value);setProblem(null);}})),
   el('span',{className:'pc-add-dur','aria-live':'polite'},dur(span))),
  el('input',{type:'text',className:'pc-add-note',placeholder:'Note (optional)','aria-label':'Note',value:note,onChange:e=>setNote(e.target.value)}),
  problem?el('p',{className:'pc-add-problem',role:'alert'},problem.reason):null,
  problem?.overlapping?el('div',{className:'pc-add-choices'},
    choice('Replace it','replace','Remove what is there and put this in its place'),choice('Move it after','move','Push what is there to after this'),choice('Add then','split','Cut what is there around this')):
   el('div',{className:'pc-add-actions'},el('button',{type:'button',className:'pc-add-cancel',onClick:onClose},'Cancel'),el('button',{type:'submit',className:'pc-add-go'},'Add')));
}
/* Lands on an entry once its day shows in Today (v0.9.109): its row is scrolled to the middle of the screen,
   highlighted for a moment and focused, so the keyboard starts there too. The row appears a frame or two
   after the day is chosen; past two seconds (the entry was removed meanwhile) it gives up quietly. */
function stage2LandOnEntry(id){const t0=performance.now(),calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const look=()=>{const row=document.getElementById('entryrow-'+id);
  if(!row||!row.offsetParent){if(performance.now()-t0<2000)requestAnimationFrame(look);return;}
  row.scrollIntoView({block:'center',behavior:calm?'auto':'smooth'});
  row.classList.remove('pc-landed');void row.offsetWidth;row.classList.add('pc-landed');setTimeout(()=>row.classList.remove('pc-landed'),2600);
  if(!row.matches('button,a,input,textarea,select,[tabindex]'))row.setAttribute('tabindex','-1');row.focus({preventScroll:true});
  /* What renders after it (Spirit's strip above the list) can push it; once settled, it is put back in view. */
  setTimeout(()=>{const r=row.getBoundingClientRect();if(row.isConnected&&(r.bottom<0||r.top>innerHeight))row.scrollIntoView({block:'center'});},450);};
 requestAnimationFrame(look);}
