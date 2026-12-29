import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkImageUrl, resolveAlbumArtwork, resolveJuicewrldTrackEntry, resolveTrackArtwork } from './artwork.mjs';
import coverIndex from './cover-index.mjs';
import officialAlbumCovers from './official-album-covers.mjs';
import appleArtwork from './itunes-artwork-index.mjs';
import juicewrldArtwork from './juicewrldio-artwork-index.mjs';

const dependencies = { coverIndex, officialAlbumCovers, appleArtwork, juicewrldArtwork };

test('a released song can use its own documented single cover', () => {
  const artwork = resolveTrackArtwork({
    title: 'The Light',
    album: 'The Party Never Ends',
    status: 'released',
  }, dependencies);
  assert.match(artwork, /^https:\/\/is\d-ssl\.mzstatic\.com\//);
});

test('released single artwork is selected when there is no album hint', () => {
  const artwork = resolveTrackArtwork({ title: 'Face 2 Face', status: 'released' }, dependencies);
  assert.match(artwork, /^https:\/\/is\d-ssl\.mzstatic\.com\//);
});

test('an exact released title can use a unique source entry classified as misc', () => {
  const track = { title: "5 A.M. Outro (I'm Cool)", status: 'released' };
  const entry = resolveJuicewrldTrackEntry(track, dependencies);
  assert.equal(entry?.id, '5-a-m-outro-aff');
  assert.equal(resolveTrackArtwork(track, dependencies), entry?.cover);
});

test('unreleased versions do not inherit released Apple artwork by title', () => {
  const artwork = resolveTrackArtwork({ title: 'Lucid Dreams', version: 'Demo', status: 'unreleased' }, dependencies);
  assert.equal(artwork, '');
});

test('unreleased version matches use the matching JuiceWRLD.io cover', () => {
  const v1 = resolveJuicewrldTrackEntry({ title: '27 Club', version: 'v1', status: 'unreleased', era: 'GBGR' }, dependencies);
  const v2 = resolveJuicewrldTrackEntry({ title: '27 Club', version: 'v2', status: 'unreleased', era: 'POST' }, dependencies);
  assert.equal(v1?.id, '27-club-gbgr');
  assert.equal(v2?.id, '27-club-post');
  assert.notEqual(v1?.cover, v2?.cover);
});

test('unreleased title without enough version detail avoids a wrong exact cover', () => {
  assert.equal(resolveJuicewrldTrackEntry({ title: '27 Club', status: 'unreleased' }, dependencies), null);
});

test('community artwork retains the artist credit and source page', () => {
  const entry = resolveJuicewrldTrackEntry({ title: '2 Seat', version: 'v1.1', status: 'unreleased', era: 'OUT' }, dependencies);
  assert.equal(entry?.id, '2-seat-out');
  assert.equal(entry?.coverCredit, 'Cover by Raiden');
  assert.equal(entry?.url, 'https://juicewrld.io/song/2-seat-out');
});

test('songs without exact art do not inherit the era artwork', () => {
  const artwork = resolveTrackArtwork({ title: 'No Exact Catalog Match', status: 'unreleased', era: 'AFF' }, {
    coverIndex: {},
    officialAlbumCovers: { albums: {}, tracks: {}, fallback: 'assets/covers/archive-placeholder.svg' },
    appleArtwork: { albums: [], tracks: {} },
    juicewrldArtwork,
  });
  assert.equal(artwork, '');
});

test('official album variants resolve to their own available artwork', () => {
  assert.ok(resolveAlbumArtwork('The Party Never Ends 2.0', dependencies));
  assert.ok(resolveAlbumArtwork('Goodbye & Good Riddance (5 Year Anniversary Edition)', dependencies));
});

test('cover URLs keep Apple hosts absolute and resolve bundled paths relative to the app', () => {
  assert.equal(artworkImageUrl('https://is1-ssl.mzstatic.com/art.jpg'), 'https://is1-ssl.mzstatic.com/art.jpg');
  assert.equal(artworkImageUrl('assets/covers/official-legends-never-die.jpg', 'https://example.test/WRLD-Archives/'), 'https://example.test/WRLD-Archives/assets/covers/official-legends-never-die.jpg');
});

test('Discord skips missing URL, browser blobs and HTML and uses real public image paths on localhost and hosted apps', async () => {
  const { discordCoverUrl, bundledEmbeddedCover } = await import('./artwork.mjs');
  const candidates = [undefined, '', 'data:image/png;base64,AA==', 'blob:https://local.example/uid',
    'https://wrld-archives.pages.dev/', 'https://wrld-archives.pages.dev/index.html',
    'assets/covers/official-hide.jpg'];
  assert.equal(discordCoverUrl(candidates, 'http://localhost:4178/'), 'https://wrld-archives.pages.dev/assets/covers/official-hide.jpg');
  assert.equal(discordCoverUrl(['assets/covers/archive-placeholder.svg'], 'https://wrld-archives.pages.dev/'), '');
  const marker = new Blob(['hello']);
  const publicPath = 'assets/covers/2cf24dba5fb0a30e26e8.jpg';
  assert.equal(await bundledEmbeddedCover(marker, {embeddedAssets:[publicPath]}), publicPath);
  assert.equal(await bundledEmbeddedCover(marker, {embeddedAssets:[]}), '');
});

test('a reported leak uses its bundled cover and preserves the edition’s artist credit', () => {
  const track = {source: 'juicewrldapi', sourceId: '95906', status: 'unreleased', title: 'Time Zones'};
  const cover = './assets/covers/time-zones.jpg';
  assert.equal(resolveTrackArtwork(track, dependencies), cover);
  const entry = resolveJuicewrldTrackEntry(track, dependencies);
  assert.equal(entry.id, 'time-zones-drfl');
  assert.equal(entry.coverArtist, 'Raiden');
  assert.equal(entry.cover, cover);
  assert.notEqual(resolveTrackArtwork({...track, sourceId: 'another-version'}, dependencies), cover);
});

test('unknown takes never borrow a neighbor, a session, or art from an imported album', () => {
  const dependency = {
    coverIndex: { sourceIds: {12:'project.jpg'}, albums:{album:'project.jpg'}, names:{song:'v1.jpg'} },
    juicewrldArtwork:{tracks:[
      {id:'song-v1', title:'Song (v1)', versionLabel:'v1', status:'leaked', cover:'v1.jpg'},
      {id:'song-session', title:'Song', versionLabel:'Studio session', status:'session', cover:'session.jpg'}
    ]}
  };
  const track = {source:'juicewrldapi',sourceId:'12',title:'Song',status:'unreleased',album:'Album'};
  for (const version of ['v2','Demo','TV Mix','']) {
    assert.equal(resolveTrackArtwork({...track,version},dependency),'');
  }
  assert.equal(resolveTrackArtwork({...track,version:'v1'},dependency),'v1.jpg');
});

test('album tracks and singles reusing a known album image never supply standalone song art', () => {
  const appleArtwork = {tracks:{sample:[
    {title:'Sample',album:'Record',artwork:'album.jpg'},
    {title:'Sample',album:'Sample - Single',artwork:'album.jpg'},
    {title:'Sample (Remix)',album:'Sample (Remix) - Single',artwork:'remix.jpg'}
  ]},albums:[{album:'Record',artwork:'album.jpg'}]};
  assert.equal(resolveTrackArtwork({title:'Sample',status:'released',album:'Record'},{appleArtwork}), '');
  assert.equal(resolveTrackArtwork({title:'Sample',version:'Remix',status:'released'},{appleArtwork}), 'remix.jpg');
  assert.equal(resolveAlbumArtwork('Record',{appleArtwork}),'album.jpg');
});

test('duplicate unversioned titles need an exact edition association', () => {
  const juicewrldArtwork={tracks:[
    {id:'one',title:'Moon',era:'OUT',status:'leaked',cover:'first.jpg'},
    {id:'two',title:'Moon',era:'GBGR',status:'leaked',cover:'second.jpg'}
  ]};
  const track={title:'Moon',status:'unreleased'};
  assert.equal(resolveTrackArtwork(track,{juicewrldArtwork}),'');
  assert.equal(resolveTrackArtwork({...track,source:'juicewrldio',sourceId:'two'},{juicewrldArtwork}),'second.jpg');
  assert.equal(resolveTrackArtwork({...track,source:'juicewrldio',sourceId:'unknown'},{juicewrldArtwork}),'');
});

test('a family reference with a conflicting version cannot supply the song cover', () => {
  const rental = {source:'juicewrldapi',sourceId:'95214',title:'Rental',version:'v1',status:'unreleased'};
  assert.equal(resolveJuicewrldTrackEntry(rental,dependencies),null);
  assert.equal(resolveTrackArtwork(rental,dependencies),'');
});
