// Each deck feeds its own filters before the existing volume and crossfade gain.
export function soundChain(context, output) {
  const bass = context.createBiquadFilter(), mid = context.createBiquadFilter(), treble = context.createBiquadFilter();
  bass.type='lowshelf'; bass.frequency.value=150;
  mid.type='peaking'; mid.frequency.value=1000; mid.Q.value=0.85;
  treble.type='highshelf'; treble.frequency.value=4500;
  const direct=context.createGain(), compressed=context.createGain(), compressor=context.createDynamicsCompressor();
  compressor.threshold.value=-20; compressor.knee.value=18; compressor.ratio.value=3;
  compressor.attack.value=0.015; compressor.release.value=0.25; compressed.gain.value=0;
  bass.connect(mid); mid.connect(treble); treble.connect(direct); direct.connect(output);
  const wet=context.createGain(), sum=context.createGain();
  treble.connect(sum); sum.connect(compressor); compressor.connect(compressed); compressed.connect(output);
  wet.gain.value=0; wet.connect(direct); wet.connect(sum);
  let reverb=null;
  function gain(param, value) { param.setTargetAtTime(value,context.currentTime,0.015); }
  return {
    input:bass,
    apply({bands,level,room}) {
      gain(bass.gain,bands[0]); gain(mid.gain,bands[1]); gain(treble.gain,bands[2]);
      gain(direct.gain,level?0:1); gain(compressed.gain,level?1:0);
      if (room&&!reverb) {
        reverb=context.createConvolver();
        const length=Math.round(context.sampleRate*1.1), impulse=context.createBuffer(2,length,context.sampleRate);
        for(let channel=0;channel<2;channel++) {
          const data=impulse.getChannelData(channel);
          let seed=4049*(channel+1);
          for(let i=0;i<length;i++) {
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            data[i]=(seed/2147483648-1)*Math.pow(1-i/length,3.5);
          }
        }
        reverb.buffer=impulse;treble.connect(reverb);reverb.connect(wet);
      }
      gain(wet.gain,room?0.24:0);
    }
  };
}

const SPEEDS={normal:1,slowed:0.85,nightcore:1.2};
const cleanBands=value=>[0,1,2].map(i=>Math.max(-12,Math.min(12,Number(value?.[i])||0)));

export function mountPlayerSound({audio, prepare, supportsSource, secondary, compact}) {
  const select=id=>document.getElementById(id);
  const preset=select('soundPreset'),level=select('soundLevel'),local=select('soundTrackEQ');
  const sliders=['soundBass','soundMid','soundTreble'].map(select);
  const key='wrld-player-sound-v1';
  let saved={};try {saved=JSON.parse(localStorage.getItem(key)||'{}')||{};} catch {}
  const state={preset:Object.hasOwn(SPEEDS,saved.preset)?saved.preset:'normal',level:saved.level===true,
    bands:cleanBands(saved.bands), tracks:new Map(Object.entries(saved.tracks||{}).map(([k,v])=>[k,cleanBands(v)]))};
  let currentKey='',primary=null,second=null,secondKey='',mini=null;
  const bands=k=>state.tracks.get(k)||state.bands;
  function settings(k){return {bands:bands(k),level:state.level,room:state.preset==='slowed'};}
  function persist(){
    try {localStorage.setItem(key,JSON.stringify({...state,tracks:Object.fromEntries(state.tracks)}));} catch {}
  }
  function applyRate(el){
    if(!el)return;
    const base=Number(select('playbackSpeed').value)||1;
    el.preservesPitch=state.preset==='normal';
    if('webkitPreservesPitch' in el)el.webkitPreservesPitch=el.preservesPitch;
    const speed=base*SPEEDS[state.preset];
    el.defaultPlaybackRate=speed; el.playbackRate=speed;
  }
  function apply(){
    primary?.apply(settings(currentKey));second?.apply(settings(secondKey));
    applyRate(audio);applyRate(secondary());
  }
  function paint(){
    preset.value=state.preset;level.checked=state.level;
    local.disabled=!currentKey;local.checked=state.tracks.has(currentKey);
    sliders.forEach((el,i)=>{const v=bands(currentKey)[i];el.value=String(v);el.nextElementSibling.value=(v>0?'+':'')+v+' dB';el.setAttribute('aria-valuetext',el.nextElementSibling.value);});
    select('soundStatus').textContent=audio.getAttribute('src')&&!supportsSource()?'Speed works here. EQ, reverb and leveling require a local file or supported cloud stream.':'';
  }
  function updateGraph(){
    apply();
    if(!supportsSource()||(!state.level && state.preset!=='slowed' && !bands(currentKey).some(Boolean)&&!bands(secondKey).some(Boolean)))return;
    Promise.resolve(prepare()).then(apply).catch(()=>{select('soundStatus').textContent='Audio effects are unavailable here. Playback speed still works.';});
  }
  function changed(){persist();paint();updateGraph();}
  preset.onchange=()=>{state.preset=preset.value;changed();};
  level.onchange=()=>{state.level=level.checked;changed();};
  local.onchange=()=>{if(!currentKey)return;if(local.checked)state.tracks.set(currentKey,[...state.bands]);else state.tracks.delete(currentKey);changed();};
  sliders.forEach((el,i)=>{el.oninput=()=>{bands(currentKey)[i]=Number(el.value);changed();};});
  select('soundReset').onclick=()=>{const current=bands(currentKey);current.fill(0);changed();};
  select('soundMiniOpen').onclick=async()=>{
    const api=window.documentPictureInPicture;
    if(api?.window){api.window.focus();return;}
    if(!api?.requestWindow){compact();return;}
    try{
      const win=await api.requestWindow({width:340,height:175});const doc=win.document;
      doc.title='WRLD Archives';
      const style=doc.createElement('style');style.textContent=':root{color-scheme:dark}body{margin:0;background:#17131b;color:#f3edf9;font:15px system-ui}.mini{display:grid;grid-template-columns:48px minmax(0,1fr);gap:8px 12px;padding:12px;align-items:center}img{width:48px;height:48px;border-radius:8px;object-fit:cover}strong,small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}small{color:#cbbbd3}nav{display:flex;gap:8px;grid-column:1/-1}button{flex:1;border-radius:8px;padding:7px;background:#352a40;color:inherit;border:1px solid #53405e}input{grid-column:1/-1;width:100%;margin:0;accent-color:#c89bea}';
      doc.head.append(style);
      const root=doc.createElement('main');root.className='mini';
      const image=doc.createElement('img');image.alt='';
      const text=doc.createElement('div'),title=doc.createElement('strong'),artist=doc.createElement('small');
      text.append(title,artist);
      const nav=doc.createElement('nav');
      const controls=[['Previous','previousTrack'],['Play','playerCompactToggle'],['Next','nextTrack']].map(([label,id])=>{
        const btn=doc.createElement('button');btn.textContent=label;btn.onclick=()=>select(id).click();nav.append(btn);return btn;});
      const seek=doc.createElement('input');seek.type='range';seek.min='0';seek.max='1000';seek.setAttribute('aria-label','Playback position');
      seek.oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)*audio.duration/1000;};
      root.append(image,text,nav,seek);doc.body.append(root);
      mini=()=>{title.textContent=select('nowTitle').textContent;artist.textContent=select('nowArtist').textContent;controls[1].textContent=audio.paused?'Play':'Pause';
        const src=select('nowPlayingCover').querySelector('img')?.getAttribute('src');
        image.hidden=!src;
        if(src && image.getAttribute('src')!==src)image.src=src;
        else if(!src)image.removeAttribute('src');
        seek.disabled=!Number.isFinite(audio.duration);seek.value=audio.duration?String(Math.round(audio.currentTime/audio.duration*1000)):'0';};
      mini();win.addEventListener('pagehide',()=>{mini=null;},{once:true});
    }catch{compact();}
  };
  const bound=new WeakSet();
  function useAudio(next){
    audio=next;
    if(!bound.has(next)){
      bound.add(next);
      for(const event of ['play','pause','timeupdate','loadedmetadata'])next.addEventListener(event,()=>{if(audio===next)mini?.();});
      next.addEventListener('playing',()=>{if(audio===next&&supportsSource())updateGraph();});
      next.addEventListener('loadedmetadata',()=>{if(audio===next){applyRate(audio);paint();}});
    }
    applyRate(next);
  }
  useAudio(audio);
  paint();applyRate(audio);
  return {
    useAudio,
    connect(context,output,deck){
      const graph=soundChain(context,output);
      if(deck==='second')second=graph;else primary=graph;
      graph.apply(settings(deck==='second'?secondKey:currentKey));
      return graph.input;
    },
    track(key){currentKey=key;paint();updateGraph();mini?.();},
    incoming(key){secondKey=key;second?.apply(settings(key));applyRate(secondary());},
    rateChanged(){applyRate(audio);applyRate(secondary());}
  };
}
