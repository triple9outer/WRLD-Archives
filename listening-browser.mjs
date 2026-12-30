import { listingStatusNames, listeningRecordings, listeningSourceById, listeningSourceForTrack, listeningVersionsFor, searchListeningSources } from './listening-sources.mjs';
import { identifiedLeakEdition } from './latest-leaks.mjs';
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

export function mountListeningBrowser({dialog,detailActions,playCloud,localRecording,playLocal,pauseCurrent,onCloudChange}) {
  const search=dialog.querySelector('#listeningSearch'),filter=dialog.querySelector('#listeningStatus');
  const availability=dialog.querySelector('#listeningAvailability');
  const count=dialog.querySelector('#listeningCount'),rows=dialog.querySelector('#listeningRows'),more=dialog.querySelector('#listeningMore');
  const shell=dialog.querySelector('.featureDialogShell'),heading=dialog.querySelector('#listeningTitle');
  const filters=dialog.querySelector('.listeningFilters'),intro=heading.parentElement.querySelector('p');
  const catalogTitle=heading.textContent;
  const back=document.createElement('button');
  back.type='button';back.className='secondary listeningBack';back.hidden=true;
  back.textContent='← Back to results';
  back.setAttribute('aria-describedby',heading.id);
  filters.after(back);
  const releaseContainer=dialog.querySelector('[data-release-player]');
  const preview=mountReleasePlayer(releaseContainer,{onOpen:pauseCurrent});
  const cloudBySource=new Map();
  const rowLabel=record=>[record.title,record.version,record.era,record.status,record.duration].join('|');
  const labels=new Set(),repeated=new Set();
  for (const record of listeningRecordings) {
    const key=rowLabel(record);
    if (labels.has(key)) repeated.add(key);
    labels.add(key);
  }
  let matches=[],drawn=0,detail=null,nativePage='',selected=null,resultScroll=0;

  function canPlay(id) {
    return Boolean(cloudBySource.get(id) || localRecording(id));
  }
  function playEdition(id,activeDialog=dialog) {
    const item=cloudBySource.get(id);
    const track=item ? null : localRecording(id);
    if (!item && !track) return false;
    preview.close();
    if (activeDialog?.open) activeDialog.close();
    if (item) void playCloud(item);
    else void playLocal(track);
    return true;
  }
  function addPlaybackAction(container,id) {
    if (!canPlay(id)) return;
    const button=document.createElement('button');
    button.className='secondary';button.type='button';button.textContent='Play in WRLD Archives';button.dataset.playEdition=id;
    button.onclick=()=>playEdition(id,container.closest('dialog'));
    container.prepend(button);
  }
  function drawDetail() {
    detailActions.replaceChildren();detailActions.hidden=!detail && !nativePage;
    if (detail) {
      addPlaybackAction(detailActions,detail.id);
      detailActions.append(sourceLink(detail));
    }
    if (nativePage) {
      const link=document.createElement('a');
      link.className='sourceLink';link.href=nativePage;link.target='_blank';link.rel='noopener noreferrer';
      link.textContent='Open external player ↗';
      detailActions.append(link);
    }
  }
  function makeRow(record) {
    const row=document.createElement('li');row.dataset.recording=record.id;
    const tile=document.createElement('span');tile.className='listeningCover';tile.setAttribute('aria-hidden','true');
    const cover=record.cover;
    if (cover) {
      const img=document.createElement('img');img.alt='';img.loading='lazy';img.width=48;img.height=48;
      img.onerror=()=>img.remove();img.src=cover;tile.append(img);
    }
    const info=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');
    info.className='listeningInfo';title.textContent=record.title;
    meta.textContent=[listingStatusNames[record.status],displayEdition(record.version),record.era,selected ? '' : duration(record.duration),repeated.has(rowLabel(record)) ? record.id : ''].filter(Boolean).join(' · ');
    info.append(title,meta);
    const actions=document.createElement('div');actions.className='listeningActions';
    const versions=selected ? 0 : listeningVersionsFor(record.id).length;
    if (versions>1) {
      const button=document.createElement('button');
      button.type='button';button.className='secondary';button.dataset.listeningVersions=record.id;
      button.textContent='Versions ('+versions+')';
      button.setAttribute('aria-label','Browse '+versions+' versions of '+record.title);
      button.onclick=()=>showVersions(record);
      actions.append(button);
    }
    addPlaybackAction(actions,record.id);
    if (preview.canPlay(record)) {
      const button=document.createElement('button');button.type='button';button.className='secondary';button.dataset.releasePreview=record.id;
      button.textContent='Official preview';button.onclick=()=>preview.open(record);actions.append(button);
    }
    actions.append(sourceLink(record));row.append(tile,info);
    if (selected) {
      const length=document.createElement('span');length.className='listeningDuration';
      length.textContent=duration(record.duration) || 'Length unlisted';
      if (selected.id===record.id) {
        const origin=document.createElement('small');origin.textContent='Selected edition';origin.className='listeningOrigin';
        info.prepend(origin);
      }
      row.append(length);
    }
    row.append(actions);
    return row;
  }
  function appendRows(amount) {
    const page=matches.slice(drawn,drawn+amount);
    rows.append(...page.map(makeRow));drawn+=page.length;more.hidden=drawn>=matches.length;
    count.textContent=matches.length ? number(matches.length)+' matching '+(matches.length===1?'entry':'entries')+(drawn<matches.length?' · showing '+number(drawn):'') : 'No matching entries. Try another title, version or filter.';
  }
  function render(limit=pageSize,restoreId) {
    matches=searchListeningSources(search.value,filter.value);
    if (availability.value==='cloud') matches=matches.filter(record=>cloudBySource.get(record.id));
    if (availability.value==='source') matches=matches.filter(record=>record.hasAudio && !cloudBySource.get(record.id));
    if (restoreId) {
      const position=matches.findIndex(record=>record.id===restoreId)+1;
      limit=Math.max(limit,Math.ceil(position/pageSize)*pageSize);
    }
    drawn=0;rows.replaceChildren();appendRows(limit);
  }
  function setView(record) {
    selected=record;
    dialog.classList.toggle('listeningVersions',Boolean(record));
    filters.hidden=Boolean(record);intro.hidden=Boolean(record);back.hidden=!record;
    heading.textContent=record ? 'Versions of '+record.title : catalogTitle;
    rows.setAttribute('aria-label',record ? 'Versions of '+record.title : 'Matching recordings');
  }
  function showVersions(record) {
    resultScroll=shell.scrollTop;
    preview.close();setView(record);
    const versions=listeningVersionsFor(record.id);
    rows.replaceChildren(makeRow(record),...versions.filter(item=>item.id!==record.id).map(makeRow));
    more.hidden=true;
    count.textContent=number(Math.max(1,versions.length))+(versions.length>1?' catalog versions':' catalog version');
    shell.scrollTop=0;back.focus({preventScroll:true});
  }
  function backToResults() {
    const id=selected.id;
    preview.close();setView(null);render(Math.max(pageSize,drawn),id);
    const opener=rows.querySelector('[data-listening-versions="'+id+'"]');
    if (opener) {
      shell.scrollTop=resultScroll;
      opener.focus({preventScroll:true});
      opener.scrollIntoView({block:'nearest'});
    } else {
      shell.scrollTop=0;search.focus({preventScroll:true});
    }
  }
  back.onclick=backToResults;
  dialog.addEventListener('cancel',event=>{
    if (selected) {event.preventDefault();backToResults()}
  });
  function refreshVisibleCloudActions() {
    for (const row of rows.children) {
      const container=row.querySelector('.listeningActions');
      const button=container.querySelector('[data-play-edition]');
      if (canPlay(row.dataset.recording)) {
        if (!button) addPlaybackAction(container,row.dataset.recording);
      } else if (button) {
        if (button===document.activeElement) container.querySelector('a').focus({preventScroll:true});
        button.remove();
      }
    }
  }
  function filterChanged() {preview.close();render()}
  search.addEventListener('input',filterChanged);filter.addEventListener('change',filterChanged);availability.addEventListener('change',filterChanged);
  dialog.addEventListener('close',()=>{if (!dialog.open) preview.close()});
  dialog.querySelector('[data-listening-close]').onclick=()=>dialog.close();
  more.onclick=()=>{const next=drawn;appendRows(pageSize);rows.children[next]?.querySelector('button,a')?.focus()};
  return {
    open(query='',status='all') {
      search.value=query;
      filter.value=Array.from(filter.options).some(option=>option.value===status) ? status : 'all';
      availability.value='all';preview.close();setView(null);render();dialog.showModal();shell.scrollTop=0;search.focus();
    },
    openRecording(id) {
      const record = listeningSourceById(id);
      if (!record) return;
      this.open(record.title);
      showVersions(record);
    },
    hasCloud: id => !!cloudBySource.get(id),
    playCloudEdition(id) {
      const item=cloudBySource.get(id);
      if (!item) return false;
      preview.close();
      void playCloud(item,undefined,{cloudOnly:true});
      return true;
    },
    canPlay, playEdition,
    setDetail(track,reviewedPage,nativeTrack=track) {
      detail=listeningSourceForTrack(track,reviewedPage);nativePage=nativeListeningUrl(nativeTrack);drawDetail();
    },
    setCloudItems(items) {
      cloudBySource.clear();
      for (const item of items) {
        const id=cloudListeningEdition(item) || identifiedLeakEdition(item);
        if (!id) continue;
        const prior=cloudBySource.get(id);
        if (prior===undefined) cloudBySource.set(id,item);
        else if (prior && (prior.size!==item.size || !(prior.etag && item.etag===prior.etag || prior.fingerprint && item.fingerprint===prior.fingerprint))) cloudBySource.set(id,null);
      }
      drawDetail();
      onCloudChange?.();
      if (dialog.open) {
        if (selected || availability.value==='all') refreshVisibleCloudActions();
        else render(Math.max(pageSize,drawn));
      }
    }
  };
}
