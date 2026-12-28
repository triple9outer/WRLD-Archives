import { displayEdition } from './catalog.mjs';

const roles = [
  { field: 'producers', label: 'Producers', singular: 'Producer' },
  { field: 'engineers', label: 'Engineers', singular: 'Engineer' },
  { field: 'features', label: 'Artists', singular: 'Artist' },
];
const namesOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const quantity = new Intl.NumberFormat();
const pageSize = 36;
const missing = /^(?:unknown(?: (?:artist|producer|engineer))?|n\/?a|none|null|undefined|uncredited|not (?:listed|known|available)|various(?: artists)?|tbd|\[object Object\]|[-–—?]+)\.?$/i;

function identity(name) {
  return name.normalize('NFC').replace(/[’‘]/g, "'").toLowerCase();
}
function searchable(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function creditedNames(value) {
  // Named objects and arrays carry explicit boundaries. Only parse delimiters in flattened metadata.
  const names = typeof value === 'string'
    ? value.split(/\s*(?:,|;|\||\n|\s+&\s+|\s+[xX]\s+)\s*/)
    : Array.isArray(value) ? value : [value];
  return names.map(part => typeof part === 'string' ? part : part?.name)
    .filter(name => typeof name === 'string')
    .map(name => name.trim().replace(/\s+/g, ' '))
    .filter(name => name && !missing.test(name));
}

export function indexCredits(tracks) {
  const directory = new Map();
  for (const track of tracks) {
    if (track?.id == null || track.title == null || !String(track.title).trim()) continue;
    for (const { field } of roles) {
      for (const name of creditedNames(track[field])) {
        const key = identity(name);
        if (!directory.has(key)) directory.set(key, { key, name, search: searchable(name), recordings: new Map(), roles: new Set() });
        const person = directory.get(key);
        person.roles.add(field);
        const id = String(track.id);
        if (!person.recordings.has(id)) person.recordings.set(id, { track, roles: new Set() });
        person.recordings.get(id).roles.add(field);
      }
    }
  }
  return directory;
}

function recordingList(person, role) {
  return [...person.recordings.values()].filter(entry => !role || entry.roles.has(role));
}

export function findCredits(directory, query = '', role = '') {
  const text = searchable(query.trim());
  const matches = [];
  for (const person of directory.values()) {
    if (role && !person.roles.has(role) || text && !person.search.includes(text)) continue;
    const count = role ? recordingList(person, role).length : person.recordings.size;
    matches.push({ person, count });
  }
  return matches.sort((a, b) => b.count - a.count || namesOrder.compare(a.person.name, b.person.name));
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(className, text) {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
}
function formatCount(count, singular, plural) {
  return quantity.format(count) + ' ' + (count === 1 ? singular : plural);
}
function creditRoles(fields) {
  return roles.filter(role => fields.has(role.field)).map(role => role.singular).join(' · ');
}
function trackSubtitle(track) {
  const status = { released: 'Released', unreleased: 'Unreleased', session: 'Studio session', local: 'Drive file' }[track.status];
  return [...new Set([displayEdition(track.version), track.album, track.era, status].filter(Boolean))].join(' · ');
}

export function mountCreditsBrowser(container, { getTracks, openTrack }) {
  const root = element('section', 'credits-browser');
  root.setAttribute('aria-label', 'Recording credits');
  const toolbar = element('div', 'credits-toolbar');
  const searchLabel = element('label', 'credits-field', 'Find a credit');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Search by name';
  searchLabel.append(search);
  const roleLabel = element('label', 'credits-field', 'Role');
  const role = element('select');
  role.setAttribute('aria-label', 'Role');
  for (const option of [{field:'', label:'All roles'}, ...roles]) role.add(new Option(option.label, option.field));
  roleLabel.append(role);
  toolbar.append(searchLabel, roleLabel);

  const header = element('div', 'credits-heading');
  const back = button('credits-back', '← All credits');
  const heading = element('h3');
  heading.tabIndex = -1;
  const status = element('p', 'credits-count');
  status.setAttribute('role', 'status');
  header.append(back, heading, status);
  const list = element('ul', 'credits-list');
  const more = button('credits-more', 'Show more');
  root.append(toolbar, header, list, more);
  container.append(root);

  let directory = new Map(), selected = '', limit = pageSize, directoryLimit = pageSize;
  function draw() {
    const person = directory.get(selected);
    if (!person) selected = '';
    toolbar.hidden = !!person;
    back.hidden = !person;
    heading.textContent = person ? person.name : 'Credits directory';
    const people = person ? [] : findCredits(directory, search.value, role.value);
    const records = person ? recordingList(person, role.value).sort((a, b) =>
      namesOrder.compare(a.track.title, b.track.title) || namesOrder.compare(a.track.version || '', b.track.version || '') ||
      namesOrder.compare(a.track.album || '', b.track.album || '') || namesOrder.compare(String(a.track.id), String(b.track.id))) : [];
    const total = person ? records.length : people.length;
    const seen = new Map();
    if (person) {
      // Repeat titles can also share the same version label. Give those rows their catalog identifier.
      for (const { track } of records) {
        const label = track.title + '\n' + trackSubtitle(track);
        seen.set(label, (seen.get(label) || 0) + 1);
      }
    }
    status.textContent = total
      ? (person ? formatCount(total, 'recording', 'recordings') + ' · ' + (roles.find(r=>r.field===role.value)?.singular || creditRoles(person.roles))
        : formatCount(total, 'name', 'names') + ' · most credited first')
      : (person ? 'No recordings match this role.' : directory.size ? 'No credits match this search.' : 'Credits appear here when your catalog includes artists, producers, or engineers.');
    list.classList.toggle('credits-recordings', !!person);
    list.replaceChildren();
    const items = person ? records : people;
    for (const item of items.slice(0, limit)) {
      const row = element('li');
      const action = button('credits-item');
      const copy = element('span', 'credits-item-copy');
      if (person) {
        const { track } = item;
        copy.append(element('strong', '', track.title));
        const subtitle = trackSubtitle(track);
        if (subtitle) copy.append(element('small', '', subtitle));
        if (!role.value && item.roles.size < person.roles.size) copy.append(element('small', '', creditRoles(item.roles)));
        if (seen.get(track.title + '\n' + subtitle) > 1) copy.append(element('small', 'credits-id', 'Entry ' + track.id));
        const arrow = element('span', 'credits-arrow', '↗');
        arrow.setAttribute('aria-hidden', 'true');
        action.append(copy, arrow);
        action.onclick = () => openTrack(track);
      } else {
        const { person: credit, count } = item;
        copy.append(element('strong', '', credit.name), element('small', '', role.value ? roles.find(r=>r.field===role.value).singular : creditRoles(credit.roles)));
        const badge = element('span', 'credits-badge', quantity.format(count));
        badge.setAttribute('aria-label', formatCount(count, 'recording', 'recordings'));
        action.append(copy, badge);
        action.dataset.credit = credit.key;
        action.onclick = () => {
          directoryLimit = limit;
          selected = credit.key;
          limit = pageSize;
          draw();
          heading.focus();
        };
      }
      row.append(action);
      list.append(row);
    }
    more.hidden = limit >= total;
    more.textContent = person ? 'More recordings' : 'More names';
  }
  function resetPage() { limit = pageSize; draw(); }
  search.addEventListener('input', resetPage);
  role.addEventListener('change', resetPage);
  more.onclick = () => {
    const next = list.children.length;
    limit += pageSize;
    draw();
    list.children[next]?.querySelector('button')?.focus();
  };
  back.onclick = () => {
    const previous = selected;
    selected = '';
    limit = directoryLimit;
    draw();
    const origin = [...list.querySelectorAll('[data-credit]')].find(node => node.dataset.credit === previous);
    (origin || search).focus();
  };
  function refresh() { directory = indexCredits(getTracks()); draw(); }
  refresh();
  return { refresh };
}
