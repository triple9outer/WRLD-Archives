import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { displayEdition } from './catalog.mjs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

function playerFunction(name) {
  const start = html.indexOf('\n  function ' + name + '(');
  assert.notEqual(start, -1, 'Missing player function ' + name);
  const firstLine = html.indexOf('\n', start + 1);
  if (html[firstLine - 1] === '}') return html.slice(start, firstLine);
  const end = html.indexOf('\n  }', firstLine);
  return html.slice(start, end + 4);
}

function historyPanel({tracks = [], historyIds}) {
  const historyRows = {innerHTML: ''};
  const cloudAudioByKey = new Map();
  const render = runInNewContext([
    html.match(/^  const esc=.*$/m)[0],
    ...['displayTitle', 'playbackTrackForCloud', 'queuedCloudTrack', 'trackForPlaybackId',
      'listeningHistoryTitle', 'renderHistoryRows'].map(playerFunction),
    'renderHistoryRows',
  ].join('\n'), {
    tracks, historyIds, displayEdition, cloudAudioByKey, duplicateDisplayNames: new Map(),
    document: {querySelector: () => historyRows, getElementById: () => historyRows},
  });
  return {
    render() { render(); return historyRows.innerHTML; },
    index(item) { cloudAudioByKey.set('catalog:' + item.catalogId, item); },
  };
}

function replayIds(markup) {
  return Array.from(markup.matchAll(/data-history-play="([^"]+)"/g), match => match[1]);
}

test('history restores both same-titled cloud editions by exact ID when the cloud index arrives', () => {
  const first = {catalogId: 'set/1:take+a', title: 'Night & Day', version: 'V1'};
  const second = {...first, catalogId: 'set/1:take.a', version: 'V2'};
  const ids = ['public-cloud-' + second.catalogId, 'local-song', 'public-cloud-' + first.catalogId];
  const panel = historyPanel({tracks: [{id:'local-song', title:'Local recording', hasAudio:true}], historyIds:Object.freeze(ids)});
  assert.deepEqual(replayIds(panel.render()), ['local-song']);

  panel.index(first);
  panel.index(second);
  const markup = panel.render();
  assert.deepEqual(replayIds(markup), ids);
  assert.match(markup, /V2[\s\S]*Local recording[\s\S]*V1/);
  assert.match(markup, /Night &amp; Day/);
});

test('missing entries do not use up the thirty visible history slots or erase saved IDs', () => {
  const tracks = Array.from({length:31}, (_,i) => ({id:'local-' + i, title:'Recording ' + i, hasAudio:true}));
  const historyIds = Object.freeze(tracks.flatMap((track, i) => ['public-cloud-missing-' + i, track.id]));
  const panel = historyPanel({tracks, historyIds});
  assert.deepEqual(replayIds(panel.render()), tracks.slice(0, 30).map(track => track.id));
  assert.equal(historyIds.length, 62);
});
