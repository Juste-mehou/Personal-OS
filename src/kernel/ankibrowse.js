// Browse in the Anki tab (v0.9.167): which notes are shown, in which order, and what a change to several of
// them writes. Pure: no screen, no clock, no storage. The rules are in docs/ANKI.md.

import { ankiPlainText } from './anki.js';

// Where a card stands: 'suspended', 'new', 'learning', 'due' (today or before) or 'later'.
export function ankiStanding(card, daysElapsed) {
  if (card.queue === -1) return 'suspended';
  if (card.type === 0) return 'new';
  if (card.type === 2) return card.due <= daysElapsed ? 'due' : 'later';
  return 'learning';
}

// The beginning of the day `back` days before the one `at` falls in, by the clock on the wall (a day with a
// clock change has 23 or 25 hours, so days are counted on the calendar and not in hours).
export function ankiDayStart(at, back = 0) { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime(); }
const dayOf = text => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

// A choice of dates as [from, before): 'today', a number of days with today among them ('7'), or 'dates' with a first
// and a last day, either of them open. Two days in the wrong order are read the other way round.
export function ankiDateRange(choice, from, to, nowMs) {
  if (!choice) return null;
  if (choice === 'today') return [ankiDayStart(nowMs), Infinity];
  if (choice !== 'dates') return [ankiDayStart(nowMs, Number(choice) - 1), Infinity];
  let a = dayOf(from), b = dayOf(to); if (a && b && a > b) [a, b] = [b, a];
  if (!a && !b) return null;
  return [a ? a.getTime() : -Infinity, b ? new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getTime() : Infinity];
}

export const ANKI_BROWSE = Object.freeze({ text: '', deck: '', tag: '', whose: '', state: '', added: '', addedFrom: '', addedTo: '', edited: '', editedFrom: '', editedTo: '', sort: 'edited' });
export const ANKI_NO_TAG = ' none';// no tag can hold a space
export const ANKI_HARD = 2;// forgotten this many times or more

const under = (name, top) => name === top || name.startsWith(top + '::');

// m: the collection ({notes, cardsByNote, deckById, decks}). ctx: {now, daysElapsed, whose(deckId, noteId): 'personal',
// 'by-me' or 'with-me', lookOnly(card)}. A note is shown when one of its cards fits the deck, the owner and the state
// all at once, and the note itself fits the words, the tag and the dates. Returns [{note, cards, lapses}].
const texts = new WeakMap();
export function ankiBrowse(m, filter, ctx) {
  const f = { ...ANKI_BROWSE, ...filter }, words = f.text.toLowerCase().split(/\s+/).filter(Boolean), tag = f.tag.toLowerCase();
  const top = f.deck ? m.deckById.get(f.deck)?.name : null, decks = f.deck ? new Set(m.decks.filter(d => top != null && under(d.name, top)).map(d => d.id)) : null;
  const added = ankiDateRange(f.added, f.addedFrom, f.addedTo, ctx.now), edited = ankiDateRange(f.edited, f.editedFrom, f.editedTo, ctx.now);
  const within = (at, r) => !r || (at || 0) >= r[0] && (at || 0) < r[1];
  const fits = (note, deckId, card) => (!decks || decks.has(deckId)) && (!f.whose || ctx.whose(deckId, note.id) === f.whose)
    && (!f.state || !!card && (f.state === 'hard' ? (card.lapses || 0) >= ANKI_HARD : !ctx.lookOnly?.(card) && ankiStanding(card, ctx.daysElapsed) === f.state));
  const rows = [];
  for (const note of m.notes.values()) {
    if (!within(note.created, added) || !within(note.modified || note.created, edited)) continue;
    const tags = note.tags || [];
    if (tag && (f.tag === ANKI_NO_TAG ? tags.length : !tags.some(t => under(t.toLowerCase(), tag)))) continue;
    const cards = m.cardsByNote.get(note.id) || [];
    if (cards.length ? !cards.some(c => fits(note, c.deckId, c)) : !fits(note, note.deckId, null)) continue;
    if (words.length) {
      let said = texts.get(note); if (said === undefined) texts.set(note, said = (ankiPlainText((note.text || '') + ' ' + (note.extra || '')) + ' ' + tags.join(' ')).toLowerCase());
      const all = said + ' ' + [...new Set([note.deckId, ...cards.map(c => c.deckId)])].map(id => m.deckById.get(id)?.name || '').join(' ').toLowerCase();
      if (!words.every(w => all.includes(w))) continue;
    }
    rows.push({ note, cards, lapses: Math.max(0, ...cards.map(c => c.lapses || 0)) });
  }
  const when = { edited: r => -(r.note.modified || r.note.created || 0), 'edited-old': r => r.note.modified || r.note.created || 0, added: r => -(r.note.created || 0), 'added-old': r => r.note.created || 0, forgotten: r => -r.lapses }[f.sort] || (() => 0);
  return rows.map(r => [when(r), r]).sort((a, b) => a[0] - b[0] || (b[1].note.modified || 0) - (a[1].note.modified || 0) || (a[1].note.id < b[1].note.id ? -1 : 1)).map(x => x[1]);
}

// How many of the choices narrow the list (the order does not).
export const ankiBrowseCount = f => ['deck', 'tag', 'whose', 'state'].filter(k => f[k]).length + ['added', 'edited'].filter(k => f[k] && (f[k] !== 'dates' || f[k + 'From'] || f[k + 'To'])).length;

// Every tag with the notes under it; a tag "a::b" counts for "a" too, as Anki's tag tree does.
export function ankiTags(notes) {
  const seen = new Map();
  for (const n of notes) {
    const mine = new Map(); for (const t of n.tags || []) { const parts = t.split('::'); for (let i = 1; i <= parts.length; i++) { const name = parts.slice(0, i).join('::'); mine.set(name.toLowerCase(), name); } }
    for (const [k, name] of mine) { const e = seen.get(k); if (e) e.count++; else seen.set(k, { tag: name, count: 1 }); }
  }
  return [...seen.values()].sort((a, b) => a.tag.localeCompare(b.tag));
}

// What a change to several notes writes, and what was there, so it can be taken back. A note that already is as asked
// is left alone: its date of change stays.
export function ankiMoveNotes(m, ids, deckId, nowMs) {
  const patch = {}, before = {}; let moved = 0;
  for (const id of ids) {
    const note = m.notes.get(id); if (!note) continue; const cards = (m.cardsByNote.get(id) || []).filter(c => c.deckId !== deckId);
    if (note.deckId === deckId && !cards.length) continue; moved++;
    for (const [key, rec] of [['note:' + id, note], ...cards.map(c => ['card:' + c.id, c])]) { const { id: _, ...rest } = rec; before[key] = rest; patch[key] = { ...rest, deckId, modified: nowMs }; }
  }
  return { patch, before, notes: moved };
}
export function ankiTagNotes(m, ids, { add = [], remove = [] }, nowMs) {
  const patch = {}, before = {}, gone = new Set(remove.map(t => t.toLowerCase())); let notes = 0;
  for (const id of ids) {
    const note = m.notes.get(id); if (!note) continue; const old = note.tags || [], tags = old.filter(t => !gone.has(t.toLowerCase()));
    for (const t of add) if (!tags.some(x => x.toLowerCase() === t.toLowerCase())) tags.push(t);
    if (tags.length === old.length && tags.every((t, i) => t === old[i])) continue; notes++;
    const { id: _, ...rest } = note; before['note:' + id] = rest; patch['note:' + id] = { ...rest, tags, modified: nowMs };
  }
  return { patch, before, notes };
}
