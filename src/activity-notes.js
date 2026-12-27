/* Rich writing belongs to one logged activity, alongside its quick note. */
class ActivityNotes {
  // `key` is the day the caller last saw the activity in: that day is read alone (one day copied,
  // not the workspace), and every day is scanned only when the activity is no longer there.
  static locate(repository,id,key){
    if(key){const rows=repository.read(key);if(Array.isArray(rows)){const at=rows.findIndex(row=>row.id===id);if(at>=0&&rows.findIndex((row,i)=>i>at&&row.id===id)<0)return {key,index:at,row:rows[at]};}}
    const matches=[];for(const [key,rows] of Object.entries(repository.snapshot()))if(key.startsWith('log:')&&Array.isArray(rows))for(const [index,row] of rows.entries())if(row.id===id)matches.push({key,index,row});
    if(matches.length!==1)throw Error(matches.length?'This activity identity is ambiguous. Reopen the activity before writing.':'This activity was deleted. Download your draft to keep it.');
    return matches[0];
  }
  static history(repository,current){
    const history=[];
    for(const [key,rows] of Object.entries(repository.snapshot())){
      if(!key.startsWith('log:')||key>current.key||!Array.isArray(rows))continue;
      for(const [index,row] of rows.entries()){
        if(row.id===current.row.id||row.activityId!==current.row.activityId||(key===current.key&&index>=current.index))continue;
        if(row.note?.trim()||row.longNote?.text?.trim()||row.longNote?.html)history.push({key,index,row});
      }
    }
    return history.sort((a,b)=>b.key.localeCompare(a.key)||b.index-a.index);
  }
  // On a person's entry (Relationships) this writing is also its relationship note (v0.9.131): its plain
  // text is saved as the entry's `relationshipNote` and its dated block in the person's log, in the same
  // commit, so the two never part. Saved even when the long notes are unchanged, if the note is not them yet.
  static save(repository,id,html,expected,key){
    const current=this.locate(repository,id,key),previous=current.row.longNote||null;
    if(!GraphCodec.equal(previous,expected))throw Error('These long notes changed elsewhere. Your draft is still here. Download it, then load the saved version before continuing.');
    const safe=reviewSafeHTML(html),text=reviewPlain(safe),rows=repository.read(current.key);
    const person=RelationshipEntryNotes.person(repository,current.row.activityId)?RelationshipEntryNotes.plan(repository,{key:current.key,rows,index:current.index,row:current.row,date:current.key.slice(4)},text):null;
    const same=safe===(previous?.html||'')&&text===(previous?.text||'');
    if(same&&!person)return previous;
    const now=new Date().toISOString(),next=same?previous:{html:safe,text,createdAt:previous?.createdAt||now,updatedAt:now};
    const fields={longNote:next,...person?.fields,updatedAt:now};
    rows[current.index]={...current.row,...fields};
    repository.commit({[current.key]:rows,...(person?{'node-notes':person.notes}:{})});
    // Ctrl+Z in the day puts back a day as it was: what is written here must be in those copies too (v0.9.159).
    // The person's log is kept whole by its own undo, which would take this note out of it: that one starts over.
    window.dispatchEvent(new CustomEvent('pos:notes-saved',{detail:{id,fields}}));if(person)stage2ClearGlobalUndo();
    return next;
  }
  // The day's undo and redo copies (one day's entries, or every day's) with an entry's notes as just saved.
  static carry(stack,{id,fields}){
    const rows=list=>Array.isArray(list)&&list.some(row=>row.id===id)?list.map(row=>row.id===id?{...row,...structuredClone(fields)}:row):list;
    for(const step of stack){if(step.type==='entries')step.entries=rows(step.entries);else if(step.type==='entries-all')step.allEntries=Object.fromEntries(Object.entries(step.allEntries||{}).map(([day,list])=>[day,rows(list)]));}
  }
}
function reviewWritingToolbar(owner){
  const toolbar=reviewElement('div',{class:'pr-toolbar',role:'toolbar','aria-label':'Writing format'});
  for(const [label,command,value] of [['Bold','bold'],['Italic','italic'],['Heading','formatBlock','h2'],['Quote','formatBlock','blockquote'],['Paragraph','formatBlock','p'],['Bullets','insertUnorderedList'],['Numbered list','insertOrderedList'],['Indent','indent'],['Outdent','outdent'],['Undo','undo'],['Redo','redo']]){const button=owner.button(label,()=>owner.exec(command,value));button.onmousedown=event=>event.preventDefault();toolbar.append(button);}
  const link=owner.button('Link',()=>{const url=prompt('Paste an https:// or http:// link');if(url){if(!/^https?:\/\//i.test(url))throw Error('Use a complete http:// or https:// link.');owner.exec('createLink',url);}});link.onmousedown=event=>event.preventDefault();toolbar.append(link);return toolbar;
}
class ActivityNoteEditor {
  constructor(id,place=null){this.id=id;this.place=place;this.repository=stage2Repository;this.workspace=this.repository.info().id;this.dirty=false;this.closed=false;this.range=null;}
  button(label,action,attrs={}){return reviewElement('button',{type:'button',text:label,onClick:()=>this.attempt(action),...attrs});}
  attempt(action){try{const result=action();if(result?.catch)result.catch(error=>this.error(error));return result;}catch(error){this.error(error);}}
  error(error){this.notice.textContent=error.message||String(error);this.notice.dataset.error='true';this.status();}
  sameWorkspace(){if(this.repository.info().id!==this.workspace)throw Error('The workspace changed. Download this draft before closing.');}
  open(){
    this.sameWorkspace();const current=ActivityNotes.locate(this.repository,this.id),{key,row}=current;this.key=key;this.expected=structuredClone(row.longNote||null);
    this.dialog=reviewElement('dialog',{class:'period-review activity-note-editor','aria-label':'Activity notes editor'});
    const header=reviewElement('div',{class:'pr-title'},reviewElement('div',{},reviewElement('h2',{text:'Activity notes'}),this.about=reviewElement('p'),this.personLine=reviewElement('p',{class:'an-person'})),reviewElement('div',{class:'an-head-actions'},this.notesButton=this.button('Notes',()=>this.toggleNotes(),{'aria-expanded':'false',title:'Search your notes beside this writing'}),this.button('Close',()=>this.close(),{'aria-label':'Close activity editor'})));
    this.heading(current);
    this.notice=reviewElement('p',{class:'pr-notice',role:'status'});this.saveState=reviewElement('span',{class:'pr-save',role:'status'});
    this.retry=this.button('Retry local save',async()=>{await this.repository.retry();this.save();await this.repository.flush();this.notice.textContent='';this.status();},{hidden:true});
    this.loadSaved=this.button('Load saved version',()=>{if(this.dirty&&!confirm('Replace this editor draft with the saved long notes? Download the draft first if you want to keep it.'))return;this.sameWorkspace();this.load(ActivityNotes.locate(this.repository,this.id).row.longNote||null);this.notice.textContent='';},{hidden:true});
    this.discard=this.button('Close without saving',()=>{if(confirm('Close and discard this unsaved editor draft? Download notes first if you want to keep it.'))this.dispose();},{hidden:true});
    const actions=reviewElement('div',{class:'an-actions'},this.button('Download notes',()=>this.download()),this.retry,this.loadSaved,this.discard);
    const body=reviewElement('div',{class:'an-body'});
    if(row.calendarInfo&&typeof row.calendarInfo==='object')body.append(this.calendarBlock(row.calendarInfo));
    if(row.note)body.append(reviewElement('details',{class:'an-quick'},reviewElement('summary',{text:'Quick note'}),reviewElement('p',{class:'pr-source-text',text:row.note})));
    this.editor=reviewElement('div',{class:'pr-editor',contenteditable:'true',role:'textbox','aria-label':'Activity long notes','aria-multiline':'true',spellcheck:'true','data-todo-place':key+'|#'+this.id+'/longNote'});
    this.load(this.expected);PersonalOSTodoBoxes.attach(this.editor,()=>this.changed());this.editor.oninput=()=>this.changed();this.editor.onblur=()=>{if(this.dirty)this.attempt(()=>this.save());};
    this.editor.onpaste=event=>{event.preventDefault();const html=event.clipboardData?.getData('text/html'),text=event.clipboardData?.getData('text/plain')||'';this.exec('insertHTML',html?reviewSafeHTML(html):text.split(/\r?\n/).map(line=>'<p>'+reviewEscape(line||' ')+'</p>').join(''));};
    this.editor.onkeydown=event=>{if(event.key==='Tab'){event.preventDefault();this.exec(event.shiftKey?'outdent':'indent');}if((event.ctrlKey||event.metaKey)&&event.key==='s'){event.preventDefault();this.attempt(()=>this.save());}};
    body.append(this.editor);this.dialog.append(header,this.notice,this.saveState,actions,reviewWritingToolbar(this),reviewElement('div',{class:'an-split'},body,this.notesPanel()));document.body.append(this.dialog);
    // Not modal (v0.9.159): the day behind stays usable; note-window.js moves and resizes it.
    this.dialog.show();this.window=Stage2NoteWindow.attach(this.dialog,header,this.place);
    if(!matchMedia('(max-width:650px)').matches&&(()=>{try{return localStorage.getItem('pos:activity-notes-panel')==='1';}catch{return false;}})())this.toggleNotes(true,false);
    // Escape in the window closes it, as when it was modal; Escape in the day is the day's.
    this.dialog.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;event.preventDefault();event.stopPropagation();this.attempt(()=>this.close());});
    this.selectListener=()=>{const selection=window.getSelection();if(selection?.rangeCount&&this.editor.contains(selection.anchorNode)&&this.editor.contains(selection.focusNode))this.range=selection.getRangeAt(0).cloneRange();};document.addEventListener('selectionchange',this.selectListener);
    this.unloadListener=event=>{this.attempt(()=>this.save());if(this.dirty||this.repository.pending){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',this.unloadListener);
    this.visibilityListener=()=>{if(document.visibilityState==='hidden')this.attempt(()=>this.save());};document.addEventListener('visibilitychange',this.visibilityListener);
    this.unsubscribe=this.repository.subscribe((store,change)=>this.status(!Array.isArray(change?.changed)||change.changed.includes(this.key)));this.unsubscribeSync=stage2Sync?.subscribe(()=>this.status(false));this.status();this.editor.focus({preventScroll:true});Stage2NoteWindow.reveal(this.id);
  }
  // Which entry this is. The day can change it while the window is open: its activity, its time, its day.
  heading({key,row}){
    const node=PeriodReview.taxonomy({taxonomy:this.repository.read('taxonomy')}).map.get(row.activityId),label=node?.path.join(' › ')||row.activityId;
    this.person=node?.bucket==='rel'?node:null;
    this.about.textContent=label+' · '+key.slice(4)+(row.startTime?' · '+row.startTime:'');
    this.personLine.hidden=!this.person;this.personLine.textContent=this.person?'Kept with this entry and in '+this.person.label+'’s dated notes.':'';
    this.editor?.setAttribute('data-todo-place',key+'|#'+this.id+'/longNote');
  }
  // A calendar event's details (v0.9.153), above the notes and read-only, as the calendar last said them
  // (Spirit keeps them on the entry): where to join, where, who, and the invite's text. They are the
  // calendar's, not the owner's writing, so a person's ⤢ stays red until something is written.
  // Text only: links become links (http and https), nothing else in it becomes markup.
  calendarBlock(info){
    const linked=text=>{const out=[],re=/https?:\/\/[^\s<>"'\])]+/gi;let at=0;
      for(const m of String(text||'').matchAll(re)){const url=m[0].replace(/[.,;:!?]+$/,'');out.push(String(text).slice(at,m.index),reviewElement('a',{href:url,target:'_blank',rel:'noopener noreferrer',text:url}));at=m.index+url.length;}
      out.push(String(text||'').slice(at));return out.filter(x=>x!=='');};
    const who=p=>p?.name&&p?.email?`${p.name} (${p.email})`:p?.name||p?.email||'';
    const names=Array.isArray(info.calendars)?info.calendars.filter(Boolean):[];
    const section=reviewElement('section',{class:'an-calendar','aria-label':'From the calendar'},
      reviewElement('div',{class:'an-cal-head'},reviewElement('strong',{text:'From the calendar'}),names.length?reviewElement('span',{text:names.join(' + ')}):null));
    const join=info.join?.url&&/^https:\/\//i.test(info.join.url)?info.join:null;
    if(join)section.append(reviewElement('a',{class:'an-cal-join',href:join.url,target:'_blank',rel:'noopener noreferrer',text:'Join '+(join.service||'the meeting')}));
    const line=(label,value)=>{if(value)section.append(reviewElement('p',{class:'an-cal-line'},reviewElement('b',{text:label+' '}),...linked(value)));};
    if(info.location&&info.location!==join?.url)line('Where',info.location);
    line('Organizer',who(info.organizer));
    const people=Array.isArray(info.attendees)?info.attendees:[],count=Math.max(people.length,+info.attendeeCount||0);
    if(count){const said={accepted:'yes',declined:'no',tentative:'maybe','needs-action':'no answer yet'},yes=people.filter(a=>a.status==='accepted').length;
      section.append(reviewElement('details',{class:'an-cal-people'},reviewElement('summary',{text:`${count} ${count===1?'person':'people'} invited${yes?` · ${yes} said yes`:''}`}),
        reviewElement('ul',{},...people.map(a=>reviewElement('li',{text:who(a)+(said[a.status]?' · '+said[a.status]:'')})),count>people.length?reviewElement('li',{text:`and ${count-people.length} more`}):null)));}
    line('Link',info.url);
    if(info.description)section.append(reviewElement('div',{class:'an-cal-desc'},...linked(info.description)));
    return section;
  }
  // Notes beside the writing (v0.9.115): a side panel, closed by default and opened from the header (a
  // sheet over the editor on a phone). An empty search lists this activity's past notes; words search
  // every writing Review reads (any date), to read in place. Built when opened, never on a keystroke
  // in the editor. Escape in the panel closes it. Open or closed is remembered on a laptop.
  notesPanel(){
    const search=reviewElement('input',{type:'search',placeholder:'Search all notes','aria-label':'Search all notes'}),list=reviewElement('div',{class:'an-notes-list'});
    this.notes=reviewElement('aside',{class:'an-notes','aria-label':'Notes',hidden:true},search,list);
    const page=(items,draw)=>{let index=0;const more=this.button('Show more',()=>next());const next=()=>{more.remove();for(const item of items.slice(index,index+15))list.append(draw(item));index+=15;if(index<items.length)list.append(more);};next();};
    const writing=(html,text)=>{const node=reviewElement('div',{class:'pr-source-text'});if(html){node.innerHTML=reviewSafeHTML(html);PersonalOSTodoBoxes.decorate(node);}else node.textContent=text||'';return node;};
    const past=()=>{
      const current=ActivityNotes.locate(this.repository,this.id,this.key);
      if(this.person){
        // A person (v0.9.131): their whole log, the earlier entries with what was written in them, each block once.
        const items=RelationshipEntryNotes.history(this.repository,current);
        list.append(reviewElement('h3',{text:'Past notes about '+this.person.label}));
        if(!items.length){list.append(reviewElement('p',{text:'Nothing written about '+this.person.label+' before this.'}));return;}
        page(items,item=>{const card=reviewElement('article',{class:'an-history-entry'},reviewElement('h3',{text:item.date?item.date+(item.time?' · '+item.time:''):'Undated'}));
          if(item.kind==='log'){card.append(writing(null,item.text));return card;}
          if(item.row.note?.trim())card.append(reviewElement('p',{class:'pr-source-text',text:item.row.note}));if(item.relationship)card.append(writing(null,item.relationship));if(item.row.longNote)card.append(writing(item.row.longNote.html,item.row.longNote.text));return card;});
        return;
      }
      const rows=ActivityNotes.history(this.repository,current);
      list.append(reviewElement('h3',{text:'Past notes for this activity'}));
      if(!rows.length){list.append(reviewElement('p',{text:'No earlier notes for this activity.'}));return;}
      page(rows,({key,row})=>{const item=reviewElement('article',{class:'an-history-entry'},reviewElement('h3',{text:key.slice(4)+(row.startTime?' · '+row.startTime:'')}));
        if(row.note?.trim())item.append(reviewElement('p',{class:'pr-source-text',text:row.note}));if(row.longNote)item.append(writing(row.longNote.html,row.longNote.text));return item;});
    };
    const found=words=>{
      if(!this.index){const data=this.repository.snapshot();this.index=PeriodReview.writing(data,stage2Hooks.records(data,this.repository.info().id),this.id).map(row=>({row,haystack:(row.text+' '+row.label).toLowerCase()})).sort((a,b)=>(b.row.date||'').localeCompare(a.row.date||''));}
      const rows=this.index.filter(({haystack})=>words.every(word=>haystack.includes(word))).map(({row})=>row);
      list.append(reviewElement('p',{class:'pr-help',text:rows.length?rows.length+' note'+(rows.length===1?'':'s'):'No note matches.'}));
      page(rows,row=>reviewElement('details',{class:'pr-passage'},reviewElement('summary',{},reviewElement('small',{text:[row.date||'Undated',row.source,row.label].join(' · ')}),reviewElement('span',{text:row.text.slice(0,170)+(row.text.length>170?'…':'')})),
        row.field==='longNote'?writing(row.original?.html,row.text):writing(null,row.text)));
    };
    this.drawNotes=()=>this.attempt(()=>{this.sameWorkspace();list.replaceChildren();const words=search.value.toLowerCase().split(/\s+/).filter(Boolean);if(words.length)found(words);else past();});
    search.oninput=()=>this.drawNotes();
    this.notes.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();this.toggleNotes(false);}});
    return this.notes;
  }
  toggleNotes(open=this.notes.hidden,focus=true){
    this.notes.hidden=!open;this.dialog.dataset.notes=open?'open':'';this.notesButton.setAttribute('aria-expanded',String(open));
    if(!matchMedia('(max-width:650px)').matches)try{localStorage.setItem('pos:activity-notes-panel',open?'1':'0');}catch{}
    if(open){this.index=null;this.drawNotes();if(focus)this.notes.querySelector('input').focus();}else if(focus)this.editor.focus({preventScroll:true});
  }
  // On a person's entry, a relationship note written with the 📝 before v0.9.131 that is not yet part of the
  // long notes is shown first, then the long notes: one writing, saved as such on the first change.
  load(doc){this.expected=structuredClone(doc);const paragraph=text=>'<p>'+reviewEscape(text).replace(/\n/g,'<br>')+'</p>',own=doc?.html||(doc?.text?paragraph(doc.text):'');
    const joined=this.person?RelationshipEntryNotes.unjoined(this.repository,RelationshipEntryNotes.find(this.repository,this.id,this.key)||{row:{}}):'';
    this.editor.innerHTML=reviewSafeHTML((joined?paragraph(joined.trim()):'')+own||'<p><br></p>');PersonalOSTodoBoxes.decorate(this.editor,{editable:true});this.dirty=false;this.range=null;clearTimeout(this.timer);}
  // A save runs 2 s after typing pauses (and on blur, hide and close), in idle time, so no keystroke waits on it.
  // A keystroke only marks the draft and updates the label; the draft copy for recovery is written by
  // the session a moment later, and nothing here copies the workspace (v0.9.111).
  changed(){this.dirty=true;stage2Session?.rememberActivity(this);clearTimeout(this.timer);this.timer=setTimeout(()=>ActivityNoteEditor.idle(()=>this.attempt(()=>this.save())),2000);this.status(false);}
  static idle(fn){if(typeof requestIdleCallback==='function')requestIdleCallback(()=>fn(),{timeout:1500});else setTimeout(fn,0);}
  save(){
    if(!this.dirty)return;this.sameWorkspace();clearTimeout(this.timer);
    // Commits emit synchronously. Suppress incoming-note detection until the new baseline is set.
    this.saving=true;try{this.expected=ActivityNotes.save(this.repository,this.id,this.editor.innerHTML,this.expected,this.key);this.dirty=false;this.notice.textContent='';delete this.notice.dataset.error;}finally{this.saving=false;this.status();}
  }
  // `check` compares the stored long notes with what this editor last loaded or saved. It is skipped
  // for keystrokes and sync-status events, and when the activity's day has not changed since the last
  // comparison (repository.ref is an opaque token that changes exactly when the stored day does).
  status(check=true){
    if(this.closed||!this.saveState)return;
    this.saveState.textContent=this.repository.error?'Not saved · '+this.repository.error.message:this.dirty?'Unsaved writing…':this.repository.pending?'Saving locally…':'Saved locally · '+(stage2Sync?.status||'Not connected');
    this.saveState.dataset.error=!!this.repository.error;this.retry.hidden=!this.repository.error;
    this.discard.hidden=!this.dirty&&!this.repository.error;
    if(this.saving||!check)return;
    if(this.repository.info().id===this.workspace&&this.checkedRef!==undefined&&this.repository.ref(this.key)===this.checkedRef&&this.checkedExpected===this.expected)return;
    try{this.sameWorkspace();const current=ActivityNotes.locate(this.repository,this.id,this.key);this.key=current.key;this.checkedRef=this.repository.ref(this.key);this.checkedExpected=this.expected;this.heading(current);
      // Removed in the day, then put back (Undo): the writing goes on, and what was not saved is saved.
      if(this.lost){this.lost=false;this.notice.textContent='';delete this.notice.dataset.error;if(this.dirty)this.changed();}
      const latest=current.row.longNote||null;if(!GraphCodec.equal(latest,this.expected)){
      if(this.dirty){this.notice.textContent='These long notes changed elsewhere. Your draft is still here. Download it, then load the saved version.';this.notice.dataset.error='true';this.loadSaved.hidden=false;}
      else{this.load(latest);this.notice.textContent='Loaded updated notes from this activity.';this.loadSaved.hidden=true;}
    }else this.loadSaved.hidden=true;}catch(error){this.lost=true;this.notice.textContent=error.message;this.notice.dataset.error='true';}
  }
  exec(command,value=null){
    const scroller=this.editor.closest('.an-body'),scroll=scroller.scrollTop,target=this.range&&this.editor.contains(this.range.commonAncestorContainer)?this.range.cloneRange():null;
    this.editor.focus({preventScroll:true});const selection=window.getSelection();if(target){selection.removeAllRanges();selection.addRange(target);}else if(!selection.rangeCount||!this.editor.contains(selection.anchorNode)){const range=document.createRange();range.selectNodeContents(this.editor);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}
    document.execCommand(command,false,value);this.selectListener();this.changed();scroller.scrollTop=scroll;
  }
  download(){reviewDownload('activity-notes-'+this.id.replace(/[^a-z0-9_-]/gi,'_')+'.html','<!doctype html><meta charset="utf-8"><title>Activity notes</title><article>'+reviewSafeHTML(this.editor.innerHTML)+'</article>','text/html');}
  async close(){
    this.save();if(this.dirty)throw Error('Save or download your draft before closing.');await this.repository.flush();
    this.dispose();
  }
  dispose(){
    this.closed=true;this.window?.detach();stage2Session?.set('activity',null);clearTimeout(this.timer);this.unsubscribe?.();this.unsubscribeSync?.();document.removeEventListener('selectionchange',this.selectListener);document.removeEventListener('visibilitychange',this.visibilityListener);window.removeEventListener('beforeunload',this.unloadListener);this.dialog.close();this.dialog.remove();activityNoteOpen=null;
    if(periodReviewOpen)periodReviewOpen.renderSupport();setTimeout(()=>window.PersonalOSWriting?.check(),0);
  }
}
let activityNoteOpen=null;
/* One window (v0.9.159): another entry's ⤢ saves what is written and takes the window over, where it is. When the
   save is refused, the writing stays and says why. */
function stage2OpenActivityNotes(id){
 let place=null;const open=activityNoteOpen;
 if(open){
  if(open.id===id){open.editor.focus();return;}
  try{ActivityNotes.locate(stage2Repository,id);}catch(error){alert(error.message);return;}
  open.attempt(()=>open.save());if(open.dirty){open.editor.focus();return;}
  place=open.window?.place();open.dispose();
 }
 const editor=new ActivityNoteEditor(id,place);try{editor.open();activityNoteOpen=editor;if(!stage2Session?.restoring)stage2Session?.rememberActivity(editor);}catch(error){editor.window?.detach();editor.dialog?.remove();alert(error.message);}}
/* On the row it is a small ⤢ at the end of the note line (v0.9.127), solid when long notes are written. On a
   person's row (Relationships) it is where the notes about them are written, and red until something is
   (v0.9.131, in place of the 📝 that said "Notes needed"); a note written with the 📝 before counts. */
function Stage2ActivityNoteButton({entry,label,person}){const has=!!entry.longNote?.text?.trim(),needed=!!person&&!has&&!entry.noted;return g.createElement('button',{type:'button',className:'pos-activity-notes'+(has||person&&entry.noted?' has-notes':'')+(needed?' needs-notes':''),
 title:needed?'Notes needed: write about '+label:person?'Notes about '+label+': open them':(has?'Long notes written: open them':'Write long notes')+' for '+label,'aria-label':needed?'Open editor · notes needed about '+label:person?'Open editor · notes about '+label:has?'Open editor · long notes for '+label:'Open editor for long notes on '+label,
 onClick:event=>{event.stopPropagation();stage2OpenActivityNotes(entry.id);},onKeyDown:event=>event.stopPropagation()},'⤢');}
