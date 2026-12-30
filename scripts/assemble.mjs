// Assembles Personal OS from source. Shared by `npm run build` and the dev server.
// Order and format match the earlier Python build exactly, so a rebuild of a release is byte-identical.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const MODULES = ['storage.js', 'writing.js', 'busy.js', 'speech.js', 'dictation.js', 'voice-review.js', 'graph.js', 'sync-store.js', 'sync.js', 'sync-ui.js', 'audio.js', 'reorder.js',
  'review-model.js', 'review-ui.js', 'todo-boxes.js', 'review-import.js', 'note-window.js', 'activity-notes.js', 'relationship-notes.js',
  'duplicate-entry.js', 'notifications.js', 'session.js', 'entry-forms.js', 'activity-search.js', 'split-insert.js', 'time-stub.js', 'seam-drag.js', 'row-pop.js', 'entry-lock.js', 'quick-add.js', 'row-note.js', 'row-price.js', 'row-activity.js', 'day-undo.js', 'spirit-from.js', 'day-nav.js', 'goals-workspace.js', 'update-backups.js',
  'expenses.js', 'budget-carry.js', 'schedule.js', 'calendar-view.js', 'three-days.js', 'workspaces.js', 'companion-life.js', 'companion-brief.js', 'document-reader.js',
  'markdown-reader.js', 'pdf-text.js', 'companion-plan.js', 'companion.js', 'integration.js', 'spirit-todos.js', 'spirit.js', 'spirit-drop.js', 'anki-images.js', 'anki-share.js', 'anki-drafts.js', 'anki-browse.js', 'anki.js'];
// The kernel: shared rules written as real ES modules (tests import them directly). For the
// browser they are wrapped, in this order, into one frozen object, PersonalOSKernel.
export const KERNEL = ['time.js', 'schedule.js', 'rules.js', 'sessions.js', 'ics.js', 'ruleparse.js', 'todos.js', 'anki.js', 'ankiimport.js', 'ankitext.js', 'ankibrowse.js', 'voice.js', 'budget.js'];
export const STYLES = ['review.css', 'note-window.css', 'companion.css', 'spirit.css', 'anki.css', 'stage2-base.css', 'workspaces.css', 'calendar-view.css', 'time-stub.css', 'seam-drag.css', 'row.css', 'day-dim.css', 'three-days.css', 'dictation.css', 'voice-review.css'];
// Files the dev server watches; a change to any of them rebuilds the page.
export const WATCH = ['src', 'legacy', 'config', 'VERSION'];

// Read text the way Python's read_text did: UTF-8 with universal newlines.
const read = (root, p) => readFileSync(path.join(root, p), 'utf8').replace(/\r\n?/g, '\n');

// json.dumps(value, ensure_ascii=False) with Python's default separators.
function pyJson(v) {
  if (Array.isArray(v)) return '[' + v.map(pyJson).join(', ') + ']';
  if (v && typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + pyJson(x)).join(', ') + '}';
  return JSON.stringify(v);
}

const TEST_HOOK = 'globalThis.stage2Test={Kernel:PersonalOSKernel,get repository(){return stage2Repository},get session(){return stage2Session},get updateBackups(){return stage2UpdateBackups},CompanionLife,CompanionPlan,DocumentReader,ExpenseItems,PersonalOSSchedule,unzip:It,decodeText:kt,hooks:stage2Hooks,Store:Stage2BStore,Codec:GraphCodec,Coordinator:SyncCoordinator,Transport:SupabaseTransport,Review:PeriodReview,ActivityNotes,RelationshipEntryNotes,reviewSafeHTML,CompanionClient,get sync(){return stage2Sync},app:()=>ne(),parse:Yt,export:Jt,plan:qt,canonical:Gt,validate:Xt,migration:()=>new Stage2Migration(stage2Repository)};';

export function kernelSource(root = ROOT, files = KERNEL) {
  const exported = [];
  const body = files.map(file => {
    let text = read(root, 'src/kernel/' + file);
    for (const m of text.matchAll(/^import \{([^}]*)\} from '\.\/([a-z-]+\.js)';$/gm)) {
      if (!files.slice(0, files.indexOf(file)).includes(m[2])) throw new Error(`kernel/${file} imports ${m[2]}, which must come earlier in KERNEL.`);
      for (const name of m[1].split(',').map(n => n.trim()).filter(Boolean)) if (!exported.includes(name)) throw new Error(`kernel/${file} imports ${name}, which ${m[2]} does not export.`);
    }
    text = text.replace(/^import [^\n]*\n/gm, '').replace(/^export (async function|function|const) ([A-Za-z_$][\w$]*)/gm, (_, kind, name) => { exported.push(name); return kind + ' ' + name; });
    if (/^\s*(export|import)\b/m.test(text)) throw new Error(`kernel/${file}: only "export function", "export async function", "export const" and named relative imports are supported.`);
    return '// kernel/' + file + '\n' + text;
  }).join('\n');
  if (new Set(exported).size !== exported.length) throw new Error('Two kernel modules export the same name.');
  return 'const PersonalOSKernel=(()=>{\n' + body + '\nreturn Object.freeze({' + exported.join(',') + '});\n})();\n';
}

export function assemble({ root = ROOT, test = false } = {}) {
  const version = read(root, 'VERSION').trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('VERSION must look like 0.9.20');
  const defaults = pyJson(JSON.parse(read(root, 'config/companion-templates.json')));
  let module = read(root, 'legacy/stage1-patched-before.js')
    + 'const companionDefaults=' + defaults + ';\n'
    + kernelSource(root)
    + MODULES.map(name => read(root, 'src/' + name)).join('\n')
    + '\n' + read(root, 'legacy/stage1-patched-after.js');
  if (test) {
    const i = module.indexOf('var Br=(0,_.createRoot)');
    if (i < 0) throw new Error('Test hook anchor not found.');
    module = module.slice(0, i) + TEST_HOOK + module.slice(i);
  }
  const shell = read(root, 'legacy/app-shell.html');
  const once = (text, token, value) => {
    const at = text.indexOf(token);
    if (at < 0 || text.indexOf(token, at + 1) >= 0) throw new Error(token + ' must appear exactly once.');
    return text.slice(0, at) + value + text.slice(at + token.length);
  };
  let html = once(once(shell, '@@PERSONAL_OS_MODULE@@', module), '@@PERSONAL_OS_APP_CSS@@', STYLES.map(name => read(root, 'src/' + name)).join(''));
  html = html.split('__PERSONAL_OS_VERSION__').join(version);
  const declared = /name="personal-os-build" content="([0-9.]+)-stage2b"/.exec(html)?.[1];
  if (declared !== version || !html.includes("const stage2AppVersion='" + version + "';")) throw new Error('Release version and backup version disagree.');
  if (html.split('__PERSONAL_OS_BUILD__').length !== 2) throw new Error('__PERSONAL_OS_BUILD__ must appear exactly once.');
  const build = createHash('sha256').update(html, 'utf8').digest('hex').slice(0, 20);
  html = html.replace('__PERSONAL_OS_BUILD__', build);
  return { html, version, build };
}

// The Supabase editor files are generated from the portable function cores.
export function writeFunctionDashboards(root = ROOT) {
  const worker = path.join(root, 'supabase/functions/companion-worker/worker.mjs');
  if (existsSync(worker)) writeFileSync(path.join(path.dirname(worker), 'dashboard.ts'),
    '// @ts-nocheck\n// Paste this complete file into the Supabase companion-worker editor.\n'
    + readFileSync(worker, 'utf8').replace(/\r\n?/g, '\n') + '\nDeno.serve(createHandler(Deno.env.toObject()));\n');
  const feed = path.join(root, 'supabase/functions/calendar-feed/feed.mjs');
  if (existsSync(feed)) writeFileSync(path.join(path.dirname(feed), 'dashboard.ts'),
    '// @ts-nocheck\n// Paste this complete file into the Supabase calendar-feed editor.\n'
    + readFileSync(feed, 'utf8').replace(/\r\n?/g, '\n').replace(/^export /gm, '') + '\nDeno.serve(createFeedHandler(Deno.env.toObject(), fetch));\n');
  const notify = path.join(root, 'supabase/functions/companion-notify/notify.mjs');
  if (existsSync(notify)) writeFileSync(path.join(path.dirname(notify), 'dashboard.ts'),
    '// @ts-nocheck\nimport * as packageModule from "npm:web-push@3.6.7";\n' + readFileSync(notify, 'utf8').replace(/\r\n?/g, '\n')
    + '\nconst webpush=packageModule.default||packageModule;\nDeno.serve(createNotifyHandler(Deno.env.toObject(),fetch,webpush));\n');
}
