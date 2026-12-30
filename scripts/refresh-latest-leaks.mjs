import { updateSnapshot, validId, visitRecentUpdates } from './catalog-update-feed.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const day = 86400000;
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
function surfacedDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const when = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(when) && new Date(when).toISOString().slice(0,10) === value ? value : '';
}
function editionFrom(event, observed) {
  const song = event.song;
  if (event.kind !== 'song.surfaced' || song?.status !== 'leaked' || !validId(song.id) ||
      event.subject?.type !== 'song' || event.subject.id !== song.id || !text(song.title,250)) return null;
  const supplied = song.dates?.surfaced?.date;
  const surfaced = surfacedDate(supplied);
  if (supplied && !surfaced) return null;
  // Historical backfills may arrive in today's change feed. A recent edit date
  // alone does not make a months-old recording a new leak.
  const age = Math.floor(observed/day) - Math.floor(Date.parse(surfaced)/day);
  if (surfaced && (age < 0 || age > 7)) return null;
  return {
    editionId:song.id, title:text(song.title,250), version:text(song.versionLabel,160),
    family:text(song.family,220) || song.id, era:text(song.era,25), project:text(song.project,220),
    duration:Number.isFinite(song.duration?.seconds) && song.duration.seconds>0 ? song.duration.seconds : null,
    surfaced, reportedAt:new Date(observed).toISOString()
  };
}

export async function refreshLatest(previous,options={}) {
  const entries=new Map((previous?.entries || []).map(row=>[row.editionId,row]));
  const through=await visitRecentUpdates(previous,{...options,kind:'song.surfaced'},(event,at)=>{
    const row=editionFrom(event,at);
    if(!row) return;
    const prior=entries.get(row.editionId);
    if(!prior || prior.reportedAt<row.reportedAt) entries.set(row.editionId,row);
  });
  const sorted=[...entries.values()].sort((a,b)=>b.reportedAt.localeCompare(a.reportedAt)||a.editionId.localeCompare(b.editionId));
  return {through,entries:sorted};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  await updateSnapshot(new URL('../latest-leaks-feed.mjs',import.meta.url),refreshLatest);
}
