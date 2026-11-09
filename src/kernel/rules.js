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

/** A structured rule as stored; returns the problems that keep it from being applied. */
export function ruleProblems(rule) {
  const problems = [];
  if (!rule || typeof rule !== 'object') return ['Not a rule.'];
  if (rule.kind === 'judgment') return problems;
  if (!rule.activityId) problems.push('Choose an activity.');
  if (!Array.isArray(rule.days) || !rule.days.length || rule.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) problems.push('Choose at least one weekday.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.start || '')) problems.push('Give a start time as HH:MM.');
  if (!Number.isInteger(rule.minutes) || rule.minutes < 5 || rule.minutes > 720) problems.push('Give a duration between 5 and 720 minutes.');
  if (rule.from && rule.until && rule.until < rule.from) problems.push('The end date is before the start date.');
  return problems;
}

/** Whether a structured rule asks for something on this date. */
export function ruleApplies(rule, date) {
  if (!rule || rule.deleted || rule.active === false || rule.kind === 'judgment' || ruleProblems(rule).length) return false;
  if (rule.from && date < rule.from) return false;
  if (rule.until && date > rule.until) return false;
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
    const present = planned.some(r => r.entry.activityId === rule.activityId && r.endMin > start - NEAR && r.startMin < end + NEAR);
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
