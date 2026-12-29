import assert from 'node:assert/strict';
import test from 'node:test';
import rows from './listening-sources-data.mjs';
import snapshot from './juicewrldio-artwork-index.mjs';
import {exactEditionCover} from './exact-edition-covers.mjs';

test('song artwork retains its edition and credit and excludes catalog project and era sleeves', () => {
  const sleeves=new Set([...snapshot.projects,...snapshot.eras].map(row=>row.cover).filter(Boolean));
  for (const [id] of rows) {
    const art=exactEditionCover(id);
    if (!art) continue;
    assert.ok(!sleeves.has(art.cover),id);
    assert.equal(art.kind,'edition');
    assert.ok(['gallery','single','song-page'].includes(art.source));
    if (art.source==='single') {
      assert.ok(art.coverOfficial);
      assert.equal(new URL(art.url).hostname,'music.apple.com');
    } else {
      assert.equal(new URL(art.url).origin,'https://juicewrld.io');
      assert.match(art.cover,/^https:\/\/juicewrld\.io\/art\/[a-f0-9]{40}\.(?:jpe?g|webp|png)$/);
    }
  }
  assert.equal(exactEditionCover('time-zones-drfl').coverArtist,'Raiden');
  assert.equal(exactEditionCover('timid-half-out').url,'https://juicewrld.io/song/cold-winters-out');
  assert.equal(exactEditionCover('unlisted-song'),null);
});
