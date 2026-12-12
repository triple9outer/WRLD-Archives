import test from 'node:test';
import assert from 'node:assert/strict';
import records from './published-recording-lyrics-data.mjs';
import { publicRecordingLyricsKind } from './published-recording-lyrics.mjs';

test('every indexed recording maps by content fingerprint and by single-part ETag and size', () => {
  const fingerprints = new Set(), legacySignatures = new Set();
  for (const [fingerprint, legacy, kind] of records) {
    assert.match(fingerprint, /^[0-9a-f]{64}$/);
    assert.match(legacy, /^[0-9a-f]{32}:[1-9]\d*$/);
    assert.ok(['plain', 'timed'].includes(kind));
    fingerprints.add(fingerprint);
    legacySignatures.add(legacy);
    const [etag, bytes] = legacy.split(':');
    assert.equal(publicRecordingLyricsKind({ fingerprint }), kind);
    assert.equal(publicRecordingLyricsKind({ catalogId: 'file-' + fingerprint }), kind);
    assert.equal(publicRecordingLyricsKind({ catalogId: 'legacy', etag: '"' + etag + '"', size: Number(bytes) }), kind);
  }
  assert.equal(fingerprints.size, records.length);
  assert.equal(legacySignatures.size, records.length);
});

test('an unrelated upload, reused catalog ID, or mismatched size is never labeled', () => {
  const [fingerprint, legacy] = records[0];
  const [etag, bytes] = legacy.split(':');
  const title = 'Same display title', catalogId = 'file-' + fingerprint, size = Number(bytes);
  assert.equal(publicRecordingLyricsKind({ catalogId, title, fingerprint: '0'.repeat(64), etag, size }), '');
  assert.equal(publicRecordingLyricsKind({ catalogId, etag: '0'.repeat(32), size }), '');
  assert.equal(publicRecordingLyricsKind({ catalogId, etag: etag + '-5', size }), '');
  assert.equal(publicRecordingLyricsKind({ catalogId: 'legacy', title, etag, size: size + 1 }), '');
  assert.equal(publicRecordingLyricsKind({ catalogId: 'legacy', title }), '');
  assert.equal(publicRecordingLyricsKind({ etag: etag + '-5', size }), '');
  assert.equal(publicRecordingLyricsKind(), '');
});
