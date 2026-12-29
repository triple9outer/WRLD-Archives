import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import { displayArchiveNote, displayEdition, filterCatalogTracks, filterLibraryDetails, mergeApiAlbums, mergeApiCatalog, normalizeApiSong, nativeListeningUrl } from './catalog.mjs';

test('edition labels distinguish audio and video singles and preserve other version details', () => {
  assert.equal(displayEdition('SoundCloud single · Jul 2017'),'Audio single · Jul 2017');
  assert.equal(displayEdition('Session for the YouTube single and v1'),'Session for the video single and v1');
  assert.equal(displayEdition('v2 · 2017 studio mix'),'v2 · 2017 studio mix');
  assert.equal(displayEdition(undefined),'');
  assert.equal(displayEdition('SoundCloud Singles & Features'),'Audio Singles & Features');
  assert.equal(displayArchiveNote('Released on SoundCloud as a single track.'),'Released online as a single track.');
  assert.equal(displayArchiveNote("Song was originally called 'Twitter Beef'."),"Song was originally called 'Twitter Beef'.");
});

test('external player links follow the exact available recording through refreshes',()=>{
  const first={id:95062,name:'10 Feet (v3)',category:'unreleased',has_audio:true};
  let {tracks}=mergeApiCatalog([], [first]);
  assert.equal(nativeListeningUrl(tracks[0]),'https://player.juicewrldapi.com/track/95062');
  assert.equal(tracks[0].hasAudio,false);
  tracks=mergeApiCatalog(tracks,[{...first,has_audio:false}]).tracks;
  assert.equal(nativeListeningUrl(tracks[0]),'');
  const raw=normalizeApiSong({...first,has_audio:undefined,path:'audio.mp3'});
  assert.equal(nativeListeningUrl(raw),'https://player.juicewrldapi.com/track/95062');
  for(const flags of [{sourceId:'../123'},{remaster:true},{sourceCategory:'unsurfaced'}]) {
    assert.equal(nativeListeningUrl({...raw,...flags}),'');
  }
  tracks=mergeApiCatalog([raw],[{...first,id:1234,has_audio:undefined}]).tracks;
  assert.deepEqual(tracks.map(track=>[track.sourceId,nativeListeningUrl(track)]),[
    ['95062','https://player.juicewrldapi.com/track/95062'],['1234','']
  ]);
});

const apiSong = (overrides = {}) => ({
  id: 101, name: 'Rental (v1)', category: 'unreleased', album: '', era: { name: 'DRFL' },
  track_titles: ['Rental'], credited_artists: '', producers: 'Nick Mira',
  engineers: '', record_dates: '2018', length: '3:02', bpm: 90, key: 'A minor',
  ...overrides,
});

test('normalizes API song fields and keeps versions separate from titles', () => {
  assert.deepEqual(normalizeApiSong(apiSong()), {
    title: 'Rental', version: 'v1', status: 'unreleased', leakStatus: 'leaked',
    source: 'juicewrldapi', sourceId: '101', sourceCategory: 'unreleased', album: '', albumMemberships: [],
    era: 'DRFL', altTitles: ['Rental'], features: '', producers: 'Nick Mira',
    engineers: '', recorded: '2018', duration: '3:02', releaseDate: '', bpm: '90', key: 'A minor',
  });
});

test('assigns only documented Outsiders versions', () => {
  assert.equal(normalizeApiSong(apiSong({ name: 'Too Many (v1)' })).album, 'The Outsiders');
  assert.equal(normalizeApiSong(apiSong({ name: 'Too Many (v2)', category: 'unsurfaced' })).album, '');
  assert.equal(normalizeApiSong(apiSong({ name: 'Off The Rip (v1)' })).album, 'The Outsiders');
});

test('leak corrections follow the three source editions through raw catalog and album refreshes', () => {
  const songs = [
    { id: 96493, name: 'Bring Back Actavis Plz', category: 'unsurfaced' },
    { id: '95906', name: 'Time Zones', category: 'unsurfaced' },
    { id: 95752, name: 'Two Of Me', category: 'unsurfaced' },
    { id: 100, name: 'Two Of Me', category: 'unsurfaced' },
  ];
  const saved = songs.map(song => ({
    ...normalizeApiSong(song), id: 'device-' + song.id, hasAudio: true, favorite: true, notes: 'My notes',
    sourceCategory: 'unsurfaced', leakStatus: 'unleaked',
  }));
  const first = mergeApiCatalog(saved, songs);
  assert.deepEqual(first.tracks, saved.map((track, i) => i === 3 ? track : {
    ...track, sourceCategory: 'unreleased', leakStatus: 'leaked',
  }));
  assert.deepEqual(filterCatalogTracks(first.tracks, { leakStatus: 'leaked' }).map(track => track.sourceId).sort(),
    ['95752', '95906', '96493']);
  const albumRefresh = mergeApiAlbums(first.tracks, [{ title: 'Project', songs: songs.map(song => ({ song })) }]);
  assert.deepEqual(mergeApiCatalog(albumRefresh.tracks, songs), { tracks: albumRefresh.tracks, added: 0, updated: 0 });
  assert.equal(normalizeApiSong({ ...songs[0], category: 'released' }).status, 'released');
  const remaster = mergeApiCatalog([{ ...saved[0], remaster: true }], [songs[0]]).tracks[0];
  assert.equal(remaster.leakStatus, 'unleaked');
});

test('editorial leak tags do not grant remote playback before the provider lists a playable edition', () => {
  const raw = { id: 95752, name: 'Two Of Me', category: 'unsurfaced', has_audio: true };
  const projected = { ...raw, category: 'unreleased', upstream_category: 'unsurfaced' };
  const old = { ...normalizeApiSong(raw), id: 'my-track', hasAudio: true, sourceCategory: 'unreleased' };
  delete old.nativeSourceCategory;
  assert.equal(nativeListeningUrl(old), '');
  let tracks = [old];
  for (const song of [raw, projected, { ...raw, category: 'unreleased' }, projected, { ...raw, category: 'released' }]) {
    tracks = mergeApiCatalog(tracks, [song]).tracks;
    const available = (song.upstream_category ?? song.category) !== 'unsurfaced';
    assert.equal(nativeListeningUrl(tracks[0]), available ? 'https://player.juicewrldapi.com/track/95752' : '');
    assert.equal(tracks[0].hasAudio, true);
    assert.equal(tracks[0].id, 'my-track');
  }
});

test('merges source metadata without losing local IDs or favorites, and keeps remasters unleaked', () => {
  const original = { id: 'local-id', title: 'Rental', version: 'V1', status: 'unreleased', album: '', hasAudio: true, favorite: true, remaster: true, leakStatus: 'leaked' };
  const result = mergeApiCatalog([original], [apiSong()], () => 'new-id');
  assert.equal(result.tracks.length, 1);
  assert.equal(result.tracks[0].id, 'local-id');
  assert.equal(result.tracks[0].favorite, true);
  assert.equal(result.tracks[0].hasAudio, true);
  assert.equal(result.tracks[0].leakStatus, 'unleaked');
  assert.equal(result.tracks[0].sourceId, '101');
  assert.equal(result.tracks[0].producers, 'Nick Mira');
});

test('restores colliding editions to a previously merged library and refreshes each by ID', () => {
  const songs = [
    apiSong({id: 101, has_audio: true, has_lyrics: true, has_synced_lyrics: false}),
    apiSong({id: 102, has_audio: false, has_lyrics: true, has_synced_lyrics: true}),
  ];
  const saved = {...normalizeApiSong(songs[1]), id: 'saved', hasAudio: true, favorite: true};
  const first = mergeApiCatalog([saved], songs, () => 'restored');
  assert.equal(first.added, 1);
  const [original, restored] = first.tracks;
  assert.deepEqual([original.id, original.sourceId, original.hasAudio, original.favorite, original.nativeLyricsKind],
    ['saved', '102', true, true, 'timed']);
  assert.deepEqual([restored.id, restored.sourceId, restored.hasAudio, restored.favorite, restored.nativeLyricsKind],
    ['restored', '101', false, undefined, 'plain']);
  assert.equal(nativeListeningUrl(restored), 'https://player.juicewrldapi.com/track/101');
  const second = mergeApiCatalog(first.tracks, [...songs].reverse());
  assert.deepEqual(second, {tracks: first.tracks, added: 0, updated: 0});
  const renamed = mergeApiCatalog(second.tracks, [{...songs[1], name: 'Rental (alternate title)', has_audio: true}]);
  assert.equal(renamed.added, 0);
  assert.equal(nativeListeningUrl(renamed.tracks.find(track => track.id === 'saved')), 'https://player.juicewrldapi.com/track/102');
});

test('leaves local files and favorites in place when either side has ambiguous editions', () => {
  const local = {id: 'local', title: 'Rental', version: 'v1', hasAudio: true, favorite: true};
  const song = apiSong();
  for (const [locals, songs] of [
    [[local], [song, {...song, id: 102}]],
    [[local, {...local, id: 'local-copy'}], [song]],
    [[{...local, source: 'local-drive', status: 'local'}], [song]],
  ]) {
    const first = mergeApiCatalog(locals, songs);
    assert.deepEqual(first.tracks.slice(0, locals.length), locals);
    assert.equal(first.added, songs.length);
    assert.deepEqual(first.tracks.slice(locals.length).map(track => track.sourceId), songs.map(row => String(row.id)));
    assert.deepEqual(mergeApiCatalog(first.tracks, songs), {tracks: first.tracks, added: 0, updated: 0});
  }
});

test('keeps ID-less source metadata separate from confirmed editions across repeated syncs', () => {
  const songs = [apiSong({id: undefined}), apiSong()];
  const first = mergeApiCatalog([], songs);
  assert.deepEqual(first.tracks.map(track => track.sourceId), ['', '101']);
  assert.deepEqual(mergeApiCatalog(first.tracks, [...songs].reverse()), {tracks: first.tracks, added: 0, updated: 0});
});

test('catalog sync preserves files and favorites changed while album data is loading', async () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const source = html.slice(html.indexOf('  async function syncCatalog('), html.indexOf('  function syncCatalogCategoryTabs('));
  const albumRequested = Promise.withResolvers();
  const albumResponse = Promise.withResolvers();
  const song = apiSong();
  const button = {}, dialog = {open: false};
  const element = id => id.replace(/^#/, '') === 'loadLeaks' ? button : dialog;
  const storage = new Map();
  let saved;
  const browser = {
    tracks: [{id: 'personal', title: 'Rental', version: 'v1', favorite: false}],
    releasedAlbums: [], crypto, document: {getElementById: element, querySelector: element},
    fetchSongCatalog: async () => [song],
    fetchAlbumCatalog: () => { albumRequested.resolve(); return albumResponse.promise; },
    localStorage: {setItem: (key, value) => storage.set(key, value)},
    mergeApiCatalog, mergeApiAlbums, save: () => { saved = structuredClone(browser.tracks); },
  };
  const sync = runInNewContext(source + '\nsyncCatalog', browser);
  const pending = sync();
  await albumRequested.promise;
  const imported = {id: 'file', title: 'My file', status: 'local', source: 'local-drive', hasAudio: true};
  browser.tracks[0].favorite = true;
  browser.tracks.push(imported);
  albumResponse.resolve([{title: 'Test album', songs: [{song}]}]);
  await pending;

  const personal = saved.find(track => track.id === 'personal');
  assert.equal(personal.favorite, true);
  assert.equal(personal.sourceId, '101');
  assert.deepEqual(personal.albumMemberships, ['Test album']);
  assert.deepEqual(saved.find(track => track.id === 'file'), imported);
  assert.equal(saved.length, 2);
  assert.deepEqual(JSON.parse(storage.get('jw-released-albums-v1')), ['Test album']);
  assert.equal(button.disabled, false);
});

function cloudPlayerFixture(tracks, items) {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const lookup = html.slice(html.indexOf('  function cloudLookupKeys('), html.indexOf('  function cloudItemAudioUrl('));
  const index = html.slice(html.indexOf('  function indexCloudItems('), html.indexOf('  function cloudRecordingForShare('));
  const normalize = html.match(/^  const normName=.*$/m)[0];
  return runInNewContext([normalize, lookup, index, 'indexCloudItems(items); ({cloudItemForTrack, catalogTrackForCloudItem})'].join('\n'), {
    tracks, items, cloudAudioByKey: new Map(), listeningBrowser: {setCloudItems() {}}, driveCovers:{setItems() {}},
  });
}

test('cloud playback uses matching edition IDs even with conflicting titles or stale published links', () => {
  const first = {id: 'a', title: 'Rental', version: 'v1', sourceId: '101', publishedCloudId: 'file-102'};
  const second = {id: 'b', title: 'Rental', version: 'v1', sourceId: '102'};
  const copy = {title: 'Rental', version: 'v1', catalogId: 'file-102', sourceId: 102};
  for (const tracks of [[first], [first, second]]) {
    const player = cloudPlayerFixture(tracks, [copy]);
    assert.equal(player.cloudItemForTrack(first), null);
    assert.equal(player.catalogTrackForCloudItem(copy), tracks.includes(second) ? second : null);
  }
  const other = {title: 'Renamed edition', catalogId: 'file-101', sourceId: '101'};
  const player = cloudPlayerFixture([first, second], [copy, other]);
  assert.equal(player.cloudItemForTrack(first), other);
  assert.equal(player.cloudItemForTrack(second), copy);
  assert.equal(player.catalogTrackForCloudItem(other), first);
});

test('title-only cloud playback requires one matching catalog edition and one matching cloud file', () => {
  const first = {id: 'a', title: 'Rental', version: 'v1', sourceId: '101'};
  const copy = {title: 'Rental', version: 'V1', catalogId: 'file-a'};
  const player = cloudPlayerFixture([first], [copy]);
  assert.equal(player.cloudItemForTrack(first), copy);
  assert.equal(player.catalogTrackForCloudItem(copy), first);
  for (const [tracks, items] of [
    [[first, {...first, id: 'b', sourceId: '102'}], [copy]],
    [[first], [copy, {...copy, catalogId: 'file-b'}]],
    [[first], [{...copy, previousSourceId: first.sourceId}]],
  ]) {
    const lookup = cloudPlayerFixture(tracks, items);
    for (const track of tracks) assert.equal(lookup.cloudItemForTrack(track), null);
    for (const item of items) assert.equal(lookup.catalogTrackForCloudItem(item), null);
  }
});

test('studio sessions require exact cloud identity and leave title-only audio available to the song', () => {
  const session = {id:'studio',status:'session',title:'Mega Man',version:'',source:'juicewrldio',sourceId:'mega-man-wod'};
  const released = {id:'song',status:'released',title:'Mega Man',version:''};
  const audio = {title:'Mega Man',version:'',catalogId:'private-copy'};
  const withoutSource = cloudPlayerFixture([session,released],[audio]);
  assert.equal(withoutSource.cloudItemForTrack(session),null);
  assert.equal(withoutSource.cloudItemForTrack(released),audio);
  assert.equal(withoutSource.catalogTrackForCloudItem(audio),released);
  const exact = {...audio,sourceId:session.sourceId};
  const withSource = cloudPlayerFixture([session,released],[exact]);
  assert.equal(withSource.cloudItemForTrack(session),exact);
  assert.equal(withSource.catalogTrackForCloudItem(exact),session);
});

test('updates an unreleased album assignment from the source and avoids duplicates', () => {
  const original = { id: 'existing', title: 'Too Many', version: 'v1', status: 'unreleased', album: 'Fan Project' };
  const result = mergeApiCatalog([original], [apiSong({ name: 'Too Many (v1)' }), apiSong({ name: 'Too Many (v1)' })]);
  assert.equal(result.tracks.length, 1);
  assert.equal(result.tracks[0].album, 'The Outsiders');
});

test('filters and sorts tracks consistently', () => {
  const tracks = [
    { title: 'Rental', status: 'unreleased', leakStatus: 'leaked', album: '', favorite: true },
    { title: 'Too Many', status: 'unreleased', leakStatus: 'unleaked', album: 'The Outsiders', single: true },
    { title: 'Robbery', status: 'released', album: 'Goodbye & Good Riddance' },
  ];
  assert.deepEqual(filterCatalogTracks(tracks, { status: 'unreleased', leakStatus: 'unleaked' }).map(t => t.title), ['Too Many']);
  assert.deepEqual(filterCatalogTracks(tracks, { query: 'GOODBYE', album: 'Goodbye & Good Riddance' }).map(t => t.title), ['Robbery']);
  assert.deepEqual(filterCatalogTracks(tracks, { singlesOnly: true }).map(t => t.title), ['Too Many']);
});

test('opening Drive songs from the sidebar restores the full Drive library every time', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const tracks = [
    {id: 'liked-drive', title: 'Alpha', favorite: true, hasAudio: true, audioStorage: 'drive'},
    {id: 'other-drive', title: 'Bravo', hasAudio: true, audioStorage: 'drive'},
    {id: 'other-storage', title: 'Alpha demo', favorite: true, hasAudio: true, audioStorage: 'browser'},
  ];
  const controls = new Map();
  function element(selector) {
    const id = selector.replace(/^[#.]/, '');
    if (!controls.has(id)) controls.set(id, {id, value: 'all', setAttribute() {}, classList: {toggle() {}, remove() {}}});
    return controls.get(id);
  }
  const browser = {
    tracks, filterCatalogTracks, filterLibraryDetails, historyIds: [], listeningStats: {},
    activeAlbum: '', singlesOnly: false, remastersOnly: false, grailsOnly: false, tiersOnly: false, driveOnly: false,
    location: new URL('https://example.test/#catalog'), window: {scrollTo() {}},
    document: {getElementById: element, querySelector: element, querySelectorAll: () => []},
    render() {}, closeSidebar() {},
  };
  const navigation = html.slice(html.indexOf('  function selectCatalogCategory('), html.indexOf('  function trackerStatus('));
  const rowFilter = html.slice(html.indexOf('  function currentFilteredRows('), html.indexOf('  function focusSurprisePick('));
  const bindDriveLink = html.match(/document\.querySelector\('#sideDriveLibrary'\)\.onclick\s*=\s*openDriveLibrary\s*;/)[0];
  runInNewContext([navigation, rowFilter, bindDriveLink].join('\n'), browser);
  const rowIds = () => Array.from(browser.currentFilteredRows(), track => track.id);

  element('search').value = 'Alpha';
  element('favoriteFilter').value = 'favorites';
  assert.deepEqual(rowIds(), ['liked-drive', 'other-storage']);
  browser.selectCatalogCategory('drive');
  assert.deepEqual(rowIds(), ['liked-drive'], 'the tracker category refines the current search');

  browser.selectCatalogCategory('released');
  element('listenFilter').value = 'heard';
  assert.deepEqual(rowIds(), []);
  element('sideDriveLibrary').onclick();
  assert.equal(browser.location.hash, '#list');
  assert.deepEqual(rowIds(), ['liked-drive', 'other-drive']);
  element('sideDriveLibrary').onclick();
  assert.deepEqual(rowIds(), ['liked-drive', 'other-drive']);
});

test('sorts recently played songs by the private playback history', () => {
  const tracks = [
    { id: 'older', title: 'Alpha', status: 'released' },
    { id: 'newer', title: 'Zulu', status: 'released' },
    { id: 'never', title: 'Middle', status: 'released' },
  ];
  assert.deepEqual(
    filterCatalogTracks(tracks, { sortMode: 'recent', recentIds: ['newer', 'older'] }).map(track => track.id),
    ['newer', 'older', 'never'],
  );
});

test('imports every album placement while retaining one catalog entry for shared songs', () => {
  const albums = [
    { title: 'Legends Never Die', release_date: '2020-07-10', songs: [{ song: { id: 7, name: 'Righteous', category: 'released' } }] },
    { title: 'Legends Never Die (5 Year Anniversary Edition)', release_date: '2025-07-11', songs: [{ song: { id: 7, name: 'Righteous', category: 'released' } }] },
  ];
  const result = mergeApiAlbums([], albums, () => 'new-id');
  assert.equal(result.tracks.length, 1);
  assert.deepEqual(result.tracks[0].albumMemberships, ['Legends Never Die', 'Legends Never Die (5 Year Anniversary Edition)']);
  assert.equal(result.tracks[0].album, 'Legends Never Die');
  assert.equal(filterCatalogTracks(result.tracks, { album: 'Legends Never Die (5 Year Anniversary Edition)' }).length, 1);
});

test('keeps album placements on the matching edition and picks one primary album across refreshes', () => {
  const song = apiSong({id: 7});
  const albums = [
    {title: 'First album', songs: [{song}, {song: {...song, id: 8}}]},
    {title: 'Second album', songs: [{song}, {song}]},
  ];
  const first = mergeApiAlbums([], albums);
  assert.deepEqual(first.tracks.map(track => [track.sourceId, track.album, track.albumMemberships]), [
    ['7', 'First album', ['First album', 'Second album']], ['8', 'First album', ['First album']],
  ]);
  assert.deepEqual(mergeApiAlbums(first.tracks, albums), {tracks: first.tracks, added: 0, updated: 0});
});

test('recording-date sort and version/history filters respect unknown metadata',async()=>{
 const {filterLibraryDetails,filterCatalogTracks,recordingDateKey}=await import('./catalog.mjs');
 const tracks=[{id:'a',title:'First',recorded:'12/08/2017'},{id:'b',title:'Beat',recorded:'November 7, 2016',version:'Instrumental'},{id:'c',title:'Unknown'}];
 assert.deepEqual(filterCatalogTracks(tracks,{sortMode:'recorded'}).map(t=>t.id),['b','a','c']);
 assert.deepEqual(filterCatalogTracks(tracks,{sortMode:'recorded-desc'}).map(t=>t.id),['a','b','c']);
 assert.equal(recordingDateKey('2020-11-12'),20201112);
 assert.deepEqual(filterLibraryDetails(tracks,{listened:'heard',type:'instrumental',stats:{b:{plays:1}}}).map(t=>t.id),['b']);
});
test('recording dates use stated years and valid calendar days',async()=>{
  const {recordingDateKey}=await import('./catalog.mjs');
  assert.equal(recordingDateKey('Recorded December 12-13, 2018. Exported January 2019.'),20181212);
  assert.equal(recordingDateKey('June 2018'),20180600);
  assert.equal(recordingDateKey('December 12'),null);
  assert.equal(recordingDateKey('2019-02-29'),null);
  assert.equal(recordingDateKey('2020.02.29'),20200229);
});

test('the unleaked tracker filter includes a saved remaster with an old leak tag', () => {
  const remaster = {id:'r', title:'Fixture remaster', status:'unreleased', remaster:true, leakStatus:'leaked'};
  assert.deepEqual(filterCatalogTracks([remaster], {leakStatus:'leaked'}), []);
  assert.deepEqual(filterCatalogTracks([remaster], {leakStatus:'unleaked'}), [remaster]);
});
