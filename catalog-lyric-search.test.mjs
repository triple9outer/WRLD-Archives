import test from 'node:test';
import assert from 'node:assert/strict';
import {assessSource,queriesFor,searchName} from './scripts/audit-lyric-sources.mjs';
import {catalogLyricSearch} from './catalog-lyric-search.mjs';
const spec={title:'Example (v2)',aliases:['Second Title'],duration:155,category:'unreleased',version:'v2',artistNames:['Juice WRLD'],album:''};
const sample={id:123,trackName:'Example (v2)',artistName:'Juice WRLD',albumName:'Demo',duration:155,hasPlainLyrics:true,hasSyncedLyrics:true,instrumental:false};
const results=(row,records)=>assessSource(row,new Map(queriesFor(row).map(q=>[q.key,{rows:records}])));
test('queries explicitly cover every alias and deduplicate equivalent names',()=>{
  const keys=queriesFor({...spec,aliases:['Example','Example (feat. A)','Second Title']});
  assert.equal(keys.length,2);
  assert.equal(searchName('Example [v2] (feat. A)'),'Example');
});
test('metadata picks the exact credited artist, take, duration and lyric availability',()=>{
  assert.equal(results(spec,[sample]).best.id,123);
  for(const changed of [{trackName:'Example'},{trackName:'Example (OG) [v2]'},{trackName:'Not the one'},{artistName:'Another singer'},{duration:158},{instrumental:true},{hasPlainLyrics:false,hasSyncedLyrics:false}])
    assert.equal(results(spec,[{...sample,...changed}]).best,null);
});
test('different editions or unverified snippet durations stay out of the lyric links',()=>{
  assert.equal(results(spec,[sample,{...sample,id:124,albumName:'Alternate demo'}]).state,'ambiguous');
  assert.equal(results({...spec,duration:0},[sample]).state,'no-duration');
  assert.equal(results({...spec,category:'unsurfaced'},[sample]).best,null);
  assert.equal(assessSource(spec,new Map()).state,'pending');
});
test('nearly identical duplicates can select their closer, time-synced source',()=>{
  assert.equal(results(spec,[{...sample,id:99,duration:154,hasSyncedLyrics:false},sample]).best.id,123);
});
test('source audits do not attach archive catalog matches to arbitrary local files',()=>{
  assert.equal(catalogLyricSearch({source:'local-drive',sourceId:'94023'}).state,'unsearched');
  assert.equal(catalogLyricSearch({source:'juicewrldapi',sourceId:'94023'}).state,'community');
});
test('an alternate-source JuiceHub link requires unique catalog identity and corroborating metadata',async()=>{
  const {hubMatchPages}=await import('./scripts/audit-lyric-sources.mjs');
  const a='<a class="archive-song" href="/songs/21/demo-title" data-song-id="21"><span class="archive-song-main"><strong>Demo Title (Second Title)</strong><span>WRLD on Drugs</span></span><span class="archive-badges"><span class="status-badge unreleased">Unreleased</span><span class="lyrics-badge">Lyrics</span></span></a>';
  const row={id:'test',name:'Demo Title',track_titles:['Demo Title','Second Title'],category:'unreleased',era:'WOD',record_dates:''};
  const candidate={...row,name:'Starlight',track_titles:['Starlight','Moonlight']};
  const card=a.replace('Demo Title (Second Title)','Starlight (Moonlight)');
  assert.deepEqual(hubMatchPages([candidate],card),{test:'/songs/21/demo-title'});
  assert.deepEqual(hubMatchPages([candidate,{...candidate,id:'other',name:'Starlight (v2)'}],card),{});
  assert.deepEqual(hubMatchPages([{...candidate,category:'unsurfaced'}],card),{});
  assert.deepEqual(hubMatchPages([candidate],card.replace('WRLD on Drugs','3 versions')),{});
});
test('fan accounts with a similar artist name never establish a catalog recording identity',()=>{
  assert.equal(results(spec,[{...sample,artistName:'Juice WRLD Archives'}]).best,null);
  assert.equal(results(spec,[{...sample,artistName:'Juice WRLD & Example Artist'}]).best?.id,sample.id);
});
test('a solo upload cannot stand in for a featured artist release',()=>{
  const collab={...spec,title:'Example (with Singer A) [v2]',guests:['singer a']};
  assert.equal(results(collab,[sample]).best,null);
  assert.equal(results(collab,[{...sample,artistName:'Juice WRLD & Singer A'}]).best?.id,sample.id);
});
