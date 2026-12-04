// Anki text import (docs/ANKI.md, v0.9.119): notes from a text file or pasted text, in Anki's own
// "Notes in Plain Text" format, so a file Anki imports imports here the same way. Pure: the app hands
// the text and the collection here and writes the records this returns.
//
// Premises:
// 1. The format is Anki's (docs.ankiweb.net/importing/text-files.html): header lines at the top,
//    "#key:value" (separator, html, tags, deck, notetype, columns, and the notetype / deck / tags /
//    guid column numbers); any other line starting with "#" is a comment; one note per line, its
//    fields split by the separator; a field in double quotes may hold the separator and newlines,
//    and "" is a quote inside it.
// 2. Without a separator header the text is split by tabs when it has any, by commas when the file
//    is a .csv, and otherwise each line is one field: a line of prose with commas stays one cloze.
// 3. Every note becomes a cloze note, as in the package import (ankiNotetypePlan): Cloze keeps its
//    text, the other fields go to the extra; Basic becomes "front<br>{{c1::back}}"; Basic (and
//    reversed) becomes "{{c1::A}}<br>{{c2::B}}". Without a notetype, a line with {{c1::…}} is a
//    cloze and a line with two fields a Basic.
// 4. Plain text unless #html:true (or, without the header, the text uses HTML tags): <, > and & are
//    shown as typed and a newline inside a quoted field is a line break.
// 5. A second import adds nothing twice: a note with the same text is updated (its extra replaced
//    when the line has one, its tags joined) and keeps its cards and their schedule, as Anki does.
import { ankiClozeNumbers } from './anki.js';
import { ankiNotetypePlan, ankiCleanTags } from './ankiimport.js';

const SEPARATORS = { comma: ',', semicolon: ';', tab: '\t', space: ' ', pipe: '|', colon: ':' };
const HTML_TAG = /<\/?(br|b|i|u|s|em|strong|div|p|span|img|sub|sup|ul|ol|li|code|pre|hr|font|a)\b[^>]*>|&(nbsp|lt|gt|amp|quot);/i;
const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Split the body into records of fields. Quoted fields may span lines; a quote that does not close
// before a separator or the end of the line is an ordinary character (the field is read as typed).
function records(body, sep, firstLine) {
  const out = []; let i = 0, line = firstLine;
  const n = body.length;
  while (i < n) {
    const start = line, fields = []; let at = i;
    for (;;) {
      let value = '';
      if (sep && body[at] === '"') {
        let j = at + 1, v = '', closed = -1;
        while (j < n) { if (body[j] === '"') { if (body[j + 1] === '"') { v += '"'; j += 2; continue; } closed = j; break; } v += body[j]; j++; }
        const after = closed < 0 ? '' : body[closed + 1];
        if (closed >= 0 && (after === undefined || after === sep || after === '\n')) { value = v; line += (v.match(/\n/g) || []).length; at = closed + 1; fields.push(value); }
        else { const end = nextStop(body, at, sep); fields.push(body.slice(at, end)); at = end; }
      } else { const end = nextStop(body, at, sep); fields.push(body.slice(at, end)); at = end; }
      if (sep && body[at] === sep) { at++; continue; }
      break;
    }
    if (body[at] === '\n') at++;
    out.push({ line: start, fields }); i = at; line++;
  }
  return out;
}
const nextStop = (body, from, sep) => { let k = from; while (k < body.length && body[k] !== '\n' && body[k] !== sep) k++; return k; };

// Parse the text. Returns {notes:[{line, text, extra, tags, deck}], skipped:[{line, reason}], deck, separator, html}.
// deck is the #deck header (name or id) or null; a note's own deck comes from a deck column.
export function ankiParseText(input, { fileName = '' } = {}) {
  const all = String(input || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const header = {}; let k = 0;
  for (; k < all.length; k++) {
    const m = /^#([a-z ]+):(.*)$/i.exec(all[k]);
    if (!m) { if (/^#/.test(all[k]) || !all[k].trim()) continue; break; }
    header[m[1].trim().toLowerCase()] = m[2].trim();
  }
  // Comments (any later line starting with #) and blank lines are kept as empty lines so line numbers stay true.
  const lines = all.slice(k).map(l => (/^#/.test(l) ? '' : l));
  const firstLine = k + 1, body = lines.join('\n');
  let sep = null;
  if (header.separator != null) { const s = header.separator; sep = SEPARATORS[s.toLowerCase()] || (s === '\\t' ? '\t' : s[0] || null); }
  else if (body.includes('\t')) sep = '\t';
  else if (/\.csv$/i.test(fileName)) sep = ',';
  const html = header.html != null ? /^true$/i.test(header.html) : HTML_TAG.test(body);
  const columns = header.columns != null && sep ? header.columns.split(sep).map(c => c.trim().toLowerCase()) : [];
  const col = (key, names) => { const v = parseInt(header[key + ' column'], 10); if (v > 0) return v - 1; const at = columns.findIndex(c => names.includes(c)); return at; };
  const notetypeCol = col('notetype', ['notetype', 'note type']), deckCol = col('deck', ['deck']), tagsCol = col('tags', ['tags']), guidCol = col('guid', ['guid']);
  const special = new Set([notetypeCol, deckCol, tagsCol, guidCol].filter(x => x >= 0));
  const headerTags = ankiCleanTags(header.tags || '');
  const field = v => { const t = String(v ?? '').trim(); return html ? t : escapeHtml(t).replace(/\n/g, '<br>'); };
  const notes = [], skipped = [];
  for (const r of records(body, sep, firstLine)) {
    if (r.fields.every(f => !f.trim())) continue;
    const vals = r.fields.filter((_, i) => !special.has(i)).map(field);
    const type = notetypeCol >= 0 ? (r.fields[notetypeCol] || '').trim() : header.notetype || '';
    const plan = planFor(type, vals);
    if (plan.skip) { skipped.push({ line: r.line, reason: plan.skip }); continue; }
    if (plan.basic && !(vals[1] || '').trim()) { skipped.push({ line: r.line, reason: (vals[0] || '').trim() ? 'no back' : 'empty' }); continue; }
    const c = plan.convert(vals, plan.ords);
    if (!c.text) { skipped.push({ line: r.line, reason: 'empty' }); continue; }
    if (!ankiClozeNumbers(c.text).length) { skipped.push({ line: r.line, reason: 'no cloze deletion like {{c1::…}}' }); continue; }
    const tags = ankiCleanTags([...headerTags, ...(tagsCol >= 0 ? [r.fields[tagsCol] || ''] : [])].join(' '));
    notes.push({ line: r.line, text: c.text, extra: c.extra || '', tags, deck: deckCol >= 0 && (r.fields[deckCol] || '').trim() ? r.fields[deckCol].trim() : null });
  }
  return { notes, skipped, deck: header.deck || null, separator: sep, html };
}

// The notetype a line converts with: named in the header or a column, or read from the line.
function planFor(type, vals) {
  const name = type.toLowerCase();
  const cloze = () => ({ ...ankiNotetypePlan({ name: 'Cloze', kind: 'cloze' }, [{ name: 'Text' }, { name: 'Back Extra' }], [{ ord: 0, qfmt: '{{cloze:Text}}', afmt: '' }]), ords: [0] });
  const basic = reversed => ({ ...ankiNotetypePlan({ name: 'Basic', kind: 'normal' }, [{ name: 'Front' }, { name: 'Back' }], reversed ? [{ ord: 0 }, { ord: 1 }].map(t => ({ ...t, qfmt: '', afmt: '' })) : [{ ord: 0, qfmt: '', afmt: '' }]), ords: reversed ? [0, 1] : [0], basic: true });
  if (/occlusion/.test(name)) return { skip: 'image occlusion needs its image: import it from an Anki package' };
  if (/cloze/.test(name)) return cloze();
  if (/optional revers/.test(name)) return basic(!!(vals[2] || '').trim());
  if (/revers/.test(name)) return basic(true);
  if (name && !/^\d+$/.test(name)) return basic(false);
  if (ankiClozeNumbers(vals[0] || '').length) return cloze();
  if (vals.length >= 2 && (vals[1] || '').trim()) return basic(false);
  return { skip: 'no cloze deletion like {{c1::…}} and no back' };
}

// Records for a parsed import into a collection. collection: {notes: Map id→note, cards: [card], decks: [deck]}.
// deckId: the deck chosen on screen, used when neither the header nor a column names one. Returns
// {patch, previous, report}: patch is written as is; previous holds the records the patch replaces
// (undefined for new ones), so undoing writes previous back.
export function ankiTextRecords(parsed, collection, { deckId, nowMs = Date.now(), presetId = '1' } = {}) {
  const patch = {}, previous = {}, report = { added: 0, cards: 0, updated: 0, unchanged: 0, decks: [], skipped: parsed.skipped.slice() };
  const decks = new Map(collection.decks.map(d => [d.name, d.id])), byId = new Map(collection.decks.map(d => [d.id, d]));
  const used = new Set([...collection.notes.keys(), ...collection.cards.map(c => c.id), ...collection.decks.map(d => d.id)]);
  let t = nowMs; const id = () => { while (used.has(String(t))) t++; used.add(String(t)); return String(t++); };
  const normal = s => String(s || '').trim().replace(/\s*::\s*/g, '::').replace(/^::|::$/g, '');
  const deckFor = name => {
    if (name == null || name === '') return byId.has(deckId) ? deckId : collection.decks[0]?.id || '1';
    if (byId.has(String(name))) return String(name);
    const full = normal(name); if (!full) return deckId;
    const parts = full.split('::');
    for (let i = 1; i <= parts.length; i++) { const n = parts.slice(0, i).join('::'); if (decks.has(n)) continue; const did = id(); decks.set(n, did); patch['deck:' + did] = { name: n, presetId, description: '', created: nowMs }; previous['deck:' + did] = undefined; report.decks.push(n); }
    return decks.get(full);
  };
  // The same text, however it was written: typed in the editor (a raw "&", a newline) or imported (&amp;, <br>).
  const key = s => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const existing = new Map(); for (const [nid, n] of collection.notes) if (n.kind !== 'occlusion') { const k = key(n.text); if (!existing.has(k)) existing.set(k, nid); }
  let pos = 0; for (const c of collection.cards) if (c.type === 0 && c.due > pos) pos = c.due; pos++;
  for (const n of parsed.notes) {
    const target = deckFor(n.deck ?? parsed.deck), same = existing.get(key(n.text));
    if (same) {
      const k = 'note:' + same, old = patch[k] || collection.notes.get(same);
      const next = { ...old, extra: n.extra || old.extra || '', tags: [...new Set([...(old.tags || []), ...n.tags])] };
      delete next.id;
      if (next.extra === (old.extra || '') && next.tags.length === (old.tags || []).length) { report.unchanged++; continue; }
      if (!(k in previous)) { const { id: _, ...was } = collection.notes.get(same) || {}; previous[k] = patch[k] ? undefined : was; }
      next.modified = nowMs; patch[k] = next; if (previous[k] !== undefined) report.updated++; continue;
    }
    const nid = id(); existing.set(key(n.text), nid);
    patch['note:' + nid] = { kind: 'cloze', text: n.text, extra: n.extra, tags: n.tags, deckId: target, created: nowMs, modified: nowMs }; previous['note:' + nid] = undefined; report.added++;
    for (const ord of ankiClozeNumbers(n.text)) { const cid = id(); patch['card:' + cid] = { noteId: nid, ord, deckId: target, type: 0, queue: 0, due: pos++, ivl: 0, factor: 0, reps: 0, lapses: 0, left: 0, created: Number(cid), modified: Number(cid), history: [] }; previous['card:' + cid] = undefined; report.cards++; }
  }
  return { patch, previous, report };
}
