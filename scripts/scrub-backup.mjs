// Turns a Personal OS backup into disguised test data for the staging project.
//
//   node scripts/scrub-backup.mjs <backup.zip> [output.json]
//   (or: npm run scrub -- <backup.zip>)
//
// Runs entirely on this computer; nothing is sent anywhere. Reads the saved collections from the
// backup (legacy-archive.json), keeps their structure, and replaces personal text word by word
// with made-up words of the same length and capitalization. The same word always becomes the
// same made-up word within one run, so names that link records together still match; a fresh
// random key each run means the made-up words cannot be traced back. Kept as they are: IDs,
// dates, times, numbers (durations, amounts, metric values), colors and short lowercase codes.
// Calendar addresses and emails become placeholders; credentials and device-only settings are
// dropped. Writes a JSON file to import through Data & migration, and a report beside it.
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import {createHmac,randomBytes} from 'node:crypto';

// ---- Reading the backup ZIP (stored or deflated entries, as the app writes them) ----
export function readZip(buffer){
 let end=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(buffer.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error('This is not a ZIP file.');
 const count=buffer.readUInt16LE(end+10);let at=buffer.readUInt32LE(end+16);const files={};
 for(let n=0;n<count;n++){
  if(buffer.readUInt32LE(at)!==0x02014b50)throw Error('Damaged ZIP directory.');
  const method=buffer.readUInt16LE(at+10),size=buffer.readUInt32LE(at+20),nameLen=buffer.readUInt16LE(at+28),extra=buffer.readUInt16LE(at+30),comment=buffer.readUInt16LE(at+32),local=buffer.readUInt32LE(at+42);
  const name=buffer.toString('utf8',at+46,at+46+nameLen);
  const start=local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28),data=buffer.subarray(start,start+size);
  files[name]=method===0?Buffer.from(data):method===8?zlib.inflateRawSync(data):(()=>{throw Error('Unsupported compression in '+name);})();
  at+=46+nameLen+extra+comment;
 }
 return files;
}

// ---- Deciding what is personal ----
const TEXT_PARTS=new Set('title name label note desc description text content body summary comment reflection question answer reason why detail memo message prompt query location address lesson intention focus caption subject instruction purpose outcome draft reply tag keyword alias person people contact headline story journal'.split(' '));
// A field holds personal text if any word of its name (timeMode → time, mode; map-label → map, label) is a text word.
const isTextKey=(key)=>String(key).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z]+/).some(w=>[w,w.replace(/s$/,''),w.replace(/es$/,''),w.replace(/ies$/,'y')].some(x=>TEXT_PARTS.has(x)));
const ID_KEY=/^(id|ids|.*Id|.*Ids|parent|key)$/;
const STRUCTURAL=[/^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/,/^\d{1,3}:[0-5]\d(:[0-5]\d)?$/,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,/^#[0-9a-f]{3,8}$/i,/^-?\d+(\.\d+)?$/,/^(rgb|hsl)a?\([\d\s.,%]+\)$/i];
const CODE=/^[a-z0-9][a-z0-9_.:-]{0,63}$/;          // short lowercase codes: kinds, modes, statuses, slugs
const URL=/^(https?|webcal):\/\//i,EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DROP_KEYS=new Set(['gist-settings','last-synced','timer-live','timer-vol','timer-ring','timer-tick','budget-hidden','visits-visibility','cal-color-mode']);

export function createScrubber(secret=randomBytes(32)){
 const words=new Map(),used=new Set(),kept=new Map(),stats={strings:0,scrubbed:0,words:0,urls:0,emails:0,keys:0};
 const lower='abcdefghijklmnopqrstuvwxyz',vowels='aeiou',consonants='bcdfghjklmnprstvwz';
 const fake=(word,salt)=>{
  const h=createHmac('sha256',secret).update(salt+'\u0000'+word).digest();let out='',letter=0;
  [...word].forEach((ch,i)=>{const b=h[i%32]^(i>>5)*131;
   if(/\p{N}/u.test(ch)){out+=String(b%10);return;}
   const pool=letter++%2?vowels:consonants,c=pool[b%pool.length];
   out+=ch!==ch.toLowerCase()?c.toUpperCase():c;});
  return out;
 };
 const word=(w)=>{if(words.has(w))return words.get(w);let n=0,f;do f=fake(w,String(n++));while(used.has(f)&&n<50);
  if(used.has(f))f=f+n;used.add(f);words.set(w,f);stats.words++;return f;};
 const text=(s)=>s.replace(/[\p{L}\p{N}]+/gu,w=>/^\d+$/.test(w)&&w.length<3?w:word(w));
 const urls=new Map(),emails=new Map();
 const value=(s,key)=>{
  stats.strings++;
  if(STRUCTURAL.some(r=>r.test(s)))return s;
  if(URL.test(s)){if(!urls.has(s))urls.set(s,`https://calendar.example.invalid/${urls.size+1}.ics`);stats.urls++;stats.scrubbed++;return urls.get(s);}
  if(EMAIL.test(s)){if(!emails.has(s))emails.set(s,`person${emails.size+1}@example.invalid`);stats.emails++;stats.scrubbed++;return emails.get(s);}
  if(ID_KEY.test(key)&&!/\s/.test(s))return s;
  if(!isTextKey(key)&&CODE.test(s)){kept.set(s,(kept.get(s)||0)+1);return s;}
  stats.scrubbed++;return text(s);
 };
 const objectKey=(k)=>{if(/\s/.test(k)||/[^\x00-\x7f]/.test(k)||URL.test(k)){stats.keys++;return text(k);}return k;};
 const walk=(v,key='')=>{
  if(typeof v==='string')return value(v,key);
  if(Array.isArray(v))return v.map(x=>walk(x,key));
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[objectKey(k),walk(x,k)]));
  return v;
 };
 return {
  snapshot(values){const out={},dropped=[];for(const [k,v] of Object.entries(values)){if(DROP_KEYS.has(k)){dropped.push(k);continue;}out[k]=walk(v,k);}return {values:out,dropped};},
  stats,kept,
 };
}

export function scrubBackup(buffer,{secret}={}){
 let values,source;
 if(buffer[0]===0x50&&buffer[1]===0x4b){
  const files=readZip(buffer),manifest=JSON.parse(files['manifest.json']?.toString('utf8')||'null');
  if(manifest?.format!=='personal-os-portable')throw Error('This ZIP is not a Personal OS backup (no portable manifest).');
  if(!files['legacy-archive.json'])throw Error('The backup has no legacy-archive.json.');
  values=JSON.parse(files['legacy-archive.json'].toString('utf8'));source=`backup from ${manifest.sourceAppVersion||'unknown version'}, exported ${manifest.exportedAt||'at an unknown time'}`;
 }else{
  const json=JSON.parse(buffer.toString('utf8'));
  if(json?.format!=='personal-os-browser-export'||!json.values)throw Error('Expected a Personal OS backup ZIP.');
  values=json.values;source='browser export';
 }
 const s=createScrubber(secret),{values:out,dropped}=s.snapshot(values);
 return {
  exported:{format:'personal-os-browser-export',version:1,sourceId:'staging-scrub',values:out,
   warnings:['Disguised test data made by scripts/scrub-backup.mjs for the staging project. Not real records.']},
  stats:s.stats,kept:s.kept,dropped,source,collections:Object.keys(out).length,
 };
}

function report(r,input,output){
 const kept=[...r.kept.entries()].sort((a,b)=>b[1]-a[1]);
 return [`Personal OS staging scrub report`,`Input: ${path.basename(input)} (${r.source})`,`Output: ${path.basename(output)}`,``,
  `Collections: ${r.collections}`,`Strings examined: ${r.stats.strings}`,`Strings disguised: ${r.stats.scrubbed} (${r.stats.words} distinct words replaced)`,
  `Calendar or web addresses replaced: ${r.stats.urls}`,`Email addresses replaced: ${r.stats.emails}`,`Text used as keys, disguised: ${r.stats.keys}`,
  `Dropped (credentials, device-only, derived): ${r.dropped.join(', ')||'none'}`,``,
  `Kept unchanged because they look like codes (kinds, modes, statuses). Check that none of these is personal;`,
  `if one is, tell Claude the field so the scrubber disguises it:`,...kept.map(([s,n])=>`  ${s}  (${n}×)`),``,
  `Also kept: IDs, dates, times, colors and every number (durations, amounts, metric values).`].join('\n');
}

if(import.meta.url===`file://${process.argv[1]}`||process.argv[1]?.endsWith('scrub-backup.mjs')){
 const [input,outArg]=process.argv.slice(2);
 if(!input){console.error('Usage: npm run scrub -- <backup.zip> [output.json]');process.exit(1);}
 try{
  const r=scrubBackup(fs.readFileSync(input));
  const output=outArg||path.join(path.dirname(input),path.basename(input).replace(/\.(zip|json)$/i,'')+'-staging.json');
  const reportFile=output.replace(/\.json$/i,'')+'-report.txt';
  fs.writeFileSync(output,JSON.stringify(r.exported,null,1));fs.writeFileSync(reportFile,report(r,input,output));
  console.log(`Disguised ${r.stats.scrubbed} of ${r.stats.strings} text values across ${r.collections} collections.`);
  console.log(`Import this into the local copy (Data & migration):\n  ${output}\nRead this first to check nothing personal was kept:\n  ${reportFile}`);
 }catch(e){console.error('ERROR '+e.message);process.exit(1);}
}
