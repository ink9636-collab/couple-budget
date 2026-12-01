/* SSpay v1.1.10 · 서비스워커
   - 화면(index.html)은 네트워크 우선 → 새 버전이 바로 반영된다
   - 스타일·스크립트·아이콘은 캐시 우선 + 뒤에서 조용히 갱신(stale-while-revalidate)
   - 오프라인이면 마지막으로 받은 화면을 보여 준다
*/
const CACHE = 'couple-budget-v1.1.10';
const SHELL = [
  './',
  './index.html',
  './styles.css?v=13',
  './app.js?v=13',
  './manifest.webmanifest?v=13',
  './assets/budget-mark.png?v=13',
  './assets/app-icon.png?v=13',
  './assets/app-icon-192.png?v=13',
  './assets/app-icon-180.png?v=13',
  './assets/app-icon-maskable.png?v=13',
  './assets/PretendardVariable.woff2'
];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) { return hit || caches.match('./index.html'); });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      const network = fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
