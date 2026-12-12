import pages from './public-lyric-pages-data.mjs';
import { nativeLyricsPage } from './native-lyrics.mjs';

const byFingerprint = new Map(pages.map(row => [row[0], row]));
const byEtagAndSize = new Map(pages.map(row => [row[1], row]));

export function externalRecordingLyricsSource({ etag, size, fingerprint } = {}) {
  const md5 = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
  let row;
  if (/^[0-9a-f]{32}$/.test(md5)) {
    row = byEtagAndSize.get(md5 + ':' + size);
    if (fingerprint && byFingerprint.get(fingerprint) !== row) return null;
  } else {
    row = byFingerprint.get(fingerprint);
  }
  if (!row) return null;
  const [, , id, provider = 'juicewrld.io', timing] = row;
  let page = '';
  if (provider === 'juicewrldapi') page = nativeLyricsPage(id);
  if (provider === 'lrclib' && /^[1-9]\d*$/.test(id)) page = 'https://lrclib.net/tracks/' + id;
  if (provider === 'juicewrld.io' && /^[\w-]+$/.test(id)) page = 'https://juicewrld.io/song/' + id;
  return page ? {page, textOnly:timing === 'text-only'} : null;
}

export function externalRecordingLyricsPage(item) {
  return externalRecordingLyricsSource(item)?.page || '';
}
