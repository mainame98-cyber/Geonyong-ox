/* 오프라인 캐시: 앱 파일을 처음 접속할 때 모두 저장합니다. 문제는 여기서 다루지 않습니다(기기에 파일로 불러옴).
   - 글꼴(fonts/): 캐시 우선
   - 그 외 앱 파일: 인터넷이 되면 최신 파일, 안 되면 저장된 파일 */
const CACHE = 'ox-app-2';
const ASSETS = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'fonts/PretendardVariable.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isFont = /\/fonts\//.test(new URL(req.url).pathname);
  const fromCache = () => caches.match(req, { ignoreSearch: true }).then((h) => h || caches.match('index.html'));
  const fromNet = () => fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
  if (isFont) e.respondWith(caches.match(req, { ignoreSearch: true }).then((h) => h || fromNet().catch(fromCache)));
  else e.respondWith(Promise.race([fromNet(), new Promise((_, rej) => setTimeout(rej, 4000))]).catch(fromCache));
});
