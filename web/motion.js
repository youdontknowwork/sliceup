const EASE = 'cubic-bezier(.22, .8, .24, 1)';
const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SEL = '[aria-pressed="true"], [aria-selected="true"]';

function play(el, kf, opts) {
  const a = el.animate(kf, opts);
  a.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => { if (a.playState === 'paused') a.play(); }));
  return a;
}

function visible(e) { return !e.hidden && !e.dataset.ghost && e.offsetParent !== null; }

function flipChildren(box) {
  const snap = () => { const m = new Map(); for (const c of box.children) if (visible(c)) m.set(c, c.getBoundingClientRect()); return m; };
  let last = snap();
  const run = () => {
    const now = snap();
    if (!reduced()) for (const [c, r] of now) {
      const o = last.get(c);
      if (!o) { play(c, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); continue; }
      const dx = o.left - r.left, dy = o.top - r.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) play(c, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 300, easing: EASE });
    }
    last = now;
  };
  new MutationObserver(run).observe(box, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-pressed'] });
  window.addEventListener('resize', () => { last = snap(); });
}

function smoothHeight(el) {
  let shown = el.offsetHeight, anim = null;
  const run = () => {
    const from = anim ? el.getBoundingClientRect().height : shown;
    if (anim) { anim.cancel(); anim = null; }
    const to = el.offsetHeight;
    shown = to;
    if (reduced() || Math.abs(to - from) < 2 || !from || !to) return;
    const ov = el.style.overflow;
    el.style.overflow = 'hidden';
    anim = play(el, [{ height: `${from}px` }, { height: `${to}px` }], { duration: 320, easing: EASE });
    anim.onfinish = anim.oncancel = () => { el.style.overflow = ov; };
    anim.finished.then(() => { anim = null; }, () => {});
  };
  new MutationObserver(run).observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'class'] });
  new ResizeObserver(() => { if (!anim) shown = el.offsetHeight; }).observe(el);
}

function pathOf(e, root) {
  const p = [];
  while (e && e !== root) { p.push(Array.prototype.indexOf.call(e.parentNode.children, e)); e = e.parentNode; }
  return p.reverse().join('.');
}

function signature(box) {
  let s = '';
  const walk = (e, d) => { if (d > 2) return; for (const c of e.children) { s += `${c.tagName}.${c.className}|`; walk(c, d + 1); } };
  walk(box, 0);
  return s;
}

function morph(box) {
  const keyOf = c => `${c.tagName}.${c.className}.${c.textContent.slice(0, 80)}`;
  const keysOf = () => new Set([...box.children].map(keyOf));
  let sig = signature(box), sel = new Map(), keys = keysOf();
  const snapSel = () => {
    const m = new Map();
    for (const e of box.querySelectorAll(SEL)) { const cs = getComputedStyle(e); m.set(pathOf(e, box), { bg: cs.backgroundColor, color: cs.color, sh: cs.boxShadow }); }
    return m;
  };
  sel = snapSel();
  new MutationObserver(list => {
    if (!list.some(m => m.type === 'childList' && m.target === box)) { sel = snapSel(); keys = keysOf(); return; }
    const ns = signature(box), now = snapSel();
    if (!reduced()) {
      if (ns !== sig) {
        for (const c of box.children) if (visible(c) && !keys.has(keyOf(c))) play(c, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
      } else {
        for (const p of now.keys()) if (!sel.has(p)) {
          const e = box.querySelector(`:scope ${p.split('.').map(i => `> :nth-child(${+i + 1})`).join(' ')}`);
          if (!e) continue;
          if (e.matches('.chips.seg button, .seg2 button, .cr-steps button')) play(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: EASE, pseudoElement: '::before' });
          else play(e, [{ backgroundColor: 'transparent', boxShadow: 'none' }, {}], { duration: 240, easing: EASE });
        }
      }
    }
    sig = ns; sel = now; keys = keysOf();
  }).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected'] });
}

function fadeNew(box, keyed = false) {
  let seen = new Set([...box.children].map(c => c.textContent));
  new MutationObserver(() => {
    const now = new Set();
    for (const c of box.children) {
      now.add(c.textContent);
      if (!reduced() && visible(c) && !(keyed && seen.has(c.textContent)) && !c._faded) {
        c._faded = true;
        play(c, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
      }
    }
    seen = now;
  }).observe(box, { childList: true });
}

function softToggle(root, watch) {
  const rects = new WeakMap();
  const remember = () => { for (const e of root.querySelectorAll(watch)) if (visible(e)) rects.set(e, { r: e.getBoundingClientRect(), pos: getComputedStyle(e).position }); };
  remember();
  new MutationObserver(list => {
    if (reduced()) { remember(); return; }
    for (const m of list) {
      const e = m.target;
      if (m.attributeName !== 'hidden' || !e.matches || !e.matches(watch) || e.dataset.ghost) continue;
      if (!e.hidden && visible(e)) play(e, [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
      else if (e.hidden && rects.has(e)) {
        const { r, pos } = rects.get(e), par = e.parentNode;
        if (!par) continue;
        const pr = par.getBoundingClientRect(), pp = getComputedStyle(par).position;
        const g = e.cloneNode(true);
        g.removeAttribute('hidden'); g.removeAttribute('id');
        for (const x of g.querySelectorAll('[id]')) x.removeAttribute('id');
        g.dataset.ghost = '1'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
        g.style.pointerEvents = 'none';
        if (pos !== 'absolute' && pos !== 'fixed') {
          if (pp === 'static') continue;
          Object.assign(g.style, { position: 'absolute', margin: '0', left: `${r.left - pr.left}px`, top: `${r.top - pr.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        }
        par.insertBefore(g, e);
        play(g, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 220, easing: EASE, fill: 'forwards' }).onfinish = () => g.remove();
      }
    }
    remember();
  }).observe(root, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('resize', remember);
  setInterval(remember, 700);
}

export function startMotion() {
  const tools = document.querySelector('.tools');
  if (tools) flipChildren(tools);
  for (const a of document.querySelectorAll('aside')) smoothHeight(a);
  for (const b of document.querySelectorAll('.cr-body, .cr-top')) morph(b);
  const msgs = document.getElementById('messages');
  if (msgs) fadeNew(msgs, true);
  softToggle(document.querySelector('.app') || document.body, '.tools > *, .hud, #hud, #hint, .hintpill, .rasterbar, .cr-steps, .cr-info, #messages, #saveinfo, .msgs');
  for (const d of document.querySelectorAll('details')) d.addEventListener('toggle', () => {
    if (!d.open || reduced()) return;
    for (const c of d.children) if (c.tagName !== 'SUMMARY') play(c, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
  });
}
