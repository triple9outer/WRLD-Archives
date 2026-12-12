import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import appleArtwork from '../itunes-artwork-index.mjs';
import recordings from '../listening-sources-data.mjs';

const key = value => String(value || '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
  .replace(/['’]/gu,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const monthNumbers = new Map('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').map((m,i)=>[m,String(i+1).padStart(2,'0')]));

function titleAndGuests(name) {
  const guests=[];
  const title=String(name || '').replace(/[[(](?:feat(?:uring)?\.?|ft\.?|with)\s+([^\])]+)[\])]/gi,(_,credits)=>{
    guests.push(...credits.split(/\s*(?:,|\s+&\s+|\s+and\s+)\s*/i).map(key).filter(Boolean));
    return ' ';
  });
  return {title:key(title),guests};
}

function appleUrl(track) {
  try {
    const url=new URL(track.trackViewUrl);
    if (url.origin!=='https://music.apple.com' || !/^\/us\/album\/[^/]+\/\d+$/.test(url.pathname) ||
        Number(url.pathname.split('/').pop())!==track.collectionId || url.searchParams.get('i')!==String(track.trackId)) return null;
    url.search='?i='+track.trackId;
    return url.href;
  } catch {return null;}
}

export function matchAppleRelease(recording,storeTracks) {
  const [id,sourceTitle,version,status,seconds]=recording;
  if (status!=='released' || !Number.isFinite(seconds) || seconds<=0) return null;
  const albumPosition=/(?:^| · )([^·]+?) · track (\d+)$/i.exec(version);
  const singleDate=/^Single · ([A-Z][a-z]{2}) (\d{4})$/.exec(version);
  if (!albumPosition && !(singleDate && monthNumbers.has(singleDate[1]))) return null;
  const {title,guests}=titleAndGuests(sourceTitle);
  const matches=new Map();
  for (const track of storeTracks) {
    if (track.kind!=='song' || track.discNumber!==1 || !Number.isSafeInteger(track.trackId) ||
        !Number.isFinite(track.trackTimeMillis) || Math.abs(track.trackTimeMillis / 1000-seconds)>3 ||
        !['explicit','notExplicit'].includes(track.trackExplicitness) || !['explicit','notExplicit'].includes(track.collectionExplicitness)) continue;
    const store=titleAndGuests(track.trackName);
    if (!title || store.title!==title) continue;
    // An artist can be billed in the artist field or in a feature credit in the song title.
    const credits=key([track.artistName,...store.guests].join(' '));
    if (!['juice wrld',...guests].every(artist=>(' '+credits+' ').includes(' '+artist+' '))) continue;
    if (albumPosition) {
      const album=String(track.collectionName).replace(/ - EP$/i,'');
      if (key(album)!==key(albumPosition[1]) || track.trackNumber!==Number(albumPosition[2])) continue;
    } else {
      const album=/^(.+) - Single$/i.exec(track.collectionName);
      const releaseMonth=singleDate[2]+'-'+monthNumbers.get(singleDate[1]);
      if (!album || titleAndGuests(album[1]).title!==title || track.trackCount!==1 || track.trackNumber!==1 ||
          !track.releaseDate?.startsWith(releaseMonth+'-')) continue;
    }
    const url=appleUrl(track);
    if (url) matches.set(track.trackId,[id,track.trackId,url]);
  }
  return matches.size===1 ? matches.values().next().value : null;
}

async function refresh() {
  const albums=[...new Set([...appleArtwork.albums,...Object.values(appleArtwork.tracks).flat()].map(x=>x.collectionId))].filter(Number.isSafeInteger);
  const tracks=[];
  for (let i=0;i<albums.length;i+=8) {
    const url=new URL('https://itunes.apple.com/lookup');
    url.search=new URLSearchParams({entity:'song',country:'us',limit:'200',id:albums.slice(i,i+8).join(',')});
    const response=await fetch(url,{signal:AbortSignal.timeout(30_000)});
    if (!response.ok) throw Error('Apple collection lookup failed ('+response.status+')');
    const data=await response.json();
    if (!Array.isArray(data.results) || !data.results.length) throw Error('Apple collection lookup returned an empty batch');
    tracks.push(...data.results);
  }
  const rows=recordings.map(row=>matchAppleRelease(row,tracks)).filter(Boolean);
  if (rows.length<20) throw Error('Too few exact editions to replace the player index');
  const data=rows.map(row=>'  '+JSON.stringify(row)).join(',\n');
  await writeFile(new URL('../release-embed-data.mjs',import.meta.url),
    '// Released edition ID, Apple Music track ID and US store URL from the iTunes catalog.\nexport default [\n'+data+'\n];\n');
  console.log('Matched '+rows.length+' released editions against '+albums.length+' Apple collections.');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await refresh();
