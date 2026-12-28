import { displayEdition } from './catalog.mjs';

const stationTypes = [
  ['released', 'Released', track => track.status === 'released'],
  ['unreleased', 'Unreleased', track => track.status === 'unreleased'],
  ['sessions', 'Studio sessions', track => track.status === 'session'],
  ['liked', 'Liked songs', track => track.favorite === true],
  ['drive', 'Drive songs', track => track.hasAudio && track.audioStorage === 'drive']
];
const setSizes = [5, 15, 30];
const number = new Intl.NumberFormat();
const trackCount = n => number.format(n) + (n === 1 ? ' recording' : ' recordings');

// Keep distinct catalog IDs, even when two versions have the same title.
export function radioStations(tracks, canPlay) {
  const available = new Map();
  for (const track of tracks) {
    if (!track?.id || available.has(track.id) || !canPlay(track)) continue;
    available.set(track.id, track);
  }
  const all = [...available.values()];
  const byEra = new Map();
  for (const track of all) {
    const name = String(track.era || '').trim();
    if (!name) continue;
    const key = 'era:' + name.toLowerCase();
    if (!byEra.has(key)) byEra.set(key, {key, label: displayEdition(name), tracks: [], group: 'Eras'});
    byEra.get(key).tracks.push(track);
  }
  const categories = stationTypes.map(([key, label, predicate]) =>
    ({key, label, group: 'Library', tracks: all.filter(predicate)})).filter(station => station.tracks.length);
  const eras = [...byEra.values()].sort((a, b) => a.label.localeCompare(b.label));
  return [{key: 'all', label: 'Archive radio', group: 'Library', tracks: all}, ...categories, ...eras];
}

// A library refresh preserves the advertised order. A removed entry is replaced by
// a previously unselected recording, and updated metadata comes from the latest pool.
export function radioSet(pool, limit, keep = [], random = Math.random) {
  const size = Math.min(setSizes.at(-1), Math.max(0, Math.trunc(limit) || 0));
  const candidates = new Map(pool.map(track => [track.id, track]));
  const selected = [];
  for (const old of keep) {
    if (selected.length === size) break;
    if (candidates.has(old.id)) {
      selected.push(candidates.get(old.id));
      candidates.delete(old.id);
    }
  }
  const rest = [...candidates.values()];
  const count = Math.min(rest.length, size - selected.length);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(random() * (rest.length - i));
    [rest[i], rest[j]] = [rest[j], rest[i]];
    selected.push(rest[i]);
  }
  return selected;
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className) {
  const item = make('button', className, label);
  item.type = 'button';
  return item;
}

function selectField(name, select) {
  select.setAttribute('aria-label', name);
  const label = make('label', 'radio-field');
  label.append(make('span', '', name), select);
  return label;
}

export function mountArchiveRadio(container, {getTracks, canPlay, startStation, getTitle = track => track.title, openAudio}) {
  const root = make('section', 'wrld-radio');
  root.setAttribute('aria-label', 'Radio stations');
  const hero = make('div', 'radio-main');
  const tuning = make('div', 'radio-tuning');
  tuning.setAttribute('aria-hidden', 'true');
  const grooves = make('div', 'radio-grooves');
  grooves.append(make('i'), make('i'), make('i'), make('i'));
  tuning.append(grooves, make('div', 'radio-scale'));
  const copy = make('div', 'radio-copy');
  const heading = make('h2', 'radio-title');
  const countLabel = make('p', 'radio-count');
  const controls = make('div', 'radio-actions');
  const start = button('Play set', 'radio-start');
  const remix = button('Reshuffle', 'radio-remix');
  controls.append(start, remix);
  copy.append(heading, countLabel, controls);
  hero.append(copy, tuning);
  const fields = make('div', 'radio-fields');
  const stationMenu = make('select');
  const sizeMenu = make('select');
  for (const size of setSizes) sizeMenu.append(new Option(size + ' tracks', String(size)));
  sizeMenu.value = '15';
  fields.append(selectField('Station', stationMenu), selectField('Set length', sizeMenu));
  const preview = make('section', 'radio-preview');
  const previewHeading = make('h3', '', 'Set preview');
  const list = make('ol', 'radio-list');
  const empty = make('div', 'radio-empty');
  empty.append(make('p', '', 'Add audio files or load Cloud audio to build a station.'));
  if (openAudio) {
    const add = button('Open Cloud audio', 'radio-remix');
    add.onclick = openAudio;
    empty.append(add);
  }
  const message = make('p', 'radio-message');
  message.setAttribute('role', 'status');
  preview.append(previewHeading, list, empty, message);
  root.append(hero, fields, preview);
  container.append(root);

  let stations = [], selectedKey = 'all', order = [], menuSignature, busy = false;
  const chosen = () => stations.find(s => s.key === selectedKey);
  function syncMenu() {
    const signature = JSON.stringify(stations.map(s => [s.key, s.label, s.tracks.length]));
    if (signature !== menuSignature) {
      menuSignature = signature;
      const groups = new Map();
      for (const station of stations) {
        if (!groups.has(station.group)) {
          const group = make('optgroup');
          group.label = station.group;
          groups.set(station.group, group);
        }
        groups.get(station.group).append(new Option(station.label + ' (' + number.format(station.tracks.length) + ')', station.key));
      }
      stationMenu.replaceChildren(...groups.values());
    }
    stationMenu.value = selectedKey;
  }
  function paint(keepOrder, forceNewOrder = false) {
    const station = chosen();
    const previous = order;
    order = radioSet(station.tracks, Number(sizeMenu.value), keepOrder ? order : []);
    if (forceNewOrder && order.length > 1 && order.every((track, i) => track.id === previous[i]?.id)) {
      [order[0], order[1]] = [order[1], order[0]];
    }
    heading.textContent = station.label;
    countLabel.textContent = trackCount(station.tracks.length) + ' available';
    start.disabled = busy || !order.length;
    remix.disabled = busy || station.tracks.length < 2;
    stationMenu.disabled = busy || !station.tracks.length;
    sizeMenu.disabled = busy || !station.tracks.length;
    previewHeading.hidden = !order.length;
    list.hidden = !order.length;
    empty.hidden = !!order.length;
    const rows = order.map((track, i) => {
      const row = make('li', 'radio-row');
      const pos = make('span', 'radio-position', String(i + 1).padStart(2, '0'));
      pos.setAttribute('aria-hidden', 'true');
      const details = make('span', 'radio-track');
      details.append(make('strong', '', getTitle(track) || track.title));
      const meta = [track.version, track.era, track.album].filter(Boolean).map(displayEdition);
      if (meta.length) details.append(make('small', '', [...new Set(meta)].join(' · ')));
      row.append(pos, details);
      if (track.duration) row.append(make('span', 'radio-duration', String(track.duration)));
      return row;
    });
    list.replaceChildren(...rows);
  }
  function refresh() {
    stations = radioStations(getTracks(), canPlay);
    const exists = Boolean(chosen());
    if (!exists) selectedKey = 'all';
    syncMenu();
    paint(exists);
  }
  function change() {
    selectedKey = stationMenu.value;
    message.textContent = '';
    paint(false);
  }
  stationMenu.onchange = change;
  sizeMenu.onchange = () => { message.textContent = ''; paint(true); };
  remix.onclick = () => { message.textContent = ''; paint(false, true); };
  start.onclick = async () => {
    if (busy || !order.length) return;
    const before = order.map(track => track.id);
    refresh();
    if (!order.length || before.length !== order.length || before.some((id, i) => id !== order[i].id)) {
      message.textContent = 'The available recordings changed. Review the updated set.';
      return;
    }
    busy = true;
    paint(true);
    try {
      const label = chosen().label;
      const response = await startStation(order.slice(), label);
      message.textContent = response === false ? 'The player could not start this set.' : 'Sent ' + trackCount(before.length) + ' to the player.';
    } catch {
      message.textContent = 'The player could not start this set. Check the audio source and try again.';
    } finally {
      busy = false;
      paint(true);
    }
  };
  refresh();
  return {refresh};
}
