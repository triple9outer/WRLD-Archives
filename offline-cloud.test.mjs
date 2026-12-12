import test from 'node:test';
import assert from 'node:assert/strict';
import {offlinePlan, fetchOfflineRecording, availableOfflineBytes, formatOfflineBytes, sameRecording, savedOriginalFor} from './offline-cloud.mjs';
import {createHash} from 'node:crypto';
const item = {catalogId:'song-37',etag:'"one"',size:5,publicLyricsKind:'timed',publicLyricsRevision:'A'};
const saved = new Map([[item.catalogId,{item,lyrics:{text:'fixture'}}]]);
test('an explicit selection downloads each exact recording once and sizes only the missing audio',()=>{
  assert.deepEqual(offlinePlan([item,item,{...item,size:undefined}],new Map()),{pending:[{item,needAudio:true}],bytes:5});
  assert.deepEqual(offlinePlan([item],saved),{pending:[],bytes:0});
  const changed={...item,publicLyricsRevision:'B'};
  assert.deepEqual(offlinePlan([changed],saved),{pending:[{item:changed,needAudio:false}],bytes:0});
  assert.equal(offlinePlan([{...item,etag:'replacement'}],saved).bytes,5);
  assert.equal(sameRecording(item,{...item,size:6}),false);
  assert.equal(availableOfflineBytes({usage:14,quota:128}),114);
  assert.equal(availableOfflineBytes({}),null);
  assert.equal(formatOfflineBytes(2048),'2 KiB');
});
test('downloads only whole, correct-version public bytes and the rights-cleared sidecar',async()=>{
  const urls=[];
  const response=async url=>{
    urls.push(url);
    return url.searchParams.has('lyrics') ? Response.json({format:'lrc',text:'[00:00]Fixture',revision:'A',provenance:'automatic-timing'}) :
      new Response('audio',{headers:{etag:'"one"'}});
  };
  const got=await fetchOfflineRecording('https://example.test/api/cloud-audio',item,true,null,response);
  assert.equal(got.blob.size,5);assert.equal(got.lyrics.provenance,'automatic-timing');
  assert.ok(urls.every(u=>u.origin==='https://example.test' && u.searchParams.get('audioEtag')===item.etag));
  urls.length=0;
  const captions=await fetchOfflineRecording('https://example.test/api/cloud-audio',item,false,null,response);
  assert.equal(captions.blob,null);assert.equal(urls.length,1);assert.equal(urls[0].searchParams.get('lyrics'),item.catalogId);
  for(const response of [new Response('x',{status:206}),new Response('a'),new Response('audio',{headers:{etag:'"other"'}}),new Response(null,{status:404})]){
    await assert.rejects(fetchOfflineRecording('https://example.test/api/cloud-audio',{...item,publicLyricsKind:''},true,null,()=>response));
  }
  await assert.rejects(fetchOfflineRecording('https://example.test/api/cloud-audio',item,true,null,()=>Response.json({text:'old',format:'lrc',revision:'B'})),/changed/);
  await assert.rejects(fetchOfflineRecording('https://example.test/api/cloud-audio',item,true,AbortSignal.abort(),response),{name:'AbortError'});
});

test('a new original lyric attachment updates a saved recording without downloading its audio again',async()=>{
  const raw='[00:01.20]Line one\r\n[00:02.00]Line two\r\n';
  const sha256=createHash('sha256').update(raw).digest('hex');
  const next={...item,originalLrcId:'song-v2',originalLrcSha256:sha256};
  assert.deepEqual(offlinePlan([next],saved),{pending:[{item:next,needAudio:false}],bytes:0});
  const get=async(url,options)=>{
    assert.equal(options.credentials,'omit');
    assert.equal(url.searchParams.get('audioEtag'),next.etag);
    if (url.searchParams.get('originalLrc')===item.catalogId) return new Response(raw,{headers:{etag:'W/"compressed"'}});
    assert.equal(url.searchParams.get('lyrics'),item.catalogId);
    return Response.json({format:'txt',text:'Personal captions',revision:'A'});
  };
  const download=await fetchOfflineRecording('https://example.test/api/cloud-audio',next,false,null,get);
  assert.equal(download.blob,null);
  const record={item:next,...download};
  assert.equal(savedOriginalFor(record,next).text,raw);
  assert.equal(savedOriginalFor(record,{...next,etag:'changed'}),null);
  assert.equal(savedOriginalFor(record,item),null);
  assert.deepEqual(offlinePlan([next],new Map([[next.catalogId,record]])).pending,[]);
  await assert.rejects(fetchOfflineRecording('https://example.test/api/cloud-audio',{...next,originalLrcSha256:'invalid'},false,null,get),/changed/);
});
