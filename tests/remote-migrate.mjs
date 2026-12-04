// Runs scripts/migrate-remote.mjs against a real, throwaway Postgres server with the Supabase
// stand-ins loaded: first apply, rerun (nothing new), owner enabling, a new file, a failing file,
// the refusals, and --baseline on a database migrated by hand.
// Skips (exit 0) when no Postgres server binaries are installed.
import {spawnSync,execFileSync} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {SUPABASE_STUBS,MIGRATIONS,migrationFiles} from './support/supabase-db.mjs';
const bindir=(()=>{try{return execFileSync('pg_config',['--bindir'],{encoding:'utf8'}).trim();}catch{return '';}})();
const bin=(n)=>[bindir,'/usr/lib/postgresql/16/bin'].map(d=>path.join(d,n)).find(p=>p&&fs.existsSync(p));
if(!bin('initdb')||!bin('pg_ctl')){console.log('SKIP remote migrate test: no Postgres server binaries');process.exit(0);}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'pos-pg-')),data=path.join(root,'data'),port=String(54000+Math.floor(Math.random()*900));
const asPg=process.getuid?.()===0?['runuser','-u','postgres','--']:[];
if(asPg.length)execFileSync('chown',['-R','postgres',root]);
const run=(cmd,a)=>execFileSync(asPg[0]||cmd,[...asPg.slice(1),...(asPg.length?[cmd]:[]),...a],{stdio:'pipe'});
run(bin('initdb'),['-D',data,'-U','postgres','-A','trust']);
run(bin('pg_ctl'),['-D',data,'-o',`-p ${port} -k ${root} -c listen_addresses=''`,'-w','start','-l',path.join(root,'log')]);
const results=[];const check=(name,ok,detail='')=>{results.push(ok);console.log((ok?'PASS ':'FAIL ')+name+(ok||!detail?'':'\n'+detail));};
try{
 const base=`postgresql://postgres@localhost:${port}/postgres?host=${encodeURIComponent(root)}`;
 const createDb=(name,stubs=true)=>{spawnSync('psql',[base,'-qc',`create database ${name}`]);const u=base.replace('/postgres?',`/${name}?`);
  if(stubs){const r=spawnSync('psql',[u,'-q','-v','ON_ERROR_STOP=1','-f','-'],{input:SUPABASE_STUBS.replace(/create role (\w+);/g,(_,n)=>`do $$ begin create role ${n}; exception when duplicate_object then null; end $$;`)});if(r.status)throw Error(String(r.stderr));}
  return u;};
 const migrate=(url,args=[],env={})=>{const r=spawnSync('node',['scripts/migrate-remote.mjs',...args],{encoding:'utf8',env:{...process.env,DATABASE_URL:url,...env}});return {code:r.status,out:r.stdout+r.stderr};};
 const q=(url,sql)=>execFileSync('psql',[url,'-XAtc',sql],{encoding:'utf8'}).trim();
 const total=migrationFiles().length;

 const staging=createDb('staging');
 let r=migrate(staging);
 check('first run applies every migration except 007 and 010',r.code===0&&q(staging,'select count(*) from pos_migrations.applied')===String(total-2),r.out);
 // 048's log trim is the one job created by default: it calls nothing outside the database.
 check('worker jobs were not created',q(staging,"select count(*) from cron.job where jobname<>'personal-os-prune-cron-log'")==='0',r.out);
 check('the cron log trim is scheduled',q(staging,"select count(*) from cron.job where jobname='personal-os-prune-cron-log'")==='1',r.out);
 r=migrate(staging);
 check('rerun applies nothing',r.code===0&&/^0 applied, \d+ already recorded/m.test(r.out),r.out);
 r=migrate(staging,['--owner-email=owner@example.com']);
 check('unknown owner email is refused with a clear message',r.code===1&&/Create it under Authentication/.test(r.out),r.out);
 q(staging,"insert into auth.users values('11111111-1111-4111-8111-111111111111','Owner@Example.com')");
 r=migrate(staging,['--owner-email=owner@example.com']);
 check('owner is enabled',r.code===0&&q(staging,'select count(*) from pos_private.owner_access')==='1',r.out);
 check('tracking schema is closed to app roles',q(staging,"select has_schema_privilege('authenticated','pos_migrations','usage')")==='f');

 const extra=fs.mkdtempSync(path.join(root,'m-'));for(const f of migrationFiles())fs.copyFileSync(path.join(MIGRATIONS,f),path.join(extra,f));
 fs.writeFileSync(path.join(extra,'990_fixture_ok.sql'),'create table public.fixture_ok(id int);');
 r=migrate(staging,['--dir='+extra]);
 check('a new file is applied on its own',r.code===0&&/applied 990_fixture_ok\.sql/.test(r.out)&&/^1 applied/m.test(r.out),r.out);
 fs.writeFileSync(path.join(extra,'991_fixture_bad.sql'),'begin; create table public.fixture_half(id int); select missing_function(); commit;');
 r=migrate(staging,['--dir='+extra]);
 check('a failing file stops the run and is not recorded',r.code===1&&/991_fixture_bad\.sql failed/.test(r.out)&&q(staging,"select count(*) from pos_migrations.applied where version='991'")==='0'&&q(staging,"select to_regclass('public.fixture_half') is null")==='t',r.out);
 fs.appendFileSync(path.join(extra,'990_fixture_ok.sql'),'\n-- edited');fs.rmSync(path.join(extra,'991_fixture_bad.sql'));
 r=migrate(staging,['--dir='+extra]);
 check('an edited, already applied file is reported, not rerun',r.code===0&&/CHANGED 990_fixture_ok\.sql/.test(r.out),r.out);

 r=migrate(staging,[],{PRODUCTION_PROJECT_REF:'staging'});
 check('production guard refuses a matching URL',r.code===1&&/production project/.test(r.out),r.out);

 const prod=createDb('handmade');
 for(const f of migrationFiles()){const x=spawnSync('psql',[prod,'-q','-v','ON_ERROR_STOP=1','-f',path.join(MIGRATIONS,f)]);if(x.status)throw Error(f+String(x.stderr));}
 r=migrate(prod);
 check('a hand-migrated database without a record is refused',r.code===1&&/--baseline/.test(r.out),r.out);
 r=migrate(prod,['--baseline','--skip=']);
 check('--baseline records every file without running it',r.code===0&&q(prod,'select count(*) from pos_migrations.applied where baseline')===String(total),r.out);
 r=migrate(prod,['--skip=']);
 check('after baseline nothing is pending',r.code===0&&/^0 applied/m.test(r.out),r.out);
 r=migrate(createDb('dry'),['--dry-run']);
 check('--dry-run changes nothing',r.code===0&&/\(dry run\)/.test(r.out),r.out);
}finally{try{run(bin('pg_ctl'),['-D',data,'-m','immediate','stop']);}catch{}fs.rmSync(root,{recursive:true,force:true});}
if(results.some(x=>!x)){console.error('FAIL remote migrate');process.exit(1);}
console.log('PASS remote migrate');
