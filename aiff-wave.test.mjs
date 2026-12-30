import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAIFF, waveBlob, waveHeader, waveRange, waveStream } from './aiff-wave.mjs';
import { onRequest } from './functions/api/cloud-audio.js';

function fixture({bits=24,channels=1,encoding,frames=2,pcm=[1,2,3,4,5,6],oversize=false}={}) {
  const commLength = encoding ? 24 : 18, soundAt=20+commLength, dataAt=soundAt+16;
  const src=Buffer.alloc(dataAt+pcm.length);
  src.write('FORM');src.writeUInt32BE(src.length-8,4);src.write(encoding?'AIFC':'AIFF',8);
  src.write('COMM',12);src.writeUInt32BE(commLength,16);src.writeUInt16BE(channels,20);
  src.writeUInt32BE(frames,22);src.writeUInt16BE(bits,26);
  src.writeUInt16BE(0x400e,28);src.writeUInt16BE(0xac44,30);
  if(encoding)src.write(encoding,38);
  src.write('SSND',soundAt);src.writeUInt32BE(oversize?0x7fffffff:8+pcm.length,soundAt+4);
  src.set(pcm,dataAt);return src;
}

test('PCM conversion preserves bytes for odd lengths and arbitrarily split stream chunks and ranges',async()=>{
  for(const cfg of [
    {bits:8,frames:3,pcm:[255,0,127],expected:[127,128,255,0]},
    {bits:16,channels:2,frames:1000000,oversize:true,pcm:[0,1,2,3,4,5,6,7,8],expected:[1,0,3,2,5,4,7,6]},
    {bits:24,pcm:[1,2,3,4,5,6],expected:[3,2,1,6,5,4]},
    {bits:32,encoding:'sowt',pcm:[1,2,3,4,5,6,7,8],expected:[1,2,3,4,5,6,7,8]}
  ]){
    const src=fixture(cfg),format=parseAIFF(src,src.length);
    const expected=Buffer.concat([waveHeader(format),Uint8Array.from(cfg.expected)]);
    const offline=await waveBlob(new Blob([src]));assert.equal(offline.type,'audio/wav');
    assert.deepEqual(Buffer.from(await offline.arrayBuffer()),expected);
    for(const [start,length] of [[0,2],[40,5],[44,1],[45,2],[46,1],[expected.length-1,1],[42,expected.length-42]]){
      const r=waveRange(format,start,length);
      const bytes=src.subarray(r.offset,r.offset+r.length);
      let i=0;const stream=new ReadableStream({pull(c){if(i<bytes.length)c.enqueue(Uint8Array.of(bytes[i++]));else c.close();}});
      const actual=Buffer.from(await new Response(waveStream(format,r,stream)).arrayBuffer());
      assert.deepEqual(actual,expected.subarray(start,start+length));
    }
  }
  const unsupported=fixture({encoding:'ima4'});assert.equal(parseAIFF(unsupported,unsupported.length),null);
});

test('playback is a byte-seekable WAV representation while the default stays original; stale/private range reads fail closed',async()=>{
  const src=fixture(),key='audio/test',format=parseAIFF(src,src.length);
  const item={size:src.length,etag:'abc',httpEtag:'"abc"',customMetadata:{visibility:'public',rightsCleared:'true'},
    httpMetadata:{contentType:'audio/aiff'}};
  let change,reads=0;
  const bucket={head:async()=>item,get:async(k,o)=>{
    assert.equal(k,key);
    if(o?.onlyIf)assert.equal(o.onlyIf.etagMatches,'abc');
    const obj={...item,body:new Blob([o?.range?src.slice(o.range.offset,o.range.offset+o.range.length):src]).stream()};
    if(change && (++reads===2))return change==='private'?{...obj,customMetadata:{}}:{...obj,httpEtag:'"rev2"'};
    return obj;
  }};
  const request=(extra='',headers={},method='GET')=>onRequest({env:{AUDIO_BUCKET:bucket},request:new Request(
    'https://wrld.test/api/cloud-audio?id=test'+extra,{headers,method})});
  const original=await request();assert.deepEqual(Buffer.from(await original.arrayBuffer()),src);
  const full=await request('&playback=1');assert.equal(full.status,200);assert.equal(full.headers.get('content-type'),'audio/wav');
  const expected=Buffer.from(await full.arrayBuffer());assert.equal(expected.length,format.waveSize);
  assert.deepEqual(expected.subarray(44),Buffer.from([3,2,1,6,5,4]));
  assert.notEqual(full.headers.get('etag'),item.httpEtag);
  const partial=await request('&playback=1',{Range:'bytes=45-48'});
  assert.equal(partial.status,206);assert.equal(partial.headers.get('content-range'),'bytes 45-48/50');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()),expected.subarray(45,49));
  assert.equal((await request('&playback=1',{Range:'bytes=80-'})).status,416);
  assert.equal((await request('&playback=1&audioEtag=stale')).status,412);
  const head=await request('&playback=1',{},'HEAD');assert.equal(head.headers.get('content-length'),'50');
  assert.equal((await head.arrayBuffer()).byteLength,0);
  for(const [mode,status] of [['private',404],['stale',412]]){change=mode;reads=0;
    assert.equal((await request('&playback=1',{Range:'bytes=44-49'})).status,status);}
});
