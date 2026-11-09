/* Data files are loaded by the user into their signed-in local workspace.
 * Personal writing is never embedded into the distributable public HTML. */
PeriodReviewUI.prototype.importPast=function(){
  this.save();if(this.dirty)throw Error('Save or download your current draft before importing.');this.checkpointOnLeave();
  const modal=this.modal('Import past reflections'),input=reviewElement('input',{type:'file',accept:'.json,application/json','aria-label':'Past reflections file'}),preview=reviewElement('div');
  modal.content.append(reviewElement('p',{text:'Load a prepared reflection file, read each preview, and confirm the periods. This adds pages to this workspace; existing records are kept.'}),input,preview);
  input.onchange=()=>this.attempt(async()=>{
    const file=input.files[0];if(!file)return;if(file.size>2097152)throw Error('Choose a reflection import file smaller than 2 MiB.');
    const pack=JSON.parse(await file.text());
    if(pack.format!=='personal-os-past-reflections-v1'||!Array.isArray(pack.entries)||!pack.entries.length||pack.entries.length>50)throw Error('This is not a supported past-reflections file.');
    preview.replaceChildren();const proposed=[];
    preview.append(reviewElement('p',{text:'The writing dates come from your original notes. Suggested end dates follow the day-before-writing default; check that they match what you actually reviewed. The first start date is left blank because the notes do not establish it.'}));
    for(const entry of pack.entries){
      if(typeof entry.sourceDate!=='string'||!PeriodReview.valid(entry.sourceDate)||typeof entry.html!=='string'||typeof entry.sourceMarkdown!=='string'||typeof entry.sourceKey!=='string')throw Error('A reflection has missing source information.');
      // Verify identity against the original Markdown, not editable preview dates.
      const digest=await SyncCoordinator.hash(entry.sourceDate+'\n'+entry.sourceMarkdown);
      if(digest!==entry.sourceKey||await SyncCoordinator.hash(entry.html)!==entry.htmlChecksum)throw Error('A source checksum does not match. The file was not imported.');
      const existing=(this.service.goals().reflections||[]).some(row=>row.importSource===entry.sourceKey||row.id==='review-import-'+entry.sourceKey);
      const start=reviewElement('input',{type:'date',value:entry.suggestedStart||'','aria-label':'Period start for '+entry.sourceDate,disabled:existing}),end=reviewElement('input',{type:'date',value:entry.suggestedEnd||PeriodReview.add(entry.sourceDate,-1),'aria-label':'Period end for '+entry.sourceDate,disabled:existing});
      const details=reviewElement('details',{},reviewElement('summary',{text:'Read original writing'}),reviewElement('div',{class:'pr-import-writing',html:entry.html}));
      const section=reviewElement('section',{class:'pr-import-entry'},reviewElement('h4',{text:'Written '+entry.sourceDate+(existing?' · already imported':'' )}),reviewElement('label',{},'Period starts ',start),reviewElement('label',{},'Period ends ',end),details);
      preview.append(section);proposed.push({entry,start,end,existing});
    }
    preview.append(reviewElement('p',{text:'Your reported averages stay in the writing exactly as recorded. Evolution statistics will be reconstructed from the activity logs currently in this workspace, using the dates you confirm. They may differ from the reported figures.'}));
    const confirmed=reviewElement('input',{type:'checkbox','aria-label':'I checked the review periods'});preview.append(reviewElement('label',{},confirmed,' I checked the review periods.'));
    const save=this.button('Import reflections',async()=>{
      if(!confirmed.checked)throw Error('Check the periods and tick the confirmation first.');
      const selected=proposed.map(({entry,start,end})=>({...entry,periodStart:start.value,periodEnd:end.value,html:reviewSafeHTML(entry.html),text:reviewPlain(entry.html)}));
      const result=this.service.importPast(selected);save.disabled=true;await this.repository.flush();modal.close();this.renderSidebar();
      if(result.ids[0])this.select(result.ids[0]);
      this.message(result.imported+' reflections imported; '+result.skipped+' already imported and left unchanged. Original writing dates and source text were preserved.');
    });preview.append(save);
  });
};
