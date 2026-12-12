import test from 'node:test';
import assert from 'node:assert/strict';
import embeds from './release-embed-data.mjs';
import recordings from './listening-sources-data.mjs';
import {matchAppleRelease} from './scripts/refresh-release-embeds.mjs';

const row=['example','Example (feat. Guest)','Example Album · track 4','released',195,'example'];
const apple={kind:'song',discNumber:1,trackId:8001,trackName:'Example',artistName:'Juice WRLD & Guest',
  trackExplicitness:'explicit',collectionExplicitness:'explicit',collectionId:7001,collectionName:'Example Album',
  trackTimeMillis:195400,trackNumber:4,trackCount:10,releaseDate:'2019-02-08T00:00:00Z',
  trackViewUrl:'https://music.apple.com/us/album/example/7001?i=8001&uo=4'};

test('matches the store recording and retains only its canonical US track link',()=>{
  assert.deepEqual(matchAppleRelease(row,[apple]),['example',8001,'https://music.apple.com/us/album/example/7001?i=8001']);
  for (const patch of [{trackName:'Example (Live)'},{trackName:'Example (Remix)'},{collectionName:'Example Album (Deluxe)'},
    {trackNumber:2},{trackTimeMillis:190000},{artistName:'Juice WRLD'},
    {trackExplicitness:'cleaned'},{kind:'music-video'},{trackViewUrl:'https://music.apple.com/us/album/example/7001?i=8'}]) {
    assert.equal(matchAppleRelease(row,[{...apple,...patch}]),null,JSON.stringify(patch));
  }
  const another={...apple,trackId:8002,trackViewUrl:apple.trackViewUrl.replace('8001','8002')};
  assert.equal(matchAppleRelease(row,[apple,another]),null);
  assert.equal(matchAppleRelease([...row.slice(0,3),'leaked',195,'example'],[apple]),null);
});

test('a single needs an exact release month, matching single collection and sole track',()=>{
  const single={...apple,trackCount:1,trackNumber:1,collectionName:'Example - Single'};
  const release=[...row];release[2]='Single · Feb 2019';
  assert.ok(matchAppleRelease(release,[single]));
  for (const change of [{collectionName:'Example Remix - Single'},{releaseDate:'2020-02-08'},{trackCount:2}]) {
    assert.equal(matchAppleRelease(release,[{...single,...change}]),null);
  }
  release[2]='Single';assert.equal(matchAppleRelease(release,[single]),null);
});

test('every embedded Apple track has a distinct, known released edition',()=>{
  const sources=new Map(recordings.map(r=>[r[0],r]));
  assert.ok(embeds.length>20);assert.equal(new Set(embeds.map(r=>r[0])).size,embeds.length);
  for (const [id,trackId,href] of embeds) {
    assert.equal(sources.get(id)?.[3],'released');
    const url=new URL(href);assert.equal(url.origin,'https://music.apple.com');assert.equal(url.searchParams.get('i'),String(trackId));
  }
  assert.ok(embeds.some(([id])=>id==='lucid-dreams-gbgr'));
  assert.ok(!embeds.some(([id])=>id==='10-feet-drfl-unreleased-2'));
});
