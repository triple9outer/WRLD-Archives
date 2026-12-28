import assert from 'node:assert/strict';
import test from 'node:test';
import { addStudioSessions, seedStudioSessions, studioSessionSource } from './studio-session-catalog.mjs';
import { filterCatalogTracks, filterLibraryDetails, mergeApiCatalog, nativeListeningUrl } from './catalog.mjs';
import { resolveJuicewrldTrackEntry, resolveTrackArtwork } from './artwork.mjs';
import { listeningRecordings } from './listening-sources.mjs';
import { playlistMatcher, playlistTrackRef } from './playlist-interchange.mjs';

const sessions = listeningRecordings.filter(row => row.status === 'session');
const example = sessions.find(row => row.id === '10-feet-drfl-sessions');

test('the tracker contains every documented studio session as a distinct non-playable source edition', () => {
  const starter = {id:'saved', title:example.title, status:'released', favorite:true};
  const tracks = addStudioSessions([starter]);
  assert.equal(sessions.length, 564);
  assert.equal(tracks[0], starter);
  assert.deepEqual(tracks.slice(1).map(track => track.sourceId), sessions.map(row => row.id));
  assert.equal(new Set(tracks.map(row => row.id)).size, tracks.length);
  for (const track of tracks.slice(1)) {
    const source = studioSessionSource(track);
    assert.equal(track.title, source.title);
    assert.equal(track.version, source.version);
    assert.equal(track.era, source.era);
    assert.equal(track.leakStatus, '');
    assert.ok(!track.url && !track.hasAudio && !nativeListeningUrl(track));
    assert.equal(track.duration || '', source.duration ? Math.floor(source.duration / 60)+':'+String(source.duration % 60).padStart(2,'0') : '');
  }
  assert.equal(addStudioSessions(tracks), tracks);
  assert.equal(filterCatalogTracks(tracks,{query:'studio session',status:'session'}).length,sessions.length);
  assert.equal(filterLibraryDetails(tracks,{type:'session'}).length,sessions.length);
  assert.deepEqual(filterCatalogTracks(tracks,{leakStatus:'leaked'}),[]);
});

test('honors existing source IDs, reviewed links, local edition evidence and distinct same-title sessions', () => {
  const local = {id:'my-session',title:example.title,version:example.version,era:example.era,status:'local',hasAudio:true};
  const skip = row => {
    const result = addStudioSessions([row]);
    assert.equal(result[0], row);
    assert.ok(!result.slice(1).some(track => track.sourceId === example.id));
  };
  for (const row of [local, {...local,era:''}, {...local,version:'',juicewrldIoId:example.id},
    {...local,version:'',sourceUrl:example.url}, {...local,version:'',source:'custom',sourceId:example.id},
    {...local,version:'',id:'juicewrldio-'+example.id}]) skip(row);
  const ordinary = {...local,version:'',status:'released'};
  assert.ok(addStudioSessions([ordinary]).some(track => track.sourceId === example.id));
  const wakeUp = addStudioSessions([]).filter(track => track.sourceId.startsWith('wake-up-') && track.title === 'Wake Up');
  assert.equal(wakeUp.length,2);
  const ambiguous = {id:'unknown',status:'session',title:wakeUp[0].title,version:wakeUp[0].version};
  assert.equal(addStudioSessions([ambiguous]).filter(t => wakeUp.some(row=>row.sourceId===t.sourceId)).length,2);
  assert.equal(addStudioSessions([{...ambiguous,era:wakeUp[0].era}]).filter(t => wakeUp.some(row=>row.sourceId===t.sourceId)).length,1);
  const matcher = playlistMatcher(wakeUp);
  for (const track of wakeUp) assert.equal(matcher(playlistTrackRef(track)),track);
});

test('provider sync and exact artwork never replace a studio session with another recording', () => {
  const session = addStudioSessions([]).find(track => track.sourceId === example.id);
  const {tracks,added} = mergeApiCatalog([session],[{id:12,category:'released',name:session.title,version_title:session.version}]);
  assert.equal(added,1);
  assert.deepEqual(tracks[0],session);
  assert.equal(tracks[1].sourceId,'12');
  const local = {id:'my-song',title:session.title,version:session.version,status:'released',favorite:true};
  const refresh = mergeApiCatalog([session,local],[{id:12,category:'released',name:session.title,version_title:session.version}]);
  assert.equal(refresh.added,0);
  assert.equal(refresh.tracks[1].sourceId,'12');
  assert.equal(refresh.tracks[1].id,'my-song');
  const other = {id:'10-feet-drfl',title:session.title,status:'released',cover:'different.jpg'};
  const exact = {id:example.id,title:session.title,status:'session',cover:'session.jpg'};
  const artwork = {juicewrldArtwork:{tracks:[other,exact]},coverIndex:{names:{'10 feet':'wrong.jpg'}}};
  assert.equal(resolveJuicewrldTrackEntry(session,artwork),exact);
  assert.equal(resolveTrackArtwork(session,artwork),'session.jpg');
  assert.equal(resolveTrackArtwork({...session,sourceId:'missing'},artwork),'');
  assert.equal(resolveTrackArtwork({...session,sourceId:other.id},artwork),'');
});

test('boot migration preserves deletion, leaves a full saved library intact, and can retry', () => {
  const saved = [{id:'my-file',title:'Private file',status:'local',hasAudio:true,favorite:true}];
  const key = 'library', values = new Map([[key,JSON.stringify(saved)]]);
  let full = true;
  const storage = {
    getItem:k => values.get(k) ?? null,
    setItem(k,v) {
      if (full && k===key) throw new DOMException('Full','QuotaExceededError');
      values.set(k,v);
    }
  };
  assert.equal(seedStudioSessions(saved,storage,key),saved);
  assert.deepEqual(JSON.parse(values.get(key)),saved);
  full = false;
  const expanded = seedStudioSessions(saved,storage,key);
  assert.equal(expanded.length,saved.length+sessions.length);
  assert.deepEqual(JSON.parse(values.get(key)),expanded);
  const edited = expanded.slice(0,-1);
  edited[1] = {...edited[1],favorite:true};
  storage.setItem(key,JSON.stringify(edited));
  const restored = JSON.parse(values.get(key));
  assert.equal(seedStudioSessions(restored,storage,key),restored);
  assert.equal(restored[1].favorite,true);
  assert.equal(restored.length,expanded.length-1);
});
