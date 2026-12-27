import { initAccountHub } from './account-hub.mjs';
import { importSpotifyLibrary, SPOTIFY_SCOPES } from './spotify-library.mjs';
import { beginSpotifyConsent, clearSpotifyConsent, readSpotifyConsent, privateAuthFetch, spotifyIdentity } from './spotify-session.mjs';

const config = window.WRLD_AUTH_CONFIG || {};
const supabaseUrl = String(config.supabaseUrl || config.url || '').trim().replace(/\/+$/, '');
const publishableKey = String(config.publishableKey || config.anonKey || '').trim();

function validProjectUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

const configured = validProjectUrl(supabaseUrl) && publishableKey.length >= 20;
let clientPromise;
let spotifyGrant = null;
const callbackQuery = new URLSearchParams(location.search);
for (const [key, value] of new URLSearchParams(location.hash.slice(1))) {
  if (!callbackQuery.has(key)) callbackQuery.set(key, value);
}
const spotifyIntent = readSpotifyConsent(sessionStorage, callbackQuery);
let pendingSpotifyLink = null;
const authFetch = privateAuthFetch(supabaseUrl, spotifyIntent, grant => { spotifyGrant = grant; }, fetch, (url, challenge) => {
  pendingSpotifyLink = { url, challenge };
});

export async function getSupabaseClient() {
  if (!configured) throw new Error('Sign-in has not been configured for this app yet.');
  if (!clientPromise) {
    clientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm').then(({ createClient }) => {
      if (typeof createClient !== 'function') throw new Error('The sign-in library could not be loaded.');
      return createClient(supabaseUrl, publishableKey, {
        global: { fetch: authFetch },
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
          persistSession: true
        }
      });
    });
  }
  return clientPromise;
}

export function initAccountAuth() {
  const dialog = document.querySelector('#accountDialog');
  const openButton = document.querySelector('#sideAccount');
  if (!dialog || !openButton) return;

  const $ = selector => dialog.querySelector(selector);
  const setupNotice = $('#accountSetupNotice');
  const signedOut = $('#accountSignedOut');
  const signedIn = $('#accountSignedIn');
  const status = $('#accountStatus');
  const badge = document.querySelector('#accountNavState');
  let client = null;
  let pendingPhone = '';
  let available = {};
  let activeUser = null;
  let showCallbackResult = false;
  const providerNames = { spotify: 'Music account', discord: 'Chat account', google: 'Search account', email: 'Email', phone: 'Phone' };

  const hub = initAccountHub(dialog, {
    authorizeSpotify,
    async importSpotify(options) {
      if (!activeUser || !spotifyGrant || spotifyGrant.userId !== activeUser.id || spotifyGrant.spotifyId !== spotifyIdentity(activeUser)) {
        throw new Error('Reconnect your music account to read this library.');
      }
      try {
        return await importSpotifyLibrary({ ...options, accessToken: spotifyGrant.token, expectedSpotifyId: spotifyGrant.spotifyId });
      } catch (error) {
        if (error.status === 401 || error.code === 'spotify_identity_mismatch') {
          spotifyGrant = null;
          updateHub();
        }
        throw error;
      }
    }
  });

  function updateHub() {
    hub.setSession(activeUser, {
      canImport: !!activeUser && spotifyGrant?.userId === activeUser.id,
      spotifyAvailable: available.spotify !== false
    });
  }

  async function authorizeSpotify() {
    if (!activeUser) throw new Error('Sign in to WRLD Archives to import your music library.');
    const auth = await ensureClient();
    const credentials = { provider: 'spotify', options: { redirectTo: returnUrl(), scopes: SPOTIFY_SCOPES, skipBrowserRedirect: true } };
    const userId = activeUser.id;
    try {
      const { data, error } = spotifyIdentity(activeUser)
        ? await auth.auth.signInWithOAuth(credentials)
        : await auth.auth.linkIdentity(credentials);
      if (error) throw error;
      const target = new URL(data.url);
      const expectedChallenge = target.origin === new URL(supabaseUrl).origin
        ? target.searchParams.get('code_challenge')
        : pendingSpotifyLink?.url === data.url ? pendingSpotifyLink.challenge : null;
      pendingSpotifyLink = null;
      if (!expectedChallenge || ![new URL(supabaseUrl).origin, 'https://accounts.spotify.com'].includes(target.origin)) {
        throw new Error('Could not verify the music account connection. Try again in this browser.');
      }
      beginSpotifyConsent(sessionStorage, userId, expectedChallenge);
      location.assign(target.href);
    } catch (error) {
      clearSpotifyConsent(sessionStorage);
      throw error;
    }
  }

  function renderMethods() {
    updateHub();
    const identities = new Set((activeUser?.identities || []).map(identity => identity.provider));
    if (activeUser?.email_confirmed_at) identities.add('email');
    if (activeUser?.phone_confirmed_at) identities.add('phone');
    $('#linkedMethods').textContent = [...identities].map(id => providerNames[id] || 'External account').join(' · ');
    for (const button of dialog.querySelectorAll('[data-link-provider]')) {
      const provider = button.dataset.linkProvider;
      button.hidden = available[provider] === false;
      button.disabled = identities.has(provider);
      button.textContent = identities.has(provider) ? providerNames[provider] + ' linked'
        : provider === 'spotify' ? 'Link music account and import library' : 'Link ' + providerNames[provider].toLowerCase();
    }
    for (const [provider, selector] of [['discord', '#accountDiscord'], ['google', '#accountGoogle'], ['spotify', '#accountSpotify']]) {
      $(selector).hidden = available[provider] === false;
    }
    $('#accountPhone').closest('section').hidden = available.phone === false;
    $('#accountEmail').closest('section').hidden = available.email === false;
  }

  async function loadProviderSettings() {
    try {
      const response = await fetch(supabaseUrl + '/auth/v1/settings', { headers: { apikey: publishableKey } });
      if (!response.ok) return;
      available = (await response.json()).external || {};
      renderMethods();
    } catch { /* Existing sign-in options still work if settings are temporarily unavailable. */ }
  }

  function setStatus(message = '', kind = 'info') {
    // Provider callbacks can carry SDK names or external addresses in their error descriptions.
    status.textContent = kind === 'error' ? String(message)
      .replace(/https?:\/\/[^\s<>()]+/gi, 'the sign-in service')
      .replace(/\b(?:spotify|discord|google|supabase)\b/gi, name => ({
        spotify: 'the music service', discord: 'the chat service', google: 'the search service', supabase: 'the sign-in service'
      })[name.toLowerCase()]) : message;
    status.dataset.kind = kind;
  }

  function renderSession(session) {
    const user = session?.user || null;
    if (activeUser && activeUser.id !== user?.id) spotifyGrant = null;
    activeUser = user;
    renderMethods();
    $('#accountTitle').textContent = user ? 'Your account' : 'Sign in';
    setupNotice.hidden = configured;
    signedOut.hidden = !configured || Boolean(user);
    signedIn.hidden = !user;
    if (user) {
      const metadata = user.user_metadata || {};
      const name = metadata.full_name || metadata.name || metadata.user_name || user.email || user.phone || 'Signed in';
      $('#accountIdentity').textContent = name;
      $('#accountIdentityDetail').textContent = user.email || user.phone || 'Account connected';
      if (badge) badge.textContent = 'Signed in';
    } else if (badge) {
      badge.textContent = configured ? 'Sign in' : 'Set up';
    }
    window.dispatchEvent(new CustomEvent('wrld-auth-state', { detail: { user, session, client } }));
  }

  async function ensureClient() {
    if (!configured) {
      setupNotice.hidden = false;
      signedOut.hidden = true;
      setStatus('The archive administrator needs to finish setting up sign-in.', 'error');
      throw new Error('Sign-in setup is required before accounts can be used.');
    }
    client ||= await getSupabaseClient();
    if (!client.authListenerAttached) {
      client.auth.onAuthStateChange((event, session) => { renderSession(session); if (!spotifyIntent && !showCallbackResult && event === 'SIGNED_IN' && dialog.open) dialog.close(); });
      client.authListenerAttached = true;
    }
    return client;
  }

  function returnUrl() {
    if (location.origin === 'https://wrld-archives.pages.dev') {
      const view = new URLSearchParams(location.search).get('cloud');
      if (view === 'listen' || view === 'publish') sessionStorage.setItem('wrld-login-cloud-view', view);
      else sessionStorage.removeItem('wrld-login-cloud-view');
      return location.origin + '/';
    }
    const url = new URL(location.href);
    url.hash = '';
    url.search = '';
    return url.href;
  }

  async function openAccount() {
    if (location.origin === 'https://triple9outer.github.io') {
      const target = new URL('https://wrld-archives.pages.dev/');
      target.searchParams.set('account', '1');
      const view = new URLSearchParams(location.search).get('cloud');
      if (view === 'listen' || view === 'publish') target.searchParams.set('cloud', view);
      location.assign(target.href);
      return;
    }
    if (!dialog.open) dialog.showModal();
    setStatus('');
    if (!configured) {
      renderSession(null);
      setStatus('Sign-in setup is required before people can log in.', 'info');
      return;
    }
    try {
      const auth = await ensureClient();
      const { data, error } = await auth.auth.getSession();
      if (error) throw error;
      renderSession(data.session);
    } catch (error) {
      if (client) renderSession(null);
      setStatus(error.message || 'Could not connect to the sign-in service.', 'error');
    }
  }

  openButton.addEventListener('click', openAccount);
  $('#accountClose').addEventListener('click', () => dialog.close());
  $('#accountDiscord').addEventListener('click', () => signInWithProvider('discord'));
  $('#accountGoogle').addEventListener('click', () => signInWithProvider('google'));
  $('#accountSpotify').addEventListener('click', () => signInWithProvider('spotify'));
  for (const button of dialog.querySelectorAll('[data-link-provider]')) {
    button.addEventListener('click', async () => {
      if (!activeUser || button.disabled) return;
      const provider = button.dataset.linkProvider;
      button.disabled = true;
      try {
        if (provider === 'spotify') {
          await hub.openSpotify({ importNow: true });
          renderMethods();
          return;
        }
        const auth = await ensureClient();
        setStatus('Opening your ' + providerNames[provider].toLowerCase() + ' to confirm the connection…');
        clearSpotifyConsent(sessionStorage);
        const { error } = await auth.auth.linkIdentity({ provider, options: { redirectTo: returnUrl() } });
        if (error) throw error;
      } catch (error) {
        setStatus(error.message || 'Could not link this account.', 'error');
        renderMethods();
      }
    });
  }

  async function signInWithProvider(provider) {
    try {
      const auth = await ensureClient();
      clearSpotifyConsent(sessionStorage);
      setStatus(`Opening your ${providerNames[provider].toLowerCase()} sign-in…`);
      const { error } = await auth.auth.signInWithOAuth({
        provider,
        options: { redirectTo: returnUrl() }
      });
      if (error) throw error;
    } catch (error) {
      setStatus(error.message || 'Could not start sign-in.', 'error');
    }
  }

  $('#accountEmailSend').addEventListener('click', async () => {
    const email = $('#accountEmail').value.trim();
    if (!email || !$('#accountEmail').checkValidity()) {
      $('#accountEmail').reportValidity();
      return;
    }
    try {
      const auth = await ensureClient();
      clearSpotifyConsent(sessionStorage);
      setStatus('Sending a sign-in link…');
      const { error } = await auth.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: returnUrl(), shouldCreateUser: true }
      });
      if (error) throw error;
      setStatus('Check your email for the sign-in link.');
    } catch (error) {
      setStatus(error.message || 'Could not send the email sign-in link.', 'error');
    }
  });

  $('#accountPhoneSend').addEventListener('click', async () => {
    const phone = $('#accountPhone').value.trim();
    if (!phone) {
      $('#accountPhone').focus();
      setStatus('Enter a phone number with its country code.', 'error');
      return;
    }
    try {
      const auth = await ensureClient();
      clearSpotifyConsent(sessionStorage);
      setStatus('Sending a one-time code…');
      const { error } = await auth.auth.signInWithOtp({ phone });
      if (error) throw error;
      pendingPhone = phone;
      $('#accountPhoneCode').hidden = false;
      $('#accountPhoneVerify').hidden = false;
      $('#accountPhoneCode').focus();
      setStatus('Enter the one-time code sent by SMS.');
    } catch (error) {
      setStatus(error.message || 'Could not send the SMS code.', 'error');
    }
  });

  $('#accountPhoneVerify').addEventListener('click', async () => {
    const token = $('#accountPhoneCode').value.trim();
    if (!pendingPhone || !token) {
      setStatus('Request an SMS code and enter it here.', 'error');
      return;
    }
    try {
      const auth = await ensureClient();
      setStatus('Checking your code…');
      const { data, error } = await auth.auth.verifyOtp({ phone: pendingPhone, token, type: 'sms' });
      if (error) throw error;
      pendingPhone = '';
      renderSession(data.session);
      setStatus('You’re signed in.');
    } catch (error) {
      setStatus(error.message || 'That code could not be verified.', 'error');
    }
  });

  $('#accountSignOut').addEventListener('click', async () => {
    try {
      const auth = await ensureClient();
      const { error } = await auth.auth.signOut();
      if (error) throw error;
      renderSession(null);
      setStatus('You’re signed out.');
    } catch (error) {
      setStatus(error.message || 'Could not sign out.', 'error');
    }
  });

  renderSession(null);
  if (location.origin === 'https://wrld-archives.pages.dev' && new URLSearchParams(location.search).get('account') === '1') {
    const url = new URL(location.href);
    url.searchParams.delete('account');
    history.replaceState(history.state, '', url);
    void openAccount();
  }
  if (configured) {
    void loadProviderSettings();
    ensureClient().then(async auth => {
      const { error: initializationError } = await auth.auth.initialize();
      const { data, error } = await auth.auth.getSession();
      if (!error) renderSession(data.session);
      const returned = ['code', 'error', 'error_code', 'error_description'].some(key => callbackQuery.has(key));
      const unconsumedCode = callbackQuery.has('code') && new URLSearchParams(location.search).has('code');
      const callbackError = callbackQuery.get('error_description') || callbackQuery.get('error') ||
        callbackQuery.get('error_code') || (returned && (initializationError?.message || error?.message)) ||
        (unconsumedCode && 'This browser could not finish the sign-in link. Start again in the same browser and tab.');
      if (spotifyIntent || callbackError) {
        showCallbackResult = true;
        if (!dialog.open) dialog.showModal();
        const grantReady = Boolean(spotifyGrant && activeUser && spotifyGrant.userId === activeUser.id);
        if (spotifyIntent && activeUser) await hub.openSpotify({ importNow: grantReady });
        if (!grantReady) setStatus(callbackError || 'Music library access was not granted for this account. Reconnect it or choose files from your library export.', 'error');
      }
    }).catch(error => {
      if (spotifyIntent || callbackQuery.has('code') || callbackQuery.has('error')) {
        showCallbackResult = true;
        if (!dialog.open) dialog.showModal();
        setStatus(error.message || 'Could not finish connecting your music account.', 'error');
      }
    });
  }
}
