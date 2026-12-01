const reviewElement=(tag,attrs={},...children)=>{
  const node=document.createElement(tag);for(const [key,value] of Object.entries(attrs)){if(key.startsWith('on'))node.addEventListener(key.slice(2).toLowerCase(),value);else if(key==='class')node.className=value;else if(key==='text')node.textContent=value;else if(key==='html')node.innerHTML=reviewSafeHTML(value);else if(value!==false&&value!=null)node.setAttribute(key,value===true?'':value);}
  node.append(...children.filter(child=>child!=null));return node;
};
function reviewSafeHTML(html){
  const template=document.createElement('template');template.innerHTML=String(html||'');
  const allowed=new Set('P DIV BR H1 H2 H3 STRONG B EM I U UL OL LI A BLOCKQUOTE TABLE THEAD TBODY TR TH TD HR SPAN'.split(' '));
  function clean(parent){for(const node of [...parent.childNodes]){
    if(node.nodeType===3)continue;
    if(node.nodeType!==1){node.remove();continue;}
    if(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','INPUT','BUTTON','IMG','VIDEO','AUDIO'].includes(node.tagName)){node.remove();continue;}
    clean(node);
    if(!allowed.has(node.tagName)){node.replaceWith(...node.childNodes);continue;}
    const href=node.tagName==='A'?node.getAttribute('href'):null;
    const bold=node.style.fontWeight==='bold'||Number(node.style.fontWeight)>=600,italic=node.style.fontStyle==='italic';
    for(const [active,tag] of [[bold,'strong'],[italic,'em']])if(active){const wrapper=document.createElement(tag);wrapper.append(...node.childNodes);node.append(wrapper);}
    for(const attribute of [...node.attributes])node.removeAttribute(attribute.name);
    if(href&&(/^(https?:\/\/|#review-source=)/i.test(href))){node.setAttribute('href',href);if(!href.startsWith('#')){node.setAttribute('target','_blank');node.setAttribute('rel','noopener noreferrer');}}
  }}clean(template.content);return template.innerHTML;
}
const reviewEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function reviewPlain(html){const div=document.createElement('div');div.innerHTML=reviewSafeHTML(html);for(const node of div.querySelectorAll('br'))node.replaceWith('\n');for(const node of div.querySelectorAll('p,div,h1,h2,h3,li,tr,blockquote'))node.append('\n');return div.textContent.trim();}
function reviewDownload(name,contents,type='text/plain'){const url=URL.createObjectURL(new Blob([contents],{type})),a=reviewElement('a',{href:url,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
class PeriodReviewUI {
  constructor(){this.repository=stage2Repository;this.service=new PeriodReview(this.repository);this.selected=null;this.expected=null;this.dirty=false;this.range=null;this.periodCount=4;this.expanded=new Set();this.writingExpanded=new Set();this.feedSource='all';this.feedPerson='all';this.feedQuery='';this.dateMode='event';this.showUndated=false;this.pinsOnly=false;this.view='reflection';this.supportView='writing';this.closed=false;this.lastCheckpoint=0;}
  button(label,action,attrs={}){return reviewElement('button',{type:'button',text:label,onClick:()=>this.attempt(action),...attrs});}
  attempt(action){try{const result=action();if(result?.catch)result.catch(error=>this.error(error));return result;}catch(error){this.error(error);}}
  error(error){this.notice.textContent=error.message||String(error);this.notice.dataset.error='true';const modals=document.querySelectorAll('.pr-modal');const status=modals[modals.length-1]?.querySelector('.pr-modal-status');if(status)status.textContent=error.message||String(error);}
  message(text){this.notice.textContent=text;delete this.notice.dataset.error;}
  open(){
    // Older UI undo commands contain broad snapshots; retire them before edits here.
    window.dispatchEvent(new CustomEvent('pos:remote-applied'));
    this.dialog=reviewElement('section',{class:'period-review',role:'region','aria-label':'Review journal'});
    const title=reviewElement('div',{class:'pr-title'},reviewElement('div',{},reviewElement('h2',{text:'Review'}),reviewElement('p',{text:'Read what happened. Notice what changed. Write what comes next.'})),this.button('Close',()=>this.close(),{'aria-label':'Close Review'}));
    this.notice=reviewElement('p',{role:'status',class:'pr-notice'});this.saveState=reviewElement('span',{class:'pr-save'});this.retrySave=this.button('Retry local save',async()=>{await this.repository.retry();this.save();await this.repository.flush();this.message('Local changes saved again.');this.status();},{hidden:true});
    this.sidebar=reviewElement('div',{class:'pr-sidebar'});this.main=reviewElement('main',{class:'pr-main','aria-label':'Your review writing',tabindex:'0'});this.support=reviewElement('aside',{class:'pr-support','aria-label':'Supporting writings and evolution',tabindex:'0'});
    const left=reviewElement('section',{class:'pr-left'},this.sidebar,this.main);
    this.supportNav=reviewElement('nav',{class:'pr-support-tabs','aria-label':'Supporting views'});
    const right=reviewElement('section',{class:'pr-right'},this.supportNav,this.support);
    const body=reviewElement('div',{class:'pr-layout'},left,right);
    this.dialog.append(title,this.notice,this.saveState,this.retrySave,body);stage2Workspaces.mount('review',this.dialog,{label:'Review',close:()=>this.close(),deactivate:()=>this.attempt(()=>this.save()),state:()=>({dirty:this.dirty,busy:this.repository.pending,error:!!this.repository.error})});
    
    this.selectListener=()=>{const selection=window.getSelection();if(this.editor&&selection?.rangeCount&&this.editor.contains(selection.anchorNode)&&this.editor.contains(selection.focusNode))this.range=selection.getRangeAt(0).cloneRange();};
    document.addEventListener('selectionchange',this.selectListener);
    this.unloadListener=event=>{if(this.dirty){this.attempt(()=>this.save());if(this.dirty||this.repository.pending){event.preventDefault();event.returnValue='';}}};window.addEventListener('beforeunload',this.unloadListener);
    this.visibilityListener=()=>{if(document.visibilityState==='hidden')this.attempt(()=>this.save());};document.addEventListener('visibilitychange',this.visibilityListener);
    this.unsubscribe=this.repository.subscribe(()=>this.status());
    const list=this.service.list(),draft=list.find(row=>row.status==='draft');
    this.renderSidebar();if(draft)this.select(draft.id);else if(list[0])this.select(list[0].id);else this.empty();this.setView('reflection');this.status();
  }
  status(){
    if(this.closed)return;
    this.saveState.textContent=this.repository.error?'Not saved · '+this.repository.error.message:this.dirty?'Writing…':this.repository.pending?'Saving locally…':'Saved locally · '+(stage2Sync?.status||'Not connected');
    stage2Workspaces?.update();this.saveState.dataset.error=!!this.repository.error;this.retrySave.hidden=!this.repository.error;
    if(this.selected&&!this.dirty){const latest=this.service.get(this.selected);if(latest&&['html','title','periodStart','periodEnd','trashedAt'].some(key=>!GraphCodec.equal(latest[key],this.expected[key])))this.message('This review changed elsewhere. Reopen it from the list to load the latest version. Your current view has been kept.');}
  }
  async close(){try{this.save();}catch(error){this.error(error);}if(this.dirty){if(!confirm('This review has unsaved writing that could not be saved. Discard that unsaved draft and close Review?'))throw Error('Review kept open. Resolve the save error or download your draft.');this.dirty=false;}try{await this.repository.flush();this.checkpointOnLeave();await this.repository.flush();}catch(error){if(!confirm('The local save could not be confirmed. Close Review anyway? Keep this app open and use the recovery controls to protect unsaved data.'))throw Error('Review kept open until local saving is resolved.');}this.closed=true;stage2Session?.set('reviewDraft',null);clearTimeout(this.saveTimer);this.unsubscribe();document.removeEventListener('selectionchange',this.selectListener);document.removeEventListener('visibilitychange',this.visibilityListener);window.removeEventListener('beforeunload',this.unloadListener);this.dialog.remove();periodReviewOpen=null;stage2Workspaces.remove('review');}
  checkpointOnLeave(){if(this.sessionChanged&&this.expected){const row=this.service.get(this.selected);if(row&&GraphCodec.equal(row,this.expected)){this.expected=this.service.put(row,[this.service.checkpoint(row,'End of writing session')]);this.sessionChanged=false;}}}
  setView(view){
    this.view=view;
    if(view==='reflection'){
      if(this.range&&this.editor?.contains(this.range.commonAncestorContainer)){const selection=window.getSelection();selection.removeAllRanges();selection.addRange(this.range);}
      return;
    }
    this.supportScroll=this.supportScroll||{};this.supportScroll[this.supportView]=this.support.scrollTop;
    this.supportView=view;if(this.selected)this.renderSupport();this.support.scrollTop=this.supportScroll[view]||0;
  }
  empty(){this.main.replaceChildren(reviewElement('h3',{text:'Start with a period'}),reviewElement('p',{text:'Create a review, choose the days it covers, then bring your writing and activity history together.'}));this.support.replaceChildren();this.supportNav.replaceChildren();}
  renderSidebar(){
    const picker=reviewElement('select',{'aria-label':'Select review',class:'pr-review-picker'});
    picker.append(reviewElement('option',{value:'',text:'Choose a review',disabled:true,selected:!this.selected}));
    for(const row of this.service.list())picker.append(reviewElement('option',{value:row.id,text:(row.title?row.title+' · ':'')+row.periodStart+' → '+row.periodEnd+' · '+(row.status==='reviewed'?'Reviewed':'Draft'),selected:row.id===this.selected}));
    picker.onchange=()=>{const previous=this.selected;this.attempt(()=>this.select(picker.value));if(this.selected===previous)picker.value=previous||'';};
    this.sidebar.replaceChildren(picker,reviewElement('div',{class:'pr-review-controls'},this.button('New review',()=>this.newReview()),this.button('Find review',()=>this.findReview()),this.button('Import reflections',()=>this.importPast()),this.button('Trash / restore',()=>this.trashList())));
  }
  findReview(){
    const modal=this.modal('Find review'),search=reviewElement('input',{type:'search',placeholder:'Search titles, dates and writing','aria-label':'Search reviews'}),list=reviewElement('div',{class:'pr-review-list'});
    const draw=()=>{list.replaceChildren();for(const row of this.service.list().filter(row=>(row.title+' '+row.text+' '+row.periodStart+' '+row.periodEnd).toLowerCase().includes(search.value.toLowerCase())))list.append(this.button((row.title||row.periodStart+' → '+row.periodEnd)+' · '+row.periodStart+' – '+row.periodEnd,()=>{this.select(row.id);modal.close();}));};search.oninput=draw;modal.content.append(search,list);draw();search.focus();
  }
  newReview(){
    this.save();if(this.dirty)throw Error('Save or download your current draft first.');this.checkpointOnLeave();
    const {start,end}=this.service.defaults();
    const modal=this.modal('New review'),a=reviewElement('input',{type:'date',value:start,'aria-label':'Review start date'}),b=reviewElement('input',{type:'date',value:end,'aria-label':'Review end date'});
    modal.content.append(reviewElement('p',{text:'The default ends yesterday. Adjust the period if needed. Your first review starts seven days back; later reviews start after your last completed period.'}),reviewElement('label',{},'Start ',a),reviewElement('label',{},'End ',b),this.button('Create review',()=>{const row=this.service.create(a.value,b.value);modal.close();this.select(row.id);}));
  }
  modal(title){const dialog=reviewElement('dialog',{class:'pr-modal','aria-label':title}),content=reviewElement('div');dialog.append(reviewElement('h3',{text:title}),reviewElement('p',{class:'pr-modal-status',role:'status'}),content,this.button('Close',()=>dialog.close()));dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();return {content,dialog,close:()=>dialog.close()};}
  select(id){
    this.save();if(this.dirty)throw Error('Save or download your draft before switching reviews.');this.checkpointOnLeave();const row=this.service.get(id);if(!row||row.trashedAt)throw Error('This review is in the trash. Restore it first.');
    this.selected=id;this.expected=row;this.sessionChanged=false;this.range=null;this.baseAtSession=structuredClone(row);this.message('');this.renderSidebar();this.renderEditor();this.renderSupport();this.main.scrollTop=0;this.support.scrollTop=0;this.status();
  }
  renderEditor(){
    const row=this.expected,previousScroll=this.main.scrollTop;this.main.replaceChildren();
    const title=reviewElement('input',{type:'text',value:row.title||'',placeholder:'Give this review a title (optional)','aria-label':'Review title',class:'pr-document-title'});
    title.oninput=()=>this.changed();this.titleInput=title;
    this.periodLabel=reviewElement('p',{class:'pr-period',text:row.periodStart+' → '+row.periodEnd+' · '+PeriodReview.days(row.periodStart,row.periodEnd)+' days'+(row.periodEnd===PeriodReview.today()?' · today is partial':'')});
    const actions=reviewElement('div',{class:'pr-actions'},this.button('Change dates',()=>this.changeDates()),this.button(row.status==='reviewed'?'Reviewed ✓':'Mark reviewed',()=>this.complete(),{disabled:row.status==='reviewed'}),this.button('Recovery history',()=>this.history()),this.button('Export',()=>this.exportReview()),this.button('Move to trash',()=>this.trash()));
    const meta=reviewElement('small',{text:(row.originalWrittenOn?'Originally dated '+row.originalWrittenOn+' · Imported '+new Date(row.importedAt).toLocaleDateString()+' · ':'')+'Started '+new Date(row.createdAt).toLocaleString()+' · Last edited '+new Date(row.updatedAt).toLocaleString()});
    const toolbar=reviewWritingToolbar(this);
    this.editor=reviewElement('div',{class:'pr-editor',contenteditable:'true',role:'textbox','aria-label':'Reflection writing','aria-multiline':'true',spellcheck:'true','data-todo-place':'goals-v1|reflections/#'+row.id,html:row.html||'<p><br></p>'});
    PersonalOSTodoBoxes.attach(this.editor,()=>this.changed());this.editor.oninput=()=>this.changed();this.editor.onblur=()=>{if(this.dirty)this.attempt(()=>this.save());};
    this.editor.addEventListener('beforeinput',event=>{if(/^(delete|insert)/.test(event.inputType||'')&&(window.getSelection()?.toString().length||0)>80)this.attempt(()=>{this.save();const row=this.service.get(this.selected);if(row&&GraphCodec.equal(row,this.expected))this.service.put(row,[this.service.checkpoint(row,'Before replacing selected text')]);});});
    this.editor.addEventListener('paste',event=>{event.preventDefault();const html=event.clipboardData?.getData('text/html'),text=event.clipboardData?.getData('text/plain')||'';this.exec('insertHTML',html?reviewSafeHTML(html):text.split(/\r?\n/).map(line=>'<p>'+reviewEscape(line||' ')+'</p>').join(''));});
    this.editor.addEventListener('drop',event=>event.preventDefault());
    this.editor.addEventListener('keydown',event=>{if(event.key==='Tab'){event.preventDefault();this.exec(event.shiftKey?'outdent':'indent');}});
    this.editor.addEventListener('click',event=>{const link=event.target.closest('a');if(link?.getAttribute('href')?.startsWith('#review-source=')){event.preventDefault();this.openSourceById(decodeURIComponent(link.getAttribute('href').slice(15)));}});
    this.main.append(title,this.periodLabel,meta,actions,toolbar,this.editor,reviewElement('p',{class:'pr-help',text:'Autosaved while you write. Switch views to read your notes or insert evidence. Only Mark reviewed advances the next period.'}));this.main.scrollTop=previousScroll;
    this.editorVersion=row.html;this.sessionBaselineHTML=row.html;
  }
  changed(){this.dirty=true;stage2Session?.rememberReview(this);clearTimeout(this.saveTimer);this.saveTimer=setTimeout(()=>(typeof requestIdleCallback==='function'?requestIdleCallback(()=>this.attempt(()=>this.save()),{timeout:1500}):this.attempt(()=>this.save())),2000);this.status();}
  save(){
    if(!this.dirty||!this.editor||!this.selected)return;
    clearTimeout(this.saveTimer);
    const html=reviewSafeHTML(this.editor.innerHTML),title=this.titleInput.value.trim();
    if(html===this.expected.html&&title===this.expected.title){this.dirty=false;this.status();return;}
    const checkpoint=!this.sessionChanged||Date.now()-this.lastCheckpoint>300000;
    const titleChanged=title!==this.expected.title;
    const next=this.service.update(this.selected,{html,text:reviewPlain(html),title},this.expected,{checkpoint,reason:this.sessionChanged?'Writing checkpoint':'Before writing session'});
    this.expected=next;this.dirty=false;this.sessionChanged=true;if(checkpoint)this.lastCheckpoint=Date.now();if(titleChanged)this.renderSidebar();this.status();
  }
  exec(command,value=null){
    const mainScroll=this.main.scrollTop,supportScroll=this.support.scrollTop;
    // Focusing a contenteditable can scroll to its start and replace its selection.
    // Capture the insertion range first, then focus without moving either pane.
    const target=this.range&&this.editor.contains(this.range.commonAncestorContainer)?this.range.cloneRange():null;
    this.view='reflection';this.editor.focus({preventScroll:true});const selection=window.getSelection();
    if(target){selection.removeAllRanges();selection.addRange(target);}else if(!selection.rangeCount||!this.editor.contains(selection.anchorNode)){const range=document.createRange();range.selectNodeContents(this.editor);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}
    document.execCommand(command,false,value);this.selectListener();this.changed();
    this.main.scrollTop=mainScroll;this.support.scrollTop=supportScroll;
  }
  changeDates(){this.save();const row=this.expected,modal=this.modal('Change review period'),a=reviewElement('input',{type:'date',value:row.periodStart,'aria-label':'New start date'}),b=reviewElement('input',{type:'date',value:row.periodEnd,'aria-label':'New end date'});modal.content.append(reviewElement('label',{},'Start ',a),reviewElement('label',{},'End ',b),reviewElement('p',{text:'Changing dates makes this a draft and clears its statistics snapshot. Other reviews keep their dates.'}),this.button('Apply dates',()=>{this.expected=this.service.update(row.id,{periodStart:a.value,periodEnd:b.value,status:'draft',statsSnapshot:null,completedAt:null},this.expected,{checkpoint:true,reason:'Before changing dates'});modal.close();this.select(row.id);}));}
  complete(){this.save();this.expected=this.service.complete(this.selected,this.expected);this.message('Reviewed. Statistics saved as a snapshot. You can still edit this writing.');this.renderEditor();this.renderSidebar();this.renderSupport();}
  refresh(){this.save();if(!confirm('Replace this review’s saved statistics with figures from the current logs? Its previous snapshot remains in recovery history.'))return;this.expected=this.service.refresh(this.selected,this.expected);this.renderSupport();this.message('Statistics snapshot refreshed.');}
  trash(){this.save();if(!confirm('Move this review to trash? You can restore it later.'))return;this.expected=this.service.update(this.selected,{trashedAt:new Date().toISOString()},this.expected,{checkpoint:true,reason:'Before trash'});this.selected=null;this.expected=null;this.sessionChanged=false;this.renderSidebar();this.empty();}
  trashList(){const modal=this.modal('Trashed reviews'),rows=this.service.list(true).filter(row=>row.trashedAt);if(!rows.length)modal.content.append(reviewElement('p',{text:'No trashed reviews.'}));for(const row of rows)modal.content.append(reviewElement('p',{},row.periodStart+' → '+row.periodEnd+' ',this.button('Restore review',()=>{this.service.update(row.id,{trashedAt:null},row);modal.close();this.select(row.id);})));}
  history(){
    this.save();const modal=this.modal('Recovery history'),versions=this.service.versions(this.selected);
    modal.content.append(reviewElement('p',{text:'Checkpoints are saved before a writing session, periodically while writing, and before major changes. Restoring writing keeps your current dates and statistics. Your current writing is checkpointed first.'}));
    if(!versions.length)modal.content.append(reviewElement('p',{text:'Start writing to create a recovery checkpoint.'}));
    for(const version of versions){const details=reviewElement('details',{},reviewElement('summary',{text:new Date(version.createdAt).toLocaleString()+' · '+version.reason}),reviewElement('pre',{text:version.text||'(Empty writing)'}));details.append(this.button('Restore this writing',()=>{this.expected=this.service.recover(this.selected,version.id,this.expected);modal.close();this.renderEditor();this.message('Writing restored.');}),this.button('Download this version',()=>reviewDownload('review-version-'+version.createdAt.slice(0,10)+'.json',JSON.stringify(version,null,2),'application/json')));modal.content.append(details);}
  }
  exportReview(){
    // A draft download remains possible even when the database rejects a save.
    const row={...this.expected,html:reviewSafeHTML(this.editor.innerHTML),text:reviewPlain(this.editor.innerHTML),title:this.titleInput.value};
    const modal=this.modal('Export review');modal.content.append(this.button('Download formatted HTML',()=>reviewDownload('review-'+row.periodStart+'-'+row.periodEnd+'.html','<!doctype html><meta charset="utf-8"><title>'+reviewEscape(row.title||'Review')+'</title><h1>'+reviewEscape(row.periodStart+' → '+row.periodEnd)+'</h1>'+row.html,'text/html')),this.button('Download text',()=>reviewDownload('review-'+row.periodEnd+'.txt',row.periodStart+' → '+row.periodEnd+'\n\n'+row.text)),this.button('Download review and recovery JSON',()=>reviewDownload('review-'+row.periodEnd+'.json',JSON.stringify({format:'personal-os-period-review-v1',review:row,versions:this.service.versions(row.id)},null,2),'application/json')));
    if(this.dirty)modal.content.append(this.button('Preserve draft as recovery version',()=>{this.service.preserveDraft(row.id,row.html,row.text);this.dirty=false;this.expected=this.service.get(row.id);modal.close();this.select(row.id);this.message('Draft preserved in recovery history. The latest saved document is now open.');}));
  }
  renderSupport(){
    if(!this.selected){this.supportNav.replaceChildren();return;}const previousScroll=this.support.scrollTop;this.support.replaceChildren();this.support.dataset.view=this.supportView;
    this.supportNav.replaceChildren(this.button('Writings',()=>this.setView('writing'),{'aria-pressed':this.supportView==='writing'?'true':'false'}),this.button('Evolution',()=>this.setView('evolution'),{'aria-pressed':this.supportView==='evolution'?'true':'false'}));
    if(this.supportView==='writing')this.renderWriting();else this.renderEvolution();this.support.scrollTop=previousScroll;
  }
  writings(){const data=this.repository.snapshot();return PeriodReview.writing(data,stage2Hooks.records(data,this.repository.info().id),this.selected);}
  renderWriting(){
    const all=this.writings(),controls=reviewElement('div',{class:'pr-feed-controls'});
    const select=(label,options,value,onchange)=>{const node=reviewElement('select',{'aria-label':label});for(const [key,text] of options)node.append(reviewElement('option',{value:key,text,selected:key===value}));node.onchange=()=>{onchange(node.value);draw();};return reviewElement('label',{},label+' ',node);};
    const search=reviewElement('input',{type:'search',value:this.feedQuery,placeholder:'Search all writing in this period','aria-label':'Search period writing'});
    const feed=reviewElement('div',{class:'pr-feed'});
    search.oninput=()=>{this.feedQuery=search.value;draw();};
    controls.append(search,select('Source',[['all','All sources'],...[...new Set(all.map(row=>row.source))].sort().map(value=>[value,value])],this.feedSource,value=>this.feedSource=value),select('Person',[['all','All people'],...[...new Set(all.map(row=>row.person).filter(Boolean))].sort().map(value=>[value,value])],this.feedPerson,value=>this.feedPerson=value),select('Dates',[['event','Event / passage date'],['created','Created during period'],['updated','Updated during period']],this.dateMode,value=>this.dateMode=value));
    const undated=reviewElement('input',{type:'checkbox',checked:this.showUndated,'aria-label':'Include undated writing'});undated.onchange=()=>{this.showUndated=undated.checked;draw();};controls.append(reviewElement('label',{},undated,' Include undated writing'));
    this.support.append(reviewElement('h3',{text:'Writing from this period'}),this.button('Refresh writing',()=>this.renderSupport()),controls,reviewElement('p',{class:'pr-help',text:'Dates come from the event, dated passages, or writing timestamps. Writing is grouped by activity or person. Expand a name to read its passages together. Older notes without dates are listed as undated. Source edits change the original note.'}),feed);
    const draw=()=>{
      const review=this.service.get(this.selected)||this.expected,start=review.periodStart,end=review.periodEnd;
      const rows=all.filter(row=>{const date=this.dateMode==='event'?row.date:row[this.dateMode],last=this.dateMode==='event'?(row.endDate||date):date;return (date?date<=end&&last>=start:this.showUndated)&&(this.feedSource==='all'||row.source===this.feedSource)&&(this.feedPerson==='all'||row.person===this.feedPerson)&&(row.text+' '+row.label).toLowerCase().includes(this.feedQuery.toLowerCase());});
      const groups=PeriodReview.groupWriting(rows);
      feed.replaceChildren(reviewElement('p',{text:groups.length+' entries · '+rows.length+' passages · '+all.filter(row=>!row.date).length+' undated passages available'}));
      if(!rows.length)feed.append(reviewElement('p',{text:'No matching writing. Try another date mode or include undated writing.'}));
      for(const group of groups){
        const dates=group.rows.map(row=>row[this.dateMode==='event'?'date':this.dateMode]).filter(Boolean).sort(),range=dates.length?(dates[0]===dates.at(-1)?dates[0]:dates[0]+' – '+dates.at(-1)):'';
        const undatedCount=group.rows.filter(row=>!row[this.dateMode==='event'?'date':this.dateMode]).length;
        const section=reviewElement('details',{class:'pr-writing-group',open:this.writingExpanded.has(group.key)},reviewElement('summary',{},reviewElement('strong',{text:group.label}),reviewElement('small',{text:[group.path,group.rows.length+' passage'+(group.rows.length===1?'':'s'),range,undatedCount?undatedCount+' undated':''].filter(Boolean).join(' · ')})));
        section.ontoggle=()=>{if(section.isConnected){if(section.open)this.writingExpanded.add(group.key);else this.writingExpanded.delete(group.key);}};
        for(const row of group.rows){const details=reviewElement('details',{class:'pr-passage'},reviewElement('summary',{},reviewElement('small',{text:(row[this.dateMode==='event'?'date':this.dateMode]||'Undated')+' · '+row.source}),reviewElement('span',{text:row.text.slice(0,170)+(row.text.length>170?'…':'')})),reviewElement('p',{class:'pr-source-text',text:row.text}));details.append(this.button('Open original',()=>this.openSource(row)),this.button('Quote in reflection',()=>this.quote(row)));section.append(details);}
        feed.append(section);
      }
    };draw();
  }
  quote(row){this.exec('insertHTML','<blockquote><p>'+reviewEscape(row.text).replace(/\n/g,'<br>')+'</p><p><a href="#review-source='+encodeURIComponent(row.id)+'">'+reviewEscape(row.source+' · '+row.label+' · '+(row.date||'Undated'))+'</a></p></blockquote><p><br></p>');this.message('Quotation inserted. Its text stays as quoted; its source link opens the current original.');}
  openSourceById(id){const row=this.writings().find(row=>row.id===id);if(!row)throw Error('This source is no longer available. The quotation remains preserved.');this.openSource(row);}
  openSource(row){
    this.save();if(row.entityType==='activity'&&row.field==='longNote'){stage2OpenActivityNotes(row.recordId);return;}if(row.entityType==='reflection'){const doc=this.service.get(row.recordId);if(doc){if(doc.trashedAt)throw Error('This review is in trash. Restore it to open it.');this.select(doc.id);this.setView('reflection');return;}}
    const data=this.repository.snapshot(),original=stage2Hooks.records(data,this.repository.info().id).find(record=>record.entityType===row.entityType&&record.id===row.recordId);if(!original)throw Error('This original record was deleted.');
    const payload=row.subIndex!=null?(row.subId?original.payload.find(item=>item?.id===row.subId):original.payload[row.subIndex]):original.payload;
    const value=payload?.[row.field];if(typeof value!=='string')throw Error('This source must be edited in its original screen.');
    const modal=this.modal('Original · '+row.label),input=reviewElement('textarea',{rows:'14','aria-label':'Original writing'});input.value=value;
    modal.content.append(reviewElement('p',{text:'This edits the original '+row.source.toLowerCase()+'. For accumulated notes, the full original is shown so all dated passages stay together.'}),input,this.button('Save original',()=>{
      const snapshot=this.repository.snapshot(),fresh=stage2Hooks.records(snapshot,this.repository.info().id).find(record=>record.entityType===row.entityType&&record.id===row.recordId);
      const freshPayload=row.subIndex!=null?(row.subId?fresh?.payload.find(item=>item?.id===row.subId):fresh?.payload[row.subIndex]):fresh?.payload;
      if(!fresh||freshPayload?.[row.field]!==value)throw Error('The original changed elsewhere. Close this editor and reopen it before saving.');
      const collection=structuredClone(snapshot[fresh.source.key]);let target=collection;for(const part of fresh.source.path)target=target[part];if(row.subIndex!=null)target=row.subId?target.find(item=>item?.id===row.subId):target[row.subIndex];target[row.field]=input.value;if(!Array.isArray(target))target.updatedAt=new Date().toISOString();
      this.repository.commit({[fresh.source.key]:collection});modal.close();this.renderSupport();this.message('Original writing updated. Existing quotations were kept unchanged.');
    }));
  }
  renderEvolution(){
    const row=this.service.get(this.selected)||this.expected,periods=this.service.periods(row,this.periodCount),current=periods.at(-1).stats;
    const count=reviewElement('select',{'aria-label':'Number of review periods'});for(const n of [2,4,8,12])count.append(reviewElement('option',{value:n,text:n+' periods',selected:n===this.periodCount}));count.onchange=()=>{this.periodCount=Number(count.value);this.renderSupport();};
    const pinned=reviewElement('input',{type:'checkbox',checked:this.pinsOnly,'aria-label':'Show pinned activities only'});pinned.onchange=()=>{this.pinsOnly=pinned.checked;this.renderSupport();};
    const controls=reviewElement('div',{class:'pr-actions'},count,reviewElement('label',{},pinned,' Pinned only'),this.button('Expand all',()=>{for(const item of current.rows)this.expanded.add(item.id);this.renderSupport();}),this.button('Collapse',()=>{this.expanded.clear();this.renderSupport();}));
    this.support.append(reviewElement('h3',{text:'Evolution of daily averages'}),controls,reviewElement('p',{class:'pr-help',text:'Total recorded minutes ÷ calendar days. Pending entries are excluded. Days with records are not necessarily fully logged. Historical columns use their saved snapshots.'}));
    if(row.statsSnapshot?.origin==='reconstructed-on-import')this.support.append(reviewElement('p',{class:'pr-help',text:'These statistics were reconstructed from your logs at import. The figures reported in the original writing remain unchanged.'}));
    if(row.statsSnapshot)this.support.append(reviewElement('p',{text:'Snapshot saved '+new Date(row.statsSnapshot.capturedAt).toLocaleString()}),this.button('Refresh saved statistics',()=>this.refresh()));
    const coverage=reviewElement('details',{},reviewElement('summary',{text:'Logging coverage and totals'}));for(const period of periods){const stats=period.stats;coverage.append(reviewElement('p',{text:stats.start+' – '+stats.end+': '+stats.days+' days; '+stats.loggedDays+' with records; '+PeriodReview.duration(stats.recordedMinutes)+' recorded; '+stats.pendingEntries+' pending; '+stats.invalidEntries+' invalid durations; '+stats.overfullDays+' days over 24 recorded hours.'+(stats.todayPartial?' Includes a partial day.':'')+(period.frozen?' Saved snapshot.':' Live figures.')}));}this.support.append(coverage);
    const table=reviewElement('table',{class:'pr-stats-table'}),head=reviewElement('tr',{},reviewElement('th',{text:'Activity'}));for(const period of periods)head.append(reviewElement('th',{text:period.stats.start+' → '+period.stats.end+'\n'+period.stats.days+' days'+(period.frozen?' · saved':' · live')}));head.append(reviewElement('th',{text:'Latest change'}));table.append(reviewElement('thead',{},head));
    const body=reviewElement('tbody'),merged=new Map();for(const period of periods)for(const item of period.stats.rows)merged.set(item.id,item);
    const children=new Set([...merged.values()].map(item=>item.parentId)),pinIds=new Set(row.pinnedIds||[]);
    const items=[...merged.values()].sort((a,b)=>a.path.join(' › ').localeCompare(b.path.join(' › ')));
    for(const item of items){
      if(this.pinsOnly&&!pinIds.has(item.id))continue;
      if(!this.pinsOnly){let parent=item.parentId,visible=true;const seen=new Set();while(parent&&!seen.has(parent)){seen.add(parent);if(!this.expanded.has(parent)){visible=false;break;}parent=merged.get(parent)?.parentId;}if(!visible)continue;}
      const tr=reviewElement('tr'),name=reviewElement('td'),label=reviewElement('div',{class:'pr-activity-name'});label.style.paddingLeft=Math.min(item.depth,8)*10+'px';
      if(children.has(item.id))label.append(this.button(this.expanded.has(item.id)?'−':'+',()=>{this.expanded.has(item.id)?this.expanded.delete(item.id):this.expanded.add(item.id);this.renderSupport();},{'aria-label':'Expand '+item.label}));
      const pin=reviewElement('input',{type:'checkbox',checked:pinIds.has(item.id),'aria-label':'Pin '+item.path.join(' › ')});pin.onchange=()=>this.attempt(()=>{this.save();const pins=new Set(this.expected.pinnedIds||[]);pin.checked?pins.add(item.id):pins.delete(item.id);this.expected=this.service.update(this.selected,{pinnedIds:[...pins]},this.expected);this.renderSupport();});
      label.append(pin,this.button(item.label,()=>this.chart(item,periods)));name.append(label);tr.append(name);
      const values=periods.map(period=>period.stats.rows.find(value=>value.id===item.id)?.averageMin??null);
      for(const value of values)tr.append(reviewElement('td',{text:value==null?'—':PeriodReview.duration(value)+'/day'}));
      const a=values.at(-1),b=values.at(-2),change=a!=null&&b!=null?a-b:null;
      tr.append(reviewElement('td',{text:change==null?'—':(change>0?'+':'')+PeriodReview.duration(change)+'/day'}));body.append(tr);
    }
    table.append(body);this.support.append(reviewElement('div',{class:'pr-table-scroll'},table),this.button('Insert table in reflection',()=>{this.exec('insertHTML',this.evolutionHTML(periods,items.filter(item=>pinIds.size?pinIds.has(item.id):item.depth===0)));this.message('A fixed copy of the comparison table was inserted.');}));
    if(this.pinsOnly&&!pinIds.size)this.support.append(reviewElement('p',{text:'No pinned activities yet. Uncheck Pinned only, then tick activities to pin them.'}));
  }
  evolutionHTML(periods,items){return '<p>Daily averages · captured '+reviewEscape(new Date().toLocaleString())+'</p><table><thead><tr><th>Activity</th>'+periods.map(period=>'<th>'+period.stats.start+' – '+period.stats.end+' ('+period.stats.days+' days)</th>').join('')+'</tr></thead><tbody>'+items.map(item=>'<tr><td>'+reviewEscape(item.path.join(' › '))+'</td>'+periods.map(period=>{const value=period.stats.rows.find(row=>row.id===item.id);return '<td>'+(value?PeriodReview.duration(value.averageMin)+'/day':'—')+'</td>';}).join('')+'</tr>').join('')+'</tbody></table><p><br></p>';}
  chart(item,periods){
    const modal=this.modal(item.path.join(' › ')),values=periods.map(period=>period.stats.rows.find(row=>row.id===item.id)?.averageMin??null),finite=values.filter(value=>value!=null),max=Math.max(1,...finite);
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 400 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','Daily average trend for '+item.label);svg.style.width='100%';
    const points=values.map((value,index)=>value==null?null:[30+index*340/Math.max(1,values.length-1),150-value/max*120]);
    let previous=null;for(const point of points){if(point&&previous){const line=document.createElementNS(svg.namespaceURI,'line');for(const [key,value] of Object.entries({x1:previous[0],y1:previous[1],x2:point[0],y2:point[1],stroke:'#1D9E75','stroke-width':3}))line.setAttribute(key,value);svg.append(line);}if(point){const circle=document.createElementNS(svg.namespaceURI,'circle');circle.setAttribute('cx',point[0]);circle.setAttribute('cy',point[1]);circle.setAttribute('r',5);circle.setAttribute('fill','#1D9E75');svg.append(circle);}previous=point;}
    modal.content.append(svg);periods.forEach((period,index)=>modal.content.append(reviewElement('p',{text:period.stats.start+' → '+period.stats.end+' ('+period.stats.days+' days): '+(values[index]==null?'Not present':PeriodReview.duration(values[index])+'/day')})));
    modal.content.append(this.button('Insert evolution sequence',()=>{modal.close();this.exec('insertHTML','<p><strong>'+reviewEscape(item.path.join(' › '))+':</strong> '+values.map(value=>value==null?'—':PeriodReview.duration(value)+'/day').join(' → ')+' ('+periods.map(period=>period.stats.start+'–'+period.stats.end).join('; ')+')</p><p><br></p>');}));
  }
}
let periodReviewOpen=null;
function stage2OpenReview(){if(periodReviewOpen){stage2Workspaces.select('review');return;}try{periodReviewOpen=new PeriodReviewUI();periodReviewOpen.open();}catch(error){periodReviewOpen=null;alert(error.message);}}
