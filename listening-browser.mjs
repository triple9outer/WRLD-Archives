import { listingStatusNames, listeningRecordings, listeningSourceForTrack, searchListeningSources } from './listening-sources.mjs';
import { cloudListeningEdition } from './cloud-listening.mjs';
import { mountReleasePlayer } from './release-embed.mjs';
import { displayEdition, nativeListeningUrl } from './catalog.mjs';

const pageSize=36;
const number=value=>value.toLocaleString();
const duration=seconds=>seconds ? Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0') : '';

function sourceLink(record) {
  const link=document.createElement('a');
  link.href=record.url;
  link.target='_blank';link.rel='noopener noreferrer';link.className='listeningSourceLink sourceLink';
  const action=record.hasAudio?'Listen on source page':'View recording details';
  link.textContent=action+' ↗';
  link.setAttribute('aria-label',action+' · '+[record.title,displayEdition(record.version)].filter(Boolean).join(' · ')+' (opens in a new tab)');
  return link;
}

export function mountListeningBrowser({dialog,detailActions,artwork,playCloud,pauseCurrent}) {
  const search=dialog.querySelector('#listeningSearch'),filter=dialog.querySelector('#listeningStatus');
  const availability=dialog.querySelector('#listeningAvailability');
  const count=dialog.querySelector('#listeningCount'),rows=dialog.querySelector('#listeningRows'),more=dialog.querySelector('#listeningMore');
  const releaseContainer=dialog.querySelector('[data-release-player]');
  const preview=mountReleasePlayer(releaseContainer,{onOpen:pauseCurrent});
  const covers=new Map(artwork.map(record=>[record.id,record.cover]));
  const cloudBySource=new Map();
  const rowLabel=record=>[record.title,record.version,record.era,record.status,record.duration].join('|');
  const labels=new Set(),repeated=new Set();
  for (const record of listeningRecordings) {
    const key=rowLabel(record);
    if (labels.has(key)) repeated.add(key);
    labels.add(key);
  }
  let matches=[],drawn=0,detail=null,nativePage='';

  function addCloudAction(container,record) {
    if (!cloudBySource.get(record.id)) return;
    const button=document.createElement('button');
    button.className='secondary';button.type='button';button.textContent='Play in WRLD Archives';button.dataset.cloudPlay=record.id;
    button.onclick=()=>{
      const item=cloudBySource.get(record.id);
      if (!item) return;
      preview.close();
      container.closest('dialog')?.close();
      void playCloud(item);
    };
    container.append(button);
  }
  function drawDetail() {
    detailActions.replaceChildren();detailActions.hidden=!detail && !nativePage;
    if (detail) {
      addCloudAction(detailActions,detail);
      detailActions.append(sourceLink(detail));
    }
    if (nativePage) {
      const link=document.createElement('a');
      link.className='sourceLink';link.href=nativePage;link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Open external player ↗';
      detailActions.append(link);
    }
  }
  function appendRows(amount) {
    const page=matches.slice(drawn,drawn+amount),fragment=document.createDocumentFragment();
    for (const record of page) {
      const row=document.createElement('li');row.dataset.recording=record.id;
      const tile=document.createElement('span');tile.className='listeningCover';tile.setAttribute('aria-hidden','true');
      const cover=covers.get(record.id);
      if (cover) {
        const img=document.createElement('img');img.alt='';img.loading='lazy';img.width=48;img.height=48;
        img.onerror=()=>img.remove();img.src=cover;tile.append(img);
      }
      const info=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');
      info.className='listeningInfo';title.textContent=record.title;
      meta.textContent=[listingStatusNames[record.status],displayEdition(record.version),record.era,duration(record.duration),repeated.has(rowLabel(record)) ? record.id : ''].filter(Boolean).join(' · ');
      info.append(title,meta);
      const actions=document.createElement('div');actions.className='listeningActions';
      addCloudAction(actions,record);
      if (preview.canPlay(record)) {
        const button=document.createElement('button');button.type='button';button.className='secondary';button.dataset.releasePreview=record.id;
        button.textContent='Official preview';button.onclick=()=>preview.open(record);actions.append(button);
      }
      actions.append(sourceLink(record));row.append(tile,info,actions);fragment.append(row);
    }
    rows.append(fragment);drawn+=page.length;more.hidden=drawn>=matches.length;
    count.textContent=matches.length ? number(matches.length)+' matching '+(matches.length===1?'entry':'entries')+(drawn<matches.length?' · showing '+number(drawn):'') : 'No matching entries. Try another title, version or filter.';
  }
  function render(limit=pageSize) {
    matches=searchListeningSources(search.value,filter.value);
    if (availability.value==='cloud') matches=matches.filter(record=>cloudBySource.get(record.id));
    if (availability.value==='source') matches=matches.filter(record=>record.hasAudio && !cloudBySource.get(record.id));
    drawn=0;rows.replaceChildren();appendRows(limit);
  }
  function filterChanged() {preview.close();render()}
  search.addEventListener('input',filterChanged);filter.addEventListener('change',filterChanged);availability.addEventListener('change',filterChanged);
  dialog.addEventListener('close',()=>preview.close());
  dialog.querySelector('[data-listening-close]').onclick=()=>dialog.close();
  more.onclick=()=>{const next=drawn;appendRows(pageSize);rows.children[next]?.querySelector('button,a')?.focus()};
  return {
    open() {
      search.value='';filter.value='all';availability.value='all';preview.close();render();dialog.showModal();search.focus();
    },
    setDetail(track,reviewedPage,nativeTrack=track) {
      detail=listeningSourceForTrack(track,reviewedPage);nativePage=nativeListeningUrl(nativeTrack);drawDetail();
    },
    setCloudItems(items) {
      cloudBySource.clear();
      for (const item of items) {
        const id=cloudListeningEdition(item);
        if (!id) continue;
        const prior=cloudBySource.get(id);
        if (prior===undefined) cloudBySource.set(id,item);
        else if (prior && (prior.size!==item.size || !(prior.etag && item.etag===prior.etag || prior.fingerprint && item.fingerprint===prior.fingerprint))) cloudBySource.set(id,null);
      }
      drawDetail();if (dialog.open) render(Math.max(pageSize,drawn));
    }
  };
}
