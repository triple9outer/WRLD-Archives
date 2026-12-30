const CACHE = 'wrld-archives-shell-v103';
const SHELL = [
  './',
  './index.html',
  './archive-glass.css',
  './studio-shell.css',
  './navigation-shell.css',
  './navigation-shell.mjs',
  './discovery-home.css',
  './archive-explorer.css',
  './archive-explorer.mjs',
  './archive-radio.css',
  './archive-radio.mjs',
  './surfaced-timeline.css',
  './surfaced-timeline.mjs',
  './credits-browser.css',
  './credits-browser.mjs',
  './discovery-home.mjs',
  './latest-leaks-config.mjs',
  './latest-leaks.mjs',
  './latest-leaks-feed.mjs',
  './catalog-activity.mjs',
  './assets/covers/bring-back-actavis-plz.jpg',
  './assets/covers/time-zones.jpg',
  './assets/covers/two-of-me.jpg',
  './studio-shell.mjs',
  './home-shelves.css',
  './tracker-list.css',
  './dock-studio.css',
  './normal-player.css',
  './normal-player.mjs',
  './archive-guide.css',
  './archive-guide.mjs',
  './mobile-privacy.html',
  './fan-room.mjs',
  './track-connections.mjs',
  './cloud-lyrics-view.mjs',
  './daily-listening.mjs',
  './catalog.mjs',
  './studio-session-catalog.mjs',
  './reimagined-discography.mjs',
  './library-tools.mjs',
  './cover-index.mjs',
  './official-album-covers.mjs',
  './itunes-artwork-index.mjs',
  './juicewrldio-artwork-index.mjs',
  './artwork.mjs',
  './edition-identity.mjs',
  './drive-cover.mjs',
  './exact-edition-covers.mjs',
  './published-artwork.mjs',
  './published-artwork-data.mjs',
  './embedded-lyrics.mjs',
  './lyrics-timing.mjs',
  './caption-draft.mjs',
  './caption-draft-worker.mjs',
  './auth-config.js',
  './archive-zip.js',
  './account-auth.mjs',
  './account-hub.mjs',
  './account-hub.css',
  './spotify-library.mjs',
  './spotify-export.mjs',
  './spotify-session.mjs',
  './cloud-library-sync.mjs',
  './cloud-upload.mjs',
  './manifest.webmanifest',
  './wrld-icon.svg',
  './wrld-icon-192.png',
  './wrld-icon-512.png',
  './apple-touch-icon.png',
  './player-glass.css',
  './player-sound.mjs',
  './drop-import.mjs',
  './mp3-tags.mjs',
  './offline-cloud.mjs',
  './aiff-wave.mjs',
  './fan-challenge.mjs',
  './listen-party.mjs',
  './playlist-interchange.mjs',
  './public-lyric-pages.mjs',
  './public-lyric-pages-data.mjs',
  './catalog-lyric-pages.mjs',
  './catalog-lyric-pages-data.mjs',
  './community-lyrics.mjs',
  './source-lrc.mjs',
  './original-lrc-browser.mjs',
  './original-lrc-match.mjs',
  './local-audio-match.mjs',
  './project-folder.mjs',
  './original-lrc-recordings.mjs',
  './listening-browser.mjs',
  './listening-versions.css',
  './listening-resume.mjs',
  './discord-sharing.mjs',
  './lyric-line-search.mjs',
  './cloud-listening.mjs',
  './cloud-listening-data.mjs',
  './listening-sources.mjs',
  './listening-sources-data.mjs',
  './release-embed.mjs',
  './release-embed-data.mjs',
  './cloud-original-lrc.mjs',
  './cloud-original-lrc-data.mjs',
  './juicewrldio-lrc-index.mjs',
  './native-lyrics.mjs',
  './lyric-editions.mjs',
  './native-lyrics-data.mjs',
  './catalog-lyric-search.mjs',
  './catalog-lyric-search-data.mjs',
  './lyric-search-links.mjs',
  './catalog-corrections.mjs',
  './assets/covers/official-goodbye-good-riddance.jpg',
  './assets/covers/official-death-race-for-love.jpg',
  './assets/covers/official-legends-never-die.jpg',
  './assets/covers/official-fighting-demons.jpg',
  './assets/covers/official-the-party-never-ends.jpg',
];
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
  }).catch(async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (request.mode !== 'navigate') return cached || Response.error();
    if (cached && !cached.redirected) return cached;
    // Pages redirects index.html to the root. Offline navigations need the final shell.
    return (await cache.match('./')) || Response.error();
  }));
});
