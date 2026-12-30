// Lets the games open without a connection. Pages and scripts: network first, so an update shows at once.
// Pictures and fonts: from the cache at once, refreshed in the background.
const NAME = 'life-v1', CORE = ['./', 'en.html', 'kids.html', 'kids-en.html', 'kids-bi.html', 'art.js', 'music.js', 'wb-data.js', 'health-data.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('life-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const put = (req, res) => { if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(NAME).then(c => c.put(req, copy)).catch(() => { }); } return res; };
const saved = req => caches.open(NAME).then(c => c.match(req, { ignoreSearch: true }));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url), own = url.origin === location.origin, font = /(^|\.)(googleapis|gstatic)\.com$/.test(url.hostname);
  if (req.method !== 'GET' || (!own && !font)) return;
  if (font) { e.respondWith(caches.open(NAME).then(c => c.match(req)).then(hit => hit || fetch(req).then(r => put(req, r)))); return; }
  if (/\/img\//.test(url.pathname)) { e.respondWith(saved(req).then(hit => { const net = fetch(req).then(r => put(req, r)); if (hit) { net.catch(() => { }); return hit; } return net; })); return; }
  // a slow connection gets the saved copy after four seconds
  e.respondWith(new Promise((ok, no) => {
    let done = false; const give = r => { if (r && !done) { done = true; ok(r); } return r; };
    const slow = setTimeout(() => saved(req).then(give), 4000);
    fetch(req, { cache: 'no-cache' }).then(r => { clearTimeout(slow); give(put(req, r)); }).catch(err => { clearTimeout(slow); saved(req).then(r => { if (!give(r) && !done) no(err); }); });
  }));
});
// after the page has settled it names the pictures it may need later
self.addEventListener('message', e => { if (!e.data || !Array.isArray(e.data.warm)) return; e.waitUntil(caches.open(NAME).then(async c => { for (const u of e.data.warm) { try { if (new URL(u, location).origin === location.origin && !await c.match(u)) await c.add(u); } catch (x) { } } })); });
