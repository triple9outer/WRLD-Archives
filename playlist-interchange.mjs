const MAX_TRACKS = 5000;
const columns = ['title', 'artist', 'album', 'version', 'sourceId'];
const keys = { title:'title', name:'title', track:'title', trackname:'title', tracktitle:'title', song:'title', artist:'artist', artistname:'artist', album:'album', albumname:'album', version:'version', sourceid:'sourceId' };
const apps = new Set(['https://wrld-archives.pages.dev','https://triple9outer.github.io']);
function normal(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase()
    .replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function titleVersion(value) {
  const title = String(value || '').trim();
  const match = /(?:\s+[-–—]\s*|\s*[[(]|\s+)(v\d+(?:\.\d+)?)[)\]]?$/i.exec(title);
  return match ? { title: title.slice(0, match.index).trim(), version: match[1] } : { title, version:'' };
}
function aliases(track) {
  const alternate = Array.isArray(track.altTitles) ? track.altTitles : String(track.altTitles || '').split(/[,;]/);
  return [...new Set([track.title,...alternate].filter(Boolean).map(value => normal(titleVersion(value).title)))];
}
function addTo(map, key, track) {
  if (!key) return;
  if (!map.has(key)) map.set(key,[]);
  map.get(key).push(track);
}
export function playlistMatcher(tracks) {
  const ids = new Map(), titles = new Map();
  for (const track of tracks) {
    addTo(ids, String(track.sourceId || ''), track);
    for (const name of aliases(track)) addTo(titles, name, track);
  }
  return ref => {
    const parsed = titleVersion(ref?.title), version = normal(ref?.version || parsed.version);
    let found;
    if (ref?.sourceId) found = ids.get(String(ref.sourceId)) || [];
    else {
      found = titles.get(normal(parsed.title)) || [];
      if (!found.length && /\s[-–—]\s/.test(parsed.title)) {
        const [artist,...parts] = parsed.title.split(/\s[-–—]\s/);
        found = (titles.get(normal(parts.join(' - '))) || []).filter(t => normal(t.artist || t.features || 'Juice WRLD').includes(normal(artist)));
      }
    }
    if (version) found = found.filter(t => normal(t.version || titleVersion(t.title).version) === version);
    if (!version && ref?.exactVersion) found = found.filter(t => !normal(t.version || titleVersion(t.title).version));
    if (found.length > 1 && ref?.album) found = found.filter(t => [t.album,...(t.albumMemberships || [])].some(a => normal(a) === normal(ref.album)));
    if (found.length > 1 && ref?.artist) found = found.filter(t => normal(t.artist || t.features || 'Juice WRLD') === normal(ref.artist));
    return found.length === 1 ? found[0] : null;
  };
}
export function playlistTrackRef(track) {
  return { title: String(track.title || ''), artist: String(track.artist || track.features || 'Juice WRLD'), album: String(track.album || ''), version: String(track.version || titleVersion(track.title).version || ''), sourceId: String(track.sourceId || '') };
}
function parseTable(text, sep) {
  const rows = []; let fields = [], field = '', quoted = false;
  for (let i=0; i<text.length; i++) {
    const ch = text[i];
    if (ch === '"' && (quoted || !field)) {
      if (quoted && text[i+1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (ch === sep || ch === '\n')) {
      fields.push(field); field = '';
      if (ch === '\n') { rows.push(fields); fields=[]; }
    } else field += ch;
  }
  if (quoted) throw Error('A quoted field in the file is incomplete.');
  fields.push(field); rows.push(fields);
  return rows;
}
function tableRefs(text, separator) {
  const rows = parseTable(text,separator).filter(row => row.some(v=>v.trim()));
  if (!rows.length) return [];
  const headers = rows[0].map(s => keys[normal(s).replaceAll(' ','')]);
  const hasHeader = headers.includes('title') || headers.includes('sourceId');
  const names = hasHeader ? headers : columns;
  return (hasHeader ? rows.slice(1) : rows).map(row => {
    const ref = {};
    row.forEach((value,i) => { if (names[i]) ref[names[i]]=value.trim().replace(/^'(?=[=+@-])/, ''); });
    return ref;
  });
}
function appRef(line) {
  let url; try { url = new URL(line); } catch { return null; }
  if (!apps.has(url.origin) || url.username || url.password) return null;
  const sourceId = url.searchParams.get('song');
  return sourceId ? { sourceId, version:url.searchParams.get('version') || '', exactVersion:true } : null;
}
function lineRefs(text, isM3u) {
  const refs = []; let description = null, wrldRef = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue;
    if (isM3u && line.startsWith('#WRLD-TRACK:')) {
      try { const ref=JSON.parse(line.slice('#WRLD-TRACK:'.length));wrldRef = ref && typeof ref.title === 'string' ? ref : null; } catch { wrldRef=null; }
      continue;
    }
    if (isM3u && /^#EXTINF:/i.test(line)) {description=line.slice(line.indexOf(',')+1).trim();continue;}
    if (line.startsWith('#')) continue;
    let ref=appRef(line);
    if (!ref && isM3u) {
      const filename=line.split(/[\\/]/).at(-1).replace(/[?#].*$/,'').replace(/\.(mp3|m4a|flac|ogg|opus|wav|aac|aiff?)$/i,'');
      let title=description || filename;
      try {title=decodeURIComponent(title);}catch{}
      ref={title};
    }
    if (!ref) ref={title:line.replace(/^\d+[.)]\s+/,'')};
    refs.push(wrldRef || ref); description=null; wrldRef=null;
  }
  return refs;
}
export function readPlaylistFile(text, name='Pasted playlist.txt') {
  text=String(text).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if (new TextEncoder().encode(text).length > 4*1024*1024) throw Error('Choose up to 4 MB of playlist metadata.');
  const ext=name.split('.').pop().toLowerCase(); let title=name.replace(/\.[^.]+$/,''), refs;
  if (ext==='json' || text.startsWith('{')) {
    const data=JSON.parse(text);
    if (data?.format!=='wrld-archives-playlist' || data.version!==1 || !Array.isArray(data.tracks)) throw Error('Choose a WRLD Archives playlist JSON file.');
    title=data.name || title; refs=data.tracks;
  } else if (['m3u','m3u8'].includes(ext) || text.startsWith('#EXTM3U')) refs=lineRefs(text,true);
  else if (ext==='tsv' || text.split('\n')[0].includes('\t')) refs=tableRefs(text,'\t');
  else if (ext==='csv' || /^"?(?:title|track name|track|song|sourceid)"?,/i.test(text)) refs=tableRefs(text,',');
  else refs=lineRefs(text,false);
  if (!refs.length || refs.length>MAX_TRACKS) throw Error('Choose a tracklist with 1–5,000 entries.');
  return {name:String(title).trim().slice(0,80), refs};
}
function safeCell(value) {
  let text=String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function writePlaylistFile(name,refs,format,cloudUrlFor=()=> '') {
  if (format==='csv' || format==='tsv') {
    const sep=format==='csv'?',':'\t';
    return [columns.join(sep),...refs.map(playlistTrackRef).map(ref=>columns.map(k=>safeCell(ref[k])).join(sep))].join('\r\n')+'\r\n';
  }
  if (format==='m3u8') {
    const lines=['#EXTM3U'];
    for(const ref of refs){
      const url=cloudUrlFor(ref);
      if(!url)continue;
      lines.push('#WRLD-TRACK:'+JSON.stringify(playlistTrackRef(ref)), '#EXTINF:-1,'+[playlistTrackRef(ref).artist,ref.title,ref.version].filter(Boolean).join(' - ').replace(/[\r\n]/g,' '),url);
    }
    if(lines.length===1)throw Error('M3U8 needs at least one track with public cloud audio. Use CSV or TSV to export this full tracklist.');
    return lines.join('\n')+'\n';
  }
  return JSON.stringify({format:'wrld-archives-playlist',version:1,name,tracks:refs.map(playlistTrackRef)},null,2);
}
export function trackPageUrl(track,cloud,base='https://wrld-archives.pages.dev/') {
  const url=new URL(base);url.search='';url.hash='';
  if(cloud?.catalogId && cloud.etag){url.searchParams.set('recording',cloud.catalogId);url.searchParams.set('revision',cloud.etag);}
  if(track?.sourceId){url.searchParams.set('song',track.sourceId);url.searchParams.set('version',track.version || titleVersion(track.title).version || '');}
  return url.search ? url.href : '';
}
