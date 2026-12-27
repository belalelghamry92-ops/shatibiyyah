const VERSION = '10';
const CORE_CACHE = 'shatibiyyah-core-v' + VERSION;
const AUDIO_CACHE = 'shatibiyyah-audio-v1';
const INFLIGHT = new Set();
const CORE_ASSETS = [
  './', './index.html', './manifest.webmanifest', './version.json',
  './AmiriQuran-arabic.woff2', './Cairo-arabic.woff2',
  './icon-192.png', './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE_CACHE);
    await Promise.all(CORE_ASSETS.map(u =>
      fetch(new Request(u, {cache: 'reload'})).then(r => { if (r && r.ok) return c.put(u, r); }).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CORE_CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    // pull already-open tabs onto the new version straight away
    try {
      const cls = await self.clients.matchAll({type: 'window'});
      for (const c of cls) { try { await c.navigate(c.url); } catch (err) {} }
    } catch (err) {}
  })());
});

function isAudio(url) {
  return /\.(mp3|m4a|ogg)(\?|$)/i.test(url.pathname) || /archive\.org$/.test(url.hostname) || /islamway|islamweb/.test(url.hostname);
}
function isFresh(url) {
  return /\.(html|js|css|json|webmanifest)(\?|$)/i.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isAudio(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(AUDIO_CACHE);
      const hit = await cache.match(req.url, {ignoreVary: true});
      if (hit) {
        if (hit.type === 'opaque') return hit;
        const range = req.headers.get('range');
        if (!range) return hit;
        try {
          const blob = await hit.blob();
          const m = /bytes=(\d+)-(\d*)/.exec(range);
          if (!m) return hit;
          const start = +m[1];
          const end = m[2] ? Math.min(+m[2], blob.size - 1) : blob.size - 1;
          const slice = blob.slice(start, end + 1);
          return new Response(slice, {
            status: 206, statusText: 'Partial Content',
            headers: {
              'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
              'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(slice.size)
            }
          });
        } catch (err) { return hit; }
      }
      // not cached yet: fill the cache in the background, never block playback
      if (!INFLIGHT.has(req.url)) {
        INFLIGHT.add(req.url);
        fetch(new Request(req.url, {mode: 'no-cors'}))
          .then(r => { if (r && (r.ok || r.type === 'opaque')) return cache.put(req.url, r.clone()); })
          .catch(() => {})
          .then(() => INFLIGHT.delete(req.url));
      }
      try { return await fetch(req); }
      catch (err) {
        const any = await cache.match(req.url, {ignoreVary: true});
        if (any) return any;
        return new Response('', {status: 504});
      }
    })());
    return;
  }

  // network-first for the app shell: never serve a stale page to a returning visitor
  if (req.mode === 'navigate' || isFresh(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(CORE_CACHE);
      try {
        const fresh = await fetch(new Request(req, {cache: 'no-store'}));
        if (fresh && fresh.ok) cache.put(req.mode === 'navigate' ? './index.html' : req, fresh.clone()).catch(() => {});
        return fresh;
      } catch (err) {
        const hit = await cache.match(req.mode === 'navigate' ? './index.html' : req);
        if (hit) return hit;
        return new Response('غير متصل', {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}});
      }
    })());
    return;
  }

  // fonts, icons: cache-first
  e.respondWith((async () => {
    const cache = await caches.open(CORE_CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (err) { return new Response('', {status: 504}); }
  })());
});
