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
    /* 12/23/26: one feed. The seven rooms (sightings, the board, the basement, meetups, the crew,
       the estate sale, the morgue) are off the nav until a topic outgrows the feed. */
    { key: 'community', label: 'Community', home: 'index.html#feed' }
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

  /* The Séance door: Blackout (12/21/26) keeps it a plain pill with a live red dot */
  if (!document.getElementById('seanceDoorCss')) {
    var st = document.createElement('style');
    st.id = 'seanceDoorCss';
    st.textContent = '.tabs .tab.seance-door span::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;' +
      'background:#ff1f2d;margin-right:7px;vertical-align:1px;box-shadow:0 0 8px #ff1f2d}';
    document.head.appendChild(st);
  }

  /* bottom tab bar on phones (Blackout, 12/21/26). Since 12/23/26: Tonight, Séance, Atlas, Films, You.
     The feed is one tap from Tonight (the chips and the question card both lead there). */
  if (!document.querySelector('.hm-tabbar')) {
    var I = {
      seance: '<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
      films: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
      atlas: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
      home: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
      you: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.2 3.6-6.5 8-6.5s8 2.3 8 6.5"/>'
    };
    var TABS = [['home', 'Tonight', 'index.html#home'], ['seance', 'S\u00e9ance', 'seance.html'],
      ['atlas', 'Atlas', 'index.html#map'], ['films', 'Films', 'index.html#films'], ['you', 'You', 'index.html#me']];
    var bar = document.createElement('nav');
    bar.className = 'hm-tabbar';
    bar.setAttribute('aria-label', 'Main');
    bar.innerHTML = TABS.map(function (t) {
      return '<a href="' + t[2] + '" data-tab="' + t[0] + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[t[0]] + '</svg>' + t[1] + '</a>';
    }).join('');
    document.body.appendChild(bar);
    document.body.classList.add('has-tabbar');
    var markTab = function () {
      var on = catOfCurrent() || (PAGE === 'index.html' ? 'home' : '');
      if (on === 'community') on = (PAGE === 'index.html' && location.hash === '#feed') ? 'home' : 'you';
      bar.querySelectorAll('a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === on); });
    };
    markTab();
    window.addEventListener('hashchange', markTab);
    bar.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (!a) return;
      var href = a.getAttribute('href');
      if (href.indexOf('index.html#') === 0 && PAGE === 'index.html') {
        e.preventDefault();
        var h = href.slice(href.indexOf('#'));
        if (location.hash === h) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
        location.hash = h;
        window.scrollTo(0, 0);
      }
    });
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
    var fx2 = null;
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

  var reduced = true; /* Blackout: no door animation, pages open instantly */
  var fx = null;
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
