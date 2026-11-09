// Checks a Personal OS backup ZIP on this computer before you rely on it.
//
//   npm run check-backup -- <backup.zip>
//
// Verifies that every file is present and matches the checksum the app recorded, that no
// unrecorded file was added, that the saved records agree with the manifest's counts, and that
// the app reported no errors when it made the backup. Then prints what the backup holds (days,
// entries, minutes, Spirit state) so you can compare it with the app. Reads only; changes nothing.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
import {readZip} from './lib/backup-zip.mjs';

export function checkBackup(buffer){
 const problems=[],notes=[],sha=(b)=>createHash('sha256').update(b).digest('hex');
 let files;try{files=readZip(buffer);}catch(e){return {ok:false,problems:['Not a readable ZIP: '+e.message],notes,summary:null};}
 const json=(name)=>{try{return JSON.parse(files[name].toString('utf8'));}catch{problems.push(`${name} is missing or is not valid JSON.`);return null;}};
 const manifest=files['manifest.json']?json('manifest.json'):(problems.push('manifest.json is missing.'),null);
 if(!manifest)return {ok:false,problems,notes,summary:null};
 if(manifest.format!=='personal-os-portable'||manifest.bundleVersion!==1||manifest.recordSchemaVersion!==1)problems.push('This is not a Personal OS backup format this version understands.');
 const sums=manifest.checksums||{};
 for(const name of ['records.json','legacy-archive.json','import-report.json'])if(!(name in sums))problems.push(`The manifest has no checksum for ${name}.`);
 for(const [name,expected] of Object.entries(sums)){
  if(!files[name])problems.push(`${name} is listed in the manifest but missing.`);
  else if(sha(files[name])!==expected)problems.push(`${name} does not match its checksum (changed or damaged).`);
 }
 for(const name of Object.keys(files))if(name!=='manifest.json'&&!(name in sums))problems.push(`${name} is in the ZIP but not in the manifest.`);
 const records=json('records.json'),report=json('import-report.json'),archive=json('legacy-archive.json');
 const counts={};
 if(Array.isArray(records))for(const r of records)counts[r.entityType]=(counts[r.entityType]||0)+1;
 else if(records)problems.push('records.json is not a list of records.');
 const expected=manifest.counts||{};
 for(const type of new Set([...Object.keys(counts),...Object.keys(expected)]))
  if((counts[type]||0)!==(expected[type]||0))problems.push(`Record count for ${type} is ${counts[type]||0}, but the manifest says ${expected[type]||0}.`);
 if(report){
  for(const e of report.errors||[])problems.push(`The app reported an error when making this backup: ${e.message||e.code} (${e.path||'no path'}).`);
  for(const w of report.warnings||[])notes.push(`Warning recorded by the app: ${w.message||w.code} (${w.path||'no path'}).`);
  if(report.unknownKeys?.length)notes.push(`Kept as archive only (not live data): ${report.unknownKeys.join(', ')}.`);
  if(report.redacted?.length)notes.push(`Left out on purpose (credentials): ${report.redacted.join(', ')}.`);
 }
 const days=Object.keys(report?.perDay||{}).sort(),entries=days.reduce((t,d)=>t+(report.perDay[d].entries||0),0);
 if(report?.perDay&&entries!==(counts.activity||0))problems.push(`The day summaries list ${entries} entries, but the backup holds ${counts.activity||0}.`);
 const unindexed=archive?Object.keys(archive).filter(k=>k.startsWith('legacy-unindexed:')):[];
 if(unindexed.length)notes.push(`${unindexed.length} day log(s) were not in the day index and are kept as archive only: ${unindexed.slice(0,5).map(k=>k.split(':').slice(1).join(':')).join(', ')}${unindexed.length>5?'…':''}.`);
 const summary={
  app:manifest.sourceAppVersion,exportedAt:manifest.exportedAt,workspace:manifest.sourceId,
  firstDay:days[0]||null,lastDay:days.at(-1)||null,daysWithEntries:days.filter(d=>report.perDay[d].entries>0).length,
  entries:counts.activity||0,minutes:report?.totals?.activityMinutes??null,expenses:report?.totals?.expenseAmount??null,
  categories:counts.activityDefinition||0,metrics:report?.totals?.metricObservations??0,spirit:counts.spiritState||0,records:Array.isArray(records)?records.length:0,
  deviceSettings:'device-settings.json' in files,
 };
 if(!summary.spirit)notes.push('No Spirit state is in this backup (normal if Spirit has not learned anything yet, or the backup was made before v0.9.22).');
 notes.push('Companions, their records and their private files live in your Supabase project, not in this backup.');
 return {ok:problems.length===0,problems,notes,summary};
}

const same=(a,b)=>process.platform==="win32"?a.toLowerCase()===b.toLowerCase():a===b;
if(process.argv[1]&&same(path.resolve(process.argv[1]),fileURLToPath(import.meta.url))){
 const input=process.argv[2];
 if(!input){console.error('Usage: npm run check-backup -- <backup.zip>');process.exit(1);}
 let buffer;try{buffer=fs.readFileSync(input);}catch(e){console.error('ERROR cannot read '+input+': '+e.message);process.exit(1);}
 const r=checkBackup(buffer),s=r.summary;
 if(s){
  console.log(`Backup from Personal OS ${s.app}, made ${s.exportedAt}`);
  console.log(`  ${s.entries} entries on ${s.daysWithEntries} days (${s.firstDay||'none'} to ${s.lastDay||'none'}), ${s.minutes??'?'} minutes in total`);
  console.log(`  ${s.categories} categories, ${s.metrics} metric readings, expenses totalling ${s.expenses??'?'}`);
  console.log(`  ${s.spirit} Spirit record(s); device settings ${s.deviceSettings?'included':'not included'}; ${s.records} records in all`);
 }
 for(const n of r.notes)console.log('Note: '+n);
 for(const p of r.problems)console.log('PROBLEM: '+p);
 console.log(r.ok?'\nOK: this backup is complete and consistent. Compare the numbers above with the app before relying on it.':'\nNOT OK: do not rely on this backup. Make a new one from Data & migration.');
 process.exit(r.ok?0:1);
}
