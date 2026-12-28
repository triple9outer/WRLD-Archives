import test from 'node:test';
import assert from 'node:assert/strict';
import {surfacedEntries, filterSurfacedEntries} from './surfaced-timeline.mjs';

test('a surfaced entry needs a full valid calendar date and a leak or studio session', () => {
  const base = {id:'leak-v1',title:'Sample',status:'leaked',surfaced:'2024-02-29'};
  const dates = ['2023-02-29','2025-01','2025-00-01','2025-02-30',null,''];
  const records = dates.map((surfaced,i) => ({...base,id:String(i),surfaced}));
  records.push({...base, status:'released'}, {...base,status:'unsurfaced'});
  records.push(base, {...base,id:'studio',status:'session',surfaced:'2024-12-31'});
  const entries = surfacedEntries(records);
  assert.deepEqual(entries.map(item=>item.row.id), ['studio','leak-v1']);
  assert.equal(entries[1].date.toISOString(),'2024-02-29T00:00:00.000Z');
});

test('year, status and search apply together and preserve exact edition IDs', () => {
  const sample = {status:'leaked',title:"Don’t Go",era:'OUT',surfaced:'2025-12-30'};
  const entries = surfacedEntries([
    {...sample,id:'v2',version:'v2'},
    {...sample,id:'v1',version:'v1'},
    {...sample,id:'session',version:'v2 studio',status:'session'},
    {...sample,id:'old',version:'v2',surfaced:'2023-12-30'}
  ]);
  const query = {year:'2025',status:'leaked',query:'out dont v2'};
  assert.deepEqual(filterSurfacedEntries(entries,query).map(item=>item.row.id),['v2']);
  assert.deepEqual(filterSurfacedEntries(entries,{...query,year:'2018'}),[]);
});
