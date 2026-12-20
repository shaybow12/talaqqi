// Keeps the app and the poems on the phone, so reading and the review list work offline. Speech recognition may need the internet.
const CACHE = 'talaqqi-v1';
const CORE = ['./', 'index.html', 'app.js', 'match.js', 'strings.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  ...['tuhfa', 'jazariyya', 'zubad', 'nihaya', 'ajurrumiyya', 'durra', 'alfiyya', 'maqsud', 'bayquniyya'].map(x => 'texts/' + x + '.json')];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
// Only this app's own old caches are removed: other apps can share the same address.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('talaqqi-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Another app on the same address may clear all saved files. Each time Talaqqi opens, whatever is missing is fetched again.
const refill = async () => { const c = await caches.open(CACHE); for (const f of CORE) if (!(await c.match(f))) try { await c.add(f); } catch (x) {} };
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.waitUntil(refill());
  const q = e.request; if (q.method !== 'GET') return; const own = new URL(q.url).origin === location.origin;
  const save = r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(q, c)); } return r; };
  // own files: newest first, saved copy when offline. Fonts: saved copy first.
  e.respondWith(own ? fetch(q.url, { cache: 'no-cache' }).then(save).catch(() => caches.match(q, { ignoreSearch: true }).then(h => h || caches.match('index.html'))) : caches.match(q).then(h => h || fetch(q).then(save)));
});
