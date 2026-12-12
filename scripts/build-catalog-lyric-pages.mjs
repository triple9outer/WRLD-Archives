// Fetch only title, availability and identity metadata. Public song pages host the words.
import { writeFile } from 'node:fs/promises';
import { normalizeApiSong } from '../catalog.mjs';

const normalize = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[(\[]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+[^)\]]+[)\]]/gi,' ')
  .replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const version = value => (String(value || '').match(/\bv(\d+(?:\.\d+)?)\b/i) || [])[1] || '';
const titleKey = value => normalize(String(value || '').replace(/[([]\s*v\d+(?:\.\d+)?\s*[)\]]/ig,''));
const seconds = text => /^\d+:[0-5]\d$/.test(text) ? text.split(':').reduce((m,s)=>60*m+Number(s),0) : 0;

const pages = new Map(), byTitle = new Map();
let next = 'https://juicewrld.io/api/v1/songs?limit=200';
while (next) {
  const url = new URL(next);
  if (url.origin !== 'https://juicewrld.io' || url.pathname !== '/api/v1/songs') throw Error('Unexpected metadata URL');
  const res = await fetch(url);
  if (!res.ok) throw Error('Song metadata unavailable: '+res.status);
  const page = await res.json();
  for (const song of page.data) {
    if (pages.has(song.id)) continue;
    pages.set(song.id,song);
    const key = titleKey(song.title);
    if (!byTitle.has(key)) byTitle.set(key,[]);
    byTitle.get(key).push(song);
  }
  next = page.meta.next;
}
const res = await fetch('https://wrld-archives.pages.dev/api/catalog');
if (!res.ok) throw Error('Catalog unavailable: '+res.status);
const output = {};
for (const entry of (await res.json()).items) {
  const track = normalizeApiSong(entry);
  if (!track || !track.sourceId) continue;
  const category = track.sourceCategory === 'unreleased' ? 'leaked' : track.sourceCategory;
  const alternatives = [track.title,...track.altTitles];
  const candidates = new Set(alternatives.flatMap(t=>byTitle.get(titleKey(t))||[]));
  const duration = seconds(track.duration), take = version(track.version) || version(track.title);
  const eligible = [...candidates].filter(song=>{
    if (song.status !== category) return false;
    if (take !== (version(song.title) || version(song.versionLabel))) return false;
    if (duration && song.duration?.seconds && Math.abs(duration - song.duration.seconds) > 3) return false;
    return true;
  });
  if (eligible.length === 1 && eligible[0].hasLyrics === true && /^[a-z0-9-]+$/.test(eligible[0].id))
    output[track.sourceId] = eligible[0].id;
}
if (!Object.keys(output).length) throw Error('No lyric page matches');
await writeFile(new URL('../catalog-lyric-pages-data.mjs',import.meta.url),'// Catalog source ID to version-matched lyric page. Metadata only.\nexport default '+JSON.stringify(output,null,1)+';\n');
console.log(Object.keys(output).length+' catalog entries have a unique matching community lyric page.');
