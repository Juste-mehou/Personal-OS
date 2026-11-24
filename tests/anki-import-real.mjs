// Anki import against a real collection export (src/kernel/ankiimport.js). The file is personal, so
// it is not in the repository: set ANKI_COLPKG to a .colpkg path (default: ~/anki-in/col.colpkg);
// without one the test is skipped. Every card is checked against its SQLite row; counts, the deck
// tree, presets and histories must match; the converted notes must render as clozes or occlusions.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import initSqlJs from 'sql.js';import {decompress} from 'fzstd';
import {ankiUnzip,ankiReadTables,ankiConvertCollection,ankiMergeRecords,ankiPatchCollation} from '../src/kernel/ankiimport.js';
import {ankiTiming,ankiBuildQueue,ankiClozeNumbers,ankiAnswer,ankiStudiedToday} from '../src/kernel/anki.js';
const file=process.env.ANKI_COLPKG||path.join(os.homedir(),'anki-in/col.colpkg');
if(!fs.existsSync(file)){console.log('SKIP anki-import-real: no collection at '+file);process.exit(0);}
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const files=await ankiUnzip(new Uint8Array(fs.readFileSync(file)));
check('package holds the collection',files.has('collection.anki21b')||files.has('collection.anki21')||files.has('collection.anki2'));
const raw=files.get('collection.anki21b')?decompress(files.get('collection.anki21b')):files.get('collection.anki21')||files.get('collection.anki2');
const SQL=await initSqlJs();const db=new SQL.Database(ankiPatchCollation(raw));
const tables=ankiReadTables(db);
const t0=Date.now();const {records,report}=ankiConvertCollection(tables,{nowMs:Date.parse('2026-11-24T14:30:00Z')});const ms=Date.now()-t0;
const q=sql=>db.exec(sql)[0]?.values||[];
const n=k=>Number(q(k)[0][0]);
check('counts: cards, reviews, decks match SQLite ('+ms+' ms)',report.cards===n('select count(*) from cards')&&report.reviews===n('select count(*) from revlog where cid in (select id from cards)')&&report.decks===n('select count(*) from decks'),JSON.stringify(report));
const noteRows=n('select count(*) from notes'),ioRows=n("select count(*) from notes where mid in (select id from notetypes where name like '%Image Occlusion%')");
const groups=new Set(q("select substr(flds,1,instr(flds,'-ao-')-1) from notes where mid in (select id from notetypes where name like '%Image Occlusion%')").map(r=>r[0])).size;
check('notes: one per Anki note, image-occlusion masks grouped by image',report.notes===noteRows-ioRows+groups,report.notes+' vs '+noteRows+' - '+ioRows+' + '+groups);
// Every card row, field by field.
let bad=0;const cardRows=q('select id,nid,did,ord,type,queue,due,ivl,factor,reps,lapses,left from cards');
for(const [id,nid,did,ord,type,queue,due,ivl,factor,reps,lapses,left] of cardRows){const c=records['card:'+id];
 if(!c||c.deckId!==String(did)||c.type!==type||c.queue!==queue||c.due!==due||c.ivl!==ivl||c.factor!==factor||c.reps!==reps||c.lapses!==lapses||c.left!==left%1000){bad++;if(bad<4)console.log('  card mismatch',id,c);}
 const hist=n('select count(*) from revlog where cid='+id);if(c&&c.history.length!==hist){bad++;}}
check('every card keeps its scheduling row and full history',bad===0,bad+' mismatches');
// Notes render: every cloze note has at least one deletion, and every card's ord exists in its note.
let noCloze=0,badOrd=0,occl=0;
for(const [k,c] of Object.entries(records)){if(!k.startsWith('card:'))continue;const note=records['note:'+c.noteId];if(!note){badOrd++;continue;}
 if(note.kind==='cloze'){const nums=ankiClozeNumbers(note.text);if(!nums.length)noCloze++;else if(!nums.includes(c.ord))badOrd++;}
 else{occl++;if(!note.masks.some(m=>m.n===c.ord))badOrd++;}}
check('every card points at a deletion or a mask of its note (missing deletions reported)',noCloze===0&&badOrd===report.skipped.filter(x=>/no longer has that deletion/.test(x)).length,noCloze+' notes without clozes, '+badOrd+' bad ords');
check('image occlusion notes carry image, masks pending media, mode',Object.values(records).filter(r=>r.kind==='occlusion').every(r=>r.image&&r.masks.length&&r.masks.every(m=>m.file&&m.shape==='pending')&&['all','one'].includes(r.occlude)));
// Reversed pairs: a note with two cards has c1 and c2, and the front-to-back card is ord 2.
const rev=q("select n.id from notes n join notetypes t on t.id=n.mid where t.name like 'G%n%ralit%' limit 1")[0]?.[0];
if(rev){const note=records['note:'+rev],cards=Object.values(records).filter(r=>r.noteId===String(rev));check('a reversed pair becomes one note with c1/c2 and two cards',/\{\{c1::.*\}\}<br>\{\{c2::.*\}\}/.test(note.text)&&cards.length===2&&cards.some(c=>c.ord===2)&&cards.some(c=>c.ord===1),note.text);}
// Presets decode to sensible values; the deck tree uses ::.
const presets=Object.entries(records).filter(([k])=>k.startsWith('preset:')).map(([k,p])=>({...p,id:k.slice(7)}));
check('presets decoded',presets.length===n('select count(*) from deck_config')&&presets.every(p=>p.newPerDay>=0&&p.reviewsPerDay>=0&&p.maxInterval>0&&p.learnSteps.length>=0&&p.initialEase>1),JSON.stringify(presets.map(p=>[p.name,p.learnSteps,p.newPerDay,p.reviewsPerDay,p.initialEase,p.easyMult])));
check('decks use :: and keep their preset',Object.values(records).filter(r=>r.presetId).every(d=>!d.name.includes('\x1f')&&records['preset:'+d.presetId]));
check('meta: creation time, rollover, offset',records.meta.crt===n('select crt from col')&&records.meta.rollover===4&&records.meta.creationOffset===-60,JSON.stringify(records.meta));
// Timing agrees with Anki's day count: review cards due today or earlier are the ones Anki shows.
const timing=ankiTiming(records.meta.crt,records.meta.creationOffset,Date.parse('2026-11-24T14:30:00-05:00'),records.meta.rollover);
check('today is Anki day 2487',timing.daysElapsed===2487,String(timing.daysElapsed));
const cards=Object.entries(records).filter(([k])=>k.startsWith('card:')).map(([k,c])=>({...c,id:k.slice(5)})),decks=Object.entries(records).filter(([k])=>k.startsWith('deck:')).map(([k,d])=>({...d,id:k.slice(5)})),presetMap=new Map(presets.map(p=>[p.id,p]));
const queue=ankiBuildQueue({cards,decks,presets:presetMap,rootId:'1',timing});
const dueReviews=n('select count(*) from cards where queue=2 and due<=2487 and did in (select id from decks where name=\'Be a rounded person\' or name like \'Be a rounded person\x1f%\')');
check('queue for a deck: due reviews bounded by the SQLite count',queue.counts.review<=dueReviews&&queue.counts.review>0,queue.counts.review+' vs '+dueReviews);
// Answering a real card changes only that card and appends one history entry.
const sample=cards.find(c=>c.queue===2&&c.due<=timing.daysElapsed);
const after=ankiAnswer(sample,3,presetMap.get(decks.find(d=>d.id===sample.deckId).presetId),timing,Date.now(),5000);
check('answering appends history and reschedules',after.card.history.length===sample.history.length+1&&after.card.due>timing.daysElapsed&&after.card.reps===sample.reps+1);
// Merge: importing again changes nothing; a newer review on either side wins.
const again=ankiConvertCollection(tables,{nowMs:1}).records;
const merged=ankiMergeRecords({...records,['card:'+sample.id]:after.card},again);
check('re-import keeps the OS review that is newer',merged.records['card:'+sample.id].history.length===after.card.history.length&&merged.report.updatedCards===0&&merged.report.newCards===0);
console.log('  '+JSON.stringify({...report,mediaNames:report.mediaNames.length,skipped:report.skipped.length}));
const failed=results.filter(x=>!x).length;console.log((failed?'FAIL ':'PASS ')+'anki-import-real: '+(results.length-failed)+'/'+results.length);if(failed)process.exit(1);
