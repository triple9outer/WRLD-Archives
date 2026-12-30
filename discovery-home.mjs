import { listeningRecordings, listeningSourceById, listingStatusNames } from './listening-sources.mjs';
import { discoveryLeaks, leakDate } from './latest-leaks.mjs';
import activity from './catalog-activity.mjs';

const formatCount = new Intl.NumberFormat();
const formatDate = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
const activityTime = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'});
const eraNames = {
  JUTE: 'Juiced Up', AFF: 'Affliction', HIH: 'Heartbroken in Hollywood', JW999: 'JuiceWRLD 9 9 9',
  BDM: 'Bingedrinkingmusic', ND: "Nothing’s Different", GBGR: 'Goodbye & Good Riddance', WOD: 'WRLD on Drugs',
  DRFL: 'Death Race for Love', OUT: 'Outsiders', POST: 'Posthumous'
};

function createElement(tag, className, content) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (content) el.textContent = content;
  return el;
}

function control(className, label, action) {
  const el = createElement('button', className);
  el.type = 'button';
  el.setAttribute('aria-label', label);
  el.addEventListener('click', action);
  return el;
}

function icon(name) {
  const paths = {
    radio: '<circle cx="12" cy="12" r="2"/><path d="M7.7 7.8a6 6 0 0 0 0 8.4m8.6-8.4a6 6 0 0 1 0 8.4M4.5 4.6a10.5 10.5 0 0 0 0 14.8m15-14.8a10.5 10.5 0 0 1 0 14.8"/>',
    play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
    details: '<path d="M7 17 17 7M7 7h10v10"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    right: '<path d="m10 6 6 6-6 6"/>'
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = paths[name];
  return svg;
}

function dateLabel(day) {
  return formatDate.format(new Date(day + 'T00:00:00Z'));
}

function artwork(row, hero = false) {
  const frame = createElement('span', 'discovery-art');
  frame.setAttribute('aria-hidden', 'true');
  if (row.cover) {
    const img = createElement('img');
    img.alt = '';
    img.width = hero ? 320 : 50;
    img.height = img.width;
    if (hero) img.fetchPriority = 'high';
    img.addEventListener('error', () => img.remove(), {once: true});
    img.src = row.cover;
    frame.append(img);
  }
  return frame;
}

function activityList(entries, openRecording) {
  const list = createElement('ul', 'discovery-activity-list');
  for (const entry of entries) {
    const row = createElement('li', 'discovery-activity-row');
    const recording = entry.editionId && listeningSourceById(entry.editionId);
    const title = recording
      ? control('discovery-activity-link', 'View ' + entry.title, () => openRecording(recording.id))
      : createElement('strong');
    title.textContent = entry.title;
    const info = createElement('div', 'discovery-activity-info');
    info.append(createElement('small', '', entry.label), title);
    const when = createElement('time', '', activityTime.format(new Date(entry.at)));
    when.dateTime = entry.at;
    row.append(info, when);
    list.append(row);
  }
  return list;
}

function catalogActivity(openRecording) {
  const section = createElement('section', 'discovery-activity');
  const heading = createElement('h2', '', 'Catalog updates');
  heading.id = 'discoveryActivityHeading';
  section.setAttribute('aria-labelledby', heading.id);
  section.append(heading, activityList(activity.entries.slice(0, 3), openRecording));
  if (activity.entries.length > 3) {
    const older = createElement('details');
    older.append(createElement('summary', '', 'More updates'), activityList(activity.entries.slice(3), openRecording));
    section.append(older);
  }
  return section;
}

export function mountDiscoveryHome({openRecording, openCatalog, playable, play}) {
  const home = document.getElementById('homeHub');
  const root = createElement('section', 'discovery-home');
  root.setAttribute('aria-labelledby', 'discoveryHeading');
  home.prepend(root);

  const listeningRoom = document.getElementById('sideListenParty');
  if (listeningRoom) {
    const invite = control('discovery-invite', 'Open listening party', () => listeningRoom.click());
    const badge = createElement('span', 'discovery-invite-icon');
    badge.append(icon('radio'));
    const invitation = createElement('span', 'discovery-invite-copy');
    invitation.append(createElement('strong', '', 'Listening party'), createElement('span', '', 'Start a room or listen with friends.'));
    const jump = createElement('span', 'discovery-invite-action', 'Open');
    jump.append(icon('right'));
    invite.append(badge, invitation, jump);
    root.append(invite);
  }
  const intro = createElement('header', 'discovery-intro');
  const heading = createElement('h1', '', 'The Juice WRLD archive');
  heading.id = 'discoveryHeading';
  intro.append(heading, createElement('p', '', 'Explore releases, leaks, studio sessions, and alternate takes. Find the credits, lyrics, and recordings behind each song.'));
  root.append(intro);

  const recent = discoveryLeaks.map(entry => listeningSourceById(entry.editionId)).filter(Boolean);
  const feature = createElement('section', 'discovery-feature');
  feature.setAttribute('aria-label', 'Latest leaks');
  let selected = 0;
  let actionButton, availability;
  function refreshPlayback() {
    if (!actionButton) return;
    const row = recent[selected];
    const canPlay = Boolean(playable(row.id));
    const label = canPlay ? 'Play ' + row.title : 'Cloud Audio unavailable for ' + row.title;
    actionButton.disabled=!canPlay;
    availability.textContent=canPlay ? '' : 'No matching Cloud Audio';
    availability.hidden=canPlay;
    actionButton.setAttribute('aria-label', label);
    actionButton.title = label;
    actionButton.replaceChildren(icon('play'));
  }
  function pick(index, focusTitle = false) {
    selected = (index + recent.length) % recent.length;
    const row = recent[selected];
    const main = createElement('div', 'discovery-main');
    const copy = createElement('div', 'discovery-copy');
    const date = createElement('p', 'discovery-date', 'Latest leaks');
    const stamp=leakDate(row);
    if (stamp.day) {
      const when=createElement('time','',stamp.label+' '+dateLabel(stamp.day));
      when.dateTime=stamp.day;
      date.append(when);
    } else date.append(createElement('span','',stamp.label));
    copy.append(date);
    const title = createElement('h2', 'discovery-title');
    const titleControl = control('discovery-title-action', 'Browse ' + row.title, () => openRecording(row.id));
    titleControl.textContent = row.title;
    title.append(titleControl);
    const tools = createElement('div', 'discovery-tools');
    actionButton = control('discovery-primary', '', () => { if (playable(row.id)) play(row.id); });
    availability=createElement('span','discovery-status');
    refreshPlayback();
    tools.append(actionButton,availability);
    if (row.era) {
      const era = createElement('span', 'discovery-era', eraNames[row.era] || row.era);
      tools.append(era);
    }
    tools.append(createElement('span', 'discovery-status', listingStatusNames[row.status]));
    copy.append(title, tools);
    main.append(artwork(row, true), copy);
    feature.replaceChildren();
    if (row.cover) {
      const wash = createElement('img', 'discovery-art-wash');
      wash.alt = '';
      wash.setAttribute('aria-hidden', 'true');
      wash.addEventListener('error', () => wash.remove(), {once:true});
      wash.src = row.cover;
      feature.append(wash);
    }
    feature.append(main);
    if (recent.length > 1) {
      const rail = createElement('div', 'discovery-recent');
      rail.setAttribute('role', 'group');
      rail.setAttribute('aria-label', 'Other recent leaks');
      rail.append(createElement('div', 'discovery-rail-title', 'Recent leaks'));
      recent.forEach((entry, index) => {
        if (index === selected) return;
        const button = control('discovery-recent-row', 'Feature ' + entry.title, () => pick(index, true));
        const text = createElement('span', 'discovery-row-copy');
        text.append(createElement('strong', '', entry.title));
        const stamp=leakDate(entry);
        text.append(createElement('small','',stamp.day ? stamp.label+' '+dateLabel(stamp.day) : stamp.label));
        button.append(artwork(entry), text);
        rail.append(button);
      });
      feature.append(rail);
      const pager = createElement('div', 'discovery-pager');
      const previous = control('discovery-step', 'Previous featured recording', () => pick(selected - 1, true));
      const next = control('discovery-step', 'Next featured recording', () => pick(selected + 1, true));
      previous.append(icon('left'));
      next.append(icon('right'));
      pager.append(previous, createElement('small', '', (selected + 1) + ' / ' + recent.length), next);
      feature.append(pager);
    }
    if (focusTitle) titleControl.focus({preventScroll: true});
  }
  if (recent.length) {
    pick(0);
    root.append(feature);
  }

  const stats = createElement('div', 'discovery-stats');
  stats.setAttribute('role', 'group');
  stats.setAttribute('aria-label', 'Browse by catalog totals');
  const counts = new Map();
  const families = new Set();
  for (const record of listeningRecordings) {
    counts.set(record.status, (counts.get(record.status) || 0) + 1);
    families.add(record.family || record.id);
  }
  for (const group of [
    [['songs', families.size, 'all'], ['editions', listeningRecordings.length, 'all']],
    [['leaked editions', counts.get('leaked') || 0, 'leaked'], ['studio sessions', counts.get('session') || 0, 'studio']],
    [['released editions', counts.get('released') || 0, 'released'], ['unsurfaced editions', counts.get('unsurfaced') || 0, 'unsurfaced']]
  ]) {
    const pair = createElement('div', 'discovery-stat-pair');
    for (const [label, value, filter] of group) {
      const count = formatCount.format(value);
      const item = control('discovery-stat', 'Browse ' + count + ' ' + label, () => openCatalog(filter));
      item.append(createElement('strong', '', count), createElement('span', '', label));
      pair.append(item);
    }
    stats.append(pair);
  }
  root.append(stats);
  if (activity.entries.length) root.append(catalogActivity(openRecording));

  // Move the existing controls together so saved shortcut visibility and handlers follow them.
  const shortcutsHeading = home.querySelector('.homeShortcutsHead');
  const shortcuts = home.querySelector('.archiveQuickPicks');
  if (shortcutsHeading && shortcuts) {
    const section = createElement('section', 'discovery-shortcuts');
    section.setAttribute('aria-labelledby', 'homeGreeting');
    section.append(shortcutsHeading, shortcuts);
    root.after(section);
  }
  window.addEventListener('hashchange', refreshPlayback);
  window.addEventListener('pageshow', refreshPlayback);
  home.addEventListener('pointerenter', refreshPlayback);
  return {refreshPlayback};
}
