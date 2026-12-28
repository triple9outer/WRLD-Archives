import assert from 'node:assert/strict';
import test from 'node:test';
import {crc32, deflateRawSync} from 'node:zlib';
import './archive-zip.js';
const {read} = globalThis.WRLDArchiveZip;

// Small independent fixtures. A real archive may store its sizes in a data descriptor.
function zip(entries, comment = '') {
  const local = [], central = [];
  let offset = 0;
  for (const {path, text = '', method = 0, descriptor = false, flags = 0, attrs = 0} of entries) {
    const name = Buffer.from(path), data = Buffer.from(text);
    const packed = method === 8 ? deflateRawSync(data) : data;
    const l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4);
    l.writeUInt16LE(0x800 | flags | (descriptor ? 8 : 0), 6); l.writeUInt16LE(method, 8);
    l.writeUInt16LE(name.length, 26);
    const sizes = Buffer.alloc(12);
    sizes.writeUInt32LE(crc32(data)); sizes.writeUInt32LE(packed.length, 4); sizes.writeUInt32LE(data.length, 8);
    if (!descriptor) sizes.copy(l, 14);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(0x314, 4);
    l.copy(c, 6, 4, 14); sizes.copy(c, 16); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(attrs, 38); c.writeUInt32LE(offset, 42);
    local.push(l, name, packed); central.push(c, name);
    offset += l.length + name.length + packed.length;
    if (descriptor) { local.push(sizes); offset += sizes.length; }
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...local, cd, end, Buffer.from(comment)]);
}
test('stored and compressed recordings keep original bytes and relative names', async () => {
  const contents = Buffer.from([0, 1, 255, 19, 233, 72]);
  const lyrics = '[00:02.00]My example line';
  const entries = [
    {path:'./songs/Démo (v2).mp3', text: contents},
    {path:'Lyrics/Démo (v2).lrc', text: lyrics, method:8, descriptor:true},
    {path:'duplicate/Démo (v2).mp3', text:'different'},
    {path:'songs/__MACOSX/ignored.mp3'}, {path:'.assets/hidden.mp3'}, {path:'x/._junk.lrc'},
    {path:'README.md'}, {path:'symlink.mp3', attrs:0xa1ff0000}, {path:'assets/'}
  ];
  const result = await read(new Blob([zip(entries, 'archive note')]));
  assert.equal(result.length, 3);
  assert.equal(result[0].name, 'Démo (v2).mp3'); assert.equal(result[0].type, 'audio/mpeg');
  assert.deepEqual(Buffer.from(await result[0].arrayBuffer()), contents);
  assert.equal(result[1].relativePath, entries[1].path); assert.equal(await result[1].text(), lyrics);
  assert.equal(result[2].name, result[0].name); assert.equal(await result[2].text(), 'different');
});
test('unsafe names, non-standard compression and encryption abort before import', async () => {
  for (const path of ['../x.mp3','Music/../x.lrc','/x.mp3','C:\\bad.wav','x\u0000.mp3']) {
    await assert.rejects(read(new Blob([zip([{path}])])), /invalid file path/);
  }
  for (const option of [{method:99},{flags:1}]) {
    await assert.rejects(read(new Blob([zip([{path:'sound.wav', ...option}])])), /ZIP32/);
  }
});
test('size, integrity, names, offsets, and incomplete archives are checked', async () => {
  const original = zip([{path:'sample.wav',text:'sample bytes'}]);
  const cd = original.indexOf(Buffer.from([0x50,0x4b,1,2]));
  const mutations = [
    b=>{b[40] ^= 1;}, b=>{b[30] ^= 1;}, b=>{b.writeUInt32LE(b.length,cd+42);},
    b=>{b.writeUInt32LE(0xffffff00,cd+20);}, b=>{b.writeUInt32LE(12,cd+42);},
    b=>{b[b.length-1] ^= 1;}
  ];
  for (const mutate of mutations) {
    const b = Buffer.from(original); mutate(b);
    await assert.rejects(read(new Blob([b])), /damaged/);
  }
  const sizeTooLarge = {size:2**30+1};
  await assert.rejects(read(sizeTooLarge), /Split your collection/);
  assert.deepEqual(await read(new Blob([zip([])])), []);
});
test('deflated stream exceeding its declared output size is rejected', async () => {
  const b=zip([{path:'timing.lrc',text:'example text'.repeat(300),method:8,descriptor:true}]);
  const cd=b.indexOf(Buffer.from([0x50,0x4b,1,2]));
  b.writeUInt32LE(1,cd+24);
  await assert.rejects(read(new Blob([b])), /Could not read/);
});
test('multiple ZIPs preserve each recording name, origin and cumulative progress', async () => {
  const files = [
    new File([zip([{path:'Music/My demo v1.mp3', text:'first'}])], 'one.zip'),
    new File([zip([{path:'Lyrics/My demo v1.lrc', text:'example text', method:8}])], 'two.zip')
  ];
  const progress = [];
  const result = await globalThis.WRLDArchiveZip.readMany(files, (...args) => progress.push(args));
  assert.deepEqual(result.map(f => f.relativePath), ['Music/My demo v1.mp3', 'Lyrics/My demo v1.lrc']);
  assert.deepEqual(progress.at(-1), [2, 2, 'two.zip']);
  assert.deepEqual(await Promise.all(result.map(f => f.text())), ['first','example text']);
});
test('validates both packed and expanded limits for the entire selection before extraction', async () => {
  const {readMany, limits} = globalThis.WRLDArchiveZip;
  const tooMuchInput = Array.from({length:5}, () => ({size:limits.archiveBytes}));
  await assert.rejects(readMany(tooMuchInput), /up to 4 GB/);
  const small = zip([{path:'lyrics.lrc',text:'A',method:8,descriptor:true}]);
  const centralOffset = small.readUInt32LE(small.length-6);
  small.writeUInt32LE(limits.archiveBytes,centralOffset+24);
  const four = Array.from({length:4}, () => new Blob([small]));
  const progress = [];
  await assert.rejects(readMany([...four, ...four], () => progress.push(true)), /up to 4 GB/);
  assert.deepEqual(progress, []);
});
