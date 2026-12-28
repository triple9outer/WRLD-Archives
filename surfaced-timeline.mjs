import { listeningRecordings, listingStatusNames } from './listening-sources.mjs';

const monthFormat = new Intl.DateTimeFormat(undefined, {year:'numeric', month:'long', timeZone:'UTC'});
const dayFormat = new Intl.DateTimeFormat(undefined, {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});
const alphabetical = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
const batchSize = 36;
const normalized = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function surfacedEntries(recordings) {
  const indexed = [];
  for (const row of recordings) {
    if (!['leaked', 'session'].includes(row.status) || !/^\d{4}-\d{2}-\d{2}$/.test(row.surfaced)) continue;
    const date = new Date(row.surfaced + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== row.surfaced) continue;
    indexed.push({row,date,search:normalized([row.title,row.version,row.era,row.project].join(' '))});
  }
  return indexed.sort((a,b) => b.date - a.date || alphabetical.compare(a.row.title,b.row.title)
    || alphabetical.compare(a.row.version,b.row.version) || a.row.id.localeCompare(b.row.id));
}

export function filterSurfacedEntries(entries, {year = '', status = '', query = ''} = {}) {
  const terms = normalized(query).split(' ').filter(Boolean);
  return entries.filter(({row,search}) => (!year || row.surfaced.slice(0,4) === year)
    && (!status || row.status === status) && terms.every(term => search.includes(term)));
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function rowButton(recording) {
  const button = element('button', 'st-recording');
  button.type = 'button';
  button.dataset.edition = recording.id;
  const art = element('span', 'st-art');
  art.setAttribute('aria-hidden','true');
  if (recording.cover) {
    const img = document.createElement('img');
    img.alt = '';
    img.width = img.height = 44;
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove(), {once:true});
    img.src = recording.cover;
    art.append(img);
  }
  const info = element('span', 'st-info');
  const title = element('strong', '', recording.title);
  const version = recording.version && normalized(recording.version) !== normalized(listingStatusNames[recording.status])
    ? recording.version : '';
  const description = [recording.era, version].filter(Boolean).join(' · ');
  info.append(title);
  if (description) info.append(element('small', '', description));
  const tag = element('span', 'st-tag', listingStatusNames[recording.status]);
  tag.dataset.kind = recording.status;
  button.append(art,info,tag);
  return button;
}

export function mountSurfacedTimeline(container, {openRecording}) {
  const entries = surfacedEntries(listeningRecordings);
  const section = element('section','surfaced-timeline');
  section.setAttribute('aria-label','Surfaced timeline');
  const introduction = element('p','st-intro','Browse leaks and studio sessions by the date each edition surfaced.');
  const toolbar = element('div','st-filters');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Search titles, versions, or eras';
  search.setAttribute('aria-label','Search surfaced recordings');
  const year = element('select');
  year.setAttribute('aria-label','Year surfaced');
  year.add(new Option('All years',''));
  for (const value of new Set(entries.map(({row})=>row.surfaced.slice(0,4)))) year.add(new Option(value,value));
  const type = element('div','st-kinds');
  type.setAttribute('role','group');
  type.setAttribute('aria-label','Timeline recording type');
  let status = '';
  for (const [key,label] of [['','All'],['leaked','Leaks'],['session','Studio sessions']]) {
    const option = element('button','',label);
    option.type = 'button';
    option.dataset.kind = key;
    option.setAttribute('aria-pressed',String(key === status));
    type.append(option);
  }
  toolbar.append(search,year,type);
  const count = element('p','st-count');
  count.setAttribute('role','status');
  const list = element('div','st-months');
  const more = element('button','st-older','Show older entries');
  more.type = 'button';
  section.append(introduction,toolbar,count,list,more);
  container.append(section);

  let matches = [], shown = 0;
  let lastMonth, lastDay, monthSection, dayList;
  function nextPage(moveFocus = false) {
    let first;
    for (const {row,date} of matches.slice(shown,shown + batchSize)) {
      const month = row.surfaced.slice(0,7);
      if (month !== lastMonth) {
        lastMonth = month;
        monthSection = element('section','st-month');
        monthSection.append(element('h3','',monthFormat.format(date)));
        list.append(monthSection);
      }
      if (row.surfaced !== lastDay) {
        lastDay = row.surfaced;
        const day = element('div','st-day');
        const label = element('time','st-date',dayFormat.format(date));
        label.dateTime = row.surfaced;
        dayList = element('ul','st-day-entries');
        dayList.setAttribute('aria-label',dayFormat.format(date));
        day.append(label,dayList);
        monthSection.append(day);
      }
      const li = element('li');
      const button = rowButton(row);
      first ||= button;
      li.append(button);
      dayList.append(li);
      shown++;
    }
    const total = matches.length;
    count.textContent = total
      ? `${total.toLocaleString()} dated ${total === 1 ? 'edition' : 'editions'}${shown < total ? ' · showing '+shown.toLocaleString() : ''}`
      : 'No dated editions match these filters.';
    more.hidden = shown >= total;
    if (moveFocus) first?.focus();
  }
  function update() {
    matches = filterSurfacedEntries(entries,{year:year.value,status,query:search.value});
    shown = 0;
    lastMonth = lastDay = '';
    list.replaceChildren();
    nextPage();
  }
  more.onclick = () => nextPage(true);
  search.addEventListener('input',update);
  year.addEventListener('change',update);
  type.addEventListener('click',event => {
    const button = event.target.closest('[data-kind]');
    if (!button || button.dataset.kind === status) return;
    status = button.dataset.kind;
    for (const option of type.children) option.setAttribute('aria-pressed',String(option === button));
    update();
  });
  list.addEventListener('click',event => {
    const button = event.target.closest('[data-edition]');
    if (button) openRecording(button.dataset.edition);
  });
  update();
}
