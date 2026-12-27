const CORE = './';
const CORE_ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './AmiriQuran-arabic.woff2', './Cairo-arabic.woff2',
  './icon-192.png', './icon-512.png'
];
const AUDIO_CACHE = 'shatibiyyah-audio-v1';
const CORE_CACHE = 'shatibiyyah-core-v4';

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
    // runtime cache: keep a copy the first time a باب is played, so it works offline after that.
    // Media elements ask with Range headers, so serve byte slices out of the cached copy.
    e.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      let res = await cache.match(req.url);
      if (!res) {
        let full;
        try { full = await fetch(req.url, {mode: 'cors', credentials: 'omit'}); }
        catch (err) { full = await fetch(req.url); }
        if (!full || !(full.ok || full.type === 'opaque')) return full;
        if (full.ok) cache.put(req.url, full.clone()).catch(() => {});
        res = full;
      }
      const range = req.headers.get('range');
      if (!range || res.type === 'opaque') return res;
      try {
        const blob = await res.blob();
        const m = /bytes=(\d+)-(\d*)/.exec(range);
        if (!m) return res;
        const start = +m[1];
        const end = m[2] ? Math.min(+m[2], blob.size - 1) : blob.size - 1;
        const slice = blob.slice(start, end + 1);
        return new Response(slice, {
          status: 206, statusText: 'Partial Content',
          headers: {
            'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
            'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(slice.size)
          }
        });
      } catch (err) { return res; }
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
