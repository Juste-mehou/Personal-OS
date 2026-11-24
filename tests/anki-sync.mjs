// Migration 046: the server accepts Anki records in 'anki-v1' and refuses malformed ones.
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();await migrate(db,{log:()=>{}});
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);if(!ok||process.env.VERBOSE)console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const row=(id,payload)=>JSON.stringify({id:'legacy:anki-v1:'+id,entityType:'ankiRecord',scope:'account',schemaVersion:'1',locator:{collection:'anki-v1',path:[id],array:false},payload});
const tryRow=async(id,payload)=>{try{await db.query("select pos_private.validate_row($1::jsonb,null,false)",[row(id,payload)]);return null;}catch(e){return e.message;}};
check('a card record is accepted',await tryRow('card:1580723042875',{noteId:'n',ord:1,deckId:'1',type:2,queue:2,due:2489,ivl:647,factor:1800,reps:22,lapses:2,left:0,history:[[1,3,1,1,2500,100,1]]})===null,await tryRow('card:1580723042875',{noteId:'n'}));
check('note, deck, preset and meta records are accepted',[await tryRow('note:1',{text:'a {{c1::b}}'}),await tryRow('deck:1',{name:'Default'}),await tryRow('preset:1',{learnSteps:[1,10]}),await tryRow('meta',{crt:1})].every(x=>x===null));
check('an unknown kind is refused',/Invalid Anki record/.test(await tryRow('revlog:1',{})||''));
check('a non-object payload is refused',/Invalid Anki record/.test(await tryRow('card:1',[1,2])||''));
check('an oversized record is refused',/Invalid Anki record/.test(await tryRow('card:1',{history:Array.from({length:40000},(_,i)=>[i,3,1,1,2500,100,1])})||''));
const failed=results.filter(x=>!x).length;console.log((failed?'FAIL ':'PASS ')+'anki-sync: '+(results.length-failed)+'/'+results.length);if(failed)process.exit(1);
