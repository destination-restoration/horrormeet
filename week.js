/* This week at the table (12/23/26): the Tuesday loop.
   Members send a question for the next guest by Sunday night, the best true story gets read on
   the show, and the new sitting premieres Tuesday at 5 PM Pacific.
   Drop <div data-hm-week></div> on any page that loads this file. */
import { sb, toast } from './app-core.js';
import { blockedIds } from './blocks.js?v=1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DRAFT = 'hm_q_draft';

/* days until Sunday night, Pacific */
function sundayLine() {
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' }).format(new Date()));
  const d = (7 - dow) % 7;
  return 'Questions close Sunday at midnight Pacific' + (d === 0 ? ', and that is tonight.' : d === 1 ? ', and that is tomorrow.' : `. ${d} days left.`);
}
const PT = { timeZone: 'America/Los_Angeles' };
const dayPT = (t) => new Intl.DateTimeFormat('en-US', { weekday: 'long', ...PT }).format(new Date(t));
const timePT = (t) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', ...PT }).format(new Date(t)).replace(':00', '');
/* 12/26/26: a guest who has not filmed yet closes when the cameras roll, not on Sunday */
function closesLine(next) {
  if (!next.guest || next.filmed) return sundayLine();
  if (next.shoot_at && new Date(next.shoot_at) > new Date()) return `Questions close ${dayPT(next.shoot_at)} at ${timePT(next.shoot_at)} Pacific, when the cameras roll.`;
  return 'Questions close when the cameras roll. Send yours now.';
}

if (!document.getElementById('hmWeekCss')) {
  const st = document.createElement('style');
  st.id = 'hmWeekCss';
  st.textContent = `
  .wk{margin:26px 0 0;background:#0e0e0e;border:1px solid #1e1e1e;border-radius:16px;padding:20px;color:#f5f5f5}
  .wk-lab{font:700 11px/1 var(--ui);letter-spacing:.16em;text-transform:uppercase;color:var(--red);margin:0 0 10px}
  .wk h3{font-family:var(--display);font-weight:400;font-size:32px;line-height:1;text-transform:uppercase;margin:0 0 8px;letter-spacing:.02em}
  .wk p{margin:0 0 12px;color:#bdbdbd;font:400 14.5px/1.45 var(--ui)}
  .wk-ask{display:flex;gap:8px}
  .wk-ask input{flex:1;min-width:0;background:#000;border:1px solid #2a2a2a;border-radius:999px;color:#fff;padding:12px 16px;font:400 15px var(--ui)}
  .wk-ask input:focus{outline:none;border-color:var(--red)}
  .wk-ask button{background:var(--red);border:0;border-radius:999px;color:#fff;font:700 14px var(--ui);padding:0 18px;cursor:pointer;white-space:nowrap}
  .wk-ask button:disabled{opacity:.5}
  .wk-close{font:500 12.5px var(--ui);color:#8a8a8a;margin:10px 0 0}
  .wk-qs{margin:14px 0 0;display:grid;gap:8px}
  .wk-q{background:#000;border:1px solid #1c1c1c;border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.4;color:#e6e6e6}
  .wk-q b{color:#8a8a8a;font-weight:600;margin-right:6px}
  .wk-q i{font-style:normal;font:700 10px var(--ui);letter-spacing:.1em;text-transform:uppercase;color:var(--red);margin-left:8px;white-space:nowrap}
  .wk-q u{text-decoration:none;float:right;color:#555;font-size:12px;cursor:pointer;margin-left:8px}
  .wk-steps{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin:16px 0 0}
  .wk-steps a,.wk-steps div{display:block;background:#000;border:1px solid #1c1c1c;border-radius:12px;padding:10px 12px;color:#bdbdbd;font:400 12.5px/1.35 var(--ui)}
  .wk-steps b{display:block;color:#fff;font:700 11px var(--ui);letter-spacing:.12em;text-transform:uppercase;margin:0 0 4px}
  .wk-steps a:hover{border-color:var(--red)}
  .wk-read{margin:14px 0 0;border-left:3px solid var(--red);padding:2px 0 2px 12px;font-size:14px;color:#e6e6e6}
  .wk-read span{display:block;font:700 10px var(--ui);letter-spacing:.12em;text-transform:uppercase;color:var(--red);margin:0 0 3px}
  .wk-al{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:14px 0 0;background:#000;border:1px solid #2a1215;border-radius:12px;padding:10px 12px;color:#bdbdbd;font:400 13px/1.35 var(--ui)}
  .wk-al[hidden]{display:none}
  .wk-al span{flex:1;min-width:180px}
  .wk-al button{background:none;border:1px solid var(--red);border-radius:999px;color:#fff;font:700 12.5px var(--ui);padding:8px 14px;cursor:pointer;white-space:nowrap}
  .wk{scroll-margin-top:150px}
  .wk.wk-hit{border-color:var(--red);box-shadow:0 0 0 1px var(--red)}
  @media(max-width:560px){.wk-steps{grid-template-columns:1fr}.wk h3{font-size:28px}}`;
  document.head.appendChild(st);
}

async function paint(box) {
  const [{ data: sess }, nextRes, qRes, readRes, blocked, upRes] = await Promise.all([
    sb.auth.getSession(),
    sb.from('seance_next').select('guest,guest_role,filmed,shoot_at').eq('id', 1).maybeSingle(),
    sb.from('guest_questions').select('id,author,body,picked,created_at,profiles(username)').eq('status', 'approved')
      .order('created_at', { ascending: false }).limit(6),
    sb.from('sightings').select('id,title,profiles(username)').eq('status', 'approved').not('read_on_show_at', 'is', null)
      .order('read_on_show_at', { ascending: false }).limit(1),
    blockedIds(sb),
    /* 12/26/26: the premiere that has been announced (rows show only after the two-days-before alert) */
    sb.from('seance_upcoming').select('guest,premiere_at').gt('premiere_at', new Date().toISOString()).order('premiere_at').limit(1),
  ]);
  const me = sess?.session?.user?.id || null;
  const next = nextRes.data || {};
  const qs = (qRes.data || []).filter((q) => !blocked.has(q.author));
  const read = (readRes.data || [])[0];
  const up = (upRes.data || [])[0];
  const who = next.guest ? esc(next.guest) : 'the next guest';
  let draft = '';
  try { draft = sessionStorage.getItem(DRAFT) || ''; } catch (_) {}

  box.innerHTML = `<div class="wk">
    <div class="wk-lab">This week at the table</div>
    <h3>Ask ${who}</h3>
    <p>${next.guest ? `${esc(next.guest)}${next.guest_role ? ', ' + esc(next.guest_role) + ',' : ''} ${next.filmed ? 'is next on The S\u00e9ance' : 'sits down at the table next'}.` : 'A new guest sits down at the table every week.'} ${next.guest && next.filmed
      ? 'This sitting is already filmed, so send the question you still want answered. The best ones go to the guest after it airs, and we post what comes back and say who sent them.'
      : 'Send your question in. The hosts ask the best ones on camera and say who sent them.'}</p>
    <div class="wk-ask"><input maxlength="280" placeholder="What do you want to know?" aria-label="Your question for the guest" value="${esc(draft)}"><button type="button">Send</button></div>
    <div class="wk-close">${closesLine(next)}</div>
    <div class="wk-al" hidden><span>Get an alert when a new guest is named and when a sitting premieres.</span><button type="button">Turn on alerts</button></div>
    ${qs.length ? `<div class="wk-qs">${qs.map((q) => `<div class="wk-q" data-q="${q.id}">${q.author === me ? '<u data-rm title="Take my question back">remove</u>' : '<u data-rp title="Report this question">report</u>'}<b>@${esc(q.profiles?.username || 'member')}</b>${esc(q.body)}${q.picked ? '<i>Asked at the table</i>' : ''}</div>`).join('')}</div>` : ''}
    ${read ? `<div class="wk-read"><span>Read at the table</span>${esc(read.title)}${read.profiles?.username ? ' <b style="color:#8a8a8a;font-weight:600">@' + esc(read.profiles.username) + '</b>' : ''}</div>` : ''}
    <div class="wk-steps">
      <a href="index.html#feed"><b>By Sunday</b>Send a true story. The best one is read at the table. We ask you first.</a>
      <a href="seance.html">${up ? `<b>${esc(dayPT(up.premiere_at))}, ${esc(timePT(up.premiere_at))} Pacific</b>${esc(up.guest)} premieres. Watch it here with everyone else.` : '<b>Tuesday, 5 PM Pacific</b>The new sitting premieres. Watch it here with everyone else.'}</a>
      <a href="index.html#feed"><b>After</b>Say what you thought in the feed while it is fresh.</a>
    </div>
  </div>`;

  /* alerts row: only for a signed-in member on a device that can take alerts and has them off */
  const al = box.querySelector('.wk-al');
  const alCheck = () => {
    const P = window.HMPush;
    if (!P || !me || !al.isConnected) return;
    P.state().then((st) => { al.hidden = st !== 'off'; }).catch(() => {});
  };
  alCheck(); setTimeout(alCheck, 2500);
  al.querySelector('button').addEventListener('click', () => {
    const b = al.querySelector('button');
    b.disabled = true;
    window.HMPush.on().then(() => { al.hidden = true; toast('Alerts on. You will hear when a guest is named and when a sitting premieres.'); })
      .catch((e) => { b.disabled = false; toast(e && e.message === 'blocked' ? 'Alerts are blocked for Horror Meet in your phone settings.' : e && e.message === 'dismissed' ? 'No problem. Tap again whenever you want them.' : 'Could not turn alerts on. Try again.'); });
  });

  const input = box.querySelector('.wk-ask input');
  const btn = box.querySelector('.wk-ask button');
  const send = async () => {
    const body = input.value.trim();
    if (body.length < 5) return toast('Ask a real question first.');
    const { data } = await sb.auth.getSession();
    if (!data?.session) {
      /* keep the question, get them in, and it is waiting when they land back here */
      try { sessionStorage.setItem(DRAFT, body); } catch (_) {}
      location.href = 'join.html?ref=ask-guest';
      return;
    }
    btn.disabled = true;
    const { error } = await sb.from('guest_questions').insert({ author: data.session.user.id, body });
    btn.disabled = false;
    if (error) return toast(/row-level security/i.test(error.message) ? 'Three questions a week is the limit. Make them count.' : error.message);
    try { sessionStorage.removeItem(DRAFT); } catch (_) {}
    toast('Sent. If the hosts ask it, you will hear your name.');
    paintAll();
    window.dispatchEvent(new CustomEvent('hm-question-sent'));
  };
  btn.addEventListener('click', send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  /* 12/24/26: anyone signed in can report a question; it lands in the admin reports list */
  box.querySelectorAll('.wk-q u[data-rp]').forEach((x) => x.addEventListener('click', async () => {
    const { data } = await sb.auth.getSession();
    if (!data?.session) { location.href = 'join.html?ref=report'; return; }
    const reason = prompt('What is wrong with this question?');
    if (reason === null) return;
    const { error } = await sb.from('reports').insert({ target_type: 'question', target_id: Number(x.closest('.wk-q').dataset.q), reporter: data.session.user.id, reason: reason.slice(0, 500) });
    toast(error ? error.message : 'Reported. Thank you for keeping the walls.');
  }));
  box.querySelectorAll('.wk-q u[data-rm]').forEach((x) => x.addEventListener('click', async () => {
    const id = x.closest('.wk-q').dataset.q;
    const { error } = await sb.from('guest_questions').delete().eq('id', Number(id));
    if (error) return toast(error.message);
    toast('Question removed.');
    paintAll();
    window.dispatchEvent(new CustomEvent('hm-question-sent'));
  }));
}

function paintAll() { return Promise.all([...document.querySelectorAll('[data-hm-week]')].map((b) => paint(b).catch(() => {}))); }
/* 12/26/26: the "send in your questions" alert opens the app here (?ask=1) */
const fromAlert = /[?&]ask=1\b/.test(location.search);
paintAll().then(() => {
  if (!fromAlert) return;
  const go = () => {
    const wk = [...document.querySelectorAll('[data-hm-week] .wk')].find((x) => x.offsetParent !== null);
    if (!wk) return;
    wk.scrollIntoView({ block: 'start' });
    wk.classList.add('wk-hit');
    setTimeout(() => wk.classList.remove('wk-hit'), 4000);
  };
  go(); setTimeout(go, 900);
});
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') paintAll(); });
