import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from './functions/api/cloud-audio.js';

class MemoryBucket {
  constructor() { this.objects = new Map(); }
  async put(key, body, options) {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    this.objects.set(key, { key, bytes, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata, httpEtag: '"test-etag"' });
  }
  async head(key) {
    const object = this.objects.get(key);
    return object ? { ...object, size: object.bytes.length } : null;
  }
  async get(key, options = {}) {
    const object = this.objects.get(key);
    if (!object) return null;
    let bytes = object.bytes;
    let range;
    if (options.range) {
      const { offset, length } = options.range;
      bytes = bytes.slice(offset, offset + length);
      range = { offset, length: bytes.length };
    }
    return {
      ...object,
      size: object.bytes.length,
      range,
      body: new Blob([bytes]).stream(),
      writeHttpMetadata(headers) { headers.set('content-type', object.httpMetadata.contentType); }
    };
  }
  async list({ prefix = '', cursor, limit = 1000 } = {}) {
    const objects = [...this.objects.values()].filter(item => item.key.startsWith(prefix)).map(item => ({
      ...item, size: item.bytes.length
    }));
    return { objects: objects.slice(0, limit), truncated: false, cursor: undefined };
  }
}

function ctx(request, bucket = new MemoryBucket()) {
  return { request, env: { AUDIO_BUCKET: bucket, WRLD_CLOUD_ADMIN_TOKEN: 'test-token-that-is-long-enough-123' } };
}

test('discovery repairs only the verified recording revisions and preserves legacy audio links', async () => {
  const bucket = new MemoryBucket();
  const origin = 'https://wrld.test/api/cloud-audio';
  const add = (id, sourceId, title, album, size, etag) => {
    const key = 'audio/' + id;
    bucket.objects.set(key, { key, bytes: new Uint8Array(size), httpEtag: etag,
      httpMetadata: { contentType: 'audio/mpeg' },
      customMetadata: { catalogId: id, sourceId, title, album, visibility: 'public', rightsCleared: 'true' } });
  };
  const byId = async () => {
    const res = await onRequest(ctx(new Request(origin + '?list=1'), bucket));
    assert.equal(res.status, 200);
    return new Map((await res.json()).items.map(item => [item.catalogId, item]));
  };
  const myFault = '"bc43f49b5655c3bd21920c00cce030af"';
  const condone = 'file-5457347ac4c6eedb91656b873923b9991b9923808bd51eab51c41e38ac148338';
  const rockstar = 'file-6b084824f6a5cf58f50c64e31c3cf22ef8c6bb44cb38a704225c03db5f22fefb';
  add('94205', '94205', 'My Fault </3', '', 5333323, myFault);
  add('94930', '94930', 'My Bad', '', 5333323, myFault);
  add(condone, '94159', 'Condone It', 'The Party Never Ends', 6468554, '"d25cddfe63370bf882a18e7697648615"');
  add(rockstar, '94133', 'Rockstar In His Prime', 'Fighting Demons', 7573946, '"3825aedc9e79d2174ba10f81fc4622cb"');
  const listed = await byId();
  assert.equal(listed.size, 3);
  assert.deepEqual(listed.get('94205').legacyRecordingIds, ['94930']);
  assert.equal(listed.has('94930'), false);
  for (const [file, id] of [[condone, '95090'], [rockstar, '95224']]) {
    assert.equal(listed.get(file).sourceId, id);
    assert.equal(listed.get(file).version, 'v1');
    assert.equal(listed.get(file).album, '');
  }
  const legacy = new URL(origin);
  legacy.searchParams.set('id', '94930');
  legacy.searchParams.set('audioEtag', myFault);
  const oldLink = await onRequest(ctx(new Request(legacy, { method: 'HEAD' }), bucket));
  assert.equal(oldLink.status, 200);
  assert.equal(oldLink.headers.get('etag'), myFault);
  bucket.objects.get('audio/94205').customMetadata.visibility = 'private';
  const fallback = (await byId()).get('94930');
  assert.equal(fallback.sourceId, '94205');
  assert.equal(fallback.title, 'My Fault </3');
  bucket.objects.get('audio/94205').customMetadata.visibility = 'public';
  bucket.objects.get('audio/94930').httpEtag = '"an-independent-my-bad"';
  bucket.objects.get('audio/' + condone).httpEtag = '"released-version"';
  const replaced = await byId();
  assert.equal(replaced.size, 4);
  assert.equal(replaced.get('94930').title, 'My Bad');
  assert.equal(replaced.get('94930').sourceId, '94930');
  assert.equal(replaced.get('94205').legacyRecordingIds, undefined);
  assert.equal(replaced.get(condone).sourceId, '94159');
  assert.equal(replaced.get(condone).album, 'The Party Never Ends');
});

test('public cloud upload requires the admin token and rights confirmation', async () => {
  const bucket = new MemoryBucket();
  const form = new FormData();
  form.set('file', new File(['audio'], 'song.mp3', { type: 'audio/mpeg' }));
  form.set('catalogId', 'song-1');
  form.set('title', 'Song');
  form.set('rightsConfirmed', 'yes');
  const unauthorized = await onRequest({ ...ctx(new Request('https://wrld.test/api/cloud-audio', { method: 'POST', headers: { 'X-WRLD-Archives': '1' }, body: form }), bucket) });
  assert.equal(unauthorized.status, 401);

  const noAttestation = new FormData();
  noAttestation.set('file', new File(['audio'], 'song.mp3', { type: 'audio/mpeg' }));
  noAttestation.set('catalogId', 'song-1');
  noAttestation.set('title', 'Song');
  const denied = await onRequest({ ...ctx(new Request('https://wrld.test/api/cloud-audio', { method: 'POST', headers: { Authorization: 'Bearer test-token-that-is-long-enough-123', 'X-WRLD-Archives': '1' }, body: noAttestation }), bucket) });
  assert.equal(denied.status, 400);
  assert.equal(bucket.objects.size, 0);
});

test('only rights-confirmed uploads appear in the public list and support byte ranges', async () => {
  const bucket = new MemoryBucket();
  const form = new FormData();
  form.set('file', new File(['abcdefghij'], 'song.mp3', { type: 'audio/mpeg' }));
  form.set('catalogId', 'song-1');
  form.set('sourceId', '123');
  form.set('title', 'Song');
  form.set('rightsConfirmed', 'yes');
  const uploaded = await onRequest(ctx(new Request('https://wrld.test/api/cloud-audio', {
    method: 'POST', headers: { Authorization: 'Bearer test-token-that-is-long-enough-123', 'X-WRLD-Archives': '1' }, body: form
  }), bucket));
  assert.equal(uploaded.status, 200);

  bucket.objects.set('audio/private-song', {
    key: 'audio/private-song', bytes: new Uint8Array([1]),
    customMetadata: { catalogId: 'private-song', title: 'Private', visibility: 'private', rightsCleared: 'false' },
    httpMetadata: { contentType: 'audio/mpeg' }
  });
  const listed = await onRequest(ctx(new Request('https://wrld.test/api/cloud-audio?list=1'), bucket));
  assert.deepEqual((await listed.json()).items.map(item => item.catalogId), ['song-1']);
  assert.equal(listed.headers.get('cache-control'), 'public, max-age=30');

  const ranged = await onRequest(ctx(new Request('https://wrld.test/api/cloud-audio?id=song-1', { headers: { Range: 'bytes=2-5' } }), bucket));
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await ranged.text(), 'cdef');

  const invalid = await onRequest(ctx(new Request('https://wrld.test/api/cloud-audio?id=song-1', { headers: { Range: 'bytes=40-50' } }), bucket));
  assert.equal(invalid.status, 416);
  const privateAudio = await onRequest(ctx(new Request('https://wrld.test/api/cloud-audio?id=private-song'), bucket));
  assert.equal(privateAudio.status, 404);
});

test('cloud audio fails closed when R2 is not bound and rejects cross-origin requests', async () => {
  const request = new Request('https://wrld.test/api/cloud-audio?list=1');
  assert.equal((await onRequest({ request, env: {} })).status, 503);
  const crossOrigin = new Request('https://wrld.test/api/cloud-audio?list=1', { headers: { Origin: 'https://other.test' } });
  assert.equal((await onRequest(ctx(crossOrigin))).status, 403);
});

test('GitHub listeners can read published ranges without granting cross-origin writes', async () => {
  const base = 'https://wrld-archives.pages.dev/api/cloud-audio';
  const origin = 'https://triple9outer.github.io';
  const bucket = new MemoryBucket();
  await bucket.put('audio/range', 'abcdefgh', {
    customMetadata: { visibility: 'public', rightsCleared: 'true', catalogId: 'range' },
    httpMetadata: { contentType: 'audio/mpeg' }
  });
  const request = (query, method, headers = {}) => onRequest(ctx(new Request(base + query, {
    method, headers: { Origin: origin, ...headers }
  }), bucket));
  const list = await request('?list=1', 'GET');
  assert.equal(list.headers.get('access-control-allow-origin'), origin);
  assert.equal((await list.json()).items.length, 1);
  const partial = await request('?id=range', 'GET', { Range: 'bytes=0-1' });
  assert.equal(partial.status, 206);
  assert.equal(await partial.text(), 'ab');
  assert.equal((await request('', 'OPTIONS')).status, 204);
  assert.equal((await request('', 'POST')).status, 403);
});

test('checking publisher access validates the token, origin and R2 binding without writing a file', async () => {
  const bucket = new MemoryBucket();
  const url = 'https://wrld.test/api/cloud-audio?check=1';
  const headers = { 'X-WRLD-Archives': '1', Authorization: 'Bearer test-token-that-is-long-enough-123' };
  const check = (changedHeaders = {}, env = {}) => {
    const context = ctx(new Request(url, { method: 'POST', headers: { ...headers, ...changedHeaders } }), bucket);
    return onRequest({ ...context, env: { ...context.env, ...env } });
  };
  const response = await check();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await check({ Authorization: 'Bearer invalid' })).status, 401);
  assert.equal((await check({ Origin: 'https://other.test' })).status, 403);
  assert.equal((await check({ 'X-WRLD-Archives': '' })).status, 403);
  assert.equal((await check({}, { AUDIO_BUCKET: null })).status, 503);
  assert.equal((await check({}, { WRLD_CLOUD_ADMIN_TOKEN: '' })).status, 503);
  assert.equal(bucket.objects.size, 0);
});

test('multipart audio and cover files reach R2 with known sizes and exact original bytes', async () => {
  class BlobBucket extends MemoryBucket {
    async put(key, body, options) {
      assert.ok(body instanceof Blob);
      assert.equal(body.size, 8);
      return super.put(key, body, options);
    }
  }
  const bucket = new BlobBucket();
  const base = 'https://wrld.test/api/cloud-audio';
  const bytes = new Uint8Array([0, 255, 0, 12, 208, 24, 251, 26]);
  for (const cover of [false, true]) {
    const form = new FormData();
    form.set('catalogId', 'fixture');
    form.set('title', 'Example');
    form.set('file', new Blob([bytes], { type: cover ? 'image/png' : 'audio/flac' }), cover ? 'cover.png' : 'audio.flac');
    if (cover) {
      form.set('kind', 'cover');
      form.set('coverRightsConfirmed', 'yes');
    } else {
      form.set('rightsConfirmed', 'yes');
    }
    const upload = await onRequest(ctx(new Request(base, {
      method: 'POST', headers: { Authorization: 'Bearer test-token-that-is-long-enough-123', 'X-WRLD-Archives': '1' }, body: form
    }), bucket));
    assert.equal(upload.status, 200);
    const url = base + (cover ? '?cover=fixture' : '?id=fixture');
    const read = await onRequest(ctx(new Request(url), bucket));
    assert.deepEqual(new Uint8Array(await read.arrayBuffer()), bytes);
    if (!cover) {
      const partial = await onRequest(ctx(new Request(url, { headers: { Range: 'bytes=1-3' } }), bucket));
      assert.equal(partial.status, 206);
      assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), bytes.slice(1, 4));
    }
  }
});

test('multipart requires publisher authorization and attested start metadata, validates parts, and completes idempotently', async () => {
  const base='https://wrld.test/api/cloud-audio', token='test-token-that-is-long-enough-123', hash='b'.repeat(64);
  const bucket=new MemoryBucket();
  let options, completed=false, aborted=false, body;
  bucket.createMultipartUpload=async (key, metadata) => {assert.equal(key,'audio/test');options=metadata;return {uploadId:'fixture'}};
  bucket.resumeMultipartUpload=()=>({
    async uploadPart(part, bytes) {assert.equal(part,1);body=bytes;return {etag:'x'.repeat(171)};},
    async complete(parts) {if(completed)throw Error('finished');assert.equal(parts.length,1);await bucket.put('audio/test',body,options);completed=true;},
    async abort(){aborted=true}
  });
  async function send(action, payload, params={}, authorized=true) {
    const headers = { 'X-WRLD-Archives':'1' };
    if(authorized)headers.Authorization='Bearer '+token;
    const bytes=typeof payload==='string'?payload:JSON.stringify(payload);
    headers['Content-Length']=String(Buffer.byteLength(bytes||''));
    return onRequest(ctx(new Request(base+'?'+new URLSearchParams({multipart:action,...params}),{method:'POST',headers,body:bytes}),bucket));
  }
  const input={name:'file.flac',catalogId:'test',title:'Test',size:6,fingerprint:hash,rightsConfirmed:'yes'};
  assert.equal((await send('start',input,{},false)).status,401);
  assert.equal((await send('start',{...input,rightsConfirmed:'no'})).status,400);
  assert.equal((await send('start',{...input,size:1024**3+1})).status,400);
  assert.equal((await(await send('start',input)).json()).uploadId,'fixture');
  const params={id:'test',size:'6',upload:'fixture'};
  assert.equal((await send('part','abc',{...params,part:'1'})).status,400);
  assert.equal((await send('part','abcdef',{...params,part:'1'})).status,200);
  const manifest={parts:[{etag:'x'.repeat(171),partNumber:1}],fingerprint:hash};
  assert.equal((await send('complete',{...manifest,parts:[]},params)).status,400);
  for(let i=0;i<2;i++)assert.equal((await send('complete',manifest,params)).status,200);
  assert.equal((await(await send('start',input)).json()).existing,true);
  const ranged=await onRequest(ctx(new Request(base+'?id=test',{headers:{Range:'bytes=2-3'}}),bucket));
  assert.equal(await ranged.text(),'cd');
  assert.equal((await send('abort',undefined,params)).status,200);
  assert.equal(aborted,true);
});

test('public lyrics follow one recording version and require separate publishing rights', async () => {
  const bucket = new MemoryBucket();
  const id = 'recording';
  const base = 'https://wrld.test/api/cloud-audio';
  const endpoint = base + '?lyrics=' + id;
  const headers = {
    'content-type': 'application/json',
    'X-WRLD-Archives': '1',
    Authorization: 'Bearer test-token-that-is-long-enough-123'
  };
  const metadata = { rightsCleared: 'true', visibility: 'public', catalogId: id };
  const request = (url, init = {}) => onRequest(ctx(new Request(url, init), bucket));
  const input = { lyricsRightsConfirmed: 'yes', audioEtag: '"test-etag"', text: '[00:03.20]Synthetic timed line' };
  const put = (body, edits = {}) => request(endpoint, {
    method: 'PUT', headers: { ...headers, ...edits }, body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  const listed = async () => (await (await request(base + '?list=1')).json()).items;
  assert.equal((await put(input)).status, 404);
  await bucket.put('audio/' + id, 'synthetic recording', { httpMetadata: { contentType: 'audio/mpeg' }, customMetadata: metadata });
  assert.equal((await request(endpoint)).status, 404);
  assert.equal((await put(input, { 'X-WRLD-Archives': '' })).status, 403);
  assert.equal((await put(input, { Authorization: '' })).status, 401);
  assert.equal((await put(input, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await put('{')).status, 400);
  assert.equal((await put({ ...input, lyricsRightsConfirmed: '' })).status, 400);
  assert.equal((await put({ ...input, audioEtag: 'different' })).status, 409);
  assert.equal((await put({ ...input, text: '  ' })).status, 400);
  assert.equal((await put({ ...input, text: 'binary\u0000data' })).status, 400);
  assert.equal((await put({ ...input, text: 'a'.repeat(140 * 1024) })).status, 413);
  assert.equal((await put(input, { Origin: 'https://triple9outer.github.io' })).status, 403);
  assert.equal((await request(base + '?lyrics=record/ing')).status, 400);
  assert.equal((await request(endpoint + '&cover=recording', { headers: { Origin: 'https://third-party.test' } })).status, 403);
  assert.equal(bucket.objects.size, 1);
  assert.equal((await listed())[0].publicLyricsKind, '');

  assert.deepEqual(await (await put(input)).json(), { ok: true, format: 'lrc' });
  const mirror = await request(endpoint + '&' + new URLSearchParams({ audioEtag: input.audioEtag }), {
    headers: { Origin: 'https://triple9outer.github.io' }
  });
  assert.equal(mirror.headers.get('access-control-allow-origin'), 'https://triple9outer.github.io');
  assert.equal(mirror.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await mirror.json(), { text: input.text, format: 'lrc', revision: (await listed())[0].publicLyricsRevision });
  const check = await request(endpoint, { method: 'HEAD' });
  assert.equal(check.status, 200);
  assert.equal(await check.text(), '');
  assert.equal((await listed())[0].publicLyricsKind, 'timed');
  const originalRevision = (await listed())[0].publicLyricsRevision;
  assert.ok(originalRevision);
  assert.equal((await put({ ...input, provenance: 'made-up-source' })).status, 400);
  assert.equal((await put({ ...input, provenance: 'automatic-timing' })).status, 200);
  assert.equal((await (await request(endpoint)).json()).provenance, 'automatic-timing');
  assert.notEqual(originalRevision,(await listed())[0].publicLyricsRevision);
  assert.equal((await put({ ...input, text: ' First line\r\nSecond line ' })).status, 200);
  assert.deepEqual(await (await request(endpoint)).json(), { text: 'First line\nSecond line', format: 'txt', revision: (await listed())[0].publicLyricsRevision });
  assert.equal((await listed())[0].publicLyricsKind, 'plain');

  const sidecar = [...bucket.objects.values()].find(item => item.key.startsWith('lyrics/'));
  sidecar.customMetadata.lyricsRightsConfirmed = 'false';
  assert.equal((await request(endpoint)).status, 404);
  assert.equal((await listed())[0].publicLyricsKind, '');
  sidecar.customMetadata.lyricsRightsConfirmed = 'true';
  metadata.visibility = 'private';
  assert.equal((await request(endpoint)).status, 404);
  assert.equal((await put(input)).status, 404);
  assert.deepEqual(await listed(), []);
  metadata.visibility = 'public';
  metadata.rightsCleared = 'false';
  assert.equal((await request(endpoint)).status, 404);
  metadata.rightsCleared = 'true';
  bucket.objects.get('audio/' + id).httpEtag = '"replacement"';
  assert.equal((await request(endpoint)).status, 404);
  assert.equal((await request(endpoint + '&' + new URLSearchParams({ audioEtag: input.audioEtag }))).status, 409);
  assert.equal((await listed())[0].publicLyricsKind, '');
  assert.equal((await put(input)).status, 409);
  assert.equal((await put({ ...input, audioEtag: '"replacement"', text: 'Replacement text' })).status, 200);
  assert.deepEqual(await (await request(endpoint)).json(), { text: 'Replacement text', format: 'txt', revision: (await listed())[0].publicLyricsRevision });
});

test('version-specific public audio links honor byte ranges, reject replaced content, and keep private recordings hidden', async () => {
  const bucket = new MemoryBucket();
  const key = 'audio/versioned';
  await bucket.put(key, 'abcdefgh', { httpMetadata: { contentType: 'audio/wav' }, customMetadata: { visibility: 'public', rightsCleared: 'true' } });
  const url = new URL('https://wrld.test/api/cloud-audio?id=versioned');
  url.searchParams.set('audioEtag', '"test-etag"');
  const call = (method = 'GET') => onRequest(ctx(new Request(url, { method, headers: { Range: 'bytes=2-4', Origin:'https://triple9outer.github.io' } }), bucket));
  assert.equal(await (await call()).text(), 'cde');
  const head = await call('HEAD');
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-length'), '3');
  assert.equal(await head.text(), '');
  const read = bucket.get.bind(bucket);
  bucket.get = async (...args) => { const object = await read(...args); object.httpEtag = '"changed-during-read"'; return object; };
  assert.equal((await call()).status, 412);
  bucket.objects.get(key).httpEtag = '"replacement"';
  assert.equal((await call()).status, 412);
  assert.equal((await call('HEAD')).status, 412);
  bucket.objects.get(key).customMetadata.visibility = 'private';
  assert.equal((await call()).status, 404);
});

test('cursor pages compose the complete public library including lyrics and legacy aliases across boundaries', async () => {
  const bucket = new MemoryBucket(), size=5333323, etag='"bc43f49b5655c3bd21920c00cce030af"';
  for (let i=0; i<800; i++) {
    const id=i===100?'94205':i===450?'94930':'track-'+i;
    const key='audio/'+id, legacy=['94205','94930'].includes(id);
    bucket.objects.set(key,{key,size:legacy?size:i+1,httpEtag:legacy?etag:'"etag-'+i+'"',
      customMetadata:{catalogId:id,title:'Title '+i,sourceId:id,visibility:i<80?'private':'public',rightsCleared:'true'}});
  }
  const lyricKey='lyrics/track-600/'+encodeURIComponent('"etag-600"');
  bucket.objects.set(lyricKey,{key:lyricKey,httpEtag:'"lyrics"',customMetadata:{catalogId:'track-600',audioEtag:'"etag-600"',format:'lrc',lyricsRightsConfirmed:'true'}});
  bucket.head=async key=>bucket.objects.get(key);
  bucket.list=async({prefix,cursor,limit})=>{
    const all=[...bucket.objects.values()].filter(item=>item.key.startsWith(prefix));
    const offset=Number(cursor)||0, end=offset+Math.min(200,limit);
    return {objects:all.slice(offset,end),truncated:end<all.length,cursor:end<all.length?String(end):undefined};
  };
  const list=async query=>onRequest(ctx(new Request('https://wrld.test/api/cloud-audio?list=1'+query),bucket));
  const complete=await (await list('')).json();assert.equal(complete.items.length,719);
  const pages=[];let cursor='';
  do {
    const page=await (await list('&limit=80'+(cursor?'&cursor='+cursor:''))).json();
    assert.ok(page.items.length<=80);pages.push(page);cursor=page.nextCursor;
  } while(cursor);
  assert.equal(pages.length,10);
  assert.equal(pages[0].items.length,0,'an all-private page still has a cursor');
  const combined=pages.flatMap(page=>page.items);
  assert.deepEqual(combined,complete.items);
  assert.deepEqual(combined.find(row=>row.catalogId==='94205').legacyRecordingIds,['94930']);
  assert.equal(combined.find(row=>row.catalogId==='track-600').publicLyricsKind,'timed');
  for(const invalid of ['&limit=0','&limit=129','&limit=NaN','&cursor=xyz'])assert.equal((await list(invalid)).status,400);
});
