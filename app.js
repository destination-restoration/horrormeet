import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { joinPrompt } from './gate.js';
import { blockedIds, blockMember, unblockMember, blockedList, modLinks } from './blocks.js?v=1';

export const SUPABASE_URL = 'https://lwwtlsxvbzmddwdcbsnj.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_HexDGBDO-zSLkasLjsR6rw__Vi8JMZD';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: {
  getItem: (k) => (sessionStorage.getItem('hm_nokeep') ? sessionStorage : localStorage).getItem(k),
  setItem: (k, v) => (sessionStorage.getItem('hm_nokeep') ? sessionStorage : localStorage).setItem(k, v),
  removeItem: (k) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
} } });

const $ = (id) => document.getElementById(id);
const toastEl = $('toast');
let session = null;
let myProfile = null;
const savedIds = new Set(); // My Atlas pin ids, declared early: refreshSession can run before the map code
const beenIds = new Set(); // places the member has been ("I've been here", 12/23/26)

export function toast(msg, ms = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), ms);
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s ?? '';
  return d.innerHTML;
}

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/* ---------- auth ---------- */
async function refreshSession() {
  const { data } = await sb.auth.getSession();
  session = data.session;
  if (session) {
    let { data: p } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
    const pending = JSON.parse(localStorage.getItem('hm_join') || 'null');
    if (pending?.u && p && !p.username) {
      const { error: applyErr } = await sb.from('profiles').update({
        username: pending.u,
        fav_movie: pending.fav_movie || null, fav_haunt: pending.fav_haunt || null
      }).eq('id', session.user.id);
      if (pending.phone) await sb.from('profiles_private').upsert({ id: session.user.id, phone: pending.phone });
      if (!applyErr) { localStorage.removeItem('hm_join'); toast('Welcome to the board, @' + pending.u); }
      const { data: p2 } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
      p = p2;
    }
    myProfile = p;
  } else {
    myProfile = null;
  }
  renderAuthState();
  loadSavedIds();
}

function renderAuthState() {
  const chip = $('authChip');
  const signup = $('signupChip');
  if (signup) signup.style.display = session ? 'none' : '';
  if (session) {
    chip.textContent = myProfile?.username ? '@' + myProfile.username : 'Set username';
    chip.classList.add('red');
    $('composerAuthed')?.classList.remove('hidden');
    $('composerAnon')?.classList.add('hidden');
    $('threadAuthed')?.classList.remove('hidden');
    $('threadAnon')?.classList.add('hidden');
    $('filmAuthed')?.classList.remove('hidden');
    $('filmAnon')?.classList.add('hidden');
    if (!myProfile?.username) promptUsername();
  } else {
    chip.textContent = 'Sign in';
    chip.classList.add('red');
    $('composerAuthed')?.classList.add('hidden');
    $('composerAnon')?.classList.remove('hidden');
    $('threadAuthed')?.classList.add('hidden');
    $('threadAnon')?.classList.remove('hidden');
    $('filmAuthed')?.classList.add('hidden');
    $('filmAnon')?.classList.remove('hidden');
  }
}

async function promptUsername() {
  while (true) {
    const u = prompt('Pick a username (3-24 letters, numbers, underscores). You need one to enter the house.');
    if (u === null || !u.trim()) {
      await sb.auth.signOut();
      session = null; myProfile = null;
      renderAuthState();
      toast('A username is required to join. Sign in again anytime to pick one.');
      return;
    }
    const { error } = await sb.from('profiles').update({ username: u.trim() }).eq('id', session.user.id);
    if (!error) { await refreshSession(); toast('Welcome to the board, @' + u.trim()); return; }
    toast(error.message.includes('duplicate') ? 'Username taken. Try another.' : 'Invalid username. Letters, numbers, underscores, 3-24 characters.');
  }
}

sb.auth.onAuthStateChange(async (event) => {
  if (event === 'PASSWORD_RECOVERY') {
    let pw = null;
    while (!pw || pw.length < 8) {
      pw = prompt('Set your new password (at least 8 characters):');
      if (pw === null) return;
    }
    const { error } = await sb.auth.updateUser({ password: pw });
    toast(error ? error.message : 'Password set. That is your key from now on.');
    if (!error) await refreshSession();
  }
});

$('authChip')?.addEventListener('click', async () => {
  if (!session) { location.href = 'signin.html'; return; }
  if (!myProfile?.username) return promptUsername();
  openAccount();
});

function openAccount() {
  document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
  for (const name of ['home', 'feed', 'board', 'films', 'news', 'map', 'meetups', 'me']) {
    $('tab-' + name).classList.toggle('hidden', name !== 'me');
  }
  loadMe();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- tabs ---------- */
function throughTheDoor(fn) {
  const fx = document.getElementById('doorFx');
  if (!fx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return; }
  fx.classList.remove('go');
  void fx.offsetWidth;
  fx.classList.add('go');
  setTimeout(fn, 300);
  setTimeout(() => fx.classList.remove('go'), 700);
}
document.querySelectorAll('.tab').forEach((t) =>
  t.addEventListener('click', () => {
    if (!t.dataset.tab) return;
    if (t.classList.contains('active')) return;
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    throughTheDoor(() => {
      for (const name of ['home', 'feed', 'board', 'films', 'news', 'map', 'meetups', 'me']) {
        $('tab-' + name).classList.toggle('hidden', t.dataset.tab !== name);
      }
      if (t.dataset.tab === 'films') loadFilms();
      if (t.dataset.tab === 'news') loadNews();
      if (t.dataset.tab === 'map') loadMap();
      if (t.dataset.tab === 'me') loadMe();
      window.scrollTo(0, 0);
    });
  })
);



/* ---------- the atlas (map) ----------
   Built to carry thousands of pins: one light index loads every spot (id, name,
   where, what kind), markers are clustered, and the full detail row is fetched
   only when someone actually opens a pin. */
let map = null, mapCluster = null, mapCat = 'all', addMode = false, pendingPin = null;
let mapIndex = null, mapMarkers = new Map(), spotCache = new Map();
let mapQ = '';

const PIN_COLORS = { film: '#ff1f2d', real: '#e8d9a0', sale: '#2ecc71' };
function pinStyle(s) {
  const sale = !!s.for_sale;
  const c = sale ? PIN_COLORS.sale : (s.category === 'film' ? PIN_COLORS.film : PIN_COLORS.real);
  return { radius: sale ? 9 : 7, weight: sale ? 3 : 2, color: c, fillColor: c,
           fillOpacity: sale ? 0.95 : 0.8, className: sale ? 'pin-sale' : '' };
}

async function loadMap() {
  if (!window.L || !window.L.markerClusterGroup) { setTimeout(loadMap, 300); return; }
  if (!map) {
    map = L.map('mapEl', { worldCopyJump: true }).setView([37.5, -96], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors', maxZoom: 19, className: 'dark-tiles'
    }).addTo(map);
    mapCluster = L.markerClusterGroup({
      maxClusterRadius: 55, showCoverageOnHover: false, chunkedLoading: true,
      iconCreateFunction: (cluster) => {
        const n = cluster.getChildCount();
        const size = n < 10 ? 34 : n < 100 ? 42 : 52;
        return L.divIcon({ html: `<span>${n}</span>`, className: 'hm-cluster',
                           iconSize: L.point(size, size) });
      }
    });
    map.addLayer(mapCluster);
    map.on('click', (e) => {
      if (!addMode) return;
      pendingPin?.remove();
      pendingPin = L.circleMarker(e.latlng, { radius: 9, color: '#fff', fillColor: '#b3121b', fillOpacity: 1 }).addTo(map);
      $('spotCoords').textContent = `Pin dropped at ${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}`;
      $('spotForm').classList.remove('hidden');
      $('spotForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  setTimeout(() => map.invalidateSize(), 100);

  if (!mapIndex) {
    mapIndex = [];
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from('map_spots')
        .select('id,title,category,kind,lat,lng,for_sale')
        .eq('status', 'approved').order('id').range(from, from + PAGE - 1);
      if (error || !data || !data.length) break;
      mapIndex = mapIndex.concat(data);
      if (data.length < PAGE) break;
    }
  }
  renderMapFilters();
  drawPins();
  /* deep link from a static atlas page: index.html?spot=123#map opens that pin */
  const want = Number(new URLSearchParams(location.search).get('spot'));
  /* otherwise the Atlas opens on YOU (12/21/26, Landon): centered on where you stand,
     with the closest horror listed by distance. The last known spot loads instantly,
     then a fresh fix replaces it. If location is off, the map stays on the US. */
  if (!want && !mapLocatedOnce) {
    mapLocatedOnce = true;
    const last = lastKnownMe();
    if (last) showMe(last, false);
    locateMe(!last);
  } else if (me) renderNear();
  if (want) {
    const s = mapIndex.find((r) => r.id === want);
    /* pins are added to the cluster in chunks, so wait until this one is actually in it */
    if (s) {
      let tries = 0;
      const open = () => {
        const m = mapMarkers.get(s.id);
        if (m && mapCluster.hasLayer(m)) flyToSpot(s);
        else if (tries++ < 40) setTimeout(open, 150);
        else map.setView([s.lat, s.lng], 15);
      };
      open();
    }
    history.replaceState(null, '', location.pathname + '#map');
  }
}

/* ---- where you are (12/21/26) ---- */
let me = null, meMarker = null, mapLocatedOnce = false;
function lastKnownMe() {
  try { const v = JSON.parse(localStorage.getItem('hm_me') || 'null'); return v && v.lat ? v : null; } catch (_) { return null; }
}
function milesBetween(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function fmtMiles(mi) {
  if (mi < 0.2) return 'right here';
  if (mi < 10) return mi.toFixed(1) + ' mi';
  return Math.round(mi).toLocaleString('en-US') + ' mi';
}
function showMe(pos, fly) {
  me = { lat: pos.lat, lng: pos.lng };
  if (!map) return;
  const icon = L.divIcon({ className: '', html: '<div class="hm-me" title="You are here"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  if (meMarker) meMarker.setLatLng([me.lat, me.lng]);
  else meMarker = L.marker([me.lat, me.lng], { icon, zIndexOffset: 1000, interactive: false }).addTo(map);
  /* zoom so the nearest few pins are on screen too, not just your street */
  const near = (mapIndex || []).map((r) => milesBetween(me, r)).sort((x, y) => x - y);
  const reach = near[9] || 30;
  const z = reach < 3 ? 13 : reach < 8 ? 12 : reach < 20 ? 11 : reach < 45 ? 10 : reach < 90 ? 9 : reach < 200 ? 8 : 7;
  if (fly && map.flyTo) map.flyTo([me.lat, me.lng], z, { duration: 0.8 }); else map.setView([me.lat, me.lng], z);
  renderNear();
}
function locateMe(loud) {
  /* inside the iPhone app, ask through the native plugin: the web API makes iOS ask twice (app, then "horrormeet.com") */
  const capGeo = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Geolocation;
  if (!capGeo && !navigator.geolocation) { if (loud) toast('This browser cannot share a location.'); return; }
  const btn = $('mapMeBtn');
  if (btn && loud) btn.textContent = 'Finding you...';
  const getPos = capGeo
    ? (ok, bad, opts) => capGeo.getCurrentPosition(opts).then(ok, bad)
    : (ok, bad, opts) => navigator.geolocation.getCurrentPosition(ok, bad, opts);
  getPos((p) => {
    const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
    try { localStorage.setItem('hm_me', JSON.stringify({ lat: +pos.lat.toFixed(3), lng: +pos.lng.toFixed(3) })); } catch (_) {}
    if (btn) btn.textContent = '\u25CE Near me';
    showMe(pos, true);
  }, () => {
    if (btn) btn.textContent = '\u25CE Near me';
    if (loud) {
      const sum = $('nearSum');
      if (sum) sum.innerHTML = 'Turn on location for Horror Meet to see how far you are from each place. Until then, here is the whole map.';
    }
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60e3 });
}
function renderNear() {
  const box = $('mapNear'), sum = $('nearSum');
  if (!box || !me || !mapIndex) return;
  const active = FILTERS.find((f) => f.key === mapCat) || FILTERS[0];
  const rows = mapIndex.filter((s) => active.test(s) && mapMatches(s))
    .map((s) => ({ s, d: milesBetween(me, s) })).sort((x, y) => x.d - y.d);
  const within = (mi) => rows.filter((r) => r.d <= mi).length;
  const n25 = within(25), n100 = within(100);
  if (sum) sum.innerHTML = n25
    ? `<b>${n25.toLocaleString('en-US')}</b> within 25 miles of you \u00b7 <b>${n100.toLocaleString('en-US')}</b> within 100`
    : (n100 ? `<b>${n100.toLocaleString('en-US')}</b> within 100 miles of you. The closest:` : 'Nothing within 100 miles yet. The closest to you:');
  const tag = (s) => s.for_sale ? 'For sale' : s.kind === 'haunted' ? 'Haunt' : s.kind === 'prison' ? 'Prison' : s.kind === 'ghost town' ? 'Ghost town' : s.category === 'film' ? 'Film' : 'Real';
  box.innerHTML = rows.slice(0, 10).map(({ s, d }) =>
    `<a data-near="${s.id}"><div><b>${esc(s.title)}</b><span>${esc(tag(s))}</span></div><i>${fmtMiles(d)}</i></a>`).join('');
}
$('mapNear')?.addEventListener('click', (e) => {
  const a = e.target.closest('[data-near]');
  if (!a || !mapIndex) return;
  const s = mapIndex.find((r) => r.id === Number(a.dataset.near));
  if (s) { $('mapEl').scrollIntoView({ behavior: 'smooth', block: 'center' }); flyToSpot(s); }
});
$('mapMeBtn')?.addEventListener('click', () => locateMe(true));
$('mapNvBtn')?.addEventListener('click', () => {
  const on = $('mapEl').classList.toggle('nv');
  $('mapNvBtn').textContent = on ? 'Night vision: on' : 'Night vision';
  try { localStorage.setItem('hm_nv', on ? '1' : ''); } catch (_) {}
});
try { if (localStorage.getItem('hm_nv')) { $('mapEl')?.classList.add('nv'); if ($('mapNvBtn')) $('mapNvBtn').textContent = 'Night vision: on'; } } catch (_) {}

/* ---- What happened here? (12/24/26, Danny's idea) ----
   Reported homicides near a point, from open police data, plus what the Atlas has close by.
   The data is a static file per city (tools/build_homicides_la.py). The police round every
   location to the block, and the file carries nothing about the victim. */
const HERE_CITIES = [{ name: 'Los Angeles', file: 'data/here-la.json?v=1', box: [33.70, -118.67, 34.34, -118.15] }];
const HERE_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const hereCache = {};
let hereLayer = null, hereRows = [];
function herePoint() {
  /* where you stand, unless you have moved the map to look at somewhere else */
  const c = map ? map.getCenter() : null;
  const mid = c ? { lat: c.lat, lng: c.lng } : null;
  if (me && mid && map.getZoom() >= 12 && milesBetween(me, mid) > 0.3) return { ...mid, mine: false };
  if (me) return { lat: me.lat, lng: me.lng, mine: true };
  if (mid && map.getZoom() >= 12) return { ...mid, mine: false };
  return null;
}
function hereClear() {
  if (hereLayer) { hereLayer.remove(); hereLayer = null; }
  hereRows = [];
  const box = $('hereBox');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}
async function whatHappenedHere() {
  const box = $('hereBox'), btn = $('mapHereBtn');
  if (!box || !map) return;
  const p = herePoint();
  box.classList.remove('hidden');
  if (!p) {
    box.innerHTML = '<p class="here-sum">Tap <b>Near me</b> first, or zoom the map into a neighborhood, then ask again.</p>';
    locateMe(true);
    return;
  }
  const where = p.mine ? 'you' : 'the middle of the map';
  const city = HERE_CITIES.find((c) => p.lat > c.box[0] && p.lat < c.box[2] && p.lng > c.box[1] && p.lng < c.box[3]);
  /* what the Atlas has within a mile */
  const atlas = (mapIndex || []).map((s) => ({ s, d: milesBetween(p, s) })).filter((r) => r.d <= 1).sort((a, b) => a.d - b.d).slice(0, 6);
  const atlasHtml = atlas.length
    ? `<div class="here-sub">On the Atlas within a mile</div><div class="bo-places">` + atlas.map(({ s, d }) =>
        `<a data-near="${s.id}"><div><b>${esc(s.title)}</b><span>${esc(s.category === 'film' ? 'Film' : (s.kind || 'real').replace(/^./, (ch) => ch.toUpperCase()))}</span></div><i>${fmtMiles(d)}</i></a>`).join('') + '</div>'
    : '';
  if (hereLayer) { hereLayer.remove(); hereLayer = null; }
  hereRows = [];
  if (!city) {
    box.innerHTML = `<div class="here-h">What happened here?</div>
      <p class="here-sum">Police records are loaded for <b>Los Angeles</b> so far. More cities are coming.</p>${atlasHtml}
      <p class="here-src"><a data-here-clear>Close</a></p>`;
    return;
  }
  if (btn) btn.textContent = 'Looking...';
  let data = hereCache[city.file];
  try {
    if (!data) data = hereCache[city.file] = await (await fetch(city.file)).json();
  } catch (_) {
    if (btn) btn.textContent = 'What happened here?';
    box.innerHTML = '<p class="here-sum">The records did not load. Check your connection and try again.</p>';
    return;
  }
  if (btn) btn.textContent = 'What happened here?';
  const near = [];
  for (const r of data.rows) {
    if (Math.abs(r[0] - p.lat) > 0.016 || Math.abs(r[1] - p.lng) > 0.02) continue;
    const d = milesBetween(p, { lat: r[0], lng: r[1] });
    if (d <= 1) near.push({ r, d });
  }
  near.sort((a, b) => a.d - b.d);
  const quarter = near.filter((x) => x.d <= 0.25).length;
  const through = HERE_MONTHS[Number(data.through.slice(5, 7)) - 1] + ' ' + data.through.slice(0, 4);
  const line = ({ r }) => {
    const when = HERE_MONTHS[(r[2] % 100) - 1] + ' ' + Math.floor(r[2] / 100);
    return [when, data.hows[r[5]], data.places[r[4]], data.status[r[6]]].filter(Boolean).join(' \u00b7 ');
  };
  hereRows = near.slice(0, 25);
  hereLayer = L.layerGroup().addTo(map);
  L.circle([p.lat, p.lng], { radius: 1609.34, color: '#b3121b', weight: 1.5, fill: false, dashArray: '5 6', interactive: false }).addTo(hereLayer);
  hereRows.forEach((x, i) => {
    x.m = L.circleMarker([x.r[0], x.r[1]], { radius: 6, weight: 2, color: '#fff', fillColor: '#111', fillOpacity: 0.95 })
      .bindPopup(`<div class="cat">Reported homicide</div><b>${esc(x.r[3])}</b><div class="addr">${esc(line(x))}</div><div class="valnote">${esc(data.source)}. Location rounded to the block.</div>`)
      .addTo(hereLayer);
  });
  map.fitBounds(L.latLng(p.lat, p.lng).toBounds(3400), { animate: true });
  box.innerHTML = `<div class="here-h">What happened here?</div>
    <p class="here-sum">${near.length
      ? `<b>${near.length.toLocaleString('en-US')}</b> ${near.length === 1 ? 'homicide' : 'homicides'} reported within a mile of ${where} since ${data.from}` +
        (quarter ? ` \u00b7 <b>${quarter}</b> within a quarter mile` : '')
      : `No homicides reported within a mile of ${where} since ${data.from}.`}</p>
    ${near.length ? '<div class="bo-places">' + hereRows.map((x, i) =>
      `<a data-here="${i}"><div><b>${esc(x.r[3])}</b><span>${esc(line(x))}</span></div><i>${fmtMiles(x.d)}</i></a>`).join('') + '</div>' : ''}
    ${near.length > hereRows.length ? `<p class="here-src">Showing the closest ${hereRows.length}.</p>` : ''}
    ${atlasHtml}
    <p class="here-src">Source: ${esc(data.source)}, ${data.from} through ${through}. The police round each location to the block, so a pin marks the block, not a building. A report is not a conviction. <a data-here-clear>Close</a></p>`;
}
$('mapHereBtn')?.addEventListener('click', whatHappenedHere);
$('hereBox')?.addEventListener('click', (e) => {
  if (e.target.closest('[data-here-clear]')) { hereClear(); return; }
  const n = e.target.closest('[data-near]');
  if (n && mapIndex) {
    const s = mapIndex.find((r) => r.id === Number(n.dataset.near));
    if (s) { $('mapEl').scrollIntoView({ behavior: 'smooth', block: 'center' }); flyToSpot(s); }
    return;
  }
  const a = e.target.closest('[data-here]');
  const x = a && hereRows[Number(a.dataset.here)];
  if (x && x.m) { $('mapEl').scrollIntoView({ behavior: 'smooth', block: 'center' }); map.setView(x.m.getLatLng(), 16); x.m.openPopup(); }
});

const FILTERS = [
  { key: 'all',        label: 'All',         test: () => true },
  { key: 'haunted',    label: '\u{1F47B} Haunted',     test: (s) => s.kind === 'haunted' },
  { key: 'film set',   label: '\u{1F3AC} Film sets',   test: (s) => s.kind === 'film set' },
  { key: 'prison',     label: '\u{26D3} Prisons',      test: (s) => s.kind === 'prison' },
  { key: 'ghost town', label: '\u{1F3DA} Ghost towns', test: (s) => s.kind === 'ghost town' },
  { key: 'sale',       label: '\u{1F3F7} For sale',    test: (s) => !!s.for_sale, cls: 'sale' },
];
/* the atlas search is client side on purpose: the whole light index is already
   in memory, so typing filters thousands of pins with no round trip. */
function mapMatches(s) {
  if (!mapQ) return true;
  const hay = ((s.title || '') + ' ' + (s.kind || '')).toLowerCase();
  return mapQ.split(/\s+/).every((w) => hay.includes(w));
}
function renderMapFilters() {
  const box = $('mapFilters');
  if (!box || !mapIndex) return;
  box.innerHTML = '';
  for (const f of FILTERS) {
    const n = mapIndex.filter((s) => f.test(s) && mapMatches(s)).length;
    if (!n && f.key !== 'all') continue;
    const b = document.createElement('button');
    b.className = (f.cls || '') + (mapCat === f.key ? ' on' : '');
    b.innerHTML = esc(f.label) + ' <span class="n">' + n.toLocaleString('en-US') + '</span>';
    b.onclick = () => { mapCat = f.key; renderMapFilters(); drawPins(); };
    box.appendChild(b);
  }
}

function drawPins() {
  mapCluster.clearLayers();
  mapMarkers.clear();
  const active = FILTERS.find((f) => f.key === mapCat) || FILTERS[0];
  const rows = mapIndex.filter((s) => active.test(s) && mapMatches(s));
  const markers = rows.map((s) => {
    const m = L.circleMarker([s.lat, s.lng], pinStyle(s));
    m.bindPopup(`<b>${esc(s.title)}</b><div class="loadingpop">opening...</div>`, { minWidth: 230 });
    m.on('popupopen', () => fillPopup(m, s.id));
    mapMarkers.set(s.id, m);
    return m;
  });
  mapCluster.addLayers(markers);
  const note = $('mapCount');
  if (note) note.textContent = rows.length.toLocaleString('en-US') + ' place' + (rows.length === 1 ? '' : 's') + ' shown'
    + (mapQ ? ' for "' + mapQ + '"' : '');
  renderMapHits(rows);
  if (mapQ && rows.length) fitTo(rows);
  if (me) renderNear();
}

/* a short jump list under the search box, so a name takes you straight there */
function renderMapHits(rows) {
  const box = $('mapHits');
  if (!box) return;
  if (!mapQ) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  if (!rows.length) {
    /* the atlas search only sees titles, because only titles are held in memory.
       the site-wide index reads descriptions too, so send them there. */
    box.innerHTML = '<button type="button" disabled>No pin is named "' + esc(mapQ) + '". '
      + 'Try <a href="search.html?q=' + encodeURIComponent(mapQ) + '" style="color:var(--red)">searching the whole house</a>, '
      + 'which reads the write-ups as well, or add the place with the button below.</button>';
    return;
  }
  box.innerHTML = '';
  for (const s of rows.slice(0, 40)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = esc(s.title) + ' <span>' + esc(s.kind || s.category || '') + '</span>';
    b.onclick = () => flyToSpot(s);
    box.appendChild(b);
  }
  if (rows.length > 40) {
    const more = document.createElement('button');
    more.type = 'button'; more.disabled = true;
    more.innerHTML = '<span>' + (rows.length - 40).toLocaleString('en-US') + ' more on the map</span>';
    box.appendChild(more);
  }
}

function fitTo(rows) {
  if (!map || !rows.length) return;
  if (rows.length === 1) { map.setView([rows[0].lat, rows[0].lng], 13); return; }
  try { map.fitBounds(rows.map((s) => [s.lat, s.lng]), { padding: [40, 40], maxZoom: 12 }); } catch (_) {}
}

function flyToSpot(s) {
  if (!map) return;
  map.setView([s.lat, s.lng], 15);
  const m = mapMarkers.get(s.id);
  if (!m) return;
  /* pins are circle markers, which zoomToShowLayer cannot see (it looks for an
     icon), so its callback never fired. after the zoom settles, open the popup
     directly if the pin is on screen, or break its cluster open first. */
  setTimeout(() => {
    const vp = mapCluster && mapCluster.getVisibleParent ? mapCluster.getVisibleParent(m) : m;
    if (vp && vp !== m && vp.spiderfy) { vp.spiderfy(); setTimeout(() => m.openPopup(), 300); }
    else m.openPopup();
  }, 450);
}

async function fillPopup(marker, id) {
  let s = spotCache.get(id);
  if (!s) {
    const { data } = await sb.from('map_spots')
      .select('id,title,category,description,address,lat,lng,est_value,value_note,sale_history,for_sale,list_price,listing_url,source_url,profiles(username)')
      .eq('id', id).single();
    if (!data) { marker.setPopupContent('Could not load this one. Try again.'); return; }
    s = data; spotCache.set(id, s);
  }
  const isFilm = s.category === 'film';
  const sale = !!s.for_sale;
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const valueLine = sale
    ? `<div class="forsale">🏷 FOR SALE${s.list_price ? ' · ' + money(s.list_price) : ''}${s.listing_url ? ` · <a href="${esc(s.listing_url)}" target="_blank" rel="noopener">see the listing</a>` : ''}</div>`
    : (s.est_value ? `<div class="val">💰 Est. value ${money(s.est_value)}${s.value_note ? ` <span class="valnote">(${esc(s.value_note)})</span>` : ''}</div>` : '');
  const histLine = s.sale_history ? `<div class="valnote">🧾 ${esc(s.sale_history)}</div>` : '';
  const srcLine = s.source_url ? `<div class="valnote"><a href="${esc(s.source_url)}" target="_blank" rel="noopener">read more</a></div>` : '';
  marker.setPopupContent(
    `<div class="cat">${isFilm ? '🎬 Filming location' : '👻 Real horror'}${sale ? ' · <span class="saletag">ON THE MARKET</span>' : ''}</div>` +
    `<b>${esc(s.title)}</b><br>${esc(s.description || '')}` +
    valueLine + histLine +
    `<div class="addr">📍 ${s.address ? esc(s.address) : `${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}`}</div>` +
    (me ? `<div class="dist">${fmtMiles(milesBetween(me, s))} from you</div>` : '') +
    `<div class="maplinks">` +
      `<a href="${mapsUrl('apple', s)}" target="_blank" rel="noopener">Apple Maps</a>` +
      `<a href="${mapsUrl('google', s)}" target="_blank" rel="noopener">Google Maps</a>` +
    `</div>` + srcLine +
    `<button type="button" class="savepin" data-spot="${s.id}">${savedIds.has(s.id) ? '\u2665 Saved to My Atlas' : '\u2661 Save to My Atlas'}</button>` +
    `<button type="button" class="savepin beenpin${beenIds.has(s.id) ? ' on' : ''}" data-been="${s.id}" data-title="${esc(s.title)}">${beenIds.has(s.id) ? '\u2713 You have been here' : 'I\u2019ve been here'}</button>` +
    `<a class="beenstory${beenIds.has(s.id) ? '' : ' hidden'}" data-story="${esc(s.title)}" href="index.html#feed">Tell the story of your visit \u203a</a>` +
    (s.profiles?.username ? `<span style="color:#8b7f84;font-size:12px">added by @${esc(s.profiles.username)}</span>` : '')
  );
}

/* My Atlas: members save pins; the ids load once per session so popups can show the state */
async function loadSavedIds() {
  savedIds.clear();
  if (!session) return;
  const { data } = await sb.from('saved_spots').select('spot_id');
  for (const r of data || []) savedIds.add(r.spot_id);
  beenIds.clear();
  const { data: been } = await sb.from('spot_checkins').select('spot_id');
  for (const r of been || []) beenIds.add(r.spot_id);
}
/* a good moment to offer alerts: right after a member does something they will want to hear back
   about. push.js listens for this; it never asks on first open. */
function moment(why) { try { window.dispatchEvent(new CustomEvent('hm-moment', { detail: { why } })); } catch (_) {} }
document.addEventListener('click', async (e) => {
  /* "Tell the story of your visit": the composer opens on a true story with the place filled in */
  const tell = e.target.closest('.beenstory, [data-story]');
  if (tell && tell.dataset.story) {
    try { sessionStorage.setItem('hm_story_seed', tell.dataset.story); } catch (_) {}
    if (location.hash === '#feed') { e.preventDefault(); seedStory(); }
    return;
  }
  const been = e.target.closest('.beenpin');
  if (been) {
    if (!session) return joinPrompt('save');
    const id = Number(been.dataset.been);
    been.disabled = true;
    if (beenIds.has(id)) {
      const { error } = await sb.from('spot_checkins').delete().eq('spot_id', id);
      if (!error) { beenIds.delete(id); been.classList.remove('on'); been.textContent = 'I\u2019ve been here'; been.nextElementSibling?.classList.add('hidden'); }
      else toast(error.message);
    } else {
      const { error } = await sb.from('spot_checkins').insert({ spot_id: id, user_id: session.user.id });
      if (!error || /duplicate/i.test(error.message)) {
        beenIds.add(id); been.classList.add('on'); been.textContent = '\u2713 You have been here';
        been.nextElementSibling?.classList.remove('hidden');
        toast('Marked. It is on your list under You.');
        moment('been');
      } else toast(error.message);
    }
    been.disabled = false;
    return;
  }
  const b = e.target.closest('.savepin');
  if (!b) return;
  if (!session) return joinPrompt('save');
  const id = Number(b.dataset.spot);
  b.disabled = true;
  if (savedIds.has(id)) {
    const { error } = await sb.from('saved_spots').delete().eq('spot_id', id);
    if (!error) { savedIds.delete(id); b.textContent = '\u2661 Save to My Atlas'; }
    else toast(error.message);
  } else {
    const { error } = await sb.from('saved_spots').insert({ spot_id: id });
    if (!error) { savedIds.add(id); b.textContent = '\u2665 Saved to My Atlas'; toast('Saved. Find it under You.'); moment('save'); }
    else toast(error.message);
  }
  b.disabled = false;
});

function mapsUrl(kind, s) {
  const q = encodeURIComponent(s.address ? `${s.title}, ${s.address}` : s.title);
  const ll = `${s.lat},${s.lng}`;
  return kind === 'apple'
    ? `https://maps.apple.com/?ll=${ll}&q=${q}`
    : `https://www.google.com/maps/search/?api=1&query=${ll}`;
}

$('mapAddBtn')?.addEventListener('click', () => {
  if (!session) return joinPrompt('pin');
  addMode = !addMode;
  document.body.classList.toggle('addmode', addMode);
  $('mapAddBtn').textContent = addMode ? 'Tap the map to drop your pin' : '+ Add';
  if (!addMode) { $('spotForm').classList.add('hidden'); pendingPin?.remove(); pendingPin = null; }
});
$('spotCancel')?.addEventListener('click', () => {
  addMode = false; document.body.classList.remove('addmode');
  $('mapAddBtn').textContent = '+ Add';
  $('spotForm').classList.add('hidden'); pendingPin?.remove(); pendingPin = null;
});
$('spotSubmit')?.addEventListener('click', async () => {
  if (!session || !pendingPin) return;
  const title = $('spotTitle').value.trim();
  if (!title) return toast('Name the place.');
  const ll = pendingPin.getLatLng();
  const { error } = await sb.from('map_spots').insert({
    title, category: $('spotCat').value, description: $('spotDesc').value.trim() || null,
    address: $('spotAddr').value.trim() || null,
    lat: ll.lat, lng: ll.lng, submitter: session.user.id, status: 'pending'
  });
  if (error) return toast(error.message);
  mapIndex = null;
  toast('Submitted. A mod will walk the grounds before it posts.');
  $('spotTitle').value = ''; $('spotDesc').value = ''; $('spotAddr').value = '';
  $('spotCancel').click();
});

/* ---------- the wire (news) ---------- */
let newsCat = 'all', newsQ = '', newsTimer = null;
async function loadNews() {
  const el = $('news');
  let q = sb.from('news_items').select('title,url,source,category,summary,published_at').order('published_at', { ascending: false }).limit(60);
  if (newsCat !== 'all') q = q.eq('category', newsCat);
  if (newsQ) {
    const term = '%' + newsQ.replace(/[%_,()]/g, ' ').trim() + '%';
    q = q.or(`title.ilike.${term},summary.ilike.${term},source.ilike.${term}`);
  }
  const { data, error } = await q;
  if (error) { el.innerHTML = `<div class="empty">${esc(error.message)}</div>`; return; }
  if (!(data || []).length && newsQ) { el.innerHTML = `<div class="empty">Nothing on the wire for "${esc(newsQ)}". Try fewer words.</div>`; return; }
  el.innerHTML = (data || []).length ? data.map((n) => `
    <div class="card"><div class="pad">
      <div class="post-head"><span class="chip ${n.category === 'paranormal' ? '' : 'red'}">${n.category === 'paranormal' ? '👻 PARANORMAL' : '🎬 HORROR'}</span> · ${esc(n.source)} · ${timeAgo(n.published_at)}</div>
      <h3><a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a></h3>
      ${n.summary ? `<p class="body-text" style="font-size:14px">${esc(n.summary)}</p>` : ''}
    </div></div>`).join('') : `<div class="empty">The wire is quiet. Suspiciously quiet.</div>`;
}
for (const [id, cat] of [['newsAll', 'all'], ['newsHorror', 'horror'], ['newsPara', 'paranormal']]) {
  $(id)?.addEventListener('click', () => { newsCat = cat; loadNews(); });
}
$('newsQ')?.addEventListener('input', () => {
  clearTimeout(newsTimer);
  newsTimer = setTimeout(() => { newsQ = $('newsQ').value.trim(); loadNews(); }, 300);
});

let mapQTimer = null;
$('mapQ')?.addEventListener('input', () => {
  clearTimeout(mapQTimer);
  mapQTimer = setTimeout(() => {
    mapQ = $('mapQ').value.trim().toLowerCase();
    if (!mapIndex) return;
    renderMapFilters();
    drawPins();
  }, 180);
});
$('mapQ')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const first = $('mapHits')?.querySelector('button:not([disabled])');
  first?.click();
});

/* ---------- posting ---------- */
async function resizeImage(file, maxW = 1280) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, maxW / img.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
}

/* one composer for the one feed (12/23/26). A true story goes to a human first and can be read
   on The Séance; talk posts at once. */
let postKind = 'story';
function paintPostKind() {
  const story = postKind === 'story';
  document.querySelectorAll('#postKind .roomChip').forEach((b) => b.classList.toggle('on', b.dataset.kind === postKind));
  if ($('postKindHint')) $('postKindHint').innerHTML = story
    ? '🕯️ <b style="color:var(--red)">Read on The Séance:</b> every week the hosts pick the best true story and read it at the table. Send yours by Sunday. We ask you first, and you can stay anonymous.'
    : 'A film you just watched, a place you want to visit, a question for the room. It posts right away.';
  if ($('postTitle')) $('postTitle').placeholder = story ? 'Title. Where and what.' : 'Topic. What are we talking about.';
  if ($('postBody')) $('postBody').placeholder = story ? 'What happened. Be specific.' : 'Say it.';
  $('postPhotoRow')?.classList.toggle('hidden', !story);
  if ($('postBtn')) $('postBtn').textContent = story ? 'Send it in' : 'Post';
  if ($('postHint')) $('postHint').innerHTML = story
    ? 'A human reads every story before it appears.'
    : 'Posts right away. <a href="rules.html">House rules</a> apply.';
}
$('postKind')?.addEventListener('click', (e) => {
  const b = e.target.closest('.roomChip');
  if (!b) return;
  postKind = b.dataset.kind;
  paintPostKind();
});
paintPostKind();
/* arriving from "Tell the story of your visit" on an Atlas place */
function seedStory() {
  let seed = '';
  try { seed = sessionStorage.getItem('hm_story_seed') || ''; sessionStorage.removeItem('hm_story_seed'); } catch (_) {}
  if (!seed || !$('postTitle')) return;
  postKind = 'story'; paintPostKind();
  if (!$('postTitle').value) $('postTitle').value = ('The night I went to ' + seed).slice(0, 120);
  setTimeout(() => { $('postBody')?.focus(); $('postBody')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 350);
}
window.addEventListener('hashchange', () => { if (location.hash === '#feed') seedStory(); });
if (location.hash === '#feed') setTimeout(seedStory, 600);

$('postBtn')?.addEventListener('click', async () => {
  if (!session) return joinPrompt('post');
  const title = $('postTitle').value.trim();
  const body = $('postBody').value.trim();
  if (title.length < 3 || !body) return toast(postKind === 'story' ? 'Give it a title and a story.' : 'Give it a topic and a first post.');
  $('postBtn').disabled = true;
  try {
    if (postKind === 'talk') {
      const { error } = await sb.from('threads').insert({ author: session.user.id, title, body, room_id: null });
      if (error) throw error;
      $('postTitle').value = ''; $('postBody').value = '';
      toast('Posted.');
      loadFeed();
      moment('post');
    } else {
      let photo_url = null;
      const file = $('postPhoto').files[0];
      if (file) {
        const blob = await resizeImage(file);
        const path = `${session.user.id}/${Date.now()}.jpg`;
        const { error: upErr } = await sb.storage.from('sighting-photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (upErr) throw upErr;
        photo_url = sb.storage.from('sighting-photos').getPublicUrl(path).data.publicUrl;
      }
      const { error } = await sb.from('sightings').insert({ author: session.user.id, title, body, photo_url });
      if (error) throw error;
      $('postTitle').value = ''; $('postBody').value = ''; $('postPhoto').value = '';
      toast('Sent in. A human reads it first, then it goes up.', 3600);
      moment('story');
    }
  } catch (e) {
    toast(e.message || 'Post failed.');
  }
  $('postBtn').disabled = false;
});

/* ---------- feed ---------- */
/* one feed (12/23/26): approved true stories, talk from every old board room, and the questions
   members sent for the next guest, newest first. Pinned posts stay on top. */
async function loadFeed() {
  const feed = $('feed');
  if (!feed) return;
  const [st, th, qu, tn] = await Promise.all([
    sb.from('sightings').select('id,title,body,photo_url,pinned,read_on_show_at,created_at,author,profiles(username)')
      .eq('status', 'approved').order('created_at', { ascending: false }).limit(50),
    sb.from('threads').select('id,author,title,body,created_at,pinned,profiles(username)')
      .eq('status', 'approved').order('created_at', { ascending: false }).limit(50),
    sb.from('guest_questions').select('id,author,body,picked,created_at,profiles(username)')
      .eq('status', 'approved').order('created_at', { ascending: false }).limit(30),
    sb.from('tonight_answers').select('id,author,question,body,created_at,profiles(username)')
      .eq('status', 'approved').order('created_at', { ascending: false }).limit(40),
  ]);
  if (st.error && th.error) { feed.innerHTML = `<div class="empty">Signal lost. Refresh.</div>`; return; }
  const blocked = await blockedIds(sb);
  const rows = [
    ...(st.data || []).map((r) => ({ ...r, kind: 'story' })),
    ...(th.data || []).map((r) => ({ ...r, kind: 'talk' })),
    ...(qu.data || []).map((r) => ({ ...r, kind: 'q' })),
    ...(tn.data || []).map((r) => ({ ...r, kind: 'tn' })),
  ].filter((r) => !blocked.has(r.author))
    .sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || (new Date(b.created_at) - new Date(a.created_at)));
  if (!rows.length) { feed.innerHTML = `<div class="empty">Nothing here yet. Be the first thing in the feed.</div>`; return; }
  const meId = session?.user?.id;
  const tag = (t, red) => `<span style="font:700 10px var(--ui);letter-spacing:.12em;text-transform:uppercase;color:${red ? 'var(--red)' : '#8a8a8a'};margin-right:8px">${t}</span>`;
  const blockBtn = (r) => (r.author && r.author !== meId ? `<button class="m-block" data-author="${r.author}" data-uname="${esc(r.profiles?.username || '')}">Block</button>` : '');
  /* 12/24/26: questions for the guest and nightly answers can be reported too (kind = question | answer) */
  const reportBtn = (r, kind) => (r.author !== meId ? `<button class="m-report" data-kind="${kind}" data-id="${r.id}">Report</button>` : '');
  feed.innerHTML = rows.map((r) => {
    const head = `<div class="post-head">${r.pinned ? '📌 ' : ''}`;
    const who = `<span class="u">@${esc(r.profiles?.username || 'anonymous')}</span> · ${timeAgo(r.created_at)}</div>`;
    if (r.kind === 'q') return `
    <article class="card" data-kind="q" data-id="${r.id}">
      <div class="pad">
        ${head}${tag('Asked the next guest', true)}${r.picked ? tag('Asked at the table', true) : ''}${who}
        <p class="body-text" style="font-size:17px">${esc(r.body)}</p>
      </div>
      <div class="card-actions">${reportBtn(r, 'question')}${blockBtn(r)}</div>
    </article>`;
    if (r.kind === 'tn') return `
    <article class="card" data-kind="tn" data-id="${r.id}">
      <div class="pad">
        ${head}${tag('Tonight\u2019s question', true)}${who}
        <p class="hint" style="margin:0 0 6px;font-size:14px">${esc(r.question)}</p>
        <p class="body-text" style="font-size:17px">${esc(r.body)}</p>
      </div>
      <div class="card-actions">${reportBtn(r, 'answer')}${blockBtn(r)}</div>
    </article>`;
    const story = r.kind === 'story';
    return `
    <article class="card" data-kind="${r.kind}" data-id="${r.id}">
      <div class="pad">
        ${head}${tag(story ? 'True story' : 'Talk', false)}${story && r.read_on_show_at ? tag('Read on The Séance', true) : ''}${who}
        <h3>${esc(r.title)}</h3>
        <p class="body-text">${esc(r.body)}</p>
      </div>
      ${story && r.photo_url ? (/\.(mp4|mov|webm)(\?|$)/i.test(r.photo_url)
        ? `<video class="photo" src="${esc(r.photo_url)}" controls playsinline preload="metadata" style="width:100%"></video>`
        : `<img class="photo" src="${esc(r.photo_url)}" alt="photo sent with the story" loading="lazy">`) : ''}
      <div class="card-actions">
        <button class="c-toggle">💬 ${story ? 'Comments' : 'Replies'}</button>
        <button class="c-report">Report</button>
        ${blockBtn(r)}
      </div>
      <div class="comments">
        <div class="${story ? 'c-list' : 't-list'}"><span class="hint">Loading...</span></div>
        <div class="comment-form"><input maxlength="${story ? 1000 : 2000}" placeholder="${story ? 'Say something (nice)' : 'Reply'}"><button>Send</button></div>
      </div>
    </article>`;
  }).join('');

  feed.querySelectorAll('.card').forEach((card) => {
    const id = card.dataset.id;
    const kind = card.dataset.kind;
    if (kind === 'q' || kind === 'tn') return; /* these two have no comment thread to wire */
    const story = kind === 'story';
    const reload = () => (story ? loadComments(id, card) : loadReplies(id, card));
    card.querySelector('.c-toggle').addEventListener('click', () => {
      const box = card.querySelector('.comments');
      box.classList.toggle('open');
      if (box.classList.contains('open')) reload();
    });
    card.querySelector('.c-report').addEventListener('click', async () => {
      if (!session) return joinPrompt('report');
      const reason = prompt('What is wrong with this post?');
      if (reason === null) return;
      await sb.from('reports').insert({ target_type: story ? 'sighting' : 'thread', target_id: Number(id), reporter: session.user.id, reason });
      toast('Reported. Thank you for keeping the walls.');
    });
    const form = card.querySelector('.comment-form');
    const sendIt = async () => {
      if (!session) return joinPrompt(story ? 'comment' : 'reply');
      const input = form.querySelector('input');
      const body = input.value.trim();
      if (!body) return;
      const { error } = story
        ? await sb.from('comments').insert({ sighting_id: Number(id), author: session.user.id, body })
        : await sb.from('thread_replies').insert({ thread_id: Number(id), author: session.user.id, body });
      if (error) return toast(error.message);
      input.value = '';
      reload();
    };
    form.querySelector('button').addEventListener('click', sendIt);
    form.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendIt(); });
  });
}
window.addEventListener('hm-question-sent', () => loadFeed());

async function loadComments(id, card) {
  const { data } = await sb
    .from('comments')
    .select('id,author,body,created_at,profiles(username)')
    .eq('sighting_id', id)
    .order('created_at');
  const list = card.querySelector('.c-list');
  const blocked = await blockedIds(sb);
  const rows = (data || []).filter((c) => !blocked.has(c.author));
  const meId = session?.user?.id;
  list.innerHTML = rows.length
    ? rows.map((c) => `<div class="comment">${c.author !== meId ? modLinks('comment', c.id, c.author, c.profiles?.username || '') : ''}<span class="u">@${esc(c.profiles?.username || 'anonymous')}</span>${esc(c.body)}</div>`).join('')
    : `<span class="hint">No comments yet.</span>`;
}

/* ---------- events ---------- */
async function loadEvents() {
  const cutoff = new Date(Date.now() - 86400000).toISOString();
  const [{ data, error }, { data: past }] = await Promise.all([
    sb.from('events').select('*').gte('starts_at', cutoff).order('starts_at').limit(30),
    sb.from('events').select('*').lt('starts_at', cutoff).order('starts_at', { ascending: false }).limit(12),
  ]);
  const box = $('events');
  if (error || (!data?.length && !past?.length)) { box.innerHTML = `<div class="empty">No meetups listed yet. Soon.</div>`; return; }
  const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  box.innerHTML = '';
  const kinds = [
    ['festival', 'Partner festivals'],
    ['convention', 'Conventions · take the crew'],
    ['meetup', 'Meetups'],
  ];
  for (const [kindKey, kindLabel] of kinds) {
    const group = data.filter((e) => (e.kind || 'meetup') === kindKey);
    if (!group.length) continue;
    const head = document.createElement('div');
    head.className = 'section-note';
    head.textContent = kindLabel;
    box.appendChild(head);
    if (kindKey === 'convention') {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.style.margin = '0 0 8px';
      hint.textContent = 'Every convention needs a HorrorMeet captain: the member who rallies the crew, picks the meeting spot, wears the metaphorical flag. Want a captaincy? Message the admins on the board and your name goes up.';
      box.appendChild(hint);
    }
  for (const ev of group) {
    const d = new Date(ev.starts_at);
    const { data: count } = await sb.rpc('rsvp_count', { event: ev.id });
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `<div class="pad event">
      <div class="date"><div class="m">${months[d.getMonth()]}</div><div class="d">${d.getDate()}</div></div>
      <div style="flex:1">
        <h3>${esc(ev.title)}</h3>
        <div class="where">${esc([ev.venue, ev.city].filter(Boolean).join(' · '))} · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
        <div class="going">${(count ?? 0) >= 100 ? count + ' going' : 'Open to every member'}${ev.link ? ` · <a href="${esc(ev.link)}" target="_blank" rel="noopener">details</a>` : ''}</div>
        ${(ev.kind || 'meetup') !== 'meetup' ? (ev.captain
          ? `<div class="hint" style="margin-top:4px">🧭 HorrorMeet captain: <b>@${esc(ev.captain)}</b>. Talk to them about going.</div>`
          : `<div class="hint" style="margin-top:4px">🧭 No captain yet. Claim it on the board.</div>`) : ''}
      </div>
      <button class="btn ghost rsvp">RSVP</button>
    </div>`;
    el.querySelector('.rsvp').addEventListener('click', async () => {
      if (!session) return joinPrompt('rsvp');
      const { error: e2 } = await sb.from('rsvps').insert({ event_id: ev.id, user_id: session.user.id });
      if (e2 && e2.code === '23505') { await sb.from('rsvps').delete().match({ event_id: ev.id, user_id: session.user.id }); toast('RSVP removed.'); }
      else if (e2) toast(e2.message);
      else toast('See you there. Travel in pairs.');
      loadEvents();
    });
    box.appendChild(el);
  }
  }
  renderPastEvents(box, past || [], months);
}

/* the house has a history now: everything already run, newest first, no RSVP */
function renderPastEvents(box, past, months) {
  if (!past.length) return;
  const head = document.createElement('div');
  head.className = 'section-note';
  head.textContent = 'Already happened \u00b7 where the house has been';
  box.appendChild(head);
  for (const ev of past) {
    const d = new Date(ev.starts_at);
    const el = document.createElement('div');
    el.className = 'card past';
    el.innerHTML = `<div class="pad event">
      <div class="date"><div class="m">${months[d.getMonth()]}</div><div class="d">${d.getDate()}</div></div>
      <div style="flex:1">
        <h3>${esc(ev.title)}</h3>
        <div class="where">${esc([ev.venue, ev.city].filter(Boolean).join(' \u00b7 '))} \u00b7 ${d.getFullYear()}</div>
        <div class="going">${ev.captain ? 'HorrorMeet was there with @' + esc(ev.captain) : 'HorrorMeet was there'}${ev.link ? ` \u00b7 <a href="${esc(ev.link)}" target="_blank" rel="noopener">details</a>` : ''}</div>
      </div>
    </div>`;
    box.appendChild(el);
  }
}

/* ---------- talk replies (the board folded into the feed, 12/23/26) ---------- */
function loadThreads() { return loadFeed(); }

async function loadReplies(id, card) {
  const { data } = await sb
    .from('thread_replies')
    .select('id,author,body,created_at,profiles(username)')
    .eq('thread_id', id)
    .order('created_at');
  const list = card.querySelector('.t-list');
  const blocked = await blockedIds(sb);
  const rows = (data || []).filter((r) => !blocked.has(r.author));
  const meId = session?.user?.id;
  list.innerHTML = rows.length
    ? rows.map((r) => `<div class="comment">${r.author !== meId ? modLinks('reply', r.id, r.author, r.profiles?.username || '') : ''}<span class="u">@${esc(r.profiles?.username || 'anonymous')}</span>${esc(r.body)}</div>`).join('')
    : `<span class="hint">No replies yet.</span>`;
}

/* ---------- films ---------- */
/* filmmaker socials: handles only (no free-text links), so the shelf cannot turn into a spam channel */
const SOCIALS = [
  ['ig', 'Instagram', (h) => 'https://www.instagram.com/' + h + '/'],
  ['tt', 'TikTok', (h) => 'https://www.tiktok.com/@' + h],
  ['yt', 'YouTube', (h) => 'https://www.youtube.com/@' + h],
  ['x', 'X', (h) => 'https://x.com/' + h],
];
function cleanHandle(v) {
  let h = (v || '').trim();
  if (!h) return null;
  h = h.replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com|youtube\.com|x\.com|twitter\.com)\//i, '');
  h = h.replace(/^@/, '').replace(/[/?#].*$/, '').replace(/^@/, '');
  return /^[A-Za-z0-9._-]{1,40}$/.test(h) ? h : null;
}
function cleanSite(v) {
  const u = (v || '').trim();
  if (!u) return null;
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href.slice(0, 200) : null; } catch (_) { return null; }
}
function socialLinks(f) {
  const s = f.socials || {};
  const links = SOCIALS.filter(([k]) => s[k]).map(([k, label, url]) =>
    `<a class="soclink" data-film="${f.id}" href="${esc(url(s[k]))}" target="_blank" rel="noopener">${label}</a>`);
  if (s.site) links.push(`<a class="soclink" data-film="${f.id}" href="${esc(s.site)}" target="_blank" rel="nofollow noopener">Website</a>`);
  return links.length ? `<div class="socials">Follow the filmmaker: ${links.join(' · ')}</div>` : '';
}

$('filmBtn')?.addEventListener('click', async () => {
  if (!session) return joinPrompt('film');
  const title = $('fTitle').value.trim();
  const watch_url = $('fWatch').value.trim();
  if (!title || !watch_url.startsWith('http')) return toast('Title and a valid watch link are required.');
  $('filmBtn').disabled = true;
  let poster_url = null;
  try {
    const file = $('fPoster').files[0];
    if (file) {
      const blob = await resizeImage(file, 800);
      const path = `${session.user.id}/${Date.now()}.jpg`;
      const { error: upErr } = await sb.storage.from('posters').upload(path, blob, { contentType: 'image/jpeg' });
      if (upErr) throw upErr;
      poster_url = sb.storage.from('posters').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await sb.from('films').insert({
      submitter: session.user.id, title, watch_url,
      year: Number($('fYear').value) || null,
      runtime_min: Number($('fRuntime').value) || null,
      subgenre: $('fSubgenre').value.trim() || null,
      roles: $('fRoles').value.trim() || null,
      synopsis: $('fSynopsis').value.trim() || null,
      trailer_url: $('fTrailer').value.trim() || null,
      poster_url,
      socials: Object.fromEntries([
        ['ig', cleanHandle($('fSocIg').value)], ['tt', cleanHandle($('fSocTt').value)],
        ['yt', cleanHandle($('fSocYt').value)], ['x', cleanHandle($('fSocX').value)],
        ['site', cleanSite($('fSocSite').value)],
      ].filter(([, v]) => v))
    });
    if (error) throw error;
    ['fTitle','fYear','fRuntime','fSubgenre','fRoles','fSynopsis','fWatch','fTrailer','fPoster','fSocIg','fSocTt','fSocYt','fSocX','fSocSite'].forEach((id) => ($(id).value = ''));
    toast('Submitted. A mod will review it before it hits the shelf.');
  } catch (e) { toast(e.message || 'Submission failed.'); }
  $('filmBtn').disabled = false;
});

let filmRatings = {};
async function loadFilms() {
  const { data: rats } = await sb.from('film_ratings').select('film_id,rating,user_id');
  filmRatings = {};
  (rats || []).forEach((r) => {
    (filmRatings[r.film_id] = filmRatings[r.film_id] || []).push(r);
  });
  const { data, error } = await sb
    .from('films')
    .select('id,title,year,roles,synopsis,watch_url,trailer_url,poster_url,runtime_min,subgenre,featured,created_at,watch_clicks,social_clicks,socials,submitter,profiles!submitter(username,dm_open)')
    .eq('status', 'approved')
    .order('featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(50);
  const box = $('films');
  if (error) { box.innerHTML = `<div class="empty">Signal lost. Refresh.</div>`; return; }
  const blockedF = await blockedIds(sb);
  const films = data.filter((f) => !blockedF.has(f.submitter));
  if (!films.length) { box.innerHTML = `<div class="empty">The shelf is waiting for its first film. Filmmakers: that could be yours.</div>`; return; }
  box.innerHTML = films.map((f) => `
    <article class="card">
      ${f.poster_url ? `<img class="photo poster" src="${esc(f.poster_url)}" alt="${esc(f.title)} poster" loading="lazy">` : ''}
      <div class="pad">
        <div class="post-head">${f.featured ? '🏆 ' : ''}submitted by <span class="u">@${esc(f.profiles?.username || '?')}</span>${f.roles ? ' · ' + esc(f.roles) : ''}</div>
        <h3>${esc(f.title)}${f.year ? ` <span style="color:var(--faint);font-weight:400">(${f.year})</span>` : ''}</h3>
        <div class="hint" style="margin-bottom:6px">${[f.subgenre, f.runtime_min ? f.runtime_min + ' min' : null].filter(Boolean).map(esc).join(' · ')}</div>
        ${f.synopsis ? `<p class="body-text">${esc(f.synopsis)}</p>` : ''}
      <div class="hint film-rate" data-film="${f.id}" style="margin-top:6px">${(() => {
        const rs = filmRatings[f.id] || [];
        const avg = rs.length ? (rs.reduce((s, r) => s + r.rating, 0) / rs.length) : 0;
        const mine = session ? rs.find((r) => r.user_id === session.user.id)?.rating : null;
        let stones = '';
        for (let i = 1; i <= 5; i++) stones += `<span class="stone" data-v="${i}" style="cursor:${session ? 'pointer' : 'default'};opacity:${i <= Math.round(avg) ? 1 : 0.3}">🪦</span>`;
        return stones + ` <span>${rs.length >= 100 ? avg.toFixed(1) + ' · ' + rs.length + ' ratings' : (mine ? '' : 'tap to rate')}${mine ? (rs.length >= 100 ? ' · ' : '') + 'yours: ' + mine : ''}</span>`;
      })()}</div>
        <div class="admin-row">
          <a class="btn watchBtn" data-film="${f.id}" href="${esc(f.watch_url)}" target="_blank" rel="noopener">▶ Watch</a>
          ${f.trailer_url ? `<a class="btn ghost trailerBtn" href="${esc(f.trailer_url)}" target="_blank" rel="noopener">Trailer</a>` : ''}
          ${f.profiles?.dm_open && f.profiles?.username && (!session || session.user.id !== f.submitter) ? `<a class="btn ghost" href="letters.html?to=${encodeURIComponent(f.profiles.username)}">\u2709 Write to the filmmaker</a>` : ''}
${(f.watch_clicks || 0) >= 100 ? `          <span class="hint watchcount" style="align-self:center;color:var(--white);font-weight:600">👁 HorrorMeet has sent ${f.watch_clicks || 0} viewer${(f.watch_clicks || 0) === 1 ? '' : 's'}</span>` : ''}
        </div>
        ${socialLinks(f)}${(f.social_clicks || 0) ? `<div class="hint" style="margin-top:2px">${f.social_clicks} visit${f.social_clicks === 1 ? '' : 's'} sent to the filmmaker's socials</div>` : ''}
      </div>
    </article>`).join('');
}

/* ---------- profile editor ---------- */
function fillEditor() {
  if (!myProfile) return;
  const d = myProfile.details || {};
  if (myProfile.avatar_url) $('eAvatarPreview').src = myProfile.avatar_url;
  sb.from('profiles_private').select('phone').eq('id', session.user.id).single()
    .then(({ data }) => { if (data?.phone) $('ePhone').value = data.phone; });
  $('eUsername').value = myProfile.username || '';
  $('eUsernameNote').textContent = '';
  $('eWebsite').value = myProfile.website_url || '';
  $('eShortFilm').value = myProfile.short_film_url || '';
  $('eFavMovie').value = myProfile.fav_movie || '';
  $('eFavHaunt').value = myProfile.fav_haunt || '';
  $('eSubgenre').value = d.subgenre || '';
  $('eEra').value = d.era || '';
  $('eArchetype').value = d.archetype || '';
  $('eVillain').value = d.villain || '';
  $('eFirstHorror').value = d.first_horror || '';
  $('eComfort').value = d.comfort_movie || '';
  $('eHotTake').value = d.hot_take || '';
}

$('eAvatar')?.addEventListener('change', () => {
  const f = $('eAvatar').files[0];
  if (f) $('eAvatarPreview').src = URL.createObjectURL(f);
});

$('saveProfileBtn')?.addEventListener('click', async () => {
  if (!session) return joinPrompt('profile');
  $('saveProfileBtn').disabled = true;
  try {
    let avatar_url = myProfile?.avatar_url || null;
    const f = $('eAvatar').files[0];
    if (f) {
      const blob = await resizeImage(f, 400);
      const path = `${session.user.id}/avatar.jpg`;
      const { error: upErr } = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      if (upErr) throw upErr;
      avatar_url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl + '?t=' + Date.now();
    }
    const wantedName = $('eUsername').value.trim();
    if (wantedName && wantedName !== (myProfile.username || '')) {
      if (!/^[A-Za-z0-9_]{3,24}$/.test(wantedName)) { toast('Username: 3-24 letters, numbers or underscores.'); return; }
      const { data: taken } = await sb.from('profiles').select('id').ilike('username', wantedName).neq('id', session.user.id).limit(1);
      if (taken && taken.length) { toast('@' + wantedName + ' is taken. Pick another.'); return; }
      const { error: nameErr } = await sb.from('profiles').update({ username: wantedName }).eq('id', session.user.id);
      if (nameErr) { toast(nameErr.message.includes('duplicate') ? 'That username is taken.' : nameErr.message); return; }
    }
    await sb.from('profiles_private').upsert({ id: session.user.id, phone: $('ePhone').value.trim() || null });
    const { error } = await sb.from('profiles').update({
      avatar_url,
      website_url: $('eWebsite').value.trim() || null,
      short_film_url: $('eShortFilm').value.trim() || null,
      fav_movie: $('eFavMovie').value.trim() || null,
      fav_haunt: $('eFavHaunt').value.trim() || null,
      details: {
        subgenre: $('eSubgenre').value || null,
        era: $('eEra').value || null,
        archetype: $('eArchetype').value || null,
        villain: $('eVillain').value.trim() || null,
        first_horror: $('eFirstHorror').value.trim() || null,
        comfort_movie: $('eComfort').value.trim() || null,
        hot_take: $('eHotTake').value.trim() || null
      }
    }).eq('id', session.user.id);
    if (error) throw error;
    await refreshSession();
    toast('Profile saved. Looking sharp.');
  } catch (e) { toast(e.message || 'Save failed.'); }
  $('saveProfileBtn').disabled = false;
});

/* ---------- delete my account (App Store / Google Play requirement) ---------- */
function closeDeleteBox() {
  $('delAcctBox')?.classList.add('hidden');
  if ($('delAcctConfirm')) $('delAcctConfirm').value = '';
  if ($('delAcctGo')) $('delAcctGo').disabled = true;
}
$('delAcctOpen')?.addEventListener('click', () => {
  $('delAcctBox')?.classList.remove('hidden');
  $('delAcctConfirm')?.focus();
});
$('delAcctCancel')?.addEventListener('click', closeDeleteBox);
$('delAcctConfirm')?.addEventListener('input', () => {
  $('delAcctGo').disabled = $('delAcctConfirm').value.trim() !== 'DELETE';
});
$('delAcctGo')?.addEventListener('click', async () => {
  if (!session) return joinPrompt('profile');
  if ($('delAcctConfirm').value.trim() !== 'DELETE') return toast('Type DELETE to confirm.');
  $('delAcctGo').disabled = true;
  $('delAcctGo').textContent = 'Deleting...';
  try {
    const { data, error } = await sb.functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
    if (error || !data?.deleted) {
      let msg = data?.error || '';
      try { if (!msg && error?.context) msg = (await error.context.json())?.error || ''; } catch (_) {}
      throw new Error(msg || 'Your account was not deleted. Try again, or email hello@horrormeet.com.');
    }
    // the account no longer exists on the server, so only clear this device
    try { await sb.auth.signOut({ scope: 'local' }); } catch (_) {}
    try { ['hm_join', 'hm_ref', 'hm_gate'].forEach((k) => localStorage.removeItem(k)); } catch (_) {}
    await refreshSession();
    closeDeleteBox();
    $('meProfile').innerHTML = `<h3 style="margin:0 0 6px">Your account has been deleted.</h3><span class="hint">Your profile, posts, photos and letters are gone, and you have been signed out. Thanks for haunting the place with us.</span>`;
    ['meEditorWrap', 'meDeleteWrap'].forEach((id) => $(id)?.classList.add('hidden'));
    ['mySaved', 'mySightings', 'myFilms', 'myThreads'].forEach((id) => { if ($(id)) $(id).innerHTML = ''; });
    toast('Account deleted. The lights are off behind you.', 4000);
  } catch (e) {
    toast(e.message || 'Your account was not deleted. Try again.', 4000);
  }
  $('delAcctGo').textContent = 'Delete my account forever';
  $('delAcctGo').disabled = !session || $('delAcctConfirm').value.trim() !== 'DELETE';
});

/* ---------- me / history ---------- */
async function loadMe() {
  const prof = $('meProfile');
  if (!session) { prof.innerHTML = `<span class="hint">Your profile, your saved places and your history live here.</span> <a class="btn" href="join.html?ref=gate-profile" style="margin-left:6px">Join free</a> <a class="btn ghost" href="signin.html">Sign in</a>`; $('mySaved') && ($('mySaved').innerHTML = '<div class="empty">Join to save places from the Atlas.</div>'); $('meEditorWrap')?.classList.add('hidden'); $('meDeleteWrap')?.classList.add('hidden'); return; }
  const d = myProfile?.details || {};
  const badges = (myProfile?.badges || []).map((b) => `<span class="badge">${esc(b)}</span>`).join(' ');
  const identity = [
    d.subgenre && `Subgenre: <b>${esc(d.subgenre)}</b>`,
    d.era && `Era: <b>${esc(d.era)}</b>`,
    d.archetype && `Archetype: <b>${esc(d.archetype)}</b>`,
    d.villain && `Villain: <b>${esc(d.villain)}</b>`,
    myProfile?.fav_movie && `Favorite: <b>${esc(myProfile.fav_movie)}</b>`,
    d.comfort_movie && `Comfort watch: <b>${esc(d.comfort_movie)}</b>`,
    d.first_horror && `First scar: <b>${esc(d.first_horror)}</b>`,
    myProfile?.fav_haunt && `Scariest place: <b>${esc(myProfile.fav_haunt)}</b>`
  ].filter(Boolean).map((x) => `<div class="hint" style="margin:2px 0">${x}</div>`).join('');
  prof.innerHTML = `
    <div style="display:flex;gap:14px;align-items:flex-start">
      <img src="${esc(myProfile?.avatar_url || 'icon-180.png')}" alt="avatar" style="width:72px;height:72px;object-fit:cover;border:2px solid var(--red)">
      <div style="flex:1">
        <h3 style="margin:0 0 4px">@${esc(myProfile?.username || 'no username yet')}</h3>
        <div style="margin:0 0 6px"><button class="btn danger" id="logoutBtn" style="font-size:12px;padding:4px 12px">Log out</button></div>
        <div class="hint">Member since ${new Date(myProfile?.created_at).toLocaleDateString()}${myProfile?.is_admin ? ' · <b style="color:var(--red)">MOD</b> · <a href="admin.html">admin panel</a>' : ''}</div>
        <div style="margin:8px 0 6px">${badges || '<span class="hint">No badges yet.</span>'}</div>
        ${d.hot_take ? `<div class="body-text" style="font-style:italic;font-size:14px">"${esc(d.hot_take)}"</div>` : ''}
      </div>
    </div>
    ${identity ? `<div style="margin-top:12px;border-top:1px dashed var(--line);padding-top:10px">${identity}</div>` : ''}
    ${myProfile?.short_film_url ? `<div class="hint" style="margin-top:8px">Short film pick: <a href="${esc(myProfile.short_film_url)}" target="_blank" rel="noopener">watch</a></div>` : ''}
    ${myProfile?.website_url ? `<div class="hint">Site: <a href="${esc(myProfile.website_url)}" target="_blank" rel="noopener">${esc(myProfile.website_url)}</a></div>` : ''}`;
  $('logoutBtn').onclick = async () => {
    /* this device only: signing out of the app should not sign the website out, or the other way round */
    await sb.auth.signOut({ scope: 'local' });
    /* inside the app nothing is open to a signed-out visitor, so go straight to the sign-in screen (12/23/26) */
    if (document.documentElement.classList.contains('hm-app')) { location.href = 'signin.html?out=1'; return; }
    await refreshSession();
    toast('Logged out. Sleep with the lights on.');
    location.hash = '#home';
  };
  $('meEditorWrap')?.classList.remove('hidden');
  $('meDeleteWrap')?.classList.remove('hidden');
  fillEditor();

  await loadSavedIds();
  const { data: saved } = await sb.from('saved_spots')
    .select('spot_id,created_at,map_spots(id,title,kind)').order('created_at', { ascending: false });
  if ($('mySaved')) $('mySaved').innerHTML = (saved || []).filter((r) => r.map_spots).length
    ? saved.filter((r) => r.map_spots).map((r) => `<div class="card"><div class="pad"><div class="post-head">${esc(r.map_spots.kind || '')}</div><h3><a href="index.html?spot=${r.map_spots.id}#map" class="savedlink">${esc(r.map_spots.title)}</a></h3></div></div>`).join('')
    : `<div class="empty">Nothing saved yet. Open any pin on the Atlas and tap Save.</div>`;
  const { data: beenRows } = await sb.from('spot_checkins')
    .select('spot_id,created_at,map_spots(id,title,kind)').order('created_at', { ascending: false });
  const beenList = (beenRows || []).filter((r) => r.map_spots);
  if ($('myBeen')) $('myBeen').innerHTML = beenList.length
    ? beenList.map((r) => `<div class="card"><div class="pad"><div class="post-head">${esc(r.map_spots.kind || '')} · ${timeAgo(r.created_at)}</div><h3><a href="index.html?spot=${r.map_spots.id}#map" class="savedlink">${esc(r.map_spots.title)}</a></h3><a class="hint" data-story="${esc(r.map_spots.title)}" href="index.html#feed" style="text-decoration:underline">Tell the story of your visit</a></div></div>`).join('')
    : `<div class="empty">Nowhere yet. Open any place on the Atlas and tap \u201cI\u2019ve been here.\u201d</div>`;
  if ($('myBeenN')) $('myBeenN').textContent = beenList.length ? `${beenList.length} ${beenList.length === 1 ? 'place' : 'places'}` : '';

  const { data: myF } = await sb.from('films').select('id,title,status,created_at,watch_clicks').eq('submitter', session.user.id).order('created_at', { ascending: false });
  $('myFilms').innerHTML = (myF || []).length
    ? myF.map((f) => `<div class="card"><div class="pad"><div class="post-head">${timeAgo(f.created_at)} · <span class="pill ${f.status === 'pending' ? 'pending' : ''}">${f.status.toUpperCase()}</span></div><h3>${esc(f.title)}</h3></div></div>`).join('')
    : `<div class="empty">No films submitted yet.</div>`;

  const { data: mine } = await sb.from('sightings').select('id,title,status,created_at').eq('author', session.user.id).order('created_at', { ascending: false });
  $('mySightings').innerHTML = (mine || []).length
    ? mine.map((s) => `<div class="card"><div class="pad"><div class="post-head">${timeAgo(s.created_at)} · <span class="pill ${s.status === 'pending' ? 'pending' : ''}">${s.status.toUpperCase()}</span></div><h3>${esc(s.title)}</h3></div></div>`).join('')
    : `<div class="empty">No sightings submitted yet.</div>`;

  const { data: myT } = await sb.from('threads').select('id,title,status,created_at').eq('author', session.user.id).order('created_at', { ascending: false });
  $('myThreads').innerHTML = (myT || []).length
    ? myT.map((t) => `<div class="card"><div class="pad"><div class="post-head">${timeAgo(t.created_at)} · <span class="pill">${t.status.toUpperCase()}</span></div><h3>${esc(t.title)}</h3></div></div>`).join('')
    : `<div class="empty">No threads started yet.</div>`;
  loadMyBlocked();
}

/* ---------- blocking (sightings, comments, board, replies; the Basement and other pages use blocks.js too) ---------- */
async function loadMyBlocked() {
  const box = $('myBlocked');
  if (!box || !session) return;
  $('meBlockedWrap')?.classList.remove('hidden');
  const list = await blockedList(sb);
  box.innerHTML = list.length
    ? list.map((b) => `<div class="card"><div class="pad" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span class="u">@${esc(b.username || '?')}</span><button class="btn ghost m-unblock" data-user="${b.user_id}" data-uname="${esc(b.username || '')}" style="font-size:12px;padding:4px 12px">Unblock</button></div></div>`).join('')
    : `<div class="empty">Nobody blocked. To block someone, tap Block on anything they posted.</div>`;
}
document.addEventListener('click', async (e) => {
  const blk = e.target.closest('.m-block');
  if (blk) {
    if (!session) return joinPrompt('report');
    if (!(await blockMember(sb, blk.dataset.author, blk.dataset.uname))) return;
    toast('Blocked. You will not see @' + (blk.dataset.uname || 'them') + ' again.');
    loadFeed(); loadFilms(); loadMyBlocked();
    return;
  }
  const un = e.target.closest('.m-unblock');
  if (un) {
    if (!(await unblockMember(sb, un.dataset.user))) return;
    toast('Unblocked @' + (un.dataset.uname || 'them') + '.');
    loadFeed(); loadFilms(); loadMyBlocked();
    return;
  }
  const rp = e.target.closest('.m-report');
  if (rp) {
    if (!session) return joinPrompt('report');
    const reason = prompt('What is wrong with this ' + ({ reply: 'reply', question: 'question', answer: 'answer' }[rp.dataset.kind] || 'comment') + '?');
    if (reason === null) return;
    const { error } = await sb.from('reports').insert({ target_type: rp.dataset.kind, target_id: Number(rp.dataset.id), reporter: session.user.id, reason: reason.slice(0, 500) });
    toast(error ? error.message : 'Reported. Thank you for keeping the walls.');
  }
});

/* ---------- boot ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
await refreshSession();
loadFeed();
loadEvents();


/* ---------- tombstone rating clicks (delegated) ---------- */
document.addEventListener('click', async (e) => {
  const stone = e.target.closest('.stone');
  if (!stone) return;
  if (!session) return joinPrompt('rate');
  const wrap = stone.closest('.film-rate');
  if (!wrap) return;
  const film_id = Number(wrap.dataset.film);
  const rating = Number(stone.dataset.v);
  const { error } = await sb.from('film_ratings').upsert({ film_id, user_id: session.user.id, rating });
  if (error) return toast(error.message);
  toast(`Rated ${rating} tombstone${rating > 1 ? 's' : ''}.`);
  loadFilms();
});

/* ---------- this day in horror ---------- */
async function loadAlmanac() {
  const el = $('almanac');
  if (!el) return;
  const now = new Date();
  const { data } = await sb.from('almanac').select('year,entry').eq('month', now.getMonth() + 1).eq('day', now.getDate());
  if (!data?.length) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = `<div class="pad"><div class="post-head">☠️ THIS DAY IN HORROR</div>` +
    data.map((d) => `<p class="body-text" style="font-size:14.5px">${d.year ? `<b>${d.year}.</b> ` : ''}${esc(d.entry)}</p>`).join('') + `</div>`;
}
loadAlmanac();


/* deep-link tabs: index.html#films etc */


/* home screen (12/21/26): the latest Séance up top, then free films, then the map.
   everything here is a plain link, so the hash router does the door-opening. */
(async () => {
  const hero = $('homeSeance');
  if (!hero) return;
  const pl = (n, w) => `${(n ?? 0).toLocaleString('en-US')} ${w}${(n ?? 0) === 1 ? '' : 's'}`;
  const [sit, films, vault, spots] = await Promise.all([
    sb.from('seance_sittings').select('id,episode,guest,guest_role,youtube_id,summary,happened_at,premiere_at', { count: 'exact' })
      .eq('status', 'published').neq('kind', 'qa').order('happened_at', { ascending: false, nullsFirst: false }).limit(40),
    sb.from('films').select('id,title,poster_url', { count: 'exact' }).eq('status', 'approved')
      .order('featured', { ascending: false }).order('created_at', { ascending: false }).limit(50),
    sb.from('vault_films').select('identifier', { count: 'exact', head: true }).eq('hidden', false),
    sb.from('map_spots').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
  ]);

  /* the hero: a scheduled premiere wins (soonest first), otherwise the newest sitting that is out */
  const rows = (sit.data || []).filter((r) => r.youtube_id);
  const now = Date.now();
  const at = (r) => new Date(r.premiere_at || r.happened_at).getTime();
  const upcoming = rows.filter((r) => r.premiere_at && at(r) > now - 3 * 3600e3).sort((x, y) => at(x) - at(y))[0];
  const r = upcoming || rows.slice().sort((x, y) => at(y) - at(x))[0];
  /* 12/26/26: every card carries its episode number (the row's own number, else its place in release order) */
  const byRelease = rows.slice().sort((x, y) => at(x) - at(y));
  const epNo = (x) => x.episode || byRelease.indexOf(x) + 1;
  if (r) {
    hero.href = 'seance.html#' + (upcoming ? 'premiere' : 'sit-' + r.id);
    const img = $('hsImg');
    const id = encodeURIComponent(r.youtube_id);
    const probe = new Image();
    /* YouTube answers a missing full-size thumbnail with a 120px grey card, not an error */
    probe.onload = () => {
      const src = probe.naturalWidth > 320 ? probe.src : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
      img.style.backgroundImage = `url("${src}")`;
    };
    probe.onerror = () => { img.style.backgroundImage = `url("https://i.ytimg.com/vi/${id}/hqdefault.jpg")`; };
    probe.src = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
    if (upcoming) {
      const when = new Date(r.premiere_at).toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });
      $('hsKick').textContent = at(r) <= now ? 'The Séance \u00b7 premiering now' : `The Séance \u00b7 premieres ${when} PT`;
      $('hsBtn').textContent = at(r) <= now ? '\u25B6 Watch the premiere' : 'See the premiere';
    } else {
      $('hsKick').textContent = 'The Séance \u00b7 Sitting ' + epNo(r);
      $('hsBtn').textContent = '\u25B6 Watch';
    }
    if ($('hsNo')) { $('hsNo').textContent = epNo(r); $('hsNo').hidden = false; }
    $('hsTitle').textContent = r.guest;
    if (r.summary) $('hsSum').textContent = r.summary;
  }

  /* more sittings: every other sitting, newest first, as a sideways row */
  const sb2 = $('homeSits');
  if (sb2 && r) {
    const rest = rows.filter((x) => x !== r && at(x) <= now).sort((x, y) => at(y) - at(x));
    const order = rows.filter((x) => at(x) <= now).sort((x, y) => at(x) - at(y));
    sb2.innerHTML = rest.map((x) => `<a class="bo-ep" href="seance.html#sit-${x.id}"><div style="background-image:url('https://i.ytimg.com/vi/${encodeURIComponent(x.youtube_id)}/hqdefault.jpg')"><i class="bo-no" aria-hidden="true">${epNo(x)}</i></div>`
      + `<b>${esc(x.guest)}</b><span>Sitting ${epNo(x)}${x.guest_role ? ' \u00b7 ' + esc(x.guest_role) : ''}</span></a>`).join('');
    if ($('homeSitsN')) $('homeSitsN').textContent = order.length >= 100 ? order.length + ' so far' : 'a new one every Tuesday';
  }

  /* posters off the Shelf, numbered */
  const withPoster = (films.data || []).filter((f) => f.poster_url).slice(0, 10);
  const fb = $('homeFilms');
  if (fb && withPoster.length) {
    fb.innerHTML = withPoster.map((f, i) =>
      `<a href="index.html#films"><img src="${esc(f.poster_url)}" alt="${esc(f.title)} poster" loading="lazy"><em>${i + 1}</em>${esc(f.title)}</a>`).join('');
  }

  /* real horror near you: if we already know roughly where you are, the closest three
     with their distance; otherwise three famous ones and a button that asks */
  homeNear();

  if (spots.count) $('homeSpotsN').textContent = spots.count.toLocaleString('en-US');
  const st = $('homeStats');
  if (st) {
    st.textContent = [
      /* a count under 100 reads as an empty room, so it is said in words instead (12/23/26) */
      sit.count >= 100 ? pl(sit.count, 'sitting') + ' of The Séance' : 'a new sitting of The Séance every Tuesday',
      films.count >= 100 ? pl(films.count, 'indie film') + ' on the Shelf' : 'indie films on the Shelf',
      vault.count >= 100 ? pl(vault.count, 'free classic') + ' in the Vault' : null,
      spots.count >= 100 ? pl(spots.count, 'place') + ' on the Atlas' : null,
      'founded 2026, Laurel Canyon',
    ].filter(Boolean).join(' \u00b7 ');
  }
})();


/* social-link counter: one count per visitor per film per visit */
document.addEventListener('click', (e) => {
  const a = e.target.closest('.soclink');
  if (!a) return;
  const k = 'hm_fs_' + a.dataset.film;
  try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (_) {}
  sb.rpc('count_film_social', { film_id: Number(a.dataset.film) }).then(() => {}, () => {});
});

/* in-place player (12/22/26): a Shelf film or trailer plays right in its card through
   the filmmaker's own YouTube / Vimeo / Instagram player, so the view still counts for them
   there and nobody leaves the app. Sites that cannot be embedded (Tubi, Fawesome...) open in
   the in-app browser inside the iPhone app, and a new tab on the website. */
function embedUrl(raw) {
  let u; try { u = new URL(raw); } catch (_) { return null; }
  const h = u.hostname.replace(/^www\.|^m\./, '');
  const secs = (t) => { if (!t) return 0; const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
  let yt = null;
  if (h === 'youtu.be') yt = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    yt = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/) || [])[1] || null;
  }
  if (yt && /^[\w-]{6,}$/.test(yt)) {
    const st = secs(u.searchParams.get('t') || u.searchParams.get('start'));
    return `https://www.youtube.com/embed/${yt}?autoplay=1&playsinline=1&rel=0${st ? '&start=' + st : ''}`;
  }
  if (h === 'vimeo.com' || h === 'player.vimeo.com') {
    const id = (u.pathname.match(/(\d{5,})/) || [])[1];
    if (id) return `https://player.vimeo.com/video/${id}?autoplay=1&playsinline=1`;
  }
  if (h === 'instagram.com') {
    const m = u.pathname.match(/^\/(reel|p|tv)\/([\w-]+)/);
    if (m) return `https://www.instagram.com/${m[1]}/${m[2]}/embed`;
  }
  return null;
}
function openPlayer(src, card, orig) {
  /* plays right in the film's card, in place of the poster; no popup */
  if (!card) return;
  const tall = /instagram\.com/.test(src);
  let wrap = card.querySelector('.hm-inplay');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'hm-inplay';
    const poster = card.querySelector('img.poster');
    if (poster) poster.replaceWith(wrap); else card.prepend(wrap);
  }
  let inApp = !!window.Capacitor; try { inApp = inApp || sessionStorage.getItem('hm_native') === '1'; } catch (_) {}
  const site = /vimeo\.com/.test(src) ? 'Vimeo' : tall ? 'Instagram' : 'YouTube';
  wrap.innerHTML = `<div style="position:relative;width:100%;${tall ? 'max-width:420px;margin:0 auto;aspect-ratio:9/16' : 'aspect-ratio:16/9'};background:#000">`
    + `<iframe src="${esc(src)}" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe></div>`
    + `<div style="padding:8px 14px 0;text-align:right"><a class="hint" style="color:var(--faint);text-decoration:underline" href="${esc(orig || src)}" target="_blank" rel="noopener">${inApp ? 'Open in the ' + site + ' app' : 'Watch on ' + site} \u2197</a></div>`;
  /* the sticky header covers the top of the page, so land the player below it */
  const hdr = document.querySelector('header.app');
  const top = wrap.getBoundingClientRect().top + window.scrollY - ((hdr ? hdr.getBoundingClientRect().bottom : 0) + 12);
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.watchBtn, .trailerBtn');
  if (!b) return;
  const href = b.getAttribute('href') || '';
  const src = embedUrl(href);
  if (src) { e.preventDefault(); openPlayer(src, b.closest('article'), href); return; }
  const br = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
  if (br && /^https?:/.test(href)) { e.preventDefault(); br.open({ url: href, presentationStyle: 'popover' }); }
});

/* watch-click counter: every WATCH press is counted and shown on the card */
document.addEventListener('click', (e) => {
  const b = e.target.closest('.watchBtn');
  if (!b) return;
  /* one person, one count per visit, so the number shown to filmmakers is people sent, not taps */
  const seenKey = 'hm_fw_' + b.dataset.film;
  try { if (sessionStorage.getItem(seenKey)) return; sessionStorage.setItem(seenKey, '1'); } catch (_) {}
  /* supabase-js only sends a query once it is awaited or then'd; the bare call
     here was never sent, which is why every film showed 0 viewers */
  sb.rpc('count_watch_click', { film_id: Number(b.dataset.film) }).then(() => {}, () => {});
  const tag = b.parentElement.querySelector('span.hint');
  if (tag) {
    const n = (parseInt(tag.textContent.replace(/\D/g, ''), 10) || 0) + 1;
    tag.textContent = `\u{1F441} HorrorMeet has sent ${n} viewer${n === 1 ? '' : 's'}`;
  }
});


/* a confirmation or reset link that failed lands here with an error in the hash.
   the old build ignored it and showed a normal homepage, which is why people got stuck. */
(function handleAuthLinkError() {
  const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  const q = new URLSearchParams(location.search);
  const code = h.get('error_code') || q.get('error_code');
  const desc = h.get('error_description') || q.get('error_description');
  if (!code && !desc) return;
  const box = $('authFix');
  if (!box) return;
  if (desc) {
    const pretty = decodeURIComponent(desc.replace(/\+/g, ' '));
    $('authFixWhy').textContent = /expired|invalid/i.test(pretty)
      ? 'That confirmation link was already used or it expired. Put your email in and we will send a fresh one.'
      : pretty + ' Put your email in and we will send you a new link.';
  }
  box.classList.remove('hidden');
  history.replaceState(null, '', location.pathname);
  $('authFixClose').onclick = () => box.classList.add('hidden');
  $('authFixSend').onclick = async () => {
    const email = $('authFixEmail').value.trim();
    if (!email.includes('@')) return toast('Enter the email you signed up with.');
    $('authFixSend').disabled = true;
    const { error } = await sb.auth.resend({ type: 'signup', email });
    $('authFixSend').disabled = false;
    if (error) return toast(error.message);
    toast('New link sent. Open it soon, they expire.');
    box.classList.add('hidden');
  };
})();

/* tree nav: rooms are hash links, hashchange opens the tab */
function openTabByHash() {
  let name = (location.hash || '#home').slice(1);
  /* the board is part of the feed now: old #board links land on the feed */
  if (name === 'board') { history.replaceState(null, '', '#feed'); name = 'feed'; window.dispatchEvent(new HashChangeEvent('hashchange')); return; }
  const valid = ['home', 'feed', 'board', 'films', 'news', 'map', 'meetups', 'me'];
  if (!valid.includes(name)) return;
  for (const n of valid) $('tab-' + n)?.classList.toggle('hidden', n !== name);
  if (name === 'films') loadFilms();
  if (name === 'news') loadNews();
  if (name === 'map') loadMap();
  if (name === 'me') loadMe();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', openTabByHash);
openTabByHash();


/* the six notes: E-flat, G, B-flat, A (the tritone itch), C, D. Rising. Never the seventh. */
$('playSix')?.addEventListener('click', () => {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const notes = [311.13, 392.00, 466.16, 440.00, 523.25, 587.33];
  const t0 = ctx.currentTime + 0.05;
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    const start = t0 + i * 0.55, hold = i === notes.length - 1 ? 1.6 : 0.5;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.28, start + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, start + hold);
    o.connect(g).connect(ctx.destination); o.start(start); o.stop(start + hold + 0.05);
  });
  const hint = $('sixHint');
  if (hint) { hint.textContent = 'Six. Only six. Notice what your head wants to do next.'; setTimeout(() => { hint.textContent = "That pull you feel is the seventh. Don't."; }, 4200); }
});


/* home: the three closest places to you (12/21/26). Only uses a location you
   already shared on the Atlas; the home screen itself never asks. */
async function homeNear() {
  const box = $('homeNear');
  const last = lastKnownMe();
  if (!box || !last) return;
  const d = 1.6;
  const { data } = await sb.from('map_spots').select('id,title,category,kind,lat,lng,for_sale')
    .eq('status', 'approved').gte('lat', last.lat - d).lte('lat', last.lat + d)
    .gte('lng', last.lng - d * 1.3).lte('lng', last.lng + d * 1.3).limit(800);
  let rows = (data || []).map((s) => ({ s, mi: milesBetween(last, s) })).sort((x, y) => x.mi - y.mi).slice(0, 3);
  if (!rows.length) return;
  const tag = (s) => s.kind === 'haunted' ? 'Haunt' : s.category === 'film' ? 'Film' : 'Real';
  box.innerHTML = rows.map(({ s, mi }) => `<a href="index.html?spot=${s.id}#map"><div><b>${esc(s.title)}</b><span>${esc(tag(s))}</span></div><i>${fmtMiles(mi)}</i></a>`).join('');
  const btn = $('homeNearBtn'); if (btn) btn.textContent = 'Open the map near me';
}

/* the app rechecked where you are (pwa.js, on coming back after a few minutes): redraw what is near, leave the map view alone */
window.addEventListener('hm-me', () => {
  const m = lastKnownMe();
  if (!m) return;
  homeNear();
  if (map && me) { me = { lat: m.lat, lng: m.lng }; if (meMarker) meMarker.setLatLng([me.lat, me.lng]); renderNear(); }
});
