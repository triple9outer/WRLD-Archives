import rows from './cloud-original-lrc-data.mjs';

const byFingerprint = new Map(rows.map(row => [row[0], row]));
const byEtagSize = new Map(rows.map(row => [row[1], row]));

export function cloudOriginalLrcMatch({ fingerprint, etag, size } = {}) {
  const hash = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
  const legacy = /^[a-f0-9]{32}$/.test(hash);
  const row = legacy ? byEtagSize.get(hash + ':' + size) : byFingerprint.get(fingerprint);
  if (!row || (fingerprint && byFingerprint.get(fingerprint) !== row)) return null;
  if (Number(row[1].split(':')[1]) !== Number(size)) return null;
  return { id: row[2], sha256: row[3], timingVerified: row[4] };
}
