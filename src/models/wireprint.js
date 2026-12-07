import { deepFreeze } from '../constants.js';
import { wireSettings } from '../wire-material.js';
import { wireCollisions } from '../wire-check.js';

export const WIRE_DEFAULTS = deepFreeze({
  shape: 'doppelkegel',
  centerX: null,
  centerY: null,
  diameter: 60,
  height: 60,
  ratio: null,
  sides: 0,
  twist: null,
  arc: 140,
  profile: null,
  pattern: null,
  seam: -90,
  layerHeight: null,
  spacing: null,
  theta: null,
  strand: null,
  vUp: null,
  vDown: null,
  vRing: null,
  pauseTop: null,
  pauseLow: null,
  pauseRing: null,
  fallDown: null,
  dragAlong: null,
  fan: null,
  nozzleTemp: null,
  bedTemp: null,
  maxOverhang: 45,
  ringStep: 3,
  baseLayers: 3,
  baseLines: 3,
  brim: 5,
  fit: null
});

const TAU = 2 * Math.PI, EASE = 0.3;
const r4 = v => +v.toFixed(4);

export const WIRE_SHAPES = deepFreeze({
  zylinder: { pattern: 'pfosten', profile: (R, H) => [[0, R, 1], [H, R, 1]] },
  kegel: { pattern: 'pfosten', ratio: 0.5, profile: (R, H, q) => [[0, R, 1], [H, R * q, 1]] },
  doppelkegel: { pattern: 'pfosten', ratio: 0.4, profile: (R, H, q) => [[0, R * q, 1], [H / 2, R, 1], [H, R * q, 1]] },
  korb: {
    pattern: 'pfosten', ratio: 0.45,
    profile: (R, H, q) => Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [H * t, R * (q + (1 - q) * t ** 1.6), i === 0 || i === 12 ? 1 : 0]; })
  },
  schale: {
    pattern: 'pfosten', ratio: 0.22,
    profile: (R, H, q) => {
      const stem = Math.max(7, R * q), foot = stem * 1.8, zf = H * 0.35, neck = Math.min(R * 0.45, stem + H * 0.15), zn = zf + (neck - stem);
      const out = [[0, foot, 1], [zf * 0.3, stem, 1], [zf, stem, 1], [zn, neck, 1]];
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        out.push([zn + (H - zn) * t, neck + (R - neck) * Math.sin(Math.PI / 2 * t), i === 12 ? 1 : 0]);
      }
      return out;
    }
  },
  band: { pattern: 'pfosten', open: true, twist: 90, profile: (R, H) => [[0, R, 1], [H, R, 1]] }
});

export function resolveWireParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in WIRE_DEFAULTS));
  if (unknown.length) throw new Error(`Drahtgitter: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...WIRE_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
  const shape = WIRE_SHAPES[p.shape];
  if (!shape && !p.profile) throw new Error(`Drahtgitter: unbekannte Form ${p.shape} (vorhanden: ${Object.keys(WIRE_SHAPES).join(', ')})`);
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 90;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 90;
  for (const k of ['diameter', 'height', 'ringStep', 'maxOverhang']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Drahtgitter: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  const W = wireSettings({
    material: ctx.material || 'PLA', nozzle: ctx.nozzle || 0.4, profile: ctx.profile || null, fit: p.fit,
    overrides: Object.fromEntries(['layerHeight', 'spacing', 'theta', 'strand', 'vUp', 'vDown', 'vRing', 'pauseTop', 'pauseLow', 'pauseRing', 'fallDown', 'dragAlong', 'fan']
      .filter(k => p[k] != null).map(k => [k, p[k]]).concat(p.nozzleTemp != null ? [['temp', p.nozzleTemp]] : []).concat(p.bedTemp != null ? [['bed', p.bedTemp]] : []))
  });
  const hMax = W.head.freeHeight - W.head.margin;
  if (W.layerHeight + W.fallDown > hMax + 1e-9) throw new Error(`Drahtgitter: Lagenhoehe ${W.layerHeight} mm plus Vorhalt ${W.fallDown} mm ist groesser als die freie Duesenhoehe minus Sicherheit (${hMax.toFixed(2)} mm)`);
  if (W.pauseTop > 2 || W.pauseLow > 2 || W.pauseRing > 2) throw new Error('Drahtgitter: Pausen hoechstens 2 s, sonst zieht der Drucker zurueck und der Strang reisst');
  p.pattern = p.pattern || shape?.pattern || 'pfosten';
  if (!['pfosten', 'dreieck'].includes(p.pattern)) throw new Error(`Drahtgitter: Muster ${p.pattern} unbekannt (pfosten, dreieck)`);
  p.open = !!shape?.open;
  if (p.twist == null) p.twist = shape?.twist ?? 0;
  if (p.ratio == null) p.ratio = shape?.ratio ?? 1;
  const R = p.diameter / 2;
  p.profilePoints = (p.profile || shape.profile(R, p.height, p.ratio)).map(([z, r, f]) => [z, r, f ? 1 : 0]).sort((a, b) => a[0] - b[0]);
  if (p.profilePoints.some(([, r]) => !(r > 0))) throw new Error('Drahtgitter: Radius im Profil muss ueberall > 0 sein');
  p.wire = W;
  return p;
}

const radiusAt = (prof, z) => {
  if (z <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) {
    if (z <= prof[i][0]) {
      const [za, ra] = prof[i - 1], [zb, rb] = prof[i];
      return zb === za ? rb : ra + (rb - ra) * (z - za) / (zb - za);
    }
  }
  return prof[prof.length - 1][1];
};

export function shapeContour(p, z) {
  const r = radiusAt(p.profilePoints, z);
  const rot = (p.seam + p.twist * z / p.height) * Math.PI / 180;
  const pts = [];
  const poly = a => {
    if (!(p.sides >= 3)) return r;
    const w = TAU / p.sides, t = ((a - rot) % w + w) % w - w / 2;
    return r * Math.cos(Math.PI / p.sides) / Math.cos(t);
  };
  if (p.open) {
    const span = p.arc * Math.PI / 180, n = Math.max(24, Math.ceil(r * span / 0.8));
    for (let i = 0; i <= n; i++) {
      const a = rot + Math.PI / 2 - span / 2 + span * i / n;
      pts.push([p.centerX + r * Math.cos(a), p.centerY + r * Math.sin(a)]);
    }
    return makeContour(pts, false);
  }
  const n = Math.max(72, Math.ceil(TAU * r / 0.8));
  for (let i = 0; i < n; i++) {
    const a = rot + TAU * i / n, rr = poly(a);
    pts.push([p.centerX + rr * Math.cos(a), p.centerY + rr * Math.sin(a)]);
  }
  return makeContour(pts, true);
}

export function makeContour(pts, closed, us = null) {
  if (us) return { pts, closed, us, cum: null, len: pts.reduce((s, q, i) => i ? s + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0, 0) + (closed && pts.length > 1 ? Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) : 0) };
  const cum = [0];
  const m = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { pts, closed, cum, len: cum[cum.length - 1] };
}

export function pointAt(c, u) {
  const uu = c.closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u));
  if (c.us) return pointAtNodes(c, uu);
  const s = uu * c.len;
  let lo = 0, hi = c.cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (c.cum[mid] <= s) lo = mid; else hi = mid; }
  const a = c.pts[lo], b = c.pts[(lo + 1) % c.pts.length];
  const seg = c.cum[lo + 1] - c.cum[lo];
  const t = seg > 0 ? (s - c.cum[lo]) / seg : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function pointAtNodes(c, uu) {
  const us = c.us, n = us.length, P = c.pts;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  if (!c.closed) {
    if (uu <= us[0]) return P[0];
    for (let i = 1; i < n; i++) if (uu <= us[i]) return lerp(P[i - 1], P[i], (uu - us[i - 1]) / (us[i] - us[i - 1] || 1));
    return P[n - 1];
  }
  for (let i = 0; i < n; i++) {
    const a = us[i], b = i + 1 < n ? us[i + 1] : us[0] + 1;
    const x = uu < a ? uu + 1 : uu;
    if (x >= a && x <= b) return lerp(P[i], P[(i + 1) % n], (x - a) / (b - a || 1));
  }
  return P[0];
}

export function nodeContour(B, nodes, closed) {
  const us = [...new Set(nodes.map(u => closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u))).map(u => +u.toFixed(9)))].sort((a, b) => a - b);
  return makeContour(us.map(u => pointAt(B, u)), closed, us);
}

export function blendContour(a, b, t) {
  const n = Math.max(a.pts.length, b.pts.length, 96);
  const pts = [];
  const last = a.closed ? n : n + 1;
  for (let i = 0; i < last; i++) {
    const u = i / n, pa = pointAt(a, u), pb = pointAt(b, u);
    pts.push([pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t]);
  }
  return makeContour(pts, a.closed);
}

export function offsetContour(c, d) {
  const n = c.pts.length, out = [];
  let area = 0;
  for (let i = 0; i < n; i++) { const a = c.pts[i], b = c.pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sign = c.closed ? (area > 0 ? 1 : -1) : 1;
  for (let i = 0; i < n; i++) {
    const pPrev = c.pts[c.closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const pNext = c.pts[c.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], l = Math.hypot(tx, ty) || 1;
    out.push([c.pts[i][0] + sign * d * ty / l, c.pts[i][1] - sign * d * tx / l]);
  }
  return makeContour(out, c.closed);
}

export function sliceHeights(p, z0) {
  const H = p.height, h = p.wire.layerHeight;
  const marks = [...new Set(p.profilePoints.filter(q => q[2]).map(q => q[0]).concat([H]))].filter(z => z > z0 + 0.5 * h).sort((a, b) => a - b);
  const zs = [];
  let from = z0;
  for (const m of marks) {
    const n = Math.max(1, Math.ceil((m - from) / h - 1e-9));
    for (let i = 1; i <= n; i++) zs.push(from + (m - from) * i / n);
    from = m;
  }
  return zs;
}

function nodeCount(c, sMin, sTarget, prev) {
  const lo = c.closed ? 3 : 1;
  const fit = m => m >= lo && c.len / m >= sMin - 1e-9;
  if (prev) {
    if (fit(prev * 2) && c.len / (prev * 2) >= sTarget * 0.9) return prev * 2;
    if (fit(prev) && c.len / prev <= Math.max(sTarget * 1.5, sMin * 2.05)) return prev;
    if (!fit(prev) && prev % 2 === 0 && fit(prev / 2)) return prev / 2;
  }
  let m = Math.max(lo, Math.round(c.len / sTarget));
  while (m > lo && !fit(m)) m--;
  return fit(m) || !c.closed ? m : 0;
}

export function buildWireprint(params = {}, ctx = {}) {
  const p = resolveWireParams(params, ctx);
  const W = p.wire, nozzle = ctx.nozzle || 0.4, d = W.strand;
  const LH = nozzle >= 0.6 ? 0.4 : 0.2, LW = +(nozzle * 1.06).toFixed(2);
  const V1 = nozzle >= 0.6 ? 10 : 15, VB = nozzle >= 0.6 ? 15 : 25;
  const segs = [], warnings = [];
  let layer = 1, pos = null;
  const base = { flow: 1, fan: 0, temp: W.temp, extruder: 0, role: 'Outer wall', accel: null, dwell: 0, retract: null, wipe: false, comment: null };
  const sec = { model: 'circle', d, w: d, h: d };
  const mv = (x, y, z, o = {}) => { segs.push({ ...base, type: 'travel', speed: null, x: r4(x), y: r4(y), z: r4(z), layer, ...o }); pos = [x, y, z]; };
  const ex = (x, y, z, o = {}) => { segs.push({ ...base, type: 'extrude', x: r4(x), y: r4(y), z: r4(z), layer, ...o }); pos = [x, y, z]; };
  const wire = (x, y, z, speed, dwell = 0, { flowScale = 1, ...o } = {}) => ex(x, y, z, { speed, dwell, section: sec, fan: W.fan, role: 'Bridge', flow: +(W.flowFactor * flowScale).toFixed(3), ...o });

  const nb = p.baseLayers, zBase = nb * LH;
  const c0 = shapeContour(p, zBase);
  const ringPath = (c, z, o, startU = 0) => {
    const n = c.pts.length, u0 = startU;
    const order = [];
    for (let i = 0; i < n; i++) order.push(pointAt(c, u0 + i / n));
    order.push(pointAt(c, u0 + (c.closed ? 1 : 1)));
    order.forEach((q, i) => (i ? ex : mv)(q[0], q[1], z, i ? o : { fan: o.fan }));
  };
  for (let L = 1; L <= nb; L++) {
    layer = L;
    const z = L * LH, o = { speed: L === 1 ? V1 : VB, section: { model: 'rect', w: LW, h: LH }, fan: L < 3 ? 0 : W.fan };
    const offs = [];
    const half = (p.baseLines - 1) / 2;
    if (L === 1) for (let k = p.brim; k >= 1; k--) offs.push((half + k) * LW);
    for (let k = half; k >= -half; k--) offs.push(k * LW);
    if (p.open) {
      const ext = L === 1 ? half + p.brim + 0.5 : half;
      const lines = [];
      for (let k = -ext; k <= ext + 1e-9; k += 1) lines.push(k * LW);
      lines.forEach((off, i) => {
        const c = offsetContour(c0, off), pts = i % 2 ? [...c.pts].reverse() : c.pts;
        pts.forEach((q, j) => (j || i ? ex : mv)(q[0], q[1], z, j || i ? o : { fan: o.fan }));
      });
    } else {
      for (const off of offs) ringPath(offsetContour(c0, off), z, o, 0);
    }
  }

  const z0 = zBase + 0.5 * d;
  const zs = sliceHeights(p, zBase);
  const tanT = Math.tan(W.theta * Math.PI / 180);
  const maxStep = h => h * Math.tan(p.maxOverhang * Math.PI / 180);
  let lower = c0, zLow = z0, uCur = 0, mPrev = null, steep = 0, helpers = 0, dropped = 0, stopped = null;
  const start = pointAt(lower, 0);
  layer++;
  mv(start[0], start[1], zLow, { fan: W.fan, dwell: W.pauseLow, comment: `Drahtgitter ${p.shape}: Muster ${p.pattern}, Lage bis ${W.layerHeight} mm, Strang ${d} mm, hoch ${W.vUp} mm/s mit ${W.pauseTop} s, schraeg ${W.vDown} mm/s, Ring ${W.vRing} mm/s, Vorhalt ${W.fallDown} mm, Nachzug ${W.dragAlong} mm, Luefter ${W.fan} %` });

  const zigzag = (A, zA, B, zB, flat) => {
    const h = zB - zA;
    const tri = p.pattern === 'dreieck' && !flat;
    const up = flat ? 0 : W.fallDown;
    const sMin = flat ? 1.5 : (tri ? 2 : 1) * (h + up) / tanT;
    let m = nodeCount(B, sMin, Math.max(W.spacing, sMin * 1.1), mPrev);
    if (!m) return false;
    const open = !B.closed;
    const vUp = flat ? W.vRing : W.vUp, vDown = flat ? W.vRing : W.vDown;
    const pTop = flat ? W.pauseRing : W.pauseTop, pLow = flat ? W.pauseRing : W.pauseLow;
    const forward = !open || uCur < 0.5;
    let U, shift, nUp, Ls, Ps;
    const layout = () => {
      U = j => open ? (forward ? j / m : 1 - j / m) : uCur + j / m;
      shift = tri ? (open ? (forward ? 0.5 / m : -0.5 / m) : 0.5 / m) : 0;
      nUp = open ? (tri ? m : m + 1) : m;
      Ls = []; Ps = [];
      for (let j = 0; j < nUp; j++) { Ls.push(pointAt(A, U(j))); Ps.push(pointAt(B, U(j) + shift)); }
      if (open && tri) Ls.push(pointAt(A, U(m)));
      if (flat) return true;
      for (let j = 0; j < nUp; j++) {
        const next = Ls[j + 1];
        if (next && (zB + up - zA) > Math.hypot(next[0] - Ps[j][0], next[1] - Ps[j][1]) * tanT * 1.02) return false;
      }
      return true;
    };
    while (!layout() && m > (open ? 1 : 3)) m--;
    for (let j = 0; j < nUp; j++) {
      const L = Ls[j], next = Ls[j + 1];
      let P = Ps[j];
      if (!flat && next && W.dragAlong > 0) {
        const dx = next[0] - P[0], dy = next[1] - P[1], len = Math.hypot(dx, dy);
        if (len > 1e-6) P = [P[0] - dx / len * W.dragAlong, P[1] - dy / len * W.dragAlong];
      }
      if (j === 0 && (Math.hypot(pos[0] - L[0], pos[1] - L[1]) > 0.05 || Math.abs(pos[2] - zA) > 0.05)) wire(L[0], L[1], zA, vDown, 0, { flowScale: 0.3 });
      if (!flat) {
        const t = Math.min(0.5, EASE / Math.max(EASE, Math.hypot(P[0] - L[0], P[1] - L[1], zB + up - zA)));
        wire(L[0] + (P[0] - L[0]) * t, L[1] + (P[1] - L[1]) * t, zA + (zB + up - zA) * t, vUp / 2, 0, { flowScale: 1.5 });
      }
      wire(P[0], P[1], zB + up, vUp, pTop);
      if (next) {
        const run = Math.hypot(next[0] - Ps[j][0], next[1] - Ps[j][1]);
        if (!flat && (zB + up - zA) > run * tanT * 1.02) steep++;
        wire(next[0], next[1], zA, vDown, pLow);
      } else if (!open) dropped++;
    }
    if (open && tri) {
      const end = pointAt(B, U(m));
      wire(end[0], end[1], zB + up, vUp, pTop);
    }
    const uEnd = open ? (tri ? U(m) : U(nUp - 1)) : U(m - 1) + shift;
    const nodes = [];
    if (open) {
      const all = [];
      for (let j = 0; j < nUp; j++) all.push(U(j) + shift);
      if (tri) all.push(U(m), U(0));
      nodes.push(...all);
    } else for (let j = 0; j < m; j++) nodes.push(U(j) + shift);
    const target = open ? (forward ? 0 : 1) : null;
    printRing(B, zB, uEnd, target, nodes, !flat && B.len < A.len * 0.98 ? Math.max(W.pauseRing, W.pauseTop) : W.pauseRing);
    uCur = open ? target : ((uEnd % 1) + 1) % 1;
    mPrev = m;
    return nodeContour(B, nodes, B.closed);
  };

  const printRing = (B, z, uFrom, uTo, nodes, pause = W.pauseRing) => {
    if (B.closed) {
      const base0 = ((uFrom % 1) + 1) % 1;
      const rel = u => { const r = ((u - base0) % 1 + 1) % 1; return r < 1e-7 ? 1 : r; };
      const order = [...new Set(nodes.map(rel).map(r => +r.toFixed(9)))].sort((x, y) => x - y);
      for (const r of order) { const q = pointAt(B, base0 + r); wire(q[0], q[1], z, W.vRing, pause); }
    } else {
      const dir = uTo > uFrom ? 1 : -1;
      const order = [...new Set(nodes.concat([uTo]).filter(u => dir * (u - uFrom) > 1e-7).map(u => +u.toFixed(9)))].sort((x, y) => dir * (x - y));
      for (const u of order) { const q = pointAt(B, u); wire(q[0], q[1], z, W.vRing, pause); }
    }
  };

  for (const zt of zs) {
    const zB = zt;
    const h = zB - zLow;
    const upper = shapeContour(p, zB);
    let dmax = 0;
    const shapeLow = shapeContour(p, zLow);
    for (let i = 0; i < 64; i++) {
      const a = pointAt(shapeLow, i / 64), b = pointAt(upper, i / 64);
      dmax = Math.max(dmax, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    const step = Math.min(p.ringStep, maxStep(h));
    if (dmax > maxStep(h) + 1e-6) {
      const n = Math.ceil(dmax / step) - 1, orig = lower;
      for (let i = 1; i <= n; i++) {
        const C = blendContour(orig, upper, i / (n + 1));
        layer++;
        const done = zigzag(lower, zLow, C, zLow, true);
        if (!done) { stopped = zB; break; }
        lower = done;
        helpers++;
      }
      if (stopped != null) break;
    }
    layer++;
    const done = zigzag(lower, zLow, upper, zB, false);
    if (!done) { stopped = zB; break; }
    lower = done;
    zLow = zB;
  }
  if (stopped != null) warnings.push({ level: 'warning', code: 'wire-small', message: `Drahtgitter: Kontur auf Z ${stopped.toFixed(1)} zu klein fuer drei Knoten, Druck endet dort` });
  if (steep) warnings.push({ level: 'warning', code: 'wire-steep', message: `Drahtgitter: ${steep} Schraegen steiler als ${W.theta} Grad` });
  const hits = wireCollisions(segs, W.head, { strand: d, contact: W.fallDown + d });
  if (hits.length) warnings.push({ level: 'warning', code: 'wire-collision', message: `Drahtgitter: ${hits.length} moegliche Kopfberuehrung(en), erste bei Segment ${hits[0].index} (${hits[0].kind}, ${hits[0].dz} mm ueber der Spitze)` });
  const last = segs[segs.length - 1];
  mv(last.x, last.y, last.z + 5, { fan: 0 });
  return {
    name: 'wireprint',
    title: `Drahtgitter ${p.shape}`,
    segments: segs,
    params: { ...p, wire: undefined },
    temps: { nozzle: W.temp, bed: W.bed },
    layerHeightRef: LH,
    layerTimeTested: true,
    auxFan: null,
    warnings,
    summary: { settings: W, slices: zs.length, helpers, dropped, steep, collisions: hits.length, top: zLow }
  };
}

export const wireprintModel = Object.freeze({
  name: 'wireprint',
  title: 'Drahtgitter',
  defaults: WIRE_DEFAULTS,
  build: buildWireprint
});
