// Keeps the app and the poems on the phone, so it works offline. The AI listener's files are kept in a cache of their own,
// so a new version of the app does not download them again.
const CACHE = 'talaqqi-v2', AI_CACHE = 'talaqqi-ai-1';
const CORE = ['./', 'index.html', 'app.js', 'match.js', 'strings.js', 'asr.js', 'asr-worker.js', 'mic-worklet.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  ...['tuhfa', 'jazariyya', 'zubad', 'nihaya', 'ajurrumiyya', 'durra', 'alfiyya', 'maqsud', 'bayquniyya'].map(x => 'texts/' + x + '.json')];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
// Only this app's own old caches are removed: other apps can share the same address.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('talaqqi-') && x !== CACHE && x !== AI_CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Another app on the same address may clear all saved files. Each time Talaqqi opens, whatever is missing is fetched again.
const refill = async () => { const c = await caches.open(CACHE); for (const f of CORE) if (!(await c.match(f))) try { await c.add(f); } catch (x) {} };
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET') return; const u = new URL(q.url);
  if (u.origin !== location.origin) {
    if (/huggingface\.co|hf\.co/.test(u.hostname)) return;        // the larger AI model keeps its own copy
    return e.respondWith(caches.match(q).then(h => h || fetch(q).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(q, c)); } return r; })));
  }
  if (q.mode === 'navigate') e.waitUntil(refill());
  // The AI's model and runtime never change under the same name: saved copy first.
  if (/\/(models|vendor)\//.test(u.pathname)) return e.respondWith(caches.open(AI_CACHE).then(c => c.match(q).then(h => h || fetch(q).then(r => { if (r.ok) c.put(q, r.clone()); return r; }))));
  // the app's own files: newest first, saved copy when offline
  const save = r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(q, c)); } return r; };
  e.respondWith(fetch(q.url, { cache: 'no-cache' }).then(save).catch(() => caches.match(q, { ignoreSearch: true }).then(h => h || caches.match('index.html'))));
});
