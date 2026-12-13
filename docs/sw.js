const C = "picode-v1797169640";
const ASSETS = ['./', './index.html', './mqtt.min.js', './hybrid.js', './qrcode.min.js', './manifest.json', './sceaux/ed06.png', './sceaux/ed07.png', './sceaux/ed08.png', './sceaux/ed09.png', './sceaux/ed10.png', './sceaux/ed11.png', './sceaux/ed12.png', './sceaux/ed13.png', './sceaux/ed14.png', './sceaux/ed15.png', './sceaux/gen01.png', './sceaux/gen02.png', './sceaux/gen03.png', './sceaux/gen04.png', './sceaux/lag01.png', './sceaux/lag02.png', './sceaux/lag03.png', './sceaux/lockss_pro.png', './sceaux/phi01.png', './sceaux/phi02.png', './sceaux/phi03.png', './sceaux/v01.png', './sceaux/v02.png', './sceaux/v03.png', './sceaux/v04.png', './sceaux/v05.png'];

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
// v1797129165
// v1797129938
// v1797132196
// v1797133343
// v1797134750
// v1797134880
// v1797137940
// v1797139418
// v1797139457
// v1797140628
// v1797140813
// v1797141892
// v1797142799
// v1797144610
// v1797145642
// v1797146361
// v1797146481
// v1797148197
// v1797148914
// v1797149065
// v1797149582
// v1797149911
// v1797150327
// v1797150486
// v1797150711
// v1797150828
// v1797154414
// v1797154610
// v1797155936
// v1797156095
// v1797156324
// v1797156404
// v1797156681
// v1797156743
// v1797156811
// v1797158251
// v1797158360
// v1797158893
// v1797159651
