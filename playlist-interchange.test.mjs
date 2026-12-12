import test from 'node:test';
import assert from 'node:assert/strict';
import { playlistMatcher, trackPageUrl, readPlaylistFile, writePlaylistFile } from './playlist-interchange.mjs';
const songs=[{id:'local-a',sourceId:'42',title:'Day, One',version:'v1',altTitles:['First Day'],features:'Juice WRLD',album:'Disc A'}, {id:'local-b',sourceId:'43',title:'Day, One',version:'v2',altTitles:['First Day'],album:'Disc B'}, {id:'local-c',sourceId:'44',title:'=No "Filter"',album:'Disc C'}];

test('imports exact aliases and versions and declines ambiguous songs or stale IDs',()=>{
  const find=playlistMatcher(songs);
  assert.equal(find({title:'First Day (v2)'}),songs[1]);assert.equal(find({title:'First Day'}),null);
  assert.equal(find({title:'Day, One',album:'Disc A'}),songs[0]);assert.equal(find({sourceId:'42',version:'v2'}),null);
  assert.equal(find({sourceId:'missing',title:'First Day',version:'v1'}),null);
  assert.equal(find({title:'Juice WRLD - First Day (v1)'}),songs[0]);
  assert.deepEqual(readPlaylistFile('1. First Day (v2)\n2. Day, One (v1)').refs.map(find),[songs[1],songs[0]]);
});

test('spreadsheet and WRLD formats round-trip names, quotes, formula protection and order',()=>{
  const find=playlistMatcher(songs);
  for(const f of ['csv','tsv','json']){
    const content=writePlaylistFile('Mixed',songs,f), refs=readPlaylistFile(content,'Mixed.'+f).refs;
    assert.deepEqual(refs.map(find),songs);
    assert.equal(refs[2].title,songs[2].title);
    if(f!=='json')assert.match(content,/"'=No ""Filter"""/);
  }
  assert.throws(()=>readPlaylistFile('title,version\n"Broken','test.csv'),/incomplete/);
});

test('M3U8 includes only cloud entries; Extended M3U, local paths, aliases and song links import as metadata',()=>{
  const find=playlistMatcher(songs), publicUrl='https://wrld-archives.pages.dev/api/cloud-audio?id=42&audioEtag=%22test%22';
  const text=writePlaylistFile('Test',songs,'m3u8',t=>t.sourceId==='42'?publicUrl:'');
  assert.deepEqual(readPlaylistFile(text,'test.m3u8').refs.map(find),[songs[0]]);
  assert.ok(text.includes(publicUrl));assert.ok(!text.includes('local-a'));
  assert.deepEqual(readPlaylistFile('#EXTM3U\n#EXTINF:-1,Juice WRLD - First Day (v2)\nhttps://other.example/file.mp3\n/file/First Day (v1).mp3','Test.m3u').refs.map(find),[songs[1],songs[0]]);
  assert.deepEqual(readPlaylistFile(trackPageUrl(songs[1])).refs.map(find),[songs[1]]);
  assert.throws(()=>writePlaylistFile('Test',songs,'m3u8'),/public cloud audio/);
});

test('shared URLs carry public stable IDs, actual version and cloud revision only',()=>{
  const u=new URL(trackPageUrl(songs[1],{catalogId:'public123',etag:'"abcd"'}));
  assert.equal(u.searchParams.get('song'),'43');assert.equal(u.searchParams.get('recording'),'public123');assert.equal(u.searchParams.get('version'),'v2');assert.equal(u.searchParams.get('revision'),'"abcd"');
  assert.equal(trackPageUrl({id:'local-private',title:'Secret'}),'');
});
