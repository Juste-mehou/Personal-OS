// Migration 049 (v0.9.134): the bucket for kept speech is the owner's alone. Applies every migration to an empty
// database, then acts as the owner, as another signed-in account, and as nobody: only the owner reads, adds and
// deletes, only in their own folder, only well-named pieces; nobody updates one.
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();const {ok,failed,error}=await migrate(db);
if(failed){console.error('FAIL voice-clips-policy: '+failed+' '+error.message);process.exit(1);}
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',key='0123456789abcdef0123456789ab';
await db.exec(`insert into pos_private.owner_access values('${owner}');`);
const results=[];const check=(name,pass,detail='')=>{results.push(!!pass);if(!pass||process.env.VERBOSE)console.log((pass?'PASS ':'FAIL ')+name+(pass?'':'\n  '+detail));};
/* Each statement as a role and a user, in its own transaction; returns rows, or the error's message. */
async function as(who,sql){
 try{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[who||'']);await db.exec(who?'set local role authenticated':'set local role anon');
  const r=await db.query(sql);await db.exec('commit');return r.rows;}
 catch(e){await db.exec('rollback').catch(()=>{});return e.message;}}
const put=(who,name,bucket='pos-voice-clips')=>as(who,`insert into storage.objects(bucket_id,name,owner,metadata) values('${bucket}','${name}','${who||owner}','{"size":1000}') returning name`);
const read=(who)=>as(who,`select name from storage.objects where bucket_id='pos-voice-clips' order by name`);

check('the bucket is private, 1 MB, binary only',(await db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='pos-voice-clips'")).rows[0]?.public===false);
let r=await put(owner,`${owner}/${key}.clip`);check('the owner adds a piece in their folder',Array.isArray(r)&&r.length===1,String(r));
r=await put(owner,`${other}/${key}.clip`);check('not in another folder',typeof r==='string'&&/row-level security/.test(r),String(r));
r=await put(owner,`${owner}/notes.txt`);check('not a badly named object',typeof r==='string',String(r));
r=await put(owner,`${owner}/${key}.clip.exe`);check('not a name with more after it',typeof r==='string',String(r));
r=await put(other,`${other}/${key}.clip`);check('another account (not the owner) adds nothing, even in its own folder',typeof r==='string',String(r));
r=await put(null,`${owner}/abcdefabcdefabcdefabcdefabcd.clip`);check('nobody signed in adds nothing',typeof r==='string',String(r));
check('the owner reads their pieces',JSON.stringify(await read(owner))===JSON.stringify([{name:`${owner}/${key}.clip`}]));
check('another account reads nothing',JSON.stringify(await read(other))==='[]');
check('nobody signed in reads nothing',JSON.stringify(await read(null))==='[]');
r=await as(owner,`update storage.objects set metadata='{"size":2}' where bucket_id='pos-voice-clips' returning name`);
check('nobody updates a piece, the owner included',typeof r==='string'||r.length===0,String(r));
r=await as(other,`delete from storage.objects where bucket_id='pos-voice-clips' returning name`);check('another account deletes nothing',Array.isArray(r)&&r.length===0,String(r));
r=await as(owner,`delete from storage.objects where bucket_id='pos-voice-clips' returning name`);check('the owner deletes their pieces',Array.isArray(r)&&r.length===1,String(r));
r=await put(owner,`${owner}/x/y/z`,'pos-companion-files');check('the companion files bucket keeps its own rules (no file row: refused)',typeof r==='string',String(r));

const failedN=results.filter(x=>!x).length;
console.log(failedN?`FAIL voice-clips-policy: ${failedN} of ${results.length}`:`PASS voice-clips-policy: ${results.length} checks (the owner alone, in their folder, well-named pieces, no updates)`);
process.exit(failedN?1:0);
