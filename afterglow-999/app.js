let releases = [
  { id: 'juiced-up', title: 'JUICED UP THE EP', year: 2016, kind: 'ep', type: 'EP', tone: 1, glyph: '✳', posthumous: false, tracks: ['I Swear', 'Dome', 'Lost Too Many'], description: 'An early snapshot from the beginnings of Juice WRLD’s public catalog.' },
  { id: 'affliction', title: 'Affliction', year: 2017, kind: 'ep', type: 'EP', tone: 4, glyph: 'A', posthumous: false, tracks: ['Affliction', 'Let Me Know', 'You Don’t Know Me'], description: 'A short early project from the period when his sound was taking shape.' },
  { id: 'heartbroken', title: 'Heartbroken in Hollywood 9 9 9', year: 2017, kind: 'ep', type: 'EP', tone: 6, glyph: '♡', posthumous: false, tracks: ['Moonlight', 'Two Cups', 'Eyes Closed'], description: 'An early release that helped establish the 999 identity.' },
  { id: '999', title: 'JuiceWRLD 9 9 9', year: 2017, kind: 'mixtape', type: 'Mixtape', tone: 10, glyph: '999', posthumous: false, tracks: ['Lucid Dreams', 'All Girls Are the Same', 'Let Me Know'], description: 'The project that introduced more listeners to Juice WRLD’s melodic style.' },
  { id: 'nothings-different', title: 'Nothing’s Different', year: 2017, kind: 'ep', type: 'EP', tone: 2, glyph: '∿', posthumous: false, tracks: ['All Girls Are the Same', 'Let Me Know', 'Autograph'], description: 'An early project from the years before the major-label albums.' },
  { id: 'goodbye', title: 'Goodbye & Good Riddance', year: 2018, kind: 'studio', type: 'Studio album', tone: 1, posthumous: false, tracks: ['All Girls Are the Same', 'Lucid Dreams', 'Lean wit Me', 'Wasted', 'Armed and Dangerous'], description: 'The debut studio album, a defining release in Juice WRLD’s catalog.' },
  { id: 'too-soon', title: 'Too Soon...', year: 2018, kind: 'ep', type: 'EP', tone: 3, posthumous: false, tracks: ['Legends', 'Rich and Blind'], description: 'A two-track release dedicated to the memory of fellow artists.' },
  { id: 'wrld-drugs', title: 'WRLD ON DRUGS', year: 2018, kind: 'mixtape', type: 'Collaborative mixtape', tone: 7, posthumous: false, tracks: ['Fine China', 'Jet Lag', 'Hard Work Pays Off'], description: 'A collaborative project with Future, released in 2018.' },
  { id: 'death-race', title: 'Death Race for Love', year: 2019, kind: 'studio', type: 'Studio album', tone: 2, posthumous: false, tracks: ['Robbery', 'Hear Me Calling', 'Fast', 'Flaws and Sins'], description: 'The second studio album, released in 2019.' },
  { id: 'legends', title: 'Legends Never Die', year: 2020, kind: 'studio', type: 'Studio album', tone: 3, posthumous: true, tracks: ['Righteous', 'Wishing Well', 'Come & Go', 'Conversations'], description: 'The first posthumous studio album, released in 2020.' },
  { id: 'fighting-demons', title: 'Fighting Demons', year: 2021, kind: 'studio', type: 'Studio album', tone: 8, posthumous: true, tracks: ['Already Dead', 'Burn', 'Cigarettes', 'Feline'], description: 'A posthumous studio album released in 2021.' },
  { id: 'pre-party', title: 'The Pre-Party', year: 2024, kind: 'ep', type: 'EP', tone: 5, posthumous: true, tracks: ['World Tour', 'Lightyears'], description: 'An official EP released in 2024 ahead of the final studio album.' },
  { id: 'party-never-ends', title: 'The Party Never Ends', year: 2024, kind: 'studio', type: 'Studio album', tone: 9, posthumous: true, tracks: ['AGATS2 (Insecure)', 'Lace It', 'Empty Out Your Pockets'], description: 'The fifth studio album, released in 2024.' },
  { id: 'party-never-ends-2', title: 'The Party Never Ends 2.0', year: 2024, kind: 'expanded', type: 'Expanded edition', tone: 9, posthumous: true, tracks: ['Cuffed', 'Party By Myself', 'Misfit', 'Empty Out Your Pockets'], description: 'The expanded 2024 edition of The Party Never Ends, with additional officially released tracks.' },
  { id: 'legends-five-year', title: 'Legends Never Die (5 Year Anniversary Edition)', year: 2025, kind: 'expanded', type: 'Anniversary edition', tone: 3, posthumous: true, tracks: ['Righteous', 'Wishing Well', 'In My Head', 'Face 2 Face', 'The Way'], description: 'A five-year edition of the 2020 album, listed by the official label and artist catalog.' },
  { id: 'goodbye-five-year', title: 'Goodbye & Good Riddance (5 Year Anniversary Edition) [Deluxe]', year: 2023, kind: 'expanded', type: 'Deluxe edition', tone: 1, posthumous: true, tracks: ['All Girls Are the Same', 'Lucid Dreams', 'Armed and Dangerous'], description: 'An expanded anniversary edition of the 2018 debut album.' },
  { id: 'fighting-demons-complete', title: 'Fighting Demons (Complete Edition)', year: 2022, kind: 'expanded', type: 'Complete edition', tone: 8, posthumous: true, tracks: ['Already Dead', 'Burn', 'Cigarettes', 'Go Hard 2.0'], description: 'The complete edition adds officially released material to the 2021 album.' },
  { id: 'death-race-bonus', title: 'Death Race for Love (Bonus Track Version)', year: 2019, kind: 'expanded', type: 'Bonus track edition', tone: 2, posthumous: false, tracks: ['Robbery', 'Hear Me Calling', 'Fast', 'Flaws and Sins'], description: 'A bonus-track edition of the 2019 studio album.' },
  { id: 'pre-party-extended', title: 'The Pre-Party (Extended)', year: 2024, kind: 'ep', type: 'Extended EP', tone: 5, posthumous: true, tracks: ['World Tour', 'Lightyears'], description: 'The extended edition of the official 2024 EP.' },
  { id: 'agats2-alt', title: 'AGATS2 (Insecure) [Alternate Versions 2]', year: 2024, kind: 'ep', type: 'EP', tone: 9, posthumous: true, tracks: ['AGATS2 (Insecure)'], description: 'An official alternate-version EP associated with The Party Never Ends.' },
  { id: 'we-dont-get-along', title: 'We Don’t Get Along', year: 2026, kind: 'single', type: 'Single · Juice WRLD & Marshmello', tone: 6, posthumous: true, tracks: ['We Don’t Get Along'], description: 'The latest official single on Juice WRLD’s artist catalog, released in 2026.' },
  { id: 'the-way', title: 'The Way', year: 2025, kind: 'single', type: 'Single · Juice WRLD & XXXTENTACION', tone: 4, posthumous: true, tracks: ['The Way'], description: 'An officially released collaboration between Juice WRLD and XXXTENTACION.' },
  { id: 'whoa-remix', title: 'whoa (mind in awe) [Remix]', year: 2025, kind: 'single', type: 'Single · XXXTENTACION & Juice WRLD', tone: 7, posthumous: true, tracks: ['whoa (mind in awe) [Remix]'], description: 'An officially released remix featuring Juice WRLD and XXXTENTACION.' },
  { id: 'best-friend', title: 'Best Friend', year: 2024, kind: 'single', type: 'Single · Juice WRLD & Fall Out Boy', tone: 6, posthumous: true, tracks: ['Best Friend'], description: 'An official 2024 collaboration with Fall Out Boy.' },
  { id: 'celebrate', title: 'Celebrate', year: 2024, kind: 'single', type: 'Single · Juice WRLD & Offset', tone: 10, posthumous: true, tracks: ['Celebrate'], description: 'An official 2024 collaboration with Offset.' },
  { id: 'the-light', title: 'The Light', year: 2023, kind: 'single', type: 'Single', tone: 3, posthumous: true, tracks: ['The Light'], description: 'An officially released standalone single from 2023.' },
  { id: 'in-my-head', title: 'In My Head', year: 2022, kind: 'single', type: 'Single', tone: 2, posthumous: true, tracks: ['In My Head'], description: 'A standalone single, later featured in official anniversary-era catalog material.' },
  { id: 'face-2-face', title: 'Face 2 Face', year: 2022, kind: 'single', type: 'Single', tone: 4, posthumous: true, tracks: ['Face 2 Face'], description: 'A standalone single, later featured in official anniversary-era catalog material.' }
];

let tracks = [
  { id: 'wishing-well', title: 'Wishing Well', album: 'Legends Never Die', year: 2020, mood: 'reflective', video: 'C5i-UnuUKUI', note: 'An expressive highlight from Legends Never Die.' },
  { id: 'come-and-go', title: 'Come & Go', album: 'Legends Never Die', year: 2020, mood: 'energy', video: 'Dxm3cHrKcbA', note: 'A bright, high-energy collaboration with Marshmello.' },
  { id: 'righteous', title: 'Righteous', album: 'Legends Never Die', year: 2020, mood: 'reflective', video: 'ZengOKCUBHo', note: 'A melodic single from the opening chapter of Legends Never Die.' },
  { id: 'all-girls', title: 'All Girls Are the Same', album: 'Goodbye & Good Riddance', year: 2018, mood: 'melodic', video: 'h3EJICKwITw', note: 'One of the early releases that introduced a wider audience to his sound.' },
  { id: 'lucid-dreams', title: 'Lucid Dreams', album: 'Goodbye & Good Riddance', year: 2018, mood: 'melodic', video: 'qpY0K2QJQyo', note: 'A signature melodic track from the debut studio album.' },
  { id: 'robbery', title: 'Robbery', album: 'Death Race for Love', year: 2019, mood: 'reflective', note: 'A piano-led moment from Death Race for Love.' },
  { id: 'lean-wit-me', title: 'Lean wit Me', album: 'Goodbye & Good Riddance', year: 2018, mood: 'reflective', note: 'A compact, emotionally direct performance from the debut album.' },
  { id: 'fast', title: 'Fast', album: 'Death Race for Love', year: 2019, mood: 'energy', note: 'A fast-moving track from the second studio album.' },
  { id: 'hear-me-calling', title: 'Hear Me Calling', album: 'Death Race for Love', year: 2019, mood: 'melodic', note: 'A smooth, melodic single from Death Race for Love.' },
  { id: 'conversations', title: 'Conversations', album: 'Legends Never Die', year: 2020, mood: 'melodic', note: 'The opening track on Legends Never Die.' },
  { id: 'already-dead', title: 'Already Dead', album: 'Fighting Demons', year: 2021, mood: 'reflective', note: 'A reflective single from Fighting Demons.' },
  { id: 'burn', title: 'Burn', album: 'Fighting Demons', year: 2021, mood: 'energy', note: 'A high-intensity track from Fighting Demons.' },
  { id: 'empty-out-your-pockets', title: 'Empty Out Your Pockets', album: 'The Party Never Ends', year: 2024, mood: 'energy', note: 'A 2024 release included on The Party Never Ends.' },
  { id: 'lace-it', title: 'Lace It', album: 'The Party Never Ends', year: 2024, mood: 'melodic', note: 'A 2023 single included on The Party Never Ends.' },
  { id: 'fine-china', title: 'Fine China', album: 'WRLD ON DRUGS', year: 2018, mood: 'energy', note: 'A collaborative release with Future.' },
  { id: 'armed-dangerous', title: 'Armed and Dangerous', album: 'Goodbye & Good Riddance', year: 2018, mood: 'energy', note: 'A standalone single associated with the debut-album era.' },
  { id: 'life-mess', title: 'Life’s a Mess', album: 'Legends Never Die', year: 2020, mood: 'reflective', note: 'A collaborative track featuring Halsey.' },
  { id: 'girl-of-my-dreams', title: 'Girl of My Dreams', album: 'Fighting Demons', year: 2021, mood: 'melodic', note: 'A collaboration with SUGA from BTS.' },
  { id: 'legends', title: 'Legends', album: 'Too Soon...', year: 2018, mood: 'reflective', note: 'A tribute track from the Too Soon... EP.' },
  { id: 'world-tour', title: 'World Tour', album: 'The Pre-Party', year: 2024, mood: 'energy', note: 'A track from the official 2024 EP.' },
  { id: 'in-my-head', title: 'In My Head', album: 'Single', year: 2022, mood: 'melodic', video: 'DqZhP-Vuxgs', note: 'An official single with an animated music video.' },
  { id: 'face-2-face', title: 'Face 2 Face', album: 'Single', year: 2022, mood: 'reflective', video: 'NO_ZdJjMtdI', note: 'A 2022 single with an official music video.' },
  { id: 'the-way', title: 'The Way', album: 'Single · Juice WRLD & XXXTENTACION', year: 2025, mood: 'melodic', video: 'tHDMJB2xZdc', note: 'An officially released collaboration with an in-app video.' },
  { id: 'we-dont-get-along', title: 'We Don’t Get Along', album: 'Single · Juice WRLD & Marshmello', year: 2026, mood: 'energy', video: 'LW_BSEjgBss', note: 'The newest official single in the catalog, released in 2026.' },
  { id: 'the-light', title: 'The Light', album: 'Single', year: 2023, mood: 'reflective', note: 'An official standalone single.' },
  { id: 'best-friend', title: 'Best Friend', album: 'Single · Juice WRLD & Fall Out Boy', year: 2024, mood: 'energy', note: 'An official 2024 collaboration.' },
  { id: 'celebrate', title: 'Celebrate', album: 'Single · Juice WRLD & Offset', year: 2024, mood: 'energy', note: 'An official 2024 collaboration.' },
  { id: 'whoa-remix', title: 'whoa (mind in awe) [Remix]', album: 'Single · XXXTENTACION & Juice WRLD', year: 2025, mood: 'melodic', note: 'An officially released remix.' },
  { id: 'lightyears', title: 'Lightyears', album: 'The Pre-Party', year: 2024, mood: 'melodic', note: 'A track on the official The Pre-Party release.' }
];

const dailyNotes = [
  'A vivid, melodic moment from a posthumous release that brought listeners together.',
  'A reminder of how much color can fit inside one song.',
  'An early release that helped shape the sound of a new era.',
  'A bright collaboration built for a change of pace.',
  'A focused vocal performance from a landmark album.',
  'A track that keeps its melody close and its energy moving.',
  'A snapshot of an artist moving freely between styles.',
  'A thoughtful moment for a slower part of the day.',
  'A strong entry point into one of the catalog’s defining records.',
  'A reminder that a song can meet you wherever you are.'
];
const dailyPrompts = [
  'What feeling do you want to make room for today?',
  'Which sound always brings you back to a good memory?',
  'What is one small thing you want to finish today?',
  'If this day had a color, what would it be?',
  'What song would you share with a friend right now?',
  'When was the last time a song surprised you?',
  'What do you want your future self to remember?',
  'What helps you reset when the day gets loud?',
  'Which album would you put on for a long drive?',
  'What is something you are looking forward to this week?',
  'What is one good thing you noticed today?',
  'What kind of energy do you want to carry into tomorrow?'
];

const quizCards = [
  { answer: 'Lucid Dreams', clue: 'A signature melodic single from the 2018 debut studio album.', options: ['Lucid Dreams', 'Robbery', 'Wishing Well', 'Fine China'] },
  { answer: 'Come & Go', clue: 'A high-energy collaboration with Marshmello from Legends Never Die.', options: ['Come & Go', 'Righteous', 'Burn', 'Hear Me Calling'] },
  { answer: 'Wishing Well', clue: 'A track from Legends Never Die with an official animated video.', options: ['Wishing Well', 'Fast', 'Legends', 'Lace It'] },
  { answer: 'Robbery', clue: 'A piano-led single from Death Race for Love.', options: ['Robbery', 'Conversations', 'World Tour', 'All Girls Are the Same'] },
  { answer: 'Fine China', clue: 'A collaborative track with Future from WRLD ON DRUGS.', options: ['Fine China', 'Armed and Dangerous', 'Already Dead', 'Come & Go'] },
  { answer: 'Righteous', clue: 'An early single from the 2020 album Legends Never Die.', options: ['Righteous', 'Girl of My Dreams', 'Fast', 'Empty Out Your Pockets'] },
  { answer: 'Burn', clue: 'A track on the 2021 album Fighting Demons.', options: ['Burn', 'Wishing Well', 'Legends', 'Hear Me Calling'] }
];

const timelineItems = [
  { year: '2016', title: 'Early projects take shape', text: 'Short releases and online tracks mark the beginning of the public catalog.' },
  { year: '2017', title: 'The 999 era begins', text: 'Early mixtapes and EPs bring the 999 name into focus.' },
  { year: '2018', title: 'Goodbye & Good Riddance', text: 'The debut studio album arrives alongside the collaborative project WRLD ON DRUGS.' },
  { year: '2019', title: 'Death Race for Love', text: 'The second studio album expands the sound across a longer, more varied track list.' },
  { year: '2020', title: 'Legends Never Die', text: 'The first posthumous studio album brings together songs from the archive.' },
  { year: '2021', title: 'Fighting Demons', text: 'A second posthumous album adds another chapter to the official catalog.' },
  { year: '2024', title: 'The Party Never Ends', text: 'The fifth studio album and its expanded editions add a final chapter to the released catalog.' },
  { year: '2025', title: 'Anniversary editions and collaborations', text: 'Official anniversary releases and posthumous collaborations continue the public catalog.' },
  { year: '2026', title: 'We Don’t Get Along', text: 'Juice WRLD and Marshmello release an official single.' }
];

const storage = {
  get(key, fallback) { try { const value = localStorage.getItem(`afterglow:${key}`); return value === null ? fallback : JSON.parse(value); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`afterglow:${key}`, JSON.stringify(value)); } catch { /* Private browsing may disable storage. */ } }
};

const state = {
  favorites: storage.get('favorites', []),
  releaseFilter: 'all',
  trackFilter: 'all',
  query: '',
  currentTrack: null,
  dailyIndex: 0,
  pageSize: 12,
  quizTries: 3,
  quizDone: false,
  mixMood: 'melodic',
  theme: storage.get('theme', 'dark'),
  playerStatus: 'paused'
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dayOfYear = (date = new Date()) => Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000);
const todayIndex = dayOfYear() % dailyPrompts.length;
const videoTracks = tracks.filter(track => track.video);
const releaseByTitle = (title) => releases.find(release => release.title === title);
const appleArtistId = 1368733420;
const officialCatalogBaseline = '2026-03-06';

function cleanOfficialTitle(value) {
  return String(value || '').replace(/\s*-\s*(?:single|ep|album)$/i, '').trim();
}

function applyOfficialCatalog(entries) {
  if (!Array.isArray(entries)) return false;
  let added = false;
  for (const entry of entries) {
    const collectionId = String(entry?.collectionId || '');
    const title = String(entry?.title || '').trim();
    const year = Number(entry?.year);
    const names = Array.isArray(entry?.tracks) ? entry.tracks.map(name => String(name || '').trim()).filter(Boolean) : [];
    if (!collectionId || !title || !Number.isFinite(year) || !names.length) continue;
    const normalizedTitle = title.toLocaleLowerCase();
    if (releases.some(release => String(release.appleCollectionId || '') === collectionId || release.title.toLocaleLowerCase() === normalizedTitle)) continue;
    const kind = ['single', 'ep', 'studio'].includes(entry.kind) ? entry.kind : 'single';
    releases.unshift({
      id: `apple-${collectionId}`,
      appleCollectionId: collectionId,
      title,
      year,
      kind,
      type: String(entry.type || 'Official release'),
      tone: 6,
      glyph: '✦',
      posthumous: true,
      tracks: names,
      description: `Official Juice WRLD catalog listing · released ${entry.releaseDate || year}.`
    });
    names.forEach((trackTitle, index) => {
      const alreadyListed = tracks.some(track => track.title.toLocaleLowerCase() === trackTitle.toLocaleLowerCase() && Number(track.year) === year);
      if (!alreadyListed) tracks.push({
        id: `apple-${collectionId}-${index + 1}`,
        title: trackTitle,
        album: title,
        year,
        mood: 'melodic',
        note: 'Official catalog listing. An in-app video is not listed yet.'
      });
    });
    added = true;
  }
  return added;
}

async function refreshOfficialCatalog() {
  const today = dateKey();
  if (storage.get('official-catalog-last-success', '') === today || !navigator.onLine) return;
  if (Number(storage.get('official-catalog-retry-after', 0)) > Date.now()) return;
  try {
    const endpoint = new URL('https://itunes.apple.com/lookup');
    endpoint.searchParams.set('id', String(appleArtistId));
    endpoint.searchParams.set('entity', 'album');
    endpoint.searchParams.set('limit', '200');
    endpoint.searchParams.set('country', 'US');
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (!response.ok) throw new Error('Official catalog lookup failed.');
    const payload = await response.json();
    if (!Array.isArray(payload.results)) throw new Error('Official catalog response was incomplete.');

    const stored = storage.get('official-catalog-releases', []);
    const knownIds = new Set(Array.isArray(stored) ? stored.map(entry => String(entry.collectionId || '')) : []);
    const knownTitles = new Set(releases.map(release => release.title.toLocaleLowerCase()));
    let candidates = payload.results.filter(item => {
      const date = String(item.releaseDate || '').slice(0, 10);
      return item.wrapperType === 'collection'
        && item.collectionType === 'Album'
        && Number(item.artistId) === appleArtistId
        && date > officialCatalogBaseline;
    }).sort((a, b) => String(a.releaseDate).localeCompare(String(b.releaseDate)));

    const additions = [];
    const seenNames = new Set();
    for (const collection of candidates) {
      const collectionId = String(collection.collectionId || '');
      const title = cleanOfficialTitle(collection.collectionName);
      const releaseDate = String(collection.releaseDate || '').slice(0, 10);
      const normalizedTitle = title.toLocaleLowerCase();
      if (!collectionId || !title || knownIds.has(collectionId) || knownTitles.has(normalizedTitle) || seenNames.has(normalizedTitle)) continue;

      let trackNames = [];
      try {
        const tracksEndpoint = new URL('https://itunes.apple.com/lookup');
        tracksEndpoint.searchParams.set('id', collectionId);
        tracksEndpoint.searchParams.set('entity', 'song');
        tracksEndpoint.searchParams.set('country', 'US');
        const tracksResponse = await fetch(tracksEndpoint, { cache: 'no-store' });
        if (tracksResponse.ok) {
          const trackPayload = await tracksResponse.json();
          trackNames = (trackPayload.results || [])
            .filter(item => item.wrapperType === 'track' && item.kind === 'song' && item.trackName)
            .map(item => String(item.trackName).trim());
        }
      } catch { /* Keep the verified release listing if Apple has no track details yet. */ }
      if (!trackNames.length) trackNames = [title];

      const trackCount = Number(collection.trackCount) || trackNames.length;
      const kind = trackCount === 1 ? 'single' : trackCount <= 4 ? 'ep' : 'studio';
      additions.push({
        collectionId,
        title,
        releaseDate,
        year: Number(releaseDate.slice(0, 4)),
        kind,
        type: trackCount === 1 ? 'Official single' : trackCount <= 4 ? 'Official EP' : 'Official album',
        tracks: trackNames
      });
      knownIds.add(collectionId);
      knownTitles.add(normalizedTitle);
      seenNames.add(normalizedTitle);
    }

    if (additions.length) {
      const merged = [...(Array.isArray(stored) ? stored : []), ...additions];
      storage.set('official-catalog-releases', merged);
      if (applyOfficialCatalog(additions)) {
        renderReleases();
        renderTracks();
      }
    }
    storage.set('official-catalog-last-success', today);
    storage.set('official-catalog-retry-after', 0);
  } catch {
    storage.set('official-catalog-retry-after', Date.now() + 4 * 60 * 60 * 1000);
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove('is-visible'), 2500);
}

function trackById(id) { return tracks.find(track => track.id === id); }
function isSaved(track) { return state.favorites.includes(track.id); }

function updateSavedCount() {
  const count = state.favorites.length;
  $('#savedCount').textContent = count;
  $('#savedTabCount').textContent = count;
  $('#savedCountLarge').textContent = count;
}

function toggleSave(trackId) {
  state.favorites = isSaved(trackById(trackId)) ? state.favorites.filter(id => id !== trackId) : [...state.favorites, trackId];
  storage.set('favorites', state.favorites);
  updateSavedCount();
  renderTracks();
  renderSavedTracks();
  updateDailySave();
  notify(state.favorites.includes(trackId) ? 'Saved to My WRLD.' : 'Removed from saved tracks.');
}

function renderReleases() {
  const filtered = releases.filter(release => {
    const matchesCategory = state.releaseFilter === 'all'
      || (state.releaseFilter === 'posthumous' && release.posthumous)
      || (state.releaseFilter === 'studio' && release.kind === 'studio')
      || (state.releaseFilter === 'ep' && ['ep', 'mixtape'].includes(release.kind))
      || (state.releaseFilter === 'singles' && release.kind === 'single')
      || (state.releaseFilter === 'expanded' && release.kind === 'expanded');
    const text = `${release.title} ${release.year} ${release.type} ${release.tracks.join(' ')}`.toLowerCase();
    return matchesCategory && text.includes(state.query.toLowerCase());
  });
  $('#releaseGrid').innerHTML = filtered.length ? filtered.map((release, index) => `
    <article class="release-card" tabindex="0" role="button" data-release="${release.id}" aria-label="Open ${escapeHTML(release.title)} details">
      <div class="release-card-top"><span class="release-type">${escapeHTML(release.type)}${release.posthumous ? ' · POSTHUMOUS' : ''}</span><span class="release-year">${release.year}</span></div>
      <span class="release-glyph tone-${release.tone}">${escapeHTML(release.glyph)}</span>
      <h3 class="release-title">${escapeHTML(release.title)}</h3>
      <span class="release-sub">${release.tracks.length} featured tracks · View details</span><span class="release-arrow">↗</span>
    </article>`).join('') : '<div class="track-empty">No releases match that search. Try another title or year.</div>';
}

function renderTracks() {
  let filtered = tracks.filter(track => {
    const text = `${track.title} ${track.album} ${track.year} ${track.mood}`.toLowerCase();
    const searchMatch = text.includes(state.query.toLowerCase());
    const categoryMatch = state.trackFilter === 'all'
      || (state.trackFilter === 'saved' && isSaved(track))
      || track.mood === state.trackFilter;
    return searchMatch && categoryMatch;
  });
  $('#trackCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'track' : 'tracks'}`;
  const hasMore = filtered.length > state.pageSize;
  $('#loadMoreTracks').hidden = !hasMore;
  if (hasMore) filtered = filtered.slice(0, state.pageSize);
  $('#trackList').innerHTML = filtered.length ? filtered.map((track, index) => `
    <div class="track-row" data-track-row="${track.id}">
      <span class="track-num">${String(index + 1).padStart(2, '0')}</span>
      <button class="track-play" data-play="${track.id}" aria-label="${track.video ? `Play ${escapeHTML(track.title)} in the app` : `Official video unavailable for ${escapeHTML(track.title)}`}" ${track.video ? '' : 'disabled title="Official in-app video not listed yet"'}>▶</button>
      <div class="track-main"><div class="track-title">${escapeHTML(track.title)}</div><div class="track-album">${escapeHTML(track.album)}</div></div>
      <span class="track-mood"><span>${track.mood === 'energy' ? 'In motion' : track.mood === 'melodic' ? 'Melodic' : 'Thoughtful'}</span></span>
      <span class="track-year">${track.year}</span>
      <button class="save-button ${isSaved(track) ? 'is-saved' : ''}" data-save="${track.id}" aria-label="${isSaved(track) ? 'Remove' : 'Save'} ${escapeHTML(track.title)}">${isSaved(track) ? '♥' : '♡'}</button>
    </div>`).join('') : '<div class="track-empty">No tracks found here. Try clearing the search or changing the filter.</div>';
}

function renderSavedTracks() {
  const saved = state.favorites.map(trackById).filter(Boolean);
  $('#savedEmpty').hidden = saved.length > 0;
  $('#savedTracks').innerHTML = saved.slice(0, 8).map(track => `
    <div class="saved-track-row"><div><strong>${escapeHTML(track.title)}</strong><small>${escapeHTML(track.album)} · ${track.year}</small></div><div class="saved-track-actions"><button data-play="${track.id}" aria-label="Play ${escapeHTML(track.title)}">▶</button><button data-save="${track.id}" aria-label="Remove ${escapeHTML(track.title)}">♥</button></div></div>`).join('');
}

function renderTimeline() {
  $('#timeline').innerHTML = timelineItems.map(item => `
    <article class="timeline-item"><span class="timeline-year">${item.year}</span><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.text)}</p></article>`).join('');
}

function setDaily() {
  state.dailyIndex = todayIndex;
  const featured = videoTracks[todayIndex % videoTracks.length];
  const note = dailyNotes[todayIndex % dailyNotes.length];
  const albumRelease = releaseByTitle(featured.album);
  $('#dailyTrack').textContent = featured.title;
  $('#dailyEra').textContent = featured.album.toUpperCase();
  $('#dailyNote').textContent = note;
  $('#dailyPrompt').textContent = dailyPrompts[todayIndex];
  $('#featureTitle').textContent = featured.title;
  $('#featureAlbum').textContent = `${featured.album} · ${featured.year}`;
  $('#dailyDate').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
  $('#dateLabel').textContent = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
  $('#yearNow').textContent = new Date().getFullYear();
  updateDailySave();
  renderDailyCheckin();
  renderQuiz();
}

function currentDailyTrack() { return videoTracks[state.dailyIndex % videoTracks.length]; }
function updateDailySave() {
  const track = currentDailyTrack();
  if (!track) return;
  const saved = isSaved(track);
  $('#dailySave').textContent = saved ? '♥' : '♡';
  $('#dailySave').classList.toggle('is-saved', saved);
  $('#dailySave').setAttribute('aria-label', saved ? 'Remove today’s track from saved' : 'Save today’s track');
}

function renderDailyCheckin() {
  const completed = storage.get('checkins', []);
  const today = dateKey();
  let streak = 0;
  const cursor = new Date();
  while (completed.includes(dateKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
  $('#streakNumber').textContent = streak;
  $('#checkInButton').disabled = completed.includes(today);
  $('#checkInButton').innerHTML = completed.includes(today) ? 'Today complete ✓' : 'Mark today complete <span>→</span>';
  $('#streakCopy').textContent = completed.includes(today) ? 'Nice work. Your check-in is saved for today.' : 'Come back tomorrow to keep your listening ritual going.';
}

function renderQuiz() {
  const quiz = quizCards[todayIndex % quizCards.length];
  const doneFor = storage.get('quiz-complete', '');
  state.quizDone = doneFor === dateKey();
  state.quizTries = state.quizDone ? 0 : 3;
  $('#gameClue').textContent = quiz.clue;
  $('#gameStatus').textContent = state.quizDone ? '✳ COMPLETED TODAY' : '✳ 3 TRIES LEFT';
  $('#gameResult').textContent = state.quizDone ? `Today’s answer: ${quiz.answer}. Come back tomorrow for another clue.` : '';
  $('#gameOptions').innerHTML = quiz.options.map(option => `<button class="game-option" data-quiz-answer="${escapeHTML(option)}" ${state.quizDone ? 'disabled' : ''}>${escapeHTML(option)}</button>`).join('');
}

function answerQuiz(answer) {
  if (state.quizDone) return;
  const quiz = quizCards[todayIndex % quizCards.length];
  const buttons = $$('.game-option');
  if (answer === quiz.answer) {
    state.quizDone = true;
    storage.set('quiz-complete', dateKey());
    buttons.forEach(button => { button.disabled = true; if (button.dataset.quizAnswer === quiz.answer) button.classList.add('is-correct'); });
    $('#gameStatus').textContent = '✳ SOLVED';
    $('#gameResult').textContent = 'That’s it. Come back tomorrow for a new clue.';
    return;
  }
  state.quizTries--;
  const selected = buttons.find(button => button.dataset.quizAnswer === answer);
  if (selected) { selected.disabled = true; selected.classList.add('is-wrong'); }
  if (state.quizTries <= 0) {
    state.quizDone = true;
    storage.set('quiz-complete', dateKey());
    buttons.forEach(button => { button.disabled = true; if (button.dataset.quizAnswer === quiz.answer) button.classList.add('is-correct'); });
    $('#gameStatus').textContent = '✳ TRY AGAIN TOMORROW';
    $('#gameResult').textContent = `Today’s answer was ${quiz.answer}.`;
  } else {
    $('#gameStatus').textContent = `✳ ${state.quizTries} ${state.quizTries === 1 ? 'TRY' : 'TRIES'} LEFT`;
    $('#gameResult').textContent = 'Not quite. Give it another shot.';
  }
}

function playTrack(trackId) {
  const track = trackById(trackId);
  if (!track) return;
  if (!track.video) {
    notify('An official in-app video is not available for this track yet.');
    return;
  }
  if (state.currentTrack?.id === track.id && $('iframe', $('#dockVideo'))) {
    togglePlayerPlayback();
    return;
  }
  state.currentTrack = track;
  $('#dockTitle').textContent = track.title;
  $('#dockArtist').textContent = `${track.album} · ${track.year}`;
  $('#playerDock').hidden = false;
  $('#playerDock').classList.add('is-video-open');
  $('#dockVideo').hidden = false;
  const origin = /^https?:$/.test(location.protocol) ? `&origin=${encodeURIComponent(location.origin)}` : '';
  $('#dockVideo').innerHTML = `<iframe title="Juice WRLD — ${escapeHTML(track.title)} official video" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.video)}?autoplay=1&controls=1&enablejsapi=1&playsinline=1&rel=0${origin}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  syncPlayerControls('playing');
  $('#dockDuration').textContent = 'Official video';
}

function syncPlayerControls(status) {
  state.playerStatus = status;
  const playing = status === 'playing';
  $('#dockPlay').textContent = playing ? 'Ⅱ' : '▶';
  $('#dockPlay').setAttribute('aria-label', playing ? 'Pause playback' : 'Resume playback');
  $('#dockTime').textContent = playing ? 'Playing in the room' : 'Paused';
}

function togglePlayerPlayback() {
  const frame = $('iframe', $('#dockVideo'));
  if (!frame) return;
  const isPlaying = state.playerStatus === 'playing';
  frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: isPlaying ? 'pauseVideo' : 'playVideo', args: [] }), 'https://www.youtube-nocookie.com');
  syncPlayerControls(isPlaying ? 'paused' : 'playing');
}

function nextVideoTrack(direction = 1) {
  if (!state.currentTrack) return;
  const index = videoTracks.findIndex(track => track.id === state.currentTrack.id);
  const next = videoTracks[(index + direction + videoTracks.length) % videoTracks.length];
  playTrack(next.id);
}

function closePlayer() {
  $('#dockVideo').innerHTML = '';
  $('#dockVideo').hidden = true;
  $('#playerDock').hidden = true;
  $('#playerDock').classList.remove('is-video-open');
  state.currentTrack = null;
  state.playerStatus = 'paused';
}

function showRelease(releaseId) {
  const release = releases.find(item => item.id === releaseId);
  if (!release) return;
  $('#dialogType').textContent = `${release.type.toUpperCase()}${release.posthumous ? ' · POSTHUMOUS' : ''}`;
  $('#dialogTitle').textContent = release.title;
  $('#dialogSubtitle').textContent = `${release.year} · ${release.tracks.length} featured tracks`;
  $('#dialogDescription').textContent = release.description;
  $('#dialogCover').className = `dialog-cover tone-${release.tone}`;
  $('#dialogTracklist').innerHTML = release.tracks.map((title, index) => {
    const track = tracks.find(item => item.title.toLowerCase() === title.toLowerCase());
    return `<div class="dialog-track"><span><span class="track-num">${String(index + 1).padStart(2, '0')}</span> &nbsp; ${escapeHTML(title)}</span>${track?.video ? `<button data-play="${track.id}">Play here ▶</button>` : '<span class="release-type">OFFICIAL RELEASE</span>'}</div>`;
  }).join('');
  const dialog = $('#releaseDialog');
  if (!dialog.open) dialog.showModal();
}

function buildMix(mood) {
  state.mixMood = mood;
  const pool = mood === 'open' ? tracks : tracks.filter(track => track.mood === mood);
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(5, pool.length));
  const title = mood === 'reflective' ? 'A little room to think' : mood === 'energy' ? 'A set in motion' : mood === 'melodic' ? 'Hooks that stay with you' : 'A surprise for today';
  $('#mixTitle').textContent = title;
  $('#mixTracks').innerHTML = shuffled.map((track, index) => `
    <div class="saved-track-row"><div><strong>${String(index + 1).padStart(2, '0')} &nbsp; ${escapeHTML(track.title)}</strong><small>${escapeHTML(track.album)} · ${track.year}</small></div><div class="saved-track-actions"><button data-play="${track.id}" ${track.video ? '' : 'aria-label="In-app video unavailable"'}>▶</button><button data-save="${track.id}" aria-label="Save ${escapeHTML(track.title)}">${isSaved(track) ? '♥' : '♡'}</button></div></div>`).join('');
  $('#mixPanel').hidden = false;
  $('#mixPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function saveJournal() {
  const text = $('#journalInput').value.trim();
  if (!text) { notify('Write a note first, then save it here.'); return; }
  const journal = storage.get('journal', {});
  journal[dateKey()] = text;
  storage.set('journal', journal);
  $('#journalStatus').textContent = 'Saved on this device · just now';
  $('#journalHistory').textContent = `${Object.keys(journal).length} ${Object.keys(journal).length === 1 ? 'day' : 'days'} with notes`;
  notify('Your note is saved on this device.');
}

function loadJournal() {
  const journal = storage.get('journal', {});
  $('#journalInput').value = journal[dateKey()] || '';
  $('#journalHistory').textContent = Object.keys(journal).length ? `${Object.keys(journal).length} ${Object.keys(journal).length === 1 ? 'day' : 'days'} with notes` : '';
}

function downloadText(filename, content, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadSaved() {
  const saved = state.favorites.map(trackById).filter(Boolean);
  if (!saved.length) { notify('Save a few tracks to make a downloadable list.'); return; }
  const data = { app: 'AFTERGLOW 999', type: 'Saved track list', exportedAt: new Date().toISOString(), tracks: saved.map(({ title, album, year }) => ({ title, album, year })) };
  downloadText('afterglow-999-saved-tracks.json', JSON.stringify(data, null, 2), 'application/json');
  notify('Your saved track list has downloaded.');
}

function exportJournal() {
  const journal = storage.get('journal', {});
  const entries = Object.entries(journal).sort(([a], [b]) => b.localeCompare(a));
  if (!entries.length) { notify('Your journal is empty for now.'); return; }
  const body = ['AFTERGLOW 999 — PRIVATE LISTENING JOURNAL', 'Saved locally in your browser.', '', ...entries.flatMap(([date, note]) => [`${date}`, note, ''])].join('\n');
  downloadText('afterglow-999-journal.txt', body);
}

function initTheme() {
  document.documentElement.classList.toggle('light-theme', state.theme === 'light');
  $('#themeToggle').textContent = state.theme === 'light' ? '☾' : '☼';
  $('#themeToggle').setAttribute('aria-label', state.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
}

function init() {
  initTheme();
  applyOfficialCatalog(storage.get('official-catalog-releases', []));
  setDaily();
  renderReleases();
  renderTracks();
  renderSavedTracks();
  renderTimeline();
  updateSavedCount();
  loadJournal();

  $('#releaseFilters').addEventListener('click', event => {
    const button = event.target.closest('[data-release-filter]');
    if (!button) return;
    state.releaseFilter = button.dataset.releaseFilter;
    $$('#releaseFilters .filter-chip').forEach(chip => chip.classList.toggle('is-active', chip === button));
    renderReleases();
  });
  $('.library-controls').addEventListener('click', event => {
    const button = event.target.closest('[data-track-filter]');
    if (!button) return;
    state.trackFilter = button.dataset.trackFilter;
    $$('.library-controls .filter-chip').forEach(chip => chip.classList.toggle('is-active', chip === button));
    renderTracks();
  });
  $('#catalogSearch').addEventListener('input', event => {
    state.query = event.target.value.trim();
    state.pageSize = 12;
    renderReleases();
    renderTracks();
  });
  $('#loadMoreTracks').addEventListener('click', () => { state.pageSize += 12; renderTracks(); });
  $('#moodGrid').addEventListener('click', event => {
    const card = event.target.closest('[data-mood]');
    if (card) buildMix(card.dataset.mood);
  });
  $('#mixTracks').addEventListener('click', handleDynamicClick);
  $('#shuffleMix').addEventListener('click', () => buildMix(state.mixMood));
  $('#closeMix').addEventListener('click', () => { $('#mixPanel').hidden = true; });
  $('#releaseGrid').addEventListener('click', event => {
    const card = event.target.closest('[data-release]');
    if (card) showRelease(card.dataset.release);
  });
  $('#releaseGrid').addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      const card = event.target.closest('[data-release]');
      if (card) { event.preventDefault(); showRelease(card.dataset.release); }
    }
  });
  $('#dialogClose').addEventListener('click', () => $('#releaseDialog').close());
  $('#releaseDialog').addEventListener('click', event => { if (event.target === $('#releaseDialog')) $('#releaseDialog').close(); });
  $('#releaseDialog').addEventListener('click', handleDynamicClick);
  $('#trackList').addEventListener('click', handleDynamicClick);
  $('#savedTracks').addEventListener('click', handleDynamicClick);
  $('#dailySave').addEventListener('click', () => toggleSave(currentDailyTrack().id));
  $('#dailyPlay').addEventListener('click', () => playTrack(currentDailyTrack().id));
  $('#heroPlay').addEventListener('click', () => playTrack(currentDailyTrack().id));
  $('#featurePlay').addEventListener('click', () => playTrack(currentDailyTrack().id));
  $('#checkInButton').addEventListener('click', () => {
    const completed = storage.get('checkins', []);
    const today = dateKey();
    if (!completed.includes(today)) completed.push(today);
    storage.set('checkins', completed);
    renderDailyCheckin();
  });
  $('#gameOptions').addEventListener('click', event => {
    const option = event.target.closest('[data-quiz-answer]');
    if (option) answerQuiz(option.dataset.quizAnswer);
  });
  $('#saveJournal').addEventListener('click', saveJournal);
  $('#downloadSaved').addEventListener('click', downloadSaved);
  $('#exportJournal').addEventListener('click', exportJournal);
  $('#savedShortcut').addEventListener('click', () => $('#my-wrld').scrollIntoView({ behavior: 'smooth' }));
  $('#dockClose').addEventListener('click', closePlayer);
  $('#dockPlay').addEventListener('click', togglePlayerPlayback);
  $('#dockPrevious').addEventListener('click', () => nextVideoTrack(-1));
  $('#dockNext').addEventListener('click', () => nextVideoTrack(1));
  $('#themeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    storage.set('theme', state.theme);
    initTheme();
  });
  $('#menuToggle').addEventListener('click', () => {
    const open = $('#mainNav').classList.toggle('is-open');
    $('#menuToggle').setAttribute('aria-expanded', String(open));
    $('#menuToggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  $('#mainNav').addEventListener('click', event => {
    if (event.target.matches('a')) { $('#mainNav').classList.remove('is-open'); $('#menuToggle').setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('click', handleDynamicClick);
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault(); $('#catalogSearch').focus();
    }
    if (event.key === 'Escape' && $('#playerDock').classList.contains('is-video-open')) closePlayer();
  });

  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    $('#installButton').hidden = false;
  });
  $('#installButton').addEventListener('click', async () => {
    if (!installPrompt) { notify('Use your browser menu to install AFTERGLOW 999.'); return; }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('#installButton').hidden = true;
  });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  void refreshOfficialCatalog();
  window.setInterval(() => {
    if (storage.get('official-catalog-last-success', '') !== dateKey()) void refreshOfficialCatalog();
  }, 60 * 60 * 1000);
}

function handleDynamicClick(event) {
  const playButton = event.target.closest('[data-play]');
  if (playButton) { event.preventDefault(); event.stopPropagation(); playTrack(playButton.dataset.play); return; }
  const saveButton = event.target.closest('[data-save]');
  if (saveButton) { event.preventDefault(); event.stopPropagation(); toggleSave(saveButton.dataset.save); }
  const jump = event.target.closest('[data-jump]');
  if (jump) { document.getElementById(jump.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }); }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
