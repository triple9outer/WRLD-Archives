export const site = 'https://wrld-archives.pages.dev';
export const cloudListUrl = site + '/api/cloud-audio?list=1';

const sorter = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const clean = value => typeof value === 'string' ? value.trim() : '';
const searchText = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function recordingCover(item) {
  if (!/^[a-z0-9_-]+$/.test(clean(item.coverEditionId))) return '';
  let url;
  try { url = new URL(item.coverUrl); } catch { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (url.origin === site && /^\/assets\/covers\/[\w.-]+\.(?:jpg|jpeg|webp|png)$/i.test(url.pathname)) return url.href;
  if (url.hostname === 'juicewrld.io' && /^\/art\/[a-f\d]{40}\.(?:jpg|jpeg|webp|png)$/i.test(url.pathname)) return url.href;
  return /^is\d+-ssl\.mzstatic\.com$/.test(url.hostname) && url.pathname.startsWith('/image/') ? url.href : '';
}

export function parseLibrary(data) {
  if (!Array.isArray(data?.items)) throw Error('The library response could not be read.');
  const seen = new Set();
  const tracks = [];
  for (const item of data.items) {
    const id = clean(String(item?.catalogId ?? ''));
    const title = clean(item?.title);
    if (!/^[\w.-]{1,120}$/.test(id) || !title || seen.has(id)) continue;
    seen.add(id);
    const version = clean(item.version), artist = clean(item.artist), album = clean(item.album);
    const cover = recordingCover(item);
    const url = new URL('/api/cloud-audio', site);
    url.searchParams.set('id', id);
    if (clean(item.etag)) url.searchParams.set('audioEtag', item.etag);
    tracks.push({ id, title, version, artist, album, url: url.href,
      cover, coverCredit: cover ? clean(item.coverCredit) : '',
      searchable: searchText([title, version, artist, album].join(' ')) });
  }
  return tracks.sort((a, b) => sorter.compare(a.title, b.title) || sorter.compare(a.version, b.version) || sorter.compare(a.id, b.id));
}

export function searchLibrary(tracks, query) {
  const words = searchText(query.trim()).split(/\s+/).filter(Boolean);
  return words.length ? tracks.filter(track => words.every(word => track.searchable.includes(word))) : tracks;
}

export function timeLabel(value) {
  const sec = Math.floor(Number.isFinite(value) && value > 0 ? value : 0);
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
