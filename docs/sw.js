const CACHE = 'picode-v2-offline-v2';
const ASSETS = Array.of('./', './index.html', './manifest.json');
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); });
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))));
