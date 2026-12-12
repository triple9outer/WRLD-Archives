import assert from 'node:assert/strict';
import test from 'node:test';
import pages from './public-lyric-pages-data.mjs';
import { externalRecordingLyricsPage } from './public-lyric-pages.mjs';

test('links point to the credited song page for a matching recording byte identity', () => {
  for (const [fingerprint, legacy, id, provider] of pages) {
    assert.match(String(id), /^[a-z0-9_-]+$/i);
    const [md5, bytes] = legacy.split(':');
    const item = { fingerprint, etag: '"' + md5 + '"', size: Number(bytes) };
    const expected = provider === 'juicewrldapi' ? 'https://juicewrldapi.com/juicewrld/songs/' + id + '/' :
      provider === 'lrclib' ? 'https://lrclib.net/tracks/' + id : 'https://juicewrld.io/song/' + id;
    assert.equal(externalRecordingLyricsPage(item), expected);
    assert.equal(externalRecordingLyricsPage({ ...item, fingerprint: '' }), expected);
    assert.equal(externalRecordingLyricsPage({ fingerprint }), expected);
    assert.equal(externalRecordingLyricsPage({ ...item, size: item.size + 1 }), '');
    assert.equal(externalRecordingLyricsPage({ ...item, fingerprint: '0'.repeat(64) }), '');
    assert.equal(externalRecordingLyricsPage({ catalogId: 'file-' + fingerprint }), '');
  }
});
