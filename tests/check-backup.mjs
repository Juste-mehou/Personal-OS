// Checks scripts/check-backup.mjs against a real backup made by the app (tests/fixtures/backup-sample.zip,
// fake data only) and against altered copies of it.
import fs from 'node:fs';import {createHash} from 'node:crypto';
import {checkBackup} from '../scripts/check-backup.mjs';import {readZip,writeZip} from '../scripts/lib/backup-zip.mjs';
const original=fs.readFileSync(new URL('./fixtures/backup-sample.zip',import.meta.url)),files=readZip(original);
const sha=(b)=>createHash('sha256').update(b).digest('hex');
const alter=(change)=>{const f=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,Buffer.from(v)]));change(f);return writeZip(f);};
const resign=(f)=>{const m=JSON.parse(f['manifest.json']);for(const k of Object.keys(m.checksums))if(f[k])m.checksums[k]=sha(f[k]);f['manifest.json']=Buffer.from(JSON.stringify(m));};
const results=[];const check=(name,r,pattern)=>{const ok=pattern?(!r.ok&&r.problems.some(p=>pattern.test(p))):r.ok;results.push(ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+JSON.stringify(r.problems)));};
check('a backup made by the app is OK',checkBackup(original));
check('the rewritten ZIP is still OK (writer sanity)',checkBackup(alter(()=>{})));
check('a changed file fails its checksum',checkBackup(alter(f=>{f['records.json']=Buffer.from(f['records.json'].toString().replace('"note":"hi"','"note":"ho"'));})),/records\.json does not match its checksum/);
check('an added file is refused',checkBackup(alter(f=>{f['extra.json']=Buffer.from('{}');})),/extra\.json is in the ZIP but not in the manifest/);
check('a missing file is refused',checkBackup(alter(f=>{delete f['legacy-archive.json'];})),/legacy-archive\.json is listed in the manifest but missing/);
check('records that disagree with the manifest counts are refused',checkBackup(alter(f=>{const r=JSON.parse(f['records.json']);r.pop();f['records.json']=Buffer.from(JSON.stringify(r));resign(f);})),/Record count for/);
check('errors recorded by the app are reported',checkBackup(alter(f=>{const r=JSON.parse(f['import-report.json']);r.errors=[{code:'invalid-value',path:'log:2026-11-02',message:'Broken entry'}];f['import-report.json']=Buffer.from(JSON.stringify(r));resign(f);})),/reported an error.*Broken entry/);
check('something that is not a ZIP is refused',checkBackup(Buffer.from('hello')),/Not a readable ZIP/);
const s=checkBackup(original).summary;const ok=s.entries===1&&s.minutes===30&&s.firstDay==='2026-11-02'&&s.categories===1;results.push(ok);console.log((ok?'PASS ':'FAIL ')+'the summary reports entries, minutes, days and categories');
if(results.some(x=>!x)){console.error('FAIL check-backup');process.exit(1);}console.log('PASS check-backup');
