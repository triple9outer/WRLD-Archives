const storageKey = 'wrld-listening-resume-v1';
const historyLimit = 20;

function sameSource(a, b) {
  return a.kind === b.kind && a.sourceId === b.sourceId && a.revision === b.revision &&
    (a.kind === 'cloud' || a.trackId === b.trackId);
}

function partial(position, duration) {
  return Number.isFinite(position) && Number.isFinite(duration) && position >= 1 && position < duration - 1;
}

function validEntry(entry) {
  return entry && ['cloud', 'file', 'url'].includes(entry.kind) &&
    typeof entry.trackId === 'string' && typeof entry.sourceId === 'string' && entry.sourceId &&
    typeof entry.revision === 'string' && partial(entry.position, entry.duration);
}

export function fileRevision(file) {
  return JSON.stringify([file.name || '', file.size, file.lastModified || 0, file.type || '']);
}

export function listeningResume(storage, onChange) {
  let entries = [];
  try {
    const data = JSON.parse(storage.getItem(storageKey));
    if (Array.isArray(data)) entries = data.filter(validEntry).slice(0, historyLimit);
  } catch {}
  let session = null;

  function save(next) {
    entries = next.slice(0, historyLimit);
    try { storage.setItem(storageKey, JSON.stringify(entries)); } catch {}
    onChange();
  }

  function forget(source) {
    const next = entries.filter(entry => !sameSource(entry, source));
    if (next.length !== entries.length) save(next);
  }

  function checkpoint(force = false) {
    if (!session?.started) return;
    const { media, source, url } = session;
    if (media.currentSrc !== url || media.src !== url || media.readyState < 1 || media.seeking) return;
    const position = media.currentTime, duration = media.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (media.ended || position >= duration - 1) { forget(source); return; }
    if (!partial(position, duration)) return;
    const previous = entries[0];
    if (previous && sameSource(previous, source) &&
        (previous.position === position || (!force && Math.abs(previous.position - position) < 5))) return;
    save([{ ...source, position, duration }, ...entries.filter(entry => !sameSource(entry, source))]);
  }

  function detach(completed = false) {
    if (!session) return;
    session.controller.abort();
    if (completed) forget(session.source);
    else checkpoint(true);
    session = null;
  }

  // A deck may be reused for several songs or replaced while metadata is loading.
  function attach(media, source, startAt = 0) {
    const url = media.src, controller = new AbortController();
    session = { media, source, url, controller, started: false };
    const listen = (event, handler) => media.addEventListener(event, handler, { signal: controller.signal });
    if (startAt > 0) {
      const seekAfterMetadata = () => {
        if (media.currentSrc !== url || media.src !== url || !Number.isFinite(media.duration)) return;
        media.removeEventListener('loadedmetadata',seekAfterMetadata);
        try { media.currentTime = Math.min(startAt, Math.max(0, media.duration - .05)); } catch {}
      };
      listen('loadedmetadata',seekAfterMetadata);
    }
    listen('playing', () => { if (media.currentSrc === url && media.src === url) session.started = true; });
    listen('timeupdate', () => checkpoint());
    for (const event of ['pause', 'seeked', 'ended']) listen(event, () => checkpoint(true));
  }

  return { entries: () => entries, attach, detach, checkpoint, forget };
}
