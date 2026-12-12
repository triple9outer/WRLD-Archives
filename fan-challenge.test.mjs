import assert from 'node:assert/strict';
import test from 'node:test';
import {dailyListeningChallenge,previewRange,mysteryHint} from './fan-challenge.mjs';
const date=new Date('2026-12-12T16:20:00Z');
const songs=Array.from({length:30},(_,i)=>({catalogId:String(i),size:123456,etag:'"'+i+'"',title:'Example '+(i%10),version:'v'+(i%2+1)}));

test('daily round is independent of source ordering and excludes indistinguishable answers',()=>{
 const a=dailyListeningChallenge(songs,date);assert.deepEqual(a,dailyListeningChallenge([...songs].reverse(),date));assert.equal(a.options.length,4);
 assert.equal(new Set(a.options.map(x=>x.title+' '+x.version)).size,4);assert.ok(a.options.includes(a.target));
 const updated=dailyListeningChallenge([...songs,{catalogId:'new',size:2,etag:'"etag"',title:'New'}],date,a.target.catalogId+'|'+a.target.etag);assert.equal(updated.target,a.target);
 assert.notEqual(dailyListeningChallenge(songs,new Date('2026-12-13T00:00:00Z')).target.catalogId,a.target.catalogId);
});
test('preview is bounded by media length and tiny or unavailable libraries have no invented answers',()=>{
 assert.equal(dailyListeningChallenge([{catalogId:'header',title:'No public revision'}],date),null);
 assert.equal(dailyListeningChallenge([songs[0]],date).options.length,1);assert.deepEqual(previewRange(200),{start:24,end:32});assert.deepEqual(previewRange(4),{start:0,end:4});assert.equal(previewRange(Infinity),null);
});
test('listener-selected hints only expose supplied facts',()=>{assert.match(mysteryHint(songs[0],'initial'),/“E”/);assert.match(mysteryHint(songs[0],'album'),/no project listed/);assert.match(mysteryHint(songs[0],'words'),/2 words/);});
