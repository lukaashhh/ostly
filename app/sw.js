/* Остаток на продукты — работа без интернета (часть 5).
   Все файлы приложения кладутся в память телефона при установке.
   ВАЖНО: после любой правки файлов увеличь VERSION, иначе телефон не узнает об обновлении. */
var VERSION = 'ostatok-v3';
var FILES = [
  './', 'index.html', 'app.css', 'themes.css', 'calc.js', 'store.js', 'motion.js', 'ui.js',
  'manifest.webmanifest',
  'fonts/fonts.css', 'fonts/oswald-latin.woff2', 'fonts/oswald-cyrillic.woff2',
  'fonts/manrope-latin.woff2', 'fonts/manrope-cyrillic.woff2',
  'icons/icon-A-180.png', 'icons/icon-A-192.png', 'icons/icon-A-512.png',
  'icons/icon-B-180.png', 'icons/icon-B-192.png', 'icons/icon-B-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }));
  /* Новая версия ждёт, пока владелец не нажмёт «Обновить» (кроме самой первой установки). */
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (e) {
  if (e.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(function (c) {
      var key = req.mode === 'navigate' ? 'index.html' : req;
      return c.match(key, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req);
      });
    })
  );
});
