// Owner to-dos (docs/OWNER_TODOS.md): reading `[]` lines without a model, and planning them across the
// coming days. Pure functions: the app gives them the day's free time and its settings; nothing here
// reads storage or the clock.
//
// Premises: a to-do is effort with an optional day it happens on, or an optional deadline (v0.9.91:
// a date on its own is the day; only "by", "due", "before", "within", a "!" or end-of-week/month make
// it a deadline). All dates are logical days (YYYY-MM-DD, the
// day that starts at the owner's day start); times are minutes of the logical day (day start .. day
// start + 1440), as everywhere in Spirit. A plan is recomputed from scratch each time: its only
// state is the effort left and the deadline of each to-do (a receding horizon).
import { addDays } from './time.js';
import { splitOffsetOk } from './sessions.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = [['sun', 'sunday'], ['mon', 'monday'], ['tue', 'tues', 'tuesday'], ['wed', 'weds', 'wednesday'], ['thu', 'thur', 'thurs', 'thursday'], ['fri', 'friday'], ['sat', 'saturday']];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const weekdayOfDate = d => new Date(d + 'T12:00:00Z').getUTCDay();
const tdDayNumber = w => DAYS.findIndex(names => names.includes(w));
const tdPad = n => String(n).padStart(2, '0');
const lastOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const nextMonday = t => addDays(t, (8 - weekdayOfDate(t)) % 7 || 7);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

/* A month and day: this year, or next year when it passed more than a month ago (a date just past
   stays past, so the owner is asked for a new one rather than silently moved a year). */
function monthDay(today, month, day, year) {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  let y = year ? (year < 100 ? 2000 + year : year) : +today.slice(0, 4);
  if (day > lastOfMonth(y, month)) return null;
  let d = `${y}-${tdPad(month)}-${tdPad(day)}`;
  if (!year && d < today && daysBetween(d, today) > 31) { y += 1; if (day > lastOfMonth(y, month)) return null; d = `${y}-${tdPad(month)}-${tdPad(day)}`; }
  return d;
}

/* Date expressions, each a regular expression (anchored at a word start) and how to read it. */
const DATE_FORMS = [
  [/^(today|tdy)\b/, (m, t) => t],
  [/^tonight\b/, (m, t) => t, { window: 'eve' }],
  [/^(tomorrow|tmrw|tmr|tmw)\b/, (m, t) => addDays(t, 1)],
  [/^(eow|end of (?:the )?week)\b/, (m, t) => addDays(t, (5 - weekdayOfDate(t) + 7) % 7), { due: true }],
  [/^(eom|end of (?:the )?month)\b/, (m, t) => t.slice(0, 8) + tdPad(lastOfMonth(+t.slice(0, 4), +t.slice(5, 7))), { due: true }],
  [new RegExp('^next week,? (?:on )?' + DAY_RE + '\\b'), (m, t) => addDays(nextMonday(t), (tdDayNumber(m[1]) + 6) % 7)],
  [new RegExp('^(?:on )?' + DAY_RE + ',? (?:of )?next week\\b'), (m, t) => addDays(nextMonday(t), (tdDayNumber(m[1]) + 6) % 7)],
  [/^next week\b/, (m, t) => nextMonday(t), { week: true }],
  [/^in (\d{1,3}|a|an|one|two|three|four|five|six)\s*(d|days?|w|wks?|weeks?|mo|months?)\b/, (m, t) => {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[m[1]] ?? +m[1], u = m[2][0];
    if (u === 'd') return addDays(t, n);
    if (u === 'w') return addDays(t, 7 * n);
    const y = +t.slice(0, 4), mo = +t.slice(5, 7) - 1 + n, Y = y + Math.floor(mo / 12), M = mo % 12 + 1;
    return `${Y}-${tdPad(M)}-${tdPad(Math.min(+t.slice(8), lastOfMonth(Y, M)))}`;
  }],
  [new RegExp('^next ' + DAY_RE + '\\b'), (m, t) => { const w = tdDayNumber(m[1]); let d = addDays(t, (w - weekdayOfDate(t) + 7) % 7 || 7); if (daysBetween(t, d) < 7) d = addDays(d, 7); return d; }],
  [new RegExp('^(?:this )?' + DAY_RE + '\\b'), (m, t) => addDays(t, (tdDayNumber(m[1]) - weekdayOfDate(t) + 7) % 7)],
  [new RegExp('^' + MONTH_RE + '\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?![\\d:/])'), (m, t) => monthDay(t, MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2], m[3] && +m[3])],
  [new RegExp('^(\\d{1,2})(?:st|nd|rd|th)?\\s*' + MONTH_RE + '\\b(?:\\s*(\\d{4}))?'), (m, t) => monthDay(t, MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[1], m[3] && +m[3])],
  [/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d:])/, (m, t) => monthDay(t, +m[1], +m[2], m[3] && +m[3])],
  [/^(\d{4})-(\d{2})-(\d{2})\b/, (m, t) => monthDay(t, +m[2], +m[3], +m[1])],
];
function readDateAt(s, today) {
  for (const [re, read, extra] of DATE_FORMS) { const m = s.match(re); if (m) { const date = read(m, today); if (date) return { date, length: m[0].length, ...(extra || {}) }; } }
  return null;
}

/* Effort: 30m, 2h, 1h30, 1.5h, ~2h, 2 hours, 45 min, 1 hr 15 min. */
const EFFORT_RE = /(^|\s)~?(\d+(?:[.,]\d+)?)\s?(h|hrs?|hours?)(?:\s?(\d{1,2})\s?(?:m|mins?|minutes?)?)?(?=$|[\s,.;!)])|(^|\s)~?(\d{1,3})\s?(m|mins?|minutes?)(?=$|[\s,.;!)])/;

/**
 * Reads one to-do line's text (what follows the brackets). Returns the fields it found; the rest is
 * the title. `today` is the logical day the line was written.
 * { title, effort (minutes or null), day (the day it happens), deadline, hard, notBefore, week (said
 *   "next week" alone: a window Spirit proposes in), window, at (minutes from midnight or null), people,
 *   goalTag, shape ('whole'|'split'|null), repeat, notes }
 * A date on its own is the day; with "by", "due", "before", "until", "within" or a "!" it is a
 * deadline; two dates ("thu by fri", "thu to fri", "thu-fri", "from thu to fri") are a start and a
 * deadline.
 */
export function readTodoText(input, today) {
  const raw = String(input || '').replace(/\s+/g, ' ');
  // Work on a lowercased copy and blank out what is read, so the title keeps the owner's casing.
  // "within 2 days" is a deadline: read as "by in 2 days", the same length so positions stay aligned.
  let low = raw.toLowerCase().replace(/[’]/g, "'").replace(/\bwithin (?=\d|a |an |one |two |three |four |five |six )/g, 'by  in '), keep = raw;
  const cut = (start, len) => { low = low.slice(0, start) + ' '.repeat(len) + low.slice(start + len); keep = keep.slice(0, start) + ' '.repeat(len) + keep.slice(start + len); };
  const out = { title: '', effort: null, day: null, deadline: null, hard: false, week: false, notBefore: null, window: null, at: null, people: [], goalTag: null, shape: null, repeat: false, notes: [] };

  for (const m of [...low.matchAll(/(^|\s)@([\p{L}][\p{L}\p{N}._-]*)/gu)]) { out.people.push(raw.substr(m.index + m[1].length + 1, m[2].length).replace(/[._-]+$/, '')); cut(m.index + m[1].length, m[2].length + 1); }
  const tag = low.match(/(^|\s)#([\p{L}\p{N}_-]+)/u); if (tag) { out.goalTag = tag[2]; cut(tag.index + tag[1].length, tag[2].length + 1); }
  if (/\b(every|daily|weekly|monthly|each (day|week|month|morning|evening|night))\b/.test(low)) out.repeat = true;

  // Hard: a "!" standing alone or attached to the end of a word (nov30!, fri!).
  for (const m of [...low.matchAll(/!+/g)]) { out.hard = true; cut(m.index, m[0].length); }

  // Not before: from / after / starting <date>.
  const nb = low.match(/(^|\s)(from|after|starting|start)\s+/);
  if (nb) { const at = nb.index + nb[0].length, d = readDateAt(low.slice(at), today);
    if (d) { out.notBefore = nb[2] === 'after' ? addDays(d.date, 1) : d.date; cut(nb.index + nb[1].length, at - nb.index - nb[1].length + d.length); } }

  // A fixed time: at 14:00, at 2pm, at 9.
  const atm = low.match(/(^|\s)(?:at|@)\s?(\d{1,2})(?:[:.h](\d{2}))?\s?(am|pm|a\.m\.|p\.m\.)?(?=$|[\s,.;!])/);
  if (atm) { let h = +atm[2]; const mi = +(atm[3] || 0), ap = atm[4];
    if (ap) { const pm = ap[0] === 'p'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    else if (h >= 1 && h <= 7) { h += 12; out.notes.push(`"at ${atm[2]}" read as ${h}:${tdPad(mi)}`); }
    if (h <= 23 && mi <= 59) { out.at = h * 60 + mi; cut(atm.index + atm[1].length, atm[0].length - atm[1].length); } }

  // Effort.
  const ef = low.match(EFFORT_RE);
  if (ef) { const lead = ef[1] ?? ef[5] ?? '';
    const minutes = ef[2] != null ? Math.round(parseFloat(ef[2].replace(',', '.')) * 60) + (+(ef[4] || 0)) : +ef[6];
    if (minutes >= 5 && minutes <= 100 * 60) { out.effort = minutes; cut(ef.index + lead.length, ef[0].length - lead.length); } }

  // Dates: the first is the day (or a deadline when a deadline word comes before it); a second one
  // after a deadline or range word is the deadline, and the first then becomes the start.
  const found = [];
  for (let i = 0; i < low.length && found.length < 2; i++) {
    if (i > 0 && !/[\s,(\-–]/.test(low[i - 1])) continue;
    const d = readDateAt(low.slice(i), today); if (!d) continue;
    let start = i, word = null; const before = low.slice(0, i).match(/(by|due|before|until|till|deadline|to|through|thru|[-–])\s*:?\s*$/);
    if (before) { const w = before[1], range = /^(to|through|thru|[-–])$/.test(w);
      if (!range || found.length || out.notBefore) { word = range ? 'range' : 'due'; start = before.index; } }
    if (found.length && !word) break;
    found.push({ ...d, word }); cut(start, i - start + d.length); i += d.length - 1;
  }
  const [first, second] = found;
  if (first) {
    if (first.window) out.window = first.window;
    if (second) { out.notBefore = out.notBefore || first.date; out.deadline = second.date; }
    else if (first.week && !first.word && !out.hard) { out.week = true; out.notBefore = out.notBefore || first.date; out.deadline = addDays(first.date, 4); }
    else if (first.word || first.due || out.hard || out.notBefore) out.deadline = first.date;
    else out.day = first.date;
  }

  // Time of day.
  const win = low.match(/(^|\s)(am|morning|pm|afternoon|eve|evening|night|wknd|weekend)(?=$|[\s,.;!])/);
  if (win) { out.window = { am: 'am', morning: 'am', pm: 'pm', afternoon: 'pm', eve: 'eve', evening: 'eve', night: 'eve', wknd: 'wknd', weekend: 'wknd' }[win[2]]; cut(win.index + win[1].length, win[2].length); }
  const shape = low.match(/(^|\s)(whole|split)(?=$|[\s,.;!])/);
  if (shape) { out.shape = shape[2]; cut(shape.index + shape[1].length, shape[2].length); }

  out.title = keep.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[\s,.;:\-–]+|[\s,.;:\-–]+$/g, '').replace(/\s+(by|due|before|until|till|on|at)$/i, '').trim();
  if (!out.title && out.people.length) out.title = 'With ' + out.people.join(', ');
  return out;
}

const LINE_RE = /^([ \t]*)(?:[-*+]\s+)?\[([ xX✓~/]?)\]\s?(.*)$/;
/** The three marks of a to-do line: `[]` open, `[~]` in progress (a half-filled square), `[x]` done. */
export const TODO_MARKS = { open: '[]', doing: '[~]', done: '[x]' };
/** The state a mark character stands for. */
export function todoMarkState(mark) { return /[xX✓]/.test(mark || '') ? 'done' : /[~/]/.test(mark || '') ? 'doing' : 'open'; }
/** Whether a line is a to-do line, and its parts: indent, state (open, doing, done), done (state === 'done') and text. */
export function todoLine(line) { const m = String(line).match(LINE_RE); if (!m) return null; const state = todoMarkState(m[2]); return { indent: m[1].replace(/\t/g, '    ').length, state, done: state === 'done', text: m[3] }; }

/** A fingerprint of a line's content (not its done mark), stable across devices. */
export function todoFingerprint(text) {
  const s = String(text).toLowerCase().replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/**
 * Every to-do line of a piece of writing, in order: { line (index), indent, done, text, fingerprint,
 * parent (index into the result, or null), ...readTodoText fields }. Indented lines under a to-do are its
 * parts.
 */
export function readTodoLines(writing, today) {
  const out = [], stack = [];
  String(writing || '').split('\n').forEach((line, index) => {
    const t = todoLine(line); if (!t || !t.text.trim()) return;
    while (stack.length && stack.at(-1).indent >= t.indent) stack.pop();
    const item = { line: index, indent: t.indent, state: t.state, done: t.done, text: t.text.trim(), fingerprint: todoFingerprint(t.text), parent: stack.length ? stack.at(-1).at : null, ...readTodoText(t.text, today) };
    out.push(item); stack.push({ indent: t.indent, at: out.length - 1 });
  });
  return out;
}

/** The writing with the to-do line at `line` set to a state (open, doing, done); every other character unchanged. */
export function setTodoState(writing, line, state) {
  const lines = String(writing).split('\n'); if (!todoLine(lines[line] ?? '')) return null;
  lines[line] = lines[line].replace(/\[([ xX✓~/]?)\]/, TODO_MARKS[state] || TODO_MARKS.open); return lines.join('\n');
}
/** The writing with the to-do line at `line` ticked (or unticked); every other character unchanged. */
export function setTodoDone(writing, line, done) { return setTodoState(writing, line, done ? 'done' : 'open'); }

/** Finds the line of a to-do in writing: same fingerprint first, else the most similar to-do line. */
export function findTodoLine(writing, fingerprint, title) {
  const lines = String(writing || '').split('\n'), words = t => new Set(String(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
  let best = null, score = 0;
  lines.forEach((line, i) => { const t = todoLine(line); if (!t) return;
    if (todoFingerprint(t.text) === fingerprint) { if (score < 2) { best = i; score = 2; } return; }
    const a = words(readTodoText(t.text, '2000-01-01').title), b = words(title); if (!a.size || !b.size) return;
    const j = [...a].filter(w => b.has(w)).length / new Set([...a, ...b]).size; if (j >= 0.6 && j > score) { best = i; score = j; } });
  return best;
}

/**
 * Where a to-do that has its day goes on that day (v0.9.91). rows: the day's entries as
 * [{ id, start, end, locked, anchored, todo }] in logical minutes; minutes; at (the fixed start, logical,
 * or null); win ([lo, hi] logical, or null); after (the earliest start, now + 5 today); dayStart; dayEnd.
 * Returns
 *   { start, mode: 'add' } in free time;
 *   { start, mode: 'inside', hostId, offset } inside one entry that can give the time (not locked, not
 *     anchored to a calendar or a rule, not another to-do's block), nothing else moving;
 *   { start, mode: 'split' } at a fixed time over entries that can move later, none of them fixed;
 *   { blocked: [ids], start, past? } when a locked or anchored entry is in the way, there is no room or
 *     the time has passed: Spirit then proposes instead of adding.
 */
export function todoDaySlot({ rows, minutes: m, at = null, win = null, after = -Infinity, dayStart = 0, dayEnd = dayStart + 1440 }) {
  const lo = Math.max(win ? win[0] : dayStart, after, dayStart), hi = Math.min(win ? win[1] : dayEnd, dayEnd);
  const busy = (rows || []).filter(r => r.end > r.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const fixed = r => !!(r.locked || r.anchored || r.todo), over = (s, e) => busy.filter(r => r.start < e && r.end > s);
  const inside = (r, s) => !fixed(r) && s >= r.start && s + m <= r.end && over(s, s + m).length === 1 && splitOffsetOk(r.end - r.start, m, s - r.start) ? { start: s, mode: 'inside', hostId: r.id, offset: s - r.start } : null;
  if (!(m > 0)) return { blocked: [], start: at };
  if (at != null) {
    const s = at, e = at + m;
    if (s < after) return { blocked: [], start: s, past: true };
    if (s < dayStart || e > dayEnd) return { blocked: [], start: s };
    const hit = over(s, e);
    if (!hit.length) return { start: s, mode: 'add' };
    const hard = hit.filter(fixed); if (hard.length) return { blocked: hard.map(r => r.id), start: s };
    if (hit.length === 1) { const x = inside(hit[0], s); if (x) return x; }
    /* Cut where it starts; what it covers, and what follows while it collides, moves later. Nothing fixed may move. */
    const host = hit.find(r => r.start < s && r.end > s); let cursor = e;
    for (const r of busy) { if (r === host || r.start < s) continue; if (r.start >= cursor && !hit.includes(r)) break;
      if (fixed(r)) return { blocked: [r.id], start: s }; cursor = Math.max(cursor, r.start) + (r.end - r.start); }
    if (cursor > dayEnd) return { blocked: [], start: s };
    return { start: s, mode: 'split' };
  }
  let t = lo;
  for (const r of busy) { if (r.end <= t) continue; if (r.start >= hi) break; if (Math.min(r.start, hi) - t >= m) return { start: t, mode: 'add' }; t = Math.max(t, r.end); }
  if (hi - t >= m) return { start: t, mode: 'add' };
  for (const r of busy) { const s = Math.min(r.end, hi) - m; if (s < lo) continue; const x = inside(r, s); if (x) return x; }
  return { blocked: busy.filter(r => fixed(r) && r.end > lo && r.start < hi).map(r => r.id), start: null };
}

/* ── planning ─────────────────────────────────────────────────────────────── */

export const TODO_DEFAULTS = Object.freeze({ dailyMinutes: 480, blockMinutes: 90, minBlockMinutes: 25, bufferDays: 1, spread: 'steady', horizonDays: 28, suggestDays: 3, loadDays: 14, effortMinutes: 60, perDayBlocks: 2 });
const WINDOWS = { am: [6 * 60, 12 * 60], pm: [12 * 60, 18 * 60], eve: [17 * 60, 23 * 60] };

/** The kind of a to-do: 'with' when it names people, 'session' when it fits one block (or says whole), else 'effort'. */
export function todoKind(todo, blockMinutes = TODO_DEFAULTS.blockMinutes) {
  if (todo.people?.length) return 'with';
  if (todo.shape === 'whole' || todo.at != null) return 'session';
  if (todo.shape === 'split') return 'effort';
  return (todo.effort ?? 0) > blockMinutes ? 'effort' : 'session';
}

/* Free minutes of a day as [start, end] pairs in logical-day minutes, minus taken ones. */
function subtract(gaps, s, e) { const out = []; for (const [a, b] of gaps) { if (e <= a || s >= b) out.push([a, b]); else { if (s > a) out.push([a, s]); if (e < b) out.push([e, b]); } } return out; }
/* Clip gaps to a clock window (minutes from midnight), given the day start, so 17:00-23:00 means the evening of that logical day. */
function clip(gaps, win, dayStart) {
  if (!win) return gaps; const lm = m => (m < dayStart ? m + 1440 : m), lo = lm(win[0]), hi = win[1] <= win[0] ? lm(win[1]) + 1440 : Math.max(lm(win[1]), lo);
  return gaps.map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]).filter(([a, b]) => b > a);
}

/**
 * Plans open to-dos across the coming days.
 * input = {
 *  today, nowMin (logical minutes now), dayStart (minutes from midnight),
 *  days: { [date]: { free: [[s,e],...], todoMinutes (to-do work already committed that day) } },
 *  todos: [{ id, title, kind, remaining (minutes still to place), deadline, hard, notBefore, window, at,
 *           blockMinutes, importance (higher first), createdAt, preferred: [[s,e] clock minutes], skipDays: [dates] }],
 *  settings: TODO_DEFAULTS overrides (dailyMinutes may be a function of the date), previous: { [todoId]: [{date,start,minutes}] }
 * }
 * Returns { blocks: [{todoId, date, start, minutes, index, of, candidate}], status: {[id]: {state, placed, shortBy, lastDay, slipDays}}, load: {[date]: minutes}, short: [{deadline, minutes}] }.
 */
export function planTodos(input) {
  const S = { ...TODO_DEFAULTS, ...(input.settings || {}) }, today = input.today, dayStart = input.dayStart ?? 0;
  const cap = d => (typeof S.dailyMinutes === 'function' ? S.dailyMinutes(d) : S.dailyMinutes);
  const days = [], free = {}, used = {};
  for (let i = 0; i < S.horizonDays; i++) { const d = addDays(today, i); days.push(d);
    let g = (input.days?.[d]?.free || []).map(x => [...x]); if (i === 0 && input.nowMin != null) g = g.map(([a, b]) => [Math.max(a, input.nowMin + 5), b]).filter(([a, b]) => b > a);
    free[d] = g; used[d] = input.days?.[d]?.todoMinutes || 0; }
  const last = days.at(-1), blocks = [], status = {}, perTodoDay = {};
  const dueOf = t => { if (!t.deadline) return null; if (!t.hard) return t.deadline; const b = addDays(t.deadline, -S.bufferDays); return b >= today ? b : t.deadline; };
  const order = [...(input.todos || [])].filter(t => t.remaining > 0).sort((a, b) => {
    const da = dueOf(a), db = dueOf(b); if (!!da !== !!db) return da ? -1 : 1;
    if (da && db && da !== db) return da < db ? -1 : 1;
    if (!!a.hard !== !!b.hard) return a.hard ? -1 : 1;
    if ((b.importance || 0) !== (a.importance || 0)) return (b.importance || 0) - (a.importance || 0);
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
  const usable = (t, d) => { let g = free[d]; if (t.skipDays?.includes(d)) return []; if (t.window === 'wknd') { const w = weekdayOfDate(d); if (w !== 0 && w !== 6) return []; }
    else if (WINDOWS[t.window]) g = clip(g, WINDOWS[t.window], dayStart); return g; };
  const prefer = (t, g) => { if (!t.preferred?.length) return g; const inPref = t.preferred.flatMap(w => clip(g, w, dayStart)); const rest = inPref.reduce((acc, [a, b]) => subtract(acc, a, b), g); return [...inPref, ...rest]; };
  const take = (t, d, s, m, extra = {}) => { free[d] = subtract(free[d], s, s + m); used[d] += m; (perTodoDay[t.id + d] = (perTodoDay[t.id + d] || 0) + 1); const b = { todoId: t.id, date: d, start: s, minutes: m, ...extra }; blocks.push(b); return b; };
  /* One block of exactly m minutes in day d (previous position first, then preferred hours, earliest). */
  const slot = (t, d, m, fixedAt) => {
    const g = usable(t, d); if (!g.length) return null;
    if (fixedAt != null) { const s = fixedAt < dayStart ? fixedAt + 1440 : fixedAt; return g.some(([a, b]) => a <= s && s + m <= b) ? s : null; }
    for (const p of input.previous?.[t.id] || []) if (p.date === d && p.minutes === m && g.some(([a, b]) => a <= p.start && p.start + m <= b)) return p.start;
    for (const [a, b] of prefer(t, g)) if (b - a >= m) return a;
    return null;
  };

  for (const t of order) {
    const due = dueOf(t), from = t.notBefore && t.notBefore > today ? t.notBefore : today;
    const end = due && due < last ? due : last, span = days.filter(d => d >= from && d <= end);
    const beyond = t.hard && t.deadline && t.deadline > end ? days.filter(d => d > end && d <= t.deadline && d >= from) : [];
    const overdue = !!t.deadline && t.deadline < today;
    const bm = Math.max(S.minBlockMinutes, t.blockMinutes || S.blockMinutes);
    let placed = 0;
    if (t.kind === 'with' || t.kind === 'session') {
      const m = t.remaining, need = t.kind === 'with' ? 2 : 1, mine = [];
      for (const d of [...span, ...beyond]) { if (mine.length >= need) break; if (cap(d) - used[d] < m && t.kind !== 'with') continue; if (mine.some(b => b.date === d)) continue;
        const s = slot(t, d, m, t.at); if (s == null) continue;
        if (t.kind === 'with') { mine.push({ todoId: t.id, date: d, start: s, minutes: m, candidate: mine.length + 1 }); }
        else { mine.push(take(t, d, s, m, { index: 1, of: 1 })); } }
      if (t.kind === 'with') { for (const b of mine) blocks.push(b); placed = mine.length ? m : 0; }
      else placed = mine.length ? m : 0;
    } else {
      // Effort: how much each day should carry (steady spreads evenly; early fills from the start; late from the end).
      const room = d => Math.min(cap(d) - used[d], usable(t, d).reduce((n, [a, b]) => n + (b - a), 0), bm * S.perDayBlocks);
      const seq = S.spread === 'late' ? [...span].reverse() : span;
      let left = t.remaining; const want = {};
      if (S.spread === 'steady' && span.length) {
        let pool = [...span];
        for (let pass = 0; left > 0 && pool.length && pass < 20; pass++) {
          const share = Math.max(S.minBlockMinutes, Math.ceil(left / pool.length / 5) * 5), next = [], before = left;
          for (const d of pool) { if (left <= 0) break; const r = room(d) - (want[d] || 0), give = Math.min(share, r, left);
            if (give >= Math.min(S.minBlockMinutes, left)) { want[d] = (want[d] || 0) + give; left -= give; }
            if (room(d) - (want[d] || 0) >= S.minBlockMinutes) next.push(d); }
          if (left === before) break; pool = next; }
      } else for (const d of seq) { if (left <= 0) break; const give = Math.min(room(d), left); if (give >= Math.min(S.minBlockMinutes, left)) { want[d] = give; left -= give; } }
      const plannedDays = Object.keys(want).sort(); let index = 0; const mine = [];
      for (const d of plannedDays) { let m = want[d];
        while (m >= Math.min(S.minBlockMinutes, m) && m > 0 && (perTodoDay[t.id + d] || 0) < S.perDayBlocks) {
          const size = Math.min(bm, m); let s = slot(t, d, size); let got = size;
          if (s == null) { const g = prefer(t, usable(t, d)).filter(([a, b]) => b - a >= S.minBlockMinutes).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0]; if (!g) break; s = g[0]; got = Math.min(size, g[1] - g[0]); }
          mine.push(take(t, d, s, got)); placed += got; m -= got; } }
      /* A hard deadline is aimed a buffer early; what does not fit by then still uses the days up to the deadline itself. */
      for (const d of beyond) { let m = Math.min(t.remaining - placed, room(d));
        while (m >= Math.min(S.minBlockMinutes, m) && m > 0 && (perTodoDay[t.id + d] || 0) < S.perDayBlocks) {
          const g = prefer(t, usable(t, d)).filter(([a, b]) => b - a >= Math.min(S.minBlockMinutes, m))[0]; if (!g) break; const got = Math.min(bm, m, g[1] - g[0]);
          mine.push(take(t, d, g[0], got)); placed += got; m -= got; } }
      mine.forEach(b => { b.index = ++index; b.of = mine.length; });
    }
    const shortBy = Math.max(0, t.remaining - placed), mineBlocks = blocks.filter(b => b.todoId === t.id), lastDay = mineBlocks.map(b => b.date).sort().at(-1) || null;
    const slipDays = !t.hard && t.deadline && shortBy > 0 ? Math.max(1, daysBetween(t.deadline, last)) : 0;
    const roomLeft = span.reduce((n, d) => n + Math.max(0, Math.min(cap(d) - used[d], usable(t, d).reduce((k, [a, b]) => k + (b - a), 0))), 0);
    status[t.id] = { state: overdue ? 'overdue' : shortBy > 0 ? (t.hard ? 'needs-swap' : 'wont-fit') : due && roomLeft < Math.max(60, t.remaining * 0.5) ? 'tight' : 'comfortable', placed, shortBy, lastDay, due, slipDays };
  }
  const load = {}; for (const d of days.slice(0, S.loadDays)) load[d] = used[d];
  // Shortfall per deadline: work due by d against the time the plan could give it.
  const short = [...new Set(order.filter(t => t.deadline).map(t => t.deadline))].sort().map(d => ({ deadline: d, minutes: order.filter(t => t.deadline && t.deadline <= d).reduce((n, t) => n + status[t.id].shortBy, 0) })).filter(x => x.minutes > 0);
  return { blocks, status, load, short };
}

/**
 * Swaps for a hard to-do that does not fit: entries that could give way, in order. entries:
 * [{ id, date, start, minutes, activityId, protection ('fixed'|'protected'|'normal'|'flexible'), importance }].
 * Returns [{ entryId, date, start, minutes }] covering shortBy, skipping declined entry ids.
 */
export function swapCandidates({ todo, status, entries, today, declined = [], blockMinutes = TODO_DEFAULTS.blockMinutes }) {
  if (!todo.hard || !(status?.shortBy > 0)) return [];
  const due = todo.deadline || status.due, from = todo.notBefore && todo.notBefore > today ? todo.notBefore : today, rank = { flexible: 0, normal: 1 };
  const pool = entries.filter(e => e.date >= from && e.date <= due && rank[e.protection] != null && !declined.includes(e.id) && e.minutes >= 15)
    .sort((a, b) => rank[a.protection] - rank[b.protection] || (a.importance || 0) - (b.importance || 0) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.start - b.start);
  const out = []; let left = status.shortBy;
  for (const e of pool) { if (left <= 0) break; const m = Math.min(e.minutes, blockMinutes, left); out.push({ entryId: e.id, date: e.date, start: e.start, minutes: m, replaces: e.minutes }); left -= m; }
  return out;
}

/**
 * Calibration from closed to-dos: [{ activityId, estimate (minutes, given by the owner), actual (minutes) }].
 * Returns { [activityId]: { factor, n } } with the median ratio, from 3 to-dos on, kept between 0.5 and 3.
 */
export function todoCalibration(closed) {
  const by = {};
  for (const c of closed || []) if (c.activityId && c.estimate > 0 && c.actual > 0) (by[c.activityId] ??= []).push(c.actual / c.estimate);
  const out = {};
  for (const [id, r] of Object.entries(by)) if (r.length >= 3) { r.sort((a, b) => a - b); const m = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2; out[id] = { factor: Math.round(Math.min(3, Math.max(0.5, m)) * 10) / 10, n: r.length }; }
  return out;
}

/** An effort guess for a to-do without one: the median actual time of similar closed to-dos (same activity), else the default. */
export function guessEffort(activityId, closed, fallback = TODO_DEFAULTS.effortMinutes) {
  const xs = (closed || []).filter(c => c.activityId === activityId && c.actual > 0).map(c => c.actual).sort((a, b) => a - b);
  if (xs.length < 2) return fallback; const m = xs[Math.floor(xs.length / 2)]; return Math.max(15, Math.round(m / 15) * 15);
}
