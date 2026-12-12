import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { legacyR2Etag, publishedFingerprint, uploadCloudRecording } from './cloud-upload.mjs';

test('matches legacy single-part R2 ETags at MD5 padding and chunk boundaries', async () => {
  for (const size of [0,1,55,56,63,64,65,1024*1024-1,1024*1024,1024*1024+1]) {
    const bytes = Buffer.alloc(size, 0xa7);
    assert.equal(await legacyR2Etag(new Blob([bytes])),createHash('md5').update(bytes).digest('hex'));
  }
  const hash = 'a'.repeat(64);
  assert.equal(publishedFingerprint({ catalogId:'file-'+hash }),hash);
  assert.equal(publishedFingerprint({ catalogId:'legacy',fingerprint:hash }),hash);
});

test('publishes large recordings in fixed parts, retries a failed part, and explicitly aborts a permanent failure', async t => {
  const { AUDIO_PART_SIZE } = await import('./cloud-upload.mjs');
  const file = new Blob([new Uint8Array(3 * AUDIO_PART_SIZE+4)]);
  const opts = { file, endpoint:'https://example.invalid/api/cloud-audio', headers:{},name:'synthetic.wav', metadata:{catalogId:'item',title:'item',rightsConfirmed:'yes',fingerprint:'a'.repeat(64)} };
  let first = true, deny = false;
  let parts = [], complete = 0, aborts = 0;
  t.mock.method(globalThis,'fetch',async (url, init) => {
    switch(url.searchParams.get('multipart')) {
      case 'start': return Response.json({ok:true,uploadId:'test'});
      case 'part': {
        const part = Number(url.searchParams.get('part'));
        if (deny) return Response.json({error:'denied'},{status:403});
        if (part===2 && first) { first=false;return Response.json({error:'busy'},{status:503}); }
        parts.push([part,init.body.size]); return Response.json({ok:true,etag:'tag'+part});
      }
      case 'complete': { const body=JSON.parse(init.body); assert.deepEqual(body.parts.map(x=>x.partNumber),[1,2,3,4]);complete++;return Response.json({ok:true}); }
      case 'abort': aborts++;return Response.json({ok:true});
    }
  });
  await uploadCloudRecording(opts);
  assert.deepEqual(parts,[[1,AUDIO_PART_SIZE],[2,AUDIO_PART_SIZE],[3,AUDIO_PART_SIZE],[4,4]]);
  assert.equal(complete,1);
  deny=true;
  await assert.rejects(uploadCloudRecording(opts),/denied/);
  assert.equal(aborts,1);
});
