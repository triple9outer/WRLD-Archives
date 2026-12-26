import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
export function encodeRpcFrame(opcode, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

export function sanitizePresenceTrack(track = {}, { showUnreleased = true, now = Date.now() } = {}) {
  if (!track || typeof track !== 'object') return null;
  const title = cleanText(track.title, 120);
  if (!title) return null;
  const unreleased = track.status === 'unreleased';
  const album = cleanText(track.album, 100);
  const version = cleanText(track.version, 60);
  const coverUrl = cleanPublicHttpsUrl(track.coverUrl);
  const hiddenTitle = unreleased && !showUnreleased;
  const details = hiddenTitle ? 'Unreleased song' : [title, version].filter(Boolean).join(' · ');
  const activity = {
    type: 2,
    status_display_type: 2, // Show the song (details) in Discord’s member list.
    details: cleanText(details, 128),
    state: ['Juice WRLD', album].filter(Boolean).join(' · '),
  };
  if (coverUrl && !hiddenTitle) activity.assets = { large_image: coverUrl, large_text: 'WRLD Archives' };
  if (track.playing === true) {
    const position = Math.max(0, finite(track.position));
    const duration = Math.max(0, finite(track.duration));
    const start = Math.floor(now / 1000 - position);
    activity.timestamps = { start };
    if (duration > position) activity.timestamps.end = start + Math.floor(duration);
  } else {
    activity.state = `Paused · ${activity.state}`;
  }
  return activity;
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function cleanText(value, maxLength) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function cleanPublicHttpsUrl(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 300) return '';
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}

function discordSocketPaths() {
  if (process.platform === 'win32') return Array.from({ length: 10 }, (_, index) => `\\\\?\\pipe\\discord-ipc-${index}`);
  const prefixes = [process.env.XDG_RUNTIME_DIR, process.env.TMPDIR, process.env.TMP, process.env.TEMP, '/tmp'].filter(Boolean);
  return [...new Set(prefixes)].flatMap(prefix => Array.from({ length: 10 }, (_, index) => path.join(prefix, `discord-ipc-${index}`)));
}

async function connectSocket(socketPath) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath);
    const timer = setTimeout(() => socket.destroy(new Error('The desktop chat connection timed out.')), 650);
    socket.once('connect', () => { clearTimeout(timer); resolve(socket); });
    socket.once('error', error => { clearTimeout(timer); reject(error); });
  });
}

async function openDiscordSocket() {
  const errors = [];
  for (const socketPath of discordSocketPaths()) {
    try { return await connectSocket(socketPath); }
    catch (error) { errors.push(error); }
  }
  throw new Error('Open your desktop chat client on this computer, then try sharing your listening status again.');
}

class DiscordRpcConnection {
  constructor(socket) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.pending = new Map();
    this.listeners = new Set();
    this.closeListeners = new Set();
    this.closed = false;
    socket.on('data', chunk => this.#receive(chunk));
    socket.on('close', () => {
      this.closed = true;
      this.#rejectPending(new Error('The chat client closed the listening status connection.'));
      for (const listener of this.closeListeners) listener();
    });
    socket.on('error', error => this.#rejectPending(error));
  }

  #receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readUInt32LE(0);
      const length = this.buffer.readUInt32LE(4);
      if (length > 1_000_000) { this.socket.destroy(new Error('The chat client sent an oversized reply.')); return; }
      if (this.buffer.length < length + 8) return;
      const body = this.buffer.subarray(8, 8 + length);
      this.buffer = this.buffer.subarray(8 + length);
      if (opcode === 3) {
        const pongHeader = Buffer.alloc(8);
        pongHeader.writeUInt32LE(4, 0);
        pongHeader.writeUInt32LE(body.length, 4);
        this.socket.write(Buffer.concat([pongHeader, body]));
        continue;
      }
      let message;
      try { message = JSON.parse(body.toString('utf8')); } catch { continue; }
      if (message.nonce && this.pending.has(message.nonce)) {
        const { resolve, reject, timer } = this.pending.get(message.nonce);
        this.pending.delete(message.nonce);
        clearTimeout(timer);
        if (message.evt === 'ERROR') reject(new Error(message.data?.message || 'The chat client rejected the listening status update.'));
        else resolve(message.data || {});
      }
      for (const listener of this.listeners) listener(message, opcode);
    }
  }

  #rejectPending(error) {
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(error); }
    this.pending.clear();
  }

  onMessage(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  onClose(listener) { this.closeListeners.add(listener); return () => this.closeListeners.delete(listener); }

  send(opcode, payload) {
    if (this.closed || this.socket.destroyed) throw new Error('Listening status is disconnected.');
    this.socket.write(encodeRpcFrame(opcode, payload));
  }

  async handshake(clientId) {
    await new Promise((resolve, reject) => {
      function finish(error) {
        clearTimeout(timeout);
        offMessage();
        offClose();
        if (error) reject(error);
        else resolve();
      }
      const timeout = setTimeout(() => finish(new Error('Discord did not finish connecting.')), 8_000);
      const offClose = this.onClose(() => finish(new Error('Discord closed the connection during setup.')));
      const offMessage = this.onMessage((message, opcode) => {
        if (message.evt === 'READY') finish();
        else if (opcode === 2 || message.evt === 'ERROR') {
          finish(new Error(message.data?.message || message.message || 'Discord rejected the connection.'));
        }
      });
      try { this.send(0, { v: 1, client_id: clientId }); }
      catch (error) { finish(error); }
    });
  }

  request(cmd, args, timeoutMs = 10_000) {
    const nonce = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(nonce); reject(new Error(`${cmd} timed out. Approve the WRLD Archives connection in your chat client and try again.`)); }, timeoutMs);
      this.pending.set(nonce, { resolve, reject, timer });
      try { this.send(1, { cmd, args, nonce }); }
      catch (error) { clearTimeout(timer); this.pending.delete(nonce); reject(error); }
    });
  }

  close() { if (!this.closed) this.socket.end(encodeRpcFrame(2, {})); }
}

export class DiscordPresenceService {
  constructor({ applicationId = process.env.WRLD_DISCORD_APPLICATION_ID || process.env.DISCORD_APPLICATION_ID || '', assetKey = process.env.WRLD_DISCORD_ASSET_KEY || '', openSocket = openDiscordSocket } = {}) {
    const candidateId = String(applicationId).trim();
    this.applicationId = /^\d{17,20}$/.test(candidateId) ? candidateId : '';
    this.assetKey = cleanText(assetKey, 64);
    this.openSocket = openSocket;
    this.activitySet = false;
    this.activityRequest = 0;
    this.connection = null;
    this.connectPromise = null;
    this.enabled = false;
    this.connected = false;
    this.state = this.applicationId ? 'disconnected' : 'needs-setup';
    this.error = '';
    this.latest = null;
    this.lastUpdate = 0;
    this.disconnectListener = null;
    this.watchdog = setInterval(() => {
      if (this.enabled && this.latest && this.lastUpdate && Date.now() - this.lastUpdate > 150_000) void this.clearPresence();
    }, 30_000);
    this.watchdog.unref?.();
  }

  getStatus() {
    return {
      configured: Boolean(this.applicationId),
      connected: this.connected,
      activitySet: this.activitySet,
      enabled: this.enabled,
      state: this.state,
      error: this.error,
      needsAuthorization: this.state === 'disconnected' || this.state === 'needs-setup',
    };
  }

  async enable(track, showUnreleased = true) {
    this.enabled = true;
    this.latest = sanitizePresenceTrack(track, { showUnreleased });
    this.lastUpdate = Date.now();
    if (!this.applicationId) { this.state = 'needs-setup'; this.error = 'Add the chat application ID to desktop-assistant/.env first.'; return this.getStatus(); }
    if (this.connected) { await this.#applyLatest(); return this.getStatus(); }
    if (!this.connectPromise) {
      this.state = 'connecting';
      this.error = '';
      this.connectPromise = this.#connect().catch(error => {
        this.connected = false;
        this.state = 'error';
        this.error = error.message;
        const connection = this.connection;
        this.connection = null;
        this.activitySet = false;
        connection?.close();
      }).finally(() => { this.connectPromise = null; });
    }
    return this.getStatus();
  }

  async disable() {
    this.enabled = false;
    this.latest = null;
    this.lastUpdate = 0;
    await this.#clearActivity();
    return this.getStatus();
  }

  async update(track, showUnreleased = true) {
    if (!this.enabled) return this.getStatus();
    this.latest = sanitizePresenceTrack(track, { showUnreleased });
    this.lastUpdate = Date.now();
    if (!this.latest) await this.#clearActivity();
    else if (!this.connected && !this.connectPromise) return this.enable(track, showUnreleased);
    else if (this.connected) await this.#applyLatest();
    return this.getStatus();
  }

  async clearPresence() {
    this.latest = null;
    this.lastUpdate = Date.now();
    await this.#clearActivity();
    return this.getStatus();
  }

  async #connect() {
    const socket = await this.openSocket();
    const rpc = new DiscordRpcConnection(socket);
    this.connection = rpc;
    this.disconnectListener = rpc.onClose(() => {
      if (this.connection !== rpc) return;
      this.connected = false;
      this.state = 'disconnected';
      this.activitySet = false;
      this.connection = null;
    });
    await rpc.handshake(this.applicationId);
    if (this.connection !== rpc || rpc.closed) throw new Error('Discord disconnected during setup.');
    this.connected = true;
    this.state = 'connected';
    this.error = '';
    if (this.enabled && this.latest) await this.#applyLatest();
  }

  async #applyLatest() {
    if (!this.connection || !this.connected || !this.enabled) return;
    const activity = this.latest ? { ...this.latest } : null;
    if (activity && !activity.assets?.large_image && this.assetKey) {
      activity.assets = { large_image: this.assetKey, large_text: 'WRLD Archives' };
    }
    await this.#sendActivity(activity);
  }

  async #clearActivity() {
    await this.#sendActivity(null);
  }

  async #sendActivity(activity) {
    const connection = this.connection;
    const request = ++this.activityRequest;
    this.activitySet = false;
    if (!connection || !this.connected) return;
    this.error = '';
    try {
      await connection.request('SET_ACTIVITY', { pid: process.pid, activity });
      if (request === this.activityRequest && connection === this.connection && this.connected) {
        this.activitySet = Boolean(activity);
      }
    } catch (error) {
      if (request === this.activityRequest && connection === this.connection) {
        this.error = error.message;
      }
    }
  }

  close() {
    clearInterval(this.watchdog);
    this.enabled = false;
    void this.#clearActivity().finally(() => this.connection?.close());
  }
}
