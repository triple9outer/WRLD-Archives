import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
const origin = 'https://archive.example';

function offlineFetch(entries, path, mode) {
  const handlers = {};
  vm.runInNewContext(source, {
    URL, Response, fetch: async () => { throw new TypeError('Offline'); },
    caches: {
      open: async () => ({
        match: async key => entries.get(typeof key === 'string' ? key : new URL(key.url).pathname)
      })
    },
    self: { location: { origin }, addEventListener: (event, handle) => { handlers[event] = handle; } }
  });
  let result;
  handlers.fetch({ request: { method: 'GET', url: origin + path, mode }, respondWith: response => { result = response; } });
  return result;
}

test('offline deep links and redirected navigation entries use the final app shell', async () => {
  const shell = { redirected: false }, redirected = { redirected: true }, page = { redirected: false };
  const entries = new Map([['./', shell], ['./index.html', redirected], ['/index.html', redirected], ['/guide', page]]);
  assert.equal(await offlineFetch(entries, '/?view=listen', 'navigate'), shell);
  assert.equal(await offlineFetch(entries, '/index.html', 'navigate'), shell);
  assert.equal(await offlineFetch(entries, '/guide', 'navigate'), page);
});

test('an offline asset miss never returns the app shell', async () => {
  const response = await offlineFetch(new Map([['./', new Response('shell')]]), '/missing.mjs', 'cors');
  assert.equal(response.type, 'error');
});
