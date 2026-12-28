import test from 'node:test';
import assert from 'node:assert/strict';
import { matchLocalAudioFile } from './local-audio-match.mjs';

const normalize = name => String(name || '').replace(/\.mp3$/i,'').replace(/\bjuice\s*wrld\b/ig,' ').replace(/\bfeat(?:uring)?\b.*$/i,' ').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const match = (filename, ...tracks) => matchLocalAudioFile(filename, tracks, normalize);
const v1 = { title: 'My Song', version: 'V1' };
const v2 = { title: 'My Song', version: 'V2', features: 'Guest' };

test('a conflicting or unknown edition cannot fall back to a weak filename prefix', () => {
  for (const file of ['My Song (v2).mp3', 'My Song (feat. Guest) [v2].mp3', 'My Song feat. Guest v2.mp3',
    'My Song [Session Edit].mp3', 'My Song (Fan Remaster).mp3', 'My Song (DJ Edit).mp3']) {
    assert.equal(match(file, v1, {title: 'My Song'}), null, file);
  }
  assert.equal(match('My Song (v1.1).mp3', v1), null);
  assert.equal(match('My Song (v2).mp3', {title:'Original (v1)', altTitles:['My Song (v2)']}), null);
});

test('explicit recording labels, aliases and features identify a single compatible edition', () => {
  for (const file of ['My Song (v2).mp3', 'My_Song (feat. Guest) [v2].mp3', 'My Song feat. Guest v2.mp3', '04 - Juice WRLD - My Song VERSION 2.MP3']) {
    assert.equal(match(file, v1, v2), v2, file);
  }
  assert.equal(match('My Song (v2).mp3', v2, {...v2}), null);
  const sessionEdit = { title: 'Other Name', altTitles: ['My Song'], version: 'Session edit' };
  assert.equal(match('My Song [Session Edit].mp3', v1, sessionEdit), sessionEdit);
  const remaster = {title:'My Song', remaster:true};
  assert.equal(match('My Song (Remastered).mp3', remaster, v1), remaster);
});

test('common unqualified filename matching retains exact, alias, prefix and ambiguous behavior', () => {
  const track = {title:'Original Song', altTitles:'My Song,Other Title'};
  assert.equal(match('Juice WRLD - Original Song.mp3',track), track);
  assert.equal(match('My Song.mp3',track), track);
  assert.equal(match('Original Song 320kbps.mp3',track), track);
  assert.equal(match('My Song.mp3',track,v1), null);
});

test('named edits cannot be substituted for each other or hidden behind a bare alias', () => {
  const edit = {title:'My Song', version:'DJ Edit'};
  assert.equal(match('My Song (DJ Edit).mp3',edit), edit);
  assert.equal(match('My Song (DJ Edit).mp3',{title:'My Song',version:'Fan Edit'}), null);
  assert.equal(match('My Song (v2).mp3',{title:'My Song (DJ Edit)',version:'v2',altTitles:['My Song']}), null);
});

test('retrying a historically mislinked versioned filename creates a standalone local track', async () => {
  const {readFile} = await import('node:fs/promises');
  const {hasLocalAudioEdition} = await import('./local-audio-match.mjs');
  const source = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  const resolver = source.slice(source.indexOf('  async function resolveFolderAudio('), source.indexOf('  async function linkFolderAudio('));
  const filename = 'My Song (v2).mp3';
  const wrong = {...v1, localDriveFile:filename, hasAudio:false};
  const {runInNewContext} = await import('node:vm');
  const resolve = runInNewContext(resolver+'\nresolveFolderAudio', {
    tracks:[wrong], decodedFileName:String, localDriveFileKey:String, hasLocalAudioEdition,
    matchAudioFile:name => match(name, wrong), makeLocalDriveTrack:title => ({title, status:'local'})
  });
  const result = await resolve({name:filename});
  assert.equal(result.created, true);
  assert.equal(result.track.status, 'local');
});
