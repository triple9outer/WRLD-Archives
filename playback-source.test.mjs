import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('  async function playTrack('), html.indexOf('  const offlineStore'));
const track = { id: 'track', title: 'Track', hasAudio: true };
const linked = { id: 'linked', title: 'Linked track', url: 'https://example.test/linked' };
const recording = { catalogId: 'recording', etag: 'revision', url: 'https://example.test/recording?audioEtag=revision' };
const localFile = { name: 'local.wav' }, savedFile = { name: 'download.wav' };

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function player({ ready = false, match = null, saved = null, read = () => null } = {}) {
  const catalog = deferred();
  const started = [], alerts = [], blobs = [], reads = [];
  const browser = {
    playbackRequest: 0,
    cloudAudioReady: ready,
    leaveProjectQueueIfNeeded() {},
    loadCloudAudioCatalog: () => catalog.promise,
    cloudItemForTrack: song => song.id === track.id ? match : null,
    cloudItemAudioUrl: item => item?.url || '',
    cloudAudioUrl: song => browser.cloudItemAudioUrl(browser.cloudItemForTrack(song)),
    savedCloudAudio: async item => item === recording ? saved : null,
    readAudio(id) { reads.push(id); return read(id); },
    URL: { createObjectURL(file) { blobs.push(file); return 'blob:' + file.name; } },
    play(song, url, _position, _started, _failed, file) {
      browser.playbackRequest++;
      started.push({ id: song.id, url, file: file ?? null });
    },
    alert: message => alerts.push(message),
  };
  return {
    select: runInNewContext(source + '\nplayTrack', browser), started, alerts, blobs, reads,
    finishCatalog(item = null) {
      match = item;
      browser.cloudAudioReady = true;
      catalog.resolve(true);
    },
  };
}

test('a local file starts while the cloud catalog is pending and keeps playing when it arrives', async () => {
  const p = player({ read: () => localFile });
  const selected = p.select(track);
  await nextTurn();
  assert.deepEqual(p.started, [{ id: track.id, url: 'blob:local.wav', file: localFile }]);
  p.finishCatalog(recording);
  await selected;
  assert.equal(p.started.length, 1);
  assert.deepEqual(p.alerts, []);
});

test('a linked URL starts while the cloud catalog is pending', async () => {
  const p = player();
  const selected = p.select(linked);
  await nextTurn();
  assert.deepEqual(p.started, [{ id: linked.id, url: linked.url, file: null }]);
  p.finishCatalog();
  await selected;
});

test('a known cloud match uses its saved copy or versioned stream ahead of the local file', async () => {
  for (const saved of [savedFile, null]) {
    const p = player({ ready: true, match: recording, saved, read: () => localFile });
    await p.select(track);
    assert.deepEqual(p.started, [{ id: track.id, url: saved ? 'blob:download.wav' : recording.url, file: saved }]);
    assert.deepEqual(p.reads, []);
    assert.deepEqual(p.alerts, []);
  }
});

test('a match made while the drive is being read takes priority before playback starts', async () => {
  const file = deferred();
  const p = player({ read: () => file.promise });
  const selected = p.select(track);
  await nextTurn();
  p.finishCatalog(recording);
  file.resolve(localFile);
  await selected;
  assert.deepEqual(p.started, [{ id: track.id, url: recording.url, file: null }]);
  assert.deepEqual(p.blobs, []);
});

test('a missing or unreadable local file can use a match from the pending cloud catalog', async () => {
  for (const read of [() => null, () => { throw Error('Drive disconnected'); }]) {
    const p = player({ read });
    const selected = p.select(track);
    await nextTurn();
    assert.deepEqual(p.started, []);
    assert.deepEqual(p.alerts, []);
    p.finishCatalog(recording);
    await selected;
    assert.deepEqual(p.started, [{ id: track.id, url: recording.url, file: null }]);
    assert.deepEqual(p.alerts, []);
  }
});

test('an unreadable drive falls back to the linked URL', async () => {
  const p = player({ read: () => { throw Error('Drive disconnected'); } });
  const selected = p.select({ ...track, url: linked.url });
  await nextTurn();
  assert.deepEqual(p.started, [{ id: track.id, url: linked.url, file: null }]);
  assert.deepEqual(p.alerts, []);
  p.finishCatalog();
  await selected;
});

test('a superseded saved-cloud read cannot allocate a blob URL or replace the new song', async () => {
  const file = deferred();
  const p = player({ ready: true, match: recording, saved: file.promise });
  const stale = p.select(track);
  await p.select(linked);
  file.resolve(savedFile);
  await stale;
  assert.deepEqual(p.started, [{ id: linked.id, url: linked.url, file: null }]);
  assert.deepEqual(p.blobs, []);
  assert.deepEqual(p.alerts, []);
});

test('a superseded file read cannot start audio, allocate a blob URL, or show an error', async () => {
  for (const fails of [false, true]) {
    const file = deferred();
    const p = player({ ready: true, read: id => id === track.id ? file.promise : null });
    const stale = p.select(track);
    await nextTurn();
    assert.deepEqual(p.reads, [track.id]);
    await p.select(linked);
    if (fails) file.reject(Error('Drive disconnected'));
    else file.resolve(localFile);
    await stale;
    assert.deepEqual(p.started, [{ id: linked.id, url: linked.url, file: null }]);
    assert.deepEqual(p.blobs, []);
    assert.deepEqual(p.alerts, []);
  }
});

test('a superseded catalog lookup cannot start audio or report a missing recording', async () => {
  for (const match of [recording, null]) {
    const p = player();
    const stale = p.select(track);
    await nextTurn();
    const latest = p.select(linked);
    await nextTurn();
    p.finishCatalog(match);
    await Promise.all([stale, latest]);
    assert.deepEqual(p.started, [{ id: linked.id, url: linked.url, file: null }]);
    assert.deepEqual(p.blobs, []);
    assert.deepEqual(p.alerts, []);
  }
});

test('local AIFF uses the playback conversion only when needed and keeps the original file identity',async()=>{
  for(const support of ['', 'probably']){
    const original={name:'Session.AIF',type:'audio/x-aiff'},converted={type:'audio/wav'};
    let playback,identity;
    const select=runInNewContext(source+'\nplayTrack',{
      playbackRequest:0,cloudAudioReady:true,leaveProjectQueueIfNeeded(){},cloudItemForTrack:()=>null,
      readAudio:async()=>original,document:{getElementById:()=>({canPlayType:()=>support})},
      waveBlob:async file=>{assert.equal(file,original);return converted;},
      URL:{createObjectURL(file){playback=file;return 'blob:local';}},
      play(_track,_url,_pos,_start,_fail,file){identity=file;},alert:assert.fail
    });
    await select(track);
    assert.equal(playback,support?original:converted);
    assert.equal(identity,original);
  }
});
test('a slow AIFF conversion cannot displace a later selection or leak an object URL',async()=>{
  const conversion=deferred(),started=[];
  const select=runInNewContext(source+'\nplayTrack',{
    playbackRequest:0,cloudAudioReady:true,leaveProjectQueueIfNeeded(){},cloudItemForTrack:()=>null,
    cloudItemAudioUrl:()=>'',readAudio:async()=>({name:'take.aiff'}),document:{getElementById:()=>({canPlayType:()=>''})},
    waveBlob:()=>conversion.promise,URL:{createObjectURL:assert.fail},
    play(song){started.push(song.id);},alert:assert.fail
  });
  const pending=select(track);await nextTurn();await select(linked);conversion.resolve({});await pending;
  assert.deepEqual(started,[linked.id]);
});
