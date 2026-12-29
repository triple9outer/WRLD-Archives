import { publishedEmbeddedArtwork } from './published-artwork.mjs';
import { LATEST_LEAKS } from './latest-leaks-config.mjs';

const TRACK_EXT = /\.(mp3|m4a|mp4|flac|wav|aac|ogg|opus|aiff?|alac|avif|gif|jpe?g|png|webp)$/i;
const juiceIndexes = new WeakMap();
const featuredBySourceId = new Map(LATEST_LEAKS.filter(entry => entry.nativeSourceId && entry.cover)
  .map(entry => [entry.nativeSourceId, entry]));

function featuredArtwork(track) {
  if (track?.source !== 'juicewrldapi' || track.status !== 'unreleased' || track.remaster) return null;
  return featuredBySourceId.get(String(track.sourceId));
}

export function normalizeArtworkName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(TRACK_EXT, '')
    .replace(/\bjuice\s*wrld\b/ig, ' ')
    .replace(/\s*[[(](?:feat(?:uring)?|ft)\.?\s*[^)\]]*[)\]]/ig, ' ')
    .replace(/\s*[[(]with\s+[^)\]]*[)\]]/ig, ' ')
    .replace(/\s*[[(][^\])]*[)\]]/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function albumBase(value) {
  return normalizeArtworkName(String(value || '')
    .replace(/\s*[[(](?:deluxe|extended|complete|bonus track|anniversary|\d+ year anniversary)[^\])]*[)\]]/ig, ' ')
    .replace(/\s*-\s*(?:single|ep)$/i, ''));
}

function albumNames(album) {
  const full = normalizeArtworkName(album);
  const base = albumBase(album);
  return [...new Set([full, base].filter(Boolean))];
}

function versionedName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(TRACK_EXT, '')
    .replace(/\bjuice\s*wrld\b/ig, ' ')
    .replace(/\s*[[(](?:feat(?:uring)?|ft)\.?\s*[^)\]]*[)\]]/ig, ' ')
    .replace(/\s*[[(]with\s+[^)\]]*[)\]]/ig, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function prepareJuiceIndex(juicewrldArtwork) {
  if (!juicewrldArtwork || typeof juicewrldArtwork !== 'object') return null;
  if (juiceIndexes.has(juicewrldArtwork)) return juiceIndexes.get(juicewrldArtwork);

  const songsByTitle = new Map();
  const songsById = new Map();
  for (const song of juicewrldArtwork.tracks || []) {
    const key = normalizeArtworkName(song.title);
    if (!key) continue;
    const list = songsByTitle.get(key) || [];
    list.push(song);
    songsByTitle.set(key, list);
    if (song.id) songsById.set(String(song.id).toLowerCase(), song);
  }

  const projectNames = new Map();
  for (const project of juicewrldArtwork.projects || []) {
    for (const name of [project.name, project.slug]) {
      const key = normalizeArtworkName(name);
      if (key) projectNames.set(key, project);
    }
  }

  const eras = new Map();
  for (const era of juicewrldArtwork.eras || []) {
    for (const name of [era.code, era.name, era.shortName]) {
      const key = normalizeArtworkName(name);
      if (key) eras.set(key, era);
    }
  }

  const prepared = { songsByTitle, songsById, projectNames, eras };
  juiceIndexes.set(juicewrldArtwork, prepared);
  return prepared;
}

function appTitleKeys(track) {
  const aliases = Array.isArray(track?.altTitles)
    ? track.altTitles
    : String(track?.altTitles || '').split(/[,;]\s*/);
  return [...new Set([track?.title, ...aliases].map(value => normalizeArtworkName(value)).filter(Boolean))];
}

function candidateProjectNames(song, index) {
  const project = index.projectNames.get(normalizeArtworkName(song.project));
  return [song.project, project?.name, project?.slug].map(normalizeArtworkName).filter(Boolean);
}

function candidateEraNames(song, index) {
  const era = index.eras.get(normalizeArtworkName(song.era));
  return [song.era, era?.name, era?.shortName, era?.code].map(normalizeArtworkName).filter(Boolean);
}

function albumOrEraScore(track, song, index) {
  const projectNames = candidateProjectNames(song, index);
  const albumHints = [track?.album, ...(Array.isArray(track?.albumMemberships) ? track.albumMemberships : [])]
    .map(normalizeArtworkName).filter(Boolean);
  let score = albumHints.some(hint => projectNames.includes(hint)) ? 7 : 0;

  const eraNames = candidateEraNames(song, index);
  const eraHints = [track?.era, ...(Array.isArray(track?.eraMemberships) ? track.eraMemberships : [])]
    .map(normalizeArtworkName).filter(Boolean);
  if (eraHints.some(hint => eraNames.includes(hint))) score += 5;
  return score;
}

export function resolveJuicewrldTrackEntry(track, { juicewrldArtwork } = {}) {
  if (!track || !['released', 'unreleased', 'session'].includes(track.status)) return null;
  const index = prepareJuiceIndex(juicewrldArtwork);
  if (!index) return null;
  const featured = featuredArtwork(track);
  if (featured) {
    const original = index.songsById.get(featured.editionId);
    if (original) return { ...original, cover: featured.cover };
  }
  if (track.status === 'session') {
    const entry = track.source === 'juicewrldio' && index.songsById.get(track.sourceId);
    return entry?.status === 'session' ? entry : null;
  }
  const eligible = song => track.status === 'released'
    ? song.status === 'released'
    : song.status !== 'released';

  const sourceIds = [track.sourceId, track.juicewrldId, track.juicewrldIoId, track.songId]
    .filter(Boolean).map(value => String(value).toLowerCase());
  for (const id of sourceIds) {
    const exact = index.songsById.get(id);
    if (exact && eligible(exact)) return exact;
  }
  const sourceUrlId = String(track.sourceUrl || track.catalogUrl || track.juicewrldUrl || track.url || '').match(/\/song\/([^/?#]+)/i)?.[1]?.toLowerCase();
  const sourceUrlSong = sourceUrlId ? index.songsById.get(sourceUrlId) : null;
  if (sourceUrlSong && eligible(sourceUrlSong)) return sourceUrlSong;

  const keys = appTitleKeys(track);
  const titleCandidates = [...new Set(keys.flatMap(key => index.songsByTitle.get(key) || []))];
  let candidates = titleCandidates.filter(eligible);
  // The source also has a small "misc" category for tracks whose release state
  // is not classified. Allow an exact, unique misc cover as a final fallback
  // for released app entries, while never borrowing a known unreleased cover.
  if (!candidates.length && track.status === 'released') {
    candidates = titleCandidates.filter(song => song.status === 'misc');
  }
  if (!candidates.length) return null;

  const appFullKeys = [...new Set([
    versionedName(track.title),
    versionedName(`${track.title || ''} ${track.version || ''}`),
  ].filter(Boolean))];
  const appVersion = normalizeArtworkName(track.version);
  const ranked = candidates.map(song => {
    let score = 10;
    const songTitle = versionedName(song.title);
    const songWithVersion = versionedName(`${song.title || ''} ${song.versionLabel || ''}`);
    if (appFullKeys.includes(songTitle)) score += 22;
    if (appFullKeys.includes(songWithVersion)) score += 20;
    if (appVersion && normalizeArtworkName(song.versionLabel) === appVersion) score += 18;
    score += albumOrEraScore(track, song, index);
    return { song, score };
  }).sort((a, b) => b.score - a.score);

  const bestScore = ranked[0]?.score || 0;
  const best = ranked.filter(item => item.score === bestScore).map(item => item.song);
  if (best.length === 1) return best[0];
  const sharedArtwork = [...new Set(best.map(song => song.cover).filter(Boolean))];
  return sharedArtwork.length === 1 ? best.find(song => song.cover === sharedArtwork[0]) : null;
}

function juiceProjectArtwork(album, juicewrldArtwork) {
  const index = prepareJuiceIndex(juicewrldArtwork);
  if (!index) return '';
  const names = albumNames(album);
  for (const name of names) {
    const project = index.projectNames.get(name);
    if (project?.cover) return project.cover;
  }
  return '';
}

function juiceEraArtwork(era, juicewrldArtwork) {
  const index = prepareJuiceIndex(juicewrldArtwork);
  if (!index) return '';
  const item = index.eras.get(normalizeArtworkName(era));
  return item?.cover || '';
}

function exactTrackArt(track, coverIndex, officialAlbumCovers) {
  const sourceId = String(track?.sourceId || '');
  if (sourceId && coverIndex?.sourceIds?.[sourceId]) return coverIndex.sourceIds[sourceId];

  const title = normalizeArtworkName(track?.title);
  const version = normalizeArtworkName(track?.version);
  const directKey = `${title}|${version}`;
  if (directKey && coverIndex?.trackKeys?.[directKey]) return coverIndex.trackKeys[directKey];
  if (track?.status === 'released' && title && officialAlbumCovers?.tracks?.[title]) return officialAlbumCovers.tracks[title];

  const aliases = Array.isArray(track?.altTitles)
    ? track.altTitles
    : String(track?.altTitles || '').split(/[,;]\s*/);
  const names = [track?.title, ...aliases]
    .map(normalizeArtworkName)
    .filter(Boolean);
  for (const name of names) {
    if (coverIndex?.names?.[name]) return coverIndex.names[name];
    if (coverIndex?.trackKeys?.[`${name}|${version}`]) return coverIndex.trackKeys[`${name}|${version}`];
  }

  const localKey = String(track?.localDriveFile || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  return localKey ? coverIndex?.localFiles?.[localKey] || '' : '';
}

function appleTrackArtwork(track, appleArtwork) {
  if (track?.status !== 'released') return '';
  const candidates = appleArtwork?.tracks?.[normalizeArtworkName(track.title)] || [];
  if (!candidates.length) return '';

  const albumHints = [...new Set([
    track.album,
    ...(Array.isArray(track.albumMemberships) ? track.albumMemberships : []),
  ].map(value => String(value || '').trim()).filter(Boolean))];

  for (const hint of albumHints) {
    const hintKeys = new Set(albumNames(hint));
    const exact = candidates.find(item => albumNames(item.album).some(key => hintKeys.has(key)));
    if (exact) return exact.artwork;
  }

  const uniqueArt = [...new Set(candidates.map(item => item.artwork).filter(Boolean))];
  if (uniqueArt.length === 1) return uniqueArt[0];
  if (albumHints.length) return '';
  const single = candidates.find(item => /\s-\s*single$/i.test(item.album || ''));
  return single?.artwork || '';
}

export function resolveAlbumArtwork(album, { coverIndex, officialAlbumCovers, appleArtwork, juicewrldArtwork }) {
  const names = albumNames(album);
  for (const name of names) {
    if (officialAlbumCovers?.albums?.[name]) return officialAlbumCovers.albums[name];
  }
  for (const name of names) {
    if (coverIndex?.albums?.[name]) return coverIndex.albums[name];
  }
  for (const name of names) {
    if (appleArtwork?.albums?.some(item => albumNames(item.album).includes(name))) {
      return appleArtwork.albums.find(item => albumNames(item.album).includes(name))?.artwork || '';
    }
  }

  const normalized = normalizeArtworkName(album);
  if (!normalized) return '';
  for (const [name, path] of Object.entries(officialAlbumCovers?.albums || {})) {
    if (normalized.startsWith(`${name} `)) return path;
  }
  for (const [name, path] of Object.entries(coverIndex?.albums || {})) {
    if (normalized.startsWith(`${name} `)) return path;
  }
  const base = albumBase(album);
  if (base && base !== normalized) {
    const match = appleArtwork?.albums?.find(item => albumNames(item.album).includes(base));
    if (match) return match.artwork;
  }
  const projectArtwork = juiceProjectArtwork(album, juicewrldArtwork);
  if (projectArtwork) return projectArtwork;
  return juiceEraArtwork(album, juicewrldArtwork);
}

export function resolveTrackArtwork(track, { coverIndex, officialAlbumCovers, appleArtwork, juicewrldArtwork }) {
  if (!track) return '';
  const featured = featuredArtwork(track);
  if (featured) return featured.cover;

  if (track.status === 'session') return resolveJuicewrldTrackEntry(track, { juicewrldArtwork })?.cover || '';
  const storeArtwork = appleTrackArtwork(track, appleArtwork);
  if (storeArtwork) return storeArtwork;

  const specific = exactTrackArt(track, coverIndex, officialAlbumCovers);
  if (specific) return specific;

  const communityEntry = resolveJuicewrldTrackEntry(track, { juicewrldArtwork });
  if (communityEntry?.cover) return communityEntry.cover;

  const albumHints = [...new Set([
    track.album,
    ...(Array.isArray(track.albumMemberships) ? track.albumMemberships : []),
    track.era,
  ].map(value => String(value || '').trim()).filter(Boolean))];
  for (const hint of albumHints) {
    const art = resolveAlbumArtwork(hint, { coverIndex, officialAlbumCovers, appleArtwork, juicewrldArtwork });
    if (art) return art;
  }
  if (track.status !== 'released') {
    const eraArtwork = juiceEraArtwork(track.era, juicewrldArtwork);
    if (eraArtwork) return eraArtwork;
  }
  return '';
}

export function artworkImageUrl(path, baseUrl = '') {
  const value = String(path || '');
  if (/^(?:https?:|data:|blob:)/i.test(value)) return value;
  if (!value) return '';
  return baseUrl ? new URL(value.replace(/^\.\//, ''), baseUrl).href : `./${value.replace(/^\.\//, '')}`;
}

// Recognize an exact embedded image already bundled or published in the public cover archive.
export async function bundledEmbeddedCover(cover, coverIndex) {
  if (!cover?.size || !globalThis.crypto?.subtle) return '';
  const bytes = await crypto.subtle.digest('SHA-256', await cover.arrayBuffer());
  const hash = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  const path = 'assets/covers/' + hash.slice(0, 20) + '.jpg';
  return coverIndex?.embeddedAssets?.includes(path) ? path : publishedEmbeddedArtwork(hash);
}

export function discordCoverUrl(candidates, appBase) {
  for (const candidate of candidates) {
    const value = typeof candidate === 'string' && candidate.trim();
    if (!value) continue;
    if (/^(?:\.\/)?assets\/covers\/[\w.-]+\.(?:jpe?g|png|webp|gif|avif)$/i.test(value)) {
      const root = appBase?.startsWith('https://triple9outer.github.io/WRLD-Archives/')
        ? 'https://triple9outer.github.io/WRLD-Archives/' : 'https://wrld-archives.pages.dev/';
      return new URL(value, root).href;
    }
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password && url.pathname !== '/' &&
          !/\.(?:html?|svg)$/i.test(url.pathname)) return url.href;
    } catch { /* Try the next image from the catalog. */ }
  }
  return '';
}
