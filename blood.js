/* kept out of app-core.js on purpose: a cached copy of that file must never break the sign-in page */
/* the blood curtain (12/23/26, Landon): after a sign-in, blood hangs off the top of the screen the way it
   does on The Séance thumbnails, then creeps down until the whole screen is red. Resolves when it is. */
export function bloodDrip() {
  return new Promise((resolve) => {
    try { sessionStorage.setItem('hm_blood', '1'); } catch (_) {}
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.getElementById('hmBlood')) return resolve();
    const W = window.innerWidth, H = window.innerHeight, TALL = H + 420, RED = '#c1121f';
    const el = document.createElement('div');
    el.id = 'hmBlood';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;overflow:hidden;pointer-events:all';
    const parts = [];
    let longest = 0;
    const add = (x, w, hang) => {
      const dur = 1150 + Math.random() * 750, delay = 520 + Math.random() * 280;
      longest = Math.max(longest, dur + delay);
      parts.push({ hang, dur, delay });
      return `<i style="position:absolute;top:0;left:${x.toFixed(1)}px;width:${w.toFixed(1)}px;height:${TALL}px;background:${RED};`
        + `border-radius:0 0 ${(w / 2).toFixed(1)}px ${(w / 2).toFixed(1)}px;transform:translateY(-100%);will-change:transform"></i>`;
    };
    let html = '';
    /* the band: wide columns side by side, each ending a little lower or higher than its neighbour */
    for (let x = -6; x < W + 6;) {
      const w = 22 + Math.random() * 34;
      html += add(x, w + 1, 16 + Math.random() * 26);
      x += w;
    }
    /* the drips: thin runs that hang well below the band and lead the way down */
    for (let x = 8 + Math.random() * 30; x < W - 8;) {
      const w = 7 + Math.random() * 9;
      html += add(x, w, 50 + Math.random() * Math.min(150, H * 0.2));
      x += w + 26 + Math.random() * 70;
    }
    el.innerHTML = html;
    document.body.appendChild(el);
    const bits = el.children;
    /* first the blood appears along the top edge and hangs there */
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (let i = 0; i < bits.length; i++) {
        bits[i].style.transition = `transform 420ms cubic-bezier(.2,.7,.3,1) ${Math.round(Math.random() * 120)}ms`;
        bits[i].style.transform = `translateY(calc(-100% + ${parts[i].hang.toFixed(0)}px))`;
      }
      /* then it creeps down, every run at its own speed, until the screen is red */
      setTimeout(() => {
        for (let i = 0; i < bits.length; i++) {
          bits[i].style.transition = `transform ${Math.round(parts[i].dur)}ms cubic-bezier(.5,.05,.8,.5) ${Math.round(parts[i].delay - 520)}ms`;
          bits[i].style.transform = 'translateY(0)';
        }
      }, 560);
      setTimeout(() => { el.style.background = RED; resolve(); }, 560 + longest - 520 + 80);
    }));
  });
}
