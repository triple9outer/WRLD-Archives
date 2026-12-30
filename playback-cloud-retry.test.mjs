import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {nextLibraryTrack} from './library-tools.mjs';

const html = readFileSync(new URL('./index.html',import.meta.url),'utf8');
const retry = html.slice(html.indexOf('  function setCloudPlaybackMessage('),html.indexOf('  function play(t,fileUrl'));
const item = {catalogId:'recording',etag:'revision'};
const source = {trackId:'public-cloud-recording',kind:'cloud',sourceId:item.catalogId,revision:item.etag};
const stream = 'https://archive.test/api/cloud-audio?id=recording&audioEtag=revision';

function fixture({saved=false, online=true, current=item}={}) {
  const events = [], elements = new Map();
  const media = {
    error:{code:2}, paused:true, src:saved ? 'blob:saved' : stream, currentTime:13.5,
    getAttribute() {return this.src;},
    load() {events.push('load'); this.error=null; this.currentTime=0;},
    play() {events.push('play'); this.paused=false; return Promise.resolve();}
  };
  const state = {
    currentPlayingTrack:()=>({id:source.trackId,title:'Track'}), audioElement:media,
    activeAudioFile:saved ? {} : null, currentObjectUrl:saved ? 'blob:saved' : '',
    resumeSource:()=>source, navigator:{onLine:online}, playbackRequest:7, publicCatalogLive:true,
    cloudAudioByKey:new Map(current ? [['catalog:recording',current]] : []),
    cloudItemAudioUrl:recording=>recording===item ? stream : '', onGitHubMirror:true,
    URL:{revokeObjectURL:url=>events.push('release '+url)},
    resumeHistory:{detach(){events.push('detach');},attach(deck,ref,time){
      assert.equal(deck,media);assert.equal(ref,source);events.push('resume at '+time);
    }},
    document:{querySelector:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);}},
    displayArtists:()=>'Artist',syncDesktopStage(){},cloudPlaybackMessage:''
  };
  const controls = runInNewContext(retry+'\n({resumeCurrentAudio,cloudMediaFailed,setCloudPlaybackMessage})',state);
  return {media,state,events,...controls};
}

test('retry reloads a failed public resource on the same deck and preserves its position',async()=>{
  const player=fixture();
  player.cloudMediaFailed(player.media);
  assert.match(player.state.cloudPlaybackMessage,/Play to retry/);
  await player.resumeCurrentAudio();
  assert.equal(player.media.src,stream);
  assert.deepEqual(player.events,['detach','load','resume at 13.5','play']);
  player.setCloudPlaybackMessage('');
  assert.equal(player.state.document.querySelector('#nowArtist').textContent,'Artist');
});

test('failed saved copy can stream the same revision and releases its blob URL',async()=>{
  const {state,media,events,resumeCurrentAudio}=fixture({saved:true});
  await resumeCurrentAudio();
  assert.equal(media.src,stream);
  assert.equal(media.crossOrigin,'anonymous');
  assert.equal(state.activeAudioFile,null);
  assert.equal(state.currentObjectUrl,'');
  assert.deepEqual(events,['detach','release blob:saved','load','resume at 13.5','play']);
});

test('retry keeps revoked, replaced and offline recordings from starting an unrelated stream',async()=>{
  for (const opts of [{current:null},{current:{...item,etag:'new'}},{online:false}]) {
    const {state,media,events,resumeCurrentAudio}=fixture({...opts,saved:true});
    await resumeCurrentAudio();
    assert.deepEqual(events,[]);
    assert.equal(media.src,'blob:saved');
    assert.match(state.cloudPlaybackMessage,/changed or was removed|offline/);
  }
});

test('pause/resume and ordinary drive playback keep their native behavior',async()=>{
  const p=fixture();
  p.media.error=null;
  await p.resumeCurrentAudio();
  p.media.error={code:4};
  p.state.resumeSource=()=>({kind:'file'});
  p.cloudMediaFailed(p.media);
  await p.resumeCurrentAudio();
  assert.deepEqual(p.events,['play','play']);
  assert.equal(p.state.cloudPlaybackMessage,'');
});

test('Next on a public-only item walks public editions exactly once and stops at the end',()=>{
  const method=html.slice(html.indexOf('  function nextPlayableLibraryTrack()'),html.indexOf('  function playNext()'));
  const other={catalogId:'recording-2',etag:'r2'};
  const state={
    currentTrackId:source.trackId,nextLibraryTrack,shuffleEnabled:false,tracks:[{id:'local'}],
    canPlayTrack:()=>true,
    playbackTrackForCloud:(rec,options)=>{assert.equal(options.cloudOnly,true);return{id:'public-cloud-'+rec.catalogId};},
    cloudAudioByKey:new Map([['catalog:recording',item],['name:track',item],['catalog:recording-2',other]])
  };
  const next=runInNewContext(method+'\nnextPlayableLibraryTrack',state);
  assert.equal(next().id,'public-cloud-recording-2');
  state.currentTrackId='public-cloud-recording-2';
  assert.equal(next(),null);
  state.currentTrackId='';
  assert.equal(next().id,'local');
});
