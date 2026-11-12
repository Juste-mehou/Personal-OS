// Flex processing (worker drive-2, migration 039). Every OpenAI profile also comes as "<id>-flex";
// its requests ask for service_tier "flex"; a request OpenAI processed at Flex is charged half; one
// turned away as busy (429, 503), not offered for the model (400) or slower than 60 seconds is sent
// once more at standard processing and charged in full; Flex is refused for other providers.
import assert from 'node:assert/strict';
import {profileRegistry,callModel,nextSchema,briefSchema,activitySchema} from '../supabase/functions/companion-worker/worker.mjs';
const env=profiles=>({SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'k',OPENAI_API_KEY:'sk',COMPANION_PROFILES:JSON.stringify(profiles)});
const base={id:'openai',provider:'openai',model:'gpt-6-luna',keyEnv:'OPENAI_API_KEY',inputRate:1,outputRate:4};
const reg=profileRegistry(env([base]));assert.deepEqual(Object.keys(reg),['cloud.openai','cloud.openai-flex']);
const flex=reg['cloud.openai-flex'];assert.equal(flex.serviceTier,'flex');assert.equal(flex.model,'gpt-6-luna');assert.equal(flex.reservationCents,reg['cloud.openai'].reservationCents,'reserved as standard, since it may fall back');
assert.throws(()=>profileRegistry(env([{...base,provider:'claude',serviceTier:'flex'}])),/INVALID_PROFILE/);
assert.deepEqual(Object.keys(profileRegistry(env([base,{...base,id:'openai-flex',model:'other'}]))),['cloud.openai','cloud.openai-flex'],'an id already taken is not replaced');
const out={summary:'Checked.',handover:'',waitingForOwner:false,proposals:[],questions:[],document:{title:'',markdown:''},followUp:{needed:false,note:'',minutes:0},taskDraft:{note:'',doneWhen:'',minutes:0},found:{newInformation:false,what:''}};
const reply=tier=>({ok:true,status:200,json:async()=>({id:'resp',status:'completed',service_tier:tier,output:[{content:[{type:'output_text',text:JSON.stringify(out)}]}],usage:{input_tokens:60000,output_tokens:1000}})});
const input={mode:'activity',instructions:{},activity:{entry:{id:'a',note:'Check.'}}};
/* Processed at Flex: half price. */
{const bodies=[];const r=await callModel(flex,input,async(u,o)=>{bodies.push(JSON.parse(o.body));return reply('flex');});
 assert.equal(bodies.length,1);assert.equal(bodies[0].service_tier,'flex');assert.equal(r.usage.service_tier,'flex');
 assert.equal(r.chargedCents,4);}
/* Busy: sent once more at standard, charged in full. */
for(const status of [429,503,400]){const bodies=[];const r=await callModel(flex,input,async(u,o)=>{bodies.push(JSON.parse(o.body));return bodies.length===1?{ok:false,status,json:async()=>({})}:reply('default');});
 assert.deepEqual(bodies.map(b=>b.service_tier),['flex',undefined],'retried without Flex after '+status);assert.equal(r.usage.flex_fell_back,true);assert.equal(r.usage.service_tier,'standard');
 assert.equal(r.chargedCents,7);}
/* Too slow: the same. */
{const bodies=[];const r=await callModel(flex,input,async(u,o)=>{bodies.push(JSON.parse(o.body));if(bodies.length===1){const e=new Error('timeout');e.name='TimeoutError';throw e;}return reply('default');});
 assert.equal(bodies.length,2);assert.equal(r.usage.flex_fell_back,true);}
/* Other errors are not retried; standard profiles never ask for Flex. */
await assert.rejects(callModel(flex,input,async()=>({ok:false,status:401,json:async()=>({})})),/MODEL_HTTP_401/);
{const bodies=[];await callModel(reg['cloud.openai'],input,async(u,o)=>{bodies.push(JSON.parse(o.body));return reply('default');});assert.equal(bodies[0].service_tier,undefined);}
/* The drive's modes use their own output formats. */
{const seen=[];for(const mode of ['next','brief']){await callModel(reg['cloud.openai'],{mode,instructions:{}},async(u,o)=>{const b=JSON.parse(o.body);seen.push([mode,Object.keys(b.text.format.schema.properties).at(-1),b.tools]);
  return {ok:true,status:200,json:async()=>({id:'r',status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(mode==='next'?{summary:'',handover:'',waitingForOwner:false,proposals:[],next:{tasks:[],questions:[],reached:[],briefProposals:[],waiting:{questionIds:[],considered:''},reflection:''}}:{summary:'',handover:'',waitingForOwner:false,proposals:[],brief:{role:'r',mayDoAlone:'',neverWithout:'',objectives:[],duties:[]}})}]}],usage:{input_tokens:10,output_tokens:10}})};});}
 assert.deepEqual(seen,[['next','next',undefined],['brief','brief',undefined]],'own formats; no web lookup when planning');
 assert.ok(nextSchema&&briefSchema&&activitySchema.properties.found);}
console.log('PASS Flex: each OpenAI profile has a Flex variant; Flex replies charged half; busy, unsupported or slow Flex falls back once to standard, charged in full; other errors not retried; next-step and Brief runs use their formats without web lookup');
