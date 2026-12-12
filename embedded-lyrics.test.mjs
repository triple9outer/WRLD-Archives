import test from 'node:test';
import assert from 'node:assert/strict';
import { readEmbeddedLyrics } from './embedded-lyrics.mjs';

const concat = (...bytes) => Buffer.concat(bytes.map(x => Buffer.isBuffer(x) ? x : Buffer.from(x)));
const int = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const sync = n => Buffer.from([(n>>21)&127,(n>>14)&127,(n>>7)&127,n&127]);
const frame = (name,data,v=3,flags=0) => concat(name,v===4?sync(data.length):int(data.length),[0,flags],data);
const id3 = (frames,v=3) => {const body=concat(...frames);return concat('ID3',[v,0,0],sync(body.length),body);};
const ascii = (text, enc=3) => concat([enc],'eng',[0],text);
const atom = (name,...args) => { const content=concat(...args);return concat(int(content.length+8),Buffer.from(name,'latin1'), content); };

test('synchronized millisecond ID3 lyrics win over plain lyrics, with numeric timing preserved', async () => {
  const timed=concat([3],'eng',[2,1,0],'Start',[0],int(1234),'Next line',[0],int(60807));
  const b=id3([frame('USLT',ascii('Unsynced')),frame('SYLT',timed)]);
  assert.equal(await readEmbeddedLyrics(new Blob([b])),'[00:01.234]Start\n[01:00.807]Next line');
});

test('decodes UTF16 descriptions, timestamped USLT, ID3 v2.2 and v2.4 prefixes and compressed frames',async()=>{
  const bom=Buffer.from([255,254]),utf=concat([1],'eng',bom,Buffer.from('note','utf16le'),[0,0],bom,Buffer.from('Élan\n夜','utf16le'));
  const withPrefix=frame('USLT',concat(int(utf.length),utf),4,1);
  assert.equal(await readEmbeddedLyrics(new Blob([id3([withPrefix],4)])),'Élan\n夜');
  assert.equal(await readEmbeddedLyrics(new Blob([id3([frame('USLT',ascii('plain')),frame('USLT',ascii('[00:15.00]Timestamp'))])])),'[00:15.00]Timestamp');
  const data=ascii('Older tag'),old=concat('ULT',int(data.length).subarray(1),data);
  assert.equal(await readEmbeddedLyrics(new Blob([id3([old],2)])),'Older tag');
  assert.equal(await readEmbeddedLyrics(new Blob([id3([frame('USLT',ascii('unreadable'),4,8)],4)])),'');
});

test('reads a public cloud recording in bounded ranges, skips large artwork and rejects unsafe sources', async()=>{
  const bytes=id3([frame('APIC',Buffer.alloc(6*1024*1024)),frame('USLT',ascii('After the art'))]);
  const origin='https://archive.test', ranges=[];
  const options={origin,fetchImpl:async(url,options)=>{
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
    const [,l,h]=/bytes=(\d+)-(\d+)/.exec(options.headers.Range);const start=Number(l),end=Math.min(Number(h),bytes.length-1);
    ranges.push([start,end]);return new Response(bytes.subarray(start,end+1),{status:206,headers:{'content-range':`bytes ${start}-${end}/${bytes.length}`,'content-length':String(end-start+1)}});
  }};
  assert.equal(await readEmbeddedLyrics('/api/cloud-audio?id=t',options),'After the art');
  assert.ok(ranges.length<=3 && ranges.reduce((sum,[a,b])=>sum+b-a+1,0)<10000);
  for(const src of ['https://other.test/api/cloud-audio?id=x','/api/cloud-audio?id=x&cover=y','/another?id=x']){
    assert.equal(await readEmbeddedLyrics(src,{origin,fetchImpl:assert.fail}),'');
  }
  let canceled=false;
  assert.equal(await readEmbeddedLyrics('/api/cloud-audio?id=x',{origin,fetchImpl:()=>new Response(new ReadableStream({cancel(){canceled=true}}))}), '');
  assert(canceled);
});

test('reads MP4 ilst lyrics and ID3-in-WAVE tags',async()=>{
  const value=Buffer.from('Album lyric ✓');
  const mp4=concat(atom('ftyp','M4A '),atom('mdat',Buffer.alloc(8192)),atom('moov',atom('udta',atom('meta',Buffer.alloc(4),atom('ilst',atom('©lyr',atom('data',int(1),int(0),value)))))));
  assert.equal(await readEmbeddedLyrics(new Blob([mp4])),'Album lyric ✓');
  const payload=id3([frame('USLT',ascii('Wave lyric'))]),len=Buffer.alloc(4);len.writeUInt32LE(payload.length);
  assert.equal(await readEmbeddedLyrics(new Blob([concat('RIFF',Buffer.alloc(4),'WAVE','id3 ',len,payload)])),'Wave lyric');
});

test('corrupt headers, media without lyrics and deliberate abort',async()=>{
  assert.equal(await readEmbeddedLyrics(new Blob([concat('ID3',[3,0,0],sync(12345),'bad')])),'');
  assert.equal(await readEmbeddedLyrics(new Blob(['no lyrics here'])),'');
  await assert.rejects(readEmbeddedLyrics(new Blob(['data']),{signal:AbortSignal.abort()}),{name:'AbortError'});
});
