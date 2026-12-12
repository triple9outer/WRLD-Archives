import assert from 'node:assert/strict';
import test from 'node:test';
import { nativeLyricsKind, nativeLyricsPage, readNativeLyrics, readLrclibLyrics, usableSourceLyrics } from './native-lyrics.mjs';
import { mergeApiCatalog } from './catalog.mjs';
import { metadataOnly } from './functions/api/catalog.js';

const plain = 'First test line\nSecond test line';
const timed = '[0:00.05]First test line\n[0:07:25]Second test line';
const page = nativeLyricsPage('94316');

test('catalog availability is refreshed and removed when the source withdraws lyrics', () => {
  const song = {name:'Example (v1)',id:12,category:'unreleased',has_synced_lyrics:true,has_lyrics:true,lyrics:plain,synced_lyrics:timed};
  const shape = metadataOnly(song);
  assert.equal(shape.has_synced_lyrics,true);
  assert.equal(shape.lyrics,undefined);
  assert.equal(Object.hasOwn(metadataOnly({id:5,name:'Old entry',category:'released'}),'has_lyrics'),false);
  const old = mergeApiCatalog([], [shape]).tracks;
  assert.equal(nativeLyricsKind(old[0]),'timed');
  const empty = mergeApiCatalog(old,[metadataOnly({...song,has_lyrics:false,has_synced_lyrics:false})]).tracks;
  assert.equal(nativeLyricsKind(empty[0]),'');
  assert.equal(nativeLyricsKind({sourceId:'94316',source:'drive'}),'');
});

test('an exact native recording returns the original timestamps and rejects a different internal ID', async t => {
  const stub=t.mock.method(globalThis,'fetch',async()=>Response.json({id:94316,lyrics:plain,synced_lyrics:timed}));
  const found=await readNativeLyrics(page);
  assert.equal(found.text,timed);assert.equal(found.page,page);assert.equal(found.readOnly,true);
  stub.mock.mockImplementation(async()=>Response.json({id:42,lyrics:plain}));
  assert.equal(await readNativeLyrics(page),null);
  assert.equal(await readNativeLyrics(page.replace('juicewrldapi.com','example.org')),null);
  assert.equal(stub.mock.callCount(),2);
});

test('malformed timings and a single repeated timestamp never trigger synced playback',()=>{
  for(const broken of ['[x:10]First test line','[0:00]First\n[0:00]Second','[00:05][Intro]']) {
    assert.deepEqual(usableSourceLyrics(broken,plain),{text:plain,plain,timed:false});
  }
  assert.equal(usableSourceLyrics('','[Instrumental]'),null);
});

test('LRCLIB only displays words from the requested ID and handles unavailable or instrumental tracks',async t=>{
  const link='https://lrclib.net/tracks/321';
  const stub=t.mock.method(globalThis,'fetch',async()=>Response.json({id:321,instrumental:false,plainLyrics:plain,syncedLyrics:timed}));
  assert.equal((await readLrclibLyrics(link)).text,timed);
  assert.equal(stub.mock.calls[0].arguments[0],'https://lrclib.net/api/get/321');
  stub.mock.mockImplementation(async()=>Response.json({id:555,plainLyrics:plain}));
  assert.equal(await readLrclibLyrics(link),null);
  stub.mock.mockImplementation(async()=>Response.json({id:321,instrumental:true}));
  assert.equal(await readLrclibLyrics(link),null);
  assert.equal(await readLrclibLyrics(link+'?title=example'),null);
});
