window.WRLD_AUTH_CONFIG = Object.freeze({
  supabaseUrl: 'https://wcnkbiwclauugifxauwl.supabase.co',
  publishableKey: 'sb_publishable_m82ALPkLeE1Lzc4cPVEvwQ_pd446xHF'
});

// Older Supabase project settings may send a Pages sign-in back to the GitHub mirror.
// Forward only PKCE codes or provider errors to the fixed application origin.
if (location.origin === 'https://triple9outer.github.io' &&
    /^\/WRLD-Archives\/(?:index\.html)?$/.test(location.pathname)) {
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.slice(1));
  const target = new URL('https://wrld-archives.pages.dev/');
  for (const key of ['code', 'error', 'error_code', 'error_description']) {
    const value = query.get(key) || fragment.get(key);
    if (value) target.searchParams.set(key, value);
  }
  if (target.searchParams.has('code') || target.searchParams.has('error') || target.searchParams.has('error_code')) {
    location.replace(target.href);
  }
}
