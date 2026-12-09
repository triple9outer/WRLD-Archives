const APPLE_ARTIST_ID = 1368733420;
const CATALOG_BASELINE = '2026-03-06';
const OFFICIAL_RELEASES_KEY = 'wrld-afterglow-official-releases-v1';
const LAST_CHECK_KEY = 'wrld-afterglow-official-check-v1';
const RETRY_KEY = 'wrld-afterglow-official-retry-v1';
const PICK_KEY = 'wrld-afterglow-daily-pick-v1';
const JOURNAL_KEY = 'wrld-afterglow-journal-v1';
const QUIZ_KEY = 'wrld-afterglow-quiz-v1';
const MOOD_KEY = 'wrld-afterglow-mood-v1';

const dailyPrompts = [
  'What feeling do you want to make room for today?',
  'Which sound brings back a good memory?',
  'What is one small thing you want to finish today?',
  'If today had a color, what would it be?',
  'What song would you share with a friend right now?',
  'When was the last time a song surprised you?',
  'What do you want your future self to remember?',
  'What helps you reset when the day gets loud?',
  'Which album fits the pace of today?',
  'What is something you are looking forward to this week?',
  'What is one good thing you noticed today?',
  'What kind of energy do you want to carry into tomorrow?'
];

const moodSelections = {
  melodic: ['Lucid Dreams', 'All Girls Are the Same', 'Hear Me Calling', 'Life’s a Mess', 'The Light', 'Cigarettes', 'Stay High', 'Conversations', 'Girl of My Dreams', 'The Way'],
  energy: ['Come & Go', 'Fast', 'Burn', 'Armed and Dangerous', 'Fine China', 'Empty Out Your Pockets', 'World Tour', 'Bandit', 'Black & White', 'Who Shot Cupid?'],
  reflective: ['Wishing Well', 'Righteous', 'Robbery', 'Lean Wit Me', 'Legends', 'Already Dead', 'Rich and Blind', 'My Life in a Nutshell', 'Maze', 'Empty']
};

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function normalize(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function releaseFeatures(artistName) {
  return String(artistName || '').split(/\s*&\s*|\s*,\s*|\s+and\s+/i).map(name => name.trim()).filter(name => name && !/juice\s*wrld/i.test(name)).join(', ');
}

export function mountAfterglowHome(api) {
  const host = document.querySelector('#afterglowSuite');
  if (!host) return { render() {}, async refreshOfficialCatalog() { return 0; } };

  const style = document.createElement('style');
  style.id = 'afterglowHomeStyles';
  style.textContent = `
    .afterglowSuite{margin:18px 0 26px;padding:clamp(16px,2.2vw,24px);border:1px solid #68458b;border-radius:20px;background:radial-gradient(ellipse at 95% 0%,#5b287d44,transparent 43%),linear-gradient(135deg,#17101f,#111016 65%,#17111c);box-shadow:0 14px 38px #0004}
    .afterglowSuiteHead{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px}.afterglowSuiteHead h2{margin:4px 0;font-size:clamp(21px,3vw,30px);color:#f5eaff}.afterglowSuiteHead p{margin:5px 0;color:#b6a9c3;font-size:12px;max-width:58ch}.afterglowMark{color:#d7a9ff;font-size:9px;font-weight:750;letter-spacing:.17em}.afterglowSyncStatus{display:block;margin-top:7px;color:#988ca4;font-size:10px;line-height:1.4}
    .afterglowGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.afterglowCard{min-width:0;padding:14px;border:1px solid #382a45;border-radius:15px;background:linear-gradient(145deg,#1c1722,#121016)}.afterglowCard h3{margin:0 0 8px;color:#f0e7f7;font:650 14px 'Space Grotesk','DM Sans',sans-serif}.afterglowCardIntro{min-height:30px;margin:0 0 8px;color:#a99fb1;font-size:11px;line-height:1.45}.afterglowActionRow{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}.afterglowActionRow button,.afterglowCard button{min-height:34px;font-size:10px}.afterglowStatus{min-height:17px;margin:7px 0 0;color:#b7a5c9;font-size:10px}.afterglowMoodButtons{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.afterglowMoodButtons button{padding:7px 10px}.afterglowMoodButtons button[aria-pressed="true"]{border-color:#d8aaff;color:#f2ddff;box-shadow:0 0 0 1px #d8aaff55}.afterglowQuizChoices{display:grid;gap:6px}.afterglowQuizChoices button{width:100%;text-align:left;background:#241c2d;border:1px solid #3f304d;color:#e9e1ef;box-shadow:none}.afterglowQuizChoices button:hover:not(:disabled){border-color:#ab7bd4}.afterglowQuizChoices button:disabled{opacity:.62;cursor:default}.afterglowJournalPrompt{margin:0 0 8px;color:#c4b4d2;font-size:11px;line-height:1.4}.afterglowJournalInput{width:100%;min-height:76px;resize:vertical;border:1px solid #40334b;border-radius:10px;padding:9px;background:#0e0c12;color:#f4edf8;font:inherit;font-size:11px}.afterglowJournalInput:focus{outline:2px solid #9b5cff88;border-color:#bd7cff}.afterglowPrivacy{display:block;margin-top:7px;color:#8f8498;font-size:9px}.afterglowCard .homeCardEmpty{font-size:10px}.afterglowQueue{width:100%;margin-top:8px}
    @media(max-width:950px){.afterglowGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:600px){.afterglowSuite{padding:14px;border-radius:16px}.afterglowSuiteHead{display:block}.afterglowSuiteHead>.secondary{margin-top:8px}.afterglowGrid{grid-template-columns:minmax(0,1fr)}.afterglowCard{padding:12px}}
  `;
  document.head.append(style);

  host.innerHTML = `
    <header class="afterglowSuiteHead">
      <div><span class="afterglowMark">AFTERGLOW 999 · INSIDE WRLD ARCHIVES</span><h2>Find your frequency.</h2><p>One daily pick, a quick catalog quiz, mood-based sets, and a private check-in. Playback uses audio already in your library or authorized cloud links.</p><small class="afterglowSyncStatus" id="afterglowSyncStatus">Official release details check daily when you’re online.</small></div>
      <button type="button" class="secondary" id="afterglowBrowse">Browse the full archive</button>
    </header>
    <div class="afterglowGrid">
      <article class="afterglowCard" aria-labelledby="afterglowPickTitle"><span class="afterglowMark">TODAY’S FIND</span><h3 id="afterglowPickTitle">A track to keep close</h3><p class="afterglowCardIntro" id="afterglowPickNote"></p><div class="homeTrackList" id="afterglowPickRow"></div><div class="afterglowActionRow"><button type="button" class="secondary" id="afterglowPickDetails">Track details</button><button type="button" class="secondary" id="afterglowPickFavorite">☆ Save to favorites</button></div></article>
      <article class="afterglowCard" aria-labelledby="afterglowMoodTitle"><span class="afterglowMark">MOOD MIX</span><h3 id="afterglowMoodTitle">Set your tone</h3><p class="afterglowCardIntro">Choose a mood to pull a short set from the released catalog.</p><div class="afterglowMoodButtons" role="group" aria-label="Choose a mood"><button type="button" class="secondary" data-afterglow-mood="melodic" aria-pressed="false">Melodic</button><button type="button" class="secondary" data-afterglow-mood="energy" aria-pressed="false">In motion</button><button type="button" class="secondary" data-afterglow-mood="reflective" aria-pressed="false">Reflective</button></div><div class="homeTrackList" id="afterglowMoodRows"></div><button type="button" class="secondary afterglowQueue" id="afterglowQueueMood">Queue playable songs</button><p class="afterglowStatus" id="afterglowMoodStatus" aria-live="polite"></p></article>
      <article class="afterglowCard" aria-labelledby="afterglowQuizTitle"><span class="afterglowMark">DAILY CLUE</span><h3 id="afterglowQuizTitle">Find the album</h3><p class="afterglowCardIntro" id="afterglowQuizClue"></p><div class="afterglowQuizChoices" id="afterglowQuizChoices"></div><p class="afterglowStatus" id="afterglowQuizStatus" aria-live="polite"></p></article>
      <article class="afterglowCard" aria-labelledby="afterglowJournalTitle"><span class="afterglowMark">PRIVATE CHECK-IN</span><h3 id="afterglowJournalTitle">Leave yourself a note</h3><p class="afterglowJournalPrompt" id="afterglowJournalPrompt"></p><textarea class="afterglowJournalInput" id="afterglowJournalInput" maxlength="400" aria-label="Private daily note" placeholder="Write a thought for today…"></textarea><div class="afterglowActionRow"><button type="button" class="secondary" id="afterglowSaveNote">Save on this device</button></div><small class="afterglowPrivacy">Saved in this browser only. It does not sync to your account.</small><p class="afterglowStatus" id="afterglowJournalStatus" aria-live="polite"></p></article>
    </div>`;

  function readReleaseCache() {
    const data = readJson(OFFICIAL_RELEASES_KEY, { entries: [] });
    return Array.isArray(data?.entries) ? data : { entries: [] };
  }

  function mergeReleaseEntries(entries, persist = false) {
    const current = api.getTracks();
    const knownSources = new Set(current.map(track => String(track.sourceId || '')));
    const knownTrackAlbums = new Set();
    for (const track of current) {
      const albums = [track.album, ...(Array.isArray(track.albumMemberships) ? track.albumMemberships : [])].filter(Boolean);
      for (const album of albums) knownTrackAlbums.add(`${normalize(track.title)}|${normalize(album)}`);
    }
    const additions = [];
    const albumNames = new Set();
    for (const entry of entries || []) {
      const collectionId = String(entry?.collectionId || '');
      const collectionName = String(entry?.collectionName || '').trim();
      const releaseDate = String(entry?.releaseDate || '').slice(0, 10);
      if (!collectionId || !collectionName || releaseDate <= CATALOG_BASELINE || !Array.isArray(entry.tracks)) continue;
      albumNames.add(collectionName);
      for (const [index, song] of entry.tracks.entries()) {
        const title = String(song?.title || '').trim();
        if (!title) continue;
        const sourceId = `apple:${String(song.trackId || `${collectionId}-${index + 1}`)}`;
        const fingerprint = `${normalize(title)}|${normalize(collectionName)}`;
        if (knownSources.has(sourceId) || knownTrackAlbums.has(fingerprint)) continue;
        const year = releaseDate.slice(0, 4);
        const features = releaseFeatures(song.artistName || entry.artistName);
        additions.push({
          id: `afterglow-${collectionId}-${String(song.trackId || index + 1)}`,
          sourceId,
          title,
          album: collectionName,
          albumMemberships: [collectionName],
          artist: song.artistName || entry.artistName || 'Juice WRLD',
          features,
          status: 'released',
          leakStatus: '',
          single: Number(entry.trackCount) === 1,
          year,
          releaseDate,
          version: '',
          url: '',
          hasAudio: false,
          audioStorage: '',
          hasLyrics: false,
          hasCover: false,
          favorite: false,
          notes: 'Official catalog metadata. Audio is not supplied by this listing.'
        });
        knownSources.add(sourceId);
        knownTrackAlbums.add(fingerprint);
      }
    }
    if (albumNames.size) for (const album of albumNames) api.addReleasedAlbum(album);
    if (additions.length) api.setTracks([...current, ...additions]);
    if (persist && (additions.length || albumNames.size)) api.persistTracks();
    return additions.length;
  }

  const cachedTrackCount = mergeReleaseEntries(readReleaseCache().entries, false);
  if (cachedTrackCount) api.persistTracks();

  function releasedTracks() {
    const seen = new Set();
    return api.getTracks().filter(track => {
      if (track.status !== 'released' || !String(track.title || '').trim()) return false;
      const key = normalize(track.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => normalize(api.displayTitle(a)).localeCompare(normalize(api.displayTitle(b))) || String(a.id).localeCompare(String(b.id)));
  }

  function dailyPick() {
    const key = `${PICK_KEY}:${todayKey()}`;
    const available = releasedTracks();
    if (!available.length) return null;
    const savedId = localStorage.getItem(key);
    const saved = available.find(track => String(track.id) === savedId);
    if (saved) return saved;
    const pick = available[stableHash(todayKey()) % available.length];
    localStorage.setItem(key, String(pick.id));
    return pick;
  }

  function dailyPrompt() {
    const now = new Date();
    const localDate = new Date(`${todayKey()}T00:00:00`);
    const day = Math.floor((Date.UTC(localDate.getFullYear(), localDate.getMonth(), localDate.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 86400000);
    return dailyPrompts[((day % dailyPrompts.length) + dailyPrompts.length) % dailyPrompts.length];
  }

  function moodTracks(mood) {
    const wanted = new Set((moodSelections[mood] || []).map(normalize));
    return releasedTracks().filter(track => wanted.has(normalize(track.title))).slice(0, 4);
  }

  function quizChoices(answer, day) {
    const albums = [...new Set(api.getReleasedAlbums().filter(Boolean))];
    if (!answer) return [];
    const alternatives = albums.filter(album => normalize(album) !== normalize(answer)).sort((a, b) => stableHash(`${day}:${a}`) - stableHash(`${day}:${b}`)).slice(0, 3);
    return [answer, ...alternatives].sort((a, b) => stableHash(`${day}:${a}`) - stableHash(`${day}:${b}`));
  }

  function dailyQuizAnswer(pick) {
    const albums = api.getReleasedAlbums();
    const releaseNames = [pick?.album, ...(Array.isArray(pick?.albumMemberships) ? pick.albumMemberships : [])].filter(Boolean);
    return releaseNames.find(name => albums.some(album => normalize(album) === normalize(name))) || '';
  }

  function render() {
    const today = todayKey();
    const pick = dailyPick();
    const noteInput = host.querySelector('#afterglowJournalInput');
    const draft = noteInput?.dataset.dirty === 'true' ? noteInput.value : undefined;
    host.querySelector('#afterglowPickNote').textContent = pick ? [pick.album || 'Released catalog', pick.year].filter(Boolean).join(' · ') : 'Sync the catalog to see a daily track.';
    host.querySelector('#afterglowPickRow').innerHTML = pick ? api.renderTrackRow(pick, [pick.album || 'Released catalog', pick.year].filter(Boolean).join(' · ')) : '<div class="homeCardEmpty">No released tracks are loaded yet.</div>';
    const favorite = host.querySelector('#afterglowPickFavorite');
    favorite.disabled = !pick;
    favorite.textContent = pick?.favorite ? '★ Saved to favorites' : '☆ Save to favorites';
    host.querySelector('#afterglowPickDetails').disabled = !pick;

    const mood = localStorage.getItem(MOOD_KEY) || 'melodic';
    host.querySelectorAll('[data-afterglow-mood]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.afterglowMood === mood)));
    const selectedMoodTracks = moodTracks(mood);
    host.querySelector('#afterglowMoodRows').innerHTML = selectedMoodTracks.map(track => api.renderTrackRow(track, track.album || 'Released track')).join('') || '<div class="homeCardEmpty">No matching released tracks are loaded for this mood yet.</div>';
    host.querySelector('#afterglowQueueMood').dataset.trackIds = JSON.stringify(selectedMoodTracks.filter(api.canPlayTrack).map(track => track.id));
    const hasPlayableMoodTracks = selectedMoodTracks.some(track => api.canPlayTrack(track));
    host.querySelector('#afterglowQueueMood').disabled = !hasPlayableMoodTracks;
    host.querySelector('#afterglowMoodStatus').textContent = hasPlayableMoodTracks ? '' : 'Add local audio or an authorized cloud link to play this set.';

    const answer = dailyQuizAnswer(pick);
    host.querySelector('#afterglowQuizClue').textContent = pick && answer ? `Which official release includes “${api.displayTitle(pick)}”?` : 'Sync the released catalog to load today’s clue.';
    const choices = answer ? quizChoices(answer, today) : [];
    const quizDone = pick && localStorage.getItem(`${QUIZ_KEY}:${today}:${pick.id}`) === 'correct';
    host.querySelector('#afterglowQuizChoices').innerHTML = choices.map(choice => `<button type="button" class="secondary" data-afterglow-answer="${escapeHtml(choice)}" ${quizDone ? 'disabled' : ''}>${escapeHtml(choice)}</button>`).join('');
    host.querySelector('#afterglowQuizStatus').textContent = quizDone ? 'Solved for today · come back tomorrow for a new clue.' : answer ? 'Pick an album to answer.' : 'A clue will appear when a track has a confirmed release album.';

    host.querySelector('#afterglowJournalPrompt').textContent = dailyPrompt();
    const savedNote = readJson(`${JOURNAL_KEY}:${today}`, '');
    const input = host.querySelector('#afterglowJournalInput');
    input.value = draft === undefined ? String(savedNote || '') : draft;
    input.dataset.dirty = draft === undefined ? 'false' : 'true';
    api.hydrateCovers?.();
  }

  host.addEventListener('input', event => {
    if (event.target.id === 'afterglowJournalInput') event.target.dataset.dirty = 'true';
  });
  host.addEventListener('click', event => {
    const moodButton = event.target.closest('[data-afterglow-mood]');
    if (moodButton) {
      localStorage.setItem(MOOD_KEY, moodButton.dataset.afterglowMood);
      host.querySelector('#afterglowMoodStatus').textContent = '';
      render();
      return;
    }
    const answerButton = event.target.closest('[data-afterglow-answer]');
    if (answerButton) {
      const pick = dailyPick();
      if (pick && normalize(answerButton.dataset.afterglowAnswer) === normalize(dailyQuizAnswer(pick))) {
        localStorage.setItem(`${QUIZ_KEY}:${todayKey()}:${pick.id}`, 'correct');
        host.querySelector('#afterglowQuizStatus').textContent = 'That’s it. Nice catalog memory.';
        render();
      } else host.querySelector('#afterglowQuizStatus').textContent = 'Not quite. Try another album.';
      return;
    }
    if (event.target.closest('#afterglowBrowse')) {
      const pick = dailyPick();
      if (pick) api.focusTrack(pick);
      else document.querySelector('#catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (event.target.closest('#afterglowPickDetails')) {
      const pick = dailyPick();
      if (pick) api.openDetails(pick);
      return;
    }
    if (event.target.closest('#afterglowPickFavorite')) {
      const pick = dailyPick();
      if (pick) api.toggleFavorite(pick.id);
      return;
    }
    if (event.target.closest('#afterglowQueueMood')) {
      const ids = JSON.parse(host.querySelector('#afterglowQueueMood').dataset.trackIds || '[]');
      if (!ids.length) host.querySelector('#afterglowMoodStatus').textContent = 'Add local audio or an authorized cloud link to a released track to play this set.';
      else api.startMix(ids);
      return;
    }
    if (event.target.closest('#afterglowSaveNote')) {
      const input = host.querySelector('#afterglowJournalInput');
      const value = input.value.trim();
      if (!value) { host.querySelector('#afterglowJournalStatus').textContent = 'Write a note before saving.'; return; }
      localStorage.setItem(`${JOURNAL_KEY}:${todayKey()}`, JSON.stringify(value));
      input.dataset.dirty = 'false';
      host.querySelector('#afterglowJournalStatus').textContent = 'Saved on this device.';
    }
  });

  async function refreshOfficialCatalog() {
    const today = todayKey();
    if (localStorage.getItem(LAST_CHECK_KEY) === today || !navigator.onLine) return 0;
    if (Number(localStorage.getItem(RETRY_KEY) || 0) > Date.now()) return 0;
    host.querySelector('#afterglowSyncStatus').textContent = 'Checking Apple’s official Juice WRLD release catalog…';
    let completed = false;
    try {
      const endpoint = new URL('https://itunes.apple.com/lookup');
      endpoint.searchParams.set('id', String(APPLE_ARTIST_ID));
      endpoint.searchParams.set('entity', 'album');
      endpoint.searchParams.set('limit', '200');
      endpoint.searchParams.set('country', 'US');
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) throw new Error('The catalog could not be reached.');
      const payload = await response.json();
      if (!Array.isArray(payload.results)) throw new Error('The catalog response was incomplete.');

      const cached = readReleaseCache();
      const knownIds = new Set(cached.entries.map(entry => String(entry.collectionId || '')));
      const seenTitles = new Set();
      const candidates = payload.results.filter(item => {
        const date = String(item.releaseDate || '').slice(0, 10);
        return item.wrapperType === 'collection'
          && item.collectionType === 'Album'
          && Number(item.artistId) === APPLE_ARTIST_ID
          && date > CATALOG_BASELINE
          && !knownIds.has(String(item.collectionId || ''));
      }).sort((a, b) => String(a.releaseDate).localeCompare(String(b.releaseDate)));

      const additions = [];
      for (const collection of candidates) {
        const collectionId = String(collection.collectionId || '');
        const collectionName = String(collection.collectionName || '').trim();
        const titleKey = normalize(collectionName);
        if (!collectionId || !collectionName || seenTitles.has(titleKey)) continue;
        const songEndpoint = new URL('https://itunes.apple.com/lookup');
        songEndpoint.searchParams.set('id', collectionId);
        songEndpoint.searchParams.set('entity', 'song');
        songEndpoint.searchParams.set('country', 'US');
        const songResponse = await fetch(songEndpoint, { cache: 'no-store' });
        if (!songResponse.ok) throw new Error('Track details for a new release could not be reached.');
        const songPayload = await songResponse.json();
        const songs = (Array.isArray(songPayload.results) ? songPayload.results : [])
          .filter(item => item.wrapperType === 'track' && item.kind === 'song' && item.trackName)
          .map(item => ({ trackId: String(item.trackId || ''), title: String(item.trackName).trim(), artistName: String(item.artistName || collection.artistName || 'Juice WRLD'), trackNumber: Number(item.trackNumber) || 0 }))
          .filter(item => item.title)
          .sort((a, b) => a.trackNumber - b.trackNumber);
        if (!songs.length) continue;
        additions.push({
          collectionId,
          collectionName,
          artistName: String(collection.artistName || 'Juice WRLD'),
          releaseDate: String(collection.releaseDate || '').slice(0, 10),
          trackCount: Number(collection.trackCount) || songs.length,
          tracks: songs
        });
        knownIds.add(collectionId);
        seenTitles.add(titleKey);
      }

      if (additions.length) {
        const next = { entries: [...cached.entries, ...additions] };
        localStorage.setItem(OFFICIAL_RELEASES_KEY, JSON.stringify(next));
        const added = mergeReleaseEntries(additions, false);
        if (added) api.onTracksChanged();
        host.querySelector('#afterglowSyncStatus').textContent = added
          ? `Added ${added} new official track entr${added === 1 ? 'y' : 'ies'} to this device’s archive. No audio was imported.`
          : 'Official catalog checked · no new track entries were needed.';
        render();
        completed = true;
        return added;
      }
      host.querySelector('#afterglowSyncStatus').textContent = `Official catalog checked · no new releases since ${CATALOG_BASELINE}.`;
      localStorage.setItem(OFFICIAL_RELEASES_KEY, JSON.stringify(cached));
      localStorage.removeItem(RETRY_KEY);
      completed = true;
      return 0;
    } catch {
      host.querySelector('#afterglowSyncStatus').textContent = 'Daily catalog check is unavailable right now. Your saved archive is still here.';
      localStorage.setItem(RETRY_KEY, String(Date.now() + 4 * 60 * 60 * 1000));
      return 0;
    } finally {
      if (completed && host.isConnected) localStorage.setItem(LAST_CHECK_KEY, today);
    }
  }

  render();
  return { render, refreshOfficialCatalog };
}
