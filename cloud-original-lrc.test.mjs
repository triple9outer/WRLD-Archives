import test from 'node:test';
import assert from 'node:assert/strict';
import rows from './cloud-original-lrc-data.mjs';
import { cloudOriginalLrcMatch } from './cloud-original-lrc.mjs';
import { onRequest } from './functions/api/cloud-audio.js';

test('every allowlisted take matches its exact bytes, including legacy uploads', () => {
  assert.ok(rows.length > 0);
  assert.equal(new Set(rows.map(row => row[0])).size, rows.length);
  assert.equal(new Set(rows.map(row => row[1])).size, rows.length);
  for (const [fingerprint, etagSize, id, sha256, timingVerified] of rows) {
    const [md5, size] = etagSize.split(':');
    const expected = { id, sha256, timingVerified };
    assert.equal(typeof timingVerified, 'boolean');
    assert.match(fingerprint, /^[a-f0-9]{64}$/);
    assert.match(md5, /^[a-f0-9]{32}$/);
    assert.match(sha256, /^[a-f0-9]{64}$/);
    assert.match(id, /^[a-z0-9-]+$/);
    assert.deepEqual(cloudOriginalLrcMatch({ etag: '"' + md5 + '"', size }), expected);
    assert.deepEqual(cloudOriginalLrcMatch({ fingerprint, size }), expected);
    assert.equal(cloudOriginalLrcMatch({ fingerprint, size: Number(size) + 1 }), null);
    assert.equal(cloudOriginalLrcMatch({ fingerprint, etag: '0'.repeat(32), size }), null);
    assert.equal(cloudOriginalLrcMatch({ fingerprint: 'f'.repeat(64), etag: md5, size }), null);
    assert.equal(cloudOriginalLrcMatch({ title: id }), null);
  }
});

test('publishing an original is immutable, attested, restricted to its revision and separate from saved captions', async t => {
  const [fingerprint, etagSize, sourceId, sha256, timingVerified] = rows[0];
  const [md5, size] = etagSize.split(':');
  const etag = '"' + md5 + '"';
  const id = 'cloud-original-fixture';
  const audio = { key: 'audio/' + id, httpEtag: etag, size: Number(size), customMetadata: {
    fingerprint, catalogId: id, visibility: 'public', rightsCleared: 'true'
  }};
  const existingLyrics = { key: 'lyrics/' + id + '/' + encodeURIComponent(etag), size: 8,
    httpEtag: '"user-revision"', customMetadata: { format: 'txt', lyricsRightsConfirmed: 'true', catalogId: id, audioEtag: etag }};
  const objects = new Map([audio, existingLyrics].map(object => [object.key, object]));
  let writes = 0;
  const bucket = {
    head: async key => objects.get(key),
    get: async key => objects.get(key),
    list: async ({prefix}) => ({objects: [...objects.values()].filter(object => object.key.startsWith(prefix))}),
    put: async (key, file, options) => {
      writes++;
      assert.ok(key.startsWith('original-lrc/'));
      objects.set(key, { key, size: file.size, body: file, ...options });
    }
  };
  const base = 'https://wrld.test/api/cloud-audio?';
  const token = 'publisher-test-fixture-of-sufficient-length';
  const env = { AUDIO_BUCKET: bucket, WRLD_CLOUD_ADMIN_TOKEN: token };
  const params = { originalLrc: id, audioEtag: etag, sourceId };
  const request = (query, options) => onRequest({ request: new Request(base + new URLSearchParams(query), options), env });
  const listItem = async () => (await (await request({list: '1'})).json()).items[0];
  const headers = { 'X-WRLD-Archives': '1', Authorization: 'Bearer ' + token, 'X-WRLD-Lyrics-Rights': 'yes', 'content-type': 'text/plain' };
  const body = '[00:04.00]Example line\r\n';
  const put = (query, changes) => request(query, { method: 'PUT', headers: {...headers, ...changes}, body });
  const originalFields = await listItem();
  assert.equal(originalFields.originalLrcId, undefined);
  assert.equal((await request(params)).status, 404);
  assert.equal((await put(params, {Authorization: 'Bearer invalid'})).status, 401);
  assert.equal((await put(params, {Origin: 'https://other.test'})).status, 403);
  assert.equal((await put(params, {'X-WRLD-Lyrics-Rights': 'no'})).status, 400);
  assert.equal((await put({...params, sourceId: 'wrong-version'})).status, 400);
  assert.equal((await put({...params, audioEtag: '"old"'})).status, 409);
  assert.equal((await put(params, {'content-type': 'application/json'})).status, 415);
  assert.equal((await put(params)).status, 422);
  assert.equal(writes, 0);

  // An arbitrary lyric fixture can exercise the successful write without redistributing a provider file.
  t.mock.method(crypto.subtle, 'digest', async (algorithm, input) => {
    assert.equal(algorithm, 'SHA-256');
    assert.deepEqual(new Uint8Array(input), new TextEncoder().encode(body));
    return Uint8Array.from(Buffer.from(sha256, 'hex')).buffer;
  });
  assert.equal((await put(params)).status, 200);
  assert.equal((await put(params)).status, 200);
  assert.equal(writes, 1);
  assert.equal(objects.get(existingLyrics.key), existingLyrics);
  const published = await listItem();
  assert.equal(published.originalLrcId, sourceId);
  assert.equal(published.originalLrcSha256, sha256);
  assert.equal(published.originalLrcTiming, timingVerified ? 'verified' : 'unverified');
  assert.equal(published.publicLyricsRevision, originalFields.publicLyricsRevision);
  const response = await request(params, {headers: {Origin: 'https://triple9outer.github.io'}});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('access-control-expose-headers'), /X-WRLD-Lyric-Source/);
  assert.equal(response.headers.get('x-wrld-lyric-source'), 'https://juicewrld.io/song/' + sourceId);
  assert.equal(response.headers.get('x-wrld-lyric-timing'), published.originalLrcTiming);
  assert.equal(await response.text(), body);
  assert.equal(await (await request(params, {method: 'HEAD'})).text(), '');
  audio.httpEtag = '"replacement"';
  assert.equal((await request(params)).status, 409);
  assert.equal((await listItem()).originalLrcId, undefined);
  audio.customMetadata.visibility = 'private';
  assert.equal((await request(params)).status, 404);
});
