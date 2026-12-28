import recordings from './original-lrc-recordings.mjs';
import { sourceLrcId } from './source-lrc.mjs';

const clean = value => String(value || '').normalize('NFKD').toLowerCase()
  .replace(/\p{M}+/gu,'').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const providerPage = id => 'https://juicewrld.io/song/'+id;
const numericVersion = /^(?:v(?:er(?:sion)?)?\.?\s*)(\d+(?:\.\d+)*)$/i;
const qualifier = /^(?:(?:v(?:er(?:sion)?)?\.?\s*)\d+(?:\.\d+)*|(?:feat(?:uring)?\.?|ft\.?|with)\s+.+|og|demo|solo|remaster(?:ed)?|remix|acoustic|instrumental|(?:studio|recording) session|session(?: edit)?|extended(?: edit)?|(?:official|fan) edit|open verse|hook only|unexported|tv mix|mix\s*\d+|pre[- ]?master|act\s+(?:[ivx]+|\d+)|take\s+\d+)$/i;
const versionTail = /(?:^|[\s_-])((?:v(?:er(?:sion)?)?\.?\s*)\d+(?:\.\d+)*|og|demo|remaster(?:ed)?|remix|session edit|studio session|open verse|tv mix|instrumental|acoustic|extended|solo|act\s+(?:[ivx]+|\d+))\s*$/i;

export function editionIdentity(row) {
  const tags=new Set();
  const addCredit = text => {
    for (const artist of String(text || '').split(/\s*(?:,|;|\||&|\s+x\s+|\s+and\s+)\s*/i)) {
      const credit=clean(artist.replace(/^(?:feat(?:uring)?\.?|ft\.?|with)\s+/i,''));
      if (credit && !/^(?:juice ?wrld|juice ?the ?kidd)$/.test(credit)) tags.add('feat '+credit);
    }
  };
  const add = label => {
    label=label.trim();
    if (!label) return;
    const number=numericVersion.exec(label);
    if (number) { tags.add('v'+number[1]);return; }
    if (/^(?:feat(?:uring)?\.?|ft\.?|with)\s+/i.test(label)) { addCredit(label);return; }
    tags.add(clean(label).replace(/^remastered$/,'remaster'));
  };
  let title=String(row.title || '').normalize('NFKC').replace(/\.(?:mp3|m4a|aac|wav|flac|ogg|opus|aiff?|alac|mp4|lrc|txt)$/i,'')
    .replace(/_/g,' ').replace(/^\s*\d{1,3}\s*[.)-]\s+(?=\S)/,'').trim();
  const artistPrefix=/^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (artistPrefix && /^(?:juice\s*wrld\s+(?:&|x|feat(?:uring)?\.?|ft\.?|with)\s+.+|.+\s+(?:&|x|feat(?:uring)?\.?|ft\.?)\s+juice\s*wrld)$/i.test(artistPrefix[1])) {
    addCredit(artistPrefix[1].replace(/\s+(?:feat(?:uring)?\.?|ft\.?|with)\s+/gi,' & '));
    title=artistPrefix[2];
  }
  title=title.replace(/^juice\s*wrld(?:\s+(?:feat(?:uring)?\.?|ft\.?|with)\s+(.+?))?\s*[-–—:]\s*/i,(_,credit)=>{if(credit)addCredit(credit);return ''})
    .replace(/\s*[-–—]\s*juice\s*wrld$/i,'');
  title=title.replace(/[([{]([^()[\]{}]+)[)\]}]/g,(group,inside)=>{
    if (!qualifier.test(inside.trim())) return group;
    add(inside);return ' ';
  });
  // Bare "feat." and a trailing take label are common in drive filenames.
  title=title.replace(/\s+(?:feat(?:uring)?\.?|ft\.?)\s+(.+)$/i,(_,credit)=>{addCredit(credit);return ''});
  while (true) {
    const match=versionTail.exec(title.trimEnd());
    if (!match || !title.slice(0,match.index).trim()) break;
    add(match[1]);title=title.slice(0,match.index);
  }
  let album=clean(row.album);
  const version=String(row.version || '').trim();
  const placement=/^(.+?)\s*·\s*track\s+\d+$/i.exec(version);
  if (placement) album=clean(placement[1]);
  else if (!/^(?:(?:soundcloud|promotional|lead|non-album)\s+)?single(?:$|\s*·)/i.test(version)) {
    for (const label of version.split(/\s*·\s*/)) add(label);
  }
  if (row.remaster) add('Remaster');
  if (row.features) addCredit(row.features);
  return {base:clean(title),edition:[...tags].sort().join('|'),album};
}

const byTitle=new Map(), byId=new Map();
const attached=[];
for (const [id,title,version,status,duration] of recordings) {
  const row={id,title,version,status,duration};
  byId.set(id,row);
  const identity=editionIdentity(row);
  const candidates=byTitle.get(identity.base) || [];
  candidates.push({row,identity});
  byTitle.set(identity.base,candidates);
  if(sourceLrcId(providerPage(id))) attached.push(row);
}
export const originalLrcRecordings=attached;

function seconds(value) {
  if (typeof value==='number') return Number.isFinite(value) && value>0 ? value : 0;
  const stamp=/^(\d+):([0-5]\d)$/.exec(value || '');
  return stamp ? Number(stamp[1])*60+Number(stamp[2]) : 0;
}

export function exactOriginalPage(track,page) {
  const row=byId.get(sourceLrcId(page));
  if (!track || !row) return '';
  const versions=value=>new Set([...String(value || '').matchAll(/(?:^|[^a-z0-9])v(?:er(?:sion)?)?\.?\s*(\d+(?:\.\d+)*)\b/gi)].map(match=>match[1]));
  const requested=versions([track.title,track.version].filter(Boolean).join(' '));
  const provided=versions([row.title,row.version].filter(Boolean).join(' '));
  if (requested.size && (requested.size!==provided.size || [...requested].some(v=>!provided.has(v)))) return '';
  const length=seconds(track.duration);
  return length && row.duration && Math.abs(length-row.duration)>3 ? '' : page;
}

export function originalByTitleVersion(track) {
  if (!track?.title) return null;
  if (track.artist && !/(?:^|\W)juice\s*(?:wrld|the\s*kidd)(?:$|\W)/i.test(track.artist)) return null;
  if (track.sourceCategory==='unsurfaced' || track.leakStatus==='unleaked' && track.status==='unreleased' && !track.remaster) return null;
  const input=editionIdentity(track);
  let candidates=byTitle.get(input.base) || [];
  if (!input.base || !candidates.length) return null;
  // The two catalogs label the 2:03 Rex Kudo take differently. Both list
  // The Outsiders, Rex Kudo and the March 2019 session for this recording.
  if (input.base==='high tide' && !input.edition && track.source==='juicewrldapi' &&
      String(track.sourceId)==='94348' && clean(track.era)==='out' && clean(track.producers)==='rex kudo' && seconds(track.duration)===123) {
    return candidates.find(candidate=>candidate.row.id==='high-tide-out')?.row || null;
  }
  // A bare title next to V1/V2, a demo or a feature cannot identify the playing take.
  // Include upstream records with no timed file in the ambiguity check.
  if (!input.edition && candidates.some(candidate=>candidate.identity.edition)) return null;
  candidates=candidates.filter(candidate=>candidate.identity.edition===input.edition);
  if (track.status==='released') candidates=candidates.filter(candidate=>candidate.row.status==='released');
  if (track.status==='unreleased') candidates=candidates.filter(candidate=>candidate.row.status!=='released');
  if (candidates.length>1 && input.album) {
    candidates=candidates.filter(candidate=>candidate.identity.album===input.album);
  }
  if (candidates.length!==1 || !sourceLrcId(providerPage(candidates[0].row.id))) return null;
  const result=candidates[0].row,length=seconds(track.duration);
  if (length && result.duration && Math.abs(length-result.duration)>3) return null;
  if (!input.edition && (input.base.length<3 || /^(?:intro|outro|interlude|skit|untitled|freestyle)$/.test(input.base)) &&
      !(length && result.duration) && !(input.album && input.album===candidates[0].identity.album)) return null;
  return result;
}
