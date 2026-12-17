# Personal OS

A local-first personal operating system: daily schedule, taxonomy, goals and reflections, companions (AI workers on Supabase) and Spirit (a local intelligence). The design and the remaining roadmap are in [docs/Personal_OS_Architecture.md](docs/Personal_OS_Architecture.md).

## Run a live copy on your computer

One-time setup (Windows, macOS or Linux):

1. Install **Node.js LTS** from [nodejs.org](https://nodejs.org) (it includes `npm`).
2. Install **GitHub Desktop** from [desktop.github.com](https://desktop.github.com), sign in, and clone `Juste-mehou/Personal-OS`.
3. In GitHub Desktop choose **Repository → Open in Command Prompt** (or PowerShell / Terminal) and run:
   ```
   npm install
   ```

Every time:

```
npm run dev
```

Open **http://localhost:5173**. Each time a file in `src/`, `legacy/`, `config/` or `VERSION` is saved, the app rebuilds and the tab reloads by itself. Stop with `Ctrl+C`.

The development copy shows a banner. Its data lives under the `localhost` address, separate from your everyday app. **Do not sign in to Cloud sync from the development copy** until a staging backend exists (architecture step 0.3): untested code would sync with your real data.

## Build and test

```
npm run build             # dist/Personal_OS_Stage2B.html and dist/site/ (the folder a host publishes)
npm run check             # build, then verify it is byte-identical to the recorded release
npm run test:migrations   # apply every migration to an empty database and run the installed-migrations check
npm run test:browser      # browser tests, including the development server smoke test
npm test                  # all of the above
```

Browser tests use Playwright's Chromium (`npx playwright install chromium` once), or any Chrome set in `CHROMIUM_PATH`.

Every pull request runs these checks on GitHub (**Checks** tab) and attaches the built app: open the pull request → **Checks** → **Summary** → **Artifacts** → `personal-os-app`. A new push to the same branch cancels the run it supersedes, and a push to `main` (already checked in full on its pull request) runs only the build check and the migration and kernel tests: the repository is private, so every minute counts against the account's monthly GitHub Actions quota, and a full run takes about 16 minutes (2026-12-17, when the quota ran out).

## Releases

The version comes from the `VERSION` file. `npm run check` rebuilds the current version and compares it with `tests/fixtures/v<VERSION>.sha256`. Recorded: v0.9.19 (`144faae0a943f1f12434`, reconstructed from the released file), v0.9.20 (whole-document reading, `591cd07d45a63a377ddd`), v0.9.21 (no personal content in the app), v0.9.22 (Spirit's learned state syncs; needs migration 025), v0.9.23 (update backups download only when data is not safely in the cloud), v0.9.24 (time rules and the schedule planner moved into the shared kernel; behaviour unchanged), v0.9.25 (Spirit day rules: proposals, notices and comments in the Daily schedule; needs migration 026), v0.9.26 (time with Spirit logged as With Spirit entries; Spirit marks in Calendar and Upcoming; "keep in mind" rules weighed by the local model), v0.9.27 (Spirit's day strip becomes a small floating pill; the yellow "Adjusted to fit" notices are gone), v0.9.28 (↻ Recurring events copied into Spirit's rules; the Undo/Redo bar removed, Settings beside ↻ Recurring; Spirit's pill can be dragged anywhere), v0.9.29 (Spirit reconciles planned entries and keeps a journal shown in its Activity tab; corner orb removed; needs migration 027), v0.9.30 (Spirit reads your other calendars: needs migration 028 and the calendar-feed function), v0.9.31 (rules read instantly from your sentence; your requests come before background model work; a live view of what Spirit is doing, with Stop), v0.9.32 (calendar events get an activity per event, remembered by title; Outlook web links turned into their ICS address; the open Spirit window can be moved by its grip; when a calendar event's time is taken: same event, replace, move it after, or another time; the day's comment disappears once what it said is resolved), v0.9.33 (rules folded into dropdowns and tagged "add without asking" for fixed things like sleep; a rule draft survives switching tabs and the reader handles night rules; Activity is one list, and what was sent to the model can be opened on the device for 30 days; ↻ Recurring, the ⚙️ panel and the Other calendars bar removed; one Settings button holds day start, Cloud sync, Data & migration and the sound test), v0.9.34 (when a rule's time is taken: Already there, Replace it, Move it after, Other time, Not today; the Spirit pill stays when nothing is left), v0.9.35 (Spirit › Questions: companions' waiting questions, drafts only from cited sources, nothing sent until you Share, written into that question only, Undo from Activity), v0.9.36 (the companion workspace simplified like the daily schedule, with one AI button per entry and one menu; Spirit's Companions tab also brings drafted plans and AI versions to review, shows each question in full, and drafts waiting answers in the background), v0.9.37 (notes marked [to be continued] get a writing slot added in free time, and what you write there moves into the original note; ask in Chat for writing time in a window; anything Spirit adds directly is tagged; companions' needs show on today and the days either side), v0.9.38 (attach documents and links to an answer: uploaded to the companion's private files on the linked entry, text files put in its AI context), v0.9.39 (companions can look things up on the web, OpenAI first: per provider profile with a limit of searches per run, entry work only, sources listed under each result), v0.9.40 (idle companions: Spirit says why a companion is not working and, when you agree, moves its next entry of the week to now and starts it), v0.9.41 (when no clock has run for 15 minutes, the Spirit pill asks whether that is on purpose and offers to start the clock for what is scheduled now), v0.9.42 (each companion shows a sign, Working, Active, Idle, Waiting on you, Limit reached, Paused or Offline, in the Companions menu and its own header), v0.9.43 (how long a companion must be without work to count as idle is a setting, 15 minutes by default), v0.9.44 (fixes: Start it now checks what the server requires, shows its reason and puts the entry back when refused; entries without an activity are reported; the worker no longer tells the model it has no web tool when web lookup is on), v0.9.45 (a Markdown and text reader with Download .md and a 24-hour private link; Spirit shows companions' runs that stopped waiting on you, with a reply box, and their new results), v0.9.46 (companions ask questions again, non-blocking until you decide, and write Markdown documents saved as work-product versions; when Spirit splits an entry both parts keep the notes and the cost stays on one), v0.9.47 (replies to a companion waiting on you can carry documents and links too), v0.9.48 (PDFs are read for the AI wherever files are: attachments to answers and replies, and Read with AI on companion files; scans without a text layer are reported), v0.9.49 (the no-clock question offers Run current entry, or Run next entry now when nothing is scheduled at that moment), v0.9.50 (any entry can run on its own, new ones by default, and due entries that did not start are explained; needs migration 029), v0.9.51 (companions' next steps are added by Spirit with a note; one-line tasks are drafted by the companion and reviewed in Spirit; redeploy the worker), v0.9.52 (tasks given through Spirit queue one after the other; the companion's view shows entries Spirit adds without a reload), v0.9.53 (Coming up: Spirit's jobs in your order, reorderable, each with its own period and an off switch; model jobs take turns, the others never wait), v0.9.54 (a companion's schedule shows and highlights the entry it is working on), v0.9.55 (between AI steps it shows what is under way and what finished last; drafted tasks say where they stand; redeploy the worker), v0.9.56 (companions work through a list: Now, Next, Done; the next task starts as soon as the last one ends; needs migration 030 and a worker redeploy), v0.9.57 (the pill corrects times and notes in place; keep-in-mind notes suggest entries; open entry editors save and close by themselves), v0.9.58 (a bad web-lookup setting no longer stops the companion worker; redeploy it), v0.9.59 (tasks that were tried before run again; Try again; needs migration 031), v0.9.60 (a taken time: Replace it, Move it after, Add then, at the proposed or another time; drafts are approved into the list).

When a release changes how data is stored, bump `stage2DataFormat` in `src/update-backups.js`: that release then downloads an update backup once on every device, even when synced.

## Layout

| Path | What it is |
|---|---|
| `src/` | Readable modules and stylesheets, concatenated in the order listed in `scripts/assemble.mjs`. `document-reader.js` reads whole files in lossless parts |
| `src/kernel/` | Shared rules as real ES modules (time and logical day, the schedule planner, Spirit's day rules and sessions, the Anki scheduler and import). Tests import them directly; the build wraps them into one `PersonalOSKernel` object ahead of the other modules |
| `legacy/` | The compiled Stage 1 bundle with every earlier integration patch already applied (`app-shell.html`, `stage1-patched-before.js`, `stage1-patched-after.js`). Frozen: change behavior in `src/`; replace legacy screens one at a time (architecture, section 13.2). Since v0.9.21 its workspace defaults are empty: **never put the owner's own content in code**; it lives in synced data |
| `legacy/history/` | Superseded build and patch scripts, for reference only |
| `config/` | Default companion roles |
| `static/` | Files served next to the app: web manifest, icons, notification service worker |
| `scripts/` | `assemble.mjs` (builds the app; used by both the build and the dev server), `build.mjs`, `migrate-remote.mjs` (applies migrations to a hosted project) and `scrub-backup.mjs` (turns a backup into disguised staging data), `check-backup.mjs` (verifies a backup) and `lib/backup-zip.mjs` |
| `vite.config.mjs` | The development server |
| `supabase/migrations/` | Database migrations 001 to 047, applied in numerical order (007 and 010 activate scheduled jobs and need their Vault secrets) |
| `supabase/functions/` | Edge Function source; each `dashboard.ts` is generated by the build for pasting into the Supabase editor |
| `public/` | The only folder Cloudflare Pages publishes today (a placeholder) |
| `tests/` | Build, migration and browser tests |
| `docs/` | Architecture, installed-migrations check query, history |
| `.github/workflows/ci.yml` | The checks GitHub runs on every pull request |
| `supabase/functions/calendar-feed/` | Fetches a private calendar address for the owner (`feed.mjs` core; paste `dashboard.ts` into the Supabase editor) |
| `.github/workflows/staging-migrations.yml` | Applies new migrations to the staging project, run by hand |

### About the migrations folder

`scripts/migrate-remote.mjs` applies the files to a hosted project with `psql` and records each one in `pos_migrations.applied`, so a rerun only applies new files; it stops at the first failure without recording it. It skips 007 and 010 (scheduled jobs that need Vault secrets) unless told otherwise, and refuses a project that already has Personal OS tables but no record. GitHub runs it for staging (below).

The live project's migrations were applied by hand in the SQL Editor, so it has no record yet. **Never run `supabase db push` or the script against it** until it has been given one with `--baseline` (planned for when production updates move to this pipeline). `docs/check_installed_migrations.sql` reports what is actually installed.

## Staging backend

A second Supabase project, `personal-os-staging`, for trying changes without touching real data. The local copy (`npm run dev`) and, later, preview deployments sign in to staging; only the hosted app at os.jmsquared.work uses production. Each address keeps its own connection settings, so the two never mix.

Set up once:

1. **Supabase → New project** in the same organization: name `personal-os-staging`, free plan, any region, and a database password made of letters and digits only (no symbols, so it can sit in a connection string unchanged). Keep the password in your password manager.
2. **Authentication → Users → Add user → Create new user**: your email and a password for signing in to staging, with **Auto Confirm User** ticked.
3. **Connect** (top of the project page) → **Session pooler** → copy the URI and put the database password in place of `[YOUR-PASSWORD]`. The session pooler is needed because GitHub's machines cannot reach the direct address.
4. **GitHub → this repository → Settings → Secrets and variables → Actions**:
   - *Secrets* tab → **New repository secret**: name `STAGING_DATABASE_URL`, value the URI from step 3.
   - *Variables* tab → **New repository variable**: name `PRODUCTION_PROJECT_REF`, value the production project's reference (the word before `.supabase.co` in its URL). The script then refuses to run against production by mistake.
5. **GitHub → Actions → Apply migrations to staging → Run workflow**, with your staging email in *owner_email*. The log lists each applied file and ends with "Owner enabled".
6. Open the local copy (`npm run dev`) → **Cloud sync** → staging's Project URL and publishable key (Supabase → Project Settings → API Keys) → **Sign in** with the user from step 2 → **Enable cloud sync for this copy** (correct here: staging starts empty).

After that, run the workflow again (with *owner_email* empty) whenever a pull request adds a migration, before testing it. A free project pauses after 7 days without use; **Restore** it from the Supabase dashboard.

### Test data for staging

Staging uses a disguised copy of your real data: same collections, IDs, dates, durations and amounts, but every piece of personal text replaced by made-up words of the same length. The same word always becomes the same made-up word, so names that link records together still match. Calendar addresses and emails become placeholders; credentials and device-only settings are dropped. It all runs on your laptop; the backup is never uploaded anywhere.

1. In the real app: **Data & migration → Download local data**. The file lands in Downloads as `personal-os-YYYY-MM-DD.zip`.
2. In PowerShell, in the `Personal-OS` folder:
   ```
   npm run scrub -- "$HOME\Downloads\personal-os-2026-11-09.zip"
   ```
   (use your file's date). It writes `personal-os-2026-11-09-staging.json` and `personal-os-2026-11-09-staging-report.txt` next to the backup.
3. Open the report. Its last list shows the short lowercase words kept as they are because they look like codes (kinds, modes, statuses). If any of them is personal, do not import; say which field it is so the scrubber can be told.
4. In the local copy (`http://localhost:5173`): **Data & migration** → choose the `-staging.json` file → **Open imported workspace**. Then **Cloud sync → Enable cloud sync for this copy** to put it into staging.
5. Delete the `-staging.json` file afterwards if you like; the real backup is untouched.

Refresh it roughly monthly, or whenever staging needs newer data.

## Anki

v0.9.95 adds an Anki tab (docs/ANKI.md): import a `.colpkg`/`.apkg`, review with Anki's scheduler, edit, Browse. Needs migration 046. The import loads `sql.js` and `fzstd` from `vendor/anki/` next to the hosted app (the build copies them); a downloaded single file cannot import. `tests/anki-import-real.mjs` and the last part of `tests/anki-browser.cjs` run against a real export when `ANKI_COLPKG` points at one; the owner's export stays out of the repository.

v0.9.102 lets a device follow the most recently changed cloud workspace (Cloud sync panel: a notice when another device moved, Open on this device, Always follow) and adds the timer's ⏳▶ auto-start switch. Needs migration 047 (additive; without it the notice never appears and everything else works).

## Known gaps

- `tests/remote-migrate.mjs` needs Postgres server binaries (`initdb`, `pg_ctl`); it skips itself where they are missing. GitHub's machines have them.
- The older Node backend tests (`companion-domain.cjs`, `companion-files.cjs` and others) need `tests/companion-work.cjs` and further fixtures that are not in this repository. `tests/migrations-apply.mjs` covers migration correctness meanwhile.
- `tests/companion-plan-browser.cjs` is from v0.9.7 and expects an older interface; it is stale.

## Hosting

**https://os.jmsquared.work**: Cloudflare Pages project `personal-os-8a1.pages.dev`, DNS record `CNAME os → personal-os-8a1.pages.dev` at Porkbun.

| Setting | Value |
|---|---|
| Build command | `npm run build` (Cloudflare installs dependencies first, using `.node-version`) |
| Build output directory | `dist/site` |
| Preview deployments | Off. Previews are public addresses running unreviewed code; they may be turned on once they are set to use staging |

`dist/site` holds the app, its manifest, icons, notification worker, `release.json`, `robots.txt` (no indexing) and `_headers` (security and caching headers). `tests/site-browser.cjs` serves that exact folder and checks the app runs from it. The `public/` placeholder folder is no longer used once the build settings above are in place.

### Checking a backup

A backup is only useful if it is complete. To check one on the laptop, in PowerShell in the `Personal-OS` folder:

```
npm run check-backup -- "$HOME\Downloads\personal-os-2026-11-09.zip"
```

It confirms every file is present and unaltered (checksums), nothing unrecorded was added, the records agree with the backup's own counts, and the app reported no errors when making it. Then it prints what the backup holds: entries, days, minutes, categories, Spirit records. Compare those with the app. It ends with **OK** or **NOT OK**; on NOT OK, make a new backup.

What a backup does not hold: companions, their records and their private files. Those live in the Supabase project.

### Moving to a new address

A browser keeps each address's data separately, so a new address starts empty. To bring everything over:

1. In the app you use today, wait for **Saved locally** and **0 local record changes pending** in Cloud sync, then **Data & migration → download a backup**. Check it before relying on it (below).
2. Open the new address. **Cloud sync** → enter the backend connection (Supabase project URL and anon key, from Supabase → Project Settings → API) → **Sign in**.
3. Under *Available synced workspaces*, click **Open** next to your workspace. This downloads it into the new address.
   **Do not click "Enable cloud sync for this copy"**: that would create a second, empty cloud workspace.
4. Companions, files and Spirit's learned state arrive with your account. Re-enter device settings: Spirit's model server address (and add the new address to `OLLAMA_ORIGINS`), and notifications if wanted.

Supabase needs no address settings: sign-in uses email and password, and its APIs accept any address.

## How v0.9.19 entered this repository

Versions 0.9.8 to 0.9.19 were built outside GitHub; the original Stage 1 reference file and most patch scripts were never committed. On November 9, 2026 the source was reconstructed from the released v0.9.19 file: the readable modules were extracted at their exact boundaries (the earlier build concatenated them verbatim), and the patched Stage 1 bundle was stored as-is in `legacy/`. The rebuild was byte-identical, and the generated worker file matched the deployed one.
