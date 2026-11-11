import assert from 'node:assert/strict';
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const db=await emptyDatabase();const result=await migrate(db);if(result.failed)throw result.error;
const owner='11111111-1111-4111-8111-111111111111',cid='22222222-2222-4222-8222-222222222222',run='33333333-3333-4333-8333-333333333333';
await db.exec(`insert into auth.users values('${owner}','test@example.com');insert into pos_private.owner_access values('${owner}');insert into pos_companion.companions(owner_id,id,config) values('${owner}','${cid}','{"name":"Legal","status":"draft"}');select set_config('request.jwt.claim.sub','${owner}',false);`);
const call=async p=>(await db.query('select public.pos_companion_plan_v1($1::jsonb) as value',[JSON.stringify({protocolVersion:'1',companionId:cid,...p})])).rows[0].value;
let saved=await call({action:'plan_get'});
const roots=structuredClone(saved.document.roots),text='A'.repeat(13000);
await db.query("insert into pos_companion.runs(id,owner_id,companion_id,trigger_key,state,activity_id,checkpoint) values($1,$2,$3,'fixture','completed','entry1',$4::jsonb)",[run,owner,cid,JSON.stringify({document:{title:'Ledger',markdown:text}})]);
let d={...saved.document,questions:[],products:[{id:'p1',title:'Ledger',currentVersionId:'v1',readyVersionId:''}],productVersions:[{id:'v1',productId:'p1',title:'Draft',stage:'draft',content:text.slice(0,12000),changes:'',openIssues:'',sourceRunId:run+':document',sourceActivityId:'entry1'}]};
const request={action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:0,document:d};
saved=await call(request);assert.equal(saved.document.productVersions[0].content,text);assert.deepEqual(saved.document.roots,roots);assert.equal((await call(request)).revision,saved.revision,'retry is idempotent');
d=structuredClone(saved.document);d.products[0].readyVersionId='v1';saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:d});
d=structuredClone(saved.document);d.productVersions.push({id:'v2',productId:'p1',title:'Owner draft',stage:'draft',content:'New draft',changes:'',openIssues:''});d.products[0].currentVersionId='v2';saved=await call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:d});assert.equal(saved.document.products[0].readyVersionId,'');
for(const alter of [d=>d.productVersions[0].content='edited history',d=>d.productVersions.push({...d.productVersions[0],id:'duplicate'}),d=>d.productVersions.push({...d.productVersions[0],id:'forged',sourceRunId:'44444444-4444-4444-8444-444444444444:document'} )]){d=structuredClone(saved.document);alter(d);await assert.rejects(call({action:'plan_save',requestId:crypto.randomUUID(),expectedRevision:saved.revision,document:d}));}
console.log('PASS generated documents: full text, run provenance, duplicate protection, immutable history, readiness reset, taxonomy preservation, idempotency');await db.close();
