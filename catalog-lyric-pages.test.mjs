import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCatalogLyricPages} from './scripts/build-catalog-lyric-pages.mjs';
import {catalogLyricPage} from './catalog-lyric-pages.mjs';

const app={id:'99',name:'Signal',category:'unreleased',length:'3:19',era:'WOD',record_dates:'Recorded August 7-8, 2018.',track_titles:['Signal']};
const source={id:'signal-take',title:'Signal (v1.3)',duration:{seconds:199},era:'WOD',dates:{recorded:{date:'2018-08-07'}},versionLabel:'v1.3',family:'signal',status:'leaked',hasLyrics:true};
const page=(entry,songs)=>buildCatalogLyricPages([entry],songs)['99'];

test('a uniquely corroborated revision needs the recording day, exact length, era, and compatible credits',()=>{
  assert.equal(page(app,[source]),source.id);
  for(const different of [{length:'3:18'},{record_dates:'August 8, 2018'},{era:'OUT'},{name:'Signal (feat. Example)'},{name:'Signal (v2)'},{name:'Signal (v1.2)'}])
    assert.equal(page({...app,...different},[source]),undefined);
  assert.equal(page({...app,name:'Signal (v1)'},[source]),source.id);
});
test('a competing take with no lyrics still makes an unnumbered track ambiguous',()=>{
  assert.equal(page(app,[source,{...source,id:'signal-other',title:'Signal (v2)',hasLyrics:false}]),undefined);
});
test('an unmarked track cannot inherit a remixed, stem-edited or OG take from the refined title match',()=>{
  for(const label of ['Remix · v1.3','Stem edit · v1.3','OG · v1.3','Slowed · v1.3'])
    assert.equal(page(app,[{...source,versionLabel:label}]),undefined);
});
test('an OG label on an otherwise identical title still requires positive corroboration',()=>{
  const original={...source,title:'Signal',versionLabel:'Solo · OG'};
  assert.equal(page({...app,record_dates:'',length:'',era:''},[original]),undefined);
  assert.equal(page(app,[original]),original.id);
});
test('release listings select the matching album, including its explicitly named reissue',()=>{
  const entry={...app,category:'released',album:'First Album'};
  const song={...source,title:'Signal',status:'released',versionLabel:'First Album (First Reissue) · track 5',project:'first-album-first-reissue'};
  assert.equal(page(entry,[song,{...song,id:'the-single',project:'singles',versionLabel:'Single · Jan 2019'}]),song.id);
});
test('a separate TV mix requires the same named mix, length, and version',()=>{
  const entry={...app,category:'released',name:'Signal (TV Mix) [v1]',era:'DRFL (TV)'};
  const mix={...source,title:entry.name,status:'misc',versionLabel:'TV Mix · v1'};
  assert.equal(page(entry,[mix]),mix.id);
  assert.equal(page({...entry,name:'Signal'},[mix]),undefined);
  assert.equal(page(entry,[{...mix,hasLyrics:false}]),undefined);
  assert.equal(page(entry,[{...mix,title:'Signal (TV Mix) [v2]'}]),undefined);
});
test('catalog pages use audited source identifiers only',()=>{
  assert.match(catalogLyricPage({source:'juicewrldapi',sourceId:'94023'}),/^https:\/\/juicewrld\.io\/song\/i-swear-jute$/);
  assert.equal(catalogLyricPage({source:'local-drive',sourceId:'94023'}),'');
});
test('reviewed feature billing is tied to the exact source IDs, length and date',()=>{
  const entry={...app,id:'94260',name:'whoa (mind in awe) [Remix] {with XXXTENTACION}',category:'released',length:'3:16',release_date:'Released May 30, 2025.'};
  const reviewed={...source,id:'whoa-post',title:'whoa (mind in awe) [Remix] {feat. Juice WRLD}',duration:{seconds:196},status:'released',versionLabel:'Single · May 2025',dates:{released:{date:'2025-05-30'}}};
  assert.equal(pageFor(entry,reviewed),'whoa-post');
  assert.equal(pageFor({...entry,release_date:'Released May 30, 2019.'},reviewed),undefined);
  assert.equal(pageFor(entry,{...reviewed,hasLyrics:false}),undefined);
  function pageFor(row,song) { return buildCatalogLyricPages([row],[song])[row.id]; }
});
