/* Works offline. Network first, so an update shows up the next time she is online. */
const CACHE = 'recipes-v2';
const FILES = ['./', 'index.html', 'styles.css', 'kitchen.js', 'starters.js', 'app.js', 'manifest.webmanifest', 'fonts/archivo.woff2', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  ...'spaghetti-meat-sauce beef-tacos sheet-pan-chicken chicken-stir-fry garlic-butter-shrimp-pasta baked-salmon homemade-pizza meatloaf black-bean-quesadillas mac-and-cheese slow-cooker-pulled-pork fried-rice tomato-soup chicken-noodle-soup beef-chili lentil-soup fluffy-pancakes scrambled-eggs-toast overnight-oats french-toast garlic-green-beans mashed-potatoes roasted-broccoli chocolate-chip-cookies banana-bread apple-crisp'.split(' ').map((n) => `photos/${n}.jpg`)];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// Other apps share this web address, so only ever delete this app's own old caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('recipes-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await cache.match('index.html'));
    const live = fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    });
    if (!saved) return live;
    live.catch(() => {});
    // On a poor connection, open with the saved copy instead of waiting.
    return Promise.race([live, new Promise((ok) => setTimeout(ok, 2500, saved))]).then((r) => (r.ok ? r : saved), () => saved);
  })());
});
