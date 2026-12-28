import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeApiSong } from './catalog.mjs';
import { indexCredits, findCredits } from './credits-browser.mjs';

test('counts each recording ID once per person while retaining editions and role-specific counts', () => {
  const song = normalizeApiSong({category:'released', name:'Song [v1]', credited_artists:'Juice WRLD & RoadRunner GDo',
    producers:'RoadRunner GDo, RoadRunner GDo & Unknown', engineers:'N/A'});
  const original = { ...song, id:'a' };
  const alternate = { ...song, id:'b', version:'v2', producers:'', engineers:'RoadRunner GDo & Unknown.' };
  const directory = indexCredits([original, original, alternate]);
  const matches = findCredits(directory, 'roADRunner');
  assert.equal(matches.length, 1);
  const { person, count } = matches[0];
  assert.equal(count, 2);
  assert.deepEqual([...person.recordings.keys()], ['a', 'b']);
  assert.equal(person.recordings.get('b').track, alternate);
  assert.equal(findCredits(directory, 'ROAD', 'producers')[0].count, 1);
  assert.equal(findCredits(directory, 'ROAD', 'engineers')[0].count, 1);
  assert.equal(findCredits(directory, 'ROAD', 'features')[0].count, 2);
  assert.deepEqual(findCredits(directory, 'unknown'), []);
  assert.deepEqual(findCredits(directory, 'n/a'), []);
});

test('search tolerates accents and punctuation without collapsing distinct or partial credits', () => {
  const directory = indexCredits([{id:'a', title:'One', engineers:['Șerban Ghenea', 'AC/DC', 'AC DC', {name:'Earth, Wind & Fire'}, {}, null],
    producers:'Nick Mira; Nick Mira Jr.| Metro Boomin’ x TM88'}, {id:'b', title:'Two', producers:'Metro Boomin\'', engineers:'Uncredited'}]);
  assert.equal(findCredits(directory,'serban')[0].person.name,'Șerban Ghenea');
  assert.equal(findCredits(directory,'metroboomin')[0].count,2);
  assert.deepEqual(findCredits(directory,'acdc').map(m=>m.person.name).sort(), ['AC DC','AC/DC']);
  assert.equal(findCredits(directory, 'earth wind fire').length,1);
  assert.equal(findCredits(directory,'TM88','producers').length,1);
  assert.equal(findCredits(directory,'Nick Mira').length,2);
  assert.equal(findCredits(directory,'Nick Mira','features').length,0);
});
