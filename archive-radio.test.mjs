import { test } from 'node:test';
import assert from 'node:assert/strict';
import { radioSet, radioStations } from './archive-radio.mjs';

test('stations include playable catalog IDs once and retain alternate versions', () => {
  const tracks = [
    {id:'1', title:'Alpha', status:'released', era:'Outsiders', favorite:true, hasAudio:true, audioStorage:'drive'},
    {id:'2', title:'Alpha', status:'unreleased', era:'outsiders', version:'v2', hasCloud:true},
    {id:'3', title:'Session', status:'session', era:'', hasAudio:true},
    {id:'4', title:'Metadata only', status:'released', era:'Another era', url:'https://example.org'},
    {id:'1', title:'Another reference', hasCloud:true},
    {title:'Missing ID', hasAudio:true}
  ];
  const byId = new Map(radioStations(tracks, t => t.hasAudio || t.hasCloud).map(s => [s.key, s.tracks.map(t => t.id)]));
  assert.deepEqual(Object.fromEntries(byId), {
    all:['1','2','3'], released:['1'], unreleased:['2'], sessions:['3'], liked:['1'], drive:['1'], 'era:outsiders':['1','2']
  });
  assert.deepEqual(radioStations([], () => true).map(s => [s.key,s.tracks.length]), [['all',0]]);
});

test('a refresh preserves the visible queue, updates its metadata and fills a removed entry', () => {
  const initial = ['a','b','c','d','e'].map(id=>({id}));
  const order = radioSet(initial, 3, [], () => 0);
  assert.deepEqual(order.map(s=>s.id), ['a','b','c']);
  const nextPool = [{id:'b',title:'Updated title'}, initial[2], initial[3], initial[4]];
  const next = radioSet(nextPool,3,order,()=>0);
  assert.deepEqual(next.map(s=>s.id), ['b','c','d']);
  assert.equal(next[0], nextPool[0]);
  assert.deepEqual(radioSet(nextPool,2,next), next.slice(0,2));
  assert.deepEqual(radioSet(nextPool,0,next), []);
});

test('a radio set is bounded and never repeats a recording or mutates the input order', () => {
  const pool = Array.from({length:120}, (_,i)=>({id:String(i)}));
  const set = radioSet(pool,500,[pool[0],pool[0]],()=>0.75);
  assert.equal(set.length,30);
  assert.equal(new Set(set.map(t=>t.id)).size,30);
  assert.deepEqual(pool.map(t=>t.id),Array.from({length:120},(_,i)=>String(i)));
});
