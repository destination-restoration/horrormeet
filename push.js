/* HorrorMeet alerts (12/20/26). Loaded by pwa.js on every page.
   - iPhone app (Capacitor): native push through Apple (APNs).
   - Everything else that supports it (Chrome/Edge/Firefox, the Android Play app, the
     installed home-screen app on iPhone): Web Push with our VAPID key.
   It never makes its own Supabase client: it reads the signed-in session the page's
   client already saved and calls two RPCs (push_register / push_unregister).
   What sends alerts: database triggers -> push_outbox -> edge function send-push. */
(function () {
  var w = window, d = document;
  var VAPID = 'BB5S8N_vmCfa2ZmWJOgqgBIbLlYcXT97N_0yEEGABMPmQ3Ui1I0JPOFDTC6RFhipKf9aQlmQcGeI0QdTFiMOSUc';
  var API = 'https://lwwtlsxvbzmddwdcbsnj.supabase.co';
  var ANON = 'sb_publishable_HexDGBDO-zSLkasLjsR6rw__Vi8JMZD';
  var TOKEN_KEY = 'sb-lwwtlsxvbzmddwdcbsnj-auth-token';
  var ls = w.localStorage, ss = w.sessionStorage;
  var cap = w.Capacitor;
  var PN = cap && cap.Plugins && cap.Plugins.PushNotifications;
  var native = !!(PN && cap.getPlatform && cap.getPlatform() === 'ios');

  function get(k) { try { return ls.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { ls.setItem(k, v); } catch (e) {} }
  function drop(k) { try { ls.removeItem(k); } catch (e) {} }

  function session() {
    var raw = null;
    try { raw = (ss && ss.getItem(TOKEN_KEY)) || (ls && ls.getItem(TOKEN_KEY)); } catch (e) {}
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now() + 30000)) return s;
    } catch (e) {}
    return null;
  }
  function signedIn() {
    try { return !!((ss && ss.getItem(TOKEN_KEY)) || (ls && ls.getItem(TOKEN_KEY))); } catch (e) { return false; }
  }
  function rpc(name, body) {
    var s = session();
    if (!s) return Promise.reject(new Error('signin'));
    return fetch(API + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: ANON, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error('rpc ' + r.status); });
  }

  /* ---------- web push ---------- */
  function webSupported() { return !native && 'serviceWorker' in navigator && 'PushManager' in w && 'Notification' in w; }
  function u8(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function webSave(sub) {
    var j = sub.toJSON();
    return rpc('push_register', { p_kind: 'web', p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent })
      .then(function () { put('hm_push_ok', String(Date.now())); put('hm_push_endpoint', j.endpoint); });
  }
  function webOn() {
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error(p === 'denied' ? 'blocked' : 'dismissed');
      return navigator.serviceWorker.ready;
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) });
      });
    }).then(webSave);
  }
  function webOff() {
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      var ep = sub.endpoint;
      return sub.unsubscribe().then(function () { return rpc('push_unregister', { p_endpoint: ep }).catch(function () {}); });
    }).then(function () { drop('hm_push_ok'); drop('hm_push_endpoint'); });
  }
  function webState() {
    if (!webSupported()) return Promise.resolve('unsupported');
    if (Notification.permission === 'denied') return Promise.resolve('blocked');
    if (Notification.permission !== 'granted') return Promise.resolve('off');
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (sub) { return sub && get('hm_push_ok') ? 'on' : 'off'; });
  }

  /* ---------- iPhone app (APNs) ---------- */
  var nativeWaiters = [];
  if (native) {
    PN.addListener('registration', function (t) {
      var tok = t && t.value;
      if (!tok) return;
      put('hm_push_endpoint', tok);
      rpc('push_register', { p_kind: 'apns', p_endpoint: tok, p_ua: 'HorrorMeet iOS app' })
        .then(function () { put('hm_push_ok', String(Date.now())); nativeWaiters.splice(0).forEach(function (f) { f[0](); }); })
        .catch(function (e) { nativeWaiters.splice(0).forEach(function (f) { f[1](e); }); });
    });
    PN.addListener('registrationError', function (e) { nativeWaiters.splice(0).forEach(function (f) { f[1](new Error((e && e.error) || 'register failed')); }); });
    PN.addListener('pushNotificationActionPerformed', function (a) {
      var url = a && a.notification && a.notification.data && a.notification.data.url;
      if (url && url.charAt(0) === '/') location.href = url;
    });
  }
  function nativeOn() {
    return PN.requestPermissions().then(function (r) {
      if (r.receive !== 'granted') throw new Error(r.receive === 'denied' ? 'blocked' : 'dismissed');
      return new Promise(function (ok, bad) { nativeWaiters.push([ok, bad]); PN.register(); setTimeout(function () { bad(new Error('timeout')); }, 15000); });
    });
  }
  function nativeOff() {
    var tok = get('hm_push_endpoint');
    return (tok ? rpc('push_unregister', { p_endpoint: tok }).catch(function () {}) : Promise.resolve())
      .then(function () { drop('hm_push_ok'); drop('hm_push_endpoint'); return PN.unregister ? PN.unregister().catch(function () {}) : null; });
  }
  function nativeState() {
    return PN.checkPermissions().then(function (r) {
      if (r.receive === 'denied') return 'blocked';
      if (r.receive !== 'granted') return 'off';
      return get('hm_push_ok') ? 'on' : 'off';
    });
  }

  var state = function () { return native ? nativeState() : webState(); };
  var turnOn = function () { return native ? nativeOn() : webOn(); };
  var turnOff = function () { return native ? nativeOff() : webOff(); };

  /* ---------- the nightly Tonight alert (12/25/26) ----------
     Its own choice, per device: topic 'tonight' on this device's row. Nobody gets it by default.
     state: 'on' | 'off' | 'blocked' | 'unsupported' | 'signin' */
  function restGet(path) {
    var s = session();
    if (!s) return Promise.reject(new Error('signin'));
    return fetch(API + '/rest/v1/' + path, { headers: { apikey: ANON, Authorization: 'Bearer ' + s.access_token } })
      .then(function (r) { if (!r.ok) throw new Error('rest ' + r.status); return r.json(); });
  }
  function nightlyState() {
    if (!signedIn()) return Promise.resolve('signin');
    if (!(native || webSupported())) return Promise.resolve('unsupported');
    return state().then(function (st) {
      if (st === 'blocked') return 'blocked';
      var ep = get('hm_push_endpoint');
      if (st !== 'on' || !ep) return 'off';
      return restGet('push_subscriptions?select=topics&endpoint=eq.' + encodeURIComponent(ep)).then(function (rows) {
        return rows && rows[0] && (rows[0].topics || []).indexOf('tonight') >= 0 ? 'on' : 'off';
      }).catch(function () { return 'off'; });
    });
  }
  function nightlySet(on) {
    var ep = get('hm_push_endpoint');
    if (!ep) return Promise.reject(new Error('timeout'));
    return rpc('push_topic', { p_endpoint: ep, p_topic: 'tonight', p_on: !!on });
  }
  function nightlyOn() {
    return state().then(function (st) { return st === 'on' && get('hm_push_endpoint') ? null : turnOn(); })
      .then(function () { return nightlySet(true); });
  }
  function nightlyOff() { return nightlySet(false); }

  /* keep the device's registration fresh (tokens rotate; members switch accounts) */
  function refresh() {
    if (!session() || !get('hm_push_ok')) return;
    if (Date.now() - Number(get('hm_push_ok')) < 20 * 3600 * 1000) return;
    if (native) {
      PN.checkPermissions().then(function (r) { if (r.receive === 'granted') PN.register(); });
    } else if (webSupported() && Notification.permission === 'granted') {
      navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
        .then(function (sub) { if (sub) webSave(sub).catch(function () {}); });
    }
  }

  /* ---------- profile switch (index.html#me) ---------- */
  function toast(msg) {
    var el = d.getElementById('toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    setTimeout(function () { el.classList.remove('show'); }, 3200);
  }
  var WHY = {
    blocked: native ? 'Alerts are blocked for Horror Meet. Turn them on in iPhone Settings > Notifications > Horror Meet.' : 'Alerts are blocked for this site in your browser settings.',
    dismissed: 'No problem. Tap again whenever you want them.',
    signin: 'Sign in first.',
    timeout: 'Could not reach Apple right now. Try again in a minute.'
  };
  function paint() {
    var box = d.getElementById('meAlerts');
    if (!box) return;
    var supported = native || webSupported();
    box.classList.toggle('hidden', !signedIn());
    var btn = d.getElementById('meAlertsBtn'), hint = d.getElementById('meAlertsHint');
    if (!supported) {
      btn.classList.add('hidden');
      hint.textContent = /iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone, alerts work in the Horror Meet app or after adding this site to your Home Screen.' : 'This browser does not support alerts.';
      return;
    }
    state().then(function (st) {
      btn.dataset.state = st;
      btn.textContent = st === 'on' ? 'Turn off alerts' : 'Turn on alerts';
      btn.className = st === 'on' ? 'btn ghost' : 'btn';
      hint.textContent = st === 'on' ? 'On for this device.' : st === 'blocked' ? WHY.blocked : '';
      var row = d.getElementById('meNightly'), boxN = d.getElementById('meNightlyBox');
      if (!row || !boxN) return;
      row.style.display = st === 'on' ? 'flex' : 'none';
      if (st === 'on') nightlyState().then(function (n) { boxN.checked = n === 'on'; });
    });
  }
  function wire() {
    var btn = d.getElementById('meAlertsBtn');
    if (!btn || btn.dataset.wired) return;
    btn.dataset.wired = '1';
    btn.onclick = function () {
      btn.disabled = true;
      var on = btn.dataset.state === 'on';
      (on ? turnOff() : turnOn()).then(function () {
        toast(on ? 'Alerts off for this device.' : 'Alerts on. We will only ping you for things that matter.');
      }).catch(function (e) {
        toast(WHY[e && e.message] || 'Could not turn alerts on. Try again.');
      }).then(function () { btn.disabled = false; paint(); });
    };
    var boxN = d.getElementById('meNightlyBox');
    if (boxN) boxN.onchange = function () {
      var want = boxN.checked;
      boxN.disabled = true;
      (want ? nightlyOn() : nightlyOff()).then(function () {
        toast(want ? 'Tonight will come to this device every evening at 7 Pacific.' : 'Nightly alert off.');
      }).catch(function (e) {
        boxN.checked = !want;
        toast(WHY[e && e.message] || 'Could not change that. Try again.');
      }).then(function () { boxN.disabled = false; });
    };
  }

  /* ---------- the alerts ask ----------
     Asked at the right moment (12/23/26): right after a member saves a place, marks one as
     visited, posts, or sends a question, when there is something they will want to hear back
     about. Never on first open. Once every 14 days at most. */
  var WHYLINE = {
    save: 'Want to hear when something new turns up near the places you saved?',
    been: 'Want to hear when someone tells a story from a place you have been?',
    post: 'Want to hear when someone replies to you?',
    story: 'Want to hear when your story goes up, and when people answer it?',
    question: 'Want to hear if your question gets asked at the table?',
    answer: 'Want the film, place and question sent to you every evening at 7 Pacific?',
    open: 'Want a ping when a new S\u00e9ance premieres and when the next guest is named?'
  };
  var nudgeUp = false;
  function nudge(why) {
    if (nudgeUp || d.getElementById('hmPushAsk')) return;
    if (!native && !(/[?&]source=twa\b/.test(location.search) || (ss && ss.getItem('hm_native') === '1'))) return;
    if (!signedIn() || !(native || webSupported())) return;
    var snooze = Number(get('hm_push_nudge') || 0);
    if (snooze && Date.now() - snooze < 14 * 86400000) return;
    state().then(function (st) {
      if (st !== 'off') return;
      if (nudgeUp) return;
      nudgeUp = true;
      var bar = d.createElement('div');
      bar.id = 'hmPushAsk';
      bar.setAttribute('role', 'dialog');
      bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(' + (d.body.classList.contains('has-tabbar') ? '88px' : '14px') + ' + env(safe-area-inset-bottom));z-index:9999;background:#140b0d;border:1px solid #5a1a20;border-radius:12px;padding:14px 14px 12px;color:#eee;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6)';
      bar.innerHTML = '<div style="font-weight:700;margin-bottom:4px">Get alerts?</div><div style="opacity:.85;margin-bottom:10px">' + (WHYLINE[why] || 'Want to hear when someone answers you, or when a new S\u00e9ance premieres?') + ' One tap. You can turn it off under You.</div><div style="display:flex;gap:8px;justify-content:flex-end"><button data-x style="background:none;border:1px solid #444;color:#ccc;border-radius:8px;padding:7px 12px">Not now</button><button data-go style="background:#b3121c;border:0;color:#fff;border-radius:8px;padding:7px 14px;font-weight:700">Turn on</button></div>';
      d.body.appendChild(bar);
      var close = function () { put('hm_push_nudge', String(Date.now())); bar.remove(); nudgeUp = false; };
      bar.querySelector('[data-x]').onclick = close;
      bar.querySelector('[data-go]').onclick = function () {
        close();
        turnOn().then(function () { return why === 'answer' ? nightlySet(true).catch(function () {}) : null; })
          .then(function () { toast(why === 'answer' ? 'Alerts on. Tonight comes every evening at 7 Pacific.' : 'Alerts on.'); paint(); }).catch(function (e) { toast(WHY[e && e.message] || 'Could not turn alerts on.'); });
      };
    });
  }

  function start() {
    wire(); paint(); refresh();
    w.addEventListener('hm-moment', function (e) { setTimeout(function () { nudge(e && e.detail && e.detail.why); }, 1600); });
    w.addEventListener('hm-question-sent', function () { setTimeout(function () { nudge('question'); }, 1600); });
    /* the profile tab and sign-in happen without a page load: keep the switch in step */
    w.addEventListener('hashchange', paint);
    w.addEventListener('storage', paint);
    /* 12/27/26: the ask also comes once on opening the app, a few seconds in, and a few seconds
       after signing in. Before this it only came after a post, a save or an answer, and in the
       first three days on the App Store no member did any of those, so nobody was ever asked.
       Same rules as before: app only, signed in, alerts off, once every 14 days at most. */
    var wasIn = signedIn();
    var openAsk = function (ms) { setTimeout(function () { if (d.visibilityState !== 'hidden' && !d.getElementById('hmDoor')) nudge('open'); }, ms); };
    if (wasIn) openAsk(9000);
    setInterval(function () {
      var box = d.getElementById('meAlerts'); if (box && box.classList.contains('hidden') === signedIn()) paint();
      if (!wasIn && signedIn()) { wasIn = true; openAsk(7000); }
    }, 3000);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
  w.HMPush = { on: turnOn, off: turnOff, state: state, nightly: { state: nightlyState, on: nightlyOn, off: nightlyOff } };
})();
