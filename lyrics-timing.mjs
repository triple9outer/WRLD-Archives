const timestamp = /^\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]\s*/;
const wordTimestamp = /<\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?>/g;
const metadata = /^\[(ar|al|ti|au|by|re|ve|length|offset|la|language|tool|id|encoding):([^\]]*)\]\s*/i;

function readLyrics(text) {
  const lines = [];
  let offset = 0;
  for (const raw of String(text ?? '').split(/\r\n|[\r\n]/)) {
    let value = raw.trim();
    const times = [];
    while (value.startsWith('[')) {
      const stamp = timestamp.exec(value);
      if (stamp) {
        const milliseconds = (Number(stamp[1]) * 60 + Number(stamp[2])) * 1000
          + Number((stamp[3] || '').padEnd(3, '0'));
        times.push(milliseconds);
        value = value.slice(stamp[0].length);
        continue;
      }
      const tag = metadata.exec(value);
      if (!tag) break;
      if (tag[1].toLowerCase() === 'offset' && /^[+-]?\d+$/.test(tag[2].trim())) {
        const adjustment = Number(tag[2]);
        if (Number.isSafeInteger(adjustment)) offset = adjustment;
      }
      value = value.slice(tag[0].length);
    }
    const line = value.replace(wordTimestamp, '').trim();
    if (times.length || line) lines.push({ times, text: line });
  }
  return { lines, offset };
}

function cuesInOrder(lines, offset) {
  const cues = lines.flatMap(row => row.times.map(stamp => ({ time: (stamp - offset) / 1000, text: row.text })));
  // Sort before clamping so the last elapsed lyric wins when an offset moves several cues before zero.
  cues.sort((a, b) => a.time - b.time);
  for (const cue of cues) cue.time = Math.max(0, cue.time);
  return cues;
}

export function parseTimedLyrics(text) {
  const { lines, offset } = readLyrics(text);
  const cues = cuesInOrder(lines, offset);
  return cues.some(cue => cue.text) ? cues : [];
}

export function lyricLinesForTiming(text) {
  const { lines, offset } = readLyrics(text);
  if (lines.every(row => row.times.length)) {
    return cuesInOrder(lines, offset).map(row => row.text).filter(Boolean);
  }
  return lines.map(row => row.text).filter(Boolean);
}
