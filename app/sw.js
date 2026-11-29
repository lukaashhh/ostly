/* Остаток на продукты — работа без интернета (часть 5).
   Все файлы приложения кладутся в память телефона при установке.
   ВАЖНО: после любой правки файлов увеличь VERSION, иначе телефон не узнает об обновлении. */
var VERSION = 'ostatok-v20';
var FILES = [
  './', 'index.html', 'app.css', 'themes.css', 'calc.js', 'shifts.js', 'store.js', 'motion.js', 'ui.js',
  'manifest.webmanifest', 'privacy.html',
  'fonts/fonts.css', 'fonts/oswald-latin.woff2', 'fonts/oswald-cyrillic.woff2',
  'fonts/manrope-latin.woff2', 'fonts/manrope-cyrillic.woff2',
  'icons/icon-A-180.png', 'icons/icon-A-192.png', 'icons/icon-A-512.png',
  'icons/icon-B-180.png', 'icons/icon-B-192.png', 'icons/icon-B-512.png'
];

self.addEventListener('install', function (e) {
  /* cache: 'reload' — брать файлы с сайта, а не из памяти браузера (GitHub Pages разрешает хранить копию 10 минут,
     и без этого новая версия могла сохранить старые файлы) */
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }));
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
  /* Чужие адреса (webhook n8n через ngrok) не трогаем: они всегда идут в сеть и не кешируются. */
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(function (c) {
      /* Сначала сама запрошенная страница (privacy.html и т. д.), для переходов запасной вариант — index.html */
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode !== 'navigate') return fetch(req);
        return fetch(req).catch(function () { return c.match('index.html'); });
      });
    })
  );
});
