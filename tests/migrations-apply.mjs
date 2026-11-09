// Applies every migration in supabase/migrations, in order, to an empty in-memory Postgres (PGlite),
// with stand-ins for the Supabase-only pieces (auth, storage, Vault, cron, net),
// then runs docs/check_installed_migrations.sql and requires every row to be true.
// Usage: npm install && npm run test:migrations
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const dir=process.argv[2]||fileURLToPath(new URL('../supabase/migrations',import.meta.url)); const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(current_setting('request.jwt.claim.role',true),'anon') $$;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,owner uuid,metadata jsonb,primary key(bucket_id,name)); alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated; grant select,insert,update,delete on storage.objects to anon,authenticated;
create schema vault; create table vault.decrypted_secrets(name text,decrypted_secret text);
insert into vault.decrypted_secrets values ('pos_companion_worker_url','https://fixture.supabase.co/functions/v1/companion-worker'),('pos_companion_worker_token',repeat('x',40)),
 ('pos_companion_notify_url','https://fixture.supabase.co/functions/v1/companion-notify'),('pos_companion_notify_token',repeat('y',40));
create schema cron; create table cron.job(jobid bigserial primary key, jobname text, schedule text, command text);
create function cron.schedule(n text,s text,c text) returns bigint language sql as $$ insert into cron.job(jobname,schedule,command) values(n,s,c) returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname=n returning true $$;
create schema net; create function net.http_post(url text,headers jsonb default '{}',body jsonb default '{}',params jsonb default '{}',timeout_milliseconds int default 1000) returns bigint language sql as $$ select 1::bigint $$;`);
const files=fs.readdirSync(dir).filter(f=>/^\d{3}_.*\.sql$/.test(f)).sort(); let ok=0;
for(const f of files){ try{ await db.exec(fs.readFileSync(path.join(dir,f),'utf8')); ok++; console.log('OK  ',f);}catch(e){ console.log('FAIL',f,'->',e.message.split('\n')[0]); break; } }
const r=await db.query("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in ('public','pos_companion','pos_private')");
const j=await db.query("select jobname from cron.job order by jobname");
console.log(`\n${ok}/${files.length} migrations applied; ${r.rows[0].n} functions; scheduled jobs: ${j.rows.map(x=>x.jobname).join(', ')}`);
const check=fs.readFileSync(fileURLToPath(new URL('../docs/check_installed_migrations.sql',import.meta.url)),'utf8');
const rows=(await db.exec(check)).at(-1).rows;
for(const row of rows) console.log(' ',row.migration.padEnd(26),row.installed);
if(ok!==files.length||rows.some(r=>!r.installed)){console.error('FAIL');process.exit(1);}
console.log('PASS all migrations apply and are detected by the check query');
