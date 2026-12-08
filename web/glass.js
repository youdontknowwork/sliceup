import { tr } from './i18n.js';

const SEL_VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const SEL_INDEX = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
const IN_VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
const CHEVRON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 4.6L6 2.2l2.5 2.4M3.5 7.4L6 9.8l2.5-2.4"/></svg>';
const CHECK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.3l2.4 2.4 4.8-5.2"/></svg>';

let openPop = null;

function closePop(focus = false) {
  if (!openPop) return;
  const { pop, btn, onDoc } = openPop;
  openPop = null;
  pop.style.pointerEvents = 'none';
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) pop.remove();
  else pop.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.98)' }], { duration: 150, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => pop.remove();
  btn.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', onDoc, true);
  window.removeEventListener('resize', onDoc);
  window.removeEventListener('blur', onDoc);
  if (focus) btn.focus();
}

function labelOf(sel) {
  if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label');
  const lab = sel.closest('label');
  return lab ? (lab.firstChild && lab.firstChild.nodeType === 3 ? lab.firstChild.textContent.trim() : lab.textContent.trim()) : '';
}

export function enhanceSelect(sel) {
  if (sel._glass || sel.multiple || sel.size > 1) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gsel';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  const v = document.createElement('span');
  btn.append(v);
  btn.insertAdjacentHTML('beforeend', CHEVRON);
  sel.classList.add('gs-native');
  sel.tabIndex = -1;
  sel.after(btn);
  const update = () => {
    const o = sel.options[sel.selectedIndex];
    v.textContent = o ? o.textContent : '';
    btn.disabled = sel.disabled;
    btn.hidden = sel.hidden;
    const name = labelOf(sel);
    btn.setAttribute('aria-label', name ? `${name}: ${v.textContent}` : v.textContent);
    if (sel.title) btn.title = sel.title;
  };
  sel._glass = { btn, update };
  Object.defineProperty(sel, 'value', { configurable: true, get() { return SEL_VALUE.get.call(this); }, set(x) { SEL_VALUE.set.call(this, x); update(); } });
  Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return SEL_INDEX.get.call(this); }, set(x) { SEL_INDEX.set.call(this, x); update(); } });
  new MutationObserver(update).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true });
  sel.addEventListener('change', update);
  btn.addEventListener('click', () => (openPop && openPop.sel === sel ? closePop() : open(sel)));
  btn.addEventListener('keydown', e => {
    if (openPop) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(sel); }
  });
  update();
}

function choose(sel, i) {
  if (i !== sel.selectedIndex) {
    SEL_INDEX.set.call(sel, i);
    sel._glass.update();
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function open(sel) {
  closePop();
  const { btn } = sel._glass;
  if (btn.disabled) return;
  const pop = document.createElement('div');
  pop.className = 'gpop glass';
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', labelOf(sel) || tr('Auswahl'));
  const items = [];
  let active = sel.selectedIndex;
  const mark = () => items.forEach(({ el, i }) => el.classList.toggle('active', i === active));
  const add = (o, parent) => {
    const i = o.index;
    const el = document.createElement('div');
    el.className = 'gopt';
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', String(i === sel.selectedIndex));
    if (o.disabled) el.setAttribute('aria-disabled', 'true');
    el.innerHTML = CHECK;
    const t = document.createElement('span');
    t.textContent = o.textContent;
    el.append(t);
    el.addEventListener('pointerenter', () => { active = i; mark(); });
    el.addEventListener('click', () => { if (o.disabled) return; choose(sel, i); closePop(true); });
    parent.append(el);
    items.push({ el, i, o });
  };
  for (const c of sel.children) {
    if (c.tagName === 'OPTGROUP') {
      const g = document.createElement('div');
      g.className = 'ggroup';
      g.textContent = c.label;
      pop.append(g);
      for (const o of c.children) add(o, pop);
    } else if (c.tagName === 'OPTION') add(c, pop);
  }
  document.body.append(pop);
  const r = btn.getBoundingClientRect();
  pop.style.minWidth = `${Math.max(96, r.width)}px`;
  const h = pop.offsetHeight, w = pop.offsetWidth;
  const below = window.innerHeight - r.bottom - 10, above = r.top - 10;
  const up = h > below && above > below;
  pop.classList.toggle('up', up);
  pop.style.maxHeight = `${Math.max(120, Math.min(480, up ? above : below))}px`;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
  pop.style.top = up ? `${Math.max(8, r.top - Math.min(h, above) - 6)}px` : `${r.bottom + 6}px`;
  mark();
  const cur = items.find(x => x.i === active);
  if (cur) cur.el.scrollIntoView({ block: 'nearest' });
  const onDoc = e => { if (e.type !== 'pointerdown' || (!pop.contains(e.target) && !btn.contains(e.target))) closePop(); };
  document.addEventListener('pointerdown', onDoc, true);
  window.addEventListener('resize', onDoc);
  window.addEventListener('blur', onDoc);
  btn.setAttribute('aria-expanded', 'true');
  openPop = { pop, btn, sel, onDoc, key: e => {
    const enabled = items.filter(x => !x.o.disabled);
    const k = enabled.findIndex(x => x.i === active);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      const n = enabled[Math.max(0, Math.min(enabled.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))] || enabled[0];
      if (n) { active = n.i; mark(); n.el.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (active >= 0) choose(sel, active); closePop(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); }
    else if (e.key === 'Tab') closePop();
  } };
}

document.addEventListener('keydown', e => { if (openPop) openPop.key(e); }, true);
document.addEventListener('scroll', e => { if (openPop && !openPop.pop.contains(e.target)) closePop(); }, true);

export function fillRange(inp) {
  const min = +inp.min || 0, max = inp.max === '' ? 100 : +inp.max, val = +IN_VALUE.get.call(inp);
  inp.style.setProperty('--p', `${max > min ? ((val - min) / (max - min)) * 100 : 0}%`);
}
function enhanceRange(inp) {
  if (inp._glass) return;
  inp._glass = true;
  Object.defineProperty(inp, 'value', { configurable: true, get() { return IN_VALUE.get.call(this); }, set(x) { IN_VALUE.set.call(this, x); fillRange(this); } });
  new MutationObserver(() => fillRange(inp)).observe(inp, { attributes: true, attributeFilter: ['min', 'max', 'value'] });
  fillRange(inp);
}
document.addEventListener('input', e => { if (e.target.type === 'range') fillRange(e.target); }, true);

function scan(root) {
  if (root.tagName === 'SELECT') enhanceSelect(root);
  else if (root.tagName === 'INPUT' && root.type === 'range') enhanceRange(root);
  if (root.querySelectorAll) {
    root.querySelectorAll('select').forEach(enhanceSelect);
    root.querySelectorAll('input[type=range]').forEach(enhanceRange);
  }
}

export function startGlass() {
  scan(document.body);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); })
    .observe(document.body, { childList: true, subtree: true });
}
