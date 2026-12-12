const descriptions = {
  timed: 'Synced lyrics',
  plain: 'Plain lyrics',
  missing: 'No known in-app lyrics'
};

export function cloudLyricsInfo(item) {
  const shared = item.publicLyricsKind, embedded = item.embeddedLyricsKind;
  const kind = [shared, embedded].includes('timed') ? 'timed' :
    [shared, embedded].includes('plain') ? 'plain' : 'missing';
  const source = shared === kind ? 'published' : embedded === kind ? 'in audio file' : '';
  return { kind, label: descriptions[kind] + (source ? ' · ' + source : '') };
}

function searchText(value) {
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function filterCloudAudio(items, search, kind) {
  const words = searchText(search).split(/\s+/).filter(Boolean);
  const counts = { all: 0, timed: 0, plain: 0, missing: 0 };
  const rows = [];
  for (const item of items) {
    const text = searchText([item.title, item.artist, item.version, item.album].filter(Boolean).join(' '));
    if (!words.every(word => text.includes(word))) continue;
    const info = cloudLyricsInfo(item);
    counts.all++;
    counts[info.kind]++;
    if (kind === 'all' || info.kind === kind) rows.push({ item, info });
  }
  return { rows, counts };
}
