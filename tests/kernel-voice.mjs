// Review by voice, the pure parts (src/kernel/voice.js): what is said for a card, the check, the ratings and
// commands, the code word, and where speech starts and stops.
import {voicePlain,voiceCard,voiceWords,voiceAlike,voiceMatch,voiceCommand,voiceEnd,voiceSegmenter,voiceResample} from '../src/kernel/voice.js';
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

const failed=results.filter(x=>!x).length;
console.log(failed?`FAIL kernel-voice: ${failed} of ${results.length}`:`PASS kernel-voice: ${results.length} checks (card text, the check, ratings and commands, the code word, pauses)`);
process.exit(failed?1:0);
