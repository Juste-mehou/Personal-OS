// Spirit's day rules: how the owner says a day should go, applied by plain code.
//
// Premises:
// - A rule is the owner's sentence plus, when it can be structured, a structured form the owner
//   confirmed: an activity, the weekdays, a start time, a duration and an optional date range.
//   Rules that cannot be structured ("keep evenings light after long workdays") are judgment
//   rules; only a language model weighs them, and this module ignores them.
// - Proposals are suggestions, not entries. Nothing here writes to the day; the app adds an entry
//   only when the owner accepts a proposal.
// - A proposal never moves or shortens anything already in the day. If the rule's slot is taken,
//   the result is a notice instead, so the owner sees the conflict rather than a silent skip.
import { parseTime, formatTime, addDays } from './time.js';
import { plan } from './schedule.js';

const NEAR = 90; // minutes: an entry of the same activity this close to the slot already satisfies the rule

/** Weekday of a calendar date, 0 = Sunday, independent of the device's time zone. */
export function weekdayOf(date) {
  return new Date(date + 'T12:00:00Z').getUTCDay();
}

/** Weekday of a Date (local time), and the nth such weekday of its month ('last' = no later one). */
function isNthWeekday(d, rank, weekday) {
  if (d.getDay() !== weekday) return false;
  if (rank === 'last') { const n = new Date(d); n.setDate(n.getDate() + 7); return n.getMonth() !== d.getMonth(); }
  let count = 0;
  for (const x = new Date(d.getFullYear(), d.getMonth(), 1); x <= d; x.setDate(x.getDate() + 1)) if (x.getDay() === weekday) count++;
  return count === rank;
}
function dayOfQuarter(d) {
  const start = new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1, 12, 0, 0, 0);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0) - start) / 864e5) + 1;
}

/**
 * Whether a repeat pattern in the app's "↻ Recurring" format falls on a date: every N days, weeks
 * (on weekdays), months (on dates, or on e.g. the 2nd Tuesday / last Friday) or quarters (on days
 * of the quarter), from a start date, until an optional end date, minus exceptions.
 * The same rule as the app's own recurring events, so a rule brought over behaves identically.
 */
export function recurrenceCovers(rec, date) {
  if (!rec || !rec.startDate || date < rec.startDate || (rec.endDate && date > rec.endDate) || rec.exceptions?.[date]) return false;
  const n = new Date(date + 'T12:00:00'), r = new Date(rec.startDate + 'T12:00:00'), every = Math.max(1, rec.interval || 1);
  if (rec.unit === 'day') { const k = Math.round((n - r) / 864e5); return k >= 0 && k % every === 0; }
  if (rec.unit === 'week') {
    if (!(rec.weekdays || []).includes(n.getDay())) return false;
    const a = new Date(r); a.setDate(a.getDate() - a.getDay()); a.setHours(12, 0, 0, 0);
    const b = new Date(n); b.setDate(b.getDate() - b.getDay()); b.setHours(12, 0, 0, 0);
    const k = Math.round((b - a) / 6048e5); return k >= 0 && k % every === 0;
  }
  if (rec.unit === 'month') {
    const k = (n.getFullYear() - r.getFullYear()) * 12 + (n.getMonth() - r.getMonth());
    if (k < 0 || k % every !== 0) return false;
    return rec.monthOccurrences?.length ? rec.monthOccurrences.some(o => isNthWeekday(n, o.rank, o.weekday)) : (rec.monthDays || []).includes(n.getDate());
  }
  if (rec.unit === 'quarter') {
    if (!(rec.quarterDays || []).includes(dayOfQuarter(n))) return false;
    const k = (n.getFullYear() - r.getFullYear()) * 4 + (Math.floor(n.getMonth() / 3) - Math.floor(r.getMonth() / 3));
    return k >= 0 && k % every === 0;
  }
  return false;
}

/** A structured rule as stored; returns the problems that keep it from being applied. */
export function ruleProblems(rule) {
  const problems = [];
  if (!rule || typeof rule !== 'object') return ['Not a rule.'];
  if (rule.kind === 'judgment') return problems;
  if (rule.kind === 'calendar') {   // a calendar feed: its events become proposals (see Spirit); the activity is chosen per event
    if (!/^https:\/\//.test(rule.ics || '') && !/^webcal:\/\//.test(rule.ics || '')) problems.push('Give the calendar\'s private iCal address (https or webcal).');
    return problems;
  }
  if (!rule.activityId) problems.push('Choose an activity.');
  if (rule.recurrence) { if (!rule.recurrence.startDate || !['day', 'week', 'month', 'quarter'].includes(rule.recurrence.unit)) problems.push('The repeat pattern is incomplete.'); }
  else if (!Array.isArray(rule.days) || !rule.days.length || rule.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) problems.push('Choose at least one weekday.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.start || '')) problems.push('Give a start time as HH:MM.');
  if (!Number.isInteger(rule.minutes) || rule.minutes < 5 || rule.minutes > 720) problems.push('Give a duration between 5 and 720 minutes.');
  if (rule.from && rule.until && rule.until < rule.from) problems.push('The end date is before the start date.');
  return problems;
}

/** Whether a structured rule asks for something on this date. */
export function ruleApplies(rule, date) {
  if (!rule || rule.deleted || rule.active === false || rule.kind === 'judgment' || rule.kind === 'calendar' || ruleProblems(rule).length) return false;
  if (rule.from && date < rule.from) return false;
  if (rule.until && date > rule.until) return false;
  if (rule.recurrence) return recurrenceCovers(rule.recurrence, date);
  return rule.days.includes(weekdayOf(date));
}

/**
 * Where an entry would go if added at `start` (minutes in the logical day) without touching
 * anything else: { ok, entries, conflict } where `entries` is the day with it inserted.
 */
export function fitEntry(entries, dayStart, entry, start) {
  const rows = entries || [], before = plan(rows, dayStart);
  const at = before.findIndex(r => r.startMin >= start), next = rows.slice();
  if (at < 0) next.push(entry); else next.splice(at, 0, entry);
  const after = plan(next, dayStart), old = new Map(before.map(r => [r.entry.id, r]));
  const moved = after.find(r => { const o = old.get(r.entry.id); return o && (o.startMin !== r.startMin || o.endMin !== r.endMin); });
  const mine = after.find(r => r.entry.id === entry.id);
  const overlap = before.find(r => r.startMin < start + entry.durationMin && r.endMin > start);
  if (moved || !mine || mine.startMin !== start || mine.endMin - mine.startMin !== entry.durationMin)
    return { ok: false, entries: rows, conflict: (overlap || moved)?.entry || null };
  return { ok: true, entries: next, conflict: null };
}

/**
 * What the rules ask of one day.
 *   date, rules, entries (that day's log), dayStart ("HH:MM"),
 *   rejected: Set of rule ids the owner rejected for this date,
 *   now: minutes in the logical day if `date` is today, null for other days,
 *   past: true if the whole day is over.
 * Returns { proposals, notices }:
 *   proposal: { ruleId, activityId, start (minutes), minutes, startTime, rule }
 *   notice:   { ruleId, kind: 'conflict' | 'missed', text, conflictId? }
 */
export function evaluateDay({ date, rules, entries, dayStart, rejected = new Set(), now = null, past = false }) {
  const proposals = [], notices = [], rows = entries || [], planned = plan(rows, dayStart), dayStartMin = parseTime(dayStart);
  for (const rule of rules || []) {
    if (!ruleApplies(rule, date)) continue;
    let start = parseTime(rule.start); if (start < dayStartMin) start += 1440;
    const end = start + rule.minutes;
    const present = planned.some(r => r.entry.spiritRule === rule.id || r.entry.activityId === rule.activityId && r.endMin > start - NEAR && r.startMin < end + NEAR); // an entry linked to the rule counts wherever it is
    if (present) continue;
    if (rejected.has(rule.id)) continue; // the owner said "not today": no proposal, no reminder
    const over = past || (now != null && now >= end);
    if (over) { notices.push({ ruleId: rule.id, kind: 'missed', text: `${rule.start} · nothing logged for this rule.` }); continue; }
    if (now != null && start < now) continue; // already under way; too late to propose
    const fit = fitEntry(rows, dayStart, { id: 'proposal:' + rule.id, activityId: rule.activityId, startTime: formatTime(start), durationMin: rule.minutes, requestedDurationMin: rule.minutes }, start);
    if (!fit.ok) { notices.push({ ruleId: rule.id, kind: 'conflict', text: `${rule.start} is already taken.`, conflictId: fit.conflict?.id || null }); continue; }
    proposals.push({ ruleId: rule.id, activityId: rule.activityId, start, minutes: rule.minutes, startTime: formatTime(start), rule });
  }
  proposals.sort((a, b) => a.start - b.start);
  return { proposals, notices };
}

/** The dates from `from` for `count` days. */
export function dateRange(from, count) {
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

/**
 * The locked entries a change to a day would move, shorten, lengthen, split, unlock or remove
 * (v0.9.84), compared by id on the planned day. Spirit never makes such a change without asking.
 */
export function lockedChanges(before, after, dayStart) {
  const now = new Map(plan(after || [], dayStart).map(r => [r.entry.id, r]));
  return plan(before || [], dayStart).filter(r => r.entry.locked).filter(r => {
    const x = now.get(r.entry.id);
    return !x || !x.entry.locked || x.startMin !== r.startMin || x.endMin !== r.endMin;
  }).map(r => ({ id: r.entry.id, activityId: r.entry.activityId, startMin: r.startMin, endMin: r.endMin }));
}
