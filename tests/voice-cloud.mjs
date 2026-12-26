// Speech made in the cloud (migration 052, cloud/voice). Every migration on an empty database, behind a small server
// that answers as Supabase does; the job itself runs against it, its voice stood in by a tone. (1) What the job's login
// may do, and nothing more. (2) It makes exactly what an account's devices will ask for: the review phrases and the
// cards due, under the names they look for. (3) It makes nothing twice, ends at once when nothing is new, looks again
// when a card changes, never touches what is recorded, and stops at a cards account's cap.
import fs from 'node:fs';import http from 'node:http';import {emptyDatabase,migrate,MIGRATIONS} from './support/supabase-db.mjs';
import {fromSpeech,loadCode} from '../cloud/voice/code.mjs';import {run,server,wanted} from '../cloud/voice/job.mjs';import * as K from '../src/kernel/voice.js';
const db=await emptyDatabase();const {failed,error}=await migrate(db);if(failed){console.error('FAIL voice-cloud: '+failed+' '+error.message);process.exit(1);}
await db.exec(fs.readFileSync(`${MIGRATIONS}/052_voice_maker.sql`,'utf8')); // twice: safe to rerun
const owner='11111111-1111-4111-8111-111111111111',friend='22222222-2222-4222-8222-222222222222',maker='33333333-3333-4333-8333-333333333333',nobody='44444444-4444-4444-8444-444444444444';
await db.exec(`insert into auth.users values('${owner}','o@x.test'),('${friend}','f@x.test'),('${maker}','voice@x.test'),('${nobody}','n@x.test');insert into pos_private.owner_access values('${owner}');insert into pos_private.cards_access(user_id) values('${friend}');insert into pos_private.voice_makers(user_id) values('${maker}');`);
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
async function as(who,sql,args=[]){try{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[who||'']);await db.exec('set local role '+(who?'authenticated':'anon'));const r=await db.query(sql,args);await db.exec('commit');return r.rows;}catch(e){await db.exec('rollback').catch(()=>{});return e.message;}}
const work=async(who,b)=>{const r=await as(who,'select public.pos_voice_work_v1($1::jsonb) r',[JSON.stringify({protocolVersion:'1',...b})]);return typeof r==='string'?r:r[0].r;};
const uuid=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;let rev=0;
await db.query('insert into pos_private.workspaces(id,owner_id,label) values($1,$2,$3),($4,$2,$3),($5,$6,$3)',[uuid(1),owner,'W',uuid(2),uuid(3),friend]);
const put=async(w,k,payload)=>db.query(`insert into pos_private.records(workspace_id,identity,revision,row_data,deleted) values($1,$2,$3,$4,false) on conflict(workspace_id,identity) do update set revision=excluded.revision,row_data=excluded.row_data`,[w,JSON.stringify(['ankiRecord','legacy:anki-v1:'+k]).replace('","','", "'),++rev,JSON.stringify({id:'legacy:anki-v1:'+k,locator:{path:[k]},payload})]);
const crt=Math.floor(Date.now()/1000)-864e3,preset={name:'Default'};
for(const [w,texts] of [[uuid(1),['The {{c1::stroma}} (outside the thylakoid) fixes carbon.','{{c1::Water}} is H2O.']],[uuid(3),['{{c1::Paris}} is in France.']]]){
 await put(w,'meta',{crt,rollover:4,creationOffset:300,learnAhead:1200});await put(w,'preset:1',preset);await put(w,'deck:1',{name:'Bio',presetId:'1'});
 for(const [i,text] of texts.entries()){await put(w,'note:'+(i+1),{text,extra:'',secretField:'never needed',deckId:'1'});await put(w,'card:'+(i+1),{noteId:String(i+1),ord:1,deckId:'1',type:0,queue:0,due:i,ivl:0,factor:0,reps:0,lapses:0,left:0,history:[[1,2]]});}}
await put(uuid(2),'meta',{crt});

/* (1) What it may do. */
const key=n=>String(n).padStart(28,'0'),add=(who,folder,n,size=1000)=>as(who,`insert into storage.objects(bucket_id,name,metadata) values('pos-voice-clips','${folder}/${key(n)}.clip','{"size":${size}}') returning name`);
for(const who of [owner,friend,nobody])for(const action of ['accounts','cards','clips','report'])check(`only the job may ask for ${action}`,/does not make speech/.test(await work(who,{action,accountId:owner})));
check('nobody signed out',/permission denied/.test(await work(null,{action:'accounts'})));check('an account on no list says no hello',/not enabled/.test(await work(nobody,{action:'hello'})));check('nor does the job\'s own login',/not enabled/.test(await work(maker,{action:'hello'})));
check('the job reads no account that is not let in',/not enabled/.test(await work(maker,{action:'cards',accountId:nobody}))&&/not enabled/.test(await work(maker,{action:'cards',accountId:maker})));
const got=await work(maker,{action:'cards',accountId:owner});check('it gets the workspace with the cards, and of each record only what speech needs',got.records['note:1'].text&&!('secretField' in got.records['note:1'])&&!('history' in got.records['card:1'])&&got.records.meta.rollover===4,JSON.stringify(got));
check('it adds a clip in an account\'s folder',Array.isArray(await add(maker,owner,1))&&Array.isArray(await add(maker,friend,1)));
for(const f of [maker,nobody])check('not in a folder of an account not let in',/row-level security/.test(await add(maker,f,2)));
let r=await as(maker,"delete from storage.objects where bucket_id='pos-voice-clips' returning name");check('it deletes nothing',Array.isArray(r)&&!r.length,JSON.stringify(r));
r=await as(maker,"update storage.objects set metadata='{}' where bucket_id='pos-voice-clips' returning name");check('and changes nothing',typeof r==='string'||!r.length,JSON.stringify(r));
r=await as(maker,`select public.pos_sync_v1('{"protocolVersion":1,"action":"list"}'::jsonb)`);check('the rest of the app refuses it',/not enabled/.test(r),JSON.stringify(r));
for(const t of ['pos_private.records','pos_private.voice_work','pos_private.voice_makers'])check('no direct read of '+t,/permission denied/.test(await as(maker,'select * from '+t)));
r=await as(maker,`insert into storage.objects(bucket_id,name) values('pos-companion-files','${owner}/${uuid(1)}/${uuid(2)}')`);check('no other files',typeof r==='string',JSON.stringify(r));
check('others still see and add only their own',(await as(friend,"select name from storage.objects")).length===1&&/row-level security/.test(await add(friend,owner,3)));
await db.exec("delete from storage.objects");

/* A server that answers as Supabase does. */
const api=http.createServer(async(q,s)=>{const chunks=[];for await(const c of q)chunks.push(c);const body=Buffer.concat(chunks),who=q.headers.authorization?.slice(7)||null,send=(n,b)=>{s.writeHead(n,{'Content-Type':'application/json'});s.end(JSON.stringify(b));};
 if(q.url.startsWith('/auth')){const b=JSON.parse(body);return b.email==='voice@x.test'&&b.password==='right'?send(200,{access_token:maker}):send(400,{error_description:'Invalid login credentials'});}
 if(q.url==='/rest/v1/rpc/pos_voice_work_v1'){const v=await work(who,JSON.parse(body).p_request);return typeof v==='string'?send(400,{message:v}):send(200,v);}
 const m=/^\/storage\/v1\/object\/pos-voice-clips\/(.+)$/.exec(q.url);if(m){const v=await as(who,`insert into storage.objects(bucket_id,name,metadata) values('pos-voice-clips',$1,$2) returning name`,[m[1],JSON.stringify({size:body.length})]);
  return typeof v!=='string'?send(200,{Key:m[1]}):/duplicate/.test(v)?send(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'}):send(400,{statusCode:'403',message:'new row violates row-level security policy'});}
 send(404,{message:'?'});}).listen(0,'127.0.0.1');await new Promise(ok=>api.on('listening',ok));
const conn={url:'http://127.0.0.1:'+api.address().port,key:'sb_publishable_x',email:'voice@x.test',password:'right'};
const code=await loadCode({local:new URL('..',import.meta.url).pathname,phonemize:async t=>[t],log:()=>{}}),said=[],voice=async()=>async text=>{said.push(text);return {audio:Float32Array.from({length:2400},(_,i)=>.2*Math.sin(i/9)),rate:24000};};
const go=(more={})=>{said.length=0;return run({db:server(conn),code,voice,log:process.env.VERBOSE?console.log:()=>{},...more});};
const names=async who=>(await db.query("select name from storage.objects where name like $1 order by 1",[who+'/%'])).rows.map(x=>x.name.slice(37,65));

/* (2) */
check('a wrong password is said',await run({db:server({...conn,password:'no'}),code,voice}).then(()=>false,e=>/Invalid login/.test(e.message)));
let out=await go();const speech=fromSpeech(fs.readFileSync(new URL('../src/speech.js',import.meta.url),'utf8'),null),keys=texts=>texts.flatMap(t=>speech.pieces(t)).map(p=>speech.clipKey(p,'af_heart',1)).sort();
const mine=[...K.voiceFixed('done'),'The blank (outside the thylakoid) fixes carbon.','The stroma (outside the thylakoid) fixes carbon.','blank is H2O.','Water is H2O.'];
check('the owner\'s: the phrases and both cards, by the names their devices look for',JSON.stringify(await names(owner))===JSON.stringify(keys(mine)),JSON.stringify([said]));
check('the friend\'s: theirs',JSON.stringify(await names(friend))===JSON.stringify(keys([...K.voiceFixed('done'),'blank is in France.','Paris is in France.'])));
check('dashes and parentheses are said as commas',said.includes('The stroma, outside the thylakoid, fixes carbon.'),said.join('|'));
/* (3) */
out=await go();check('nothing new: nothing made',out.made===0&&!said.length);
check('the account is told when it last looked',Date.now()-Date.parse((await work(owner,{action:'hello',prefs:{}})).lookedAt)<60e3);
const before=await names(owner);await put(uuid(1),'note:2',{text:'{{c1::Water}} is wet.',extra:''});out=await go();const after=await names(owner);
check('a changed card: only it is made, and what was recorded stays',JSON.stringify(said)===JSON.stringify(['blank is wet.','Water is wet.'])&&before.every(k=>after.includes(k)),said.join('|'));
await work(friend,{action:'hello',prefs:{voice:'am_puck',speed:'1.25',readBack:'answer',code:'finished',timeZone:'Europe/Paris',x:"'; drop"}});out=await go();
check('another voice, speed, read-back and code word are followed',said.includes('Finished?')&&said.includes('Paris.')&&(await names(friend)).includes(speech.clipKey('Finished?','am_puck',1.25)),said.join('|'));
await db.query('update pos_private.cards_access set voice_bytes=1 where user_id=$1',[friend]);await put(uuid(3),'note:1',{text:'{{c1::Rome}} is in Italy.'});out=await go();
check('a full folder: it stops there and says so',out.made===0&&!said.length&&(await work(friend,{action:'hello',prefs:{}})).stopped==='full');
await put(uuid(1),'note:2',{text:'{{c1::Water}} is cold.',extra:''});out=await go({voice:async()=>async()=>({audio:new Float32Array(10).fill(NaN),rate:24000})});check('no sound: nothing saved, and tried again the next hour',out.failed===2&&out.made===0);
out=await go();check('then made',said.includes('Water is cold.'));
await put(uuid(1),'note:2',{text:'{{c1::Water}} is hot.',extra:''});out=await go({limitMs:-1});check('out of time: the rest the next hour',out.made===0&&(await go()).made===2);
check('a review spoken in the cards\' own time zone changes nothing here',wanted({records:got.records,prefs:{voice:'af_heart',speed:1,readBack:'sentence',code:'done',timeZone:'Asia/Tokyo'},code,now:Date.now()}).size===keys(mine).length);
api.close();const bad=results.filter(x=>!x).length;
console.log(bad?`FAIL voice-cloud: ${bad} of ${results.length}`:`PASS voice-cloud: ${results.length} checks (what the job may do, what it makes, nothing twice, caps)`);process.exit(bad?1:0);
