// Anki import (docs/ANKI.md): turns the tables of an Anki collection into the OS's Anki records.
// Pure: the app reads the SQLite file and hands the rows here; nothing here touches storage.
//
// Premises:
// 1. Every card keeps its Anki id, its exact scheduling row and its whole review history, so the
//    OS shows it on the same day Anki would and with the same next intervals.
// 2. Every note becomes one of two kinds: a cloze note (text with {{c1::...}} deletions, plus
//    extra text shown on the back) or an image occlusion note (one image, masks, extra). Basic
//    notes become clozes: "front" then "{{c1::back}}"; a reversed pair becomes "{{c1::A}}" and
//    "{{c2::B}}" on one note, each direction keeping its own card and history.
// 3. Deck presets carry the scheduling options Anki used (steps, limits, multipliers), decoded from
//    Anki's protobuf, so answers move cards the way they did.
// 4. A second import of the same collection merges: a card's history is the union by review id,
//    and its state comes from whichever side reviewed it last.
import { ankiClozeNumbers, ANKI_DEFAULT_PRESET } from './anki.js';

/* ---- A small protobuf reader (wire types 0, 1, 2, 5), enough for Anki's deck and config messages ---- */
export function ankiProtoFields(bytes) {
  const out = new Map(); let i = 0;
  const varint = () => { let r = 0n, shift = 0n; for (;;) { const b = bytes[i++]; r |= BigInt(b & 127) << shift; if (b < 128) break; shift += 7n; if (i > bytes.length) throw Error('Bad protobuf'); } return r; };
  const push = (n, v) => { if (!out.has(n)) out.set(n, []); out.get(n).push(v); };
  while (i < bytes.length) {
    const key = Number(varint()), field = key >>> 3, wire = key & 7;
    if (wire === 0) push(field, { varint: varint() });
    else if (wire === 1) { const dv = new DataView(bytes.buffer, bytes.byteOffset + i, 8); push(field, { f64: dv.getFloat64(0, true), i64: dv.getBigInt64(0, true) }); i += 8; }
    else if (wire === 5) { const dv = new DataView(bytes.buffer, bytes.byteOffset + i, 4); push(field, { f32: dv.getFloat32(0, true), u32: dv.getUint32(0, true) }); i += 4; }
    else if (wire === 2) { const len = Number(varint()); push(field, { bytes: bytes.subarray(i, i + len) }); i += len; }
    else throw Error('Unsupported protobuf wire type ' + wire);
  }
  return out;
}
const pf = (m, n) => m.get(n)?.[0];
const pfloat = (m, n, d) => { const v = pf(m, n); return v == null ? d : Math.round(v.f32 * 1000) / 1000; };
const pint = (m, n, d) => { const v = pf(m, n); return v == null ? d : Number(v.varint); };
const pbool = (m, n, d = false) => { const v = pf(m, n); return v == null ? d : v.varint !== 0n; };
const pstr = (m, n, d = '') => { const v = pf(m, n); return v == null ? d : new TextDecoder().decode(v.bytes); };
// A packed repeated float (one length-delimited field) or unpacked floats.
const pfloats = (m, n, d) => { const items = m.get(n); if (!items) return d; const out = []; for (const it of items) { if (it.bytes) { for (let i = 0; i + 4 <= it.bytes.length; i += 4) out.push(new DataView(it.bytes.buffer, it.bytes.byteOffset + i, 4).getFloat32(0, true)); } else if (it.f32 != null) out.push(it.f32); } return out; };

// Anki's DeckConfig.Config (proto/anki/deck_config.proto) to a preset record.
export function ankiDecodePreset(id, name, configBytes) {
  const c = ankiProtoFields(configBytes), d = ANKI_DEFAULT_PRESET;
  const steps = v => v.map(x => Math.round(x * 1000) / 1000).filter(x => x > 0);
  return { name: String(name || 'Default'),
    learnSteps: steps(pfloats(c, 1, d.learnSteps)), relearnSteps: steps(pfloats(c, 2, d.relearnSteps)),
    newPerDay: pint(c, 9, d.newPerDay), reviewsPerDay: pint(c, 10, d.reviewsPerDay),
    initialEase: pfloat(c, 11, d.initialEase), easyMult: pfloat(c, 12, d.easyMult), hardMult: pfloat(c, 13, d.hardMult), lapseMult: pfloat(c, 14, d.lapseMult), intervalMult: pfloat(c, 15, d.intervalMult),
    maxInterval: pint(c, 16, d.maxInterval), minLapseInterval: pint(c, 17, d.minLapseInterval), gradGood: pint(c, 18, d.gradGood), gradEasy: pint(c, 19, d.gradEasy),
    newOrder: pint(c, 20, 0), leechThreshold: pint(c, 22, d.leechThreshold), newMix: pint(c, 30, 0), reviewOrder: pint(c, 33, 0), buryNew: pbool(c, 27), buryReviews: pbool(c, 28),
    fsrsParams: pfloats(c, 6, []).length ? pfloats(c, 6, []) : pfloats(c, 5, []), desiredRetention: pfloat(c, 37, 0.9) };
}
// A legacy (JSON) deck options group.
export function ankiLegacyPreset(d) {
  const x = ANKI_DEFAULT_PRESET, n = d.new || {}, r = d.rev || {}, l = d.lapse || {};
  return { name: String(d.name || 'Default'), learnSteps: n.delays || x.learnSteps, relearnSteps: l.delays || x.relearnSteps, newPerDay: n.perDay ?? x.newPerDay, reviewsPerDay: r.perDay ?? x.reviewsPerDay,
    initialEase: (n.initialFactor || 2500) / 1000, easyMult: r.ease4 ?? x.easyMult, hardMult: r.hardFactor ?? x.hardMult, lapseMult: l.mult ?? x.lapseMult, intervalMult: r.ivlFct ?? x.intervalMult, maxInterval: r.maxIvl ?? x.maxInterval,
    minLapseInterval: l.minInt ?? x.minLapseInterval, gradGood: n.ints?.[0] ?? x.gradGood, gradEasy: n.ints?.[1] ?? x.gradEasy, newOrder: n.order ?? 0, leechThreshold: l.leechFails ?? x.leechThreshold, newMix: 0, reviewOrder: 0, buryNew: !!n.bury, buryReviews: !!r.bury, fsrsParams: [], desiredRetention: 0.9 };
}
// Deck.KindContainer: a normal deck's preset id (null for filtered decks).
export function ankiDecodeDeckKind(kindBytes) {
  const k = ankiProtoFields(kindBytes), normal = pf(k, 1);
  if (!normal) return { filtered: true, presetId: null, description: '' };
  const n = ankiProtoFields(normal.bytes);
  return { filtered: false, presetId: String(pint(n, 1, 1)), description: pstr(n, 4, '') };
}
// Notetype config: kind 1 is cloze (and the built-in image occlusion type, which is a cloze type).
export function ankiNotetypeKind(configBytes) { const c = ankiProtoFields(configBytes); return pint(c, 1, 0) === 1 ? 'cloze' : 'normal'; }

/* ---- Notes ---- */
const FS = '\x1f';
const clean = s => String(s ?? '').replace(/\r\n?/g, '\n').trim();
const esc = s => s.replace(/::/g, ':​:').replace(/\}\}/g, '}​}'); // keep an answer from reading as cloze markup
const imgSrc = html => /<img[^>]*src=["']([^"']+)["']/i.exec(String(html || ''))?.[1] || '';

// How a notetype converts. Returns {kind, map(fieldValues, existingOrds) -> {text, extra, image, masks, cardOrd(ord)}}.
export function ankiNotetypePlan(notetype, fields, templates) {
  const names = fields.map(f => f.name), lower = names.map(n => n.toLowerCase());
  const tpl = templates.map(t => { if (t.qfmt != null) return { ord: t.ord, qfmt: String(t.qfmt), afmt: String(t.afmt || '') }; const c = ankiProtoFields(t.config || new Uint8Array()); return { ord: t.ord, qfmt: pstr(c, 1), afmt: pstr(c, 2) }; });
  const byName = (vals, n) => { const at = lower.indexOf(n.toLowerCase()); return at < 0 ? '' : clean(vals[at]); };
  if (/image occlusion/i.test(notetype.name) && lower.includes('question mask')) {
    return { kind: 'occlusion', convert(vals) {
      const extras = ['Header', 'Footer', 'Remarks', 'Sources', 'Extra 1', 'Extra 2'].map(n => byName(vals, n)).filter(Boolean);
      return { image: imgSrc(byName(vals, 'Image')), maskFile: imgSrc(byName(vals, 'Question Mask')), groupId: byName(vals, 'ID (hidden)') || byName(vals, 'ID'), extra: extras.join('<br>') };
    } };
  }
  if (notetype.kind === 'cloze') {
    const textAt = Math.max(0, tpl[0] ? lower.findIndex((n, i) => new RegExp('\\{\\{cloze:' + names[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\}\\}', 'i').test(tpl[0].qfmt)) : 0);
    return { kind: 'cloze', convert(vals) {
      const text = clean(vals[textAt] ?? vals[0]);
      // Anki's built-in image occlusion keeps its shapes in the cloze field: "{{c1::image-occlusion:rect:left=...}}".
      if (/image-occlusion:/.test(text)) {
        const image = imgSrc(vals.find(v => /<img/i.test(v)) || '');
        const masks = [...text.matchAll(/\{\{c(\d+)::image-occlusion:(rect|ellipse|polygon|text):([^}]*)\}\}/g)].map(m => { const p = Object.fromEntries(m[3].split(':').map(kv => kv.split('='))); return { n: +m[1], shape: m[2], x: +p.left || 0, y: +p.top || 0, w: +p.width || 0, h: +p.height || 0, points: p.points }; });
        const occludeAll = !/oi=1/.test(text);
        return { image, masks, occlude: occludeAll ? 'all' : 'one', extra: vals.filter((v, i) => i !== textAt && !/<img/i.test(v) && clean(v)).map(clean).join('<br>'), cardOrd: ord => ord + 1 };
      }
      const extra = vals.filter((v, i) => i !== textAt && clean(v)).map(clean).join('<br>');
      return { text, extra, cardOrd: ord => ord + 1 };
    } };
  }
  // Normal notetypes: front/back pairs. A second template that asks the back is a reverse direction.
  const front = lower.findIndex(n => ['front', 'recto', 'question', 'word', 'term'].includes(n)), back = lower.findIndex(n => ['back', 'verso', 'answer', 'definition', 'meaning'].includes(n));
  const fi = front >= 0 ? front : 0, bi = back >= 0 && back !== fi ? back : (fi === 0 ? 1 : 0);
  const reversed = tpl.length >= 2;
  return { kind: 'cloze', convert(vals, ords) {
    const f = clean(vals[fi] ?? ''), b = clean(vals[bi] ?? '');
    const rest = vals.filter((v, i) => i !== fi && i !== bi && clean(v) && !/^(y|yes|x|1)$/i.test(clean(v))).map(clean).join('<br>');
    if (reversed && ords.includes(1)) return { text: '{{c1::' + esc(f) + '}}<br>{{c2::' + esc(b) + '}}', extra: rest, cardOrd: ord => ord === 0 ? 2 : 1 };
    return { text: f + '<br>{{c1::' + esc(b) + '}}', extra: rest, cardOrd: () => 1 };
  } };
}

const TAG_OK = /^[\p{L}\p{N}_][\p{L}\p{N}_:./-]*$/u;
export function ankiCleanTags(tags) { return String(tags || '').split(/\s+/).filter(t => t && TAG_OK.test(t)).filter((t, i, a) => a.indexOf(t) === i); }

/* ---- The conversion ---- */
// tables: {col:[{crt,...}], config:[{key,val}], decks:[{id,name,kind,common,mtime_secs}], deck_config:[{id,name,config}],
// notetypes:[{id,name,config}], fields:[{ntid,ord,name}], templates:[{ntid,ord,name,config}] (config bytes hold qfmt/afmt;
// pass qfmt/afmt decoded when available), notes:[{id,mid,mod,tags,flds}], cards:[...], revlog:[...]}.
// Returns {records, report}: records keyed as in the OS collection ('meta', 'deck:<id>', 'preset:<id>', 'note:<id>', 'card:<id>').
export function ankiConvertCollection(tables, { nowMs = Date.now() } = {}) {
  const records = {}, report = { notes: 0, cards: 0, reviews: 0, decks: 0, presets: 0, byKind: { cloze: 0, occlusion: 0 }, byNotetype: {}, skipped: [], mediaNames: new Set() };
  const cfg = new Map((tables.config || []).map(r => [r.key, r.val]));
  const json = (k, d) => { const v = cfg.get(k); if (v == null) return d; try { return JSON.parse(typeof v === 'string' ? v : new TextDecoder().decode(v)); } catch { return d; } };
  const col = tables.col?.[0] || {};
  records.meta = { crt: Number(col.crt) || Math.floor(nowMs / 1000), rollover: Number(json('rollover', 4)) || 4, creationOffset: Number(json('creationOffset', json('localOffset', 0))) || 0,
    learnAhead: Number(json('collapseTime', 1200)) || 1200, currentDeck: String(json('curDeck', 1)), importedAt: nowMs, source: 'anki' };
  // Presets and decks.
  for (const r of tables.deck_config || []) { records['preset:' + r.id] = r.legacy ? ankiLegacyPreset(r.legacy) : ankiDecodePreset(r.id, r.name, r.config); report.presets++; }
  for (const r of tables.decks || []) {
    const kind = r.legacyConf != null ? { filtered: false, presetId: String(r.legacyConf), description: '' } : ankiDecodeDeckKind(r.kind || new Uint8Array());
    if (kind.filtered) { report.skipped.push('Filtered deck "' + r.name + '" (its cards return to their home decks)'); continue; }
    records['deck:' + r.id] = { name: String(r.name).split(FS).join('::'), presetId: records['preset:' + kind.presetId] ? kind.presetId : '1', description: kind.description, created: Number(r.id) || nowMs };
    report.decks++;
  }
  if (!records['preset:1']) { records['preset:1'] = { ...ANKI_DEFAULT_PRESET, name: 'Default' }; report.presets++; }
  // Notetypes with their fields and templates.
  const fieldsBy = new Map(), templatesBy = new Map();
  for (const f of tables.fields || []) { if (!fieldsBy.has(String(f.ntid))) fieldsBy.set(String(f.ntid), []); fieldsBy.get(String(f.ntid)).push(f); }
  for (const t of tables.templates || []) { if (!templatesBy.has(String(t.ntid))) templatesBy.set(String(t.ntid), []); templatesBy.get(String(t.ntid)).push(t); }
  const plans = new Map();
  for (const nt of tables.notetypes || []) {
    const fields = (fieldsBy.get(String(nt.id)) || []).sort((a, b) => a.ord - b.ord), templates = (templatesBy.get(String(nt.id)) || []).sort((a, b) => a.ord - b.ord);
    plans.set(String(nt.id), { name: nt.name, plan: ankiNotetypePlan({ name: nt.name, kind: nt.kind || ankiNotetypeKind(nt.config || new Uint8Array()) }, fields, templates) });
  }
  // Cards by note, history by card.
  const cardsByNote = new Map();
  for (const c of tables.cards || []) { if (!cardsByNote.has(String(c.nid))) cardsByNote.set(String(c.nid), []); cardsByNote.get(String(c.nid)).push(c); }
  const historyBy = new Map();
  for (const r of tables.revlog || []) { const k = String(r.cid); if (!historyBy.has(k)) historyBy.set(k, []); historyBy.get(k).push([Number(r.id), Number(r.ease), Number(r.ivl), Number(r.lastIvl), Number(r.factor), Number(r.time), Number(r.type)]); }
  const noteMedia = html => { for (const m of String(html || '').matchAll(/<img[^>]*src=["']([^"']+)["']|\[sound:([^\]]+)\]/gi)) report.mediaNames.add(m[1] || m[2]); };
  // Image occlusion notes from the add-on are one note per mask; group them by their shared id.
  const occlusionGroups = new Map();
  for (const n of tables.notes || []) {
    const entry = plans.get(String(n.mid)); if (!entry) { report.skipped.push('Note ' + n.id + ' has an unknown note type'); continue; }
    const cards = (cardsByNote.get(String(n.id)) || []).sort((a, b) => a.ord - b.ord);
    if (!cards.length) { report.skipped.push('Note ' + n.id + ' has no cards'); continue; }
    const vals = String(n.flds).split(FS), out = entry.plan.convert(vals, cards.map(c => c.ord));
    report.byNotetype[entry.name] = (report.byNotetype[entry.name] || 0) + 1;
    const tags = ankiCleanTags(n.tags), deckId = String(cards[0].did), created = Number(n.id), modified = Number(n.mod) * 1000 || created;
    const pushCard = (c, ord, noteId) => {
      const history = (historyBy.get(String(c.id)) || []).sort((a, b) => a[0] - b[0]);
      records['card:' + c.id] = { noteId, ord, deckId: String(c.odid || c.did), type: c.type, queue: c.queue, due: c.odue && c.odid ? c.odue : c.due, ivl: c.ivl, factor: c.factor, reps: c.reps, lapses: c.lapses, left: (c.left || 0) % 1000, created: Number(c.id), modified: Number(c.mod) * 1000 || Number(c.id), history };
      report.cards++; report.reviews += history.length;
    };
    if (entry.plan.kind === 'occlusion' && out.maskFile) {
      const group = (out.groupId || String(n.id)).replace(/-(ao|oa)-\d+$/, ''), mode = /-oa-\d+$/.test(out.groupId || '') ? 'one' : 'all';
      let g = occlusionGroups.get(group);
      if (!g) { g = { key: String(n.id), kind: 'occlusion', image: out.image, masks: [], occlude: mode, extra: out.extra, tags, deckId, created, modified, origin: { notetype: entry.name, ankiNotes: [] } }; occlusionGroups.set(group, g); records['note:' + g.key] = g; report.notes++; report.byKind.occlusion++; noteMedia(vals.join(' ')); }
      const num = g.masks.length + 1;
      g.masks.push({ n: num, file: out.maskFile, shape: 'pending' }); g.origin.ankiNotes.push(String(n.id)); if (out.extra && !g.extra.includes(out.extra)) g.extra = [g.extra, out.extra].filter(Boolean).join('<br>');
      for (const c of cards) pushCard(c, num, g.key);
      continue;
    }
    const note = { kind: out.masks ? 'occlusion' : 'cloze', tags, deckId, created, modified, origin: { notetype: entry.name } };
    if (out.masks) { note.image = out.image; note.masks = out.masks; note.occlude = out.occlude; note.extra = out.extra; }
    else { note.text = out.text; note.extra = out.extra || ''; }
    noteMedia(vals.join(' '));
    records['note:' + n.id] = note; report.notes++; report.byKind[note.kind]++;
    for (const c of cards) pushCard(c, out.cardOrd(c.ord), String(n.id));
    if (note.kind === 'cloze') { const nums = ankiClozeNumbers(note.text); if (!nums.length) report.skipped.push('Note ' + n.id + ' has no cloze deletion after conversion');
      for (const c of cards) { const ord = out.cardOrd(c.ord); if (nums.length && !nums.includes(ord)) report.skipped.push('Card ' + c.id + ' is cloze ' + ord + ' of a note that no longer has that deletion (Anki shows it empty; the OS shows the whole text)'); } }
  }
  for (const g of occlusionGroups.values()) delete g.key;
  report.mediaNames = [...report.mediaNames];
  return { records, report };
}

// Merge a conversion into existing records (a second import): histories unite by review id; the
// side with the latest review keeps the card's state; a note is replaced when Anki's is newer.
export function ankiMergeRecords(existing, incoming) {
  const out = { ...existing }, report = { newCards: 0, updatedCards: 0, keptCards: 0, newNotes: 0, updatedNotes: 0 };
  for (const [key, rec] of Object.entries(incoming)) {
    const old = out[key];
    if (!old) { out[key] = rec; if (key.startsWith('card:')) report.newCards++; if (key.startsWith('note:')) report.newNotes++; continue; }
    if (key.startsWith('card:')) {
      const seen = new Map(); for (const e of [...(old.history || []), ...(rec.history || [])]) seen.set(e[0], e);
      const history = [...seen.values()].sort((a, b) => a[0] - b[0]);
      const lastOld = old.history?.at(-1)?.[0] || 0, lastNew = rec.history?.at(-1)?.[0] || 0;
      const base = lastNew > lastOld ? rec : old;
      out[key] = { ...base, history }; if (lastNew > lastOld) report.updatedCards++; else report.keptCards++;
    } else if (key.startsWith('note:')) { if ((rec.modified || 0) > (old.modified || 0)) { out[key] = { ...rec, masks: old.masks?.some(m => m.shape !== 'pending') && rec.masks?.every(m => m.shape === 'pending') ? old.masks : rec.masks }; report.updatedNotes++; } }
    else if (key === 'meta') out[key] = { ...old, ...rec, importedAt: rec.importedAt };
    else out[key] = rec;
  }
  return { records: out, report };
}

/* ---- Reading the package ---- */
// A .colpkg or .apkg is a zip (files stored or deflated). Returns a Map of name to bytes.
export async function ankiUnzip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = new Map();
  let eocd = bytes.length - 22; while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw Error('Not a zip file');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw Error('Bad zip directory');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true), offset = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const ln = dv.getUint16(offset + 26, true), le = dv.getUint16(offset + 28, true), start = offset + 30 + ln + le;
    const data = bytes.subarray(start, start + csize);
    if (method === 0) out.set(name, data);
    else if (method === 8) { const ds = new DecompressionStream('deflate-raw'); const blob = new Blob([data]); out.set(name, new Uint8Array(await new Response(blob.stream().pipeThrough(ds)).arrayBuffer())); }
    else throw Error('Unsupported zip compression ' + method);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
// The tables the conversion needs, from an open SQLite database (sql.js API: exec(sql) -> [{columns, values}]).
export function ankiReadTables(db) {
  const rows = sql => { const r = db.exec(sql)[0]; if (!r) return []; return r.values.map(v => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]))); };
  const has = name => rows("select name from sqlite_master where type='table' and name='" + name + "'").length > 0;
  const tables = { col: rows('select crt, ver from col'), notes: rows('select id, mid, mod, tags, flds from notes'), cards: rows('select id, nid, did, ord, mod, type, queue, due, ivl, factor, reps, lapses, left, odue, odid from cards not indexed'), revlog: rows('select id, cid, ease, ivl, lastIvl, factor, time, type from revlog not indexed') };
  if (has('notetypes')) { // Anki 2.1.28+ schema: separate tables, protobuf configs
    tables.config = rows('select key as key, val from config'); tables.decks = rows('select id, name, mtime_secs, kind from decks'); tables.deck_config = rows('select id, name, config from deck_config');
    tables.notetypes = rows('select id, name, config from notetypes'); tables.fields = rows('select ntid, ord, name from fields'); tables.templates = rows('select ntid, ord, name, config from templates');
  } else { // legacy schema: JSON columns on col
    const c = rows('select conf, models, decks, dconf from col')[0] || {}, j = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
    const conf = j(c.conf), models = j(c.models), decks = j(c.decks), dconf = j(c.dconf);
    tables.config = Object.entries(conf).map(([key, val]) => ({ key, val: JSON.stringify(val) }));
    tables.decks = Object.values(decks).filter(d => !d.dyn).map(d => ({ id: d.id, name: d.name.split('::').join('\x1f'), legacyConf: d.conf }));
    tables.deck_config = Object.values(dconf).map(d => ({ id: d.id, name: d.name, legacy: d }));
    tables.notetypes = Object.values(models).map(m => ({ id: m.id, name: m.name, kind: m.type === 1 ? 'cloze' : 'normal' }));
    tables.fields = Object.values(models).flatMap(m => m.flds.map(f => ({ ntid: m.id, ord: f.ord, name: f.name })));
    tables.templates = Object.values(models).flatMap(m => m.tmpls.map(t => ({ ntid: m.id, ord: t.ord, name: t.name, qfmt: t.qfmt, afmt: t.afmt })));
  }
  return tables;
}
// Anki's schema declares "COLLATE unicase", a collation only Anki defines; a plain SQLite cannot
// open those tables. Blanking the clause in the schema text (same length, so the file stays valid)
// lets the database open read-only with binary ordering, which the import does not depend on.
export function ankiPatchCollation(bytes) {
  const out = new Uint8Array(bytes), needle = new TextEncoder().encode('collate unicase');
  outer: for (let i = 0; i + needle.length <= out.length; i++) {
    for (let j = 0; j < needle.length; j++) { const b = out[i + j] | 0x20; if (b !== needle[j]) continue outer; }
    for (let j = 0; j < needle.length; j++) out[i + j] = 0x20;
  }
  return out;
}
