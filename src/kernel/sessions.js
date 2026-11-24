// Time spent with Spirit becomes an entry of its own ("With Spirit"), and the day makes room for it.
//
// Premises (owner decisions of November 9):
// - A session shorter than 2 minutes is not logged; sessions less than 5 minutes apart are one.
// - The session takes its time out of whatever it overlaps. An entry that runs through the
//   session is split in two: both parts keep the notes; the cost stays on the first part only.
//   An entry overlapping only the start or the end of the session is shortened.
// - Nothing else in the day moves. (An entry lying entirely inside the session is left alone and
//   the planner places it after the session; that only happens if something was logged while
//   talking to Spirit.)
import { formatTime } from './time.js';
import { plan } from './schedule.js';

export const SESSION_MIN_MINUTES = 2;
export const SESSION_GAP_MINUTES = 5;

const part = (entry, startMin, minutes, extra = {}) =>
  ({ ...entry, startTime: formatTime(startMin), durationMin: minutes, requestedDurationMin: minutes, ...extra });

/**
 * entries: the day's log; dayStart: "HH:MM"; start, end: minutes in the logical day;
 * session: the entry to add (activityId and identity; times are set here);
 * newId: () => string, for the second half of a split entry.
 * Returns the new day, or null when the session is too short.
 */
export function carveSession(entries, dayStart, start, end, session, newId) {
  const rows = entries || [], planned = plan(rows, dayStart);
  const previous = planned.find(r => r.entry.spiritSession && r.startMin <= start && r.endMin >= start - SESSION_GAP_MINUTES);
  if (previous) start = Math.min(start, previous.startMin);
  if (end - start < SESSION_MIN_MINUTES) return null;
  const mine = part({ ...(previous ? previous.entry : session) }, start, end - start, { spiritSession: true, pending: false, locked: false });
  const out = [];
  let placed = false;
  const place = () => { if (!placed) { out.push(mine); placed = true; } };
  for (const r of planned) {
    const x = r.entry;
    if (previous && x.id === previous.entry.id) continue;
    const s = r.startMin, e = r.endMin;
    if (e <= start || s >= end || e === s) {           // untouched
      if (s >= end) place();
      out.push(x); continue;
    }
    if (s < start && e > end) {                        // runs through the session: split
      out.push(part(x, s, start - s));
      place();
      out.push(part(x, end, e - end, { id: newId(), cost: null, continuedFrom: x.id })); // both parts keep the notes; the cost stays on the first
      continue;
    }
    if (s < start) { out.push(part(x, s, start - s)); place(); continue; }   // overlaps the start
    if (e > end) { place(); out.push(part(x, end, e - end)); continue; }     // overlaps the end
    place(); out.push(x);                              // entirely inside: left alone
  }
  place();
  return out;
}

/**
 * Activity signals (epoch ms, ascending) to sessions [{start, end}] in ms: a gap longer than
 * SESSION_GAP_MINUTES ends a session; a session ends at its last signal.
 */
export function sessionsFromSignals(signals) {
  const out = [], gap = SESSION_GAP_MINUTES * 60000;
  for (const t of signals || []) {
    const last = out.at(-1);
    if (last && t - last.end <= gap) last.end = t; else out.push({ start: t, end: t });
  }
  return out.filter(s => s.end - s.start >= SESSION_MIN_MINUTES * 60000);
}

/** 9:15 AM, as the day list shows times. */
const clock12 = m => { const t = ((m % 1440) + 1440) % 1440, h = Math.floor(t / 60), n = t % 60; return (h % 12 || 12) + (n ? ':' + String(n).padStart(2, '0') : '') + ' ' + (h < 12 ? 'AM' : 'PM'); };

/** Shortest part an entry can be cut into, in minutes. */
export const SPLIT_MIN_PART = 5;

/**
 * Where `dur` minutes can go inside an entry `len` minutes long (v0.9.90): flush with its start
 * (offset 0), flush with its end (offset len - dur), or anywhere between that leaves each of the two
 * pieces at least SPLIT_MIN_PART minutes. The entry itself always keeps at least SPLIT_MIN_PART.
 */
export function splitOffsetOk(len, dur, offset) {
  const before = offset, after = len - offset - dur;
  return dur > 0 && len - dur >= SPLIT_MIN_PART && before >= 0 && after >= 0 && (before === 0 || before >= SPLIT_MIN_PART) && (after === 0 || after >= SPLIT_MIN_PART);
}

/** The allowed offset nearest to `wanted` (null when there is none). */
export function nearestSplitOffset(len, dur, wanted) {
  if (!(dur > 0) || len - dur < SPLIT_MIN_PART) return null;
  const lo = SPLIT_MIN_PART, hi = len - dur - SPLIT_MIN_PART, w = Math.round(wanted);
  const options = [0, len - dur, ...(hi >= lo ? [Math.min(Math.max(w, lo), hi)] : [])];
  return options.sort((a, b) => Math.abs(a - w) - Math.abs(b - w) || a - b)[0];
}

/**
 * Put `inserted` inside the entry `hostId`, starting `offset` minutes into it and lasting
 * inserted.durationMin (v0.9.82; at its very start or end too since v0.9.90). The time comes out of
 * the host, so nothing else in the day moves: the same thing Spirit does to log time spent with it.
 * Inside, the host is cut in two around it; flush with an end, the host just gives up that end.
 * If `inserted` is already in the day (it was dragged onto the host), it is taken from where it was
 * first; the offset is kept, so it lands where it was dropped even when that shifts the host. The
 * piece that keeps the host's id (the one before, or the only one) keeps its cost; a piece after a
 * cut is new (continuedFrom the host). Both keep the note and flags. A pinned or locked host keeps
 * its pieces pinned; otherwise they follow one another.
 * Returns {entries, first, middle, second} (first: the piece with the host's id; second: the new
 * piece after a cut, or null) or {error}.
 */
export function splitInsert(entries, dayStart, hostId, offset, inserted, newId) {
  const rows = (entries || []).filter(e => e.id !== inserted.id), host = plan(rows, dayStart).find(r => r.entry.id === hostId);
  if (!host) return { error: 'That entry is no longer in the day.' };
  const x = host.entry, s = host.startMin, e = host.endMin, len = e - s, dur = Math.round(inserted.durationMin || 0), off = Math.round(offset), at = s + off;
  if (x.groupId || inserted.groupId) return { error: 'Entries logged together cannot be split or moved inside another yet.' };
  if (!(dur > 0)) return { error: 'Give it a length.' };
  if (len - dur < SPLIT_MIN_PART) return { error: `Too short for ${dur} minutes inside it: it must keep at least ${SPLIT_MIN_PART} minutes.` };
  if (!splitOffsetOk(len, dur, off)) {
    const lo = s + SPLIT_MIN_PART, hi = e - SPLIT_MIN_PART - dur;
    return { error: `Start at ${clock12(s)}${hi >= lo ? `, between ${clock12(lo)} and ${clock12(hi)},` : ''} or at ${clock12(e - dur)}, so no piece is shorter than ${SPLIT_MIN_PART} minutes.` };
  }
  const pin = !!(x.startTime || x.locked), pinAt = m => pin ? formatTime(m) : null;
  const middle = part(inserted, at, dur, { startTime: pinAt(at), locked: false });
  let pieces, first, second = null;
  if (off === 0) {            // flush with the start: the host continues after it
    first = part(x, at + dur, len - dur, { startTime: pinAt(at + dur) });
    pieces = [middle, first];
  } else if (off + dur === len) { // flush with the end: the host stops earlier
    first = part(x, s, off, x.startTime ? {} : { startTime: x.locked ? formatTime(s) : null });
    pieces = [first, middle];
  } else {                    // inside: cut in two around it
    first = part(x, s, off, x.startTime ? {} : { startTime: x.locked ? formatTime(s) : null });
    second = part(x, at + dur, e - at - dur, { id: newId(), cost: null, continuedFrom: x.id, startTime: pinAt(at + dur) });
    for (const k of ['spiritRule', 'spiritKey']) delete second[k];
    pieces = [first, middle, second];
  }
  const out = [];
  for (const r of rows) if (r.id === x.id) out.push(...pieces); else out.push(r);
  return { entries: out, first, middle, second };
}
