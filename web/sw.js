const CACHE="closette-v1-20261226-140";
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(["./","./index.html","./style.css","./app.js","./manifest.json","./icon.png","./version.json","./avatar.js","./worn-scan.js","./catalog.js","./avatar-preview.jpg","./avatar-male.jpg","./avatar-neutral.jpg","./pose-front.jpg","./pose-left.jpg","./pose-back.jpg","./pose-right.jpg"]))));
self.addEventListener("message",e=>{if(e.data?.type==="SKIP_WAITING")self.skipWaiting()});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||!e.request.url.startsWith(self.location.origin)||e.request.url.includes("version.json?check="))return;e.respondWith(fetch(e.request).catch(()=>caches.match(e.request).then(r=>r|| (e.request.mode==="navigate"?caches.match("./index.html"):Response.error()))))});
