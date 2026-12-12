// Rebuild after scripts/audit-lyric-sources.mjs and scripts/audit-native-lyrics.mjs.
// node scripts/build-lyric-source-audit.mjs --lrclib-cache /path/to/provider-metadata.jsonl
// Optional snapshot flags: --catalog-file, --albums-file, --io-file, --hub-file, --seed-search-file.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {catalogTrackKey,mergeApiCatalog,mergeApiAlbums,normalizeApiSong} from '../catalog.mjs';
import {nativeLyricsKind,nativeLyricsPage} from '../native-lyrics.mjs';
import {catalogLyricPage} from '../catalog-lyric-pages.mjs';
import {seedLyricPage} from '../lyric-search-links.mjs';
import {outcomes,records,hubPages} from '../catalog-lyric-search-data.mjs';
import {assessSource,catalogSpec,clean,fetchMetadataQueries,hubMatchPages,queriesFor,readSearchCache,searchName} from './audit-lyric-sources.mjs';

const ioBase='https://juicewrld.io/api/v1/songs';
export const columns=['row_type','row_id','title','version','status','album','catalog_rows_with_same_title_and_version','overall','verified_providers','native_result','native_source','juicewrld_io_result','juicewrld_io_source','lrclib_result','lrclib_source','juicehub_result','juicehub_source'];
const lrReasons={
  'no-result':'No matching title or alias credited to these artists',
  'search-limit':'Provider returned its maximum results; recording identity unconfirmed',
  'no-lyrics':'Matching metadata has no lyric text or is instrumental',
  'no-duration':'Recording length missing; candidate identity unconfirmed',
  'version-mismatch':'Candidate length, version, mix, or album differs',
  'ambiguous':'No unique eligible recording among the candidates',
  'pending':'Search incomplete'
};
function aliases(value) {return [value.title,...(value.altTitles || [])].map(name=>clean(searchName(name))).filter(Boolean);}
function indexNames(entries,getNames) {
  const map=new Map();
  for(const entry of entries) for(const key of new Set(getNames(entry))) {
    if(!map.has(key))map.set(key,[]);map.get(key).push(entry);
  }
  return map;
}
const candidates=(index,terms)=>[...new Set(terms.flatMap(term=>index.get(term)||[]))];
const safeHub = path=>/^\/songs\/\d+\/[a-z0-9-]+$/.test(path||'') ? 'https://juicehub.info'+path : '';
const songId=track=>track.sourceId || 'seed:'+encodeURIComponent(JSON.stringify([track.status,track.title,track.version||'',track.album||'',track.features||'']));
function sourceForSeed(track) {
  return {id:songId(track),name:track.title,category:track.status,album:track.album||'',track_titles:track.altTitles||[],
    length:track.duration||'',record_dates:track.recorded||'',version_title:track.version||'',credited_artists:track.features||''};
}
export function deriveSeedRows(html,catalog,albums) {
  // Read only the app's built-in literal tracks. Never enumerate a listener's private device library.
  const lines=name=>{
    const m=html.match(new RegExp('const '+name+'=\x60([^\x60]*)\x60'));
    if(!m)throw Error('Missing built-in '+name);
    return m[1].trim().split('\n').map(line=>line.split('|'));
  };
  const seed=[];
  const add=(track)=>seed.push({...track,id:'seed-'+seed.length});
  for(const [title,album] of lines('starter')) add({title,album,status:'released'});
  const hasTitle = title=>seed.some(r=>r.title.toLowerCase()===title.toLowerCase());
  for(const [title] of lines('unreleasedSeed')) if(!hasTitle(title))add({title,status:'unreleased'});
  for(const [title,version] of lines('versionSeed')) if(!seed.some(t=>catalogTrackKey(t)===catalogTrackKey({title,version})))add({title,version,status:'unreleased'});
  for(const [title,album] of lines('singleSeed')) if(!hasTitle(title))add({title,album,status:title==='Ducks'?'unreleased':'released',single:true});
  const tide=seed.find(t=>t.title==='High Tide'&&!t.version);
  if(tide)Object.assign(tide,{producers:'CYLAD',era:'AFF',duration:'2:54',altTitles:["Surfin'"]});
  add({title:'High Tide',version:'V1.1',status:'unreleased',era:'OUT',producers:'Rex Kudo',duration:'2:03',recorded:'Mar 9, 2019'});
  for(const [title,features,quality] of lines('remasterSeed')) add({title,features,remaster:true,version:quality?'Remaster · '+quality:'Remaster',status:'unreleased'});
  const merged=mergeApiAlbums(mergeApiCatalog(seed,catalog).tracks,albums).tracks;
  return merged.filter(t=>!t.sourceId);
}
function cells(value) {
  let text=String(value??'');
  if (/^[\s\uFEFF]*[=+@-]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function serializeAudit(rows) {
  return '\uFEFF'+[columns,...rows.map(r=>columns.map(k=>r[k]))].map(row=>row.map(cells).join(',')).join('\r\n')+'\r\n';
}
export function buildAudit({catalog,seeds,io,hubHtml,seedSearch,cache,includeCache=true}) {
  if(new Set(catalog.map(t=>String(t.id))).size!==catalog.length)throw Error('Duplicate upstream source IDs');
  const entries=[...catalog.map(row=>({track:normalizeApiSong(row),raw:row})),...seeds.map(track=>({track,raw:sourceForSeed(track)}))];
  if(entries.some(r=>!r.track))throw Error('A catalog entry could not be normalized');
  const counts=new Map(),states=new Map(Object.entries(outcomes).flatMap(([state,ids])=>ids.map(id=>[String(id),state])));
  const hubChecked=hubMatchPages(entries.map(entry=>entry.raw),hubHtml);
  const ioIndex=indexNames(io,s=>[clean(searchName(s.title))]);
  // The archive discloses lyrics on search cards without requiring any lyric downloads.
  const hubTitles=[...hubHtml.matchAll(/<a class="archive-song" href="\/songs\/\d+\/[a-z0-9-]+"[^>]*><span class="archive-song-main"><strong>([^<]+)<\/strong>/gi)]
    .map(m=>m[1].replace(/&amp;/g,'&').replace(/&#(?:39|x27);|&apos;/g,"'").replace(/&quot;/g,'"'));
  const hubIndex=indexNames(hubTitles,title=>[title,...title.split(/\s*[()]+\s*/)].map(t=>clean(searchName(t))).filter(Boolean));
  if (new Set(entries.map(({track})=>songId(track))).size!==entries.length) throw Error('A seed identity occurs twice. Inspect the source before publishing.');
  for(const {track} of entries)counts.set(catalogTrackKey(track),(counts.get(catalogTrackKey(track))||0)+1);
  return entries.map(({raw,track})=>{
    const id=songId(track),isSeed=!track.sourceId;
    const native=isSeed?'':nativeLyricsKind(track), community=isSeed?seedLyricPage(track):catalogLyricPage(track);
    const seedQuery=seedSearch?.[track.title+'|'+(track.version||'')];
    const ioCandidates=isSeed && Array.isArray(seedQuery?.rows)?seedQuery.rows:candidates(ioIndex,aliases(track));
    const knownHub=isSeed ? safeHub(hubChecked[id]) : safeHub(hubPages[id]);
    const hubCheckedThisRow=isSeed || !community;
    const url=isSeed && (track.remaster||track.version) ? '' : knownHub;
    const hubCandidates=candidates(hubIndex,aliases(track));
    const spec=isSeed?{...catalogSpec(raw),artistNames:['Juice WRLD']}:catalogSpec(raw);
    const result=includeCache && cache && (isSeed || (!community && !states.has(id))) ? assessSource(spec,cache) : null;
    const lr=records[id] || (isSeed && result?.state==='matched' && result.best && {id:result.best.id,synced:!!result.best.hasSyncedLyrics});
    const lrUrl=lr && Number.isSafeInteger(lr.id) && lr.id>0 ? 'https://lrclib.net/tracks/'+lr.id:'';
    const state=states.get(id) || (result?.state==='matched' && !isSeed?'pending':result?.state);
    const lrResult=lrUrl?(lr.synced?'Verified synced lyrics':'Verified lyrics'):!isSeed && community && !states.has(id)?
      'Secondary lookup not required; JuiceWRLD.io already matched':lrReasons[state] || 'Search incomplete';
    const sources=[native?'JuiceWRLDAPI':'',community?'JuiceWRLD.io':'',lrUrl?'LRCLIB':'',url?'JuiceHub':''].filter(Boolean);
    const version=track.version||(/[(\[]\s*(v\d+(?:\.\d+)*)\s*[)\]]/i.exec(track.title)?.[1]||'');
    return {row_type:isSeed?'Built-in seed':'Source catalog',row_id:id,title:track.title,version,status:isSeed?(track.remaster?'remaster':track.status):raw.category,album:track.album||'',
      catalog_rows_with_same_title_and_version:counts.get(catalogTrackKey(track)),overall:sources.length?'Verified source':'No verified source',verified_providers:sources.join(' | '),
      native_result:native?(native==='timed'?'Verified synced lyrics':'Verified plain lyrics'):isSeed?'No upstream source ID':'Source entry has no usable lyrics',native_source:isSeed?'':nativeLyricsPage(id),
      juicewrld_io_result:community?'Verified lyric page':!ioCandidates.length?(isSeed?'No results for title, version and credits':'No matching title or alias in the song index'):
        ioCandidates.every(s=>!s.hasLyrics)?'Candidates have no published lyrics':'Candidate recording or edition could not be verified',
      juicewrld_io_source:community,lrclib_result:lrResult,lrclib_source:lrUrl,
      juicehub_result:url?'Verified lyric page':!hubCheckedThisRow?'Secondary lookup not required; JuiceWRLD.io already matched':!hubCandidates.length?'No matching title or alias in the archive':
        track.remaster||version?'Version-specific recording could not be verified':'Matching title lacks sufficient independent recording metadata',
      juicehub_source:url};
  });
}
const headers={'user-agent':'WRLD Archives source audit (https://wrld-archives.pages.dev)','accept':'application/json'};
async function fetchSource(url,asText=false) {
  for(let attempt=0;attempt<5;attempt++){
    const res=await fetch(url,{headers:{...headers,accept:asText?'text/html':'application/json'}});
    if(res.status===429 || res.status>=500){const retry=Number(res.headers.get('retry-after')) || 2**attempt;await res.body?.cancel();await delay(Math.max(1,retry)*1000);continue;}
    if(!res.ok)throw Error(url+' returned '+res.status);
    return asText?res.text():res.json();
  }
  throw Error('Could not access '+url+'. Retain the current published report and retry.');
}
const jsonFile=async file=>JSON.parse(await readFile(file,'utf8'));
async function pages(url,base){
  const out=[];
  while(url){
    const target=new URL(url);
    if(target.origin!==base.origin || target.pathname!==base.pathname)throw Error('Unexpected next-page destination');
    const page=await fetchSource(url);
    out.push(...(page.data||page.results||page));url=page.meta?.next || page.next || '';
  }
  return out;
}
async function run(){
  const flags=['catalog-file','albums-file','io-file','hub-file','seed-search-file','lrclib-cache','output'];
  const {values:v}=parseArgs({options:{...Object.fromEntries(flags.map(k=>[k,{type:'string'}])),preview:{type:'boolean'}}});
  if(!v['lrclib-cache'])throw Error('Supply --lrclib-cache PATH. Use the same metadata cache as scripts/audit-lyric-sources.mjs.');
  const [raw,albums,io,hub,html]=await Promise.all([
    v['catalog-file']?jsonFile(v['catalog-file']):fetchSource('https://wrld-archives.pages.dev/api/catalog'),
    v['albums-file']?jsonFile(v['albums-file']):pages('https://juicewrldapi.com/juicewrld/albums/?page_size=100',new URL('https://juicewrldapi.com/juicewrld/albums/')),
    v['io-file']?jsonFile(v['io-file']):pages(ioBase+'?limit=200',new URL(ioBase)),
    v['hub-file']?readFile(v['hub-file'],'utf8'):fetchSource('https://juicehub.info/archive',true),
    readFile(new URL('../index.html',import.meta.url),'utf8')]);
  const catalog=raw.items||raw,seeds=deriveSeedRows(html,catalog,albums.results||albums);
  let seedSearch;
  if(v['seed-search-file']) seedSearch=await jsonFile(v['seed-search-file']);
  else{
    seedSearch={};
    for(const t of seeds){
      const q=[t.title,(t.version||'').replace(' · ',' '),t.features].filter(Boolean).join(' '),url=new URL(ioBase);
      url.search=new URLSearchParams({q,limit:100});
      const data=await fetchSource(url);seedSearch[t.title+'|'+(t.version||'')]={rows:data.data};await delay(650);
    }
  }
  if(!seeds.every(t=>Array.isArray(seedSearch[t.title+'|'+(t.version||'')]?.rows)))throw Error('Missing a seed search result.');
  const inputs=seeds.map(t=>({...catalogSpec(sourceForSeed(t)),artistNames:['Juice WRLD']}));
  const cache=v.preview?await readSearchCache(v['lrclib-cache']):await fetchMetadataQueries(inputs.flatMap(queriesFor),v['lrclib-cache']);
  const rows=buildAudit({catalog,seeds,io,hubHtml:hub,seedSearch,cache});
  if(!v.preview && rows.some(r=>r.lrclib_result==='Search incomplete'))throw Error('Provider audit incomplete. Run scripts/audit-lyric-sources.mjs first.');
  const url=new URL('../assets/lyrics/source-audit.csv',import.meta.url);
  if(!v.output)await mkdir(new URL('.',url),{recursive:true});
  await writeFile(v.output||url,serializeAudit(rows));
  const counts=Object.fromEntries(['Source catalog','Built-in seed'].map(type=>{const segment=rows.filter(r=>r.row_type===type);return[type,{rows:segment.length,matched:segment.filter(r=>r.overall==='Verified source').length,unmatched:segment.filter(r=>r.overall==='No verified source').length}]}));
  console.log(JSON.stringify({total:rows.length,uniqueIds:new Set(rows.map(r=>r.row_id)).size,counts,lrclibIncomplete:rows.filter(r=>r.lrclib_result==='Search incomplete').length}));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await run();
