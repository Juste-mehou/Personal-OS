/* The price, on the row (v0.9.127). A price is for the budget, not for the day: the row never shows an amount,
   not even in a tooltip or to a screen reader. Among the row's buttons a "$" is faint on an entry without a
   price and solid on one with a price, like the 📌. Pressing it opens a small popover: an amount, its budget
   category and an optional item note per expense, "+ item" for several, the total when there are several.
   Enter or a click elsewhere saves, Escape leaves it as it was. A new price's category is the one this activity's
   last price had, else the budget's default category. Clearing every amount removes the price. The note that
   follows names where it went, not how much, and can undo it. A locked entry's price is set without unlocking.
   Expenses are the entry's `expenses` (with `cost` as their total), the editor's and the budget's own fields.
   The $ asks (v0.9.145): since the editor went nothing asks for a price, so a new entry's $ flashes until it is
   answered. One click on it answers "no price" (it stops, opens nothing; a second click opens the price), and a
   price answers too. The answer is the entry's own `priceSeen`, so it holds on every device and after a reload,
   and a copy (duplicate, move to another day) keeps it. "New" is the entry's own `loggedAt`, on or after `since`:
   entries logged before this version never ask. Time with Spirit and the piece of an entry continued after a cut
   (`continuedFrom`: the price stays with the entry it continues) never ask. */
const Stage2Price={
 has(entry){return ExpenseItems.total(Array.isArray(entry?.expenses)?entry.expenses:[{amount:entry?.cost||0}])>0;},
 since:Date.parse('2026-12-11T11:00:00Z'),
 asks(entry){if(!entry||entry.priceSeen||entry.spiritSession||entry.continuedFrom||!(Date.parse(entry.loggedAt)>=this.since)||this.has(entry))return false;
  try{const withSpirit=window.PersonalOSSpirit?.withSpiritId?.();if(withSpirit&&entry.activityId===withSpirit)return false;}catch{}
  return true;},
 /* "No price": said once, no note (nothing is lost; the $ still opens the price). */
 seen(dateKey,id){stage2PatchEntry(dateKey,id,{priceSeen:true});},
 /* The budget's categories, leaves only, as "Parent › Child". */
 categories(){const out=[];(function walk(list,path){for(const c of list||[]){if(!c||c.archived)continue;const label=path?path+' › '+c.label:c.label;
  if(c.children&&c.children.some(x=>!x.archived))walk(c.children,label);else out.push({id:c.id,label});}})(stage2Repository.read('expense-tax'),'');return out;},
 /* The category of this activity's last price (the nearest day on or before this one, then later), else the default. */
 lastCategory(activityId,dateKey){
  const days=[...new Set([...(stage2Repository.read('log-index')||[]),dateKey])].sort(),at=days.findIndex(d=>d>dateKey),split=at<0?days.length:at;
  const of=day=>{const rows=Stage2Split.log(day);for(let i=rows.length-1;i>=0;i--){const e=rows[i];if(e?.activityId!==activityId)continue;
   const items=Array.isArray(e.expenses)?e.expenses:[];for(let k=items.length-1;k>=0;k--)if(items[k].categoryId&&Number(items[k].amount)>0)return items[k].categoryId;
   if(e.categoryId&&Number(e.cost)>0)return e.categoryId;}return null;};
  for(let i=split-1;i>=0;i--){const c=of(days[i]);if(c)return c;}for(let i=split;i<days.length;i++){const c=of(days[i]);if(c)return c;}
  return stage2Repository.read('expense-default')||'';},
 amount(v){const n=Number(String(v??'').trim().replace(/^\$/,'').replace(',','.'));return String(v??'').trim()===''?null:Number.isFinite(n)&&n>=0?Math.round(n*100)/100:NaN;},
 money(n){return '$'+(Math.round(n*100)/100).toFixed(2);}};
window.Stage2Price=Stage2Price;

function Stage2PriceButton({entry,dateKey}){
 const el=g.createElement,anchor=g.useRef(null),[open,setOpen]=g.useState(false),priced=Stage2Price.has(entry),name=Stage2Split.label(entry.activityId);
 const asking=!open&&Stage2Price.asks(entry);
 return el(g.Fragment,null,
  el('button',{type:'button',ref:anchor,className:'pos-row-price'+(asking?' is-asking':''),'aria-pressed':String(priced),'aria-haspopup':asking?undefined:'dialog','aria-expanded':asking?undefined:String(open),
   title:asking?'No price yet. Click if there is none, again to add one':priced?'Price set: open it':'Add a price',
   'aria-label':asking?'No price yet for '+name+': press if there is none':priced?'Price of '+name+' (set)':'Add a price to '+name,
   onClick:ev=>{ev.stopPropagation();if(asking){Stage2Price.seen(dateKey,entry.id);return;}setOpen(o=>!o);},onKeyDown:ev=>ev.stopPropagation()},'$'),
  open&&el(Stage2PricePop,{entry,dateKey,anchor,name,onDone:()=>setOpen(false)}));
}
window.Stage2PriceButton=Stage2PriceButton;

function Stage2PricePop({entry,dateKey,anchor,name,onDone}){
 const el=g.createElement,cats=g.useMemo(()=>Stage2Price.categories(),[]);
 const start=g.useMemo(()=>{if(Stage2Price.has(entry))return ExpenseItems.read(entry).filter(x=>Number(x.amount)>0).map(x=>({...x,amount:Number(x.amount).toFixed(2)}));
  return [{id:crypto.randomUUID(),amount:'',categoryId:Stage2Price.lastCategory(entry.activityId,dateKey),note:''}];},[]);
 const [items,setItems]=g.useState(start),latest=g.useRef(items),closed=g.useRef(false),list=g.useRef(null);latest.current=items;
 const set=(i,k,v)=>setItems(xs=>xs.map((x,n)=>n===i?{...x,[k]:v}:x));
 const parsed=items.map(x=>Stage2Price.amount(x.amount)),bad=parsed.some(n=>Number.isNaN(n)),kept=items.filter((x,i)=>parsed[i]>0);
 const total=kept.reduce((s,x,i)=>s+Stage2Price.amount(x.amount),0);
 const label=id=>cats.find(c=>c.id===id)?.label||'Uncategorized';
 const save=()=>{if(closed.current)return;closed.current=true;onDone();
  const xs=latest.current,amounts=xs.map(x=>Stage2Price.amount(x.amount));if(amounts.some(n=>Number.isNaN(n)))return;
  const now=xs.filter((x,i)=>amounts[i]>0).map((x,i)=>({id:x.id,amount:Stage2Price.amount(x.amount),categoryId:x.categoryId||null,note:String(x.note||'').trim()}));
  const was=Stage2Price.has(entry)?ExpenseItems.read(entry).filter(x=>Number(x.amount)>0).map(x=>({id:x.id,amount:Number(x.amount),categoryId:x.categoryId||null,note:String(x.note||'').trim()})):[];
  if(JSON.stringify(now)===JSON.stringify(was))return;
  if(!now.length){stage2PatchEntry(dateKey,entry.id,e=>{const n={...e,cost:null,categoryId:null};delete n.expenses;return n;},`Price removed from ${name}.`);return;}
  const where=[...new Set(now.map(x=>label(x.categoryId)))].join(', ');
  stage2PatchEntry(dateKey,entry.id,ExpenseItems.fields(now),now.length>1?`${now.length} expenses saved to ${where}.`:`Price saved to ${where}.`);};
 const cancel=()=>{if(closed.current)return;closed.current=true;onDone();};
 const add=()=>{setItems(xs=>[...xs,{id:crypto.randomUUID(),amount:'',categoryId:xs.at(-1)?.categoryId||'',note:''}]);requestAnimationFrame(()=>list.current?.querySelector('.pos-price-item:last-child input')?.focus());};
 const key=ev=>{if(ev.key==='Enter'&&ev.target.tagName!=='BUTTON'&&!bad){ev.preventDefault();save();anchor.current?.focus();}};
 return el(Stage2RowPop,{anchor,title:'Price',label:name,name:'price',wide:true,onOutside:()=>bad?cancel():save(),onEscape:cancel},
  el('div',{ref:list,className:'pos-price-items',onKeyDown:key},items.map((x,i)=>el('div',{key:x.id,className:'pos-price-item'},
   el('div',{className:'pos-stub-field'},
    el('input',{type:'text',inputMode:'decimal',autoComplete:'off','aria-label':items.length>1?'Amount '+(i+1):'Amount',placeholder:'0.00','aria-invalid':Number.isNaN(parsed[i])?'true':undefined,
     value:x.amount,onChange:ev=>set(i,'amount',ev.target.value)}),
    el('select',{'aria-label':items.length>1?'Category '+(i+1):'Category',value:x.categoryId||'',onChange:ev=>set(i,'categoryId',ev.target.value)},
     el('option',{value:''},'Uncategorized'),cats.map(c=>el('option',{key:c.id,value:c.id},c.label)),
     x.categoryId&&!cats.some(c=>c.id===x.categoryId)?el('option',{value:x.categoryId},'Saved category'):null),
    items.length>1&&el('button',{type:'button',className:'pos-price-remove','aria-label':'Remove item '+(i+1),onClick:()=>setItems(xs=>xs.filter((_,n)=>n!==i))},'−')),
   el('input',{type:'text',className:'pos-price-note','aria-label':items.length>1?'Item note '+(i+1):'Item note',placeholder:'What it was (optional)',value:x.note||'',onChange:ev=>set(i,'note',ev.target.value)})))),
  el('div',{className:'pos-price-foot'},
   el('button',{type:'button',className:'pos-price-add',onClick:add},'+ item'),
   items.length>1&&el('span',{className:'pos-price-total',role:'status'},'Total '+Stage2Price.money(total))),
  bad&&el('div',{className:'pos-stub-why',role:'alert',style:{color:'var(--red-tc)'}},'An amount is a number, like 12.50.'),
  el('div',{className:'pos-stub-actions'},el('button',{type:'button',onClick:()=>{cancel();anchor.current?.focus();}},'Cancel'),
   el('button',{type:'button',className:'is-primary',disabled:bad,onClick:()=>{save();anchor.current?.focus();}},'Save')));
}
