// Applies every migration in supabase/migrations, in order, to an empty in-memory Postgres,
// then runs docs/check_installed_migrations.sql and requires every row to be true.
// Usage: npm run test:migrations
import fs from 'node:fs'; import {fileURLToPath} from 'node:url';
import {emptyDatabase,migrate,migrationFiles} from './support/supabase-db.mjs';
const db=await emptyDatabase();const total=migrationFiles().length;
const {ok}=await migrate(db,{log:(...a)=>console.log(...a)});
const r=await db.query("select count(*)::int n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in ('public','pos_companion','pos_private')");
const j=await db.query("select jobname from cron.job order by jobname");
console.log(`\n${ok}/${total} migrations applied; ${r.rows[0].n} functions; scheduled jobs: ${j.rows.map(x=>x.jobname).join(', ')}`);
const check=fs.readFileSync(fileURLToPath(new URL('../docs/check_installed_migrations.sql',import.meta.url)),'utf8');
const rows=(await db.exec(check)).at(-1).rows;
for(const row of rows) console.log(' ',row.migration.padEnd(26),row.installed);
if(ok!==total||rows.some(r=>!r.installed)){console.error('FAIL');process.exit(1);}
console.log('PASS all migrations apply and are detected by the check query');
