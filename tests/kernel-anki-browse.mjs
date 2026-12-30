// Browse (src/kernel/ankibrowse.js): which notes are shown, in which order, and what a change to several writes.
import assert from 'node:assert/strict';
import {ankiBrowse,ankiBrowseCount,ankiDateRange,ankiDayStart,ankiStanding,ankiTags,ankiMoveNotes,ankiTagNotes,ANKI_BROWSE,ANKI_NO_TAG} from '../src/kernel/ankibrowse.js';
import {ankiPlainText} from '../src/kernel/anki.js';
import {voicePlain} from '../src/kernel/voice.js';
process.env.TZ='America/New_York';let n=0;const is=(a,b,why)=>{assert.deepEqual(a,b,why);n++;};
const at=(y,mo,d,h=12,mi=0)=>new Date(y,mo-1,d,h,mi).getTime(),now=at(2026,12,30,15,8);
const decks=[['1','Default'],['2','Med'],['3','Med::Renal'],['4','Medieval'],['sh.a.9','Bio · Ana']].map(([id,name])=>({id,name}));
const notes=[
 {id:'a',text:'The {{c1::proximal tubule}}',extra:'sodium',tags:['Renal::PCT','high'],deckId:'3',created:at(2026,12,30,0,0),modified:at(2026,12,30,9)},
 {id:'b',text:'{{c1::NKCC2}} and {{c2::loop}}',tags:['renal'],deckId:'3',created:at(2026,12,24,0,0),modified:at(2026,12,29,23,59)},
 {id:'c',text:'{{c1::Castles}}',tags:[],deckId:'4',created:at(2026,12,23,23,59),modified:at(2026,12,1)},
 {id:'d',text:'{{c1::Heart}}',tags:['renality'],deckId:'2',created:at(2025,6,1),modified:0},
 {id:'e',text:'{{c1::Cell}}',tags:['bio'],deckId:'sh.a.9',created:at(2026,12,30,8),modified:at(2026,12,30,8)}];
const cards=[['a1','a','3',{type:0,queue:0}],['b1','b','3',{type:2,queue:2,due:100,lapses:1}],['b2','b','1',{type:2,queue:2,due:101,lapses:4}],['c1','c','4',{type:2,queue:-1,due:5,lapses:2}],['d1','d','2',{type:3,queue:1,due:9}],['e1','e','sh.a.9',{type:0,queue:-1}]].map(([id,noteId,deckId,x])=>({id,noteId,deckId,lapses:0,...x}));
const m={notes:new Map(notes.map(x=>[x.id,x])),decks,deckById:new Map(decks.map(d=>[d.id,d])),cardsByNote:new Map(notes.map(x=>[x.id,cards.filter(c=>c.noteId===x.id)]))};
const whose=id=>id==='sh.a.9'?'with-me':['2','3'].includes(id)?'by-me':'personal',ctx={now,daysElapsed:100,whose,lookOnly:c=>c.id==='e1'},find=f=>ankiBrowse(m,f,ctx).map(r=>r.note.id).join('');

is(find({}),'aebcd','last edited first; one never edited stands by when it was added');is(find({sort:'edited-old'}),'dcbea');is(find({sort:'added'}),'eabcd');is(find({sort:'added-old'}),'dcbae');is(find({sort:'forgotten'}),'bcaed','the most forgotten card of each');
is(find({deck:'2'}),'abd','a deck holds its subdecks, not one whose name only begins alike');is(find({deck:'1'}),'b','a card moved alone is found where it is');is(find({deck:'gone'}),'');
is(find({tag:'renal'}),'ab','a tag holds the tags under it, in any case');is(find({tag:'renal::pct'}),'a');is(find({tag:ANKI_NO_TAG}),'c');
is(find({whose:'personal'}),'bc');is(find({whose:'by-me'}),'abd');is(find({whose:'with-me'}),'e');
is(find({state:'new'}),'a','a friend’s card to look at is not one to study');is(find({state:'due'}),'b');is(find({state:'learning'}),'d');is(find({state:'suspended'}),'c');is(find({state:'hard'}),'bc');
is(find({state:'due',deck:'1'}),'','the same card has to be in the deck and due');is(find({state:'hard',deck:'1'}),'b');
is(find({added:'today'}),'ae','from midnight');is(find({added:'7'}),'aeb','today and the six days before');is(find({added:'30'}),'aebc');is(find({edited:'today'}),'ae');
is(find({added:'dates',addedFrom:'2026-12-23',addedTo:'2026-12-24'}),'bc','both days whole');is(find({added:'dates',addedFrom:'2026-12-24',addedTo:'2026-12-23'}),'bc','in either order');is(find({added:'dates',addedTo:'2025-12-31'}),'d');is(find({added:'dates',addedFrom:'2026-12-30'}),'ae');is(find({added:'dates'}),'aebcd','no day chosen yet narrows nothing');
is(find({text:'TUBULE sodium'}),'a');is(find({text:'med::renal nkcc2'}),'b','words of the deck count too');is(find({text:'loop',tag:'high'}),'');is(find({text:'c1'}),'','the marks of a deletion are not its text');
is(ankiDayStart(at(2026,11,2),1),at(2026,11,1,0),'the day the clocks change has 25 hours');is(ankiDateRange('','','',now),null);is(ankiDateRange('dates','2026-1-1','',now),null,'half a date');
is([{queue:-1,type:2},{queue:0,type:0},{queue:1,type:1},{queue:2,type:2,due:100},{queue:2,type:2,due:101}].map(c=>ankiStanding(c,100)),['suspended','new','learning','due','later']);
is(ankiBrowseCount({...ANKI_BROWSE,text:'x',sort:'added'}),0);is(ankiBrowseCount({...ANKI_BROWSE,tag:'x',added:'dates',edited:'7'}),2,'dates not chosen do not count');
is(ankiTags(notes).map(t=>t.tag+t.count),['bio1','high1','Renal2','Renal::PCT1','renality1'],'a parent tag counts what is under it, once a note');
/* A line of a list is a line: its words do not run into the next one's. */
is(ankiPlainText('Causes:<ul><li>low {{c1::K}}</li><li>low Ca</li></ul>end<div>x</div>y'),'Causes: low K low Ca end x y');
is(voicePlain('They cause:<ul><li>low <b>K</b></li><li>low Ca</li></ul>'),'They cause:\nlow K\nlow Ca','and said line by line');

{const r=ankiMoveNotes(m,['a','b','zz'],'1',now);is(r.notes,2);is(Object.keys(r.patch).sort(),['card:a1','card:b1','note:a','note:b'],'the card already there is left alone');is(r.patch['card:b1'].deckId,'1');is(r.patch['card:b1'].due,100,'its schedule stays');is(r.patch['note:a'].modified,now);is(r.before['note:a'].deckId,'3');assert.ok(!('id' in r.patch['note:a']));}
{const r=ankiMoveNotes(m,['a'],'3',now);is([r.notes,Object.keys(r.patch).length],[0,0],'nothing to do writes nothing');}
{const r=ankiTagNotes(m,['a','b','c'],{add:['Renal','new']},now);is(r.patch['note:b'].tags,['renal','new'],'a tag it has in another case is not added again');is(r.patch['note:c'].tags,['Renal','new']);is(r.before['note:c'].tags,[]);}
{const r=ankiTagNotes(m,['a','b','c'],{remove:['RENAL']},now);is([r.notes,r.patch['note:b'].tags],[1,[]],'only that tag, not the ones under it');}
is(notes[1].tags,['renal'],'nothing is changed in place');
console.log('PASS kernel-anki-browse: '+n+' checks');
