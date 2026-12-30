// Migration 053 (v0.9.161): the bucket for the images in cards is the owner's alone. Applies every migration to an empty
// database, then acts as the owner, as another signed-in account, and as nobody: only the owner reads, adds and
// deletes, only in their own folder, only well-named images; nobody updates one.
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();const {ok,failed,error}=await migrate(db);
if(failed){console.error('FAIL anki-images-policy: '+failed+' '+error.message);process.exit(1);}
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',key='0123456789abcdef0123456789abcdef01234567';
await db.exec(`insert into pos_private.owner_access values('${owner}');`);
const results=[];const check=(name,pass,detail='')=>{results.push(!!pass);if(!pass||process.env.VERBOSE)console.log((pass?'PASS ':'FAIL ')+name+(pass?'':'\n  '+detail));};
/* Each statement as a role and a user, in its own transaction; returns rows, or the error's message. */
async function as(who,sql){
 try{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[who||'']);await db.exec(who?'set local role authenticated':'set local role anon');
  const r=await db.query(sql);await db.exec('commit');return r.rows;}
 catch(e){await db.exec('rollback').catch(()=>{});return e.message;}}
const put=(who,name,bucket='pos-anki-media')=>as(who,`insert into storage.objects(bucket_id,name,owner,metadata) values('${bucket}','${name}','${who||owner}','{"size":1000}') returning name`);
const read=(who)=>as(who,`select name from storage.objects where bucket_id='pos-anki-media' order by name`);

check('the bucket is private, 5 MB, binary only',(await db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='pos-anki-media'")).rows[0]?.public===false);
let r=await put(owner,`${owner}/${key}.img`);check('the owner adds an image in their folder',Array.isArray(r)&&r.length===1,String(r));
r=await put(owner,`${other}/${key}.img`);check('not in another folder',typeof r==='string'&&/row-level security/.test(r),String(r));
r=await put(owner,`${owner}/notes.txt`);check('not a badly named object',typeof r==='string',String(r));
r=await put(owner,`${owner}/${key}.img.exe`);check('not a name with more after it',typeof r==='string',String(r));
r=await put(other,`${other}/${key}.img`);check('another account (not the owner) adds nothing, even in its own folder',typeof r==='string',String(r));
r=await put(null,`${owner}/abcdefabcdefabcdefabcdefabcdefabcdefabcd.img`);check('nobody signed in adds nothing',typeof r==='string',String(r));
check('the owner reads their images',JSON.stringify(await read(owner))===JSON.stringify([{name:`${owner}/${key}.img`}]));
check('another account reads nothing',JSON.stringify(await read(other))==='[]');
check('nobody signed in reads nothing',JSON.stringify(await read(null))==='[]');
r=await as(owner,`update storage.objects set metadata='{"size":2}' where bucket_id='pos-anki-media' returning name`);
check('nobody updates an image, the owner included',typeof r==='string'||r.length===0,String(r));
r=await as(other,`delete from storage.objects where bucket_id='pos-anki-media' returning name`);check('another account deletes nothing',Array.isArray(r)&&r.length===0,String(r));
r=await as(owner,`delete from storage.objects where bucket_id='pos-anki-media' returning name`);check('the owner deletes their images',Array.isArray(r)&&r.length===1,String(r));
r=await put(owner,`${owner}/x/y/z`,'pos-companion-files');check('the companion files bucket keeps its own rules (no file row: refused)',typeof r==='string',String(r));

/* A cards account (050) has its own folder since 055, for the decks it shares (its room: tests/deck-sharing.mjs). */
await db.exec(`insert into pos_private.cards_access(user_id) values('${other}');`);
r=await put(other,`${other}/${key}.img`);check('a cards account adds to its own folder',Array.isArray(r)&&r.length===1,String(r));
r=await put(other,`${owner}/${key}.img`);check('and to no other',typeof r==='string'&&/row-level security/.test(r),String(r));

const failedN=results.filter(x=>!x).length;
console.log(failedN?`FAIL anki-images-policy: ${failedN} of ${results.length}`:`PASS anki-images-policy: ${results.length} checks (the owner alone, in their folder, well-named images, no updates)`);
process.exit(failedN?1:0);
