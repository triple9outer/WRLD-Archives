import matches from './cloud-listening-data.mjs';
import { cloudOriginalLrcMatch, indexCloudRecordingRows } from './cloud-original-lrc.mjs';

const matchAudio = indexCloudRecordingRows(matches);
export function cloudListeningEdition(item) {
  return cloudOriginalLrcMatch(item)?.id ?? matchAudio(item)?.[2] ?? null;
}
