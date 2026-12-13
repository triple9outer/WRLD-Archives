import { importSpotifyExport } from './spotify-export.mjs';
import { SPOTIFY_SECTIONS } from './spotify-library.mjs';

const collections = { ...SPOTIFY_SECTIONS, streamingHistory: 'Streaming history' };

let database;
function openLibrary() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('wrld-spotify-library', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('imports');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { database = undefined; throw error; });
  }
  return database;
}

async function storedImport(userId, source, change) {
  const db = await openLibrary();
  const key = [userId, source];
  return new Promise((resolve, reject) => {
    const tx = db.transaction('imports', change === undefined ? 'readonly' : 'readwrite');
    const store = tx.objectStore('imports');
    const request = change === undefined ? store.get(key) : change === null ? store.delete(key) : store.put(change, key);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('Browser storage is unavailable.'));
  });
}

function listLength(key) {
  try {
    const items = JSON.parse(localStorage.getItem(key));
    return Array.isArray(items) ? items.length : 0;
  } catch { return 0; }
}

function spotifyLink(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.origin === 'https://open.spotify.com' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function initAccountHub(dialog, { authorizeSpotify, importSpotify }) {
  const $ = id => dialog.querySelector('#' + id);
  const tabs = Array.from(dialog.querySelectorAll('[data-hub-tab]'));
  const panels = tabs.map(button => $(button.getAttribute('aria-controls')));
  const results = $('hubResults');
  const sectionSelect = $('hubSection');
  const search = $('hubSearch');
  const pageSize = 40;
  let userId = '', canImport = false, spotifyAvailable = true;
  let saved = {}, source = 'linked', playlist = null, visible = pageSize;
  let storageReady = Promise.resolve(), restoring = false, operation, generation = 0, warningEntries = [];

  const syncKey = 'wrld-spotify-library-changed';
  const pendingChanges = new Set();
  let readingVersion = null;

  function notifySaved(owner, kind) {
    try {
      localStorage.setItem(syncKey, JSON.stringify({ owner, kind, nonce: Math.random() }));
    } catch { /* IndexedDB still holds the committed import if localStorage is unavailable. */ }
  }

  async function refreshChanged() {
    const version = generation;
    if (readingVersion === version || restoring || operation || !userId || !pendingChanges.size) return;
    readingVersion = version;
    try {
      while (pendingChanges.size && generation === version && !operation) {
        const [kind] = pendingChanges;
        pendingChanges.delete(kind);
        const snapshot = await storedImport(userId, kind);
        if (generation !== version) return;
        if (operation) { pendingChanges.add(kind); return; }
        saved[kind] = snapshot;
        if (source === kind && playlist) playlist = snapshot?.sections?.playlists?.find(p => p.id === playlist.id) || null;
        renderBrowse();
      }
    } catch {
      if (generation === version) status('Could not read the updated library from this device.', true);
    } finally {
      if (readingVersion === version) readingVersion = null;
    }
  }

  window.addEventListener('storage', event => {
    if (event.key !== syncKey || !event.newValue || !userId) return;
    let change;
    try { change = JSON.parse(event.newValue); } catch { return; }
    if (change?.owner !== userId || !['files','linked'].includes(change.kind)) return;
    pendingChanges.add(change.kind);
    void refreshChanged();
  });

  function status(text = '', error = false) {
    const node = $('hubImportStatus');
    node.textContent = error ? text.replace(/https?:\/\/[^\s<>()]+/gi, 'the music service').replace(/\bSpotify\b/gi, 'the music service') : text;
    node.toggleAttribute('data-error', error);
  }

  function showWarnings(items = []) {
    if (items === warningEntries) return;
    warningEntries = items;
    const details = $('hubWarnings');
    details.querySelector('ul').replaceChildren(...items.map(entry => make('li', String(entry).replace(/\bSpotify\b/gi, 'the music service'))));
    details.hidden = !items.length;
    details.open = false;
  }

  function updateControls() {
    $('hubImportSpotify').hidden = !spotifyAvailable;
    $('hubImportSpotify').disabled = restoring || !!operation;
    $('hubImportFiles').disabled = restoring || !!operation;
    $('hubRemoveImport').disabled = restoring || !!operation;
    $('hubImportSpotify').textContent = canImport
      ? (saved.linked ? 'Refresh from music account' : 'Import from music account')
      : (saved.linked ? 'Reconnect to refresh library' : 'Connect and import music library');
  }

  function selectTab(name) {
    tabs.forEach((button, index) => {
      const active = button.dataset.hubTab === name;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      panels[index].hidden = !active;
    });
    if (name === 'profile') renderMetrics();
  }

  function renderMetrics() {
    $('hubFavorites').textContent = document.getElementById('favoriteCount')?.textContent || '0';
    $('hubPlaylists').textContent = listLength('jw-playlists-v1').toLocaleString();
    $('hubProjects').textContent = listLength('jw-reimagined-saved-v1').toLocaleString();
  }

  const libraryStatus = $('cloudSyncStatus');
  new MutationObserver(() => {
    if (userId && dialog.open && !$('hubProfilePanel').hidden) renderMetrics();
  }).observe(libraryStatus, { childList: true, characterData: true, subtree: true });

  tabs.forEach((button, index) => {
    button.addEventListener('click', () => selectTab(button.dataset.hubTab));
    button.addEventListener('keydown', event => {
      const target = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      tabs[target].focus();
      selectTab(tabs[target].dataset.hubTab);
    });
  });

  for (const action of ['Playlists', 'History']) {
    $('hubOpen' + action).addEventListener('click', () => {
      dialog.close();
      document.getElementById('homeOpen' + action)?.click();
    });
  }

  function entries() {
    return playlist ? (playlist.items || []) : (saved[source]?.sections?.[sectionSelect.value] || []);
  }

  function renderResults() {
    const query = search.value.trim().toLocaleLowerCase();
    const all = entries();
    const hits = query ? all.filter(item => [item.title, item.subtitle].some(part => part?.toLocaleLowerCase().includes(query))) : all;
    const page = hits.slice(0, visible);
    const fragment = document.createDocumentFragment();
    for (const item of page) {
      const row = make('li');
      const info = make('div', null, 'hubItemText');
      info.append(make('strong', item.title || 'Untitled'));
      if (item.subtitle) info.append(make('small', item.subtitle));
      if (item.playedAt) {
        const stamp = new Date(item.playedAt);
        if (!Number.isNaN(stamp.valueOf())) info.append(make('small', stamp.toLocaleString()));
      }
      if (item.artwork && source === 'linked') {
        const img = document.createElement('img');
        img.alt = '';
        img.className = 'hubItemCover';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.width = img.height = 40;
        // Only the Spotify API importer supplies validated CDN artwork URLs.
        img.src = item.artwork;
        img.addEventListener('error', () => img.remove(), { once: true });
        row.append(img);
      }
      row.append(info);
      if (!playlist && sectionSelect.value === 'playlists' && Array.isArray(item.items)) {
        const button = make('button', 'View items', 'secondary');
        button.type = 'button';
        button.setAttribute('aria-label', 'View items in ' + (item.title || 'playlist'));
        button.addEventListener('click', () => {
          playlist = item; search.value = ''; visible = pageSize;
          renderResults();
          $('hubBack').focus();
        });
        row.append(button);
      }
      const href = spotifyLink(item.url);
      if (href) {
        const link = make('a', 'Open original ↗');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', 'Open ' + (item.title || 'item') + ' in your music service (opens in a new tab)');
        row.append(link);
      }
      fragment.append(row);
    }
    results.replaceChildren(fragment);
    $('hubCollectionHeading').textContent = playlist?.title || collections[sectionSelect.value] || 'Collection';
    $('hubBack').hidden = !playlist;
    $('hubMore').hidden = page.length >= hits.length;
    $('hubResultsCount').textContent = hits.length
      ? `${page.length.toLocaleString()} of ${hits.length.toLocaleString()} items`
      : query ? 'No matching items.' : 'No items were available in this collection.';
  }

  function renderBrowse(reset = false) {
    if (!saved[source]) source = saved.linked ? 'linked' : 'files';
    const current = saved[source];
    $('hubBrowse').hidden = !current;
    $('hubSourceLabel').hidden = !(saved.linked && saved.files);
    $('hubSource').value = source;
    if (reset) { playlist = null; visible = pageSize; search.value = ''; }
    const section = sectionSelect.value;
    const options = Object.keys(collections).filter(key => Array.isArray(current?.sections?.[key]));
    sectionSelect.replaceChildren(...options.map(key => new Option(collections[key] + ' (' + current.sections[key].length.toLocaleString() + ')', key)));
    sectionSelect.value = (!reset && options.includes(section)) ? section : options.find(key => current.sections[key].length) || options[0] || '';
    $('hubRemoveImport').textContent = 'Remove this import';
    showWarnings(current?.warnings || []);
    renderResults();
    updateControls();
  }

  async function readSaved(owner, version) {
    try {
      const [linked, files] = await Promise.all([storedImport(owner, 'linked'), storedImport(owner, 'files')]);
      if (version !== generation) return;
      saved = { linked, files };
      source = linked ? 'linked' : 'files';
      renderBrowse(true);
    } catch {
      if (version === generation) status('This browser could not open your saved music library.', true);
    } finally {
      if (version === generation) { restoring = false; updateControls(); void refreshChanged(); }
    }
  }

  function setSession(user, options = {}) {
    const nextId = user?.id || '';
    canImport = !!options.canImport;
    spotifyAvailable = options.spotifyAvailable !== false;
    const name = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.user_metadata?.user_name || user?.email || user?.phone || '';
    $('hubMonogram').textContent = name.trim().split(/\s+/u).slice(0,2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase();
    if (nextId !== userId) {
      generation++;
      pendingChanges.clear();
      operation?.abort();
      operation = undefined;
      userId = nextId;
      saved = {};
      source = 'linked';
      restoring = !!userId;
      status();
      renderBrowse(true);
      selectTab('profile');
      storageReady = userId ? readSaved(userId, generation) : Promise.resolve();
    }
    if (dialog.open) renderMetrics();
    updateControls();
  }

  async function runImport(kind, files) {
    const version = generation;
    await storageReady;
    if (!userId || generation !== version || operation) return;
    const controller = new AbortController();
    operation = controller;
    updateControls();
    try {
      if (kind === 'linked' && !canImport) {
        status('Opening your music account to authorize library access…');
        await authorizeSpotify();
        return;
      }
      const owner = userId;
      const options = {
        previous: saved[kind],
        signal: controller.signal,
        onProgress(detail) {
          if (version !== generation) return;
          if (detail.playlist) {
            status('Playlist ' + detail.index + ' of ' + detail.total + ' · ' + detail.playlist + ' · ' + detail.count.toLocaleString() + ' items');
            return;
          }
          const label = detail.label || collections[detail.section] || 'Music library';
          const count = detail.count ?? detail.completed;
          status(label + (count == null ? '…' : ' · ' + count.toLocaleString() + (detail.total == null ? '' : ' / ' + detail.total.toLocaleString())));
        }
      };
      status('Reading your music library…');
      const snapshot = kind === 'files' ? await importSpotifyExport(files, options) : await importSpotify(options);
      if (generation !== version || controller.signal.aborted) return;
      saved[kind] = snapshot;
      source = kind;
      renderBrowse(true);
      try {
        await storedImport(owner, kind, snapshot);
        notifySaved(owner, kind);
        if (generation === version) status(snapshot.warnings?.length ? 'Import saved. Check import details for unavailable items.' : 'Import saved on this device.');
      } catch {
        if (generation === version) status('Import is open for this session. Browser storage could not save it.', true);
      }
    } catch (error) {
      if (generation === version && !controller.signal.aborted) status(error?.message || 'Could not import your music library.', true);
    } finally {
      if (generation === version && operation === controller) { operation = undefined; updateControls(); void refreshChanged(); }
    }
  }

  $('hubRemoveImport').addEventListener('click', async event => {
    const owner = userId, kind = source, version = generation;
    if (!owner || operation || !saved[kind]) return;
    if (!window.confirm('Remove this music library import from WRLD Archives on this device?')) return;
    const button = event.currentTarget;
    const lock = new AbortController();
    operation = lock;
    button.disabled = true;
    updateControls();
    try {
      await storedImport(owner, kind, null);
      notifySaved(owner, kind);
      if (generation !== version) return;
      delete saved[kind];
      renderBrowse(true);
      status('Import removed from this device.');
    } catch {
      if (generation === version) status('Could not remove the saved import. Try again.', true);
    } finally {
      if (generation === version && operation === lock) { operation = undefined; updateControls(); void refreshChanged(); }
    }
  });
  $('hubImportSpotify').addEventListener('click', () => runImport('linked'));
  $('hubImportFiles').addEventListener('click', () => $('hubSpotifyFiles').click());
  $('hubSpotifyFiles').addEventListener('change', event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length) void runImport('files', files);
  });
  $('hubSource').addEventListener('change', event => { source = event.target.value; status(); renderBrowse(true); });
  sectionSelect.addEventListener('change', () => { playlist = null; visible = pageSize; search.value = ''; renderResults(); });
  search.addEventListener('input', () => { visible = pageSize; renderResults(); });
  $('hubBack').addEventListener('click', () => { playlist = null; visible = pageSize; search.value = ''; renderResults(); sectionSelect.focus(); });
  $('hubMore').addEventListener('click', () => { visible += pageSize; renderResults(); });

  return {
    setSession,
    async openSpotify({ importNow = false } = {}) {
      selectTab('spotify');
      if (importNow) await runImport('linked');
    }
  };
}
