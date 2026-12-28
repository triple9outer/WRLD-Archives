// Source sessions have their own recording IDs, including sessions for released songs.
import { catalogTrackKey, normalizeCatalogKey } from './catalog.mjs';
import { listeningRecordings, listeningSourceById } from './listening-sources.mjs';
import reviewedPages from './catalog-lyric-pages-data.mjs';

const reviewedIds = new Set(Object.values(reviewedPages));
const sessions = listeningRecordings.filter(row => row.status === 'session' && !reviewedIds.has(row.id));
const editionCounts = new Map();
for (const row of sessions) {
  const key = catalogTrackKey(row);
  editionCounts.set(key, (editionCounts.get(key) || 0) + 1);
}
const seedKey = 'jw-studio-session-seed-v1';

export function studioSessionSource(track) {
  if (track?.status !== 'session' || track.source !== 'juicewrldio') return null;
  const row = listeningSourceById(track.sourceId);
  return row?.status === 'session' ? row : null;
}

export function addStudioSessions(tracks) {
  const occupied = new Set(), localEditions = new Map();
  for (const track of tracks) {
    occupied.add(track.id);
    if (track.sourceId) occupied.add(String(track.sourceId));
    for (const id of [track.juicewrldIoId, track.juicewrldId, track.songId]) {
      if (id) occupied.add(String(id));
    }
    for (const page of [track.sourceUrl, track.catalogUrl, track.juicewrldUrl, track.url]) {
      const linked = page && /^https:\/\/juicewrld\.io\/song\/([\w-]+)\/?(?:[?#].*)?$/.exec(page);
      if (linked) occupied.add(linked[1]);
    }
    if (track.sourceId || (track.source && track.source !== 'local-drive')) continue;
    if (track.status !== 'session' && !/\b(?:sessions?|trackouts?|deliverables)\b/i.test(track.version || '')) continue;
    const key = catalogTrackKey(track);
    const eras = localEditions.get(key) || new Set();
    eras.add(normalizeCatalogKey(track.era));
    localEditions.set(key, eras);
  }

  const additions = [];
  for (const row of sessions) {
    const id = 'juicewrldio-' + row.id;
    if (occupied.has(id) || occupied.has(row.id)) continue;
    const key = catalogTrackKey(row), eras = localEditions.get(key);
    if (eras?.has(normalizeCatalogKey(row.era)) || (eras?.has('') && editionCounts.get(key) === 1)) continue;
    additions.push({
      id, source: 'juicewrldio', sourceId: row.id, sourceCategory: 'session', status: 'session',
      title: row.title, version: row.version, era: row.era, leakStatus: '', single: false, favorite: false,
      ...(row.duration ? {duration: Math.floor(row.duration / 60) + ':' + String(row.duration % 60).padStart(2,'0')} : {})
    });
  }
  return additions.length ? tracks.concat(additions) : tracks;
}

export function seedStudioSessions(tracks, storage, libraryKey) {
  try {
    if (storage.getItem(seedKey) === '1') return tracks;
    const expanded = addStudioSessions(tracks);
    // Reserve the one-character marker before committing the library. A full store
    // keeps its original library and can retry on a later launch after space is freed.
    storage.setItem(seedKey, '0');
    if (expanded !== tracks) storage.setItem(libraryKey, JSON.stringify(expanded));
    storage.setItem(seedKey, '1');
    return expanded;
  } catch {
    return tracks;
  }
}
