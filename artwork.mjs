import { publishedEmbeddedArtwork } from './published-artwork.mjs';
import { LATEST_LEAKS } from './latest-leaks-config.mjs';
import { catalogLyricPage } from './catalog-lyric-pages.mjs';
import { editionIdentity } from './edition-identity.mjs';
import { exactEditionCover } from './exact-edition-covers.mjs';

const TRACK_EXT = /\.(mp3|m4a|mp4|flac|wav|aac|ogg|opus|aiff?|alac|avif|gif|jpe?g|png|webp)$/i;
const juiceIndexes = new WeakMap();
const storeAlbumArt = new WeakMap();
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

function identityForArtwork(title, version, remaster = false) {
  return editionIdentity({title, version, remaster});
}

function sameEdition(wanted, candidate) {
  if (wanted.edition === candidate.edition) return true;
  // Older tracker entries sometimes omit the guest credit. Never discard an explicit
  // credit, or use this exception to erase a version, demo, session or mix qualifier.
  if (wanted.edition.split('|').some(tag => tag.startsWith('feat '))) return false;
  return wanted.edition === candidate.edition.split('|').filter(tag => !tag.startsWith('feat ')).join('|');
}

function prepareJuiceIndex(juicewrldArtwork) {
  if (!juicewrldArtwork || typeof juicewrldArtwork !== 'object') return null;
  if (juiceIndexes.has(juicewrldArtwork)) return juiceIndexes.get(juicewrldArtwork);

  const songsByTitle = new Map();
  const songsById = new Map();
  const identities = new Map();
  for (const song of juicewrldArtwork.tracks || []) {
    const identity = identityForArtwork(song.title, song.versionLabel);
    const key = identity.base;
    if (!key) continue;
    identities.set(song, identity);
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

  const prepared = { songsByTitle, songsById, projectNames, eras, identities };
  juiceIndexes.set(juicewrldArtwork, prepared);
  return prepared;
}

function exactSourceId(url) {
  return /^https:\/\/juicewrld\.io\/song\/([a-z0-9_-]+)\/?$/i.exec(url || '')?.[1].toLowerCase();
}

function selectCatalogEdition(track, index) {
  const eligible = song => track.status === 'session' ? song.status === 'session'
    : track.status === 'released' ? song.status === 'released' || song.status === 'misc'
    : track.status === 'unreleased' ? ['leaked','unsurfaced','misc'].includes(song.status)
    : song.status !== 'session';

  const id = track.source === 'juicewrldio' ? track.sourceId
    : track.juicewrldIoId || exactSourceId(catalogLyricPage(track)) ||
      exactSourceId(track.sourceUrl) || exactSourceId(track.catalogUrl) || exactSourceId(track.juicewrldUrl);
  if (id) {
    const row = index.songsById.get(String(id).toLowerCase());
    if (!row || !eligible(row)) return null;
    // Reviewed metadata links may describe the song family at a different take
    // (e.g. native Rental v1 points to a v1.4 page). Never reuse that cover.
    if (track.source !== 'juicewrldio') {
      const wanted = identityForArtwork(track.title, track.version, track.remaster).edition.split('|');
      const available = index.identities.get(row).edition.split('|');
      const guests = available.filter(tag => tag.startsWith('feat '));
      // A release titled from a collaborator's perspective can list Juice as the
      // guest. Keep its reviewed edition link unless the two name different guests.
      if (wanted.some(tag => tag && !available.includes(tag) && (!tag.startsWith('feat ') || guests.length))) return null;
    }
    return row;
  }
  if (track.status === 'session') return null;

  const identity = identityForArtwork(track.title, track.version, track.remaster);
  if (!identity.base || /^(?:intro|outro|interlude|skit|untitled|freestyle)$/.test(identity.base)) return null;
  const guests = editionIdentity({title:track.title, features:track.features}).edition.split('|')
    .filter(tag => tag.startsWith('feat ') && !['feat juicethekidd','feat juice the kidd'].includes(tag));
  const aliases = Array.isArray(track.altTitles) ? track.altTitles : String(track.altTitles || '').split(/[,;]\s*/);
  const keys = [identity.base];
  for (const alias of aliases) {
    const alt = identityForArtwork(alias);
    if (alt.base && !keys.includes(alt.base) && (!alt.edition || alt.edition === identity.edition)) keys.push(alt.base);
  }
  const candidates = new Set();
  for (const key of keys) {
    for (const song of index.songsByTitle.get(key) || []) {
      const candidate = index.identities.get(song);
      if (!eligible(song) || !sameEdition(identity, candidate)) continue;
      const credits = candidate.edition.split('|').filter(tag => tag.startsWith('feat '));
      if (guests.length && !guests.every(guest => credits.includes(guest))) continue;
      candidates.add(song);
    }
    // Canonical title takes precedence over an alias shared with another composition.
    if (key === identity.base && candidates.size) break;
  }
  let rows = [...candidates];
  if (track.status === 'released' && rows.some(row => row.status === 'released')) rows = rows.filter(row => row.status === 'released');
  if (rows.length && track.era) {
    const era = normalizeArtworkName(track.era);
    const sameEra = rows.filter(row => {
      const item = index.eras.get(normalizeArtworkName(row.era));
      return [row.era,item?.name,item?.shortName].some(name => normalizeArtworkName(name) === era);
    });
    if (sameEra.length) rows = sameEra;
    else if (rows.every(row => row.era) && index.eras.has(era)) return null;
  }
  return rows.length === 1 ? rows[0] : null;
}

export function resolveJuicewrldTrackEntry(track, {juicewrldArtwork} = {}) {
  if (!track) return null;
  const index = prepareJuiceIndex(juicewrldArtwork);
  if (!index) return null;
  const featured = featuredArtwork(track);
  const song = featured ? index.songsById.get(featured.editionId) : selectCatalogEdition(track, index);
  if (!song) return null;
  if (featured) return {...song, cover:featured.cover};
  // Published provider snapshots can contain an era image in song.cover. Retain
  // the edition's metadata even when its own gallery has no associated artwork.
  if (juicewrldArtwork.sourceUrl !== 'https://juicewrld.io/developers') return song;
  const artwork = exactEditionCover(song.id);
  return {
    ...song,
    cover: artwork?.cover || '',
    coverCredit: artwork?.coverCredit || '',
    coverArtist: artwork?.coverArtist || '',
    coverOfficial: artwork?.coverOfficial ?? null,
    coverSourceUrl: artwork?.url || ''
  };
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

function appleTrackArtwork(track, appleArtwork) {
  if (track.status !== 'released' || !appleArtwork) return '';
  if (!storeAlbumArt.has(appleArtwork)) {
    const projects = (appleArtwork.albums || []).filter(item => !/\s-\s*single$/i.test(item.album || ''));
    storeAlbumArt.set(appleArtwork, new Set(projects.map(item => item.artwork)));
  }
  const wanted = identityForArtwork(track.title, track.version, track.remaster);
  const covers = new Set();
  for (const item of appleArtwork.tracks?.[normalizeArtworkName(track.title)] || []) {
    if (!/\s-\s*single$/i.test(item.album || '') || !item.artwork || storeAlbumArt.get(appleArtwork).has(item.artwork)) continue;
    const identity = identityForArtwork(item.title);
    if (identity.base === wanted.base && sameEdition(wanted, identity)) covers.add(item.artwork);
  }
  return covers.size === 1 ? [...covers][0] : '';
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

export function resolveTrackArtwork(track, { appleArtwork, juicewrldArtwork }) {
  if (!track) return '';
  const featured = featuredArtwork(track);
  if (featured) return featured.cover;

  if (track.status === 'session') return resolveJuicewrldTrackEntry(track, { juicewrldArtwork })?.cover || '';
  const storeArtwork = appleTrackArtwork(track, appleArtwork);
  if (storeArtwork) return storeArtwork;

  const communityEntry = resolveJuicewrldTrackEntry(track, { juicewrldArtwork });
  if (communityEntry) return communityEntry.cover || '';
  // The reviewed cover catalog can be newer than the bundled metadata snapshot.
  const linkedId = exactSourceId(catalogLyricPage(track));
  if (linkedId && !prepareJuiceIndex(juicewrldArtwork)?.songsById.has(linkedId)) return exactEditionCover(linkedId)?.cover || '';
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
