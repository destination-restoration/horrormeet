(function () {
  var PAGE = location.pathname.split('/').pop() || 'index.html';
  /* 12/21/26: four doors. The Séance first, then what is alive (films, the map);
     every member room sits behind the one Community door until there is a crowd. */
  var CATS = [
    { key: 'seance', label: 'The Séance', href: 'seance.html' },
    { key: 'films', label: 'Films', home: 'index.html#films', rooms: [
      ['The Shelf', 'index.html#films'], ['The Vault', 'vault.html'],
      ['The Awards', 'awards.html'], ['The Circuit', 'festivals.html']] },
    { key: 'atlas', label: 'The Atlas', home: 'index.html#map', rooms: [
      ['The Atlas', 'index.html#map'], ['News Wire', 'index.html#news']] },
    { key: 'community', label: 'Community', home: 'index.html#feed', rooms: [
      ['Sightings', 'index.html#feed'], ['The Board', 'index.html#board'],
      ['The Basement', 'basement.html'], ['Meetups', 'index.html#meetups'],
      ['The Crew', 'crew.html'], ['Estate Sale', 'market.html'], ['The Morgue', 'morgue.html']] }
  ];

  function roomIsCurrent(href) {
    if (href.indexOf('index.html#') === 0) return PAGE === 'index.html' && location.hash === href.slice(href.indexOf('#'));
    return href === PAGE;
  }
  function catOfCurrent() {
    if (PAGE === 'seance.html' || /\/seance\//.test(location.pathname)) return 'seance';
    for (var i = 0; i < CATS.length; i++) {
      var c = CATS[i];
      if (!c.rooms) continue;
      for (var j = 0; j < c.rooms.length; j++) if (roomIsCurrent(c.rooms[j][1])) return c.key;
    }
    if (PAGE === 'index.html' && (!location.hash || location.hash === '#home')) return null;
    return 'community';
  }

  var tabsEl = document.querySelector('nav.tabs');
  var guidesEl = document.querySelector('.guides');
  if (!tabsEl || !guidesEl) return;
  var active = catOfCurrent();

  var locked = active;
  function findCat(key) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].key === key) return CATS[i];
    return null;
  }
  function renderDoors() {
    tabsEl.innerHTML = CATS.map(function (c) {
      var cls = 'tab' + (c.key === 'seance' ? ' seance-door' : '') + (locked && c.key === locked ? ' active' : '');
      var href = c.href || '#';
      return '<a class="' + cls + '" href="' + href + '" data-cat="' + c.key + '"><span>' + c.label + '</span></a>';
    }).join('');
  }
  function renderChips(key) {
    var cat = findCat(key);
    if (cat && cat.rooms) {
      guidesEl.style.display = '';
      guidesEl.innerHTML = cat.rooms.map(function (r) {
        return '<a href="' + r[1] + '"' + (roomIsCurrent(r[1]) ? ' class="on"' : '') + '><span>' + r[0] + '</span></a>';
      }).join('');
    } else {
      guidesEl.innerHTML = '';
      guidesEl.style.display = 'none';
    }
  }

  /* The Séance door: its own button, lit by candles (12/19/26) */
  if (!document.getElementById('seanceDoorCss')) {
    var st = document.createElement('style');
    st.id = 'seanceDoorCss';
    st.textContent =
      '.tabs .tab.seance-door{border-color:#c8a2ff !important;background:' +
        'radial-gradient(ellipse at 50% 30%, rgba(255,170,60,.35) 0, rgba(120,40,160,.35) 38%, transparent 70%),' +
        'repeating-linear-gradient(90deg,#1a0a22 0 10px,#22102c 10px 11px,#1b0b24 11px 20px,#12061a 20px 21px) !important;' +
        'box-shadow:0 0 14px rgba(170,90,255,.55), inset 0 0 18px rgba(255,150,40,.25) !important;animation:hmSeanceGlow 3.2s ease-in-out infinite}' +
      '.tabs .tab.seance-door span{border-color:#c8a2ff !important;color:#fff}' +
      '.tabs .tab.seance-door::before{content:"\\1F56F";border:0 !important;box-shadow:none !important;background:none !important;' +
        'font-size:22px;line-height:1;text-align:center;top:12% !important;height:auto !important;filter:drop-shadow(0 0 6px rgba(255,170,60,.9));animation:hmFlicker 1.7s steps(2,end) infinite}' +
      '.tabs .tab.seance-door::after{background:#ffb347 !important;box-shadow:0 0 8px rgba(255,179,71,.95) !important}' +
      '.tabs .tab.seance-door.active{background:' +
        'radial-gradient(ellipse at 50% 30%, rgba(255,190,80,.55) 0, rgba(150,60,200,.55) 40%, transparent 72%),' +
        'repeating-linear-gradient(90deg,#4a1466 0 10px,#561a75 10px 11px,#4b1568 11px 20px,#3a0f52 20px 21px) !important}' +
      '@keyframes hmSeanceGlow{0%,100%{box-shadow:0 0 10px rgba(170,90,255,.45), inset 0 0 14px rgba(255,150,40,.2)}50%{box-shadow:0 0 20px rgba(190,110,255,.8), inset 0 0 22px rgba(255,160,50,.35)}}' +
      '@keyframes hmFlicker{0%{opacity:1}50%{opacity:.82}100%{opacity:1}}' +
      '@media (prefers-reduced-motion: reduce){.tabs .tab.seance-door,.tabs .tab.seance-door::before{animation:none}}';
    document.head.appendChild(st);
  }
  renderDoors();
  renderChips(locked);
  window.addEventListener('hashchange', function () {
    locked = catOfCurrent();
    renderDoors();
    renderChips(locked);
  });

  /* hover peek is desktop-only: on touch it makes iOS demand a second tap */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    tabsEl.addEventListener('mouseover', function (e) {
      var a = e.target.closest('a.tab');
      if (!a) return;
      var cat = findCat(a.dataset.cat);
      if (cat && cat.rooms) renderChips(cat.key);
    });
    tabsEl.addEventListener('mouseleave', function () { renderChips(locked); });
  }

  function navTo(href) {
    if (href.indexOf('index.html#') === 0 && PAGE === 'index.html') {
      location.hash = href.slice(href.indexOf('#'));
      return;
    }
    var fx2 = document.getElementById('doorFx');
    if (!fx2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { window.location.href = href; return; }
    fx2.classList.remove('go'); void fx2.offsetWidth; fx2.classList.add('go');
    setTimeout(function () { window.location.href = href; }, 340);
  }

  /* a category door goes straight to its front room; the chips below jump between rooms */
  tabsEl.addEventListener('click', function (e) {
    var a = e.target.closest('a.tab');
    if (!a) return;
    var cat = findCat(a.dataset.cat);
    if (cat && cat.home) {
      e.preventDefault();
      navTo(cat.home);
    }
  });

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fx = document.getElementById('doorFx');
  if (!fx && !reduced) {
    fx = document.createElement('div');
    fx.id = 'doorFx';
    fx.innerHTML = '<div class="frame"><div class="panel"></div></div>';
    document.body.appendChild(fx);
  }

  document.addEventListener('click', function (e) {
    var d = e.target.closest('.guides a, a.tab[data-cat="seance"], .app-bar .logo');
    if (!d) return;
    var href = d.getAttribute('href');
    if (!href || href === '#' || d.classList.contains('on')) return;
    if (href.indexOf('index.html#') === 0 && PAGE === 'index.html') {
      e.preventDefault();
      var h = href.slice(href.indexOf('#'));
      if (location.hash === h || (h === '#home' && !location.hash)) {
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        location.hash = h;
      }
      return;
    }
    if (reduced || !fx) return;
    e.preventDefault();
    fx.classList.remove('go'); void fx.offsetWidth; fx.classList.add('go');
    setTimeout(function () { window.location.href = href; }, 340);
  });
})();
