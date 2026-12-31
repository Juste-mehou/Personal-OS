/* Browse in the Anki tab (v0.9.167, docs/ANKI.md): find cards by deck, tag, whose they are, where they stand and when
   they were added or changed; see each one's tags and dates; change several at once. Which notes are shown and what a
   change writes is decided in src/kernel/ankibrowse.js; this is the screen.

   Premises:
   1. A list answers "which cards are like this?", so every question it can ask is in sight with its present answer,
      and all of them hold together (and the words typed too).
   2. What was asked for outlives a look at one card: opening, saving or closing a card comes back to the same list, at
      the same place, with the same cards ticked.
   3. What can be taken back is done at once, with Undo (moving, tags). What cannot (deleting, with the history) is asked.
   4. A friend's cards are changed one by one, through the friend's own rules: they are shown here, never ticked. */
const PersonalOSAnkiBrowse=(()=>{
 const K=PersonalOSKernel,PAGE=200;
 const fresh=over=>({...K.ANKI_BROWSE,picked:new Set(),shown:PAGE,last:null,...over});
 /* The band of filters is hidden or shown as it was left on this device: at first shown, and hidden on a phone, where it
    would take the whole screen. */
 const BAND='pos:anki:filters',band={get open(){let v=null;try{v=localStorage.getItem(BAND);}catch{}return v?v==='shown':!matchMedia('(max-width:600px)').matches;},set open(on){try{localStorage.setItem(BAND,on?'shown':'hidden');}catch{}}};
 const plural=(n,w)=>n+' '+w+(n===1?'':'s');
 /* A day as it is said: "today, 3:08 PM", "yesterday", "Dec 3", and the year when it is another one. */
 function said(at,now=Date.now()){if(!at)return '';const d=new Date(at);if(at>=K.ankiDayStart(now)&&at<K.ankiDayStart(now,-1))return 'today, '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  if(at>=K.ankiDayStart(now,1)&&at<now)return 'yesterday';return d.toLocaleDateString([],{month:'short',day:'numeric',...(d.getFullYear()===new Date(now).getFullYear()?{}:{year:'numeric'})});}
 const full=at=>at?new Date(at).toLocaleString([],{dateStyle:'medium',timeStyle:'short'}):'';
 /* When a card was added and last changed, for a row and for the card's own window. */
 const dates=(h,note)=>h('span',{class:'ak-dates ak-muted'},note.created?h('span',{title:full(note.created),text:'Added '+said(note.created)}):null,note.created?' · ':null,h('span',{title:full(note.modified||note.created),text:'Edited '+said(note.modified||note.created)}));

 /* Two sheets, one behind the other. */
 const sheets=()=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 20 20');s.setAttribute('aria-hidden','true');s.innerHTML='<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M13 4.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h.5"/></g>';return s;};
 /* Whose a card is: a friend's, mine and shared with someone (under a shared deck too), or mine alone, as one held back
    from everybody its deck is shared with. */
 function owners(m,Sharing){const top=m.decks.filter(d=>!d.shared).map(d=>[d.name,Sharing.people(d.id)]).filter(([,p])=>p.length),out=new Map();
  for(const d of m.decks)out.set(d.id,d.shared?'with-me':top.filter(([n])=>d.name===n||d.name.startsWith(n+'::')).flatMap(([,p])=>p));
  return (deckId,noteId)=>{const o=out.get(deckId);return o==='with-me'?o:o?.some(s=>!(s.hidden||[]).includes(noteId))?'by-me':'personal';};}

 function render(body,A){const {h,UI,Sharing}=A,m=A.model(),b=UI.browse,t=A.timing(m),whose=owners(m,Sharing);
  for(const id of b.picked)if(!m.notes.has(id))b.picked.delete(id);if(b.deck&&!m.deckById.has(b.deck))b.deck='';
  const lookOnly=c=>Sharing.is(c.id)&&!Sharing.studyable(c.id),list=h('div',{class:'ak-list',role:'list','aria-label':'Cards found'}),info=h('div',{class:'ak-found'}),bulk=h('div',{class:'ak-bulk',role:'toolbar','aria-label':'With the ticked cards',hidden:true});let rows=[],first=true;

  /* What is asked for. The hard ones are asked for to see the worst of them, so they come in that order. */
  function ask(key,value){b[key]=value;b.twin=null;if(key==='state'&&value==='hard'&&b.sort==='edited')b.sort='forgotten';if(key==='state'&&value!=='hard'&&b.sort==='forgotten')b.sort='edited';marks();find();}
  const input=h('input',{type:'search',value:b.text,placeholder:'Search cards (text, extra, tags, deck)…','aria-label':'Search cards',oninput:e=>{b.text=e.target.value;b.twin=null;find();}});
  const choice=(key,label,options)=>{const s=h('select',{'aria-label':label,onchange:()=>ask(key,s.value)});
   for(const o of options)s.append(o.group?h('optgroup',{label:o.group},...o.of.map(([v,l])=>h('option',{value:v,text:l}))):h('option',{value:o[0],text:o[1]}));return {key,label,s,node:h('label',{class:'ak-choice'},h('span',{text:label}),s)};};
  const mine=m.decks.filter(d=>!d.shared),theirs=m.decks.filter(d=>d.shared),deck=d=>[d.id,d.name],time=[['','Any time'],['today','Today'],['7','Last 7 days'],['30','Last 30 days'],['365','Last 12 months'],['dates','Choose dates…']];
  const choices=[
   choice('deck','Deck',[['','All decks'],...(theirs.length?[{group:'Yours',of:mine.map(deck)},{group:'Shared with you',of:theirs.map(deck)}]:mine.map(deck))]),
   choice('tag','Tag',[['','Any tag'],[K.ANKI_NO_TAG,'No tag'],...K.ankiTags(m.notes.values()).map(x=>[x.tag,x.tag+' ('+x.count+')'])]),
   choice('whose','Personal or shared',[['','All'],['personal','Personal'],['by-me','Shared by me'],['with-me','Shared with me']]),
   choice('state','Study state',[['','Any'],['new','New'],['learning','Learning'],['due','Due today'],['suspended','Suspended'],['hard','Hard: forgotten '+K.ANKI_HARD+'+ times']]),
   choice('added','Date added',time),choice('edited','Last edited',time),
   choice('sort','Order',[['edited','Last edited first'],['edited-old','Edited longest ago first'],['added','Newest first'],['added-old','Oldest first'],['forgotten','Most forgotten first']])];
  const between=(key,label)=>{const day=(end,name)=>h('input',{type:'date',value:b[key+end],'aria-label':label+' '+name,onchange:e=>{b[key+end]=e.target.value;marks();find();}});return h('div',{class:'ak-between'},h('span',{text:label+' from'}),day('From','from'),h('span',{text:'to'}),day('To','to'));};
  const spans={added:between('added','Added'),edited:between('edited','Edited')};
  const clear=h('button',{type:'button',class:'ak-clear',onclick:()=>{const {picked}=b;UI.browse=fresh({picked});UI.render();},text:'Clear filters'});
  const grid=h('div',{class:'ak-filters',id:'ak-filters'},...choices.map(c=>c.node),clear),fold=h('button',{type:'button',class:'ak-fold-filters','aria-controls':'ak-filters',onclick:()=>{band.open=!band.open;marks();}}),active=h('div',{class:'ak-active',role:'group','aria-label':'Filters in use'});
  function marks(){const n=K.ankiBrowseCount(b);for(const c of choices){c.s.value=b[c.key];if(c.s.value!==b[c.key]){b[c.key]='';c.s.value='';}c.node.classList.toggle('ak-on',c.key!=='sort'&&!!b[c.key]);}
   for(const k of ['added','edited'])spans[k].hidden=b[k]!=='dates';clear.disabled=!n&&!b.text&&b.sort==='edited';
   /* Hidden, the filters still in use are said, each with a way out: a list cut short for no reason in sight reads as lost cards. */
   const open=band.open,day=t=>t?new Date(t+'T12:00').toLocaleDateString([],{month:'short',day:'numeric',year:'numeric'}):'…',used=c=>b[c.key]&&c.key!=='sort'&&(b[c.key]!=='dates'||b[c.key+'From']||b[c.key+'To']);
   fold.textContent=open?'Hide filters':'Filters'+(n?' ('+n+')':'');fold.setAttribute('aria-expanded',String(open));fold.classList.toggle('ak-on',!open&&!!n);wrap.dataset.open=open;
   active.replaceChildren(...choices.filter(used).map(c=>{const what=b[c.key]==='dates'?day(b[c.key+'From'])+' to '+day(b[c.key+'To']):c.s.selectedOptions[0].text.replace(/ \(\d+\)$/,'');return h('button',{type:'button',class:'ak-tag','aria-label':'Remove the filter '+c.label+': '+what,onclick:()=>ask(c.key,''),text:c.label+': '+what+' ×'});}));active.hidden=open||!n;}
  const wrap=h('div',{class:'ak-ask'},h('div',{class:'ak-search'},input,fold),active,grid,spans.added,spans.edited);
  body.append(wrap,info,list,bulk);marks();

  /* What was found. */
  const own=r=>!Sharing.is(r.note.id);
  function find(){if(!first)b.shown=PAGE;first=false;rows=K.ankiBrowse(m,b,{now:Date.now(),daysElapsed:t.daysElapsed,whose,lookOnly});
   /* A copy just made stands under the card it came from, whatever the order, until something else is asked. */
   if(b.twin){const at=rows.findIndex(r=>r.note.id===b.twin.id),from=rows.findIndex(r=>r.note.id===b.twin.of);if(at>=0&&from>=0){const [copy]=rows.splice(at,1);rows.splice(rows.findIndex(r=>r.note.id===b.twin.of)+1,0,copy);}}
   draw();}
  function draw(){const cards=rows.reduce((k,r)=>k+r.cards.length,0),can=rows.filter(own),all=can.length&&can.every(r=>b.picked.has(r.note.id));
   info.replaceChildren(h('p',{class:'ak-muted',role:'status',text:rows.length?plural(rows.length,'note')+' · '+plural(cards,'card'):none()}),
    can.length?h('button',{type:'button',onclick:()=>{for(const r of can)if(all)b.picked.delete(r.note.id);else b.picked.add(r.note.id);draw();},text:all?'Untick all':'Tick all '+can.length}):'');
   list.replaceChildren(...rows.slice(0,b.shown).map(row));
   if(rows.length>b.shown)list.append(h('button',{type:'button',class:'ak-more',onclick:()=>{const at=b.shown;b.shown+=PAGE;draw();list.children[at]?.querySelector('.ak-row')?.focus();},text:'Show '+Math.min(PAGE,rows.length-b.shown)+' more of '+rows.length}));
   bar();}
  const none=()=>!m.notes.size?'No cards yet.':b.whose==='by-me'&&!mine.some(d=>Sharing.people(d.id).length)?'You share no deck yet. On Decks, ⚙ beside a deck has Share.':b.whose==='with-me'&&!theirs.length?'No deck is shared with you yet.':'No card fits all of this.';
  function row(r){const {note,cards}=r,id=note.id,friend=!own(r),states=new Map();
   for(const c of cards){const s=lookOnly(c)?'to look at':{suspended:'suspended',new:'new',learning:'learning',due:'due today'}[K.ankiStanding(c,t.daysElapsed)]||'due in '+K.ankiDaysLabel(c.due-t.daysElapsed);states.set(s,(states.get(s)||0)+1);}
   const where=[...new Set(cards.length?cards.map(c=>c.deckId):[note.deckId])].map(d=>m.deckById.get(d)?.name).filter(Boolean).join(', '),picture=note.kind==='occlusion'||/<img\b/i.test((note.text||'')+(note.extra||''));
   const box=h('input',{type:'checkbox',checked:b.picked.has(id),disabled:friend,'aria-label':'Tick this card',title:friend?'A friend’s card: open it to change or copy it':null,onclick:e=>tick(r,box.checked,e.shiftKey)});
   const twin=b.twin?.id===id,node=h('div',{class:'ak-note'+(b.picked.has(id)?' ak-picked':'')+(twin?' ak-twin'+(b.twin.fresh?' ak-twin-new':''):''),role:'listitem'},h('label',{class:'ak-tick'},box),h('div',{class:'ak-note-in'},
    h('button',{type:'button',class:'ak-row',onclick:()=>UI.openEditor(id)},h('span',{class:'ak-row-text',text:(picture?'[image] ':'')+(K.ankiPlainText(note.text||'')||K.ankiPlainText(note.extra||'')).slice(0,140)}),
     h('span',{class:'ak-row-meta ak-muted'},h('strong',{class:'ak-row-deck',text:where||'No deck'}),' · '+[plural(cards.length,'card'),[...states].map(([s,n])=>n>1?n+' '+s:s).join(', '),r.lapses?'forgotten '+(r.lapses===1?'once':r.lapses+' times'):''].filter(Boolean).join(' · ')),h('span',{class:'ak-row-meta'},dates(h,note))),
    h('div',{class:'ak-tags'},...((note.tags||[]).length?note.tags.map(x=>h('button',{type:'button',class:'ak-tag','aria-label':'Show cards tagged '+x,'aria-pressed':String(b.tag.toLowerCase()===x.toLowerCase()),onclick:()=>{const on=b.tag.toLowerCase()===x.toLowerCase();b.tag=on?'':K.ankiTags(m.notes.values()).find(y=>y.tag.toLowerCase()===x.toLowerCase())?.tag||x;marks();find();},text:x})):[h('span',{class:'ak-muted',text:'No tag'})]),twin?h('span',{class:'ak-twin-word',text:'Copy'}):null)),
    friend?null:h('button',{type:'button',class:'ak-dup','aria-label':'Duplicate this card',title:'Duplicate this card',onclick:()=>UI.openEditor(null,{copy:id,row:node})},sheets(),h('span',{text:'Duplicate'})));return node;}
  /* Shift and a click ticks everything from the one ticked before. */
  function tick(r,on,range){const at=rows.indexOf(r),from=range?rows.findIndex(x=>x.note.id===b.last):-1,some=from<0?[r]:rows.slice(Math.min(at,from),Math.max(at,from)+1).filter(own);
   for(const x of some)if(on)b.picked.add(x.note.id);else b.picked.delete(x.note.id);b.last=r.note.id;const active=[...list.children].findIndex(n=>n.contains(document.activeElement));draw();if(active>=0)list.children[active]?.querySelector('input')?.focus({preventScroll:true});}

  /* What the ticked ones can have done to them. */
  function bar(){const n=b.picked.size;bulk.hidden=!n;if(!n)return;const seen=new Set(rows.map(r=>r.note.id)),away=[...b.picked].filter(id=>!seen.has(id)).length;
   bulk.replaceChildren(h('strong',{text:n+' ticked'+(away?' ('+away+' not in this list)':'')}),h('span',{class:'ak-gap'}),h('button',{type:'button',onclick:move,text:'Move'}),h('button',{type:'button',onclick:tag,text:'Add tag'}),h('button',{type:'button',onclick:untag,text:'Remove tag'}),h('button',{type:'button',class:'ak-danger',onclick:remove,text:'Delete'}),h('button',{type:'button','aria-label':'Untick all',title:'Untick all',onclick:()=>{b.picked.clear();draw();},text:'×'}));}
  const picked=()=>[...b.picked].filter(id=>A.model().notes.has(id)&&!Sharing.is(id));
  const send=async size=>{if(size>900&&typeof stage2Sync!=='undefined'&&stage2Sync?.expectBulk)await stage2Sync.expectBulk(size+8,'Several cards changed in Browse');};
  /* Done at once, with a way back for each card that nobody changed since. */
  async function apply(change,text){const keys=Object.keys(change.patch);if(!keys.length){UI.closeEditor();UI.render();UI.toast('Nothing to change: '+text.already);return;}
   await send(keys.length);const stamp=change.patch[keys[0]].modified;A.write(change.patch,[],{now:true});b.picked.clear();UI.closeEditor();UI.render();
   UI.toast(text.done,{label:'Undo',run:async()=>{const now=A.model(),back={};let kept=0;for(const [k,v] of Object.entries(change.before)){const is=k.startsWith('note:')?now.notes.get(k.slice(5)):now.cardsById.get(k.slice(5));if(is?.modified===stamp)back[k]={...v,modified:Math.max(Date.now(),stamp+1)};else kept++;}
    /* A note's own date goes back too: undone, it was not edited. */
    for(const [k,v] of Object.entries(change.before))if(back[k]&&k.startsWith('note:'))back[k].modified=v.modified;
    await send(Object.keys(back).length);A.write(back,[],{now:true});UI.render();UI.toast(kept?'Undone, but for what was changed since.':'Undone.');}});}
  const form=(title,go,label,...fields)=>{const message=h('p',{class:'ak-error',role:'alert'}),run=async()=>{try{await go();}catch(e){message.textContent=e.message||String(e);}};
   const dlg=UI.dialog(title,...fields,message,h('div',{class:'ak-editor-actions'},h('span',{class:'ak-gap'}),h('button',{type:'button',onclick:()=>{UI.closeEditor();UI.render();},text:'Cancel'}),h('button',{type:'button',class:'ak-primary',onclick:run,text:label})));
   dlg.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();run();}});dlg.querySelector('.ak-editor-panel select,.ak-editor-panel input')?.focus();return dlg;};
  function move(){const ids=picked(),s=h('select',{'aria-label':'Deck to move to'});for(const d of A.model().decks.filter(d=>!d.shared))s.append(h('option',{value:d.id,text:d.name}));
   form('Move '+plural(ids.length,'note'),()=>{const to=A.model().deckById.get(s.value),c=K.ankiMoveNotes(A.model(),ids,s.value,Date.now());return apply(c,{done:plural(c.notes,'note')+' moved to '+to.name+'.',already:'they are all in '+to.name+'.'});},'Move',h('label',{},'To deck',s));}
  function tag(){const ids=picked(),inp=h('input',{type:'text','aria-label':'Tags to add',placeholder:'tags, separated by spaces',autocapitalize:'off',list:'ak-known-tags'}),known=h('datalist',{id:'ak-known-tags'},...K.ankiTags(A.model().notes.values()).map(x=>h('option',{value:x.tag})));
   form('Add a tag to '+plural(ids.length,'note'),()=>{const add=inp.value.split(/\s+/).filter(Boolean);if(!add.length)throw Error('Write a tag.');const c=K.ankiTagNotes(A.model(),ids,{add},Date.now());return apply(c,{done:'Tagged '+plural(c.notes,'note')+' '+add.join(' ')+'.',already:'they all have it.'});},'Add',h('label',{},'Tags',inp),known);}
  function untag(){const ids=picked(),count=new Map();for(const id of ids)for(const x of A.model().notes.get(id).tags||[])count.set(x,(count.get(x)||0)+1);
   if(!count.size){UI.toast('None of the ticked cards has a tag.');return;}const boxes=[...count].sort((x,y)=>x[0].localeCompare(y[0])).map(([x,n])=>{const c=h('input',{type:'checkbox',value:x});return {c,node:h('label',{class:'ak-check'},c,h('span',{text:x+' ('+n+')'}))};});
   form('Remove tags from '+plural(ids.length,'note'),()=>{const gone=boxes.filter(x=>x.c.checked).map(x=>x.c.value);if(!gone.length)throw Error('Tick the tags to remove.');const c=K.ankiTagNotes(A.model(),ids,{remove:gone},Date.now());return apply(c,{done:gone.join(' ')+' removed from '+plural(c.notes,'note')+'.',already:'none has it.'});},'Remove',h('div',{class:'ak-checks'},...boxes.map(x=>x.node)));}
  async function remove(){const ids=picked(),now=A.model(),cards=ids.flatMap(id=>now.cardsByNote.get(id)||[]),shared=ids.some(id=>(now.cardsByNote.get(id)||[]).some(c=>whose(c.deckId,id)==='by-me'));
   if(!confirm('Delete '+plural(ids.length,'note')+' and '+(ids.length===1?'its ':'their ')+plural(cards.length,'card')+', with the review history? This cannot be undone.'+(shared?' Some are in a deck you share: your friend loses them too.':'')))return;
   const keys=[...ids.map(id=>'note:'+id),...cards.map(c=>'card:'+c.id)];await send(keys.length);A.write({},keys,{now:true});b.picked.clear();UI.render();UI.toast(plural(ids.length,'note')+' deleted.');}
  find();
  if(b.twin?.fresh){b.twin.fresh=false;const n=list.querySelector('.ak-twin');requestAnimationFrame(()=>n?.scrollIntoView({block:'nearest'}));}}
 return {render,fresh,dates,said};
})();
window.PersonalOSAnkiBrowse=PersonalOSAnkiBrowse;
