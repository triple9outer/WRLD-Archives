import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiscordSharing, discordStatusText } from './discord-sharing.mjs';

const ready = { configured:true, connected:true, enabled:true, activitySet:true };
const payload = {track:{title:'Test recording'}, showUnreleased:true};
const nextTurn = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return {promise, resolve};
}
function setup(extras = {}) {
  const calls = [], messages = [];
  let playing = false, owner = false;
  const client = createDiscordSharing({
    async request(path, body) { calls.push({path, body}); return ready; },
    readTrack: async () => payload, claim:() => { owner = true; }, isOwner:() => owner,
    isPlaying:() => playing, report:message => messages.push(message),
    ...extras
  });
  return {client, calls, messages, play:() => { playing = true; return client.playbackStarted(); },
    pause:() => { playing = false; return client.paused(); }, yieldOwnership:() => { owner = false; }};
}

test('opening an unshared or idle tab never clears the companion activity', async () => {
  const {client, calls} = setup();
  await client.setEnabled(false);
  await client.sync(true);
  assert.deepEqual(calls,[]);
  await client.setEnabled(true);
  await client.sync(true);
  await client.paused();
  await client.retry();
  assert.deepEqual(calls,[{path:'/status',body:undefined},{path:'/status',body:undefined}]);
});

test('the tab playing audio owns updates and a paused or superseded tab stays quiet', async () => {
  const {client, calls, play, pause, yieldOwnership} = setup();
  await client.setEnabled(true);
  await play();
  assert.deepEqual(calls.at(-1).body,{enabled:true,...payload});
  await pause();
  const pauseCount = calls.length;
  await client.sync(true);
  yieldOwnership();
  await client.paused();
  assert.equal(calls.length,pauseCount);
});

test('turning off during artwork preparation cancels the pending publish', async () => {
  const artwork=deferred();
  const {client,calls,play}=setup({readTrack:() => artwork.promise});
  await client.setEnabled(true);
  const starting=play();
  await client.setEnabled(false,true);
  artwork.resolve(payload);
  await starting;
  assert.deepEqual(calls.filter(c=>c.path==='/presence').map(c=>c.body),[{enabled:false}]);
});

test('an explicit opt-out sent during a bridge request clears after the previous update', async () => {
  const first=deferred(), writes=[];
  const {client,play,messages}=setup({request:async (path,body)=>{
    if(body) writes.push(body.enabled);
    return body?.enabled ? first.promise : ready;
  }});
  await client.setEnabled(true);
  const starting=play();
  await nextTurn();
  const clearing=client.setEnabled(false,true);
  assert.deepEqual(writes,[true]);
  first.resolve(ready);
  await Promise.all([starting,clearing]);
  assert.deepEqual(writes,[true,false]);
  assert.match(messages.at(-1),/Off/);
});

test('a storage event revokes an active tab while a fresh disabled tab performs no writes', async () => {
  const {client,calls,play}=setup();
  await client.setEnabled(true);
  await play();
  await client.setEnabled(false,false);
  assert.deepEqual(calls.at(-1).body,{enabled:false});
});

test('status copy distinguishes missing setup, errors, idle, pending, older and acknowledged activity', () => {
  assert.match(discordStatusText({configured:false,error:'missing'},null),/WRLD_DISCORD_APPLICATION_ID/);
  assert.match(discordStatusText({...ready,error:'Open Discord desktop'},payload.track),/Open Discord desktop/);
  assert.match(discordStatusText(ready,null),/Play a song/);
  assert.match(discordStatusText({...ready,activitySet:false},payload.track),/Waiting/);
  assert.doesNotMatch(discordStatusText({...ready,activitySet:undefined},payload.track),/accepted/);
  assert.match(discordStatusText(ready,payload.track),/Discord accepted/);
});
