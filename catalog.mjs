import { LATEST_LEAKS } from './latest-leaks-config.mjs';

const SUPPORTED_CATEGORIES = new Set(['released', 'unreleased', 'unsurfaced']);
const LEAKED_API_EDITIONS = new Set(LATEST_LEAKS
  .filter(entry => entry.nativeSourceId)
  .map(entry => String(entry.nativeSourceId)));
const SEARCH_INDEX = new WeakMap();
const PROJECT_ALBUMS = new Map([
  ['too many|v1', 'The Outsiders'],
  ['off the rip|v1', 'The Outsiders'],
]);

// Presentation only. Preserve original metadata, including titles and artist credits.
export function displayEdition(value) {
  return String(value ?? '')
    .replace(/\bSoundCloud (?=single\b|singles & features\b)/gi, 'audio ')
    .replace(/\bYouTube (?=single\b|singles & features\b)/gi, 'video ')
    .replace(/^(audio|video)\b/, label => label[0].toUpperCase() + label.slice(1));
}

export function displayArchiveNote(note) {
  return String(note ?? '')
    .replace(/\b(?:on|to|via) (?:SoundCloud|YouTube|Spotify|Apple Music)\b/gi, 'online')
    .replace(/\b(?:on|to|via) (?:Instagram|Twitter|TikTok) Live\b/gi, 'during a livestream')
    .replace(/\b(?:on|to|via) (?:Instagram|Twitter|TikTok)\b/gi, 'on social media');
}

export function normalizeCatalogKey(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function catalogTrackKey(track) {
  return `${normalizeCatalogKey(track.title)}|${normalizeCatalogKey(track.version)}`;
}

export function nativeListeningUrl(track) {
  if (track?.source !== 'juicewrldapi' || track.nativeHasAudio !== true ||
      track.remaster || !['released','unreleased'].includes(track.sourceCategory) ||
      !/^[1-9]\d*$/.test(String(track.sourceId))) return '';
  // An archive tag can change before the provider publishes this edition.
  // Older cached rows have no provider category until their next catalog sync.
  if (hasApiLeakCorrection(track.sourceId) && track.sourceCategory === 'unreleased' &&
      track.nativeSourceCategory !== 'unreleased') return '';
  return 'https://player.juicewrldapi.com/track/'+track.sourceId;
}

export function hasApiLeakCorrection(id) {
  const editionId = typeof id === 'number' ? String(id) : id;
  return LEAKED_API_EDITIONS.has(editionId);
}

export function effectiveApiCategory(id, category) {
  return category === 'unsurfaced' && hasApiLeakCorrection(id) ? 'unreleased' : category;
}

export function normalizeApiSong(song) {
  if (!song || !SUPPORTED_CATEGORIES.has(song.category)) return null;
  const rawTitle = String(song.name || song.track_titles?.[0] || '').trim();
  if (!rawTitle) return null;

  const versionMatch = rawTitle.match(/\s*[[(](v\d+(?:\.\d+)?)[\])]\s*$/i);
  const title = rawTitle.replace(/\s*[[(]v\d+(?:\.\d+)?[\])]\s*$/i, '').trim();
  const version = String(song.version_title || versionMatch?.[1] || '');
  const versionKey = normalizeCatalogKey(version);
  const album = PROJECT_ALBUMS.get(`${normalizeCatalogKey(title)}|${versionKey}`) || String(song.album || '').trim();
  const era = typeof song.era === 'object' ? song.era?.name : song.era;
  const category = effectiveApiCategory(song.id, song.category);
  const status = category === 'released' ? 'released' : 'unreleased';

  return {
    title,
    version,
    status,
    leakStatus: category === 'unsurfaced' ? 'unleaked' : 'leaked',
    source: 'juicewrldapi',
    sourceId: song.id == null ? '' : String(song.id),
    sourceCategory: category,
    ...(hasApiLeakCorrection(song.id) ? { nativeSourceCategory: song.upstream_category ?? song.category } : {}),
    ...(typeof song.has_audio === 'boolean' ? {nativeHasAudio:song.has_audio} :
      typeof song.path === 'string' || song.path === null ? {nativeHasAudio:Boolean(song.path?.trim())} : {}),
    ...(typeof song.has_synced_lyrics === 'boolean' && typeof song.has_lyrics === 'boolean'
      ? {nativeLyricsKind:song.has_synced_lyrics ? 'timed' : song.has_lyrics ? 'plain' : ''} : {}),
    album,
    albumMemberships: Array.isArray(song.albumMemberships) ? [...new Set(song.albumMemberships.map(String))] : (album ? [album] : []),
    era: String(era || ''),
    altTitles: Array.isArray(song.track_titles) ? song.track_titles : [],
    features: String(song.credited_artists || ''),
    producers: String(song.producers || ''),
    engineers: String(song.engineers || ''),
    recorded: String(song.record_dates || ''),
    duration: String(song.length || ''),
    releaseDate: String(song.release_date || ''),
    bpm: song.bpm == null ? '' : String(song.bpm),
    key: String(song.key || ''),
  };
}

export function mergeApiCatalog(existingTracks, apiSongs, createId = () => crypto.randomUUID()) {
  const tracks = existingTracks.map(track => ({ ...track }));
  const songs = apiSongs.map(normalizeApiSong).filter(Boolean);
  const byEdition = new Map();
  const existingByName = new Map();
  const incomingByName = new Map();
  const editionKey = (track, name) => track.sourceId ? 'id:' + track.sourceId : 'name:' + name;

  for (const track of tracks) {
    const name = catalogTrackKey(track);
    if (track.source === 'juicewrldapi') byEdition.set(editionKey(track, name), track);
    if (track.status !== 'session') existingByName.set(name, existingByName.has(name) ? null : track);
  }
  // A local row can inherit an ID only when the whole batch agrees on its edition.
  // Repeated appearances of one ID on different albums still count as one edition.
  for (const song of songs) {
    const name = catalogTrackKey(song);
    if (!incomingByName.has(name)) incomingByName.set(name, song.sourceId);
    else if (incomingByName.get(name) !== song.sourceId) incomingByName.set(name, null);
  }

  const primaryAlbums = new Set();
  let added = 0;
  let updated = 0;

  for (const normalized of songs) {
    const name = catalogTrackKey(normalized);
    const key = editionKey(normalized, name);
    let track = byEdition.get(key);
    if (!track && incomingByName.get(name) === normalized.sourceId) {
      const candidate = existingByName.get(name);
      if (candidate && !candidate.sourceId && (!candidate.source || candidate.source === normalized.source)) {
        track = candidate;
      }
    }

    if (track) {
      byEdition.set(key, track);
      if (track.status !== normalized.status) {
        track.status = normalized.status;
        updated++;
      }
      if (track.source !== normalized.source || track.sourceId !== normalized.sourceId) {
        delete track.nativeHasAudio;
        delete track.nativeSourceCategory;
        track.source = normalized.source;
        track.sourceId = normalized.sourceId;
        updated++;
      }
      if (track.sourceCategory !== normalized.sourceCategory) {
        track.sourceCategory = normalized.sourceCategory;
        updated++;
      }
      if (normalized.nativeSourceCategory !== undefined && track.nativeSourceCategory !== normalized.nativeSourceCategory) {
        track.nativeSourceCategory = normalized.nativeSourceCategory;
        updated++;
      }
      if (normalized.nativeLyricsKind !== undefined && track.nativeLyricsKind !== normalized.nativeLyricsKind) {
        track.nativeLyricsKind = normalized.nativeLyricsKind;
        updated++;
      }
      if (normalized.nativeHasAudio !== undefined && track.nativeHasAudio !== normalized.nativeHasAudio) {
        track.nativeHasAudio=normalized.nativeHasAudio;
        updated++;
      }
      const leakStatus = track.remaster ? 'unleaked' : normalized.leakStatus;
      if (normalized.status === 'unreleased' && track.leakStatus !== leakStatus) {
        track.leakStatus = leakStatus;
        updated++;
      }
      for (const [field, value] of Object.entries(normalized)) {
        if (['title', 'version', 'status', 'leakStatus', 'source', 'sourceId', 'sourceCategory'].includes(field)) continue;
        const empty = !track[field] || (Array.isArray(track[field]) && track[field].length === 0);
        const authoritativeAlbum = field === 'album' && normalized.status === 'unreleased' && !primaryAlbums.has(track);
        if (Array.isArray(value) && !value.length) continue;
        if (field === 'albumMemberships') {
          const current = track.albumMemberships || (track.album ? [track.album] : []);
          const memberships = [...new Set([...current, ...value])];
          if (!track.albumMemberships || memberships.length !== current.length) {
            track.albumMemberships = memberships;
            updated++;
          }
          continue;
        }
        if (value && (authoritativeAlbum ? track[field] !== value : empty)) {
          track[field] = value;
          updated++;
        }
      }
      if (normalized.album) primaryAlbums.add(track);
      continue;
    }

    track = {
      id: createId(),
      ...normalized,
      single: false,
      year: normalized.releaseDate ? normalized.releaseDate.slice(0, 4) : '',
      url: '',
      hasAudio: false,
      notes: '',
    };
    tracks.push(track);
    byEdition.set(key, track);
    if (normalized.album) primaryAlbums.add(track);
    added++;
  }

  return { tracks, added, updated };
}

export function mergeApiAlbums(existingTracks, albums, createId = () => crypto.randomUUID()) {
  const songs = [];
  for (const album of albums || []) {
    const albumTitle = String(album?.title || '').trim();
    if (!albumTitle || !Array.isArray(album.songs)) continue;
    for (const entry of album.songs) {
      const song = entry?.song;
      if (!song?.name) continue;
      songs.push({
        ...song,
        album: albumTitle,
        albumMemberships: [albumTitle],
        release_date: album.release_date || '',
      });
    }
  }
  return mergeApiCatalog(existingTracks, songs, createId);
}

export function filterCatalogTracks(tracks, options = {}) {
  const {
    query = '', status = 'all', leakStatus = 'all', favoriteOnly = false,
    album = '', singlesOnly = false, remastersOnly = false, sortMode = 'az', recentIds = [],
  } = options;
  const normalizedQuery = normalizeCatalogKey(query);
  const matches = tracks.filter(track => {
    const group = track.album || (track.status === 'unreleased' ? 'Unreleased' : 'Other released');
    if (status !== 'all' && track.status !== status) return false;
    if (leakStatus !== 'all' && !(track.status === 'unreleased' && (track.remaster ? 'unleaked' : track.leakStatus || 'leaked') === leakStatus)) return false;
    const memberships = track.albumMemberships || (track.album ? [track.album] : []);
    if (album && group !== album && !memberships.some(name => normalizeCatalogKey(name) === normalizeCatalogKey(album))) return false;
    if (favoriteOnly && !track.favorite) return false;
    if (singlesOnly && !track.single) return false;
    if (remastersOnly && !track.remaster) return false;
    if (!normalizedQuery) return true;
    let haystack = SEARCH_INDEX.get(track);
    if (!haystack) {
      haystack = normalizeCatalogKey([
        track.title, track.album, track.albumMemberships, track.version, track.altTitles, track.producers,
        track.engineers, track.features, track.era, track.recorded, track.releaseDate,
        track.status === 'session' ? 'Studio session' : '',
      ].join(' '));
      SEARCH_INDEX.set(track, haystack);
    }
    return haystack.includes(normalizedQuery) || Boolean(track.driveArchivePaths?.some(path=>normalizeCatalogKey(path).includes(normalizedQuery)));
  });

  const compareTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
  const recentOrder = new Map((Array.isArray(recentIds) ? recentIds : []).map((id, index) => [String(id), index]));
  matches.sort((a, b) => {
    if (sortMode === 'recorded' || sortMode === 'recorded-desc') {
      const left=recordingDateKey(a.recorded), right=recordingDateKey(b.recorded);
      if(left===null || right===null)return Number(left===null)-Number(right===null)||compareTitle(a,b);
      return (sortMode==='recorded'?left-right:right-left) || compareTitle(a,b);
    }
    if (sortMode === 'za') return compareTitle(b, a);
    if (sortMode === 'year') return String(a.year || '9999').localeCompare(String(b.year || '9999'));
    if (sortMode === 'favorites') return Number(!!b.favorite) - Number(!!a.favorite) || compareTitle(a, b);
    if (sortMode === 'recent') {
      return (recentOrder.get(String(a.id)) ?? Number.MAX_SAFE_INTEGER)
        - (recentOrder.get(String(b.id)) ?? Number.MAX_SAFE_INTEGER) || compareTitle(a, b);
    }
    return compareTitle(a, b);
  });
  return matches;
}

export function recordingDateKey(value) {
  const raw = String(value || '').trim();
  const y = '(?:19|20)\\d{2}';
  const iso = raw.match(new RegExp('\\b(' + y + ')[-/.](\\d{1,2})(?:[-/.](\\d{1,2}))?(?![\\d./-])'));
  const us = raw.match(new RegExp('\\b(\\d{1,2})[-/.](\\d{1,2})[-/.](' + y + ')\\b'));
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const named = raw.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(?:(\d{1,2})(?:st|nd|rd|th)?(?:\s*[-–]\s*\d{1,2})?[,]?\s+)?((?:19|20)\d{2})\b/i);
  let year, month = 0, day = 0;
  if (named) {
    year = Number(named[3]); month = months.indexOf(named[1].slice(0,3).toLowerCase()) + 1; day = Number(named[2] || 0);
  } else if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3] || 0);
  } else if (us) {
    year = Number(us[3]); month = Number(us[1]); day = Number(us[2]);
  } else {
    const partial = raw.match(new RegExp('\\b(' + y + ')\\b'));
    return partial ? Number(partial[1])*10000 : null;
  }
  if (month < 1 || month > 12 || (day === 0 && (us || iso?.[3] || named?.[2])) ||
      day > new Date(Date.UTC(year,month,0)).getUTCDate()) return null;
  return year*10000 + month*100 + day;
}

export function filterLibraryDetails(rows, { listened, type, stats }) {
  const categories = {
    freestyle: /\bfreestyle\b/i, instrumental: /\b(instrumental|beat only)\b/i,
    edit: /\b(stem(?:s)?|session edit|mashup|fan edit)\b/i, snippet: /\bsnippet\b/i,
    session: /\b(session|studio takes?)\b/i, acapella: /\b(a\s?cap+p?ella|raw vocals?|isolated vocals?)\b/i
  };
  return rows.filter(t=>{
    const played = (stats?.[t.id]?.plays || 0)>0;
    if ((listened==='heard' && !played) || (listened==='unheard' && played)) return false;
    return !categories[type] || categories[type].test([t.title,t.version,t.sourceCategory,t.tags,t.altTitles].join(' '));
  });
}
