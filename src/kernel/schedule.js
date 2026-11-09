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
