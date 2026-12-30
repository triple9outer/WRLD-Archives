import { parseAIFF, waveRange, waveStream, AIFF_HEADER_LIMIT } from '../../aiff-wave.mjs';
import { cloudRecordingRow, featuredCloudTrack } from '../../cloud-listening.mjs';
import { cloudOriginalLrcMatch } from '../../cloud-original-lrc.mjs';
import { exactEditionCover } from '../../exact-edition-covers.mjs';
import catalogPages from '../../catalog-lyric-pages-data.mjs';
import { editionIdentity } from '../../edition-identity.mjs';
import editions from '../../original-lrc-recordings.mjs';
import { publicRecordingLyricsKind } from '../../published-recording-lyrics.mjs';
import { AUDIO_PART_SIZE, MAX_RECORDING_SIZE } from '../../cloud-upload.mjs';
const MAX_UPLOAD_BYTES = 95 * 1024 * 1024;
const MAX_COVER_BYTES = 8 * 1024 * 1024;
const AUDIO_KEY_PREFIX = 'audio/';
const COVER_KEY_PREFIX = 'covers/';
const LYRICS_KEY_PREFIX = 'lyrics/';
const ORIGINAL_LRC_PREFIX = 'original-lrc/';
const MAX_LYRICS_BODY_BYTES = 128 * 1024;
const AUDIO_EXTENSIONS = /\.(mp3|m4a|mp4|flac|wav|aac|ogg|opus|aiff?|alac)$/i;
const COVER_EXTENSIONS = /\.(jpg|jpeg|png|webp|gif|avif)$/i;
const MIME_BY_EXTENSION = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', flac: 'audio/flac',
  wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
  aif: 'audio/aiff', aiff: 'audio/aiff', alac: 'audio/mp4'
};
const IMAGE_MIME_BY_EXTENSION = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif'
};
const IMAGE_MIME_TYPES = new Set(Object.values(IMAGE_MIME_BY_EXTENSION));

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders
    }
  });
}

function clean(value, limit = 180) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function safeId(value) {
  return String(value || '').trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 120);
}

function secureEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  return !origin || origin === url.origin;
}

function adminAuthorized(request, env) {
  const secret = env?.WRLD_CLOUD_ADMIN_TOKEN;
  const authorization = request.headers.get('Authorization') || '';
  return typeof secret === 'string' && secret.length >= 24 && secureEqual(authorization, `Bearer ${secret}`);
}

function parseRange(value, size) {
  if (!value) return null;
  const match = String(value).match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return false;
    end = Math.min(size - 1, end);
  }
  return { offset: start, length: end - start + 1, end };
}

let editionsById;
function documentedEdition(id) {
  // Build the fallback index only when a linked catalog page actually has art.
  if (!editionsById) editionsById = new Map(editions.map(row => [row[0],row]));
  return editionsById.get(id);
}

function recordingArtwork(item, featured, recording) {
  // A reviewed fingerprint or ETag+length identifies the bytes independently of
  // the uploaded filename. For older public files, require both a linked native
  // catalog ID and a matching title/take before looking up the gallery.
  let editionId = recording?.[2];
  let art = editionId && exactEditionCover(editionId);
  if (!editionId && Object.hasOwn(catalogPages,item.sourceId)) {
    const linkedId = catalogPages[item.sourceId];
    const cover = exactEditionCover(linkedId);
    const candidate = cover && documentedEdition(linkedId);
    if (candidate) {
      const [, title, version] = candidate;
      let exact = item.title === title && item.version === version;
      if (!exact) {
        const requested=editionIdentity(item), documented=editionIdentity({title,version});
        exact=requested.base===documented.base && requested.edition===documented.edition;
      }
      if (exact) { editionId=linkedId; art=cover; }
    }
  }
  return {
    coverUrl: featured?.cover ? new URL(featured.cover, 'https://wrld-archives.pages.dev/').href : art?.cover || '',
    coverEditionId: featured?.cover || art ? editionId : '',
    coverFingerprint: featured?.cover || art ? recording?.[0] || item.fingerprint : '',
    coverCredit: art?.coverCredit || '',
    coverSourceUrl: art?.url || ''
  };
}

function publicItem(object) {
  const metadata = object.customMetadata || {};
  if (metadata.visibility !== 'public' || metadata.rightsCleared !== 'true') return null;
  const catalogId = metadata.catalogId || object.key.slice(AUDIO_KEY_PREFIX.length);
  const identity = { catalogId, fingerprint: metadata.fingerprint, etag: object.httpEtag, size: object.size };
  const item = {
    catalogId,
    embeddedLyricsKind: publicRecordingLyricsKind(identity),
    publicLyricsKind: '',
    sourceId: metadata.sourceId || '',
    title: metadata.title || 'Untitled track',
    version: metadata.version || '',
    album: metadata.album || '',
    artist: metadata.artist || 'Juice WRLD',
    contentType: object.httpMetadata?.contentType || 'application/octet-stream',
    size: object.size,
    fingerprint: metadata.fingerprint || '',
    etag: object.httpEtag || ''
  };
  // These legacy uploads were cataloged under a different recording. Scope each
  // correction to its original object so future uploads keep their own metadata.
  const correction = recordingCorrections.get(catalogId);
  if (correction && correction.etag === item.etag && correction.size === item.size) {
    item.previousSourceId = correction.previousSourceId;
    item.sourceId = correction.sourceId;
    item.title = correction.title;
    item.version = correction.version;
    item.album = '';
  }
  const recording = cloudRecordingRow(item);
  const featured = featuredCloudTrack(item,recording?.[2] ?? null);
  if (featured) {
    item.sourceId = featured.nativeSourceId;
    if (featured.title) item.title = featured.title;
    if (featured.version) item.version = featured.version;
  }
  return Object.assign(item,recordingArtwork(item,featured,recording));
}

const recordingCorrections = new Map([
  ['94930', { etag: '"bc43f49b5655c3bd21920c00cce030af"', size: 5333323,
    previousSourceId: '94930', sourceId: '94205', title: 'My Fault </3', version: '' }],
  ['file-5457347ac4c6eedb91656b873923b9991b9923808bd51eab51c41e38ac148338',
    { etag: '"d25cddfe63370bf882a18e7697648615"', size: 6468554,
      previousSourceId: '94159', sourceId: '95090', title: 'Condone It', version: 'v1' }],
  ['file-6b084824f6a5cf58f50c64e31c3cf22ef8c6bb44cb38a704225c03db5f22fefb',
    { etag: '"3825aedc9e79d2174ba10f81fc4622cb"', size: 7573946,
      previousSourceId: '94133', sourceId: '95224', title: 'Rockstar In His Prime', version: 'v1' }]
]);

async function listPublicAudio(bucket, pageSize, cursor) {
  const items = [];
  do {
    const result = await bucket.list({prefix:AUDIO_KEY_PREFIX,limit:pageSize || 1000,
      include:['customMetadata','httpMetadata'],...(cursor ? {cursor} : {})});
    for (const object of result.objects) {
      const item = publicItem(object);
      if (item) items.push(item);
    }
    cursor = result.truncated ? result.cursor : undefined;
  } while (!pageSize && cursor);

  // A single known legacy duplicate can straddle an R2 page boundary.
  const duplicate = items.find(item => item.catalogId === '94930' && item.previousSourceId === '94930');
  const canonical = items.find(item => item.catalogId === '94205');
  if (duplicate || canonical) {
    const peer = async id => {
      if (!pageSize) return null;
      const object = await bucket.head(AUDIO_KEY_PREFIX+id);
      return object && publicItem(object);
    };
    const first = canonical || await peer('94205');
    const other = duplicate || await peer('94930');
    if (first && other?.previousSourceId === '94930' && first.etag === other.etag && first.size === other.size) {
      if (canonical) canonical.legacyRecordingIds = [other.catalogId];
      if (duplicate) items.splice(items.indexOf(duplicate), 1);
    }
  }
  if (items.length) {
    const recordings = new Map(items.map(item => [lyricsKey(item.catalogId, item.etag), item]));
    let lyricsCursor;
    do {
      const result = await bucket.list({ prefix: LYRICS_KEY_PREFIX, limit: 1000, include: ['customMetadata'], cursor: lyricsCursor });
      for (const object of result.objects) {
        const item = recordings.get(object.key);
        if (item && publicLyricsFormat(object, item.catalogId, item.etag)) {
          item.publicLyricsKind = object.customMetadata.format === 'lrc' ? 'timed' : 'plain';
          item.publicLyricsRevision = lyricRevision(object);
        }
      }
      lyricsCursor = result.truncated ? result.cursor : undefined;
    } while (lyricsCursor);

    const originalKeys = new Map();
    for (const item of items) {
      const match = cloudOriginalLrcMatch(item);
      if (match) originalKeys.set(originalLrcKey(item.catalogId, item.etag, match), {item,match});
    }
    let originalCursor;
    if (originalKeys.size) do {
      const result = await bucket.list({prefix:ORIGINAL_LRC_PREFIX,limit:1000,include:['customMetadata'],cursor:originalCursor});
      for (const stored of result.objects) {
        const entry = originalKeys.get(stored.key);
        if (entry && validOriginalLrc(stored,entry.item.catalogId,entry.item.etag,entry.match)) {
          entry.item.originalLrcId = entry.match.id;
          entry.item.originalLrcSha256 = entry.match.sha256;
          entry.item.originalLrcTiming = entry.match.timingVerified ? 'verified' : 'unverified';
        }
      }
      originalCursor = result.truncated ? result.cursor : undefined;
    } while (originalCursor);
  }
  return pageSize ? {items,nextCursor:cursor || null} : {items};
}

function lyricsKey(id, etag) {
  return LYRICS_KEY_PREFIX + id + '/' + encodeURIComponent(etag);
}

function lyricRevision(object) {
  return [object.httpEtag || object.etag || '', object.customMetadata.format, object.customMetadata.provenance || ''].join('|');
}

function publicLyricsFormat(object, id, etag) {
  const metadata = object?.customMetadata;
  if (!metadata || metadata.lyricsRightsConfirmed !== 'true' || metadata.catalogId !== id || metadata.audioEtag !== etag) return '';
  return metadata.format === 'txt' || metadata.format === 'lrc' ? metadata.format : '';
}

async function handleLyrics(request, env, url, writing = false) {
  const id = url.searchParams.get('lyrics');
  if (!id || id !== safeId(id)) return json({ error: 'A valid recording id is required.' }, 400);
  const bucket = env.AUDIO_BUCKET;
  const recording = await bucket.head(AUDIO_KEY_PREFIX + id);
  if (!recording?.httpEtag || recording.customMetadata?.visibility !== 'public' || recording.customMetadata?.rightsCleared !== 'true') {
    return json({ error: 'This recording is unavailable.' }, 404);
  }
  const etag = recording.httpEtag;
  const key = lyricsKey(id, etag);
  if (url.searchParams.has('audioEtag') && url.searchParams.get('audioEtag') !== etag) {
    return json({ error: 'The recording has changed.' }, 409);
  }
  if (writing) {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: 'Send lyrics as JSON.' }, 415);
    }
    if (Number(request.headers.get('content-length')) > MAX_LYRICS_BODY_BYTES) return json({ error: 'Lyrics exceed 128 KiB.' }, 413);
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'Lyrics are required.' }, 400);
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_LYRICS_BODY_BYTES) {
        await reader.cancel();
        return json({ error: 'Lyrics exceed 128 KiB.' }, 413);
      }
      chunks.push(value);
    }
    let payload;
    try { payload = JSON.parse(await new Blob(chunks).text()); }
    catch { return json({ error: 'The lyrics JSON could not be read.' }, 400); }
    if (payload?.lyricsRightsConfirmed !== 'yes') return json({ error: 'Confirm permission to publish the lyrics for this recording.' }, 400);
    if (payload.audioEtag !== etag) return json({ error: 'The recording changed. Refresh the catalog before publishing lyrics.' }, 409);
    if (typeof payload.text !== 'string' || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(payload.text)) {
      return json({ error: 'Use plain text or LRC lyrics.' }, 400);
    }
    const text = payload.text.replace(/\r\n?/g, '\n').trim();
    if (!text) return json({ error: 'Lyrics are empty.' }, 400);
    const format = text.split('\n').some(line => {
      const timestamps = line.trimStart().match(/^(?:\[\d+:[0-5]\d(?:[.:]\d{1,3})?\])+/);
      return timestamps && line.trimStart().slice(timestamps[0].length).trim().length > 0;
    }) ? 'lrc' : 'txt';
    const provenance = payload.provenance;
    if (provenance !== undefined && !['automatic-timing', 'automatic-transcription', 'embedded'].includes(provenance)) {
      return json({ error: 'Unrecognized lyric source.' }, 400);
    }
    await bucket.put(key, text, {
      httpMetadata: { contentType: 'text/plain; charset=utf-8' },
      customMetadata: { catalogId: id, audioEtag: etag, lyricsRightsConfirmed: 'true', format, ...(provenance ? { provenance } : {}) }
    });
    const current = await bucket.head(AUDIO_KEY_PREFIX + id);
    if (current?.httpEtag !== etag || current.customMetadata?.visibility !== 'public' || current.customMetadata?.rightsCleared !== 'true') {
      return json({ error: 'The recording changed while publishing. Refresh the catalog.' }, 409);
    }
    return json({ ok: true, format });
  }
  const headOnly = request.method === 'HEAD';
  const stored = headOnly ? await bucket.head(key) : await bucket.get(key);
  const format = publicLyricsFormat(stored, id, etag);
  if (!format) return json({ error: 'No lyrics have been published for this recording.' }, 404);
  if (headOnly) return new Response(null, { headers: json({}).headers });
  const provenance = stored.customMetadata.provenance;
  return json({ text: await new Response(stored.body).text(), format, revision: lyricRevision(stored), ...(provenance ? { provenance } : {}) });
}

function originalLrcKey(catalogId, etag, match) {
  return ORIGINAL_LRC_PREFIX + catalogId + '/' + encodeURIComponent(etag) + '/' + match.sha256;
}

function validOriginalLrc(object, catalogId, etag, match) {
  const meta = object?.customMetadata;
  return meta?.lyricsRightsConfirmed === 'true' && meta.catalogId === catalogId &&
    meta.audioEtag === etag && meta.sourceId === match.id && meta.sha256 === match.sha256;
}

async function handleOriginalLrc(request, env, url) {
  const id = url.searchParams.get('originalLrc');
  if (!id || id !== safeId(id)) return json({error:'A valid recording ID is required.'},400);
  const bucket = env.AUDIO_BUCKET;
  const audioKey = AUDIO_KEY_PREFIX + id;
  const recording = await bucket.head(audioKey);
  const item = recording && publicItem(recording);
  if (!item || item.catalogId !== id || !item.etag) return json({error:'This recording is unavailable.'},404);
  if (url.searchParams.get('audioEtag') !== item.etag) return json({error:'This request needs the current audio revision.'},409);
  const match = cloudOriginalLrcMatch(item);
  if (!match) return json({error:'No provider original was matched to this recording.'},404);
  const key = originalLrcKey(id,item.etag,match);
  if (request.method === 'PUT') {
    if (url.searchParams.get('sourceId') !== match.id || request.headers.get('X-WRLD-Lyrics-Rights') !== 'yes') {
      return json({error:'An exact source ID and confirmed lyric rights are required.'},400);
    }
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'text/plain') return json({error:'Send the original UTF-8 LRC file.'},415);
    if (Number(request.headers.get('content-length')) > MAX_LYRICS_BODY_BYTES) return json({error:'The file exceeds 128 KiB.'},413);
    const reader = request.body?.getReader();
    if (!reader) return json({error:'An original LRC file is required.'},400);
    const parts = [];
    let size = 0;
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_LYRICS_BODY_BYTES) { await reader.cancel(); return json({error:'The file exceeds 128 KiB.'},413); }
      parts.push(value);
    }
    const file = new Blob(parts,{type:'text/plain;charset=utf-8'});
    const digest = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
    if (sha256 !== match.sha256) return json({error:'These bytes do not match the provider original for this recording.'},422);
    if (!validOriginalLrc(await bucket.head(key),id,item.etag,match)) {
      await bucket.put(key,file,{httpMetadata:{contentType:'text/plain;charset=utf-8'},
        customMetadata:{catalogId:id,audioEtag:item.etag,sourceId:match.id,sha256,lyricsRightsConfirmed:'true'}});
    }
    const current = await bucket.head(audioKey);
    if (!current || publicItem(current)?.etag !== item.etag) return json({error:'The recording changed while attaching lyrics.'},409);
    return json({ok:true,sourceId:match.id,sha256});
  }
  const headOnly = request.method === 'HEAD';
  const stored = headOnly ? await bucket.head(key) : await bucket.get(key);
  if (!validOriginalLrc(stored,id,item.etag,match)) return json({error:'The original file has not been attached.'},404);
  return new Response(headOnly ? null : stored.body,{headers:{
    'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',
    'etag':'"'+match.sha256+'"','x-wrld-lyric-source':'https://juicewrld.io/song/'+match.id,
    'x-wrld-lyric-timing':match.timingVerified ? 'verified' : 'unverified',
    'content-length':String(stored.size)
  }});
}

async function readPublicRange(bucket, key, head, range) {
  const stored = await bucket.get(key, {range, onlyIf:{etagMatches:head.etag || head.httpEtag.replace(/^"|"$/g, '')}});
  if (!stored || stored.customMetadata?.visibility !== 'public' || stored.customMetadata?.rightsCleared !== 'true') {
    if (stored?.body) await stored.body.cancel();
    return {error:json({error:'This audio is not publicly available.'},404)};
  }
  if (!stored.body || stored.httpEtag !== head.httpEtag) {
    if (stored.body) await stored.body.cancel();
    return {error:json({error:'The recording at this link has changed.'},412)};
  }
  return {stored};
}

async function handleWavePlayback(request, bucket, key, head, headOnly) {
  if (head.size < 12) return json({error:'The audio has an invalid AIFF header.'},415);
  const prefix = await readPublicRange(bucket,key,head,{offset:0,length:Math.min(head.size,AIFF_HEADER_LIMIT)});
  if (prefix.error) return prefix.error;
  const header = new Uint8Array(await new Response(prefix.stored.body).arrayBuffer());
  const format = parseAIFF(header,head.size);
  if (!format) return json({error:'This AIFF encoding is unavailable for browser playback.'},415);

  const range = parseRange(request.headers.get('Range'),format.waveSize);
  if (range === false) return new Response(null, {status:416,headers:{
    'content-range':`bytes */${format.waveSize}`,'accept-ranges':'bytes','cache-control':'no-store'
  }});
  const selected = waveRange(format,range?.offset,range?.length);
  let source;
  if (!headOnly && selected.length) {
    const data = await readPublicRange(bucket,key,head,{offset:selected.offset,length:selected.length});
    if (data.error) return data.error;
    source = data.stored.body;
  }
  const headers = new Headers({'content-type':'audio/wav','accept-ranges':'bytes',
    'content-length':String(range?.length ?? format.waveSize),'cache-control':'public, max-age=900',
    'x-content-type-options':'nosniff',etag:head.httpEtag.slice(0,-1)+'-wav-v1"'});
  if (range) headers.set('content-range',`bytes ${range.offset}-${range.end}/${format.waveSize}`);
  let body = headOnly ? null : waveStream(format,selected,source);
  if (body && typeof FixedLengthStream === 'function') {
    const fixed = new FixedLengthStream(selected.end - selected.start);
    // The transform propagates read and cancellation errors to the response.
    body.pipeTo(fixed.writable).catch(() => {});
    body = fixed.readable;
  }
  return new Response(body,{status:range?206:200,headers});
}

async function handleGet(request, env, url, headOnly = false) {
  if (!env?.AUDIO_BUCKET) return json({ error: 'Cloud audio storage hasn’t been connected yet.' }, 503);
  if (url.searchParams.has('originalLrc')) return handleOriginalLrc(request, env, url);
  if (url.searchParams.has('lyrics')) return handleLyrics(request, env, url);
  if (url.searchParams.has('cover')) {
    const coverId = safeId(url.searchParams.get('cover'));
    if (!coverId) return json({ error: 'A cover id is required.' }, 400);
    return handleGetCover(env, coverId, headOnly);
  }
  const catalogId = safeId(url.searchParams.get('id'));
  if (url.searchParams.get('list') === '1') {
    const size = url.searchParams.get('limit'), cursor = url.searchParams.get('cursor');
    if (size !== null && (!/^\d{1,3}$/.test(size) || Number(size)<1 || Number(size)>128) ||
        cursor !== null && (!size || !cursor || cursor.length>4096)) return json({error:'Invalid cloud library page.'},400);
    const result = await listPublicAudio(env.AUDIO_BUCKET,Number(size),cursor);
    return json(result, 200, { 'cache-control': 'public, max-age=30' });
  }
  if (!catalogId) return json({ error: 'A catalog track id or list=1 is required.' }, 400);
  const key = `${AUDIO_KEY_PREFIX}${catalogId}`;
  const head = await env.AUDIO_BUCKET.head(key);
  if (!head || head.customMetadata?.visibility !== 'public' || head.customMetadata?.rightsCleared !== 'true') {
    return json({ error: 'This audio is not publicly available.' }, 404);
  }

  const requestedEtag = url.searchParams.get('audioEtag');
  if (requestedEtag !== null && requestedEtag !== head.httpEtag) {
    return json({ error: 'The recording at this link has changed.' }, 412);
  }
  const originalType = (head.httpMetadata?.contentType || '').split(';')[0].trim().toLowerCase();
  if (url.searchParams.get('playback') === '1' && (['audio/aiff','audio/x-aiff'].includes(originalType) ||
      /\.aif[fc]?$/i.test(head.customMetadata?.fileName || ''))) {
    return handleWavePlayback(request,env.AUDIO_BUCKET,key,head,headOnly);
  }
  const rangeHeader = request.headers.get('Range');
  const range = parseRange(rangeHeader, head.size);
  if (range === false) return new Response(null, {
    status: 416,
    headers: { 'content-range': `bytes */${head.size}`, 'accept-ranges': 'bytes', 'cache-control': 'no-store' }
  });
  const object = headOnly ? head : await env.AUDIO_BUCKET.get(key, range ? { range: { offset: range.offset, length: range.length } } : undefined);
  if (!object || object.customMetadata?.visibility !== 'public' || object.customMetadata?.rightsCleared !== 'true') {
    if (object?.body) await object.body.cancel();
    return json({ error: 'This audio is not publicly available.' }, 404);
  }
  if (requestedEtag !== null && requestedEtag !== object.httpEtag) {
    if (object.body) await object.body.cancel();
    return json({ error: 'The recording at this link has changed.' }, 412);
  }
  const headers = new Headers();
  object.writeHttpMetadata?.(headers);
  headers.set('content-type', object.httpMetadata?.contentType || head.httpMetadata?.contentType || 'application/octet-stream');
  headers.set('content-length', String(range ? range.length : object.size));
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=900');
  headers.set('x-content-type-options', 'nosniff');
  if (object.httpEtag) headers.set('etag', object.httpEtag);
  if (range) headers.set('content-range', `bytes ${range.offset}-${range.end}/${head.size}`);
  return new Response(headOnly ? null : object.body, { status: range ? 206 : 200, headers });
}

async function handleGetCover(env, coverId, headOnly = false) {
  const key = `${COVER_KEY_PREFIX}${coverId}`;
  const head = await env.AUDIO_BUCKET.head(key);
  if (!head || head.customMetadata?.visibility !== 'public' || head.customMetadata?.coverRightsConfirmed !== 'true') {
    return json({ error: 'This cover is not publicly available.' }, 404);
  }
  const object = headOnly ? null : await env.AUDIO_BUCKET.get(key);
  if (!headOnly && !object) return json({ error: 'This cover is not publicly available.' }, 404);
  const headers = new Headers();
  if (object) object.writeHttpMetadata(headers);
  const contentType = object?.httpMetadata?.contentType || head.httpMetadata?.contentType || 'application/octet-stream';
  if (!IMAGE_MIME_TYPES.has(contentType)) return json({ error: 'This cover has an unsupported image type.' }, 415);
  headers.set('content-type', contentType);
  headers.set('content-length', String(head.size));
  headers.set('cache-control', 'public, max-age=86400, immutable');
  headers.set('x-content-type-options', 'nosniff');
  if (object?.httpEtag || head.httpEtag) headers.set('etag', object?.httpEtag || head.httpEtag);
  return new Response(headOnly ? null : object.body, { status: 200, headers });
}

function recordingOptions(fields, name) {
  const extension = name.split('.').pop().toLowerCase();
  return {
    httpMetadata: { contentType: MIME_BY_EXTENSION[extension], contentDisposition: 'inline', cacheControl: 'public, max-age=900' },
    customMetadata: {
      catalogId: safeId(fields.catalogId), title: clean(fields.title), sourceId: safeId(fields.sourceId), version: clean(fields.version, 100),
      album: clean(fields.album), artist: clean(fields.artist) || 'Juice WRLD', fileName: name,
      fingerprint: /^[a-f0-9]{64}$/.test(fields.fingerprint) ? fields.fingerprint : '',
      visibility: 'public', rightsCleared: 'true'
    }
  };
}

async function multipartUpload(request, bucket, url) {
  const action = url.searchParams.get('multipart');
  const length = Number(request.headers.get('content-length'));
  if (length > (action === 'part' ? AUDIO_PART_SIZE : 1024 * 1024)) return json({ error: 'Upload part is too large.' }, 413);
  if (action === 'start') {
    const data = await request.json().catch(() => null);
    const name = clean(data?.name, 240), id = safeId(data?.catalogId);
    if (!data || data.rightsConfirmed !== 'yes' || !id || !clean(data.title) || !AUDIO_EXTENSIONS.test(name) ||
        !Number.isSafeInteger(data.size) || data.size < 1 || data.size > MAX_RECORDING_SIZE || !/^[a-f0-9]{64}$/.test(data.fingerprint)) {
      return json({ error: 'Choose a supported recording up to 1 GiB and confirm public distribution permission.' }, 400);
    }
    const key = AUDIO_KEY_PREFIX + id;
    const head = await bucket.head(key);
    if (head?.customMetadata?.fingerprint === data.fingerprint && head.customMetadata.visibility === 'public' &&
        head.customMetadata.rightsCleared === 'true' && head.size === data.size) return json({ ok: true, existing: true, catalogId: id });
    const upload = await bucket.createMultipartUpload(key, recordingOptions(data, name));
    return json({ ok: true, uploadId: upload.uploadId });
  }
  const id = safeId(url.searchParams.get('id')), uploadId = url.searchParams.get('upload'), size = Number(url.searchParams.get('size'));
  if (!id || !uploadId || uploadId.length > 2048 || !Number.isSafeInteger(size) || size < 1 || size > MAX_RECORDING_SIZE) return json({ error: 'Invalid multipart upload.' }, 400);
  const key = AUDIO_KEY_PREFIX + id, upload = bucket.resumeMultipartUpload(key, uploadId);
  const count = Math.ceil(size / AUDIO_PART_SIZE);
  if (action === 'part') {
    const number = Number(url.searchParams.get('part'));
    const expected = number === count ? size - (count - 1) * AUDIO_PART_SIZE : AUDIO_PART_SIZE;
    if (!Number.isInteger(number) || number < 1 || number > count || length !== expected) return json({ error: 'The audio part has an unexpected size or position.' }, 400);
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength !== expected) return json({ error: 'The audio part was incomplete.' }, 400);
    const part = await upload.uploadPart(number, buffer);
    return json({ ok: true, etag: part.etag });
  }
  if (action === 'abort') { await upload.abort(); return json({ ok: true }); }
  if (action !== 'complete') return json({ error: 'Unknown multipart operation.' }, 400);
  const data = await request.json().catch(() => null);
  if (!Array.isArray(data?.parts) || data.parts.length !== count || !/^[a-f0-9]{64}$/.test(data.fingerprint) ||
      data.parts.some((p,i) => p?.partNumber !== i + 1 || typeof p.etag !== 'string' || !p.etag || p.etag.length > 4096)) return json({ error: 'The upload has missing parts.' }, 400);
  try { await upload.complete(data.parts); }
  catch (error) {
    const head = await bucket.head(key);
    if (head?.customMetadata?.fingerprint !== data.fingerprint || head.size !== size) throw error;
  }
  return json({ ok: true, catalogId: id, size });
}

async function handleUpload(request, env, url) {
  if (!sameOrigin(request, url)) return json({ error: 'Cross-origin uploads are not allowed.' }, 403);
  if (request.headers.get('X-WRLD-Archives') !== '1') return json({ error: 'Use WRLD Archives to upload audio.' }, 403);
  if (typeof env?.WRLD_CLOUD_ADMIN_TOKEN !== 'string' || env.WRLD_CLOUD_ADMIN_TOKEN.length < 24) {
    return json({ error: 'Publisher access is not configured. Set WRLD_CLOUD_ADMIN_TOKEN to at least 24 characters in the production environment.' }, 503);
  }
  if (!adminAuthorized(request, env)) return json({ error: 'The Cloud audio admin token is missing or incorrect.' }, 401);
  if (!env?.AUDIO_BUCKET) return json({ error: 'Cloud audio storage hasn’t been connected yet.' }, 503);

  if (request.method === 'PUT' && url.searchParams.has('originalLrc')) return handleOriginalLrc(request,env,url);
  if (request.method === 'PUT') return handleLyrics(request, env, url, true);
  if (url.searchParams.get('check') === '1') return json({ ok: true });
  if (url.searchParams.has('multipart')) return multipartUpload(request, env.AUDIO_BUCKET, url);

  const contentLength = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 512_000) {
    return json({ error: 'Each upload must be smaller than 95 MB.' }, 413);
  }
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'The upload form could not be read.' }, 400); }
  if (form.get('kind') === 'cover') return handleCoverUpload(form, env);
  const file = form.get('file');
  const fileName = clean(file?.name, 240);
  if (!(file instanceof File) || !file.size || !AUDIO_EXTENSIONS.test(fileName)) {
    return json({ error: 'Choose an audio file in a supported format.' }, 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: 'Each upload must be smaller than 95 MB.' }, 413);
  if (form.get('rightsConfirmed') !== 'yes') {
    return json({ error: 'Confirm that you own the recording or have explicit distribution permission before publishing.' }, 400);
  }
  const catalogId = safeId(form.get('catalogId'));
  const title = clean(form.get('title'));
  if (!catalogId || !title) return json({ error: 'A stable catalog id and song title are required.' }, 400);
  const fields = Object.fromEntries(['catalogId','title','sourceId','version','album','artist','fingerprint'].map(name => [name, form.get(name)]));
  await env.AUDIO_BUCKET.put(AUDIO_KEY_PREFIX + catalogId, file, recordingOptions(fields, fileName));
  return json({ ok: true, catalogId, title, size: file.size });
}

async function handleCoverUpload(form, env) {
  const file = form.get('file');
  const fileName = clean(file?.name, 240);
  if (!(file instanceof File) || !file.size || file.size > MAX_COVER_BYTES || !COVER_EXTENSIONS.test(fileName)) {
    return json({ error: 'Choose a supported cover image smaller than 8 MB.' }, file?.size > MAX_COVER_BYTES ? 413 : 400);
  }
  if (form.get('coverRightsConfirmed') !== 'yes') {
    return json({ error: 'Confirm that you have permission to make this cover image publicly available.' }, 400);
  }
  const catalogId = safeId(form.get('catalogId'));
  if (!catalogId) return json({ error: 'A stable cover id is required.' }, 400);
  const extension = fileName.split('.').pop().toLowerCase();
  const contentType = IMAGE_MIME_TYPES.has(file.type?.toLowerCase())
    ? file.type.toLowerCase()
    : IMAGE_MIME_BY_EXTENSION[extension];
  if (!contentType) return json({ error: 'Choose a JPEG, PNG, WebP, GIF, or AVIF cover.' }, 400);
  const key = `${COVER_KEY_PREFIX}${catalogId}`;
  await env.AUDIO_BUCKET.put(key, file, {
    httpMetadata: { contentType, contentDisposition: 'inline', cacheControl: 'public, max-age=86400, immutable' },
    customMetadata: {
      catalogId,
      title: clean(form.get('title'), 180),
      album: clean(form.get('album'), 180),
      visibility: 'public',
      coverRightsConfirmed: 'true'
    }
  });
  return json({ ok: true, catalogId, size: file.size });
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const mirrorOrigin = 'https://triple9outer.github.io';
  if (request.headers.get('Origin') === mirrorOrigin && ['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const cors = {
      'access-control-allow-origin': mirrorOrigin,
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-headers': 'Range, X-WRLD-Archives',
      'access-control-expose-headers': 'Accept-Ranges, Content-Range, Content-Length, ETag, X-WRLD-Lyric-Source, X-WRLD-Lyric-Timing',
      'vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const response = await handleGet(request, env, url, request.method === 'HEAD');
      for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
      return response;
    } catch {
      return json({ error: 'Cloud audio storage is unavailable.' }, 500, cors);
    }
  }
  const lyricRoute = url.searchParams.has('lyrics') || url.searchParams.has('originalLrc');
  const publicCoverRead = ['GET', 'HEAD'].includes(request.method) && url.searchParams.has('cover') && !lyricRoute;
  if (!sameOrigin(request, url) && !publicCoverRead) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
  try {
    if (request.method === 'GET') return await handleGet(request, env, url);
    if (request.method === 'HEAD') return await handleGet(request, env, url, true);
    if (request.method === 'PUT' && lyricRoute) return await handleUpload(request, env, url);
    if (request.method === 'POST' && !lyricRoute) return await handleUpload(request, env, url);
    return json({ error: 'Method not allowed.' }, 405, { allow: lyricRoute ? 'GET, HEAD, PUT' : 'GET, HEAD, POST' });
  } catch {
    return json({ error: 'Cloud audio storage could not complete this request.' }, 500);
  }
}

export { parseRange, publicItem, safeId };
