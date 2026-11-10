// PDF text for the AI (v0.9.48), served over http like the hosted app: pdf.js loads on first use
// from vendor/pdfjs; a text PDF gives its text page by page; a PDF without a text layer is reported
// as a scan; a downloaded single-file copy says where PDF reading works.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const DIST=path.resolve(__dirname,'../dist');
/* A minimal valid PDF: one page per text (empty text = a page with no text layer). */
function pdf(pages){const objs=[],add=o=>{objs.push(o);return objs.length;};const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');const kids=[];const pagesId=objs.length+2*pages.length+1;
 for(const t of pages){const lines=t?t.split('\n').map((l,i)=>`BT /F1 12 Tf 72 ${720-i*16} Td (${l.replace(/[()\\]/g,'\\$&')}) Tj ET`).join('\n'):'';const c=add(`<< /Length ${Buffer.byteLength(lines)} >>\nstream\n${lines}\nendstream`);
  kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`));}
 add(`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`);const cat=add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
 let out='%PDF-1.4\n';const offs=[];objs.forEach((o,i)=>{offs.push(Buffer.byteLength(out));out+=`${i+1} 0 obj\n${o}\nendobj\n`;});const x=Buffer.byteLength(out);
 out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R >>\nstartxref\n${x}\n%%EOF\n`;return Buffer.from(out,'latin1');}
(async()=>{
 const server=http.createServer((req,res)=>{const file=path.join(DIST,decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(DIST)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'content-type':/\.m?js$/.test(file)?'text/javascript':'text/html'});res.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://localhost:'+server.address().port+'/';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'test.html');await page.waitForFunction(()=>window.PersonalOSPdf);
  const read=b=>page.evaluate(async bytes=>{const r=await PersonalOSPdf.text(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));return r;},[...b]);
  const r=await read(pdf(['USCIS Receipt Notice\nReceipt IOE0912345678','Received 2026-03-20']));
  assert.equal(r.pages,2);assert.equal(r.scanned,false);assert.match(r.text,/^\[Page 1\]\nUSCIS Receipt Notice\nReceipt IOE0912345678\n\n\[Page 2\]\nReceived 2026-03-20$/);
  const scan=await read(pdf(['']));assert.equal(scan.scanned,true);assert.equal(scan.text,'');
  assert.equal(await page.evaluate(()=>PersonalOSPdf.isPdf({name:'a.PDF'})&&!PersonalOSPdf.isPdf({name:'a.txt'})),true);
  const off=await browser.newPage();await off.goto('file://'+path.join(DIST,'test.html'));await off.waitForFunction(()=>window.PersonalOSPdf);
  assert.equal(await off.evaluate(()=>PersonalOSPdf.text(new Blob(['%PDF'])).then(()=>'read',e=>e.message)),'PDF reading works in the hosted app, not in a downloaded copy of it.');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS PDF text: pdf.js loads from vendor/pdfjs on first use; text PDFs read page by page; scans reported as having no text layer; a downloaded copy says where PDF reading works');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
