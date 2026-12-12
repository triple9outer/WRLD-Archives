// Associate a library grant with the initiating tab and WRLD account.
const intentKey = 'wrld-spotify-library-intent';

export function beginSpotifyConsent(storage, userId, challenge) {
  storage.setItem(intentKey, JSON.stringify({ userId, challenge, at: Date.now() }));
}

export function clearSpotifyConsent(storage) {
  storage.removeItem(intentKey);
}

export function readSpotifyConsent(storage, query) {
  if (!['code', 'error', 'error_code'].some(key => query.has(key))) return null;
  try {
    const intent = JSON.parse(storage.getItem(intentKey));
    clearSpotifyConsent(storage);
    if (!intent?.userId || !intent.challenge || !(Date.now() - intent.at >= 0 && Date.now() - intent.at < 30 * 60 * 1000)) return null;
    return intent;
  } catch {
    return null;
  }
}

export function spotifyIdentity(user) {
  const identity = user?.identities?.find(item => item.provider === 'spotify');
  return identity?.identity_data?.sub || identity?.identity_data?.provider_id || identity?.id || '';
}

export function privateAuthFetch(project, intent, receive, fetchImpl = fetch, onLink = () => {}) {
  return async function(input, init) {
    const response = await fetchImpl(input, init);
    const url = new URL(input instanceof Request ? input.url : input);
    if (!response.ok || url.origin !== new URL(project).origin) return response;
    if (url.pathname === '/auth/v1/user/identities/authorize' && url.searchParams.get('provider') === 'spotify') {
      const { url: destination } = await response.clone().json();
      onLink(destination, url.searchParams.get('code_challenge'));
      return response;
    }
    if (url.pathname !== '/auth/v1/token' || url.searchParams.get('grant_type') !== 'pkce') return response;
    const body = await response.clone().json();
    const consent = intent;
    intent = null;
    if (consent) {
      const verifier = JSON.parse(init?.body || '{}').code_verifier;
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier || ''));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      if (challenge !== consent.challenge) {
        return Response.json({ error: 'access_denied', error_description: 'The Spotify connection expired. Connect Spotify again in this tab.' }, { status: 403 });
      }
    }
    if (consent && body.user?.id !== consent.userId) {
      return Response.json({ error: 'access_denied', error_description: 'Choose the Spotify account linked to your current WRLD profile.' }, { status: 403 });
    }
    if (consent && body.provider_token && spotifyIdentity(body.user)) {
      receive({ token: body.provider_token, userId: body.user.id, spotifyId: spotifyIdentity(body.user) });
    }
    // Supabase can persist or broadcast its entire token response. Only WRLD credentials belong there.
    delete body.provider_token;
    delete body.provider_refresh_token;
    return Response.json(body, { status: response.status });
  };
}
