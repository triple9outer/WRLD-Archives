import test from 'node:test';
import assert from 'node:assert/strict';
import { exactEditionCover } from './exact-edition-covers.mjs';
import { cloudListeningEdition } from './cloud-listening.mjs';
import { publicItem } from './functions/api/cloud-audio.js';
import { paths, recordings, legacy, embedded } from './published-artwork-data.mjs';
import { publishedEmbeddedArtwork, publishedRecordingCover } from './published-artwork.mjs';

test('public song artwork is chosen for the verified recording and excludes old generic images', () => {
  const id = Object.keys(recordings)[0];
  const expected = new URL(paths[recordings[id]], 'https://wrld-archives.pages.dev').href;
  assert.equal(publishedRecordingCover({ fingerprint: id, catalogId: 'numeric' }), expected);
  assert.equal(publishedRecordingCover({ catalogId: 'file-' + id }), expected);
  const signature = Object.keys(legacy)[0];
  const [etag, size] = signature.split(':');
  const object = { key: 'audio/legacy-id', httpEtag: '"' + etag + '"', size: Number(size),
    customMetadata: { visibility: 'public', rightsCleared: 'true' } };
  const item = publicItem(object);
  const edition = cloudListeningEdition(item);
  const art = exactEditionCover(edition);
  assert.ok(art);
  assert.equal(item.coverEditionId, edition);
  assert.equal(item.coverUrl, art.cover);
  assert.equal(item.coverCredit, art.coverCredit);
  assert.equal(item.coverSourceUrl, art.url);
  assert.equal(publicItem({ ...object, size: Number(size) + 1 }).coverUrl, '');
  assert.equal(publicItem({ ...object, customMetadata: {} }), null);
});

test('only previously published embedded image hashes return public URLs', () => {
  const [digest, index] = Object.entries(embedded)[0];
  assert.equal(publishedEmbeddedArtwork(digest), new URL(paths[index], 'https://wrld-archives.pages.dev').href);
  assert.equal(publishedEmbeddedArtwork('unpublished'), '');
});

test('a catalog link alone cannot assign artwork to a differently tagged cloud take', () => {
  const base = {key:'audio/fixture',size:10,httpEtag:'"new-recording"',
    customMetadata:{visibility:'public',rightsCleared:'true',sourceId:'96493',title:'Bring Back Actavis Plz'}};
  const exact = publicItem(base);
  assert.equal(exact.coverEditionId,'bring-back-actavis-plz-out');
  assert.ok(exact.coverUrl);
  for (const override of [{version:'v2'}, {title:'Unrelated'}, {sourceId:''}]) {
    const item=publicItem({...base,customMetadata:{...base.customMetadata,...override}});
    assert.equal(item.coverUrl,'');
    assert.equal(item.coverCredit,'');
    assert.equal(item.coverEditionId,'');
  }
});
