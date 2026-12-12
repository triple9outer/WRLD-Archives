import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTimedLyrics, lyricLinesForTiming } from './lyrics-timing.mjs';

test('global offsets apply in milliseconds to every occurrence including earlier lines', () => {
  const lyrics = '[00:01.9][00:11.02]A\r\n[00:02.345]B\r\n[offset: +125]';
  assert.deepEqual(parseTimedLyrics(lyrics), [
    { time: 1.775, text: 'A' }, { time: 2.22, text: 'B' }, { time: 10.895, text: 'A' }
  ]);
  assert.deepEqual(lyricLinesForTiming(lyrics), ['A', 'B', 'A']);
  assert.deepEqual(parseTimedLyrics('[offset:-250]\n[0:02:01]C'), [{ time: 2.26, text: 'C' }]);
});

test('timestamped blanks clear lyrics during an instrumental, while blank-only files contain no lyrics', () => {
  assert.deepEqual(parseTimedLyrics('[00:01]First\n[00:02]\n\n[00:04]Next'), [
    { time: 1, text: 'First' }, { time: 2, text: '' }, { time: 4, text: 'Next' }
  ]);
  assert.deepEqual(parseTimedLyrics('[ti:Title]\r[00:04.50]   '), []);
});

test('manual timing removes headers and karaoke timing while retaining ordinary bracketed lyrics', () => {
  const lyrics = '\uFEFF[ar:Artist][ti:Title]\r[offset: -25]\r[Verse 1]\r<00:02.025>Two <00:02.200>words\r[00:09.10]Last';
  assert.deepEqual(lyricLinesForTiming(lyrics), ['[Verse 1]', 'Two words', 'Last']);
  assert.deepEqual(parseTimedLyrics(lyrics), [{ time: 9.125, text: 'Last' }]);
});

test('clamping keeps elapsed cues in chronological order and preserves timestamp ties', () => {
  const lyrics = '[offset:1000]\n[0:00.96]Second\n[0:00.01]First\n[0:00.96]Third';
  assert.deepEqual(parseTimedLyrics(lyrics).map(cue => [cue.time, cue.text]), [[0, 'First'], [0, 'Second'], [0, 'Third']]);
  assert.deepEqual(parseTimedLyrics('[00:60]Invalid\n[00:01.5]Valid'), [{ time: 1.5, text: 'Valid' }]);
});
