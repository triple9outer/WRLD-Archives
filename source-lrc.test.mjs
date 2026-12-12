import assert from 'node:assert/strict';
import test from 'node:test';
import ids from './juicewrldio-lrc-index.mjs';
import {importedSourceId,setSourceLrcLink,sourceLrcId,sourceLrcUrl,sourceLrcFilename} from './source-lrc.mjs';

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
