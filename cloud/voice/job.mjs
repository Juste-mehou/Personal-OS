// The speech for every account's cards due today and in the next two days, made in the cloud (docs/CLOUD_VOICE.md).
// Run every hour: it asks which accounts have something new, and ends within seconds when none has. What is there
// already is never made again, changed or deleted.
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCode } from './code.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), BUCKET = 'pos-voice-clips';
const PREFS = { voice: 'af_heart', speed: 1, readBack: 'sentence', code: 'done', timeZone: 'America/New_York' };

export function server({ url, key, email, password }) {
  let token = '';
  const ask = async (at, body, headers = {}) => {
    for (let n = 0; ; n++) {
      let r; try { r = await fetch(url + at, { method: 'POST', headers: { apikey: key, ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', ...headers }, body, signal: AbortSignal.timeout(60000) }); } catch (e) { if (n < 3) { await new Promise(ok => setTimeout(ok, 1000 * 2 ** n)); continue; } throw e; }
      if (r.status >= 500 && n < 3) { await new Promise(ok => setTimeout(ok, 1000 * 2 ** n)); continue; }
      return r;
    }
  };
  const said = async r => { const b = await r.json().catch(() => ({})); return String(b.message || b.error_description || b.msg || b.error || r.status); };
  return {
    async signIn() { token = ''; const r = await ask('/auth/v1/token?grant_type=password', JSON.stringify({ email, password })); if (!r.ok) throw new Error('Could not sign in: ' + await said(r)); token = (await r.json()).access_token; },
    async work(request) { const r = await ask('/rest/v1/rpc/pos_voice_work_v1', JSON.stringify({ p_request: { protocolVersion: '1', ...request } })); if (!r.ok) throw new Error(request.action + ': ' + await said(r)); return r.json(); },
    // 'added', 'there' (another device was first), 'full' (the account's room is used up).
    async add(account, clip, bytes) {
      const r = await ask(`/storage/v1/object/${BUCKET}/${account}/${clip}.clip`, bytes, { 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' });
      if (r.ok) return 'added'; const why = await said(r);
      if (r.status === 409 || /exist|duplicate/i.test(why)) return 'there';
      if (/row-level security/i.test(why)) return 'full';
      throw new Error('A clip could not be saved: ' + why);
    } };
}
// The words the account's devices will ask for, soonest first: the phrases of every review, then the cards due. Planned
// for now and for a day later, so that the third day is whole whatever the hour.
export function wanted({ records, prefs, code, now }) {
  const { kernel: K, anki, speech } = code, m = { decks: [], presets: new Map(), notes: new Map(), cards: [] };
  for (const [k, v] of Object.entries(records)) {
    const [, kind, id] = /^(deck|preset|note|card):(.+)$/s.exec(k) || []; if (!kind) continue;
    if (kind === 'deck') m.decks.push({ ...v, id }); else if (kind === 'card') m.cards.push({ ...v, id }); else if (kind === 'note') m.notes.set(id, { ...v, id }); else m.presets.set(id, { ...anki.ANKI_DEFAULT_PRESET, ...v, id });
  }
  m.decks.sort((a, b) => a.name.localeCompare(b.name));
  if (!records.meta || !m.cards.length) return new Map();
  process.env.TZ = prefs.timeZone;
  const texts = [...K.voiceFixed(prefs.code)];
  for (const nowMs of [now, now + 864e5]) for (const c of K.voicePlan({ ...m, meta: records.meta, nowMs, readBack: prefs.readBack, learnAhead: records.meta.learnAhead || 1200 }).cards) texts.push(...c.texts);
  const out = new Map(); for (const t of texts) for (const p of speech.pieces(t)) out.set(speech.clipKey(p, prefs.voice, prefs.speed), p);
  return out;
}
export async function run({ db, code, voice, now = Date.now(), limitMs = 45 * 60e3, log = console.log }) {
  const began = Date.now(); await db.signIn(); const { accounts } = await db.work({ action: 'accounts' }); let say = null, total = 0, failed = 0;
  // The least first, so that one account with much to make does not keep the others waiting.
  const jobs = [];
  for (const [i, a] of accounts.entries()) {
    if (!a.due) { log(`Account ${i + 1}: nothing new.`); await db.work({ action: 'report', accountId: a.id }); continue; }
    const prefs = { ...PREFS, ...a.prefs, speed: Number(a.prefs?.speed ?? 1) }; try { new Intl.DateTimeFormat('en', { timeZone: prefs.timeZone }); } catch { prefs.timeZone = PREFS.timeZone; }
    const { records } = await db.work({ action: 'cards', accountId: a.id }), want = wanted({ records, prefs, code, now }), have = new Set((await db.work({ action: 'clips', accountId: a.id })).keys);
    jobs.push({ i, a, want, todo: [...want].filter(([k]) => !have.has(k)), prefs });
  }
  jobs.sort((x, y) => x.todo.length - y.todo.length);
  for (const { i, a, want, todo, prefs } of jobs) {
    log(`Account ${i + 1}: ${want.size} pieces for the next days, ${todo.length} to make.`); let made = 0, bad = 0, stopped = null;
    for (const [clip, piece] of todo) {
      if (a.full) { stopped = 'full'; break; }
      if (Date.now() - began > limitMs) { stopped = 'time'; break; }
      let bytes; try {
        say ??= await voice(code); const r = await say(piece, prefs.voice, prefs.speed);
        if (!r.audio.length || !r.audio.every(Number.isFinite)) throw new Error('no sound came out');
        bytes = code.kernel.voiceClipPack(code.speech.toPcm(r.audio), r.rate);
      } catch (e) { if (!say) throw e; bad++; log('  a piece could not be made: ' + e.message); continue; }
      const got = await db.add(a.id, clip, bytes); if (got === 'full') { stopped = 'full'; break; } if (got === 'added') made++;
    }
    total += made; failed += bad; log(`  ${made} made${bad ? ', ' + bad + ' failed' : ''}${stopped ? ', stopped: ' + stopped : ''}.`);
    await db.work({ action: 'report', accountId: a.id, stopped: stopped || (bad ? 'failed' : null), done: !stopped && !bad, stamp: a.stamp, prefs: a.prefs });
  }
  log(`Done: ${total} made in ${Math.round((Date.now() - began) / 1000)} s.`); return { made: total, failed };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env; for (const n of ['SUPABASE_URL', 'SUPABASE_KEY', 'MAKER_EMAIL', 'MAKER_PASSWORD']) if (!e[n]) { console.error(n + ' is missing.'); process.exit(1); }
  const { phonemize } = await import('phonemizer'), code = await loadCode({ from: e.CODE_FROM, local: path.join(HERE, 'app'), phonemize });
  const db = server({ url: e.SUPABASE_URL.replace(/\/$/, ''), key: e.SUPABASE_KEY, email: e.MAKER_EMAIL, password: e.MAKER_PASSWORD.trim() });
  try { await run({ db, code, voice: async c => (await import('./kokoro.mjs')).kokoro(c.speech) }); process.exit(0); } catch (x) { console.error('Stopped: ' + x.message); process.exit(1); }
}
