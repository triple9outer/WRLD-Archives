// Keep only availability and source IDs in the archive. Words stay with the source.
import { writeFile } from 'node:fs/promises';
import { normalizeApiSong, catalogTrackKey } from '../catalog.mjs';
import { usableSourceLyrics } from '../native-lyrics.mjs';

const url = 'https://juicewrldapi.com/juicewrld/songs/?all=true&versions=true';
const response = await fetch(url, {headers:{accept:'application/json'}});
if (!response.ok) throw Error('Catalog lookup failed with HTTP ' + response.status);
const songs = (await response.json()).filter(song => song.name && ['released','unreleased','unsurfaced'].includes(song.category));
if (!songs.length || new Set(songs.map(song => song.id)).size !== songs.length) throw Error('Catalog identity check failed.');
const timedIds = [], plainIds = [];
for (const song of songs) {
  const words = usableSourceLyrics(song.synced_lyrics, song.lyrics);
  if (words) (words.timed ? timedIds : plainIds).push(song.id);
}
const groups = new Map();
for (const row of songs) {
  const track = normalizeApiSong(row);
  const key = catalogTrackKey(track);
  const {source,sourceId,title,version,era,duration,producers,recorded,album,sourceCategory,status} = track;
  const entry = {source,sourceId,title,version,era,duration,producers,recorded,album,sourceCategory,status};
  if (!groups.has(key)) groups.set(key,[]);
  groups.get(key).push(entry);
}
const editionGroups = Object.fromEntries([...groups].filter(([,entries])=>entries.length>1));
const moduleText = '// Version-specific lyric availability. No lyric text is stored here.\n' +
  [ ['timedIds',timedIds], ['plainIds',plainIds] ].map(([name,ids]) =>
    'export const '+name+' = '+JSON.stringify(ids.sort((a,b)=>a-b))+';\n').join('') + 'export const editionGroups = '+JSON.stringify(editionGroups)+';\n';
await writeFile(new URL('../native-lyrics-data.mjs',import.meta.url),moduleText);
console.log(JSON.stringify({searched:songs.length,timed:timedIds.length,plain:plainIds.length,missing:songs.length-timedIds.length-plainIds.length}));
