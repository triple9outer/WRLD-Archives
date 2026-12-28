// Small monochrome interface icons, drawn on the same 24px grid.
const strokes = {
  home:'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z',
  search:'M20 20l-4.8-4.8 M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  tracker:'M3 6h2m3 0h13M3 12h2m3 0h13M3 18h2m3 0h13',
  versions:'m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  albums:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M6.5 11a5.7 5.7 0 0 1 4.5-4.5',
  projects:'M3 7h6l2 2h10v10H3z M3 7V5h6l2 2h8',
  heart:'M20 5.5c-2.5-2.1-6-.9-8 1.5-2-2.4-5.5-3.6-8-1.5-3.1 2.7-1.5 6.3 1.4 9.2L12 21l6.6-6.3c2.9-2.9 4.5-6.5 1.4-9.2Z',
  playlist:'M3 5h16M3 10h11M3 15h6m5-2 7 4-7 4z',
  drive:'M3 15 6 5h12l3 10v4H3z M3 15h18m-4 2h1',
  cloud:'M6.5 18a4.5 4.5 0 0 1-.8-8.9A6.3 6.3 0 0 1 18 8.5a4.8 4.8 0 0 1-.2 9.5z',
  plus:'M12 4v16M4 12h16', more:'M4 7h16M4 12h16M4 17h16',
  account:'M12 3.7a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z M4.5 20c0-4.2 3.4-6.8 7.5-6.8s7.5 2.6 7.5 6.8',
  music:'M9 17V5l11-2v12M9 17c0 3-6 4-6 1s6-4 6-1Zm11-2c0 3-6 4-6 1s6-4 6-1Z',
  wave:'M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4',
  display:'M3 4h18v13H3z M12 17v3m-4 1h8',
  book:'M4 4h7l1 2 1-2h7v15h-7l-1 1-1-1H4z M12 6v14',
  spark:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z',
  people:'M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M2 19c0-4 3-6 7-6s7 2 7 6m1-14a3 3 0 0 1 0 5m1 3c3 0 4 3 4 6',
  settings:'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 3v6M7 9v6m9 0v6'
};
const linkIcons = {
  homeHub:'home',explorer:'albums',catalog:'search',list:'tracker',releasedProjects:'albums',projects:'projects',reimagined:'spark',guide:'book',player:'playlist',addForm:'plus',
  sideListening:'versions',studioLiked:'heart',studioPlaylists:'playlist',sideDriveLibrary:'drive',sideCloudAudio:'cloud',sideAccount:'account',sideAddAudioFiles:'plus',sideMixLab:'settings',sideVisualizer:'wave',sideDesktopMode:'display',sideLibraryCheckup:'drive',sideLyricsLibrary:'book',sideListenParty:'people',sideFanRoom:'people',sideWrldReplay:'albums',sideAppearance:'settings',mobileMoreButton:'more'
};
function paintIcons() {
  const ns='http://www.w3.org/2000/svg';
  for(const el of document.querySelectorAll('.sideIcon,.mobileNavIcon,[data-icon]')) {
    const link=el.closest('a,button'), name=el.dataset.icon || linkIcons[link?.id || link?.dataset.nav];
    if (!strokes[name]) continue;
    const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',strokes[name]); svg.append(path); el.replaceChildren(svg);
    el.setAttribute('aria-hidden','true');
  }
}
const routes = {homeHub:['home','Home'],explorer:['explorer','Archive explorer'],catalog:['search','Search'],list:['library','Song tracker'],releasedProjects:['albums','Released albums'],projects:['projects','Unreleased projects'],addForm:['import','Add a track'],guide:['guide','Archive Guide'],reimagined:['reimagined','Reimagined Discography']};

// Each visit has its own browser history entry, even when several albums share #list.
export function createCatalogViewHistory({history, location, read, restore}) {
  const key = 'wrldCatalogView';
  let route = '';
  function remember() {
    if (!route || route !== location.hash) return;
    const current = {route, view: read()};
    if (JSON.stringify(history.state?.[key]) === JSON.stringify(current)) return;
    try { history.replaceState({...history.state, [key]: current}, ''); } catch {}
  }
  function activate() {
    route = ['#list', '#catalog'].includes(location.hash) ? location.hash : '';
    if (!route) return;
    const entry = history.state?.[key];
    if (entry?.route === route && entry.view && typeof entry.view === 'object') {
      restore(entry.view);
    } else {
      remember();
    }
  }
  return {activate, remember};
}

export function mountStudioShell({ reset, describeLibrary, showPlaylists, readView, restoreView }) {
  paintIcons();
  const byId=id=>document.getElementById(id), library=byId('archiveCatalogView');
  const search=byId('search'), recentBox=byId('studioRecentSearches'), field=byId('studioSearchForm');
  const catalogHistory = createCatalogViewHistory({history, location, read: readView, restore: restoreView});
  const key='wrld-recent-searches-v1';
  let recent=[];
  try { const saved=JSON.parse(localStorage.getItem(key)); if(Array.isArray(saved)) recent=saved.filter(v=>typeof v==='string' && v.trim()).slice(0,5); } catch {}
  function paintRecents() {
    recentBox.replaceChildren();
    if (search.value.trim() || !recent.length) {recentBox.hidden=true;return;}
    recentBox.hidden=false;
    const label=document.createElement('span');label.textContent='Recent searches';recentBox.append(label);
    for (const query of recent) {
      const button=document.createElement('button');button.type='button';button.textContent=query;
      button.onclick=()=>{search.value=query;search.dispatchEvent(new Event('input'));search.focus();};
      recentBox.append(button);
    }
    const clear=document.createElement('button');clear.type='button';clear.textContent='Clear';clear.className='clearRecent';
    clear.onclick=()=>{recent=[];try{localStorage.removeItem(key)}catch{}paintRecents();search.focus()};
    recentBox.append(clear);
  }
  function screen() {
    const anchor=location.hash.slice(1).split('/')[0];
    const [view,label]=routes[anchor]||routes.homeHub;
    library.dataset.screen=view;
    byId('studioLocation').textContent=label;
    byId('studioTitle').textContent=view==='search'?'Search':describeLibrary();
    const liked=view==='library' && describeLibrary()==='Liked songs';
    const drive=view==='library' && describeLibrary()==='Drive songs';
    document.querySelectorAll('#sidebar .sideLink,#mobileBottomNav [data-nav]').forEach(link=>{
      const current=link.id==='studioLiked'?liked:link.id==='sideDriveLibrary'?drive:
        link.dataset.nav===(routes[anchor]?anchor:'homeHub') && (!(liked||drive)||link.classList.contains('mobileNavLink'));
      link.classList.toggle('active',current);
      if(current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    paintRecents();
  }
  function enterSearch() {
    if (location.hash==='#catalog') return;
    const query=search.value;
    location.hash='catalog';reset();search.value=query;
    if(query)search.dispatchEvent(new Event('input'));
    screen();
  }
  // Focusing the header starts a fresh search even when arriving from a filtered album.
  search.addEventListener('focus',enterSearch);
  search.addEventListener('input',()=>{if(location.hash!=='#catalog')enterSearch();paintRecents()});
  field.addEventListener('submit',event=>{
    event.preventDefault();enterSearch();
    const query=search.value.trim();
    if(query){recent=[query,...recent.filter(q=>q.toLowerCase()!==query.toLowerCase())].slice(0,5);try{localStorage.setItem(key,JSON.stringify(recent));}catch{}}
    const first=byId('list').querySelector('button[data-song-details]');
    if(first)first.focus();else search.focus();
  });
  byId('studioShortcut').textContent=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K';
  window.addEventListener('keydown',event=>{
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
      event.preventDefault();search.focus();search.select();
    }
  });
  const sidebar=byId('sidebar');
  const closeMenu=()=>{if(sidebar.classList.contains('open')) byId('sideClose').click()};
  byId('studioLiked').onclick=()=>{reset();const f=byId('favoriteFilter');f.value='favorites';f.dispatchEvent(new Event('change'));location.hash='list';screen();closeMenu()};
  byId('studioPlaylists').onclick=()=>{closeMenu();showPlaylists()};
  document.querySelectorAll('a[data-nav="catalog"]').forEach(a=>a.addEventListener('click',event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();closeMenu();search.focus();enterSearch();search.select();
  }));
  document.querySelectorAll('a[data-nav="list"]').forEach(a=>a.addEventListener('click',event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();location.hash='list';reset();screen();
  }));
  document.querySelector('a[data-nav="player"]').addEventListener('click',event=>{event.preventDefault();byId('playerNowPlaying').click()});
  window.addEventListener('hashchange',()=>{
    catalogHistory.activate();
    screen();
    if (library.hidden) return;
    // These destinations are pages; each starts above its heading, independent of the previous scroll.
    if(routes[location.hash.slice(1)] || !location.hash)window.scrollTo({top:0,behavior:'instant'});
  });
  document.getElementById('catalog').addEventListener('click',event=>{
    if (event.target.closest('[data-catalog-filter]') && library.dataset.screen==='library') screen();
  });
  new MutationObserver(()=>{
    catalogHistory.remember();
    if(library.dataset.screen==='library'){const label=describeLibrary();if(byId('studioTitle').textContent!==label)screen()}
  }).observe(byId('visibleCount'),{childList:true});
  catalogHistory.activate();
  screen();
}
