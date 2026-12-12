// Fetch only title, availability and identity metadata. Public song pages host the words.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { normalizeApiSong } from '../catalog.mjs';

const normalize = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[(\[]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+[^)\]]+[)\]]/gi,' ')
  .replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const version = value => (String(value || '').match(/\bv(\d+(?:\.\d+)?)\b/i) || [])[1] || '';
const titleKey = value => normalize(String(value || '').replace(/[([]\s*v\d+(?:\.\d+)?\s*[)\]]/ig,''));
const seconds = text => /^\d+:[0-5]\d$/.test(text) ? text.split(':').reduce((m,s)=>60*m+Number(s),0) : 0;

// The original catalog uses (), [] and {} interchangeably for guests and take labels.
const takeKey = value => normalize(String(value || '')
  .replace(/[([{]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+[^)\]}]+[)\]}]/gi,' ')
  .replace(/[([{]\s*v\d+(?:\.\d+)?\s*[)\]}]/gi,' '));
const guests = value => [...String(value || '').matchAll(/[([{]\s*(?:feat(?:uring)?\.?|ft\.?|with)\s+([^)}\]]+)[)\]}]/gi)]
  .flatMap(m=>m[1].split(/\s+(?:and|&)\s+|,/i)).map(normalize).filter(Boolean).sort().join('|');
const qualifiers = value => [...new Set(normalize(value).match(/\b(?:og|original|demo|solo|remix|live|remaster|edit|acoustic|instrumental|extended|tv mix|vinyl mix|open verse|sped up|slowed)\b/g) || [])].sort().join('|');
const eraCode = v => ({'GB&GR':'GBGR',afflictions:'AFF','jw 999':'JW999','DRFL (TV)':'DRFL'}[v] || String(v||'').toUpperCase());
const dateMonths = ['january','february','march','april','may','june','july','august','september','october','november','december'];
function catalogDate(value) {
  const m = String(value || '').toLowerCase().replace(/\bfebuary\b/g,'february').match(/(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})(?:[-–]\d{1,2})?,? (19\d{2}|20\d{2})\b/);
  if (!m || !dateMonths.includes(m[1])) return '';
  return m[3]+'-'+String(dateMonths.indexOf(m[1])+1).padStart(2,'0')+'-'+m[2].padStart(2,'0');
}
const matchId = song => song?.hasLyrics === true && /^[a-z0-9-]+$/.test(song.id) ? song.id : '';
// These releases credit the same performers in different orders, omit a remix
// subtitle on one side, or appear on several compilations. Titles, credits,
// release details and dates were reviewed against GET /songs/{id} individually.
// Keep both identifiers and recheck matching metadata on each rebuild.
const reviewedReleases = new Map([
  ['96451',['come-and-go-post','Come & Go (with Marshmello)',205,'recorded','2018-11-30']],
  ['94234',['6-kiss-out','6 Kiss (feat. Juice WRLD & YNW Melly)',199,'recorded','2018-08-09']],
  ['94235',['godzilla-post','Godzilla (feat. Juice WRLD)',210,'recorded','2019-11-15']],
  ['96463',['godzilla-post','Godzilla (feat. Juice WRLD)',210,'recorded','2019-11-15']],
  ['94228',['hate-me-out','Hate Me (with Ellie Goulding)',186,'released','2019-06-26']],
  ['94267',['don-t-care-wod',"don't care (with SYKI)",120,'released','2018-06-17']],
  ['94260',['whoa-post','whoa (mind in awe) [Remix] {with XXXTENTACION}',196,'released','2025-05-30']]
]);
const indexBy = (rows,key) => {
  const index=new Map();
  for (const song of rows) {
    const name=key(song.title);
    if (!index.has(name)) index.set(name,[]);
    index.get(name).push(song);
  }
  return index;
};
function editionOfRelease(track, options) {
  const album=normalize(track.album);
  const sameAlbum=album ? options.filter(s=>normalize(s.project)===album) : [];
  if (sameAlbum.length===1) return sameAlbum[0];
  if (album) {
    const edition = options.filter(s=>{
      const label=String(s.versionLabel || '').split(' · track ')[0];
      return normalize(label.replace(/\s*\((?:(?:first |second )?reissue|extended edition|deluxe)\)$/i,'')
        .replace(/^future & juice wrld present[.\s]+/i,''))===album;
    });
    return edition.length===1 ? edition[0] : null;
  }
  if (!options.length) return null;
  const date=catalogDate(track.releaseDate);
  const sameDate=options.filter(s=>date && s.dates?.released?.date===date);
  if (sameDate.length===1) return sameDate[0];
  const recordedDay=catalogDate(track.recorded);
  const matchingDay=options.filter(s=>recordedDay && s.dates?.recorded?.date===recordedDay);
  if (matchingDay.length===1 && options.length===1) return matchingDay[0];
  // Multiple releases of one recording can all carry the original date.
  // Only accept a unique single with identical title, credits, length and recording day.
  const first=options[0],recorded=first.dates?.recorded?.date;
  if (options.length<2 || !first.family || !recorded || !options.every(s=>
    s.family===first.family && normalize(s.title)===normalize(first.title) &&
    s.dates?.recorded?.date===recorded && s.duration?.seconds===first.duration?.seconds)) return null;
  const singles=options.filter(s=>/^single(?:\s*·|$)/i.test(s.versionLabel || ''));
  if(singles.length===1) return singles[0];
  const reissued=options.filter(s=>/\breissued \d{4}\b/i.test(s.versionLabel || ''));
  const original=options.filter(s=>/ · track \d+$/i.test(s.versionLabel || '') && !/\([^)]*\b(?:deluxe|expanded|anniversary|complete|extended edition)\b[^)]*\)/i.test(s.versionLabel));
  if (original.length===1) {
    const label=original[0].versionLabel.split(' · track ')[0];
    if (options.every(s=>s===original[0] || s.versionLabel?.startsWith(label+' (') ||
      (reissued.includes(s) && s.versionLabel?.startsWith(original[0].versionLabel+' · reissued')))) return original[0];
  }
  return null;
}

export function buildCatalogLyricPages(entries, songs) {
  const byTitle=indexBy(songs,titleKey), byTake=indexBy(songs,takeKey), byId=new Map(songs.map(s=>[s.id,s])), output={};
  for (const entry of entries) {
    const track=normalizeApiSong(entry);
    if (!track || !track.sourceId) continue;
    const category=track.sourceCategory==='unreleased'?'leaked':track.sourceCategory;
    const take=version(track.version)||version(track.title),duration=seconds(track.duration);
    const names=[track.title,...track.altTitles];
    const firstPass=[...new Set(names.flatMap(t=>byTitle.get(titleKey(t))||[]))].filter(song=>
      song.status===category && take===(version(song.title)||version(song.versionLabel)) &&
      !(duration && song.duration?.seconds && Math.abs(duration-song.duration.seconds)>3));
    const qualified=qualifiers(track.title);
    let match=firstPass.length===1 && (!qualified || qualifiers(firstPass[0].title)===qualified) ? firstPass[0] : null;
    if (match && match.status!=='released' && /\b(?:og|original|remix|stem edit|live|remaster|instrumental)\b/i.test(match.versionLabel || '') && !qualified) {
      // Older catalog titles sometimes omit OG. Confirm that the same take is
      // identified by length and era or by the source's full recording date.
      const date=catalogDate(track.recorded);
      const sameRecording=(duration && duration===match.duration?.seconds && eraCode(track.era)===match.era) ||
        (date && date===match.dates?.recorded?.date && (!duration || !match.duration?.seconds || duration===match.duration.seconds));
      if (!sameRecording) match=null;
    }
    if (!match && duration) {
      const options=(byTake.get(takeKey(track.title))||[]).filter(s=>
        s.duration?.seconds===duration && guests(s.title)===guests(track.title));
      const sameStatus=options.filter(s=>s.status===category);
      const sameTake=s=>take===(version(s.title)||version(s.versionLabel)) && qualifiers(s.title)===qualified;
      if (category==='released') {
        match=editionOfRelease(track,sameStatus.filter(sameTake));
        if (!match && track.album) {
          const album=normalize(track.album);
          const albumRows=(byTake.get(takeKey(track.title))||[]).filter(s=>s.status==='released' && sameTake(s) &&
            guests(s.title)===guests(track.title) && normalize(s.project)===album && Math.abs(duration-(s.duration?.seconds||0))<=1);
          if (albumRows.length===1) match=albumRows[0];
        }
        if (!match && !sameStatus.length) {
          const special=options.filter(s=>s.status==='misc' && sameTake(s));
          if (special.length===1) {
            const s=special[0],recorded=catalogDate(track.recorded);
            const extendedAlbum=/\(Extended Outro\)/i.test(track.album) && /^extended\b/i.test(s.versionLabel || '');
            if (qualified || extendedAlbum || (recorded && recorded===s.dates?.recorded?.date)) match=s;
          }
        }
      } else if (category==='leaked' && sameStatus.length===1) {
        const s=sameStatus[0],other=version(s.title)||version(s.versionLabel);
        const compatible=!take || take===other || (!take.includes('.') && other.startsWith(take+'.'));
        const recordingDay=catalogDate(track.recorded);
        const special=qualifiers(s.title+' '+s.versionLabel);
        const hiddenMarker=/\b(?:og|original|remix|live|remaster|edit|acoustic|instrumental|extended|tv mix|vinyl mix|sped up|slowed)\b/.test(special) && special!==qualified;
        if (compatible && !hiddenMarker && qualifiers(s.title)===qualified &&
          eraCode(track.era)===s.era && recordingDay && recordingDay===s.dates?.recorded?.date) match=s;
      }
    }
    const reviewed=reviewedReleases.get(track.sourceId);
    if (!match && reviewed && category==='released') {
      const [id,title,length,kind,date]=reviewed,s=byId.get(id);
      if (s && track.title===title && duration===length && s.duration?.seconds===length &&
        catalogDate(kind==='released'?track.releaseDate:track.recorded)===date && s.dates?.[kind]?.date===date) match=s;
    }
    if (matchId(match)) output[track.sourceId]=match.id;
  }
  return output;
}

async function build() {
  const songs=new Map();
  let next='https://juicewrld.io/api/v1/songs?limit=200';
  while(next) {
    const url=new URL(next);
    if(url.origin!=='https://juicewrld.io'||url.pathname!=='/api/v1/songs') throw Error('Unexpected metadata URL');
    const response=await fetch(url);
    if(!response.ok) throw Error('Song metadata unavailable: '+response.status);
    const page=await response.json();
    for(const song of page.data) songs.set(song.id,song);
    next=page.meta.next;
  }
  const res=await fetch('https://wrld-archives.pages.dev/api/catalog');
  if(!res.ok) throw Error('Catalog unavailable: '+res.status);
  const output=buildCatalogLyricPages((await res.json()).items,[...songs.values()]);
  if(!Object.keys(output).length) throw Error('No lyric page matches');
  await writeFile(new URL('../catalog-lyric-pages-data.mjs',import.meta.url),'// Catalog source ID to version-matched lyric page. Metadata only.\nexport default '+JSON.stringify(output,null,1)+';\n');
  console.log(Object.keys(output).length+' catalog entries match a community lyric page.');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await build();
