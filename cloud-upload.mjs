// The browser and Pages Function share the limits and multipart contract.
export const MAX_RECORDING_SIZE = 1024 * 1024 * 1024;
export const AUDIO_PART_SIZE = 8 * 1024 * 1024;
const MULTIPART_THRESHOLD = 24 * 1024 * 1024;

async function send(endpoint, headers, body, query = {}, retries = 2) {
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { method: 'POST', headers, body, credentials: 'omit', redirect: 'error' });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.ok === true) return data;
      const message = data.error || 'Cloud upload failed (HTTP ' + response.status + ').';
      throw Object.assign(new Error(message), { status: response.status });
    } catch (error) {
      if (attempt >= retries || (error.status && error.status !== 429 && error.status < 500)) throw error;
      await new Promise(done => setTimeout(done, 450 * 2 ** attempt));
    }
  }
}

export async function uploadCloudRecording({ endpoint, headers, file, name, metadata, onProgress }) {
  if (!file.size || file.size > MAX_RECORDING_SIZE) throw Error('Choose a nonempty recording up to 1 GiB.');
  if (metadata.rightsConfirmed !== 'yes') throw Error('Confirm public distribution permission before publishing.');
  if (file.size <= MULTIPART_THRESHOLD) {
    const form = new FormData();
    for (const [key, value] of Object.entries(metadata)) form.set(key, value);
    form.set('file', file, name);
    return send(endpoint, headers, form);
  }
  const json = { ...headers, 'Content-Type': 'application/json' };
  const start = await send(endpoint, json, JSON.stringify({ ...metadata, name, size: file.size }), { multipart: 'start' }, 0);
  if (start.existing) return start;
  const query = { id: metadata.catalogId, upload: start.uploadId, size: String(file.size) };
  const parts = [];
  try {
    for (let offset = 0; offset < file.size; offset += AUDIO_PART_SIZE) {
      const partNumber = parts.length + 1;
      onProgress?.(partNumber, Math.ceil(file.size / AUDIO_PART_SIZE));
      const part = await send(endpoint, headers, file.slice(offset, offset + AUDIO_PART_SIZE), { ...query, multipart: 'part', part: partNumber });
      parts.push({ partNumber, etag: part.etag });
    }
    return await send(endpoint, json, JSON.stringify({ parts, fingerprint: metadata.fingerprint }), { ...query, multipart: 'complete' });
  } catch (error) {
    await send(endpoint, headers, undefined, { ...query, multipart: 'abort' }, 0).catch(() => {});
    throw error;
  }
}

export function publishedFingerprint(item) {
  if (/^[a-f0-9]{64}$/.test(item?.fingerprint)) return item.fingerprint;
  return /^file-([a-f0-9]{64})$/.exec(item?.catalogId || '')?.[1] || '';
}

// Older R2 single-part objects identify their bytes with an MD5 ETag.
// Use this only to recognize those existing objects. New content IDs use SHA-256.
const constants = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));
const rotations = [7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21];

export async function legacyR2Etag(file) {
  const state = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  const words = new Int32Array(16);
  function update(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let offset = 0; offset < bytes.length; offset += 64) {
      for (let i = 0; i < 16; i++) words[i] = view.getInt32(offset + i * 4, true);
      let [a,b,c,d] = state;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (b & d) | (c & ~d); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = 7 * i % 16; }
        const sum = (a + f + constants[i] + words[g]) | 0;
        const shift = rotations[(i >> 4) * 4 + i % 4];
        a = d; d = c; c = b; b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
      }
      state[0] += a; state[1] += b; state[2] += c; state[3] += d;
    }
  }
  const chunkSize = 1024 * 1024;
  const aligned = file.size - file.size % 64;
  for (let offset = 0; offset < aligned; offset += chunkSize) {
    update(new Uint8Array(await file.slice(offset, Math.min(aligned, offset + chunkSize)).arrayBuffer()));
  }
  const tail = new Uint8Array(file.size - aligned < 56 ? 64 : 128);
  tail.set(new Uint8Array(await file.slice(aligned).arrayBuffer()));
  tail[file.size - aligned] = 0x80;
  new DataView(tail.buffer).setBigUint64(tail.length - 8, BigInt(file.size) * 8n, true);
  update(tail);
  const result = new DataView(new ArrayBuffer(16));
  state.forEach((word, i) => result.setInt32(i * 4, word, true));
  return Array.from(new Uint8Array(result.buffer), n => n.toString(16).padStart(2, '0')).join('');
}
