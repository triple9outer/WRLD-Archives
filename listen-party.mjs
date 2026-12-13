const algorithm={name:'ECDSA',namedCurve:'P-256'};
const signing={name:'ECDSA',hash:'SHA-256'};
const encoder=new TextEncoder();
function encode(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
function decode(value){return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
export async function createRoomKey(){
  const pair=await crypto.subtle.generateKey(algorithm,false,['sign','verify']);
  return {privateKey:pair.privateKey,publicKey:encode(await crypto.subtle.exportKey('raw',pair.publicKey))};
}
export async function roomVerificationKey(publicKey){
  if(!/^[\w-]{87}$/.test(publicKey || ''))throw Error('The room link is incomplete.');
  return crypto.subtle.importKey('raw',decode(publicKey),algorithm,false,['verify']);
}
export async function roomTopic(publicKey){
  return 'wrld-listen-v1-'+encode(await crypto.subtle.digest('SHA-256',encoder.encode(publicKey)));
}
export async function signRoomState(privateKey,room,sequence,state,now=Date.now()){
  const text=JSON.stringify([1,room,sequence,now,state]);
  return {text,signature:encode(await crypto.subtle.sign(signing,privateKey,encoder.encode(text)))};
}
export async function verifyRoomState(payload,key,room,lastSequence,now=Date.now()){
  if(typeof payload?.text!=='string'||payload.text.length>1300||!/^[-\w]{86}$/.test(payload?.signature || ''))return null;
  try{
    const [version,id,seq,stamp,state]=JSON.parse(payload.text);
    if(version!==1||room!==id||!Number.isSafeInteger(seq)||seq<=lastSequence||!Number.isSafeInteger(stamp)||Math.abs(now-stamp)>60000)return null;
    if(!state || !['idle','paused','playing','ended'].includes(state.mode))return null;
    if(state.mode!=='idle'&&state.mode!=='ended'&&(typeof state.id!=='string'||!/^[\w.-]{1,160}$/.test(state.id)||typeof state.etag!=='string'||state.etag.length>160||!state.etag||!Number.isFinite(state.position)||state.position<0||state.position>86400))return null;
    if(state.rate!=null && (!Number.isFinite(state.rate)||state.rate<.25||state.rate>4))return null;
    if(!await crypto.subtle.verify(signing,key,decode(payload.signature),encoder.encode(payload.text)))return null;
    return {seq,stamp,state};
  }catch{return null;}
}
export function expectedPosition(message,duration,now=Date.now()){
  const latency=message.state.mode==='playing'?Math.min(3,Math.max(0,(now-message.stamp)/1000)):0;
  return Math.max(0,Math.min(Number.isFinite(duration)?duration:Infinity,message.state.position+latency*(message.state.rate||1)));
}
export function mountListenParty({dialog,getClient,getCloudItems,itemUrl,mainAudio}){
  const find=id=>dialog.querySelector('#'+id), status=find('partyStatus'), picked=find('partySong'), audio=find('partyAudio'),
    link=find('partyInvite'), listen=find('partyListen'), hostTools=find('partyHostTools'), create=find('partyCreate'), join=find('partyJoin'), leave=find('partyLeave'), now=find('partyTrack');
  let current=null, generation=0, joined=false, guestKey='', roomItems=new Map();
  function clearAudio(){audio.pause();audio.removeAttribute('src');audio.load();}
  function screen(){
    hostTools.hidden=current?.role!=='host'||!joined;listen.hidden=current?.role!=='guest'||!joined;
    listen.textContent=current?.listen?'Stop listening':'Start listening';listen.setAttribute('aria-pressed',String(Boolean(current?.listen)));
    create.hidden=!!current||!!guestKey;join.hidden=!!current||!guestKey;leave.hidden=!current;
    find('partyInviteArea').hidden=current?.role!=='host'||!joined;audio.controls=current?.role==='host'&&joined;
    audio.hidden=!audio.controls;
  }
  function safeMessage(text){if(status.textContent!==text)status.textContent=text;}
  function reset(){++generation;const old=current;current=null;joined=false;clearInterval(old?.timer);clearAudio();now.textContent='';link.value='';screen();return old;}
  function stopChannel(old){if(old?.channel)void old.client.removeChannel(old.channel).catch(()=>{});}
  function send(session,event,payload){return session.channel.send({type:'broadcast',event,payload});}
  async function publish(session,ended=false){
    if(current!==session||!joined||session.role!=='host')return;
    let state={mode:ended?'ended':'idle'};
    if(!ended&&session.item)state={mode:audio.paused||audio.ended?'paused':'playing',id:session.item.catalogId,etag:session.item.etag,position:Number.isFinite(audio.currentTime)?audio.currentTime:0,rate:audio.playbackRate};
    const payload=await signRoomState(session.privateKey,session.publicKey,++session.seq,state);
    if(current===session&&joined)await send(session,'state',payload);
  }
  function publishSoon(){const s=current;if(s?.role==='host'&&joined)void publish(s).catch(()=>safeMessage('The room could not send its latest update.'));}
  function applyGuest(session){
    if(current!==session||!session.message)return;
    const message=session.message, state=message.state;
    if(state.mode==='ended'){stopChannel(reset());safeMessage('The host ended this room.');return;}
    if(state.mode==='idle'){session.item=null;clearAudio();now.textContent='';safeMessage('Waiting for the host to choose a recording.');return;}
    const item=roomItems.get(state.id);if(!item||item.etag!==state.etag){session.item=null;clearAudio();safeMessage('The host’s recording is unavailable or was replaced.');return;}
    const changed=session.item!==item;session.item=item;now.textContent=[item.title,item.version,item.artist].filter(Boolean).join(' · ');
    if(!session.listen){safeMessage('Connected. Select Start listening to hear the host.');return;}
    if(changed || !audio.hasAttribute('src'))audio.src=itemUrl(item);
    if(audio.playbackRate!==(state.rate||1))audio.playbackRate=state.rate||1;
    if(audio.readyState>=1){const target=expectedPosition(message,audio.duration);if(Math.abs(audio.currentTime-target)>.75)audio.currentTime=target;}
    if(state.mode==='paused'){audio.pause();safeMessage('The host paused playback.');return;}
    safeMessage('Listening with the host.');if(audio.paused){mainAudio?.pause();void audio.play().catch(e=>{if(current!==session||session.message!==message||session.message.state.mode!=='playing'||e.name==='AbortError')return;session.listen=false;screen();safeMessage('Select Start listening to enable audio in this browser.');});}
  }
  async function receive(session,payload){
    const message=await verifyRoomState(payload,session.key,session.publicKey,session.seq);
    if(!message||current!==session||message.seq<=session.seq)return;
    session.seq=message.seq;session.lastHeard=Date.now();session.message=message;applyGuest(session);
  }
  async function connect(role){
    stopChannel(reset());const generationAtStart=generation;
    const session={role,seq:0,listen:false,lastHello:0,lastHeard:Date.now()};current=session;screen();safeMessage('Connecting to the listening room…');
    try{
      const identity=role==='host'?await createRoomKey():{publicKey:guestKey};
      if(current!==session)return;
      Object.assign(session,identity);session.key=await roomVerificationKey(identity.publicKey);
      const [client,items,topic]=await Promise.all([getClient(),getCloudItems(),roomTopic(identity.publicKey)]);
      if(generation!==generationAtStart)return;session.client=client;roomItems=new Map(items.filter(i=>i.etag&&i.catalogId).map(i=>[i.catalogId,i]));
      if(!roomItems.size){stopChannel(reset());safeMessage('No public cloud recordings are available.');return;}
      if(role==='host'){
        picked.replaceChildren(new Option('Choose a public recording',''));
        for(const item of [...roomItems.values()].sort((a,b)=>a.title.localeCompare(b.title)))picked.add(new Option([item.title,item.version].filter(Boolean).join(' · '),item.catalogId));
        const url=new URL(location.href);url.search='';url.hash='listen='+identity.publicKey;link.value=url.href;
      }
      const channel=client.channel(topic,{config:{broadcast:{self:false,ack:false}}});session.channel=channel;
      channel.on('broadcast',{event:'state'},({payload})=>{if(current===session&&role==='guest')void receive(session,payload);});
      channel.on('broadcast',{event:'hello'},()=>{if(current!==session||role!=='host'||Date.now()-session.lastHello<1500)return;session.lastHello=Date.now();publishSoon();});
      channel.subscribe(state=>{
        if(current!==session)return;joined=state==='SUBSCRIBED';screen();
        if(joined){session.lastHeard=Date.now();safeMessage(role==='host'?'Room open. Share your invite and choose a public recording.':'Connected. Waiting for the host.');if(role==='host')publishSoon();else void send(session,'hello',{}).catch(()=>{});}
        else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state)){audio.pause();safeMessage('Disconnected. Waiting to reconnect, or leave and try again.');}
      });
      session.timer=setInterval(()=>{if(!joined||current!==session)return;if(role==='host')publishSoon();else if(Date.now()-session.lastHeard>23000){audio.pause();safeMessage('Waiting for the host to reconnect.');void send(session,'hello',{}).catch(()=>{});}},7000);
    }catch{if(current===session){stopChannel(reset());safeMessage('The room could not connect. Check your connection and open the invite again.');}}
  }
  picked.onchange=()=>{const s=current;if(s?.role!=='host'||!joined)return;audio.pause();s.item=roomItems.get(picked.value)||null;if(s.item){audio.src=itemUrl(s.item);audio.load();now.textContent=[s.item.title,s.item.version].filter(Boolean).join(' · ');}else{clearAudio();now.textContent='';}publishSoon();};
  for(const event of ['play','pause','seeked','ended','ratechange'])audio.addEventListener(event,()=>{if(event==='play')mainAudio?.pause();publishSoon();});
  mainAudio?.addEventListener('play',()=>{if(!current||audio.paused)return;audio.pause();if(current.role==='guest'){current.listen=false;screen();safeMessage('Room audio stopped while your player is active.');}});
  audio.addEventListener('loadedmetadata',()=>{if(current?.role==='guest')applyGuest(current);});
  listen.onclick=()=>{const s=current;if(s?.role!=='guest')return;s.listen=!s.listen;if(!s.listen){audio.pause();safeMessage('Room audio stopped.');}else if(s.message)applyGuest(s);else safeMessage('Listening enabled. Waiting for the host.');screen();};
  create.onclick=()=>void connect('host');join.onclick=()=>void connect('guest');
  leave.onclick=async()=>{const s=current;if(!s)return;if(s.role==='host'&&joined){try{await publish(s,true);}catch{}}if(current===s){stopChannel(reset());safeMessage('You left the room.');}};
  find('partyCopy').onclick=async()=>{try{await navigator.clipboard.writeText(link.value);safeMessage('Room invite copied.');}catch{link.focus();link.select();safeMessage('Copy the selected room invite.');}};
  find('partyClose').onclick=()=>dialog.close();
  window.addEventListener('pagehide',()=>stopChannel(reset()));
  return publicKey=>{if(!current)guestKey=publicKey || '';screen();if(!current)safeMessage(guestKey?'Join to listen with the host.':'Start a room and choose a public cloud recording.');if(!dialog.open)dialog.showModal();};
}
