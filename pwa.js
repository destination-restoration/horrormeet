/* Horror Meet as an app: service worker, install button, iPhone install help, back button when installed. */
(function () {
  var d = document, w = window, ls = w.localStorage;
  /* the store apps (iPhone shell, Android TWA) open the site with ?source=ios / ?source=twa;
     remember it for the session so every page knows it is inside the app */
  var ss = null; try { ss = w.sessionStorage; } catch (e) {}
  var native = !!w.Capacitor || /[?&]source=(ios|twa)\b/.test(location.search) || (ss && ss.getItem('hm_native') === '1');
  if (native && ss) { try { ss.setItem('hm_native', '1'); } catch (e) {} }
  var standalone = native || w.matchMedia('(display-mode: standalone)').matches || w.navigator.standalone === true;
  var ua = navigator.userAgent;
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isMobile = isIOS || /Android/.test(ua);
  if (standalone) d.documentElement.classList.add('hm-app');
  /* inside the iPhone app the page runs under the clock; a page whose viewport does not say
     viewport-fit=cover reports no safe area, so its header slides under the status bar (12/23/26) */
  if (native) {
    try {
      var vp = d.querySelector('meta[name="viewport"]');
      if (vp && !/viewport-fit/.test(vp.content)) vp.content += ', viewport-fit=cover';
    } catch (e) {}
  }

  /* iPhone/iPad build 4: a video going full screen crashes the app wherever the web view's element
     full screen is on (iPad): WebKit pulls the web view out of the SwiftUI host and UIKit throws
     UIViewControllerHierarchyInconsistency. Found by Zac on the iPad, 12/22/26. Until a new build
     fixes it natively, take full screen away from every embed inside the iOS app. The permission
     on the frame is what stops it; fs=0 only hides YouTube's button. */
  (function () {
    var fsOn = false;
    try { fsOn = !!(d.fullscreenEnabled || d.webkitFullscreenEnabled); } catch (e) {}
    /* build 5 and later fix the crash natively and say so in their user agent: leave full screen alone there */
    if (!w.Capacitor || !fsOn || /HMFullscreen\//.test(navigator.userAgent)) return;
    w.hmNoFullscreen = true;
    try {
      Element.prototype.requestFullscreen = function () { return Promise.reject(new TypeError('full screen is off in this build')); };
      Element.prototype.webkitRequestFullscreen = function () {};
      Element.prototype.webkitRequestFullScreen = function () {};
    } catch (e) {}
    function fix(f) {
      if (!f || f.tagName !== 'IFRAME' || f.__hmfs) return;
      f.__hmfs = 1;
      var changed = false;
      ['allowfullscreen', 'webkitallowfullscreen', 'mozallowfullscreen'].forEach(function (a) {
        if (f.hasAttribute(a)) { f.removeAttribute(a); changed = true; }
      });
      var allow = f.getAttribute('allow') || '';
      if (!/fullscreen\s+'none'/.test(allow)) {
        var parts = allow.split(';').map(function (x) { return x.trim(); }).filter(function (x) { return x && !/^fullscreen\b/.test(x); });
        parts.push("fullscreen 'none'");
        f.setAttribute('allow', parts.join('; '));
        changed = true;
      }
      var src = f.getAttribute('src') || '';
      if (/youtube(-nocookie)?\.com\/embed\//.test(src) && !/[?&]fs=0\b/.test(src)) {
        src += (src.indexOf('?') > -1 ? '&' : '?') + 'fs=0';
        changed = true;
      }
      if (changed && src) f.setAttribute('src', src); /* reload the frame so the new permission applies */
    }
    function sweep(root) {
      if (!root || !root.querySelectorAll) return;
      if (root.tagName === 'IFRAME') fix(root);
      var all = root.querySelectorAll('iframe');
      for (var i = 0; i < all.length; i++) fix(all[i]);
    }
    sweep(d);
    try {
      new MutationObserver(function (list) {
        for (var i = 0; i < list.length; i++) {
          var added = list[i].addedNodes;
          for (var j = 0; j < added.length; j++) sweep(added[j]);
        }
      }).observe(d.documentElement, { childList: true, subtree: true });
    } catch (e) {}
  })();

  /* the app's front door (12/22/26, Landon): inside the iPhone and Android apps you sign in or
     register before anything else. The website itself stays open to read. */
  (function () {
    if (!native) return;
    /* iPhone builds 1 to 3 open every page but the home page in Safari, so nobody could ever get
       past this door in them. Only builds with the in-app browser plugin (build 4 and up) get it. */
    try { if (w.Capacitor && typeof w.Capacitor.isPluginAvailable === 'function' && !w.Capacitor.isPluginAvailable('Browser')) return; } catch (e) {}
    var page = location.pathname.split('/').pop() || 'index.html';
    if (/^(join|signin|terms|privacy|rules|takedown|delete-account|offline)\.html$/.test(page)) return;
    var has = false;
    try { has = !!ls.getItem('sb-lwwtlsxvbzmddwdcbsnj-auth-token'); } catch (e) {}
    if (has) return;
    var el = d.createElement('div');
    el.id = 'hmDoor';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    /* 12/23/26: the door shows the house. Three live cards (the newest sitting, a film on the
       Shelf, the Atlas) in place of a logo and a sentence, so a stranger sees what is inside
       before being asked for an email. Each card has words of its own if the network is slow. */
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#000;color:#f5f5f5;overflow-y:auto;-webkit-overflow-scrolling:touch;' +
      'padding:calc(env(safe-area-inset-top) + 22px) 22px calc(env(safe-area-inset-bottom) + 22px);font:16px/1.5 Inter,-apple-system,sans-serif';
    var card = function (id, kick, title, sub, art) {
      return '<div id="' + id + '" style="display:flex;align-items:center;gap:14px;background:#0e0e0e;border:1px solid #1e1e1e;border-radius:16px;padding:10px;margin:0 0 10px;text-align:left">' +
        '<div data-art style="flex:none;width:108px;height:72px;border-radius:10px;background:#1a1a1a center/cover no-repeat;display:flex;align-items:center;justify-content:center;color:#ff1f2d">' + art + '</div>' +
        '<div style="min-width:0"><div style="font:700 10.5px/1 Inter,sans-serif;letter-spacing:.15em;text-transform:uppercase;color:#ff1f2d;margin:0 0 5px">' + kick + '</div>' +
        '<div data-title style="font:600 16.5px/1.2 Inter,sans-serif;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + title + '</div>' +
        '<div data-sub style="font:400 13px/1.3 Inter,sans-serif;color:#9a9a9a;margin-top:3px">' + sub + '</div></div></div>';
    };
    var svg = function (path) { return '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>'; };
    el.innerHTML = '<div style="max-width:420px;margin:0 auto;min-height:100%;display:flex;flex-direction:column;justify-content:center;text-align:center">' +
      '<div style="font:400 40px/1 Anton,Impact,sans-serif;letter-spacing:.01em;text-transform:uppercase;margin:0 0 6px">Horror Meet</div>' +
      '<p style="color:#b8b8b8;font-size:14.5px;margin:0 0 18px">Here is what is inside tonight.</p>' +
      card('hmDoorS', 'The S\u00e9ance', 'True scary stories, told at the table', 'A new sitting every Tuesday', svg('<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>')) +
      card('hmDoorF', 'Free films', 'Indie horror and the classics', 'Whole films. No ads. No rental.', svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>')) +
      card('hmDoorA', 'The Atlas', 'Real horror on a map', 'Haunted places and film sets near you', svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')) +
      '<div data-hm-sso style="margin-top:2px"></div>' +
      '<a href="/join.html?ref=app-door" style="display:block;margin-top:12px;background:#ff1f2d;color:#fff;font-weight:700;font-size:17px;padding:15px 0;border-radius:999px;text-decoration:none">Create a free account</a>' +
      '<a href="/signin.html" style="display:block;margin-top:10px;background:#1c1c1c;color:#fff;font-weight:700;font-size:17px;padding:15px 0;border-radius:999px;text-decoration:none">I have an account</a>' +
      '<p style="color:#b8b8b8;font-size:13.5px;margin:12px 0 0">Already joined on horrormeet.com? It is the same account. Just sign in.</p>' +
      '<p style="color:#777;font-size:12.5px;margin:14px 0 0">Free. No ads. 18 and older. By joining you agree to the <a href="/terms.html" style="color:#aaa">terms</a> and <a href="/privacy.html" style="color:#aaa">privacy policy</a>.</p></div>';
    /* fill the cards with what is really there right now */
    (function () {
      var API = 'https://lwwtlsxvbzmddwdcbsnj.supabase.co/rest/v1/';
      var KEY = 'sb_publishable_HexDGBDO-zSLkasLjsR6rw__Vi8JMZD';
      var get = function (path, count) {
        var h = { apikey: KEY, Authorization: 'Bearer ' + KEY };
        if (count) h.Prefer = 'count=exact';
        return fetch(API + path, { headers: h });
      };
      var put = function (id, art, title, sub) {
        var c = el.querySelector('#' + id);
        if (!c) return;
        if (art) { var a = c.querySelector('[data-art]'); a.style.backgroundImage = 'url("' + art.replace(/"/g, '') + '")'; a.innerHTML = ''; }
        if (title) c.querySelector('[data-title]').textContent = title;
        if (sub) c.querySelector('[data-sub]').textContent = sub;
      };
      get('seance_sittings?select=guest,guest_role,youtube_id,happened_at,premiere_at&status=eq.published&kind=neq.qa&youtube_id=not.is.null&order=happened_at.desc.nullslast&limit=12')
        .then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
          var now = Date.now();
          var at = function (x) { return new Date(x.premiere_at || x.happened_at).getTime(); };
          var out = rows.filter(function (x) { return at(x) <= now; }).sort(function (x, y) { return at(y) - at(x); })[0];
          if (!out || !/^[\w-]{6,}$/.test(out.youtube_id)) return;
          put('hmDoorS', 'https://i.ytimg.com/vi/' + out.youtube_id + '/hqdefault.jpg', out.guest, 'The newest sitting at the table');
        }).catch(function () {});
      get('films?select=title,year,poster_url&status=eq.approved&poster_url=not.is.null&order=featured.desc,created_at.desc&limit=1')
        .then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
          var f = rows[0];
          if (!f || !/^https:\/\//.test(f.poster_url || '')) return;
          put('hmDoorF', f.poster_url, f.title + (f.year ? ' (' + f.year + ')' : ''), 'Free tonight, with hundreds of classics.');
        }).catch(function () {});
      get('map_spots?select=id&status=eq.approved&limit=1', true)
        .then(function (r) {
          var n = Number(((r.headers.get('content-range') || '').split('/')[1]) || 0);
          if (n >= 100) put('hmDoorA', null, n.toLocaleString('en-US') + ' real places', 'Haunted places and film sets near you');
        }).catch(function () {});
    })();
    d.documentElement.style.overflow = 'hidden';
    (d.body || d.documentElement).appendChild(el);
    /* 12/23/26: one-tap sign-in right at the door. sso.js fills the box above the two buttons,
       and only when the provider is on and this build of the app can do it. */
    try { import('/sso.js?v=1').catch(function () {}); } catch (e) {}
  })();

  if ('serviceWorker' in navigator) {
    w.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }

  var css = d.createElement('style');
  css.textContent =
    'html.hm-app header.app{padding-top:env(safe-area-inset-top)}html.hm-app body:not(:has(header.app)){padding-top:env(safe-area-inset-top)}' +
    '.hm-install{position:fixed;left:0;right:0;bottom:0;z-index:2000;background:#0e0e0e;border-top:3px solid #ff1f2d;' +
    'display:flex;align-items:center;gap:12px;padding:12px 14px calc(12px + env(safe-area-inset-bottom));font:15px/1.35 Inter,-apple-system,sans-serif;color:#f3ede6;box-shadow:0 -6px 24px rgba(0,0,0,.6)}' +
    '.hm-install img{width:42px;height:42px;flex:none}' +
    '.hm-install .t{flex:1;min-width:0}.hm-install .t b{display:block;font-size:15.5px}.hm-install .t span{color:#b9a8a3;font-size:13px}' +
    '.hm-install .go{background:#ff1f2d;color:#f3ede6;border:0;font:700 15px Inter,-apple-system,sans-serif;padding:10px 16px;cursor:pointer;flex:none}' +
    '.hm-install .x{background:none;border:0;color:#7d6c68;font-size:24px;line-height:1;padding:4px 6px;cursor:pointer;flex:none}' +
    '.hm-sheet{position:fixed;inset:0;z-index:2100;background:rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center}' +
    '.hm-sheet .card{background:#0e0e0e;border-top:3px solid #ff1f2d;width:100%;max-width:520px;padding:20px 20px calc(22px + env(safe-area-inset-bottom));color:#f3ede6;font:16px/1.5 Inter,-apple-system,sans-serif}' +
    '.hm-sheet h3{font-family:Rye,Inter,-apple-system,sans-serif;margin:0 0 10px;font-size:20px}' +
    '.hm-sheet ol{margin:0 0 16px;padding-left:22px;color:#b9a8a3}.hm-sheet li{margin:6px 0}.hm-sheet li b{color:#f3ede6}' +
    '.hm-sheet .share{display:inline-block;width:18px;height:18px;vertical-align:-3px}' +
    '.hm-sheet button{background:#ff1f2d;color:#f3ede6;border:0;font:700 15px Inter,-apple-system,sans-serif;padding:10px 18px;cursor:pointer}' +
    '.hm-back{position:fixed;left:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:1900;background:rgba(18,11,12,.92);border:2px solid #33181b;' +
    'color:#f3ede6;font:700 15px Inter,-apple-system,sans-serif;padding:8px 14px;cursor:pointer}' +
    '.hm-back.hm-back-r{left:auto;right:12px}' +
    '.hm-getapp{color:#ff1f2d;font-weight:700;cursor:pointer}';
  d.head.appendChild(css);

  var deferred = null;
  w.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; maybeShow(true); });
  w.addEventListener('appinstalled', function () { hide(); try { ls.setItem('hmInstalled', '1'); } catch (e) {} });

  var SHARE_ICON = '<svg class="share" viewBox="0 0 24 24" fill="none" stroke="#4da3ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';

  function iosHelp() {
    var s = d.createElement('div');
    s.className = 'hm-sheet';
    s.innerHTML = '<div class="card" role="dialog" aria-label="Install Horror Meet"><h3>Put Horror Meet on your home screen</h3><ol>' +
      '<li>Tap the <b>Share</b> button ' + SHARE_ICON + ' (bottom of Safari, or the top bar in Chrome).</li>' +
      '<li>Scroll down and tap <b>Add to Home Screen</b>.</li>' +
      '<li>Tap <b>Add</b>. Horror Meet opens full screen, like any app.</li></ol>' +
      '<button type="button">Got it</button></div>';
    s.addEventListener('click', function (e) { if (e.target === s || e.target.tagName === 'BUTTON') s.remove(); });
    d.body.appendChild(s);
  }
  /* the iPhone app is on the App Store (US) since 12/24/26: iPhone and iPad visitors are sent
     there. The home-screen steps stay one tap away for anyone outside the US store. */
  var STORE = 'https://apps.apple.com/us/app/horror-meet/id6849767520';
  function iosStore() {
    var s = d.createElement('div');
    s.className = 'hm-sheet';
    s.innerHTML = '<div class="card" role="dialog" aria-label="Get the Horror Meet app"><h3>Horror Meet for iPhone</h3>' +
      '<p style="margin:0 0 14px;color:#b9a8a3">Free on the App Store. No ads.</p>' +
      '<a href="' + STORE + '" style="display:block;background:#ff1f2d;color:#f3ede6;font:700 16px Inter,-apple-system,sans-serif;padding:13px 0;text-align:center;text-decoration:none;margin:0 0 14px">Get it on the App Store</a>' +
      '<p style="margin:0 0 14px;color:#b9a8a3;font-size:14px">Outside the United States? <a data-home role="button" tabindex="0" style="color:#f3ede6;text-decoration:underline;cursor:pointer">Add it to your home screen</a> in place of the store app.</p>' +
      '<button type="button">Close</button></div>';
    s.addEventListener('click', function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-home')) { s.remove(); iosHelp(); return; }
      if (e.target === s || e.target.tagName === 'BUTTON') s.remove();
    });
    d.body.appendChild(s);
  }
  function install() {
    if (deferred) {
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; hide(); });
    } else if (isIOS) { iosStore(); }
  }
  w.hmInstall = install;

  var bar = null;
  function hide() { if (bar) { bar.remove(); bar = null; } }
  function snoozed() {
    try { var t = +ls.getItem('hmInstallSnooze') || 0; return Date.now() - t < 14 * 864e5 || ls.getItem('hmInstalled') === '1'; } catch (e) { return false; }
  }
  function maybeShow(now) {
    if (standalone || bar || snoozed()) return;
    if (/\/(join|signin|admin)\.html$/.test(location.pathname)) return;
    if (!deferred && !isIOS) return; // desktop Safari/Firefox: nothing to offer
    if (!isMobile && !deferred) return;
    var go = function () {
      if (bar || d.querySelector('.hm-sheet')) return;
      if (d.getElementById('hmNudge') || d.getElementById('hmGate')) { setTimeout(go, 4000); return; } // the join nudge goes first
      bar = d.createElement('div');
      bar.className = 'hm-install';
      bar.innerHTML = '<img src="/icon-192.png" alt=""><div class="t"><b>Get the Horror Meet app</b><span>' + (isIOS && !deferred ? 'Free on the App Store.' : 'Free. Full screen, on your home screen.') + '</span></div>' +
        '<button type="button" class="go">' + (deferred ? 'Install' : 'Get') + '</button><button type="button" class="x" aria-label="Not now">&times;</button>';
      bar.querySelector('.go').onclick = install;
      bar.querySelector('.x').onclick = function () { try { ls.setItem('hmInstallSnooze', String(Date.now())); } catch (e) {} hide(); };
      d.body.appendChild(bar);
    };
    setTimeout(go, now ? 1500 : 6000);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', function () { maybeShow(false); addFooterLink(); backButton(); });
  else { maybeShow(false); addFooterLink(); backButton(); }

  function addFooterLink() {
    if (standalone) return;
    var f = d.querySelector('footer');
    if (!f || f.querySelector('.hm-getapp')) return;
    var p = d.createElement('div');
    p.style.margin = '8px 0';
    p.innerHTML = '<a class="hm-getapp" role="button" tabindex="0">Get the Horror Meet app</a>';
    p.firstChild.onclick = function () {
      if (deferred || isIOS) install();
      else alert('Open horrormeet.com on your phone: in Safari tap Share, then Add to Home Screen. On Android, Chrome offers Install app in its menu.');
    };
    f.appendChild(p);
  }
  /* an installed app on iPhone has no browser back button, so give it one */
  function backButton() {
    if (!standalone || !isIOS) return;
    var home = /\/(index\.html)?$/.test(location.pathname) && (!location.hash || location.hash === '#home');
    if (home || history.length < 2) return;
    var b = d.createElement('button');
    b.className = 'hm-back'; b.type = 'button'; b.textContent = '\u2039 Back';
    b.onclick = function () { history.back(); };
    d.body.appendChild(b);
    /* never sit on top of a link, a button or a field: hop to the right side when one is under it (12/24/26) */
    var covers = function () {
      var r = b.getBoundingClientRect(), hit = false;
      b.style.pointerEvents = 'none';
      /* a little wider than the button itself, so it does not crowd a link either */
      [r.left - 10, r.left + 5, r.left + r.width / 3, r.left + r.width * 2 / 3, r.right - 5, r.right + 10].forEach(function (x) {
        [r.top + 5, r.top + r.height / 2, r.bottom - 5].forEach(function (y) {
          var el = x > 0 && x < w.innerWidth ? d.elementFromPoint(x, y) : null;
          if (el && el.closest && el.closest('a,button,input,select,textarea,label,summary') && !el.closest('.hm-tabbar')) hit = true;
        });
      });
      b.style.pointerEvents = '';
      return hit;
    };
    var place = function () {
      b.classList.remove('hm-back-r');
      if (covers()) { b.classList.add('hm-back-r'); if (covers()) b.classList.remove('hm-back-r'); }
    };
    var t, later = function () { clearTimeout(t); t = setTimeout(place, 140); };
    w.addEventListener('scroll', later, { passive: true });
    w.addEventListener('resize', later);
    setTimeout(place, 400); setTimeout(place, 1600);
  }
  /* pull down to refresh, inside the app only (12/25/26, Landon). A browser tab has its own.
     A pull first takes a fresh location, but only if you shared one before (this never asks),
     so the places near you are right when the page comes back. Then it reloads the page, which
     also brings in anything new. Coming back to a page that has sat for a while does the same. */
  function freshFix(ms) {
    return new Promise(function (res) {
      var had = null; try { had = ls.getItem('hm_me'); } catch (e) {}
      if (!had) { res(false); return; }
      var over = false, fin = function (ok) { if (!over) { over = true; res(ok); } };
      var ok = function (p) {
        try { ls.setItem('hm_me', JSON.stringify({ lat: +p.coords.latitude.toFixed(3), lng: +p.coords.longitude.toFixed(3) })); } catch (e) {}
        fin(true);
      };
      var bad = function () { fin(false); };
      var opts = { enableHighAccuracy: false, timeout: ms, maximumAge: 0 };
      var cap = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.Geolocation;
      var ask = function () {
        try {
          if (cap) cap.getCurrentPosition(opts).then(ok, bad);
          else if (navigator.geolocation) navigator.geolocation.getCurrentPosition(ok, bad, opts);
          else bad();
        } catch (e) { bad(); }
      };
      /* in a browser shell, only when location is already allowed, so a pull can never raise the permission box */
      if (!cap && navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then(function (r) { if (r.state === 'granted') ask(); else bad(); }, ask);
      } else ask();
      setTimeout(bad, ms + 600);
    });
  }
  function pullRefresh() {
    if (!standalone || !('ontouchstart' in w) || d.getElementById('hmPull')) return;
    var st = d.createElement('style');
    st.textContent = 'html.hm-app{overscroll-behavior-y:contain}'
      + '#hmPull{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 10px);z-index:1600;transform:translate(-50%,-80px);display:flex;align-items:center;gap:8px;'
      + 'background:#0a0a0a;border:1px solid #4a0f15;color:#fff;font:700 11px/1 -apple-system,system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;'
      + 'padding:9px 15px 9px 11px;border-radius:999px;box-shadow:0 8px 26px rgba(0,0,0,.75);pointer-events:none;opacity:0;white-space:nowrap}'
      + '#hmPull.snap{transition:transform .22s ease,opacity .22s ease}'
      + '#hmPull svg{width:16px;height:16px;flex:none;fill:#c1121f}'
      + '#hmPull.busy svg{animation:hmPullDrip .7s ease-in-out infinite alternate}'
      + '@keyframes hmPullDrip{from{transform:translateY(-2px) scale(.8);opacity:.55}to{transform:translateY(2px) scale(1.1);opacity:1}}';
    d.head.appendChild(st);
    var el = d.createElement('div');
    el.id = 'hmPull'; el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5C12 2.5 5 10.4 5 15.2a7 7 0 0 0 14 0C19 10.4 12 2.5 12 2.5z"/></svg><span></span>';
    d.body.appendChild(el);
    var label = el.lastChild, drop = el.firstChild;
    var TRIG = 64, MAX = 120, y0 = null, x0 = 0, pull = 0, sure = false, busy = false;
    var top = function () { return (d.scrollingElement || d.documentElement).scrollTop; };
    var draw = function (p) {
      el.style.opacity = String(Math.min(1, p / 28));
      el.style.transform = 'translate(-50%,' + (Math.min(p, TRIG + 14) - 60) + 'px)';
      if (!busy) {
        label.textContent = p >= TRIG ? 'Release to refresh' : 'Pull to refresh';
        drop.style.transform = 'scale(' + (0.7 + 0.4 * Math.min(1, p / TRIG)) + ')';
      }
    };
    var rest = function () { el.classList.add('snap'); draw(0); };
    var typing = function () {
      var a = d.activeElement;
      return !!(a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
    };
    /* words someone typed and has not sent yet */
    var draft = function () {
      var f = d.querySelectorAll('textarea,input[type="text"],input:not([type])');
      for (var i = 0; i < f.length; i++) if (f[i].offsetParent && (f[i].value || '').trim().length > 3) return true;
      return false;
    };
    var watching = function () {
      if (d.querySelector('.hm-inplay iframe,iframe[src*="youtube"],iframe[src*="vimeo"],iframe[src*="instagram"]')) return true;
      var v = d.querySelectorAll('video');
      for (var i = 0; i < v.length; i++) if (!v[i].paused) return true;
      return false;
    };
    /* never from the map, a field, a player, a sheet or bar pinned to the screen, or a list that is scrolled itself */
    var off = function (t) {
      if (!t || !t.closest) return true;
      if (t.closest('.leaflet-container,input,textarea,select,[contenteditable],iframe,video,[role="dialog"],.hm-nopull')) return true;
      for (var n = t; n && n !== d.body && n !== d.documentElement; n = n.parentElement) {
        if (n.scrollTop > 0) return true;
        if (w.getComputedStyle(n).position === 'fixed') return true;
      }
      return false;
    };
    var go = function (why) {
      if (busy) return;
      busy = true;
      var had = null; try { had = ls.getItem('hm_me'); } catch (e) {}
      el.classList.add('snap', 'busy');
      drop.style.transform = '';
      label.textContent = had ? 'Finding you' : (why || 'Refreshing');
      draw(TRIG);
      var t0 = Date.now();
      freshFix(6000).then(function () {
        label.textContent = why || 'Refreshing';
        setTimeout(function () { location.reload(); }, Math.max(0, 450 - (Date.now() - t0)));
      });
    };
    d.addEventListener('touchstart', function (e) {
      y0 = null;
      if (busy || e.touches.length !== 1 || top() > 0 || typing() || off(e.target)) return;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; pull = 0; sure = false;
      el.classList.remove('snap');
    }, { passive: true });
    d.addEventListener('touchmove', function (e) {
      if (y0 === null || busy) return;
      var dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
      if (!sure) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { y0 = null; return; }
        sure = true;
      }
      if (top() > 0) { y0 = null; pull = 0; rest(); return; }
      if (e.cancelable) e.preventDefault();
      pull = Math.max(0, Math.min(MAX, dy * 0.5));
      draw(pull);
    }, { passive: false });
    var end = function () {
      if (y0 === null) return;
      y0 = null;
      if (pull >= TRIG) go(); else rest();
      pull = 0;
    };
    d.addEventListener('touchend', end, { passive: true });
    d.addEventListener('touchcancel', function () { if (y0 !== null) { y0 = null; pull = 0; rest(); } }, { passive: true });
    /* back in the app after a while: a page open half an hour or more reloads (unless you are
       typing or watching); a shorter trip away just rechecks where you are and redraws what is near */
    var loadedAt = Date.now(), hiddenAt = 0;
    d.addEventListener('visibilitychange', function () {
      if (d.hidden) { hiddenAt = Date.now(); return; }
      if (!hiddenAt || busy) return;
      var away = Date.now() - hiddenAt, age = Date.now() - loadedAt;
      hiddenAt = 0;
      if (away < 5 * 60e3) return;
      if (age >= 30 * 60e3 && !typing() && !draft() && !watching()) { go('Checking for new'); return; }
      freshFix(8000).then(function (ok) { if (ok) { try { w.dispatchEvent(new CustomEvent('hm-me')); } catch (e) {} } });
    });
    w.HMRefresh = go;
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', pullRefresh); else pullRefresh();
  /* Apple's star rating prompt (iPhone app 1.0.2 and later, 12/26/26). The app says it has the
     prompt with "HMReview/1" in its user agent. Asked after a good moment (an answer, a saved
     place, a check-in, a post, a question sent), never on first open: it takes two moments, or one
     moment on a second day of use. Since 12/27/26 it also comes without a moment to a member who
     has come back: on a second day of use, or the third time the app is opened, half a minute in
     and only while they are not typing or watching (in the first three days on the App Store no
     member did anything that counted as a moment, so nobody would ever have been asked).
     Once asked, not again for 120 days. Apple has the last word on
     whether the prompt really shows (three times a year at most, never in TestFlight). */
  (function () {
    if (!/HMReview\/1/.test(navigator.userAgent)) return;
    var ls = w.localStorage;
    function num(k) { try { return Number(ls.getItem(k) || 0); } catch (e) { return 0; } }
    function put(k, v) { try { ls.setItem(k, String(v)); } catch (e) {} }
    var day = new Date().toISOString().slice(0, 10);
    try { if (ls.getItem('hm_rv_day') !== day) { ls.setItem('hm_rv_day', day); put('hm_rv_days', num('hm_rv_days') + 1); } } catch (e) {}
    function ask(force) {
      var p = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.HMReview;
      if (!p || !p.request) return;
      if (!force) {
        if (Date.now() - num('hm_rv_asked') < 120 * 86400000) return;
        if (d.getElementById('hmPushAsk') || d.getElementById('hmDoor')) return;
      }
      put('hm_rv_asked', Date.now());
      try { p.request().catch(function () {}); } catch (e) {}
    }
    function moment() {
      var m = num('hm_rv_moments') + 1;
      put('hm_rv_moments', m);
      if (m >= 2 || num('hm_rv_days') >= 2) setTimeout(function () { ask(false); }, 4500);
    }
    w.addEventListener('hm-moment', moment);
    w.addEventListener('hm-question-sent', moment);
    /* a member who came back */
    var opens = num('hm_rv_opens');
    try { var ss2 = w.sessionStorage; if (!ss2.getItem('hm_rv_open')) { ss2.setItem('hm_rv_open', '1'); opens += 1; put('hm_rv_opens', opens); } } catch (e) {}
    function busy() {
      var a = d.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
      if (d.querySelector('.hm-inplay iframe,iframe[src*="youtube"],iframe[src*="vimeo"],iframe[src*="instagram"]')) return true;
      var v = d.querySelectorAll('video');
      for (var i = 0; i < v.length; i++) if (!v[i].paused) return true;
      return d.visibilityState === 'hidden';
    }
    function signed() { try { var k = 'sb-lwwtlsxvbzmddwdcbsnj-auth-token'; return !!(w.sessionStorage.getItem(k) || ls.getItem(k)); } catch (e) { return false; } }
    if (num('hm_rv_days') >= 2 || opens >= 3) {
      var tries = 0;
      var back = function () {
        if (!signed()) return;
        if (busy() || d.getElementById('hmPushAsk')) { if (++tries < 6) setTimeout(back, 30000); return; }
        ask(false);
      };
      setTimeout(back, 30000);
    }
    /* for checking a new build in the simulator */
    if (/[?&]hmreview=test\b/.test(location.search)) setTimeout(function () { ask(true); }, 3000);
  })();

  /* alerts: push.js (12/20/26) */
  w.HMPushLoaded = true;
  (function () { var sc = d.createElement('script'); sc.src = '/push.js?v=4'; sc.defer = true; (d.head || d.documentElement).appendChild(sc); })();
})();
