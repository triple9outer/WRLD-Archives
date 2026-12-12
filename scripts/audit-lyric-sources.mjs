// LRCLIB v2 returns metadata and availability flags only. Use one cache across
// repeated artist/title queries and honor backoff before trying another query.
import {readFile,writeFile,appendFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import community from '../catalog-lyric-pages-data.mjs';

export const clean = text=>String(text||'').normalize('NFKC').replace(/[’']/g,'').replace(/&/g,' and ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function searchName(value) {
  return String(value||'')
    .replace(/[([{]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+[^)\]}]+[)\]}]/gi,' ')
    .replace(/[([{]\s*v\d+(?:\.\d+)?\s*[)\]}]/gi,' ')
    .replace(/^\s*juice\s*(?:wrld|world|thekidd)\s*[-–]\s*/i,'')
    .replace(/\s+/g,' ').trim();
}
const take=text=>(String(text||'').match(/\bv\s*(\d+(?:\.\d+)*)\b/i)||[])[1]||'';
const markers=text=>[...new Set(clean(text).match(/\b(?:og|original|demo|remix|live|remaster|acoustic|session|stem edit|instrumental|extended|open verse|sped up|slowed|tv mix|vinyl mix)\b/g)||[])].sort().join('|');
function guestsOf(value) {
  return [...String(value || '').matchAll(/[([{]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+([^)}\]]+)[)\]}]/gi)]
    .flatMap(match=>match[1].split(/,|\s+(?:and|&)\s+/i)).map(clean).filter(Boolean);
}
const appHeaders = {'User-Agent':'WRLD Archives/1.0 (https://wrld-archives.pages.dev/)','Accept':'application/json'};
export function catalogSpec(e) {
  let artists=String(e.credited_artists||'').split(/\s+&\s+|,|\s+and\s+/i).map(s=>s.trim()).filter(Boolean);
  return {title:e.name,aliases:e.track_titles||[],category:e.category,duration:/^\d+:\d\d$/.test(e.length||'')?e.length.split(':').reduce((m,s)=>m*60+Number(s),0):0,
    album:e.album,artistNames:[...new Set(['Juice WRLD',...artists])],version:e.version_title||take(e.name),guests:guestsOf(e.name)};
}
export function queriesFor(spec) {
  const names=[...new Set([spec.title,...spec.aliases].map(searchName).filter(Boolean))];
  const query=new Map();
  for(const name of names) for(const artist of spec.artistNames) {
    const key=clean(artist)+'|'+clean(name);
    if (!query.has(key)) query.set(key,{key,name,artist});
  }
  return [...query.values()];
}
export async function readSearchCache(file) {
  const text=await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e});
  return new Map(text.trim().split('\n').filter(Boolean).map(line=>{const row=JSON.parse(line);return [row.key,row]}));
}
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
export async function fetchMetadataQueries(queries,cacheFile,options={}) {
  await mkdir(dirname(cacheFile),{recursive:true});
  const cache=await readSearchCache(cacheFile);
  const staleBefore=Date.now()-7*24*3600*1000;
  const unique=[...new Map(queries.map(q=>[q.key,q])).values()].filter(q=>!(cache.get(q.key)?.at>=staleBefore));
  let i=0;
  for (const q of unique) {
    let rows;
    for(let attempt=0;attempt<5;attempt++) {
      try {
        const url=new URL('https://lrclib.net/api/v2/search');url.search=new URLSearchParams({artist_name:q.artist,track_name:q.name});
        const response=await fetch(url,{headers:appHeaders,signal:AbortSignal.timeout(20000)});
        if(response.status===429 || response.status>=500){
          const retry=Number(response.headers.get('retry-after'));
          await response.body?.cancel();
          await sleep(Math.max(1000,(retry||2**(attempt+1))*1000));continue;
        }
        if(!response.ok)throw Error('Metadata search returned HTTP '+response.status);
        const json=await response.json();
        if(!Array.isArray(json))throw Error('Unrecognized LRCLIB metadata response');
        rows=json.map(({id,trackName,artistName,albumName,duration,instrumental,hasPlainLyrics,hasSyncedLyrics,hasLyricsfile})=>
          ({id,trackName,artistName,albumName,duration,instrumental,hasPlainLyrics,hasSyncedLyrics,hasLyricsfile}));
        break;
      }catch(error){if(attempt===4)throw error;await sleep(1000*2**attempt)}
    }
    if(!rows)throw Error('LRCLIB is temporarily busy. Rerun using the same metadata cache.');
    const record={key:q.key,at:Date.now(),rows};await appendFile(cacheFile,JSON.stringify(record)+'\n',{mode:0o600});cache.set(q.key,record);
    if(++i%100===0) console.log('Completed '+i+' / '+unique.length+' uncached metadata lookups.');
    options.onResult?.(cache,q);
    await sleep(720);
  }
  return cache;
}
export function assessSource(spec,cache) {
  const queries=queriesFor(spec),checked=queries.filter(q=>cache.has(q.key));
  const byId=new Map(checked.flatMap(q=>cache.get(q.key).rows).map(row=>[row.id,row]));
  const names=new Set([spec.title,...spec.aliases].map(t=>clean(searchName(t))));
  const sourceTake=take(spec.version)||take(spec.title),sourceMarkers=markers(spec.title);
  const artists=spec.artistNames.map(clean);
  const outputArtistMatches=row=>{
    const name=clean(row.artistName);
    return artists.includes(name) || ((' '+name+' ').includes(' juice wrld ') &&
      /(?:,|&|\band\b|\bwith\b|\bfeat(?:uring)?\b|\bx\b)/i.test(row.artistName));
  };
  const all=[...byId.values()].filter(row=>Number.isInteger(row.id)&&names.has(clean(searchName(row.trackName))) &&
    outputArtistMatches(row));
  const qualified=all.filter(row=>!row.instrumental && (row.hasPlainLyrics||row.hasSyncedLyrics||row.hasLyricsfile));
  const named=clean(searchName(spec.title))!=='untitled' || [spec.title,...spec.aliases].some(t=>clean(searchName(t))!=='untitled');
  const namedGuests=spec.guests || guestsOf(spec.title);
  const artistCredits=row=>[...guestsOf(row.trackName),clean(row.artistName)].join(' ');
  const matches=qualified.filter(row=>named && spec.duration>0 && Number(row.duration)>0 && Math.abs(spec.duration-row.duration)<=2 && take(row.trackName)===sourceTake &&
    markers(row.trackName)===sourceMarkers && namedGuests.every(guest=>(' '+artistCredits(row)+' ').includes(' '+guest+' ')) &&
    (!spec.album||!row.albumName||clean(row.albumName)===clean(spec.album)));
  // A missing duration or a catalogued snippet provides no timing identity. For
  // multiple records choose only identical metadata, never an unrelated mix.
  const identity=row=>[clean(row.trackName),clean(row.artistName),clean(row.albumName)].join('|');
  const distinct=new Set(matches.map(identity));
  const span=matches.length ? Math.max(...matches.map(r=>r.duration))-Math.min(...matches.map(r=>r.duration)) : 0;
  const best=distinct.size===1 && span<=2 && spec.category!=='unsurfaced' ? [...matches].sort((a,b)=>
    Number(b.hasSyncedLyrics)-Number(a.hasSyncedLyrics)||Math.abs(a.duration-spec.duration)-Math.abs(b.duration-spec.duration)||a.id-b.id)[0] : null;
  const truncated=checked.some(q=>cache.get(q.key).rows.length>=20);
  return {state:checked.length!==queries.length?'pending':best?'matched':!all.length?(truncated?'search-limit':'no-result'):!qualified.length?'no-lyrics':!spec.duration?'no-duration':matches.length?'ambiguous':'version-mismatch',
    best, candidates:all,queryCount:queries.length,checked:checked.length};
}
const entity = text=>String(text || '').replace(/&(amp|quot|#39|apos|lt|gt|#x[0-9a-f]+|#\d+);/gi,(_,v)=>{
  const names={amp:'&',quot:'"',apos:"'",'#39':"'",lt:'<',gt:'>'};
  return names[v] ?? String.fromCodePoint(Number(v.toLowerCase().startsWith('#x')?'0x'+v.slice(2):v.slice(1)));
});
function titleParts(text) {
  const [base,alias]=String(text || '').split(/\s*\((.+)\)\s*$/);
  return [...new Set([clean(searchName(text)),clean(searchName(base)),clean(alias)].filter(Boolean))];
}
export function hubMatchPages(catalog,html) {
  const cards=[...html.matchAll(/<a class="archive-song" href="(\/songs\/\d+\/[a-z0-9-]+)"[^>]*><span class="archive-song-main"><strong>([^<]+)<\/strong><span>([^<]+)<\/span><\/span><span class="archive-badges"><span class="status-badge (released|unreleased)">[^<]+<\/span><span class="lyrics-badge">Lyrics<\/span>/gi)]
    .map(([,url,title,info,status])=>({url,title:entity(title),info:entity(info),status}));
  if (!cards.length) throw Error('No publicly listed JuiceHub lyric pages found in archive HTML');
  function keyIndex(rows,mapper) {
    const map=new Map();
    for (const row of rows) for(const key of new Set(mapper(row))){
      if(!map.has(key))map.set(key,[]);map.get(key).push(row);
    }
    return map;
  }
  const archive=keyIndex(cards,r=>titleParts(r.title)), catalogKeys=keyIndex(catalog,e=>[e.name,...e.track_titles||[]].flatMap(titleParts));
  const eraNames={'GB&GR':'Goodbye & Good Riddance',WOD:'WRLD on Drugs',DRFL:'Death Race for Love',OUT:'Outsiders',ND:"Nothing's Different",afflictions:'affliction',jute:'Juiced Up','jw 999':'JuiceWRLD 9 9 9'};
  const found={};
  for(const entry of catalog){
    if(community[entry.id] || entry.category==='unsurfaced' || take(entry.name) || markers(entry.name)) continue;
    const primary=clean(searchName(entry.name));
    if(catalogKeys.get(primary)?.length!==1) continue;
    const matches=(archive.get(primary)||[]).filter(row=>row.status===entry.category);
    if(matches.length!==1 || /\bversions?\b/i.test(matches[0].info))continue;
    const row=matches[0],labels=new Set([entry.name,...entry.track_titles||[]].flatMap(titleParts));
    const secondTitle=titleParts(row.title).some(t=>t!==primary && labels.has(t));
    const era=clean(eraNames[entry.era]||entry.album), eraMatches=era && clean(row.info).includes(era);
    const year=/recorded (\d{4})/i.exec(row.info)?.[1],yearMatches=year && entry.record_dates?.includes(year);
    if(secondTitle || eraMatches || yearMatches) found[entry.id]=row.url;
  }
  return found;
}

export async function runCatalogAudit(cacheFile) {
  const response=await fetch('https://wrld-archives.pages.dev/api/catalog',{headers:appHeaders});
  if(!response.ok)throw Error('Catalog unavailable: '+response.status);
  const entries=(await response.json()).items, remaining=entries.filter(row=>!Object.hasOwn(community,String(row.id)));
  const queries=remaining.flatMap(entry=>queriesFor(catalogSpec(entry)));
  const cache=await fetchMetadataQueries(queries,cacheFile);
  const outcomes={},records={};
  const seenMatches=new Map();
  const checked=remaining.map(entry=>{
    const result=assessSource(catalogSpec(entry),cache);
    if(result.best) {
      const identity=[clean(entry.name),entry.length,entry.category,clean(entry.record_dates),clean(entry.album)].join('|');
      if(!seenMatches.has(result.best.id))seenMatches.set(result.best.id,new Set());
      seenMatches.get(result.best.id).add(identity);
    }
    return [entry,result];
  });
  for(const [entry,result] of checked){
    const id=String(entry.id);
    if(result.best && seenMatches.get(result.best.id).size>1){result.best=null;result.state='ambiguous'}
    (outcomes[result.state] ||= []).push(id);
    if(result.best)records[id]={id:result.best.id,synced:!!result.best.hasSyncedLyrics};
  }
  if (outcomes.pending || Object.values(outcomes).flat().length!==remaining.length) throw Error('Incomplete metadata lookup');
  const hubResponse=await fetch('https://juicehub.info/archive',{headers:{'User-Agent':appHeaders['User-Agent'],Accept:'text/html'}});
  if(!hubResponse.ok)throw Error('JuiceHub archive unavailable: '+hubResponse.status);
  const hubPages=hubMatchPages(entries,await hubResponse.text());
  const searchedAt=new Date(Math.min(...queries.map(q=>cache.get(q.key).at))).toISOString().slice(0,10);
  await writeFile(new URL('../catalog-lyric-search-data.mjs',import.meta.url),'// Source metadata only. Remaining entries are covered by catalog-lyric-pages-data.mjs.\nexport const searchedAt='+JSON.stringify(searchedAt)+';\nexport const outcomes='+JSON.stringify(outcomes,null,1)+';\nexport const records='+JSON.stringify(records,null,1)+';\nexport const hubPages='+JSON.stringify(hubPages,null,1)+';\n');
  console.log('Checked '+entries.length+' catalog entries; LRCLIB exact matches '+Object.keys(records).length+'.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(!process.argv[2]) throw Error('Usage: node scripts/audit-lyric-sources.mjs <private-metadata-cache.jsonl>');
  await runCatalogAudit(resolve(process.argv[2]));
}
