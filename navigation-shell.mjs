// Extend the existing archive navigation without replacing its route or player handlers.
const lines = {
  back: 'm14 6-6 6 6 6',
  forward: 'm10 6 6 6-6 6',
  chat: 'M4 4.5h12v10H9l-4 3v-3H3v-10z M18.5 9H21v12l-4-2.5h-6V17',
  star: 'm12 3 2.6 5.8 6.4.7-4.8 4.4 1.3 6.4-5.5-3.2-5.5 3.2 1.3-6.4L3 9.5l6.4-.7Z',
  menu: 'M4 6h16M4 12h16M4 18h16'
};

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  path.setAttribute('d', lines[name]);
  svg.append(path);
  return svg;
}

function iconButton(label, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'shellIconButton';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(name));
  return button;
}

function navSection(title, items, before) {
  const heading = document.createElement('div');
  heading.className = 'sideLabel';
  heading.textContent = title;
  const group = document.createElement('nav');
  group.className = 'sideNav';
  group.setAttribute('aria-label', title);
  before.before(heading, group);
  group.append(...items);
}

function installHistory(trail) {
  const back = iconButton('Back in archive', 'back');
  const forward = iconButton('Forward in archive', 'forward');
  const controls = document.createElement('div');
  controls.className = 'shellHistory';
  controls.append(back, forward);
  trail.prepend(controls);

  // Only travel between archive entries. Arriving from a search engine should
  // never enable a button that takes a listener out of their library.
  const indexKey = 'wrldNavIndex';
  const endKey = 'wrldNavEnd';
  let index = history.state?.[indexKey] ?? 0;
  let end = index;
  try {
    if (Number.isInteger(history.state?.[indexKey])) end = Math.max(index, Number(sessionStorage.getItem(endKey)) || 0);
  } catch {}
  function stamp() {
    try { history.replaceState({...history.state, [indexKey]:index}, ''); } catch {}
    try { sessionStorage.setItem(endKey, String(end)); } catch {}
  }
  stamp();
  function refresh() {
    const nav = window.navigation;
    if (nav?.currentEntry && nav.entries) {
      const entries = nav.entries();
      const current = entries.findIndex(entry => entry.key === nav.currentEntry.key);
      const inside = entry => {
        if (!entry?.sameDocument || !entry.url) return false;
        const url = new URL(entry.url);
        return url.origin === location.origin && url.pathname === location.pathname;
      };
      back.disabled = !inside(entries[current - 1]);
      forward.disabled = !inside(entries[current + 1]);
    } else {
      back.disabled = index <= 0;
      forward.disabled = index >= end;
    }
  }
  window.addEventListener('hashchange', () => {
    const visitedIndex = history.state?.[indexKey];
    if (Number.isInteger(visitedIndex)) index = visitedIndex;
    else { index++; end = index; stamp(); }
    refresh();
  });
  window.navigation?.addEventListener('currententrychange', refresh);
  window.addEventListener('pageshow', refresh);
  back.onclick = () => history.back();
  forward.onclick = () => history.forward();
  refresh();
}

export function mountNavigationShell() {
  const sidebar = document.getElementById('sidebar');
  const bar = document.querySelector('.studioBar');
  if (!sidebar || !bar || bar.classList.contains('archiveShellHeader')) return;
  const byId = id => document.getElementById(id);
  const trail = bar.querySelector('.studioTrail');
  const home = sidebar.querySelector('[data-nav="homeHub"]');
  const archiveGroup = home.closest('nav');
  const archiveHeading = archiveGroup.previousElementSibling;
  const explore = byId('sideDesktopMode').closest('nav');
  document.body.classList.add('archiveShell');
  bar.classList.add('archiveShellHeader');
  home.classList.add('shellHome');
  archiveGroup.setAttribute('aria-label', 'Archive');
  archiveHeading.textContent = 'Archive';
  archiveHeading.before(home);
  const grails = document.createElement('button');
  grails.type = 'button';
  grails.className = 'sideLink';
  grails.append(icon('star'), document.createTextNode('Grails'));
  grails.firstChild.classList.add('sideIcon');
  grails.onclick = () => {
    if (sidebar.classList.contains('open')) byId('sideClose').click();
    byId('homeOpenGrails').click();
  };
  archiveGroup.append(grails);
  navSection('Archive tools', [byId('sideLibraryCheckup'), byId('sideAppearance'), byId('sideAccount'), sidebar.querySelector('[data-nav="guide"]')], explore.nextElementSibling);

  for (const link of sidebar.querySelectorAll('.sideLink')) {
    // Keep accessible link names and keyboard tooltips when the rail shows icons only.
    const label = document.createElement('span');
    label.className = 'shellLinkLabel';
    const text = [...link.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (text) { label.textContent = text.textContent.trim(); text.replaceWith(label); link.title = label.textContent; }
    if (link.getAttribute('aria-haspopup') === 'dialog' || ['sideLyricsLibrary','sideCloudAudio','sideVisualizer','sideDesktopMode','sideMixLab','sideWrldReplay','sideLibraryCheckup','studioPlaylists'].includes(link.id)) {
      link.classList.add('shellOpensView');
    }
  }

  const tools = document.createElement('div');
  tools.className = 'shellHeaderTools';
  const party = iconButton('Open listening party', 'chat');
  party.onclick = () => byId('sideListenParty').click();
  const menu = byId('menuToggle');
  menu.replaceChildren(icon('menu'));
  tools.append(party, byId('archiveAccount'), menu);
  bar.append(tools);
  const mark = sidebar.querySelector('.studioMark').cloneNode(true);
  trail.querySelector('.studioHomeLink').replaceChildren(mark);
  installHistory(trail);

  const railButton = iconButton('Collapse sidebar', 'back');
  railButton.id = 'archiveRailToggle';
  railButton.setAttribute('aria-controls', 'sidebar');
  sidebar.after(railButton);
  const railKey = 'wrld-icon-sidebar';
  let collapsed = false;
  try { collapsed = localStorage.getItem(railKey) === 'true'; } catch {}
  function updateRail() {
    document.body.classList.toggle('archiveRailCollapsed', collapsed);
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    railButton.setAttribute('aria-label', label);
    railButton.title = label;
    railButton.setAttribute('aria-expanded', String(!collapsed));
  }
  railButton.onclick = () => {
    collapsed = !collapsed;
    updateRail();
    try { localStorage.setItem(railKey, String(collapsed)); } catch {}
  };
  updateRail();

  const narrow = window.matchMedia('(max-width:700px)');
  const more = byId('mobileMoreButton');
  more.setAttribute('aria-controls', 'sidebar');
  let opener = menu;
  let previousOpen = false;
  [more, menu].forEach(button => button.addEventListener('pointerdown', () => { opener = button; }));
  [more, menu].forEach(button => button.addEventListener('keydown', () => { opener = button; }));
  function drawerState() {
    const opened = narrow.matches && sidebar.classList.contains('open');
    sidebar.inert = narrow.matches && !opened;
    document.body.classList.toggle('archiveDrawerOpen', opened);
    more.setAttribute('aria-expanded', String(opened));
    if (opened && !previousOpen) byId('sideClose').focus({preventScroll:true});
    if (!opened && previousOpen && narrow.matches && !document.querySelector('dialog[open]') && (sidebar.contains(document.activeElement) || document.activeElement === document.body)) opener.focus({preventScroll:true});
    previousOpen = opened;
  }
  new MutationObserver(drawerState).observe(sidebar, {attributes:true, attributeFilter:['class']});
  narrow.addEventListener('change', () => {
    if (!narrow.matches) byId('sideClose').click();
    drawerState();
  });
  document.addEventListener('keydown', event => {
    if (!previousOpen || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); byId('sideClose').click(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...sidebar.querySelectorAll('button:not(:disabled),a[href]')].filter(el => el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  drawerState();
}
