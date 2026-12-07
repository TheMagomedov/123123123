// The offline document never shows device state or queues commands.
const cached = "kaplya-offline-v1";
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(cached).then(async cache=>{
    await cache.addAll(["/offline.html","/assets/icon-192.png"]);
    await self.skipWaiting();
  }));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys())if(name.startsWith("kaplya-offline-") && name!==cached)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event=>{
  const request=event.request;
  if(request.method!=="GET" || request.mode!=="navigate" || new URL(request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(request).catch(async()=>await caches.match("/offline.html")||Response.error()));
});
