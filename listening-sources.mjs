import rows from './listening-sources-data.mjs';
import { mergeReportedEditions } from './latest-leaks.mjs';
import { exactEditionCover } from './exact-edition-covers.mjs';
import { LATEST_LEAKS } from './latest-leaks-config.mjs';

const titleOrder=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export const listingStatusNames={
  released:'Released', leaked:'Leaked', unsurfaced:'Unsurfaced', session:'Studio session', misc:'Miscellaneous'
};
const numberedTitle=title=>/^\d/.test(title.replace(/^[^\p{L}\p{N}]+/u,''));
const recordingVersions=value=>Array.from(value.matchAll(/(?:^|[^a-z0-9])v(?:er(?:sion)?)?\.?\s*(\d+(?:\.\d+)*)\b/gi),match=>match[1]);
const searchText=value=>String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Archive corrections are edition-specific and survive provider snapshot refreshes.
const featuredEditions=new Map(LATEST_LEAKS.map(entry=>[entry.editionId,entry]));
export const listeningRecordings=mergeReportedEditions(rows).map(([id,title,version,sourceStatus,duration,family,era,project,hasAudio,surfaced])=>({
  id,title:featuredEditions.get(id)?.title || title,version,sourceStatus,duration,family,era,project,hasAudio,
  status:sourceStatus==='unsurfaced' && featuredEditions.has(id) ? 'leaked' : sourceStatus,
  surfaced:surfaced || '',cover:featuredEditions.get(id)?.cover || exactEditionCover(id)?.cover || '',
  isSessionEdit:/\bsession edit\b/i.test(version),url:'https://juicewrld.io/song/'+id
})).sort((a,b)=>Number(numberedTitle(b.title))-Number(numberedTitle(a.title)) || titleOrder.compare(a.title,b.title) || titleOrder.compare(a.version,b.version) || a.id.localeCompare(b.id));

const byId=new Map(listeningRecordings.map(row=>[row.id,row]));
const families=new Map();
for (const recording of listeningRecordings) {
  if (!recording.family) continue;
  if (!families.has(recording.family)) families.set(recording.family,[]);
  families.get(recording.family).push(recording);
}
const statusOrder=['released','leaked','session','misc','unsurfaced'];
for (const members of families.values()) {
  members.sort((a,b)=>statusOrder.indexOf(a.status)-statusOrder.indexOf(b.status));
  Object.freeze(members);
}

// Resolve an edition ID first. Similar names can refer to unrelated catalog families.
export function listeningVersionsFor(id) {
  return families.get(byId.get(id)?.family) || [];
}

const searchable=listeningRecordings.map(row=>({
  row, text:searchText([row.title,row.version,row.family,row.status,row.era,row.project].join(' ')),
  versions:recordingVersions(row.title+' '+row.version)
}));

export function listeningSourceById(id) {
  return byId.get(id) || null;
}

// reviewedPage comes from the app's existing catalog association, never from search order.
// Check the playable snapshot again because source labels and durations can change.
export function listeningSourceForTrack(track,reviewedPage) {
  const id=/^https:\/\/juicewrld\.io\/song\/([a-z0-9_-]+)$/.exec(reviewedPage || '')?.[1];
  const source=byId.get(id);
  if (!track?.title || !source?.hasAudio || !['released','leaked'].includes(source.sourceStatus) || track.sourceCategory==='unsurfaced' || track.leakStatus==='unleaked') return null;
  if (track.status==='released' && source.status!=='released' || track.status==='unreleased' && source.status==='released') return null;
  const wanted=track.title+' '+(track.version || ''), provided=source.title+' '+source.version;
  const requested=new Set(recordingVersions(wanted)), available=new Set(recordingVersions(provided));
  if (requested.size && (requested.size!==available.size || [...requested].some(version=>!available.has(version)))) return null;
  const kinds=[/\bsession edit\b/i,/\bstem edit\b/i,/\b(?:studio|recording) session\b/i,
    /\bremaster(?:ed)?\b/i,/\binstrumental\b/i,/\b(?:a\s*cappella|acapella)\b/i,/\btv mix\b/i];
  if (kinds.some(kind=>kind.test(wanted+(track.remaster ? ' remaster' : ''))!==kind.test(provided))) return null;
  const stamp=/^(\d+):([0-5]\d)$/.exec(track.duration || '');
  const duration=stamp ? Number(stamp[1])*60+Number(stamp[2]) : Number(track.duration);
  if (duration>0 && source.duration && Math.abs(duration-source.duration)>3) return null;
  return source;
}

export function searchListeningSources(query='',status='all') {
  const terms=searchText(query).split(' ').filter(Boolean);
  const versions=recordingVersions(String(query));
  return searchable.filter(({row,text,versions:rowVersions})=>{
    if (status==='session' && !row.isSessionEdit) return false;
    if (status==='studio' && row.status!=='session') return false;
    if (!['all','session','studio'].includes(status) && row.status!==status) return false;
    return terms.every(term=>text.includes(term)) && versions.every(version=>rowVersions.includes(version));
  }).map(entry=>entry.row);
}
