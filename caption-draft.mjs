const maxAudioBytes = 128 * 1024 * 1024;
const maxDuration = 20 * 60;

function lrcStamp(seconds) {
  const time = Math.round(seconds * 100);
  return '[' + String(Math.floor(time / 6000)).padStart(2, '0') + ':' +
    String(Math.floor(time / 100) % 60).padStart(2, '0') + '.' + String(time % 100).padStart(2, '0') + ']';
}

const wordsIn = line => line.normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || [];

// A lyric onset needs an observed first word. A chunk containing several words
// has no individual word onsets and cannot be used to time an authored line.
export function alignLyricsToWords(original, chunks, duration) {
  if (original.length > 100000 || chunks.length > 20000) throw Error('Too many words for automatic timing.');
  const lines = original.split(/\r\n|[\r\n]/);
  const tokens = lines.map(line => /^\s*\[[^\]]+\]\s*$/.test(line) ? [] : wordsIn(line));
  const signature = tokens.map(row => row.join(' '));
  const remaining = new Map();
  for (const key of signature) remaining.set(key, (remaining.get(key) || 0) + 1);
  const words = [], positions = new Map();
  let last = -1;
  for (const chunk of chunks) {
    const stamp = chunk.timestamp?.[0], parts = wordsIn(String(chunk.text || ''));
    if (!Number.isFinite(stamp) || stamp < 0 || stamp >= duration || stamp < last || parts.length !== 1) continue;
    const key = parts[0];
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key).push(words.length);
    words.push({ key, stamp });
    last = stamp;
  }
  const ambiguousAt = new Map();
  let cursor = 0, matched = 0, lastLineTime = -1, comparisons = 0;
  const output = lines.map((line, lineIndex) => {
    const row = tokens[lineIndex], key = signature[lineIndex], repetitions = remaining.get(key);
    remaining.set(key, repetitions - 1);
    if (row.length < 2 || row.length > 64 || ambiguousAt.get(key) === cursor) return line;
    const candidates = [];
    for (const start of positions.get(row[0]) || []) {
      if (start < cursor) continue;
      comparisons += row.length;
      if (comparisons > 1500000) throw Error('This recording has too many repeated words for reliable automatic timing. Use manual line timing instead.');
      let end = start, hits = 1;
      for (const token of row.slice(1)) {
        // Allow an inserted recognition token or a single omitted lyric word.
        const near = [end + 1, end + 2].find(i => words[i]?.key === token);
        if (near !== undefined && words[near].stamp - words[end].stamp <= 3) { hits++; end = near; }
      }
      if (hits < Math.max(2, Math.ceil(row.length * .8)) || words[end].key !== row.at(-1) || hits / (end - start + 1) < .75) continue;
      candidates.push({ start, end, score: hits / row.length + hits / (end - start + 1) });
    }
    if (!candidates.length) return line;
    const best = Math.max(...candidates.map(item => item.score));
    const strong = candidates.filter(item => item.score >= best - .08);
    // Extra occurrences make a line's identity ambiguous. Repeated authored
    // chorus lines require enough observations to assign each in order.
    if (strong.length !== repetitions) { ambiguousAt.set(key,cursor); return line; }
    const pick = strong[0];
    const centiseconds = Math.round(words[pick.start].stamp * 100);
    if (centiseconds <= lastLineTime) return line;
    lastLineTime = centiseconds;
    cursor = pick.end + 1; matched++;
    return lrcStamp(words[pick.start].stamp) + line;
  });
  return { text: output.join('\n'), matched, total: tokens.filter(row => row.length).length };
}

export function captionsToLrc(chunks, duration) {
  let last = -1;
  const lines = [];
  for (const chunk of chunks) {
    const start = chunk.timestamp?.[0];
    if (!Number.isFinite(start) || start < 0 || start >= duration) continue;
    const time = Math.round(start * 100);
    const line = String(chunk.text || '').replace(/\s+/g, ' ').trim();
    if (!line || time < last) continue;
    if (time === last) { lines[lines.length - 1] += ' ' + line; continue; }
    lines.push(lrcStamp(start) + line);
    last = time;
  }
  return lines.join('\n');
}

export async function generateCaptionDraft(source, { signal, status, origin, duration, size, originalLyrics = '', onTiming }) {
  if (duration > maxDuration || Number(size || source?.size) > maxAudioBytes)
    throw Error('This recording is too large for on-device captions. You can import a lyric file instead.');
  const OfflineContext = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!OfflineContext || !globalThis.Worker) throw Error('This browser cannot run on-device captions.');
  status('Preparing audio on this device…');
  let buffer;
  if (source instanceof Blob) buffer = await source.arrayBuffer();
  else {
    if (!(source instanceof URL) || source.origin !== origin || !source.pathname.endsWith('/api/cloud-audio') || !source.searchParams.get('id')) throw Error('Start a local or Cloud audio recording first.');
    const res = await fetch(source, { credentials: 'omit', redirect: 'error', signal });
    if (!res.ok) throw Error('The cloud recording could not be downloaded.');
    const bytes = Number(res.headers.get('content-length'));
    if (!bytes || bytes > maxAudioBytes) { await res.body?.cancel(); throw Error('This recording is too large for on-device captions.'); }
    buffer = await res.arrayBuffer();
  }
  signal.throwIfAborted();
  const audio = await new OfflineContext(1, 1, 16000).decodeAudioData(buffer);
  if (audio.duration > maxDuration) throw Error('On-device captions support recordings up to 20 minutes.');
  const samples = new Float32Array(audio.length);
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const channel = audio.getChannelData(i);
    for (let j = 0; j < channel.length; j++) samples[j] += channel[j] / audio.numberOfChannels;
  }
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./caption-draft-worker.mjs', import.meta.url), { type: 'module' });
    const finish = (fn, value) => {
      signal.removeEventListener('abort', abort);
      worker.terminate();
      fn(value);
    };
    const abort = () => finish(reject, signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => finish(reject, Error('The caption engine could not start. Check your connection and available memory.'));
    worker.onmessage = ({ data }) => {
      if (data.state === 'transcribing') status('Listening to this recording on your device…');
      if (data.state === 'error') finish(reject, Error(data.message));
      if (data.state === 'complete') {
        if (originalLyrics) {
          try {
            const timing = alignLyricsToWords(originalLyrics, data.chunks, audio.duration);
            if (!timing.matched) throw Error('No lines could be confidently matched to the recording. Your original lyrics are still available.');
            onTiming?.(timing);
            finish(resolve, timing.text);
          } catch (error) { finish(reject, error); }
          return;
        }
        const text = captionsToLrc(data.chunks, audio.duration);
        if (text) finish(resolve, text);
        else finish(reject, Error('No words were recognized in this recording.'));
      }
    };
    status('Loading the speech model. The first use downloads the model to this device…');
    worker.postMessage({samples, wordTimestamps: !!originalLyrics}, [samples.buffer]);
  });
}
