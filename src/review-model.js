/* Period Review v1. Kept as independently synced reflection records, with
 * independent recovery checkpoints. Historical statistics never recalculate
 * unless the user explicitly refreshes them. Dates are civil dates, not hours. */
class PeriodReview {
  static kind='period-review-v1';
  static versionKind='period-review-version-v1';
  static today(now=new Date()){return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');}
  static valid(date){return /^\d{4}-\d{2}-\d{2}$/.test(date||'')&&!isNaN(Date.parse(date+'T12:00:00Z'))&&new Date(date+'T12:00:00Z').toISOString().slice(0,10)===date;}
  static add(date,n){return new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
  static days(start,end){if(!this.valid(start)||!this.valid(end)||start>end)throw Error('Choose a valid start and end date.');return Math.round((Date.parse(end+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000)+1;}
  static dateOf(value){if(!value||isNaN(Date.parse(value)))return null;return this.today(new Date(value));}
  static duration(minutes){const value=Math.round(minutes||0),abs=Math.abs(value),hours=Math.floor(abs/60),remaining=abs%60;return (value<0?'−':'')+(hours?hours+'h':'')+(remaining?(hours?' ':'')+remaining+'m':!hours?'0m':'');}
  static taxonomy(data){const map=new Map(),rows=[];function walk(nodes,parent=null,path=[],bucket=null){for(const node of nodes||[]){const row={id:node.id,label:node.label||node.name||node.id,parentId:parent,depth:path.length,path:[...path,node.label||node.id],bucket:node.bucket||bucket};map.set(row.id,row);rows.push(row);walk(node.children,node.id,row.path,row.bucket);}}walk(data.taxonomy||[]);return {map,rows};}
  static stats(data,start,end,now=new Date()){
    const days=this.days(start,end);if(days>3660)throw Error('Choose a period of ten years or less.');
    const {map,rows}=this.taxonomy(data),totals=new Map();let loggedDays=0,recordedMinutes=0,pendingEntries=0,invalidEntries=0,overfullDays=0;
    for(let date=start;date<=end;date=this.add(date,1)){
      let sum=0,validCount=0;
      for(const entry of data['log:'+date]||[]){
        if(entry.pending){pendingEntries++;continue;}
        if(typeof entry.durationMin!=='number'||!Number.isFinite(entry.durationMin)||entry.durationMin<0){invalidEntries++;continue;}
        validCount++;sum+=entry.durationMin;
        let id=entry.activityId,seen=new Set();
        if(!map.has(id)){const row={id,label:'Unknown activity · '+id,parentId:null,depth:0,path:[id],bucket:'unknown'};map.set(id,row);rows.push(row);}
        while(id&&!seen.has(id)){seen.add(id);totals.set(id,(totals.get(id)||0)+entry.durationMin);id=map.get(id)?.parentId;}
      }
      if(validCount)loggedDays++;if(sum>1440)overfullDays++;recordedMinutes+=sum;
    }
    return {start,end,days,capturedAt:now.toISOString(),todayPartial:end>=this.today(now),loggedDays,recordedMinutes,pendingEntries,invalidEntries,overfullDays,
      rows:rows.map(row=>({...row,totalMin:totals.get(row.id)||0,averageMin:(totals.get(row.id)||0)/days}))};
  }
  constructor(repository){this.repository=repository;this.workspaceId=repository.info().id;}
  assertWorkspace(){if(this.repository.info().id!==this.workspaceId)throw Error('The workspace changed. Close Review and open it again.');}
  goals(){this.assertWorkspace();return this.repository.read('goals-v1')||{compass:{title:'',description:'',timeline:[]},nodes:[],reflections:[]};}
  list(includeTrash=false){return (this.goals().reflections||[]).filter(row=>row.kind===PeriodReview.kind&&(includeTrash||!row.trashedAt)).sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd)||b.createdAt.localeCompare(a.createdAt));}
  get(id){return (this.goals().reflections||[]).find(row=>row.id===id&&row.kind===PeriodReview.kind);}
  versions(id){return (this.goals().reflections||[]).filter(row=>row.kind===PeriodReview.versionKind&&row.reviewId===id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
  put(record,extra=[]){const goals=this.goals(),updates=new Map([record,...extra].map(row=>[row.id,row]));goals.reflections=(goals.reflections||[]).map(row=>{const next=updates.get(row.id);updates.delete(row.id);return next||row;});goals.reflections.push(...updates.values());this.repository.commit({'goals-v1':goals});return record;}
  defaults(now=new Date()){
    const end=PeriodReview.add(PeriodReview.today(now),-1),latest=this.list().filter(row=>row.status==='reviewed').sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd))[0];
    return {start:latest?PeriodReview.add(latest.periodEnd,1):PeriodReview.add(end,-6),end};
  }
  validatePeriod(start,end,excludeId=null){
    PeriodReview.days(start,end);if(end>PeriodReview.today())throw Error('A review cannot end in the future.');
    if(PeriodReview.days(start,end)>3660)throw Error('Choose a period of ten years or less.');
    if(this.list().some(row=>row.id!==excludeId&&row.periodStart<=end&&start<=row.periodEnd))throw Error('This period overlaps an existing review. Open that review or choose different dates.');
  }
  create(start,end){this.validatePeriod(start,end);const timestamp=new Date().toISOString();return this.put({id:'review-'+crypto.randomUUID(),kind:PeriodReview.kind,periodStart:start,periodEnd:end,status:'draft',title:'',html:'<h2>Self</h2><p><br></p><h2>Relationships</h2><p><br></p><h2>Work</h2><p><br></p><h2>Looking ahead</h2><p><br></p>',text:'Self\n\nRelationships\n\nWork\n\nLooking ahead',pinnedIds:[],createdAt:timestamp,updatedAt:timestamp});}
  importPast(entries){
    if(!Array.isArray(entries)||!entries.length||entries.length>50)throw Error('Choose between 1 and 50 reflections to import.');
    const goals=this.goals(),existing=goals.reflections||[],pending=[],seen=new Set(),data=this.repository.snapshot(),now=new Date().toISOString();let skipped=0;
    for(const entry of entries){
      if(!/^[a-f0-9]{64}$/.test(entry.sourceKey||'')||!PeriodReview.valid(entry.sourceDate))throw Error('The reflection source identity or writing date is invalid.');
      if(seen.has(entry.sourceKey))throw Error('The import contains the same reflection more than once.');seen.add(entry.sourceKey);
      const id='review-import-'+entry.sourceKey,match=existing.find(row=>row.id===id||row.importSource===entry.sourceKey);
      if(match){if(match.kind!==PeriodReview.kind||match.importSource!==entry.sourceKey)throw Error('This import identity is already used by another record.');skipped++;continue;}
      this.validatePeriod(entry.periodStart,entry.periodEnd);
      if(pending.some(row=>row.periodStart<=entry.periodEnd&&entry.periodStart<=row.periodEnd))throw Error('Two imported periods overlap. Check their dates.');
      if(typeof entry.html!=='string'||entry.html.length>200000||typeof entry.text!=='string'||typeof entry.sourceMarkdown!=='string'||entry.sourceMarkdown.length>200000)throw Error('A reflection is too large or has missing writing.');
      const statistics=PeriodReview.stats(data,entry.periodStart,entry.periodEnd);statistics.origin='reconstructed-on-import';
      pending.push({id,kind:PeriodReview.kind,title:entry.title||'Reflection · '+entry.sourceDate,periodStart:entry.periodStart,periodEnd:entry.periodEnd,status:'reviewed',html:entry.html,text:entry.text,pinnedIds:[],statsSnapshot:statistics,
        originalWrittenOn:entry.sourceDate,importSource:entry.sourceKey,sourceMarkdown:entry.sourceMarkdown,importedAt:now,createdAt:now,updatedAt:now,completedAt:now});
    }
    // One projection and IDB transaction: no partly imported batch. Existing
    // reflections, activities and every other workspace collection stay intact.
    if(pending.length){goals.reflections=[...existing,...pending];this.repository.commit({'goals-v1':goals});}
    return {imported:pending.length,skipped,ids:pending.map(row=>row.id)};
  }
  checkpoint(record,reason){const createdAt=new Date().toISOString();return {id:'review-version-'+crypto.randomUUID(),kind:PeriodReview.versionKind,reviewId:record.id,reason,text:record.text||'',html:record.html||'',savedReview:structuredClone(record),createdAt,updatedAt:createdAt};}
  update(id,patch,expected=null,{checkpoint=false,reason='Checkpoint'}={}){
    const current=this.get(id);if(!current)throw Error('This review is no longer available. Your draft can still be downloaded.');
    if(expected&&!GraphCodec.equal(current,expected))throw Error('This review changed elsewhere. Download your draft, then reopen the latest version.');
    const next={...current,...patch,updatedAt:new Date().toISOString()};
    this.validatePeriod(next.periodStart,next.periodEnd,id);
    if((next.html||'').length>200000)throw Error('This document is too large to save (200,000 HTML characters). Download your draft and split it into shorter periods.');
    return this.put(next,checkpoint?[this.checkpoint(current,reason)]:[]);
  }
  complete(id,expected){const row=this.get(id);return this.update(id,{status:'reviewed',completedAt:new Date().toISOString(),statsSnapshot:PeriodReview.stats(this.repository.snapshot(),row.periodStart,row.periodEnd)},expected,{checkpoint:true,reason:'Before marking reviewed'});}
  refresh(id,expected){const row=this.get(id);return this.update(id,{statsSnapshot:PeriodReview.stats(this.repository.snapshot(),row.periodStart,row.periodEnd)},expected,{checkpoint:true,reason:'Before refreshing statistics'});}
  recover(id,versionId,expected){const version=this.versions(id).find(row=>row.id===versionId);if(!version)throw Error('Recovery version is unavailable.');const saved=version.savedReview;return this.update(id,{html:saved.html,text:saved.text,title:saved.title||''},expected,{checkpoint:true,reason:'Before restoring writing'});}
  preserveDraft(id,html,text){const row=this.get(id);if(!row)throw Error('Download the draft before closing.');const version=this.checkpoint({...row,html,text},'Recovered interrupted draft');this.put(row,[version]);return version;}
  periods(current,count=4){const previous=this.list().filter(row=>row.status==='reviewed'&&row.id!==current.id&&row.periodEnd<current.periodStart).slice(0,count-1).reverse();return [...previous,current].map(row=>({review:row,stats:row.statsSnapshot||PeriodReview.stats(this.repository.snapshot(),row.periodStart,row.periodEnd),frozen:!!row.statsSnapshot}));}
  static groupWriting(rows){
    const groups=new Map();
    for(const row of rows){const key=row.groupKey||JSON.stringify([row.entityType,row.recordId]);let group=groups.get(key);if(!group){group={key,label:row.groupLabel||row.label,path:row.groupPath||'',rows:[]};groups.set(key,group);}group.rows.push(row);}
    return [...groups.values()];
  }
  static writing(data,canonical,currentId=null){
    const {map}=this.taxonomy(data),places=new Map((data['places-v1']||[]).map(row=>[row.id,row.name])),output=[];
    // A person's entry has one writing since v0.9.130: its long notes, kept also as a dated block in the
    // person's log. That block is left out here (the long notes stand for it), as is the block of the entry being written.
    const mirrored=typeof RelationshipEntryNotes==='function'?RelationshipEntryNotes.mirrored(data,currentId):new Set();
    const names={activity:'Activity note',metricObservation:'Metric note',nodeNote:'Person / activity note',categoryNote:'Category note',periodNote:'Budget commentary',visit:'Visit note',stay:'Stay note',place:'Place note',reflection:'Reflection',goal:'Goal writing',goalTimeline:'Goal timeline',compass:'Compass',dailyFocus:'Daily focus',activityDefinition:'Activity writing',expenseDefinition:'Category writing'};
    for(const record of canonical){
      if(!names[record.entityType])continue;
      const p=record.payload;if(!p||typeof p!=='object')continue;
      if(p.kind===PeriodReview.versionKind||p.trashedAt||p.id===currentId)continue;
      const key=record.source?.key,path=record.source?.path||[],nodeId=record.entityType==='nodeNote'?path[0]:record.entityType==='activityDefinition'?p.id:p.activityId;
      const taxonomy=map.get(nodeId),person=taxonomy?.bucket==='rel'?taxonomy.path.join(' › '):null;
      const label=taxonomy?.path.join(' › ')||places.get(p.placeId)||p.title||p.name||p.label||(record.entityType==='periodNote'?path.slice(0,2).join(' · '):names[record.entityType]);
      const groupKey=JSON.stringify(nodeId?['activity',nodeId]:p.placeId||record.entityType==='place'?['place',p.placeId||record.id]:[record.entityType,record.id]);
      const groupLabel=taxonomy?.label||label,groupPath=taxonomy?.path.slice(0,-1).join(' › ')||'';
      const fields=['note','text','description','t',...(['goal','compass'].includes(record.entityType)?['title']:[])];
      for(const field of fields){
        if(typeof p[field]!=='string'||!p[field].trim())continue;
        // Legacy people notes contain explicit [YYYY-MM-DD HH:mm] sections.
        const raw=p[field],matches=[...raw.matchAll(/^\[(\d{4}-\d{2}-\d{2})(?:[^\]]*)\]\s*\n/gm)];
        let chunks=matches.length?matches.map((m,index)=>({text:raw.slice(m.index+m[0].length,matches[index+1]?.index).trim(),date:m[1]})):[{text:raw,date:null}];
        if(matches.length&&raw.slice(0,matches[0].index).trim())chunks.unshift({text:raw.slice(0,matches[0].index).trim(),date:null});
        for(const [index,chunk] of chunks.entries()){
          if(!chunk.text)continue;
          if(record.entityType==='nodeNote'&&chunk.date&&mirrored.has(nodeId+'|'+chunk.date+'|'+chunk.text.replace(/\s+/g,' ').trim()))continue;
          const directDate=p.date||(key?.startsWith('log:')?key.slice(4):key?.startsWith('mlog:')?key.slice(5):null);
          const date=chunk.date||directDate||p.originalWrittenOn||(record.entityType==='reflection'?PeriodReview.dateOf(p.createdAt):null)||p.periodEnd||p.startDate||(record.entityType==='periodNote'?PeriodReview.dateOf(p.createdAt):null);
          output.push({id:JSON.stringify([record.entityType,record.id,field,index]),entityType:record.entityType,recordId:record.id,key,path,field,original:raw,text:chunk.text,label,groupKey,groupLabel,groupPath,source:names[record.entityType],person,
            date:PeriodReview.valid(date)?date:null,endDate:p.endDate||date,created:p.originalWrittenOn||PeriodReview.dateOf(p.createdAt||p.loggedAt),updated:PeriodReview.dateOf(p.updatedAt),dateLabel:chunk.date?'Date in original note':directDate?'Activity / event date':date?'Review / writing period':'No event date'});
        }
      }
      if(record.entityType==='activity'&&typeof p.longNote?.text==='string'&&p.longNote.text.trim()){
        const date=p.date||(key?.startsWith('log:')?key.slice(4):null);
        output.push({id:JSON.stringify([record.entityType,record.id,'longNote',0]),entityType:record.entityType,recordId:record.id,key,path,field:'longNote',original:p.longNote,text:p.longNote.text,label,groupKey,groupLabel,groupPath,source:'Activity long notes',person,date:PeriodReview.valid(date)?date:null,endDate:date,created:PeriodReview.dateOf(p.longNote.createdAt),updated:PeriodReview.dateOf(p.longNote.updatedAt),dateLabel:'Activity / event date'});
      }
      if(record.entityType==='dailyFocus'&&Array.isArray(p))for(const [index,item] of p.entries()){
        const value=typeof item==='string'?item:item?.text||item?.note||item?.label;
        if(typeof value!=='string'||!value.trim())continue;
        const field=typeof item==='string'?index:item.text?'text':item.note?'note':'label';
        output.push({id:JSON.stringify([record.entityType,record.id,item?.id||index,field]),entityType:record.entityType,recordId:record.id,key,path,field,subId:typeof item==='object'?item.id:null,subIndex:typeof item==='object'?index:null,original:value,text:value,label:'Daily focus',source:names.dailyFocus,date:PeriodReview.valid(path[0])?path[0]:null,dateLabel:'Day',person:null});
      }
    }
    return output.sort((a,b)=>(b.date||b.updated||'').localeCompare(a.date||a.updated||'')||a.label.localeCompare(b.label));
  }
}
