// غيّر رقم النسخة مع كل تحديث كبير عشان الكاش القديم يتمسح
const CACHE = 'eru-hub-v3';
const ASSETS = ['./', './index.html', './manifest.json', './voice.css', './voice.js', './voice-config.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

// الشبكة الأول (عشان التحديثات توصل)، ولو مفيش نت يرجع للكاش.
// الطلبات الخارجية (GoatCounter للإحصائيات وخطوط جوجل) بنسيبها للمتصفح ومبنكاشهاش.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
