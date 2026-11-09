"""Dependency-free, exact-guarded integration of the supplied compiled UI.
The original modular Stage 1 source was not supplied. No claim of recovering
its React/TypeScript source is made. New persistence code lives in src/.
"""
from pathlib import Path
import re,sys,hashlib,runpy,json
ROOT=Path(__file__).resolve().parent
worker_core=ROOT/'supabase/functions/companion-worker/worker.mjs'
if worker_core.exists():
 (worker_core.parent/'dashboard.ts').write_text('// @ts-nocheck\n// Paste this complete file into the Supabase companion-worker editor.\n'+worker_core.read_text()+'\nDeno.serve(createHandler(Deno.env.toObject()));\n')
notify_core=ROOT/'supabase/functions/companion-notify/notify.mjs'
if notify_core.exists():
 (notify_core.parent/'dashboard.ts').write_text('// @ts-nocheck\nimport * as packageModule from "npm:web-push@3.6.7";\n'+notify_core.read_text()+'\nconst webpush=packageModule.default||packageModule;\nDeno.serve(createNotifyHandler(Deno.env.toObject(),fetch,webpush));\n')
original=(ROOT/'src/stage1-reference.html').read_text()
assert hashlib.sha256(original.encode()).hexdigest() == '39174cae46a301a77a68db81e62aef73283db143da716577a6ea4b2fc8295573', 'Stage 1 reference changed; review integration patches.'
s=original.split('<script type="module">',1)[1].split('</script>',1)[0]
def replace(old,new):
 global s
 assert s.count(old)==1, (old[:100],s.count(old))
 s=s.replace(old,new)
# IndexedDB can retain unset object properties. They are absent on the JSON wire.
# Do not coerce undefined array items, invalid numbers, or non-JSON values.
replace('Bt.test(o)||Vt.test(o)?t.push(r+`/`+o):a[o]=n(s,r+`/`+o,i+1)', 'Bt.test(o)||Vt.test(o)?t.push(r+`/`+o):s!==void 0&&(a[o]=n(s,r+`/`+o,i+1))')
replace('?t.push(i):r[i]=n(a,i,0);return{snapshot:r,redacted:t}', '?t.push(i):a!==void 0&&(r[i]=n(a,i,0));return{snapshot:r,redacted:t}')
replace('function te(e=window.localStorage){return ee=new z(new O(e)),ee}', 'async function te(){return stage2Initialize()}')
# Audio initialization is shared by inherited tick/alarm and explicit sound test.
replace("hn=()=>{try{if(!sn){var e=window.AudioContext||window.webkitAudioContext;e&&(sn=new e)}sn&&sn.state===`suspended`&&sn.resume()}catch{}return sn}", "hn=()=>stage2AudioContext()")

replace('t!==null&&r(e=>JSON.stringify(e)===JSON.stringify(t)?e:t)', '(t!==null||Object.hasOwn(ne().repository.snapshot(),e))&&r(e=>JSON.stringify(e)===JSON.stringify(t)?e:t)')
replace('let qt=(0,g.useRef)([]),Jt=(0,g.useRef)([])', '(0,g.useEffect)(()=>{const reset=()=>{qt.current=[];Jt.current=[];stage2ClearGlobalUndo()};window.addEventListener(`pos:remote-applied`,reset);return()=>window.removeEventListener(`pos:remote-applied`,reset)},[]);let qt=(0,g.useRef)([]),Jt=(0,g.useRef)([])')
a=s.index('var Ir=class{repository;');b=s.index(';function Lr(',a)
s=s[:a]+'var Ir=Stage2Migration'+s[b:]
replace('onClick:()=>{window.confirm(`Open this saved workspace? The current one will remain saved.`)&&(n.activateWorkspace(e.id),window.location.reload())}',
'''onClick:async()=>{if(window.confirm(`Open this saved workspace? The current one will remain saved.`)){c(true);try{await n.activateWorkspace(e.id);window.location.reload()}catch(error){o(error.message);c(false)}}}''')
replace('function Vr(){try{let e=te(),t=', 'async function Vr(){try{let e=await te(),t=')
replace('me(e),he(e.read(`@dayStart`)),Br.render', 'me(e),await e.repository.flush(),he(e.read(`@dayStart`)),Br.render')
replace('catch(e){Br.render((0,Z.jsx)(en,{error:e instanceof Error?e:Error(String(e))}))}', 'catch(e){const status=document.getElementById(`stage2-status`);if(!stage2Repository?.error){status.dataset.state=`error`;status.textContent=`Local database could not be opened. Use the recovery controls below; existing data has not been cleared.`}Br.render((0,Z.jsx)(en,{error:e instanceof Error?e:Error(String(e))}))}')
replace('e?(Vr(),await new Promise(()=>{}))', 'e?(await Vr(),await new Promise(()=>{}))')
replace('we=`0.1.3`,Te=`0.1.3-stage1`', 'we=`0.9.19`,Te=`0.9.19-stage2b`')
assert s.count('Personal OS · Stage 1 · v')==2
s=s.replace('Personal OS · Stage 1 · v','Personal OS · Stage 2B · v')
replace('onClick:Ut,title:`Push saved data to GitHub and confirm it is safe to close`', 'onClick:stage2Finish,title:`Save locally and synchronize before closing`')
replace('`☁ Push & finish`', '`☁ Sync & finish`')
replace('(0,g.useEffect)(function(){H.set(`gist-settings`,{token:Ot,id:At})},[Ot,At]),', '')
replace('g.createElement(`span`,{title:X===`pending`?', 'g.createElement(`span`,{hidden:true,title:X===`pending`?')
cloud_start=s.index('g.createElement(`div`,{style:{borderTop:`1px solid var(--border)`,paddingTop:8,marginTop:4}},g.createElement(`div`,{style:{fontSize:10,fontWeight:500,color:`var(--text3)`,letterSpacing:`0.05em`,marginBottom:6}},`☁ GIST SYNC`)')
cloud_end=s.index(',g.createElement(`div`,null,g.createElement(`div`,{style:{display:`flex`,gap:4,marginBottom:14}}',cloud_start)
s=s[:cloud_start]+'g.createElement(`p`,{style:{fontSize:12,marginTop:10}},`Stage 2B saves on this device. Use Data & migration for portable backups. Use Cloud sync to connect your private backend.`))'+s[cloud_end:]
replace('async push(e){if(!e.token)', 'async push(e){throw Error(`Cloud sync is not enabled in Stage 2B. Use a portable backup.`);if(!e.token)')
replace('async pull(e){if(!e.token||!e.id)', 'async pull(e){throw Error(`Cloud sync is not enabled in Stage 2B. Import a backup through Data & migration.`);if(!e.token||!e.id)')
s=runpy.run_path(str(ROOT/'scripts/data_manager_patch.py'))['patch'](s)
replace('(ne&&ne.reflections||[]).forEach', '(ne&&ne.reflections||[]).filter(row=>!row.kind?.startsWith(`period-review-`)).forEach')
# Keep each activity form mounted while other entries are edited.
s=runpy.run_path(str(ROOT/'scripts/multi_entry_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/duplicate_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/session_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/relationship_notes_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/goals_navigation_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/update_backup_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/expenses_patch.py'))['patch'](s)
s=runpy.run_path(str(ROOT/'scripts/schedule_patch.py'))['patch'](s)
# Keep desktop drag events; replace only its handle with touch/keyboard support.
replace('!d&&g.createElement(`span`,{title:`Drag to reorder`,style:{color:`var(--text3)`,fontSize:14,userSelect:`none`,flexShrink:0,cursor:`grab`,lineHeight:1}},`⠿`)', '!d&&g.createElement(Stage2ReorderHandle,{entry:r,entries:t,onReorder:s})')
replace('reflections:e.reflections||[],allTags:', 'reflections:(e.reflections||[]).filter(row=>!row.kind?.startsWith(`period-review-`)),allTags:')
# Add long writing below the quick note without intercepting the existing activity editor.
replace('r.note)),r.planned===!1', 'r.note),!d&&g.createElement(Stage2ActivityNoteButton,{entry:r,label:l?.label||r.activityId})),r.planned===!1')
# Remove redundant top-level mode and backup launchers; Data & migration remains.
replace('g.createElement(`button`,{onClick:()=>t(`log`),style:{...Q(e===`log`),fontSize:12,padding:`5px 14px`,fontWeight:e===`log`?500:400}},`Log`),g.createElement(`button`,{onClick:()=>t(`goals`),style:{...Q(e===`goals`),fontSize:12,padding:`5px 14px`,fontWeight:e===`goals`?500:400}},`Goals`),', '')
replace('g.createElement(`span`,{style:{color:`var(--border2)`,padding:`0 2px`}},`|`),g.createElement(`button`,{onClick:Nn,title:`Export a complete portable backup`,style:{...Q(!1),padding:`3px 9px`,fontSize:11}},`📤 Export`),g.createElement(`label`,{title:`Preview a ZIP or JSON backup`,style:{...Q(!1),padding:`3px 9px`,fontSize:11,cursor:`pointer`,display:`inline-flex`,alignItems:`center`}},`📥 Import`,g.createElement(`input`,{type:`file`,accept:`.json,.zip`,style:{display:`none`},onChange:e=>{e.target.files[0]&&(Pn(e.target.files[0]),e.target.value=``)}})),','')
# Reuse the inherited calendar while isolating all personal storage and travel actions.
calendar_start=s.rindex('function pr({allEntries:')
calendar_end=s.index('function xr(',calendar_start)
calendar=s[calendar_start:calendar_end]
# Only copy the calendar declaration, excluding any following top-level helpers.
match=re.search(r'\}function [A-Za-z_$][\w$]*\(',calendar)
if match: calendar=calendar[:match.start()+1]
calendar=calendar.replace('function pr(', 'function Stage2CompanionCalendar(',1)
calendar=calendar.replace('nn(`cal-color-mode`,function(){return H.get(`cal-color-mode`)||`fullness`})','(0,g.useState)(`fullness`)')
calendar=calendar.replace('H.get(`goals-v1`)','({reflections:[]})')
calendar=calendar.replace('on.setGoals(', 'stage2DenyPersonalGoalWrite(')
# Travel has no companion function; remove its launcher only.
travel='g.createElement(`button`,{onClick:function(){O(!D),A(null),M(null),P(null),v(null)},style:ke(D)},`✈ Mark travel`)'
assert travel in calendar
calendar=calendar.replace(travel,'null')
s += '\nfunction stage2DenyPersonalGoalWrite(){throw Error(`Personal goals are not writable from companion calendar.`)}\n'+calendar
# Reuse Compass layout without inherited personal target date or default timeline.
compass_start=s.rindex('function Or(')
compass_end=s.index('function kr(',compass_start)
compass=s[compass_start:compass_end].replace('function Or(', 'function Stage2CompanionCompass(',1)
compass=compass.replace('e.timeline||fe','e.timeline||[]').replace('NORTH STAR · TARGET JUNE 2029','NORTH STAR')
s+='\n'+compass
# Place integration before UI boot. Declarations above may reference it lazily.
i=s.index('var Ir=Stage2Migration')
s=s[:i]+'const companionDefaults='+json.dumps(json.loads((ROOT/'config/companion-templates.json').read_text()),ensure_ascii=False)+';\n'+'\n'.join((ROOT/('src/'+name)).read_text() for name in ['storage.js','graph.js','sync-store.js','sync.js','sync-ui.js','audio.js','reorder.js','review-model.js','review-ui.js','review-import.js','activity-notes.js','relationship-notes.js','duplicate-entry.js','notifications.js','session.js','goals-workspace.js','update-backups.js','expenses.js','schedule.js','workspaces.js','companion-life.js','companion-goals.js','companion-plan.js','companion.js','integration.js','spirit.js'])+'\n'+s[i:]
if '--test' in sys.argv:
 i=s.index('var Br=(0,_.createRoot)')
 s=s[:i]+'''globalThis.stage2Test={get repository(){return stage2Repository},get session(){return stage2Session},get updateBackups(){return stage2UpdateBackups},CompanionLife,CompanionPlan,ExpenseItems,PersonalOSSchedule,unzip:It,decodeText:kt,hooks:stage2Hooks,Store:Stage2BStore,Codec:GraphCodec,Coordinator:SyncCoordinator,Transport:SupabaseTransport,Review:PeriodReview,ActivityNotes,RelationshipEntryNotes,reviewSafeHTML,CompanionClient,get sync(){return stage2Sync},app:()=>ne(),parse:Yt,export:Jt,plan:qt,canonical:Gt,validate:Xt,migration:()=>new Stage2Migration(stage2Repository)};'''+s[i:]
html=original.replace(original.split('<script type="module">',1)[1].split('</script>',1)[0],s)
html=html.replace('Personal OS Stage 1 v0.1.3','Personal OS Stage 2B v0.9.19').replace('content="0.1.3-stage1"','content="0.9.19-stage2b"')
html=html.replace('</head>','<link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icons/icon-192.png"><meta name="theme-color" content="#1d6b54"></head>')
html=html.replace('<div id="root"></div>', '''<aside id="stage2-status" role="status" aria-live="polite">Opening local database…</aside><div id="pos-workspace-shell"><header id="pos-workspace-chrome"></header><div id="pos-workspace-panels"><section id="pos-panel-daily"><div id="root"></div></section></div></div>''')
css='''.pos-reorder-handle{touch-action:none;-webkit-touch-callout:none;user-select:none;flex-shrink:0;cursor:grab;min-width:32px;min-height:40px;padding:4px;background:transparent;border:0;color:var(--text3);font-size:22px;line-height:1}.pos-reorder-handle:disabled{opacity:.35;cursor:default}.pos-reorder-target{outline:3px solid #1D9E75;outline-offset:-3px}.pos-reorder-source{opacity:.55}.pos-reorder-menu{max-width:380px;width:calc(100% - 40px);padding:20px;border:1px solid var(--border);border-radius:10px;background:var(--bg);color:var(--text)}.pos-reorder-menu button{min-height:44px;padding:8px 12px;margin:4px;border:1px solid var(--border);border-radius:6px;background:var(--bg2);color:var(--text)}.pos-screen-reader{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}#stage2-status{position:sticky;top:0;z-index:12000;max-width:680px;margin:auto;padding:10px 16px;background:var(--ok-bg);color:var(--ok);font:12px/1.5 var(--font);border-bottom:1px solid var(--border)}#stage2-status[data-state=pending]{background:var(--warn-bg);color:var(--warn-tc)}#stage2-status[data-state=error]{background:var(--red-bg);color:var(--red-tc)}#stage2-status p{margin:8px 0}#stage2-status button{padding:8px;margin:4px 8px 4px 0;cursor:pointer;color:var(--text);background:var(--bg);border:1px solid var(--border2);border-radius:5px}'''
html=html.replace('</style>',(ROOT/'src/review.css').read_text()+(ROOT/'src/companion.css').read_text()+(ROOT/'src/spirit.css').read_text()+css+'.sync-conflict{border:1px solid var(--warn-bd);padding:12px;margin:12px 0}.sync-conflict pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px}.sync-conflict button{margin:4px}'+(ROOT/'src/workspaces.css').read_text()+ '</style>')
release_version=re.search(r'name="personal-os-build" content="([0-9.]+)-stage2b"',html).group(1)
assert "const stage2AppVersion='"+release_version+"';" in html, 'Release version and backup version disagree.'
assert html.count('__PERSONAL_OS_BUILD__')==1
release_build=hashlib.sha256(html.encode()).hexdigest()[:20]
html=html.replace('__PERSONAL_OS_BUILD__',release_build)
(ROOT/'dist').mkdir(exist_ok=True)
filename='test.html' if '--test' in sys.argv else 'Personal_OS_Stage2B.html'
(ROOT/'dist'/filename).write_text(html)
if '--test' not in sys.argv:(ROOT/'hosting/release.json').write_text(json.dumps({'app':'personal-os','version':release_version,'build':release_build},indent=2)+'\n')
print(filename, len(html.encode()),'bytes')
