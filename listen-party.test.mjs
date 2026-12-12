import assert from 'node:assert/strict';
import test from 'node:test';
import {createRoomKey, roomVerificationKey, roomTopic, signRoomState, verifyRoomState, expectedPosition} from './listen-party.mjs';
const state={mode:'playing',id:'file-a',etag:'"r2etag"',position:20}, time=1720000000000;
test('only the pinned host key can sign fresh increasing commands for this room',async()=>{
 const host=await createRoomKey(),other=await createRoomKey();assert.equal(host.privateKey.extractable,false);
 const key=await roomVerificationKey(host.publicKey);assert.equal(await roomTopic(host.publicKey),await roomTopic(host.publicKey));assert.notEqual(await roomTopic(other.publicKey),await roomTopic(host.publicKey));
 const payload=await signRoomState(host.privateKey,host.publicKey,6,state,time);
 assert.deepEqual(await verifyRoomState(payload,key,host.publicKey,5,time),{seq:6,stamp:time,state});
 assert.equal(await verifyRoomState(payload,key,host.publicKey,6,time),null);
 assert.equal(await verifyRoomState(payload,key,host.publicKey,5,time+61000),null);
 assert.equal(await verifyRoomState(payload,key,other.publicKey,5,time),null);
 const wrong=await signRoomState(other.privateKey,host.publicKey,7,state,time);assert.equal(await verifyRoomState(wrong,key,host.publicKey,0,time),null);
 assert.equal(await verifyRoomState({...payload,text:payload.text.replace('playing','paused')},key,host.publicKey,0,time),null);
});
test('party only accepts bounded recording identifiers, state, and positions',async()=>{
 const host=await createRoomKey(),key=await roomVerificationKey(host.publicKey);
 for(const altered of [{...state,id:'https://example.org/private'},{...state,position:-1},{...state,mode:'bogus'},{...state,rate:17}]){
  const p=await signRoomState(host.privateKey,host.publicKey,1,altered,time);assert.equal(await verifyRoomState(p,key,host.publicKey,0,time),null);
 }
 await assert.rejects(()=>roomVerificationKey('bad'));
 assert.equal(expectedPosition({state,stamp:time},30,time+900),20.9);
 assert.equal(expectedPosition({state:{...state,mode:'paused'},stamp:time},30,time+900),20);
 assert.equal(expectedPosition({state,stamp:time},21,time+9000),21);
});
