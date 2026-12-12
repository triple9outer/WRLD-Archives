import { paths, recordings, legacy, embedded, credits } from './published-artwork-data.mjs';

function publicUrl(index) {
  return Number.isInteger(index) ? new URL(paths[index], 'https://wrld-archives.pages.dev/').href : '';
}

export function publishedRecordingCover({ fingerprint, catalogId, etag, size }) {
  // Original uploads used a catalog ID and a single-part R2 ETag. A replaced
  // recording conserves its catalog ID but gets a new ETag and byte length.
  const idHash = /^file-([0-9a-f]{64})$/.exec(catalogId || '')?.[1];
  const digest = fingerprint || idHash;
  if (digest && /^[0-9a-f]{64}$/.test(digest)) return publicUrl(recordings[digest]);
  const md5 = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
  return /^[0-9a-f]{32}$/.test(md5) ? publicUrl(legacy[md5 + ':' + size]) : '';
}

export function publishedEmbeddedArtwork(sha256) {
  return publicUrl(embedded[sha256]);
}

export function publishedCoverCredit(coverUrl) {
  return Object.hasOwn(credits, coverUrl) ? credits[coverUrl] : null;
}
