import test from 'node:test';
import assert from 'node:assert/strict';
import supplemental from './cloud-listening-data.mjs';
import originals from './cloud-original-lrc-data.mjs';
import { cloudListeningEdition } from './cloud-listening.mjs';
import { cloudOriginalLrcMatch } from './cloud-original-lrc.mjs';
import { listeningSourceById } from './listening-sources.mjs';

test('Cloud playback uses the exact published recording and does not grant access to unsynced lyrics', () => {
  const all = [...originals, ...supplemental];
  assert.equal(new Set(all.map(row => row[0])).size, all.length);
  assert.equal(new Set(all.map(row => row[1])).size, all.length);
  for (const [fingerprint, revision, id] of supplemental) {
    const [etag, size] = revision.split(':');
    assert.ok(listeningSourceById(id));
    assert.equal(cloudListeningEdition({fingerprint, size}), id);
    assert.equal(cloudListeningEdition({etag, size}), id);
    assert.equal(cloudListeningEdition({etag, size:Number(size)+1}), null);
    assert.equal(cloudListeningEdition({etag, size, fingerprint:'wrong'}), null);
    assert.equal(cloudOriginalLrcMatch({etag,size}), null);
  }
  const remaster = '7dbcbdf0f01e622caa2a985d9ecaf483e9f2c00c9c09657ba394116be98be865';
  assert.ok(all.every(row => row[0] !== remaster));
});

test('featured tagged cloud files resolve exactly to tracker IDs and a mismatched revision never does', async () => {
  const { publicItem } = await import('./functions/api/cloud-audio.js');
  const featured = [
    ['bring-back-actavis-plz-out','96493','Bring Back Actavis Plz',''],
    ['time-zones-drfl','95906','Time Zones','V1.1 (RS 1938)'],
    ['two-of-me-gbgr','95752','Two Of Me',''],
  ];
  for (const [editionId,sourceId,title,version] of featured) {
    const [digest, revision] = supplemental.find(row => row[2] === editionId);
    const [etag, size] = revision.split(':');
    const object = {
      key: 'audio/file-'+digest, httpEtag: '"'+etag+'"', size: Number(size),
      customMetadata: {rightsCleared:'true',visibility:'public',fingerprint:digest,title:'Drive filename'}
    };
    const item = publicItem(object);
    assert.equal(cloudListeningEdition(item), editionId);
    assert.deepEqual([item.sourceId,item.title,item.version],[sourceId,title,version]);
    assert.equal(publicItem({...object,size:object.size+1}).sourceId,'');
    assert.equal(publicItem({...object,customMetadata:{...object.customMetadata,sourceId:'123'}}).sourceId,'123');
  }
});
