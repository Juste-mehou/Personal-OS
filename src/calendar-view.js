/* The Daily schedule's Calendar tab, Events and Week (v0.9.107). The legacy month grid colours each day by
   how full it is (Fullness, Buckets); these two show what is in the days, like a desk calendar:
   - Events: a month, Monday first. Each day lists its entries in time order, as many as the cell holds;
     the rest are behind "+N", which unfolds the day over the cells below it.
   - Week: seven columns on a time axis from the day start, with a line at the current time.
   Every entry is shown at its effective time (the kernel's plan, the same one every screen uses): solid
   once it happened, light while planned. What Spirit would add but has not (a rule's proposal, a calendar
   event not added yet, a keep-in-mind suggestion, a to-do at its own time) is hatched, like a tentative
   event. A click on an entry or on a day's number opens that day in Today. Nothing here writes. */
function Stage2Calendar({span,setSpan,allEntries,taxonomy,selectedDate,openDay}){
 const el=g.createElement,K=PersonalOSKernel;
 const ds=(()=>{try{return stage2Repository?.read?.('settings')?.dayStart||'06:30';}catch{return '06:30';}})(),dsMin=K.parseTime(ds);
 const today=K.deviceLogicalToday(ds);
 const [anchor,setAnchor]=g.useState(selectedDate||today),[unfolded,setUnfolded]=g.useState(null),[,bump]=g.useState(0),[fit,setFit]=g.useState(3),[narrow,setNarrow]=g.useState(false);
 const gridRef=g.useRef(null),weekRef=g.useRef(null);
 /* Spirit's proposals change without the entries changing; the current-time line moves every minute. */
 g.useEffect(()=>{const b=()=>bump(v=>v+1),t=setInterval(b,60000);addEventListener('pos-spirit-change',b);return ()=>{clearInterval(t);removeEventListener('pos-spirit-change',b);};},[]);
 /* How many entries a month cell holds: measured, so it follows the screen. */
 g.useLayoutEffect(()=>{const grid=gridRef.current;if(!grid)return;const measure=()=>{const body=grid.querySelector('.pc-cell-body'),w=grid.clientWidth;setNarrow(w<560);if(!body)return;const h=body.clientHeight,row=w<560?9:23;setFit(Math.max(1,Math.floor((h+3)/row)));};
  measure();const ro=new ResizeObserver(measure);ro.observe(grid);return ()=>ro.disconnect();},[span]);
 /* An unfolded day folds back on Escape or a click elsewhere. */
 g.useEffect(()=>{if(!unfolded)return;const away=e=>{if(!e.target.closest?.('.pc-unfold,.pc-more'))setUnfolded(null);},esc=e=>{if(e.key==='Escape')setUnfolded(null);};
  document.addEventListener('mousedown',away);document.addEventListener('keydown',esc);return ()=>{document.removeEventListener('mousedown',away);document.removeEventListener('keydown',esc);};},[unfolded]);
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
 const shift=n=>{setUnfolded(null);if(!isMonth)return setAnchor(a=>K.addDays(a,7*n));const p=parts(anchor),x=new Date(p.getFullYear(),p.getMonth()+n,1,12);setAnchor(x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-01');};
 const first=isMonth?monday(anchor.slice(0,8)+'01'):monday(anchor);
 /* "Dec 7 – 13, 2026", "Nov 30 – Dec 6, 2026", "Dec 28, 2026 – Jan 3, 2027". */
 const title=isMonth?fmt(anchor,{month:'long',year:'numeric'}):(()=>{const last=K.addDays(first,6),md=d=>fmt(d,{month:'short',day:'numeric'}),y=d=>d.slice(0,4);
  return first.slice(0,4)!==last.slice(0,4)?md(first)+', '+y(first)+' – '+md(last)+', '+y(last):first.slice(0,7)===last.slice(0,7)?md(first)+' – '+(+last.slice(8))+', '+y(last):md(first)+' – '+md(last)+', '+y(last);})();
 const chip=(it,{full=false}={})=>el('button',{key:it.key,type:'button',className:'pc-chip pc-'+it.kind+(full?' pc-chip-full':''),style:{'--c':it.color},title:it.tip,'aria-label':`${it.title}, ${it.tip}`,
   onClick:e=>{e.stopPropagation();openDay(it.date);}},el('span',{className:'pc-time'},clock(it.start)),el('span',{className:'pc-title'},it.title));
 const segment=(id,label)=>el('button',{type:'button',className:'pc-seg'+(span===id?' pc-on':''),'aria-pressed':span===id,onClick:()=>setSpan(id)},label);
 const header=el('div',{className:'pc-head'},
  el('div',{className:'pc-nav'},el('button',{type:'button',className:'pc-arrow','aria-label':isMonth?'Previous month':'Previous week',onClick:()=>shift(-1)},'‹'),el('button',{type:'button',className:'pc-arrow','aria-label':isMonth?'Next month':'Next week',onClick:()=>shift(1)},'›'),
   el('h3',{className:'pc-title-main'},title),el('button',{type:'button',className:'pc-today',onClick:()=>{setUnfolded(null);setAnchor(today);}},'Today')),
  el('div',{className:'pc-segs',role:'group','aria-label':'Calendar view'},segment('events','Month'),segment('week','Week'),el('span',{className:'pc-seg-gap'}),segment('fullness','Fullness'),segment('buckets','Buckets')));
 const weekdays=Array.from({length:7},(_,i)=>K.addDays(first,i));
 if(isMonth){
  const month=anchor.slice(0,7),weeks=[];let d=first;do{weeks.push(Array.from({length:7},(_,i)=>K.addDays(d,i)));d=K.addDays(d,7);}while(d.slice(0,7)===month);
  return el('div',{className:'pc-cal pc-month'+(narrow?' pc-narrow':'')},header,
   el('div',{className:'pc-dow'},weekdays.map(w=>el('div',{key:w},fmt(w,{weekday:narrow?'narrow':'short'})))),
   el('div',{className:'pc-grid',ref:gridRef},weeks.flat().map((date,i)=>{const items=dayOf(date),out=date.slice(0,7)!==month,col=i%7,open=unfolded===date;
    const room=items.length>fit?Math.max(0,fit-1):items.length,hidden=items.length-room;
    return el('div',{key:date,style:{'--col':col},className:'pc-cell'+(out?' pc-out':'')+(date===today?' pc-is-today':'')+(col>4?' pc-weekend':'')+(date===selectedDate?' pc-selected':'')+(open?' pc-open':'')},
     el('button',{type:'button',className:'pc-daynum','aria-label':'Open '+fmt(date,{weekday:'long',month:'long',day:'numeric'}),onClick:()=>openDay(date)},date.slice(8)==='01'&&!narrow?fmt(date,{month:'short',day:'numeric'}):String(+date.slice(8))),
     /* Spirit's mark: the day has something to see; it opens the day with Spirit's strip open. */
     el(Stage2SpiritMark,{dateKey:date,corner:true,onOpen:()=>openDay(date)}),
     el('div',{className:'pc-cell-body',onClick:narrow&&items.length?()=>setUnfolded(open?null:date):undefined},items.slice(0,room).map(it=>chip(it)),
      hidden>0?el('button',{type:'button',className:'pc-more','aria-expanded':open,'aria-label':`Show all ${items.length} entries of ${fmt(date,{month:'long',day:'numeric'})}`,onClick:e=>{e.stopPropagation();setUnfolded(open?null:date);}},'+'+hidden):null),
     open?el('div',{className:'pc-unfold'+(col>3?' pc-unfold-left':''),role:'dialog','aria-label':'Entries of '+fmt(date,{weekday:'long',month:'long',day:'numeric'})},
      el('div',{className:'pc-unfold-head'},el('button',{type:'button',className:'pc-unfold-day',onClick:()=>openDay(date)},fmt(date,{weekday:'short',month:'short',day:'numeric'})),el('button',{type:'button',className:'pc-fold','aria-label':'Fold',onClick:()=>setUnfolded(null)},'⌃')),
      items.map(it=>chip(it,{full:true}))):null);})));
 }
 /* Week: a time axis from the day start, 24 hours. */
 const PX=44/60,days=weekdays.map(date=>({date,items:dayOf(date)})),nowMin=(()=>{const n=new Date();let m=n.getHours()*60+n.getMinutes();if(m<dsMin)m+=1440;return m;})();
 return el('div',{className:'pc-cal pc-week'},header,
  el('div',{className:'pc-week-head'},el('div',{className:'pc-gutter'}),days.map(({date})=>el('button',{key:date,type:'button',className:'pc-week-day'+(date===today?' pc-is-today':''),onClick:()=>openDay(date),'aria-label':'Open '+fmt(date,{weekday:'long',month:'long',day:'numeric'})},
   el('span',{className:'pc-wd'},fmt(date,{weekday:'short'})),el('span',{className:'pc-wn'},String(+date.slice(8)))))),
  el(Stage2CalendarWeekBody,{days,dsMin,PX,clock,today,nowMin,openDay,weekKey:first}));
}
/* The scrolling part of the week, apart so it can scroll to the morning when the week changes. */
function Stage2CalendarWeekBody({days,dsMin,PX,clock,today,nowMin,openDay,weekKey}){
 const el=g.createElement,ref=g.useRef(null);
 g.useLayoutEffect(()=>{const box=ref.current;if(!box)return;const earliest=Math.min(...days.flatMap(d=>d.items.map(i=>i.start)),dsMin+120);box.scrollTop=Math.max(0,(Math.min(earliest,dsMin+180)-dsMin-30)*PX);},[weekKey]);
 const hours=Array.from({length:24},(_,i)=>dsMin-dsMin%60+60*(i+(dsMin%60?1:0)));
 return el('div',{className:'pc-week-scroll',ref},el('div',{className:'pc-week-body',style:{height:1440*PX+'px'}},
  el('div',{className:'pc-gutter'},hours.map(h=>el('span',{key:h,className:'pc-hour',style:{top:(h-dsMin)*PX+'px'}},clock(h)))),
  days.map(({date,items})=>{const entries=items.filter(i=>i.kind!=='proposed');
   return el('div',{key:date,className:'pc-col'+(date===today?' pc-is-today':'')},
    hours.map(h=>el('i',{key:h,className:'pc-line',style:{top:(h-dsMin)*PX+'px'}})),
    items.map(it=>{const top=(it.start-dsMin)*PX,height=Math.max(16,(it.end-it.start)*PX-2),over=it.kind==='proposed'&&entries.some(e=>e.start<it.end&&e.end>it.start);
     return el('button',{key:it.key,type:'button',className:'pc-block pc-'+it.kind+(height<34?' pc-short':height<50?' pc-mid':'')+(over?' pc-aside':''),style:{'--c':it.color,top:top+'px',height:height+'px'},title:it.tip,'aria-label':`${it.title}, ${it.tip}`,onClick:()=>openDay(it.date)},
      el('span',{className:'pc-title'},it.title),el('span',{className:'pc-time'},clock(it.start)+'–'+clock(it.end)));}),
    date===today&&nowMin>=dsMin&&nowMin<dsMin+1440?el('i',{className:'pc-now',style:{top:(nowMin-dsMin)*PX+'px'}}):null);})));
}
