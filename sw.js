/* 業務ノート：オフラインでも開けるようにするための仕組み（Service Worker）
   ・画面のファイルは「まずネット、だめなら保存してある版」で出す。更新はすぐ反映される
   ・スプレッドシートとの同期（script.google.com など）には手を出さない */
var CACHE = 'gyomu-note-v3';
var FILES = ['./', './index.html', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/mark.svg', './icons/favicon-32.png', './v2/', './v2/index.html', './v2/manifest.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || (req.mode === 'navigate' ? caches.match(url.pathname.indexOf('/v2/') >= 0 ? './v2/index.html' : './index.html') : undefined);
    });
  }));
});
