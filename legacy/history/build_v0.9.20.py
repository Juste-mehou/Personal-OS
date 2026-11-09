"""Build Personal OS from source.

Since v0.9.19 (reconstruction, November 9, 2026) the compiled Stage 1 bundle
and all integration patches applied to it are stored *already applied* in
legacy/. They are frozen: change behavior in src/ and replace legacy screens one
at a time (architecture 6.4, sections 13.1 and 13.2). The readable modules in
src/ and the stylesheets are concatenated in the order below, exactly as the
earlier patch-based build did, so the output is identical to the v0.9.19
release (build fingerprint 144faae0a943f1f12434).

Usage:
  python3 build.py           -> dist/Personal_OS_Stage2B.html, index.html, release.json,
                                and supabase/functions/*/dashboard.ts
  python3 build.py --test    -> dist/test.html with the stage2Test hook for tests/
  python3 build.py --check   -> also verify the output against tests/fixtures/v<VERSION>.sha256

The version comes from the VERSION file; __PERSONAL_OS_VERSION__ in sources is replaced with it.
"""
from pathlib import Path
import hashlib, json, re, sys

ROOT = Path(__file__).resolve().parent
read = lambda p: (ROOT / p).read_text(encoding='utf-8')

MODULES = ['storage.js', 'graph.js', 'sync-store.js', 'sync.js', 'sync-ui.js', 'audio.js', 'reorder.js',
           'review-model.js', 'review-ui.js', 'review-import.js', 'activity-notes.js', 'relationship-notes.js',
           'duplicate-entry.js', 'notifications.js', 'session.js', 'goals-workspace.js', 'update-backups.js',
           'expenses.js', 'schedule.js', 'workspaces.js', 'companion-life.js', 'companion-goals.js', 'document-reader.js',
           'companion-plan.js', 'companion.js', 'integration.js', 'spirit.js']
STYLES = ['review.css', 'companion.css', 'spirit.css', 'stage2-base.css', 'workspaces.css']

# Server functions: the editor-ready file is generated from the portable core.
worker_core = ROOT / 'supabase/functions/companion-worker/worker.mjs'
if worker_core.exists():
    (worker_core.parent / 'dashboard.ts').write_text(
        '// @ts-nocheck\n// Paste this complete file into the Supabase companion-worker editor.\n'
        + worker_core.read_text(encoding='utf-8') + '\nDeno.serve(createHandler(Deno.env.toObject()));\n', encoding='utf-8')
notify_core = ROOT / 'supabase/functions/companion-notify/notify.mjs'
if notify_core.exists():
    (notify_core.parent / 'dashboard.ts').write_text(
        '// @ts-nocheck\nimport * as packageModule from "npm:web-push@3.6.7";\n' + notify_core.read_text(encoding='utf-8')
        + '\nconst webpush=packageModule.default||packageModule;\nDeno.serve(createNotifyHandler(Deno.env.toObject(),fetch,webpush));\n',
        encoding='utf-8')

defaults = json.dumps(json.loads(read('config/companion-templates.json')), ensure_ascii=False)
module = (read('legacy/stage1-patched-before.js')
          + 'const companionDefaults=' + defaults + ';\n'
          + '\n'.join(read('src/' + name) for name in MODULES)
          + '\n' + read('legacy/stage1-patched-after.js'))

if '--test' in sys.argv:
    i = module.index('var Br=(0,_.createRoot)')
    module = module[:i] + '''globalThis.stage2Test={get repository(){return stage2Repository},get session(){return stage2Session},get updateBackups(){return stage2UpdateBackups},CompanionLife,CompanionPlan,DocumentReader,ExpenseItems,PersonalOSSchedule,unzip:It,decodeText:kt,hooks:stage2Hooks,Store:Stage2BStore,Codec:GraphCodec,Coordinator:SyncCoordinator,Transport:SupabaseTransport,Review:PeriodReview,ActivityNotes,RelationshipEntryNotes,reviewSafeHTML,CompanionClient,get sync(){return stage2Sync},app:()=>ne(),parse:Yt,export:Jt,plan:qt,canonical:Gt,validate:Xt,migration:()=>new Stage2Migration(stage2Repository)};''' + module[i:]

VERSION = read('VERSION').strip()
assert re.fullmatch(r'\d+\.\d+\.\d+', VERSION), 'VERSION must look like 0.9.20'
html = (read('legacy/app-shell.html')
        .replace('@@PERSONAL_OS_MODULE@@', module, 1)
        .replace('@@PERSONAL_OS_APP_CSS@@', ''.join(read('src/' + name) for name in STYLES), 1)
        .replace('__PERSONAL_OS_VERSION__', VERSION))

version = re.search(r'name="personal-os-build" content="([0-9.]+)-stage2b"', html).group(1)
assert "const stage2AppVersion='" + version + "';" in html, 'Release version and backup version disagree.'
assert html.count('__PERSONAL_OS_BUILD__') == 1
build = hashlib.sha256(html.encode()).hexdigest()[:20]
html = html.replace('__PERSONAL_OS_BUILD__', build)

(ROOT / 'dist').mkdir(exist_ok=True)
name = 'test.html' if '--test' in sys.argv else 'Personal_OS_Stage2B.html'
(ROOT / 'dist' / name).write_text(html, encoding='utf-8')
if '--test' not in sys.argv:
    (ROOT / 'index.html').write_text(html, encoding='utf-8')
    (ROOT / 'release.json').write_text(json.dumps({'app': 'personal-os', 'version': version, 'build': build}, indent=2) + '\n')
print(name, version, build, len(html.encode()), 'bytes')

if '--check' in sys.argv:
    fixture = ROOT / f'tests/fixtures/v{VERSION}.sha256'
    assert fixture.exists(), f'No release checksum for v{VERSION} yet (tests/fixtures/v{VERSION}.sha256).'
    expected = fixture.read_text().split()[0]
    actual = hashlib.sha256(html.encode()).hexdigest()
    assert actual == expected, f'Output differs from the v{VERSION} release: {actual} != {expected}'
    print(f'check: identical to the v{VERSION} release')
