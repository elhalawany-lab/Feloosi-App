/* فلوسي — service worker.
   الشبكة الأول لكل الملفات (HTML/JS/CSS) والكاش بديل للأوفلاين.
   كده أي نسخة جديدة بتوصل من أول فتحة على النت، ومفيش نسخة قديمة بتقعد متخزنة. */
/* الـservice worker ده بيمسح كاشاته هو بس (feloosi-vN) — ومش بيلمس كاش أي تطبيق
   تاني على نفس الدومين، ولا كاش نسخة «الاختصار» اللي على /go/. */
const OWN_CACHE = /^feloosi-v\d+$/;
const CACHE = 'feloosi-v17';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'app-strings.js',
  'app-core.js',
  'app-data.js',
  'app-backup.js',
  'app-forms.js',
  'app-views.js',
  'app-salary.js',
  'app-manager.js',
  'app-ai.js',
  'app-update.js',
  'app.js',
  'manifest.webmanifest',
  'version.json',
  'icon-192.png',
  'icon-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => fetch(new Request(u, { cache: 'reload' }))
        .then(r => { if (!r.ok) throw new Error(u); return c.put(u, r); }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(
      keys.filter(k => OWN_CACHE.test(k) && k !== CACHE).map(k => caches.delete(k))
    ))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  /* فحص النسخة لازم يروح للسيرفر نفسه */
  if (url.searchParams.has('nocache')) return;
  e.respondWith(
    fetch(e.request).then(resp => {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy)).catch(function () {});
      }
      return resp;
    }).catch(function () {
      /* الكاش بتاعنا بس — مش كاش تطبيق تاني على نفس الدومين */
      return caches.open(CACHE)
        .then(c => c.match(e.request, { ignoreSearch: true }))
        .then(hit => hit || caches.open(CACHE).then(c => c.match('index.html', { ignoreSearch: true })))
        .then(hit => hit || Response.error());
    })
  );
});
