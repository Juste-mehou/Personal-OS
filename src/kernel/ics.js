// Reading calendar feeds (iCalendar / ICS) into concrete event occurrences.
//
// Premises:
// - A feed is text: VEVENT blocks with a start (in UTC, in a named time zone, floating, or a
//   whole day), an end or a duration, and optionally a repeat rule (RRULE), excluded dates
//   (EXDATE), moved or changed occurrences (another VEVENT with the same UID and a
//   RECURRENCE-ID) and cancellations (STATUS:CANCELLED).
// - Repeats are expanded in the event's own time zone, so "every Tuesday at 9:00 New York time"
//   stays at 9:00 across daylight-saving changes; the result is absolute times (epoch ms).
// - Only what falls in the requested window is returned, so a feed with years of history stays cheap.

const WINDOWS_ZONES = { 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
  'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage', 'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Atlantic Standard Time': 'America/Halifax', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest',
  'W. Central Africa Standard Time': 'Africa/Lagos', 'South Africa Standard Time': 'Africa/Johannesburg', 'E. Africa Standard Time': 'Africa/Nairobi',
  'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'AUS Eastern Standard Time': 'Australia/Sydney',
  'UTC': 'UTC', 'Coordinated Universal Time': 'UTC' };

/** A time zone name usable by Intl, or null for "the device's own time". */
export function zoneName(tzid) {
  if (!tzid) return null;
  const name = WINDOWS_ZONES[tzid] || tzid.replace(/^\/[^/]+\/[^/]+\//, '');   // "/mozilla.org/20070129_1/Europe/Paris"
  try { new Intl.DateTimeFormat('en-US', { timeZone: name }); return name; } catch { return null; }
}

const FORMATS = new Map();
function zoneParts(ms, tz) {
  let f = FORMATS.get(tz);
  if (!f) FORMATS.set(tz, f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}
/** Wall-clock time in a zone (null = the device's zone) to epoch ms. */
export function wallToMs(y, mo, d, h = 0, mi = 0, s = 0, tz = null) {
  if (!tz) return new Date(y, mo - 1, d, h, mi, s).getTime();
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = ms => { const p = zoneParts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - ms; };
  const o1 = offset(guess), first = guess - o1, o2 = offset(first);
  return o2 === o1 ? first : guess - o2;
}

/** Lines unfolded (a line starting with a space continues the previous one), split into name, params, value. */
function contentLines(text) {
  const raw = String(text || '').replace(/\r\n?/g, '\n').split('\n'), lines = [];
  for (const line of raw) { if (/^[ \t]/.test(line) && lines.length) lines[lines.length - 1] += line.slice(1); else if (line) lines.push(line); }
  return lines.map(line => {
    let i = 0, quoted = false;
    for (; i < line.length; i++) { const c = line[i]; if (c === '"') quoted = !quoted; else if (c === ':' && !quoted) break; }
    const head = line.slice(0, i), value = line.slice(i + 1), [name, ...params] = head.split(';');
    return { name: name.toUpperCase(), params: Object.fromEntries(params.map(p => { const [k, v = ''] = p.split('='); return [k.toUpperCase(), v.replace(/^"|"$/g, '')]; })), value };
  });
}
const unescape = v => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** A DTSTART-like property to { y, mo, d, h, mi, s, tz, allDay, utc }. */
function parseStamp(prop) {
  if (!prop) return null;
  const v = prop.value.trim(), m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const allDay = prop.params.VALUE === 'DATE' || !m[4];
  return { y: +m[1], mo: +m[2], d: +m[3], h: allDay ? 0 : +m[4], mi: allDay ? 0 : +m[5], s: allDay ? 0 : +(m[6] || 0),
    tz: m[7] ? 'UTC' : allDay ? null : zoneName(prop.params.TZID), allDay };
}
const stampMs = st => wallToMs(st.y, st.mo, st.d, st.h, st.mi, st.s, st.tz);
function parseDuration(v) {
  const m = String(v || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const ms = (((+(m[2] || 0) * 7 + +(m[3] || 0)) * 24 + +(m[4] || 0)) * 60 + +(m[5] || 0)) * 60000 + +(m[6] || 0) * 1000;
  return m[1] === '-' ? -ms : ms;
}

/** Parse a feed into VEVENT records (properties kept raw for expansion). */
export function parseEvents(text) {
  const events = []; let cur = null, depth = 0;
  for (const l of contentLines(text)) {
    if (l.name === 'BEGIN' && l.value.toUpperCase() === 'VEVENT') { cur = { props: {}, multi: { EXDATE: [] } }; depth = 0; continue; }
    if (!cur) continue;
    if (l.name === 'BEGIN') { depth++; continue; }                       // VALARM and the like
    if (l.name === 'END' && depth) { depth--; continue; }
    if (l.name === 'END' && l.value.toUpperCase() === 'VEVENT') { events.push(cur); cur = null; continue; }
    if (depth) continue;
    if (l.name === 'EXDATE') cur.multi.EXDATE.push(l); else cur.props[l.name] = l;
  }
  return events.map(e => {
    const p = e.props, start = parseStamp(p.DTSTART); if (!start) return null;
    const end = parseStamp(p.DTEND), dur = parseDuration(p.DURATION?.value);
    return { uid: p.UID?.value || '', title: unescape(p.SUMMARY?.value || '(no title)'), location: p.LOCATION ? unescape(p.LOCATION.value) : '',
      status: (p.STATUS?.value || '').toUpperCase(), start, end, duration: dur, rrule: p.RRULE?.value || null,
      exdates: e.multi.EXDATE.flatMap(x => x.value.split(',').map(v => parseStamp({ value: v, params: x.params }))).filter(Boolean),
      recurrenceId: parseStamp(p['RECURRENCE-ID']) };
  }).filter(Boolean);
}

function rule(text) {
  const r = Object.fromEntries(String(text).split(';').map(p => p.split('=')).map(([k, v]) => [k.toUpperCase(), v]));
  const days = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  return { freq: r.FREQ, interval: Math.max(1, +r.INTERVAL || 1), count: r.COUNT ? +r.COUNT : null, until: r.UNTIL ? parseStamp({ value: r.UNTIL, params: {} }) : null,
    byday: r.BYDAY ? r.BYDAY.split(',').map(x => { const m = x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/); return m ? { n: m[1] ? +m[1] : null, wd: days[m[2]] } : null; }).filter(Boolean) : null,
    bymonthday: r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null, bymonth: r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null,
    wkst: days[r.WKST] ?? 1 };
}
const dayNumber = (y, mo, d) => Math.round(Date.UTC(y, mo - 1, d) / 864e5);
function nthOk(y, mo, d, wd, n) {
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() !== wd) return false;
  if (n == null) return true;
  if (n > 0) return Math.ceil(d / 7) === n;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return Math.ceil((last - d + 1) / 7) === -n;
}
/** Does a calendar date (in the event's zone) match the rule, given the event's first date? */
function matches(r, s, y, mo, d) {
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay(), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (r.bymonth && !r.bymonth.includes(mo)) return false;
  const monthDayOk = () => r.bymonthday.some(x => (x > 0 ? x : last + x + 1) === d);
  if (r.freq === 'DAILY') { if ((dayNumber(y, mo, d) - dayNumber(s.y, s.mo, s.d)) % r.interval) return false; return (!r.byday || r.byday.some(b => b.wd === wd)) && (!r.bymonthday || monthDayOk()); }
  if (r.freq === 'WEEKLY') {
    const weekOf = (yy, mm, dd) => { const n = dayNumber(yy, mm, dd), w = new Date(n * 864e5).getUTCDay(); return Math.floor((n - ((w - r.wkst + 7) % 7)) / 7); };
    if ((weekOf(y, mo, d) - weekOf(s.y, s.mo, s.d)) % r.interval) return false;
    const want = r.byday ? r.byday.map(b => b.wd) : [new Date(Date.UTC(s.y, s.mo - 1, s.d)).getUTCDay()];
    return want.includes(wd);
  }
  if (r.freq === 'MONTHLY') {
    if (((y - s.y) * 12 + mo - s.mo) % r.interval) return false;
    if (r.bymonthday) return monthDayOk() && (!r.byday || r.byday.some(b => b.wd === wd));
    if (r.byday) return r.byday.some(b => nthOk(y, mo, d, b.wd, b.n));
    return d === s.d;
  }
  if (r.freq === 'YEARLY') {
    if ((y - s.y) % r.interval) return false;
    if (!r.bymonth && mo !== s.mo) return false;
    if (r.bymonthday) return monthDayOk();
    if (r.byday) return r.byday.some(b => nthOk(y, mo, d, b.wd, b.n));
    return d === s.d;
  }
  return false;
}

/**
 * Occurrences of all events that overlap [fromMs, toMs).
 * Returns [{ uid, key, title, location, start, end, allDay, date? }], where key identifies an
 * occurrence across refreshes (the UID for one-off events; UID plus original start in a repeat), and date ("YYYY-MM-DD") is set for
 * whole-day events.
 */
export function occurrences(text, fromMs, toMs) {
  const events = parseEvents(text), out = [], overrides = new Map();
  for (const e of events) if (e.recurrenceId) overrides.set(e.uid + '|' + stampMs(e.recurrenceId), e);
  const lengthOf = e => e.end ? stampMs(e.end) - stampMs(e.start) : e.duration != null ? e.duration : e.start.allDay ? 864e5 : 0;
  const push = (e, startMs, key) => {
    if (e.status === 'CANCELLED') return;
    const end = startMs + Math.max(0, lengthOf(e));
    if (end <= fromMs && !(end === startMs && startMs >= fromMs) || startMs >= toMs) return;
    const local = new Date(startMs);
    out.push({ uid: e.uid, key, title: e.title, location: e.location, start: startMs, end, allDay: e.start.allDay,
      ...(e.start.allDay ? { date: `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}` } : {}) });
  };
  for (const e of events) {
    if (e.recurrenceId) continue;
    const s = e.start, firstMs = stampMs(s);
    /* A one-off event keeps its UID when it is moved, so the UID alone identifies it; a repeat's
       occurrences are identified by UID plus their original start. */
    if (!e.rrule) { const ov = overrides.get(e.uid + '|' + firstMs); push(ov || e, ov ? stampMs(ov.start) : firstMs, e.uid || 'event|' + firstMs); continue; }
    const r = rule(e.rrule); if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq)) { push(e, firstMs, e.uid + '|' + firstMs); continue; }
    const untilMs = r.until ? stampMs(r.until.tz || r.until.allDay ? r.until : { ...r.until, tz: 'UTC' }) : Infinity;
    const excluded = new Set(e.exdates.map(stampMs)), span = Math.max(0, lengthOf(e));
    /* Exact times are only worked out near the window or the end date; earlier occurrences are only
       counted (for COUNT), or skipped entirely when there is no COUNT. */
    const startDay = dayNumber(s.y, s.mo, s.d), nearFrom = Math.floor(fromMs / 864e5) - 2, untilDay = untilMs === Infinity ? Infinity : Math.floor(untilMs / 864e5);
    let count = 0;
    for (let n = r.count ? startDay : Math.max(startDay, Math.min(nearFrom, untilDay - 2)), guard = 0; guard < 40000; n++, guard++) {
      if (n > untilDay + 1) break;
      const day = new Date(n * 864e5), y = day.getUTCFullYear(), mo = day.getUTCMonth() + 1, d = day.getUTCDate();
      if (!matches(r, s, y, mo, d)) continue;
      if (n > startDay && n < nearFrom && n < untilDay - 1) { count++; if (r.count && count > r.count) break; continue; }
      const ms = wallToMs(y, mo, d, s.h, s.mi, s.s, s.tz);
      if (ms < firstMs) continue;
      if (ms > untilMs) break;
      count++;
      if (r.count && count > r.count) break;
      if (ms >= toMs) break;
      if (excluded.has(ms) || ms + span <= fromMs && span > 0) continue;
      const key = e.uid + '|' + ms, ov = overrides.get(key);
      push(ov || e, ov ? stampMs(ov.start) : ms, key);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
