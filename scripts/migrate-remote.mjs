// Applies supabase/migrations/*.sql to a hosted Postgres (a Supabase project) with psql,
// recording each applied file in pos_migrations.applied so a rerun only applies new files.
//
//   DATABASE_URL=postgresql://... node scripts/migrate-remote.mjs [options]
//
//   --dry-run              list what would happen; change nothing
//   --skip=007,010         migrations to leave out (default: 007,010, the scheduled jobs that
//                          need Vault secrets; pass --skip= to include them)
//   --owner-email=EMAIL    enable that Supabase Auth user as the workspace owner
//   --baseline             record every file as applied without running it (for a project
//                          whose migrations were applied by hand, such as production)
//   --allow-production     required when DATABASE_URL contains PRODUCTION_PROJECT_REF
//
// psql is used rather than a Node driver so that Supabase's TLS works the same way it does
// for the Supabase CLI and the SQL editor (libpq, sslmode=require).
import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';

const DIR=fileURLToPath(new URL('../supabase/migrations',import.meta.url));
const args=Object.fromEntries(process.argv.slice(2).map(a=>{const m=a.match(/^--([a-z-]+)(?:=(.*))?$/);if(!m)fail(`Unknown argument ${a}`);return [m[1],m[2]??true];}));
const known=['dry-run','skip','owner-email','baseline','allow-production','dir'];
for(const k of Object.keys(args))if(!known.includes(k))fail(`Unknown option --${k}`);
const url=process.env.DATABASE_URL;if(!url)fail('Set DATABASE_URL to the project\'s session pooler connection string.');
const dir=args.dir||DIR,dry=!!args['dry-run'];
const skip=new Set(String(args.skip??'007,010').split(',').map(s=>s.trim()).filter(Boolean));
const email=args['owner-email']===true?fail('--owner-email needs a value'):(args['owner-email']||'').trim();
if(email&&!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email))fail('That owner email does not look like an email address.');
const prod=(process.env.PRODUCTION_PROJECT_REF||'').trim();
if(prod&&url.includes(prod)&&!args['allow-production'])fail('DATABASE_URL points at the production project. Refusing without --allow-production.');

function fail(message){console.error('ERROR '+message);process.exit(1);}
function psql(sql,{quiet=true}={}){
 const r=spawnSync('psql',[url,'-X','-q','-v','ON_ERROR_STOP=1','-At','-f','-'],{input:sql,encoding:'utf8',env:{...process.env,PGCONNECT_TIMEOUT:'20'}});
 if(r.error)fail(r.error.code==='ENOENT'?'psql is not installed.':r.error.message);
 if(r.status!==0)return {ok:false,error:(r.stderr||r.stdout).trim()};
 if(!quiet&&r.stderr.trim())console.log(r.stderr.trim());
 return {ok:true,out:r.stdout.trim()};
}
const must=(sql)=>{const r=psql(sql);if(!r.ok)fail(r.error);return r.out;};
const sha=(text)=>createHash('sha256').update(text).digest('hex');

const files=fs.readdirSync(dir).filter(f=>/^\d{3}_.*\.sql$/.test(f)).sort();
for(const s of skip)if(!files.some(f=>f.startsWith(s+'_')))fail(`--skip names ${s}, but there is no migration ${s}_*.sql`);
console.log(`Connected to ${must('select current_database()')} (${must("select split_part(version(),' ',2)")}).`);

const tracking=`create schema if not exists pos_migrations;
revoke all on schema pos_migrations from public;
do $$ begin if exists(select 1 from pg_roles where rolname='anon') then execute 'revoke all on schema pos_migrations from anon, authenticated'; end if; end $$;
create table if not exists pos_migrations.applied(version text primary key, file text not null, sha256 text not null,
 applied_at timestamptz not null default now(), baseline boolean not null default false);`;
const hasTracking=must("select to_regclass('pos_migrations.applied') is not null")==='t';
if(!dry)must(tracking);
const applied=new Map((hasTracking?must("select version||'|'||sha256 from pos_migrations.applied"):'').split('\n').filter(Boolean).map(l=>l.split('|')));
if(!applied.size&&!args.baseline&&must("select to_regnamespace('pos_private') is not null")==='t')
 fail('This database already has Personal OS tables but no migration record. Run once with --baseline if every migration is already applied.');

let ran=0,changed=0;
for(const f of files){
 const version=f.slice(0,3),text=fs.readFileSync(path.join(dir,f),'utf8'),digest=sha(text);
 if(applied.has(version)){if(applied.get(version)!==digest){changed++;console.log(`CHANGED ${f} was edited after it was applied; it is not rerun.`);}continue;}
 if(skip.has(version)){console.log(`skip    ${f}`);continue;}
 const record=`insert into pos_migrations.applied(version,file,sha256,baseline) values('${version}','${f}','${digest}',${!!args.baseline});`;
 if(dry){console.log(`${args.baseline?'record ':'apply  '} ${f}`);ran++;continue;}
 if(args.baseline){must(record);console.log(`record  ${f}`);ran++;continue;}
 const r=psql(text,{quiet:false});
 if(!r.ok)fail(`${f} failed and was not recorded. Nothing after it was applied.\n${r.error}`);
 must(record);console.log(`applied ${f}`);ran++;
}
console.log(`${ran} ${args.baseline?'recorded':'applied'}${dry?' (dry run)':''}, ${applied.size} already recorded, ${skip.size} skipped${changed?`, ${changed} edited since applied`:''}.`);

if(email){
 if(dry){console.log(`would enable owner ${email}`);process.exit(0);}
 const found=must(`select count(*) from auth.users where lower(email)=lower('${email}')`);
 if(found!=='1')fail(`No Supabase Auth user has the email ${email}. Create it under Authentication > Users first, then rerun.`);
 must(`insert into pos_private.owner_access(user_id) select id from auth.users where lower(email)=lower('${email}') on conflict do nothing;`);
 console.log(`Owner enabled: ${email} (${must('select count(*) from pos_private.owner_access')} owner account(s) in total).`);
}
