// Migration 055 (docs/DECK_SHARING.md): decks shared between friends. Applies every migration to an empty database, then
// acts as the owner of a deck, the friend it is shared with, a second friend, a stranger and nobody, function by function:
// a friend reaches the shared cards and nothing else, does only what the owner allows, and each hears only their own news.
import {createHash} from 'node:crypto';
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();
await db.exec(`create schema realtime;create table realtime.messages(id bigserial,payload jsonb,event text,topic text,private boolean,extension text);alter table realtime.messages enable row level security;
 create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')$$;
 create function realtime.send(payload jsonb,event text,topic text,private boolean default true) returns void language sql as $$insert into realtime.messages(payload,event,topic,private,extension) values(payload,event,topic,private,'broadcast')$$;
 grant usage on schema realtime to authenticated;grant select on realtime.messages to authenticated;`);
{const {failed,error}=await migrate(db);if(failed){console.error('FAIL deck-sharing: '+failed+' '+error.message);process.exit(1);}}
const U=n=>`${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`,owner=U(1),ana=U(2),ben=U(3),stranger=U(4),W='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',D='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
for(const [id,mail] of [[owner,'Owner@x.test'],[ana,'ana@x.test'],[ben,'ben@x.test'],[stranger,'s@x.test']])await db.query('insert into auth.users values($1,$2)',[id,mail]);
await db.query('insert into pos_private.owner_access values($1)',[owner]);await db.query('insert into pos_private.cards_access(user_id) values($1),($2)',[ana,ben]);
const results=[],check=(name,pass,detail='')=>{results.push(!!pass);if(!pass||process.env.VERBOSE)console.log((pass?'PASS ':'FAIL ')+name+(pass?'':'\n  '+JSON.stringify(detail)));};
async function as(who,sql,args=[]){try{return await db.transaction(async tx=>{await tx.exec(who?'set local role authenticated':'set local role anon');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[who||'']);return (await tx.query(sql,args)).rows;});}catch(e){return e.message;}}
const rpc=fn=>async(who,action,more={})=>{const r=await as(who,`select public.${fn}($1::jsonb) r`,[JSON.stringify({protocolVersion:1,action,...more})]);return typeof r==='string'?r:r[0].r;};
const share=rpc('pos_deck_share_v1'),sync=rpc('pos_sync_v1');
/* The owner's app: records written through the real sync. */
const base={workspaceId:W,deviceId:D};let epoch=(await sync(owner,'create',{...base,label:'OS'})).epoch;const revs=new Map();
const row=(k,payload)=>({id:'legacy:anki-v1:'+k,scope:'account',entityType:'ankiRecord',schemaVersion:1,payload,locator:{collection:'anki-v1',path:[k],array:false}});
async function write(records,action='apply'){const mutations=Object.entries(records).map(([k,p])=>({entityType:'ankiRecord',id:'legacy:anki-v1:'+k,expectedRevision:revs.get(k)??null,row:p&&row(k,p)}));
 const operationJson=JSON.stringify({...base,operationId:crypto.randomUUID(),epoch,mutations}),r=await sync(owner,action,{...base,epoch,operationJson,payloadHash:createHash('sha256').update(operationJson).digest('hex')});
 if(r.status!=='accepted')throw Error(JSON.stringify(r));for(const x of r.records)revs.set(JSON.parse(x.identity)[1].slice(15),x.revision);return r;}
const card=(noteId,ord,deckId,more={})=>({noteId,ord,deckId,type:0,queue:0,due:1,ivl:0,factor:0,reps:0,lapses:0,left:0,created:10+ord,modified:10+ord,history:[],...more}),note=(text,deckId,more={})=>({kind:'cloze',text,extra:'',tags:[],deckId,created:1,modified:1,...more});
await write({meta:{crt:1,rollover:4},'preset:1':{name:'Default'},'deck:1':{name:'Bio',presetId:'1'},'deck:2':{name:'Bio::Cells',presetId:'1'},'deck:3':{name:'Biology secrets',presetId:'1'},
 'note:n1':note('The {{c1::heart}} pumps. <img src="a &amp; b.png">','1',{origin:{from:'private file'}}),'note:n2':note('{{c1::ATP}} and {{c2::ADP}}','2'),'note:n3':note('{{c1::diary}}','3'),'note:n4':note('{{c1::held}} <img src="held.png">','1'),
 'card:c1':card('n1',1,'1',{type:2,queue:2,ivl:9,reps:1,lapses:3,history:[[11,3,9,0,2500,900,0]],modified:11}),'card:c2':card('n2',1,'2'),'card:c3':card('n2',2,'2'),'card:c4':card('n3',1,'3'),'card:c5':card('n4',1,'1')},'seed');
await db.query("insert into pos_private.records values($1,'[\"activity\", \"x\"]',1,'{\"payload\":{\"note\":\"private day\"}}',false)",[W]);
const key=n=>createHash('sha256').update(n).digest('hex').slice(0,40),news=async()=>{const r=(await db.query('select topic,payload from realtime.messages order by id')).rows;await db.exec('delete from realtime.messages');return r.map(x=>x.topic.slice(5,6)+':'+x.payload.t);};

check('signed out: nothing',typeof await share(null,'list')==='string');
check('an account that is not let in: nothing',/not enabled/.test(await share(stranger,'list')));
const offer=(who,email,more={})=>share(who,'offer',{workspaceId:W,deckId:'1',email,...more});
const no1=await offer(owner,'none@x.test'),no2=await offer(owner,'s@x.test');check('an unknown email and one that is not let in get the same answer',typeof no1==='string'&&no1===no2,[no1,no2]);
check('not with oneself',/your own/.test(await offer(owner,'owner@x.test')));check('not someone else\'s deck',/not owned/i.test(await offer(ana,'ben@x.test')));check('not a deck that is not there',/not reached the cloud/.test(await share(owner,'offer',{workspaceId:W,deckId:'9',email:'ana@x.test'})));
await news();let s=await offer(owner,' ANA@x.test ',{progress:true});const id=s.id;
check('the owner offers a deck; the friend hears of it',s.state==='offered'&&(await news()).join()==='2:shares',s);
let mine=(await share(ana,'list')).shares;check('the friend sees whose deck it is, and nothing held back is mentioned',mine.length===1&&mine[0].deck==='Bio'&&mine[0].other.email==='Owner@x.test'&&mine[0].hidden===null&&mine[0].workspaceId===null,mine);
check('before a yes, not a card',/not shared/.test(await share(ana,'index',{id})));check('only the friend answers',/nothing to answer/.test(await share(owner,'accept',{id}))&&/not shared/.test(await share(ben,'accept',{id})));
await share(owner,'set',{id,hidden:['n4']});await news();check('accepted',(await share(ana,'accept',{id})).state==='active'&&(await news()).join()==='1:shares');
let ix=await share(ana,'index',{id});check('the deck and its subdecks, not one whose name only begins the same',ix.decks.map(d=>d.name).join()==='Bio,Bio::Cells',ix.decks);
check('its cards, without the one held back',ix.cards.map(c=>c[0]+c[2]).sort().join()==='n11,n21,n22',ix.cards);
let got=(await share(ana,'notes',{id,ids:['n1','n2','n3','n4','x']})).notes;check('the words of those notes only, asked for by name or not',Object.keys(got).sort().join()==='n1,n2'&&got.n1.note.text.includes('heart'),got);
check('no schedule, history or origin goes along',!/history|origin|lapses|ivl|private/.test(JSON.stringify([ix,got])));
for(const [l,u] of [['another friend',ben],['a stranger',stranger],['nobody',null]])for(const a of ['index','notes','stats','now','save','remove','set','stop','leave','take','image'])check(`${l}: ${a} is refused`,typeof await share(u,a,{id,ids:['n1'],noteId:'n1',keep:true})==='string');
check('the tables cannot be read directly',/permission denied/.test(await as(ana,'select * from pos_private.deck_shares'))&&/permission denied/.test(await as(ana,'select * from pos_private.deck_share_media'))&&/permission denied/.test(await as(ana,"select pos_private.share_cards(null,'1','{}')")));
check('the owner\'s workspace stays closed to the friend',/not owned/i.test(await sync(ana,'snapshot',base)));

// Images: only those the shared notes name.
const put=(who,folder,name,size=1000)=>as(who,`insert into storage.objects(bucket_id,name,metadata) values('pos-anki-media','${folder}/${key(name)}.img','{"size":${size}}') returning name`),see=async who=>(await as(who,"select name from storage.objects where bucket_id='pos-anki-media'")).map(x=>x.name.slice(37,77));
await put(owner,owner,'a & b.png');await put(owner,owner,'held.png');await put(owner,owner,'other.png');
check('the friend reads the image of a shared card alone',(await see(ana)).join()===key('a & b.png'),await see(ana));check('another friend reads none',(await see(ben)).length===0);
check('a friend deletes none',(await as(ana,"delete from storage.objects where bucket_id='pos-anki-media' returning name")).length===0);
check('a friend adds none unless allowed',typeof await put(ana,owner,'new.png')==='string'&&/Only the owner/.test(await share(ana,'image',{id,key:key('new.png')})));

// Live: who hears what.
await news();await write({'card:c1':card('n1',1,'1',{type:2,queue:2,ivl:20,reps:2,history:[[11,3,9,0,2500,900,0],[20,3,20,9,2500,900,1]],modified:20})});check('the owner\'s own review is nobody\'s news',(await news()).length===0);
const v0=(await share(ana,'list')).shares[0].version;await write({'note:n1':note('The {{c1::heart}} beats.','1')});check('a changed card is, at once',(await news()).join()==='2:deck'&&(await share(ana,'list')).shares[0].version>v0);
ix=await share(ana,'index',{id});check('and only it has a new revision',ix.cards.find(c=>c[0]==='n1')[1]==='2'&&ix.cards.find(c=>c[0]==='n2')[1]==='1',ix.cards);
await write({'card:c2':card('n2',1,'3',{modified:99}),'card:c3':card('n2',2,'3',{modified:99})});check('a card moved to another deck leaves the share',(await news()).join()==='2:deck'&&!(await share(ana,'index',{id})).cards.some(c=>c[0]==='n2'));await write({'card:c2':card('n2',1,'2',{modified:100}),'card:c3':card('n2',2,'2',{modified:100})});await news();
const inbox=async(who,topic)=>(await db.transaction(async tx=>{await tx.query("select realtime.send('{\"t\":\"x\"}','anki',$1,true)",[topic]);await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('realtime.topic',$2,true)",[who,topic]);const n=(await tx.query('select 1 from realtime.messages')).rows.length;await tx.rollback();return n;}));
check('an account hears its own channel and no other',await inbox(ana,'anki:'+ana)>0&&await inbox(ben,'anki:'+ana)===0);

// Progress and the review as it happens: each person's own yes.
check('progress is taken only from who allows it',(await share(ana,'stats',{id,stats:{due:3}})).ok===false&&(await share(owner,'stats',{id,stats:{due:3,secret:'x',today:'y'}})).ok===true);
mine=(await share(ana,'list')).shares[0];check('and reaches the other, numbers only',JSON.stringify(mine.theirs.stats)==='{"due":3}',mine.theirs);
check('nobody turns on the other\'s',(await share(ana,'set',{id,progress:true,live:true})).mine.live===true&&(await share(owner,'list')).shares[0].mine.live===false);
await news();await share(ana,'now',{id,now:{noteId:'n1',ord:1,side:'back',done:4,last:3}});let o=(await share(owner,'list')).shares[0];check('the card on the friend\'s screen',o.theirs.now.noteId==='n1'&&o.theirs.now.side==='back'&&o.theirs.now.last===3&&(await news()).join()==='1:now',o.theirs);
await share(owner,'set',{id,live:true});await share(owner,'now',{id,now:{noteId:'n4',ord:1,side:'front',done:1}});mine=(await share(ana,'list')).shares[0];check('a card held back is never named',mine.theirs.now.held===true&&!JSON.stringify(mine).includes('n4'),mine.theirs);
await share(ana,'set',{id,live:false});check('turned off, it is gone at once',(await share(owner,'list')).shares[0].theirs.now===null&&(await share(ana,'now',{id,now:{noteId:'n1',ord:1}})).ok===false);

// Changing the cards.
const save=(who,more)=>share(who,'save',{id,...more});check('by default only the owner changes cards',/Only the owner/.test(await save(ana,{noteId:'n1',revision:'2',note:{text:'{{c1::x}}'}}))&&/Only the owner/.test(await share(ana,'remove',{id,noteId:'n1',revision:'2'})));
check('a friend cannot allow it themselves',/Only the owner/.test(await share(ana,'set',{id,canEdit:true}))&&/Only the owner/.test(await share(ana,'set',{id,hidden:[]})));
await share(owner,'set',{id,canEdit:true});await news();const head=(await sync(owner,'status',base)).head;
let r=await save(ana,{noteId:'n1',revision:'2',note:{text:'The {{c1::heart}} beats {{c2::daily}}.',extra:'E',tags:['t']}});check('allowed, the change is in the owner\'s own records',r.noteId==='n1',r);
const pulled=await sync(owner,'pull',{...base,epoch,cursor:head}),rows=pulled.groups.flatMap(g=>g.rows);check('the owner\'s devices pull it like any change: the note, and a card for the new part',rows.length===2&&rows[0].row.payload.text.includes('daily')&&rows[0].row.payload.deckId==='1'&&rows[1].row.payload.ord===2&&rows[1].row.payload.history.length===0,rows);
check('the owner\'s schedule of the old card is untouched',(await db.query("select row_data->'payload'->>'ivl' i from pos_private.records where identity like '%card:c1\"]'")).rows[0].i==='20');
{const n=await news();check('both are told',n.includes('1:sync')&&n.includes('2:deck'),n);}
check('an older version does not overwrite',/changed by someone else/.test(await save(ana,{noteId:'n1',revision:'2',note:{text:'{{c1::x}}'}})));
check('nor a card held back, or outside the deck',/not in the shared deck/.test(await save(ana,{noteId:'n4',revision:'1',note:{text:'{{c1::x}}'}}))&&/not in the shared deck/.test(await save(ana,{noteId:'n3',revision:'1',note:{text:'{{c1::x}}'}}))&&/not shared with you/.test(await save(ana,{deckId:'3',note:{text:'{{c1::x}}'}})));
check('a card needs something to guess',/at least one part/.test(await save(ana,{note:{text:'plain'}})));
r=await save(ana,{deckId:'2',note:{text:'New {{c1::one}}'}});check('a new card goes in the owner\'s deck',(await share(ana,'index',{id})).cards.some(c=>c[0]===r.noteId&&c[3]==='2'),r);
revs.set('note:n1','3');await write({'note:n1':note('Owner {{c1::again}}','1')});check('the owner\'s sync goes on from there',true);
await share(ana,'image',{id,key:key('new.png')});check('a picture for the owner\'s deck: this one, there',Array.isArray(await put(ana,owner,'new.png'))&&typeof await put(ana,owner,'more.png')==='string');check('a place that is taken is not opened',/cannot be added/.test(await share(ana,'image',{id,key:key('other.png')}))&&!(await see(ana)).includes(key('other.png')));
check('naming another of the owner\'s pictures does not open it',/not in the shared deck/.test(await save(ana,{note:{text:'{{c1::x}} <img src="held.png">'}}))&&/not in the shared deck/.test(await save(ana,{note:{text:'{{c1::x}} <img alt=1 src=other.png>'}}))&&!(await see(ana)).includes(key('held.png')));
r=await share(ana,'remove',{id,noteId:'n2',revision:'1'});check('deleting takes the note and its cards',!(await share(ana,'index',{id})).cards.some(c=>c[0]==='n2')&&(await db.query("select count(*)::int n from pos_private.records where identity like '%card:c2%' and deleted")).rows[0].n===1,r);

// The other direction, and a cards account's own images.
await db.query("insert into pos_private.workspaces(id,owner_id,label,seeded) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc',$1,'Cards',true)",[ana]);await db.query("insert into pos_private.records select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',identity,1,row_data,false from pos_private.records where workspace_id=$1 and identity like '%ankiRecord%' and not deleted",[W]);
r=await share(ana,'offer',{workspaceId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',deckId:'3',email:'owner@x.test'});check('a friend shares a deck back',(await share(owner,'accept',{id:r.id})).state==='active'&&(await share(owner,'index',{id:r.id})).cards.length===1,r);
check('a cards account keeps images in its own folder, up to its room',Array.isArray(await put(ana,ana,'x.png',49999999))&&Array.isArray(await put(ana,ana,'y.png',5000))&&typeof await put(ana,ana,'z.png')==='string');

// Speech made in the cloud covers the shared deck too.
await db.query('insert into pos_private.voice_makers values($1)',[stranger]);const voice=rpc('pos_voice_work_v1'),vr=(await voice(stranger,'cards',{accountId:ana})).records;
check('the speech job finds the shared cards of an account',vr[`note:sh.${id}.n1`]?.text==='Owner {{c1::again}}'&&vr[`card:sh.${id}.n1.1`]?.deckId===`sh.${id}.1`&&vr[`deck:sh.${id}.2`]&&vr.meta&&!vr[`note:sh.${id}.n4`],Object.keys(vr));

// The end.
await share(owner,'stop',{id,keep:true});check('stopped with a copy: nothing live any more',/not shared any more/.test(await share(ana,'index',{id})));
const copy=await share(ana,'take',{id});check('the copy is what the friend could see',Object.keys(copy.notes).includes('n1')&&!Object.keys(copy.notes).includes('n4')&&copy.cards.length>=1,copy);check('only the friend takes it',typeof await share(owner,'take',{id})==='string');
await share(ana,'taken',{id});check('once',/no copy/.test(await share(ana,'take',{id}))&&(await share(ana,'list')).shares.every(x=>x.id!==id)&&(await see(ana)).every(k=>k!==key('a & b.png')));
r=await offer(owner,'ana@x.test');check('shared again, it is the same share (their progress is under its id), and what was held back still is',r.id===id&&r.hidden.join()==='n4'&&r.canEdit===false,r);await share(ana,'accept',{id});
await db.query('delete from pos_private.cards_access where user_id=$1',[ana]);check('an account that is removed loses it at once',/not enabled/.test(await share(ana,'index',{id})));await db.query('insert into pos_private.cards_access(user_id) values($1)',[ana]);
await share(ana,'leave',{id});check('the friend can leave',(await share(ana,'list')).shares.every(x=>x.id!==id));
await db.exec('drop function realtime.send(jsonb,text,text,boolean)');await offer(owner,'ben@x.test');const list=(await share(ben,'list')).shares;await share(ben,'accept',{id:list[0].id});await write({'deck:1':{name:'Bio 2',presetId:'1'}});check('without the live service the sync and the sharing work',(await share(ben,'list')).shares[0].deck==='Bio 2');
const n=results.filter(x=>!x).length;console.log(n?`FAIL deck-sharing: ${n} of ${results.length}`:`PASS deck-sharing: ${results.length} checks`);process.exit(n?1:0);
