import pages from './public-lyric-pages-data.mjs';

const byFingerprint = new Map(pages.map(([fingerprint, , id]) => [fingerprint, id]));
const byEtagAndSize = new Map(pages.map(([, legacy, id]) => [legacy, id]));

export function externalRecordingLyricsPage({ etag, size, fingerprint } = {}) {
  const md5 = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
  let id;
  if (/^[0-9a-f]{32}$/.test(md5)) {
    id = byEtagAndSize.get(md5 + ':' + size);
    if (fingerprint && byFingerprint.get(fingerprint) !== id) return '';
  } else {
    id = byFingerprint.get(fingerprint);
  }
  return id ? 'https://juicewrld.io/song/' + encodeURIComponent(id) : '';
}
