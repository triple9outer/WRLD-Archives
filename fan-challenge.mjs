const PREVIEW_SECONDS = 8;
const dayKey = date => date.toISOString().slice(0,10);
function score(value) {
  let seed=2166136261;
  for(const character of value) seed=Math.imul(seed ^ character.charCodeAt(0),16777619);
  return seed >>> 0;
}
function identity(item){return item.catalogId+'|'+item.etag;}
function label(item){return [item.title,item.version].filter(Boolean).join(' · ');}
function sortedFor(seed,items) {
  return [...items].sort((a,b)=>score(seed+identity(a))-score(seed+identity(b)) || identity(a).localeCompare(identity(b),'en'));
}
export function dailyListeningChallenge(items, date=new Date(), preferred='') {
  const dateKey=dayKey(date), pool=sortedFor(dateKey+'|daily|', items.filter(x=>x?.catalogId && x.etag && x.title && x.size>0));
  const target=pool.find(x=>identity(x)===preferred) || pool[0];
  if(!target)return null;
  const chosen=[target], names=new Set([label(target).normalize('NFKC').toLowerCase()]);
  for(const item of pool){
    const name=label(item).normalize('NFKC').toLowerCase();if(names.has(name))continue;
    names.add(name);chosen.push(item);if(chosen.length===4)break;
  }
  return {dateKey,target,options:sortedFor(dateKey+'|options|',chosen)};
}
export function previewRange(duration) {
  if(!Number.isFinite(duration) || duration<=0)return null;
  const start=Math.max(0,Math.min(24,duration*.28,duration-PREVIEW_SECONDS));
  return {start,end:Math.min(duration,start+PREVIEW_SECONDS)};
}
export function mysteryHint(item, kind) {
  if(kind==='initial')return 'The title starts with “'+Array.from(item.title.trim())[0]+'”.';
  if(kind==='album')return item.album?'Album or project: '+item.album+'.':'The catalog has no project listed for this recording.';
  if(kind==='words'){const words=item.title.trim().split(/\s+/).length;return 'The catalog title has '+words+' '+(words===1?'word.':'words.');}
  return '';
}
export function mountListeningChallenge({dialog,getItems,itemUrl,openFullSong,mainAudio}) {
  const byId=id=>dialog.querySelector('#'+id);
  const preview=byId('mysteryAudio'), button=byId('mysteryPreview'), choices=byId('mysteryChoices'), status=byId('mysteryStatus'), hint=byId('mysteryHintText'), reveal=byId('mysteryReveal'), full=byId('mysteryFull');
  let round=null, result='', misses=new Set(), clip=null, playing=false, loading=false, opening=0;
  const storageKey='wrld-daily-listening-challenge-v1';
  const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify({day:round.dateKey,pick:identity(round.target),result,misses:[...misses]}));}catch{}};
  function resetPreview(unload=true){
    playing=false;clip=null;preview.pause();
    if(unload){preview.removeAttribute('src');preview.load();}
    button.textContent='Play 8-second preview';button.setAttribute('aria-pressed','false');
  }
  function showResult(kind){
    result=kind;save();
    const title=label(round.target);
    status.textContent=(kind==='correct'?'Correct! ':'Today’s recording is ')+title+'.';
    full.hidden=false;reveal.hidden=true;
    for(const b of choices.querySelectorAll('button')){b.disabled=true;if(b.dataset.option===identity(round.target))b.textContent=title+' ✓';}
  }
  function render(){
    choices.replaceChildren();hint.textContent='';full.hidden=true;reveal.hidden=false;
    button.disabled=!round;reveal.disabled=!round;byId('mysteryHintSelect').disabled=!round;byId('mysteryHintSelect').value='';
    if(!round){status.textContent=loading?'Loading today’s recording…':'Cloud audio is unavailable. Reopen the Fan room to try again.';return;}
    status.textContent='Listen, then choose the recording. A new one appears each day at 00:00 UTC.';
    if(round.options.length<2)status.textContent='Listen to today’s recording, then reveal its title.';
    else for(const item of round.options){const option=document.createElement('button');option.type='button';option.className='secondary';option.dataset.option=identity(item);option.textContent=label(item);option.disabled=misses.has(identity(item));
      option.onclick=()=>{if(result)return;if(identity(item)===identity(round.target)){showResult('correct');return;}misses.add(identity(item));option.disabled=true;save();status.textContent='That was a different recording. Replay the clip or try a hint.';choices.querySelector('button:not(:disabled)')?.focus();};choices.append(option);}
    if(result)showResult(result);
  }
  function finishPreview(){ resetPreview(false);if(!result)status.textContent='Preview finished. Choose a recording or replay the clip.'; }
  preview.addEventListener('loadedmetadata',()=>{if(!playing)return;clip=previewRange(preview.duration);if(clip)preview.currentTime=clip.start;else{resetPreview();status.textContent='The preview duration is unavailable.';}});
  preview.addEventListener('timeupdate',()=>{if(playing && clip && preview.currentTime>=clip.end)finishPreview();});
  preview.addEventListener('ended',()=>{if(playing)finishPreview();});
  preview.addEventListener('error',()=>{if(playing){resetPreview();status.textContent='This preview could not play. Try again or reveal the title.';}});
  button.onclick=async()=>{
    if(!round)return;if(playing){resetPreview();return;}
    mainAudio?.pause();resetPreview();playing=true;preview.src=itemUrl(round.target);button.textContent='Stop preview';button.setAttribute('aria-pressed','true');
    try{await preview.play();}catch(error){if(playing && error.name!=='AbortError'){resetPreview();status.textContent='This preview could not play. Try again or reveal the title.';}}
  };
  reveal.onclick=()=>{if(round&&!result)showResult('revealed');};
  byId('mysteryHintSelect').onchange=e=>{hint.textContent=round?mysteryHint(round.target,e.target.value):'';};
  full.onclick=()=>{if(!round)return;const item=round.target;resetPreview();dialog.close();openFullSong(item);};
  dialog.addEventListener('close',()=>{opening++;resetPreview();});
  return async()=>{
    const generation=++opening;resetPreview();loading=true;round=null;result='';misses=new Set();render();
    let items=[];try{items=await getItems();}catch{}if(generation!==opening||!dialog.open)return;
    const date=new Date();let stored;try{stored=JSON.parse(localStorage.getItem(storageKey));}catch{}
    const previous=stored?.day===dayKey(date)?stored:null;
    round=dailyListeningChallenge(items,date,previous?.pick);loading=false;
    if(round && previous?.pick===identity(round.target)){result=['correct','revealed'].includes(previous.result)?previous.result:'';misses=new Set(Array.isArray(previous.misses)?previous.misses:[]);}
    if(round)save();render();
  };
}
