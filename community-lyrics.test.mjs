import test from 'node:test';
import assert from 'node:assert/strict';
import { readCommunityLyrics } from './community-lyrics.mjs';

const page='https://juicewrld.io/song/test-demo';
const fixture={song:{id:'test-demo',url:page},synced:true,from:null,plain:'A test line',lines:[{text:'A test line',startMs:1234}]};
test('a matching version uses measured milliseconds, credited read-only text and HTTP caching',async t=>{
  const lookup=t.mock.method(globalThis,'fetch',async()=>Response.json({data:fixture}));
  const result=await readCommunityLyrics(page);
  assert.equal(result.text,'[00:01.234]A test line');
  assert.equal(result.readOnly,true);assert.equal(result.page,page);
  const [url,opts]=lookup.mock.calls[0].arguments;
  assert.equal(url,'https://juicewrld.io/api/v1/songs/test-demo/lyrics');
  assert.equal(opts.credentials,'omit'); assert.equal(opts.cache,undefined);
});
test('timing from another release and partially missing timing are displayed as plain words',async t=>{
  const data={...fixture,from:{url:'https://juicewrld.io/song/another-take'}};
  t.mock.method(globalThis,'fetch',async()=>Response.json({data}));
  const result=await readCommunityLyrics(page);
  assert.equal(result.page,data.from.url);assert.equal(result.text,fixture.plain);
  data.from=null;data.lines=[{text:'A test line',startMs:null}];
  assert.equal((await readCommunityLyrics(page)).text,fixture.plain);
});
test('untrusted addresses, wrong song IDs, and unavailable responses are ignored',async t=>{
  const lookup=t.mock.method(globalThis,'fetch',async()=>Response.json({data:{...fixture,song:{id:'wrong',url:page}}}));
  assert.equal(await readCommunityLyrics(page.replace('juicewrld.io','example.org')),null);
  assert.equal(lookup.mock.callCount(),0);assert.equal(await readCommunityLyrics(page),null);
  lookup.mock.mockImplementation(()=>Promise.resolve(new Response(null,{status:429})));
  assert.equal(await readCommunityLyrics(page),null);
});
