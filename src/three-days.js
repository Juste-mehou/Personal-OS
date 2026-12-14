/* Three days side by side (v0.9.149). On a wide window (1200 px or more), a click on Daily schedule while
   it is already open shows the days on either side of the day you are on: the day before on the left, the
   day after on the right; another click hides them. The middle is the day as it always was (its rows,
   Spirit, the budget, everything), raised above the two; the sides are for looking: one line per entry,
   at its effective time (the kernel's plan, as every screen), greyed or paled by the rule of §11.20.
   A click on a side brings that day to the middle; a click on one of its entries also lands on it
   (§11.13). The arrows and the swipe move the day in the middle, so the sides follow. The choice is kept
   on this device; a phone or a narrow window keeps one day. */
const Stage2Three={
 KEY:'pos:three-days',WIDE:'(min-width: 1200px)',mounted:false,
 on(){try{return localStorage.getItem(this.KEY)==='1';}catch{return false;}},
 wide(){try{return matchMedia(this.WIDE).matches;}catch{return false;}},
 shown(){return this.on()&&this.wide();},
 /* The Daily schedule tab says what a click on it does once it is open, and marks the three days when on. */
 mark(){const tab=document.getElementById('pos-tab-daily');if(!tab)return;const wide=this.wide(),on=this.on();
  if(wide&&on)tab.dataset.three='on';else delete tab.dataset.three;
  if(wide)tab.title=on?'Daily schedule. Click again to show this day alone':'Daily schedule. Click again to show the day before and the day after beside it';else tab.removeAttribute('title');},
 set(on){try{localStorage.setItem(this.KEY,on?'1':'0');}catch{}this.mark();dispatchEvent(new CustomEvent('pos-three-change'));},
 /* A click on Daily schedule while it is open. On a narrow window nothing changes (false: the click does
    what it always did). Turning the days on from another tab (Calendar, Upcoming…) opens Today on the
    same day, where the three days are. */
 toggle(){if(!this.wide())return false;const next=!this.on();this.set(next);
  if(next){let date=stage2Session?.state?.location?.date;
   if(!date)try{date=PersonalOSKernel.deviceLogicalToday(stage2Repository?.read?.('settings')?.dayStart||'06:30');}catch{}
   if(date)dispatchEvent(new CustomEvent('pos:open-day',{detail:date}));}
  return true;},
 /* The two places beside the day, made once: before and after #root in the daily panel. */
 host(side){const panel=document.getElementById('pos-panel-daily'),root=document.getElementById('root');if(!panel||!root)return null;
  let n=panel.querySelector(':scope>.pos-three-'+side);if(!n){n=document.createElement('div');n.className='pos-three-side pos-three-'+side;if(side==='left')root.before(n);else root.after(n);}return n;},
 clock(m){const v=((m%1440)+1440)%1440,h=Math.floor(v/60),mm=v%60;return [(h%12||12)+(mm?':'+String(mm).padStart(2,'0'):''),h<12?'AM':'PM'];},
 length(m){return m>=60?Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':''):m+'m';}
};
try{matchMedia(Stage2Three.WIDE).addEventListener('change',()=>Stage2Three.mark());}catch{}
/* The first frame is the frame that stays (§11.15): while the app opens, the day's place is already the
   middle one when the three days are on, so the column does not narrow once the day arrives. If what
   arrives is not Today (another tab was open), the place goes back to the one day. */
(()=>{const panel=document.getElementById('pos-panel-daily'),root=document.getElementById('root');if(!panel||!root||!Stage2Three.shown())return;panel.dataset.posThree='';
 const mo=new MutationObserver(()=>{if(!root.childElementCount)return;mo.disconnect();if(!Stage2Three.mounted)delete panel.dataset.posThree;});mo.observe(root,{childList:true});})();

function Stage2ThreeDays({date,allEntries,taxonomy,openDay}){
 const el=g.createElement,K=PersonalOSKernel;
 const [on,setOn]=g.useState(()=>Stage2Three.on()),[wide,setWide]=g.useState(()=>Stage2Three.wide()),[,tick]=g.useState(0);
 const show=on&&wide&&!!date,last=g.useRef(date),fade=g.useRef(0);
 g.useLayoutEffect(()=>{Stage2Three.mounted=true;return ()=>{Stage2Three.mounted=false;};},[]);
 g.useEffect(()=>{const mq=matchMedia(Stage2Three.WIDE),w=()=>setWide(mq.matches),o=()=>setOn(Stage2Three.on());
  mq.addEventListener('change',w);addEventListener('pos-three-change',o);Stage2Three.mark();
  /* Now moves: today's ended entries turn grey and NOW moves, on the day list's own 30-second tick. */
  const t=setInterval(()=>tick(v=>v+1),30000);
  return ()=>{mq.removeEventListener('change',w);removeEventListener('pos-three-change',o);clearInterval(t);};},[]);
 /* The panel lays the three out (src/three-days.css); its visible height bounds a side that is taller. */
 g.useLayoutEffect(()=>{const panel=document.getElementById('pos-panel-daily');if(!panel||!show)return;panel.dataset.posThree='';
  const size=()=>panel.style.setProperty('--pos-three-h',panel.clientHeight+'px');size();const ro=new ResizeObserver(size);ro.observe(panel);
  return ()=>{ro.disconnect();delete panel.dataset.posThree;delete panel.dataset.posSlide;};},[show]);
 /* A day that comes to the middle fades in, so the eye sees that the days moved. */
 g.useLayoutEffect(()=>{const before=last.current;last.current=date;const panel=document.getElementById('pos-panel-daily');if(!show||!panel||!before||before===date)return;
  panel.dataset.posSlide='';clearTimeout(fade.current);fade.current=setTimeout(()=>{delete panel.dataset.posSlide;},260);},[date,show]);
 const nodes=g.useMemo(()=>{const map=new Map();(function walk(list,parent){for(const n of list||[]){const color=n.color||parent?.color||'#378add';map.set(n.id,{label:n.label,color});walk(n.children,{color});}})(taxonomy,null);return map;},[taxonomy]);
 if(!show)return null;
 const ds=(()=>{try{return stage2Repository?.read?.('settings')?.dayStart||'06:30';}catch{return '06:30';}})(),dsMin=K.parseTime(ds);
 const today=K.deviceLogicalToday(ds),now=(()=>{const n=new Date();return K.minuteOfLogicalDay(String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0'),dsMin);})();
 const parts=d=>{const [y,m,x]=d.split('-').map(Number);return new Date(y,m-1,x,12);};
 const fmt=(d,o)=>parts(d).toLocaleDateString('en-US',o);
 const name=d=>d===today?'Today':d===K.addDays(today,-1)?'Yesterday':d===K.addDays(today,1)?'Tomorrow':fmt(d,{weekday:'long'});
 const side=(d,where)=>{
  let rows=[];try{rows=K.plan(allEntries?.[d]||[],ds);}catch{}
  /* The same entries and titles as the Calendar: a calendar event or a to-do by its own title, anything else by its activity. */
  const items=rows.filter(r=>r.endMin>r.startMin||r.entry.durationMin>0||r.requestedDurationMin>0).map(r=>{const e=r.entry,n=nodes.get(e.activityId),note=String(e.note||'').split('\n')[0].trim();
   return {id:e.id,start:r.startMin,end:Math.max(r.endMin,r.startMin),title:(e.calendarKey||e.todoId)&&note?note.replace(/^\[[^\]]*\]\s*/,'')||note:(n?.label||'Entry'),note,color:n?.color||'var(--blue)'};});
  const total=items.reduce((s,it)=>s+(it.end-it.start),0),end=items.length?Stage2Three.clock(items[items.length-1].end).join(' '):'';
  const when=d<today?'past':d>today?'future':'today',label=fmt(d,{weekday:'long',month:'long',day:'numeric'});
  const open=()=>openDay(d);
  return el('aside',{className:'pos-three-card','data-pos-when':when,'aria-label':label+(where==='left'?', the day before':', the day after'),onClick:open},
   el('button',{type:'button',className:'pos-three-head','aria-label':'Show '+label+' in the middle',onClick:e=>{e.stopPropagation();open();}},
    el('span',null,el('b',null,name(d)),el('small',null,name(d)===fmt(d,{weekday:'long'})?fmt(d,{month:'short',day:'numeric'}):fmt(d,{weekday:'short',month:'short',day:'numeric'}))),
    el('small',{className:'pos-three-sum'},items.length?Stage2Three.length(total)+' · '+end:'')),
   items.length?el('div',{className:'pos-three-rows'},items.map(it=>{const [t,ap]=Stage2Three.clock(it.start),past=d===today&&it.end<=now,isNow=d===today&&it.start<=now&&now<it.end;
     return el('button',{key:it.id,type:'button',className:'pos-three-row','data-pos-past':past?'':undefined,style:{'--c':it.color},title:it.note&&it.note!==it.title?it.note:undefined,
      'aria-label':`${t} ${ap}, ${it.title}, ${Stage2Three.length(it.end-it.start)}. Show this day in the middle`,
      onClick:e=>{e.stopPropagation();openDay(d);stage2LandOnEntry(it.id);}},
      el('span',{className:'pos-three-bar','aria-hidden':'true'}),
      el('span',{className:'pos-three-time'},t,el('small',null,' '+ap)),
      el('span',{className:'pos-three-name'},isNow&&el('span',{className:'pos-three-now'},'Now'),it.title),
      el('span',{className:'pos-three-len'},Stage2Three.length(it.end-it.start)));})):
    el('p',{className:'pos-three-empty'},d<today?'Nothing logged':'Nothing planned yet'));};
 const left=Stage2Three.host('left'),right=Stage2Three.host('right');if(!left||!right)return null;
 return el(g.Fragment,null,stage2CreatePortal(side(K.addDays(date,-1),'left'),left),stage2CreatePortal(side(K.addDays(date,1),'right'),right));
}
