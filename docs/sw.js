const C="picode-1796837474";self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(["./","./index.html","./manifest.json"])))});self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k))))));self.addEventListener("fetch",e=>e.respondWith(fetch(e.request).catch(()=>caches.match(e.request))));

// v1797045263
// v1797047831
// v1797048103
// v1797049892
// v1797051788
// v1797057512
// v1797062153
// v1797066182
// v1797067030
// v1797068162
// v1797068445
// v1797069340
// v1797072020
// v1797077115
// v1797078982
// v1797079691
