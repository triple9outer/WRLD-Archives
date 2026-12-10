import test from 'node:test';
import assert from 'node:assert/strict';
import { getReimaginedEntries, validateReimaginedProjects } from './reimagined-discography.mjs';

function project(id, count) {
  return { id, title: `Fixture ${id}`, fanMade: true, tracks: Array.from({ length: count }, (_, index) => ({ title: `${id} Track ${index + 1}`, status: index % 2 ? 'unreleased' : 'released' })) };
}

function completeFixture() {
  const outsiders = {
    id: 'the-outsiders', title: 'The Outsiders', fanMade: true,
    acts: [
      { id: 'act-one', title: 'Act I', tracks: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'] },
      { id: 'act-two', title: 'Act II', tracks: ['Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen'] },
      { id: 'act-three', title: 'Act III', tracks: ['Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'] },
    ],
  };
  return [outsiders, ...Array.from({ length: 6 }, (_, index) => project(`project-${index + 1}`, 20)), project('project-eight', 10)];
}

test('flattens The Outsiders in act order while retaining act and track positions', () => {
  const entries = getReimaginedEntries(completeFixture()[0]);
  assert.deepEqual(entries.map(entry => entry.title), ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty']);
  assert.deepEqual(entries.filter(entry => entry.actIndex === 1).map(entry => entry.trackIndex), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(entries[14].actTitle, 'Act III');
});

test('accepts exactly eight fan-made projects with 150 ordered track entries', () => {
  assert.deepEqual(validateReimaginedProjects(completeFixture()), []);
});

test('rejects invalid status, missing fan-made labels, and an incorrectly divided Outsiders project', () => {
  const projects = completeFixture();
  projects[0].acts.pop();
  projects[1].tracks[0].status = 'unknown';
  projects[2].fanMade = false;
  const problems = validateReimaginedProjects(projects);
  assert.ok(problems.some(problem => problem.includes('exactly three acts')));
  assert.ok(problems.some(problem => problem.includes('unsupported status')));
  assert.ok(problems.some(problem => problem.includes('must be marked fan-made')));
});
