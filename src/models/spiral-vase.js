import { PathBuilder, stadium, rect, circle } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { patternValue, PATTERN_NAMES, baseShape, gridSampler, decalSampler } from '../surface.js';
import { LOCK, channelDepth } from './lamp-lock.js';
import { fillConcentric } from '../concentric.js';

const TAU = Math.PI * 2;
const r4 = v => Math.round(v * 10000) / 10000;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth01 = t => { const u = clamp01(t); return u * u * (3 - 2 * u); };

export const SURFACE_MODES = Object.freeze(['smooth', 'swell', 'stitches', 'distortion', 'columns', 'coil', 'vortex']);
export const VORTEX_MOTIONS = Object.freeze(['circle', 'eight', 'zigzag', 'radial', 'star']);
export const FLOOR_TYPES = Object.freeze(['solid', 'lamp', 'none']);
const UNCLAMPED = new Set(['fuzzy']);

export const SPIRAL_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  diameter: 70,
  height: 80,
  profile: null,
  outline: 'round',
  sides: 6,
  rounding: 0,
  petals: 6,
  petalDepth: 0.25,
  petalRound: 0.5,
  aspect: 1,
  outlineRotate: 0,
  outlineBottom: 1,
  outlineTop: 1,
  twist: 0,
  cage: null,
  layerHeight: null,
  lineWidth: null,
  speed: 40,
  minTurnTime: 6,
  segLength: null,
  fan: null,
  shapeLimit: 0,
  overhangLimit: 50,
  floor: 'solid',
  floorLayers: 3,
  floorSpeed: 20,
  firstLayerHeight: null,
  firstLayerSpeed: 15,
  floorFollowsPattern: false,
  holeDiameter: 42,
  spokes: 0,
  pattern: 'none',
  patternDepth: 1,
  patternCount: 12,
  patternPeriod: null,
  patternWave: 0.25,
  patternOutward: false,
  patternSlant: 0,
  patternOffset: 0,
  patternBottom: 0,
  patternTop: 0,
  patternFadeIn: 3,
  patternFadeOut: 0,
  seed: 1,
  mask: null,
  paint: null,
  paintDepth: 1.5,
  decals: null,
  mode: 'smooth',
  swellAmp: 1.5,
  swellCount: 6,
  swellDrift: 0,
  stitchSpacing: 8,
  stitchDepth: 1,
  stitchLength: 4,
  stitchShape: 0.5,
  stitchOffset: 'brick',
  distortionDrift: 0.15,
  distortionAmplify: 0.1,
  columnSpacing: 7.5,
  columnHeight: 2,
  columnFactor: 1.6,
  columnSpeed: 1.25,
  columnLean: 4,
  threadFactor: 0.18,
  threadSpeed: 50,
  coilRadius: 1.2,
  coilPitch: 3,
  vortexRadius: 0.6,
  vortexPitch: 2.5,
  vortexMotion: 'circle',
  vortexGap: 0,
  vortexDrift: 0,
  vortexOval: 1,
  vortexShape: 1,
  vortexRatio: 1,
  vortexSpread: 0.5,
  vortexLock: false,
  vortexShift: 0.5,
  vortexPoints: 5,
  vortexPhase: 0,
  vortexSink: 0,
  vortexRadial: 0,
  vortexRigid: false,
  vortexInner: 0.45,
  swellAmpTop: null,
  swellThickTop: null,
  swellFlow: null,
  swellFlowTop: null,
  swellThick: 1,
  swellThickPeriod: 6,
  swellThickInvert: false,
  modeFadeIn: 0,
  modeFadeOut: 0,
  modeTop: 0,
  lock: false,
  bedZone: null,
  wallFoot: 0,
  wallFootHeight: 2,
  nozzleTemp: null,
  bedTemp: null
});

const FAN = { PLA: 100, PETG: 60, TPU: 80 };
const BED_ZONE = { PLA: 0, PETG: 25, TPU: 0 };

const SWELL_GAP = 0.6;
export const SWELL_SLOPE_MAX = 0.3;
export const swellMaxAmp = (diameter, count) => +(SWELL_SLOPE_MAX * diameter / (2 * Math.max(1, count))).toFixed(2);
const SWELL_RAMP = 8;

export const VORTEX_FILL_MAX = 0.6;
export function vortexOffset(ph, a, motion, o = {}) {
  const c = Math.cos(ph), sn = Math.sin(ph);
  if (motion === 'radial') return [a * c, 0];
  if (motion === 'zigzag') {
    const tri = 2 / Math.PI * Math.asin(Math.max(-1, Math.min(1, sn)));
    const sh = o.shape ?? 1;
    return [0, a * (tri + (sn - tri) * sh)];
  }
  if (motion === 'star') {
    const k = o.points ?? 5, inner = o.inner ?? 0.45, m = 2 * k;
    const vx = i => { const t = Math.PI + Math.PI * i / k, r = i % 2 ? inner : 1; return [r * Math.cos(t), r * Math.sin(t)]; };
    const f = ((ph / TAU) % 1 + 1) % 1 * m, i = Math.floor(f), e = f - i;
    const [x0, y0] = vx(i), [x1, y1] = vx(i + 1);
    return [a * (x0 + (x1 - x0) * e + 1 - (o.sink ?? 0)), a * (y0 + (y1 - y0) * e) - (o.pitch ?? 0) * ph / TAU];
  }
  if (motion === 'eight') {
    const k = c < 0 ? (o.ratio ?? 1) : 1;
    return [a * k * c, (o.spread ?? 0.5) * a * k * Math.sin(2 * ph)];
  }
  return [a * c, a * (o.oval ?? 1) * sn];
}
const vortexOpts = p => ({ oval: p.vortexOval, shape: p.vortexShape, ratio: p.vortexRatio, spread: p.vortexSpread, points: p.vortexPoints, inner: p.vortexInner, pitch: p.vortexPitch, sink: p.vortexSink });

export function vortexFill(a, pitch, gap, motion, w, o = {}) {
  const N = 96;
  let len = 0, dMin = Infinity, dMax = -Infinity, ps = 0, pd = 0;
  for (let i = 0; i <= N; i++) {
    const ph = TAU * i / N;
    const [dr, dt] = vortexOffset(ph, a, motion, o);
    const s = pitch * i / N + dt;
    if (i) len += Math.hypot(s - ps, dr - pd);
    ps = s; pd = dr;
    dMin = Math.min(dMin, dr); dMax = Math.max(dMax, dr);
  }
  len += gap;
  return w * len / ((dMax - dMin + w) * (pitch + gap));
}

export function resolveSpiralParams(params = {}, ctx = {}, notes = null) {
  const unknown = Object.keys(params).filter(k => !(k in SPIRAL_DEFAULTS));
  if (unknown.length) throw new Error(`Spiralvase: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...SPIRAL_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p[k] = v;
  const n = Number(ctx.nozzle) || 0.4;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.layerHeight == null) p.layerHeight = +(0.5 * n).toFixed(3);
  if (p.lineWidth == null) p.lineWidth = +(1.2 * n).toFixed(3);
  if (p.firstLayerHeight == null) p.firstLayerHeight = +Math.min(0.3 * n / 0.4, 0.6 * n).toFixed(3);
  if (p.fan == null) p.fan = FAN[ctx.material] ?? 100;
  if (p.bedZone == null) p.bedZone = BED_ZONE[ctx.material] ?? 0;
  if (!SURFACE_MODES.includes(p.mode)) throw new Error(`Spiralvase: mode ${p.mode} unbekannt (${SURFACE_MODES.join(', ')})`);
  if (!PATTERN_NAMES.includes(p.pattern)) throw new Error(`Spiralvase: Muster ${p.pattern} unbekannt (${PATTERN_NAMES.join(', ')})`);
  if (!FLOOR_TYPES.includes(p.floor)) throw new Error(`Spiralvase: floor ${p.floor} unbekannt (${FLOOR_TYPES.join(', ')})`);
  if (!['columns', 'brick', 'diagonal'].includes(p.stitchOffset)) throw new Error("Spiralvase: stitchOffset 'columns', 'brick' oder 'diagonal'");
  if (!VORTEX_MOTIONS.includes(p.vortexMotion)) throw new Error(`Spiralvase: vortexMotion ${p.vortexMotion} unbekannt (${VORTEX_MOTIONS.join(', ')})`);
  if (p.mode === 'vortex' && p.vortexMotion !== 'zigzag' && p.vortexRadius > 0 && Number.isFinite(p.vortexPitch) && p.vortexPitch > 0 && Number.isFinite(p.vortexGap)) {
    const w = Number.isFinite(p.lineWidth) && p.lineWidth > 0 ? p.lineWidth : 1.2 * n;
    if (vortexFill(p.vortexRadius, p.vortexPitch, p.vortexGap, p.vortexMotion, w, vortexOpts(p)) > VORTEX_FILL_MAX) {
      let lo = p.vortexPitch, hi = 40;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (vortexFill(p.vortexRadius, m, p.vortexGap, p.vortexMotion, w, vortexOpts(p)) > VORTEX_FILL_MAX) lo = m; else hi = m; }
      const np = Math.ceil(hi * 10) / 10;
      if (notes) notes.push(`Vortex: Vorschub ${p.vortexPitch} mm ist bei ${p.vortexRadius} mm Schlaufe und ${w} mm Linie zu dicht, das Material tuermt sich und die Duese faehrt ins Teil. Auf ${np} mm erhoeht`);
      p.vortexPitch = np;
    }
  }
  const fine = p.pattern !== 'none' || p.mask || p.paint || (p.decals && p.decals.length) || ['stitches', 'distortion', 'coil'].includes(p.mode) || (p.outline !== 'round' && p.outline != null);
  if (p.segLength == null) p.segLength = p.mode === 'vortex' ? +Math.min(0.5, (p.vortexPitch + 2 * Math.PI * p.vortexRadius) / 10).toFixed(3) : p.mode === 'swell' && p.pattern === 'none' && !p.paint && !(p.decals && p.decals.length) ? (fine ? 0.8 : 1.5) : p.pattern === 'fuzzy' ? 0.35 : fine ? 0.5 : 0.9;
  for (const k of ['diameter', 'height', 'layerHeight', 'lineWidth', 'speed', 'segLength', 'floorSpeed', 'firstLayerHeight', 'firstLayerSpeed',
    'patternCount', 'stitchSpacing', 'stitchLength', 'columnSpacing', 'columnHeight', 'columnFactor', 'columnSpeed', 'threadFactor', 'threadSpeed', 'coilPitch', 'holeDiameter', 'aspect', 'vortexPitch', 'swellThick']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Spiralvase: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  for (const k of ['patternDepth', 'swellAmp', 'paintDepth', 'patternFadeIn', 'patternFadeOut', 'patternBottom', 'patternTop', 'minTurnTime', 'coilRadius', 'rounding', 'stitchShape', 'distortionAmplify', 'outlineBottom', 'outlineTop', 'vortexRadius', 'vortexGap', 'swellThickPeriod', 'modeFadeIn', 'modeFadeOut', 'modeTop', 'bedZone', 'wallFoot', 'wallFootHeight']) {
    if (!(Number.isFinite(p[k]) && p[k] >= 0)) throw new Error(`Spiralvase: ${k} muss eine Zahl ab 0 sein (ist ${p[k]})`);
  }
  for (const k of ['twist', 'patternSlant', 'patternOffset', 'outlineRotate', 'patternWave', 'swellDrift', 'stitchDepth', 'columnLean', 'vortexDrift']) {
    if (!Number.isFinite(p[k])) throw new Error(`Spiralvase: ${k} muss eine Zahl sein (ist ${p[k]})`);
  }
  if (Math.abs(p.patternSlant) > 75) throw new Error('Spiralvase: patternSlant hoechstens 75 Grad');
  if (!(p.overhangLimit >= 20 && p.overhangLimit <= 90)) throw new Error('Spiralvase: overhangLimit 20 bis 90 Grad');
  if (!(Number.isInteger(p.floorLayers) && p.floorLayers >= 1 && p.floorLayers <= 20)) throw new Error('Spiralvase: floorLayers ganze Zahl 1 bis 20');
  if (!(Number.isInteger(p.swellCount) && p.swellCount >= 1)) throw new Error('Spiralvase: swellCount ganze Zahl ab 1');
  if (!(Number.isInteger(p.spokes) && p.spokes >= 0 && p.spokes <= 24)) throw new Error('Spiralvase: spokes ganze Zahl 0 bis 24');
  if (p.swellThick > 4) throw new Error('Spiralvase: swellThick hoechstens 4');
  if (!(Number.isFinite(p.vortexShift) && p.vortexShift >= 0 && p.vortexShift < 1)) throw new Error('Spiralvase: vortexShift 0 bis unter 1');
  for (const k of ['swellAmpTop', 'swellFlow', 'swellFlowTop']) if (p[k] != null && !(Number.isFinite(p[k]) && p[k] >= 0)) throw new Error(`Spiralvase: ${k} muss eine Zahl ab 0 sein`);
  if (p.swellThickTop != null && !(Number.isFinite(p.swellThickTop) && p.swellThickTop >= 1 && p.swellThickTop <= 4)) throw new Error('Spiralvase: swellThickTop 1 bis 4');
  if (p.vortexRadius > (p.vortexMotion === 'star' ? 8 : 4)) throw new Error(`Spiralvase: vortexRadius hoechstens ${p.vortexMotion === 'star' ? 8 : 4} mm`);
  if (!(Number.isInteger(p.vortexPoints) && p.vortexPoints >= 3 && p.vortexPoints <= 8)) throw new Error('Spiralvase: vortexPoints 3 bis 8');
  for (const [k, lo, hi] of [['vortexInner', 0.2, 0.9], ['vortexSink', 0, 1], ['vortexRadial', 0, 1], ['vortexOval', 0.3, 2.5], ['vortexShape', 0, 1], ['vortexRatio', 0.2, 1], ['vortexSpread', 0.1, 1.5]]) {
    if (!(Number.isFinite(p[k]) && p[k] >= lo && p[k] <= hi)) throw new Error(`Spiralvase: ${k} ${lo} bis ${hi}`);
  }
  if (!Number.isInteger(p.wallFoot) || p.wallFoot > 6) throw new Error('Spiralvase: wallFoot ganze Zahl 0 bis 6');
  if (p.lock) {
    if (p.mode === 'columns') throw new Error('Spiralvase: Drehverschluss geht nicht mit Saeulen');
    if (p.floor === 'none') throw new Error('Spiralvase: Drehverschluss braucht einen Boden');
    if (p.height < LOCK.collar + LOCK.blend + 10) throw new Error(`Spiralvase: Drehverschluss braucht mindestens ${LOCK.collar + LOCK.blend + 10} mm Hoehe`);
    p.patternTop = Math.max(p.patternTop, LOCK.collar);
    p.patternFadeOut = Math.max(p.patternFadeOut, LOCK.blend);
    p.modeTop = Math.max(p.modeTop, LOCK.collar);
    p.modeFadeOut = Math.max(p.modeFadeOut, LOCK.blend);
  }
  if (p.layerHeight > 0.75 * n) throw new Error(`Spiralvase: layerHeight hoechstens 0.75 x Duese (${(0.75 * n).toFixed(2)})`);
  if (p.mode === 'swell' && p.swellAmp > 0 && Number.isFinite(p.diameter)) {
    const amax = swellMaxAmp(p.diameter, p.swellCount);
    if (p.swellAmp > amax + 1e-9) {
      if (notes) notes.push(`Sinus: Hub ${p.swellAmp} mm ist bei ${p.swellCount} Wellen und ${p.diameter} mm Durchmesser zu steil, die Duese streift die Lage darunter. Auf ${amax} mm begrenzt`);
      p.swellAmp = amax;
    }
  }
  if (p.mode === 'swell' && p.swellAmp > 0) {
    const lim = SWELL_GAP * p.layerHeight;
    if (Math.abs(2 * p.swellAmp * Math.sin(p.swellDrift * Math.PI / 360)) > lim + 1e-9) {
      const d = Math.sign(p.swellDrift) * Math.floor(20 * Math.asin(Math.min(1, lim / (2 * p.swellAmp))) * 180 / Math.PI) / 10;
      if (notes) notes.push(`Swell: Wandern ${p.swellDrift} Grad ist bei ${p.swellAmp} mm Hub zu viel, die Duese wuerde in die Lage darunter tauchen. Auf ${Math.abs(d)} Grad begrenzt (mehr Wandern geht mit weniger Hub)`);
      p.swellDrift = d;
    }
  }
  return p;
}

export function wallGeometry(p) {
  const z0 = p.firstLayerHeight, h = p.layerHeight;
  const zTop = p.floor === 'none' ? z0 : r4(z0 + (p.floorLayers - 1) * h);
  const wallH = p.height - zTop;
  const turns = Math.max(1, Math.ceil(wallH / h - 1e-6));
  return { z0, zTop, wallH, turns, hW: wallH / turns };
}

export function shapeOf(p, geo = wallGeometry(p)) {
  const R0 = p.diameter / 2;
  const bs = baseShape(p.shapeLimit > 0 ? { ...p, limitAngle: p.shapeLimit, limitHeight: geo.wallH } : p, R0);
  const { prof, outl, twist } = bs;
  const lock = p.lock ? lockShape(bs.base, geo.wallH) : null;
  const base = lock ? lock.base : bs.base;
  const mask = gridSampler(p.mask, 1);
  const paint = p.paint ? gridSampler(p.paint, 0) : null;
  const decal = decalSampler(p.decals);
  const period = p.patternPeriod ?? (TAU * R0 / p.patternCount);
  const po = { N: Math.max(1, Math.round(p.patternCount)), period, wave: p.patternWave, seed: p.seed, index: 0 };
  const slant = Math.tan(p.patternSlant * Math.PI / 180) / (TAU * R0);
  const off = p.patternOffset / 360;
  const { zTop, wallH } = geo;
  const hasPattern = p.pattern !== 'none' && p.patternDepth > 0;
  const fadeAt = z => {
    const zz = z - zTop;
    let fb = 1;
    if (!p.floorFollowsPattern) {
      const a = zz - p.patternBottom;
      fb = a <= 0 ? 0 : p.patternFadeIn > 0 ? smooth01(a / p.patternFadeIn) : 1;
    }
    const b = wallH - zz - p.patternTop;
    const ft = b <= 0 ? 0 : p.patternFadeOut > 0 ? smooth01(b / p.patternFadeOut) : 1;
    return Math.min(fb, ft);
  };
  const dc = { cover: 0 };
  const relief = (u, z, zRel, index = 0, rLocal = R0) => {
    let d = 0, cover = 0;
    if (decal) { d += decal(u, z, zTop, wallH, rLocal, dc); cover = dc.cover; }
    if (hasPattern && cover < 1) {
      const fd = fadeAt(z);
      if (fd > 0) {
        po.index = index;
        let v = patternValue(p.pattern, u + off + slant * (z - zTop) - twist * zRel / TAU, z, po);
        if (p.patternOutward) v = (v + 1) / 2;
        d += v * p.patternDepth * mask(u, zRel) * fd * (1 - cover);
      }
    }
    if (paint) d += paint(u, zRel) * p.paintDepth;
    if (lock) d += channelDepth(u, zTop + wallH - z, lock.Rc);
    return d;
  };
  const hasRelief = hasPattern || !!paint || !!decal || !!lock;
  return { base, relief, R0, prof, outl, period, zTop, wallH, hasRelief, lockRadius: lock ? lock.Rc : null };
}

export function lockInfo(params = {}, ctx = {}) {
  const p = resolveSpiralParams({ ...params, lock: true }, ctx);
  const S = shapeOf(p);
  return { ringRadius: +S.lockRadius.toFixed(3), bodyLine: p.lineWidth };
}

export function lockShape(base, wallH) {
  let Rc = Infinity;
  let Rmax = 0;
  for (let i = 0; i < 128; i++) { const r = base(i / 128, 1); Rc = Math.min(Rc, r); Rmax = Math.max(Rmax, r); }
  const blend = Math.min(wallH - LOCK.collar - 5, Math.max(LOCK.blend, 1.6 * (Rmax - Rc)));
  const a = LOCK.collar / wallH, b = (LOCK.collar + blend) / wallH;
  return {
    Rc,
    base: (u, zRel) => {
      const d = 1 - zRel;
      if (d >= b) return base(u, zRel);
      const t = d <= a ? 1 : smooth01((b - d) / (b - a));
      return t >= 1 ? Rc : base(u, zRel) + (Rc - base(u, zRel)) * t;
    }
  };
}

function circAt(S, zRel) {
  let sum = 0;
  for (let i = 0; i < 32; i++) sum += S.base(i / 32, zRel);
  return TAU * sum / 32 + 1e-9;
}

const clampStep = p => (p.overhangLimit >= 89.5 || UNCLAMPED.has(p.pattern) ? Infinity : Math.tan(p.overhangLimit * Math.PI / 180));

export function limitStep(Y0, x0, x1, s) {
  const d0 = x0 - Y0, dx = x1 - x0;
  if (Math.abs(d0) < 1e-9) return Math.abs(dx) <= s ? x1 : Y0 + Math.sign(dx) * s;
  const sg = Math.sign(d0), rate = dx - sg * s;
  if (rate * sg >= 0) return Y0 + sg * s;
  const f = -d0 / rate;
  if (f >= 1) return Y0 + sg * s;
  if (Math.abs(dx) <= s) return x1;
  return Y0 + sg * s * f + Math.sign(dx) * s * (1 - f);
}

function dropLoops(pts, cx, cy) {
  const n = pts.length, keep = [];
  let prev = Math.atan2(pts[0].y - cy, pts[0].x - cx), a = 0, max = -Infinity;
  for (let i = 0; i < 2 * n; i++) {
    const q = pts[i % n], ang = Math.atan2(q.y - cy, q.x - cx);
    let d = ang - prev;
    d -= TAU * Math.round(d / TAU);
    a += d; prev = ang;
    if (a > max + 1e-9) { max = a; if (i >= n) keep.push(q); }
  }
  return keep;
}

function sampleRow(arr, M, t) {
  const x = t * M, i = Math.floor(x);
  if (i >= M) return arr[M];
  if (i < 0) return arr[0];
  return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
}

const stitchBump = (t, shape) => {
  const a = Math.abs(t);
  if (a >= 1) return 0;
  return (1 - shape) * (1 - a) + shape * Math.sqrt(1 - a * a);
};

function stitchOffsetAt(p, u, k, C, zRel, ramp) {
  const sN = Math.max(1, Math.round(C / p.stitchSpacing));
  let sShift = 0;
  if (p.mode === 'stitches') sShift = p.stitchOffset === 'brick' ? (k % 2) * 0.5 : p.stitchOffset === 'diagonal' ? k * 0.25 : 0;
  if (p.mode === 'distortion') sShift = k * p.distortionDrift;
  const pos = u * sN - sShift;
  const off = (pos - Math.round(pos)) * C / sN;
  let depth = p.stitchDepth;
  if (p.mode === 'distortion') depth *= 1 + p.distortionAmplify * 10 * Math.sin(Math.PI * zRel);
  return depth * stitchBump(off / (p.stitchLength / 2), p.stitchShape) * ramp;
}

export function buildSpiralVase(params = {}, ctx = {}) {
  const warnings = [];
  const p = resolveSpiralParams(params, ctx, warnings);
  const n = Number(ctx.nozzle) || 0.4;
  const geo = wallGeometry(p);
  const S = shapeOf(p, geo);
  const cx = p.centerX, cy = p.centerY;
  const h = p.layerHeight, w = p.lineWidth;
  const b = new PathBuilder({ defaults: { role: 'Outer wall', fan: 0, temp: p.nozzleTemp } });
  const pt = (u, r, z) => ({ x: r4(cx + r * Math.cos(u * TAU)), y: r4(cy + r * Math.sin(u * TAU)), z: r4(z) });

  let layer = 1;
  const z0 = geo.z0, zTop = geo.zTop;
  const ringPts = (zRel, z, inset, follow) => {
    const C = TAU * S.R0;
    const M = Math.max(90, Math.ceil(C / Math.min(p.segLength, 1)));
    const rAt = (u, k) => { const rb = S.base(u, zRel); return rb + (follow ? S.relief(u, z, zRel, k, rb) : 0); };
    const out = [];
    for (let k = 0; k <= M; k++) {
      const u = (k % M) / M;
      const r = rAt(u, k);
      if (!inset) { out.push(pt(u, Math.max(0.5, r), z)); continue; }
      if (k === M) break;
      const du = 0.5 / M, rp = (rAt(u + du, k) - rAt(u - du, k)) / (2 * du * TAU);
      const L = Math.hypot(r, rp), c = Math.cos(u * TAU), s = Math.sin(u * TAU);
      const a = Math.max(0.5, r - inset * r / L), e = inset * rp / L;
      out.push({ x: r4(cx + a * c - e * s), y: r4(cy + a * s + e * c), z: r4(z) });
    }
    if (!inset) return out;
    const kept = dropLoops(out, cx, cy);
    kept.push(kept[0]);
    return kept;
  };
  const circlePts = (r, z, u0 = 0) => {
    const M = Math.max(48, Math.ceil(TAU * r / 0.8));
    const out = [];
    for (let k = 0; k <= M; k++) out.push(pt(u0 + k / M, r, z));
    return out;
  };
  if (p.floor !== 'none') {
    const holeR = p.floor === 'lamp' ? p.holeDiameter / 2 : 0;
    if (holeR) {
      let rMin = Infinity;
      for (let i = 0; i < 180; i++) rMin = Math.min(rMin, S.base(i / 180, 0));
      if (p.floorFollowsPattern) {
        for (let L = 0; L < p.floorLayers; L++) for (const q of ringPts(0, r4(z0 + L * h), 0, true)) rMin = Math.min(rMin, Math.hypot(q.x - cx, q.y - cy));
      }
      if (holeR + 3 * w > rMin) throw new Error(`Spiralvase: Loch ${p.holeDiameter} mm ist zu gross fuer den Boden (Fuss etwa ${(2 * rMin).toFixed(0)} mm)`);
    }
    const spiralFloor = (L, z, lh, first) => {
      const ring = ringPts(0, z, 0, p.floorFollowsPattern), M = ring.length - 1;
      const rC = holeR ? holeR + 0.5 * w : 0.25 * w;
      const Cp = k => pt(k / M, rC, z);
      let gMax = 0;
      for (let k = 0; k < M; k++) { const c = Cp(k); gMax = Math.max(gMax, Math.hypot(ring[k].x - c.x, ring[k].y - c.y)); }
      const N = Math.max(1, Math.round(gMax / (0.95 * w)));
      const tAt = j => Math.min(1, Math.max(0, (j - M) / (M * N)));
      const all = [];
      for (let j = 0; j <= M * (N + 2); j++) {
        const k = j % M, t = tAt(j), c = Cp(k), o = ring[k], g = Math.hypot(o.x - c.x, o.y - c.y);
        all.push({ x: r4(c.x + (o.x - c.x) * t), y: r4(c.y + (o.y - c.y) * t), w: j < M ? w : Math.max(0.3 * w, g * (t - tAt(j - M))), outer: t >= 1, fine: t > 1 - 1.5 / N });
      }
      const pts = [all[0]];
      for (let i = 1; i < all.length; i++) {
        const q = all[i], a = pts[pts.length - 1];
        if (i < all.length - 1 && Math.hypot(q.x - a.x, q.y - a.y) < (q.fine && a.fine ? 0.15 : 0.6)) { a.w = Math.max(a.w, q.w); continue; }
        pts.push(q);
      }
      const out = (p.floorLayers - 1 - L) % 2 === 0, seq = out ? pts : [...pts].reverse();
      if (L === 0) b.travelTo(seq[0].x, seq[0].y, z, { layer, comment: `Boden als Spirale ohne Absetzen: ${p.floorLayers} Lagen, ${N} Windungen` });
      else b.extrudeTo(seq[0].x, seq[0].y, z, { section: rect(0.3 * w, lh) });
      for (let i = 1; i < seq.length; i++) {
        const q = seq[i], ww = out ? q.w : seq[i - 1].w;
        b.extrudeTo(q.x, q.y, z, { section: rect(ww, lh), role: first ? 'Bottom surface' : q.outer && seq[i - 1].outer ? 'Outer wall' : 'Internal solid infill' });
      }
    };
    for (let L = 0; L < p.floorLayers; L++) {
      const lh = L === 0 ? z0 : h;
      const z = r4(z0 + L * h);
      const first = L === 0;
      b.set({ layer, role: first ? 'Bottom surface' : 'Internal solid infill', section: rect(w, lh), speed: first ? p.firstLayerSpeed : p.floorSpeed, fan: first ? 0 : Math.round(p.fan / 2), temp: p.nozzleTemp });
      if (!(holeR && p.spokes > 0)) { spiralFloor(L, z, lh, first); layer++; continue; }
      const ring = ringPts(0, z, 0, p.floorFollowsPattern);
      const walls = () => {
        if (p.mode === 'vortex' && p.vortexRadius > 0.1) {
          for (let j = Math.ceil(p.vortexRadius / (0.95 * w)); j >= 1; j--) {
            const o = ringPts(0, z, -0.95 * w * j, p.floorFollowsPattern);
            b.travelTo(o[0].x, o[0].y, z, { layer });
            for (let i = 1; i < o.length; i++) b.extrudeTo(o[i].x, o[i].y, z, { role: first ? 'Bottom surface' : 'Outer wall' });
          }
        }
        const pos = b.position;
        if (!pos || Math.hypot(ring[0].x - pos.x, ring[0].y - pos.y) > 2 * w) b.travelTo(ring[0].x, ring[0].y, z, { layer });
        else b.extrudeTo(ring[0].x, ring[0].y, z, { layer });
        for (let i = 1; i < ring.length; i++) b.extrudeTo(ring[i].x, ring[i].y, z, { role: first ? 'Bottom surface' : 'Outer wall' });
      };
      if (holeR && p.spokes > 0) walls();
      if (holeR) {
        for (const rr of [holeR + 0.5 * w, holeR + 1.45 * w]) {
          const c = circlePts(rr, z);
          b.travelTo(c[0].x, c[0].y, z, { layer });
          for (let i = 1; i < c.length; i++) b.extrudeTo(c[i].x, c[i].y, z);
        }
        if (p.spokes > 0) buildSpokes(b, p, S, ring, z, holeR + 1.45 * w, w, cx, cy);
        else fillConcentric(b, [ring, circlePts(holeR + 1.45 * w, z)], z, w * 0.95, { reverse: L % 2 === 1 });
      } else {
        fillConcentric(b, [ring], z, w * 0.95, { reverse: L % 2 === 1 });
      }
      if (!(holeR && p.spokes > 0)) walls();
      layer++;
    }
  } else {
    b.set({ layer, role: 'Outer wall', section: rect(w, z0), speed: p.firstLayerSpeed, fan: 0 });
    const ring = ringPts(0, z0, 0, true);
    b.travelTo(ring[0].x, ring[0].y, z0, { layer });
    for (let i = 1; i < ring.length; i++) b.extrudeTo(ring[i].x, ring[i].y, z0);
    layer++;
  }

  const wallH = geo.wallH;
  if (!(wallH > 2 * h)) throw new Error('Spiralvase: zu niedrig fuer Boden und Wand');

  let zw0 = zTop;
  const vortexOn = p.mode === 'vortex' && p.vortexRadius > 0;
  const vOpts = vortexOpts(p);
  const vortexMove = (pos, a) => {
    const per = p.vortexPitch + p.vortexGap;
    const f = pos - Math.floor(pos);
    if (!(a > 0) || f * per >= p.vortexPitch) return null;
    const ph = TAU * f * per / p.vortexPitch;
    let [dr, dt] = vortexOffset(ph, a, p.vortexMotion, vOpts);
    if (p.vortexGap > 0 && p.vortexMotion !== 'zigzag' && p.vortexMotion !== 'star') dr -= a;
    return [dr, dt];
  };
  let vPhase = 0;
  const footLayers = p.wallFoot > 0 && p.floor !== 'none' && p.mode !== 'columns' ? Math.min(Math.round(p.wallFootHeight / h), Math.floor(wallH / h) - 3) : 0;
  for (let L = 1; L <= footLayers; L++) {
    const z = r4(zTop + L * h), zRel = (z - zTop) / wallH;
    b.set({ layer, role: 'Outer wall', section: rect(w, h), speed: Math.min(p.speed, p.floorSpeed), fan: p.fan });
    const aF = vortexOn ? p.vortexRadius * Math.min(1, (z - zTop) / 1.5 + 0.3) * (p.modeFadeIn > 0 ? smooth01((z - zTop) / p.modeFadeIn) : 1) : 0;
    let rIn = Infinity;
    for (let i = 0; i < 180; i++) rIn = Math.min(rIn, S.base(i / 180, zRel));
    rIn -= (p.pattern !== 'none' && !p.patternOutward ? p.patternDepth : 0) + aF + (p.floor === 'lamp' ? p.holeDiameter / 2 + w : 2 * w);
    const extra = Math.max(0, Math.min(Math.ceil(p.wallFoot * (1 - (L - 1) / footLayers)), Math.floor(rIn / (0.95 * w))));
    for (let j = extra; j >= 0; j--) {
      let ring;
      if (j === 0 && aF > 0) {
        const M = Math.max(90, Math.ceil(TAU * S.R0 * Math.max(0.2, S.prof(zRel)) * 1.1 / p.segLength));
        const per = p.vortexPitch + p.vortexGap;
        ring = [];
        for (let k = 0; k <= M; k++) {
          let u = (k % M) / M;
          const rb = S.base(u, zRel);
          let r = rb + S.relief(u, z, zRel, k, rb);
          const mv = vortexMove(vPhase / per + L * p.vortexDrift + p.vortexPhase, aF);
          if (mv) { r += mv[0]; u += mv[1] / (TAU * Math.max(r, 1)); }
          ring.push(pt(u, Math.max(0.5, r), z));
          if (k < M) vPhase += TAU * rb / M;
        }
      } else ring = ringPts(zRel, z, j ? j * 0.95 * w + aF : 0, true);
      const pos = b.position;
      if (!pos || Math.hypot(ring[0].x - pos.x, ring[0].y - pos.y) > (extra + 2) * w + 2 * aF + 1) b.travelTo(ring[0].x, ring[0].y, z, { layer });
      else b.extrudeTo(ring[0].x, ring[0].y, z, { role: j ? 'Inner wall' : 'Outer wall' });
      for (let i = 1; i < ring.length; i++) b.extrudeTo(ring[i].x, ring[i].y, z, { role: j ? 'Inner wall' : 'Outer wall' });
    }
    layer++;
    zw0 = z;
  }

  if (p.mode === 'columns') {
    const res = buildColumns(b, p, S, n, zTop, layer, pt);
    return finish(p, b, res.top, warnings, n, S, res.turns, geo);
  }

  const zEnd = zTop + wallH, wallW = zEnd - zw0;
  const turns = footLayers ? Math.max(1, Math.ceil(wallW / h - 1e-6)) : geo.turns, hW = footLayers ? wallW / turns : geo.hW;
  const fadeTop = z => { const e = zEnd - z - p.modeTop; return e <= 0 && p.modeTop > 0 ? 0 : p.modeFadeOut > 0 ? smooth01(Math.max(0, e) / p.modeFadeOut) : 1; };
  const modeEnv = z => {
    const a = p.modeFadeIn > 0 ? smooth01(Math.max(0, z - zw0) / p.modeFadeIn) : 1;
    const c = fadeTop(z);
    return Math.min(a, c);
  };
  const bedF = z => p.bedZone > 0 ? Math.max(0, 1 - z / p.bedZone) : 0;
  const kOf = T => (T - 1) / (T + 1);
  const thickTop = p.swellThickTop ?? p.swellThick;
  const thickK = p.mode === 'swell' && Math.max(p.swellThick, thickTop) > 1 + 1e-6 ? kOf(Math.max(p.swellThick, thickTop)) : 0;
  const thickAt = z => p.swellThickTop == null ? kOf(p.swellThick) : kOf(p.swellThick + (thickTop - p.swellThick) * Math.min(1, Math.max(0, (z - zw0) / wallW)));
  const flowAt = z => p.swellFlow == null ? null : p.swellFlowTop == null ? p.swellFlow : p.swellFlow + (p.swellFlowTop - p.swellFlow) * Math.min(1, Math.max(0, (z - zw0) / wallW));
  const vortex = vortexOn;
  const vBase = footLayers ? zTop : zw0;
  const envV = z => footLayers ? Math.min(p.modeFadeIn > 0 ? smooth01(Math.max(0, z - zTop) / p.modeFadeIn) : 1, fadeTop(z)) : modeEnv(z);
  if (vortex && p.vortexRadius > 2.5) warnings.push(`Vortex Ausschlag ${p.vortexRadius} mm: ab etwa 3 mm beult die Wand aus und die Schlaufen wackeln`);
  if (vortex && p.vortexRadius >= 1.5 && p.vortexPitch > 2.6 * Math.max(1, p.lineWidth / 0.48) && p.vortexGap === 0) warnings.push(`Vortex: bei ${p.vortexRadius} mm Ausschlag war innen nur ein Vorschub um 2.5 mm sauber, ${p.vortexPitch} mm haengt innen durch`);
  const fullTurns = thickK > 0 ? Math.ceil(turns * (1 + thickK)) + 2 : turns;
  let index = 0;
  let pathLen = 0;
  let prev = null;
  let maxLean = 0;
  const swellA = p.mode === 'swell' ? Math.max(p.swellAmp, p.swellAmpTop ?? 0) : 0;
  if (swellA > 0 && swellA > wallH / 4) warnings.push(`Swell Hub ${swellA} mm ist gross fuer ${wallH.toFixed(0)} mm Wand`);
  const coil = p.mode === 'coil';
  if (coil) warnings.push('Coil ist experimentell, am Drucker noch nicht erprobt');
  const stitched = p.mode === 'stitches' || p.mode === 'distortion';
  const step = S.hasRelief ? clampStep(p) * hW : Infinity;
  let prevY = null, prevX = null, prevB = null, prevM = 0, clamped = 0;
  if (step < Infinity) {
    prevM = 360;
    prevY = new Float64Array(prevM + 1);
    prevX = new Float64Array(prevM + 1);
    prevB = new Float64Array(prevM + 1);
    const follow = p.floorFollowsPattern || p.floor === 'none';
    for (let i = 0; i <= prevM; i++) {
      const u = i / prevM;
      prevB[i] = S.base(u, 0);
      prevX[i] = S.relief(u, zw0, (zw0 - zTop) / wallH, i, prevB[i]);
      prevY[i] = follow ? prevX[i] : 0;
    }
  }

  const tq = [], ts = [], tv = [];
  const swellSpeed = p.mode === 'swell';
  let rowR = null, prevRowR = null, prevRowRM = 0;
  const zNom0 = (kk, t) => kk === 0 ? zw0 + hW * (0.3 + 0.7 * t) : kk >= turns ? zEnd : Math.min(zEnd, zw0 + (kk + t) * hW);
  let zRow = null, zRowM = 0, zRowMean = 0;
  const vLock = vortex && p.vortexLock;
  const starFrame = vortex && p.vortexMotion === 'star';
  const starStep = (t1, t0, zr) => { const r1 = S.base(t1, zr), r0 = S.base(t0, zr); return [r1 * Math.cos(t1 * TAU) - r0 * Math.cos(t0 * TAU), r1 * Math.sin(t1 * TAU) - r0 * Math.sin(t0 * TAU)]; };
  let vLoops = 0, vLoop = 0, vScale = 0, vTurn = 0;
  for (let k = 0; k <= fullTurns; k++) {
    if (thickK > 0 && k > 0 && zRow) { let mn = Infinity; for (let i = 0; i <= zRowM; i++) mn = Math.min(mn, zRow[i]); if (mn >= zEnd - 1e-6) break; }
    const zRelK = Math.min(1, (k * hW) / wallH);
    const C = circAt(S, zRelK);
    const M = Math.max(60, Math.min(6000, Math.ceil(TAU * S.R0 * Math.max(0.2, S.prof(zRelK)) * 1.1 / p.segLength)));
    const curY = step < Infinity ? new Float64Array(M + 1) : null;
    const curX = curY ? new Float64Array(M + 1) : null;
    const curB = curY ? new Float64Array(M + 1) : null;
    if (curY) { const e = k === 0 ? 0 : prevM; curY[0] = prevY[e]; curX[0] = prevX[e]; curB[0] = prevB[e]; }
    tq.length = 0; ts.length = 0; tv.length = 0;
    if (swellSpeed) rowR = new Float64Array(M + 1);
    let turnLen = 0;
    let cMin = Infinity, cMax = -Infinity;
    if (thickK > 0) for (let i = 0; i < 72; i++) { const v = S.base(i / 72, zRelK); cMin = Math.min(cMin, v); cMax = Math.max(cMax, v); }
    const flatC = !(cMax - cMin > 0.3);
    const rowZ = thickK > 0 ? new Float64Array(M + 1) : null;
    if (vLock) {
      let Lk = 0;
      for (let i = 1; i <= M; i++) Lk += starFrame ? Math.hypot(...starStep(i / M, (i - 1) / M, zRelK)) : TAU * S.base(i / M, zRelK) / M;
      const per = p.vortexPitch + p.vortexGap;
      vTurn = Math.max(1, Math.round(Lk / per - p.vortexShift)) + p.vortexShift;
      vScale = vTurn / Lk;
      vLoop = vLoops;
    }
    let zFirst = null;
    const zNom = (kk, t) => {
      if (!(thickK > 0)) return zNom0(kk, t);
      const below = kk === 0 || !zRow ? zw0 : sampleRow(zRow, zRowM, t);
      if (kk === k - 1) return below;
      let c = flatC ? Math.sin(p.swellCount * TAU * t) : 2 * (S.base(t, zRelK) - cMin) / (cMax - cMin) - 1;
      if (p.swellThickInvert) c = -c;
      if (p.swellThickPeriod > 0) c *= Math.cos(TAU * kk * hW / p.swellThickPeriod);
      const env = modeEnv(below) * Math.min(1, (below - zw0) / (3 * h));
      let hl = Math.min(0.75 * n, h * (1 + thickAt(below) * c * env));
      if (kk > 0 && zRow && zEnd - zRowMean < 3) hl = Math.min(h * (1 + thickK), Math.max(0.3 * h, (zEnd - below) / Math.max(1, Math.round((zEnd - zRowMean) / h))));
      if (kk === 1 && zRow) return Math.min(zEnd, zRow[zRowM] + hl * t);
      return Math.min(zEnd, kk === 0 ? zw0 + hl * (0.3 + 0.7 * t) : below + hl);
    };
    const d0 = thickK > 0 && k >= 2 && zRow ? zRow[zRowM] - zNom(k, 0) : 0;
    for (let i = (k === 0 ? 0 : 1); i <= M; i++) {
      const t = i / M;
      const z = Math.min(zEnd, zNom(k, t) + d0 * (1 - t));
      if (rowZ) rowZ[i] = z;
      if (zFirst == null) zFirst = z;
      let gap = z - (k === 0 ? zw0 : thickK > 0 ? (zRow ? sampleRow(zRow, zRowM, t) : zw0) : zNom(k - 1, t));
      const zRel = Math.min(1, (z - zTop) / wallH);
      let u = t;
      const rb = S.base(u, zRel);
      let rel = S.relief(u, z, zRel, index, rb);
      if (curY) {
        const bp = sampleRow(prevB, prevM, t), sk = k === 0 ? step * t : step;
        const c = limitStep(bp + sampleRow(prevY, prevM, t), bp + sampleRow(prevX, prevM, t), rb + rel, Math.max(sk, Math.abs(rb - bp))) - rb;
        curX[i] = rel;
        curB[i] = rb;
        if (Math.abs(c - rel) > 0.05) clamped++;
        rel = c;
        curY[i] = rel;
      }
      let r = rb + rel;
      if (stitched) r += stitchOffsetAt(p, u, k, C, zRel, Math.min(1, (z - zw0) / Math.max(h, 1)) * modeEnv(z));
      let starOff = null;
      if (vortex) {
        const a = p.vortexRadius * (starFrame ? 1 : Math.min(1, (z - vBase) / 1.5 + 0.3)) * envV(z);
        const mv = vortexMove((vLock ? vLoop : vPhase / (p.vortexPitch + p.vortexGap)) + (k + footLayers) * p.vortexDrift + p.vortexPhase, a);
        if (mv && starFrame) starOff = mv;
        else if (mv) { r += mv[0]; u += mv[1] / (TAU * Math.max(r, 1)); }
      }
      if (coil) {
        const phi = TAU * pathLen / p.coilPitch;
        u += p.coilRadius * Math.sin(phi) / (TAU * Math.max(r, 1));
        r += p.coilRadius * (1 - Math.cos(phi));
      }
      let zz = z;
      if (swellA > 0) {
        const o = swellOffset(p, swellA, z, zw0, wallW, hW, t, k) * modeEnv(z);
        const zp = k > 0 ? zNom(k - 1, t) : zw0;
        const oPrev = k > 0 ? swellOffset(p, swellA, zp, zw0, wallW, hW, t, k - 1) * modeEnv(zp) : 0;
        zz = z + o;
        gap += o - oPrev;
      }
      const q = pt(u, Math.max(0.5, r), Math.max(zz, zw0 + 0.05));
      let dsB = TAU * rb / M;
      if (starFrame) {
        let [tx, ty] = starStep(Math.min(1, t + 0.5 / M), Math.max(0, t - 0.5 / M), zRel), tl = Math.hypot(tx, ty) || 1;
        dsB = tl;
        if (starOff && vLock && p.vortexRigid) {
          const pos = vLoop + (k + footLayers) * p.vortexDrift + p.vortexPhase, back = (pos - Math.floor(pos)) / vScale / tl / M, span = p.vortexPitch / tl / M;
          [tx, ty] = starStep(t - back + span, t - back, zRel); tl = Math.hypot(tx, ty) || 1;
        }
        if (starOff) {
          const nx0 = ty / tl, ny0 = -tx / tl, cr = Math.cos(u * TAU), sr = Math.sin(u * TAU), f = p.vortexRadial;
          let nx = nx0 + (cr - nx0) * f, ny = ny0 + (sr - ny0) * f;
          const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          q.x = r4(q.x + starOff[0] * nx - starOff[1] * ny); q.y = r4(q.y + starOff[0] * ny + starOff[1] * nx);
        }
      }
      if (prev) { const d = Math.hypot(q.x - prev.x, q.y - prev.y); pathLen += d; turnLen += d; }
      if (vortex) { vPhase += dsB; if (vLock) vLoop += dsB * vScale; }
      tq.push(q);
      ts.push(gap <= w ? stadium(w, Math.max(0.02, gap)) : rect(w, gap));
      if (swellSpeed) {
        rowR[i] = r;
        const g = Math.max(0.05, gap);
        const lean = prevRowR ? (r - sampleRow(prevRowR, prevRowRM, t)) / g : 0;
        const qz = flowAt(z);
        if (qz != null) {
          const vq = qz / (w * g) * (1 - 0.35 * Math.max(0, Math.min(1, lean)));
          tv.push(Math.max(0.05, Math.min(1, Math.round(vq / p.speed * 100) / 100)));
        } else {
          const f = Math.min(1, Math.sqrt(h / g)) * (1 - 0.35 * Math.max(0, Math.min(1, lean)));
          tv.push(Math.max(0.3, Math.round(f * 20) / 20));
        }
      }
      prev = q;
      index++;
    }
    const bz = bedF(zFirst ?? zw0);
    const v = Math.min(p.speed * (1 - 0.35 * bz), turnLen / Math.max(1e-6, 1.03 * p.minTurnTime));
    const fanK = Math.min(100, Math.round(p.fan + (100 - p.fan) * bz));
    b.set({ layer: layer + k, role: 'Outer wall', fan: k === 0 ? Math.round(fanK / 2) : fanK, speed: k === 0 ? Math.min(v, p.firstLayerSpeed) : v });
    for (let j = 0; j < tq.length; j++) {
      const q = tq[j];
      if (k === 0 && j === 0) b.travelTo(q.x, q.y, q.z, { layer });
      else if (swellSpeed && tv[j] < 1) b.extrudeTo(q.x, q.y, q.z, { section: ts[j], speed: p.swellFlow != null ? Math.min(k === 0 ? Math.min(v, p.firstLayerSpeed) : v, p.speed * tv[j]) : (k === 0 ? Math.min(v, p.firstLayerSpeed) : v) * tv[j] });
      else b.extrudeTo(q.x, q.y, q.z, { section: ts[j] });
    }
    if (vLock) vLoops += vTurn;
    if (curY) { prevY = curY; prevX = curX; prevB = curB; prevM = M; }
    if (rowR) { if (k > 0 && prevRowR) rowR[0] = prevRowR[prevRowRM]; prevRowR = rowR; prevRowRM = M; }
    if (rowZ) { if (k > 0 && zRow) rowZ[0] = zRow[zRowM]; zRow = rowZ; zRowM = M; let sm = 0; for (let i = 0; i <= M; i++) sm += rowZ[i]; zRowMean = sm / (M + 1); }
    if (k > 0) {
      for (const uu of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
        const dr = Math.abs(S.base(uu, zRelK) - S.base(uu, Math.max(0, zRelK - hW / wallH)));
        maxLean = Math.max(maxLean, Math.atan2(dr, hW) * 180 / Math.PI);
      }
    }
  }
  if (maxLean > Math.max(55, p.shapeLimit > 0 ? p.shapeLimit + 1 : 0)) warnings.push(`Wand neigt sich bis ${maxLean.toFixed(0)} Grad, ab etwa 55 Grad haengt sie durch`);
  return finish(p, b, zEnd + Math.max(0, swellA), warnings, n, S, turns, geo, clamped);
}

function swellOffset(p, A, z, zTop, wallH, h, t, k) {
  if (p.swellAmpTop != null) {
    const u = Math.min(1, Math.max(0, (z - zTop) / wallH));
    const Az = p.swellAmp + (p.swellAmpTop - p.swellAmp) * u;
    const env = smooth01(Math.max(0, Math.min(1, (z - zTop) / 3, (zTop + wallH - z) / 3)));
    return Az * env * Math.sin(p.swellCount * TAU * t + (p.swellDrift * Math.PI / 180) * k);
  }
  const ramp = Math.max(5 * A + h, SWELL_RAMP);
  const env = smooth01(Math.max(0, Math.min(1, (z - zTop) / ramp, (zTop + wallH - z) / ramp)));
  return A * Math.max(0, env) * Math.sin(p.swellCount * TAU * t + (p.swellDrift * Math.PI / 180) * k);
}

function finish(p, b, top, warnings, n, S, turns, geo, clamped = 0) {
  return {
    name: 'spiral-vase',
    title: 'Eigene Form',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.layerHeight,
    layerTimeTested: null,
    warnings,
    summary: {
      center: { x: p.centerX, y: p.centerY }, top: +top.toFixed(2), turns: +turns.toFixed(1), mode: p.mode, pattern: p.pattern,
      width: +(2 * maxRadius(p, S)).toFixed(1), nozzle: n, zTop: geo.zTop, clampedPoints: clamped,
      lockRadius: S.lockRadius != null ? +S.lockRadius.toFixed(3) : null, lineWidth: p.lineWidth
    }
  };
}

function maxRadius(p, S) {
  let m = 0;
  for (let j = 0; j <= 20; j++) for (let i = 0; i < 72; i++) m = Math.max(m, S.base(i / 72, j / 20));
  let relief = p.pattern !== 'none' ? p.patternDepth : 0;
  if (p.paint) relief = Math.max(relief, p.paintDepth);
  if (p.decals) for (const d of p.decals) relief = Math.max(relief, d.depth);
  return m + relief + (p.mode === 'stitches' || p.mode === 'distortion' ? Math.max(0, p.stitchDepth) : 0) + (p.mode === 'vortex' ? Math.max(0, p.vortexRadius) : 0);
}

export function fillZigzag(b, rings, z, pitch, angleDeg, cx, cy) {
  const a = angleDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const rot = rings.map(ring => ring.map(q => ({ x: (q.x - cx) * ca + (q.y - cy) * sa, y: -(q.x - cx) * sa + (q.y - cy) * ca })));
  let ymin = Infinity, ymax = -Infinity;
  for (const q of rot[0]) { ymin = Math.min(ymin, q.y); ymax = Math.max(ymax, q.y); }
  const back = (x, y) => ({ x: r4(cx + x * ca - y * sa), y: r4(cy + x * sa + y * ca) });
  let dir = 1, lastEnd = null;
  for (let y = ymin + pitch / 2; y < ymax - pitch / 4; y += pitch) {
    const xs = [];
    for (const ring of rot) {
      for (let i = 0; i < ring.length - 1; i++) {
        const p1 = ring[i], p2 = ring[i + 1];
        if ((p1.y <= y && p2.y > y) || (p2.y <= y && p1.y > y)) xs.push(p1.x + (y - p1.y) * (p2.x - p1.x) / (p2.y - p1.y));
      }
    }
    xs.sort((m, n) => m - n);
    const segs = [];
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > pitch * 0.5) segs.push([xs[i], xs[i + 1]]);
    if (dir < 0) segs.reverse();
    for (const [x1, x2] of segs) {
      const s = back(dir > 0 ? x1 : x2, y), e = back(dir > 0 ? x2 : x1, y);
      const near = lastEnd && Math.hypot(s.x - lastEnd.x, s.y - lastEnd.y) < pitch * 2.5;
      if (near) b.extrudeTo(s.x, s.y, z);
      else b.travelTo(s.x, s.y, z);
      b.extrudeTo(e.x, e.y, z);
      lastEnd = e;
    }
    dir = -dir;
  }
}

function buildSpokes(b, p, S, ring, z, rIn, w, cx, cy) {
  const N = p.spokes, M = ring.length - 1;
  for (let s = 0; s < N; s++) {
    const u0 = (s + 0.5) / N;
    const th = u0 * TAU, dx = Math.cos(th), dy = Math.sin(th), nx = -dy, ny = dx;
    let rRim = S.base(u0, 0);
    if (p.floorFollowsPattern) {
      const x = u0 * M, j = Math.min(M - 1, Math.floor(x)), f = x - j;
      rRim = (1 - f) * Math.hypot(ring[j].x - cx, ring[j].y - cy) + f * Math.hypot(ring[j + 1].x - cx, ring[j + 1].y - cy);
    }
    const rOut = rRim - 0.6 * w;
    const lines = [-0.95 * w, 0, 0.95 * w];
    lines.forEach((o, i) => {
      const inner = { x: r4(cx + dx * rIn + nx * o), y: r4(cy + dy * rIn + ny * o) };
      const outer = { x: r4(cx + dx * rOut + nx * o), y: r4(cy + dy * rOut + ny * o) };
      const [a, c] = i % 2 ? [outer, inner] : [inner, outer];
      if (i === 0) b.travelTo(a.x, a.y, z);
      else b.extrudeTo(a.x, a.y, z);
      b.extrudeTo(c.x, c.y, z);
    });
  }
}

function columnCount(p, S, zTop) {
  const wallH = p.height - zTop;
  const rows = Math.max(1, Math.floor(wallH / p.columnHeight));
  let C = Infinity;
  for (let row = 0; row <= rows; row++) C = Math.min(C, circAt(S, Math.min(1, row * p.columnHeight / wallH)));
  return Math.max(3, Math.round(C / p.columnSpacing));
}

function buildColumns(b, p, S, n, zTop, layer, pt) {
  const wallH = p.height - zTop;
  const rows = Math.max(1, Math.floor(wallH / p.columnHeight));
  const d = p.columnFactor * n;
  const lean = Math.tan(p.columnLean * Math.PI / 180);
  const threadSec = circle(Math.sqrt(p.threadFactor) * n);
  const N = columnCount(p, S, zTop);
  let z = zTop, uLean = 0;
  let first = true;
  for (let row = 0; row < rows; row++) {
    const zRel = (z - zTop) / wallH;
    const du = p.columnHeight * lean / circAt(S, zRel);
    const zNext = z + p.columnHeight;
    const zRelN = Math.min(1, (zNext - zTop) / wallH);
    b.set({ layer: layer + row, role: 'Support', fan: 100 });
    for (let j = 0; j < N; j++) {
      const u = j / N + uLean;
      const rb0 = S.base(u, zRel);
      const r0 = rb0 + S.relief(u, z, zRel, 0, rb0);
      const u1 = u + du;
      const rb1 = S.base(u1, zRelN);
      const r1 = rb1 + S.relief(u1, zNext, zRelN, 0, rb1);
      const a = pt(u, r0, z), e = pt(u1, r1, zNext);
      if (first) { b.travelTo(a.x, a.y, a.z); first = false; }
      else b.extrudeTo(a.x, a.y, a.z, { section: threadSec, speed: p.threadSpeed, role: 'Bridge', fan: 100 });
      b.extrudeTo(e.x, e.y, e.z, { section: circle(d), speed: Math.hypot(p.columnHeight, p.columnHeight * lean) / (p.columnHeight / p.columnSpeed), role: 'Support', fan: 60, dwell: 0.3 });
    }
    uLean += du;
    z = zNext;
  }
  return { top: z, turns: rows };
}

export function previewSurface(params = {}, ctx = {}, opts = {}) {
  const p = resolveSpiralParams(params, ctx);
  const geo = wallGeometry(p);
  const S = shapeOf(p, geo);
  const H = p.height, h = p.layerHeight, hW = geo.hW;
  const cols = Math.max(8, Math.round(opts.cols || 192));
  const rows = Math.max(8, Math.round(opts.rows || Math.min(400, Math.max(40, H / 0.6))));
  const W = cols + 1, nv = (rows + 1) * W;
  const rad = new Float64Array(nv);
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), over = new Float32Array(nv), phase = new Float32Array(nv);
  const dz = H / rows;
  const step = S.hasRelief ? clampStep(p) * dz : Infinity;
  const stitched = p.mode === 'stitches' || p.mode === 'distortion';
  const swellA = p.mode === 'swell' ? p.swellAmp : 0;
  const follow = opts.follow ? (+p.twist || 0) / 360 : 0;
  let u0 = 0;
  const feat = Math.round(opts.align || 0);
  if (feat >= 2) {
    const n = 180, span = 1 / feat, zm = 0.5;
    let best = Infinity, bu = 0;
    for (let k = 0; k < n; k++) { const u = k / n * span, r = S.base(u + follow * zm, zm); if (r < best) { best = r; bu = u; } }
    const rAt = u => S.base(u + follow * zm, zm);
    let lo = bu - span / n, hi = bu + span / n;
    for (let k = 0; k < 40; k++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (rAt(a) < rAt(b)) hi = b; else lo = a; }
    bu = (lo + hi) / 2;
    const cell = 1 / cols;
    u0 = bu - Math.floor(bu / cell) * cell;
  }
  const lift = follow ? new Float64Array(nv) : null;
  const half = follow !== 0 && cols % 2 === 0;
  const shift = new Float64Array(rows + 1);
  for (let j = 0; j <= rows; j++) shift[j] = u0 + follow * clamp01((j * dz - geo.zTop) / geo.wallH);
  const at = (arr, o, x) => {
    const f = Math.floor(x), t = x - f, i = ((f % cols) + cols) % cols;
    return t < 1e-9 ? arr[o + i] : arr[o + i] + (arr[o + i + 1] - arr[o + i]) * t;
  };
  let prevY = null;
  const curY = new Float64Array(W), curX = new Float64Array(W), curB = new Float64Array(W), prevX = new Float64Array(W), prevB = new Float64Array(W);
  for (let j = 0; j <= rows; j++) {
    const z = j * dz;
    const zRel = clamp01((z - geo.zTop) / geo.wallH);
    const wall = z >= geo.zTop - 1e-9;
    const C = circAt(S, zRel);
    const k = Math.max(0, Math.floor((z - geo.zTop) / hW));
    const ds = j > 0 ? (shift[j] - shift[j - 1]) * cols : 0;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols + shift[j];
      const rb = S.base(u, zRel);
      let rel = wall || p.floorFollowsPattern ? S.relief(u, z, zRel, j * cols + (i % cols), rb) : 0;
      curX[i] = rel;
      if (prevY && step < Infinity) {
        const pb = ds ? at(prevB, 0, i + ds) : prevB[i], py = ds ? at(prevY, 0, i + ds) : prevY[i], px = ds ? at(prevX, 0, i + ds) : prevX[i];
        rel = limitStep(pb + py, pb + px, rb + rel, Math.max(step, Math.abs(rb - pb))) - rb;
      }
      curY[i] = rel;
      curB[i] = rb;
      let r = rb + rel;
      if (stitched && wall) r += stitchOffsetAt(p, u, k, C, zRel, Math.min(1, (z - geo.zTop) / Math.max(h, 1)));
      const vi = j * W + i;
      rad[vi] = Math.max(0.5, r);
      if (lift) lift[vi] = r - rb;
      uv[vi * 2] = u; uv[vi * 2 + 1] = zRel;
      phase[vi] = (z - (swellA > 0 && wall ? swellOffset(p, swellA, z, geo.zTop, geo.wallH, hW, u, k) : 0)) / hW;
    }
    prevY = prevY || new Float64Array(W);
    prevY.set(curY); prevX.set(curX); prevB.set(curB);
  }
  for (let j = 0; j <= rows; j++) {
    const z = j * dz;
    const ja = Math.max(0, j - 1), jc = Math.min(rows, j + 1);
    const span = (jc - ja) * dz;
    const da = (shift[j] - shift[ja]) * cols, dc = (shift[j] - shift[jc]) * cols;
    const za = clamp01((ja * dz - geo.zTop) / geo.wallH), zc = clamp01((jc * dz - geo.zTop) / geo.wallH);
    for (let i = 0; i <= cols; i++) {
      const vi = j * W + i, u = i / cols + shift[j], r = rad[vi];
      pos[vi * 3] = p.centerX + r * Math.cos(u * TAU);
      pos[vi * 3 + 1] = p.centerY + r * Math.sin(u * TAU);
      pos[vi * 3 + 2] = z;
      if (half && (i & 1)) continue;
      const a = da ? Math.max(0.5, S.base(u, za) + at(lift, ja * W, i + da)) : rad[ja * W + i];
      const c = dc ? Math.max(0.5, S.base(u, zc) + at(lift, jc * W, i + dc)) : rad[jc * W + i];
      over[vi] = Math.atan2(Math.abs(c - a), span) * 180 / Math.PI;
    }
    if (half) for (let i = 1; i < cols; i += 2) over[j * W + i] = (over[j * W + i - 1] + over[j * W + i + 1]) / 2;
  }
  return {
    cols, rows, pos, uv, over, phase, center: { x: p.centerX, y: p.centerY }, zTop: geo.zTop, top: H,
    layerHeight: h, lineWidth: p.lineWidth, floor: p.floor, holeR: p.floor === 'lamp' ? p.holeDiameter / 2 : 0,
    mode: p.mode, limit: p.shapeLimit > 0 ? p.shapeLimit : p.overhangLimit,
    columns: p.mode === 'columns' ? { spacing: p.columnSpacing, rowHeight: p.columnHeight, count: columnCount(p, S, geo.zTop) } : null,
    width: +(2 * maxRadius(p, S)).toFixed(1)
  };
}

export const spiralVaseModel = Object.freeze({
  name: 'spiral-vase',
  title: 'Eigene Form',
  defaults: SPIRAL_DEFAULTS,
  build: (params = {}, ctx = {}) => buildSpiralVase(params, ctx)
});
