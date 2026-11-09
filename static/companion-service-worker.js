/* Notification-only service worker. Deliberately no fetch handler or app/data cache. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
function safeAppURL(value){
 const base=new URL(self.registration.scope),url=new URL(value||'index.html',base);
 if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname)||!(url.pathname===base.pathname||url.pathname.endsWith('/index.html')||url.pathname.endsWith('/Personal_OS_Stage2B.html')))return new URL('index.html',base).href;
 url.search='';const p=new URLSearchParams(url.hash.slice(1));const clean=new URLSearchParams();
 for(const key of ['companion','run'])if(/^[a-f0-9-]{36}$/i.test(p.get(key)||''))clean.set(key,p.get(key));url.hash=clean.toString();return url.href;
}
self.addEventListener('push',event=>{
 let p={};try{p=event.data?.json()||{};}catch{}
 let url;try{url=safeAppURL(p.url);}catch{url=safeAppURL();}
 // Do not trust a sender-supplied preview to contain private-safe text.
 event.waitUntil(self.registration.showNotification('Personal OS',{
  body:'Your companion has an update. Open Personal OS to read it.',tag:typeof p.tag==='string'?p.tag.slice(0,100):'personal-os-update',
  icon:new URL('icons/icon-192.png',self.registration.scope).href,data:{url}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.waitUntil((async()=>{
  const url=safeAppURL(event.notification.data?.url),windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const win of windows){const current=new URL(win.url);if(current.origin===new URL(url).origin&&current.pathname===new URL(url).pathname){win.postMessage({type:'pos:notification-open',url});await win.focus();return;}}
  await self.clients.openWindow(url);
 })());
});
