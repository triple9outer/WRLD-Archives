import matches from './cloud-listening-data.mjs';
import { LATEST_LEAKS } from './latest-leaks-config.mjs';
import { matchOriginalRecording, indexCloudRecordingRows } from './cloud-original-lrc.mjs';

const matchAudio = indexCloudRecordingRows(matches);
export function cloudListeningEdition(item) {
  return (matchOriginalRecording(item) || matchAudio(item))?.[2] ?? null;
}

export function cloudRecordingFingerprint(item) {
  return (matchOriginalRecording(item) || matchAudio(item))?.[0] || '';
}

const featuredTracks = new Map(LATEST_LEAKS.filter(entry => entry.nativeSourceId)
  .map(entry => [entry.editionId, entry]));

export function featuredCloudTrack(item) {
  const entry = featuredTracks.get(cloudListeningEdition(item));
  if (!entry || (item.sourceId && String(item.sourceId) !== entry.nativeSourceId)) return null;
  return entry;
}
