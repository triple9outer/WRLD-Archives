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

function automatic({offline=false,read,hash='a'.repeat(64)}={}) {
  const p=fixture({online:!offline,current:{...item,fingerprint:'a'.repeat(64),size:3000}});
  p.state.currentPlayingTrack=()=>({id:'linked',title:'Linked track'});
  p.state.cloudItemAudioUrl=()=>stream;
  p.state.readAudio=read || (async()=>null);
  p.state.fingerprintAudioBlob=async()=>hash;
  p.state.localPlaybackBlob=async file=>file;
  p.state.URL.createObjectURL=()=> 'blob:verified';
  p.state.play=(track,url,position)=>p.events.push([track.id,url,position]);
  const run=runInNewContext('cloudRescue={request:playbackRequest,track:{id:"linked",hasAudio:true},url:audioElement.src,startAt:8};cloudMediaFailed',p.state);
  return {...p,run};
}
const settled=()=>new Promise(resolve=>setImmediate(resolve));

test('one automatic retry handles duplicate errors, preserves position and cannot loop',async()=>{
  const p=automatic();
  p.run(p.media);p.run(p.media);await settled();
  assert.deepEqual(p.events,['detach','load','resume at 13.5','play']);
  p.media.error={code:2};p.media.paused=true;p.run(p.media);await settled();
  assert.equal(p.events.filter(x=>x==='load').length,1);
  assert.match(p.state.cloudPlaybackMessage,/Play to retry/);
});
test('with no network, a byte-identical linked copy can resume without a permission prompt',async()=>{
  const calls=[];
  const p=automatic({offline:true,read:async(id,allowPrompt)=>{calls.push([id,allowPrompt]);return {size:3000}}});
  p.media.currentTime=0;
  p.run(p.media);await settled();
  assert.deepEqual(calls,[['linked',false]]);
  assert.deepEqual(p.events,[['linked','blob:verified',8]]);
});
test('other takes, revoked editions and changes during local lookup never replace playback',async()=>{
  for(const mode of ['wrong','changed','removed','new selection']){
    let resolve;
    const p=automatic({offline:true,hash:(mode==='wrong'?'b':'a').repeat(64),read:()=>new Promise(r=>{resolve=r})});
    p.run(p.media);
    if(mode==='changed')p.state.cloudAudioByKey.set('catalog:recording',{...item,etag:'replacement'});
    if(mode==='removed')p.state.cloudAudioByKey.clear();
    if(mode==='new selection')p.state.playbackRequest++;
    resolve({size:3000});await settled();
    assert.deepEqual(p.events,[],mode);
  }
});

function bufferingPlayer(options) {
  const p = automatic(options);
  const listeners = new EventTarget(), timers = new Set();
  const emit = name => listeners.dispatchEvent(new Event(name));
  Object.assign(p.media, {
    error:null, paused:false, readyState:2,
    addEventListener:listeners.addEventListener.bind(listeners),
    pause() { this.paused=true; emit('pause'); }
  });
  Object.assign(p.state, {
    setTimeout(fn,ms) { assert.equal(ms,15000); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  });
  runInNewContext('watchCloudBuffering(audioElement)',p.state);
  const expire = () => {
    for (const fn of [...timers]) { timers.delete(fn); fn(); }
  };
  return {...p,emit,expire,timers};
}

test('a silent stall reloads once at the same time, then waits for an explicit Play', async()=>{
  const p=bufferingPlayer();
  p.emit('waiting'); p.emit('stalled');
  assert.equal(p.timers.size,1);
  p.expire();
  assert.equal(p.media.src,stream);
  assert.deepEqual(p.events,['detach','load','resume at 13.5','play']);
  p.media.readyState=0;
  p.emit('waiting'); p.expire();
  assert.equal(p.media.paused,true);
  assert.match(p.state.cloudPlaybackMessage,/Play to retry/);
  assert.equal(p.events.length,4);
  await p.resumeCurrentAudio();
  assert.deepEqual(p.events.slice(4),['detach','load','resume at 13.5','play']);
});

test('a stall before metadata preserves the requested resume point and shares the media error retry limit',async()=>{
  const p=bufferingPlayer();
  p.media.currentTime=0; p.media.readyState=0;
  p.emit('waiting'); p.expire();
  assert.ok(p.events.includes('resume at 8'));
  p.media.error={code:2}; p.run(p.media); await settled();
  assert.equal(p.events.filter(e=>e==='load').length,1);
  assert.match(p.state.cloudPlaybackMessage,/Play to retry/);
  await p.resumeCurrentAudio();
  assert.deepEqual(p.events.slice(4),['detach','load','resume at 8','play']);
});

test('progress extends the wait and a recovered, paused or replaced stream never reloads',()=>{
  for(const change of ['playing','pause','ended','emptied','error','selection','deck','source','saved','buffered']){
    const p=bufferingPlayer();
    p.emit('waiting');
    const first=[...p.timers][0];
    p.emit('progress');
    assert.equal(p.timers.has(first),false);
    assert.equal(p.timers.size,1);
    p.media.currentTime++;
    p.expire();
    assert.equal(p.timers.size,1);
    if(change==='selection') p.state.playbackRequest++;
    else if(change==='deck') p.state.audioElement={};
    else if(change==='source') p.media.src='blob:different';
    else if(change==='saved') p.state.activeAudioFile={};
    else if(change==='buffered') p.media.readyState=4;
    else p.emit(change);
    p.expire();
    assert.deepEqual(p.events,[],change);
    assert.equal(p.state.cloudPlaybackMessage,'',change);
  }
});

test('a stalled request cannot switch revisions or reload while offline',async()=>{
  for(const change of ['removed','changed','offline']){
    const p=bufferingPlayer({offline:change==='offline'});
    p.emit('waiting');
    if(change==='removed') p.state.cloudAudioByKey.clear();
    if(change==='changed') p.state.cloudAudioByKey.set('catalog:recording',{...item,etag:'other'});
    p.expire();
    await p.resumeCurrentAudio();
    assert.equal(p.media.paused,true);
    assert.deepEqual(p.events,[]);
    assert.match(p.state.cloudPlaybackMessage,change==='offline'?/Reconnect/:/changed or was removed/);
    if(change==='offline'){
      p.state.navigator.onLine=true;
      await p.resumeCurrentAudio();
      assert.deepEqual(p.events,['detach','load','resume at 13.5','play']);
    }
  }
});

test('a transient list failure retries only its own page once and never retries access errors', async()=>{
  const code=html.slice(html.indexOf('  async function readCloudPage('),html.indexOf('  async function loadCloudAudioCatalog('));
  for(const status of [503,403,429,0]){
    const calls=[],url='https://archive.test/api/cloud-audio?list=1&cursor=page3';
    const read=runInNewContext(code+'\nreadCloudPage',{
      AbortSignal,navigator:{onLine:true},setTimeout:fn=>fn(),fetch:async address=>{
        calls.push(address);
        if(calls.length===1){
          if(!status)throw new TypeError('Network error');
          return {ok:false,status};
        }
        return {ok:true,json:async()=>({items:[item]})};
      }
    });
    if(status===503||status===0){
      assert.deepEqual((await read(url)).items,[item]);assert.deepEqual(calls,[url,url]);
    }else{
      await assert.rejects(read(url));assert.deepEqual(calls,[url]);
    }
  }
});
