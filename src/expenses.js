/* Itemized expenses remain nested in the activity record, with a legacy total. */
const ExpenseItems={
 read(entry){return Array.isArray(entry?.expenses)?structuredClone(entry.expenses):[{id:crypto.randomUUID(),amount:entry?.cost==null?'0':String(entry.cost),categoryId:entry?.categoryId||'',note:''}];},
 clean(items){return items.map(x=>({...x,amount:Number(x.amount),categoryId:x.categoryId||null,note:String(x.note||'').trim()}));},
 total(items){return items.reduce((sum,x)=>sum+Math.round(Number(x.amount||0)*100),0)/100;},
 valid(items){return items.length>0&&items.every(x=>x.amount!==''&&Number.isFinite(Number(x.amount))&&Number(x.amount)>=0);},
 fields(items){return {expenses:this.clean(items),cost:this.total(items),categoryId:items.length===1?items[0].categoryId||null:null};},
 flatten(entries){return entries.flatMap(e=>Array.isArray(e.expenses)?e.expenses.map(x=>({...e,cost:Number(x.amount),categoryId:x.categoryId,note:[e.note,x.note].filter(Boolean).join(' — '),expenseId:x.id})): [e]);},
 distribute(rows,items){let left=items.map(x=>Math.round(Number(x.amount)*100)),weight=rows.reduce((n,r)=>n+r.durationMin,0);return rows.map((r,index)=>{const split=items.map((x,i)=>{const cents=index===rows.length-1?left[i]:Math.round(Number(x.amount)*100*r.durationMin/weight);left[i]-=cents;return {...x,amount:cents/100};});return {...r,...this.fields(split)};});}
};
function Stage2ExpenseRow({items,onChange,categories}){const [selected,setSelected]=g.useState(0),index=Math.min(selected,items.length-1),item=items[index],el=g.createElement;
 const update=(key,value)=>onChange(items.map((x,i)=>i===index?{...x,[key]:value}:x));
 return el('div',{className:'pos-expense-row','aria-label':'Activity expenses'},
 el('select',{'aria-label':'Selected expense',value:index,onChange:e=>setSelected(Number(e.target.value))},items.map((x,i)=>el('option',{key:x.id,value:i},(i+1)+'/'+items.length+' · $'+Number(x.amount||0).toFixed(2)))),
 el('input',{'aria-label':'Expense amount',type:'number',min:0,step:0.01,value:item.amount,placeholder:'Amount',onChange:e=>update('amount',e.target.value)}),
 el('select',{'aria-label':'Expense category',value:item.categoryId||'',onChange:e=>update('categoryId',e.target.value)},el('option',{value:''},'Uncategorized'),categories.map(c=>el('option',{key:c.id,value:c.id},c.label)),!categories.some(c=>c.id===item.categoryId)&&item.categoryId?el('option',{value:item.categoryId},'Saved category'):null),
 el('input',{'aria-label':'Expense note',value:item.note||'',placeholder:'Item note',onChange:e=>update('note',e.target.value)}),
 el('button',{type:'button','aria-label':'Add expense',onClick:()=>{onChange([...items,{id:crypto.randomUUID(),amount:'',categoryId:'',note:''}]);setSelected(items.length);}},'+'),
 el('button',{type:'button','aria-label':'Remove expense',disabled:items.length===1,onClick:()=>{onChange(items.filter((_,i)=>i!==index));setSelected(Math.max(0,index-1));}},'−'));
}
