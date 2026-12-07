import { baseShape, profileFunction, PATTERN_NAMES, TAN_MIN, TAN_MAX } from './src/surface.js';
import { swellMaxAmp } from './src/models/spiral-vase.js';
import { tk } from './i18n.js';

export const BASE_RING = 0.6;

export const MODES = ['smooth', 'swell', 'vortex', 'lace'];
export const MODE_CARDS = ['smooth', 'swell', 'vortex', 'wave'];
export const cardOf = mode => (mode === 'mesh' || mode === 'lace' ? 'wave' : mode);
export const STRAND_MODES = new Set(['mesh', 'lace']);
const OLD_MODES = { coil: 'vortex', stitches: 'vortex', distortion: 'vortex', columns: 'smooth', mesh: 'lace' };
export const VORTEX_MOTION_LABEL = [['circle', tk('Kreisend')], ['eight', tk('Acht')], ['zigzag', tk('Zickzack')]];
export const MODE_STEPS = {
  swell: [['swellCount', tk('Wellen'), [[3, '3'], [4, '4'], [6, '6'], [8, '8']], 4], ['swellThick', tk('Lagendicke'), [[1, tk('gleich')], [1.5, tk('sanft')], [2, tk('kräftig')]], 2]],
  vortex: [['vortexRadius', tk('Schlaufe'), [[0.6, tk('fein')], [1.5, tk('mittel')], [2.5, tk('grob')]], 0.6]],
  mesh: [['rowStep', tk('Reihe'), [[1, tk('fein')], [1.33, tk('mittel')], [1.67, tk('hoch')]], 1], ['passes', tk('Runden nebeneinander'), [[1, tk('einfach')], [2, tk('doppelt')], [3, tk('dreifach')]], 1]],
  lace: [['rowStep', tk('Reihe'), [[1, tk('fein')], [1.33, tk('mittel')], [1.67, tk('hoch')]], 1], ['passes', tk('Runden nebeneinander'), [[1, tk('einfach')], [2, tk('doppelt')], [3, tk('dreifach')]], 2]]
};
export const MODE_VALS = {
  swell: [['swellCount', tk('Wellen'), 3, 8, 1, 4, ''], ['swellThick', tk('Lagendicke'), 1, 2, 0.5, 2, '×']],
  vortex: [['vortexRadius', tk('Schlaufe'), 0.6, 2.5, 0.1, 0.6, 'mm']]
};
export function waveRow(D, mode, nozzle) {
  const n = Number(nozzle) || 0.4;
  const f = Math.min(1.67, Math.max(1, Number(D.modeVals.rowStep) || 1));
  if (f < 1.001 || n > 0.85) return null;
  const base = mode === 'mesh' ? 1.2 : n < 0.6 ? 0.9 : 1.0;
  return +(base * f).toFixed(2);
}
export function wavePasses(D, mode, nozzle) {
  const e = MODE_STEPS[mode].find(x => x[0] === 'passes');
  const v = Math.round(Number(D.modeVals && D.modeVals.passes));
  if ((Number(nozzle) || 0.4) > 0.6) return 1;
  return v >= 1 && v <= 3 ? v : e[3];
}
export const wavePassesFree = nozzle => (Number(nozzle) || 0.4) <= 0.6;
export function waveNotches(D) {
  const k = D.outline === 'polygon' ? Math.round(D.sides) : D.outline === 'flower' || D.outline === 'star' ? Math.round(D.petals) : 0;
  if (!(k >= 2) || Math.abs(+D.twist || 0) > 1e-6 || Math.abs((D.aspect ?? 1) - 1) > 1e-6) return null;
  const step = 360 / k, first = 90 + 180 / k + (+D.outlineRotate || 0);
  const m = Math.round((-90 - first) / step);
  return { sectorStep: k, startAngle: +(first + m * step).toFixed(4) };
}
export const modeAllowed = (mode, nozzle) => !(mode === 'mesh' && (Number(nozzle) || 0.4) > 0.45);
export const modeFor = (mode, nozzle) => (mode === 'mesh' ? 'lace' : modeAllowed(mode, nozzle) ? mode : 'smooth');
export function sinusSpeed(n) {
  n = Number(n) || 0.4;
  const q = n <= 0.8 ? 7.8 * n * n : 5 * (n / 0.8) ** 1.3;
  return Math.max(3, Math.round(q / (1.2 * n * 0.5 * n)));
}
export const swellAutoAmp = (D, nozzle) => Math.min(swellMaxAmp(2 * maxRadius(D), D.modeVals.swellCount ?? 4), +(3.75 * (Number(nozzle) || 0.4)).toFixed(1));

export const PATTERN_LABEL = {
  none: tk('Glatt'), sine: tk('Rippen'), ripples: tk('Rillen'), hwaves: tk('Wellen quer'), vwaves: tk('Wellen längs'), diamonds: tk('Rauten'),
  bumps: tk('Noppen'), bubbles: tk('Blasen'), hexagon: tk('Waben'), triangle: tk('Dreiecke'), voronoi: tk('Voronoi'), rings: tk('Ringe'),
  guilloche: tk('Guilloché'), pleats: tk('Falten'), hammered: tk('Gehämmert'), fuzzy: tk('Fuzzy'), sunflower: tk('Sonnenblume'), cluster: tk('Haufen'),
  grooves: tk('Nuten'), pyramids: tk('Pyramiden'), puffy: tk('Kissen'), scales: tk('Schuppen'), knit: tk('Strick'), weave: tk('Geflecht'), bark: tk('Rinde')
};
export const SEEDED = new Set(['voronoi', 'cluster', 'hammered', 'fuzzy', 'bark', 'bubbles']);
export const fuzzyMaxDepth = nozzle => +(0.4 * (Number(nozzle) || 0.4)).toFixed(2);
export function patternCountDepth(D, nozzle) {
  const n = Number(nozzle) || 0.4;
  const P = (Number(D.patternCell) || 1) * 2 * Math.PI * maxRadius(D) / Math.max(1, Math.round(D.patternCount));
  return Math.max(0.1, Math.floor(10 * P * P / (2 * Math.PI * Math.PI * n)) / 10);
}
export const patternDepthMax = (pattern, nozzle, D = null) => (pattern === 'fuzzy' ? fuzzyMaxDepth(nozzle) : Math.min(3, D ? patternCountDepth(D, nozzle) : 3));
export const patternDepthFor = (D, nozzle) => Math.min(D.patternDepth, patternDepthMax(D.pattern, nozzle, D));
export const WAVY = new Set(['hwaves', 'vwaves', 'grooves', 'guilloche', 'pleats', 'sine', 'ripples']);

export const PROFILE_PRESETS = {
  [tk('Zylinder')]: [[1, 0], [1, 1]],
  [tk('Bauch')]: [[0.66, 0], [0.95, 0.32], [1, 0.5], [0.75, 0.85], [0.66, 1]],
  [tk('Tulpe')]: [[0.55, 0], [0.75, 0.35], [0.97, 0.75], [1, 1]],
  [tk('Flasche')]: [[0.85, 0], [1, 0.22], [1, 0.5], [0.55, 0.78], [0.34, 0.9], [0.36, 1]],
  [tk('Kelch')]: [[0.55, 0], [0.48, 0.3], [0.7, 0.62], [1, 1]],
  [tk('Schale')]: [[0.5, 0], [0.78, 0.35], [0.96, 0.8], [1, 1]],
  [tk('Sanduhr')]: [[1, 0], [0.7, 0.5], [1, 1]],
  [tk('Kegel')]: [[1, 0], [0.62, 1]]
};

const clone = v => JSON.parse(JSON.stringify(v));

export function freshDesign() {
  return {
    v: 1, name: tk('Neue Form'), color: '#4f8cf0',
    height: 110,
    profile: [[30, 0], [41, 34], [43, 52], [32, 92], [29, 110]],
    outline: 'round', custom: null, sides: 6, rounding: 0.2, petals: 6, petalDepth: 0.2, petalRound: 0.5,
    aspect: 1, outlineRotate: 0, outlineBottom: 1, outlineTop: 1, twist: 0,
    cage: null,
    pattern: 'none', patternDepth: 1, patternCount: 16, patternCell: 1, patternWave: 0.25, patternOutward: false,
    patternSlant: 0, patternOffset: 0, patternBottom: 0, patternTop: 0, patternFadeIn: 3, patternFadeOut: 0, seed: 1,
    mode: 'smooth', modeVals: {},
    floor: 'solid', holeDiameter: 40.5, wallFoot: 0,
    lampFoot: false, lampFootHeight: 80, lampDiffuser: false, lampDiffuserHeight: 0
  };
}

export const BLANK_NAME = tk('Ohne Titel');
export function blankDesign() {
  return { ...freshDesign(), name: BLANK_NAME, height: 100, profile: [[40, 0], [40, 33.33], [40, 66.67], [40, 100]] };
}

export const profileFromPreset = (pts, maxR, H) => pts.map(([x, y]) => [+(x * maxR).toFixed(2), +(y * H).toFixed(2)]);

export const maxRadius = D => Math.max(...D.profile.map(p => p[0]));

export const ANGLE_MAX = 75;
const RAD = Math.PI / 180;
const fixAngle = a => +Math.max(-ANGLE_MAX, Math.min(ANGLE_MAX, a)).toFixed(1);
export const scaleProfile = (P, fr, fz) => P.map(p => {
  const q = [+(p[0] * fr).toFixed(2), +(p[1] * fz).toFixed(2)];
  if (p[2] != null) q.push(fixAngle(Math.atan(Math.tan(p[2] * RAD) * fr / fz) / RAD));
  if (p[2] != null && p[3] != null) q.push(p[3]);
  return q;
});
export function autoAngle(P, i) {
  const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
  return Math.atan2(b[0] - a[0], Math.max(1e-6, b[1] - a[1])) / RAD;
}
export const pointAngle = (P, i) => (P[i][2] != null ? P[i][2] : autoAngle(P, i));
const fixLen = k => +Math.max(TAN_MIN, Math.min(TAN_MAX, k)).toFixed(2);
export const pointLength = (P, i) => (P[i][2] != null && P[i][3] != null ? P[i][3] : 1);
export const setAngle = (P, i, a, k = P[i][3]) => {
  if (a == null) { P[i] = [P[i][0], P[i][1]]; return; }
  P[i] = [P[i][0], P[i][1], fixAngle(a)];
  if (k != null && Math.abs(k - 1) > 1e-3) P[i].push(fixLen(k));
};

export function designForm(D) {
  const maxR = maxRadius(D), H = D.height;
  const form = {
    profile: D.profile.map(([r, z, a, k]) => (a == null ? [+(r / maxR).toFixed(5), +(z / H).toFixed(5)] : [+(r / maxR).toFixed(5), +(z / H).toFixed(5), +(Math.atan(Math.tan(a * RAD) * H / maxR) / RAD).toFixed(4), ...(k != null ? [k] : [])])),
    outline: D.outline === 'custom' ? (D.custom && D.custom.length >= 8 ? D.custom : 'round') : D.outline,
    sides: D.sides, rounding: D.rounding, petals: D.petals, petalDepth: D.petalDepth, petalRound: D.petalRound,
    aspect: D.aspect, outlineRotate: D.outlineRotate, outlineBottom: D.outlineBottom, outlineTop: D.outlineTop, twist: D.twist
  };
  if (D.cage && D.cage.f.some(v => Math.abs(v - 1) > 1e-3)) form.cage = { cols: D.cage.cols, rows: D.cage.rows, f: D.cage.f.map(v => +v.toFixed(3)) };
  return form;
}

export function designShape(D) {
  const form = designForm(D);
  return baseShape(form, maxRadius(D));
}

function modeValues(D, mode, p) {
  for (const [k, , lo, hi, , def] of MODE_VALS[mode] || []) {
    const v = D.modeVals[k];
    p[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  }
}

export const materialAllowed = (material, printer, nozzle) => material !== 'ASA' || (printer === 'BAMBU_X2D' && Math.abs((Number(nozzle) || 0.4) - 0.8) < 1e-9);
export const materialNeedsWave = material => material === 'ASA';
export const STRAND_SHAPE_LIMIT = 60;
export const SPIRAL_SHAPE_LIMIT = 55;

export const SOCKETS = [['E27', 40.5], ['E14', 29], ['GU10', 35]];
export const WALL_FOOT = [[0, tk('aus')], [2, tk('2 Linien')], [4, tk('4 Linien')]];
const WALL_FOOT_HEIGHT = 2;

function holeRoom(D, d, nozzle, foot = 0) {
  const n = Number(nozzle) || 0.4;
  const base = designShape(D).base;
  const strand = STRAND_MODES.has(modeFor(D.mode, n));
  let rMin = Infinity;
  for (let i = 0; i < 180; i++) rMin = Math.min(rMin, base(i / 180, 0));
  const extra = foot > 0 ? foot : 0;
  const relief = strand ? 0 : (D.pattern !== 'none' && !D.patternOutward ? patternDepthFor(D, n) : 0) + (modeFor(D.mode, n) === 'vortex' ? Math.min(2.5, (Number(D.modeVals && D.modeVals.vortexRadius) || 0.6) + (n > 0.45 ? 0.6 * (n / 0.4 - 1) : 0)) : 0);
  return { need: d / 2 + (3 + extra) * 1.25 * n + 1 + relief, rMin };
}
export function holeFits(D, d, nozzle, foot = 0) {
  const { need, rMin } = holeRoom(D, d, nozzle, foot);
  return need <= rMin;
}
export function growFloorForHole(D, d, nozzle) {
  const foot = D.wallFoot > 0 ? D.wallFoot : 0;
  let grown = false;
  for (let k = 0; k < 8; k++) {
    const { need, rMin } = holeRoom(D, d, nozzle, foot);
    if (need <= rMin || !(rMin > 0)) break;
    const P = D.profile[0];
    P[0] = Math.min(400, Math.ceil((P[0] * need / rMin + 0.02) * 100) / 100);
    grown = true;
  }
  return grown;
}
export function footFor(D, nozzle) {
  const want = D.wallFoot > 0 ? D.wallFoot : 0;
  if (!want || D.floor !== 'lamp') return want;
  const d = holeFor(D, nozzle);
  if (!d) return want;
  return WALL_FOOT.map(w => w[0]).filter(f => f <= want).sort((a, b) => b - a).find(f => holeFits(D, d, nozzle, f)) || 0;
}
export function holeFor(D, nozzle) {
  const want = SOCKETS.some(s => s[1] === D.holeDiameter) ? D.holeDiameter : 40.5;
  return [want, ...SOCKETS.map(s => s[1]).filter(d => d < want).sort((a, b) => b - a)].find(d => holeFits(D, d, nozzle)) || 0;
}
export function floorParams(D, nozzle) {
  if (D.floor !== 'lamp') return { floor: D.floor === 'none' ? 'none' : 'solid' };
  const d = holeFor(D, nozzle);
  return d ? { floor: 'lamp', holeDiameter: d, spokes: 0 } : { floor: 'solid' };
}

export function lampParams(D, nozzle) {
  const strand = STRAND_MODES.has(modeFor(D.mode, nozzle));
  const params = spiralParams(D, { nozzle });
  if (strand) Object.assign(params, floorParams(D, nozzle));
  return { params, strand };
}

export function spiralParams(D, { nozzle } = {}) {
  const form = designForm(D);
  const maxR = maxRadius(D);
  const mode = modeFor(D.mode, nozzle);
  const p = { ...form, diameter: +(2 * maxR).toFixed(3), height: D.height };
  if (STRAND_MODES.has(mode)) {
    p.mode = 'smooth'; p.floor = 'none';
    p.shapeLimit = STRAND_SHAPE_LIMIT;
    return p;
  }
  p.shapeLimit = SPIRAL_SHAPE_LIMIT;
  Object.assign(p, {
    pattern: D.pattern, patternDepth: patternDepthFor(D, nozzle), patternCount: Math.round(D.patternCount), patternWave: D.patternWave,
    patternOutward: D.patternOutward, patternSlant: D.patternSlant, patternOffset: D.patternOffset, patternBottom: D.patternBottom,
    patternTop: D.patternTop, patternFadeIn: D.patternFadeIn, patternFadeOut: D.patternFadeOut, seed: D.seed,
    mode, ...floorParams(D, nozzle)
  });
  if (D.wallFoot > 0 && p.floor !== 'none') { p.wallFoot = D.wallFoot; p.wallFootHeight = WALL_FOOT_HEIGHT; }
  if (Math.abs(D.patternCell - 1) > 1e-3) p.patternPeriod = +(D.patternCell * Math.PI * 2 * maxR / Math.max(1, Math.round(D.patternCount))).toFixed(3);
  modeValues(D, mode, p);
  if (mode === 'swell') { p.swellAmp = swellAutoAmp(D, nozzle); p.speed = sinusSpeed(nozzle); }
  if (mode === 'vortex' && (Number(nozzle) || 0.4) > 0.45) {
    const f = (Number(nozzle) || 0.4) / 0.4;
    p.vortexRadius = +Math.min(2.5, p.vortexRadius + 0.6 * (f - 1)).toFixed(2);
    p.vortexPitch = +(2.5 * f).toFixed(2);
  }
  if (mode === 'vortex') p.vortexMotion = VORTEX_MOTION_LABEL.some(m => m[0] === D.modeVals.vortexMotion) ? D.modeVals.vortexMotion : 'circle';
  return p;
}

export function designToJob(D, ctx = {}) {
  const nozzle = ctx && ctx.nozzle;
  const mode = modeFor(D.mode, nozzle);
  if (STRAND_MODES.has(mode)) {
    const params = { diameter: +(2 * maxRadius(D)).toFixed(3), height: +Math.max(5, D.height - BASE_RING).toFixed(2), totalHeight: +D.height.toFixed(2), form: designForm(D) };
    Object.assign(params, floorParams(D, nozzle));
    delete params.spokes;
    const row = waveRow(D, mode, nozzle);
    if (row) params.rowHeight = row;
    params.passes = wavePasses(D, mode, nozzle);
    params.rowScale = 0.66;
    const nz = Number(nozzle) || 0.4;
    const big = nz > 0.6 && nz <= 0.85;
    const foot = big ? 0 : footFor(D, nozzle);
    if (foot > 0 && params.floor !== 'none') { params.footLoops = foot; params.baseLayers = big ? 2 : Math.max(3, Math.ceil(WALL_FOOT_HEIGHT / (0.5 * nz) - 1e-9)); }
    if (big) Object.assign(params, { baseLayers: 2, ringFlush: true, baseSpiral: true, firstTurnRamp: true, footPearl: 0.6, footPearlTurns: 8, startZone: 0, dipFrom: 0, dipZone: 0 });
    const notch = waveNotches(D);
    if (notch) Object.assign(params, notch);
    else if (D.outline !== 'round') params.sectorArc = true;
    const mat = String(ctx.material || 'PLA').toUpperCase();
    if (nz > 0.6 && mat === 'PLA') { params.fanSpan = 100; params.fanJoin = 100; if (big) params.speed = 5; }
    if (big && mat === 'PETG') Object.assign(params, { fanSpan: 90, fanJoin: 90, speed: 6.5, nozzleTemp: 220 });
    const x2d = ['BAMBU_X2D', 'BAMBU_X2DR'].includes(String(ctx.printer || ''));
    let options = null;
    if (big && x2d) params.baseTailMin = 0.8;
    if (big && x2d && mat === 'PLA') {
      Object.assign(params, { auxFan: 100, bedTemp: 60 });
      options = { auxStart: { fan: 0, layers: 3, full: 13 }, chamberRange: [20, 25] };
    }
    if (big && mat === 'ASA') {
      Object.assign(params, { speed: 6, overlap: 0.4, overhangSpeed: 0.67, fieldTime: 2.2, footPearl: 0, fanSpan: 80, fanJoin: 80, nozzleTemp: 260, bedTemp: 100, baseTailMin: 0.8 });
      options = { chamberTemp: 50 };
    }
    return options ? { model: 'lace-vase', params, options } : { model: 'lace-vase', params };
  }
  return { model: 'spiral-vase', params: spiralParams(D, { nozzle }) };
}

export function profileCurve(D) {
  const f = profileFunction(D.profile.map(([r, z, a, k]) => [Math.max(0.01, r), z, a, k]));
  return zRel => f(zRel);
}

export const sameDesign = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class History {
  constructor(D) { this.base = clone(D); this.undo = []; this.redo = []; }
  commit(D) {
    if (sameDesign(this.base, D)) return false;
    this.undo.push(this.base);
    if (this.undo.length > 80) this.undo.shift();
    this.redo.length = 0;
    this.base = clone(D);
    return true;
  }
  reset(D) { this.base = clone(D); this.undo.length = 0; this.redo.length = 0; }
  back(D) {
    if (!this.undo.length) return null;
    this.redo.push(sameDesign(this.base, D) ? this.base : clone(D));
    this.base = this.undo.pop();
    return clone(this.base);
  }
  forward() {
    if (!this.redo.length) return null;
    this.undo.push(this.base);
    this.base = this.redo.pop();
    return clone(this.base);
  }
}

export const packDesign = D => clone(D);

const GONE = ['paint', 'mask', 'pv', 'mv', 'paintDepth', 'decals', 'spokes', 'floorLayers', 'floorFollowsPattern', 'wallFootHeight', 'foot', 'lock', 'lockClear', 'fine'];
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
export function unpackDesign(o) {
  if (!o || typeof o !== 'object') throw new Error(tk('keine Form'));
  const D = { ...freshDesign(), ...clone(o) };
  for (const k of GONE) delete D[k];
  if (!Array.isArray(D.profile) || D.profile.length < 2) throw new Error(tk('Profil fehlt'));
  D.height = num(D.height, 5, 1000, 100);
  const P = D.profile.map(p => (Number.isFinite(p[2]) ? [num(p[0], 1, 400, 30), num(p[1], 0, 1000, 0), fixAngle(p[2]), ...(Number.isFinite(p[3]) && Math.abs(p[3] - 1) > 1e-3 ? [fixLen(p[3])] : [])] : [num(p[0], 1, 400, 30), num(p[1], 0, 1000, 0)])).sort((a, b) => a[1] - b[1]);
  const z0 = P[0][1], z1 = P[P.length - 1][1];
  if (!(z1 > z0)) P.forEach((p, i) => { p[1] = +(i / (P.length - 1) * D.height).toFixed(2); });
  else if (z0 !== 0 || z1 !== D.height) for (const p of P) p[1] = +((p[1] - z0) / (z1 - z0) * D.height).toFixed(2);
  for (let i = 1; i < P.length; i++) if (P[i][1] < P[i - 1][1] + 0.01) P[i][1] = +(P[i - 1][1] + 0.01).toFixed(2);
  D.profile = P;
  D.height = P[P.length - 1][1];
  if (OLD_MODES[D.mode]) D.mode = OLD_MODES[D.mode];
  if (!MODES.includes(D.mode)) D.mode = 'smooth';
  if (!PATTERN_NAMES.includes(D.pattern)) D.pattern = 'none';
  if (!['solid', 'lamp', 'none'].includes(D.floor)) D.floor = 'solid';
  if (!SOCKETS.some(s => s[1] === D.holeDiameter)) D.holeDiameter = 40.5;
  D.wallFoot = WALL_FOOT.map(w => w[0]).reduce((a, b) => (Math.abs(b - (+D.wallFoot || 0)) < Math.abs(a - (+D.wallFoot || 0)) ? b : a), 0);
  D.modeVals = D.modeVals && typeof D.modeVals === 'object' ? D.modeVals : {};
  D.patternCell = num(D.patternCell, 0.25, 4, 1);
  D.patternCount = Math.round(num(D.patternCount, 3, 64, 16));
  D.patternDepth = num(D.patternDepth, 0, 10, 1);
  D.patternWave = num(D.patternWave, 0, 1, 0.25);
  const c = D.cage;
  if (c && typeof c === 'object' && Array.isArray(c.f) && Number.isInteger(c.cols) && Number.isInteger(c.rows) && c.cols >= 3 && c.cols <= 24 && c.rows >= 2 && c.rows <= 10 && c.f.length === c.cols * c.rows) {
    D.cage = { cols: c.cols, rows: c.rows, f: c.f.map(v => (typeof v === 'number' ? num(v, 0.2, 3, 1) : 1)) };
  } else D.cage = null;
  D.lampFoot = D.lampFoot === true; D.lampDiffuser = D.lampDiffuser === true;
  D.lampFootHeight = Math.round(num(D.lampFootHeight, 20, 250, 80));
  D.lampDiffuserHeight = Math.round(num(D.lampDiffuserHeight, 0, 1000, 0));
  return D;
}

const T = (name, over) => ({ ...freshDesign(), name, ...over });
export const TEMPLATES = [
  T(tk('Rippenvase'), { height: 120, profile: [[28, 0], [40, 30], [43, 50], [33, 86], [27, 110], [29, 120]], pattern: 'sine', patternCount: 28, patternDepth: 0.8 }),
  T(tk('Blüte'), { height: 105, profile: [[26, 0], [34, 30], [44, 78], [46, 105]], outline: 'flower', petals: 7, petalDepth: 0.16, petalRound: 0.45, twist: 70, color: '#e36f9a' }),
  T(tk('Twist'), { height: 115, profile: [[34, 0], [40, 40], [36, 92], [38, 115]], outline: 'polygon', sides: 6, rounding: 0.25, twist: 120, color: '#2f9d8f' }),
  T(tk('Waben'), { height: 130, profile: [[40, 0], [47, 50], [47, 95], [40, 130]], pattern: 'hexagon', patternCount: 14, patternDepth: 1.2, color: '#f2b544' }),
  T(tk('Sternschale'), { height: 45, profile: [[30, 0], [45, 15], [60, 40], [62, 45]], outline: 'star', petals: 5, petalDepth: 0.22, rounding: 0.35, twist: 25, color: '#7b6cf0' }),
  T(tk('Strickbecher'), { height: 95, profile: [[38, 0], [40, 60], [42, 95]], pattern: 'knit', patternCount: 18, patternDepth: 1, color: '#d9534f' }),
  T(tk('Welle'), { height: 120, profile: [[32, 0], [40, 40], [38, 90], [34, 120]], mode: 'swell', modeVals: { swellCount: 4 }, color: '#3fa7d6' }),
  T(tk('Korb'), { height: 70, profile: [[50, 0], [55, 40], [57, 70]], mode: 'vortex', modeVals: { vortexRadius: 1.5, vortexMotion: 'eight' }, color: '#c98b4a' }),
  T(tk('Wave Tulpe'), { height: 60, profile: [[30, 0], [34, 20], [40, 45], [44, 60]], mode: 'lace', color: '#4f8cf0' }),
  T(tk('Lace Schale'), { height: 32, profile: [[30, 0], [38, 15], [42, 32]], mode: 'lace', color: '#9b6be0' }),
  T(tk('Flasche'), { height: 125, profile: [[34, 0], [40, 25], [40, 60], [22, 95], [13, 110], [14, 125]], pattern: 'hammered', patternCount: 14, patternDepth: 0.7, color: '#4aa56a' }),
  T(tk('Schuppen'), { height: 100, profile: [[30, 0], [44, 45], [38, 100]], pattern: 'scales', patternCount: 20, patternDepth: 1, color: '#2f6fe0' }),
  T(tk('Rinde'), { height: 100, profile: [[38, 0], [40, 100]], pattern: 'bark', patternCount: 10, patternDepth: 1.2, color: '#8b6a4f' }),
  T(tk('Voronoi'), { height: 110, profile: [[42, 0], [46, 45], [38, 110]], pattern: 'voronoi', patternCount: 12, patternDepth: 1.1, color: '#f0c419' }),
  T(tk('Oval Kissen'), { height: 90, profile: [[34, 0], [40, 45], [36, 90]], aspect: 0.62, pattern: 'puffy', patternCount: 12, patternDepth: 1, color: '#ef8fb0' })
];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const weighted = (r, list) => { const tot = list.reduce((a, [, w]) => a + w, 0); let x = r() * tot; for (const [v, w] of list) { if ((x -= w) <= 0) return v; } return list[0][0]; };

const COLORS = ['#f2c4c8', '#b9d7ea', '#c8e3c4', '#f5e2b0', '#d8c7ea', '#f6cfb6', '#bfe0da', '#c47a53', '#a47c5b', '#8a9a5b', '#d6c1a1', '#7a5a46', '#b5654a', '#9c8f7d'];
const CALM_PATTERNS = ['sine', 'ripples', 'hwaves', 'vwaves', 'grooves', 'pleats', 'hammered', 'bumps', 'rings', 'guilloche', 'diamonds', 'bubbles', 'voronoi', 'hexagon', 'scales', 'puffy', 'knit', 'weave', 'bark', 'triangle', 'sunflower', 'pyramids'];

function randomProfile(r, H, R) {
  const bellies = weighted(r, [[1, 2], [2, 3], [3, 2]]);
  const flare = r() < 0.4;
  const knots = 2 * bellies + (flare ? 0 : 1);
  const vals = [], zs = [];
  for (let i = 0; i < knots; i++) {
    const belly = i % 2 === 1 || (flare && i === knots - 1);
    vals.push(i === 0 ? 0.55 + r() * 0.2 : belly ? 0.78 + r() * 0.22 : 0.42 + r() * 0.3);
    zs.push(i === 0 ? 0 : i === knots - 1 ? 1 : (i + (r() - 0.5) * 0.5) / (knots - 1));
  }
  const top = Math.max(...vals);
  const rel = vals.map(v => v / top);
  const ts = [];
  for (let k = 0; k < knots; k++) { if (k) ts.push((zs[k - 1] + zs[k]) / 2); ts.push(zs[k]); }
  const n = ts.length;
  const at = t => {
    let k = 0;
    while (k < knots - 2 && t > zs[k + 1]) k++;
    const u = (t - zs[k]) / Math.max(1e-6, zs[k + 1] - zs[k]);
    const w = (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;
    return rel[k] + (rel[k + 1] - rel[k]) * w;
  };
  const mid = rel.reduce((a, b) => a + b, 0) / rel.length;
  const maxStep = Math.tan(30 * Math.PI / 180);
  let amp = 1, pts;
  for (let tries = 0; tries < 40; tries++) {
    pts = [];
    for (let i = 0; i < n; i++) {
      const t = ts[i], z = +(t * H).toFixed(1);
      pts.push([+Math.max(18, R * (mid + (at(t) - mid) * amp)).toFixed(1), z]);
    }
    let worst = 0;
    for (let i = 1; i < n; i++) worst = Math.max(worst, Math.abs(pts[i][0] - pts[i - 1][0]) / (pts[i][1] - pts[i - 1][1]));
    if (worst <= maxStep) break;
    amp *= 0.92;
  }
  return pts;
}

export function randomDesign(seed = Date.now()) {
  const r = rng(seed);
  const H = Math.round(70 + r() * 130), R = Math.round(30 + r() * 32);
  const pts = randomProfile(r, H, R);
  const D = { ...freshDesign(), name: tk('Zufall'), height: pts[pts.length - 1][1], profile: pts, color: pick(r, COLORS), seed: 1 + Math.floor(r() * 99) };
  D.outline = weighted(r, [['flower', 4], ['star', 2], ['polygon', 2], ['round', 1]]);
  if (D.outline === 'polygon') { D.sides = 3 + Math.floor(r() * 7); D.rounding = +(0.15 + r() * 0.6).toFixed(2); }
  if (D.outline === 'flower') { D.petals = 4 + Math.floor(r() * 9); D.petalDepth = +(0.08 + r() * 0.16).toFixed(2); D.petalRound = +(r()).toFixed(2); }
  if (D.outline === 'star') { D.petals = 5 + Math.floor(r() * 5); D.petalDepth = +(0.1 + r() * 0.14).toFixed(2); D.rounding = +(0.25 + r() * 0.5).toFixed(2); }
  if (D.outline !== 'round') {
    const twistMax = Math.min(180, 0.45 * H / maxRadius(D) * 180 / Math.PI);
    if (r() < 0.75) D.twist = Math.trunc((r() * 2 - 1) * twistMax / 5) * 5;
    if (r() < 0.25) D.outlineBottom = +(r() * 0.4).toFixed(2);
    else if (r() < 0.2) D.outlineTop = +(r() * 0.4).toFixed(2);
  }
  if (r() < 0.15) D.aspect = +(0.65 + r() * 0.25).toFixed(2);
  D.mode = 'smooth';
  if (r() < 0.25) {
    D.pattern = pick(r, CALM_PATTERNS);
    D.patternCount = Math.round(8 + r() * 22);
    D.patternDepth = +(0.3 + r() * 0.5).toFixed(1);
    if (WAVY.has(D.pattern)) D.patternWave = +(0.1 + r() * 0.3).toFixed(2);
  }
  return D;
}

export const NEW_ID = () => Math.random().toString(36).slice(2, 10);
