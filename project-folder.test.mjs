import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { archiveFileLocation,archiveSidecars,isArchiveMetadata,addArchiveLocation } from './project-folder.mjs';
import { filterCatalogTracks } from './catalog.mjs';
import { matchLocalAudioFile,hasLocalAudioEdition } from './local-audio-match.mjs';

const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to));
const fixtureFile=path=>({name:path.split('/').at(-1),relativePath:path,size:12});
test('project folder imports link exact audio, co-located lyrics and album covers, preserving copies and session identity',async()=>{
  const tracks=[{id:'single',title:'Night',version:'',status:'released',album:'Single',hasAudio:false}];
  const audio=new Map(),lyrics=new Map(),handleMap=new Map();
  const main=fixtureFile('Music/999/Released/01 - Night.mp3');
  const timing=fixtureFile('Music/999/Released/01 - Night.lrc');
  const files=[main,timing,fixtureFile('Music/999/Other copies/01 - Night.mp3'),fixtureFile('Music/999/cover.jpg'),
    fixtureFile('Music/999/Leaked/04 - Night Longer.mp3'),fixtureFile('Music/999/Studio sessions/03 - Moon/Audio Files/Tk.01.wav'),
    fixtureFile('Music/999/Info only/Absent.txt'),fixtureFile('Music/README.txt'),
    fixtureFile('Music/Other/Leaked/01 - Night.lrc')];
  for (const file of files) handleMap.set(file,{getFile:async()=>file});
  const state={tracks,hasLocalAudioEdition,matchLocalAudioFile,archiveSidecars,isArchiveMetadata,addArchiveLocation,
    setTimeout,readAudio:async key=>audio.get(key),audioExt:/\.(?:mp3|wav)$/i,imageExt:/\.jpg$/i,
    decodedFileName:String,localDriveFileKey:name=>name.toLowerCase(),normName:name=>name.toLowerCase(),
    makeLocalDriveTrack:name=>({id:'local-'+tracks.length,title:name,status:'local',album:''}),
    storeAudio:async(key,file)=>audio.set(key,file),storeAudioHandle:async(key,handle)=>audio.set(key,await handle.getFile()),
    matchCoverTrack:()=>null,matchCoverAlbum:()=>'',storeLyrics:async(key,file)=>lyrics.set(key,file),
    optimizeCover:async f=>f,extractEmbeddedCover:async()=>null,resetCoverUrlCache(){},save(){},captionSession:null,
    importedSourceId:()=>null,fingerprintAudioBlob:async f=>f.relativePath,matchAudioFile:()=>null};
  const entry=vm.runInNewContext(source('  async function importLyricsFiles(', '  async function attachAudioFiles(')
    +source('  async function resolveFolderAudio(', '  function matchCoverTrack(')+'\nattachDeviceFiles',state);
  const result=await entry(files,()=>{},handleMap);
  assert.equal(result.audio,4);
  assert.equal(result.localAdded,3);
  assert.equal(result.ignored,2);
  assert.equal(result.albumCovers,1);
  assert.equal(result.unmatchedLyrics,1);
  assert.equal(result.lyricsAdded,1);
  assert.equal(lyrics.get('single'),timing);
  assert.equal(audio.get('single'),main);
  assert.equal(audio.get('cover-album:999').name,'cover.jpg');
  assert.ok(tracks.some(t=>t.title==='Moon · Tk.01'));
  assert.deepEqual(filterCatalogTracks(tracks,{album:'999'}),[]);
  assert.equal(filterCatalogTracks(tracks,{query:'999'}).length,4);
  const replay=await entry(files,()=>{},handleMap);
  assert.equal(replay.localAdded,0);
  assert.equal(replay.existingLyrics,1);
});
test('unnumbered titles and non-archive folders retain their identities',()=>{
  assert.equal(archiveFileLocation('Music/Artist/Song.mp3'),null);
  assert.equal(archiveFileLocation('999/Released/734.mp3').title,'734');
  assert.equal(archiveFileLocation('999/Released/01 - Lost (v2).mp3').title,'Lost (v2)');
  assert.equal(matchLocalAudioFile('Song',[{title:'Song (feat. Guest)',status:'released'}],String,true),null);
});
