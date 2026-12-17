/* 오프라인 캐시: 앱 파일과 문제 데이터를 처음 접속할 때 모두 저장합니다.
   - 문제 데이터(data/): 캐시 우선 (빠르고 오프라인 OK, 데이터가 바뀌면 캐시 이름이 바뀌어 새로 받음)
   - 그 외 앱 파일: 인터넷이 되면 최신 파일, 안 되면 저장된 파일 */
importScripts('data/manifest.js');
const CACHE = 'ox-' + self.DATA_VERSION;
const ASSETS = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'data/manifest.js', 'fonts/PretendardVariable.woff2']
  .concat((self.SUBJECT_LIST || []).map((s) => s.file));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isData = /\/(data|fonts)\//.test(new URL(req.url).pathname);
  const fromCache = () => caches.match(req, { ignoreSearch: true }).then((h) => h || caches.match('index.html'));
  const fromNet = () => fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
  if (isData) e.respondWith(caches.match(req, { ignoreSearch: true }).then((h) => h || fromNet().catch(fromCache)));
  else e.respondWith(Promise.race([fromNet(), new Promise((_, rej) => setTimeout(rej, 4000))]).catch(fromCache));
});
