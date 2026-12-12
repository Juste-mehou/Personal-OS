/* The budget's half-month periods and the carry (v0.9.147): the pure parts. The screen is src/budget-carry.js.

   A period is a half month, keyed as the budget keys it: "2026-12-H1" (the 1st to the 15th) and
   "2026-12-H2" (the 16th to the month's last day).

   Premises (the owner's choices of 2026-12-12):
   1. When a period ends, what it was over (+) or under (−) its budget carries into the next period's
      spend, as one line, positive or negative.
   2. The carry keeps rolling: what a period received counts in its own over or under, so what it passes
      on is the running balance since the start.
   3. The carry follows what happened: it is worked out from the record each time, never stored, so a
      price added late to an old period changes every carry after it.
   4. Nov 16–30 2026 is the first period to carry (into Dec 1–15); it receives nothing itself.
   Decided without asking: a period with no budget passes on what it received and adds nothing (its
   over or under is unknown); a period carries only once it has ended (the day after its last day,
   by the logical day); a carry that comes to $0.00 is no carry. */

export const BUDGET_CARRY_START = '2026-11-H2';

export function budgetPeriod(dateKey) {
  return dateKey.slice(0, 7) + '-' + (+dateKey.slice(8, 10) <= 15 ? 'H1' : 'H2');
}

function budgetMonth(y, m) { // m is 1-based and may run past 12 or under 1
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

export function budgetPeriodNext(key) {
  if (key.endsWith('H1')) return key.slice(0, 8) + 'H2';
  return budgetMonth(+key.slice(0, 4), +key.slice(5, 7) + 1) + '-H1';
}

export function budgetPeriodPrev(key) {
  if (key.endsWith('H2')) return key.slice(0, 8) + 'H1';
  return budgetMonth(+key.slice(0, 4), +key.slice(5, 7) - 1) + '-H2';
}

/* The period's first and last day, as date keys. */
export function budgetPeriodDays(key) {
  const y = +key.slice(0, 4), m = +key.slice(5, 7), month = key.slice(0, 7);
  if (key.endsWith('H1')) return { first: month + '-01', last: month + '-15' };
  return { first: month + '-16', last: month + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()) };
}

/* "Nov 16–30", "Dec 1–15". */
export function budgetPeriodLabel(key) {
  const { first, last } = budgetPeriodDays(key);
  const name = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return name + ' ' + (+first.slice(8)) + '–' + (+last.slice(8));
}

/* What carries into period `key`: { amount, from } (amount in dollars, + over, − under; `from` the period
   just before), or null when nothing carries. `spent(q)` and `budget(q)` give a period's own spend and
   budget (budget null when none is set); `today` is the logical day's key. */
export function budgetCarry(key, { today, spent, budget, start = BUDGET_CARRY_START }) {
  if (!(key > start)) return null;
  const from = budgetPeriodPrev(key);
  if (!(budgetPeriodDays(from).last < today)) return null;
  let cents = 0;
  for (let q = start; q < key; q = budgetPeriodNext(q)) {
    const b = budget(q);
    if (b == null || !Number.isFinite(Number(b))) continue;
    cents += Math.round(Number(spent(q) || 0) * 100) - Math.round(Number(b) * 100);
  }
  return cents ? { amount: cents / 100, from } : null;
}
