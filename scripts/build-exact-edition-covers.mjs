import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import gallerySnapshot from '../juicewrldio-artwork-index.mjs';
import archivedEditions from '../listening-sources-data.mjs';
import appleEditions from '../release-embed-data.mjs';

// Input metadata: all pages of /api/v1/covers and /api/v1/songs (arrays);
// /api/v1/eras, /api/v1/projects?kind=album,ep,single,collection,misc;
// and Apple's artist album lookup for Juice WRLD (id 1368733420, US).
const input = process.argv[2];
if (!input) throw Error('Supply the directory with the gallery and single-release metadata.');
const read = async name => JSON.parse(await readFile(join(input, name+'.json'), 'utf8'));
const [covers, songs, eras, projects, store] = await Promise.all(
  ['covers','songs','eras','projects','apple-albums'].map(read)
);
if (songs.length<3000 || covers.length<5000 || !eras.data?.length || !projects.data?.length || !store.results?.length) {
  throw Error('Incomplete edition artwork metadata.');
}
const archived = new Set(archivedEditions.map(row=>row[0]));
const songsById = new Map(songs.map(row=>[row.id,row]));
// Two archived edition pages were renamed. Reuse a credit only if the artist's
// actual art asset, title, audio duration, status, era and surfaced date agree.
const catalogIds = new Map();
for (const [archivedId,id] of [['lock-and-load-out','gun-song-out'],['timid-half-out','cold-winters-out']]) {
  const entry=archivedEditions.find(row=>row[0]===archivedId), song=songsById.get(id);
  if (entry && song && entry[1]===song.title && entry[3]===song.status && entry[4]===song.duration?.seconds
    && entry[6]===song.era && entry[9]===song.dates?.surfaced?.date
    && song.cover==='https://juicewrld.io/art/'+entry[10]) catalogIds.set(id,archivedId);
}
const unavailable = new Set([...eras.data,...projects.data,...gallerySnapshot.eras,...gallerySnapshot.projects]
  .map(row=>row.cover).filter(Boolean));
const familiesByImage = new Map();
function noteFamily(image,song) {
  if (!image || !song) return;
  if (!familiesByImage.has(image)) familiesByImage.set(image,new Set());
  familiesByImage.get(image).add(song.family || song.id);
}
for (const song of songs) noteFamily(song.cover,song);
for (const row of covers) noteFamily(row.image,songsById.get(row.songId));
const imageRoot = 'https://juicewrld.io/art/';
function safeAsset(image) {
  return typeof image==='string' && image.startsWith(imageRoot)
    && /^[0-9a-f]{40}\.(?:jpe?g|png|webp)$/.test(image.slice(imageRoot.length))
    && !unavailable.has(image) && familiesByImage.get(image)?.size===1;
}

// Keep the original artist credit on each exact gallery assignment. An album
// sleeve may appear in a gallery as well as the project catalog, so exclude it.
const selected = new Map();
const rank = (r,song) => Number(Boolean(r.official))*8 + Number(r.image===song.cover)*4
  + Number(Boolean(r.primary))*2 + Number(Boolean(r.main));
for (const row of covers) {
  const song=songsById.get(row.songId);
  const archiveId=catalogIds.get(row.songId) || row.songId;
  if (!song || !archived.has(archiveId) || !safeAsset(row.image) || row.url!=='https://juicewrld.io/song/'+song.id) continue;
  const priority=rank(row,song);
  if (priority <= (selected.get(archiveId)?.priority ?? -1)) continue;
  const fields=[row.image.slice(imageRoot.length),row.artist || '',row.credit || '',row.official===true,'gallery'];
  if (archiveId!==song.id) fields.push(row.url);
  selected.set(archiveId,{priority,fields});
}

// These exact song-page images were visually reviewed for the song title
// or its documented alias. Bind the approval to image bytes via the asset ID.
const reviewed = {
  "lucid-dreams-jw999": "b70daffa3689c08d098f598eb84b5929906aecbd.jpg",
  "all-girls-are-the-same-999-nd": "52f09a11db65f455869d020cec3ca07af43dcea6.jpg",
  "rich-and-blind-post": "c88c37a44abf2e7845deda679909a36ee5fe47f2.jpg",
  "legends-post": "fc791f00fb64e65a6558247c66d7ae8ca02b4465.jpg",
  "wasted-wod": "8cff4da40ae6ab29470323e1b41986f1050a0d01.jpg",
  "hate-me-out-released": "b45fb252d41c3d6b4270fc100b34964662f9ef3b.jpg",
  "hate-me-out-released-2": "ea1a152b79f47440977073ac511d50c795f25a40.jpg",
  "all-girls-are-the-same-gbgr-unreleased": "28fe465845f8e6520c59623787fff5ec0de34caa.jpg",
  "candles-gbgr-unreleased": "85f35f6cd53e1d255f3f6d81f23e7addcd285b45.jpg",
  "i-m-still-gbgr-unreleased": "2fb08b980933edb8d95a21e0e44b5593f569e51d.jpg",
  "jet-lag-wod-unreleased-2": "47149e9eaf25446b5869e718481553da2b9d53ba.jpg",
  "lightyears-wod": "9c20c20c1c4b39b767492284128b1fb1e4a8fb97.jpg",
  "red-bentley-wod-unreleased": "19e28cf78cfe1e6ab8ef0277f84b6ee39936eb01.jpg",
  "world-tour-wod": "c0d33905c66ca4e2ee34d5474bb98cb2a06df3fc.jpg",
  "attachments-drfl": "badee6969e1143ca674afe362b3c6729bbdb658c.jpg",
  "bye-bye-drfl": "70f64fa226a161dbe6db6597c4179df0c00b36d9.jpg",
  "cuffed-drfl": "2c2a7b1c5448866f615901b71c281a3289df5b9b.jpg",
  "out-my-way-drfl-unreleased": "d78cdd674a1369e11c63f65157f2fe72c86dc7f3.jpg",
  "party-by-myself-out": "0d4be363fe0bf943e0224457cb180569852dc0ce.jpg",
  "we-don-t-get-along-out": "59c877bb40e3fdcb613d5dd583e3c425c242f89a.jpg",
  "another-one-post": "4654c105bed643e0ffe6b2594d3030e8258c61bb.jpg",
  "slim-body-post": "412f6e6d974e8333d9fdae2d09eb0be25bc3354f.jpg",
  "graduation-gbgr": "dbd4f5a2ee05603fa4d46defcba45c5bdc46fbb2.jpg",
  "life-s-a-mess-ii-post-unsurfaced": "2efb1c2da392a036c07979fb36c7d2ce35232c00.jpg",
  "no-good-post": "f5ecea9dcc70079ba32f8171abb4f38a6b0a881e.jpg",
  "tweekin-jute-sessions": "a221ec76f4b4413b12b00c59cfc8a5a29d2963ed.jpg",
  "juice-wrld-did-session-edit-post": "ec7bf634810f286b5cf9b1727f915f87869a6606.jpg",
};
for (const [id,file] of Object.entries(reviewed)) {
  const image=imageRoot+file;
  if (archived.has(id) && songsById.get(id)?.cover===image && safeAsset(image) && !selected.has(id))
    selected.set(id,{fields:[file,'','',null,'song-page']});
}

// The album APIs also return EPs and regular LPs. Keep only a verified
// one-track single whose release product is already linked to this exact edition.
const storeSingles = new Map(store.results.filter(row=>row.collectionType==='Album' && row.trackCount===1
  && / - Single$/i.test(row.collectionName) && /juice\s*wrld/i.test(row.artistName))
  .map(row=>[String(row.collectionId),row]));
for (const [id,trackId,link] of appleEditions) {
  const url=new URL(link), collectionId=url.pathname.match(/\/(\d+)\/?$/)?.[1];
  const album=storeSingles.get(collectionId);
  if (!archived.has(id) || songsById.get(id)?.status!=='released' || url.hostname!=='music.apple.com'
    || url.searchParams.get('i')!==String(trackId) || !album || !/^https:\/\/is\d+-ssl\.mzstatic\.com\//i.test(album.artworkUrl100 || '')) continue;
  const image=album.artworkUrl100.replace(/100x100bb\.(jpg|png)$/i,'600x600bb.$1');
  selected.set(id,{fields:[image,'','Official single artwork',true,'single',link]});
}
// Known one-track single products, checked against the exact release dates
// and separate single artwork (some older products no longer return a track ID).
for (const [id,collectionId] of [['doomsday-post','1693019791'],['righteous-post-released','1509339762'],
  ['tell-me-u-luv-me-post-released','1515307783'],['all-girls-are-the-same-2-post-released','1779828863'],
  ['all-girls-are-the-same-2-post-misc-4','1780878703'],['life-s-a-mess-post-released','1522213405'],
  ['come-and-go-post-released','1522626189'],['graduation-out-released','1477511494'],
  ['already-dead-post-released','1594419406'],['wandered-to-l-a-post-released','1598253507'],
  ['cigarettes-post-released','1607873772']]) {
  const album=storeSingles.get(collectionId),song=songsById.get(id);
  if (!album || !archived.has(id) || !song || !['released','misc'].includes(song.status)
    || song.dates?.released?.date!==album.releaseDate?.slice(0,10)) continue;
  const cover=album.artworkUrl100.replace(/100x100bb\.(jpg|png)$/i,'600x600bb.$1');
  selected.set(id,{fields:[cover,'','Official single artwork',true,'single',album.collectionViewUrl]});
}
const data = Array.from(selected,([id,{fields}])=>[id,...fields]).sort(([a],[b])=>a<b?-1:1);
const source = '// Generated by scripts/build-exact-edition-covers.mjs from cover gallery assignments, reviewed song pages and release metadata.\n'
  + 'const rows = [\n' + data.map(row=>'  '+JSON.stringify(row)).join(',\n') + '\n];\n'
  + `const byId = new Map(rows.map(([id,asset,coverArtist,coverCredit,coverOfficial,source,url]) => [
  id, Object.freeze({
    cover: source === 'single' ? asset : 'https://juicewrld.io/art/' + asset,
    coverArtist, coverCredit, coverOfficial, source, kind: 'edition',
    url: url || 'https://juicewrld.io/song/' + id
  })
]));
export function exactEditionCover(id) {
  return byId.get(id) || null;
}
`;
await writeFile(new URL('../exact-edition-covers.mjs',import.meta.url),source);
console.log('Indexed',data.length,'exact recording covers.');
