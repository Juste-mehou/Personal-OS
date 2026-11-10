/* Text from PDFs, for the AI to read. pdf.js is loaded on first use from vendor/pdfjs next to the
   app (never evaluates code from the PDF). Scans without a text layer give no text; that is said
   plainly rather than guessed. A downloaded single-file copy has no vendor folder, so it says where
   PDF reading works. */
const PersonalOSPdf=(()=>{let lib=null;
 async function load(){if(lib)return lib;if(location.protocol==='file:')throw Error('PDF reading works in the hosted app, not in a downloaded copy of it.');
  const base=new URL('vendor/pdfjs/',location.href);lib=await import(new URL('pdf.min.mjs',base).href);lib.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;return lib;}
 /* {text, pages, scanned}: the text of every page, in reading order as pdf.js gives it. */
 async function text(blob,{maxPages=300}={}){const pdf=await load(),doc=await pdf.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,disableFontFace:true,useSystemFonts:false}).promise;
  const out=[];try{for(let i=1;i<=Math.min(doc.numPages,maxPages);i++){const page=await doc.getPage(i),c=await page.getTextContent();let line='';const lines=[];
    for(const it of c.items){if(typeof it.str!=='string')continue;line+=it.str;if(it.hasEOL){lines.push(line);line='';}}if(line)lines.push(line);
    out.push(lines.join('\n').replace(/[ \t]+\n/g,'\n').trim());page.cleanup();}}finally{await doc.destroy();}
  const all=out.filter(Boolean).map((t,i)=>doc.numPages>1?`[Page ${i+1}]\n${t}`:t).join('\n\n').trim();
  return {text:all,pages:doc.numPages,scanned:!all};}
 const isPdf=f=>/\.pdf$/i.test(f?.name||f?.filename||'')||f?.type==='application/pdf';
 return Object.freeze({text,isPdf});})();
window.PersonalOSPdf=PersonalOSPdf;
