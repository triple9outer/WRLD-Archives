import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beginSpotifyConsent, readSpotifyConsent, privateAuthFetch } from './spotify-session.mjs';

const origin = 'https://project.example';
const tokenUrl = origin + '/auth/v1/token?grant_type=pkce';
const user = { id: 'listener', identities: [{ provider: 'spotify', identity_data: { sub: 'spotify-account' } }] };
const verifier = 'test-verifier';
const challenge = createHash('sha256').update(verifier).digest('base64url');
const intent = { userId: user.id, challenge };
const result = { user, access_token: 'wrld', provider_token: 'spotify-access', provider_refresh_token: 'spotify-refresh' };
const reply = () => Response.json(result);
const request = { method: 'POST', body: JSON.stringify({ code_verifier: verifier }) };

test('return intent is limited to a callback and consumed once', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) };
  beginSpotifyConsent(storage, user.id, challenge);
  assert.equal(readSpotifyConsent(storage, new URLSearchParams()), null);
  assert.equal(readSpotifyConsent(storage, new URLSearchParams('code=abc')).challenge, challenge);
  assert.equal(readSpotifyConsent(storage, new URLSearchParams('code=abc')), null);
});

test('valid library grant stays out of the SDK session and is bound to the consent flow', async () => {
  const grants = [];
  const wrapped = privateAuthFetch(origin, intent, grant => grants.push(grant), reply);
  const body = await (await wrapped(tokenUrl,request)).json();
  assert.deepEqual(body, { user, access_token: 'wrld' });
  assert.deepEqual(grants, [{ userId: user.id, token: 'spotify-access', spotifyId: 'spotify-account' }]);
  await wrapped(tokenUrl,request);
  assert.equal(grants.length, 1);
});

test('wrong account or another OAuth flow cannot replace the session during library authorization', async () => {
  for (const other of [{...intent, userId:'another'}, {...intent, challenge:'wrong'}]) {
    const wrapped = privateAuthFetch(origin, other, assert.fail, reply);
    assert.equal((await wrapped(tokenUrl,request)).status,403);
  }
  const withoutIntent = privateAuthFetch(origin,null,assert.fail,reply);
  assert.deepEqual(await (await withoutIntent(tokenUrl,request)).json(), {user,access_token:'wrld'});
});

test('linking records the Spotify challenge supplied to Supabase', async () => {
  const destination = 'https://accounts.spotify.com/authorize?state=test';
  let link;
  const wrapped = privateAuthFetch(origin, null, assert.fail, () => Response.json({url:destination}), (...args) => {link = args});
  const endpoint = new URL('/auth/v1/user/identities/authorize',origin);
  endpoint.search = new URLSearchParams({provider:'spotify',code_challenge:challenge});
  assert.equal((await (await wrapped(endpoint)).json()).url, destination);
  assert.deepEqual(link,[destination,challenge]);
});
