import sourceIds from './juicewrldio-lrc-index.mjs';
import { parseTimedLyrics } from './lyrics-timing.mjs';

const available = new Set(sourceIds);
const providerPage = /^https:\/\/juicewrld\.io\/song\/([a-z0-9_-]+)$/;
const providerFile = /^https:\/\/juicewrld\.io\/api\/v1\/songs\/([a-z0-9_-]+)\/lyrics\?format=lrc$/;

export function sourceLrcId(page) {
  const id = providerPage.exec(page || '')?.[1];
  return available.has(id) ? id : '';
}

export function sourceLrcUrl(source) {
  const id = !source?.textOnly && sourceLrcId(source?.page);
  return id ? 'https://juicewrld.io/api/v1/songs/'+id+'/lyrics?format=lrc' : '';
}

export async function readSourceLrcAttachment(source,signal,fetchImpl=fetch) {
  const id=sourceLrcId(source?.page);
  if (!id || signal?.aborted) return null;
  try {
    const response=await fetchImpl(sourceLrcUrl({page:source.page}),{
      signal,credentials:'omit',referrerPolicy:'no-referrer',headers:{accept:'text/plain'}
    });
    if (!response.ok || /text\/html/i.test(response.headers.get('content-type') || '')) return null;
    const raw=await response.text(), cues=parseTimedLyrics(raw);
    if (signal?.aborted || !cues.length) return null;
    const plain=cues.map(cue=>cue.text).filter(Boolean).join('\n');
    return {text:source.textOnly ? plain : raw,plain,page:source.page,timed:!source.textOnly,
      readOnly:true,source:'JuiceWRLD.io · attached .lrc'};
  } catch { return null; }
}

// null means an ordinary personal filename. An empty string means an unknown
// source ID: never fall back to a similar title for a source-labelled file.
export function importedSourceId(filename) {
  const match = / -- ([^/\\]+)\.lrc$/i.exec(filename);
  if (!match) return null;
  return available.has(match[1]) ? match[1] : '';
}

export function setSourceLrcLink(link,source,title) {
  const href = sourceLrcUrl(source);
  link.hidden = !href;
  delete link.dataset.direct;
  link.textContent = 'Download original .lrc from JuiceWRLD.io';
  if (href) {
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.dataset.sourceLrc = title || '';
  } else {
    link.removeAttribute('href');
    delete link.dataset.sourceLrc;
  }
}

export function sourceLrcFilename(title,id) {
  const suffix=' -- '+id+'.lrc', encoder=new TextEncoder();
  const clean=String(title || 'Song').normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'');
  let label='',remaining=235-encoder.encode(suffix).length;
  for (const char of clean) {
    const bytes=encoder.encode(char).length;
    if (bytes>remaining) break;
    label+=char;remaining-=bytes;
  }
  return (label || 'Song')+suffix;
}

export async function downloadSourceLrc(link) {
  const href = link.href, id = providerFile.exec(href)?.[1];
  if (!available.has(id)) return;
  const filename = sourceLrcFilename(link.dataset.sourceLrc,id);
  try {
    const response = await fetch(href,{credentials:'omit',referrerPolicy:'no-referrer',headers:{accept:'text/plain'}});
    if (!response.ok) throw Error('Source file unavailable');
    const file = await response.blob();
    if (!parseTimedLyrics(await file.text()).length) throw Error('No timestamps in source file');
    const objectUrl = URL.createObjectURL(file), save = document.createElement('a');
    save.href=objectUrl;save.download=filename;
    document.body.append(save);save.click();save.remove();
    setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
  } catch {
    if (link.href===href) {
      link.dataset.direct='true';
      link.textContent='Open original .lrc on JuiceWRLD.io';
    }
  }
}
