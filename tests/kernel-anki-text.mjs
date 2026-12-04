// Anki text import (src/kernel/ankitext.js): Anki's text format read the way Anki reads it, notes
// converted as the package import converts them, and a second import adding nothing twice.
import {ankiParseText,ankiTextRecords} from '../src/kernel/ankitext.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const show=x=>JSON.stringify(x);

// 1. The owner's usual file: tab separator, Cloze, a deck, one note per line.
let p=ankiParseText('#separator:tab\n#notetype:Cloze\n#deck:Biology::Cells\nThe {{c1::mitochondria}} makes ATP, through {{c2::oxidative phosphorylation}}.\tExtra fact\nA {{c1::ribosome}} reads mRNA.\n');
check('cloze lines with a deck',eq(p.notes.map(n=>[n.line,n.text,n.extra]),[[4,'The {{c1::mitochondria}} makes ATP, through {{c2::oxidative phosphorylation}}.','Extra fact'],[5,'A {{c1::ribosome}} reads mRNA.','']])&&p.deck==='Biology::Cells'&&p.separator==='\t',show(p));
// 2. Separator names and literal characters.
check('Semicolon by name',eq(ankiParseText('#separator:Semicolon\nfront;back').notes.map(n=>n.text),['front<br>{{c1::back}}']));
check('pipe by character',eq(ankiParseText('#separator:|\nfront|back').notes.map(n=>n.text),['front<br>{{c1::back}}']));
// 3. Without a header: tabs if any; commas only in a .csv; otherwise the whole line is the cloze.
p=ankiParseText('The {{c1::heart}}, a muscle, pumps blood.\nThe {{c1::lungs}} exchange gases.');
check('no separator: a line with commas stays one cloze',p.separator===null&&eq(p.notes.map(n=>n.text),['The {{c1::heart}}, a muscle, pumps blood.','The {{c1::lungs}} exchange gases.']),show(p));
check('no header, tabs: split by tab',eq(ankiParseText('Capital of France\tParis').notes.map(n=>n.text),['Capital of France<br>{{c1::Paris}}']));
check('a .csv splits by commas',eq(ankiParseText('Capital of Peru,Lima',{fileName:'geo.csv'}).notes.map(n=>n.text),['Capital of Peru<br>{{c1::Lima}}']));
// 4. Quoted fields: the separator and newlines inside, "" for a quote; an unclosed quote is a plain character.
p=ankiParseText('#separator:Comma\n#notetype:Basic\n"Say ""hi"", then wave","line one\nline two"\nnext,row');
check('quoted fields',eq(p.notes.map(n=>[n.line,n.text]),[[3,'Say "hi", then wave<br>{{c1::line one<br>line two}}'],[5,'next<br>{{c1::row}}']]),show(p.notes));
check('a quote that does not close is kept',eq(ankiParseText('#separator:tab\n"Know thyself" is {{c1::Delphic}}\t').notes.map(n=>n.text),['"Know thyself" is {{c1::Delphic}}']));
// 5. Plain text keeps <, > and & as typed; #html:true keeps tags; without the header, tags in the text mean HTML.
check('plain text escapes',eq(ankiParseText('#html:false\nIf {{c1::x < y}} & y > 0').notes.map(n=>n.text),['If {{c1::x &lt; y}} &amp; y &gt; 0']));
check('html:true keeps tags',eq(ankiParseText('#html:true\n<b>{{c1::bold}}</b>').notes.map(n=>n.text),['<b>{{c1::bold}}</b>']));
check('html detected from <br>',eq(ankiParseText('line<br>{{c1::two}}').notes.map(n=>n.text),['line<br>{{c1::two}}']));
// 6. Notetypes: Basic, reversed, optional reversed; inferred from the line when not named.
check('Basic (and reversed card)',eq(ankiParseText('#separator:tab\n#notetype:Basic (and reversed card)\nchat\tcat').notes.map(n=>n.text),['{{c1::chat}}<br>{{c2::cat}}']));
check('optional reversed: only when the third field is filled',eq(ankiParseText('#separator:tab\n#notetype:Basic (optional reversed card)\na\tb\ty\nc\td\t').notes.map(n=>n.text),['{{c1::a}}<br>{{c2::b}}','c<br>{{c1::d}}']));
check('a back with :: stays one answer',eq(ankiParseText('#separator:tab\nRatio\t1::2').notes.map(n=>n.text),['Ratio<br>{{c1::1:​:2}}']));
// 7. Tags from the header and a column; deck and notetype columns; comments and blank lines skipped, line numbers true.
p=ankiParseText('#separator:tab\n#tags:bio exam\n#tags column:3\n#deck column:4\n# a comment\n\nThe {{c1::cell}} membrane\tlipids\tmembranes\tBio::Cells\n#another comment\nFront\tBack\t\t');
check('tags, deck column, comments',eq(p.notes.map(n=>[n.line,n.text,n.extra,n.tags,n.deck]),[[7,'The {{c1::cell}} membrane','lipids',['bio','exam','membranes'],'Bio::Cells'],[9,'Front<br>{{c1::Back}}','',['bio','exam'],null]]),show(p.notes));
check('columns header names the tags column',eq(ankiParseText('#separator:tab\n#columns:Text\tTags\n{{c1::x}} y\tt1 t2').notes.map(n=>n.tags),[['t1','t2']]));
// 8. What is skipped says why, with its line.
p=ankiParseText('#separator:tab\nno deletion here\n#notetype:Basic\nonly front\t\n');
check('skipped lines',eq(p.skipped,[{line:2,reason:'no cloze deletion like {{c1::…}} and no back'},{line:4,reason:'no cloze deletion like {{c1::…}} and no back'}]),show(p));
check('image occlusion is refused',ankiParseText('#notetype:Image Occlusion\nx').skipped[0].reason.includes('Anki package'));
check('a Basic line without a back',eq(ankiParseText('#separator:tab\n#notetype:Basic\nonly front\t').skipped,[{line:3,reason:'no back'}]));
check('a BOM and Windows line ends',eq(ankiParseText('﻿#separator:tab\r\n{{c1::a}} b\r\n').notes.map(n=>[n.line,n.text]),[[2,'{{c1::a}} b']]));

// ---- Records ----
const coll=()=>({notes:new Map([['10',{kind:'cloze',text:'A {{c1::ribosome}} reads mRNA.',extra:'',tags:['old'],deckId:'1'}],['11',{kind:'cloze',text:'x & y {{c1::z}}\nnext',extra:'kept',tags:[],deckId:'1'}]]),
 cards:[{id:'20',noteId:'10',ord:1,deckId:'1',type:0,due:7},{id:'21',noteId:'11',ord:1,deckId:'1',type:2,due:400}],decks:[{id:'1',name:'Default',presetId:'1'},{id:'2',name:'Biology',presetId:'1'}]});
p=ankiParseText('#separator:tab\n#notetype:Cloze\n#deck:Biology::Cells\nThe {{c1::mitochondria}} makes {{c2::ATP}}.\tExtra fact\nA {{c1::ribosome}} reads mRNA.\tnew extra\n');
let r=ankiTextRecords(p,coll(),{deckId:'1',nowMs:1000});
const keys=Object.keys(r.patch).sort();
check('a missing deck is made under its parent',Object.entries(r.patch).filter(([k])=>k.startsWith('deck:')).map(([,d])=>d.name).join()==='Biology::Cells'&&eq(r.report.decks,['Biology::Cells']),show(r.patch));
const note=Object.entries(r.patch).find(([k,v])=>k.startsWith('note:')&&v.text.startsWith('The'));const deckId=Object.entries(r.patch).find(([k])=>k.startsWith('deck:'))[0].slice(5);
check('a new note, in the file\'s deck',note&&note[1].deckId===deckId&&note[1].extra==='Extra fact'&&note[1].kind==='cloze',show(note));
const cards=Object.entries(r.patch).filter(([k])=>k.startsWith('card:')).map(([,c])=>c);
check('a new card per deletion, new, after the last new position',eq(cards.map(c=>[c.ord,c.type,c.queue,c.due,c.deckId,c.noteId]),[[1,0,0,8,deckId,note[0].slice(5)],[2,0,0,9,deckId,note[0].slice(5)]]),show(cards));
check('the same text updates the note, keeps its cards and deck',eq(r.patch['note:10'],{kind:'cloze',text:'A {{c1::ribosome}} reads mRNA.',extra:'new extra',tags:['old'],deckId:'1',modified:1000})&&!cards.some(c=>c.noteId==='10'),show(r.patch['note:10']));
check('report',eq({added:r.report.added,cards:r.report.cards,updated:r.report.updated,unchanged:r.report.unchanged},{added:1,cards:2,updated:1,unchanged:0}),show(r.report));
check('previous: undefined for new records, the old note for an update',Object.entries(r.previous).every(([k,v])=>k==='note:10'?v.extra===''&&v.tags[0]==='old'&&!('id' in v):v===undefined)&&eq(Object.keys(r.previous).sort(),keys),show(r.previous));
check('new ids are not in use',keys.filter(k=>k!=='note:10').every(k=>!['10','11','20','21','1','2'].includes(k.split(':')[1])),show(keys));
// The same file again: nothing new, nothing changed.
const c2=coll();for(const [k,v] of Object.entries(r.patch)){const id=k.split(':')[1];if(k.startsWith('note:'))c2.notes.set(id,v);else if(k.startsWith('card:'))c2.cards.push({...v,id});else c2.decks.push({...v,id});}
r=ankiTextRecords(p,c2,{deckId:'1',nowMs:2000});
check('a second import adds nothing twice',eq(r.patch,{})&&r.report.added===0&&r.report.unchanged===2,show(r));
// Written in the editor or imported, the same text is the same note; a repeated line adds one note.
r=ankiTextRecords(ankiParseText('#html:false\n#separator:tab\n"x & y {{c1::z}}\nnext"\n{{c1::q}} once\n{{c1::q}} once\t'),coll(),{deckId:'1',nowMs:3000});
check('editor text matches imported text; repeated lines add one note',r.report.added===1&&r.report.unchanged===2&&r.report.cards===1,show(r.report));
// No deck named: the deck chosen on screen; an id in the header is that deck.
r=ankiTextRecords(ankiParseText('{{c1::a}} b'),coll(),{deckId:'2',nowMs:4000});
check('the deck chosen on screen',Object.values(r.patch).find(v=>v.kind).deckId==='2');
r=ankiTextRecords(ankiParseText('#deck:2\n{{c1::a}} b'),coll(),{deckId:'1',nowMs:4000});
check('#deck with an id',Object.values(r.patch).find(v=>v.kind).deckId==='2');

const failed=results.filter(x=>!x).length;
console.log(failed?`FAIL kernel-anki-text: ${failed} of ${results.length}`:`PASS kernel-anki-text: ${results.length} checks`);
if(failed)process.exit(1);
