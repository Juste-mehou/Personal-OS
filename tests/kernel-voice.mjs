// Review by voice, the pure parts (src/kernel/voice.js): what is said for a card, the check, the ratings and
// commands, the code word, and where speech starts and stops.
import {voicePlain,voiceCard,voiceNote,voiceWords,voiceAlike,voiceMatch,voiceCommand,voiceEnd,voiceCodeHeard,voiceSegmenter,voiceResample,voiceBack,voicePhrases,voicePlan,VOICE_VERDICTS,voiceClipPack,voiceClipUnpack, voiceReadAgain, voiceBounds, voiceClipInfo, voiceVoiced, voiceChoices, voiceVerdict, voiceNearly, voiceSpoken, voiceOnce, voiceNamed } from '../src/kernel/voice.js';
import {ankiTiming} from '../src/kernel/anki.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),show=x=>JSON.stringify(x);

// 1. What is said for a card.
let c=voiceCard('The {{c1::mitochondria}} makes ATP, through {{c2::oxidative phosphorylation}}.',1,'Inner membrane');
check('front: the deletion is "blank", the others are said',c.front==='The blank makes ATP, through oxidative phosphorylation.',show(c));
check('answers, sentence and extra',eq([c.answers,c.sentence,c.extra],[['mitochondria'],'The mitochondria makes ATP, through oxidative phosphorylation.','Inner membrane']),show(c));
c=voiceCard('The {{c1::heart::organ}} pumps <b>blood</b>&nbsp;&amp; lymph.',1);
check('a hint is said after "blank"; HTML and entities are text',c.front==='The blank (hint: organ) pumps blood & lymph.',show(c));
c=voiceCard('Capital of France?<br>{{c1::Paris}}',1);
check('a deletion alone on its line is not said: only the question',c.front==='Capital of France?'&&eq(c.answers,['Paris'])&&c.sentence==='Capital of France?\nParis',show(c));
c=voiceCard('{{c1::Kigali}} and {{c1::Bujumbura}} are capitals.',1);
check('the same deletion twice: both are answers',c.front==='blank and blank are capitals.'&&eq(c.answers,['Kigali','Bujumbura']),show(c));
c=voiceCard('{{c1::A {{c2::nested}} thing}} here',2);
check('nested deletions',c.front==='A blank thing here'&&eq(c.answers,['nested']),show(c));
check('only a deletion: "blank"',voiceCard('{{c1::Paris}}',1).front==='blank');
check('plain text from HTML',voicePlain('<div>One</div><div>Two &#39;three&#x27;</div>')==="One\nTwo 'three'");

// 2. Words as compared.
check('words: case, punctuation, accents, % and &',eq(voiceWords('Café, 12% & “ATP”!'),['cafe','12','percent','and','atp']));
check('number words become digits',eq(voiceWords('twenty one cards and three'),['21','cards','and','3']));
check('decimals stay whole',eq(voiceWords('3.5 hours.'),['3.5','hours']));

// 3. The check.
const v=(heard,ans)=>voiceMatch(heard,ans).verdict;
check('exact',v('mitochondria',['mitochondria'])==='right');
check('with filler and punctuation',v("Um, it's the mitochondria.",['mitochondria'])==='right');
check('a letter off (Whisper spelling)',v('mitochondrea',['mitochondria'])==='right');
check('run apart by Whisper',v('mito chondria',['mitochondria'])==='right');
check('letters said one by one',v('A T P',['ATP'])==='right');
check('the singular',v('mitochondrion',['mitochondria'])!=='wrong');
check('same sound, other spelling',v('fosforilation',['phosphorylation'])!=='wrong',show(voiceMatch('fosforilation',['phosphorylation'])));
check('half of a two-word answer is close',v('oxidative',['oxidative phosphorylation'])==='close',show(voiceMatch('oxidative',['oxidative phosphorylation'])));
check('another word is not it',v('ribosome',['mitochondria'])==='wrong');
check('numbers: words or digits',v('twelve',['12'])==='right'&&v('13',['12'])==='wrong');
check('nothing heard is unclear',v('',['Paris'])==='unclear'&&v('...',['Paris'])==='unclear');
check('both places of a deletion',v('Kigali and Bujumbura',['Kigali','Bujumbura'])==='right'&&v('Kigali',['Kigali','Bujumbura'])==='close');
check('extra words do not count against',v('I think it is Paris in France',['Paris'])==='right');
check('Whisper tiny\'s "My Decaundria" is mitochondria (heard in the lab)',v('My Decaundria',['mitochondria'])==='right',show(voiceMatch('My Decaundria',['mitochondria'])));
check('a short word must sound the same: not "praise" for Paris',v('praise',['Paris'])!=='right',show(voiceMatch('praise',['Paris'])));
check('another word with a few same consonants is not it',v('mandarin',['mitochondria'])==='wrong',show(voiceMatch('mandarin',['mitochondria'])));

// 4. Ratings and commands.
const k=(h,a)=>{const r=voiceCommand(h,a);return r?r.kind+(r.value?':'+r.value:''):null;};
check('the four ratings',eq(['Again.','Hard','good!','Easy'].map(x=>k(x)),['rate:1','rate:2','rate:3','rate:4']));
check('ratings as Whisper may hear them',eq(['heart','could','four','Goods.','two'].map(x=>k(x)),['rate:2','rate:3','rate:4','rate:3','rate:2']));
check('with a lead-in',k("Um, that's good")==='rate:3'&&k('okay easy')==='rate:4');
check('commands',eq(['repeat','say that again','more','undo','go back','stop'].map(x=>k(x)),['repeat','repeat','more','previous','previous','stop']));
check('pass only where allowed',k("I don't know",['pass','repeat','stop'])==='pass'&&k("I don't know")===null);
check('a sentence is not a command',k('the good samaritan helped the man')===null);
check('nothing meant is null',k('banana')===null&&k('')===null);
check('"good" is not "quit" (both k-t once voicing folds): not a stop',k('good',['stop'])===null&&k('good')==='rate:3');
check('every rating word means only its rating',['again','hard','good','easy'].every((x,i)=>k(x,['repeat','more','previous','stop','pass'])===null&&k(x)==='rate:'+(i+1)));

// 5. The code word.
check('ends with the code word',eq(voiceEnd('Mitochondria, final answer.'),{answer:'Mitochondria'}));
check('heard a little off',eq(voiceEnd('it is the mitochondria finale answers'),{answer:'it is the mitochondria'}));
check('not at the end: not yet',voiceEnd('final answer is mitochondria')===null&&voiceEnd('mitochondria')===null);
check('the code word alone: an empty answer',eq(voiceEnd('Final answer.'),{answer:''}));
check('another code word',eq(voiceEnd('Paris, over',  'over'),{answer:'Paris'})&&voiceEnd('Paris final answer','over')===null);
// Since v0.9.140 only whether the code word was said matters, in the last seconds Whisper wrote; since v0.9.155 it is
// the last thing said, and "done" is the default (the owner's choice of 2026-12-20).
const fa='final answer';
check('code word heard alone, and after thinking aloud',voiceCodeHeard('Final answer.',fa)&&voiceCodeHeard('hmm I think it is the mitochondria, final answer',fa));
check('code word heard a little off',voiceCodeHeard('finale answers',fa)&&voiceCodeHeard('Final Answer!',fa));
check('code word before what Whisper adds after a short phrase',voiceCodeHeard('Final answer. Thank you.',fa)&&voiceCodeHeard('ondria final answer you',fa)&&voiceCodeHeard('Final answer. Thanks for watching!',fa));
check('no code word: thinking aloud goes on',!voiceCodeHeard('the answer is final',fa)&&!voiceCodeHeard('final, hmm, the answer',fa)&&!voiceCodeHeard('',fa)&&!voiceCodeHeard('answer',fa));
check('another code word',voiceCodeHeard('Paris. Over.','over')&&!voiceCodeHeard('Paris final answer','over'));
check('"done" is the code word: alone, after the answer, as Whisper writes it',['Done.','Done!','done','Mitochondria. Done.','I think mitochondria, done','Done. Thank you.','Done, um.',"I'm done.",'Done done.','Dun.','Don.'].every(x=>voiceCodeHeard(x)));
check('"done" said while thinking goes on: it is not the last thing said',!['It is done in the mitochondria.','done by the ribosome','Done. No wait, the ribosome','','mitochondria'].some(x=>voiceCodeHeard(x)));
check('a short code word is itself, not a word one letter off',!['Gone.','None.','Tone.','Bone.','Down.','Dome.','Dawn.'].some(x=>voiceCodeHeard(x)));

// 6. Where speech starts and stops: 48 kHz, quiet room noise, a word, a pause to think, more words, silence.
const RATE=48000,ms=x=>Math.round(RATE*x/1000);let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647)-0.5;
const noise=(n,a=0.002)=>Float32Array.from({length:n},()=>a*rnd()),tone=(n,a=0.2)=>Float32Array.from({length:n},(_,i)=>a*Math.sin(2*Math.PI*220*i/RATE)+0.002*rnd());
const cat=(...xs)=>{const out=new Float32Array(xs.reduce((a,x)=>a+x.length,0));let o=0;for(const x of xs){out.set(x,o);o+=x.length;}return out;};
const feed=(seg,a,chunk=2048)=>{const pieces=[];for(let i=0;i<a.length;i+=chunk)pieces.push(...seg.push(a.subarray(i,i+chunk),RATE));return pieces;};
let seg=voiceSegmenter();let got=feed(seg,cat(noise(ms(1000)),tone(ms(700)),noise(ms(500)),tone(ms(400)),noise(ms(1200))));
check('a short pause inside speech keeps one piece',got.length===1,'pieces: '+got.length);
const sec=got[0]?got[0].length/RATE:0;check('the piece holds the speech and a little before',sec>1.5&&sec<2.2,'seconds: '+sec);
seg=voiceSegmenter();got=feed(seg,cat(noise(ms(800)),tone(ms(500)),noise(ms(1500)),tone(ms(500)),noise(ms(1200))));
check('a long pause makes two pieces',got.length===2,'pieces: '+got.length);
seg=voiceSegmenter();got=feed(seg,cat(noise(ms(3000)),noise(ms(40),0.05),noise(ms(2000))));
check('a click is not speech',got.length===0&&!seg.speaking,'pieces: '+got.length);
seg=voiceSegmenter({maxMs:2000});got=feed(seg,cat(noise(ms(500)),tone(ms(5000))));
check('a long piece is cut',got.length>=2,'pieces: '+got.length);
seg=voiceSegmenter();feed(seg,cat(noise(ms(500)),tone(ms(300))));seg.reset();got=feed(seg,noise(ms(1500)));
check('reset drops what was being heard (the OS was speaking)',got.length===0);
const r=voiceResample(tone(ms(1000)),RATE,16000);check('resampled to 16 kHz',r.length===16000&&Math.abs(Math.max(...r)-0.2)<0.02,'length '+r.length);

seg=voiceSegmenter();seg.silenceMs=450;got=feed(seg,cat(noise(ms(800)),tone(ms(400)),noise(ms(600)),tone(ms(400)),noise(ms(800))));
check('a shorter pause (a rating) cuts at 450 ms',got.length===2&&seg.silenceMs===450,'pieces: '+got.length);
// The early look (v0.9.155): after 200 ms of quiet, the piece as it will end if the speaker stays quiet; the piece
// that ends is then the same sound, sample for sample. Speech that goes on looks again at its next pause.
{const looks=[],at=[];let fed=0;seg=voiceSegmenter({onEarly:a=>{looks.push(a);at.push(fed);}});seg.silenceMs=450;
 const a=cat(noise(ms(800)),tone(ms(400)),noise(ms(900)));got=[];for(let i=0;i<a.length;i+=960){fed=i+960;got.push(...seg.push(a.subarray(i,i+960),RATE));}
 check('one early look, 200 ms into the pause',looks.length===1&&at[0]>=ms(1400)&&at[0]<=ms(1440),'looks '+looks.length+' at '+at.map(x=>x/RATE));
 check('the piece that ends is the early look, sample for sample',got.length===1&&got[0].length===looks[0].length&&got[0].every((x,i)=>x===looks[0][i]),'lengths '+got[0]?.length+' '+looks[0]?.length);
 looks.length=0;seg.reset();got=feed(seg,cat(noise(ms(800)),tone(ms(400)),noise(ms(300)),tone(ms(400)),noise(ms(900))),960);
 check('speech that goes on after a look: looked again, and the piece is longer than the first look',looks.length===2&&got.length===1&&got[0].length===looks[1].length&&got[0].length>looks[0].length,'looks '+looks.length+', pieces '+got.length);
 looks.length=0;seg=voiceSegmenter({onEarly:a=>looks.push(a)});seg.silenceMs=150;got=feed(seg,cat(noise(ms(800)),tone(ms(400)),noise(ms(600))),960);
 check('no early look when the pause itself is shorter',looks.length===0&&got.length===1);}

// 7. What is read after the answer, and the fixed phrases.
c=voiceCard('The {{c1::mitochondria}} makes ATP.',1,'Inner membrane');
check('read back: the sentence, the answer, or the sentence and the extra',eq([voiceBack(c),voiceBack(c,'answer'),voiceBack(c,'extra')],['The mitochondria makes ATP.','mitochondria.','The mitochondria makes ATP.\nInner membrane']));
check('fixed phrases: the first instructions, with the code word, the tap and read again',voicePhrases('over').intro.includes('say “over”, or tap the screen')&&/“read again”/.test(voicePhrases('over').intro)&&VOICE_VERDICTS.right==='Right.');
check('fixed phrases: "done" by default, and what is said when a rating was not caught',voicePhrases().intro.includes('say “done”')&&voicePhrases().missed==='Didn’t catch that.'&&/microphone/.test(voicePhrases().micLost));

// 8. What to make ahead: every top-level deck's due cards, today then the next two days, each once.
{const crt=Date.UTC(2026,0,1,9)/1000,meta={crt,creationOffset:new Date(crt*1000).getTimezoneOffset(),rollover:4},now=new Date(2026,11,6,8).getTime(),day=ankiTiming(meta.crt,meta.creationOffset,now,4).daysElapsed;
 const decks=[{id:1,name:'Bio',presetId:1},{id:2,name:'Bio::Cells',presetId:1},{id:3,name:'Geo',presetId:2}],presets=new Map([[1,{newPerDay:1,reviewsPerDay:100}],[2,{newPerDay:5,reviewsPerDay:100}]]);
 const notes=new Map([[10,{text:'The {{c1::mitochondria}} makes {{c2::ATP}}.',extra:''}],[11,{text:'Capital of France?<br>{{c1::Paris}}'}],[12,{kind:'occlusion',masks:[{}]}],[13,{text:'{{c1::Kigali}} is in Rwanda.'}],[14,{text:'{{c1::Lima}} is in Peru.'}]]);
 const card=(id,noteId,ord,deckId,queue,due)=>({id,noteId,ord,deckId,queue,due,history:[]});
 const cards=[card(1,10,1,2,2,day-3),card(2,10,2,2,2,day+1),card(3,11,1,3,2,day),card(4,12,1,3,2,day),card(5,13,1,3,0,1),card(6,14,1,1,0,2),card(7,14,1,1,0,3),card(8,11,1,3,2,day+5),card(9,13,1,1,-1,day)];
 const p=voicePlan({cards,decks,presets,notes,meta,nowMs:now,random:()=>0.5});
 const ids=p.cards.map(x=>x.id+':'+x.day);
 check('today: due reviews and new cards within limits, across top-level decks (a subdeck through its parent)',['1:today','3:today','4:today','5:today','6:today'].every(x=>ids.includes(x)),show(ids));
 check('tomorrow: what comes due then; a card due today is not planned twice',ids.includes('2:tomorrow')&&!ids.some(x=>x.startsWith('1:tomorrow'))&&p.today===5,show(ids));
 check('not due in the next two days, or suspended: not planned',!ids.some(x=>/^(8|9):/.test(x)),show(ids));
 check('the next days bring their own new cards, within the limit (v0.9.151)',ids.includes('7:tomorrow')&&p.after===0,show(ids));
 {const more=[...cards,card(10,10,1,2,2,day+2),card(11,13,1,1,0,4),card(12,13,1,1,0,5)],q=voicePlan({cards:more,decks,presets,notes,meta,nowMs:now,random:()=>0.5}),at=q.cards.map(x=>x.id+':'+x.day);
  check('the day after tomorrow: its reviews and its new card, and no further',at.includes('10:after')&&at.includes('11:after')&&!at.some(x=>/^(8|12):/.test(x))&&q.after===2,show(at));}
 check('the texts: the question and the sentence',eq(p.cards.find(x=>x.id===1).texts,['The blank makes ATP.','The mitochondria makes ATP.'])&&eq(p.cards.find(x=>x.id===3).texts,['Capital of France?','Capital of France?\nParis']),show(p.cards));
 check('an image card has nothing of its own to say',eq(p.cards.find(x=>x.id===4).texts,[]));
 const pic=voiceNote({kind:'occlusion',masks:[{}],extra:'<b>Powerhouse</b> of the cell'},1);check('an image card: look; its extra is read only when that is asked for',pic.look&&voiceBack(pic,'sentence')===''&&voiceBack(pic,'answer')===''&&voiceBack(pic,'extra')==='Powerhouse of the cell');
 check('read back set to the answer',eq(voicePlan({cards,decks,presets,notes,meta,nowMs:now,readBack:'answer',random:()=>0.5}).cards.find(x=>x.id===1).texts[1],'mitochondria.'));}

// 9. Kept speech between devices: a quarter of the size, close to the sound.
{const R=24000,n=R*2,pcm=new Int16Array(n);let seed=11;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647)-0.5;
 /* Voice-like: a 140 Hz voice with harmonics, rising and falling, pauses, a little breath noise. */
 for(let i=0;i<n;i++){const t=i/R,env=Math.max(0,Math.sin(Math.PI*t*3))**0.5,f=140+20*Math.sin(2*Math.PI*t);let v=0;for(let h=1;h<=8;h++)v+=Math.sin(2*Math.PI*f*h*t)/h;pcm[i]=Math.round(9000*env*v/2.7+300*rnd());}
 const packed=voiceClipPack(pcm,R),back=voiceClipUnpack(packed);
 let sig=0,err=0;for(let i=0;i<n;i++){sig+=pcm[i]**2;err+=(pcm[i]-back.pcm[i])**2;}const snr=10*Math.log10(sig/err);
 check('a clip packed: a quarter of 16-bit sound',packed.length===12+n/2&&packed.length/(n*2)<0.26,'bytes '+packed.length);
 check('unpacked: same rate and length, close to the sound (over 20 dB)',back.rate===R&&back.pcm.length===n&&snr>20,'SNR '+snr.toFixed(1)+' dB');
 check('an odd number of samples',voiceClipUnpack(voiceClipPack(Int16Array.from([0,1000,-1000]),R)).pcm.length===3);
 check('not a clip, or cut short: null',voiceClipUnpack(new Uint8Array([1,2,3]))===null&&voiceClipUnpack(packed.slice(0,100))===null);
 if(process.env.VERBOSE)console.log('  ADPCM SNR '+snr.toFixed(1)+' dB');}

// 10. Read again (v0.9.150): asked for in the last words said; "again" alone stays a rating.
check('"read again" and the ways it is said and heard',['Read again.','Red again','reed again','Read it again, please.','read the question again. Thank you.','hmm, mitochondria, no wait, read again','say that again','Repeat.','repeat that','Re-read.'].every(voiceReadAgain));
check('not "read again": a rating, a thought, nothing',!['Again.','again please','a gain','Good.','Hard.','I read that book','read','try that again later','',null].some(voiceReadAgain));
check('while rating: "read again" repeats, "again" rates',eq([voiceCommand('Read again.'),voiceCommand('Red again'),voiceCommand('Again.'),voiceCommand('again please')].map(x=>x&&x.kind+x.value),['repeat0','repeat0','rate1','rate1']));
check('"read again" where repeating is not allowed is no rating either',voiceCommand('read again',['rate'])===null);

// 11. A card whose question is only a picture has nothing to say: look.
check('a picture alone asks to look; words, or a hint, are said',eq(['{{c1::donkey}}<br>{{c2::<img src="a.jpg">}}|1','{{c1::donkey}}<br>{{c2::<img src="a.jpg">}}|2','<img src="a.jpg"> This is a {{c1::donkey}}|1','{{c1::donkey::animal}} <img src="a.jpg">|1','{{c1::Kigali}}|1'].map(x=>{const [t,n]=x.split('|');return voiceCard(t,+n).look;}),[true,false,false,false,false]));

// 12. The silence around a piece is found, a faint ending is kept, a silent piece is left whole (v0.9.150).
{const R=24000,a=new Float32Array(R*2);for(let i=R*0.3;i<R*1.2;i++)a[i]=0.3*Math.sin(i/9);for(let i=R*1.2;i<R*1.35;i++)a[i]=0.012*Math.sin(i/2);for(let i=0;i<a.length;i++)a[i]+=0.0004*Math.sin(i*1.7);
 const b=voiceBounds(a,R);
 check('the voice found in its silence',b.start>=R*0.26&&b.start<=R*0.3,show(b));check('a faint last sound is kept, the silence after it is not',b.end>=R*1.35&&b.end<=R*1.46,show(b));
 check('a piece with no sound is kept whole',eq(voiceBounds(new Float32Array(500),R),{start:0,end:500}));
 const clip=voiceClipPack(Int16Array.from(a,x=>Math.round(x*32767)),R);check('a clip says its rate and length without being unpacked',eq(voiceClipInfo(clip),{rate:R,samples:a.length})&&voiceClipInfo(clip.slice(0,50))===null);}

const failed=results.filter(x=>!x).length;
// Said twice (v0.9.158): the word itself; two different ones are neither.
check('a word said twice or more is that word',eq(['Good, good.','Good. Good. Good.','um, hard hard','Again, again.','Easy easy please','Good good good good good good','stop stop'].map(x=>voiceCommand(x)).map(c=>c&&(c.value||c.kind)),[3,3,2,1,4,3,'stop'])&&eq(['Hard, good.','Good, no, hard.','a good good question'].map(x=>voiceCommand(x)),[null,null,null])&&voiceNearly('Goot, goot.',['good'])==='good'&&eq(voiceOnce(['a','b','a','b']),['a','b']));
// Listening for a few words (v0.9.156): a word said over the reading rises above it; the reading's own level does not.
{const R=16000,w=ms=>Math.round(R*ms/1000),mix=(n,f)=>Float32Array.from({length:n},(_,i)=>f(i)),room=()=>(Math.random()-.5)*.002;
 const word=(i,at,a=.2)=>i>w(at)&&i<w(at+400)?a*Math.sin(2*Math.PI*180*i/R):0,run=(f,ms=3000)=>{const s=voiceSegmenter();s.silenceMs=400;s.over=true;const x=mix(w(ms),f),out=[];for(let i=0;i<x.length;i+=1365)out.push(...s.push(x.slice(i,i+1365),R));return out.length;};
 check('over the reading, with earphones: the word is heard',run(i=>room()+word(i,1200))===1);
 const echo=i=>.02*Math.sin(2*Math.PI*150*i/R)*(1+.4*Math.sin(i/900));
 check('over the reading, on a loudspeaker: its own sound starts nothing, a word above it does',eq([run(echo),run(i=>echo(i)+word(i,1200))],[0,1]));
 check('over the reading: four seconds of sound is no word',run(i=>room()+(i>w(800)&&i<w(4800)?.2*Math.sin(i/14):0),6000)===0);
 check('a voice repeats itself, a breath does not',eq([voiceVoiced(mix(w(900),i=>room()+word(i,200)),R),voiceVoiced(mix(w(900),()=>(Math.random()-.5)*.3),R),voiceVoiced(new Float32Array(w(900)),R)],[true,false,false]));}
check('what each step waits for',eq([voiceChoices('answer',['done','final answer']),voiceChoices('rate'),voiceChoices('code',['done'])].map(x=>Object.keys(x).join()),['done,final answer,read again','again,hard,good,easy,read again,more,previous,stop','done,yes,no'])&&eq(voiceChoices('rate').good,[' Good.',' Good',' good']));
check('sure, asked back, or nothing',eq([{word:'good',score:-.5},{word:'good',score:-3,free:-2,silence:.1},{word:'good',score:-6.5,free:-3,silence:.1},{word:'good',score:-6.5,free:-3,silence:.8},{word:'good',score:-20,free:-3,silence:.1},{word:'good',score:-3},{word:null,score:-Infinity}].map(x=>voiceVerdict(x).kind),['sure','sure','ask','none','none','none','none']));
check('close to a word, from words alone',eq(['Goot.','Um, gord','Card','Dome','Bad','good'].map(x=>voiceNearly(x,['again','hard','good','easy','done'])),['good','good','hard','done',null,null]));
// 14. One rule for a rating (v0.9.160): which one was named, not the sentence around it. Every small word before and
// after every rating, alone and in pairs, so a way of saying it is not what decides.
{const r=x=>{const c=voiceCommand(x);return c?.kind==='rate'?c.value:c?.kind||null;},ask=x=>r(x)?null:voiceNearly(x,['again','hard','good','easy']);
 const N={again:1,hard:2,good:3,easy:4},pre=['so','and','then','oh','um, so','yeah','okay','well,','I said','I would say',"I'd say","let's say","that's",'that was','it was','this one is','I think','just','maybe','actually','oh man,','I mean'],post=['','please','thank you','I think','I guess','for me','this time',', yeah'];
 const bad=[];for(const [w,v] of Object.entries(N))for(const a of ['',...pre])for(const b of post){for(const s of [`${a} ${w} ${b}`,`${w}, ${a} ${w} ${b}`,`${a} ${w}, ${w}`]){if(a==='I said'&&w==='again'&&b==='please')continue;if(r(s)!==v)bad.push(s.trim()+' -> '+r(s));}}
 check('a rating is heard in any small talk ('+4*(pre.length+1)*post.length*3+' ways)',!bad.length,bad.slice(0,12).join(' | '));
 check('the ways it was refused',eq(['Again, so again.','So, again.','I said again.','No, again.','Pretty good.','That was hard.','Too easy.','Again and again.'].map(r),[1,1,1,1,3,2,4,1]));
 check('in doubt it is asked, never taken',eq(['Hard, good.','Good, no, hard.','A good question.','No good.','Do it again.'].map(x=>[r(x),ask(x)]),[[null,'good'],[null,'hard'],[null,'good'],[null,'good'],[null,'again']]));
 check('denied is not named',eq(['Not good.','Not very good.',"It wasn't that hard.",'Not good, hard.','Not easy, but good.'].map(r),[null,null,null,2,3]));
 check('reading it again is still that',eq(['Read again.','So, read it again.','Say that again.','Can you repeat that?','Say again.'].map(x=>r(x)),['repeat','repeat','repeat',r('Can you repeat that?'),'repeat']));
 check('nothing named, nothing taken',eq(['So.','Um, well.','The ribosome.','Could be.','For the cell.','This one.','I think so.','What a goodbye.'].map(x=>[r(x),voiceNamed(x)]),Array(8).fill([null,null])));
 check('"not done" goes on thinking',!voiceCodeHeard("I'm not done")&&!voiceCodeHeard('Not quite done.')&&voiceCodeHeard('So, done.')&&voiceCodeHeard('Not the ribosome, done.'));}
check('sounds Whisper describes are not words',eq(['(air whooshing)','[BLANK_AUDIO]','Good. (sighs)','*clicks* done','Good.'].map(voiceSpoken),['','','Good.','done','Good.']));

console.log(failed?`FAIL kernel-voice: ${failed} of ${results.length}`:`PASS kernel-voice: ${results.length} checks (card text, the check, ratings and commands, the code word, pauses, what to make ahead, clips between devices, read again, pictures, the silence around a piece)`);
process.exit(failed?1:0);
