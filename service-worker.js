const CACHE = 'wrld-archives-shell-v74';
const SHELL = ['./', './index.html', './daily-listening.mjs', './catalog.mjs', './reimagined-discography.mjs', './library-tools.mjs', './cover-index.mjs', './official-album-covers.mjs', './itunes-artwork-index.mjs', './juicewrldio-artwork-index.mjs', './artwork.mjs', './published-artwork.mjs', './published-artwork-data.mjs', './embedded-lyrics.mjs', './lyrics-timing.mjs', './auth-config.js', './account-auth.mjs', './account-hub.mjs', './account-hub.css', './spotify-library.mjs', './spotify-export.mjs', './spotify-session.mjs', './cloud-library-sync.mjs', './cloud-upload.mjs', './manifest.webmanifest', './wrld-icon.svg', './wrld-icon-192.png', './wrld-icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || /\/api\/(lyrics|cloud-audio|music-video|catalog)(?:\/|$)/.test(url.pathname)) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(async () => (await caches.match(request)) || (request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
