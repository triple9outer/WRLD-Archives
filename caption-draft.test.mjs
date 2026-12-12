import assert from 'node:assert/strict';
import test from 'node:test';
import { alignLyricsToWords, captionsToLrc, generateCaptionDraft } from './caption-draft.mjs';

test('recognized chunks keep recording times and join simultaneous words', () => {
  const chunk=(a,text)=>({ timestamp:[a,null], text });
  assert.equal(captionsToLrc([chunk(null,'no time'),chunk(1.25,'one'),chunk(1.25,'two'),chunk(64.42,'three'),chunk(94,'out of bounds')],90), '[00:01.25]one two\n[01:04.42]three');
});
test('oversize recordings stop before fetching audio or a model', async () => {
  await assert.rejects(generateCaptionDraft(null,{duration:1201}),/too large/);
});

const observations = (text, start=1) => text.split(' ').map((word, i) => ({text:word,timestamp:[start+i/2,null]}));
test('word timing preserves the document and leaves unmatched lines unmarked', () => {
  const original = "[Verse 1]\nDon't leave me here\n\nDifferent original words\nHold on tight!";
  const result = alignLyricsToWords(original,[...observations('dont leave me here'),...observations('hold on tight',8)],20);
  assert.deepEqual(result,{matched:2,total:3,text:"[Verse 1]\n[00:01.00]Don't leave me here\n\nDifferent original words\n[00:08.00]Hold on tight!"});
});
test('ambiguous repeated hooks, adlibs, chunk times and missing onsets stay untimed', () => {
  const observationsWithRepeat = [...observations('hold me close'),...observations('hold me close',6)];
  assert.equal(alignLyricsToWords('Hold me close',observationsWithRepeat,10).matched,0);
  assert.equal(alignLyricsToWords('Hold me close\nHold me close',observationsWithRepeat,10).matched,2);
  assert.equal(alignLyricsToWords('Hold me close\nHold me close',observations('hold me close'),10).matched,0);
  assert.equal(alignLyricsToWords('Hold me close', [{text:'hold me close',timestamp:[1,3]}],10).matched,0);
  assert.equal(alignLyricsToWords('Please hold me close\nYeah',observationsWithRepeat,10).matched,0);
});
test('a short insertion or substitution can match; a sparsely matching phrase cannot', () => {
  const original='We keep moving through the night';
  assert.equal(alignLyricsToWords(original,observations('we keep moving in through the night'),10).matched,1);
  assert.equal(alignLyricsToWords(original,observations('we keep moving through that night'),10).matched,1);
  assert.equal(alignLyricsToWords(original,observations('we do a different thing night'),10).matched,0);
});
