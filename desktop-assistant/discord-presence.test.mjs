import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { DiscordPresenceService, encodeRpcFrame, sanitizePresenceTrack } from './discord-presence.mjs';

test('Rich Presence hides unreleased song titles when the privacy toggle is off', () => {
  const activity = sanitizePresenceTrack({
    title: 'Secret Demo',
    album: 'Outsiders',
    version: 'V2',
    status: 'unreleased',
    playing: true,
    position: 15,
    duration: 180,
  }, { showUnreleased: false, now: 1_000_000 });

  assert.equal(activity.details, 'Unreleased song');
  assert.equal(activity.status_display_type, 2);
  assert.equal(activity.state, 'Juice WRLD · Outsiders');
  assert.equal(activity.timestamps.start, 985);
  assert.equal(activity.timestamps.end, 1165);
});

test('Rich Presence includes the track title when sharing unreleased titles is enabled', () => {
  const activity = sanitizePresenceTrack({ title: 'Secret Demo', status: 'unreleased', playing: false }, { showUnreleased: true });
  assert.equal(activity.details, 'Secret Demo');
  assert.match(activity.state, /Paused/);
  assert.equal('timestamps' in activity, false);
});

test('Rich Presence includes a public HTTPS song cover', () => {
  const activity = sanitizePresenceTrack({
    title: 'Released Track',
    coverUrl: 'https://triple9outer.github.io/WRLD-Archives/assets/covers/example.jpg',
  });
  assert.equal(activity.assets.large_image, 'https://triple9outer.github.io/WRLD-Archives/assets/covers/example.jpg');
  assert.equal(activity.assets.large_text, 'WRLD Archives');
});

test('Rich Presence rejects non-public or malformed song cover URLs', () => {
  for (const coverUrl of ['http://example.com/cover.jpg', 'blob:https://example.com/cover', 'data:image/png;base64,abc', 'https://user:pass@example.com/cover.jpg']) {
    const activity = sanitizePresenceTrack({ title: 'Track', coverUrl });
    assert.equal('assets' in activity, false, coverUrl);
  }
  const activity = sanitizePresenceTrack({ title: 'Track', coverUrl: 'https://example.com/' + 'a'.repeat(301) });
  assert.equal('assets' in activity, false);
});

test('RPC frames use Discord little-endian headers and UTF-8 JSON payloads', () => {
  const frame = encodeRpcFrame(1, { cmd: 'SET_ACTIVITY', args: { activity: null }, nonce: 'test' });
  assert.equal(frame.readUInt32LE(0), 1);
  assert.equal(frame.readUInt32LE(4), frame.length - 8);
  assert.deepEqual(JSON.parse(frame.subarray(8).toString('utf8')), { cmd: 'SET_ACTIVITY', args: { activity: null }, nonce: 'test' });
});

test('per-song artwork wins over the app asset and hidden songs use only the app asset', async () => {
  const service = new DiscordPresenceService({ applicationId: '123456789012345678', assetKey: 'brand' });
  const frames = [];
  service.connected = true;
  service.connection = { request: async (cmd, args) => frames.push(args.activity), close() {} };
  try {
    const track = {title: 'Draft', status: 'unreleased', coverUrl: 'https://example.com/draft.jpg'};
    await service.enable(track, true);
    await service.update(track, false);
    assert.equal(frames[0].assets.large_image, track.coverUrl);
    assert.equal(frames[1].assets.large_image, 'brand');
    assert.equal(frames[1].details, 'Unreleased song');
  } finally { service.close(); }
});

function ipcFixture() {
  const socket = new EventEmitter();
  const frames = [];
  socket.write = data => {
    frames.push({ opcode: data.readUInt32LE(0), ...JSON.parse(data.subarray(8)) });
    return true;
  };
  socket.end = () => socket.emit('close');
  const reply = (opcode, payload) => socket.emit('data', encodeRpcFrame(opcode, payload));
  const service = new DiscordPresenceService({ applicationId: '123456789012345678', openSocket: async () => socket });
  return { service, frames, reply, socket };
}

test('a song is shared only after the Discord client acknowledges the latest activity', async () => {
  const { service, frames, reply, socket } = ipcFixture();
  try {
    const track = { title: 'Fixture one', status: 'released', playing: true };
    assert.equal((await service.enable(track)).activitySet, false);
    const startup = service.connectPromise;
    assert.equal(frames[0].opcode, 0);
    reply(1, { cmd: 'DISPATCH', evt: 'READY' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(service.getStatus().connected, true);
    assert.equal(service.getStatus().activitySet, false);
    assert.equal(frames[1].cmd, 'SET_ACTIVITY');
    assert.equal(frames[1].args.activity.status_display_type, 2);
    assert.equal(frames[1].args.activity.details, track.title);
    reply(1, { cmd: 'SET_ACTIVITY', nonce: frames[1].nonce, data: {} });
    await startup;
    assert.equal(service.getStatus().activitySet, true);

    const staleUpdate = service.update(track);
    const recentUpdate = service.update({ ...track, title: 'Fixture two' });
    reply(1, { nonce: frames[2].nonce, data: {} });
    await staleUpdate;
    assert.equal(service.getStatus().activitySet, false);
    reply(1, { nonce: frames[3].nonce, evt: 'ERROR', data: { message: 'Activity rejected' } });
    assert.equal((await recentUpdate).error, 'Activity rejected');
    assert.equal(service.getStatus().activitySet, false);

    const next = service.update(track);
    reply(1, { nonce: frames.at(-1).nonce, data: {} });
    assert.equal((await next).activitySet, true);
    assert.equal(service.getStatus().error, '');
    const clear = service.disable();
    assert.equal(frames.at(-1).args.activity, null);
    reply(1, { nonce: frames.at(-1).nonce, data: {} });
    assert.equal((await clear).activitySet, false);
    const resume = service.enable(track);
    reply(1, { nonce: frames.at(-1).nonce, data: {} });
    assert.equal((await resume).activitySet, true);
    socket.emit('close');
    assert.equal(service.getStatus().activitySet, false);
    assert.equal(service.getStatus().connected, false);
  } finally { service.close(); }
});

test('Discord handshake errors report the client explanation immediately', async () => {
  const { service, reply } = ipcFixture();
  try {
    await service.enable({ title: 'Fixture' });
    const startup = service.connectPromise;
    reply(2, { code: 4000, message: 'Invalid Client ID' });
    await startup;
    assert.equal(service.getStatus().state, 'error');
    assert.equal(service.getStatus().error, 'Invalid Client ID');
    assert.equal(service.getStatus().connected, false);
    assert.equal(service.getStatus().activitySet, false);
  } finally { service.close(); }
});
