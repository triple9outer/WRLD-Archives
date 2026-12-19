import assert from 'node:assert/strict';
import test from 'node:test';
import { fileRevision, listeningResume } from './listening-resume.mjs';

class Media extends EventTarget {
  src = 'https://example.test/song';
  currentSrc = this.src;
  currentTime = 0;
  readyState = 1;
  duration = 100;
  emit(type) { this.dispatchEvent(new Event(type)); }
}
const song = { kind:'url', trackId:'song', sourceId:'https://example.test/song', revision:'' };

function device() {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key,value) => data.set(key,value) };
  return () => listeningResume(storage, () => {});
}

test('flushes a manual skip, persists across reload, and falls back after the newer song ends', () => {
  const reload = device(), history = reload(), media = new Media();
  history.attach(media,song);
  media.emit('playing');
  media.currentTime = 15.75;
  media.emit('timeupdate');
  media.currentTime = 17.5;
  history.detach();
  assert.equal(reload().entries()[0].position,17.5);
  const second = {kind:'cloud', sourceId:'id-2', revision:'audio-revision', trackId:'public-cloud-id-2'};
  history.attach(media,second);
  media.emit('playing');
  media.currentTime = 35;
  media.emit('pause');
  assert.deepEqual(reload().entries().map(row=>row.sourceId),[second.sourceId,song.sourceId]);
  media.ended = true;
  media.emit('ended');
  assert.deepEqual(reload().entries().map(row=>row.sourceId),[song.sourceId]);
});

test('seeks only for the selected source after metadata, including reused decks', () => {
  const history = device()(), media = new Media();
  history.attach(media,song,42);
  assert.equal(media.currentTime,0);
  history.detach();
  media.src = media.currentSrc = 'blob:other';
  history.attach(media,{...song, trackId:'other'});
  media.emit('loadedmetadata');
  assert.equal(media.currentTime,0);
  history.detach();
  media.src = media.currentSrc = song.sourceId;
  history.attach(media,song,42);
  media.currentSrc = 'blob:other';
  media.emit('loadedmetadata');
  assert.equal(media.currentTime,0);
  media.currentSrc = media.src;
  media.emit('loadedmetadata');
  assert.equal(media.currentTime,42);
  assert.equal(history.entries().length,0);
  media.emit('playing');
  media.emit('pause');
  assert.equal(history.entries()[0].position,42);
});

test('ignores stale, unstarted and incomplete loads, and tolerates invalid storage', () => {
  const history = listeningResume({getItem:()=>'{bad',setItem:()=>{throw Error('unavailable')}},()=>{});
  const media = new Media();
  history.attach(media,song);
  media.currentTime = 7;
  media.emit('pause');
  assert.equal(history.entries().length,0);
  media.emit('playing');
  media.duration = Infinity;
  media.emit('timeupdate');
  media.duration = 100;
  media.currentSrc = 'blob:old';
  media.emit('pause');
  assert.equal(history.entries().length,0);
  media.currentSrc = media.src;
  media.emit('pause');
  assert.equal(history.entries()[0].position,7);
  history.detach(true);
  assert.equal(history.entries().length,0);
});

test('keeps exact local file and published revision identities separate', () => {
  const a = {name:'take.wav',size:100,lastModified:10,type:'audio/wav'};
  assert.notEqual(fileRevision(a),fileRevision({...a,lastModified:11}));
  const history = device()(), media = new Media();
  for (const revision of ['r1','r2']) {
    history.attach(media,{...song,kind:'cloud',sourceId:'take',revision});
    media.emit('playing'); media.currentTime = 12; history.detach();
  }
  history.forget({...song,kind:'cloud',sourceId:'take',revision:'r2'});
  assert.equal(history.entries()[0].revision,'r1');
});
