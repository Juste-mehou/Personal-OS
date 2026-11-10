/* A safe Markdown (and plain text) reader. Builds the page from DOM nodes only, never from HTML in
   the text, so a document cannot run anything: headings, paragraphs, lists, tables, quotes, code,
   bold, italic, inline code and https/http links. Plain text reads as paragraphs. */
const PersonalOSMarkdown=(()=>{
 const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
 const safeHref=u=>{try{const x=new URL(u);return /^https?:$/.test(x.protocol)?x.href:null;}catch{return null;}};
 /* Inline: `code`, **bold**, *italic* / _italic_, [text](url), bare URLs. */
 function inline(text,parent){const re=/(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[[^\]]+\]\([^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'")\]])/g;let last=0,m;
  while((m=re.exec(text))){if(m.index>last)parent.append(text.slice(last,m.index));const t=m[0];
   if(m[1]){const c=el('code');c.textContent=t.slice(1,-1);parent.append(c);}
   else if(m[2]){const b=el('strong');inline(t.slice(2,-2),b);parent.append(b);}
   else if(m[3]){const i=el('em');inline(t.slice(1,-1),i);parent.append(i);}
   else if(m[4]){const k=t.indexOf('](');const label=t.slice(1,k),href=safeHref(t.slice(k+2,-1));if(href){const a=el('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';inline(label,a);parent.append(a);}else parent.append(t);}
   else{const href=safeHref(t);if(href){const a=el('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=t;parent.append(a);}else parent.append(t);}
   last=m.index+t.length;}
  if(last<text.length)parent.append(text.slice(last));return parent;}
 const cells=line=>{let s=line.trim();if(s.startsWith('|'))s=s.slice(1);if(s.endsWith('|'))s=s.slice(0,-1);return s.split(/(?<!\\)\|/).map(x=>x.trim().replace(/\\\|/g,'|'));};
 const isSep=line=>/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
 function render(text){const root=el('div','md-doc'),lines=String(text??'').replace(/\r\n?/g,'\n').split('\n');let i=0;
  const para=[];const flush=()=>{if(para.length){const p=el('p');inline(para.join(' '),p);root.append(p);para.length=0;}};
  while(i<lines.length){const line=lines[i];
   if(/^\s*```/.test(line)){flush();const code=[];i++;while(i<lines.length&&!/^\s*```/.test(lines[i]))code.push(lines[i++]);i++;const pre=el('pre');const c=el('code');c.textContent=code.join('\n');pre.append(c);root.append(pre);continue;}
   if(!line.trim()){flush();i++;continue;}
   const h=line.match(/^(#{1,6})\s+(.*)$/);if(h){flush();const n=el('h'+Math.min(6,h[1].length+1));inline(h[2].replace(/\s+#+\s*$/,''),n);root.append(n);i++;continue;}
   if(/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)){flush();root.append(el('hr'));i++;continue;}
   if(line.includes('|')&&i+1<lines.length&&isSep(lines[i+1])){flush();const wrap=el('div','md-table'),table=el('table'),head=el('thead'),tr=el('tr');
    const aligns=cells(lines[i+1]).map(c=>c.startsWith(':')&&c.endsWith(':')?'center':c.endsWith(':')?'right':'');
    cells(line).forEach((c,k)=>{const th=el('th');if(aligns[k])th.style.textAlign=aligns[k];inline(c,th);tr.append(th);});head.append(tr);table.append(head);const body=el('tbody');i+=2;
    while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){const r=el('tr');cells(lines[i]).forEach((c,k)=>{const td=el('td');if(aligns[k])td.style.textAlign=aligns[k];inline(c,td);r.append(td);});body.append(r);i++;}
    table.append(body);wrap.append(table);root.append(wrap);continue;}
   if(/^\s*>/.test(line)){flush();const q=[];while(i<lines.length&&/^\s*>/.test(lines[i]))q.push(lines[i++].replace(/^\s*>\s?/,''));const b=el('blockquote');b.append(...render(q.join('\n')).childNodes);root.append(b);continue;}
   const li=line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
   if(li){flush();const ordered=/\d/.test(li[2]),list=el(ordered?'ol':'ul');if(ordered){const start=parseInt(li[2],10);if(start>1)list.start=start;}
    while(i<lines.length){const m=lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
     if(m&&(/\d/.test(m[2])===ordered||m[1].length>=2)){const item=el('li');if(m[1].length>=2)item.className='md-sub';const task=m[3].match(/^\[( |x|X)\]\s+(.*)$/);
      if(task){const box=el('input');box.type='checkbox';box.disabled=true;box.checked=task[1]!==' ';item.append(box,' ');inline(task[2],item);}else inline(m[3],item);list.append(item);i++;}
     else if(lines[i].trim()&&/^\s{2,}\S/.test(lines[i])&&list.lastChild){list.lastChild.append(' ');inline(lines[i].trim(),list.lastChild);i++;}
     else break;}
    root.append(list);continue;}
   para.push(line.trim());i++;}
  flush();return root;}
 return Object.freeze({render});
})();
/* The reader: the document formatted, its source on request, Download .md, and, when it belongs to a
   companion entry, a link to the file that works for 24 hours on any device. */
function stage2OpenReader({title='Document',text='',filename=null,share=null}={}){
 const d=document.createElement('dialog');d.className='period-review md-reader';d.setAttribute('aria-label','Reader: '+title);
 const head=document.createElement('div');head.className='md-reader-head';const h=document.createElement('h2');h.textContent=title;head.append(h);
 const tools=document.createElement('div');tools.className='md-reader-tools';const status=document.createElement('p');status.className='md-reader-status';status.setAttribute('role','status');
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;tools.append(b);return b;};
 const body=document.createElement('div');body.className='md-reader-body';const doc=PersonalOSMarkdown.render(text);body.append(doc);
 const source=document.createElement('pre');source.className='md-reader-source';source.textContent=text;source.hidden=true;body.append(source);
 const name=(filename||title.replace(/[^\w\- .]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'document')+(/\.(md|txt)$/i.test(filename||'')?'':'.md');
 const toggle=button('Show source',()=>{source.hidden=!source.hidden;doc.hidden=!source.hidden;toggle.textContent=source.hidden?'Show source':'Show formatted';});
 button('Download .md',()=>{const u=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);});
 if(share){const s=button('Get a link (24 h)',async()=>{s.disabled=true;status.textContent='Saving the file privately…';
  try{const url=await share(name,text);status.replaceChildren('Link for 24 hours: ');const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='open';status.append(a);
   try{await navigator.clipboard.writeText(url);status.append(' (copied)');}catch{}}catch(e){status.textContent=e.message;s.disabled=false;}});}
 button('Close',()=>{d.close();d.remove();});d.oncancel=()=>d.remove();
 d.append(head,tools,status,body);document.body.append(d);d.showModal();return d;}
/* Saves a document into a companion's private files on an entry (or work product version) and
   returns a signed link valid for 24 hours. The bucket stays private; the link expires. */
async function stage2CompanionShareLink(client,{companionId,activityId,versionId=''},name,text){
 const file=new Blob([text],{type:'text/markdown'}),sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 const ref={action:'files_register',companionId,activityId,versionId,filename:name,bytes:file.size,sha256};
 let saved=await client.call(ref);if(!saved.available){try{await client.fileObject(saved.path,file);}catch(e){saved=await client.call(ref);if(!saved.available)throw e;}}
 const t=client.transport;if(t.session.expires_at<Date.now()/1000+45)await t.refresh();
 const r=await fetch(t.config.url+'/storage/v1/object/sign/pos-companion-files/'+saved.path,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json',apikey:t.config.key,Authorization:'Bearer '+t.session.access_token},body:JSON.stringify({expiresIn:86400})});
 if(!r.ok)throw Error('The link could not be made ('+r.status+').');const j=await r.json(),signed=j.signedURL||j.signedUrl;if(!signed)throw Error('The link could not be made.');
 return /^https?:/.test(signed)?signed:t.config.url+'/storage/v1'+(signed.startsWith('/')?'':'/')+signed;}
window.PersonalOSMarkdown=PersonalOSMarkdown;
