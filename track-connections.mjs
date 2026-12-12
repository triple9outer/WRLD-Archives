function key(name) {
  return String(name || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function creditNames(value) {
  return (Array.isArray(value) ? value : String(value || '').split(/\s*(?:,|;|\||\s&\s|\s[xX]\s)\s*/))
    .map(x=>String(x).trim()).filter(x=>x && !/^(?:unknown|n\/?a|various|uncredited|none|-)$/i.test(x));
}
function nameKeys(track) {
  const aliases = Array.isArray(track.altTitles) ? track.altTitles : [];
  return new Set([track.title,...aliases].map(t=>key(String(t || '').replace(/\s*[(\[]v\d+(?:\.\d+)?[)\]]\s*$/i,''))).filter(n=>n.length>1));
}
export function trackConnections(track, library) {
  const names = nameKeys(track), producers = creditNames(track.producers), featured = creditNames(track.features)
    .filter(name=>!['juice wrld','juicethekidd','juice the kidd'].includes(key(name)));
  const credits = [...new Map([...producers.map(name=>['Producer',name]),...featured.map(name=>['Artist',name])]
    .map(([role,name])=>[role+'|'+key(name),{role,name,tracks:[]}])).values()];
  const versions = [];
  for (const other of library) {
    if (other.id === track.id) continue;
    if ([...nameKeys(other)].some(n=>names.has(n))) versions.push(other);
    const byRole = {Producer:creditNames(other.producers).map(key),Artist:creditNames(other.features).map(key)};
    for (const credit of credits) if (byRole[credit.role].includes(key(credit.name))) credit.tracks.push(other);
  }
  const sorted = (a,b)=>String(a.title).localeCompare(b.title,undefined,{numeric:true}) || String(a.version||'').localeCompare(b.version||'',undefined,{numeric:true});
  for (const credit of credits) credit.tracks.sort(sorted);
  return {versions:versions.sort(sorted),credits:credits.filter(c=>c.tracks.length)};
}
export function mountTrackConnections({panel,getTracks,title,openTrack}) {
  const list=panel.querySelector('[data-connections-list]');let selected=null;
  const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
  function draw() {
    list.replaceChildren();if(!selected||!panel.open)return;
    const {versions,credits}=trackConnections(selected,getTracks());
    for (const {label,entries} of [{label:'Shared titles and aliases',entries:versions},...credits.map(c=>({label:c.role+' · '+c.name,entries:c.tracks}))]) {
      if (!entries.length) continue;
      const group=document.createElement('details'), summary=el('summary',label+' ('+entries.length+')');group.append(summary);
      let offset=0;const more=el('button','Show more');more.type='button';more.className='secondary';
      function page() {
        more.remove();
        for(const t of entries.slice(offset,offset+12)) {
          const button=el('button',title(t));button.type='button';button.className='secondary';
          button.append(el('small',[t.status,t.version,t.album].filter(Boolean).join(' · ')));
          button.onclick=()=>{openTrack(t);panel.closest('dialog')?.querySelector('h2')?.scrollIntoView({block:'nearest'});};
          group.append(button);
        }
        offset+=12;if(offset<entries.length)group.append(more);
      }
      more.onclick=page;group.ontoggle=()=>{if(group.open&&!offset)page();};list.append(group);
    }
    if (!list.childElementCount) list.append(el('p','No matching titles or credited collaborators in this library.'));
  }
  panel.ontoggle=draw;
  return track=>{selected=track;panel.open=false;list.replaceChildren();};
}
