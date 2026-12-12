import test from 'node:test';
import assert from 'node:assert/strict';
import { importSpotifyExport } from './spotify-export.mjs';

const file = (name, value) => ({ name, text: async () => JSON.stringify(value) });
const trackId = 'abc1234567890123456789';
const trackUri = 'spotify:track:' + trackId;
const library = { tracks: [{ artist: 'Artist A', album: 'Album A', track: 'Example', uri: trackUri }] };
const history = { ts: '2026-01-01T00:00:44Z', ms_played: 1390, master_metadata_album_artist_name: 'Artist A', master_metadata_track_name: 'Example', spotify_track_uri: trackUri };
const accountHistory = { endTime: '2026-01-01 00:00', msPlayed: 1390, artistName: 'Artist A', trackName: 'Example' };

test('music-only fields survive from YourLibrary, official links are built from validated URIs', async () => {
  const data = {
    ...library,
    artists: [{ name: 'Artist A', uri: 'spotify:artist:' + trackId, email: 'private contact' }],
    albums: [{ artist: 'Artist A', album: 'Album A', uri: 'https://other.example/path' }],
    shows: [{ name: 'A show' }], episodes: [{ show: 'A show', episode: 'Introduction' }],
    audiobooks: [{ audiobook: 'A book', author: 'An author' }],
    profile: { address: 'private address' },
  };
  const result = await importSpotifyExport([file('YourLibrary.json', data)]);
  assert.equal(result.source, 'export');
  assert.equal(result.spotifyId, '');
  assert.equal(result.sections.likedTracks[0].url, 'https://open.spotify.com/track/' + trackId);
  assert.equal(result.sections.albums[0].url, '');
  assert.equal(result.sections.artists[0].title, 'Artist A');
  assert.equal(result.sections.episodes[0].subtitle, 'A show');
  assert.equal(result.sections.audiobooks[0].subtitle, 'An author');
  assert.doesNotMatch(JSON.stringify(result), /private address|private contact|other\.example/);
});

test('playlist imports retain order, local tracks, repeated recordings and same-name playlists', async () => {
  const item = { track: { trackName: 'Example', trackUri, artistName: 'Artist A' }, addedDate: '2025-01-02' };
  const playlist = { name: 'Mix', items: [item, { localTrack: { name: 'Phone recording' } }, item, { episode: { episodeName: 'Intro', showName: 'Talk' } }] };
  const exportFile = file('Playlist1.json', { playlists: [playlist, { ...playlist, items: [] }] });
  const first = await importSpotifyExport([exportFile]);
  const refreshed = await importSpotifyExport([exportFile, file('YourLibrary.json', library)], { previous: first });
  const { playlists } = refreshed.sections;
  assert.equal(playlists.length, 2);
  assert.notEqual(playlists[0].id, playlists[1].id);
  assert.deepEqual(playlists[0].items.map(item => item.title), ['Example', 'Phone recording', 'Example', 'Intro']);
  assert.equal(playlists[0].items[1].url, '');
  assert.equal(playlists[0].items[2].addedAt, '2025-01-02');
  assert.equal(playlists[0].items[3].subtitle, 'Talk');
  assert.equal(playlists[0].itemsStatus, 'complete');
  assert.equal(refreshed.sections.likedTracks.length, 1);
});

test('history joins extended and minute-level files without losing repeated plays, prefers precise records in either input order', async () => {
  const account = file('StreamingHistory_music_0.json', [accountHistory, accountHistory, accountHistory]);
  const extended = file('Streaming_History_Audio_2025-2026_0.json', [history, { ...history, ts: '2026-01-01T00:00:10Z', ip_addr: 'private IP', username: 'secret' }]);
  for (const files of [[account, extended], [extended, account]]) {
    const first = await importSpotifyExport(files);
    assert.deepEqual(first.sections.streamingHistory.map(row => row.playedAt), ['2026-01-01T00:00:44.000Z', '2026-01-01T00:00:10.000Z', '2026-01-01T00:00:00.000Z']);
    assert.doesNotMatch(JSON.stringify(first), /private IP|secret/);
    const partial = await importSpotifyExport([extended], { previous: first });
    assert.deepEqual(partial.sections.streamingHistory, first.sections.streamingHistory);
    const second = await importSpotifyExport(files, { previous: first });
    assert.deepEqual(second.sections.streamingHistory, first.sections.streamingHistory);
  }
});

test('history reports unavailable items and reads episodes, books and legacy history', async () => {
  const plays = [
    { ...history, master_metadata_track_name: null, episode_name: 'Episode 1', episode_show_name: 'Show' },
    { ...history, master_metadata_track_name: null, audiobook_chapter_title: 'Chapter 1', audiobook_title: 'My book' },
    { ts: history.ts, master_metadata_track_name: null },
  ];
  const result = await importSpotifyExport([file('endsong_10.json', plays)]);
  assert.deepEqual(result.sections.streamingHistory.map(row => row.type), ['episode', 'chapter']);
  assert.equal(result.sections.streamingHistory[1].subtitle, 'My book');
  assert.equal(result.warnings.length, 1);
});

test('ignores unrelated files without reading them and retains saved music when another selected file fails', async () => {
  const privateFile = { name: 'Payments.json', text() { assert.fail('must never open financial exports'); } };
  const brokenFile = { name: 'Playlist1.json', text: async () => '{' };
  const snapshot = await importSpotifyExport([privateFile, file('YourLibrary.json', library), brokenFile]);
  assert.equal(snapshot.sections.likedTracks.length, 1);
  assert.match(snapshot.warnings[0], /Playlist1/);
  await assert.rejects(importSpotifyExport([brokenFile]), /No readable/);
  await assert.rejects(importSpotifyExport([privateFile]), /unzipped/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(importSpotifyExport([file('YourLibrary.json', library)], { signal: controller.signal }), { name: 'AbortError' });
});

test('never merges an unrelated linked account snapshot into an export', async () => {
  const prior = { spotifyId: 'elsewhere', sections: { albums: [{ title: 'Another account' }] } };
  const out = await importSpotifyExport([file('YourLibrary.json', library)], { previous: prior });
  assert.deepEqual(out.sections.albums, []);
});
