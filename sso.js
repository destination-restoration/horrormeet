/* One-tap sign-in (12/23/26): Continue with Google, Continue with Apple.
   The buttons only appear once the provider is switched on in Supabase, so this file is safe to ship early.
   Website and Android app: the normal redirect. iPhone app: build 6 and later (user agent says HMSSO/1),
   where Apple uses the system sheet and Google opens in the system sign-in window and hands the sign-in back. */
import { sb, toast } from './app-core.js';
import { bloodDrip } from './blood.js?v=1';

const cap = window.Capacitor;
const nativeIOS = !!(cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
const nativeReady = /HMSSO\//.test(navigator.userAgent);
const APPLE_ON_WEB = false; /* needs an Apple Services ID and key in Supabase; the iPhone app does not */
const BACK = 'https://horrormeet.com/signin.html';
const APP_BACK = 'com.horrormeet.app://auth';
const PENDING = 'hm_sso_pending';

async function switchedOn() {
  try {
    const c = JSON.parse(sessionStorage.getItem('hm_sso') || 'null');
    if (c && Date.now() - c.t < 10 * 60e3) return c;
  } catch (_) {}
  let out = { google: false, apple: false, t: Date.now() };
  try {
    const r = await fetch(sb.supabaseUrl + '/auth/v1/settings', { headers: { apikey: sb.supabaseKey } });
    const j = await r.json();
    out = { google: !!j?.external?.google, apple: !!j?.external?.apple, t: Date.now() };
    sessionStorage.setItem('hm_sso', JSON.stringify(out));
  } catch (_) {}
  return out;
}

/* the app's own sign-in plugin (CapacitorView.swift, build 6) */
function native(method, args) {
  const p = cap.Plugins && cap.Plugins.HMAuth;
  return p && typeof p[method] === 'function' ? p[method](args) : cap.nativePromise('HMAuth', method, args);
}

function keepSignedIn() { try { sessionStorage.removeItem('hm_nokeep'); } catch (_) {} }

async function landed() {
  try { sessionStorage.removeItem(PENDING); } catch (_) {}
  await bloodDrip();
  location.href = 'index.html#home';
}

/* ---------- Google ---------- */
async function google() {
  keepSignedIn();
  if (nativeIOS) {
    const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google',
      options: { redirectTo: APP_BACK, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
    if (error || !data?.url) return toast(error?.message || 'Google sign-in did not start.');
    let back;
    try { back = await native('web', { url: data.url, scheme: 'com.horrormeet.app' }); } catch (_) { return; /* they closed the window */ }
    const url = back?.url || '';
    const frag = new URLSearchParams(url.split('#')[1] || url.split('?')[1] || '');
    const access_token = frag.get('access_token'), refresh_token = frag.get('refresh_token');
    if (!access_token || !refresh_token) return toast(frag.get('error_description') || 'Google sign-in did not finish.');
    const { error: e2 } = await sb.auth.setSession({ access_token, refresh_token });
    if (e2) return toast(e2.message);
    return landed();
  }
  try { sessionStorage.setItem(PENDING, '1'); } catch (_) {}
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google',
    options: { redirectTo: location.hostname === 'horrormeet.com' ? BACK : location.origin + '/signin.html', queryParams: { prompt: 'select_account' } } });
  if (error) toast(error.message);
}

/* ---------- Apple ---------- */
async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function apple() {
  keepSignedIn();
  if (nativeIOS) {
    const raw = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    let res;
    try {
      res = await native('apple', { nonce: await sha256(raw) });
    } catch (_) { return; /* they closed the sheet */ }
    const token = res?.identityToken;
    if (!token) return toast('Apple sign-in did not finish.');
    const { error } = await sb.auth.signInWithIdToken({ provider: 'apple', token, nonce: raw });
    if (error) return toast(error.message);
    landed();
    return;
  }
  try { sessionStorage.setItem(PENDING, '1'); } catch (_) {}
  const { error } = await sb.auth.signInWithOAuth({ provider: 'apple',
    options: { redirectTo: location.hostname === 'horrormeet.com' ? BACK : location.origin + '/signin.html' } });
  if (error) toast(error.message);
}

const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.800 7.200l7.600 5.900c4.500-4.100 7-10.200 7-17.600z"/><path fill="#FBBC05" d="M10.500 28.600A14.500 14.500 0 0 1 9.700 24c0-1.600.3-3.200.8-4.600l-7.900-6.200A24 24 0 0 0 0 24c0 3.900.9 7.500 2.600 10.800l7.900-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.200-13.500-10l-7.900 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';
const A = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#000" d="M16.4 12.700c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9-.7 0-1.800-.8-3-.8-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7c1.300 0 2-1.100 2.800-2.200.9-1.300 1.200-2.500 1.300-2.600-.100 0-2.500-1-2.500-3.900zM14.100 5.800c.6-.8 1.100-1.900 1-3-.9 0-2.100.6-2.800 1.400-.6.7-1.100 1.800-1 2.900 1 .1 2.100-.5 2.800-1.300z"/></svg>';

async function paint() {
  const boxes = document.querySelectorAll('[data-hm-sso]');
  if (!boxes.length) return;
  const on = await switchedOn();
  const showG = on.google && (!nativeIOS || nativeReady);
  const showA = on.apple && (nativeIOS ? nativeReady : APPLE_ON_WEB);
  if (!showG && !showA) return;
  const btn = 'display:flex;align-items:center;justify-content:center;gap:10px;width:100%;background:#fff;color:#111;border:0;border-radius:999px;'
    + 'font:600 16px Inter,-apple-system,sans-serif;padding:13px 0;margin:0 0 10px;cursor:pointer';
  boxes.forEach((box) => {
    box.innerHTML = (showA ? `<button type="button" data-sso="apple" style="${btn}">${A}Continue with Apple</button>` : '')
      + (showG ? `<button type="button" data-sso="google" style="${btn}">${G}Continue with Google</button>` : '')
      + '<p style="margin:2px 0 0;color:#8a8a8a;font:400 12.5px/1.4 Inter,sans-serif;text-align:center">By continuing you confirm you are 18 or older and agree to the <a href="terms.html" style="color:#bbb">terms</a>.</p>'
      + '<div style="display:flex;align-items:center;gap:12px;color:#777;font:500 12px Inter,sans-serif;letter-spacing:.1em;text-transform:uppercase;margin:16px 0 14px">'
      + '<span style="flex:1;height:1px;background:#2a2a2a"></span>or with email<span style="flex:1;height:1px;background:#2a2a2a"></span></div>';
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sso]');
      if (!b) return;
      (b.dataset.sso === 'apple' ? apple() : google()).catch((err) => toast(err?.message || 'Sign-in did not start.'));
    });
  });
}
paint();

/* back from Google or Apple on the website: the session is in the address bar, and the client has just read it */
(async () => {
  let pending = false;
  try { pending = sessionStorage.getItem(PENDING) === '1'; } catch (_) {}
  if (!pending) return;
  const { data } = await sb.auth.getSession();
  if (data?.session) return landed();
  const { data: sub } = sb.auth.onAuthStateChange((ev, s) => { if (s) { sub.subscription.unsubscribe(); landed(); } });
  setTimeout(() => { try { sessionStorage.removeItem(PENDING); } catch (_) {} }, 15000);
})();
