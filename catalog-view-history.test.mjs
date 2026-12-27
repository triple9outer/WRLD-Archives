import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalogViewHistory } from './studio-shell.mjs';

test('album and search views survive Back, Forward and reload for each history entry', () => {
  const entries = ['#list', '#catalog', '#list', '#guide'].map(hash => ({hash, state: {other: 'preserved'}}));
  let index = 0;
  const history = {
    get state() { return entries[index].state; },
    replaceState(state) { entries[index].state = structuredClone(state); },
  };
  const location = {get hash() { return entries[index].hash; }};
  const album = {album: 'First album', query: '', sort: 'recorded-desc'};
  const search = {album: '', query: 'night', sort: 'az'};
  const otherAlbum = {...album, album: 'Second album'};
  let view = album;
  const mount = () => createCatalogViewHistory({history, location, read: () => view, restore: saved => { view = saved; }});
  let navigation = mount();
  function visit(destination) {
    index = destination;
    navigation.activate();
  }

  visit(0);
  view = {...search, query: ''};
  visit(1);
  view = search;
  navigation.remember();
  view = otherAlbum;
  index = 2;
  navigation.remember(); // A render can run after the hash changes but before hashchange fires.
  visit(2);
  visit(1);
  assert.deepEqual(view, search);
  visit(0);
  assert.deepEqual(view, album);
  visit(1);
  assert.deepEqual(view, search);
  visit(2);
  assert.deepEqual(view, otherAlbum);

  visit(1);
  view = {...search, query: ''};
  navigation.remember();
  view = album;
  navigation = mount();
  visit(1);
  assert.deepEqual(view, {...search, query: ''});
  visit(2);
  assert.deepEqual(view, otherAlbum);

  visit(3);
  navigation.remember();
  assert.deepEqual(history.state, {other: 'preserved'});
  assert.ok(entries.every(entry => entry.state.other === 'preserved'));
});
