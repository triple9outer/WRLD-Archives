/* Read local ZIP32 collections without loading the entire archive into memory. */
(() => {
  'use strict';
  const GiB = 1024 ** 3;
  const limits = Object.freeze({archiveBytes: GiB, selectionBytes: 4 * GiB});
  const maxEntries = 20000;
  const maxDirectoryBytes = 16 * 1024 ** 2;
  const types = new Map(Object.entries({
    mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', flac: 'audio/flac',
    wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
    aif: 'audio/aiff', aiff: 'audio/aiff', alac: 'audio/mp4',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    webp: 'image/webp', avif: 'image/avif', lrc: 'text/plain', txt: 'text/plain'
  }));
  const utf8 = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
  const table = Uint32Array.from({length: 256}, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    return value >>> 0;
  });
  const invalid = () => new Error('This ZIP is incomplete or damaged. Export the folder again and retry.');
  const tooLarge = () => new Error('Split your collection into ZIP files of 1 GB or less before importing.');
  const ordinaryZip = () => new Error('Use a single, unencrypted ZIP32 file with Store or Deflate compression.');
  const word = (view, offset) => view.getUint16(offset, true);
  const dword = (view, offset) => view.getUint32(offset, true);
  const viewAt = async (blob, start, length) => new DataView(await blob.slice(start, start + length).arrayBuffer());

  function decodeName(bytes) {
    let raw;
    try { raw = utf8.decode(bytes); }
    catch { throw new Error('This ZIP uses an unsupported filename encoding. Export it with UTF-8 filenames.'); }
    const name = raw.replaceAll('\\', '/');
    if (!name || name.length > 4096 || /^[A-Za-z]:|^\/|[\u0000-\u001f]/.test(name) || name.split('/').includes('..')) {
      throw new Error('This ZIP contains an invalid file path. Recreate the ZIP from your music folder.');
    }
    return name;
  }

  async function readDirectory(archive) {
    if (archive.size < 22) throw invalid();
    if (archive.size > limits.archiveBytes) throw tooLarge();
    const start = Math.max(0, archive.size - 65557);
    const tail = await viewAt(archive, start, archive.size - start);
    let end = tail.byteLength - 22;
    while (end >= 0 && (dword(tail, end) !== 0x06054b50 || end + 22 + word(tail, end + 20) !== tail.byteLength)) end--;
    if (end < 0) throw invalid();
    const count = word(tail, end + 10);
    if (count === 0xffff || word(tail, end + 4) || word(tail, end + 6) || word(tail, end + 8) !== count) throw ordinaryZip();
    const size = dword(tail, end + 12);
    const offset = dword(tail, end + 16);
    if (size === 0xffffffff || offset === 0xffffffff) throw ordinaryZip();
    if (size + offset !== start + end) throw invalid();
    if (count > maxEntries || size > maxDirectoryBytes) throw new Error('This ZIP has too many entries. Split it into smaller folders and retry.');
    const view = await viewAt(archive, offset, size);
    const entries = [];
    let cursor = 0;
    let expandedSize = 0;
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > size || dword(view, cursor) !== 0x02014b50) throw invalid();
      const nameLength = word(view, cursor + 28);
      const next = cursor + 46 + nameLength + word(view, cursor + 30) + word(view, cursor + 32);
      if (next > size || !nameLength) throw invalid();
      const path = decodeName(new Uint8Array(view.buffer, cursor + 46, nameLength));
      const compressed = dword(view, cursor + 20);
      const expanded = dword(view, cursor + 24);
      const local = dword(view, cursor + 42);
      if (word(view, cursor + 34) || [compressed, expanded, local].includes(0xffffffff)) throw ordinaryZip();
      if (local + 30 + compressed > offset) throw invalid();
      const parts = path.split('/').filter(part => part && part !== '.');
      const name = parts.at(-1) || '';
      const extension = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
      const type = types.get(extension);
      const attributes = dword(view, cursor + 38);
      const unixType = (attributes >>> 28) & 15;
      const isSpecial = (view.getUint8(cursor + 5) === 3 && unixType && unixType !== 8) || (attributes & 16);
      if (type && !path.endsWith('/') && !isSpecial && !parts.some(part => part === '__MACOSX' || part.startsWith('.'))) {
        const flags = word(view, cursor + 8);
        const method = word(view, cursor + 10);
        if ((flags & ~0x080e) || (method !== 0 && method !== 8)) throw ordinaryZip();
        if (method === 0 && compressed !== expanded) throw invalid();
        expandedSize += expanded;
        if (expandedSize > limits.archiveBytes) throw tooLarge();
        const time = word(view, cursor + 12);
        const date = word(view, cursor + 14);
        const modified = Date.UTC(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2);
        entries.push({path, name, type, flags, method, compressed, expanded, local, modified, crc: dword(view, cursor + 16)});
      }
      cursor = next;
    }
    if (cursor !== size) throw invalid();
    return {offset, entries, expandedSize};
  }

  async function extract(archive, entry, directoryOffset) {
    const {local, name, flags, method, compressed, expanded, crc} = entry;
    const header = await viewAt(archive, local, 30);
    if (dword(header, 0) !== 0x04034b50 || word(header, 6) !== flags || word(header, 8) !== method) throw invalid();
    if (!(flags & 8) && (dword(header, 14) !== crc || dword(header, 18) !== compressed || dword(header, 22) !== expanded)) throw invalid();
    const nameLength = word(header, 26);
    const start = local + 30 + nameLength + word(header, 28);
    if (!nameLength || start + compressed > directoryOffset) throw invalid();
    const localName = new Uint8Array(await archive.slice(local + 30, local + 30 + nameLength).arrayBuffer());
    if (decodeName(localName) !== entry.path) throw invalid();
    const data = archive.slice(start, start + compressed);
    let stream = data.stream();
    if (method === 8) {
      try { stream = stream.pipeThrough(new DecompressionStream('deflate-raw')); }
      catch { throw new Error('This browser cannot open compressed ZIPs. Use Store compression or select your music folder directly.'); }
    }
    let length = 0;
    let checksum = 0xffffffff;
    function check(chunk) {
      length += chunk.byteLength;
      if (length > expanded) throw invalid();
      for (let i = 0; i < chunk.length; i++) checksum = table[(checksum ^ chunk[i]) & 255] ^ (checksum >>> 8);
    }
    // Stored entries remain slices of the original file. Only deflated entries need a new Blob.
    let content = data;
    try {
      if (method === 8) {
        const checked = new TransformStream({transform(chunk, controller) { check(chunk); controller.enqueue(chunk); }});
        content = await new Response(stream.pipeThrough(checked)).blob();
      } else {
        await stream.pipeTo(new WritableStream({write: check}));
      }
    } catch { throw new Error('Could not read “' + name + '” from the ZIP. Export the folder again and retry.'); }
    if (length !== expanded || ((checksum ^ 0xffffffff) >>> 0) !== crc) throw invalid();
    const file = new File([content], name, {type: entry.type, lastModified: entry.modified});
    Object.defineProperty(file, 'relativePath', {value: entry.path});
    return file;
  }

  async function readMany(archives, onProgress = () => {}) {
    if (archives.reduce((sum, archive) => sum + archive.size, 0) > limits.selectionBytes) {
      throw new Error('Choose up to 4 GB of ZIP files at a time.');
    }
    const directories = [];
    let totalBytes = 0;
    let totalEntries = 0;
    for (const archive of archives) {
      const directory = await readDirectory(archive);
      totalBytes += directory.expandedSize;
      totalEntries += directory.entries.length;
      if (totalBytes > limits.selectionBytes) throw new Error('Choose ZIP files containing up to 4 GB of media at a time.');
      if (totalEntries > maxEntries) throw new Error('Choose fewer ZIP files at a time. A selection can contain up to 20,000 files.');
      directories.push({archive, directory});
    }
    const files = [];
    for (const {archive, directory} of directories) {
      onProgress(files.length, totalEntries, archive.name);
      for (const entry of directory.entries) {
        files.push(await extract(archive, entry, directory.offset));
        onProgress(files.length, totalEntries, archive.name);
      }
    }
    return files;
  }
  async function read(archive) {
    return readMany([archive]);
  }
  globalThis.WRLDArchiveZip = Object.freeze({read, readMany, limits});
})();
