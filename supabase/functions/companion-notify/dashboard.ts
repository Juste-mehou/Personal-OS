// @ts-nocheck
import * as packageModule from "npm:web-push@3.6.7";
// Delivery core: credentials and destinations never come from model output.
export function pushEndpointOK(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&value.length<=4096&&(u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||/^(?:[a-z0-9-]+\.)*push\.apple\.com$/.test(u.hostname));}catch{return false;}
}
export function notificationURL(base,job){
 const u=new URL(base);if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search)throw Error('APP_URL_INVALID');
 u.hash=new URLSearchParams({companion:job.companionId,...(job.runId?{run:job.runId}:{})}).toString();return u.href;
}
export function createNotifier(env,fetcher=fetch,webpush=null){
 const headers={'content-type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY};
 async function rpc(body){const r=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/pos_companion_notify_worker_v1',{method:'POST',headers,body:JSON.stringify({p_request:body}),redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('NOTICE_RPC_'+r.status);return r.json();}
 return async()=>{
  let error=null,baseOK=false;try{notificationURL(env.COMPANION_APP_URL,{companionId:'test'});baseOK=true;}catch{error='Set COMPANION_APP_URL to the exact HTTPS app HTML URL.';}
  const emailReady=!!(baseOK&&env.RESEND_API_KEY&&env.COMPANION_EMAIL_FROM&&!/[\r\n]/.test(env.COMPANION_EMAIL_FROM));
  const pushReady=!!(baseOK&&webpush&&/^[A-Za-z0-9_-]{87}$/.test(env.COMPANION_VAPID_PUBLIC||'')&&env.COMPANION_VAPID_PRIVATE&&/^mailto:[^\s@]+@[^\s@]+$/.test(env.COMPANION_VAPID_SUBJECT||''));
  await rpc({action:'dispatch',emailReady,pushReady,vapidPublic:pushReady?env.COMPANION_VAPID_PUBLIC:null,error});
  // One delivery per tick; each external attempt is bounded. No AI regeneration.
  let processed=0;
  for(let i=0;i<1;i++){
   const {job}=await rpc({action:'claim'});if(!job)break;
   const settle=(outcome,code=null,providerId=null)=>rpc({action:'settle',id:job.id,lease:job.lease,outcome,error:code,providerId});
   let prepared=false;
   try{
    const url=notificationURL(env.COMPANION_APP_URL,job),subject=job.kind==='test'?'Personal OS · notification test':'Personal OS · companion update';
    const text=job.kind==='test'?'Your notification connection is working. Open Personal OS to check the delivery history.':'Your companion has an update. Open Personal OS to read the briefing and any questions. Details stay inside your signed-in app.';
    if(job.channel==='email'){
     // Resolve only the notification owner's current, confirmed Supabase login email.
     const account=await fetcher(env.SUPABASE_URL+'/auth/v1/admin/users/'+encodeURIComponent(job.ownerId),{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
     if(!account.ok){await settle(account.status>=500?'retry':'failed','ACCOUNT_LOOKUP_'+account.status);continue;}
     const user=await account.json();if(user.id!==job.ownerId||!user.email||!user.email_confirmed_at||user.banned_until&&new Date(user.banned_until)>new Date()){await settle('failed','OWNER_EMAIL_NOT_VERIFIED_OR_ACCOUNT_DISABLED');continue;}
     const ready=await rpc({action:'prepare',id:job.id,lease:job.lease,email:user.email});if(!ready.send)continue;prepared=true;
     const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+env.RESEND_API_KEY,'Idempotency-Key':'personal-os-notice/'+job.id},body:JSON.stringify({from:env.COMPANION_EMAIL_FROM,to:[user.email],subject,text:text+'\n\n'+url}),redirect:'error',signal:AbortSignal.timeout(12000)});
     if(response.ok){const data=await response.json();await settle('accepted',null,data.id);}
     else if([408,429].includes(response.status)||response.status>=500)await settle('retry','EMAIL_HTTP_'+response.status);
     else await settle('failed','EMAIL_HTTP_'+response.status);
    }else{
     if(!pushEndpointOK(job.subscription?.endpoint)){await settle('failed','PUSH_ENDPOINT_REJECTED');continue;}
     const ready=await rpc({action:'prepare',id:job.id,lease:job.lease});if(!ready.send)continue;prepared=true;
     const details=webpush.generateRequestDetails(job.subscription,JSON.stringify({title:subject,body:text,url,tag:'pos-'+job.id}),{TTL:3600,urgency:'normal',vapidDetails:{subject:env.COMPANION_VAPID_SUBJECT,publicKey:env.COMPANION_VAPID_PUBLIC,privateKey:env.COMPANION_VAPID_PRIVATE}});
     if(details.endpoint!==job.subscription.endpoint)throw Error('PUSH_ENDPOINT_REJECTED');
     const response=await fetcher(details.endpoint,{method:details.method,headers:details.headers,body:details.body,redirect:'error',signal:AbortSignal.timeout(12000)});
     if(response.ok)await settle('accepted');
     else if([404,410].includes(response.status))await settle('expired','PUSH_SUBSCRIPTION_EXPIRED');
     else if(response.status===429)await settle('retry','PUSH_RATE_LIMITED');
     else if(response.status>=500||response.status===408)await settle('unknown','PUSH_ACCEPTANCE_UNCERTAIN');
     else await settle('failed','PUSH_HTTP_'+response.status);
    }
   }catch{
    // Push has no provider idempotency key. After possible acceptance, never blind replay.
    await settle(job.channel==='email'||!prepared?'retry':'unknown','DELIVERY_INTERRUPTED_OR_INVALID_RESPONSE').catch(()=>{});
   }processed++;
  }
  return {emailReady,pushReady,processed};
 };
}
export function createNotifyHandler(env,fetcher=fetch,webpush=null){const tick=createNotifier(env,fetcher,webpush);return async request=>{
 if(request.method!=='POST')return new Response('Method not allowed',{status:405});
 const token=request.headers.get('x-companion-notify-token')||'',secret=env.COMPANION_NOTIFY_TOKEN||'';let mismatch=token.length^secret.length;
 for(let i=0;i<Math.max(token.length,secret.length);i++)mismatch|=(token.charCodeAt(i)||0)^(secret.charCodeAt(i)||0);
 if(secret.length<32||token.length>256||mismatch)return new Response('Unauthorized',{status:401});
 try{return Response.json(await tick());}catch{return Response.json({error:'Notification worker unavailable. Check setup and Notifications in the app.'},{status:503});}
};}

const webpush=packageModule.default||packageModule;
Deno.serve(createNotifyHandler(Deno.env.toObject(),fetch,webpush));
