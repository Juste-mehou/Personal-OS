/* The carry in the budget (v0.9.147). When a half month ends, what it was over (+) or under (−) its budget
   counts in the next half's spend as one line, "Carried from Nov 16–30", listed first in 💰 Expenses and
   said under the day's budget bar. It rolls: the next half's over or under includes it. It is worked out
   from the record every time (src/kernel/budget.js), never stored and never edited, so a price added late
   to an old half changes every carry after it. Nov 16–30 2026 is the first half to carry.

   A half's spend and budget are the budget's own, as the bundle's budget bar and 💰 Expenses count them:
   every expense item above $0, in the half of the day it happened; against the leaf categories' budgets
   shown in that half (a monthly one in the half it is shown in), or the half's single budget when no
   category has one. Amounts never show on a row; the budget's 🙈 hides this line with the rest. */
const Stage2BudgetCarry={
 cache:new WeakMap(),
 /* {half: dollars spent}, once per version of the record (the day map changes identity when a day changes). */
 spentBy(entries){if(!entries||typeof entries!=='object')return {};
  let m=this.cache.get(entries);if(m)return m;m={};
  for(const [day,rows] of Object.entries(entries)){if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Array.isArray(rows))continue;const q=PersonalOSKernel.budgetPeriod(day);
   for(const x of ExpenseItems.flatten(rows)){const c=Number(x.cost);if(c>0)m[q]=(m[q]||0)+Math.round(c*100);}}
  for(const q of Object.keys(m))m[q]/=100;
  this.cache.set(entries,m);return m;},
 budgetOf(q,{cats,resolve,budgets}){let sum=0,any=false;
  const walk=list=>(list||[]).forEach(c=>{if(c.archived)return;if(c.children&&c.children.length)return walk(c.children);
   if(c.cadence==='month'&&(c.showHalf||'H1')!==q.slice(-2))return;
   const b=resolve?resolve(c.id,q):null;if(b!=null&&Number.isFinite(Number(b))){sum+=Number(b);any=true;}});
  walk(cats);return any?sum:budgets&&budgets[q]!=null?Number(budgets[q]):null;},
 /* What carries into half `q`: {amount, from, label} or null. ctx: entries (the day map), cats (expense
    categories), resolve (the bundle's budget for a category in a half), budgets (single budgets by half). */
 into(q,ctx){try{const K=PersonalOSKernel,spent=this.spentBy(ctx.entries);
  const c=K.budgetCarry(q,{today:ctx.today||K.deviceLogicalToday(Stage2Split.dayStart(),new Date()),spent:p=>spent[p]||0,budget:p=>this.budgetOf(p,ctx)});
  return c&&{...c,label:K.budgetPeriodLabel(c.from)};}catch(e){console.warn('Budget carry:',e);return null;}},
 /* "+$50", "−$30", "+$0.40": whole dollars like the rest of the budget, cents under a dollar. */
 money(x){const a=Math.abs(x);return (x>0?'+':'−')+'$'+(a>=1?Math.round(a).toLocaleString('en-US'):a.toFixed(2));},
 words(c){return c.amount>0?'over budget':'under budget';}
};
/* The line: `row` in 💰 Expenses (first, before the categories), otherwise under the day's budget bar. */
function Stage2BudgetCarryLine({carry,row}){const el=g.createElement,amount=Stage2BudgetCarry.money(carry.amount),why=Stage2BudgetCarry.words(carry),
 title='Worked out from '+carry.label+': it changes if '+carry.label+' changes';
 if(row)return el('div',{className:'pos-budget-carry-row','data-carry':carry.amount>0?'over':'under',title},
  el('span',{className:'pos-budget-carry-label'},'Carried from '+carry.label),
  el('span',{className:'pos-budget-carry-why'},why),
  el('span',{className:'pos-budget-carry-amount'},amount));
 return el('div',{className:'pos-budget-carry','data-carry':carry.amount>0?'over':'under',title},'Includes '+amount+' carried from '+carry.label+' ('+why+')');}
