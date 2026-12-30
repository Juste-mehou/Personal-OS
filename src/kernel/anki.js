// Anki in the OS: the scheduler (Anki's v3 SM-2 rules, transcribed from rslib/src/scheduler), the
// study queue, and cloze parsing. Pure functions: the app gives them the records and the clock.
//
// Premises:
// 1. A card's schedule is a fact of its own: type, queue, due, interval, ease, lapses, steps left,
//    exactly as Anki stores them, so an imported card is due on the same day and moves the same way.
// 2. Days are Anki days: counted from the collection's creation day, rolling over at the owner's
//    rollover hour (4 am by default), so "today" is a day number, not a calendar date.
// 3. Reviews are append-only history on the card ([id ms, button, ivl, lastIvl, factor, ms, kind]),
//    the same seven values as Anki's review log; a correction is a new entry, never an edit.
// 4. Fuzz is deterministic per (card, reps) so the same answer gives the same interval on every
//    device; the random spread itself cannot match Anki's (its generator is not reproducible here).
//
// Card fields (record `card:<id>`): noteId, ord (cloze number), deckId, type (0 new, 1 learn,
// 2 review, 3 relearn), queue (-1 suspended, 0 new, 1 learn, 2 review, 3 day-learn), due (new:
// position; learn: unix seconds; review and day-learn: day number), ivl (days), factor (ease ×1000),
// reps, lapses, left (steps remaining % 1000), history.
// Preset fields (record `preset:<id>`): learnSteps and relearnSteps (minutes), newPerDay,
// reviewsPerDay, initialEase (2.5), easyMult (1.3), hardMult (1.2), lapseMult (0), intervalMult (1),
// maxInterval (36500), minLapseInterval (1), gradGood (1), gradEasy (4), leechThreshold (8).

const DAY = 86400;
export const ANKI_INITIAL_EASE = 2.5, ANKI_MIN_EASE = 1.3;
export const ANKI_DEFAULT_PRESET = Object.freeze({ name: 'Default', learnSteps: [1, 10], relearnSteps: [10], newPerDay: 20, reviewsPerDay: 200,
  initialEase: 2.5, easyMult: 1.3, hardMult: 1.2, lapseMult: 0, intervalMult: 1, maxInterval: 36500, minLapseInterval: 1,
  gradGood: 1, gradEasy: 4, leechThreshold: 8, newMix: 0, reviewOrder: 0, buryNew: false, buryReviews: false });

/* ---- Time ---- */

// Anki's day: how many of the owner's days have elapsed since the collection was created. The
// creation instant is read in the collection's own UTC offset (minutes west, as Anki stores it) and
// "now" in the device's local time; the day rolls over at rolloverHour. Returns the day number,
// when the next day starts (unix seconds) and when today started.
export function ankiTiming(crtSecs, crtMinutesWest, nowMs, rolloverHour = 4) {
  const now = new Date(nowMs);
  const rollover = new Date(now); rollover.setHours(rolloverHour % 24, 0, 0, 0);
  const passed = rollover.getTime() <= now.getTime();
  const next = new Date(rollover); if (passed) next.setDate(next.getDate() + 1);
  const nextDayAt = Math.floor(next.getTime() / 1000);
  // Calendar days from the creation date (in its own offset) to today (local): compare civil dates.
  const crtCivil = new Date((crtSecs - crtMinutesWest * 60) * 1000);
  const crtDay = Date.UTC(crtCivil.getUTCFullYear(), crtCivil.getUTCMonth(), crtCivil.getUTCDate()) / 86400000;
  const nowDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  let days = nowDay - crtDay; if (!passed) days -= 1;
  return { nowSecs: Math.floor(nowMs / 1000), daysElapsed: Math.max(0, days), nextDayAt, todayStartSecs: nextDayAt - DAY };
}

/* ---- Fuzz ---- */

// A fixed spread around an interval (Anki's fuzz ranges), chosen by a seeded generator.
function fuzzDelta(ivl) {
  if (ivl < 2.5) return 0;
  let delta = 1;
  for (const [start, end, factor] of [[2.5, 7, 0.15], [7, 20, 0.1], [20, Infinity, 0.05]]) delta += factor * Math.max(0, Math.min(ivl, end) - start);
  return delta;
}
function fuzzBounds(ivl, minimum, maximum) {
  minimum = Math.min(minimum, maximum);
  ivl = Math.min(Math.max(ivl, minimum), maximum);
  const d = fuzzDelta(ivl);
  let lower = Math.min(Math.max(Math.round(ivl - d), minimum), maximum), upper = Math.min(Math.max(Math.round(ivl + d), minimum), maximum);
  if (upper === lower && upper > 2 && upper < maximum) upper = lower + 1;
  return [lower, upper];
}
export function ankiSeededRandom(seed) { // mulberry32 on a 32-bit hash of the seed string
  let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function withFuzz(ctx, ivl, minimum, maximum) {
  if (ctx.fuzz == null) return Math.min(Math.max(Math.round(ivl), minimum), maximum);
  const [lower, upper] = fuzzBounds(ivl, minimum, maximum);
  return Math.floor(lower + ctx.fuzz * (1 + upper - lower));
}
function minMax(ctx, minimum) { const maximum = Math.max(1, ctx.preset.maxInterval || 1); return [Math.min(Math.max(minimum, 1), maximum), maximum]; }

/* ---- Learning steps ---- */

const stepSecs = m => Math.floor(m * 60);
function stepIndex(steps, remaining) { const total = steps.length; return Math.min(Math.max(total - (remaining % 1000), 0), Math.max(total - 1, 0)); }
function roundDays(secs) { return secs > DAY ? Math.round(secs / DAY) * DAY : secs; }
const Steps = {
  againDelay: steps => steps.length ? stepSecs(steps[0]) : null,
  hardDelay(steps, remaining) {
    if (!steps.length) return null;
    const idx = stepIndex(steps, remaining), current = stepSecs(steps[idx]);
    if (idx !== 0) return current;
    if (steps.length > 1) return roundDays(Math.floor((current + stepSecs(steps[1])) / 2));
    return roundDays(Math.min(Math.floor(current * 3 / 2), current + DAY));
  },
  goodDelay(steps, remaining) { const idx = stepIndex(steps, remaining); return idx + 1 < steps.length ? stepSecs(steps[idx + 1]) : null; },
  currentDelay(steps, remaining) { return steps.length ? stepSecs(steps[stepIndex(steps, remaining)]) : 0; },
  remainingForGood(steps, remaining) { return Math.max(steps.length - (stepIndex(steps, remaining) + 1), 0); },
  remainingForFailed: steps => steps.length,
};

/* ---- States ---- */
// A state is {kind:'new'|'learn'|'review'|'relearn', ...}. Learn: remaining, secs, elapsedSecs.
// Review: days (scheduled), elapsedDays, ease, lapses, leeched. Relearn: learn + review parts.

export function ankiCardState(card, preset, timing) {
  const due = card.type === 2 ? Math.min(card.due, timing.daysElapsed) : card.due;
  const ease = (card.factor || 2500) / 1000, remaining = (card.left || 0) % 1000;
  const elapsedSecs = lastIvl => {
    if (card.queue === 1) return Math.max(0, timing.nowSecs - (due - lastIvl));
    if (card.queue === 3) { const lastDays = Math.max(1, Math.floor(lastIvl / DAY)); return Math.max(0, (timing.daysElapsed - due + lastDays) * DAY); }
    return 0;
  };
  switch (card.type) {
    case 0: default: return { kind: 'new', position: Math.max(0, due) };
    case 1: { const secs = Steps.currentDelay(preset.learnSteps, remaining); return { kind: 'learn', remaining, secs, elapsedSecs: elapsedSecs(secs) }; }
    case 2: return { kind: 'review', days: card.ivl, elapsedDays: Math.max(0, card.ivl - (due - timing.daysElapsed)), ease, lapses: card.lapses || 0, leeched: false };
    case 3: { const secs = Steps.currentDelay(preset.relearnSteps, remaining);
      return { kind: 'relearn', learn: { remaining, secs, elapsedSecs: elapsedSecs(secs) }, review: { kind: 'review', days: card.ivl, elapsedDays: card.ivl, ease, lapses: card.lapses || 0, leeched: false } }; }
  }
}

function leechMet(lapses, threshold) { if (!threshold) return false; const half = Math.max(1, Math.ceil(threshold / 2)); return lapses >= threshold && (lapses - threshold) % half === 0; }
function constrainPassing(ctx, ivl, minimum, fuzz) { ivl *= ctx.preset.intervalMult || 1; const [lo, hi] = minMax(ctx, minimum); return fuzz ? withFuzz(ctx, ivl, lo, hi) : Math.min(Math.max(Math.round(ivl), lo), hi); }
function graduate(ctx, days, minimum = 1) { const [lo, hi] = minMax(ctx, minimum); return { kind: 'review', days: withFuzz(ctx, Math.max(1, Math.round(days)), lo, hi), elapsedDays: 0, ease: ctx.preset.initialEase, lapses: 0, leeched: false }; }

function reviewFailingInterval(s, ctx) { const [lo, hi] = minMax(ctx, ctx.preset.minLapseInterval || 1); return withFuzz(ctx, Math.max(1, s.days) * (ctx.preset.lapseMult || 0), lo, hi); }
function reviewNext(s, ctx) {
  const p = ctx.preset;
  let hard, good, easy;
  const late = s.elapsedDays - s.days;
  if (late < 0) { // answered early
    const scheduled = Math.max(1, s.days), elapsed = s.elapsedDays;
    hard = constrainPassing(ctx, Math.max(elapsed * p.hardMult, scheduled * p.hardMult / 2), 0, false);
    good = constrainPassing(ctx, Math.max(elapsed * s.ease, scheduled), 0, false);
    easy = constrainPassing(ctx, Math.max(elapsed * s.ease, scheduled) * (p.easyMult - (p.easyMult - 1) / 2), 0, false);
  } else {
    const current = Math.max(1, s.days), daysLate = Math.max(0, late);
    const hardMin = p.hardMult <= 1 ? 0 : s.days + 1;
    hard = constrainPassing(ctx, current * p.hardMult, hardMin, true);
    const goodMin = p.hardMult <= 1 ? s.days + 1 : hard + 1;
    good = constrainPassing(ctx, (current + daysLate / 2) * s.ease, goodMin, true);
    easy = constrainPassing(ctx, (current + daysLate) * s.ease * p.easyMult, good + 1, true);
  }
  const lapses = s.lapses + 1, days = reviewFailingInterval(s, ctx);
  const againReview = { kind: 'review', days: Math.max(1, Math.round(days)), elapsedDays: 0, ease: Math.max(ANKI_MIN_EASE, s.ease - 0.2), lapses, leeched: leechMet(lapses, p.leechThreshold) };
  const againDelay = Steps.againDelay(p.relearnSteps);
  const again = againDelay != null ? { kind: 'relearn', learn: { remaining: Steps.remainingForFailed(p.relearnSteps), secs: againDelay, elapsedSecs: 0 }, review: againReview } : againReview;
  return {
    again,
    hard: { ...s, days: hard, elapsedDays: 0, ease: Math.max(ANKI_MIN_EASE, s.ease - 0.15) },
    good: { ...s, days: good, elapsedDays: 0 },
    easy: { ...s, days: easy, elapsedDays: 0, ease: s.ease + 0.15 },
  };
}
function learnNext(s, ctx) {
  const p = ctx.preset, steps = p.learnSteps;
  const againDelay = Steps.againDelay(steps), hardDelay = Steps.hardDelay(steps, s.remaining), goodDelay = Steps.goodDelay(steps, s.remaining);
  return {
    again: againDelay != null ? { kind: 'learn', remaining: Steps.remainingForFailed(steps), secs: againDelay, elapsedSecs: 0 } : graduate(ctx, p.gradGood),
    hard: hardDelay != null ? { ...s, secs: hardDelay, elapsedSecs: 0 } : graduate(ctx, p.gradGood),
    good: goodDelay != null ? { kind: 'learn', remaining: Steps.remainingForGood(steps, s.remaining), secs: goodDelay, elapsedSecs: 0 } : graduate(ctx, p.gradGood),
    easy: graduate(ctx, p.gradEasy),
  };
}
function relearnNext(s, ctx) {
  const p = ctx.preset, steps = p.relearnSteps;
  const againDelay = Steps.againDelay(steps), hardDelay = Steps.hardDelay(steps, s.learn.remaining), goodDelay = Steps.goodDelay(steps, s.learn.remaining);
  const days = reviewFailingInterval(s.review, ctx);
  return {
    again: againDelay != null ? { kind: 'relearn', learn: { remaining: Steps.remainingForFailed(steps), secs: againDelay, elapsedSecs: 0 }, review: { ...s.review, days: Math.max(1, Math.round(days)), elapsedDays: 0 } } : s.review,
    hard: hardDelay != null ? { kind: 'relearn', learn: { ...s.learn, secs: hardDelay }, review: { ...s.review, elapsedDays: 0 } } : s.review,
    good: goodDelay != null ? { kind: 'relearn', learn: { secs: goodDelay, remaining: Steps.remainingForGood(steps, s.learn.remaining), elapsedSecs: 0 }, review: { ...s.review, elapsedDays: 0 } } : s.review,
    easy: { ...s.review, days: s.review.days + 1, elapsedDays: 0 },
  };
}
// The four possible next states of a card. ctx: {preset, fuzz (0..1 or null)}.
export function ankiNextStates(state, ctx) {
  if (state.kind === 'new') return learnNext({ kind: 'learn', remaining: ctx.preset.learnSteps.length, secs: 0, elapsedSecs: 0 }, ctx);
  if (state.kind === 'learn') return learnNext(state, ctx);
  if (state.kind === 'review') return reviewNext(state, ctx);
  return relearnNext(state, ctx);
}

/* ---- Applying an answer ---- */

export function ankiFuzzFor(card) { return ankiSeededRandom(String(card.id) + ':' + (card.reps || 0))(); }
function learningFuzz(card, secs) { const upper = secs + Math.floor(Math.min(secs * 0.25, 300)); if (secs >= upper) return secs; return secs + Math.floor(ankiSeededRandom('l' + card.id + ':' + (card.reps || 0))() * (upper - secs)); }
function intervalKind(state, timing) { // {secs} or {days}
  if (state.kind === 'learn' || state.kind === 'relearn') { const secs = (state.kind === 'relearn' ? state.learn : state).secs, until = timing.nextDayAt - timing.nowSecs; return secs >= until ? { days: Math.floor((secs - until) / DAY) + 1 } : { secs }; }
  if (state.kind === 'review') return { days: state.days };
  return { secs: 0 };
}
const revlogKind = state => state.kind === 'new' || state.kind === 'learn' ? 0 : state.kind === 'review' ? 1 : 2;

// Answer a card. button: 1 again, 2 hard, 3 good, 4 easy. Returns the new card (history appended)
// and the review entry. takenMs: time spent, capped at 60 s like Anki's default.
export function ankiAnswer(card, button, preset, timing, nowMs, takenMs = 0) {
  const current = ankiCardState(card, preset, timing), ctx = { preset, fuzz: ankiFuzzFor(card) };
  const next = ankiNextStates(current, ctx)[['again', 'hard', 'good', 'easy'][button - 1]];
  const out = { ...card, reps: (card.reps || 0) + 1, odue: 0 };
  const ik = intervalKind(next, timing);
  let revIvl, revFactor;
  if (next.kind === 'review') {
    out.type = 2; out.queue = 2; out.ivl = next.days; out.due = timing.daysElapsed + next.days; out.factor = Math.round(next.ease * 1000); out.lapses = next.lapses; out.left = 0;
    revIvl = next.days; revFactor = out.factor;
  } else {
    const learn = next.kind === 'relearn' ? next.learn : next;
    if (next.kind === 'relearn') { out.type = 3; out.ivl = next.review.days; out.lapses = next.review.lapses; out.factor = Math.round(next.review.ease * 1000); }
    else { out.type = 1; }
    out.left = learn.remaining;
    if (ik.days != null) { out.queue = 3; out.due = timing.daysElapsed + ik.days; revIvl = ik.days; }
    else { out.queue = 1; out.due = timing.nowSecs + learningFuzz(card, ik.secs); revIvl = -ik.secs; }
    revFactor = next.kind === 'relearn' ? out.factor : 0;
  }
  const lastIvl = current.kind === 'review' ? current.days : current.kind === 'relearn' ? -current.learn.secs : current.kind === 'learn' ? -current.secs : 0;
  const entry = [nowMs, button, revIvl, lastIvl, revFactor, Math.min(Math.max(0, Math.round(takenMs)), 60000), revlogKind(current)];
  out.history = [...(card.history || []), entry];
  out.modified = nowMs;
  return { card: out, entry, state: next };
}

// What each button would schedule, as short labels ("10m", "3d", "1.2mo"), for the answer bar.
export function ankiAnswerLabels(card, preset, timing) {
  const current = ankiCardState(card, preset, timing), next = ankiNextStates(current, { preset, fuzz: ankiFuzzFor(card) });
  return ['again', 'hard', 'good', 'easy'].map(k => ankiIntervalLabel(intervalKind(next[k], timing)));
}
export function ankiIntervalLabel(ik) {
  if (ik.days != null) return ankiDaysLabel(ik.days);
  const s = ik.secs;
  if (s < 60) return s + 's';
  if (s < 3600) return Math.round(s / 60) + 'm';
  if (s < DAY) return (Math.round(s / 360) / 10).toString().replace(/\.0$/, '') + 'h';
  return ankiDaysLabel(Math.round(s / DAY));
}
export function ankiDaysLabel(d) {
  if (d < 30) return d + 'd';
  if (d < 365) return (Math.round(d / 3) / 10).toString().replace(/\.0$/, '') + 'mo';
  return (Math.round(d / 36.5) / 10).toString().replace(/\.0$/, '') + 'y';
}

/* ---- Decks and limits ---- */

export function ankiDeckName(name) { return String(name || '').split('\x1f').join('::'); }
export function ankiDeckParents(name) { const parts = ankiDeckName(name).split('::'); const out = []; for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join('::')); return out; }
export function ankiIsChild(parent, child) { parent = ankiDeckName(parent); child = ankiDeckName(child); return child === parent || child.startsWith(parent + '::'); }

// Today's counts from the cards' histories: how many new cards were introduced and how many reviews
// were done in each deck since today started (by deck id), so daily limits can be applied.
export function ankiStudiedToday(cards, timing) {
  const since = timing.todayStartSecs * 1000, out = new Map();
  for (const card of cards) {
    const h = card.history || []; if (!h.length || h[h.length - 1][0] < since) continue;
    const counts = out.get(card.deckId) || { newCards: 0, reviews: 0 };
    if (h[0][0] >= since) counts.newCards++; // introduced today: its first review is from today
    for (const e of h) if (e[0] >= since && e[6] === 1) counts.reviews++;
    out.set(card.deckId, counts);
  }
  return out;
}

// Remaining allowances for each deck under `rootId` (and the root itself): the minimum over the
// deck and its ancestors up to the root of (limit - studied today). Reviews also cap new cards.
function deckLimits(decks, presets, rootId, studied) {
  const byId = new Map(decks.map(d => [d.id, d])), root = byId.get(rootId), names = new Map(decks.map(d => [ankiDeckName(d.name), d]));
  const own = new Map();
  for (const d of decks) {
    if (!ankiIsChild(root.name, d.name)) continue;
    const p = presets.get(d.presetId) || ANKI_DEFAULT_PRESET, s = studied.get(d.id) || { newCards: 0, reviews: 0 };
    // Sum the children's studied counts into each ancestor below: Anki's deck counts include subdecks.
    own.set(d.id, { newLimit: p.newPerDay, reviewLimit: p.reviewsPerDay, newDone: s.newCards, reviewDone: s.reviews });
  }
  for (const d of decks) { if (!own.has(d.id)) continue; const s = studied.get(d.id) || { newCards: 0, reviews: 0 };
    for (const parentName of ankiDeckParents(d.name)) { const parent = names.get(parentName); if (parent && own.has(parent.id)) { const o = own.get(parent.id); o.newDone += s.newCards; o.reviewDone += s.reviews; } } }
  const remaining = new Map();
  for (const d of decks) { if (!own.has(d.id)) continue;
    let newLeft = Infinity, reviewLeft = Infinity;
    const chain = [d, ...ankiDeckParents(d.name).map(n => names.get(n)).filter(x => x && own.has(x.id))];
    for (const x of chain) { const o = own.get(x.id); newLeft = Math.min(newLeft, Math.max(0, o.newLimit - o.newDone)); reviewLeft = Math.min(reviewLeft, Math.max(0, o.reviewLimit - o.reviewDone)); }
    remaining.set(d.id, { newLeft, reviewLeft, chain: chain.map(x => x.id) });
  }
  return remaining;
}

/* ---- The study queue ---- */

// The queue for a deck and its subdecks: intraday learning cards (by due time), then the main queue
// of reviews, interday learning and new cards, limited per deck as Anki does. learnAhead: seconds a
// learning card may be shown early (Anki's default 1200). Returns {learning, main, counts}.
export function ankiBuildQueue({ cards, decks, presets, rootId, timing, learnAhead = 1200, random = Math.random }) {
  const byDeck = new Map(decks.map(d => [d.id, d])), root = byDeck.get(rootId);
  if (!root) return { learning: [], main: [], counts: { newCards: 0, learning: 0, review: 0 } };
  const studied = ankiStudiedToday(cards, timing), limits = deckLimits(decks, presets, rootId, studied);
  const inScope = cards.filter(c => c.queue >= 0 && limits.has(c.deckId));
  const learning = inScope.filter(c => c.queue === 1).sort((a, b) => a.due - b.due);
  const dayLearn = inScope.filter(c => c.queue === 3 && c.due <= timing.daysElapsed).sort((a, b) => a.due - b.due || random() - 0.5);
  let reviews = inScope.filter(c => c.queue === 2 && c.due <= timing.daysElapsed);
  const rootPreset = presets.get(root.presetId) || ANKI_DEFAULT_PRESET;
  reviews = reviews.map(c => ({ c, key: [c.due, random()] })).sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1]).map(x => x.c); // day, then random
  // Apply review limits, consuming the allowance along the deck chain (nearest deck first).
  const take = (list, field) => { const out = []; for (const c of list) { const lim = limits.get(c.deckId); if (!lim) continue; if (lim[field] <= 0) continue;
    const chain = lim.chain; if (chain.some(id => limits.get(id)[field] <= 0)) continue; for (const id of chain) limits.get(id)[field]--; out.push(c); } return out; };
  const reviewTaken = take([...dayLearn, ...reviews], 'reviewLeft');
  const newCandidates = inScope.filter(c => c.queue === 0).sort((a, b) => a.due - b.due || a.ord - b.ord);
  // New cards are capped by the review limit too (Anki's default), then by the new limit.
  for (const lim of limits.values()) lim.newLeft = Math.min(lim.newLeft, lim.reviewLeft);
  const newTaken = take(newCandidates, 'newLeft');
  // Interleave new cards with reviews evenly (Anki's "mix with reviews"), or put them after/before.
  const mix = rootPreset.newMix || 0;
  let main;
  if (mix === 1) main = [...reviewTaken, ...newTaken]; else if (mix === 2) main = [...newTaken, ...reviewTaken];
  else main = ankiIntersperse(reviewTaken, newTaken);
  const dueLearning = learning.filter(c => c.due <= timing.nowSecs + learnAhead);
  return { learning, main, counts: { newCards: newTaken.length, learning: dueLearning.length + dayLearn.filter(c => reviewTaken.includes(c)).length, review: reviewTaken.filter(c => c.queue === 2).length } };
}

// Anki's intersperser: spreads the items of `two` evenly among `one`; the longer list goes first.
export function ankiIntersperse(one, two) {
  if (two.length > one.length) [one, two] = [two, one];
  const out = []; let i = 0, j = 0; const ratio = (one.length + 1) / (two.length + 1);
  while (i < one.length || j < two.length) {
    if (i < one.length && j < two.length) { if ((j + 1) * ratio < i + 1) out.push(two[j++]); else out.push(one[i++]); }
    else if (i < one.length) out.push(one[i++]); else out.push(two[j++]);
  }
  return out;
}
// The next card to show from a queue built above: a learning card whose time has come, else the
// next main-queue card, else a learning card ahead of time (within learnAhead), else nothing.
export function ankiNextCard(queue, timing, learnAhead = 1200) {
  const due = queue.learning.find(c => c.due <= timing.nowSecs);
  if (due) return due;
  if (queue.main.length) return queue.main[0];
  return queue.learning.find(c => c.due <= timing.nowSecs + learnAhead) || null;
}

/* ---- Cloze text ---- */

// Parse Anki cloze markup, nesting included: "{{c1::answer::hint}}". Returns a tree of parts:
// strings and {n, hint, parts}. Numbers are 1-based.
export function ankiParseCloze(text) {
  const src = String(text || ''); let i = 0;
  function parse(depth) {
    const parts = []; let buf = '';
    while (i < src.length) {
      if (src.startsWith('{{c', i)) { const m = /^\{\{c(\d+)::/.exec(src.slice(i, i + 12)); if (m) { if (buf) { parts.push(buf); buf = ''; } const start = i; i += m[0].length; const inner = parse(depth + 1); const n = +m[1];
        if (inner.unterminated) { parts.push(src.slice(start)); i = src.length; continue; }
        // Split a trailing "::hint" at this level.
        let hint = ''; const last = inner.parts[inner.parts.length - 1];
        if (typeof last === 'string') { const at = last.lastIndexOf('::'); if (at >= 0) { hint = last.slice(at + 2); inner.parts[inner.parts.length - 1] = last.slice(0, at); if (!inner.parts[inner.parts.length - 1]) inner.parts.pop(); } }
        parts.push({ n, hint, parts: inner.parts }); continue; } }
      if (depth > 0 && src.startsWith('}}', i)) { i += 2; if (buf) parts.push(buf); return { parts }; }
      buf += src[i++];
    }
    if (buf) parts.push(buf); return { parts, unterminated: depth > 0 };
  }
  return parse(0).parts;
}
export function ankiClozeNumbers(text) { const out = new Set(); const walk = parts => { for (const p of parts) if (typeof p !== 'string') { out.add(p.n); walk(p.parts); } }; walk(ankiParseCloze(text)); return [...out].sort((a, b) => a - b); }
// Render a cloze to HTML for card `n`: the front hides deletion n ("[...]" or its hint), the back
// shows it marked. Other deletions show their text. `escape` is applied to plain text segments
// (the note text is HTML already, so the app passes identity after sanitizing).
export function ankiRenderCloze(text, n, side, escape = s => s) {
  const render = parts => parts.map(p => {
    if (typeof p === 'string') return escape(p);
    const inner = render(p.parts);
    if (p.n === n) return side === 'front' ? '<span class="cloze" data-cloze="' + n + '">[' + (p.hint ? escape(p.hint) : '...') + ']</span>' : '<span class="cloze" data-cloze="' + n + '">' + inner + '</span>';
    return '<span class="cloze-inactive">' + inner + '</span>';
  }).join('');
  return render(ankiParseCloze(text));
}
// Plain text of a note, deletions included, for search and Browse lists.
export function ankiPlainText(html) { return String(html || '').replace(/\{\{c\d+::/g, '').replace(/::[^}]*\}\}/g, '').replace(/\}\}/g, '').replace(/<br\s*\/?>|<\/?(?:p|div|li|ul|ol|h\d|tr|td|th)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
