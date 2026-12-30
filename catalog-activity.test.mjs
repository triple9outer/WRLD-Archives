import test from 'node:test';
import assert from 'node:assert/strict';
import {refreshActivity} from './scripts/refresh-catalog-activity.mjs';
import snapshot from './catalog-activity.mjs';

const now=Date.parse('2026-12-30T12:00:00Z');
const at='2026-12-30T08:00:00Z';
function event(id,kind='song.updated',overrides={}){
  return {id,kind,title:'Track '+id,at,subject:{type:'song',id:'song-'+id},song:{id:'song-'+id},...overrides};
}
const page=(data,nextBefore=null)=>({ok:true,json:async()=>({data,meta:{nextBefore}})});
test('catalog reports retain only safe display metadata from permitted event kinds',async()=>{
  const rows=[
    event(4,'session.announced',{title:'Track\u202e\nName',detail:'untrusted extra',url:'https://example.com/file'}),
    event(3,'project.updated',{subject:{type:'project',id:'disc'},song:null}),
    event(2,'member.joined'),event(1,'file.added',{subject:{type:'song',id:'../bad'}})
  ];
  const result=await refreshActivity(null,{now,request:async url=>{
    assert.equal(url.origin,'https://juicewrld.io');assert.equal(url.pathname,'/api/v1/updates');
    assert.equal(url.searchParams.has('kind'),false);
    return page(rows);
  }});
  assert.deepEqual(result.entries.map(r=>[r.id,r.title,r.editionId]),[[4,'Track Name','song-4'],[3,'Track 3','']]);
  assert.ok(result.entries.every(r=>Object.keys(r).sort().join(',')==='at,editionId,id,kind,label,title'));
});
test('bounded activity deduplicates boundary events, stays deterministic, and can resume after a failure',async()=>{
  const rows=Array.from({length:48},(_,i)=>event(50-i));
  const request=async url=>url.searchParams.has('before')?page(rows.slice(19)):page(rows.slice(0,20),'1798617600000.1');
  const first=await refreshActivity(null,{now,request});
  assert.equal(first.entries.length,40);
  assert.equal(new Set(first.entries.map(r=>r.id)).size,40);
  assert.equal(first.entries.at(-1).id,11);
  const saved=JSON.stringify(first);
  await assert.rejects(refreshActivity(first,{now,request:async url=>url.searchParams.has('before')?{ok:false,status:503}:page([event(52)],'1798617600000.1')}));
  assert.equal(JSON.stringify(first),saved);
  assert.deepEqual(await refreshActivity(first,{now,request}),first);
});
test('the shipped activity snapshot contains at most 40 unique events in newest-first order',()=>{
  const rows=snapshot.entries;
  assert.ok(rows.length<=40);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  assert.ok(rows.every((r,i)=>r.title && r.label && Number.isFinite(Date.parse(r.at)) && (!i || r.at<=rows[i-1].at)));
});
