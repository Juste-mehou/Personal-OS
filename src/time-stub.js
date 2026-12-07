/* The time stub (v0.9.112): an entry's start, length and end on a tinted strip at the left of its row, set
   off from the rest of the card by a perforation, like a ticket stub. The start sits at the top (with its 📌),
   the length in the middle and the end at the bottom. While the entry is happening the strip fills from the
   top down to now. It replaces the time beside the name, the start–end pill on the right and the thin bar
   on top of the card.
   Premises:
   - The times shown are the day's effective plan (PersonalOSKernel.plan), as everywhere else.
   - Each value opens a small editor in place. Saving it is the same as changing that one field in the
     entry's editor and pressing Update entry: it goes through the day's onEdit, so validation, undo, the
     question about recurring entries and the auto-start clock all apply unchanged.
     Start: the entry is pinned at the new start and keeps its length, so the end moves.
     End: the start stays (an entry that follows the one above keeps following it) and the length changes;
     an end at or before the start is the next day.
     Length: the start stays and the end moves.
   - Enter or a click anywhere else saves; Esc or Cancel leaves the entry as it was. Nothing changed, nothing saved.
   - On the entry happening now, Start and End open on the time now, to the minute (v0.9.139, the owner's choice,
     2026-12-07): "I started now" or "I'm done now" is then Enter or Save. Only Enter or Save keeps that filled-in
     time; a click elsewhere keeps it only if a time was typed, so opening one and looking changes nothing. Other
     entries, past or to come, open on their own times (an end of now would land before a later entry's start).
   - A locked entry asks to be unlocked first, as a click anywhere on it does, so its values are plain text. */
const Stage2TimeStub=(()=>{
 const el=(...a)=>g.createElement(...a),clock=m=>Stage2Split.clock(m),hhmm=m=>PersonalOSKernel.formatTime(m);
 /* Now as a minute of the day dateKey (past 1440 after midnight, before the day start), or null when that day is not
    today. The stub's own reading, so an editor opened at 10:42:50 says 10:42 even if the day was drawn a minute ago. */
 const nowMin=(dateKey,t=new Date())=>{const K=PersonalOSKernel,ds=Stage2Split.dayStart();
  return K.deviceLogicalToday(ds,t)===dateKey?K.minuteOfLogicalDay(hhmm(t.getHours()*60+t.getMinutes()),K.parseTime(ds)):null;};
 /* "7:30 AM" as digits and a smaller AM/PM; its text stays "7:30 AM". */
 const face=m=>{const t=clock(m),i=t.lastIndexOf(' ');return [el('span',{key:'n'},t.slice(0,i)),' ',el('span',{key:'a',className:'pos-stub-ap'},t.slice(i+1))];};
 const length=m=>{const h=Math.floor(m/60),n=m%60;return m<=0?'0m':h&&n?h+'h '+n+'m':h?h+'h':n+'m';};
 /* The editor's own quick lengths. */
 const CHIPS=[['15m',15],['30m',30],['45m',45],['1h',60],['2h',120],['3h',180],['9h',540]];
 const TITLES={start:'Start',end:'End',duration:'Duration'};
 const stop=ev=>ev.stopPropagation();
 /* Where the entry would land with these values: the real plan of the day, with only this entry changed. */
 function trial(dateKey,id,patch){
  const rows=Stage2Split.log(dateKey),i=rows.findIndex(e=>e.id===id);if(i<0)return null;
  const next=rows.slice();next[i]={...rows[i],...patch};return PersonalOSKernel.plan(next,Stage2Split.dayStart())[i]||null;}
 /* An end past midnight of the day the entry starts on. */
 const nextDay=(s,e)=>e>s&&Math.floor((e-1)/1440)>Math.floor(s/1440);

 function Editor({part,entry,row,dateKey,anchor,api,onDone,onEdit}){
  const requested=entry.requestedDurationMin??entry.durationMin??0,hours=requested>=60&&requested%60===0;
  const own=part==='start'?hhmm(row.startMin):part==='end'?hhmm(row.endMin):String(hours?requested/60:requested);
  /* The entry is happening now: its start and end open on now (the minute it opened). */
  const [at]=g.useState(()=>part==='duration'?null:nowMin(dateKey)),filled=at!=null&&row.startMin<at&&at<row.endMin;
  const [value,setValue]=g.useState(filled?hhmm(at):own),[unit,setUnit]=g.useState(part==='duration'&&hours?'hr':'min'),[typed,setTyped]=g.useState(false);
  const box=g.useRef(null),field=g.useRef(null),[pos,setPos]=g.useState(null),latest=g.useRef();
  /* What Update entry would receive: the length and the requested start (null keeps it following the entry above). */
  const proposal=(v,u)=>{
   if(part==='duration'){const n=u==='hr'?Math.round(parseFloat(v)*60):parseInt(v,10);return n>0?{duration:n,start:entry.startTime||null}:null;}
   if(!/^\d{1,2}:\d{2}$/.test(v||''))return null;
   if(part==='start')return {duration:requested,start:v};
   const d=((PersonalOSKernel.parseTime(v)-row.startMin%1440)%1440+1440)%1440;return d>0?{duration:d,start:entry.startTime||null}:null;};
  const changed=(v,u)=>part==='duration'?proposal(v,u)?.duration!==requested:v!==own;
  const close=(saved,refocus)=>{if(refocus)anchor.current?.focus();onDone();return saved;};
  const save=(v=value,u=unit,refocus=false)=>{const p=proposal(v,u);if(!p||!changed(v,u))return close(false,refocus);
   close(true,refocus);onEdit(entry.id,p.duration,entry.note||null,entry.planned!==false,p.start);return true;};
  /* A click elsewhere, or on the value again: saves what was typed, but not a filled-in now nobody touched. */
  latest.current={save:()=>filled&&!typed?close(false):save(value,unit)};api.current=latest.current;
  g.useEffect(()=>()=>{if(api.current===latest.current)api.current=null;},[]);
  /* Below the value, or above it when there is no room; follows the page as it scrolls. */
  g.useLayoutEffect(()=>{
   const place=()=>{const a=anchor.current,b=box.current;if(!a||!b)return;const r=a.getBoundingClientRect(),w=b.offsetWidth,h=b.offsetHeight;
    const left=Math.min(Math.max(8,r.left-8),innerWidth-w-8),below=r.bottom+8,above=r.top-h-8,up=below+h>innerHeight-8&&above>8;
    setPos({left,top:up?above:below,up,caret:Math.min(Math.max(14,r.left+r.width/2-left),w-14)});};
   place();field.current?.focus();if(part==='duration')field.current?.select?.();
   addEventListener('resize',place);addEventListener('scroll',place,true);
   return()=>{removeEventListener('resize',place);removeEventListener('scroll',place,true);};},[]);
  /* A click anywhere else saves, as Enter does (but see latest). The value itself toggles (the stub handles that click). */
  g.useEffect(()=>{const down=ev=>{if(box.current?.contains(ev.target)||anchor.current?.contains(ev.target))return;latest.current.save();};
   document.addEventListener('pointerdown',down,true);return()=>document.removeEventListener('pointerdown',down,true);},[]);
  const key=ev=>{ev.stopPropagation();
   if(ev.key==='Escape'){ev.preventDefault();close(false,true);}
   else if(ev.key==='Enter'&&ev.target.tagName!=='BUTTON'){ev.preventDefault();save(value,unit,true);}};

  const p=proposal(value,unit),t=p&&trial(dateKey,entry.id,{startTime:p.start,durationMin:p.duration,requestedDurationMin:p.duration});
  const ds=PersonalOSKernel.parseTime(Stage2Split.dayStart());
  const preview=!t?(part==='end'?'The end has to differ from the start.':part==='duration'?'Choose a length above zero.':'Choose a time.')
   :clock(t.startMin)+' – '+clock(t.endMin)+(nextDay(t.startMin,t.endMin)?' (next day)':'')+' · '+length(t.endMin-t.startMin);
  const why=!t?null:part==='start'&&t.startMin>PersonalOSKernel.minuteOfLogicalDay(p.start,ds)?'The entry above runs until '+clock(t.startMin)+'.'
   :t.endMin-t.startMin<p.duration?'Shortened to end by the next locked entry.'
   :part==='start'?'Keeps its '+length(requested)+'; pinned at this time.':part==='end'?'Keeps its start; the duration changes.':'Keeps its start; the end moves.';
  const label=Stage2Split.label(entry.activityId);
  return m().createPortal(el('div',{ref:box,role:'dialog','aria-label':TITLES[part]+' of '+label,className:'pos-stub-pop'+(pos?.up?' is-up':''),
    style:{left:pos?pos.left:-9999,top:pos?pos.top:-9999,'--caret':(pos?pos.caret:24)+'px'},
    onClick:stop,onMouseDown:stop,onPointerDown:stop,onKeyDown:key,'data-pos-stub-editor':part},
   el('div',{className:'pos-stub-pop-head'},el('b',null,TITLES[part]),el('span',null,label)),
   part==='duration'&&el('div',{className:'pos-stub-chips'},CHIPS.map(([l,n])=>el('button',{key:l,type:'button','aria-pressed':String(p?.duration===n),onClick:()=>save(String(n),'min')},l))),
   part==='duration'
    ?el('div',{className:'pos-stub-field'},
      el('input',{ref:field,type:'number',min:'1',inputMode:'decimal','aria-label':'Duration',value,onChange:ev=>setValue(ev.target.value)}),
      el('select',{'aria-label':'Unit',value:unit,onChange:ev=>setUnit(ev.target.value)},el('option',{value:'min'},'min'),el('option',{value:'hr'},'hr')))
    :el('div',{className:'pos-stub-field'},el('input',{ref:field,type:'time','aria-label':TITLES[part],value,onChange:ev=>{setValue(ev.target.value);setTyped(true);}})),
   filled&&!typed&&el('div',{className:'pos-stub-now'},'Filled in with the time now (its '+part+' is '+clock(part==='start'?row.startMin:row.endMin)+').'),
   el('div',{className:'pos-stub-preview'+(t?'':' is-bad'),role:'status'},preview),
   why&&el('div',{className:'pos-stub-why'},why),
   el('div',{className:'pos-stub-actions'},
    el('button',{type:'button',onClick:()=>close(false,true)},'Cancel'),
    el('button',{type:'button',className:'is-primary',disabled:!p,onClick:()=>save(value,unit,true)},'Save'))),document.body);
 }

 return Object.assign(function Stage2TimeStub({entry,row:planned,dateKey,colors,now,progress,editing,onEdit}){
  const [open,setOpen]=g.useState(null),api=g.useRef(null),refs={start:g.useRef(null),duration:g.useRef(null),end:g.useRef(null)};
  /* While the seam next to it is dragged (v0.9.135, src/seam-drag.js), the times it would have. */
  const seam=Stage2Seam.use(entry.id),row=seam&&planned?{...planned,startMin:seam.startMin,endMin:seam.endMin}:planned;
  /* And whether it would be happening now, and how far its strip would be filled: from those times, while they move
     (v0.9.139), not once the seam is let go. */
  const moving=!!(seam&&planned),here=moving?seam.now!=null&&row.startMin<=seam.now&&seam.now<row.endMin:now;
  const filled=moving?(here?(seam.now-row.startMin)/Math.max(1,row.endMin-row.startMin):0):progress;
  const style={'--stub-bg':colors.bg,'--stub-tc':colors.tc,'--stub-col':colors.col};
  const cls='pos-stub'+(here?' is-now':'')+(entry.locked?' is-locked':'')+(entry.startTime?' is-pinned':'')+(moving?' is-seam is-seam-'+seam.side:'');
  if(!row)return el('div',{className:cls,style},el('span',{className:'pos-stub-duration'},length(entry.durationMin||0)));
  const live=!editing&&!entry.locked&&typeof onEdit==='function',start=clock(row.startMin),end=clock(row.endMin),dur=length(row.endMin-row.startMin),late=nextDay(row.startMin,row.endMin);
  const value=(part,text,aria,extra)=>live
   ?el('button',{type:'button',ref:refs[part],className:'pos-stub-'+part,'aria-label':aria,'aria-haspopup':'dialog','aria-expanded':String(open===part),
     onClick:ev=>{ev.stopPropagation();if(open===part)api.current?.save();else setOpen(part);},onKeyDown:stop},text,extra)
   :el('span',{className:'pos-stub-'+part},text,extra);
  const pin=el(Stage2PinToggle,{entry,dateKey,row});
  return el('div',{className:cls,style,role:'group','aria-label':start+' to '+end+(late?' next day':'')+', '+dur},
   here&&el('div',{className:'pos-stub-fill','aria-hidden':'true',style:{height:Math.round(Math.min(1,Math.max(0,filled||0))*1000)/10+'%'}}),
   el('div',{className:'pos-stub-top'},value('start',face(row.startMin),'Start '+start+'. Change the start'),!editing&&el('span',{className:'pos-stub-pin'},pin)),
   value('duration',dur,'Duration '+dur+'. Change the duration'),
   value('end',face(row.endMin),'End '+end+(late?' next day':'')+'. Change the end',late?el('sup',{title:'Next day'},'+1'):null),
   open&&el(Editor,{key:open,part:open,entry,row,dateKey,anchor:refs[open],api,onDone:()=>setOpen(null),onEdit}));
 },{nowMin});
})();
window.Stage2TimeStub=Stage2TimeStub;
