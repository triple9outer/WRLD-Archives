import test from 'node:test';
import assert from 'node:assert/strict';
import {randomRound,placeRank} from './fan-room.mjs';
test('ranks each distinct recording once and preserves chosen slots',()=>{
 const pool=[{id:'a'},{id:'a'},{id:'b'}];
 assert.deepEqual(randomRound(pool,5,()=>0).map(x=>x.id),['a','b']);
 const round={picks:['a','b'],cursor:0,slots:[null,null]};
 assert.equal(placeRank(round,1),true);
 assert.equal(placeRank(round,1),false);
 assert.equal(placeRank(round,0),true);
 assert.equal(placeRank(round,0),false);
 assert.deepEqual(round.slots,['b','a']);
});
