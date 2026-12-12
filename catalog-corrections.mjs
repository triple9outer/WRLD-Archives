const fields={title:'Title',version:'Version',album:'Album or project',status:'Release status',producers:'Producer credits',features:'Artist credits',recorded:'Recording date',releaseDate:'Release date',era:'Era',altTitles:'Alternate titles',other:'Other detail'};
const oneLine=(value,limit)=>String(value??'').replace(/[\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,limit);
const safeText=(value,limit)=>oneLine(value,limit).replace(/@/g,'@\u200b');
function webLink(raw){
  try{const url=new URL(raw);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&url.href.length<=500?url.href:'';}catch{return '';}
}
export function correctionDraftKey(track){return 'wrld-correction-v1:'+JSON.stringify([String(track.sourceId||track.id||''),String(track.version||''),track.sourceId?'':String(track.title||'')]);}
export function formatCatalogCorrection(track,draft,sourcePage=''){
  if(!track?.title)throw Error('Choose a catalog track.');
  if(!Object.hasOwn(fields,draft?.field))throw Error('Choose the field that needs a correction.');
  const suggestion=safeText(draft.value,420), evidence=webLink(String(draft.evidence||'').trim());
  if(!suggestion)throw Error('Enter the change you want reviewed.');
  if(!evidence)throw Error('Enter a complete public http or https evidence link, up to 500 characters.');
  const source=webLink(sourcePage),current=track[draft.field];
  return [
    'Catalog correction — '+safeText(track.title,130),
    'Version: '+(safeText(track.version,55)||'Not listed'),
    'Source: '+(safeText(track.source,45)||'WRLD Archives')+(track.sourceId?' · ID '+safeText(track.sourceId,90):''),
    source?'Catalog page: <'+source+'>':'',
    'Field: '+fields[draft.field],
    current!=null&&current!==''?'Current value: '+safeText(Array.isArray(current)?current.join(', '):current,120):'',
    'Suggested value: '+suggestion,
    'Evidence: <'+evidence+'>'
  ].filter(Boolean).join('\n');
}
export function mountCatalogCorrections(form,storage){
  const select=form.querySelector('[name="field"]'),value=form.querySelector('[name="change"]'),evidence=form.querySelector('[name="evidence"]'),preview=form.querySelector('[name="preview"]'),copy=form.querySelector('[data-copy]'),status=form.querySelector('[role="status"]'),discard=form.querySelector('[data-discard]');
  for(const [id,label] of Object.entries(fields))select.add(new Option(label,id));
  let target=null, source='', key='';
  const data=()=>({field:select.value,value:value.value,evidence:evidence.value});
  function clearPreview(){preview.value='';preview.hidden=true;form.querySelector('[data-preview-label]').hidden=true;}
  function renderPreview(){try{preview.value=formatCatalogCorrection(target,data(),source);preview.hidden=false;form.querySelector('[data-preview-label]').hidden=false;return true;}catch(error){status.textContent=error.message;return false;}}
  form.addEventListener('input',e=>{if(e.target===preview||!target)return;clearPreview();try{storage.setItem(key,JSON.stringify(data()));status.textContent='Draft saved on this device.';}catch{status.textContent='Draft available until this page closes.';}});
  form.onsubmit=e=>{e.preventDefault();if(renderPreview())status.textContent='Review your draft, then copy it and open the corrections channel.';};
  copy.onclick=async()=>{if(!form.reportValidity()||!renderPreview())return;try{await navigator.clipboard.writeText(preview.value);status.textContent='Copied. Open #catalog-corrections and paste your draft for review.';}catch{preview.focus();preview.select();status.textContent='The draft is selected. Use your device’s Copy action.';}};
  discard.onclick=()=>{if(!target)return;try{storage.removeItem(key);}catch{}select.selectedIndex=0;value.value='';evidence.value='';clearPreview();status.textContent='Cleared this recording’s local draft.';};
  return (track,sourcePage)=>{target=track;source=sourcePage||'';key=correctionDraftKey(track);let draft;try{draft=JSON.parse(storage.getItem(key));}catch{}
    select.value=Object.hasOwn(fields,draft?.field)?draft.field:'title';value.value=oneLine(draft?.value,420);evidence.value=oneLine(draft?.evidence,500);clearPreview();form.closest('details').open=false;status.textContent=draft?'Restored your draft for this recording.':'';
  };
}
