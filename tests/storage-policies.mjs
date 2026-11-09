// Runs the Storage rules for private companion files the way Supabase Storage does:
// as the signed-in role ("authenticated") with the user's id in the request claims.
// Usage: node tests/storage-policies.mjs (part of npm run test:migrations)
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();const {failed}=await migrate(db);if(failed)throw Error('migration failed: '+failed);
const owner='11111111-1111-4111-8111-111111111111',stranger='22222222-2222-4222-8222-222222222222';
const companion='33333333-3333-4333-8333-333333333333',file='44444444-4444-4444-8444-444444444444';
const path=`${owner}/${companion}/${file}`;
await db.exec(`insert into auth.users values('${owner}','owner@example.com'),('${stranger}','other@example.com');
insert into pos_private.owner_access values('${owner}');
insert into pos_companion.companions(owner_id,id,config) values('${owner}','${companion}','{}');
insert into pos_companion.planning(owner_id,companion_id,document) values('${owner}','${companion}','{"activities":[{"id":"a1"}]}');
insert into pos_companion.files(owner_id,companion_id,id,activity_id,filename,bytes,sha256) values('${owner}','${companion}','${file}','a1','notes.md',10,repeat('a',64));`);
const as=async(user,sql)=>{await db.exec(`set request.jwt.claim.sub='${user}'; set role ${user?'authenticated':'anon'}`);
 try{return await db.query(sql);}finally{await db.exec(`reset role; reset request.jwt.claim.sub`);}};
const results=[];const check=(name,ok)=>{results.push(ok);console.log((ok?'PASS ':'FAIL ')+name);};
const tryRun=async(fn)=>{try{await fn();return null;}catch(e){return e.message;}};
check('owner uploads a registered file',await tryRun(()=>as(owner,`insert into storage.objects(bucket_id,name) values('pos-companion-files','${path}')`))===null);
check('owner reads it back',(await as(owner,`select name from storage.objects where bucket_id='pos-companion-files'`)).rows.length===1);
check('another account sees nothing',(await as(stranger,`select name from storage.objects where bucket_id='pos-companion-files'`)).rows.length===0);
check('signed-out request sees nothing',(await as('',`select name from storage.objects where bucket_id='pos-companion-files'`)).rows.length===0);
check('owner cannot upload an unregistered path',/row-level security/.test(await tryRun(()=>as(owner,`insert into storage.objects(bucket_id,name) values('pos-companion-files','${owner}/${companion}/55555555-5555-4555-8555-555555555555')`))||''));
check('other buckets are unaffected',await tryRun(()=>as(owner,`select count(*) from storage.objects where bucket_id='avatars'`))===null);
check('the rest of pos_companion stays closed',/permission denied/.test(await tryRun(()=>as(owner,`select * from pos_companion.files`))||''));
if(results.some(r=>!r)){console.error('FAIL storage policies');process.exit(1);}
console.log('PASS storage policies');
