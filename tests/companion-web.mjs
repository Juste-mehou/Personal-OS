// Web lookup in the companion worker (v0.9.39): a profile with webSearch:{maxCalls} adds the
// provider's search tool to entry work only (not planning drafts), tells the model web pages are
// information and not instructions, writes the sources it read under the summary itself, charges
// each search and raises the reservation to cover it; a provider without an adapter is refused.
import assert from 'node:assert/strict';
import {profileRegistry,callModel,withSources,costCents,webInstructions,WORKER_VERSION,activitySchema,askAndWrite,fitOutput} from '../supabase/functions/companion-worker/worker.mjs';
const env=(profiles)=>({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'k',OPENAI_API_KEY:'sk',COMPANION_PROFILES:JSON.stringify(profiles)});
const base={id:'openai',provider:'openai',model:'gpt-fixture',keyEnv:'OPENAI_API_KEY',inputRate:1,outputRate:4};
const plain=profileRegistry(env([base]))['cloud.openai'],web=profileRegistry(env([{...base,id:'web',webSearch:{maxCalls:3}}]))['cloud.web'];
assert.equal(plain.webCalls,0);assert.equal(web.webCalls,3);assert.equal(web.webCeiling,5);assert.equal(web.inputBound,80000+5*25000);
assert.equal(web.reservationCents,Math.ceil((205000*1+1600*4)/10000)+5,'reservation covers the searches, two spare ones, and their text');
{const r=profileRegistry(env([{...base,provider:'claude',keyEnv:'OPENAI_API_KEY',webSearch:{maxCalls:2}}])),p=Object.values(r)[0];assert.equal(p.webCalls,0);assert.match(r.warnings[0],/has no web lookup yet/);}
/* A web setting never stops the worker: unreadable turns web lookup off with a warning; strings and quotes are read; above 5 is 5. */
{const calls=v=>Object.values(profileRegistry(env([{...base,webSearch:{maxCalls:v}}])))[0].webCalls;assert.equal(calls(9),5);assert.equal(calls('2'),2);assert.equal(calls(' 3 '),3);assert.equal(calls('"2"'),2);assert.equal(calls('two'),0);assert.equal(calls(0),0);
 const r=profileRegistry(env([{...base,webSearch:{maxCalls:'two'}}]));assert.match(r.warnings[0],/must be a whole number from 1 to 5 \(it is "two"\)/);}
const defaults=profileRegistry({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'k',OPENAI_API_KEY:'sk',COMPANION_MODEL:'m',COMPANION_INPUT_USD_PER_MILLION:'1',COMPANION_OUTPUT_USD_PER_MILLION:'4',COMPANION_WEB_SEARCH_MAX_CALLS:'2'})['cloud.openai'];assert.equal(defaults.webCalls,2,'single-profile setup turns it on with one setting');
// The same secret applies to COMPANION_PROFILES entries that support it and do not set it themselves.
const mixed=profileRegistry({...env([base,{...base,id:'own',webSearch:{maxCalls:1}},{id:'claude',provider:'claude',model:'c',keyEnv:'OPENAI_API_KEY',inputRate:1,outputRate:1}]),COMPANION_WEB_SEARCH_MAX_CALLS:'3'});
assert.deepEqual(Object.values(mixed).map(p=>[p.id,p.webCalls]),[['cloud.openai',3],['cloud.openai-flex',3],['cloud.own',1],['cloud.own-flex',1],['cloud.claude',0]],'each OpenAI profile also comes as a Flex variant (039)');
const output={summary:'Processing times checked.',handover:'Compare with the receipt date.',waitingForOwner:false,proposals:[],questions:[],document:{title:'',markdown:''},followUp:{needed:false,note:'',minutes:0},taskDraft:{note:'',doneWhen:'',minutes:0}};
const reply={id:'resp_1',status:'completed',usage:{input_tokens:30000,output_tokens:500},output:[
 {type:'web_search_call',status:'completed',action:{type:'search',query:'I-140 processing times',sources:[{type:'url',url:'https://egov.uscis.gov/processing-times/'},{type:'url',url:'https://www.uscis.gov/i-140'}]}},
 {type:'message',content:[{type:'output_text',text:JSON.stringify(output),annotations:[{type:'url_citation',url:'https://www.uscis.gov/i-140',title:'I-140, Immigrant Petition for Alien Workers'}]}]}]};
const sent=[];const fetcher=async(url,opts)=>{sent.push(JSON.parse(opts.body));return new Response(JSON.stringify(reply),{status:200,headers:{'content-type':'application/json'}});};
const activity={mode:'activity',activity:{entry:{id:'a',title:'Evidence'}}};
const r=await callModel(web,activity,fetcher),b=sent[0];
assert.deepEqual(b.tools,[{type:'web_search'}]);assert.equal(b.max_tool_calls,3);assert.deepEqual(b.include,['web_search_call.action.sources']);assert(b.instructions.endsWith(webInstructions));assert(!b.instructions.includes('You have no web'),'the base line no longer denies the tool');assert(b.instructions.includes('You have a web search tool and no messaging tools.'));
assert.equal(b.text.format.type,'json_schema','the structured reply is kept');
// Entry work can ask up to three questions and return one Markdown document (strict schema, all fields required).
assert.deepEqual(b.text.format.schema.required,['summary','handover','waitingForOwner','proposals','questions','document','followUp','taskDraft','found']);assert(b.instructions.includes('Draft this task:'),'drafting instructions present');assert.deepEqual(b.text.format.schema,activitySchema);
assert.equal(activitySchema.properties.questions.maxItems,3);assert.deepEqual(activitySchema.properties.questions.items.required,['question','why','canInvestigate']);assert(b.instructions.includes(askAndWrite.trim().slice(0,60)));
const big=fitOutput({...output,summary:'s',document:{title:'T',markdown:('| a | b |\n|---|---|\n'+'| x | y |\n'.repeat(4000))}});assert(new TextEncoder().encode(JSON.stringify(big)).length<=19000);assert.match(big.document.markdown,/Shortened to fit/);
assert.equal(fitOutput(output),output,'small output untouched');
assert.match(r.output.summary,/^Processing times checked\.\n\nRead on the web \(\d{4}-\d{2}-\d{2}, 1 search\):\n- I-140, Immigrant Petition for Alien Workers — https:\/\/www\.uscis\.gov\/i-140\n- https:\/\/egov\.uscis\.gov\/processing-times\/$/);
assert.equal(r.usage.web_search_calls,1);assert.equal(r.chargedCents,Math.ceil((30000*1+500*4)/10000)+1);
// Planning drafts never search; profiles without webSearch never search.
await callModel(web,{mode:'tomorrowDraft'},async(u,o)=>{sent.push(JSON.parse(o.body));return new Response(JSON.stringify({...reply,output:[reply.output[1]]}),{status:200});}).catch(()=>{});
assert.equal(sent[1].tools,undefined);
await callModel(plain,activity,async(u,o)=>{sent.push(JSON.parse(o.body));return new Response(JSON.stringify({...reply,output:[reply.output[1]]}),{status:200});});
assert.equal(sent[2].tools,undefined);
// More searches than allowed is refused; the sources block never breaks the output limits.
{const r=await callModel({...web,webCalls:1,webCeiling:3},activity,async()=>new Response(JSON.stringify({...reply,output:[reply.output[0],reply.output[0],reply.output[1]]}),{status:200}));assert.equal(r.usage.web_search_calls,2,'one search past the ask is kept and charged');}
await assert.rejects(callModel({...web,webCalls:1,webCeiling:1},activity,async()=>new Response(JSON.stringify({...reply,output:[reply.output[0],reply.output[0],reply.output[1]]}),{status:200})),/INVALID_OR_EXCESS_USAGE/);
assert.throws(()=>costCents({input_tokens:30000,output_tokens:10},plain,1),/INVALID_OR_EXCESS_USAGE/);
const long=withSources({...output,summary:'x'.repeat(7990)},{calls:1,sources:[{url:'https://a.example/'+'p'.repeat(200)}]});assert.equal(long.summary.length,7990,'no room, no block');
assert.equal(WORKER_VERSION,'answer-1');
console.log('PASS companion web lookup: per-profile switch and limit, entry work only, sources written under the summary by the worker, each search charged and reserved, unsupported providers refused');
{const base={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'k',OPENAI_API_KEY:'sk',COMPANION_MODEL:'gpt-test',COMPANION_INPUT_USD_PER_MILLION:'1',COMPANION_OUTPUT_USD_PER_MILLION:'2'};
 for(const [v,n] of [['2',2],['"2"',2],[' 3',3],['two',0],['9',5]])assert.equal(profileRegistry({...base,COMPANION_WEB_SEARCH_MAX_CALLS:v})['cloud.openai'].webCalls,n,v);
 console.log('PASS COMPANION_WEB_SEARCH_MAX_CALLS is read leniently ("2", quoted, spaced); an unreadable value turns web lookup off with a warning instead of stopping the worker');}

