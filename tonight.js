/* Tonight (12/23/26): one film, one place and one question, every night.
   Thirty nights are loaded ahead so the ritual never misses; after night 30 the list starts over
   and new nights can be added to the end at any time. Calendar nights (Christmas Eve, New Year's
   Eve, Halloween) have their own entry in DATED and win over the rotation.
   Drop <div data-hm-tonight></div> on any page that loads this file.
   12/25/26: the 7 PM Pacific alert quotes this list from the database. After ANY edit to NIGHTS or
   DATED, run tools/sync_tonight_alert.mjs and load its SQL, or the alert quotes the old night. */
import { sb, toast } from './app-core.js';
import { blockedIds } from './blocks.js?v=1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DRAFT = 'hm_tonight_draft';

/* film: [Internet Archive id (from the Vault table), title, year]
   place: [Atlas pin id, name, where]  */
const NIGHTS = [
  { f: ['nosferatu_1922', 'Nosferatu', 1922], p: [12, 'The Amityville Horror House', 'Amityville, New York'], q: 'What is the first horror film that truly scared you, and how old were you?' },
  { f: ['house_on_haunted_hill', 'House on Haunted Hill', 1959], p: [14, 'Winchester Mystery House', 'San Jose, California'], q: 'Which house on your street did the kids say was haunted?' },
  { f: ['Night.Of.The.Living.Dead_1080p', 'Night of the Living Dead', 1968], p: [19, 'Eastern State Penitentiary', 'Philadelphia, Pennsylvania'], q: 'The dead are outside. Which room of your home do you hold, and why?' },
  { f: ['carnival_of_souls', 'Carnival of Souls', 1962], p: [23, 'The Stanley Hotel', 'Estes Park, Colorado'], q: 'Have you ever left a place because it felt wrong? Where was it?' },
  { f: ['WhiteZombie1932', 'White Zombie', 1932], p: [155, 'Myrtles Plantation', 'St. Francisville, Louisiana'], q: 'What is the one horror film you make everyone watch?' },
  { f: ['TheLastManOnEarth_72', 'The Last Man on Earth', 1964], p: [629, 'Bodie', 'A ghost town in California'], q: 'You are the last person alive. What is the first thing you do?' },
  { f: ['TheTerror', 'The Terror', 1963], p: [16, 'The Lizzie Borden House', 'Fall River, Massachusetts'], q: 'Which true crime case can you not stop reading about?' },
  { f: ['DasKabinettdesDoktorCaligariTheCabinetofDrCaligari', 'The Cabinet of Dr. Caligari', 1920], p: [24, 'Trans-Allegheny Lunatic Asylum', 'Weston, West Virginia'], q: 'What sound in your home do you still have no explanation for?' },
  { f: ['ThePhantomoftheOpera', 'The Phantom of the Opera', 1925], p: [1385, 'Hollywood Roosevelt Hotel', 'Hollywood, California'], q: 'Which movie monster do you feel sorry for?' },
  { f: ['Horror_Hotel', 'Horror Hotel', 1960], p: [20, 'The Cecil Hotel', 'Downtown Los Angeles'], q: 'What is the strangest thing that has happened to you in a hotel?' },
  { f: ['TheGhoul', 'The Ghoul', 1933], p: [18, 'Waverly Hills Sanatorium', 'Louisville, Kentucky'], q: 'Would you spend one night alone in a haunted hospital for $10,000? What is your number?' },
  { f: ['TheMostDangerousGame', 'The Most Dangerous Game', 1932], p: [3, 'Camp Crystal Lake', 'Blairstown, New Jersey'], q: 'Which horror character would you last longest against?' },
  { f: ['DrJekyllandMrHyde', 'Dr. Jekyll and Mr. Hyde', 1920], p: [15, 'Villisca Axe Murder House', 'Villisca, Iowa'], q: 'What is the scariest true story anyone in your family tells?' },
  { f: ['TheGolem_893', 'The Golem', 1920], p: [4, 'The Exorcist Steps', 'Georgetown, Washington, D.C.'], q: 'Which horror film has the best ending?' },
  { f: ['FrankensteinfullMovie', 'Frankenstein', 1910], p: [13, 'The Conjuring Farmhouse', 'Harrisville, Rhode Island'], q: 'Do you believe in ghosts? What made up your mind?' },
  { f: ['TheScreamingSkull', 'The Screaming Skull', 1958], p: [101, 'The Whaley House', 'San Diego, California'], q: 'What object in your home would you never keep in the bedroom?' },
  { f: ['brain_that_wouldnt_die', 'The Brain That Wouldn\u2019t Die', 1962], p: [243, 'Pennhurst State School and Hospital', 'Spring City, Pennsylvania'], q: 'Which horror film is so bad that you love it?' },
  { f: ['AttackOfTheGiantLeeches', 'Attack of the Giant Leeches', 1959], p: [7, 'The Texas Chain Saw Massacre House', 'Kingsland, Texas'], q: 'What was the horror film you were too young for when you saw it?' },
  { f: ['The_Wasp_Women', 'The Wasp Woman', 1959], p: [95, 'Hotel del Coronado', 'Coronado, California'], q: 'Whose scream is the best in horror?' },
  { f: ['King_of_the_Zombies', 'King of the Zombies', 1941], p: [63, 'LaLaurie Mansion', 'New Orleans, Louisiana'], q: 'Fast zombies or slow zombies? Make your case.' },
  { f: ['TheCorpseVanishes', 'The Corpse Vanishes', 1942], p: [2, 'The Myers House', 'South Pasadena, California'], q: 'Which horror film do you watch every October, no matter what?' },
  { f: ['Bowery_at_Midnight', 'Bowery at Midnight', 1942], p: [322, 'Alcatraz', 'San Francisco Bay'], q: 'What is the most frightening place you have ever stood in?' },
  { f: ['Bluebeard', 'Bluebeard', 1944], p: [5, 'The Overlook Hotel', 'Timberline Lodge, Oregon'], q: 'Which horror film scared you more the second time?' },
  { f: ['DeadMenWalk', 'Dead Men Walk', 1943], p: [31, 'Evergreen Cemetery', 'Boyle Heights, Los Angeles'], q: 'Have you ever seen something you cannot explain? Tell it in three sentences.' },
  { f: ['TheGhostTrain', 'The Ghost Train', 1941], p: [218, 'Ohio State Reformatory', 'Mansfield, Ohio'], q: 'Which horror villain has the best look?' },
  { f: ['sweeney.todd', 'Sweeney Todd: The Demon Barber of Fleet Street', 1936], p: [11, 'The Poltergeist House', 'Simi Valley, California'], q: 'What did you believe was under your bed?' },
  { f: ['The_Sadist', 'The Sadist', 1963], p: [6, 'Bates Motel and the Psycho House', 'Universal City, California'], q: 'Which horror film should never be remade?' },
  { f: ['CreatureFromTheHauntedSea', 'Creature from the Haunted Sea', 1961], p: [1, 'The Nightmare on Elm Street House', 'Los Angeles, California'], q: 'What is the nightmare you still remember from when you were a kid?' },
  { f: ['Fog_island_1945', 'Fog Island', 1945], p: [28, 'The Boiler Room, Lincoln Heights Jail', 'Los Angeles, California'], q: 'Which actor is the most frightening without saying a word?' },
  { f: ['AtomAgeVampire', 'Atom Age Vampire', 1960], p: [1610, 'The MacNeil House', 'Georgetown, Washington, D.C.'], q: 'Which horror film would you show someone who says they do not like horror?' },
];

/* nights that belong to the calendar: month-day -> what changes */
const DATED = {
  '12-24': { f: ['SilentNightBloodyNight', 'Silent Night, Bloody Night', 1972], q: 'It is Christmas Eve. What is the best Christmas horror film?' },
  '12-25': { q: 'Christmas night was once the night for ghost stories. Which one does your family tell?' },
  '12-31': { q: 'What was the scariest thing you watched this year?' },
  '01-01': { q: 'Which horror film are you finally going to watch this year?' },
  '02-14': { q: 'Which horror film is the best date movie?' },
  '10-31': { f: ['Night.Of.The.Living.Dead_1080p', 'Night of the Living Dead', 1968], q: 'It is Halloween. What are you watching tonight?' },
};

/* the night runs on Pacific time, the same clock the show premieres on */
function pacific() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).formatToParts(new Date());
  const g = (t) => (parts.find((x) => x.type === t) || {}).value;
  const iso = `${g('year')}-${g('month')}-${g('day')}`;
  const pretty = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  return { iso, md: `${g('month')}-${g('day')}`, pretty };
}
export function tonight() {
  const day = pacific();
  const n = Math.round((Date.UTC(+day.iso.slice(0, 4), +day.iso.slice(5, 7) - 1, +day.iso.slice(8, 10)) - Date.UTC(2026, 11, 23)) / 86400000);
  const i = ((n % NIGHTS.length) + NIGHTS.length) % NIGHTS.length;
  const base = NIGHTS[i];
  const over = DATED[day.md] || {};
  return { ...day, index: i, film: over.f || base.f, place: over.p || base.p, question: over.q || base.q };
}

if (!document.getElementById('hmTonightCss')) {
  const st = document.createElement('style');
  st.id = 'hmTonightCss';
  st.textContent = `
  .tn{margin:22px 0 0;background:#0e0e0e;border:1px solid #1e1e1e;border-radius:16px;padding:20px;color:#f5f5f5}
  .tn-lab{font:700 11px/1 var(--ui);letter-spacing:.16em;text-transform:uppercase;color:var(--red);margin:0 0 10px}
  .tn h3{font-family:var(--display);font-weight:400;font-size:32px;line-height:1;text-transform:uppercase;margin:0 0 14px;letter-spacing:.02em}
  .tn-row{display:flex;align-items:center;gap:12px;background:#000;border:1px solid #1c1c1c;border-radius:12px;padding:12px 14px;margin:0 0 8px;color:#f5f5f5;text-decoration:none;cursor:pointer;width:100%;text-align:left;font:inherit}
  .tn-row:hover{border-color:var(--red)}
  .tn-row em{font-style:normal;font:700 10px var(--ui);letter-spacing:.14em;text-transform:uppercase;color:var(--red);width:52px;flex:none}
  .tn-row div{flex:1;min-width:0}
  .tn-row b{display:block;font:600 15.5px/1.25 var(--ui);color:#fff}
  .tn-row span{display:block;font:400 13px/1.3 var(--ui);color:#9a9a9a;margin-top:2px}
  .tn-row i{font-style:normal;color:#fff;background:var(--red);border-radius:999px;font:700 12.5px var(--ui);padding:7px 13px;white-space:nowrap;flex:none}
  .tn-row i.ghost{background:#1c1c1c}
  .tn-play{margin:0 0 8px;border-radius:12px;overflow:hidden;background:#000}
  .tn-play div{position:relative;width:100%;aspect-ratio:4/3}
  .tn-play iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
  .tn-play a{display:block;text-align:right;padding:8px 4px 2px;color:#8a8a8a;font:400 12.5px var(--ui);text-decoration:underline}
  .tn-q{margin:14px 0 0;border-top:1px solid #1e1e1e;padding:16px 0 0}
  .tn-q p{margin:0 0 12px;font:600 18px/1.35 var(--ui);color:#fff}
  .tn-ask{display:flex;gap:8px}
  .tn-ask input{flex:1;min-width:0;background:#000;border:1px solid #2a2a2a;border-radius:999px;color:#fff;padding:12px 16px;font:400 15px var(--ui)}
  .tn-ask input:focus{outline:none;border-color:var(--red)}
  .tn-ask button{background:var(--red);border:0;border-radius:999px;color:#fff;font:700 14px var(--ui);padding:0 18px;cursor:pointer;white-space:nowrap}
  .tn-ask button:disabled{opacity:.5}
  .tn-mine{background:#000;border:1px solid #1c1c1c;border-left:3px solid var(--red);border-radius:12px;padding:10px 12px;font-size:14.5px;line-height:1.4;color:#e6e6e6}
  .tn-mine span{display:block;font:700 10px var(--ui);letter-spacing:.12em;text-transform:uppercase;color:var(--red);margin:0 0 3px}
  .tn-mine u{text-decoration:none;float:right;color:#555;font-size:12px;cursor:pointer;margin-left:8px}
  .tn-as{margin:10px 0 0;display:grid;gap:8px}
  .tn-a{background:#000;border:1px solid #1c1c1c;border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.4;color:#e6e6e6}
  .tn-a b{color:#8a8a8a;font-weight:600;margin-right:6px}
  .tn-a u{text-decoration:none;float:right;color:#555;font-size:12px;cursor:pointer;margin-left:8px}
  .tn-foot{font:500 12.5px var(--ui);color:#8a8a8a;margin:10px 0 0}
  .tn{scroll-margin-top:150px}
  .tn-bell{margin:12px 0 0;font:500 13px var(--ui);color:#8a8a8a}
  .tn-bell:empty{display:none}
  .tn-bell button{background:#000;border:1px solid var(--red);border-radius:999px;color:#fff;font:700 13.5px var(--ui);padding:10px 16px;cursor:pointer}
  .tn-bell button:disabled{opacity:.5}
  .tn-bell u{color:#fff;cursor:pointer;margin-left:6px}
  @media(max-width:560px){.tn h3{font-size:28px}.tn-row em{width:44px}}`;
  document.head.appendChild(st);
}

async function paint(box) {
  const t = tonight();
  const [{ data: sess }, ansRes, filmRes, blocked] = await Promise.all([
    sb.auth.getSession(),
    sb.from('tonight_answers').select('id,author,body,created_at,profiles(username)').eq('night', t.iso).eq('status', 'approved')
      .order('created_at', { ascending: false }).limit(8),
    /* a film that was pulled from the Vault since this list was written must not be offered */
    sb.from('vault_films').select('identifier').eq('identifier', t.film[0]).eq('hidden', false).maybeSingle(),
    blockedIds(sb),
  ]);
  const me = sess?.session?.user?.id || null;
  const answers = (ansRes.data || []).filter((a) => !blocked.has(a.author));
  const mine = answers.find((a) => a.author === me) || null;
  const others = answers.filter((a) => a.author !== me).slice(0, 5);
  const filmOk = !!(filmRes.data && filmRes.data.identifier);
  let draft = '';
  try { draft = sessionStorage.getItem(DRAFT) || ''; } catch (_) {}

  box.innerHTML = `<div class="tn" id="tonight">
    <div class="tn-lab">Tonight on Horror Meet</div>
    <h3>${esc(t.pretty)}</h3>
    ${filmOk
      ? `<button type="button" class="tn-row" data-tn-film><em>Film</em><div><b>${esc(t.film[1])}</b><span>${t.film[2]} &middot; free, the whole film</span></div><i>&#9654; Watch</i></button>`
      : `<a class="tn-row" href="vault.html"><em>Film</em><div><b>Pick one from the Vault</b><span>Hundreds of free classics</span></div><i>Open</i></a>`}
    <a class="tn-row" href="index.html?spot=${t.place[0]}#map"><em>Place</em><div><b>${esc(t.place[1])}</b><span>${esc(t.place[2])}</span></div><i class="ghost">See it</i></a>
    <div class="tn-q">
      <div class="tn-lab">The question</div>
      <p>${esc(t.question)}</p>
      ${mine
        ? `<div class="tn-mine"><u title="Take my answer back">remove</u><span>Your answer</span>${esc(mine.body)}</div>`
        : `<div class="tn-ask"><input maxlength="400" placeholder="Your answer" aria-label="Your answer to tonight's question" value="${esc(draft)}"><button type="button">Answer</button></div>`}
      ${others.length ? `<div class="tn-as">${others.map((a) => `<div class="tn-a" data-a="${a.id}"><u title="Report this answer">report</u><b>@${esc(a.profiles?.username || 'member')}</b>${esc(a.body)}</div>`).join('')}</div>` : ''}
      <div class="tn-foot">A new film, place and question every night at midnight Pacific. <a href="index.html#feed" style="color:#fff;text-decoration:underline">Everyone\u2019s answers are in the feed</a>.</div>
      <div class="tn-bell" data-tn-bell></div>
    </div>
  </div>`;

  /* the film plays right here, in place; the view goes to the Internet Archive, the viewer stays */
  box.querySelector('[data-tn-film]')?.addEventListener('click', (e) => {
    const row = e.currentTarget;
    let inApp = !!window.Capacitor; try { inApp = inApp || sessionStorage.getItem('hm_native') === '1'; } catch (_) {}
    const id = encodeURIComponent(t.film[0]);
    const wrap = document.createElement('div');
    wrap.className = 'tn-play';
    wrap.innerHTML = `<div><iframe src="https://archive.org/embed/${id}?autoplay=1" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen title="${esc(t.film[1])}"></iframe></div>`
      + `<a href="https://archive.org/details/${id}" target="_blank" rel="noopener">${inApp ? 'Open at the Internet Archive' : 'Watch at the Internet Archive'} \u2197</a>`;
    row.replaceWith(wrap);
  });

  const input = box.querySelector('.tn-ask input');
  const btn = box.querySelector('.tn-ask button');
  const send = async () => {
    const body = (input.value || '').trim();
    if (body.length < 2) { input.focus(); return; }
    if (!me) {
      try { sessionStorage.setItem(DRAFT, body); } catch (_) {}
      location.href = 'join.html?ref=tonight';
      return;
    }
    btn.disabled = true;
    const { error } = await sb.from('tonight_answers').insert({ author: me, night: t.iso, question: t.question, body });
    btn.disabled = false;
    if (error) {
      toast(/duplicate|unique/i.test(error.message) ? 'You already answered tonight.' : /row-level/i.test(error.message) ? 'The night just turned over. Refresh for the new question.' : error.message);
      return;
    }
    try { sessionStorage.removeItem(DRAFT); } catch (_) {}
    toast('Answered. A new question tomorrow night.');
    window.dispatchEvent(new CustomEvent('hm-moment', { detail: { why: 'answer' } }));
    paint(box);
  };
  btn?.addEventListener('click', send);
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  /* 12/24/26: anyone signed in can report an answer; it lands in the admin reports list */
  box.querySelectorAll('.tn-a u').forEach((x) => x.addEventListener('click', async () => {
    if (!me) { location.href = 'join.html?ref=report'; return; }
    const reason = prompt('What is wrong with this answer?');
    if (reason === null) return;
    const { error } = await sb.from('reports').insert({ target_type: 'answer', target_id: Number(x.closest('.tn-a').dataset.a), reporter: me, reason: reason.slice(0, 500) });
    toast(error ? error.message : 'Reported. Thank you for keeping the walls.');
  }));
  bell(box, me).catch(() => {});
  box.querySelector('.tn-mine u')?.addEventListener('click', async () => {
    if (!mine) return;
    const { error } = await sb.from('tonight_answers').delete().eq('id', mine.id);
    if (error) return toast(error.message);
    paint(box);
  });
}

/* the nightly alert switch on the card itself (12/25/26). push.js loads late, so wait for it. */
async function bell(box, me) {
  const el = box.querySelector('[data-tn-bell]');
  if (!el || !me) return;
  let P = null;
  for (let i = 0; i < 24 && !(P = window.HMPush && window.HMPush.nightly); i++) await new Promise((r) => setTimeout(r, 250));
  if (!P) return;
  const st = await P.state();
  if (st === 'on') el.innerHTML = 'Tonight comes to this device every evening at 7 Pacific.<u data-off>Turn off</u>';
  else if (st === 'off') el.innerHTML = '<button type="button" data-on>Send me Tonight every evening</button>';
  else { el.innerHTML = ''; return; }
  el.querySelector('[data-on]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await P.on(); toast('Done. Tonight comes every evening at 7 Pacific.'); }
    catch (err) { toast(err && err.message === 'blocked' ? 'Alerts are blocked for Horror Meet in your phone settings.' : err && err.message === 'dismissed' ? 'No problem. Tap again whenever you want it.' : 'Could not turn that on. Try again.'); }
    bell(box, me).catch(() => {});
  });
  el.querySelector('[data-off]')?.addEventListener('click', async () => {
    try { await P.off(); toast('Nightly alert off.'); } catch (_) { toast('Could not change that. Try again.'); }
    bell(box, me).catch(() => {});
  });
}

function start() {
  const fromAlert = /[?&]tonight=1\b/.test(location.search);
  document.querySelectorAll('[data-hm-tonight]').forEach((box, i) => {
    paint(box).then(() => { if (fromAlert && i === 0) box.querySelector('.tn')?.scrollIntoView({ block: 'start' }); }).catch(() => {});
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') start(); });
