// Time rules shared by every part of Personal OS (the personal schedule, Spirit, the companion
// planner). The database repeats a few of them in SQL (pos_companion.logical_day, review_due);
// tests/kernel-time.mjs proves those copies give the same answers.
//
// Premises:
// - Times of day are "HH:MM" text; dates are "YYYY-MM-DD" text in the owner's local calendar.
// - The owner's day starts at a configurable time (day start, e.g. 06:30). Anything before it
//   belongs to the previous logical day, so 01:00 after a late night still counts as "yesterday".
// - Minutes within a logical day run from the day start upward and may exceed 1440 (e.g. 01:00
//   after a 06:30 day start is minute 1500).

export const DEFAULT_DAY_START = '06:30';

/** "H:MM" or "HH:MM" to minutes after midnight. Empty means 0. */
export function parseTime(text) {
  if (!text) return 0;
  const [h, m] = String(text).split(':');
  return parseInt(h) * 60 + parseInt(m || '0');
}

/** Minutes (any integer, wrapped to one day) to "HH:MM". */
export function formatTime(minutes) {
  const t = ((minutes % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

/** Position of a clock time within the logical day that starts at dayStartMinutes. */
export function minuteOfLogicalDay(time, dayStartMinutes) {
  let n = parseTime(time);
  if (n < dayStartMinutes) n += 1440;
  return n;
}

/** Calendar day plus or minus whole days. Uses noon UTC so no time zone or DST can shift it. */
export function addDays(day, offset) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** The logical day a clock reading on a calendar date belongs to. SQL: pos_companion.logical_day. */
export function logicalDay(date, time, dayStart = '00:00') {
  return parseTime(time) < parseTime(dayStart || '00:00') ? addDays(date, -1) : date;
}

/** Calendar date and "HH:MM" for an instant in an IANA time zone. */
export function localParts(zone, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}

/** Today's logical day in a time zone. */
export function logicalToday(zone, dayStart = '00:00', now = new Date()) {
  const { date, time } = localParts(zone, now);
  return logicalDay(date, time, dayStart);
}

/** Today's logical day on this device's own clock. */
export function deviceLogicalToday(dayStart = DEFAULT_DAY_START, now = new Date()) {
  const date = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  return logicalDay(date, String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'), dayStart);
}

/**
 * Whether a daily review set for reviewTime is due at localNow ("YYYY-MM-DDTHH:MM").
 * The review belongs to the logical day: a review time before the day start falls on the
 * next calendar date. SQL: pos_companion.review_due.
 */
export function reviewDue(localNow, reviewTime, dayStart = '00:00') {
  if (!localNow || !reviewTime) return false;
  const [date, time] = localNow.split('T');
  const day = logicalDay(date, time, dayStart);
  const dueDate = parseTime(reviewTime) < parseTime(dayStart || '00:00') ? addDays(day, 1) : day;
  return date + 'T' + formatTime(parseTime(time)) >= dueDate + 'T' + formatTime(parseTime(reviewTime));
}
