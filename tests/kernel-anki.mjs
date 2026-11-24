// Anki scheduler (src/kernel/anki.js): Anki's own test vectors for intervals and learning steps,
// the day boundary, answering through states, the queue with deck limits, and cloze parsing.
import {ankiIntersperse,ankiTiming,ankiCardState,ankiNextStates,ankiAnswer,ankiAnswerLabels,ankiBuildQueue,ankiNextCard,ankiStudiedToday,ankiParseCloze,ankiRenderCloze,ankiClozeNumbers,ankiPlainText,ankiDeckName,ANKI_DEFAULT_PRESET} from '../src/kernel/anki.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const P=(o={})=>({...ANKI_DEFAULT_PRESET,learnSteps:[1,10],relearnSteps:[10],gradGood:1,gradEasy:4,initialEase:2.5,hardMult:1.2,easyMult:1.3,intervalMult:1,maxInterval:36500,leechThreshold:8,lapseMult:0,...o});
const review=(days,elapsed,ease)=>({kind:'review',days,elapsedDays:elapsed,ease,lapses:0,leeched:false});
const passing=(s,ctx)=>{const n=ankiNextStates(s,ctx);return [n.hard.days,n.good.days,n.easy.days];};

// 1. Anki's review-interval vectors (rslib review.rs tests).
check('extreme multiplier, fuzz 0',eq(passing(review(1,1,1.3),{preset:P(),fuzz:0}),[2,3,4]));
check('interval multiplier 0.1 keeps minimums',eq(passing(review(1,1,1.3),{preset:P({intervalMult:0.1}),fuzz:0}),[2,3,4]));
check('fuzz 0.99 spreads',eq(passing(review(1,1,1.3),{preset:P({intervalMult:0.1}),fuzz:0.99}),[2,4,6]));
check('max interval caps everything',eq(passing(review(1,1,1.3),{preset:P({intervalMult:10,maxInterval:5}),fuzz:0.99}),[5,5,5]));
check('low hard multiplier does not pull good down',eq(passing(review(2,2,1.3),{preset:P({hardMult:0.1}),fuzz:0}),[1,3,4]));
// Without fuzz: a 10-day card at ease 2.5 answered on time goes to 12 / 25 / 33.
check('plain SM-2 intervals',eq(passing(review(10,10,2.5),{preset:P(),fuzz:null}),[12,25,33]));
// Late by 10 days: good uses half the lateness, easy all of it.
check('late review',eq(passing(review(10,20,2.5),{preset:P(),fuzz:null}),[12,38,65]));
// Early review (elapsed 4 of 10): intervals shrink toward the elapsed time, never below scheduled for good.
check('early review',eq(passing(review(10,4,2.5),{preset:P(),fuzz:null}),[6,10,12]));
// Again: ease drops 0.2 (floor 1.3), lapse interval = scheduled × lapseMult (min 1), relearn step 10m.
{const n=ankiNextStates(review(10,10,2.5),{preset:P(),fuzz:null});
 check('again goes to relearning with lapse',n.again.kind==='relearn'&&n.again.learn.secs===600&&n.again.review.days===1&&n.again.review.lapses===1&&Math.abs(n.again.review.ease-2.3)<1e-9,JSON.stringify(n.again));
 check('hard and easy change ease',Math.abs(n.hard.ease-2.35)<1e-9&&Math.abs(n.easy.ease-2.65)<1e-9);
 const n2=ankiNextStates(review(10,10,2.5),{preset:P({relearnSteps:[]}),fuzz:null});check('no relearn steps: again is a review',n2.again.kind==='review'&&n2.again.days===1);}
check('leech at the threshold',(()=>{let s=review(10,10,2.5);for(let i=0;i<7;i++)s=ankiNextStates(s,{preset:P(),fuzz:null}).again.review;const n=ankiNextStates(s,{preset:P(),fuzz:null}).again.review;return s.lapses===7&&!s.leeched&&n.lapses===8&&n.leeched;})());

// 2. Learning steps (rslib steps.rs tests), through learn states.
const learn=(steps,remaining)=>ankiNextStates({kind:'learn',remaining,secs:0,elapsedSecs:0},{preset:P({learnSteps:steps}),fuzz:null});
const delays=(steps,remaining)=>{const n=learn(steps,remaining);const d=s=>s.kind==='learn'?s.secs:null;return [d(n.again),d(n.hard),d(n.good)];};
check('one step: hard is 50% above again',eq(delays([10],1),[600,900,null]));
check('one long step: hard at most a day more',eq(delays([3*1440],1),[3*86400,4*86400,null]));
check('[1,10] remaining 2',eq(delays([1,10],2),[60,330,600]));
check('[1,10] remaining 1',eq(delays([1,10],1),[60,600,null]));
check('[1,10,100] remaining 3',eq(delays([1,10,100],3),[60,330,600]));
check('[1,10,100] remaining 2',eq(delays([1,10,100],2),[60,600,6000]));
check('[1,10,100] remaining 1',eq(delays([1,10,100],1),[60,6000,null]));
{const n=learn([1,10],1);check('good on the last step graduates to 1 day, easy to 4',n.good.kind==='review'&&n.good.days===1&&n.easy.kind==='review'&&n.easy.days===4&&n.good.ease===2.5);}
{const n=ankiNextStates({kind:'new',position:5},{preset:P(),fuzz:null});check('a new card enters the first step',n.again.secs===60&&n.good.secs===600&&n.good.remaining===1&&n.easy.kind==='review');}

// 3. Anki days. Collection created 2020-02-02 03:00 UTC+1 (creationOffset -60), rollover 4 am.
const crt=Date.UTC(2020,1,2,2,0,0)/1000; // 03:00 in UTC+1
const local=(y,m,d,h,mi=0)=>new Date(y,m-1,d,h,mi).getTime();
{const t1=ankiTiming(crt,-60,local(2020,2,2,5),4),t2=ankiTiming(crt,-60,local(2020,2,3,3,59),4),t3=ankiTiming(crt,-60,local(2020,2,3,4),4);
 check('day 0 on the creation day after rollover',t1.daysElapsed===0,String(t1.daysElapsed));
 check('still day 0 before 4 am the next morning',t2.daysElapsed===0,String(t2.daysElapsed));
 check('day 1 from 4 am',t3.daysElapsed===1&&t3.nextDayAt===local(2020,2,4,4)/1000&&t3.todayStartSecs===local(2020,2,3,4)/1000);}

// 4. Answering: a card's row changes as Anki's would.
const timing=ankiTiming(crt,-60,local(2026,11,24,9),4);
const newCard={id:'1',noteId:'n',ord:1,deckId:'d',type:0,queue:0,due:3,ivl:0,factor:0,reps:0,lapses:0,left:0,history:[]};
{const g=ankiAnswer(newCard,3,P(),timing,local(2026,11,24,9),4000);
 check('new + good: learning in 10 min',g.card.type===1&&g.card.queue===1&&g.card.left===1&&g.card.due>=timing.nowSecs+600&&g.card.due<=timing.nowSecs+750&&g.card.reps===1,JSON.stringify(g.card));
 check('history entry: [ms, button, ivl −secs, lastIvl, factor, ms, kind]',g.entry[1]===3&&g.entry[2]===-600&&g.entry[3]===0&&g.entry[4]===0&&g.entry[5]===4000&&g.entry[6]===0&&g.card.history.length===1);
 const g2=ankiAnswer(g.card,3,P(),{...timing,nowSecs:timing.nowSecs+700},local(2026,11,24,9,12));
 check('learn + good on the last step: review tomorrow',g2.card.type===2&&g2.card.queue===2&&g2.card.ivl===1&&g2.card.due===timing.daysElapsed+1&&g2.card.factor===2500&&g2.entry[6]===0);
 const e=ankiAnswer(newCard,4,P(),timing,local(2026,11,24,9));check('new + easy: review in about 4 days (fuzzed)',e.card.type===2&&e.card.ivl>=3&&e.card.ivl<=5&&e.card.due===timing.daysElapsed+e.card.ivl);
 const late=ankiAnswer(newCard,3,P({learnSteps:[1,2880]}),{...timing,nowSecs:timing.nextDayAt-100},local(2026,11,25,3,58));
 check('a step past the rollover becomes a day-learn card',late.card.queue===3&&late.card.due===timing.daysElapsed+2,JSON.stringify(late.card));}
{const rc={...newCard,type:2,queue:2,due:timing.daysElapsed,ivl:10,factor:2500,reps:5,lapses:0};
 const a=ankiAnswer(rc,1,P(),timing,local(2026,11,24,9));
 check('review + again: relearning, lapse counted, ease down',a.card.type===3&&a.card.queue===1&&a.card.lapses===1&&a.card.factor===2300&&a.card.ivl===1&&a.entry[6]===1&&a.entry[3]===10);
 const g=ankiAnswer(a.card,3,P(),{...timing,nowSecs:timing.nowSecs+700},local(2026,11,24,9,12));
 check('relearn + good: back to review at the lapse interval',g.card.type===2&&g.card.ivl===1&&g.card.due===timing.daysElapsed+1&&g.entry[6]===2);
 const labels=ankiAnswerLabels(rc,P(),timing);check('labels for a 10-day review card',labels[0]==='10m'&&/^1[0-4]d$/.test(labels[1])&&/d$/.test(labels[2])&&/(d|mo)$/.test(labels[3]),labels.join(' '));
 const s1=ankiAnswer(rc,3,P(),timing,1).card.ivl,s2=ankiAnswer(rc,3,P(),timing,2).card.ivl;check('fuzz is deterministic per card and reps',s1===s2);}

// 5. The queue: limits per deck and along the deck chain, learning first, new cards interleaved.
const decks=[{id:'root',name:'Root',presetId:'p'},{id:'a',name:'Root\x1fA',presetId:'p'},{id:'b',name:'Root\x1fB',presetId:'q'}];
const presets=new Map([['p',P({newPerDay:3,reviewsPerDay:10})],['q',P({newPerDay:1,reviewsPerDay:2})]]);
const cards=[];let k=0;const mk=(deckId,o)=>{cards.push({id:'c'+(++k),noteId:'n'+k,ord:1,deckId,type:0,queue:0,due:k,ivl:0,factor:0,reps:0,lapses:0,left:0,history:[],...o});};
for(let i=0;i<5;i++)mk('a',{});for(let i=0;i<5;i++)mk('b',{});
for(let i=0;i<4;i++)mk('a',{type:2,queue:2,due:timing.daysElapsed-i,ivl:5,factor:2500});for(let i=0;i<4;i++)mk('b',{type:2,queue:2,due:timing.daysElapsed,ivl:5,factor:2500});
mk('a',{type:2,queue:2,due:timing.daysElapsed+1,ivl:5,factor:2500});// not due
mk('a',{type:1,queue:1,due:timing.nowSecs-10,ivl:0,left:1});// learning, due now
mk('a',{type:1,queue:1,due:timing.nowSecs+3000,ivl:0,left:1});// learning, later
mk('b',{type:2,queue:-1,due:timing.daysElapsed,ivl:5,factor:2500});// suspended
{const q=ankiBuildQueue({cards,decks,presets,rootId:'root',timing,random:()=>0.5});
 const ids=q.main.map(c=>c.deckId+':'+c.queue);
 check('root counts: 3 new (root limit), 6 reviews (4 from A + 2 from B), 1 learning due',q.counts.newCards===3&&q.counts.review===6&&q.counts.learning===1,JSON.stringify(q.counts));
 check('B gives at most 2 reviews and 1 new; new capped by the review limit',ids.filter(x=>x==='b:2').length===2&&ids.filter(x=>x==='b:0').length<=1);
 check('reviews ordered by due day: the most overdue first',q.main.filter(c=>c.queue===2).slice(0,2).every(c=>c.due<=timing.daysElapsed-2));
 check('new cards are spread among reviews',q.main.findIndex(c=>c.queue===0)>0&&q.main.findIndex(c=>c.queue===0)<q.main.length-1);
 check('the learning card due now comes first',ankiNextCard(q,timing).queue===1&&ankiNextCard(q,timing).due<=timing.nowSecs);
 const qb=ankiBuildQueue({cards,decks,presets,rootId:'b',timing});check('deck B alone: 2 reviews fill its review limit, so no new card',qb.counts.newCards===0&&qb.counts.review===2);
 const qb2=ankiBuildQueue({cards,decks,presets:new Map([...presets,['q',P({newPerDay:1,reviewsPerDay:9})]]),rootId:'b',timing});check('with room under the review limit, 1 new',qb2.counts.newCards===1&&qb2.counts.review===4);
 const studied=cards.map(c=>c.deckId==='b'&&c.queue===2?{...c,history:[[timing.todayStartSecs*1000+1,3,6,5,2500,1000,1],[timing.todayStartSecs*1000+2,3,6,5,2500,1000,1]]}:c);
 check('reviews done today count against the limit',ankiBuildQueue({cards:studied,decks,presets,rootId:'b',timing}).counts.review===0&&ankiStudiedToday(studied,timing).get('b').reviews===8);
 const introduced=cards.map(c=>c.deckId==='b'&&c.queue===0?{...c,history:[[timing.todayStartSecs*1000+1,3,-600,0,0,1000,0]]}:c);
 check('new cards introduced today count against the new limit',ankiBuildQueue({cards:introduced,decks,presets,rootId:'b',timing}).counts.newCards===0);}

// 5b. Anki's interleaving vectors (rslib intersperser.rs tests).
check('intersperse 3:3',eq(ankiIntersperse([1,2,3],[11,22,33]),[1,11,2,22,3,33]));
check('intersperse 3:2',eq(ankiIntersperse([1,2,3],[11,22]),[1,11,2,22,3]));
check('longer list first',eq(ankiIntersperse([1,2,3],[11,22,33,44,55,66]),[11,1,22,33,2,44,55,3,66]));
check('spread evenly',eq(ankiIntersperse([1,2,3],[11,22,33,44,55,66,77,88]),[11,22,1,33,44,2,55,66,3,77,88]));
check('nothing to mix',eq(ankiIntersperse([1,2,3],[]),[1,2,3]));
// 6. Cloze parsing and rendering.
check('deck names use ::',ankiDeckName('Root\x1fA\x1fB')==='Root::A::B');
check('cloze numbers',eq(ankiClozeNumbers('Nature {{c1::abhors}} {{c2::vacuum}} and {{c1::x}}'),[1,2]));
check('front hides the active deletion',ankiRenderCloze('Nature {{c1::abhors}} {{c2::vacuum}}',1,'front')==='Nature <span class="cloze" data-cloze="1">[...]</span> <span class="cloze-inactive">vacuum</span>');
check('back shows it',ankiRenderCloze('Nature {{c1::abhors}} {{c2::vacuum}}',1,'back')==='Nature <span class="cloze" data-cloze="1">abhors</span> <span class="cloze-inactive">vacuum</span>');
check('hints',ankiRenderCloze('{{c1::Paris::city}}',1,'front')==='<span class="cloze" data-cloze="1">[city]</span>'&&ankiRenderCloze('{{c1::Paris::city}}',1,'back')==='<span class="cloze" data-cloze="1">Paris</span>');
check('nested clozes',ankiRenderCloze('{{c1::a {{c2::b}} c}}',2,'front')==='<span class="cloze-inactive">a <span class="cloze" data-cloze="2">[...]</span> c</span>'&&eq(ankiClozeNumbers('{{c1::a {{c2::b}} c}}'),[1,2]));
check('unterminated markup stays text',ankiParseCloze('{{c1::open').length>=1&&ankiRenderCloze('{{c1::open',1,'front').includes('open'));
check('plain text',ankiPlainText('<div>Option D is {{c1::plausible::hint}}<br>x</div>')==='Option D is plausible x');

const failed=results.filter(x=>!x).length;console.log((failed?'FAIL ':'PASS ')+'kernel-anki: '+(results.length-failed)+'/'+results.length);if(failed)process.exit(1);
