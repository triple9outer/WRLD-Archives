import test from 'node:test';
import assert from 'node:assert/strict';
import { matchLyricLines } from './lyric-line-search.mjs';

const cues = [
  { time: 0, text: '' },
  { time: 5, text: 'Where’s the café?' },
  { time: 11, text: 'Keep — going!' },
  { time: 30, text: "Where's the café?" },
  { time: 50, text: '夜の空' }
];

test('finds a phrase at every original cue index, including repeated choruses', () => {
  assert.deepEqual(matchLyricLines(cues, " WHERE'S the CAFE "), [1, 3]);
  assert.deepEqual(matchLyricLines(cues, 'keep going'), [2]);
  assert.deepEqual(matchLyricLines(cues, 'の空'), [4]);
});

test('empty searches, missing phrases and untimed lines never offer a jump', () => {
  for (const query of ['', '  ', '?!', 'no match']) assert.deepEqual(matchLyricLines(cues, query), []);
  assert.deepEqual(matchLyricLines([{ time: NaN, text: 'keep going' }], 'keep'), []);
});
