/* Relationship writing belongs to the occurrence; the person log remains a readable aggregate.
   Since v0.9.130 a person's entry has one writing, its long notes (the ⤢): their plain text is its
   relationship note (`relationshipNote`), kept as the entry's dated block "[day HH:MM]" in the person's
   log (`node-notes`), which Taxonomy, Review and Spirit read. The row's 📝 and its panel are gone. */
class RelationshipEntryNotes {
 /* The person an activity is (a node of the Relationships bucket), or null. Reads the taxonomy alone. */
 static person(repository,activityId){const node=activityId?PeriodReview.taxonomy({taxonomy:repository.read('taxonomy')}).map.get(activityId):null;return node?.bucket==='rel'?node:null;}
 /* `key` is a day the entry is likely in: read alone first, and the workspace is scanned only when it is not there. */
 static find(repository,id,key){if(key){const rows=repository.read(key);if(Array.isArray(rows)){const index=rows.findIndex(row=>row.id===id);if(index>=0)return {key,rows,index,row:rows[index],date:key.slice(4)};}}
  for(const [key,rows] of Object.entries(repository.snapshot()))if(key.startsWith('log:')&&Array.isArray(rows)){const index=rows.findIndex(row=>row.id===id);if(index>=0)return {key,rows,index,row:rows[index],date:key.slice(4)};}return null;}
 static time(repository,found){const start=repository.read('settings')?.dayStart||'06:30';try{return found.row.startTime||be(Se(found.rows,start).find(item=>item.entry.id===found.row.id)?.startMin??ye(start));}catch{return found.row.startTime||'';}}
 static sections(text){const pattern=/^\[(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?\][ \t]*\r?\n/gm,matches=[...String(text||'').matchAll(pattern)];return matches.map((match,i)=>({date:match[1],time:match[2]||'',start:match.index,end:matches[i+1]?.index??text.length,text:text.slice(match.index+match[0].length,matches[i+1]?.index??text.length).trim(),block:text.slice(match.index,matches[i+1]?.index??text.length).trim()}));}
 static legacy(repository,found){if(!found.row.noted)return null;const log=repository.read('node-notes')?.[found.row.activityId]?.text||'',sections=this.sections(log).filter(s=>s.date===found.date),time=this.time(repository,found),exact=sections.filter(s=>s.time===time),occurrences=found.rows.filter(row=>row.activityId===found.row.activityId&&row.noted);if(exact.length===1&&occurrences.filter(row=>this.time(repository,{...found,row})===time).length===1)return exact[0];if(sections.length===1&&occurrences.length===1&&occurrences[0].id===found.row.id)return sections[0];return null;}
 static textOf(repository,found){if(!found)return '';if(Object.hasOwn(found.row,'relationshipNote'))return found.row.relationshipNote||'';return this.legacy(repository,found)?.text||'';}
 static text(repository,id){return this.textOf(repository,this.find(repository,id));}
 static draftText(repository,date,id){const draft=stage2Session?.form(date,id),values=draft?.values;if(values&&Object.hasOwn(values,'personNote')&&(values.relationshipNotesVersion===1||values.personNote!==''))return values.personNote;return id?this.text(repository,id):'';}
 static same(a,b){return String(a||'').replace(/\s+/g,' ').trim()===String(b||'').replace(/\s+/g,' ').trim();}
 /* A relationship note written with the 📝 before v0.9.130 and not yet part of the entry's long notes, or ''.
    The editor shows it first, above the long notes, and the first save makes them one writing. */
 static unjoined(repository,found){const text=this.textOf(repository,found);return text.trim()&&!this.same(text,found.row.longNote?.text)?text:'';}
 static replaceBlock(text,block,replacement){if(!block)return {text,changed:false};const at=text.indexOf(block);if(at<0||text.indexOf(block,at+block.length)>=0)return {text,changed:false};const boundaryBefore=at===0||text[at-1]==='\n',end=at+block.length,boundaryAfter=end===text.length||text[end]==='\n';if(!boundaryBefore||!boundaryAfter)return {text,changed:false};return {text:(text.slice(0,at)+replacement+text.slice(end)).replace(/\n{3,}/g,'\n\n').trim(),changed:true};}
 /* What writing `value` as this entry's relationship note changes, without committing it: the row's own
    fields and the whole node-notes, or null when nothing would change. The entry's block replaces the one
    it wrote before (or the old block found for it), in the person it now belongs to. */
 static plan(repository,found,value,{recoverLegacy=true}={}){const id=found.row.id,beforeNotes=repository.read('node-notes')||{},text=String(value??'').trim(),notes=structuredClone(beforeNotes),now=new Date().toISOString(),time=this.time(repository,found),header='['+found.date+(time?' '+time:'')+']',newBlock=text?header+'\n'+text:'',ref=found.row.relationshipLogRef,owned=ref?.entryId===id?ref:null,legacy=recoverLegacy&&!Object.hasOwn(found.row,'relationshipNote')?this.legacy(repository,found):null,oldPerson=owned?.personId||found.row.activityId,oldBlock=owned?.block||legacy?.block||'',old=notes[oldPerson]||{},current=notes[found.row.activityId]||{};
  let target=String(current.text||'');if(oldPerson===found.row.activityId){const replaced=this.replaceBlock(target,oldBlock,newBlock);target=replaced.changed?replaced.text:[target,newBlock].filter(Boolean).join('\n\n');}else{const removed=this.replaceBlock(String(old.text||''),oldBlock,'');if(removed.changed)notes[oldPerson]={...old,text:removed.text,updatedAt:now};target=[target,newBlock].filter(Boolean).join('\n\n');}
  const nextRef={entryId:id,personId:found.row.activityId,block:newBlock};if(found.row.relationshipNote===text&&GraphCodec.equal(found.row.relationshipLogRef,nextRef)&&target===String(current.text||''))return null;
  notes[found.row.activityId]={...current,text:target,updatedAt:now};return {fields:{relationshipNote:text,relationshipLogRef:nextRef,noted:!!text},notes};}
 static saveNew(repository,id,value){return this.save(repository,id,value,{recoverLegacy:false});}
 static save(repository,id,value,{recoverLegacy=true}={}){const found=this.find(repository,id);if(!found)throw Error('This relationship entry no longer exists. Keep your draft.');if(!this.person(repository,found.row.activityId))return;
  const beforeRows=structuredClone(repository.read(found.key)),beforeNotes=repository.read('node-notes')||{},plan=this.plan(repository,found,value,{recoverLegacy});if(!plan)return;
  const rows=structuredClone(beforeRows);rows[found.index]={...rows[found.index],...plan.fields};repository.commit({[found.key]:rows,'node-notes':plan.notes});on.push({label:'Relationship note',undo:()=>repository.commit({[found.key]:structuredClone(beforeRows),'node-notes':structuredClone(beforeNotes)}),redo:()=>repository.commit({[found.key]:structuredClone(rows),'node-notes':structuredClone(plan.notes)})});
 }
 static applyEdit(repository,id,value){if(value!==undefined)this.save(repository,id,value);}
 static remember(date,id,text){stage2Session?.rememberForm(date,id,{...(stage2Session.form(date,id)?.values||{}),personNote:text,relationshipNotesVersion:1});}
 static finishDraft(date,id){const session=stage2Session,draft=session?.form(date,id),found=this.find(stage2Repository,id);if(draft&&found){draft.receipt={ids:[id],rows:[structuredClone(found.row)]};session.write();}stage2Repository.flush().then(()=>{if(session?.valid()&&session.form(date,id)===draft)session.discardForm(date,id);}).catch(()=>{});}
 /* The block an entry has in its person's log: the one it wrote, else the old one found for it, else ''. */
 static blockOf(repository,found){const ref=found.row.relationshipLogRef;if(ref?.entryId===found.row.id&&ref.personId===found.row.activityId)return ref.block||'';return !Object.hasOwn(found.row,'relationshipNote')&&found.row.noted?this.legacy(repository,found)?.block||'':'';}
 /* Everything written about this entry's person before it, for the editor's Notes panel, newest first:
    the earlier entries of the person (quick note, and the writing: a relationship note not yet joined
    first, then the long notes), and every dated block of the person's log that is no entry's (written
    in Taxonomy, Spirit's quick notes, old notes whose entry is not known) dated on or before this one.
    A block that is an entry's is shown with that entry only, and this entry's own block not at all.
    The log's undated text, before its first dated block, comes first. */
 static history(repository,current){const data=repository.snapshot(),person=current.row.activityId,log=String(data['node-notes']?.[person]?.text||''),sections=this.sections(log),own=new Set(),entries=[];
  const view={read:key=>data[key]??null};
  for(const [key,rows] of Object.entries(data)){if(!key.startsWith('log:')||!Array.isArray(rows))continue;
   for(const [index,row] of rows.entries()){if(row?.activityId!==person)continue;const found={key,rows,index,row,date:key.slice(4)},block=this.blockOf(view,found);if(block)own.add(block.trim());
    if(row.id===current.row.id||key>current.key||(key===current.key&&index>=current.index))continue;
    const relationship=this.unjoined(view,found);if(row.note?.trim()||row.longNote?.text?.trim()||row.longNote?.html||relationship)entries.push({kind:'entry',date:key.slice(4),time:this.time(view,found),order:index,row,relationship});}}
  const blocks=sections.filter(s=>s.text&&!own.has(s.block)&&s.date<=current.key.slice(4)).map((s,i)=>({kind:'log',date:s.date,time:s.time,order:-1-i,text:s.text}));
  const items=[...entries,...blocks].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||'')||b.order-a.order);
  const undated=(sections.length?log.slice(0,sections[0].start):log).trim();return undated?[{kind:'log',date:'',time:'',text:undated},...items]:items;}
 /* Blocks of a person's log that repeat an entry's long notes (one writing since v0.9.130), and the block
    of the entry being written: "person|day|text", so a list of all writing shows each once. */
 static mirrored(data,currentId=null){const out=new Set();for(const [key,rows] of Object.entries(data||{})){if(!key.startsWith('log:')||!Array.isArray(rows))continue;
  for(const row of rows){const ref=row?.relationshipLogRef;if(!ref?.block||ref.entryId!==row.id)continue;const body=ref.block.replace(/^\[[^\]\n]*\][ \t]*\r?\n/,'');if(row.id===currentId||this.same(body,row.longNote?.text))out.add(ref.personId+'|'+key.slice(4)+'|'+body.replace(/\s+/g,' ').trim());}}
  return out;}
}
