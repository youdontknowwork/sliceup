import { previewSurface, vortexOffset, lockInfo } from './src/models/spiral-vase.js';
import { patternValue, PATTERN_NAMES, profileFunction, TAN_MIN, TAN_MAX, packGrid } from './src/surface.js';
import { BodyView, Handles, rayPlane, silhouetteU, renderThumb } from './preview.js';
import {
  MODE_CARDS, cardOf, MODE_STEPS, VORTEX_MOTION_LABEL, STRAND_MODES, PATTERN_LABEL, SEEDED, WAVY, PROFILE_PRESETS,
  profileFromPreset, maxRadius, designShape, designToJob, spiralParams, History, packDesign, unpackDesign, swellAutoAmp,
  TEMPLATES, randomDesign, NEW_ID, blankDesign, BLANK_NAME, STRAND_SHAPE_LIMIT, modeAllowed, modeFor, patternDepthMax, patternDepthFor, waveRow, waveRowLocked, wavePasses, wavePassesFree,
  SOCKETS, WALL_FOOT, holeFits, holeFor, growFloorForHole, footFor, scaleProfile, pointAngle, pointLength, setAngle, ANGLE_MAX, lampParams,
  MODE_VALS, FLOOR_LAYERS, SPOKES_MAX, LOCK_MIN_HEIGHT, DECAL_MAX, cleanAdv, lockAllowed, SPECIALS, specialJob
} from './design.js';
import { lampFit, FOOT_RANGE } from './src/lamp-parts.js';
import { tr, tk, tMsg } from './i18n.js';

const TAU = Math.PI * 2;
const FINE_PATTERNS = new Set(['knit', 'weave', 'scales', 'bark', 'hammered', 'fuzzy', 'voronoi', 'cluster', 'guilloche']);
const STORE = 'sliceup.creator', STORE_UI = 'sliceup.creatorUi', STORE_FORMEN = 'sliceup.formen';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
};
function el(tag, attrs = {}, kids = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(kids)) if (c != null && c !== false) e.append(c);
  return e;
}
const svg = (vb, body, cls = '') => `<svg viewBox="${vb}" class="${cls}" aria-hidden="true">${body}</svg>`;

const TEXT_PX = 56, IMG_PX = 128;
function textGrid(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = `700 ${TEXT_PX}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  g.font = font;
  const pad = Math.round(TEXT_PX * 0.12);
  const w = Math.max(2, Math.min(1200, Math.ceil(g.measureText(text).width) + 2 * pad)), h = Math.round(TEXT_PX * 1.25);
  c.width = w; c.height = h;
  g.font = font; g.textBaseline = 'middle'; g.fillStyle = '#000';
  g.fillText(text, pad, h / 2);
  const a = g.getImageData(0, 0, w, h).data, vals = new Float32Array(w * h);
  for (let i = 0; i < vals.length; i++) vals[i] = a[4 * i + 3] / 255;
  return { w, h, ...packGrid(w, h, vals) };
}
function imageGrid(img) {
  const k = IMG_PX / Math.max(img.naturalWidth, img.naturalHeight);
  const w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  const a = g.getImageData(0, 0, w, h).data, vals = new Float32Array(w * h);
  for (let i = 0; i < vals.length; i++) {
    const lum = (0.299 * a[4 * i] + 0.587 * a[4 * i + 1] + 0.114 * a[4 * i + 2]) / 255;
    vals[i] = (1 - lum) * a[4 * i + 3] / 255;
  }
  return { w, h, ...packGrid(w, h, vals) };
}

const STEPS = [
  ['form', tk('Form'), svg('0 0 24 24', '<path d="M9 3h6M10 3c0 3-4 5-4 10s2.5 8 6 8 6-3 6-8-4-7-4-10"/>')],
  ['oberflaeche', tk('Oberfläche'), svg('0 0 24 24', '<path d="M3 6c2.2-2.4 4.4 2.4 6.6 0s4.4-2.4 6.6 0 2.6 1.4 4.8 0M3 12c2.2-2.4 4.4 2.4 6.6 0s4.4-2.4 6.6 0 2.6 1.4 4.8 0M3 18c2.2-2.4 4.4 2.4 6.6 0s4.4-2.4 6.6 0 2.6 1.4 4.8 0"/>')],
  ['druckart', tk('Druckart'), svg('0 0 24 24', '<path d="M8 2.5h8l-2 5h-4z"/><path d="M12 7.5v3"/><path d="M3.5 14.5q4.25-3 8.5 0t8.5 0M3.5 19.5q4.25-3 8.5 0t8.5 0"/>')],
  ['boden', tk('Boden'), svg('0 0 24 24', '<ellipse cx="12" cy="14" rx="8.5" ry="3.6"/><path d="M3.5 14v2.6c0 2 3.8 3.6 8.5 3.6s8.5-1.6 8.5-3.6V14"/><path d="M12 4v6M9.5 7.5L12 10l2.5-2.5"/>')]
];
const SHAPES = [
  ['round', tk('Rund'), '<circle cx="20" cy="20" r="13"/>'],
  ['polygon', tk('Vieleck'), '<path d="M20 7l11.3 6.5v13L20 33 8.7 26.5v-13z"/>'],
  ['flower', tk('Blume'), '<path d="M20 6c3 0 4 4 4.5 5.5 1.5-.8 5.5-2.5 7 0s-1.5 5.5-3 6.5c1.5 1 4.5 4 3 6.5s-5.5.8-7 0C24 26 23 34 20 34s-4-8-4.5-9.5c-1.5.8-5.5 2.5-7 0s1.5-5.5 3-6.5c-1.5-1-4.5-4-3-6.5s5.5-.8 7 0C16 10 17 6 20 6z"/>'],
  ['star', tk('Stern'), '<path d="M20 5l4.1 9.3 10.1.9-7.6 6.7 2.3 9.9L20 26.6l-8.9 5.2 2.3-9.9-7.6-6.7 10.1-.9z"/>'],
  ['custom', tk('Eigene'), '<path d="M9 22c-2-7 4-14 11-13s12 6 10 12-6 3-8 7-11 2-13-6z"/><path d="M27 31l6-6" stroke-width="2.4"/>']
];
const MODE_INFO = {
  smooth: ['Still', tk('Glatte Wand, Muster als Relief'), '<path d="M6 30h48M6 23.5h48M6 17h48M6 10.5h48"/>'],
  swell: ['Sinus', tk('Lagen wogen und wechseln die Dicke'), '<path d="M6 31q6-4 12 0t12 0 12 0 12 0M6 24q6-7 12 0t12 0 12 0 12 0M6 15q6-9 12 0t12 0 12 0 12 0"/>'],
  vortex: ['Vortex', tk('Schlaufen, Zopf, Gewebe'), '<path d="M6 20c3-9 7 9 10 0s7 9 10 0 7 9 10 0 7 9 10 0 5 6 8 0"/>'],
  wave: ['Wave', tk('Offenes Netz aus freien Strängen'), '<path d="M6 30l8-8 8 8 8-8 8 8 8-8 8 8M6 14l8 8 8-8 8 8 8-8 8 8 8-8"/>'],
  mesh: ['Wave', tk('eckig'), ''], lace: ['Wave', tk('rund'), '']
};
const FLOORS = [
  ['solid', tk('Voll'), tk('mit Boden'), '<ellipse cx="20" cy="15" rx="15" ry="6" class="fill"/>'],
  ['lamp', tk('Loch'), tk('für die Fassung'), '<path class="fill" fill-rule="evenodd" d="M5 15a15 6 0 1 0 30 0a15 6 0 1 0-30 0zM14 15a6 2.4 0 1 0 12 0a6 2.4 0 1 0-12 0z"/>'],
  ['none', tk('Offen'), tk('nur die Wand'), '<ellipse cx="20" cy="15" rx="15" ry="6"/>']
];
const SWATCH_COLORS = ['#4f8cf0', '#2b3a55', '#e9edf3', '#d9534f', '#e36f9a', '#f2b544', '#4aa56a', '#2f9d8f', '#9b6be0', '#c98b4a'];
export { SWATCH_COLORS };

function slider({ label, value, min, max, step, unit = '', fmt, on, title, disabled, scale = 1 }) {
  const num = v => +(v * scale).toFixed(step * scale < 1 ? 2 : 0);
  const show = v => (fmt ? fmt(v) : `${num(v)}${unit ? ' ' + unit : ''}`);
  const clamp = v => Math.min(max, Math.max(min, v));
  const snap = v => clamp(+(min + Math.round((v - min) / step) * step).toFixed(6));
  let val = clamp(+value), input = null, grab = null, keyed = false;
  const pill = el('span', { class: 'sv', role: 'slider', tabindex: disabled ? null : '0', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max });
  const track = el('span', { class: 'st' }, [pill]);
  const row = el('div', { class: 'fs', title, 'aria-disabled': disabled ? 'true' : null }, [el('span', { text: label }), track]);
  const paint = () => {
    track.style.setProperty('--f', max > min ? (val - min) / (max - min) : 0);
    pill.setAttribute('aria-valuenow', val);
    pill.setAttribute('aria-valuetext', show(val));
    if (!input) pill.textContent = show(val);
  };
  const move = v => { if (v === val) return false; val = v; paint(); on(val, false); return true; };
  const edit = first => {
    if (input || disabled) return;
    const box = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': label });
    box.value = first ?? String(num(val));
    box.style.width = `${Math.max(34, pill.offsetWidth - 18)}px`;
    input = box;
    pill.textContent = '';
    pill.append(box);
    pill.classList.add('ed');
    box.focus();
    if (first == null) box.select();
    let done = false;
    const close = ok => {
      if (done) return;
      done = true;
      const typed = parseFloat(box.value.replace(',', '.')) / scale;
      input = null;
      pill.classList.remove('ed');
      const next = ok && Number.isFinite(typed) ? clamp(step >= 1 ? Math.round(typed) : +typed.toFixed(4)) : val;
      paint();
      if (move(next)) on(val, true);
    };
    box.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { close(true); pill.focus({ preventScroll: true }); }
      else if (e.key === 'Escape') { close(false); pill.focus({ preventScroll: true }); }
    });
    box.addEventListener('blur', () => close(true));
  };
  const at = (x, off) => {
    const r = track.getBoundingClientRect(), w = pill.offsetWidth;
    return snap(min + Math.min(1, Math.max(0, (x - off - r.left - w / 2) / Math.max(1, r.width - w))) * (max - min));
  };
  track.addEventListener('pointerdown', e => {
    if (disabled || input || e.button) return;
    const r = pill.getBoundingClientRect(), onPill = e.clientX >= r.left && e.clientX <= r.right;
    grab = { x: e.clientX, off: onPill ? e.clientX - (r.left + r.width / 2) : 0, onPill, moved: false, start: val };
    track.setPointerCapture(e.pointerId);
  });
  track.addEventListener('pointermove', e => {
    if (!grab) return;
    if (!grab.moved && Math.abs(e.clientX - grab.x) < 4) return;
    grab.moved = true;
    row.classList.add('drag');
    move(at(e.clientX, grab.off));
  });
  const release = (e, tap) => {
    if (!grab) return;
    const g = grab;
    grab = null;
    row.classList.remove('drag');
    if (tap && !g.moved) {
      if (g.onPill) { edit(); return; }
      move(at(e.clientX, 0));
    }
    if (val !== g.start) on(val, true);
  };
  track.addEventListener('pointerup', e => release(e, true));
  track.addEventListener('pointercancel', e => release(e, false));
  pill.addEventListener('keydown', e => {
    if (input || disabled) return;
    const big = Math.max(step, (max - min) / 10);
    const to = { ArrowRight: val + step, ArrowUp: val + step, ArrowLeft: val - step, ArrowDown: val - step, PageUp: val + big, PageDown: val - big, Home: min, End: max }[e.key];
    if (to != null) { e.preventDefault(); e.stopPropagation(); if (move(snap(to))) keyed = true; }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); edit(); }
    else if (/^[0-9.,-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); edit(e.key); }
  });
  const settle = () => { if (keyed) { keyed = false; on(val, true); } };
  pill.addEventListener('keyup', settle);
  pill.addEventListener('blur', settle);
  row.set = v => { val = clamp(+v); paint(); };
  paint();
  return row;
}
function chips(items, value, on, cls = 'chips') {
  const row = el('div', { class: cls, role: 'group' });
  for (const [v, label, title] of items) {
    const b = el('button', { type: 'button', 'aria-pressed': String(v === value), text: label, title });
    b.addEventListener('click', () => { for (const x of row.children) x.setAttribute('aria-pressed', String(x === b)); on(v); });
    row.append(b);
  }
  return row;
}
function toggle(label, checked, on, title) {
  const inp = el('input', { type: 'checkbox' });
  inp.checked = !!checked;
  inp.addEventListener('change', () => on(inp.checked));
  return el('label', { class: 'fcheck', title }, [inp, el('span', { text: label })]);
}
function cards(items, value, on, cls = 'cards') {
  const row = el('div', { class: cls });
  for (const it of items) {
    const soft = it.off && it.onOff;
    const b = el('button', { type: 'button', class: 'card', 'aria-pressed': String(it.key === value), title: it.off ? it.offTitle || tr('Nur mit Düse 0.4') : it.sub || it.title, disabled: !!it.off && !soft },
      [el('span', { class: 'ci', html: it.icon }), el('strong', { text: it.title }), it.sub ? el('small', { text: it.sub }) : null]);
    if (soft) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => { if (soft) { it.onOff(); return; } for (const x of row.children) x.setAttribute('aria-pressed', String(x === b)); on(it.key); });
    row.append(b);
  }
  return row;
}
const hint = text => el('p', { class: 'hint', text });
const PATTERN_HINT = {
  none: tk('ohne Relief'), sine: tk('senkrecht'), ripples: tk('waagrecht'), hwaves: tk('Zickzack quer'), vwaves: tk('Zickzack längs'), diamonds: tk('Rautengitter'),
  bumps: tk('runde Noppen'), bubbles: tk('zufällig verteilt'), hexagon: tk('Sechsecke'), triangle: tk('Dreiecksgitter'), voronoi: tk('Zellen, zufällig'), rings: tk('Kreise'),
  guilloche: tk('Schrägwellen'), pleats: tk('scharfe Kanten'), hammered: tk('Hammerschlag'), fuzzy: tk('raue Haut'), sunflower: tk('Spiralpunkte'), cluster: tk('Kugeln, zufällig'),
  grooves: tk('tiefe Nuten'), pyramids: tk('Spitzen'), puffy: tk('gepolstert'), scales: tk('Fischschuppen'), knit: tk('Maschen'), weave: tk('Korbgeflecht'), bark: tk('Holz, zufällig')
};
function shapeIcon(profile) {
  const f = profileFunction(profile), N = 24, cx = 16, W = 11, y0 = 35, y1 = 6;
  const R = [], L = [];
  for (let i = 0; i <= N; i++) { const t = i / N, r = W * f(t), y = y0 - (y0 - y1) * t; R.push(`${(cx + r).toFixed(2)} ${y.toFixed(2)}`); L.unshift(`${(cx - r).toFixed(2)} ${y.toFixed(2)}`); }
  const rt = W * f(1), rb = W * f(0);
  return svg('0 0 32 40', `<path class="body" d="M${R.join('L')}L${L.join('L')}Z"/><ellipse class="base" cx="${cx}" cy="${y0}" rx="${rb.toFixed(2)}" ry="1.6"/><ellipse class="rim" cx="${cx}" cy="${y1}" rx="${rt.toFixed(2)}" ry="1.9"/>`);
}
const sub = (text, extra) => el('h3', { class: 'fh' }, [el('span', { text }), extra || null]);

const swatchCache = new Map();
function swatch(name, wave, seed, color) {
  const col = hex(color) ? color : css('--blue');
  const key = `${name}|${wave}|${seed}|${col}`;
  if (swatchCache.has(key)) return swatchCache.get(key);
  const S = 88, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  const o = { N: 2, period: 1 / 2, wave, seed, index: 0 };
  const hgt = new Float32Array((S + 1) * (S + 1));
  for (let y = 0; y <= S; y++) for (let x = 0; x <= S; x++) {
    o.index = x * 31 + y * 17;
    hgt[y * (S + 1) + x] = name === 'none' ? 0 : patternValue(name, x / S, (S - y) / S, o);
  }
  const base = hex(col), L = [-0.5, -0.62, 0.6], ln = Math.hypot(...L), H = [L[0] / ln, L[1] / ln, L[2] / ln + 1], hn = Math.hypot(...H);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const h0 = hgt[y * (S + 1) + x];
    const hx = (hgt[y * (S + 1) + x + 1] - h0) * 9, hy = (hgt[(y + 1) * (S + 1) + x] - h0) * 9;
    const nl = Math.hypot(hx, hy, 1), nx = -hx / nl, ny = -hy / nl, nz = 1 / nl;
    const dif = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ln);
    const spec = Math.pow(Math.max(0, (nx * H[0] + ny * H[1] + nz * H[2]) / hn), 40);
    const ao = 0.82 + 0.18 * h0;
    const i = (y * S + x) * 4;
    for (let k = 0; k < 3; k++) img.data[i + k] = clamp(base[k] * (0.42 + 0.8 * dif) * ao + 255 * 0.4 * spec, 0, 255);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const url = c.toDataURL();
  swatchCache.set(key, url);
  return url;
}
function hex(c) {
  const m = String(c).match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const n = String(c).match(/\d+(\.\d+)?/g);
  return n ? n.slice(0, 3).map(Number) : [80, 130, 230];
}
function simplify(pts, eps, max = Infinity) {
  if (pts.length < 3) return pts;
  const dev = (i0, i1) => {
    const a = pts[i0], b = pts[i1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let idx = -1, dmax = 0;
    for (let i = i0 + 1; i < i1; i++) {
      const p = pts[i];
      const d = Math.abs((b[1] - a[1]) * p[0] - (b[0] - a[0]) * p[1] + b[0] * a[1] - b[1] * a[0]) / L;
      if (d > dmax) { dmax = d; idx = i; }
    }
    return { i0, i1, idx, dmax };
  };
  const keep = [0, pts.length - 1], segs = [dev(0, pts.length - 1)];
  while (keep.length < max) {
    let k = -1;
    segs.forEach((g, i) => { if (g.dmax > eps && (k < 0 || g.dmax > segs[k].dmax)) k = i; });
    if (k < 0) break;
    const g = segs[k];
    keep.push(g.idx);
    segs.splice(k, 1, dev(g.i0, g.idx), dev(g.idx, g.i1));
  }
  return keep.sort((a, b) => a - b).map(i => pts[i]);
}
const canvasPos = (c, e, r = c.getBoundingClientRect()) => { return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height }; };

let lampCache = null;
function lampFitFor(D, nozzle) {
  const { params, strand } = lampParams(D, nozzle);
  const key = JSON.stringify([params, strand, nozzle]);
  if (lampCache && lampCache.key === key) return lampCache.fit;
  let fit = null;
  try { fit = lampFit(params, { nozzle }, { strand }); } catch { fit = null; }
  if (fit) fit.key = key;
  lampCache = { key, fit };
  return fit;
}
export function lampDiffuserHeight(D, fit) {
  return D.lampDiffuserHeight > 0 ? Math.min(fit.diffMax, D.lampDiffuserHeight) : fit.diffDefault;
}
function lampSvg(fit, footH, diffH) {
  const W = 2 * Math.max(...fit.side.map(s => Math.max(s[1], s[2]))), H = fit.H + footH;
  const sc = Math.min(100 / W, 112 / H), cx = 56, top = 4 + (112 - H * sc) / 2, y = z => top + (fit.H - z) * sc, f = v => v.toFixed(1);
  const shade = [...fit.side.map(([z, r]) => `${f(cx + r * sc)},${f(y(z))}`), ...fit.side.slice().reverse().map(([z, , l]) => `${f(cx - l * sc)},${f(y(z))}`)].join(' ');
  let out = `<polygon class="ls" points="${shade}"/>`;
  if (footH) {
    const r = fit.cAt(0) * sc, l = fit.cAt(0.5) * sc, y0 = y(0), y1 = y(-footH), nr = 5.5 * sc, nh = 8 * sc;
    out += `<path class="lf" d="M${f(cx - l)} ${f(y0)}H${f(cx + r)}V${f(y1)}H${f(cx + nr)}V${f(y1 - nh + nr)}A${f(nr)} ${f(nr)} 0 0 0 ${f(cx - nr)} ${f(y1 - nh + nr)}V${f(y1)}H${f(cx - l)}Z"/>`;
  }
  if (diffH) {
    const r = fit.k * fit.cAt(0) * sc, l = fit.k * fit.cAt(0.5) * sc;
    out += `<rect class="ld" x="${f(cx - l)}" y="${f(y(fit.floorT + diffH))}" width="${f(l + r)}" height="${f(diffH * sc)}"/>`;
  }
  out += `<line class="lh" x1="${f(cx - fit.holeR * sc)}" y1="${f(y(0))}" x2="${f(cx + fit.holeR * sc)}" y2="${f(y(0))}"/>`;
  const R = Math.max(...Array.from({ length: 180 }, (_, i) => fit.cAt(i / 180))), ts = 52 / R, tx = 172, ty = 60;
  const ring = (rf, n = 180) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, r = rf(i / n) * ts; return `${f(tx + r * Math.cos(a))},${f(ty - r * Math.sin(a))}`; }).join(' ');
  out += `<polygon class="${footH ? 'lf' : 'ls'}" points="${ring(u => fit.cAt(u))}"/>`;
  out += `<polygon class="ln" points="${ring(u => fit.narrow[Math.round(u * fit.narrow.length) % fit.narrow.length])}"/>`;
  if (diffH) out += `<polygon class="ld" points="${ring(u => fit.k * fit.cAt(u))}"/>`;
  out += `<circle class="lh" cx="${tx}" cy="${ty}" r="${f(fit.holeR * ts)}"/>`;
  if (footH) { const a = fit.notchU * TAU, r = fit.cAt(fit.notchU) * ts; out += `<circle class="lk" cx="${f(tx + r * Math.cos(a))}" cy="${f(ty - r * Math.sin(a))}" r="3"/>`; }
  return `<svg viewBox="0 0 230 120" role="img" aria-label="${tr('Vorschau Schirm mit Fuss und Diffusor')}">${out}</svg>`;
}

export function createCreator({ panel, viewer, hintEl, onJob, getCtx, getBed, saveFile, openFile, onPick = null, onWave = null, rasterEl = null }) {
  const body = new BodyView(viewer);
  const profH = new Handles(viewer, { color: 0x2563d9 });
  const cageH = new Handles(viewer, { color: 0x2fb4e3, size: 0.85 });
  let lastD = null;
  const loaded = store.get(STORE, null);
  try { lastD = loaded ? unpackDesign(loaded) : null; } catch { lastD = null; }
  const sig = d => JSON.stringify([d.autoName || d.name, d.height, d.profile, d.outline, d.custom, d.cage, d.pattern, d.mode, d.floor]);
  const blank = () => Object.assign(blankDesign(), { name: tr(BLANK_NAME), autoName: BLANK_NAME });
  let D = blank();
  if (lastD && sig(lastD) === sig(D)) lastD = null;
  const hist = new History(D);
  const ui = Object.assign({ step: 'form', cageEdit: false, drawProfile: false, sym: 6, mirror: true, gallery: false, overhang: true }, store.get(STORE_UI, {}));
  ui.gallery = false; ui.newView = false;
  delete ui.cageRow; delete ui.cageV3;
  ui.step = 'form';
  if (!['seite', 'grundriss'].includes(ui.formSub)) ui.formSub = 'seite';
  let active = false, view = 'form', sf = null, shape = null, shapeKey = '', previewErr = null, fitted = false, fitOrig = null, fitNote = null;
  let jobTimer = 0, saveTimer = 0, rafPending = 0, liveWanted = false;
  let drag = null, uSil = 0, handlesDirty = true, lastCam = '', holdInfo = false, selPt = -1, bigWrap = null;
  const live = {};
  const painters = {};
  const openMore = new Set();
  let special = null;

  const clone = d => unpackDesign(packDesign(d));

  function getShape() {
    const k = JSON.stringify([D.profile, D.height, D.outline, D.custom, D.sides, D.rounding, D.petals, D.petalDepth, D.petalRound, D.aspect, D.outlineRotate, D.outlineBottom, D.outlineTop, D.twist, D.cage]);
    if (k !== shapeKey || !shape) { shape = designShape(D); shapeKey = k; }
    return shape;
  }
  function changed(final = true) {
    handlesDirty = true;
    if (final) { fitOrig = null; fitNote = null; }
    schedulePreview(!final);
    for (const f of Object.values(painters)) f();
    if (final) {
      if (hist.commit(D)) updateUndo();
      clearTimeout(jobTimer);
      jobTimer = setTimeout(() => onJob(), 200);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => store.set(STORE, packDesign(D)), 600);
    }
  }
  const saveUi = () => store.set(STORE_UI, { ...ui, gallery: false, newView: false });

  function schedulePreview(liveMode) {
    liveWanted = liveMode;
    if (rafPending) return;
    rafPending = requestAnimationFrame(() => { rafPending = 0; updatePreview(liveWanted); });
  }

  function previewRes(liveMode) {
    const mode = modeFor(D.mode, getCtx().nozzle);
    const k = D.outline === 'polygon' ? Math.round(D.sides) : D.outline === 'flower' || D.outline === 'star' ? Math.round(D.petals) : 0;
    let cols = D.outline === 'round' ? 256 : 384;
    let per = 0.6;
    if (!STRAND_MODES.has(mode)) {
      if (D.pattern !== 'none') {
        const fine = FINE_PATTERNS.has(D.pattern) ? 20 : 12;
        cols = clamp(Math.round(D.patternCount * fine), cols, 720);
        per = FINE_PATTERNS.has(D.pattern) ? 0.3 : 0.4;
        if (!liveMode) cols = clamp(Math.round(TAU * maxRadius(D) / 0.6), cols, 600);
      }
      if (mode === 'vortex') cols = Math.max(cols, 384);
    }
    let rows = clamp(Math.round(D.height / per), 60, 520);
    if (liveMode) { cols = Math.round(cols * 0.5); rows = Math.round(rows * 0.5); }
    if (k >= 2) cols = Math.max(2 * k, Math.round(cols / (2 * k)) * 2 * k);
    cols += cols % 2;
    return { cols, rows, follow: true, align: k >= 2 ? k : 0 };
  }

  function lookOf() {
    const n = getCtx().nozzle || 0.4, mode = modeFor(D.mode, n);
    if (STRAND_MODES.has(mode)) {
      const g = n > 0.85 ? n / 0.8 : 1;
      const sp = (n < 0.6 ? 7 : mode === 'mesh' ? 9 : 10) * g, rh = waveRow(D, mode, n) ?? (mode === 'mesh' ? 1.2 : n < 0.6 ? 0.9 : 1) * g;
      const circ = Math.PI * (sf ? sf.width : 2 * maxRadius(D));
      return { lattice: mode, cells: Math.max(6, Math.round(circ / sp)), rowH: rh, strand: 1.1 * n };
    }
    return {};
  }

  function updatePreview(liveMode = false) {
    const ctx = getCtx();
    if (!ctx.center) return;
    if (!liveMode && sf) viewer.crossfade();
    try {
      sf = previewSurface(spiralParams(D, { nozzle: ctx.nozzle }), ctx, previewRes(liveMode));
      previewErr = null;
      if (!liveMode) fitted = false;
      if (!liveMode && fitToBed()) sf = previewSurface(spiralParams(D, { nozzle: ctx.nozzle }), ctx, previewRes(false));
    } catch (e) {
      previewErr = e.message;
      showInfo();
      return;
    }
    body.setSurface(sf, lookOf());
    body.setFilament(D.color);
    handlesDirty = true;
    if (painters.sizes) painters.sizes();
    showInfo();
    viewer.request();
  }

  function fitToBed() {
    const bed = getBed && getBed();
    if (!bed || !sf) return false;
    const fr = Math.min(1, bed.width / Math.max(1, sf.width)), fz = Math.min(1, bed.height / Math.max(1, D.height));
    if (fr > 0.999 && fz > 0.999) return false;
    if (!fitOrig) fitOrig = { profile: D.profile.map(p => [...p]), height: D.height, w: Math.round(sf.width), h: Math.round(D.height) };
    D.profile = scaleProfile(D.profile, fr > 0.999 ? 1 : fr, fz > 0.999 ? 1 : fz);
    D.height = D.profile[D.profile.length - 1][1];
    fitNote = { name: bed.name || '', w: fitOrig.w, h: fitOrig.h };
    shape = null; fitted = true; handlesDirty = true;
    hist.commit(D); updateUndo();
    store.set(STORE, packDesign(D));
    if (painters.sizes) painters.sizes();
    return true;
  }

  function showInfo() {
    const box = live.infoEl;
    if (!box || holdInfo) return;
    box.innerHTML = '';
    if (previewErr) { box.append(el('span', { class: 'tag err', text: tMsg(previewErr.replace(/^Spiralvase: /, '')) })); return; }
    if (!sf) return;
    const W = sf.cols + 1;
    let mo = 0, bad = 0, n = 0;
    for (let j = 0; j <= sf.rows; j++) {
      if (sf.pos[(j * W) * 3 + 2] < sf.zTop + 1.5) continue;
      for (let i = 0; i < sf.cols; i += 2) { const v = sf.over[j * W + i]; n++; if (v > mo) mo = v; if (v > sf.limit + 3) bad++; }
    }
    const lim = sf.limit;
    const strand = STRAND_MODES.has(D.mode);
    const ang = Math.round(mo);
    const knit = D.mode === 'vortex';
    const cls = strand ? (ang > 55 ? 'warn' : 'ok') : knit ? (ang > 72 ? 'warn' : 'ok') : ang > lim + 6 ? (bad / Math.max(1, n) > 0.002 ? 'err' : 'warn') : ang > lim + 1 ? 'warn' : 'ok';
    if (cls !== 'ok') box.append(el('span', { class: `tag ${cls}`, title: tr('Grösste Neigung der Wand gegen die Senkrechte. Rot im Modell = steiler als der Überhangschutz.'), text: tr('zu steil: {a}°', { a: ang }) }));
    if (fitNote) box.append(el('span', { class: 'tag warn', title: tr('Die Form war grösser als der Drucker und wurde verkleinert. Mit einem grösseren Drucker kommt die alte Grösse zurück, solange du die Form nicht änderst.'), text: tr('an Drucker angepasst, vorher {w} × {h} mm', { w: fitNote.w, h: fitNote.h }) }));
  }

  function updateUndo() {
    if (!live.undoBtn) return;
    live.undoBtn.disabled = !hist.undo.length;
    live.redoBtn.disabled = !hist.redo.length;
  }
  function applyDesign(nd, { frame = false, resetHistory = false } = {}) {
    D = nd;
    shape = null; fitted = false; fitOrig = null; fitNote = null; selPt = -1;
    if (resetHistory) hist.reset(D); else hist.commit(D);
    render();
    updatePreview(false);
    if (frame) frameBody();
    clearTimeout(jobTimer);
    jobTimer = setTimeout(() => onJob(), 200);
    store.set(STORE, packDesign(D));
  }
  function undo() { const d = hist.back(D); if (d) { D = d; fitOrig = null; fitNote = null; shape = null; render(); updatePreview(false); updateUndo(); clearTimeout(jobTimer); jobTimer = setTimeout(() => onJob(), 300); store.set(STORE, packDesign(D)); } }
  function redo() { const d = hist.forward(); if (d) { D = d; fitOrig = null; fitNote = null; shape = null; render(); updatePreview(false); updateUndo(); clearTimeout(jobTimer); jobTimer = setTimeout(() => onJob(), 300); store.set(STORE, packDesign(D)); } }
  window.addEventListener('resize', () => { if (bigWrap && bigWrap.fit) bigWrap.fit(); });
  window.addEventListener('keydown', e => {
    if (!active) return;
    const t = e.target;
    const typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(t.type)));
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
    else if (e.key === 'Escape' && bigWrap && bigWrap.setBig) bigWrap.setBig(false);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && profH.hot >= 0 && tool() === 'profile') { e.preventDefault(); removePoint(profH.hot); }
  });

  const top = el('div', { class: 'cr-top' });
  const steps = el('div', { class: 'cr-steps', role: 'tablist', 'aria-label': tr('Schritte') });
  const info = el('div', { class: 'cr-info', 'aria-live': 'polite' });
  const content = el('div', { class: 'cr-body' });
  panel.append(top, steps, info, content);
  live.infoEl = info;

  function buildTop() {
    top.innerHTML = '';
    const name = el('input', { type: 'text', class: 'cr-name', value: D.name, 'aria-label': tr('Name der Form'), maxlength: 40, spellcheck: 'false' });
    name.addEventListener('change', () => { const v = name.value.trim(); if (v) { D.name = v; delete D.autoName; } else { D.name = tr(BLANK_NAME); D.autoName = BLANK_NAME; } changed(true); });
    const u = el('button', { type: 'button', class: 'iconbtn', title: tr('Rückgängig (Strg Z)'), 'aria-label': tr('Rückgängig'), html: svg('0 0 20 20', '<path d="M7 5L3 9l4 4"/><path d="M3.5 9H12a5 5 0 0 1 0 10h-2"/>'), onclick: undo });
    const r = el('button', { type: 'button', class: 'iconbtn', title: tr('Wiederholen (Strg Umschalt Z)'), 'aria-label': tr('Wiederholen'), html: svg('0 0 20 20', '<path d="M13 5l4 4-4 4"/><path d="M16.5 9H8a5 5 0 0 0 0 10h2"/>'), onclick: redo });
    const f = el('button', { type: 'button', class: 'iconbtn', title: tr('Meine Formen'), 'aria-label': tr('Meine Formen'), 'aria-pressed': String(ui.gallery), html: svg('0 0 20 20', '<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>'), onclick: () => { ui.gallery = !ui.gallery; ui.newView = false; render(); } });
    const nw = el('button', { type: 'button', class: 'iconbtn', title: tr('Neu: leer, Vorlage oder Zufall'), 'aria-label': tr('Neu'), 'aria-pressed': String(!!ui.newView), html: svg('0 0 20 20', '<path d="M10 4v12M4 10h12"/>'), onclick: () => { ui.newView = !ui.newView; ui.gallery = false; render(); } });
    const dice = el('button', { type: 'button', class: 'iconbtn dicebtn', title: tr('Würfeln: zufällige Form, die sich drucken lässt'), 'aria-label': tr('Würfeln'), html: svg('0 0 20 20', '<rect x="3" y="3" width="14" height="14" rx="3.5"/><circle cx="7" cy="7" r="1.2" class="fill"/><circle cx="10" cy="10" r="1.2" class="fill"/><circle cx="13" cy="13" r="1.2" class="fill"/><circle cx="13" cy="7" r="1.2" class="fill"/><circle cx="7" cy="13" r="1.2" class="fill"/>'), onclick: () => { dice.classList.remove('roll'); void dice.offsetWidth; dice.classList.add('roll'); rollDice(); } });
    live.undoBtn = u; live.redoBtn = r;
    top.append(name, u, r, nw, dice, f);
    updateUndo();
  }

  const thumbs = new Map();
  const ALL_TPL = TEMPLATES;
  let thumbQueued = false;
  function rollDice() {
    const nd = randomDesign(Math.floor(Math.random() * 1e9));
    nd.autoName = tk('Zufall {n}');
    nd.name = tr(nd.autoName, { n: String(Math.floor(Math.random() * 900) + 100) });
    ui.newView = false; ui.gallery = false;
    if (onPick) onPick();
    applyDesign(nd, { frame: true });
  }
  function newView(box) {
    box.append(el('div', { class: 'ghead' }, [
      el('button', { type: 'button', class: 'ghost', html: `${svg('0 0 16 16', '<path d="M10 3L5 8l5 5"/>')} ${tr('Zurück')}`, onclick: () => { ui.newView = false; render(); } }),
      el('strong', { text: tr('Neu') })]));
    const pick = d => { ui.newView = false; if (onPick) onPick(); applyDesign(d, { frame: true }); };
    const big = el('div', { class: 'fgrid' });
    const tile = (cls, icon, label, title, on) => el('button', { type: 'button', class: `tpl large ${cls}`, title, onclick: on }, [el('span', { class: 'ti', html: icon }), el('span', { class: 'tn', text: label })]);
    big.append(
      tile('blank', svg('0 0 40 40', '<rect x="11" y="6" width="18" height="28" rx="2.5"/><ellipse cx="20" cy="6.5" rx="9" ry="2.2"/>'), tr('Leer'), tr('Zylinder ohne Form, Muster und Effekt'), () => pick(blank())),
      tile('dice', svg('0 0 40 40', '<rect x="7" y="7" width="26" height="26" rx="7"/><circle cx="14" cy="14" r="2.3" class="fill"/><circle cx="26" cy="26" r="2.3" class="fill"/><circle cx="20" cy="20" r="2.3" class="fill"/><circle cx="26" cy="14" r="2.3" class="fill"/><circle cx="14" cy="26" r="2.3" class="fill"/>'), tr('Zufall'), tr('Überrasch mich: zufällige Form, die sich drucken lässt'), rollDice));
    box.append(big, sub(tr('Vorlagen')));
    const grid = el('div', { class: 'fgrid' });
    TEMPLATES.forEach((t, i) => {
      const img = el('img', { alt: '', width: 96, height: 96, decoding: 'async', 'data-tpl': String(i) });
      if (thumbs.get(i)) img.src = thumbs.get(i);
      grid.append(el('button', { type: 'button', class: 'tpl large', title: tr(t.name), onclick: () => pick(Object.assign(clone(t), { name: tr(t.name), autoName: t.name })) }, [el('span', { class: 'ti' }, img), el('span', { class: 'tn', text: tr(t.name) })]));
    });
    box.append(grid);
    const m = more(tr('Erweitert'), 'neu');
    m.add(sub(tr('Spezialdrucke')), expHint(tr('Eigene Testdrucke mit festen Werten, nicht von der Form abhängig.')));
    const sg = el('div', { class: 'spec-list' });
    for (const [k, label, info2] of SPECIALS) sg.append(el('button', { type: 'button', class: 'ghost spec', title: tr(info2), onclick: () => setSpecial(k) }, [el('strong', { text: tr(label) }), el('small', { text: tr(info2) })]));
    m.add(sg);
    box.append(m.el);
    queueThumbs();
  }
  function lockRing() {
    if (!(D.adv && D.adv.lock && lockAllowed(D, getCtx().nozzle))) return null;
    try { return lockInfo(spiralParams(D, { nozzle: getCtx().nozzle }), getCtx()); } catch { return null; }
  }
  function setSpecial(k) {
    special = k;
    ui.newView = false; ui.gallery = false;
    render();
    if (onWave) onWave();
    clearTimeout(jobTimer);
    jobTimer = setTimeout(() => onJob(), 50);
  }
  function specialView(box) {
    const s = SPECIALS.find(x => x[0] === special);
    box.append(el('div', { class: 'ghead' }, [
      el('button', { type: 'button', class: 'ghost', html: `${svg('0 0 16 16', '<path d="M10 3L5 8l5 5"/>')} ${tr('Zur Form')}`, onclick: () => { special = null; render(); clearTimeout(jobTimer); jobTimer = setTimeout(() => onJob(), 50); } }),
      el('strong', { text: tr(s[1]) })]));
    box.append(hint(tr(s[2])), expHint(tr('Spezialdruck mit festen Werten. Die Vorschau zeigt die Bahn, die Form daneben bleibt unverändert.')));
    if (special === 'fussplatte') box.append(hint(lockRing() ? tr('Passt zum Drehverschluss der aktuellen Form.') : tr('Ohne Drehverschluss an der Form wird die Standardgrösse gedruckt (Kragen 90 mm).')));
  }
  function queueThumbs() {
    if (thumbQueued) return;
    thumbQueued = true;
    let i = 0;
    const next = () => {
      while (i < ALL_TPL.length && thumbs.has(i)) i++;
      if (i >= ALL_TPL.length) return;
      const ctx = getCtx();
      if (!ctx.center) { setTimeout(next, 300); return; }
      try { thumbs.set(i, thumbOf(ALL_TPL[i], 96)); } catch { thumbs.set(i, ''); }
      for (const img of panel.querySelectorAll(`img[data-tpl="${i}"]`)) img.src = thumbs.get(i);
      i++;
      setTimeout(next, 16);
    };
    setTimeout(next, 400);
  }
  function thumbOf(d, size) {
    const ctx = getCtx();
    const s = previewSurface(spiralParams(d, { nozzle: ctx.nozzle }), ctx, { cols: 120, rows: 70, follow: true });
    const look = STRAND_MODES.has(d.mode) ? { lattice: d.mode, cells: Math.round(Math.PI * s.width / 9), rowH: 4, strand: 1.4 } : {};
    return renderThumb(viewer, s, { size, color: d.color, look });
  }

  function fixName() {
    if (!D.autoName) return;
    const n = (String(D.name).match(/\d+$/) || [''])[0];
    const want = tr(D.autoName, { n });
    if (want === D.name) return;
    D.name = want;
    if (hist.base.autoName === D.autoName) hist.base.name = want;
    store.set(STORE, packDesign(D));
  }

  function buildSteps() {
    steps.hidden = ui.gallery || ui.newView;
    if (steps.children.length === STEPS.length) {
      const set = () => STEPS.forEach(([k], i) => steps.children[i] && steps.children[i].setAttribute('aria-selected', String(k === ui.step)));
      requestAnimationFrame(() => requestAnimationFrame(set));
      markSteps();
      return;
    }
    steps.innerHTML = '';
    for (const [k, label, icon] of STEPS) {
      const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === ui.step), html: `${icon}<span>${tr(label)}</span>` });
      b.addEventListener('click', () => { ui.step = k; saveUi(); render(); });
      steps.append(b);
    }
    markSteps();
  }
  function markSteps() {
    const off = STRAND_MODES.has(modeFor(D.mode, getCtx().nozzle));
    STEPS.forEach(([k], i) => {
      const b = steps.children[i];
      if (!b || k !== 'oberflaeche') return;
      b.classList.toggle('off', off);
      b.title = off ? tr('Bei Wave gibt es keine Oberflächen') : '';
    });
  }

  function render() {
    for (const k of Object.keys(painters)) delete painters[k];
    if (bigWrap) { bigWrap.remove(); bigWrap = null; }
    fixName();
    buildTop();
    buildSteps();
    info.hidden = ui.gallery || ui.newView || !!special;
    content.innerHTML = '';
    if (special) { steps.hidden = true; specialView(content); }
    else if (ui.newView) newView(content);
    else if (ui.gallery) gallery(content);
    else ({ form: stepForm, oberflaeche: stepSurface, druckart: stepMode, boden: stepFloor })[ui.step](content);
    showInfo();
    handlesDirty = true;
    updateHint();
    viewer.request();
  }

  function stepForm(box) {
    box.append(chips([['seite', tr('Seite')], ['grundriss', tr('Grundriss')]], ui.formSub, v => { ui.formSub = v; saveUi(); render(); }, 'chips seg two'));
    if (ui.formSub === 'grundriss') { stepOutline(box); return; }
    if (lastD) {
      const open = el('button', { type: 'button', class: 'ghost', text: tr('Öffnen') });
      open.addEventListener('click', () => { const d = lastD; lastD = null; if (onPick) onPick(); applyDesign(d, { frame: true }); });
      box.append(el('div', { class: 'cr-last' }, [el('span', { text: tr('Zuletzt: {name}', { name: lastD.name }) }), open]));
    }
    const limits = () => {
      const bed = getBed && getBed();
      if (!bed) return { h: 400, w: 400, name: '' };
      const w = sf && sf.width > 0 ? bed.width * 2 * maxRadius(D) / sf.width : bed.width;
      return { h: bed.height, w: Math.max(10, Math.floor(w + 1e-6)), name: bed.name };
    };
    const limitText = el('p', { class: 'hint' });
    const num = (label, get, key, on) => {
      const inp = el('input', { type: 'number', min: 10, max: limits()[key], step: 1, value: Math.round(get()), inputmode: 'numeric', 'aria-label': label });
      inp.addEventListener('change', () => {
        const n = +inp.value;
        if (!n) { inp.value = Math.round(get()); return; }
        const max = limits()[key];
        const v = clamp(Math.round(n), 10, max);
        inp.value = v;
        limitText.classList.toggle('over', n > max);
        on(v);
      });
      return el('label', { class: 'mm' }, [el('span', { text: label }), inp, el('i', { text: 'mm' })]);
    };
    const hIn = num(tr('Höhe'), () => D.height, 'h', v => { const f = v / D.height; D.profile = scaleProfile(D.profile, 1, f); D.height = v; changed(true); });
    const wIn = num(tr('Breite'), () => 2 * maxRadius(D), 'w', v => { const f = v / (2 * maxRadius(D)); D.profile = scaleProfile(D.profile, f, 1); changed(true); });
    const maxBtn = el('button', { type: 'button', class: 'ghost maxbtn', title: tr('Form gleichmässig so gross wie der Drucker erlaubt'), html: `${svg('0 0 16 16', '<path d="M3 7V3h4M13 9v4H9M3 3l4 4M13 13L9 9"/>')} ${tr('Maximale Grösse')}` });
    maxBtn.addEventListener('click', () => {
      const L = limits(), w = 2 * maxRadius(D);
      const f = Math.min(Math.floor(L.h) / D.height, Math.floor(L.w) / w);
      if (!(f > 0) || Math.abs(f - 1) < 1e-3) return;
      D.profile = scaleProfile(D.profile, f, f);
      D.height = D.profile[D.profile.length - 1][1];
      shape = null;
      changed(true);
      requestAnimationFrame(() => requestAnimationFrame(frameBody));
    });
    box.append(el('div', { class: 'sizes' }, [hIn, wIn]), el('div', { class: 'limitrow' }, [limitText, maxBtn]));
    painters.sizes = () => {
      const a = hIn.querySelector('input'), b = wIn.querySelector('input');
      const L = limits();
      a.max = L.h; b.max = L.w;
      if (document.activeElement !== a) a.value = Math.round(D.height);
      if (document.activeElement !== b) b.value = Math.round(2 * maxRadius(D));
      limitText.textContent = L.name ? tr('{name}: höchstens {h} mm hoch und {w} mm breit.', { name: L.name, h: L.h, w: L.w }) : '';
    };
    painters.sizes();
    const wrap = el('div', { class: 'profwrap' });
    const canvas = profileCanvas(wrap);
    const tools = el('div', { class: 'ftools' });
    const draw = el('button', { type: 'button', class: 'ghost', 'aria-pressed': String(ui.drawProfile), title: tr('Profil von unten nach oben mit dem Finger oder der Maus zeichnen'), html: `${svg('0 0 16 16', '<path d="M3 13l1-4 7-7 3 3-7 7z"/>')} ${tr('Zeichnen')}` });
    draw.addEventListener('click', () => { ui.drawProfile = !ui.drawProfile; draw.setAttribute('aria-pressed', String(ui.drawProfile)); painters.profile && painters.profile(); painters.angle && painters.angle(); });
    const angIn = el('input', { type: 'number', min: -ANGLE_MAX, max: ANGLE_MAX, step: 1, inputmode: 'numeric', 'aria-label': tr('Winkel') });
    const ang = el('label', { class: 'mm ang', title: tr('Neigung der Wand am gewählten Punkt, 0° ist senkrecht, plus geht nach aussen') }, [el('span', { text: tr('Winkel') }), angIn, el('i', { text: '°' })]);
    const lenIn = el('input', { type: 'number', min: Math.round(TAN_MIN * 100), max: Math.round(TAN_MAX * 100), step: 10, inputmode: 'numeric', 'aria-label': tr('Bogen') });
    const len = el('label', { class: 'mm ang', title: tr('Wie weit der Winkel in die Kurve wirkt: klein gibt einen engen Bogen, gross einen weiten') }, [el('span', { text: tr('Bogen') }), lenIn, el('i', { text: '%' })]);
    const auto = el('button', { type: 'button', class: 'ghost', text: tr('Auto'), title: tr('Winkel wieder automatisch') });
    const bigIcon = on => svg('0 0 16 16', on ? '<path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/>' : '<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>');
    const big = el('button', { type: 'button', class: 'bigbtn', title: tr('Grösser') });
    angIn.addEventListener('change', () => {
      if (selPt < 0 || selPt >= D.profile.length) return;
      const n = parseFloat(String(angIn.value).replace(',', '.'));
      if (!Number.isFinite(n)) { painters.angle(); return; }
      setAngle(D.profile, selPt, n);
      changed(true);
    });
    lenIn.addEventListener('change', () => {
      if (selPt < 0 || selPt >= D.profile.length) return;
      const n = parseFloat(String(lenIn.value).replace(',', '.'));
      if (!Number.isFinite(n)) { painters.angle(); return; }
      setAngle(D.profile, selPt, pointAngle(D.profile, selPt), n / 100);
      changed(true);
    });
    auto.addEventListener('click', () => { if (selPt < 0 || selPt >= D.profile.length) return; setAngle(D.profile, selPt, null); changed(true); });
    const spot = el('div', { class: 'profspot' });
    const setBig = on => {
      ui.bigProfile = on; saveUi();
      big.setAttribute('aria-pressed', String(on));
      big.innerHTML = bigIcon(on);
      big.title = on ? tr('Kleiner') : tr('Grösser');
      big.setAttribute('aria-label', big.title);
      if (on && !bigWrap) { wrap.replaceWith(spot); document.body.append(wrap); wrap.classList.add('profbig'); bigWrap = wrap; }
      else if (!on && bigWrap === wrap) { wrap.classList.remove('profbig'); spot.replaceWith(wrap); bigWrap = null; }
      wrap.fit();
    };
    wrap.setBig = setBig;
    big.addEventListener('click', () => setBig(!ui.bigProfile));
    tools.append(draw, ang, len, auto);
    wrap.append(canvas, big, tools);
    box.append(wrap);
    setBig(!!ui.bigProfile);
    painters.angle = () => {
      const on = !ui.drawProfile && selPt >= 0 && selPt < D.profile.length;
      const own = on && D.profile[selPt][2] != null;
      ang.classList.toggle('off', !on); angIn.disabled = !on;
      len.classList.toggle('off', !on); lenIn.disabled = !on;
      auto.classList.toggle('off', !own); auto.disabled = !own;
      if (document.activeElement !== angIn) angIn.value = on ? String(Math.round(pointAngle(D.profile, selPt))) : '';
      if (document.activeElement !== lenIn) lenIn.value = on ? String(Math.round(pointLength(D.profile, selPt) * 100)) : '';
    };
    painters.angle();
    const shapes = el('div', { class: 'shapes', role: 'group', 'aria-label': tr('Grundformen') });
    for (const k of Object.keys(PROFILE_PRESETS)) {
      const b = el('button', { type: 'button', class: 'shape', title: tr(k), 'aria-label': tr(k), html: shapeIcon(PROFILE_PRESETS[k]) });
      b.addEventListener('click', () => { D.profile = profileFromPreset(PROFILE_PRESETS[k], maxRadius(D), D.height); changed(true); });
      shapes.append(b);
    }
    box.append(shapes);
  }

  function profileCanvas(wrap) {
    const c = el('canvas', { class: 'fc prof', width: 572, height: 560, 'aria-label': tr('Seitenprofil') });
    const g = c.getContext('2d');
    let vw = null, dragI = -1, dragA = 0, stroke = null, hot = -1, hotA = 0, rect = null, lastTap = { i: -1, t: 0 };
    const RES = 1.7, HIT = 24;
    const px = () => { const w = (rect || c.getBoundingClientRect()).width; return w > 0 ? c.width / w : RES; };
    const lenPx = k => 46 * px() * (0.35 + 0.65 * k);
    const handlePx = () => {
      if (ui.drawProfile || selPt < 0 || selPt >= D.profile.length) return null;
      const [r, z] = D.profile[selPt], [x, y] = toPx(r, z), a = pointAngle(D.profile, selPt) * Math.PI / 180;
      const L = lenPx(pointLength(D.profile, selPt)), dx = Math.sin(a) * L, dy = -Math.cos(a) * L;
      return { x, y, a: [x + dx, y + dy], b: [x - dx, y - dy] };
    };
    wrap.fit = () => {
      if (wrap.classList.contains('profbig')) {
        const r = c.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) { c.width = Math.round(r.width * RES); c.height = Math.round(r.height * RES); }
      } else { c.width = 572; c.height = 560; }
      vw = null; paint();
    };
    const viewOf = () => {
      const R = Math.max(maxRadius(D) * 1.22, 30), Z = Math.max(D.height * 1.1, 40);
      const m = 44, s = Math.min((c.width - 2 * m) / (2 * R), (c.height - m - 16) / Z);
      return { s, cx: c.width / 2, z0: c.height - m, R, Z };
    };
    const toPx = (r, z, v = vw) => [v.cx + r * v.s, v.z0 - z * v.s];
    const fromPx = (x, y, v = vw) => [(x - v.cx) / v.s, (v.z0 - y) / v.s];
    const paint = () => {
      if (dragI < 0 && !dragA && !stroke) vw = viewOf(); else vw = vw || viewOf();
      const v = vw, k = px();
      g.clearRect(0, 0, c.width, c.height);
      const line = css('--line'), muted = css('--muted'), blue = css('--blue'), soft = css('--blue-soft'), err = css('--err'), ink = css('--ink'), sky = css('--sky');
      const stepMm = v.s * 10 > 26 ? 10 : 20;
      g.lineWidth = 1; g.strokeStyle = line; g.font = `500 19px ${css('--f-num') || 'monospace'}`; g.fillStyle = muted;
      for (let z = 0; z <= v.Z; z += stepMm) { const y = v.z0 - z * v.s; g.beginPath(); g.moveTo(42, y); g.lineTo(c.width - 6, y); g.stroke(); if (z % (stepMm * 2) === 0 || stepMm === 20) { g.textAlign = 'right'; g.fillText(String(z), 38, y + 6); } }
      for (let r = 0; r <= v.R; r += stepMm) for (const sgn of r ? [1, -1] : [1]) { const x = v.cx + sgn * r * v.s; g.beginPath(); g.moveTo(x, 8); g.lineTo(x, v.z0); g.stroke(); }
      g.textAlign = 'center';
      for (let r = stepMm * 2; r <= v.R; r += stepMm * 2) g.fillText(`Ø${2 * r}`, v.cx + r * v.s, v.z0 + 26);
      g.strokeStyle = muted; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(v.cx, 4); g.lineTo(v.cx, v.z0); g.stroke(); g.setLineDash([]);
      g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(42, v.z0); g.lineTo(c.width - 4, v.z0); g.stroke();
      let f;
      try { f = profileCurve(); } catch { return; }
      const N = 160, pts = [];
      for (let i = 0; i <= N; i++) { const t = i / N; pts.push([f(t), t * D.height]); }
      g.fillStyle = soft; g.beginPath();
      pts.forEach(([r, z], i) => { const [x, y] = toPx(r, z); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      for (let i = N; i >= 0; i--) { const [x, y] = toPx(-pts[i][0], pts[i][1]); g.lineTo(x, y); }
      g.closePath(); g.fill();
      const lim = Math.tan(((STRAND_MODES.has(modeFor(D.mode, getCtx().nozzle)) ? STRAND_SHAPE_LIMIT : 50) + 3) * Math.PI / 180);
      g.lineWidth = 4.5; g.lineJoin = 'round'; g.lineCap = 'round';
      for (const sgn of [1, -1]) {
        for (let i = 1; i <= N; i++) {
          const [r0, z0] = pts[i - 1], [r1, z1] = pts[i];
          const steep = Math.abs(r1 - r0) > lim * Math.max(1e-6, z1 - z0);
          g.strokeStyle = steep ? err : blue;
          g.globalAlpha = sgn > 0 ? 1 : 0.35;
          g.beginPath(); g.moveTo(...toPx(sgn * r0, z0)); g.lineTo(...toPx(sgn * r1, z1)); g.stroke();
        }
      }
      g.globalAlpha = 1;
      const hp = handlePx();
      if (hp) {
        g.strokeStyle = blue; g.lineWidth = 2 * k; g.globalAlpha = 0.55;
        g.beginPath(); g.moveTo(...hp.b); g.lineTo(...hp.a); g.stroke();
        g.globalAlpha = 1;
        for (const [n, q] of [[1, hp.a], [-1, hp.b]]) {
          const on = dragA === n || hotA === n;
          g.fillStyle = dragA === n ? blue : sky; g.strokeStyle = blue; g.lineWidth = 2.5 * k;
          g.beginPath(); g.arc(q[0], q[1], (on ? 8.5 : 7) * k, 0, TAU); g.fill(); g.stroke();
        }
      }
      if (!ui.drawProfile) D.profile.forEach(([r, z], i) => {
        const [x, y] = toPx(r, z);
        if (i === hot || i === dragI || i === selPt) {
          g.fillStyle = sky; g.strokeStyle = blue; g.lineWidth = 3.5 * k;
          g.beginPath(); g.arc(x, y, 9 * k, 0, TAU); g.fill(); g.stroke();
          g.fillStyle = blue; g.beginPath(); g.arc(x, y, 3.5 * k, 0, TAU); g.fill();
        } else {
          g.fillStyle = blue; g.beginPath(); g.arc(x, y, 7 * k, 0, TAU); g.fill();
          g.fillStyle = sky; g.beginPath(); g.arc(x, y, 2.6 * k, 0, TAU); g.fill();
        }
      });
      if (dragI >= 0) {
        const [r, z] = D.profile[dragI], [x, y] = toPx(r, z);
        g.fillStyle = ink; g.textAlign = 'left'; g.font = `600 18px ${css('--f-num') || 'monospace'}`;
        g.fillText(`Ø${Math.round(2 * r)}  ${Math.round(z)}`, Math.min(x + 16 * k, c.width - 130), Math.max(22, y - 14 * k));
      }
      if (dragA && hp) {
        const q = dragA > 0 ? hp.a : hp.b;
        g.fillStyle = ink; g.textAlign = 'left'; g.font = `600 18px ${css('--f-num') || 'monospace'}`;
        g.fillText(`${Math.round(pointAngle(D.profile, selPt))}°  ${Math.round(pointLength(D.profile, selPt) * 100)}%`, Math.min(q[0] + 14 * k, c.width - 120), Math.max(22, q[1] - 12 * k));
      }
      if (stroke) { g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); stroke.forEach(([r, z], i) => { const [x, y] = toPx(r, z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
      if (ui.drawProfile && !stroke) { g.fillStyle = muted; g.textAlign = 'center'; g.font = `500 19px ${css('--f-ui')}`; g.fillText(tr('von unten nach oben zeichnen'), c.width / 2, 30); }
    };
    const nearest = (x, y) => {
      let best = -1, bd = HIT * px();
      D.profile.forEach(([r, z], i) => { const [qx, qy] = toPx(r, z); const d = Math.hypot(qx - x, qy - y); if (d < bd) { bd = d; best = i; } });
      return { i: best, d: bd };
    };
    const nearHandle = (x, y) => {
      const hp = handlePx();
      let best = 0, bd = HIT * px();
      if (hp) for (const [n, p] of [[1, hp.a], [-1, hp.b]]) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = n; } }
      return { n: best, d: bd };
    };
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      vw = viewOf();
      rect = c.getBoundingClientRect();
      holdInfo = true;
      const q = canvasPos(c, e, rect), [r, z] = fromPx(q.x, q.y);
      if (ui.drawProfile) { stroke = [[Math.abs(r), Math.max(0, z)]]; paint(); return; }
      const h = nearHandle(q.x, q.y), np = nearest(q.x, q.y);
      if (h.n && (np.i < 0 || h.d <= np.d)) { dragA = h.n; paint(); return; }
      let i = np.i;
      const now = performance.now();
      if (i >= 0 && lastTap.i === i && now - lastTap.t < 380) { lastTap = { i: -1, t: 0 }; removePoint(i); return; }
      lastTap = { i, t: now };
      if (i < 0) {
        const zz = +clamp(z, 1, D.height - 1).toFixed(2);
        if (D.profile.some(p => Math.abs(p[1] - zz) < 1.5)) return;
        D.profile.push([+clamp(Math.abs(r), 2, 400).toFixed(2), zz]);
        D.profile.sort((a, b) => a[1] - b[1]);
        i = D.profile.findIndex(p => Math.abs(p[1] - zz) < 1e-6);
        changed(false);
      }
      dragI = i;
      selPt = i;
      painters.angle && painters.angle();
      paint();
    });
    c.addEventListener('pointermove', e => {
      const q = canvasPos(c, e, rect || undefined);
      if (dragA) {
        const [r, z] = D.profile[selPt], [x, y] = toPx(r, z);
        const dx = (q.x - x) * dragA, dy = (y - q.y) * dragA;
        if (dy < 1) return;
        let a = Math.round(Math.atan2(dx, dy) * 180 / Math.PI);
        if (Math.abs(a) <= 1) a = 0;
        let kk = (Math.hypot(dx, dy) / (46 * px()) - 0.35) / 0.65;
        kk = Math.abs(kk - 1) < 0.08 ? 1 : clamp(kk, TAN_MIN, TAN_MAX);
        setAngle(D.profile, selPt, a, kk);
        changed(false);
        return;
      }
      if (stroke) {
        const [r, z] = fromPx(q.x, q.y);
        if (z > stroke[stroke.length - 1][1]) stroke.push([Math.abs(r), z]);
        paint(); return;
      }
      if (dragI < 0) {
        const hn = ui.drawProfile ? { n: 0, d: Infinity } : nearHandle(q.x, q.y), np = ui.drawProfile ? { i: -1, d: Infinity } : nearest(q.x, q.y);
        const ha = hn.n && (np.i < 0 || hn.d <= np.d) ? hn.n : 0, h = ha ? -1 : np.i;
        if (h !== hot || ha !== hotA) { hot = h; hotA = ha; c.style.cursor = h >= 0 || ha ? 'grab' : 'crosshair'; paint(); }
        return;
      }
      const [r, z] = fromPx(q.x, q.y);
      setPoint(dragI, Math.abs(r), z);
      changed(false);
    });
    c.addEventListener('pointerleave', () => { if (dragI < 0 && !dragA && (hot >= 0 || hotA)) { hot = -1; hotA = 0; paint(); } });
    const end = () => {
      rect = null; holdInfo = false;
      if (dragA) { dragA = 0; changed(true); vw = null; paint(); return; }
      if (stroke) {
        if (stroke.length > 4) {
          const z0 = stroke[0][1], z1 = stroke[stroke.length - 1][1];
          if (z1 - z0 > 8) {
            const pts = simplify(stroke.map(([r, z]) => [clamp(r, 2, 400), z - z0]), Math.max(0.6, (z1 - z0) / 120), 24);
            D.height = Math.round(z1 - z0);
            D.profile = pts.map(([r, z]) => [+r.toFixed(1), +z.toFixed(1)]);
            D.profile[0][1] = 0; D.profile[D.profile.length - 1][1] = D.height;
            for (let i = 1; i < D.profile.length; i++) if (D.profile[i][1] <= D.profile[i - 1][1]) D.profile[i][1] = D.profile[i - 1][1] + 0.5;
            ui.drawProfile = false;
            selPt = -1;
            stroke = null;
            changed(true);
            render();
            return;
          }
        }
        stroke = null; showInfo(); paint(); return;
      }
      if (dragI >= 0) { dragI = -1; changed(true); }
      showInfo();
      vw = null; paint();
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    painters.profile = paint;
    requestAnimationFrame(paint);
    return c;
  }
  function profileCurve() {
    const f = getShape().prof, mr = maxRadius(D);
    return t => f(t) * mr;
  }
  function setPoint(i, r, z) {
    const P = D.profile, last = P.length - 1;
    r = clamp(r, 2, 400);
    const put = (k, rr, zz) => { P[k] = [rr, zz, ...P[k].slice(2)]; };
    if (i === 0) { put(0, +r.toFixed(2), 0); return; }
    if (i === last) {
      const H = clamp(z, 10, 600), f = H / D.height;
      const S = scaleProfile(P, 1, f);
      for (let k = 0; k < last; k++) P[k] = S[k];
      P[last] = [+r.toFixed(2), +H.toFixed(2), ...S[last].slice(2)];
      D.height = +H.toFixed(2);
      return;
    }
    put(i, +r.toFixed(2), +clamp(z, P[i - 1][1] + 1, P[i + 1][1] - 1).toFixed(2));
  }
  function removePoint(i) {
    if (i <= 0 || i >= D.profile.length - 1 || D.profile.length <= 2) return;
    D.profile.splice(i, 1);
    if (selPt === i) selPt = -1; else if (selPt > i) selPt--;
    profH.setHot(-1);
    changed(true);
  }

  function stepOutline(box) {
    const items = SHAPES.map(([key, title, icon]) => ({ key, title: tr(title), icon: svg('0 0 40 40', icon) }));
    const opts = el('div', { class: 'fsub' });
    box.append(cards(items, D.outline, v => {
      D.outline = v; drawOpts();
      if (v === 'custom' && !D.custom) { handlesDirty = true; updatePreview(false); for (const f of Object.values(painters)) f(); }
      else changed(true);
      painters.outline && painters.outline();
    }, 'cards five'));
    box.append(outlineCanvas());
    box.append(opts);
    const s = (label, key, min, max, step, unit, fmt) => slider({ label, value: D[key], min, max, step, unit, fmt, scale: max <= 1 ? 100 : 1, on: (v, fin) => { D[key] = v; changed(fin); } });
    function drawOpts() {
      opts.innerHTML = '';
      if (D.outline === 'polygon') opts.append(s(tr('Ecken'), 'sides', 3, 12, 1), s(tr('Runden'), 'rounding', 0, 1, 0.05, '', v => `${Math.round(v * 100)} %`));
      if (D.outline === 'flower') opts.append(s(tr('Blätter'), 'petals', 3, 16, 1), s(tr('Tiefe'), 'petalDepth', 0.03, 0.4, 0.01, '', v => `${Math.round(v * 100)} %`), s(tr('voll bis schmal'), 'petalRound', 0, 1, 0.05, '', v => `${Math.round(v * 100)} %`));
      if (D.outline === 'star') opts.append(s(tr('Spitzen|stern'), 'petals', 3, 16, 1), s(tr('Tiefe'), 'petalDepth', 0.05, 0.45, 0.01, '', v => `${Math.round(v * 100)} %`), s(tr('Runden'), 'rounding', 0, 1, 0.05, '', v => `${Math.round(v * 100)} %`));
      if (D.outline === 'custom') {
        opts.append(slider({ label: tr('Symmetrie'), value: ui.sym, min: 1, max: 12, step: 1, fmt: v => (v === 1 ? tr('aus') : tr('{n} fach', { n: v })), on: v => { ui.sym = v; saveUi(); painters.outline && painters.outline(); } }),
          toggle(tr('Spiegeln'), ui.mirror, v => { ui.mirror = v; saveUi(); }));
        if (!D.custom) opts.append(hint(tr('Kontur um die Mitte zeichnen.')));
      }
      opts.append(s(tr('Verdrehen'), 'twist', -360, 360, 5, '°', v => tr('{v}° bis oben', { v })));
      const mo = more(tr('Mehr'));
      mo.add(s(tr('Oval'), 'aspect', 0.4, 1, 0.01, '', v => (v >= 0.995 ? tr('aus') : `${Math.round(v * 100)} %`)),
        s(tr('Drehen'), 'outlineRotate', -180, 180, 1, '°'));
      if (D.outline !== 'round') {
        mo.add(s(tr('Form unten'), 'outlineBottom', 0, 1, 0.05, '', v => (v >= 0.995 ? tr('voll') : v <= 0.005 ? tr('rund') : `${Math.round(v * 100)} %`)),
          s(tr('Form oben'), 'outlineTop', 0, 1, 0.05, '', v => (v >= 0.995 ? tr('voll') : v <= 0.005 ? tr('rund') : `${Math.round(v * 100)} %`)));
      }
      opts.append(mo.el);
    }
    drawOpts();
  }

  function outlineCanvas() {
    const c = el('canvas', { class: 'fc top', width: 572, height: 440, 'aria-label': tr('Grundriss von oben') });
    const g = c.getContext('2d');
    let stroke = null;
    const paint = () => {
      g.clearRect(0, 0, c.width, c.height);
      const cx = c.width / 2, cy = c.height / 2, R = c.height * 0.43;
      g.strokeStyle = css('--line'); g.lineWidth = 1.5;
      for (const f of [0.25, 0.5, 0.75, 1]) { g.beginPath(); g.arc(cx, cy, R * f, 0, TAU); g.stroke(); }
      if (D.outline === 'custom' && ui.sym > 1) for (let k = 0; k < ui.sym; k++) { const a = -Math.PI / 2 + k * TAU / ui.sym; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * 1.08 * Math.cos(a), cy + R * 1.08 * Math.sin(a)); g.stroke(); }
      let sh;
      try { sh = getShape(); } catch { return; }
      const ring = zRel => { const out = []; for (let i = 0; i <= 240; i++) out.push(sh.base(i / 240, zRel)); return out; };
      const lo = ring(0), hi = ring(1), mid = ring(0.5);
      const m = Math.max(...lo, ...hi, ...mid);
      const drawRing = (arr, alpha, width, dash) => {
        g.globalAlpha = alpha; g.strokeStyle = css('--blue'); g.lineWidth = width; g.setLineDash(dash || []);
        g.beginPath();
        arr.forEach((r, i) => { const a = i / 240 * TAU, x = cx + r / m * R * Math.cos(a), y = cy - r / m * R * Math.sin(a); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke(); g.setLineDash([]);
      };
      drawRing(lo, 0.35, 3, [8, 7]);
      drawRing(mid, 0.25, 2);
      drawRing(hi, 1, 4.5);
      g.globalAlpha = 1;
      g.fillStyle = css('--muted'); g.font = `500 17px ${css('--f-ui')}`; g.textAlign = 'left';
      g.fillText(tr('oben'), 12, 24);
      g.globalAlpha = 0.6; g.fillText(tr('unten gestrichelt'), 12, 46); g.globalAlpha = 1;
      if (stroke) { g.strokeStyle = css('--ink'); g.lineWidth = 3; g.beginPath(); stroke.forEach(([x, y], i) => { const px = cx + x * R, py = cy - y * R; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke(); }
    };
    const toUnit = q => [(q.x - c.width / 2) / (c.height * 0.43), -(q.y - c.height / 2) / (c.height * 0.43)];
    c.addEventListener('pointerdown', e => { if (D.outline !== 'custom') return; c.setPointerCapture(e.pointerId); stroke = [toUnit(canvasPos(c, e))]; });
    c.addEventListener('pointermove', e => { if (!stroke) return; stroke.push(toUnit(canvasPos(c, e))); paint(); });
    const end = () => {
      if (!stroke) return;
      const custom = strokeToOutline(stroke, ui.sym, ui.mirror);
      stroke = null;
      if (custom) { D.custom = custom; changed(true); render(); } else paint();
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    painters.outline = paint;
    requestAnimationFrame(paint);
    return c;
  }

  function stepSurface(box) {
    if (STRAND_MODES.has(modeFor(D.mode, getCtx().nozzle))) {
      box.append(hint(tr('Bei Wave ist die Wand selbst das Muster, Oberflächen gehen hier nicht. Das Muster der Wand stellst du bei Druckart mit Reihe und Runden nebeneinander ein.')));
      box.append(el('button', { type: 'button', class: 'ghost', text: tr('Druckart wählen'), onclick: () => { ui.step = 'druckart'; render(); } }));
      return;
    }
    surfPattern(box);
  }

  function surfPattern(box) {
    const grid = el('div', { class: 'plist', role: 'group', 'aria-label': tr('Muster') });
    const sw = n => swatch(n, WAVY.has(n) ? D.patternWave : 0.25, D.seed, D.color);
    for (const name of PATTERN_NAMES) {
      const b = el('button', { type: 'button', 'aria-pressed': String(name === D.pattern) },
        [el('img', { alt: '', src: sw(name), width: 40, height: 40 }), el('span', {}, [el('strong', { text: tr(PATTERN_LABEL[name] || name) })])]);
      b.title = tr(PATTERN_HINT[name] || '');
      b.addEventListener('click', () => {
        const was = D.pattern;
        D.pattern = name;
        for (const x of grid.children) x.setAttribute('aria-pressed', String(x === b));
        if (was === 'none' && name !== 'none' && D.patternDepth < 0.3) D.patternDepth = 1;
        D.patternDepth = patternDepthFor(D, getCtx().nozzle);
        changed(true);
        if ((was === 'none') !== (name === 'none') || SEEDED.has(was) !== SEEDED.has(name) || WAVY.has(was) !== WAVY.has(name) || was === 'fuzzy' || name === 'fuzzy') drawOpts();
      });
      grid.append(b);
    }
    box.append(grid);
    const opts = el('div', { class: 'fsub' });
    box.append(opts);
    const s = (label, key, min, max, step, unit, fmt, title) => slider({ label, value: D[key], min, max, step, unit, fmt, title, on: (v, fin) => { D[key] = v; changed(fin); if (fin && key === 'patternWave') refreshSwatches(); if (fin && key === 'patternCount') drawOpts(); } });
    function refreshSwatches() { [...grid.children].forEach((b, i) => { b.querySelector('img').src = sw(PATTERN_NAMES[i]); }); }
    function drawOpts() {
      opts.innerHTML = '';
      if (D.pattern === 'none') return;
      const dMax = patternDepthMax(D.pattern, getCtx().nozzle, D), fuzzy = D.pattern === 'fuzzy';
      if (D.patternDepth > dMax) { D.patternDepth = dMax; changed(true); }
      opts.append(
        s(tr('Tiefe'), 'patternDepth', fuzzy ? 0.04 : 0.1, dMax, fuzzy ? 0.02 : 0.1, 'mm', null, fuzzy ? tr('Fuzzy höchstens {d} mm, sonst entstehen Überhänge', { d: dMax }) : dMax < 3 ? tr('Bei dieser Anzahl höchstens {d} mm, sonst wird das Muster zu spitz für die Linie', { d: dMax }) : undefined),
        s(tr('Anzahl'), 'patternCount', 3, 64, 1));
      if (SEEDED.has(D.pattern)) opts.append(el('div', { class: 'ftools' }, [el('button', { type: 'button', class: 'ghost', html: `${svg('0 0 16 16', '<rect x="2.5" y="2.5" width="11" height="11" rx="3"/><circle cx="6" cy="6" r="1" class="fill"/><circle cx="10" cy="10" r="1" class="fill"/>')} ${tr('neu würfeln')}`, onclick: () => { D.seed = 1 + Math.floor(Math.random() * 999); changed(true); refreshSwatches(); } })]));
      const H = Math.round(D.height);
      const m = more(tr('Erweitert'), 'muster');
      m.add(
        s(tr('Einblenden unten'), 'patternFadeIn', 0, Math.min(60, H), 1, 'mm', null, tr('Das Muster wächst über diese Höhe weich aus der glatten Wand')),
        s(tr('Ausblenden oben'), 'patternFadeOut', 0, Math.min(60, H), 1, 'mm', null, tr('Das Muster läuft über diese Höhe weich zur glatten Wand aus')),
        s(tr('Glatt unten'), 'patternBottom', 0, H, 1, 'mm', null, tr('So hoch bleibt die Wand unten ohne Muster')),
        s(tr('Glatt oben'), 'patternTop', 0, H, 1, 'mm', null, tr('So hoch bleibt die Wand oben ohne Muster')),
        s(tr('Schräg'), 'patternSlant', -ANGLE_MAX, ANGLE_MAX, 1, '°', null, tr('Neigt das Muster, ohne die Form zu drehen')),
        s(tr('Versatz'), 'patternOffset', 0, 360, 1, '°', null, tr('Dreht das Muster um die Form')));
      opts.append(m.el);
    }
    drawOpts();
    decalsBox(box);
  }

  function setAdv(k, v) {
    const a = cleanAdv({ ...(D.adv || {}), [k]: v });
    if (a) D.adv = a; else delete D.adv;
  }
  function decalsBox(box) {
    const m = more(tr('Text und Bild'), 'decals');
    const list = el('div', { class: 'decals' });
    const msg = el('p', { class: 'hint' });
    m.add(expHint(tr('Schrift und Bilder als Relief in der Wand, am Drucker noch kaum getestet. Dunkle Bildstellen stehen vor.')), list);
    const txt = el('input', { type: 'text', maxlength: 40, placeholder: tr('Text'), 'aria-label': tr('Text'), spellcheck: 'false' });
    const addText = el('button', { type: 'button', class: 'ghost', text: tr('Text dazu') });
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
    const addImg = el('button', { type: 'button', class: 'ghost', text: tr('Bild laden'), onclick: () => file.click() });
    m.add(el('div', { class: 'ftools decal-add' }, [txt, addText]), el('div', { class: 'ftools' }, [addImg, file]), msg);
    const decals = () => (D.adv && D.adv.decals) || [];
    const full = () => decals().length >= DECAL_MAX;
    function push(d) {
      if (full()) { msg.textContent = tr('Höchstens {n} Elemente.', { n: DECAL_MAX }); return; }
      setAdv('decals', [...decals(), d]);
      msg.textContent = '';
      changed(true); draw();
    }
    addText.addEventListener('click', () => {
      const t = txt.value.trim();
      if (!t) return;
      const g = textGrid(t), hMm = 10;
      push({ kind: 'text', text: t, u: 0, v: 0.5, height: hMm, width: +(hMm * g.w / g.h).toFixed(2), depth: 0.8, repeat: 1, ...g });
      txt.value = '';
    });
    txt.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addText.click(); } });
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      const url = URL.createObjectURL(f), img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        try {
          const g = imageGrid(img), wMm = 30;
          push({ kind: 'bild', u: 0, v: 0.5, width: wMm, height: +(wMm * g.h / g.w).toFixed(2), depth: 0.8, repeat: 1, ...g });
        } catch (e) { msg.textContent = tr('Bild lässt sich nicht lesen.'); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); msg.textContent = tr('Bild lässt sich nicht lesen.'); };
      img.src = url;
    });
    function edit(i, patch, fin) {
      const L = decals().map((d, j) => (j === i ? { ...d, ...patch } : d));
      setAdv('decals', L);
      changed(fin);
    }
    function draw() {
      list.innerHTML = '';
      decals().forEach((d, i) => {
        const ratio = d.width / d.height;
        const head = el('div', { class: 'decal-head' }, [
          el('strong', { text: d.kind === 'text' ? `„${d.text}“` : tr('Bild {n}', { n: i + 1 }) }),
          el('button', { type: 'button', class: 'del', title: tr('Entfernen'), 'aria-label': tr('Entfernen'), html: svg('0 0 16 16', '<path d="M4 4l8 8M12 4l-8 8"/>'), onclick: () => { setAdv('decals', decals().filter((_, j) => j !== i)); changed(true); draw(); } })]);
        const sz = d.kind === 'text'
          ? slider({ label: tr('Schrifthöhe'), value: d.height, min: 3, max: Math.max(4, Math.min(80, Math.round(D.height))), step: 0.5, unit: 'mm', on: (v, fin) => edit(i, { height: v, width: +(v * ratio).toFixed(2) }, fin) })
          : slider({ label: tr('Breite'), value: d.width, min: 5, max: 150, step: 1, unit: 'mm', on: (v, fin) => edit(i, { width: v, height: +(v / ratio).toFixed(2) }, fin) });
        list.append(el('div', { class: 'decal' }, [head, sz,
          slider({ label: tr('Höhe'), value: Math.round(d.v * 100), min: 0, max: 100, step: 1, unit: '%', on: (v, fin) => edit(i, { v: +(v / 100).toFixed(3) }, fin) }),
          slider({ label: tr('Winkel'), value: Math.round((((d.u % 1) + 1) % 1) * 360), min: 0, max: 359, step: 1, unit: '°', on: (v, fin) => edit(i, { u: +(v / 360).toFixed(4) }, fin) }),
          slider({ label: tr('Tiefe'), value: d.depth, min: -1.5, max: 1.5, step: 0.1, unit: 'mm', title: tr('Plus steht vor, minus ist vertieft'), on: (v, fin) => edit(i, { depth: v }, fin) }),
          slider({ label: tr('Rundum'), value: d.repeat, min: 1, max: 12, step: 1, unit: '×', on: (v, fin) => edit(i, { repeat: v }, fin) })]));
      });
      addText.disabled = addImg.disabled = full();
    }
    draw();
    box.append(m.el);
  }

  function stepMode(box) {
    const n = getCtx().nozzle || 0.4;
    const hasPattern = D.pattern !== 'none' && !STRAND_MODES.has(D.mode);
    const items = MODE_CARDS.map(k => ({
      key: k, title: MODE_INFO[k][0], sub: tr(MODE_INFO[k][1]), icon: svg('0 0 60 36', MODE_INFO[k][2]),
      off: (k === 'vortex' && !modeAllowed('vortex', n)) || (k === 'wave' && hasPattern),
      offTitle: k === 'wave' ? tr('Wave hat keine geschlossene Wand, darum geht kein Muster dazu') : null,
      onOff: k === 'wave' && hasPattern ? () => showWaveBlock() : null
    }));
    const opts = el('div', { class: 'fsub' });
    const waveBlock = el('div', {});
    box.append(cards(items, cardOf(modeFor(D.mode, n)), v => {
      const wasOpen = STRAND_MODES.has(D.mode);
      const nv = v === 'wave' ? (STRAND_MODES.has(D.mode) ? modeFor(D.mode, n) : 'lace') : v;
      D.mode = nv;
      drawOpts(); changed(true);
      if (wasOpen !== STRAND_MODES.has(nv)) handlesDirty = true;
      if (STRAND_MODES.has(nv) && !wasOpen && onWave) onWave();
      markSteps();
    }, 'cards modes'));
    function showWaveBlock() {
      if (waveBlock.childElementCount) return;
      const go = el('button', { type: 'button', class: 'ghost', text: tr('Muster {name} entfernen und Wave wählen', { name: tr(PATTERN_LABEL[D.pattern] || D.pattern) }) });
      go.addEventListener('click', () => {
        D.pattern = 'none'; D.mode = 'lace';
        changed(true); markSteps(); render();
        if (onWave) onWave();
      });
      waveBlock.append(hint(tr('Wave hat keine geschlossene Wand, darum geht das Muster {name} nicht dazu.', { name: tr(PATTERN_LABEL[D.pattern] || D.pattern) })), go);
    }
    box.append(waveBlock, opts);
    const stepChips = (k, mode = D.mode) => {
      const e = (MODE_STEPS[mode] || []).find(x => x[0] === k);
      if (!e) return null;
      const [, label, list, def0] = e;
      const def = k === 'passes' ? wavePasses({ modeVals: {} }, mode, getCtx().nozzle) : def0;
      const cur = D.modeVals[k] ?? def;
      const hit = list.find(([v]) => Math.abs(v - cur) < 1e-6);
      return labeled(tr(label), chips(list.map(([v, nm]) => [String(v), tr(nm)]), hit ? String(hit[0]) : '', v => { D.modeVals[k] = +v; changed(true); drawOpts(); }, 'chips seg'));
    };
    function lockedRow(mode) {
      const [, label, list] = MODE_STEPS[mode].find(x => x[0] === 'rowStep');
      const box = el('div', {});
      const row = el('div', { class: 'chips seg', role: 'group' });
      const ask = el('div', {});
      for (const [v, nm] of list) {
        const free = v < 1.001;
        const b = el('button', { type: 'button', 'aria-pressed': String(free), text: free ? tr(nm) : `🔒 ${tr(nm)}`, title: free ? undefined : tr('Gesperrt, experimentell') });
        b.addEventListener('click', () => {
          ask.innerHTML = '';
          if (free) { if (D.modeVals.rowStep > 1.001) { D.modeVals.rowStep = 1; changed(true); drawOpts(); } return; }
          const yes = el('button', { type: 'button', class: 'ghost', text: tr('Verstanden, freischalten') });
          yes.addEventListener('click', () => { D.modeVals.rowUnlock = true; D.modeVals.rowStep = v; changed(true); drawOpts(); });
          ask.append(hint(tr('Reihe mittel und hoch sind mit der 0.4 Düse experimentell und am Drucker kaum getestet. Fein ist getestet und druckt sauber.')), yes);
        });
        row.append(b);
      }
      box.append(labeled(tr(label), row));
      if (D.modeVals.rowStep > 1.001) box.append(hint(tr('Diese Form hat Reihe {name} gespeichert. Mit der 0.4 Düse ist das gesperrt, gedruckt wird fein, bis du es freischaltest.', { name: tr((list.find(([v]) => Math.abs(v - D.modeVals.rowStep) < 1e-6) || list[2])[1]) })));
      box.append(ask);
      return box;
    }
    function drawOpts() {
      opts.innerHTML = '';
      const mode = modeFor(D.mode, n);
      if (mode === 'swell') {
        opts.append(sinusGraph(), stepChips('swellCount'), stepChips('swellThick'));
        if (n < 0.6) opts.append(hint(tr('Sinus wirkt erst mit der 0.8 Düse richtig.')));
      }
      if (mode === 'vortex') {
        const motion = D.modeVals.vortexMotion || 'circle';
        const mrow = el('div', { class: 'vmotions', role: 'group', 'aria-label': tr('Bewegung') });
        for (const [k, label] of VORTEX_MOTION_LABEL) {
          const b = el('button', { type: 'button', class: 'vmo', 'aria-pressed': String(k === motion), title: tr(label) }, [el('span', { class: 'vpic', html: vortexPic(k) }), el('strong', { text: tr(label) })]);
          b.addEventListener('click', () => { D.modeVals.vortexMotion = k; changed(true); drawOpts(); });
          mrow.append(b);
        }
        opts.append(mrow, stepChips('vortexRadius'));
      }
      if (STRAND_MODES.has(mode)) {
        if (n <= 0.85) opts.append(waveRowLocked(D, n) ? lockedRow(mode) : stepChips('rowStep', mode));
        if (n <= 0.45 && !waveRowLocked(D, n) && D.modeVals.rowStep > 1.001) opts.append(hint(tr('Reihe mittel und hoch sind mit der 0.4 Düse experimentell und am Drucker kaum getestet. Fein ist getestet und druckt sauber.')));
        if (wavePassesFree(n)) opts.append(stepChips('passes', mode));
      }
      if (D.mode !== mode && D.mode !== 'mesh') opts.append(hint(tr('{name} gibt es nur mit der 0.4 Düse.', { name: MODE_INFO[D.mode][0] })));
      if (MODE_VALS[mode]) {
        const m = more(tr('Erweitert'), 'druckart');
        m.add(expHint(tr('Freie Werte zwischen den Stufen sind am Drucker nicht getestet.')));
        for (const [k, label, lo, hi, step, def, unit] of MODE_VALS[mode]) {
          m.add(slider({ label: tr(label), value: D.modeVals[k] ?? def, min: lo, max: hi, step, unit, on: (v, fin) => { D.modeVals[k] = v; changed(fin); if (fin) drawOpts(); } }));
        }
        opts.append(m.el);
      }
    }
    drawOpts();
  }
  function labeled(text, node) { return el('div', { class: 'lrow' }, [el('span', { class: 'llab', text }), node]); }
  function expHint(text) { return el('p', { class: 'hint exp', text: `${tr('Experimentell')}: ${text}` }); }
  function more(label, key = null) {
    const d = el('details', { class: 'more-vals' }, el('summary', { text: label }));
    if (key) { d.open = openMore.has(key); d.addEventListener('toggle', () => { if (d.open) openMore.add(key); else openMore.delete(key); }); }
    let n = 0;
    return { el: d, add(...rows) { for (const r of rows) if (r) { d.append(r); n++; } }, count: () => n };
  }

  function sinusGraph() {
    const c = el('canvas', { class: 'fc sgraph', width: 572, height: 170, 'aria-label': tr('Sinus Vorschau: Lagenlinien einer Runde') });
    const g = c.getContext('2d');
    const paint = () => {
      const n = getCtx().nozzle || 0.4, h = 0.5 * n;
      const count = D.modeVals.swellCount ?? 4, A = swellAutoAmp(D, n);
      const th = D.modeVals.swellThick ?? 2, K = th > 1 ? (th - 1) / (th + 1) : 0;
      const dia = 2 * maxRadius(D), slope = 2 * count * A / dia, bad = slope > 0.3 + 1e-6;
      const W = c.width, H = c.height, L = 6, N = 160, span = 1.5 / count;
      const sh = getShape();
      let cMin = Infinity, cMax = -Infinity;
      for (let i = 0; i < 72; i++) { const v = sh.base(i / 72, 0.5); cMin = Math.min(cMin, v); cMax = Math.max(cMax, v); }
      const flat = !(cMax - cMin > 0.3);
      const cAt = t => (flat ? Math.sin(count * TAU * t) : 2 * (sh.base(t, 0.5) - cMin) / (cMax - cMin) - 1);
      const lines = [];
      const zb = new Float64Array(N + 1);
      for (let j = 0; j <= L; j++) {
        const row = [];
        for (let i = 0; i <= N; i++) {
          const t = span * i / N;
          if (j) zb[i] += h * (1 + K * cAt(t));
          row.push(zb[i] + A * Math.sin(count * TAU * t));
        }
        lines.push(row);
      }
      let lo = Infinity, hi = -Infinity;
      for (const r of lines) for (const z of r) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
      const pad = 14, top = 40, sy = (H - pad - top) / Math.max(1e-6, hi - lo);
      const X = i => (i / N) * W, Y = z => H - pad - (z - lo) * sy;
      g.clearRect(0, 0, W, H);
      const blue = css('--blue'), err = css('--err');
      for (let j = 1; j <= L; j++) {
        g.beginPath();
        for (let i = 0; i <= N; i++) { const x = X(i), y = Y(lines[j][i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
        for (let i = N; i >= 0; i--) g.lineTo(X(i), Y(lines[j - 1][i]));
        g.closePath();
        g.fillStyle = bad ? err : blue;
        g.globalAlpha = j % 2 ? 0.28 : 0.14;
        g.fill();
      }
      g.globalAlpha = 1;
      g.lineWidth = 2; g.strokeStyle = bad ? err : blue;
      for (let j = 0; j <= L; j++) { g.beginPath(); for (let i = 0; i <= N; i++) { const x = X(i), y = Y(lines[j][i]); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
      g.font = `600 20px ${css('--f-ui')}`; g.textAlign = 'right'; g.fillStyle = bad ? err : css('--muted');
      g.fillText(bad ? tr('{a} mm Hub, zu steil', { a: A.toFixed(1) }) : tr('{a} mm Hub', { a: A.toFixed(1) }), W - 14, 28);
      if (th > 1) { g.textAlign = 'left'; g.fillStyle = css('--muted'); g.fillText(tr('Lagen {a} bis {b} mm', { a: (h * (1 - K)).toFixed(2), b: (h * (1 + K)).toFixed(2) }), 14, 28); }
    };
    painters.sinus = paint;
    requestAnimationFrame(paint);
    return c;
  }

  function vortexPic(motion) {
    const a = 1, pitch = 2.5 / Math.max(0.3, D.modeVals.vortexRadius ?? 0.6) * 0.8;
    const o = {}, drift = 0;
    const P = 3, N = 48;
    const pts = (row = 0) => {
      const out = [];
      for (let i = 0; i <= P * N; i++) {
        const ph = TAU * i / N, s = pitch * (i / N + row * drift);
        const [dr, dt] = vortexOffset(ph, a, motion, o);
        out.push([s + dt, dr, i / N]);
      }
      return out;
    };
    const top = pts();
    const sx = 44 / (pitch * P + 2.4), path = top.map(([x, y, tt], i) => `${i ? 'L' : 'M'}${(2 + (x + 1.2) * sx).toFixed(1)} ${(motion === 'zigzag' ? 6 + (tt % 1) * 22 : 17 - y * 7).toFixed(1)}`).join('');
    let wall = '';
    for (let r = 0; r < 4; r++) {
      const q = pts(r);
      wall += `<path class="vw" d="${q.map(([x, y], i) => `${i ? 'L' : 'M'}${(52 + (x + 1.2) * sx).toFixed(1)} ${(7 + r * 6.5 - Math.max(0, y) * 1.6).toFixed(1)}`).join('')}"/>`;
    }
    return `<svg viewBox="0 0 100 34" aria-hidden="true"><path class="vt" d="${path}"/><line class="vsep" x1="50" y1="4" x2="50" y2="30"/>${wall}</svg>`;
  }

  function stepFloor(box) {
    const items = FLOORS.map(([key, title, s, icon]) => ({ key, title: tr(title), sub: tr(s), icon: svg('0 0 40 30', icon) }));
    const opts = el('div', { class: 'fsub' });
    box.append(cards(items, D.floor, v => { D.floor = v; if (v === 'lamp') growFloorForHole(D, SOCKETS.some(x => x[1] === D.holeDiameter) ? D.holeDiameter : SOCKETS[0][1], getCtx().nozzle || 0.4); changed(true); drawOpts(); }, 'cards three'), opts);
    let last = '';
    function drawOpts() {
      const n = getCtx().nozzle || 0.4;
      const strand = STRAND_MODES.has(modeFor(D.mode, n));
      const fits = SOCKETS.map(([, d]) => holeFits(D, d, n));
      const fit = D.floor === 'lamp' ? lampFitFor(D, n) : null;
      const A = D.adv || {};
      const key = JSON.stringify([D.floor, D.holeDiameter, D.wallFoot, strand, fits, footFor(D, n), fit && fit.key, D.lampFoot, D.lampFootHeight, D.lampDiffuser, D.lampDiffuserHeight, A.floorLayers, A.spokes, A.lock, lockAllowed(D, n), Math.round(D.height)]);
      if (key === last) return;
      last = key;
      opts.innerHTML = '';
      if (D.floor === 'lamp') {
        const row = chips(SOCKETS.map(([name, d]) => [d, `${name} ${d} mm`]), D.holeDiameter, v => { D.holeDiameter = v; growFloorForHole(D, v, n); changed(true); });
        opts.append(sub(tr('Fassung')), row, hint(tr('Nur LED Leuchtmittel mit wenig Leistung verwenden und Abstand zur Wand lassen. PLA wird ab etwa 55 Grad weich, PETG und ASA vertragen mehr Wärme. Den Netzanschluss macht eine Fachperson.')));
        const d = holeFor(D, n);
        if (!d) {
          const grow = el('button', { type: 'button', class: 'ghost', text: tr('Boden vergrössern') });
          grow.addEventListener('click', () => { growFloorForHole(D, SOCKETS.some(x => x[1] === D.holeDiameter) ? D.holeDiameter : SOCKETS[0][1], n); changed(true); });
          opts.append(hint(tr('Der Boden ist für dieses Loch zu klein, er wird voll gedruckt.')), grow);
        }
        else if (d !== D.holeDiameter) opts.append(hint(tr('Gedruckt wird das Loch für {name}.', { name: SOCKETS.find(s => s[1] === d)[0] })));
      }
      if (D.floor !== 'none' && !(strand && n > 0.6)) {
        const row = strand ? chips([[0, tr('aus')], [2, tr('an')]], D.wallFoot > 0 ? 2 : 0, v => { D.wallFoot = v; changed(true); }) : chips(WALL_FOOT.map(([v, nm]) => [v, tr(nm)]), D.wallFoot || 0, v => { D.wallFoot = v; changed(true); });
        row.title = strand ? tr('Grundring und Boden 2 mm hoch, verbinden Boden und Wand') : tr('Zusatzlinien innen in den ersten 2 mm, verbinden Boden und Wand');
        opts.append(sub(tr('Verstärkung')), row);
        const f = footFor(D, n);
        if (f < (D.wallFoot || 0) && (!strand || !f)) opts.append(hint(f ? tr('Neben dem Loch ist Platz für {n} Linien Verstärkung.', { n: f }) : tr('Neben dem Loch ist kein Platz für die Verstärkung, sie entfällt.')));
      }
      if (fit) lampOpts(opts, fit);
      if (!strand) floorAdv(opts, n);
    }
    function floorAdv(box, n) {
      const A = D.adv || {};
      const m = more(tr('Erweitert'), 'boden');
      m.add(expHint(tr('Diese Einstellungen sind am Drucker nur teilweise getestet.')));
      if (D.floor !== 'none') m.add(slider({ label: tr('Bodenlagen'), value: A.floorLayers ?? FLOOR_LAYERS[2], min: FLOOR_LAYERS[0], max: FLOOR_LAYERS[1], step: 1, on: (v, fin) => { if (!fin) return; setAdv('floorLayers', v === FLOOR_LAYERS[2] ? null : v); changed(true); } }));
      if (D.floor === 'lamp' && holeFor(D, n)) m.add(slider({ label: tr('Speichen'), value: A.spokes || 0, min: 0, max: SPOKES_MAX, step: 1, title: tr('Stege von der Wand zum Loch statt vollem Boden, 0 heisst aus'), on: (v, fin) => { if (!fin) return; setAdv('spokes', v || null); changed(true); } }));
      const okLock = lockAllowed(D, n);
      if (okLock) m.add(toggle(tr('Drehverschluss oben'), !!A.lock, on => { setAdv('lock', on || null); changed(true); }, tr('Kragen mit vier Kanälen am oberen Rand, passend zur Fussplatte. Die Form wird kopfüber als Lampenfuss gedruckt.')));
      if (!okLock) m.add(hint(tr('Der Drehverschluss braucht mindestens {h} mm Höhe.', { h: LOCK_MIN_HEIGHT })));
      else if (A.lock) m.add(el('div', { class: 'ftools' }, [el('button', { type: 'button', class: 'ghost', text: tr('Passende Fussplatte drucken'), onclick: () => setSpecial('fussplatte') })]));
      box.append(m.el);
    }
    function quiet() {
      if (hist.commit(D)) updateUndo();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => store.set(STORE, packDesign(D)), 600);
      drawOpts();
    }
    function lampOpts(box, fit) {
      const parts = [['lampFoot', tr('Fuss'), fit.foot], ['lampDiffuser', tr('Diffusor'), fit.diffusor]];
      const row = el('div', { class: 'chips two', role: 'group' });
      for (const [k, label, ok] of parts) {
        const b = el('button', { type: 'button', 'aria-pressed': String(!!D[k] && ok), text: label, disabled: !ok });
        b.addEventListener('click', () => { D[k] = !D[k]; quiet(); });
        row.append(b);
      }
      box.append(sub(tr('Lampenteile als STL')), row);
      const diffH = lampDiffuserHeight(D, fit);
      const num = (label, value, min, max, on) => {
        const inp = el('input', { type: 'number', min, max, step: 1, value, inputmode: 'numeric', 'aria-label': tr('{name} Höhe', { name: label }) });
        inp.addEventListener('change', () => { const v = Math.round(clamp(+inp.value || value, min, max)); inp.value = v; on(v); });
        return el('label', { class: 'mm' }, [el('span', { text: label }), inp, el('i', { text: 'mm' })]);
      };
      const sizes = [];
      if (D.lampFoot && fit.foot) sizes.push(num(tr('Fuss'), D.lampFootHeight, FOOT_RANGE[0], FOOT_RANGE[1], v => { D.lampFootHeight = v; quiet(); }));
      if (D.lampDiffuser && fit.diffusor) sizes.push(num(tr('Diffusor'), diffH, 10, fit.diffMax, v => { D.lampDiffuserHeight = v; quiet(); }));
      if (sizes.length) box.append(el('div', { class: 'sizes' }, sizes));
      box.append(el('div', { class: 'lampview', html: lampSvg(fit, D.lampFoot && fit.foot ? D.lampFootHeight : 0, D.lampDiffuser && fit.diffusor ? diffH : 0) }));
      if (!fit.diffusor) box.append(hint(tr('Für einen Diffusor ist die Form an der engsten Stelle zu schmal.')));
      box.append(hint(D.lampFoot || D.lampDiffuser ? tr('Nach dem Speichern erscheint rechts ein eigener Knopf für das Zip. Fuss mit Kabelausschnitt, Diffusor passt durch die engste Stelle.') : tr('Passend zum Boden: Fuss mit Kabelausschnitt, Diffusor passt durch die engste Stelle.')));
    }
    drawOpts();
    painters.floor = drawOpts;
  }

  function formen() { const v = store.get(STORE_FORMEN, []); return Array.isArray(v) ? v : []; }
  function gallery(box) {
    box.append(el('div', { class: 'ghead' }, [
      el('button', { type: 'button', class: 'ghost', html: `${svg('0 0 16 16', '<path d="M10 3L5 8l5 5"/>')} ${tr('Zurück')}`, onclick: () => { ui.gallery = false; render(); } }),
      el('strong', { text: tr('Meine Formen') })]));
    const msg = el('p', { class: 'hint' });
    const saveBtn = el('button', { type: 'button', class: 'primary', text: tr('„{name}“ speichern', { name: D.name }) });
    saveBtn.addEventListener('click', () => {
      const list = formen();
      let thumb = '';
      try { thumb = sf ? renderThumb(viewer, previewSurface(spiralParams(D, { nozzle: getCtx().nozzle }), getCtx(), { cols: 120, rows: 70, follow: true }), { size: 96, color: D.color, look: lookOf() }) : ''; } catch { }
      const i = D.formId ? list.findIndex(f => f.id === D.formId) : -1;
      let name = D.name;
      if (i < 0 && list.some(f => f.name === name)) {
        for (let k = 2; list.some(f => f.name === name); k++) name = `${D.name} ${k}`;
      }
      const id = i >= 0 ? list[i].id : NEW_ID(), was = { name: D.name, formId: D.formId };
      D.name = name; D.formId = id; delete D.autoName;
      const entry = { id, name, date: new Date().toISOString().slice(0, 10), thumb, design: packDesign(D) };
      if (i >= 0) list[i] = entry; else list.unshift(entry);
      if (!store.set(STORE_FORMEN, list)) { Object.assign(D, was); msg.textContent = tr('Der Speicher des Browsers ist voll. Alte Formen löschen oder exportieren.'); return; }
      if (name !== was.name) changed(true); else { hist.base.formId = id; store.set(STORE, packDesign(D)); }
      render();
    });
    box.append(saveBtn);
    const list = formen();
    const grid = el('div', { class: 'fgrid' });
    for (const f of list) {
      const open = el('button', { type: 'button', class: 'tpl large', title: tr('{name} öffnen', { name: f.name }) }, [el('span', { class: 'ti' }, f.thumb ? el('img', { alt: '', src: f.thumb, width: 80, height: 80 }) : null), el('span', { class: 'tn', text: f.name }), el('small', { text: f.date })]);
      open.addEventListener('click', () => { try { const nd = unpackDesign(f.design); nd.formId = f.id; ui.gallery = false; applyDesign(nd, { frame: true }); } catch (e) { msg.textContent = tr('Lässt sich nicht öffnen: {msg}', { msg: tMsg(e.message) }); } });
      const del = el('button', { type: 'button', class: 'del', title: tr('{name} löschen', { name: f.name }), 'aria-label': tr('{name} löschen', { name: f.name }), html: svg('0 0 16 16', '<path d="M4 4l8 8M12 4l-8 8"/>') });
      del.addEventListener('click', () => {
        if (del.dataset.armed) { store.set(STORE_FORMEN, formen().filter(x => x.id !== f.id)); render(); return; }
        del.dataset.armed = '1'; del.title = tr('Nochmal tippen zum Löschen');
        msg.textContent = tr('Nochmal auf das Kreuz tippen löscht „{name}“.', { name: f.name });
        setTimeout(() => { delete del.dataset.armed; del.title = tr('{name} löschen', { name: f.name }); }, 2500);
      });
      grid.append(el('div', { class: 'fitem' }, [open, del]));
    }
    if (!list.length) box.append(hint(tr('Noch nichts gespeichert.')));
    box.append(grid, msg);
    box.append(el('div', { class: 'ftools' }, [
      el('button', { type: 'button', class: 'ghost', text: tr('Als Datei sichern'), disabled: !list.length && !D, onclick: async () => {
        const data = { sliceup: 'formen', version: 1, formen: list.length ? list.map(f => ({ name: f.name, date: f.date, design: f.design })) : [{ name: D.name, design: packDesign(D) }] };
        try { await saveFile('sliceup_formen.json', JSON.stringify(data)); msg.textContent = tr('Gesichert.'); } catch (e) { msg.textContent = e && e.code === 'declined' ? tr('Abgebrochen.') : tr('Ging nicht: {msg}', { msg: tMsg(String(e.message || e)) }); }
      } }),
      el('button', { type: 'button', class: 'ghost', text: tr('Datei laden'), onclick: async () => {
        try {
          const txt = await openFile('.json,application/json');
          if (!txt) return;
          const o = JSON.parse(txt);
          const items = Array.isArray(o.formen) ? o.formen : o.profile ? [{ name: o.name || tr('Form'), design: o }] : [];
          if (!items.length) throw new Error(tr('keine Formen in der Datei'));
          const cur = formen();
          for (const it of items) { unpackDesign(it.design); cur.unshift({ id: NEW_ID(), name: it.name || it.design.name || tr('Form'), date: it.date || new Date().toISOString().slice(0, 10), thumb: '', design: it.design }); }
          store.set(STORE_FORMEN, cur);
          render();
        } catch (e) { msg.textContent = tr('Datei lässt sich nicht lesen: {msg}', { msg: tMsg(e.message) }); }
      } })
    ]));
  }

  function tool() {
    if (!active || view !== 'form' || ui.gallery) return null;
    if (ui.step === 'form') return ui.formSub === 'grundriss' ? null : ui.cageEdit ? 'cage+profile' : 'profile';
    return null;
  }
  function updateHint() {
    if (!hintEl) return;
    const t = tool();
    const texts = {
      profile: tr('Blaue Punkte ziehen formt die Seite. Doppelklick auf die Linie setzt einen Punkt, auf einen Punkt entfernt ihn.'),
      'cage+profile': tr('Hellblaue Rasterpunkte ziehen beult die Wand an dieser Stelle, dunkelblaue formen die Seite.')
    };
    hintEl.textContent = texts[t] || tr('Ziehen dreht, Mausrad oder zwei Finger zoomen.');
    updateRaster();
  }
  function resampleCage(c, cols, rows) {
    if (!c || c.f.every(v => Math.abs(v - 1) < 1e-3)) return { cols, rows, f: new Array(cols * rows).fill(1) };
    const f = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i / cols * c.cols, y = rows > 1 ? j / (rows - 1) * (c.rows - 1) : 0;
      const i0 = Math.floor(x), fx = x - i0, j0 = Math.min(c.rows - 2, Math.floor(y)), fy = c.rows > 1 ? y - j0 : 0;
      const at = (jj, ii) => c.f[Math.max(0, Math.min(c.rows - 1, jj)) * c.cols + ((ii % c.cols) + c.cols) % c.cols];
      const v = (1 - fy) * ((1 - fx) * at(j0, i0) + fx * at(j0, i0 + 1)) + fy * ((1 - fx) * at(j0 + 1, i0) + fx * at(j0 + 1, i0 + 1));
      f.push(+v.toFixed(3));
    }
    return { cols, rows, f };
  }
  function updateRaster() {
    if (!rasterEl) return;
    const show = active && view === 'form' && !ui.gallery && !ui.newView && ui.step === 'form' && ui.formSub !== 'grundriss';
    rasterEl.hidden = !show;
    if (!show) return;
    rasterEl.innerHTML = '';
    const on = el('button', { type: 'button', class: 'rtoggle', 'aria-pressed': String(!!ui.cageEdit), title: tr('Raster aus Punkten um das Modell: ein Punkt beult die Wand an seiner Stelle'), html: `${svg('0 0 20 20', '<rect x="3" y="3" width="14" height="14" rx="2"/><path d="M3 8h14M3 12.5h14M8 3v14M12.5 3v14"/>')}<span>${tr('Raster')}</span>` });
    on.addEventListener('click', () => { ui.cageEdit = !ui.cageEdit; saveUi(); handlesDirty = true; updateHint(); viewer.request(); });
    rasterEl.append(on);
    if (!ui.cageEdit) return;
    const c = cageOf();
    const stepper = (label, val, min, max, set) => {
      const minus = el('button', { type: 'button', class: 'rstep', 'aria-label': tr('{name} weniger', { name: label }), text: '−', disabled: val <= min, onclick: () => set(val - 1) });
      const plus = el('button', { type: 'button', class: 'rstep', 'aria-label': tr('{name} mehr', { name: label }), text: '+', disabled: val >= max, onclick: () => set(val + 1) });
      return el('div', { class: 'rgroup' }, [el('span', { class: 'rlab', text: label }), minus, el('strong', { class: 'rval', text: String(val) }), plus]);
    };
    rasterEl.append(
      stepper(tr('rundum'), c.cols, 3, 24, v => { D.cage = resampleCage(D.cage, v, c.rows); changed(true); handlesDirty = true; updateRaster(); }),
      stepper(tr('Höhe'), c.rows, 2, 10, v => { D.cage = resampleCage(D.cage, c.cols, v); changed(true); handlesDirty = true; updateRaster(); }),
      el('button', { type: 'button', class: 'rstep wide', text: tr('Zurücksetzen'), disabled: !D.cage || D.cage.f.every(v => Math.abs(v - 1) < 1e-3), onclick: () => { if (D.cage) { D.cage = { ...D.cage, f: D.cage.f.map(() => 1) }; changed(true); updateRaster(); } } }));
  }
  const cageOf = () => D.cage || { cols: 8, rows: 4, f: new Array(32).fill(1) };
  const wallZ = zRel => (sf ? sf.zTop : 0) + zRel * (D.height - (sf ? sf.zTop : 0));
  const zRelOf = z => clamp((z - (sf ? sf.zTop : 0)) / Math.max(1, D.height - (sf ? sf.zTop : 0)), 0, 1);
  const ptAt = (u, r, z) => ({ x: sf.center.x + r * Math.cos(u * TAU), y: sf.center.y + r * Math.sin(u * TAU), z });

  function updateHandles(force = false) {
    const t = tool();
    const showProfile = t === 'profile' || t === 'cage+profile';
    profH.setVisible(showProfile && !!sf);
    cageH.setVisible(t === 'cage+profile' && !!sf);
    if (!sf || !t) return;
    const cam = viewer.camera.position, key = `${cam.x.toFixed(2)},${cam.y.toFixed(2)},${cam.z.toFixed(2)}`;
    if (!force && !handlesDirty && key === lastCam) return;
    lastCam = key; handlesDirty = false;
    const sh = getShape(), off = 0.8 + (D.pattern !== 'none' && !STRAND_MODES.has(D.mode) ? Math.max(0, D.patternDepth) : 0);
    if (showProfile) {
      if (!drag || drag.kind !== 'profile') uSil = silhouetteU(viewer, sf.center);
      const pts = D.profile.map(([, z]) => { const zr = z / D.height; return ptAt(uSil, sh.base(uSil, zr) + off, wallZ(zr)); });
      const line = [];
      for (let i = 0; i <= 64; i++) { const zr = i / 64; line.push(ptAt(uSil, sh.base(uSil, zr) + off, wallZ(zr))); }
      profH.set(pts, { lines: [line] });
    }
    if (t === 'cage+profile') {
      const { cols, rows } = cageOf(), c = sf.center;
      const dir = { x: cam.x - c.x, y: cam.y - c.y };
      const dl = Math.hypot(dir.x, dir.y) || 1;
      const nodes = [], map = [], rings = [];
      for (let j = 0; j < rows; j++) {
        const zr = j / (rows - 1), ring = [];
        for (let i = 0; i <= cols; i++) {
          const u = (i % cols) / cols, p = ptAt(u, sh.base(u, zr) + off, wallZ(zr));
          ring.push(p);
          if (i < cols && (Math.cos(u * TAU) * dir.x + Math.sin(u * TAU) * dir.y) / dl > -0.15) { nodes.push(p); map.push(j * cols + i); }
        }
        rings.push(ring);
      }
      cageH.map = map;
      cageH.set(nodes, { lines: rings });
    }
  }
  viewer.onFrame(() => { if (active && view === 'form') updateHandles(); });

  const dom = viewer.renderer.domElement;
  const host3d = viewer.host;
  const xy = e => [e.clientX, e.clientY];
  host3d.addEventListener('pointerdown', e => {
    const t = tool();
    if (!t || e.button !== 0 || !sf) return;
    const [x, y] = xy(e);
    let started = null;
    if (t === 'cage+profile') {
      const i = cageH.hit(x, y);
      if (i >= 0) {
        if (!D.cage) D.cage = cageOf();
        const k = cageH.map[i], cols = D.cage.cols, rows = D.cage.rows, j = Math.floor(k / cols), ii = k % cols;
        const zr = j / (rows - 1), u = ii / cols, sh = getShape();
        started = { kind: 'cage', k, j, u, z: wallZ(zr), r0: sh.base(u, zr), off: 0.8 + (D.pattern !== 'none' && !STRAND_MODES.has(D.mode) ? Math.max(0, D.patternDepth) : 0), f0: D.cage.f.slice() };
      }
    }
    if (!started && (t === 'profile' || t === 'cage+profile')) {
      const i = profH.hit(x, y);
      if (i >= 0) {
        const sh = getShape(), [r, z] = D.profile[i];
        started = { kind: 'profile', i, mult: sh.base(uSil, z / D.height) / r, off: 0.8 + (D.pattern !== 'none' && !STRAND_MODES.has(D.mode) ? Math.max(0, D.patternDepth) : 0) };
        profH.setHot(i);
      }
    }
    if (!started) return;
    drag = started;
    e.stopImmediatePropagation();
    e.preventDefault();
    try { host3d.setPointerCapture(e.pointerId); } catch { }
    dom.style.cursor = 'grabbing';
  }, { capture: true });

  host3d.addEventListener('pointermove', e => {
    const [x, y] = xy(e);
    if (!drag) {
      if (!active) return;
      const t = tool();
      if (!t || !sf) { body.setBrush(0, 0, 0); return; }
      if (t === 'profile' || t === 'cage+profile') {
        const ci = t === 'cage+profile' ? cageH.hit(x, y) : -1;
        const i = ci >= 0 ? -1 : profH.hit(x, y);
        if (i !== profH.hot) profH.setHot(i);
        if (ci !== cageH.hot) cageH.setHot(ci);
        dom.style.cursor = i >= 0 || ci >= 0 ? 'grab' : '';
      }
      return;
    }
    e.preventDefault();
    if (drag.kind === 'profile') {
      const th = uSil * TAU, c = sf.center;
      const p = rayPlane(viewer, x, y, { x: c.x, y: c.y, z: 0 }, { x: -Math.sin(th), y: Math.cos(th), z: 0 });
      if (!p) return;
      const rs = (p.x - c.x) * Math.cos(th) + (p.y - c.y) * Math.sin(th);
      const zr = zRelOf(p.z) * D.height;
      const last = drag.i === D.profile.length - 1;
      setPoint(drag.i, (rs - drag.off) / drag.mult, last ? Math.max(10, p.z) : zr);
      changed(false);
    } else if (drag.kind === 'cage') {
      const c = sf.center;
      const p = rayPlane(viewer, x, y, { x: c.x, y: c.y, z: drag.z }, { x: 0, y: 0, z: 1 });
      if (!p) return;
      const r = Math.max(1, (p.x - c.x) * Math.cos(drag.u * TAU) + (p.y - c.y) * Math.sin(drag.u * TAU));
      const ratio = clamp((r - drag.off) / drag.r0, 0.3, 3);
      D.cage.f[drag.k] = +clamp(drag.f0[drag.k] * ratio, 0.3, 2.5).toFixed(3);
      changed(false);
    }
  });
  const endDrag = () => {
    if (!drag) return;
    drag = null;
    dom.style.cursor = '';
    changed(true);
  };
  host3d.addEventListener('pointerup', endDrag);
  host3d.addEventListener('pointercancel', endDrag);
  host3d.addEventListener('pointerleave', () => {
    if (drag) return;
    body.setBrush(0, 0, 0);
    if (profH.hot >= 0) profH.setHot(-1);
    if (cageH.hot >= 0) cageH.setHot(-1);
  });
  host3d.addEventListener('dblclick', e => {
    const t = tool();
    if (t !== 'profile' && t !== 'cage+profile') return;
    const [x, y] = xy(e);
    const i = profH.hit(x, y);
    if (i >= 0) { removePoint(i); return; }
    const h = body.pick(x, y);
    if (!h) return;
    const z = zRelOf(h.z) * D.height;
    if (z < 2 || z > D.height - 2 || D.profile.some(p => Math.abs(p[1] - z) < 2)) return;
    const r = profileCurve()(z / D.height);
    D.profile.push([+r.toFixed(2), +z.toFixed(2)]);
    D.profile.sort((a, b) => a[1] - b[1]);
    changed(true);
  });

  function frameBody() {
    if (!body.mesh.geometry.boundingBox) return;
    viewer.frame(body.mesh.geometry.boundingBox.clone(), 1.3);
  }

  render();
  queueThumbs();

  return {
    job: () => (special ? specialJob(special, special === 'fussplatte' ? lockRing() : null) : designToJob(D, { nozzle: getCtx().nozzle, material: getCtx().material, printer: getCtx().printer })),
    get design() { return D; },
    get special() { return special; },
    name: () => (special ? tr(SPECIALS.find(x => x[0] === special)[1]) : D.name),
    color: () => D.color,
    setColor(hexc) { D.color = hexc; body.setFilament(hexc); changed(true); if (ui.step === 'oberflaeche' && !ui.gallery && !ui.newView) render(); },
    refresh({ frame = false } = {}) {
      if (fitOrig) { D.profile = fitOrig.profile.map(p => [...p]); D.height = fitOrig.height; shape = null; }
      updatePreview(false);
      if (fitOrig && !fitted) {
        fitOrig = null; fitNote = null;
        if (hist.commit(D)) updateUndo();
        store.set(STORE, packDesign(D));
        if (painters.sizes) painters.sizes();
        showInfo();
      }
      if (frame) frameBody();
      if (ui.step === 'druckart') render();
    },
    activate(on) {
      active = on;
      body.setVisible(on && view === 'form');
      if (!on) { profH.setVisible(false); cageH.setVisible(false); }
      if (bigWrap) { bigWrap.hidden = !on; if (on && bigWrap.fit) bigWrap.fit(); }
      handlesDirty = true;
      updateHint();
      viewer.request();
    },
    setView(v) {
      view = v;
      body.setVisible(active && v === 'form');
      if (v !== 'form') { profH.setVisible(false); cageH.setVisible(false); }
      handlesDirty = true;
      updateHint();
      viewer.request();
    },
    setOverhang(on) { ui.overhang = on; saveUi(); body.setOverhang(on); },
    relabel() { steps.setAttribute('aria-label', tr('Schritte')); steps.innerHTML = ''; lampCache = null; render(); },
    repaint() { for (const f of Object.values(painters)) f(); viewer.request(); },
    get overhang() { return ui.overhang; },
    frameBody,
    hasSurface: () => !!sf
  };
}

function strokeToOutline(stroke, sym, mirror) {
  const B = 360, r = new Array(B).fill(0), hit = new Array(B).fill(false);
  for (const [x, y] of stroke) {
    const d = Math.hypot(x, y);
    if (d < 0.05) continue;
    const k = Math.floor((((Math.atan2(y, x) / TAU) % 1 + 1) % 1) * B) % B;
    r[k] = Math.max(r[k], d); hit[k] = true;
  }
  if (hit.filter(Boolean).length < 10) return null;
  const sec = B / sym;
  const val = new Array(B).fill(0), cnt = new Array(B).fill(0);
  for (let k = 0; k < B; k++) if (hit[k]) for (let j = 0; j < sym; j++) {
    for (const kk of mirror ? [k % sec, (sec - (k % sec)) % sec] : [k % sec]) {
      const t = Math.round(kk + j * sec) % B; val[t] += r[k]; cnt[t]++;
    }
  }
  for (let k = 0; k < B; k++) val[k] = cnt[k] ? val[k] / cnt[k] : NaN;
  const known = val.map((v, k) => [k, v]).filter(([, v]) => Number.isFinite(v));
  if (known.length < 3) return null;
  for (let k = 0; k < B; k++) if (!Number.isFinite(val[k])) {
    let a = known[known.length - 1], b = known[0];
    for (let i = 0; i < known.length; i++) if (known[i][0] > k) { b = known[i]; a = known[(i - 1 + known.length) % known.length]; break; }
    const span = ((b[0] - a[0]) + B) % B || B, t = ((k - a[0]) + B) % B / span;
    val[k] = a[1] + (b[1] - a[1]) * t;
  }
  const sm = val.map((_, k) => (val[(k + B - 2) % B] + val[(k + B - 1) % B] + val[k] + val[(k + 1) % B] + val[(k + 2) % B]) / 5);
  const mx = Math.max(...sm);
  const out = [];
  for (let k = 0; k < 180; k++) { const kk = k * 2, th = kk / B * TAU, rr = Math.max(0.2, sm[kk] / mx); out.push([+(rr * Math.cos(th)).toFixed(4), +(rr * Math.sin(th)).toFixed(4)]); }
  return out;
}
