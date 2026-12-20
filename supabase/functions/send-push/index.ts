// send-push: delivers queued HorrorMeet alerts (public.push_outbox) to members' devices.
//
// Deployed 12/20/26 with verify_jwt OFF. That is safe on purpose: the function takes no
// input. It only ever sends rows the database already queued (by the push_on_* triggers),
// and it marks each row sent, so calling it again just finds nothing to do.
//   GET  ?vapid=1  -> the public web-push key (made once, kept in Supabase Vault)
//   POST (any)     -> send everything due
//
// Channels:
//   web  : Web Push (site in Chrome/Firefox/Edge, installed home-screen app incl. iPhone 16.4+,
//          Android Play app via Chrome notification delegation). Keys: Vault, made here.
//   apns : the iPhone app (Capacitor). Needs Edge Function secrets APNS_KEY_ID and APNS_KEY_P8
//          (the .p8 file's text). Landon adds those himself in the Supabase dashboard.
//          Until they exist, iPhone rows are skipped and reported, nothing fails.
//
// Privacy: letters alert says only "New letter / From @name". Letter text never leaves the DB.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const APNS_TEAM_ID = '343U94HZXZ';
const APNS_TOPIC = 'com.horrormeet.app';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };

// ---------- web push keys (Vault) ----------
let appServer: webpush.ApplicationServer | null = null;
let publicKey = '';
async function vapid() {
  if (appServer) return appServer;
  const { data: stored } = await sb.rpc('push_vault_get', { p_name: 'push_vapid_jwk' });
  let exported;
  if (stored) {
    exported = JSON.parse(stored);
  } else {
    const keys = await webpush.generateVapidKeys({ extractable: true });
    exported = await webpush.exportVapidKeys(keys);
    const { error } = await sb.rpc('push_vault_set', { p_name: 'push_vapid_jwk', p_value: JSON.stringify(exported) });
    if (error) {
      // another run made the keys first: use those
      const { data: again } = await sb.rpc('push_vault_get', { p_name: 'push_vapid_jwk' });
      if (!again) throw new Error('vault set failed: ' + error.message);
      exported = JSON.parse(again);
    }
  }
  const keys = await webpush.importVapidKeys(exported, { extractable: false });
  publicKey = await webpush.exportApplicationServerKey(await webpush.importVapidKeys(exported, { extractable: true }));
  appServer = await webpush.ApplicationServer.new({ contactInformation: 'mailto:hello@horrormeet.com', vapidKeys: keys });
  return appServer;
}

// ---------- APNs ----------
let apnsJwt = { token: '', at: 0 };
function b64url(buf: ArrayBuffer | Uint8Array) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const c of b) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function apnsToken(): Promise<string | null> {
  const keyId = Deno.env.get('APNS_KEY_ID');
  const p8 = Deno.env.get('APNS_KEY_P8');
  if (!keyId || !p8) return null;
  const now = Math.floor(Date.now() / 1000);
  if (apnsJwt.token && now - apnsJwt.at < 40 * 60) return apnsJwt.token;
  const der = Uint8Array.from(atob(p8.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = new TextEncoder();
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: keyId })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: APNS_TEAM_ID, iat: now })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + claims));
  apnsJwt = { token: `${head}.${claims}.${b64url(sig)}`, at: now };
  return apnsJwt.token;
}
async function sendApns(token: string, env: string | null, msg: Msg): Promise<{ ok: boolean; gone?: boolean; env?: string; why?: string }> {
  const jwt = await apnsToken();
  if (!jwt) return { ok: false, why: 'no-apns-key' };
  const body = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: 'default', 'thread-id': msg.topic }, url: msg.url });
  const tryEnv = async (e: string) => {
    const host = e === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
    const r = await fetch(`https://${host}/3/device/${token}`, {
      method: 'POST',
      headers: { authorization: `bearer ${jwt}`, 'apns-topic': APNS_TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' },
      body,
    });
    const reason = r.ok ? '' : ((await r.json().catch(() => ({}))) as { reason?: string }).reason || String(r.status);
    return { status: r.status, reason };
  };
  const first = env || 'production';
  let res = await tryEnv(first);
  let used = first;
  if (res.reason === 'BadDeviceToken' && !env) { used = 'sandbox'; res = await tryEnv('sandbox'); }
  if (res.status === 200) return { ok: true, env: used };
  const gone = res.status === 410 || res.reason === 'BadDeviceToken' || res.reason === 'Unregistered' || res.reason === 'DeviceTokenNotForTopic';
  return { ok: false, gone, why: res.reason };
}

// ---------- send ----------
type Msg = { id: number; user_id: string | null; topic: string; title: string; body: string; url: string };
type Sub = { id: number; user_id: string; kind: string; endpoint: string; p256dh: string | null; auth: string | null; apns_env: string | null; fail_count: number };

async function flush() {
  const { data: due, error } = await sb.from('push_outbox').select('id,user_id,topic,title,body,url')
    .is('sent_at', null).lte('send_after', new Date().toISOString()).order('id').limit(50);
  if (error) throw error;
  const summary: Record<string, unknown>[] = [];
  for (const msg of (due || []) as Msg[]) {
    // claim the row first so two runs never double-send
    const { data: claimed } = await sb.from('push_outbox').update({ sent_at: new Date().toISOString() })
      .eq('id', msg.id).is('sent_at', null).select('id');
    if (!claimed?.length) continue;
    let q = sb.from('push_subscriptions').select('id,user_id,kind,endpoint,p256dh,auth,apns_env,fail_count').contains('topics', [msg.topic === 'admin' ? 'seance' : msg.topic]);
    if (msg.user_id) q = q.eq('user_id', msg.user_id);
    const { data: subs } = await q.limit(5000);
    const counts = { web: 0, apns: 0, failed: 0, removed: 0, skipped: 0 };
    for (const s of (subs || []) as Sub[]) {
      try {
        if (s.kind === 'web') {
          const app = await vapid();
          const sub = app.subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh!, auth: s.auth! } });
          await sub.pushTextMessage(JSON.stringify({ title: msg.title, body: msg.body, url: msg.url, tag: msg.topic + ':' + msg.id }), { ttl: 60 * 60 * 24 });
          counts.web++;
          await sb.from('push_subscriptions').update({ last_ok_at: new Date().toISOString(), fail_count: 0 }).eq('id', s.id);
        } else {
          const r = await sendApns(s.endpoint, s.apns_env, msg);
          if (r.ok) {
            counts.apns++;
            await sb.from('push_subscriptions').update({ last_ok_at: new Date().toISOString(), fail_count: 0, apns_env: r.env }).eq('id', s.id);
          } else if (r.why === 'no-apns-key') {
            counts.skipped++;
          } else if (r.gone) {
            counts.removed++; await sb.from('push_subscriptions').delete().eq('id', s.id);
          } else {
            counts.failed++; await sb.from('push_subscriptions').update({ fail_count: s.fail_count + 1 }).eq('id', s.id);
          }
        }
      } catch (e) {
        const gone = e instanceof webpush.PushMessageError && (e.isGone() || e.response.status === 404);
        if (gone || s.fail_count >= 9) { counts.removed++; await sb.from('push_subscriptions').delete().eq('id', s.id); }
        else { counts.failed++; await sb.from('push_subscriptions').update({ fail_count: s.fail_count + 1 }).eq('id', s.id); }
      }
    }
    await sb.from('push_outbox').update({ result: counts }).eq('id', msg.id);
    summary.push({ id: msg.id, ...counts });
  }
  return summary;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = new URL(req.url);
    if (url.searchParams.get('vapid')) {
      await vapid();
      return new Response(JSON.stringify({ publicKey }), { headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
    }
    const sent = await flush();
    return new Response(JSON.stringify({ ok: true, sent, apns: !!Deno.env.get('APNS_KEY_P8') }), { headers: { ...cors, 'content-type': 'application/json' } });
  } catch (e) {
    console.error('send-push', e);
    return new Response(JSON.stringify({ ok: false, error: String((e as Error).message || e) }), { status: 500, headers: { ...cors, 'content-type': 'application/json' } });
  }
});
