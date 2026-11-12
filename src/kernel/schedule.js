// The personal schedule planner: turns a day's entries (in order) into an effective plan.
//
// Premises:
// - Entries are kept in the owner's order; each has a requested start (optional) and duration.
// - A locked entry is an anchor: it keeps its requested start no matter what comes before it.
// - Unlocked entries follow one another; each starts at its requested start or right after the
//   previous entry, whichever is later, and is shortened (never moved past) to end by the next
//   anchor. Requested times stay as input; every screen uses the same effective plan.
import { DEFAULT_DAY_START, parseTime, formatTime, minuteOfLogicalDay } from './time.js';

export function plan(entries, dayStart = DEFAULT_DAY_START) {
  const start = parseTime(dayStart || DEFAULT_DAY_START), anchors = new Map(), rows = entries || [];
  let legacy = start;
  for (const e of rows) {
    const requested = e.startTime ? minuteOfLogicalDay(e.startTime, start) : legacy;
    if (e.locked) anchors.set(e.id, requested);
    legacy = Math.max(legacy, requested) + (e.requestedDurationMin ?? e.durationMin ?? 0);
  }
  let cursor = start;
  return rows.map((original, index) => {
    const requested = Math.max(0, original.requestedDurationMin ?? original.durationMin ?? 0);
    const manual = original.startTime ? minuteOfLogicalDay(original.startTime, start) : null;
    const startMin = original.locked ? anchors.get(original.id) : Math.max(cursor, manual ?? cursor);
    let endMin = startMin + requested, boundary = null;
    if (!original.locked) {
      for (let i = index + 1; i < rows.length; i++) if (rows[i].locked) { boundary = anchors.get(rows[i].id); break; }
      if (boundary != null) endMin = Math.max(startMin, Math.min(endMin, boundary));
    }
    const durationMin = endMin - startMin, noRoom = !original.locked && requested > 0 && durationMin === 0;
    const adjustment = !original.locked && (durationMin < requested || manual != null && startMin !== manual)
      ? (noRoom ? 'No available time before the next locked activity.'
        : `Adjusted to fit: ${manual == null ? 'after previous activity' : formatTime(manual)} · ${requested}m → ${formatTime(startMin)}–${formatTime(endMin)} · ${durationMin}m.`)
      : '';
    cursor = original.locked ? endMin : Math.max(cursor, endMin);
    return { entry: { ...original, durationMin }, startMin, endMin, requestedDurationMin: requested, noRoom, adjustment };
  });
}

/**
 * The day in time order: entries with a start time sorted by it (stable), each followed by the entries
 * without a time that came right after it (they follow their predecessor). Locked entries move with their
 * time like any other; nothing else changes.
 */
export function timeOrder(entries, dayStart = DEFAULT_DAY_START) {
  const start = parseTime(dayStart || DEFAULT_DAY_START), groups = [];
  for (const e of entries || []) {
    if (e.startTime || !groups.length) groups.push({ at: e.startTime ? minuteOfLogicalDay(e.startTime, start) : -1, rows: [e] });
    else groups.at(-1).rows.push(e);
  }
  return groups.map((g, i) => ({ ...g, i })).sort((a, b) => a.at - b.at || a.i - b.i).flatMap(g => g.rows);
}

/**
 * Entries that show at another time only because of the order of the day (in time order they would
 * not): [{ id, requested, shown, shownEnd, locked }]. Overlaps between entries already in order are not
 * order problems.
 */
export function orderProblems(entries, dayStart = DEFAULT_DAY_START) {
  const start = parseTime(dayStart || DEFAULT_DAY_START), now = plan(entries, dayStart), sorted = new Map(plan(timeOrder(entries, dayStart), dayStart).map(r => [r.entry.id, r]));
  return now.filter(r => { const s = sorted.get(r.entry.id); return s && (s.startMin !== r.startMin || s.endMin !== r.endMin); })
    .map(r => ({ id: r.entry.id, requested: r.entry.startTime ? minuteOfLogicalDay(r.entry.startTime, start) : null, shown: r.startMin, shownEnd: r.endMin, locked: !!r.entry.locked }));
}
