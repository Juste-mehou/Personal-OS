/* Single-instance internal workspaces. Mounted panels retain drafts and scroll state. */
let stage2Workspaces=null;
/* Safari on an iPhone applies :active to a tapped control only when a touch listener sits on it or above it;
 * this empty one lets the press rule in stage2-base.css (v0.9.144) answer every tap. Passive: no scroll cost. */
document.addEventListener('touchstart',()=>{},{passive:true});
class PersonalOSWorkspaces {
 constructor(){
  /* The header takes its place from the first paint (v0.9.111): its shape needs no data. Until the
   * workspace is ready only the name shows; the buttons keep their space but stay invisible (CSS on
   * data-opening), so a visible button is one that works. Hiding the whole header until then made the
   * schedule paint first and jump down when the header arrived. */
  this.active='daily';this.entries=new Map();this.host=document.getElementById('pos-workspace-panels');this.chrome=document.getElementById('pos-workspace-chrome');this.chrome.dataset.opening='true';
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};this.node=node;
  const top=node('div','pos-chrome-top'),brand=node('div','pos-brand');brand.append(node('strong',null,'Personal OS'),node('span','pos-version',stage2AppVersion));
  const tools=node('div','pos-utilities');this.utilities=tools;
  /* One Settings button: the day start, Cloud sync, Data & migration and the sound test. */
  this.utility(tools,'Settings','gear',()=>stage2OpenSettings(this));top.append(brand,tools);
  const row=node('div','pos-workspace-nav'),launch=node('nav','pos-launchers');launch.setAttribute('aria-label','Open a workspace');
  this.launchers=new Map();for(const [id,label,icon,open] of [['review','Review','writing',()=>stage2OpenReview()],['companions','Companions','companion',()=>stage2CompanionMenu()],['goals','Goals & reflections','writing',()=>stage2OpenGoals()]]){const b=this.utility(launch,label,icon,open);b.classList.add('pos-launcher');b.setAttribute('aria-controls','pos-panel-'+id);this.launchers.set(id,b);}
  /* Spirit's and Anki's launchers are added by their own modules once they start, a beat after the
   * header is shown (about 0.6 s on a laptop), and the row slid 160 px left when they came (v0.9.143).
   * Their places are held from the first frame, like the header's (v0.9.111) and the pill's (v0.9.137):
   * not shown, not read out, never focused; claim() puts the working button there, release() gives the
   * place back if a module never starts. */
  this.held=new Map();for(const [id,label] of [['spirit','Spirit'],['anki','Anki']]){const b=this.utility(launch,label,'writing',()=>{});b.onclick=null;b.classList.add('pos-launcher','pos-launcher-hold');b.dataset.hold=id;b.setAttribute('aria-hidden','true');b.tabIndex=-1;this.held.set(id,b);}
  const companionButton=this.launchers.get('companions');companionButton.onmouseenter=()=>stage2CompanionMenu(true);
  this.tabs=node('div','pos-workspace-tabs');this.tabs.setAttribute('role','tablist');this.tabs.setAttribute('aria-label','Open workspaces');row.append(this.tabs,launch);
  this.notice=node('p','pos-workspace-notice');this.notice.setAttribute('role','status');this.notice.hidden=true;this.chrome.append(top,row,this.notice);
  const toggle=node('button','pos-header-toggle','⌃');toggle.type='button';toggle.setAttribute('aria-controls','pos-workspace-chrome');
  /* Until the editing session opens, the folded-or-not state comes from its mirror on this device
   * (the newest workspace's), so a folded header is folded in the first paint too; ready() applies the
   * session's own value, which only differs when the mirror was cleared or another workspace is active. */
  let collapsed=stage2Session?!!stage2Session.state.headerCollapsed:PersonalOSWorkspaces.mirroredHeaderCollapsed(),peekTimer=0;const apply=()=>{clearTimeout(peekTimer);delete this.chrome.dataset.peek;this.chrome.classList.toggle('pos-header-collapsed',collapsed);toggle.textContent=collapsed?'⌄':'⌃';toggle.setAttribute('aria-label',collapsed?'Show Personal OS header':'Hide Personal OS header');toggle.setAttribute('aria-expanded',String(!collapsed));};toggle.onclick=()=>{collapsed=!collapsed;stage2Session?.set('headerCollapsed',collapsed);apply();};this.chrome.before(toggle);this.restoreHeader=()=>{collapsed=!!stage2Session?.state.headerCollapsed;apply();};apply();
  /* Hover (v0.9.118): with a mouse, a folded header slides over the schedule once the pointer rests on
   * the ⌄ tab for 150 ms (crossing it on the way to the browser's tabs does nothing), stays while the
   * pointer is on the tab or the header, and folds back 400 ms after it leaves both; nothing under it
   * moves, and nothing is saved. A click still keeps it open or folded. Touch keeps the tap only.
   * data-peek: open, then closing for the fade (src/workspaces.css). */
  const peek=state=>{if(state)this.chrome.dataset.peek=state;else delete this.chrome.dataset.peek;},later=(ms,fn)=>{clearTimeout(peekTimer);peekTimer=setTimeout(fn,ms);};
  const enter=e=>{if(e.pointerType!=='mouse'||!collapsed)return;if(this.chrome.dataset.peek){clearTimeout(peekTimer);peek('open');}else if(e.currentTarget===toggle)later(150,()=>peek('open'));};
  const leave=e=>{if(e.pointerType!=='mouse')return;const state=this.chrome.dataset.peek;if(!state)clearTimeout(peekTimer);else if(state==='open')later(400,()=>{peek('closing');document.getElementById('pos-companion-menu')?.remove();later(180,()=>peek(null));});};
  for(const el of [toggle,this.chrome]){el.addEventListener('pointerenter',enter);el.addEventListener('pointerleave',leave);}
  this.register('daily',{panel:document.getElementById('pos-panel-daily'),label:'Daily schedule',state:()=>({busy:stage2Repository?.pending,error:!!stage2Repository?.error})});
  this.tabs.addEventListener('keydown',e=>{if(e.target.getAttribute('role')!=='tab')return;const ids=[...this.entries.keys()],at=ids.indexOf(e.target.dataset.workspace);let next;if(e.key==='ArrowRight')next=(at+1)%ids.length;else if(e.key==='ArrowLeft')next=(at-1+ids.length)%ids.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=ids.length-1;else return;e.preventDefault();this.select(ids[next],{focus:false});this.entries.get(ids[next]).tab.focus({preventScroll:true});});
  this.update();
 }
 icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',({gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4 0a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1',cloud:'M7 18a4 4 0 0 1-1-7.9A6 6 0 0 1 17.5 8 5 5 0 0 1 18 18M12 10v10m-3-3 3 3 3-3',sound:'M4 9v6h4l5 4V5L8 9H4m12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',data:'M4 6h6l2 2h8v12H4V6m3 6h10m-10 4h7',writing:'M5 3h10l4 4v14H5V3m9 0v5h5M8 12h8m-8 4h6',companion:'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l3 3m6 6 3 3M6 18l3-3m6-6 3-3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'})[name]||'M4 12h16');svg.append(p);return svg;}
 utility(parent,label,icon,action){const b=this.node('button','pos-tool');b.type='button';b.setAttribute('aria-label',label);b.append(this.icon(icon),this.node('span',null,label));b.onclick=()=>{if(!stage2Repository||!stage2Sync){this.message('Personal OS is still opening. Try again in a moment.');return;}this.message('');action();};parent.append(b);return b;}
 /* The working launcher of a module that started late takes its held place (or comes last if none is held). */
 claim(parent,id,label,icon,action){const b=this.utility(parent,label,icon,action),held=this.held?.get(id);if(held?.isConnected)held.replaceWith(b);this.held?.delete(id);return b;}
 release(id){this.held?.get(id)?.remove();this.held?.delete(id);}
 static mirroredHeaderCollapsed(){let best=null;try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith('pos:editing-session:'))continue;const state=JSON.parse(localStorage.getItem(key)||'null');if(state?.version===1&&(!best||(state.updatedAt||'')>(best.updatedAt||'')))best=state;}}catch{}return !!best?.headerCollapsed;}
 ready(){this.restoreHeader?.();delete this.chrome.dataset.opening;this.update();}
 message(text){this.notice.textContent=text;this.notice.hidden=!text;}
 has(id){return this.entries.has(id);}
 isActive(id){return this.active===id;}
 register(id,entry){
  if(this.has(id)){this.select(id);return this.entries.get(id);}
  const e={id,label:id,...entry};this.entries.set(id,e);e.panel.id='pos-panel-'+id;e.panel.setAttribute('role','tabpanel');e.panel.setAttribute('aria-labelledby','pos-tab-'+id);e.panel.tabIndex=0;
  if(!e.panel.parentNode)this.host.append(e.panel);e.panel.classList.add('pos-workspace-panel');
  e.wrapper=this.node('div','pos-workspace-tab');e.tab=this.node('button','pos-tab');e.tab.type='button';e.tab.id='pos-tab-'+id;e.tab.dataset.workspace=id;e.tab.setAttribute('role','tab');e.tab.setAttribute('aria-label',e.label);e.tab.setAttribute('aria-controls',e.panel.id);e.tab.append(this.node('span','pos-tab-label',e.label));
  e.badge=this.node('small','pos-tab-state');e.badge.id='pos-tab-state-'+id;e.tab.setAttribute('aria-describedby',e.badge.id);e.tab.append(e.badge);e.tab.onclick=()=>{
   /* Daily schedule, clicked while it is open, shows or hides the days on either side (v0.9.149, src/three-days.js). */
   if(id==='daily'&&this.active==='daily'&&Stage2Three.toggle())return;this.select(id,{focus:false});};e.wrapper.append(e.tab);
  if(id!=='daily'){e.closeButton=this.node('button','pos-tab-close','×');e.closeButton.type='button';e.closeButton.setAttribute('aria-label','Close workspace '+e.label);e.closeButton.onclick=()=>this.close(id);e.wrapper.append(e.closeButton);}
  this.tabs.append(e.wrapper);if(id!=='daily')this.select(id);else{this.update();Stage2Three.mark();}return e;
 }
 mount(id,element,options){const panel=this.node('section');panel.append(element);return this.register(id,{panel,...options});}
 select(id,{focus=true}={}){
  const entry=this.entries.get(id);if(!entry)return false;
  if(this.active!==id){const previous=this.entries.get(this.active);if(previous){previous.lastFocus=previous.panel.contains(document.activeElement)?document.activeElement:previous.lastFocus;previous.scroll=[previous.panel,...previous.panel.querySelectorAll('*')].filter(n=>n.scrollTop||n.scrollLeft).map(n=>({node:n,top:n.scrollTop,left:n.scrollLeft}));try{previous.deactivate?.();}catch(e){this.message(e.message);}}
   this.active=id;this.update();
   for(const s of entry.scroll||[]){s.node.scrollTop=s.top;s.node.scrollLeft=s.left;}
  }
  entry.tab.scrollIntoView({block:'nearest',inline:'nearest'});
  if(focus){const target=entry.lastFocus?.isConnected?entry.lastFocus:entry.panel;target.focus?.({preventScroll:true});}
  stage2Session?.capture();return true;
 }
 async close(id){const e=this.entries.get(id);if(!e||id==='daily'||e.closing)return;e.closing=true;this.update();try{await e.close?.();}catch(error){this.message(error.message||'Workspace kept open.');}finally{e.closing=false;this.update();}}
 remove(id){const e=this.entries.get(id);if(!e||id==='daily')return;const wasActive=this.active===id;if(wasActive)this.select('daily');e.wrapper.remove();e.panel.remove();this.entries.delete(id);this.update();if(wasActive)this.entries.get('daily')?.tab.focus({preventScroll:true});stage2Session?.capture();}
 update(){for(const [id,e] of this.entries){const active=id===this.active;e.panel.hidden=!active;e.panel.inert=!active||!!(e.guardLocalSave&&stage2Repository?.error);e.tab.setAttribute('aria-selected',String(active));e.tab.tabIndex=active?0:-1;e.wrapper.dataset.active=String(active);const s=e.state?.()||{};const busy=!!s.busy&&!s.error;if(busy&&!e.busyShown){if(!e.busyWait)e.busyWait=setTimeout(()=>{e.busyWait=null;e.busyShown=true;this.update();},STAGE2_PENDING_SHOWN_AFTER);}else if(!busy){clearTimeout(e.busyWait);e.busyWait=null;e.busyShown=false;}const label=s.error?'Needs attention':s.dirty?'Unsaved':busy&&e.busyShown?'Saving…':'';e.badge.textContent=label;e.badge.hidden=!label;e.badge.dataset.error=String(!!s.error);if(e.closeButton)e.closeButton.disabled=!!e.closing;}
  for(const [id,b] of this.launchers||[])b.dataset.open=String(this.has(id));}
}
function stage2InitializeWorkspaces(){return stage2Workspaces??=new PersonalOSWorkspaces();}

/* Settings: one small dialog. The day start is written the way the schedule writes it, so the
   schedule updates at once; Cloud sync and Data & migration open their own dialogs from here. */
function stage2OpenSettings(ws){
 const existing=document.querySelector('[aria-label="Settings"][role="dialog"]');if(existing){existing.focus();return;}
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const backdrop=el('div',null,'migration-backdrop'),panel=el('section',null,'migration-dialog pos-settings');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Settings');panel.tabIndex=-1;
 const close=()=>{backdrop.remove();removeEventListener('keydown',esc);},esc=e=>{if(e.key==='Escape')close();};addEventListener('keydown',esc);
 backdrop.addEventListener('click',e=>{if(e.target===backdrop)close();});
 const head=el('div',null,'pos-settings-head');const x=el('button','Close');x.type='button';x.onclick=close;head.append(el('h2','Settings'),x);
 const row=(title,hint,...controls)=>{const r=el('div',null,'pos-settings-row'),t=el('div');t.append(el('strong',title));if(hint)t.append(el('small',hint));r.append(t,...controls);return r;};
 const action=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=fn;return b;};
 const time=el('input');time.type='time';time.setAttribute('aria-label','Day starts at');time.value=stage2Repository.read('settings')?.dayStart||'06:30';
 const saved=el('small',null,'pos-settings-saved');saved.setAttribute('role','status');
 time.onchange=()=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time.value))return;try{ne().set('@dayStart',time.value);saved.textContent='Saved.';}catch(e){saved.textContent=e.message;}};
 const t=stage2Sync?.transport,sync=!t?.config?'Not connected to your backend.':!t.session?'Connected, signed out.':'Signed in as '+(t.session.user?.email||'you')+'. '+(stage2Sync.status||'');
 panel.append(head,
  row('Day starts at','Entries logged before this time belong to the previous day.',time,saved),
  row('Cloud sync',sync,action('Cloud sync',()=>{close();stage2OpenSync();})),
  row('Data & migration','Download a backup, restore one, or move your data to another copy.',action('Data & migration',()=>{close();ws.select('daily');document.querySelector('#root .stage-toolbar button')?.click();})),
  row('Sound','Check that reminders and the timer can be heard.',action('Test sound',()=>{close();stage2OpenSound();})));
 backdrop.append(panel);document.body.append(backdrop);panel.focus();
}
