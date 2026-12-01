/* To-do squares in the rich editors (v0.9.104). A line that starts with `[]` in Activity notes or in
   Review writing shows a square before its text instead of the brackets. A click on the square cycles
   it: empty (to do) → half filled (in progress) → full, with the line crossed (done) → empty again.
   The square is only a `<span>` around the mark, so the saved HTML still reads `[]`, `[~]` or `[x]`,
   the plain text Spirit reads is the same line it always read (docs/OWNER_TODOS.md), and the
   sanitizer (reviewSafeHTML) keeps it without knowing about it: every attribute below is put back
   by decorate() each time the writing is shown. Enter at the end of a to-do line starts another;
   Enter on an empty square leaves the list. */
const PersonalOSTodoBoxes=(()=>{
 const K=()=>PersonalOSKernel;
 const MARK=/^\[([ xX✓~/]?)\](?=\s|$)/,ONLY_MARK=/^\[([ xX✓~/]?)\]$/,BLOCKS='p,li,div,h1,h2,h3,blockquote,td,th';
 const NEXT={open:'doing',doing:'done',done:'open'},LABEL={open:'To do',doing:'In progress',done:'Done'},ARIA={open:'false',doing:'mixed',done:'true'};
 const isBlock=n=>n?.nodeType===1&&n.matches(BLOCKS);
 const blockOf=(node,root)=>{let n=node?.nodeType===3?node.parentNode:node;while(n&&n!==root&&!isBlock(n))n=n.parentNode;return n||root;};
 const unmarked=text=>String(text).replace(/^[\s\u00a0]*\[[ xX✓~/]?\]/,'');
 const blank=t=>!String(t||'').replace(/[\s\u00a0]+/g,'');
 /* The first content of a block: through inline wrappers (strong, em…), past empty text. */
 function leading(block){let n=block.firstChild;while(n){if(n.nodeType===3){if(blank(n.data)){n=n.nextSibling;continue;}return n;}
  if(n.nodeType!==1||isBlock(n)||n.tagName==='BR')return n;if(n.classList.contains('pr-box')||(n.tagName==='SPAN'&&ONLY_MARK.test(n.textContent)))return n;if(!n.firstChild){n=n.nextSibling;continue;}n=n.firstChild;}return null;}
 function dress(box,state){box.className='pr-box';box.dataset.state=state;box.setAttribute('contenteditable','false');box.setAttribute('role','checkbox');box.setAttribute('aria-checked',ARIA[state]);box.setAttribute('aria-label','To-do square: '+LABEL[state].toLowerCase()+'. Click to change');box.title=LABEL[state]+' · click to change';const mark=K().TODO_MARKS[state];if(box.textContent!==mark)box.textContent=mark;}
 /* Puts the squares on every block of `root` that starts with a mark, and takes them off marks no longer at a start. */
 function decorate(root,{editable=false}={}){if(!root)return;const blocks=[root,...root.querySelectorAll(BLOCKS)];
  for(const box of root.querySelectorAll('.pr-box'))if(leading(blockOf(box,root))!==box)box.replaceWith(box.textContent);
  for(const block of blocks){const n=leading(block);if(!n)continue;
   if(n.nodeType===1&&(n.classList.contains('pr-box')||n.tagName==='SPAN')){if(ONLY_MARK.test(n.textContent)){dress(n,K().todoMarkState(n.textContent.slice(1,-1)));plainSpace(n);}else if(n.classList.contains('pr-box'))n.replaceWith(n.textContent);continue;}
   if(n.nodeType!==3)continue;const m=n.data.match(MARK);if(!m)continue;
   const sel=editable?document.getSelection():null,caret=sel?.rangeCount&&sel.anchorNode===n?sel.anchorOffset:null;
   const rest=n.splitText(m[0].length),box=document.createElement('span');dress(box,K().todoMarkState(m[1]));n.replaceWith(box);
   if(editable&&blank(rest.data)&&!rest.nextSibling)rest.data='\u00a0';
   if(caret!=null&&sel){const r=document.createRange();r.setStart(rest,Math.min(Math.max(0,caret-m[0].length),rest.data.length));r.collapse(true);sel.removeAllRanges();sel.addRange(r);}}}
 /* The no-break space typing leaves after the mark becomes a plain one once there is text after it, so the saved text reads "[] task". */
 function plainSpace(box){const t=box.nextSibling;if(t?.nodeType===3&&t.data.startsWith('\u00a0')&&!blank(t.data.slice(1)))t.replaceData(0,1,' ');}
 function cycle(box){const state=NEXT[box.dataset.state]||'open';dress(box,state);return state;}
 const ownText=block=>{const c=block.cloneNode(true);for(const x of c.querySelectorAll(BLOCKS))x.remove();return c.textContent;};
 /* An editor: squares drawn, clickable, carried on by Enter. `changed` is told after a click or a change made here. */
 function attach(editor,changed){if(editor.dataset.todoBoxes)return;editor.dataset.todoBoxes='1';decorate(editor,{editable:true});
  editor.addEventListener('click',event=>{const box=event.target.closest('.pr-box');if(!box||!editor.contains(box))return;event.preventDefault();cycle(box);changed?.();});
  editor.addEventListener('mousedown',event=>{if(event.target.closest('.pr-box'))event.preventDefault();});
  let continueFrom=null;
  editor.addEventListener('keydown',event=>{if(event.key!=='Enter'||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey)return;const sel=document.getSelection();if(!sel?.rangeCount||!editor.contains(sel.anchorNode))return;
   const block=blockOf(sel.anchorNode,editor),box=leading(block);if(!(box?.nodeType===1&&box.classList?.contains('pr-box')))return;
   if(blank(unmarked(ownText(block)))){event.preventDefault();let after=box.nextSibling;box.remove();while(after?.nodeType===3&&blank(after.data)){const gone=after;after=after.nextSibling;gone.remove();}if(!block.firstChild)block.append(document.createElement('br'));
    const r=document.createRange();r.selectNodeContents(block);r.collapse(true);sel.removeAllRanges();sel.addRange(r);changed?.();return;}
   continueFrom=block;});
  editor.addEventListener('input',event=>{if(continueFrom&&event.inputType==='insertParagraph'){const from=continueFrom;continueFrom=null;const sel=document.getSelection();const block=sel?.rangeCount?blockOf(sel.anchorNode,editor):null;
    if(block&&block!==editor&&block!==from&&!(leading(block)?.classList?.contains('pr-box'))){const box=document.createElement('span');dress(box,'open');const space=document.createTextNode('\u00a0');block.prepend(box,space);const r=document.createRange();r.setStart(space,1);r.collapse(true);sel.removeAllRanges();sel.addRange(r);}}
   else continueFrom=null;decorate(editor,{editable:true});});}
 /* Sets the square whose line has this fingerprint (the kernel's, of the text after the mark) to a state. True when one was found. */
 function setState(root,fingerprint,state){decorate(root);
  for(const box of root.querySelectorAll('.pr-box')){const text=unmarked(ownText(blockOf(box,root)));if(K().todoFingerprint(text)===fingerprint){if(box.dataset.state!==state)dress(box,state);return true;}}return false;}
 /* The same HTML with that square set; null when no line matches. */
 function setStateInHTML(html,fingerprint,state){const t=document.createElement('template');t.innerHTML=String(html||'');return setState(t.content,fingerprint,state)?t.innerHTML:null;}
 return Object.freeze({decorate,attach,cycle,setState,setStateInHTML,LABEL});
})();
