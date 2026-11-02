/* Single-instance internal workspaces. Mounted panels retain drafts and scroll state. */
let stage2Workspaces=null;
class PersonalOSWorkspaces {
 constructor(){
  this.active='daily';this.entries=new Map();this.host=document.getElementById('pos-workspace-panels');this.chrome=document.getElementById('pos-workspace-chrome');this.chrome.hidden=true;
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};this.node=node;
  const top=node('div','pos-chrome-top'),brand=node('div','pos-brand');brand.append(node('strong',null,'Personal OS'),node('span','pos-version',stage2AppVersion));
  const tools=node('div','pos-utilities');this.utilities=tools;
  this.utility(tools,'Cloud sync','cloud',()=>stage2OpenSync());this.utility(tools,'Test sound','sound',()=>stage2OpenSound());
  this.utility(tools,'Data & migration','data',()=>{this.select('daily');document.querySelector('#root .stage-toolbar button')?.click();});top.append(brand,tools);
  const row=node('div','pos-workspace-nav'),launch=node('nav','pos-launchers');launch.setAttribute('aria-label','Open a workspace');
  this.launchers=new Map();for(const [id,label,icon,open] of [['review','Review','writing',()=>stage2OpenReview()],['companions','Companions','companion',()=>stage2CompanionMenu()],['goals','Goals & reflections','writing',()=>stage2OpenGoals()]]){const b=this.utility(launch,label,icon,open);b.classList.add('pos-launcher');b.setAttribute('aria-controls','pos-panel-'+id);this.launchers.set(id,b);}
  const companionButton=this.launchers.get('companions');companionButton.onmouseenter=()=>stage2CompanionMenu(true);
  this.tabs=node('div','pos-workspace-tabs');this.tabs.setAttribute('role','tablist');this.tabs.setAttribute('aria-label','Open workspaces');row.append(this.tabs,launch);
  this.notice=node('p','pos-workspace-notice');this.notice.setAttribute('role','status');this.notice.hidden=true;this.chrome.append(top,row,this.notice);
  const toggle=node('button','pos-header-toggle','⌃');toggle.type='button';toggle.setAttribute('aria-controls','pos-workspace-chrome');
  let collapsed=!!stage2Session?.state.headerCollapsed;const apply=()=>{this.chrome.classList.toggle('pos-header-collapsed',collapsed);toggle.textContent=collapsed?'⌄':'⌃';toggle.setAttribute('aria-label',collapsed?'Show Personal OS header':'Hide Personal OS header');toggle.setAttribute('aria-expanded',String(!collapsed));};toggle.onclick=()=>{collapsed=!collapsed;stage2Session?.set('headerCollapsed',collapsed);apply();};this.chrome.before(toggle);this.restoreHeader=()=>{collapsed=!!stage2Session?.state.headerCollapsed;apply();};apply();
  this.register('daily',{panel:document.getElementById('pos-panel-daily'),label:'Daily schedule',state:()=>({busy:stage2Repository?.pending,error:!!stage2Repository?.error})});
  this.tabs.addEventListener('keydown',e=>{if(e.target.getAttribute('role')!=='tab')return;const ids=[...this.entries.keys()],at=ids.indexOf(e.target.dataset.workspace);let next;if(e.key==='ArrowRight')next=(at+1)%ids.length;else if(e.key==='ArrowLeft')next=(at-1+ids.length)%ids.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=ids.length-1;else return;e.preventDefault();this.select(ids[next],{focus:false});this.entries.get(ids[next]).tab.focus({preventScroll:true});});
  this.update();
 }
 icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',({cloud:'M7 18a4 4 0 0 1-1-7.9A6 6 0 0 1 17.5 8 5 5 0 0 1 18 18M12 10v10m-3-3 3 3 3-3',sound:'M4 9v6h4l5 4V5L8 9H4m12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',data:'M4 6h6l2 2h8v12H4V6m3 6h10m-10 4h7',writing:'M5 3h10l4 4v14H5V3m9 0v5h5M8 12h8m-8 4h6',companion:'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l3 3m6 6 3 3M6 18l3-3m6-6 3-3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'})[name]||'M4 12h16');svg.append(p);return svg;}
 utility(parent,label,icon,action){const b=this.node('button','pos-tool');b.type='button';b.setAttribute('aria-label',label);b.append(this.icon(icon),this.node('span',null,label));b.onclick=()=>{if(!stage2Repository||!stage2Sync){this.message('Personal OS is still opening. Try again in a moment.');return;}this.message('');action();};parent.append(b);return b;}
 ready(){this.restoreHeader?.();this.chrome.hidden=false;this.update();}
 message(text){this.notice.textContent=text;this.notice.hidden=!text;}
 has(id){return this.entries.has(id);}
 isActive(id){return this.active===id;}
 register(id,entry){
  if(this.has(id)){this.select(id);return this.entries.get(id);}
  const e={id,label:id,...entry};this.entries.set(id,e);e.panel.id='pos-panel-'+id;e.panel.setAttribute('role','tabpanel');e.panel.setAttribute('aria-labelledby','pos-tab-'+id);e.panel.tabIndex=0;
  if(!e.panel.parentNode)this.host.append(e.panel);e.panel.classList.add('pos-workspace-panel');
  e.wrapper=this.node('div','pos-workspace-tab');e.tab=this.node('button','pos-tab');e.tab.type='button';e.tab.id='pos-tab-'+id;e.tab.dataset.workspace=id;e.tab.setAttribute('role','tab');e.tab.setAttribute('aria-label',e.label);e.tab.setAttribute('aria-controls',e.panel.id);e.tab.append(this.node('span','pos-tab-label',e.label));
  e.badge=this.node('small','pos-tab-state');e.badge.id='pos-tab-state-'+id;e.tab.setAttribute('aria-describedby',e.badge.id);e.tab.append(e.badge);e.tab.onclick=()=>this.select(id,{focus:false});e.wrapper.append(e.tab);
  if(id!=='daily'){e.closeButton=this.node('button','pos-tab-close','×');e.closeButton.type='button';e.closeButton.setAttribute('aria-label','Close workspace '+e.label);e.closeButton.onclick=()=>this.close(id);e.wrapper.append(e.closeButton);}
  this.tabs.append(e.wrapper);if(id!=='daily')this.select(id);else this.update();return e;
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
 update(){for(const [id,e] of this.entries){const active=id===this.active;e.panel.hidden=!active;e.panel.inert=!active||!!(e.guardLocalSave&&(stage2Repository?.error||stage2Repository?.syncApplying));e.tab.setAttribute('aria-selected',String(active));e.tab.tabIndex=active?0:-1;e.wrapper.dataset.active=String(active);const s=e.state?.()||{};const label=s.error?'Needs attention':s.dirty?'Unsaved':s.busy?'Saving…':'';e.badge.textContent=label;e.badge.hidden=!label;e.badge.dataset.error=String(!!s.error);if(e.closeButton)e.closeButton.disabled=!!e.closing;}
  for(const [id,b] of this.launchers||[])b.dataset.open=String(this.has(id));}
}
function stage2InitializeWorkspaces(){return stage2Workspaces??=new PersonalOSWorkspaces();}
