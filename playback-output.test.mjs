import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const source = html.slice(html.indexOf('  let outputRecovery = null;'), html.indexOf('  function updateDesktopClock('));

function outputFixture() {
  const route = [];
  const context = {
    state:'suspended', addEventListener(){}, resume:() => Promise.reject(Error('output suspended')),
    createAnalyser() { return {connect(){route.push('analyser connected');}}; },
    createGain() { return {gain:{},connect(){route.push('output connected');}}; },
    createMediaElementSource() { route.push('rerouted'); return {connect(){}}; }
  };
  const original = {src:'blob:fixture', currentTime:14, volume:0.7, paused:false};
  const direct = {play:async()=>{route.push('playing');}};
  const state = {
    audioElement:original, audioContext:null, audioGainNode:null, audioSource:null, audioAnalyser:null,
    graphDeck:{element:original}, activeAudioFile:{}, playerVolume:0.7,
    document:{hidden:false,addEventListener(){}}, window:{AudioContext:class {constructor(){return context;}}},
    canUseWebAudioForCurrentTrack:()=>true,
    soundController:{connect(){ route.push('effects');throw Error('effect unavailable'); }},
    currentPlayingTrack:()=>({id:'fixture'}), cancelCrossfade(){},
    resumeSource:(_track,url,file)=>({url,file}),
    resumeHistory:{detach(){},attach(deck,source,position){assert.equal(deck,direct);assert.equal(source.url,original.src);assert.equal(position,14);}},
    audioForPlayback:(url,directOnly)=>{assert.equal(url,original.src);assert.equal(directOnly,true);state.audioElement=direct;return direct;},
    setTimeout, clearTimeout
  };
  const functions = runInNewContext(source+'\n;({ensureAudioAnalyser,recoverAudioOutput})',state);
  return {...functions,state,context,route};
}

test('a refused audio context leaves native output connected, and failed effects still have a working output path', async () => {
  const {ensureAudioAnalyser,context,route}=outputFixture();
  await assert.rejects(ensureAudioAnalyser(), /suspended/);
  assert.deepEqual(route,[]);
  context.state='running';
  await ensureAudioAnalyser();
  assert.deepEqual(route,['output connected','effects','analyser connected','rerouted']);
});

test('an interrupted graph falls back at the same position and only starts one replacement deck', async () => {
  const {ensureAudioAnalyser,recoverAudioOutput,context,route}=outputFixture();
  context.state='running';
  await ensureAudioAnalyser();
  context.state='interrupted';
  recoverAudioOutput();
  recoverAudioOutput();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(route.filter(event=>event==='playing').length,1);
});

test('transient native deck volume cannot overwrite the listener’s persisted master volume', () => {
  const start = html.indexOf("  let audioElement=document.querySelector('#audio');");
  const end = html.indexOf("  window.addEventListener('beforeunload'",start);
  const masterControls = html.slice(start,end);
  const stored = new Map(), listeners = new Map();
  const el = {volume:1,getAttribute(){return '';}};
  const element = {dataset:{},style:{setProperty(){}},setAttribute(){},addEventListener(){}};
  const state = {
    playerVolume:1,audioGainNode:null,audioContext:null,crossfadeState:null,crossfadeCommitting:false,
    localStorage:{setItem:(k,v)=>stored.set(k,v)},document:{
      querySelector:id=>id==='#audio'?el:element,getElementById:()=>element
    },window:{addEventListener:(name,cb)=>listeners.set(name,cb)}
  };
  const set = runInNewContext(masterControls+'\nsetPlayerVolume',state);
  assert.equal(stored.size,0,'startup does not write another window’s preference');
  el.muted=true;
  set(68);
  assert.equal(el.muted,false,'volume slider restores sound on a previously muted deck');
  assert.equal(stored.get('wrld-player-volume'),'0.68');
  el.volume = 0;
  assert.doesNotMatch(html,/addEventListener\(['"]volumechange['"],\s*syncPlayerVolumeFromAudio/);
  listeners.get('storage')({key:'wrld-player-volume',newValue:'1'});
  assert.equal(el.volume,1);
  assert.equal(stored.get('wrld-player-volume'),'0.68','synchronizing another window does not write back');
  state.crossfadeState={};
  state.secondaryAudioElement={muted:false};
  state.crossfadeProgress=.4;
  state.setCrossfadeVolumes=()=>{};
  set(0);
  assert.equal(el.muted,true);
  assert.equal(state.secondaryAudioElement.muted,true);
  assert.equal(stored.get('wrld-player-volume'),'0','listener-selected mute is preserved');
  set(65);
  assert.equal(el.muted,false);
  assert.equal(state.secondaryAudioElement.muted,false);
  state.crossfadeState=null;
  state.secondaryAudioElement.muted=true;
  set(75);
  assert.equal(state.secondaryAudioElement.muted,true,'preloaded deck stays muted until its fade begins');
});

test('the M shortcut uses the same mute control as the player and ignores key repeats', () => {
  const start = html.indexOf("document.addEventListener('keydown',event=>{if(event.defaultPrevented");
  const end = html.indexOf("document.querySelector('#wrldReplayClose')",start);
  assert.ok(start >= 0 && end > start);
  let handleKey, toggles = 0;
  const audio = { muted:false };
  const document = {
    addEventListener:(_name,handle)=>{handleKey=handle;},
    querySelector:selector=>selector==='#audio'?audio:null,
    getElementById:selector=>selector==='dockMute'?{click(){toggles++;}}:null
  };
  runInNewContext(html.slice(start,end),{document,HTMLElement:class {}});
  const event={key:'m',preventDefault(){}};
  handleKey(event);
  handleKey({...event,repeat:true});
  assert.equal(toggles,1);
  assert.equal(audio.muted,false,'the shortcut leaves the media element to the master volume control');
});
