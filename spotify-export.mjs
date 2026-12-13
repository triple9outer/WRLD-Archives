// Only read music-related files from Spotify's unzipped account-data packages.
// Other files can contain identifiers, addresses, payments and search queries.
function fileKind(name) {
  if (/^yourlibrary(?:_?\d+)?\.json$/i.test(name)) return 'library';
  if (/^playlists?(?:_?\d+)?\.json$/i.test(name)) return 'playlists';
  if (/^(?:streaminghistory(?:_(?:music|podcast|audiobook|video))?_?\d*|streaming_history_(?:audio|video)_[\d_-]+|endsong_\d+)\.json$/i.test(name)) return 'history';
  return '';
}

const libraryKeys = [
  ['tracks', 'likedTracks', 'track'], ['albums', 'albums', 'album'],
  ['artists', 'artists', 'artist'], ['shows', 'shows', 'show'],
  ['episodes', 'episodes', 'episode'], ['audiobooks', 'audiobooks', 'audiobook'],
];
const sectionKeys = [...libraryKeys.map(([, section]) => section), 'playlists', 'topTracks', 'topArtists', 'recentTracks', 'streamingHistory'];

function string(...values) {
  return values.find(value => typeof value === 'string' && value.trim())?.trim() || '';
}

function spotifyId(uri, type) {
  const match = /^spotify:([a-z]+):([A-Za-z0-9]{22})$/.exec(uri);
  return match?.[1] === type ? match[2] : '';
}

function entry(type, name, creator, uri, album = '') {
  const title = string(name);
  if (!title) return null;
  const subtitle = string(creator);
  const id = spotifyId(uri, type);
  return {
    id: id || 'export:' + JSON.stringify([type, title, subtitle, album]),
    type, title, subtitle,
    url: id ? 'https://open.spotify.com/' + type + '/' + id : '',
    artwork: '',
    ...(album ? { album } : {}),
  };
}

function libraryItem(value, type) {
  if (!value || typeof value !== 'object') return null;
  let name = string(value[type], value[type + 'Name'], value[type + 'Title'], value.name, value.title);
  let creator = string(value.artistName, value.artist, value.author, value.publisher);
  if (type === 'artist') creator = '';
  if (type === 'episode') creator = string(value.show, value.showName, value.podcast, value.podcastName, creator);
  if (type === 'show') name = string(name, value.show, value.podcastName);
  const album = type === 'track' ? string(value.album, value.albumName) : '';
  return entry(type, name, creator, string(value.uri, value[type + 'Uri']), album);
}

function playlistItem(row) {
  if (!row || typeof row !== 'object') return null;
  for (const kind of ['track', 'episode', 'audiobook', 'localTrack']) {
    if (!row[kind]) continue;
    const value = row[kind];
    const item = kind === 'localTrack'
      ? entry('track', string(value.trackName, value.name, value.title, value), string(value.artistName), '', string(value.albumName))
      : libraryItem(value, kind);
    if (item && /^\d{4}-\d{2}-\d{2}$/.test(row.addedDate)) item.addedAt = row.addedDate;
    return item;
  }
  return null;
}

function historyItem(row) {
  if (!row || typeof row !== 'object') return null;
  const minute = /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(row.endTime);
  const utc = minute ? row.endTime.replace(' ', 'T') + ':00Z' : string(row.ts);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(utc) || !Number.isFinite(Date.parse(utc))) return null;
  const title = string(row.master_metadata_track_name, row.trackName);
  const episode = string(row.episode_name, row.episodeName);
  const book = string(row.audiobook_chapter_title, row.chapterName, row.audiobook_title, row.audiobookName);
  let item;
  if (title) {
    item = entry('track', title, string(row.master_metadata_album_artist_name, row.artistName), row.spotify_track_uri, string(row.master_metadata_album_album_name));
  } else if (episode) {
    item = entry('episode', episode, string(row.episode_show_name, row.podcastName), row.spotify_episode_uri);
  } else if (book) {
    const chapter = string(row.audiobook_chapter_title, row.chapterName);
    item = entry(chapter ? 'chapter' : 'audiobook', book, chapter ? string(row.audiobook_title, row.audiobookName) : '', chapter ? row.audiobook_chapter_uri : row.audiobook_uri);
  } else {
    return null;
  }
  const duration = row.ms_played ?? row.msPlayed;
  item.playedAt = new Date(utc).toISOString();
  item.timePrecision = minute ? 'minute' : 'second';
  if (Number.isSafeInteger(duration) && duration >= 0) item.msPlayed = duration;
  return item;
}

function playKey(item) {
  return JSON.stringify([item.playedAt.slice(0, 16), item.type, item.title, item.subtitle, item.msPlayed]);
}

// Keep repeated plays in a file, drop overlaps between account data (minute
// precision) and extended history, and make reimporting a split file idempotent.
function addHistory(history, entries) {
  const occurrences = new Map();
  for (const item of entries) {
    const key = playKey(item);
    const group = history.get(key) || { exact: new Map(), minutes: [] };
    history.set(key, group);
    const minute = item.timePrecision === 'minute';
    const instant = minute ? '' : JSON.stringify([item.playedAt, item.id]);
    const occurrenceKey = JSON.stringify([key, instant]);
    const count = (occurrences.get(occurrenceKey) || 0) + 1;
    occurrences.set(occurrenceKey, count);
    const copies = minute ? group.minutes : group.exact.get(instant) || [];
    if (copies.length < count) copies.push(item);
    if (!minute) group.exact.set(instant, copies);
  }
}

function checkSignal(signal) {
  if (signal?.aborted) throw signal.reason || new DOMException('Import canceled', 'AbortError');
}

export async function importSpotifyExport(files, { previous, signal, onProgress } = {}) {
  const selected = Array.from(files || []).filter(file => fileKind(file.name));
  if (!selected.length) throw new Error('Choose YourLibrary, Playlist, or streaming history JSON files from your unzipped music library export.');
  const prior = previous?.source === 'export' ? previous.sections || {} : {};
  const sections = Object.fromEntries(sectionKeys.map(key => [key, prior[key] || []]));
  const collections = new Map();
  const history = new Map();
  const warnings = [];
  let processed = 0;
  let unreadable = 0;

  function append(key, items) {
    if (!collections.has(key)) collections.set(key, new Map(sections[key].map(item => [item.id, item])));
    const collection = collections.get(key);
    for (const item of items) {
      if (item) collection.set(item.id, item);
      else unreadable++;
    }
  }

  let readHistory = false;
  for (const [index, file] of selected.entries()) {
    checkSignal(signal);
    onProgress?.({ section: 'export', label: file.name, completed: index, total: selected.length });
    let data;
    try {
      data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    } catch {
      warnings.push('Could not read ' + file.name + '.');
      continue;
    }
    checkSignal(signal);
    const kind = fileKind(file.name);
    if (kind === 'library' && libraryKeys.some(([key]) => Array.isArray(data?.[key]))) {
      for (const [key, section, type] of libraryKeys) {
        if (Array.isArray(data[key])) append(section, data[key].map(row => libraryItem(row, type)));
      }
    } else if (kind === 'playlists' && Array.isArray(data?.playlists)) {
      const names = new Map();
      const lists = [];
      for (const row of data.playlists) {
        const playlist = entry('playlist', row?.name, '', string(row?.uri, row?.playlistUri));
        if (!playlist || !Array.isArray(row.items)) {
          unreadable++;
          continue;
        }
        if (!playlist.url) {
          // The standard account export omits playlist IDs. Preserve separate
          // playlists that share a name, even if their tracklists are identical.
          const count = (names.get(playlist.title) || 0) + 1;
          names.set(playlist.title, count);
          playlist.id = 'export:' + JSON.stringify(['playlist', file.name.toLowerCase(), playlist.title, count]);
        }
        const items = row.items.map(playlistItem);
        playlist.items = items.filter(Boolean);
        unreadable += items.length - playlist.items.length;
        playlist.itemsStatus = items.length === playlist.items.length ? 'complete' : 'partial';
        lists.push(playlist);
      }
      append('playlists', lists);
    } else if (kind === 'history' && Array.isArray(data)) {
      if (!readHistory) {
        addHistory(history, sections.streamingHistory);
        // A stored snapshot already omits minute records matched by exact plays.
        // Restore those positions before merging another overlapping history file.
        for (const group of history.values()) {
          if (!group.minutes.length || !group.exact.size) continue;
          let matched = 0;
          for (const copies of group.exact.values()) matched += copies.length;
          group.minutes = new Array(matched).concat(group.minutes);
        }
        readHistory = true;
      }
      const entries = data.map(historyItem);
      const readable = entries.filter(Boolean);
      unreadable += entries.length - readable.length;
      addHistory(history, readable);
    } else {
      warnings.push('Unrecognized format in ' + file.name + '.');
      continue;
    }
    processed++;
  }
  checkSignal(signal);
  if (!processed) throw new Error('No readable music library data was found in the selected files.');
  for (const [key, collection] of collections) sections[key] = Array.from(collection.values());
  if (readHistory) {
    const entries = [];
    for (const { exact, minutes } of history.values()) {
      let exactCount = 0;
      for (const copies of exact.values()) {
        for (const item of copies) entries.push(item);
        exactCount += copies.length;
      }
      for (let i = exactCount; i < minutes.length; i++) entries.push(minutes[i]);
    }
    sections.streamingHistory = entries.sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  }
  if (unreadable) warnings.push(`${unreadable} entries lacked readable music details.`);
  onProgress?.({ section: 'export', label: 'Imported files', completed: selected.length, total: selected.length });
  return { source: 'export', spotifyId: '', importedAt: new Date().toISOString(), sections, warnings };
}
