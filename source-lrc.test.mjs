import assert from 'node:assert/strict';
import test from 'node:test';
import ids from './juicewrldio-lrc-index.mjs';
import {readSourceLrcAttachment,importedSourceId,setSourceLrcLink,sourceLrcId,sourceLrcUrl,sourceLrcFilename} from './source-lrc.mjs';

const id=ids[0],page='https://juicewrld.io/song/'+id, url='https://juicewrld.io/api/v1/songs/'+id+'/lyrics?format=lrc';

test('only a validated source version exposes its original file; matched words alone do not',()=>{
  assert.ok(id);
  assert.equal(sourceLrcId(page),id);
  assert.equal(sourceLrcUrl({page}),url);
  for(const other of [page+'/another',page+'?version=2',page.replace('juicewrld.io','example.com'),page.replace('/song/','/versions/'),'https://juicewrld.io/song/not_an_audited_id']) {
    assert.equal(sourceLrcUrl({page:other}),'');
  }
  assert.equal(sourceLrcUrl({page,textOnly:true}),'');
  assert.equal(sourceLrcUrl(null),'');
});

test('file imports distinguish exact source IDs from user files, bad IDs and malformed path fragments',()=>{
  assert.equal(importedSourceId('Any alternate file title -- '+id+'.lrc'),id);
  assert.equal(importedSourceId('High Tide -- unknown-version.lrc'),'');
  assert.equal(importedSourceId('High Tide -- unknown-version.MP3'),null);
  assert.equal(importedSourceId('High Tide.lrc'),null);
});

test('switching editions clears the old file and direct-download fallback',()=>{
  const anchor={dataset:{},removeAttribute(name){delete this[name]}};
  setSourceLrcLink(anchor,{page},'Test');
  assert.equal(anchor.href,url);assert.equal(anchor.hidden,false);
  anchor.dataset.direct='true';
  setSourceLrcLink(anchor,{page,textOnly:true},'Other');
  assert.equal(anchor.href,undefined);assert.equal(anchor.hidden,true);
  assert.equal(anchor.dataset.direct,undefined);assert.equal(anchor.dataset.sourceLrc,undefined);
});


test('long Unicode and reserved filename characters cannot truncate the provider ID suffix',()=>{
  const file=sourceLrcFilename('Long / '+ '🎵'.repeat(120) + ' ?: ',id);
  assert.ok(new TextEncoder().encode(file).length<=235);
  assert.equal(importedSourceId(file),id);
  assert.doesNotMatch(file,/[/:*?"<>|\\]/u);
  assert.equal(sourceLrcFilename('',id),'Song -- '+id+'.lrc');
});

test('an attached recording returns its original timestamped words, or plain words for a text-only source',async()=>{
  const controller=new AbortController();
  const raw='[ti:Test]\n[00:02.11]First fixture line\n[00:03.50]Second fixture line';
  const fetchFile=async(input,options)=>{
    assert.equal(input,url);assert.equal(options.signal,controller.signal);
    assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
    return new Response(raw);
  };
  const original=await readSourceLrcAttachment({page},controller.signal,fetchFile);
  assert.equal(original.text,raw);assert.equal(original.timed,true);assert.equal(original.page,page);
  assert.equal(original.plain,'First fixture line\nSecond fixture line');
  const words=await readSourceLrcAttachment({page,textOnly:true},controller.signal,fetchFile);
  assert.equal(words.text,original.plain);assert.equal(words.timed,false);
});
test('failed, cancelled, unknown and non-LRC responses can fall back to another provider',async()=>{
  for(const response of [
    new Response('oops',{status:404}),new Response('[00:00.00]'),new Response('Plain words'),
    new Response('[00:12.0]Fake',{headers:{'content-type':'text/html'}})
  ]) assert.equal(await readSourceLrcAttachment({page},undefined,async()=>response),null);
  let attempts=0;const fetchFile=async()=>{attempts++;throw Error('Offline')};
  assert.equal(await readSourceLrcAttachment({page:'https://example.com'},undefined,fetchFile),null);
  assert.equal(await readSourceLrcAttachment({page},AbortSignal.abort(),fetchFile),null);
  assert.equal(attempts,0);
  assert.equal(await readSourceLrcAttachment({page},undefined,fetchFile),null);
  assert.equal(attempts,1);
});
