const C = "picode-v1797417576";
const ASSETS = ['./', './index.html', './mqtt.min.js', './hybrid.js?v=1797412913', './qrcode.min.js', './manifest.json'];

self.addEventListener("install", e => {
    self.skipWaiting();
    e.waitUntil(caches.open(C).then(c => Promise.allSettled(ASSETS.map(u => c.add(u)))));
});

self.addEventListener("activate", e => {
    e.waitUntil(
        caches.keys()
            .then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("notificationclick", e => {
    e.notification.close();
    e.waitUntil(
        clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
            for (const c of list) { if ("focus" in c) return c.focus(); }
            if (clients.openWindow) return clients.openWindow("./");
        })
    );
});

self.addEventListener("fetch", e => {
    if (e.request.method !== "GET" || !e.request.url.startsWith("http")) return;
    e.respondWith(
        fetch(e.request)
            .then(res => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(C).then(c => c.put(e.request, copy));
                }
                return res;
            })
            .catch(() => caches.match(e.request))
    );
});
