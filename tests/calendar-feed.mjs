// The calendar-feed function (supabase/functions/calendar-feed/feed.mjs) with a stand-in network,
// and the owner check of migration 028 in a real (PGlite) database.
import {createFeedHandler,checkAddress} from '../supabase/functions/calendar-feed/feed.mjs';
import {emptyDatabase,migrate} from './support/supabase-db.mjs';
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const ICS='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
const net=(routes)=>async(url,init={})=>{const r=routes[String(url).split('?')[0]];if(!r)throw Error('no route '+url);return typeof r==='function'?r(url,init):r;};
const res=(status,body,headers={})=>new Response(body,{status,headers});
const owner=(yes)=>async()=>new Response(JSON.stringify(yes),{status:200,headers:{'Content-Type':'application/json'}});
const env={SUPABASE_URL:'https://proj.supabase.co',SUPABASE_ANON_KEY:'anon'};
const call=async(handler,{url='https://calendar.google.com/a/basic.ics',auth='Bearer token',method='POST'}={})=>{const r=await handler(new Request('https://proj.supabase.co/functions/v1/calendar-feed',{method,headers:{origin:'https://os.jmsquared.work',...(auth?{authorization:auth}:{}),apikey:'anon','content-type':'application/json'},...(method==='POST'?{body:JSON.stringify({url})}:{})}));return {status:r.status,body:r.status===204?null:await r.json(),cors:r.headers.get('access-control-allow-origin')};};
const base={'https://proj.supabase.co/rest/v1/rpc/pos_calendar_owner':owner(true),'https://calendar.google.com/a/basic.ics':()=>res(200,ICS)};

let r=await call(createFeedHandler(env,net(base)));
check('the owner gets the calendar text',r.status===200&&r.body.ics===ICS&&r.cors==='https://os.jmsquared.work',JSON.stringify(r));
r=await call(createFeedHandler(env,net(base)),{method:'OPTIONS'});check('the browser\'s preflight is answered',r.status===204&&r.cors==='https://os.jmsquared.work');
r=await call(createFeedHandler(env,net(base)),{auth:null});check('without a session: refused',r.status===401);
r=await call(createFeedHandler(env,net({...base,'https://proj.supabase.co/rest/v1/rpc/pos_calendar_owner':owner(false)})));check('an account that is not the owner: refused',r.status===403);
for(const [u,why] of [['http://calendar.google.com/x.ics','plain http'],['https://127.0.0.1/x.ics','an IP address'],['https://localhost/x.ics','localhost'],['https://[::1]/x.ics','an IPv6 address'],['https://user:pw@cal.example.com/x.ics','a password in the address']]){
 r=await call(createFeedHandler(env,net(base)),{url:u});check('refused: '+why,r.status===400,JSON.stringify(r.body));}
check('webcal: addresses are read as https',checkAddress('webcal://p01-caldav.icloud.com/published/2/abc').url==='https://p01-caldav.icloud.com/published/2/abc');
r=await call(createFeedHandler(env,net({...base,'https://calendar.google.com/a/basic.ics':()=>res(302,'',{location:'http://169.254.169.254/latest'})})));
check('a redirect to an internal address is refused',r.status===502,JSON.stringify(r.body));
r=await call(createFeedHandler(env,net({...base,'https://calendar.google.com/a/basic.ics':()=>res(302,'',{location:'https://calendar.google.com/b.ics'}),'https://calendar.google.com/b.ics':()=>res(200,ICS)})));
check('an ordinary redirect is followed',r.status===200);
r=await call(createFeedHandler(env,net({...base,'https://calendar.google.com/a/basic.ics':()=>res(200,'<html>Google Calendar</html>')})));
check('a web page instead of a calendar is explained',r.status===422&&/private iCal address/.test(r.body.error));
r=await call(createFeedHandler(env,net({...base,'https://calendar.google.com/a/basic.ics':()=>res(404,'')})));
check('a wrong or reset address is explained',r.status===502&&/secret addresses change when reset/.test(r.body.error));
r=await call(createFeedHandler(env,net({...base,'https://calendar.google.com/a/basic.ics':()=>res(200,'BEGIN:VCALENDAR\n'+'x'.repeat(6*1024*1024))})));
check('a calendar over 5 MB is refused',r.status===413);

const db=await emptyDatabase();await migrate(db);
await db.exec(`insert into auth.users values('11111111-1111-4111-8111-111111111111','o@example.com'),('22222222-2222-4222-8222-222222222222','x@example.com');insert into pos_private.owner_access values('11111111-1111-4111-8111-111111111111');`);
const as=async(sub,role)=>{await db.exec(`set request.jwt.claim.sub='${sub}';set role ${role}`);try{return (await db.query('select public.pos_calendar_owner() ok')).rows[0].ok;}catch(e){return e.message;}finally{await db.exec('reset role;reset request.jwt.claim.sub');}};
check('owner check: the owner is the owner; another account is not; signed-out is refused',await as('11111111-1111-4111-8111-111111111111','authenticated')===true&&await as('22222222-2222-4222-8222-222222222222','authenticated')===false&&/permission denied/.test(await as('','anon')));
await db.close();
if(results.some(x=>!x)){console.error('FAIL calendar feed');process.exit(1);}console.log('PASS calendar feed');
