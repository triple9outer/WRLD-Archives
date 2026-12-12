import test from 'node:test';import assert from 'node:assert/strict';
import {trackConnections} from './track-connections.mjs';
test('title aliases and exact credits lead to distinct related recordings',()=>{
  const a={id:'a',title:'Hold On (v1)',producers:'X & Y',features:'Juice WRLD, Nova'},
  b={id:'b',title:'Still Here',altTitles:['Hold On'],producers:'X',features:'Nova'},
  c={id:'c',title:'Holding On',producers:'Xavier',features:'Juice WRLD'};
  const {versions,credits}=trackConnections(a,[a,b,c]);
  assert.deepEqual(versions,[b]);assert.deepEqual(credits.map(x=>[x.name,x.tracks]),[['X',[b]],['Nova',[b]]]);
});
