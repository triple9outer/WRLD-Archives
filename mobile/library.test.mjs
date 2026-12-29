import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLibrary, searchLibrary, timeLabel, site } from './library.mjs';

const data = {items: [
  {catalogId:'t2', title:'High Tide', version:'v2', artist:'Juice WRLD', etag:'"abc"'},
  {catalogId:'t1', title:'High Tide', version:'v1', coverEditionId:'high-tide-out', coverCredit:'Cover by Artist', coverUrl:site+'/assets/covers/high-tide.jpg'},
  {catalogId:'t2', title:'Duplicate'},
  {catalogId:'r', title:'10 Héarts', album:'Sessions', coverUrl:'https://example.org/cover.png'},
  {catalogId:'x?other', title:'Invalid'},
  null
]};

test('only uses the public endpoint and preserves distinct editions and their revisions', () => {
  const tracks = parseLibrary(data);
  assert.deepEqual(tracks.map(t => t.id), ['r','t1','t2']);
  assert.equal(tracks[0].cover, '');
  assert.equal(tracks[1].cover, data.items[1].coverUrl);
  const url = new URL(tracks[2].url);
  assert.equal(url.origin, site);
  assert.equal(url.pathname,'/api/cloud-audio');
  assert.equal(url.searchParams.get('id'),'t2');
  assert.equal(url.searchParams.get('audioEtag'),'"abc"');
});
test('search works across titles, accents, releases and versions', () => {
  const tracks = parseLibrary(data);
  assert.deepEqual(searchLibrary(tracks,' HEarts sessions ').map(t => t.id), ['r']);
  assert.deepEqual(searchLibrary(tracks,'tide v2').map(t => t.id), ['t2']);
  assert.equal(searchLibrary(tracks,'').length, 3);
  assert.throws(() => parseLibrary({}), /response/);
  assert.deepEqual(parseLibrary({items: []}), []);
});
test('playback time is formatted for missing or long files', () => {
  assert.equal(timeLabel(NaN),'0:00');
  assert.equal(timeLabel(379.7),'6:19');
});

test('native playback admits only reviewed edition artwork from the archive’s image hosts', () => {
  const item={catalogId:'recording',title:'Recording',coverEditionId:'recording-v1',coverCredit:'Cover by Artist'};
  const art=url => parseLibrary({items:[{...item,coverUrl:url}]})[0];
  const gallery='https://juicewrld.io/art/'+'a'.repeat(40)+'.jpg';
  const apple='https://is1-ssl.mzstatic.com/image/thumb/music/1000x1000bb.jpg';
  assert.equal(art(gallery).cover,gallery);
  assert.equal(art(apple).coverCredit,item.coverCredit);
  for (const url of ['https://example.com/cover.jpg',site+'/api/cloud-audio?cover=cover-id',
      'https://is1-ssl.mzstatic.com.example.net/image/cover.jpg','https://other@juicewrld.io/art/cover.jpg']) {
    assert.equal(art(url).cover,'');
    assert.equal(art(url).coverCredit,'');
  }
  assert.equal(parseLibrary({items:[{...item,coverEditionId:'',coverUrl:gallery}]})[0].cover,'');
});
