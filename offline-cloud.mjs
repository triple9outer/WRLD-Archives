// Use separate keys in the existing device audio store. Listing saves reads metadata only.
const META = 'offline-cloud:meta:', AUDIO = 'offline-cloud:audio:', ACCESS = 'offline-cloud:public-index';
const metaRange = () => IDBKeyRange.bound(META, META + '\uffff');
const valid = item => !!item?.catalogId && !!item.etag && Number.isSafeInteger(item.size) && item.size > 0;
export const sameRecording = (a, b) => valid(a) && valid(b) && a.catalogId === b.catalogId && a.etag === b.etag && a.size === b.size;
const lyricVersion = item => item?.publicLyricsKind ? item.publicLyricsRevision || item.publicLyricsKind : '';
const sameLyrics = (a, b) => lyricVersion(a) === lyricVersion(b);
const sameOriginal = (a,b) => (a?.originalLrcId || '') === (b?.originalLrcId || '') &&
  (a?.originalLrcSha256 || '') === (b?.originalLrcSha256 || '');
export const savedOriginalFor = (record,item) => sameRecording(record?.item,item) && item.originalLrcId &&
  sameOriginal(record.item,item) && record.originalLrc?.id === item.originalLrcId &&
  record.originalLrc.sha256 === item.originalLrcSha256 ? record.originalLrc : null;
export function offlinePlan(items, saved) {
  const pending = [], seen = new Set();
  let bytes = 0;
  for (const item of items) {
    if (!valid(item) || seen.has(item.catalogId)) continue;
    seen.add(item.catalogId);
    const record = saved.get(item.catalogId);
    const needAudio = !sameRecording(record?.item, item);
    if (!needAudio && (!item.publicLyricsKind || (record.lyrics && sameLyrics(record.item, item))) &&
        (!item.originalLrcId || savedOriginalFor(record,item))) continue;
    pending.push({item, needAudio});
    if (needAudio) bytes += item.size;
  }
  return {pending, bytes};
}
export function formatOfflineBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  const power = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (bytes / 1024 ** power).toLocaleString(undefined,{maximumFractionDigits:1}) + ' ' + ['B','KiB','MiB','GiB'][power];
}
export function availableOfflineBytes(estimate) {
  return Number.isFinite(estimate?.quota) && Number.isFinite(estimate?.usage) ?
    Math.max(0, estimate.quota - estimate.usage) : null;
}
function request(pending) {
  return new Promise((resolve,reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}
function complete(tx) {
  return new Promise((resolve,reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Could not update saved recordings.'));
    tx.onerror = () => reject(tx.error);
  });
}
export function offlineCloudStore(dbReady) {
  const store = async () => (await dbReady).transaction('files').objectStore('files');
  async function update(fn) {
    const tx = (await dbReady).transaction('files','readwrite'), table = tx.objectStore('files');
    const done = complete(tx);
    try { await fn(table); }
    catch (e) { try {tx.abort()} catch {} await done.catch(()=>{}); throw e; }
    await done;
  }
  function erase(table,id) { table.delete(META + id); table.delete(AUDIO + id); }
  return {
    async list() {return new Map((await request((await store()).getAll(metaRange()))).map(record => [record.item.catalogId,record]));},
    async getBlob(item) {
      if (!valid(item)) return null;
      const table = await store();
      const meta = await request(table.get(META + item.catalogId));
      if (!sameRecording(meta?.item,item)) return null;
      return await request(table.get(AUDIO + item.catalogId)) || null;
    },
    async reconcile(items) {
      const publicIndex = Object.fromEntries(items.filter(valid).map(item=>[item.catalogId,{
        catalogId:item.catalogId, etag:item.etag, size:item.size, publicLyricsKind:item.publicLyricsKind || '',
        publicLyricsRevision:item.publicLyricsRevision || '', originalLrcId:item.originalLrcId,
        originalLrcSha256:item.originalLrcSha256
      }]));
      const current = new Map(items.map(item => [item.catalogId,item]));
      await update(async table => {
        table.put(publicIndex, ACCESS);
        const records = await request(table.getAll(metaRange()));
        for (const record of records) {
          const item = current.get(record.item.catalogId);
          if (!sameRecording(record.item,item)) erase(table, record.item.catalogId);
          else table.put({item,lyrics:sameLyrics(record.item,item) && item.publicLyricsKind ? record.lyrics : null,
            originalLrc:savedOriginalFor(record,item)}, META + item.catalogId);
        }
      });
    },
    async save(item, blob, lyrics, signal, originalLrc=null) {
      await update(async table => {
        const access = await request(table.get(ACCESS));
        const current = access?.[item.catalogId];
        if (!sameRecording(current,item) || !sameLyrics(current,item) || !sameOriginal(current,item)) throw Error('This recording changed. Refresh the library and try again.');
        const prior = await request(table.get(META + item.catalogId));
        signal?.throwIfAborted();
        if (blob) {
          if (blob.size !== item.size) throw Error('Incomplete recording. Retry the download.');
          table.put(blob, AUDIO + item.catalogId);
        } else if (!sameRecording(prior?.item,item)) throw Error('The saved recording changed. Try again.');
        if (item.originalLrcId && (originalLrc?.id !== item.originalLrcId || originalLrc?.sha256 !== item.originalLrcSha256)) throw Error('The attached lyric file changed. Try again.');
        table.put({item,lyrics,originalLrc}, META + item.catalogId);
      });
    },
    async remove(id) { await update(table=>erase(table,id)); },
    async clear() {
      await update(async table => {
        for (const key of await request(table.getAllKeys(metaRange()))) erase(table,key.slice(META.length));
      });
    }
  };
}
export async function fetchOriginalLrc(endpoint,item,signal,fetcher=fetch) {
  if (!item?.originalLrcId) return null;
  const url=new URL(endpoint);
  url.searchParams.set('originalLrc',item.catalogId);
  url.searchParams.set('audioEtag',item.etag);
  const response=await fetcher(url,{signal,cache:'no-store',credentials:'omit'});
  if (response.status!==200) throw Error('The attached lyric file could not be downloaded.');
  const bytes=await response.arrayBuffer();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if (sha256!==item.originalLrcSha256) throw Error('The attached lyric file changed. Refresh and retry.');
  return {id:item.originalLrcId,sha256,text:new TextDecoder().decode(bytes)};
}
export async function fetchOfflineRecording(endpoint, item, needAudio, signal, fetcher=fetch) {
  const options = {signal, cache:'no-store', credentials:'omit'};
  const urlFor = field => {
    const url = new URL(endpoint);
    url.searchParams.set(field,item.catalogId);url.searchParams.set('audioEtag',item.etag);
    return url;
  };
  let blob = null, lyrics = null;
  // Read small captions first. A partial or failed transfer never commits an incomplete save.
  if (item.publicLyricsKind) {
    const response = await fetcher(urlFor('lyrics'),options);
    if (!response.ok) throw Error('Published lyrics changed or could not be downloaded. Refresh and retry.');
    const data = await response.json();
    if (!['lrc','txt'].includes(data.format) || typeof data.text !== 'string' || !data.text.trim() ||
        (item.publicLyricsRevision && data.revision !== item.publicLyricsRevision))
      throw Error('Published lyrics changed. Refresh and retry.');
    lyrics = {format:data.format,text:data.text,provenance:data.provenance || ''};
  }
  const originalLrc=await fetchOriginalLrc(endpoint,item,signal,fetcher);
  if (needAudio) {
    const response = await fetcher(urlFor('id'),options);
    const etag = response.headers.get('etag');
    if (response.status !== 200 || (etag && etag !== item.etag)) throw Error('The full recording is unavailable. Refresh and retry.');
    blob = await response.blob();
    if (blob.size !== item.size) throw Error('Incomplete recording. Retry the download.');
  }
  signal?.throwIfAborted();
  return {blob,lyrics,originalLrc};
}
