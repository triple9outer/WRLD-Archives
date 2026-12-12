import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudLyricsInfo, filterCloudAudio } from './cloud-lyrics-view.mjs';

const files = [
  { title: 'Coração', artist: 'Juice WRLD', version: 'v1', publicLyricsKind: 'plain', embeddedLyricsKind: 'timed' },
  { title: 'Coração', artist: 'Juice WRLD', version: 'v2', publicLyricsKind: 'plain' },
  { title: 'Night', artist: 'D’Angelo' }
];

test('search matches accents, punctuation, artist, and version; filter counts reflect the search', () => {
  const { counts, rows } = filterCloudAudio(files, 'Juice Coracao', 'timed');
  assert.deepEqual(counts, { all: 2, timed: 1, plain: 1, missing: 0 });
  assert.deepEqual(rows.map(r => r.item.version), ['v1']);
  assert.equal(filterCloudAudio(files, 'v2 wrld', 'all').rows[0].item, files[1]);
  assert.equal(filterCloudAudio(files, 'dangelo', 'missing').rows[0].item, files[2]);
  assert.equal(filterCloudAudio(files, 'no match', 'all').rows.length, 0);
});

test('label and availability follow the player’s public/embedded lyric precedence', () => {
  assert.equal(cloudLyricsInfo(files[0]).label, 'Synced lyrics · in audio file');
  assert.equal(cloudLyricsInfo(files[1]).label, 'Plain lyrics · published');
  assert.equal(cloudLyricsInfo({ embeddedLyricsKind: 'timed', publicLyricsKind: 'timed' }).label, 'Synced lyrics · published');
  assert.equal(cloudLyricsInfo({ embeddedLyricsKind: 'unknown' }).kind, 'missing');
});
