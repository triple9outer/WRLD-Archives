import { catalogTrackKey, normalizeCatalogKey } from './catalog.mjs';
import { editionGroups } from './native-lyrics-data.mjs';

export function lyricEditions(track) {
  if (!track || track.source !== 'juicewrldapi' || track.remaster) return [];
  const group = editionGroups[catalogTrackKey(track)];
  return Array.isArray(group) ? group : [];
}

export function preferredLyricEdition(track, editions = lyricEditions(track)) {
  if (!editions.length) return track;
  const candidates = editions.filter(item =>
    (!track.duration || !item.duration || track.duration === item.duration) &&
    (!track.producers || !item.producers || normalizeCatalogKey(track.producers) === normalizeCatalogKey(item.producers)));
  const established = candidates.filter(item =>
    (track.duration && item.duration === track.duration) || (track.producers && item.producers &&
      normalizeCatalogKey(item.producers) === normalizeCatalogKey(track.producers)));
  return established.length === 1 ? established[0] : null;
}

export function editionLabel(item) {
  return [item.era, item.producers, item.duration, item.recorded, item.album, 'ID ' + item.sourceId].filter(Boolean).join(' · ');
}
