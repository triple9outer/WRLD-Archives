import assert from 'node:assert/strict';
import test from 'node:test';
import { importSpotifyLibrary, SPOTIFY_SECTIONS, SPOTIFY_SCOPES } from './spotify-library.mjs';

const base = 'https://api.spotify.com/v1/';
const track = (id, name = id) => ({ type: 'track', id, name, artists: [{ name: 'Other artist' }] });
const playlist = (id, snapshot) => ({ type: 'playlist', id, name: id, snapshot_id: snapshot });
const page = (items, next = null) => ({ items, next });
const http = (status, headers) => new Response('', { status, headers });

async function run(routes, overrides = {}) {
  const requests = [];
  const snapshot = await importSpotifyLibrary({
    accessToken: 'token-for-this-test', expectedSpotifyId: 'linked-id',
    async fetchImpl(url, options) {
      assert.equal(this, undefined, 'Native browser fetch must not receive the options object as its receiver');
      requests.push(url);
      assert.equal(options.headers.Authorization, 'Bearer token-for-this-test');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.ok(url.startsWith(base));
      const path = new URL(url).pathname.slice('/v1/'.length);
      const fallback = path === 'me' ? { id: 'linked-id', account_id: 'account-id' } : page([]);
      const value = (await routes[path]?.(new URL(url), requests)) ?? fallback;
      return value instanceof Response ? value : Response.json(value);
    }, ...overrides
  });
  return { snapshot, requests };
}

test('reads all music categories, cursor and offset pages, and both playlist item shapes', async () => {
  const progress = [];
  const { snapshot, requests } = await run({
    'me/tracks': url => url.searchParams.has('offset') ? page([{ track: track('b') }]) :
      page([{ track: track('a', 'First song'), added_at: '2026-01-01' }], base + 'me/tracks?limit=50&offset=50'),
    'me/following': () => ({ artists: page([{ type: 'artist', id: 'art', name: 'Other artist' }]) }),
    'me/albums': () => page([{ album: { id: 'al', type: 'album', name: 'The album' } }]),
    'me/shows': () => page([{ show: { id: 'sh', type: 'show', name: 'The show' } }]),
    'me/episodes': () => page([{ episode: { id: 'ep', type: 'episode', name: 'Episode' } }]),
    'me/audiobooks': () => page([{ id: 'bk', type: 'audiobook', name: 'Book', authors: [{ name: 'Author' }] }]),
    'me/top/tracks': () => page([track('a')]),
    'me/top/artists': () => page([{ id: 'top', type: 'artist', name: 'Top artist' }]),
    'me/player/recently-played': () => page([{ track: track('a'), played_at: '2026-01-03' }], base + 'me/player/recently-played?after=1'),
    'me/playlists': () => page([playlist('list', 's')]),
    'playlists/list/items': () => page([
      { item: track('b') }, { track: track('a') }, { item: track('b') },
      { item: { type: 'episode', id: 'ep', name: 'Episode' } },
      { item: null, track: null }, { item: { type: 'track', is_local: true, uri: 'spotify:local:abcdef', name: 'My file' } }
    ])
  }, { onProgress: event => progress.push(event), expectedSpotifyId: 'account-id' });
  const { sections } = snapshot;
  assert.deepEqual(Object.keys(sections), Object.keys(SPOTIFY_SECTIONS));
  for (const items of Object.values(sections)) assert.ok(items.length > 0);
  assert.deepEqual(sections.likedTracks.map(item => item.title), ['First song', 'b']);
  assert.equal(sections.likedTracks[0].url, 'https://open.spotify.com/track/a');
  assert.equal(sections.likedTracks[0].subtitle, 'Other artist');
  assert.equal(sections.likedTracks[0].addedAt, '2026-01-01');
  assert.equal(sections.audiobooks[0].subtitle, 'Author');
  assert.equal(sections.recentTracks[0].playedAt, '2026-01-03');
  assert.equal(sections.playlists[0].itemsStatus, 'partial');
  assert.equal(sections.playlists[0].unavailableItems, 1);
  assert.deepEqual(sections.playlists[0].items.map(item => item.title), ['b', 'a', 'b', 'Episode', 'My file']);
  assert.equal(sections.playlists[0].items.at(-1).url, '');
  assert.equal(snapshot.warnings.length, 1);
  assert.match(snapshot.warnings[0], /1 playlist/);
  assert.ok(progress.some(item => item.section === 'likedTracks' && item.count === 2));
  assert.deepEqual(progress.find(item => item.playlist === 'list'), {
    section: 'playlists', count: 5, playlist: 'list', index: 1, total: 1
  });
  assert.ok(!requests.some(url => url.includes('after=1')));
  assert.ok(!JSON.stringify(snapshot).includes('token-for-this-test'));
  assert.ok(!SPOTIFY_SCOPES.includes('modify'));
});

test('retains last complete section and playlist order when later pages are inaccessible', async () => {
  const oldItems = [track('old2'), track('old1')];
  const previous = { spotifyId: 'linked-id', sections: { likedTracks: oldItems, playlists: [
    { id: 'old', items: oldItems, snapshotId: 'last', itemsStatus: 'complete' },
    { id: 'changed', items: oldItems, snapshotId: 'last', itemsStatus: 'complete' }
  ] } };
  const { snapshot, requests } = await run({
    'me/tracks': url => url.searchParams.has('offset') ? http(503) : page([{ track: track('new') }], base + 'me/tracks?offset=2'),
    'me/playlists': () => page([playlist('old', 'last'), playlist('changed', 'new'), playlist('editorial', '1')]),
    'playlists/changed/items': () => http(403),
    'playlists/editorial/items': () => http(404)
  }, { previous });
  assert.deepEqual(snapshot.sections.likedTracks, oldItems);
  assert.deepEqual(snapshot.sections.playlists.map(list => list.itemsStatus), ['complete', 'retained', 'unavailable']);
  assert.deepEqual(snapshot.sections.playlists[1].items, oldItems);
  assert.ok(!requests.some(url => url.includes('playlists/old/items')));
  assert.equal(previous.sections.playlists[1].itemsStatus, 'complete');
  assert.equal(snapshot.warnings.length, 2);
});

test('does not request any music on mismatch; never reuses a different account’s data', async () => {
  let musicQueries = 0;
  await assert.rejects(run({ 'me/tracks': () => { musicQueries++; } }, { expectedSpotifyId: 'other' }), /does not match/);
  assert.equal(musicQueries, 0);
  const { snapshot } = await run({ 'me/tracks': () => http(403) }, {
    previous: { spotifyId: 'other', sections: { likedTracks: [track('private')] } }
  });
  assert.deepEqual(snapshot.sections.likedTracks, []);
});

test('a bad pagination address never receives a bearer token; prior state stays intact', async () => {
  const { snapshot, requests } = await run({
    'me/tracks': () => page([{ track: track('track') }], 'https://untrusted.example/v1/me/tracks?offset=50')
  });
  assert.ok(requests.every(url => url.startsWith(base)));
  assert.match(snapshot.warnings[0], /invalid page address/);
  assert.equal(snapshot.sections.likedTracks[0].id, 'track');
});

test('rate limits stop requests and preserve remaining categories, or retry once for short waits', async () => {
  let count = 0;
  const { snapshot, requests } = await run({
    'me/tracks': () => ++count === 1 ? http(429, { 'Retry-After': '0' }) : page([{ track: track('recovered') }]),
    'me/albums': () => http(429, { 'Retry-After': '3600' })
  }, { previous: { spotifyId: 'linked-id', sections: { shows: [{ id: 'retained' }] } } });
  assert.equal(count, 2);
  assert.equal(snapshot.sections.likedTracks[0].id, 'recovered');
  assert.equal(snapshot.sections.shows[0].id, 'retained');
  assert.equal(requests.length, 4);
  assert.match(snapshot.warnings[0], /3600 seconds/);
});

test('abort interrupts the import before any later category or write', async () => {
  const controller = new AbortController();
  await assert.rejects(run({
    'me/tracks': () => { controller.abort(); return page([]); }
  }, { signal: controller.signal }), { name: 'AbortError' });
});
