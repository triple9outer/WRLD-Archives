import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDriveCoverLookup} from './drive-cover.mjs';
import {fingerprintAudioBlob} from './library-tools.mjs';

const local = id => ({id, status:'local', title:'Same title', hasAudio:true});
const file = (bytes,lastModified=1) => new File([bytes], 'Same name.mp3', {lastModified});
const art = async (blob, id) => ({size:blob.size,coverEditionId:id,
  coverUrl:'https://wrld-archives.pages.dev/assets/covers/'+id+'.jpg',
  coverFingerprint:await fingerprintAudioBlob(blob)});

test('drive covers require exact bytes and a verified edition and follow updated public artwork', async () => {
  const a = file('aaa'), b = file('bbb',2), edition = await art(a,'a');
  let hashes = 0, current = a;
  const lookup = createDriveCoverLookup(async (id,prompt) => {assert.equal(prompt,false);return current;},
    async blob => {hashes++;return fingerprintAudioBlob(blob);});
  const track = local('1');
  lookup.setItems([{...edition, coverEditionId:''}]);
  assert.equal(await lookup.lookup(track),null);
  lookup.setItems([edition]);
  const results = await Promise.all([lookup.lookup(track),lookup.lookup(track)]);
  assert.deepEqual(results,[edition,edition]);
  assert.equal(hashes,1);
  lookup.setItems([{...edition,coverUrl:'https://example.test/new.jpg'}]);
  assert.equal(lookup.peek(track).coverUrl,'https://example.test/new.jpg');
  assert.equal((await lookup.lookup(track)).coverUrl,'https://example.test/new.jpg');
  assert.equal(hashes,1);
  current=b;
  assert.equal(await lookup.lookup(track),null);
  lookup.setItems([await art(b,'b')]);
  assert.equal((await lookup.lookup(track)).coverEditionId,'b');
  assert.equal(hashes,2);
  lookup.setItems([edition,{...edition,coverEditionId:'contradictory'}]);
  current=a;
  assert.equal(await lookup.lookup(track),null);
  lookup.setItems([]);
  assert.equal(lookup.peek(track),null);
});

test('replacing an attachment while hashing discards the stale result even with identical file metadata', async () => {
  const a=file('aaa'), b=file('bbb');
  const artA=await art(a,'a'),artB=await art(b,'b');
  let unblock, started, source=a;
  const gate=new Promise(resolve=>{started=resolve;});
  const lookup=createDriveCoverLookup(async()=>source, async blob=>{
    if (blob===a) {started();await new Promise(resolve=>{unblock=resolve;});}
    return fingerprintAudioBlob(blob);
  });
  lookup.setItems([artA,artB]);
  const track={...local('original'),audioKey:'stored'};
  const first=lookup.lookup(track);
  await gate;
  source=b;
  lookup.invalidate('stored');
  assert.deepEqual(await lookup.lookup(track),artB);
  unblock();
  assert.equal(await first,null);
  assert.deepEqual(lookup.peek(track),artB);
});

test('local reads and whole-file fingerprinting share a two-recording limit', async () => {
  const a=file('aaa'), cover=await art(a,'a');
  let active=0,peak=0;
  const lookup=createDriveCoverLookup(async()=>{
    active++;peak=Math.max(peak,active);return a;
  }, async blob=>{
    await new Promise(resolve=>setTimeout(resolve,3));
    active--;return fingerprintAudioBlob(blob);
  });
  lookup.setItems([cover]);
  const result=await Promise.all(Array.from({length:8},(_,i)=>lookup.lookup(local(String(i)))));
  assert.equal(peak,2);
  assert.ok(result.every(x=>x===cover));
});
