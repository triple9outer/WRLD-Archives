import test from 'node:test';
import assert from 'node:assert/strict';
import { exactOriginalPage, originalByTitleVersion as match, originalLrcRecordings } from './original-lrc-match.mjs';
import ids from './juicewrldio-lrc-index.mjs';

test('every original is attached once under its own source identity and searchable song label',()=>{
  assert.deepEqual(new Set(originalLrcRecordings.map(row=>row.id)),new Set(ids));
  assert.equal(originalLrcRecordings.length, ids.length);
  assert.ok(originalLrcRecordings.every(row=>row.title.trim() && row.status.trim()));
});
test('title and version can come from a file, a version field, or corroborated edition metadata',()=>{
  const title='High Tide';
  for(const row of [
    {title:'02 - Juice WRLD - High_Tide (v1.1).mp3'},
    {title:'Juice WRLD – High Tide VERSION 1.1.FLAC'},
    {title:'High Tide',version:'V1.1'},
    {title,source:'juicewrldapi',sourceId:'94348',duration:'2:03',producers:'Rex Kudo',era:'OUT'}
  ]) assert.equal(match(row)?.id,'high-tide-out');
  for(const row of [
    {title},{title,version:'V1'},{title,version:'V1.10'},{title,version:'V1.1',duration:174},
    {title,version:'V1.1',remaster:true},{title,version:'V1.1',artist:'Someone else'},
    {title:'High Tide (v1.1) [Act II]'},{title:'High Tide (v1.1) [OG]'}
  ]) assert.equal(match(row),null,JSON.stringify(row));
});
test('timing cannot be assigned across demos, features, mixes, sessions and known length contradictions',()=>{
  assert.equal(match({title:'10 Feet (TV Mix)',version:'v1'})?.id,'10-feet-drfl-misc');
  assert.equal(match({title:'10 Feet'}),null);
  assert.equal(match({title:'Another Thing To Do It'})?.id,'another-thing-to-do-it-out');
  assert.equal(match({title:'Another Thing To Do It [Demo]'}),null);
  assert.equal(match({title:'Juice WRLD feat. Kid Cudi - All Life Long (v6).m4a'})?.id,'all-life-long-post-unreleased-4');
  assert.equal(match({title:'All Life Long (feat. Kid Cudi) [v6]',duration:'3:31'}),null);
  assert.equal(match({title:'Grateful',version:'v2',duration:'4:16'}),null);
  assert.equal(match({title:'Big Swag'}),null);
  assert.equal(match({title:'Big Swag',version:'V1'})?.id,'big-swag-wod');
  assert.equal(match({title:'Big Swag',version:'V2'})?.id,'big-swag-post');
  assert.equal(match({title:'Big Swag',version:'V2',leakStatus:'unleaked',status:'unreleased'}),null);
  assert.equal(match({title:'Big Swag [god mode] (v1)'}),null);
});

test('a catalog V1 cannot attach the upstream V1.4 file even if a source page was linked for reference',()=>{
  const page='https://juicewrld.io/song/rental-drfl';
  assert.equal(exactOriginalPage({title:'Rental',version:'V1.4',duration:'4:13'},page),page);
  assert.equal(exactOriginalPage({title:'Rental',version:'V1'},page),'');
  assert.equal(exactOriginalPage({title:'Rental',version:'V1.4',duration:'4:39'},page),'');
});
