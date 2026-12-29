import { fileRevision } from './listening-resume.mjs';

const fingerprintPattern = /^[a-f0-9]{64}$/;
const storageKey = track => track.audioKey || track.id;

// Public items provide the edition and cover. The only local data retained here
// is the file's revision and digest; opening the archive never prompts for drive access.
export function createDriveCoverLookup(readAudio, fingerprintAudioBlob) {
  let bySize = new Map();
  const cache = new Map();
  const pending = new Map();
  const waiting = [];
  let active = 0;

  function setItems(items) {
    const next = new Map();
    for (const item of items || []) {
      const hash = item.coverFingerprint || item.fingerprint;
      const size = Number(item.size);
      if (!item.coverEditionId || !item.coverUrl || !fingerprintPattern.test(hash || '') ||
          !Number.isSafeInteger(size) || size <= 0) continue;
      if (!next.has(size)) next.set(size, new Map());
      const hashes = next.get(size);
      const prior = hashes.get(hash);
      // The same bytes cannot establish which edition to show if the public
      // index offers conflicting attributions for them.
      if (prior === null || (prior && (prior.coverEditionId !== item.coverEditionId || prior.coverUrl !== item.coverUrl))) {
        hashes.set(hash, null);
      } else hashes.set(hash, item);
    }
    bySize = next;
  }

  function peek(track) {
    if (!track?.hasAudio || track.status !== 'local') return null;
    const entry = cache.get(track.id);
    if (!entry || entry.storage !== storageKey(track)) return null;
    return bySize.get(entry.size)?.get(entry.hash) || null;
  }

  function invalidate(id) {
    for (const [trackId, state] of cache) if (trackId === id || state.storage === id) cache.delete(trackId);
    for (const [trackId, task] of pending) if (trackId === id || task.storage === id) pending.delete(trackId);
  }

  async function resolveTask(task) {
    const {track, storage} = task;
    const current = () => pending.get(track.id) === task && storageKey(track) === storage && track.hasAudio;
    if (!current()) return null;
    const file = await readAudio(track.id, false);
    if (!current()) return null;
    if (!file || !bySize.has(file.size)) {
      cache.delete(track.id);
      return null;
    }
    const revision = fileRevision(file);
    const previous = cache.get(track.id);
    if (!previous || previous.storage !== storage || previous.revision !== revision) {
      cache.delete(track.id);
      const hash = await fingerprintAudioBlob(file);
      if (!current()) return null;
      cache.set(track.id, {storage, revision, size:file.size, hash});
    }
    return peek(track);
  }

  async function run(task) {
    let result = null;
    try { result = await resolveTask(task); }
    catch { if (pending.get(task.track.id) === task) cache.delete(task.track.id); }
    finally {
      if (pending.get(task.track.id) === task) pending.delete(task.track.id);
      active--;
      task.finish(result);
      drain();
    }
  }

  function drain() {
    while (active < 2 && waiting.length) {
      active++;
      void run(waiting.shift());
    }
  }

  function lookup(track) {
    if (!track?.id || track.status !== 'local' || !track.hasAudio || !bySize.size) return Promise.resolve(null);
    const storage = storageKey(track);
    const existing = pending.get(track.id);
    if (existing?.storage === storage) return existing.promise;
    let finish;
    const promise = new Promise(resolve => {finish = resolve;});
    const task = {track, storage, promise, finish};
    pending.set(track.id, task);
    waiting.push(task);
    drain();
    return promise;
  }

  return {setItems, peek, lookup, invalidate};
}
