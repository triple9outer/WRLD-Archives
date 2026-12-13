import test from 'node:test';
import assert from 'node:assert/strict';
import { displayArchiveNote, displayEdition, filterCatalogTracks, mergeApiAlbums, mergeApiCatalog, normalizeApiSong, nativeListeningUrl } from './catalog.mjs';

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
  assert.equal(nativeListeningUrl(tracks[0]),'');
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

test('merges source metadata without losing local IDs or favorites, and keeps remasters unleaked', () => {
  const original = { id: 'local-id', title: 'Rental', version: 'V1', status: 'unreleased', album: '', favorite: true, remaster: true, leakStatus: 'leaked' };
  const result = mergeApiCatalog([original], [apiSong()], () => 'new-id');
  assert.equal(result.tracks.length, 1);
  assert.equal(result.tracks[0].id, 'local-id');
  assert.equal(result.tracks[0].favorite, true);
  assert.equal(result.tracks[0].leakStatus, 'unleaked');
  assert.equal(result.tracks[0].sourceId, '101');
  assert.equal(result.tracks[0].producers, 'Nick Mira');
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
