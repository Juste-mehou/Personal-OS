/* Stage C: no background fetch/cache and no private notification previews. */
let stage2PushRegistration=null;
function stage2NotificationLink(){
 const p=new URLSearchParams(location.hash.slice(1)),id=p.get('companion'),run=p.get('run');
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 return uuid.test(id||'')&&(!run||uuid.test(run))?{companionId:id,runId:run||null}:null;
}
function stage2InitNotifications(){
 navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type!=='pos:notification-open')return;try{const u=new URL(event.data.url);if(u.origin===location.origin&&u.pathname===location.pathname){if(location.hash===u.hash)window.dispatchEvent(new HashChangeEvent('hashchange'));else location.hash=u.hash;}}catch{}});
 let handled=null;
 const open=()=>{const link=stage2NotificationLink();if(!link||!stage2Sync?.transport.session||document.querySelector('.cp-shell')||handled===location.hash)return;handled=location.hash;stage2OpenCompanions(link);};
 window.addEventListener('hashchange',()=>{handled=null;open();});setInterval(open,1500);open();
}
async function stage2PreparePush(){
 if(!isSecureContext||!navigator.serviceWorker||!('PushManager' in window)||!('Notification' in window))throw Error('Push is unavailable here. On iPhone, add Personal OS to the Home Screen, then open that app. Email remains available.');
 stage2PushRegistration=await navigator.serviceWorker.register(new URL('./companion-service-worker.js',location.href),{scope:'./',updateViaCache:'none'});
 await navigator.serviceWorker.ready;return stage2PushRegistration;
}
function stage2PushKey(base64){const value=atob(base64.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(value,c=>c.charCodeAt(0));}
