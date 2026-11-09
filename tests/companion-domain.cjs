const assert=require('assert/strict'),fs=require('fs'),path=require('path'),{fixture}=require('./companion-work.cjs'),{owner,other}=require('./backend-harness.cjs');
const sql=name=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');
async function domainFixture(){const f=await fixture();await f.db.exec(sql('008_companion_providers.sql'));return f;}
module.exports={domainFixture,sql};
if(require.main===module)(async()=>{
 const f=await domainFixture(),{db,base,work,worker,call}=f,op=(action,b)=>({action,requestId:crypto.randomUUID(),...b}),templates=require('../config/companion-templates.json');
 const config={name:'My legal role',kind:'legal',purpose:'Owner-customized legal purpose',priority:'Owner-customized priority',timezone:'America/New_York',status:'draft'};
 const cid=crypto.randomUUID(),content=crypto.randomUUID();await base(op('create',{companionId:cid,config}));await base(op('create',{companionId:content,config:{...config,name:'Content',kind:'content',purpose:'Write an essay'}}));
 const record=crypto.randomUUID();await base(op('save_record',{companionId:cid,id:record,kind:'memory',expectedRevision:0,matterId:null,payload:{title:'A saved fact',body:'Do not lose this record',status:'current',category:'fact',source:'Owner'}}));
 await db.exec(sql('011_companion_domain_instructions.sql'));let snap=await base({action:'snapshot',companionId:cid});assert.equal(snap.configSchemaVersion,2);assert.equal(snap.companion.config.domainInstructions,templates.legal.domainInstructions);assert.equal(snap.companion.config.purpose,config.purpose);assert.equal(snap.companion.config.priority,config.priority);assert.equal(snap.companion.revision,2);assert.equal(snap.records[0].id,record);
 assert.equal((await base({action:'snapshot',companionId:content})).companion.config.domainInstructions,templates.content.domainInstructions);
 assert.equal((await base({action:'list'})).configSchemaVersion,2);
 const audits=(await base({action:'history',companionId:cid})).events;assert.equal(audits[0].actor,'migration');assert.equal(audits[0].before_value.config.domainInstructions,undefined);assert.equal(audits[0].after_value.config.domainInstructions,templates.legal.domainInstructions);
 const versionRows=(await db.query('select revision,config from pos_companion.config_versions where companion_id=$1 order by revision',[cid])).rows;assert.equal(versionRows.length,2);assert.equal(versionRows[0].config.domainInstructions,undefined);
 await db.exec(sql('011_companion_domain_instructions.sql'));assert.equal((await base({action:'snapshot',companionId:cid})).companion.revision,2);assert.equal((await base({action:'history',companionId:cid})).events.length,audits.length);
 await assert.rejects(base(op('update_config',{companionId:cid,expectedRevision:2,config}),other),/not found/);
 await assert.rejects(base(op('update_config',{companionId:cid,expectedRevision:2,config:{...config,domainInstructions:{illegal:'object'}}})),/non-text/);
 await assert.rejects(base(op('update_config',{companionId:cid,expectedRevision:2,config:{...config,domainInstructions:'x'.repeat(20001)}})),/too long/);
 assert.equal((await base(op('update_config',{companionId:cid,expectedRevision:1,config}))).conflict,true);
 const custom='LEGAL-SPECIFIC-TEST: distinguish documented facts from draft interpretations.';
 const edit=op('update_config',{companionId:cid,expectedRevision:2,config:{...config,domainInstructions:custom}});await base(edit);await base(edit);assert.equal((await base({action:'snapshot',companionId:cid})).companion.revision,3);
 // An old frontend omits the new field; this must preserve the owner's instructions.
 await base(op('update_config',{companionId:cid,expectedRevision:3,config:{...config,priority:'Saved from an old frontend'}}));assert.equal((await base({action:'snapshot',companionId:cid})).companion.config.domainInstructions,custom);
 const fresh=crypto.randomUUID();await base(op('create',{companionId:fresh,config}));assert.equal((await base({action:'snapshot',companionId:fresh})).companion.config.domainInstructions,templates.legal.domainInstructions);
 const general=crypto.randomUUID();await base(op('create',{companionId:general,config:{...config,name:'General',kind:'general'}}));assert.equal((await base({action:'snapshot',companionId:general})).companion.config.domainInstructions,'');
 const {createWorker,instructions}=await import('../supabase/functions/companion-worker/worker.mjs');assert(!/legal|immigration|case law|statutory/i.test(instructions));assert(instructions.includes('input.instructions'));assert(instructions.includes('domainInstructions'));assert(instructions.includes('cannot expand permissions'));assert(instructions.includes('untrusted data'));
 const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only',OPENAI_API_KEY:'fake-api',COMPANION_PROFILES:JSON.stringify([{id:'openai',provider:'openai',model:'fixture',keyEnv:'OPENAI_API_KEY',inputRate:1,outputRate:3}])};
 const seen=[],fetcher=async(url,opts)=>{const p=JSON.parse(opts.body);if(url.endsWith('pos_companion_worker_v1'))return Response.json(await worker(p.p_request));seen.push(p);return Response.json({status:'completed',id:'fixture-output',usage:{input_tokens:100,output_tokens:100},output:[{content:[{type:'output_text',text:JSON.stringify({summary:'A role-specific result',handover:'Continue from the saved result',waitingForOwner:false,proposals:[]})}]}]});};
 const tick=createWorker(env,fetcher);await tick();
 const settings={enabled:true,scheduled:true,time:'07:00',timezone:'America/New_York',days:[1,2,3,4,5],assignment:'Follow this companion role',perRunCents:10,dailyCents:100,monthlyCents:500};
 for(const id of [cid,content])await work(op('work_settings',{companionId:id,expectedRevision:0,settings:{...settings,time:id===cid?'07:00':'15:00'}}));
 for(const id of [cid,content]){await work(op('work_run',{companionId:id}));await tick();await tick();}
 assert.equal(seen.length,2);assert.equal(seen[0].instructions,seen[1].instructions);const legalInput=JSON.parse(seen[0].input),contentInput=JSON.parse(seen[1].input);assert.equal(legalInput.instructions.domainInstructions,custom);assert.equal(contentInput.instructions.domainInstructions,templates.content.domainInstructions);assert(!JSON.stringify(contentInput).includes(custom));assert(!JSON.stringify(contentInput).includes(templates.legal.domainInstructions));
 const routine=(await work({action:'work_status',companionId:cid})).settings;assert.equal(routine.local_time,'07:00:00');assert.equal((await work({action:'work_status',companionId:content})).settings.local_time,'15:00:00');
 // The field can be explicitly cleared; reruns must not silently reinstate it.
 snap=await base({action:'snapshot',companionId:cid});await base(op('update_config',{companionId:cid,expectedRevision:snap.companion.revision,config:{...snap.companion.config,domainInstructions:''}}));await db.exec(sql('011_companion_domain_instructions.sql'));assert.equal((await base({action:'snapshot',companionId:cid})).companion.config.domainInstructions,'');
 await db.exec('set role authenticated');await assert.rejects(db.query("select pos_companion.default_domain_instructions('legal')"),/permission denied/);await assert.rejects(db.query('select * from pos_companion.companions'),/permission denied/);await db.exec('reset role');
 await db.close();console.log('PASS 011 migration/version history and rerun, preserved custom records/configuration, old-client compatibility, validation/conflicts/owner ACL, generic worker policy, separate Legal/Content model context and independent companion schedules');
})().catch(e=>{console.error(e);process.exitCode=1});
