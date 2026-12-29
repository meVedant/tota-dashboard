// Keeps the app opening offline. Holds only the app's own files, never your key or your numbers.
const CACHE = 'tota-app', FILES = ['./', 'style.css', 'logic.js', 'app.js', 'tota.webp', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
// The newest files when online (so all of them match), the saved copy when offline or after 3 slow seconds.
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const name = r.mode === 'navigate' ? './' : r;
  e.respondWith(caches.open(CACHE).then(async c => {
    const net = fetch(r).then(x => { if (x.ok) c.put(name, x.clone()); return x; });
    net.catch(() => {});
    const slow = new Promise(ok => setTimeout(ok, 3000)).then(() => c.match(name));
    try { return (await Promise.race([net, slow])) || await net; } catch (err) { return (await c.match(name)) || Response.error(); }
  }));
});
