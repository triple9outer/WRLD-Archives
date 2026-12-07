import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = 'https://juicewrld.io/api/v1';
const today = new Date().toISOString().slice(0, 10);
const outputPath = fileURLToPath(new URL('../juicewrldio-artwork-index.mjs', import.meta.url));
const cachePath = process.env.WRLD_ARTWORK_CACHE || join(tmpdir(), 'wrld-archives-juicewrldio-artwork-cache.json');
const minRequestGapMs = 650;
let requestStartedAt = 0;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

let cache = {};
try {
  cache = JSON.parse(await readFile(cachePath, 'utf8'));
} catch {}

async function fetchJson(url) {
  const parsed = new URL(url);
  if (parsed.hostname !== 'juicewrld.io' || !parsed.pathname.startsWith('/api/v1/')) {
    throw new Error(`Refusing unexpected artwork API URL: ${url}`);
  }

  const cached = cache[url];
  const maxAgeMs = 5 * 60 * 1000;
  if (cached?.body && Date.now() - cached.fetchedAt < maxAgeMs) return cached.body;

  const waitMs = Math.max(0, minRequestGapMs - (Date.now() - requestStartedAt));
  if (waitMs) await delay(waitMs);
  requestStartedAt = Date.now();
  const headers = { accept: 'application/json' };
  if (cached?.etag) headers['if-none-match'] = cached.etag;
  const response = await fetch(url, { headers });
  if (response.status === 304 && cached?.body) {
    cache[url] = { ...cached, fetchedAt: Date.now() };
    return cached.body;
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after')) || 10;
    await delay(Math.max(1, retryAfter) * 1000);
    return fetchJson(url);
  }
  if (!response.ok) throw new Error(`JuiceWRLD.io returned ${response.status} for ${parsed.pathname}${parsed.search}`);

  const body = await response.json();
  cache[url] = {
    etag: response.headers.get('etag') || '',
    fetchedAt: Date.now(),
    body,
  };
  return body;
}

async function fetchPages(firstUrl, label) {
  const rows = [];
  let url = firstUrl;
  let page = 0;
  while (url) {
    const result = await fetchJson(url);
    if (!Array.isArray(result.data)) throw new Error(`Unexpected ${label} API response.`);
    rows.push(...result.data);
    url = result.meta?.next || '';
    page += 1;
    if (page % 5 === 0) console.log(`Read ${rows.length.toLocaleString()} ${label} records…`);
  }
  return rows;
}

const songs = await fetchPages(`${apiRoot}/songs?limit=200`, 'catalog song');
const covers = await fetchPages(`${apiRoot}/covers?limit=200`, 'cover');
const [erasResponse, projectsResponse] = await Promise.all([
  fetchJson(`${apiRoot}/eras`),
  fetchJson(`${apiRoot}/projects?kind=album,ep,single,collection,misc`),
]);

if (songs.length < 1000 || !Array.isArray(erasResponse.data) || !Array.isArray(projectsResponse.data)) {
  throw new Error('The artwork catalog response was incomplete; the current index was left untouched.');
}

const coversBySong = new Map();
for (const cover of covers) {
  if (!cover.songId || !cover.image) continue;
  const list = coversBySong.get(cover.songId) || [];
  list.push(cover);
  coversBySong.set(cover.songId, list);
}

const tracks = songs.map(song => {
  const candidates = coversBySong.get(song.id) || [];
  const selected = candidates.find(item => item.image === song.cover)
    || candidates.find(item => item.primary)
    || candidates.find(item => item.main)
    || candidates.find(item => item.official)
    || candidates[0]
    || null;
  const cover = song.cover || selected?.image || '';
  return {
    id: song.id,
    title: song.title,
    status: song.status,
    era: song.era || '',
    project: song.project || '',
    family: song.family || '',
    versionLabel: song.versionLabel || '',
    cover,
    url: song.url || selected?.url || '',
    coverArtist: selected?.artist || '',
    coverCredit: selected?.credit || '',
    coverOfficial: selected?.official ?? null,
  };
}).filter(song => song.title);

const eras = erasResponse.data.filter(item => item.code && item.cover).map(item => ({
  code: item.code,
  name: item.name,
  shortName: item.shortName || '',
  cover: item.cover,
  url: item.url || '',
}));
const projects = projectsResponse.data.filter(item => item.slug).map(item => ({
  slug: item.slug,
  name: item.name,
  kind: item.kind,
  era: item.era || '',
  cover: item.cover || '',
  url: item.url || '',
}));

const withTrackCover = tracks.filter(item => item.cover).length;
const index = {
  source: 'JuiceWRLD.io public API',
  sourceUrl: 'https://juicewrld.io/developers',
  coversUrl: 'https://juicewrld.io/covers',
  retrievedOn: today,
  tracks,
  eras,
  projects,
};

const output = `// Community catalog metadata and hosted cover URLs. Artwork stays on JuiceWRLD.io; credit and source links are retained.\nexport default ${JSON.stringify(index)};\n`;
await writeFile(outputPath, output);
await mkdir(dirname(cachePath), { recursive: true });
await writeFile(cachePath, JSON.stringify(cache));
const releasedCount = tracks.filter(item => item.status === 'released').length;
const unreleasedCount = tracks.length - releasedCount;
console.log(`Updated JuiceWRLD.io artwork index: ${tracks.length.toLocaleString()} catalog entries (${releasedCount.toLocaleString()} released, ${unreleasedCount.toLocaleString()} unreleased), ${withTrackCover.toLocaleString()} with song or era art, ${eras.length} era covers, ${projects.length} projects; cover credits retained where listed.`);
