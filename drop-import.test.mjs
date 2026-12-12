import assert from 'node:assert/strict';
import test from 'node:test';
import { filesFromDrop } from './drop-import.mjs';
test('directory drops finish every batch and nested directory while keeping sidecar files', async()=>{
  const file=name=>({isFile:true,file:resolve=>resolve({name})});
  const dir=batches=>({isDirectory:true,createReader:()=>{let page=0;return {readEntries:resolve=>resolve(batches[page++] || [])}}});
  const folder=dir([[file('night.flac')],[dir([[file('night.lrc'),file('night.jpg')]])]]);
  const items=[{kind:'file',webkitGetAsEntry:()=>folder},{kind:'file',getAsFile:()=>({name:'two.mp3'})}];
  assert.deepEqual((await filesFromDrop({items})).map(f=>f.name),['night.flac','night.lrc','night.jpg','two.mp3']);
});
test('simple browser drops preserve the FileList, and file errors propagate before import',async()=>{
  assert.deepEqual(await filesFromDrop({files:[{name:'a.mp3'}]}),[{name:'a.mp3'}]);
  await assert.rejects(filesFromDrop({items:[{kind:'file',webkitGetAsEntry:()=>({isFile:true,file:(ok,fail)=>fail(Error('unavailable'))})}]}),/unavailable/);
});
