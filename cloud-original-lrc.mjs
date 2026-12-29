import rows from './cloud-original-lrc-data.mjs';

export function indexCloudRecordingRows(rows) {
  const byFingerprint = new Map(rows.map(row => [row[0], row]));
  const byEtagSize = new Map(rows.map(row => [row[1], row]));
  return ({ fingerprint, etag, size } = {}) => {
    const hash = String(etag || '').replace(/^"|"$/g, '').toLowerCase();
    const legacy = /^[a-f0-9]{32}$/.test(hash);
    const row = legacy ? byEtagSize.get(hash + ':' + size) : byFingerprint.get(fingerprint);
    if (!row || (fingerprint && byFingerprint.get(fingerprint) !== row)) return null;
    if (Number(row[1].split(':')[1]) !== Number(size)) return null;
    return row;
  };
}

export const matchOriginalRecording = indexCloudRecordingRows(rows);
export function cloudOriginalLrcMatch(item) {
  const row = matchOriginalRecording(item);
  return row ? { id: row[2], sha256: row[3], timingVerified: row[4] } : null;
}
