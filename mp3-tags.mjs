// Read a bounded ID3 header and preserve original MPEG frames as an untouched Blob slice.
const ascii=new TextDecoder('latin1');
const utf8=new TextEncoder();
const editable={title:'TIT2',artist:'TPE1',album:'TALB'};
const legacyIds={TT2:'TIT2',TP1:'TPE1',TAL:'TALB',PIC:'APIC'};
const shortIds=Object.fromEntries(Object.entries(legacyIds).map(([short,id])=>[id,short]));
function sizeFrom(bytes,offset,sync){let value=0;for(let i=offset;i<offset+4;i++){if(sync&&bytes[i]>=128)throw Error('Invalid ID3 frame length.');value=value*(sync?128:256)+bytes[i];}return value;}
function sizeBytes(size,sync){const out=new Uint8Array(4),base=sync?128:256;for(let i=3;i>=0;i--){out[i]=size%base;size=Math.floor(size/base);}return out;}
function textValue(data){
  const enc=data[0],payload=data.subarray(1);if(enc>3)return '';
  const charset=['latin1',payload[0]===254?'utf-16be':'utf-16le','utf-16be','utf-8'][enc];
  return new TextDecoder(charset).decode(payload).replace(/\0+$/,'').replace(/\0/g,' / ');
}
function mpegHead(h){return h.length>=4&&h[0]===255&&(h[1]&224)===224&&(h[1]&24)!==8&&(h[1]&6)===2&&(h[2]&240)!==240&&(h[2]&12)!==12;}
function pictureRole(data){let p=1;while(p<data.length&&data[p]!==0)p++;return data[p+1];}
export async function inspectMp3(file){
  if(!(file instanceof Blob)||file.size<4)throw Error('Choose a local MP3 file.');
  const head=new Uint8Array(await file.slice(0,10).arrayBuffer());let version=4,end=0,frames=[],values={};
  if(ascii.decode(head.subarray(0,3))==='ID3'){
    version=head[3];if(![2,3,4].includes(version)||head[4]!==0||head[5]!==0)throw Error('This editor supports plain ID3v2.2, v2.3 and v2.4 tags. This file uses another tag layout.');
    const length=sizeFrom(head,6,true);end=10+length;if(length>32*1024*1024||end>=file.size)throw Error('The ID3 tag is too large or incomplete.');
    const body=new Uint8Array(await file.slice(10,end).arrayBuffer());let p=0;
    while(p<body.length && body[p]!==0){
      const legacy=version===2,headerBytes=legacy?6:10,idBytes=legacy?3:4;
      if(p+headerBytes>body.length)throw Error('Incomplete ID3 frame header.');
      const rawId=ascii.decode(body.subarray(p,p+idBytes)),id=legacy?(legacyIds[rawId]||rawId):rawId;
      const n=legacy?body[p+3]*65536+body[p+4]*256+body[p+5]:sizeFrom(body,p+4,version===4);
      if(!/^[A-Z0-9]+$/.test(rawId)||!n||p+headerBytes+n>body.length)throw Error('Unreadable ID3 frames.');
      const data=body.subarray(p+headerBytes,p+headerBytes+n),flags=legacy?0:body[p+9],raw=body.subarray(p,p+headerBytes+n);
      const field=Object.keys(editable).find(k=>editable[k]===id);if(field&&!flags&&!Object.hasOwn(values,field))values[field]=textValue(data);
      frames.push({id,flags,raw,front:id==='APIC'&&!flags&&(legacy?data[4]:pictureRole(data))===3});p+=headerBytes+n;
      if(frames.length>15000)throw Error('The file contains too many ID3 frames.');
    }
    if(body.subarray(p).some(x=>x!==0))throw Error('Unexpected non-padding data in the ID3 tag.');
  }
  const source=new Uint8Array(await file.slice(end,end+4).arrayBuffer());if(!mpegHead(source))throw Error('The selected file does not contain a supported MP3 audio stream.');
  return {file,version,end,frames,values};
}
function contentFor(value,version){
  if(version===4)return new Blob([new Uint8Array([3]),utf8.encode(value)]);
  const b=new Uint8Array(3+value.length*2);b.set([1,255,254]);
  for(let i=0;i<value.length;i++){b[3+i*2]=value.charCodeAt(i)&255;b[4+i*2]=value.charCodeAt(i)>>8;}
  return new Blob([b]);
}
function frame(id,body,version){
  if(version===2){if(body.size>0xffffff)throw Error('ID3v2.2 frames have a 16 MB limit.');return new Blob([utf8.encode(shortIds[id]),sizeBytes(body.size,false).slice(1),body]);}
  return new Blob([utf8.encode(id),sizeBytes(body.size,version===4),new Uint8Array(2),body]);
}
export async function taggedMp3Copy(parsed,edits={},cover=null){
  const {file,version,end,frames}=parsed,changes=new Map();
  for(const [field,id] of Object.entries(editable))if(Object.hasOwn(edits,field)){
    const value=String(edits[field]??'').trim();if(value.length>250||value.includes('\0'))throw Error('Keep each text tag under 251 characters.');
    changes.set(id,value?frame(id,contentFor(value,version),version):null);
  }
  let newCover=null;
  if(cover){
    if(!(cover instanceof Blob)||cover.size>12*1024*1024)throw Error('Choose a JPEG or PNG cover up to 12 MB.');
    const h=new Uint8Array(await cover.slice(0,8).arrayBuffer());const type=h[0]===255&&h[1]===216&&h[2]===255?'image/jpeg':h.length===8&&h.every((x,i)=>x===[137,80,78,71,13,10,26,10][i])?'image/png':'';
    if(!type)throw Error('Choose a JPEG or PNG cover.');
    const format=version===2?utf8.encode(type==='image/png'?'PNG':'JPG'):new Blob([utf8.encode(type),new Uint8Array([0])]);
    newCover=frame('APIC',new Blob([new Uint8Array([0]),format,new Uint8Array([3,0]),cover]),version);
  }
  const keep=frames.filter(f=>!changes.has(f.id)&&!(newCover&&f.front)).map(f=>f.raw);
  const body=new Blob([...keep,...[...changes.values()].filter(Boolean),...(newCover?[newCover]:[])]);
  if(body.size>32*1024*1024)throw Error('The updated tags exceed the 32 MB metadata limit.');
  return new Blob([new Uint8Array([73,68,51,version,0,0]),sizeBytes(body.size,true),body,file.slice(end)],{type:'audio/mpeg'});
}
export function mountMp3TagEditor(form,getLinked){
  const input=form.elements, pick=input.recording, cover=input.picture, status=form.querySelector('[role=status]');let track=null,parsed=null,epoch=0;
  const setFields=values=>{for(const k of Object.keys(editable))input[k].value=values[k]||'';};
  const enable=flag=>{form.querySelector('fieldset').disabled=!flag;};
  async function load(file,revision){
    try{const read=await inspectMp3(file);if(revision!==epoch)return;parsed=read;setFields(read.values);enable(true);status.textContent='Loaded '+(file.name||'linked MP3')+'.';}
    catch(error){if(revision===epoch){parsed=null;enable(false);status.textContent=error.message;}}
  }
  pick.onchange=()=>{const file=pick.files[0];if(file){enable(false);void load(file,++epoch);}};
  form.querySelector('[data-linked]').onclick=async()=>{const revision=++epoch;enable(false);try{const file=await getLinked(track);if(revision!==epoch)return;if(!file)throw Error('Choose a local MP3 file for this recording.');await load(file,revision);}catch(error){if(revision===epoch){parsed=null;status.textContent=error.message;}}};
  form.querySelector('[data-catalog]').onclick=()=>{if(!track)return;setFields({title:track.title,artist:track.features||'Juice WRLD',album:track.album});};
  form.onsubmit=async event=>{event.preventDefault();if(!parsed)return;const revision=epoch;try{
    const edits={};for(const field of Object.keys(editable)){if(input[field].value.trim()!==(parsed.values[field]||'').trim())edits[field]=input[field].value.trim();}
    const blob=await taggedMp3Copy(parsed,edits,cover.files[0]);if(revision!==epoch)return;
    const a=document.createElement('a'),url=URL.createObjectURL(blob),label=(input.title.value||parsed.file.name?.replace(/\.mp3$/i,'')||'Recording').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').slice(0,110).trim();a.href=url;a.download=label+' (tagged).mp3';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);status.textContent='Downloaded a tagged copy.';
  }catch(error){status.textContent=error.message;}};
  return target=>{track=target;++epoch;parsed=null;form.reset();enable(false);status.textContent='';form.closest('details').open=false;form.querySelector('[data-linked]').hidden=!track.hasAudio;};
}
