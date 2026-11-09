/* Failed duplicates stay outside the saved schedule until their timing is valid. */
function Stage2DuplicateDraft({draft,taxonomy,expenseTax,defaultCatId,catNotes,date,inferredStartTime,onSave,onClose}){
  const [error,setError]=g.useState(draft.error),entry=draft.entry;
  return g.createElement('section',{className:'pos-duplicate-draft','aria-label':'Unsaved duplicate','data-duplicate-after':draft.afterId},
    g.createElement('p',{role:'alert',className:'pos-duplicate-notice'},'Duplicate not saved: '+error+' Adjust this draft or another entry, then select Save duplicate.'),
    g.createElement(or,{taxonomy,editEntryId:entry.id,defaultDur:entry.durationMin,defaultActivityId:entry.activityId,defaultNote:entry.note||'',defaultPlanned:entry.planned!==false,defaultStartTime:entry.startTime||'',defaultCost:entry.cost,defaultLocked:entry.locked,expenseTax,defaultCatId,catNotes,defaultCategoryId:entry.categoryId||null,dateKey:date,inferredStartTime,saveLabel:'Save duplicate',defaultExpenses:entry.expenses,onClose,
      onSave:(id,activityId,durationMin,note,planned,startTime,cost,locked,categoryId,personNote,expenses)=>{
        const result=onSave({...entry,id,activityId,durationMin,note,planned,startTime,cost,locked,categoryId,...(expenses?ExpenseItems.fields(expenses):{})});
        if(result?.saved)onClose();else setError(result?.error||'The duplicate could not be saved.');
      }
    })
  );
}
