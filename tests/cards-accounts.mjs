// Migration 050: an account that has only cards. Applies every migration to an empty database, then acts as the
// owner, as a cards account, and as an account on neither list, through the same functions the apps call.
import fs from 'node:fs';import {createHash} from 'node:crypto';import {emptyDatabase,migrate,MIGRATIONS} from './support/supabase-db.mjs';
const db=await emptyDatabase();const {failed,error}=await migrate(db);if(failed){console.error('FAIL cards-accounts: '+failed+' '+error.message);process.exit(1);}
for(const f of ['050_cards_accounts','051_cards_sign_up'])await db.exec(fs.readFileSync(`${MIGRATIONS}/${f}.sql`,'utf8')); // twice: safe to rerun
const owner='11111111-1111-4111-8111-111111111111',friend='22222222-2222-4222-8222-222222222222',nobody='33333333-3333-4333-8333-333333333333';
await db.exec(`insert into auth.users values('${owner}','o@x.test'),('${friend}','f@x.test'),('${nobody}','n@x.test');insert into pos_private.owner_access values('${owner}');insert into pos_private.cards_access(user_id) values('${friend}');`);
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
async function as(who,sql,args=[]){try{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[who||'']);await db.exec('set local role '+(who?'authenticated':'anon'));const r=await db.query(sql,args);await db.exec('commit');return r.rows;}catch(e){await db.exec('rollback').catch(()=>{});return e.message;}}
const sync=async(who,body)=>{const r=await as(who,'select public.pos_sync_v1($1::jsonb) r',[JSON.stringify({protocolVersion:1,...body})]);return typeof r==='string'?r:r[0].r;};
const id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
const anki=(k,payload={text:'a'})=>({entityType:'ankiRecord',id:'legacy:anki-v1:'+k,expectedRevision:null,row:{entityType:'ankiRecord',id:'legacy:anki-v1:'+k,schemaVersion:1,scope:'account',locator:{collection:'anki-v1',path:[k],array:false},payload}});
const structure=c=>({entityType:'collectionStructure',id:c,expectedRevision:null,row:{entityType:'collectionStructure',id:c,schemaVersion:1,scope:'account',payload:{scaffold:{}}}});
const day={entityType:'activity',id:'a1',expectedRevision:null,row:{entityType:'activity',id:'a1',schemaVersion:1,scope:'account',locator:{collection:'log:2026-12-24',path:[],array:true},order:0,payload:{id:'a1',activityId:'x',durationMin:5}}};
const place={entityType:'place',id:'p1',expectedRevision:null,row:{entityType:'place',id:'p1',schemaVersion:1,scope:'account',locator:{collection:'places-v1',path:[],array:true},order:0,payload:{id:'p1',name:'Home'}}};
let ops=100;const send=(who,ws,action,mutations)=>{const operationJson=JSON.stringify({operationId:id(++ops),workspaceId:ws.w,deviceId:ws.d,epoch:ws.epoch,mutations});return sync(who,{action,workspaceId:ws.w,deviceId:ws.d,epoch:ws.epoch,operationJson,payloadHash:createHash('sha256').update(operationJson).digest('hex')});};
const make=async(who,w,d)=>{const r=await sync(who,{action:'create',workspaceId:w,deviceId:d,label:'W'});return typeof r==='string'?r:{w,d,epoch:r.epoch};};

const mine=await make(owner,id(1),id(11));check('the owner still makes a workspace',mine.epoch,JSON.stringify(mine));
let r=await send(owner,mine,'seed',[structure('places-v1'),place,structure('anki-v1'),anki('card:1',{noteId:'1'})]);check('and still syncs every kind of record',r.status==='accepted',JSON.stringify(r));
check('list says full',(await sync(owner,{action:'list'})).access==='full');
check('the owner may have a second workspace',(await make(owner,id(2),id(11))).epoch);
r=await sync(owner,{action:'list',client:'cards'});check('the owner\'s account is refused by the Cards page',/full Personal OS/.test(r),JSON.stringify(r));

const theirs=await make(friend,id(3),id(12));check('a cards account makes its workspace',theirs.epoch,JSON.stringify(theirs));
r=await make(friend,id(4),id(12));check('only one',/already has its cards/.test(r),JSON.stringify(r));
check('making the same one again is harmless (a first set-up that stopped half-way)',(await make(friend,id(3),id(12))).epoch===theirs.epoch);
r=await send(friend,theirs,'seed',[structure('anki-v1'),anki('card:1',{noteId:'1'}),anki('note:1')]);check('it syncs cards',r.status==='accepted',JSON.stringify(r));
for(const [what,m] of [['a schedule entry',[day]],['another collection',[structure('goals-v1')]],['cards with an entry among them',[anki('note:2'),day]]]){r=await send(friend,theirs,'apply',m);check('it cannot send '+what,/only Anki cards/.test(r),JSON.stringify(r));}
r=await sync(friend,{action:'list'});check('it sees its own workspace and no other',r.access==='cards'&&r.workspaces.length===1&&r.workspaces[0].id===id(3),JSON.stringify(r));
for(const action of ['register','status','snapshot','pull']){r=await sync(friend,{action,workspaceId:id(1),deviceId:id(11),epoch:mine.epoch,cursor:'0'});check(`it cannot ${action} the owner's workspace`,/not owned by this account/.test(r),JSON.stringify(r));}
r=await send(friend,{...mine},'apply',[anki('card:1',{noteId:'x'})]);check('nor write to it',/not owned by this account/.test(r),JSON.stringify(r));
r=await sync(owner,{action:'snapshot',workspaceId:id(3),deviceId:id(11)});check('nor does the owner\'s app open theirs',/not owned by this account/.test(r),JSON.stringify(r));
await db.query('update pos_private.cards_access set max_records=4 where user_id=$1',[friend]);
r=await send(friend,theirs,'apply',[anki('note:3')]);check('up to its limit it goes on',r.status==='accepted',JSON.stringify(r));
r=await send(friend,theirs,'apply',[anki('note:4')]);check('past it, refused whole',/account is full/.test(r),JSON.stringify(r));

// Every other function open to a signed-in account refuses it, whatever is asked: read from the database, so a new one is covered too.
const open=(await db.query(`select p.oid::regprocedure::text f,p.proname n,p.pronargs a from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','pos_private','pos_companion') and has_function_privilege('authenticated',p.oid,'execute') and has_schema_privilege('authenticated',n.nspname,'usage') order by 1`)).rows;
check('the functions open to a signed-in account were found',open.length>=6,JSON.stringify(open));
for(const {n,a} of open.filter(x=>!['pos_sync_v1','pos_cards_account_v1','pos_voice_work_v1'].includes(x.n)&&!/^(voice_clip_|can_access_file|anki_media_)/.test(x.n))){
 r=await as(friend,a?`select public.${n}('{"protocolVersion":"1","action":"list","companionId":"${id(9)}"}'::jsonb) r`:`select public.${n}() r`);
 /* Decks shared between friends (055): the door is open, and behind it is nothing nobody shared (tests/deck-sharing.mjs). */
 if(n==='pos_deck_share_v1'){check('no deck is shared with it',JSON.stringify(r)==='[{"r":{"shares":[]}}]',JSON.stringify(r));continue;}
 check(`${n} refuses it`,typeof r==='string'?/not enabled/i.test(r):r[0].r===false,JSON.stringify(r));}
for(const t of ['pos_private.records','pos_private.cards_access','pos_private.owner_access','pos_companion.records']){r=await as(friend,'select * from '+t);check('no direct read of '+t,typeof r==='string'&&/permission denied/.test(r),JSON.stringify(r));}
r=await as(friend,`insert into storage.objects(bucket_id,name) values('pos-companion-files','${friend}/${id(1)}/${id(2)}')`);check('no companion files',typeof r==='string',JSON.stringify(r));

// Voice clips: its own folder, up to its cap.
const key=n=>String(n).padStart(28,'0'),put=(who,folder,n,size)=>as(who,`insert into storage.objects(bucket_id,name,metadata) values('pos-voice-clips','${folder}/${key(n)}.clip','{"size":${size}}') returning name`);
await db.query('update pos_private.cards_access set voice_bytes=1500 where user_id=$1',[friend]);
check('the owner adds clips past any cap',Array.isArray(await put(owner,owner,1,5000))&&Array.isArray(await put(owner,owner,2,5000)));
check('a cards account adds its own',Array.isArray(await put(friend,friend,1,1000))&&Array.isArray(await put(friend,friend,2,1000)));
check('until its cap',/row-level security/.test(await put(friend,friend,3,1000)));
check('not in the owner\'s folder',/row-level security/.test(await put(friend,owner,4,1)));
r=await as(friend,"select name from storage.objects");check('it reads only its own',r.length===2&&r.every(x=>x.name.startsWith(friend)),JSON.stringify(r));
await as(friend,`delete from storage.objects where name='${friend}/${key(1)}.clip'`);check('deleting makes room',Array.isArray(await put(friend,friend,3,1000)));

r=await sync(nobody,{action:'list'});check('an account on neither list gets nothing',/not enabled/.test(r),JSON.stringify(r));
check('nor a clip',/row-level security/.test(await put(nobody,nobody,1,1)));
r=await sync(null,{action:'list'});check('nor does anyone signed out',typeof r==='string',JSON.stringify(r));
await db.query('delete from pos_private.cards_access where user_id=$1',[friend]);
r=await sync(friend,{action:'list'});check('taken off the list, an account has nothing at once',/not enabled/.test(r),JSON.stringify(r));

// Migration 051: asking for an account, and the owner's answer.
const account=async(who,action,more={})=>{const x=await as(who,'select public.pos_cards_account_v1($1::jsonb) r',[JSON.stringify({protocolVersion:1,action,...more})]);return typeof x==='string'?x:x[0].r;};
const listed=async()=>(await db.query('select user_id from pos_private.cards_access')).rows.map(x=>x.user_id);
check('signed out, nothing is answered',typeof await account(null,'status')==='string');
check('the owner is told so',(await account(owner,'status')).access==='full'&&(await account(owner,'ask',{name:'O'})).access==='full');
check('a new login has nothing',(await account(nobody,'status')).access==='none');
check('asking needs a name',/Write your name/.test(await account(nobody,'ask',{name:'  '}))&&/Write your name/.test(await account(nobody,'ask',{name:'x'.repeat(81)})));
check('it asks and waits',(await account(nobody,'ask',{name:' Ana '})).access==='waiting'&&(await account(nobody,'ask',{name:'Other'})).access==='waiting');
check('waiting opens nothing',/not enabled/.test(await sync(nobody,{action:'list'}))&&/row-level security/.test(await put(nobody,nobody,1,1))&&!(await listed()).length);
for(const a of ['people','approve','decline','remove'])for(const [label,u] of [['someone waiting',nobody],['a removed account',friend]]){r=await account(u,a,{userId:u});check(`${label} cannot ${a}`,/Only the owner/.test(r),JSON.stringify(r));}
r=await account(owner,'people');check('the owner sees who asks',r.requests.length===1&&r.requests[0].name==='Ana'&&r.requests[0].email==='n@x.test'&&r.members.length===0,JSON.stringify(r));
check('nobody who has not asked is let in by mistake',/has not asked/.test(await account(owner,'approve',{userId:friend})));
check('an owner is never changed here',/owner's account/.test(await account(owner,'remove',{userId:owner})));
r=await account(owner,'decline',{userId:nobody});check('declined, it stays out and cannot ask again',r.requests[0].state==='declined'&&(await account(nobody,'ask',{name:'Ana'})).access==='declined',JSON.stringify(r));
r=await account(owner,'approve',{userId:nobody});check('approved, it has cards and nothing else',r.members.length===1&&!r.requests.length&&(await account(nobody,'status')).access==='cards'&&(await sync(nobody,{action:'list'})).access==='cards'&&/not enabled/i.test(await as(nobody,`select public.pos_companion_v1('{"protocolVersion":"1","action":"list"}'::jsonb)`)),JSON.stringify(r));
check('a cards account cannot see the others or answer',/Only the owner/.test(await account(nobody,'people'))&&/Only the owner/.test(await account(nobody,'approve',{userId:friend})));
check('declining is not removing',/already has cards/.test(await account(owner,'decline',{userId:nobody})));
r=await account(owner,'remove',{userId:nobody});check('removed, it stops at once',!r.members.length&&/not enabled/.test(await sync(nobody,{action:'list'}))&&(await account(nobody,'status')).access==='declined',JSON.stringify(r));
await db.exec("insert into auth.users select ('44444444-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,n||'@x.test' from generate_series(1,50) n;insert into pos_private.cards_requests(user_id,name) select ('44444444-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'x' from generate_series(1,50) n;");
check('fifty wait at most',/Too many people/.test(await account(friend,'ask',{name:'F'})));
r=await as(friend,'select * from pos_private.cards_requests');check('no direct read of the requests',/permission denied/.test(r),JSON.stringify(r));
const n=results.filter(x=>!x).length;console.log(n?`FAIL cards-accounts: ${n} of ${results.length}`:`PASS cards-accounts: ${results.length} checks (cards only, its own only, up to its share; every other door refuses it; owners unchanged)`);process.exit(n?1:0);
