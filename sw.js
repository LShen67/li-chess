// Offline support for Li Chess. Everything comes from the network when there is one, so the page and its code always
// match; what was last fetched is kept for when there is no signal (or it takes more than 5 seconds to answer).
const CACHE = 'li-chess-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const keyOf = (url) => url.split('?')[0].replace(/\/index\.html$/, '/');
self.addEventListener('fetch', (e) => {
  const req = e.request, key = keyOf(req.url);
  if (req.method !== 'GET' || !key.startsWith(self.registration.scope)) return;
  const net = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {})); }
    return res;
  });
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(key);
    if (!saved) return net;
    const late = new Promise((r) => setTimeout(() => r(saved), 5000));
    return Promise.race([net.then((res) => (res.status >= 500 || res.status === 429 ? saved : res)).catch(() => saved), late]);
  })());
});
