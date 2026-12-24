/* Cards: the Anki part of Personal OS as an app of its own, for someone who has only cards (docs/CARDS.md).
   The same source files as the OS (the scheduler, the Anki screen, voice, storage and sync), with this small
   frame in place of the schedule, Spirit and the companions, none of which is in the page.

   What the storage needs to know about the data, which in the OS comes from the compiled bundle: here there is one
   collection, 'anki-v1', whose every key is one record. The records are byte for byte what the OS writes
   (tests/cards-browser.cjs compares them), so a cards account could later become a full one. */
const CARDS_KEY='anki-v1';
const cardsHooks={
 sanitize:data=>({snapshot:{[CARDS_KEY]:data?.[CARDS_KEY]||{}}}),
 records:(data,workspaceId)=>Object.entries(data?.[CARDS_KEY]||{}).map(([k,v])=>({workspaceId,entityType:'ankiRecord',id:'legacy:'+CARDS_KEY+':'+k,schemaVersion:1,scope:'account',source:{key:CARDS_KEY,path:[k]},payload:structuredClone(v)})),
 scope:key=>key===CARDS_KEY?'account':'derived',
 validate(data){const c=data[CARDS_KEY];if(c!=null&&(typeof c!=='object'||Array.isArray(c)))throw Error('The cards could not be read.');},
 validateTransition(){},
 equivalent:(a,b)=>GraphCodec.equal(a[CARDS_KEY]||{},b[CARDS_KEY]||{}),
 onBlocked(){document.getElementById('cards-status').textContent='Close this page\'s other tabs to finish opening.';}
};
let stage2Repository=null,stage2Workspaces=null,stage2Sync=null;
/* The sound context and the timer volume src/audio.js shares with the OS's bundle. */
let sn=null,cn=1;
