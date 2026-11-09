// Reading a day rule written in plain words, without a model: days, start time, duration, the
// activity (by its name in the taxonomy), and any condition the structured fields cannot hold.
// A model is only asked for what this leaves out, so most rules are filled in instantly.
//
// Premises: rules are short sentences in English such as "Weekdays, gym at 7am for an hour",
// "Tuesdays and Thursdays 18:30 to 19:15 reading", "every day walk at noon for 30 minutes unless it
// rains". Anything ambiguous is reported back (for example "at 7" without am or pm) rather than guessed silently.

const DAY_NAMES = [['sunday', 'sun'], ['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed'], ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat']];
const dayIndex = word => { const w = word.toLowerCase().replace(/s$/, ''); return DAY_NAMES.findIndex(names => names.some(n => n === w || n + 's' === word.toLowerCase())); };
const range = (a, b) => { const out = []; for (let d = a; ; d = (d + 1) % 7) { out.push(d); if (d === b || out.length > 7) break; } return out; };
const pad = n => String(n).padStart(2, '0');
const WORD_NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, ninety: 90 };

function readDays(s) {
  if (/\b(every ?day|daily|each day|all week|every (night|morning|evening)|each (night|morning|evening)|nightly|7 days a week|seven days a week)\b/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\b(weekdays?|work ?days|monday (to|through|-) friday|mon ?- ?fri)\b/.test(s)) return [1, 2, 3, 4, 5];
  if (/\b(weekends?)\b/.test(s)) return [0, 6];
  const names = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)s?';
  const span = s.match(new RegExp(`\\b${names}\\s*(?:to|through|thru|-|–)\\s*${names}\\b`));
  if (span) return range(dayIndex(span[1]), dayIndex(span[2])).sort();
  const found = [...s.matchAll(new RegExp(`\\b${names}\\b`, 'g'))].map(m => dayIndex(m[1])).filter(d => d >= 0);
  return [...new Set(found)].sort();
}

function toMinutes(h, m, ampm) {
  h = +h; m = +(m || 0);
  if (ampm) { const pm = /^p/.test(ampm); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return h > 23 || m > 59 ? null : h * 60 + m;
}
const TIME = '(\\d{1,2})(?:[:.h](\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?';

function readTimes(s) {
  const notes = [];
  if (/\b(at )?noon\b/.test(s)) return { start: 12 * 60, notes };
  if (/\bmidnight\b/.test(s)) return { start: 0, notes };
  const spanRe = new RegExp(`\\b(?:from\\s+)?${TIME}\\s*(?:to|until|till|-|–)\\s*${TIME}`);
  const span = s.match(spanRe);
  if (span && (span[2] || span[3] || span[5] || span[6] || /\bfrom\b/.test(span[0]))) {
    let a = toMinutes(span[1], span[2], span[3] || span[6]), b = toMinutes(span[4], span[5], span[6]);
    if (a != null && b != null) { if (b <= a) b += 1440; return { start: a % 1440, end: b, notes }; }
  }
  /* "go to bed at 11pm and wake up at 7am": the second time ends the entry. */
  const wake = s.match(new RegExp(`\\bat\\s+${TIME}.*?\\b(?:wake|wake up|get up|up|back|done|finish|end|stop)\\s+(?:at\\s+)?${TIME}`));
  if (wake && (wake[3] || wake[6])) {
    const a = toMinutes(wake[1], wake[2], wake[3] || wake[6]);
    /* An end time without am or pm is the next one after the start ("10:30pm ... up at 6:30" is 06:30). */
    const ends = wake[6] ? [toMinutes(wake[4], wake[5], wake[6])] : [toMinutes(wake[4], wake[5], 'am'), toMinutes(wake[4], wake[5], 'pm')];
    const b = a == null ? null : Math.min(...ends.filter(x => x != null).map(x => x <= a ? x + 1440 : x));
    if (a != null && Number.isFinite(b)) return { start: a % 1440, end: b, notes };
  }
  const at = s.match(new RegExp(`\\bat\\s+${TIME}(?!\\s*(?:min|minutes?|hours?|hrs?)\\b)`)) || s.match(new RegExp(`\\b(\\d{1,2})[:h](\\d{2})\\s*(a\\.?m\\.?|p\\.?m\\.?)?`)) || s.match(/\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)/);
  if (!at) return { start: null, notes };
  const [h, m, ampm] = at.length === 3 ? [at[1], undefined, at[2]] : [at[1], at[2], at[3]];
  if (!ampm && !m && +h >= 1 && +h <= 11) {
    const pm = +h <= 6;
    notes.push(`I read "at ${h}" as ${pad(pm ? +h + 12 : +h)}:00; change it if you meant ${pm ? 'the morning' : 'the evening'}.`);
    return { start: toMinutes(pm ? +h + 12 : +h, 0), notes };
  }
  return { start: toMinutes(h, m, ampm), notes };
}

function readDuration(s) {
  if (/\b(an?|one) hour and a half\b|\b1\.5 ?(hours?|hrs?|h)\b/.test(s)) return 90;
  if (/\bhalf an hour\b|\bhalf-hour\b/.test(s)) return 30;
  const hm = s.match(/\b(\d{1,2})\s*h\s*(\d{2})\b/); if (hm) return +hm[1] * 60 + +hm[2];
  const hours = s.match(/\b(\d+(?:\.\d+)?|an?|one|two|three|four)\s*(?:hours?|hrs?|h)\b/); const mins = s.match(/\b(\d+|ten|fifteen|twenty|thirty|forty|forty-five|ninety)\s*(?:minutes?|mins?|m)\b/);
  let total = 0;
  if (hours) total += Math.round((WORD_NUMBERS[hours[1]] ?? +hours[1]) * 60);
  if (mins) total += WORD_NUMBERS[mins[1]] ?? +mins[1];
  return total || null;
}

/** activities: [{ id, label, path: [..labels] }]. Returns the best match by name, or null. */
export function matchActivity(text, activities) { return readActivity(String(text || '').toLowerCase().replace(/[’']/g, ''), activities); }
/* "sleep" finds "Sleeping", "run" finds "Running": words are compared without their endings. */
const stem = w => w.replace(/(ing|es|s)$/, '').replace(/([b-df-hj-np-tv-z])\1$/, '$1');
function readActivity(s, activities) {
  let best = null, score = 0;
  const said = new Set(s.split(/[^a-z0-9]+/).filter(w => w.length > 2).map(stem));
  for (const a of activities || []) {
    const names = [a.label, a.path?.join(' ')].filter(Boolean).map(x => String(x).toLowerCase());
    for (const name of names) {
      const words = name.split(/[^a-z0-9]+/).filter(w => w.length > 1);
      if (!words.length) continue;
      const hit = words.filter(w => new RegExp(`\\b${w.replace(/[^a-z0-9]/g, '')}(s|es|ing)?\\b`).test(s) || said.has(stem(w))).length;
      const sc = hit === words.length ? 10 + words.join(' ').length : hit ? hit / words.length : 0;
      if (sc > score) { score = sc; best = a; }
    }
  }
  return score >= 10 ? best.id : null;
}

/**
 * Returns { days, start ("HH:MM" or ""), minutes, activityId, kind, leftOut, notes, complete }.
 * complete is true when every structured field was found.
 */
export function readRuleSentence(text, activities = []) {
  const s = String(text || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
  const condition = s.match(/\b(except|unless|but not|only if|if|when|after|before i)\b.*$/);
  const main = condition ? s.slice(0, condition.index) : s;
  const days = readDays(main), times = readTimes(main), activityId = readActivity(main, activities);
  let minutes = readDuration(main);
  if (times.end != null) minutes = times.end - times.start;
  const start = times.start == null ? '' : pad(Math.floor(times.start / 60)) + ':' + pad(times.start % 60);
  const kind = !activityId && !start && !days.length ? 'judgment' : 'schedule';
  const leftOut = condition ? String(text).slice(String(text).toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').indexOf(condition[0])).trim() || condition[0] : null;
  if (!(minutes >= 5 && minutes <= 720)) minutes = null;
  return { days, start, minutes, activityId, kind, leftOut, notes: times.notes,
    complete: kind === 'schedule' && !!activityId && days.length > 0 && !!start && !!minutes };
}
