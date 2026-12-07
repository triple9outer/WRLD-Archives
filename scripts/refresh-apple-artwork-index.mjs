import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const artistId = '1368733420';
const endpoint = 'https://itunes.apple.com';
const today = new Date().toISOString().slice(0, 10);

function artworkUrl(value) {
  return String(value || '').replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/1000x1000bb.$1');
}

function titleKey(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.(mp3|m4a|mp4|flac|wav|aac|ogg|opus|aiff?|alac)$/i, '')
    .replace(/\s*[[(](?:feat(?:uring)?|ft)\.?\s*[^)\]]*[)\]]/ig, ' ')
    .replace(/\s*[[(]with\s+[^)\]]*[)\]]/ig, ' ')
    .replace(/\s*[[(][^\])]*[)\]]/g, ' ')
    .replace(/\bjuice\s*wrld\b/ig, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function fetchJson(path) {
  const response = await fetch(`${endpoint}${path}`, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Apple catalog request failed: ${response.status}`);
  return response.json();
}

const [albumsResponse, songsResponse] = await Promise.all([
  fetchJson(`/lookup?id=${artistId}&entity=album&limit=200`),
  fetchJson('/search?term=juice%20wrld&entity=song&limit=200'),
]);

const albums = (albumsResponse.results || [])
  .filter(item => item.wrapperType === 'collection' && item.collectionName && item.artworkUrl100)
  .map(item => ({
    album: item.collectionName,
    artist: item.artistName || 'Juice WRLD',
    collectionId: item.collectionId || null,
    artwork: artworkUrl(item.artworkUrl100),
  }));

const songRows = (songsResponse.results || [])
  .filter(item => item.wrapperType === 'track' && item.trackName && item.artworkUrl100 && /juice\s*wrld/i.test(item.artistName || ''))
  .map(item => ({
    title: item.trackName,
    key: titleKey(item.trackName),
    album: item.collectionName || '',
    artist: item.artistName || 'Juice WRLD',
    trackId: item.trackId || null,
    collectionId: item.collectionId || null,
    artwork: artworkUrl(item.artworkUrl100),
  }))
  .filter(item => item.key);

if (albums.length < 20 || songRows.length < 40) {
  throw new Error(`Apple catalog returned too few artwork records (${albums.length} albums, ${songRows.length} tracks); existing index was not replaced.`);
}

const byTrack = {};
for (const item of songRows) {
  (byTrack[item.key] ||= []).push(item);
}

const index = {
  source: 'Apple iTunes Search API',
  sourceUrl: 'https://itunes.apple.com',
  retrievedOn: today,
  albums,
  tracks: byTrack,
};

const output = `// Official store artwork metadata snapshot. Images remain hosted by Apple.\nexport default ${JSON.stringify(index)};\n`;
await writeFile(fileURLToPath(new URL('../itunes-artwork-index.mjs', import.meta.url)), output);
console.log(`Updated Apple artwork index: ${albums.length} albums and ${songRows.length} released tracks (${Object.keys(byTrack).length} unique song titles).`);
