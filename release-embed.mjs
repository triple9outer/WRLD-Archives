import releases from './release-embed-data.mjs';

const releasesBySource = new Map(releases.map(row=>[row[0],row]));

export function releasePreview(record) {
  if (record?.status !== 'released') return null;
  const row=releasesBySource.get(record.id);
  if (!row) return null;
  const [,songId,trackUrl]=row;
  let url;
  try { url=new URL(trackUrl); } catch { return null; }
  if (url.origin!=='https://music.apple.com' || !/^\/us\/album\/[^/]+\/\d+$/.test(url.pathname) ||
      !/^[1-9]\d+$/.test(String(songId)) || url.searchParams.get('i')!==String(songId)) return null;
  const page=url.href;
  url.hostname='embed.music.apple.com';
  return {page,embed:url.href};
}

export function mountReleasePlayer(container, {onOpen}={}) {
  let opener=null;
  function close() {
    const restoreFocus=container.contains(document.activeElement);
    container.replaceChildren();
    container.hidden=true;
    if (restoreFocus && opener?.isConnected) opener.focus({preventScroll:true});
    opener=null;
  }
  function open(record) {
    const preview=releasePreview(record);
    if (!preview) return;
    close();
    opener=document.activeElement;
    const heading=document.createElement('strong');
    heading.textContent=record.title+' · Official preview';
    const dismiss=document.createElement('button');
    dismiss.type='button';
    dismiss.className='secondary';
    dismiss.textContent='Close preview';
    dismiss.onclick=close;
    const player=document.createElement('a');
    player.className='sourceLink';
    player.href=preview.embed;
    player.target='_blank';
    player.rel='noopener noreferrer';
    player.textContent='Play official preview ↗';
    player.setAttribute('aria-label','Play the official preview of '+record.title+' (opens in a new tab)');
    player.onclick=()=>onOpen?.();
    const link=document.createElement('a');
    link.className='sourceLink';
    link.href=preview.page;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent='Official release page ↗';
    const header=document.createElement('div');
    header.className='featureDialogActions';
    header.append(heading,dismiss);
    const actions=document.createElement('div');
    actions.className='listeningActions';
    actions.append(player,link);
    container.append(header,actions);
    container.hidden=false;
    player.focus({preventScroll:true});
    container.scrollIntoView({block:'nearest'});
  }
  return {canPlay:record=>Boolean(releasePreview(record)),open,close};
}
