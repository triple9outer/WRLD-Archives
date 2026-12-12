import test from 'node:test';
import assert from 'node:assert/strict';
import { lyricEditions, preferredLyricEdition, editionLabel } from './lyric-editions.mjs';
import { nativeLyricsPage } from './native-lyrics.mjs';

const merged = {source:'juicewrldapi',sourceId:'94348',title:'High Tide',version:'',era:'AFF',duration:'2:54',producers:'CYLAD'};

test('a merged title opens the take corroborated by its sound and credits even if an old catalog ID points to another take',()=>{
  const editions = lyricEditions(merged);
  assert.equal(editions.length,2);
  const preferred=preferredLyricEdition(merged);
  assert.equal(nativeLyricsPage(preferred.sourceId),'https://juicewrldapi.com/juicewrld/songs/96434/');
  assert.match(editionLabel(preferred),/2:54/);
  assert.equal(preferredLyricEdition({...merged,duration:'2:03',producers:'Rex Kudo'}).sourceId,'94348');
});

test('conflicting, missing, remastered and unrelated recording identities are never inferred from title alone',()=>{
  assert.equal(preferredLyricEdition({...merged,duration:'2:03'}),null);
  assert.equal(preferredLyricEdition({...merged,duration:'',producers:''}),null);
  assert.deepEqual(lyricEditions({...merged,remaster:true}),[]);
  assert.deepEqual(lyricEditions({...merged,source:'local'}),[]);
  assert.deepEqual(lyricEditions({...merged,version:'V1.1'}),[]);
});
