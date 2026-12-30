import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {reportedLeaks} from './latest-leaks.mjs';
import {LATEST_LEAKS} from './latest-leaks-config.mjs';
import {catalogLyricPage} from './catalog-lyric-pages.mjs';
import {listeningRecordings,listeningSourceById,listeningSourceForTrack,listeningVersionsFor,searchListeningSources} from './listening-sources.mjs';
import {collectListeningRows} from './scripts/refresh-listening-sources.mjs';

test('the listening index is unique by exact provider edition and links only to attributed song pages',()=>{
  assert.ok(listeningRecordings.length>2000);
  assert.equal(new Set(listeningRecordings.map(row=>row.id)).size,listeningRecordings.length);
  for (const row of listeningRecordings) {
    assert.equal(typeof row.hasAudio,'boolean');
    assert.ok(row.title && ['leaked','released','session','unsurfaced','misc'].includes(row.status));
    assert.match(row.id,/^[a-z0-9_-]+$/);
    assert.equal(row.url,'https://juicewrld.io/song/'+row.id);
    assert.equal(listeningSourceById(row.id),row);
  }
  assert.equal(listeningSourceById('10 Feet'),null);
  assert.equal(listeningSourceById('https://different.test'),null);
});

test('the refresh validates the complete catalog before replacing the snapshot',async()=>{
  const song=(id,status)=>({id,status,hasAudio:true,title:'Same title',url:'https://juicewrld.io/song/'+id});
  const urls=[];
  const released=song('recording-release','released'), leaked=song('recording-v2','leaked'), misc=song('recording-misc','misc');
  released.cover='https://juicewrld.io/art/'+'a'.repeat(40)+'.jpg';
  leaked.dates={surfaced:{date:'2026-12-24'}};misc.cover='https://example.test/file.mp3';
  const meta={total:3,offset:0,next:null};
  const collected=await collectListeningRows(async url=>{
    urls.push(url);
    if (urls.length===1) return {data:[released],meta:{...meta,next:url+'&offset=1'}};
    return {data:[misc,leaked],meta:{...meta,offset:1}};
  });
  assert.deepEqual(collected.map(row=>row[0]),['recording-misc','recording-release','recording-v2']);
  assert.deepEqual(collected.map(row=>row.slice(9)),[['',''],['','a'.repeat(40)+'.jpg'],['2026-12-24','']]);
  for (const data of [[released,leaked],[released,released,leaked],[released,leaked,{...misc,hasAudio:undefined}],
    [released,leaked,{...misc,url:'https://another.test/song/edition'}]]) {
    await assert.rejects(collectListeningRows(async()=>({data,meta})));
  }
  await assert.rejects(collectListeningRows(async()=>({data:[released],meta:{...meta,next:'https://another.test/?offset=1'}})));
});

test('search retains separate song versions, releases and playable session edits',()=>{
  const ids=(query,status)=>searchListeningSources(query,status).map(row=>row.id);
  const released=searchListeningSources('10 feet','released');
  assert.ok(released.some(row=>row.id==='10-feet-drfl'));
  assert.ok(released.every(row=>row.status==='released'));
  const v12=ids('10 feet v1.2','leaked');
  const v1=ids('10 feet v1','leaked');
  const v3=ids('10 FEET V3','leaked');
  assert.ok(v12.includes('10-feet-drfl-unreleased'));
  assert.ok(!v12.includes('10-feet-drfl-unreleased-2'));
  assert.ok(!v1.includes('10-feet-drfl-unreleased'));
  assert.ok(v3.includes('10-feet-drfl-unreleased-2'));
  assert.ok(!v3.includes('10-feet-drfl-unreleased'));
  assert.ok(ids('10 feet','session').includes('10-feet-drfl-sessions--edit-jw81b5ae'));
  assert.ok(!ids('10 feet','session').includes('10-feet-drfl-sessions'));
  assert.ok(ids('10 feet','studio').includes('10-feet-drfl-sessions'));
  assert.ok(!ids('10 feet','studio').includes('10-feet-drfl-sessions--edit-jw81b5ae'));
  assert.equal(listeningSourceById('10-feet-drfl-sessions').hasAudio,false);
  assert.ok(ids('10 feet','misc').includes('10-feet-drfl-misc'));
  assert.ok(searchListeningSources('', 'unsurfaced').length > 0);
  assert.ok(!ids('10 feet','released').includes('10-feet-drfl-unreleased-2'));
  const tides=ids('high tide','leaked');
  assert.ok(tides.includes('high-tide-aff') && tides.includes('high-tide-out'));
});

test('the Latest leaks list references unique catalog editions, matching drive IDs and bundled covers',()=>{
  const editions=new Set(), nativeIds=new Set();
  for (const entry of LATEST_LEAKS) {
    const {editionId,nativeSourceId,cover}=entry;
    const row=listeningSourceById(editionId);
    assert.ok(row,editionId);
    assert.equal(row.status,'leaked',editionId);
    assert.ok(!editions.has(editionId),editionId);
    editions.add(editionId);
    if (nativeSourceId!==undefined) {
      assert.match(nativeSourceId,/^[1-9]\d*$/);
      assert.ok(!nativeIds.has(nativeSourceId),nativeSourceId);
      nativeIds.add(nativeSourceId);
      assert.equal(catalogLyricPage({source:'juicewrldapi',sourceId:nativeSourceId}),row.url,editionId);
    }
    if (cover!==undefined) {
      assert.match(cover,/^\.\/assets\/covers\/[\w-]+\.(?:jpe?g|png|webp|avif)$/i);
      const file=statSync(new URL(cover,import.meta.url));
      assert.ok(file.isFile() && file.size>0,cover);
      assert.equal(row.cover,cover);
    }
  }
});

test('the three corrected editions appear in Leaked without inventing dates or new source playback associations',()=>{
  for (const id of ['bring-back-actavis-plz-out','time-zones-drfl','two-of-me-gbgr']) {
    const row=listeningSourceById(id);
    assert.equal(row.surfaced,reportedLeaks.get(id)?.surfaced || '',id);
    assert.ok(searchListeningSources(row.title,'leaked').includes(row));
    assert.ok(!searchListeningSources(row.title,'unsurfaced').includes(row));
    if (row.sourceStatus==='unsurfaced') {
      assert.equal(listeningSourceForTrack({title:row.title,status:'unreleased',leakStatus:'leaked'},row.url),null);
    }
  }
});

test('reviewed catalog links require playable, compatible editions even for songs without timed lyrics',()=>{
  const item={title:'Jet Lag',version:'V1.1',status:'unreleased',duration:'2:35'};
  const page='https://juicewrld.io/song/jet-lag-out';
  assert.equal(listeningSourceForTrack(item,page)?.id,'jet-lag-out');
  for (const changes of [{version:'V1'},{status:'released'},{sourceCategory:'unsurfaced'},
    {leakStatus:'unleaked'},{version:'V1.1 · session edit'},{duration:'3:35'},{remaster:true}]) {
    assert.equal(listeningSourceForTrack({...item,...changes},page),null);
  }
  assert.equal(listeningSourceForTrack(item,page+'?copy=1'),null);
  assert.equal(listeningSourceForTrack(item,'https://juicewrld.io/song/10-feet-drfl-sessions'),null);
  assert.equal(listeningSourceForTrack(item,''),null);
});

test('Versions follows exact catalog families across releases, remixes, sessions and alternate titles',()=>{
  const versions=listeningVersionsFor('lucid-dreams-gbgr');
  const family=listeningRecordings.filter(record=>record.family==='lucid-dreams');
  assert.deepEqual(new Set(versions),new Set(family));
  for (const member of versions) {
    assert.equal(member.family,'lucid-dreams');
    assert.equal(listeningVersionsFor(member.id),versions);
    assert.equal(member,listeningSourceById(member.id));
  }
  assert.equal(versions.find(row=>row.id==='lucid-dreams-gbgr-released').duration,240);
  assert.equal(versions.find(row=>row.id==='lucid-dreams-jw999-sessions').hasAudio,false);
  assert.ok(versions.some(row=>row.title==='lucid dreams (forget me)'));
});

test('Versions keeps identical titles in different source families apart and rejects title lookups',()=>{
  const session=listeningSourceById('all-talk-gbgr-sessions');
  const unrelated=listeningSourceById('all-talk-drfl');
  assert.equal(unrelated.title,session.title);
  const versions=listeningVersionsFor('all-talk-gbgr');
  assert.ok(versions.includes(session));
  assert.ok(!versions.includes(unrelated));
  assert.deepEqual(listeningVersionsFor('High Tide'),[]);
  const affliction=listeningVersionsFor('high-tide-aff');
  assert.ok(affliction.includes(listeningSourceById('high-tide-aff')));
  assert.ok(!affliction.includes(listeningSourceById('high-tide-out')));
  assert.ok(affliction.every(row=>row.family===listeningSourceById('high-tide-aff').family));
});
