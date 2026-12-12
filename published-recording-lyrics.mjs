import records from './published-recording-lyrics-data.mjs';

const byFingerprint = new Map();
const byEtagAndSize = new Map();
for (const [fingerprint, legacy, kind] of records) {
  byFingerprint.set(fingerprint, kind);
  byEtagAndSize.set(legacy, kind);
}

/** An empty result means these bytes have no previously verified embedded lyric tag. */
export function publicRecordingLyricsKind({ fingerprint, catalogId, etag, size } = {}) {
  const md5 = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
  if (/^[0-9a-f]{32}$/.test(md5)) {
    if (!Number.isSafeInteger(size) || size <= 0) return '';
    const legacyKind = byEtagAndSize.get(md5 + ':' + size) || '';
    return fingerprint && byFingerprint.get(fingerprint) !== legacyKind ? '' : legacyKind;
  }
  if (fingerprint) return byFingerprint.get(fingerprint) || '';
  // An R2 object may have been replaced under its old file ID. Only trust the ID
  // alone when the caller has no object metadata (e.g. a local fingerprint URI).
  if (etag || size != null) return '';
  const idHash = /^file-([0-9a-f]{64})$/.exec(catalogId || '')?.[1];
  return byFingerprint.get(idHash) || '';
}
