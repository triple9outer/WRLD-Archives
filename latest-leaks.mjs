import feed from './latest-leaks-feed.mjs';
import { editionIdentity } from './edition-identity.mjs';
import { catalogLyricPage } from './catalog-lyric-pages.mjs';
import { LATEST_LEAKS } from './latest-leaks-config.mjs';

const curated=new Map(LATEST_LEAKS.map(row=>[row.editionId,row]));
export const reportedLeaks=new Map(feed.entries.map(row=>[row.editionId,row]));
// The feature rail stays compact; all recorded editions remain searchable.
export const discoveryLeaks=[
  ...feed.entries.filter(row=>!curated.has(row.editionId)).slice(0,8),
  ...LATEST_LEAKS
];
export function leakDate(row) {
  const report=reportedLeaks.get(row.id);
  const day=row.surfaced || report?.surfaced;
  if(day) return {label:'Surfaced',day};
  if(report?.reportedAt) return {label:'Reported',day:report.reportedAt.slice(0,10)};
  return {label:'Leak date unknown',day:''};
}

export function mergeReportedEditions(rows, reports=feed.entries) {
  const catalog=new Map(rows.map(row=>[row[0],row]));
  for(const report of reports) {
    const id=report.editionId, prior=catalog.get(id);
    if(prior) {
      if(prior[3]==='released') continue;
      const next=[...prior];
      if(next[3]==='unsurfaced') next[3]='leaked';
      if(report.surfaced) next[9]=report.surfaced;
      catalog.set(id,next);
    } else {
      catalog.set(id,[id,report.title,report.version,'leaked',report.duration,report.family,
        report.era,report.project,false,report.surfaced]);
    }
  }
  return [...catalog.values()];
}

// Metadata matching requires an authoritative edition identifier. A title alone
// cannot establish that the user's recording is the version reported by the feed.
export function identifiedLeakEdition(item) {
  const link=item?.sourceUrl || item?.catalogUrl || item?.juicewrldUrl || '';
  const explicit=item?.juicewrldIoId || (item?.source==='juicewrldio' && item.sourceId) ||
    /^https:\/\/juicewrld\.io\/song\/([a-z0-9_-]+)\/?$/.exec(link)?.[1];
  if (reportedLeaks.has(explicit)) return explicit;
  const reviewed=catalogLyricPage({source:'juicewrldapi',sourceId:item?.sourceId});
  if (!reviewed) return '';
  const id=reviewed.slice(reviewed.lastIndexOf('/')+1), record=reportedLeaks.get(id);
  if (!record) return '';
  const a=editionIdentity(item),b=editionIdentity(record);
  return a.base && a.base===b.base && a.edition===b.edition ? id : '';
}
