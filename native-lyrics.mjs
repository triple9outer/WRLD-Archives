import { parseTimedLyrics, lyricLinesForTiming } from './lyrics-timing.mjs';
import { timedIds, plainIds } from './native-lyrics-data.mjs';

const timed = new Set(timedIds), plain = new Set(plainIds);
const sourceBase = 'https://juicewrldapi.com/juicewrld/songs/';

export function nativeLyricsKind(track) {
  if (track?.source !== 'juicewrldapi' || !/^[1-9]\d*$/.test(track.sourceId)) return '';
  if (['timed','plain',''].includes(track.nativeLyricsKind)) return track.nativeLyricsKind;
  const id = Number(track.sourceId);
  return timed.has(id) ? 'timed' : plain.has(id) ? 'plain' : '';
}

export function nativeLyricsPage(id) {
  return /^[1-9]\d*$/.test(id) ? sourceBase + id + '/' : '';
}

export function usableSourceLyrics(synced, plainText) {
  const text = typeof synced === 'string' ? synced.trim() : '';
  const cues = parseTimedLyrics(text).filter(cue => /\p{L}/u.test(cue.text) && !/^\[.*\]$/.test(cue.text));
  const words = typeof plainText === 'string' ? plainText.trim() : '';
  const plain = words || lyricLinesForTiming(text).join('\n');
  if (!plain || /^(?:\[?instrumental\]?|lyrics unavailable|unknown|n\/a)$/i.test(plain)) return null;
  const hasTiming = cues.length > 1 && cues.at(-1).time > cues[0].time;
  return {text:hasTiming ? text : plain, plain, timed:hasTiming};
}

export async function readNativeLyrics(page, signal) {
  const id = /^https:\/\/juicewrldapi\.com\/juicewrld\/songs\/([1-9]\d*)\/$/.exec(page)?.[1];
  if (!id) return null;
  try {
    const response = await fetch(page, { signal, credentials:'omit', referrerPolicy:'no-referrer', headers:{accept:'application/json'} });
    if (!response.ok) return null;
    const song = await response.json();
    if (String(song.id) !== id) return null;
    const result = usableSourceLyrics(song.synced_lyrics, song.lyrics);
    return result && {...result, source:'JuiceWRLDAPI lyrics', page, readOnly:true};
  } catch { return null; }
}

export async function readLrclibLyrics(page, signal) {
  const id = /^https:\/\/lrclib\.net\/tracks\/([1-9]\d*)$/.exec(page)?.[1];
  if (!id) return null;
  try {
    const response = await fetch('https://lrclib.net/api/get/' + id, {
      signal, credentials:'omit', referrerPolicy:'no-referrer', headers:{accept:'application/json'}
    });
    if (!response.ok) return null;
    const song = await response.json();
    if (String(song.id) !== id || song.instrumental) return null;
    const result = usableSourceLyrics(song.syncedLyrics,song.plainLyrics);
    return result && {...result, source:'LRCLIB lyrics', page, readOnly:true};
  } catch { return null; }
}
