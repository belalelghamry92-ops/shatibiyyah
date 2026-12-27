const CORE = './';
const CORE_ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './AmiriQuran-arabic.woff2', './Cairo-arabic.woff2',
  './icon-192.png', './icon-512.png'
];
const AUDIO_CACHE = 'shatibiyyah-audio-v1';
const CORE_CACHE = 'shatibiyyah-core-v1';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE_CACHE).then(c => c.addAll(CORE_ASSETS)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== CORE_CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

function isAudio(url) {
  return /\.(mp3|m4a|ogg)(\?|$)/i.test(url.pathname) || /archive\.org$/.test(url.hostname) || /islamway|islamweb/.test(url.hostname);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isAudio(url)) {
    // runtime cache: keep a copy the first time a باب is played, so it works offline after that
    e.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) {
        if (!req.headers.get('range')) cache.put(req.url, res.clone()).catch(() => {});
      }
      return res;
    })());
    return;
  }

  if (req.mode === 'navigate' || (req.destination === 'document')) {
    e.respondWith((async () => {
      const cache = await caches.open(CORE_CACHE);
      const hit = await cache.match('./index.html');
      const net = fetch(req).then(res => { cache.put('./index.html', res.clone()).catch(()=>{}); return res; }).catch(() => null);
      return hit || (await net) || new Response('غير متصل', {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}});
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CORE_CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && url.origin === location.origin) cache.put(req, res.clone()).catch(()=>{});
      return res;
    } catch (err) {
      return new Response('', {status: 504});
    }
  })());
});
