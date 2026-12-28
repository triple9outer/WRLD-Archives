const byId = id => document.getElementById(id);
const viewControls = {
  queue: 'normalQueueView', lyrics: 'playerLyricsView', notes: 'normalNotesView',
  credits: 'normalCreditsView', art: 'playerArtView'
};

export function normalPlayerView(requested) {
  const view = Object.hasOwn(viewControls, requested) ? requested : 'lyrics';
  byId('nowPlayingDialog').dataset.view = view;
  for (const [name, id] of Object.entries(viewControls)) {
    byId(id).setAttribute('aria-pressed', String(name === view));
  }
  byId('normalDockLyrics').setAttribute('aria-pressed', String(view === 'lyrics' && byId('nowPlayingDialog').open));
  return view;
}

export function normalPlayerTrack(track, {artists, canEdit}) {
  const favorite = byId('normalDockFavorite');
  favorite.disabled = !canEdit;
  favorite.setAttribute('aria-pressed', String(!!track?.favorite));
  favorite.title = track?.favorite ? 'Remove from favorites' : 'Add to favorites';
  favorite.setAttribute('aria-label', favorite.title);
  byId('normalOriginName').textContent = track?.source === 'local-drive' ? 'Drive library' :
    track?.source === 'public-cloud' ? 'Cloud audio' : 'Library';
  const edition = byId('normalEdition');
  edition.textContent = [track?.version, track?.era].filter(Boolean).join(' · ');
  edition.hidden = !edition.textContent;
  byId('normalSongDetails').disabled = !track;
  const credits = byId('normalCredits');
  credits.replaceChildren();
  const fields = [
    ['Artist', artists], ['Recording',track?.title], ['Version',track?.version],
    ['Album',track?.album], ['Producer',track?.producers], ['Engineer',track?.engineers],
    ['Recorded',track?.recorded], ['Studio',track?.location]
  ];
  for (const [label, value] of fields.filter(([,value])=>value)) {
    const term = document.createElement('dt'), detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = String(value);
    credits.append(term, detail);
  }
  if (!track) credits.textContent = 'Choose a recording to see its credits.';
  const note = byId('normalNoteText');
  if (note.dataset.trackId !== (track?.id || '')) {
    note.dataset.trackId = track?.id || '';
    note.value = track?.notes || '';
    byId('normalNoteStatus').textContent = '';
  }
  note.disabled = !canEdit;
  byId('normalNoteSave').disabled = !canEdit;
}

export function mountNormalPlayer({openPlayer, setView, getTrack, showDetails, expandDock, saveNote}) {
  const dialog = byId('nowPlayingDialog'), dock = byId('player');
  const home = document.createComment('Playback controls');
  dock.before(home);
  const wide = matchMedia('(min-width:701px)');
  function positionDock() {
    // Only the controls move into the modal. The audio element keeps its original parent.
    if (dialog.open && wide.matches) {
      if (dock.parentNode !== dialog) dialog.append(dock);
    } else if (dock.parentNode !== home.parentNode) home.after(dock);
    const close = dialog.open && wide.matches;
    byId('normalDockExpand').title = close ? 'Close full player' : 'Open full player';
    byId('normalDockExpand').setAttribute('aria-label', byId('normalDockExpand').title);
    byId('normalDockLyrics').setAttribute('aria-pressed', String(close && dialog.dataset.view === 'lyrics'));
  }
  new MutationObserver(positionDock).observe(dialog, {attributes:true, attributeFilter:['open']});
  wide.addEventListener('change', positionDock);

  for (const [target, source] of [
    ['nowPlayingShuffle','shuffleTrack'], ['nowPlayingPrevious','previousTrack'],
    ['nowPlayingToggle','playerCompactToggle'], ['nowPlayingNext','nextTrack'],
    ['nowPlayingRepeat','repeatTrack'], ['nowPlayingFavorite','normalDockFavorite']
  ]) {
    byId(target).replaceChildren(...Array.from(byId(source).querySelectorAll('svg'), svg=>svg.cloneNode(true)));
  }

  const openView = view => {
    if (!dialog.open) openPlayer();
    setView(view);
  };
  byId('normalDockLyrics').onclick = () => openView('lyrics');
  byId('normalDockExpand').onclick = () => dialog.open ? dialog.close() : openPlayer();
  byId('normalDockFavorite').onclick = () => byId('nowPlayingFavorite').click();
  byId('normalQueueView').onclick = () => setView('queue');
  byId('normalNotesView').onclick = () => setView('notes');
  byId('normalCreditsView').onclick = () => setView('credits');
  byId('normalMini').onclick = () => byId('soundMiniOpen').click();
  byId('normalSongDetails').onclick = () => {
    const track = getTrack();
    if (track) showDetails(track);
  };
  byId('normalTools').onclick = () => {
    const options = byId('nowPlayerOptions');
    options.open = !options.open;
    if (options.open) options.querySelector('summary').focus();
  };
  dialog.addEventListener('click', event => {
    const options=byId('nowPlayerOptions');
    if (options.open && !options.contains(event.target) && !byId('normalTools').contains(event.target)) options.open=false;
  });
  dialog.addEventListener('close', () => { byId('nowPlayerOptions').open = false; });
  byId('normalDockOptions').onclick = () => { dialog.close(); expandDock(); };
  byId('normalNoteSave').onclick = () => {
    const note = byId('normalNoteText'), track = getTrack();
    if (track?.id === note.dataset.trackId && saveNote(track.id, note.value)) {
      byId('normalNoteStatus').textContent = 'Saved on this device.';
    }
  };
  const fullscreen = byId('normalFull');
  if (!document.fullscreenEnabled) fullscreen.hidden = true;
  else {
    fullscreen.onclick = () => {
      const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      action.catch(()=>{});
    };
    document.addEventListener('fullscreenchange', () => {
      fullscreen.title = document.fullscreenElement ? 'Leave fullscreen' : 'Enter fullscreen';
      fullscreen.setAttribute('aria-label',fullscreen.title);
    });
  }
}
