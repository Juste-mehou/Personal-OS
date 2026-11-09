const fs=require('fs'),path=require('path');
const {PGlite}=require(process.env.PGLITE_PATH||'@electric-sql/pglite');
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
async function backend(){
 const db=new PGlite();
 await db.exec("create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/001_sync.sql'),'utf8'));
 await db.query('insert into pos_private.owner_access values($1),($2)',[owner,other]);
 async function rpc(request,userId=owner){return db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[userId]);return (await tx.query('select public.pos_sync_v1($1::jsonb) as result',[JSON.stringify(request)])).rows[0].result;});}
 return {db,rpc,owner,other};
}
module.exports={backend,owner,other};
