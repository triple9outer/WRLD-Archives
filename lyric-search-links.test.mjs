import test from 'node:test';
import assert from 'node:assert/strict';
import {lyricSearchLinks,seedLyricPage,setLyricSearchLinks} from './lyric-search-links.mjs';
const query = link=>new URL(link).searchParams.get('q');
test('search keeps the exact take and collaborators and does not duplicate what is already in the title',()=>{
  const links=lyricSearchLinks({title:'High Tide (V1.1)',version:'V1.1',features:'Juice WRLD & Guest'});
  assert.equal(query(links.genius),'High Tide (V1.1) Juice WRLD Guest');
  assert.equal(query(links.web),'High Tide (V1.1) Juice WRLD Guest lyrics');
  assert.equal(query(lyricSearchLinks({title:'Different',version:'Remaster · LQ',remaster:true,features:'G Herbo'}).genius),'Different Remaster · LQ Juice WRLD G Herbo');
  assert.equal(query(lyricSearchLinks({title:'The Tide',artist:'Another Artist',status:'local'}).genius),'The Tide Another Artist');
});
test('links encode punctuation safely and clear when switching away from a song',()=>{
  const links=lyricSearchLinks({title:'A & B? #one / "remix"',version:'v3.2'});
  assert.equal(new URL(links.web).origin,'https://www.google.com');
  assert.equal(query(links.web),'A & B? #one / "remix" v3.2 Juice WRLD lyrics');
  const node=()=>({removeAttribute(key){delete this[key]}});
  const genius=node(),web=node();setLyricSearchLinks({title:'A'},genius,web);assert.ok(genius.href);assert.ok(web.href);
  setLyricSearchLinks(null,genius,web);assert.equal(genius.href,undefined);assert.ok(web.hidden);
});
test('reviewed seed links distinguish alternate recordings, status, album, metadata, and remasters',()=>{
  const tide={title:'High Tide',status:'unreleased',era:'OUT',duration:'2:03',version:'V1.1',producers:'Rex Kudo'};
  assert.match(seedLyricPage(tide),/high-tide-out$/);
  assert.match(seedLyricPage({...tide,era:'AFF',duration:'2:54',version:'',producers:'CYLAD'}),/high-tide-aff$/);
  for(const change of [{version:'V2'},{era:'AFF'},{remaster:true},{publishedCloudId:'new'},{audioStorage:'drive'},{features:'Another Artist'}]) assert.equal(seedLyricPage({...tide,...change}),'');
  const released={title:'Wasted',status:'released',album:'Goodbye & Good Riddance'};
  assert.match(seedLyricPage(released),/wasted-gbgr$/);
  assert.equal(seedLyricPage({...released,album:'Single'}),'');
  assert.equal(seedLyricPage({...released,source:'juicewrldapi',sourceId:'999'}),'');
});
