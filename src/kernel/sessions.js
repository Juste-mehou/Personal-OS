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
