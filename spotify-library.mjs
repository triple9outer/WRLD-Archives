// Spotify returns music references and artwork links. Keep the access token scoped to this import.
const api = 'https://api.spotify.com/v1/';

export const SPOTIFY_SCOPES = [
  'user-library-read', 'user-follow-read', 'playlist-read-private',
  'playlist-read-collaborative', 'user-top-read', 'user-read-recently-played'
].join(' ');

export const SPOTIFY_SECTIONS = Object.freeze({
  likedTracks: 'Liked songs',
  albums: 'Saved albums',
  artists: 'Followed artists',
  playlists: 'Playlists',
  shows: 'Saved shows',
  episodes: 'Saved episodes',
  audiobooks: 'Saved audiobooks',
  topTracks: 'Top tracks',
  topArtists: 'Top artists',
  recentTracks: 'Recently played'
});

const collections = {
  likedTracks: ['me/tracks', 'track'],
  albums: ['me/albums', 'album'],
  artists: ['me/following?type=artist', 'artist'],
  playlists: ['me/playlists', 'playlist'],
  shows: ['me/shows', 'show'],
  episodes: ['me/episodes', 'episode'],
  audiobooks: ['me/audiobooks', 'audiobook'],
  topTracks: ['me/top/tracks?time_range=long_term', 'track'],
  topArtists: ['me/top/artists?time_range=long_term', 'artist'],
  recentTracks: ['me/player/recently-played', 'track']
};

const itemTypes = new Set(Object.values(collections).map(([, type]) => type));

function apiUrl(path) {
  const url = new URL(path, api);
  if (url.origin !== 'https://api.spotify.com' || !url.pathname.startsWith('/v1/') || url.username || url.password) {
    throw new Error('The music service returned an invalid page address.');
  }
  return url;
}

function artworkUrl(images) {
  if (!Array.isArray(images)) return '';
  for (const image of images) {
    try {
      const url = new URL(image.url);
      if (url.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com|spotifycdn\.net)$/.test(url.hostname) && !url.username && !url.password) return url.href;
    } catch { /* Some items have no artwork. */ }
  }
  return '';
}

function metadata(entry, fallbackType) {
  const raw = entry?.item ?? entry?.track ?? entry?.[fallbackType] ?? entry;
  if (typeof raw?.name !== 'string' || !raw.name) return null;
  const local = Boolean(raw.is_local || entry?.is_local);
  const type = raw.type || fallbackType;
  if (!itemTypes.has(type)) return null;
  const spotifyId = typeof raw.id === 'string' && /^[A-Za-z0-9]+$/.test(raw.id) ? raw.id : '';
  const id = local ? String(raw.uri || ('local:' + raw.name)) : spotifyId;
  if (!id) return null;
  const byline = (raw.artists || raw.authors || []).map(person => person?.name).filter(Boolean).join(', ');
  const result = {
    id, type, title: raw.name, subtitle: byline || raw.owner?.display_name || raw.show?.name || raw.publisher || '',
    url: local ? '' : 'https://open.spotify.com/' + type + '/' + id,
    artwork: artworkUrl(raw.images || raw.album?.images || raw.show?.images)
  };
  if (typeof entry?.added_at === 'string') result.addedAt = entry.added_at;
  if (typeof entry?.played_at === 'string') result.playedAt = entry.played_at;
  if (type === 'playlist' && typeof raw.snapshot_id === 'string') result.snapshotId = raw.snapshot_id;
  return result;
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason || new DOMException('Import cancelled.', 'AbortError'));
    };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function request(path, options) {
  const url = apiUrl(path);
  const { fetchImpl } = options;
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(url.href, {
      headers: { Authorization: 'Bearer ' + options.accessToken }, signal: options.signal,
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer'
    });
    if (response.ok) return response.json();
    const retryAfter = response.headers.get('Retry-After');
    const seconds = retryAfter === null ? null : Number(retryAfter);
    if (response.status === 429 && attempt === 0 && seconds !== null && seconds >= 0 && seconds <= 10) {
      await delay(seconds * 1000, options.signal);
      continue;
    }
    let message = 'The music service returned HTTP ' + response.status + '.';
    if (response.status === 403) message = 'The music service did not grant access.';
    if (response.status === 404) message = 'These items are unavailable from the music service.';
    if (response.status === 401) message = 'Your music account session expired. Reconnect it to continue.';
    if (response.status === 429) message = 'The music service reached its request limit. Try again ' + (seconds > 0 ? 'in ' + Math.ceil(seconds) + ' seconds.' : 'later.');
    throw Object.assign(new Error(message), { status: response.status });
  }
}

async function readPages(path, type, options, target, progress) {
  let url = apiUrl(path);
  url.searchParams.set('limit', '50');
  const seen = new Set();
  let unavailable = 0;
  while (url) {
    options.signal?.throwIfAborted();
    if (seen.has(url.href)) throw new Error('The music service repeated a page.');
    seen.add(url.href);
    const payload = await request(url, options);
    const page = payload?.artists && !Array.isArray(payload.items) ? payload.artists : payload;
    if (!Array.isArray(page?.items)) throw new Error('The music service returned an unreadable page.');
    for (const entry of page.items) {
      const item = metadata(entry, type);
      if (item) target.push(item);
      else unavailable++;
    }
    progress?.(target.length);
    // Spotify's recently-played cursor points forward from its recent window.
    // Use the current window here; an account-data export can include the full listening history.
    if (path.startsWith('me/player/recently-played')) break;
    url = page.next ? apiUrl(page.next) : null;
  }
  return unavailable;
}

export async function importSpotifyLibrary({
  accessToken, expectedSpotifyId, previous, signal, onProgress, fetchImpl = fetch
} = {}) {
  if (!accessToken) throw new Error('Connect your music account before importing your library.');
  const options = { accessToken, signal, fetchImpl };
  const profile = await request('me', options);
  if (!profile?.id || (expectedSpotifyId && ![profile.id, profile.account_id].includes(expectedSpotifyId))) {
    throw Object.assign(new Error('This music account does not match your linked account. Connect the matching account and try again.'), { code: 'spotify_identity_mismatch' });
  }
  const prior = previous?.spotifyId === profile.id ? previous.sections : {};
  const sections = Object.fromEntries(Object.keys(collections).map(key => [key, Array.isArray(prior?.[key]) ? prior[key] : []]));
  const snapshot = { spotifyId: profile.id, importedAt: new Date().toISOString(), sections, warnings: [] };
  const mustStop = error => error.status === 401 || error.status === 429;
  let playlistsRead = false;
  let stop = false;

  for (const [key, [path, type]] of Object.entries(collections)) {
    const items = [];
    try {
      const missing = await readPages(path, type, options, items, count => onProgress?.({ section: key, count }));
      if (missing) snapshot.warnings.push(SPOTIFY_SECTIONS[key] + ' — the music service omitted details for ' + missing + (missing === 1 ? ' item.' : ' items.'));
      sections[key] = items;
      if (key === 'playlists') playlistsRead = true;
    } catch (error) {
      signal?.throwIfAborted();
      snapshot.warnings.push(SPOTIFY_SECTIONS[key] + ' — ' + error.message);
      if (!Array.isArray(prior?.[key])) sections[key] = items;
      if (mustStop(error)) { stop = true; break; }
    }
  }

  // Preserve track order and repeated tracks. Read new snapshots after the main collections,
  // so a large playlist library cannot use the quota before saved songs and albums are read.
  if (playlistsRead || (!Array.isArray(prior?.playlists) && sections.playlists.length)) {
    const previousLists = new Map((prior?.playlists || []).map(list => [list.id, list]));
    let inaccessible = 0;
    for (const [index, list] of sections.playlists.entries()) {
      signal?.throwIfAborted();
      const old = previousLists.get(list.id);
      list.items = old?.items || [];
      list.itemsStatus = old?.items ? 'retained' : 'unavailable';
      if (list.snapshotId && old?.snapshotId === list.snapshotId && old.itemsStatus === 'complete') {
        list.itemsStatus = 'complete';
        continue;
      }
      if (stop) continue;
      const items = [];
      try {
        const missing = await readPages('playlists/' + list.id + '/items?additional_types=track,episode', 'track', options, items,
          count => onProgress?.({ section: 'playlists', count, playlist: list.title, index: index + 1, total: sections.playlists.length }));
        list.items = items;
        list.itemsStatus = missing ? 'partial' : 'complete';
        if (missing) { list.unavailableItems = missing; inaccessible++; }
      } catch (error) {
        signal?.throwIfAborted();
        if (!old?.items && items.length) { list.items = items; list.itemsStatus = 'partial'; }
        if (mustStop(error)) { snapshot.warnings.push('Playlist tracks — ' + error.message); stop = true; }
        else inaccessible++;
      }
    }
    if (inaccessible) snapshot.warnings.push('The music service could not return all tracks for ' + inaccessible + (inaccessible === 1 ? ' playlist.' : ' playlists.'));
  }
  signal?.throwIfAborted();
  return snapshot;
}
