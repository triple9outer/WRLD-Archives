import community from './catalog-lyric-pages-data.mjs';
import {outcomes,records,hubPages} from './catalog-lyric-search-data.mjs';

const bySourceId=new Map(Object.entries(outcomes).flatMap(([state,ids])=>ids.map(id=>[String(id),state])));

export function catalogLyricSearch(track) {
  const id=String(track?.sourceId || '');
  if (track?.source!=='juicewrldapi' || !id) return {state:'unsearched',url:'',synced:false,provider:''};
  const record=records[id];
  if (record && Number.isSafeInteger(record.id) && record.id>0) {
    return {state:'matched',url:'https://lrclib.net/tracks/'+record.id,synced:record.synced,provider:'Lyric directory'};
  }
  if (/^\/songs\/\d+\/[a-z0-9-]+$/.test(hubPages[id]||'')) {
    return {state:'matched',url:'https://juicehub.info'+hubPages[id],synced:false,provider:'Song archive'};
  }
  return {state:community[id]?'community':bySourceId.get(id)||'unsearched',url:'',synced:false,provider:''};
}
