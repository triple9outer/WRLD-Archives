import test from 'node:test';
import assert from 'node:assert/strict';
import { publicItem } from './functions/api/cloud-audio.js';
import { paths, recordings, legacy, embedded } from './published-artwork-data.mjs';
import { publishedEmbeddedArtwork, publishedRecordingCover } from './published-artwork.mjs';

test('public covers follow recording content with or without updated R2 metadata', () => {
  const id = Object.keys(recordings)[0];
  const expected = new URL(paths[recordings[id]], 'https://wrld-archives.pages.dev').href;
  assert.equal(publishedRecordingCover({ fingerprint: id, catalogId: 'numeric' }), expected);
  assert.equal(publishedRecordingCover({ catalogId: 'file-' + id }), expected);
  const [signature, cover] = Object.entries(legacy)[0];
  const [etag, size] = signature.split(':');
  const object = { key: 'audio/legacy-id', httpEtag: '"' + etag + '"', size: Number(size),
    customMetadata: { visibility: 'public', rightsCleared: 'true' } };
  assert.equal(publicItem(object).coverUrl, new URL(paths[cover], 'https://wrld-archives.pages.dev').href);
  assert.equal(publicItem({ ...object, size: Number(size) + 1 }).coverUrl, '');
  assert.equal(publicItem({ ...object, customMetadata: {} }), null);
});

test('only previously published embedded image hashes return public URLs', () => {
  const [digest, index] = Object.entries(embedded)[0];
  assert.equal(publishedEmbeddedArtwork(digest), new URL(paths[index], 'https://wrld-archives.pages.dev').href);
  assert.equal(publishedEmbeddedArtwork('unpublished'), '');
});
