// The budget's half-month periods and the carry (src/kernel/budget.js, v0.9.147).
import {budgetPeriod,budgetPeriodNext,budgetPeriodPrev,budgetPeriodDays,budgetPeriodLabel,budgetCarry,BUDGET_CARRY_START} from '../src/kernel/budget.js';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),show=x=>JSON.stringify(x);

// 1. Periods.
check('the 15th is in the first half, the 16th in the second',budgetPeriod('2026-12-15')==='2026-12-H1'&&budgetPeriod('2026-12-16')==='2026-12-H2'&&budgetPeriod('2026-12-01')==='2026-12-H1');
check('next and previous, across months and years',eq([budgetPeriodNext('2026-12-H1'),budgetPeriodNext('2026-12-H2'),budgetPeriodPrev('2026-12-H1'),budgetPeriodPrev('2027-01-H1'),budgetPeriodPrev('2026-12-H2')],['2026-12-H2','2027-01-H1','2026-11-H2','2026-12-H2','2026-12-H1']));
check('days: Feb ends on the 28th (29th in a leap year), Nov on the 30th',eq([budgetPeriodDays('2027-02-H2'),budgetPeriodDays('2028-02-H2').last,budgetPeriodDays('2026-11-H2').last,budgetPeriodDays('2026-12-H1')],[{first:'2027-02-16',last:'2027-02-28'},'2028-02-29','2026-11-30',{first:'2026-12-01',last:'2026-12-15'}]));
check('labels',eq([budgetPeriodLabel('2026-11-H2'),budgetPeriodLabel('2026-12-H1'),budgetPeriodLabel('2026-12-H2')],['Nov 16–30','Dec 1–15','Dec 16–31']));
check('Nov 16–30 2026 is the first to carry',BUDGET_CARRY_START==='2026-11-H2');

// 2. The carry rolls: over is +, under is −, each period's balance includes what it received.
const spent={'2026-11-H2':550,'2026-12-H1':480,'2026-12-H2':300.25,'2027-01-H1':0},budget={'2026-11-H2':500,'2026-12-H1':500,'2026-12-H2':500,'2027-01-H1':500};
const at=(key,today,b=budget,s=spent)=>budgetCarry(key,{today,spent:q=>s[q]||0,budget:q=>q in b?b[q]:null});
check('Nov 16–30 was $50 over: +$50 carries into Dec 1–15',eq(at('2026-12-H1','2026-12-12'),{amount:50,from:'2026-11-H2'}),show(at('2026-12-H1','2026-12-12')));
check('Dec 1–15 was $20 under its own budget: +$30 rolls on into Dec 16–31',eq(at('2026-12-H2','2026-12-16'),{amount:30,from:'2026-12-H1'}),show(at('2026-12-H2','2026-12-16')));
check('Dec 16–31 was $199.75 under: −$169.75 carries into Jan 1–15',eq(at('2027-01-H1','2027-01-01'),{amount:-169.75,from:'2026-12-H2'}),show(at('2027-01-H1','2027-01-01')));
check('the start period receives nothing, nor anything before it',at('2026-11-H2','2026-12-20')===null&&at('2026-11-H1','2026-12-20')===null);

// 3. Only an ended period carries.
check('on Dec 15 (its last day) Dec 1–15 has not ended: nothing in Dec 16–31 yet',at('2026-12-H2','2026-12-15')===null);
check('a period two ahead waits for the one just before it',at('2027-01-H1','2026-12-20')===null);

// 4. Follows the record: a price added late to Nov changes every carry after it.
check('$40 more in Nov 16–30: +$90 into Dec 1–15 and +$70 into Dec 16–31',eq([at('2026-12-H1','2026-12-20',budget,{...spent,'2026-11-H2':590}).amount,at('2026-12-H2','2026-12-20',budget,{...spent,'2026-11-H2':590}).amount],[90,70]));

// 5. No budget, exactly on budget, cents.
check('a period with no budget passes on what it received',eq(at('2026-12-H2','2026-12-16',{...budget,'2026-12-H1':undefined}),{amount:50,from:'2026-12-H1'})&&eq(at('2026-12-H2','2026-12-16',(({['2026-12-H1']:_,...b})=>b)(budget)),{amount:50,from:'2026-12-H1'}));
check('exactly on budget all along: nothing carries',at('2026-12-H1','2026-12-02',budget,{'2026-11-H2':500})===null);
check('cents add up without drift',eq(at('2026-12-H1','2026-12-02',{'2026-11-H2':0.3},{'2026-11-H2':0.1+0.2+0.3}),{amount:0.3,from:'2026-11-H2'}));
check('a budget of 0 counts (everything spent is over)',eq(at('2026-12-H1','2026-12-02',{'2026-11-H2':0},{'2026-11-H2':12}),{amount:12,from:'2026-11-H2'}));

const failed=results.filter(x=>!x).length;
console.log(failed?`kernel-budget: ${failed} of ${results.length} failed`:`kernel-budget: ${results.length} passed`);
process.exit(failed?1:0);
