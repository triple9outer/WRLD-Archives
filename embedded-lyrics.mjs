// Seek past artwork and audio data. Bound tag size, network reads and decoded text independently.
const MAX_TAG = 32 * 1024 * 1024;
const MAX_LYRIC_FRAME = 512 * 1024;
const MAX_READ = 1536 * 1024;
const BLOCK = 4096;
const id = (data, at, length) => String.fromCharCode(...data.subarray(at, at + length));
const uint = (data, offset, count, sync = false) => {
  let number = 0;
  for (let i = 0; i < count; i++) {
    const v = data[offset + i];
    if (v === undefined || (sync && v > 127)) return NaN;
    number = number * (sync ? 128 : 256) + v;
  }
  return number;
};

function readerFor(source, { signal, fetchImpl = fetch, origin = globalThis.location?.origin }) {
  const local = source instanceof Blob;
  let url;
  if (!local) {
    if (!source || !origin) return null;
    url = new URL(source, origin);
    if (url.origin !== origin || url.username || url.password || !/\/api\/cloud-audio$/.test(url.pathname) ||
        !url.searchParams.get('id') || url.searchParams.has('cover') || url.searchParams.has('list')) return null;
  }
  let block = new Uint8Array(), blockAt = 0, total = 0, queries = 0;
  let size = local ? source.size : Infinity;
  return {
    get size() { return size; },
    async read(at, length) {
      signal?.throwIfAborted();
      if (!Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(length) || length < 0 || at + length > size) return new Uint8Array();
      if (blockAt <= at && blockAt + block.length >= at + length) return block.subarray(at - blockAt, at - blockAt + length);
      const requestSize = Math.min(size - at, Math.max(length, BLOCK));
      if (!requestSize || (total += requestSize) > MAX_READ || ++queries > 80) throw Error('Lyric tag read budget exceeded.');
      if (local) block = new Uint8Array(await source.slice(at, at + requestSize).arrayBuffer());
      else {
        const response = await fetchImpl(url.href, { headers: { Range: 'bytes=' + at + '-' + (at + requestSize - 1) }, credentials: 'omit', redirect: 'error', signal });
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
        const end = range && Number(range[2]), remoteSize = range && Number(range[3]);
        if (response.status !== 206 || !range || Number(range[1]) !== at || end < at || end - at >= requestSize ||
            !Number.isSafeInteger(remoteSize) || end >= remoteSize || Number(response.headers.get('content-length')) !== end - at + 1) {
          await response.body?.cancel();
          throw Error('Audio service did not return the requested range.');
        }
        size = remoteSize;
        block = new Uint8Array(await response.arrayBuffer());
        if (block.length !== end - at + 1) throw Error('Incomplete range.');
      }
      blockAt = at;
      return block.subarray(0, length);
    }
  };
}

function removeUnsync(data) {
  const decoded = new Uint8Array(data.length);
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    decoded[n++] = data[i];
    if (data[i] === 255 && data[i + 1] === 0) i++;
  }
  return decoded.subarray(0, n);
}

function lyricStrings(data, synced) {
  const encoding = data[0];
  if (encoding > 3 || data.length < (synced ? 7 : 5)) return '';
  if (synced && (data[4] !== 2 || ![0,1].includes(data[5]))) return '';
  const wide = encoding === 1 || encoding === 2, terminator = wide ? 2 : 1;
  let charset = ['latin1','utf-16le','utf-16be','utf-8'][encoding];
  let at = synced ? 6 : 4;
  function textField(terminated) {
    const start = at;
    if (terminated) {
      while (at + terminator <= data.length && (data[at] || (wide && data[at + 1]))) at += terminator;
      if (at + terminator > data.length) return null;
    } else at = data.length;
    let bytes = data.subarray(start, at);
    if (terminated) at += terminator;
    if (encoding === 1 && bytes.length >= 2) {
      if (bytes[0] === 255 && bytes[1] === 254) charset = 'utf-16le';
      if (bytes[0] === 254 && bytes[1] === 255) charset = 'utf-16be';
    }
    return new TextDecoder(charset).decode(bytes).replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
  }
  if (textField(true) === null) return '';
  if (!synced) return textField(false);
  const lines = [];
  while (at < data.length) {
    const text = textField(true);
    if (text === null || at + 4 > data.length) break;
    const ms = uint(data, at, 4); at += 4;
    if (!text) continue;
    const time = '[' + String(Math.floor(ms / 60000)).padStart(2,'0') + ':' +
      String(Math.floor(ms / 1000) % 60).padStart(2,'0') + '.' + String(ms % 1000).padStart(3,'0') + ']';
    lines.push(time + text.replace(/\n+/g, ' '));
  }
  return lines.join('\n');
}

async function id3Lyrics(reader, base, limit) {
  const header = await reader.read(base, 10), version = header[3], flags = header[5], size = uint(header,6,4,true);
  if (id(header,0,3) !== 'ID3' || ![2,3,4].includes(version) || !size || size > MAX_TAG || size > limit - 10) return '';
  // Earlier tag-level unsynchronisation transforms the entire payload before frame headers are interpreted.
  const bodyAt = base + 10;
  let payloadLength = size, read = (at, count) => reader.read(bodyAt + at, count), at = 0;
  if (version < 4 && flags & 128) {
    if (size > MAX_LYRIC_FRAME) return '';
    const payload = removeUnsync(await read(0, size));
    payloadLength = payload.length; read = (at,count) => payload.subarray(at, at + count);
  }
  if (flags & 64) {
    if (version === 2) return '';
    const ext = uint(await read(0,4),0,4,version===4);
    if (!Number.isFinite(ext) || ext < 6 || ext > payloadLength) return '';
    at = version === 4 ? ext : ext + 4;
  }
  let plain = '', timed = '';
  const short = version === 2, headerSize = short ? 6 : 10;
  for (let i = 0; i < 1024 && at + headerSize <= payloadLength; i++) {
    const frame = await read(at, headerSize), name = id(frame,0,short?3:4);
    const length = uint(frame,short?3:4,short?3:4,version===4);
    if (!/^[A-Z0-9]{3,4}$/.test(name) || !length || at + headerSize + length > payloadLength) break;
    at += headerSize;
    if (length <= MAX_LYRIC_FRAME && ['USLT','SYLT','ULT','SLT'].includes(name)) {
      const format = frame[9] || 0;
      if (!(format & (version===3 ? 0xc0 : 0x0c))) {
        let bytes = await read(at, length);
        if (version === 4 && ((flags & 128) || (format & 2))) bytes = removeUnsync(bytes);
        const prefix = version===4 ? (format&64 ? 1 : 0) + (format&1 ? 4 : 0) : (format&32 ? 1 : 0);
        const synced = name.startsWith('S');
        const text = lyricStrings(bytes.subarray(prefix), synced);
        if (synced && text) return text;
        if (/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(text)) timed ||= text;
        else plain ||= text;
      }
    }
    at += length;
  }
  return timed || plain;
}

async function mp4Lyrics(reader, start, end, path = []) {
  for (let at = start, count = 0; at + 8 <= end && count < 2048; count++) {
    const head = await reader.read(at, 8);
    if (head.length < 8) break;
    let length = uint(head,0,4), headerSize = 8;
    const name = id(head,4,4);
    if (length === 1) {
      const ext = await reader.read(at + 8, 8);
      length = uint(ext,0,8); headerSize = 16;
    }
    if (length === 0) length = end - at;
    if (!Number.isSafeInteger(length) || length < headerSize || at + length > end) break;
    let content = at + headerSize;
    if (name === 'data' && path.at(-1) === '©lyr' && length - headerSize > 8 && length <= MAX_LYRIC_FRAME) {
      const data = await reader.read(content, length - headerSize);
      const kind = uint(data,0,4);
      if (kind===1 || kind===2) return new TextDecoder(kind===1?'utf-8':'utf-16be').decode(data.subarray(8)).replace(/\0/g,'').trim();
    }
    const next = { root: ['moov'], moov: ['udta','meta'], udta: ['meta'], meta: ['ilst'], ilst: ['©lyr'], '©lyr': ['data'] };
    if (next[path.at(-1) || 'root']?.includes(name) && name !== 'data') {
      if (name==='meta') content += 4;
      const text = await mp4Lyrics(reader,content,at+length,[...path,name]);
      if (text) return text;
    }
    at += length;
  }
  return '';
}

export async function readEmbeddedLyrics(source, options = {}) {
  try {
    const reader = readerFor(source, options);
    if (!reader) return '';
    const header = await reader.read(0,12);
    if (id(header,0,3) === 'ID3') return await id3Lyrics(reader,0,reader.size);
    if (id(header,4,4) === 'ftyp') return await mp4Lyrics(reader,0,reader.size);
    if (id(header,0,4) === 'RIFF' && id(header,8,4) === 'WAVE') {
      for (let at = 12, count = 0; at + 8 <= reader.size && count < 256; count++) {
        const chunk = await reader.read(at,8);
        if (chunk.length < 8) break;
        const type = id(chunk,0,4), size = new DataView(chunk.buffer,chunk.byteOffset).getUint32(4,true);
        if (at + 8 + size > reader.size) break;
        if (type.trim().toLowerCase() === 'id3') return await id3Lyrics(reader,at+8,size);
        at += 8 + size + (size % 2);
      }
    }
    return '';
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason || error;
    return '';
  }
}
