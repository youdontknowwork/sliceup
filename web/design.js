import { baseShape, profileFunction, outlineFunction, PATTERN_NAMES, TAN_MIN, TAN_MAX } from './src/surface.js';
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
export const waveRowLocked = (D, nozzle) => (Number(nozzle) || 0.4) <= 0.45 && !(D.modeVals && D.modeVals.rowUnlock);
export function waveRow(D, mode, nozzle) {
  const n = Number(nozzle) || 0.4;
  const f = Math.min(1.67, Math.max(1, Number(D.modeVals.rowStep) || 1));
  if (f < 1.001 || n > 0.85 || waveRowLocked(D, n)) return null;
  const base = mode === 'mesh' ? 1.2 : n < 0.6 ? 0.9 : 1.0;
  return +(base * f).toFixed(2);
}
export function wavePasses(D, mode, nozzle) {
  const e = MODE_STEPS[mode].find(x => x[0] === 'passes');
  const v = Math.round(Number(D.modeVals && D.modeVals.passes));
  if (!wavePassesFree(nozzle)) return 1;
  return v >= 1 && v <= 3 ? v : e[3];
}
export const wavePassesFree = nozzle => { const n = Number(nozzle) || 0.4; return n > 0.45 && n <= 0.6; };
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

export const FLOOR_LAYERS = [1, 10, 3];
export const SPOKES_MAX = 24;
export const LOCK_MIN_HEIGHT = 40;
export const DECAL_MAX = 6;
const DECAL_DATA_MAX = 400000;
function cleanDecal(d) {
  if (!d || typeof d !== 'object') return null;
  const w = Math.round(+d.w), h = Math.round(+d.h);
  if (!(w >= 2 && h >= 2 && w * h <= 160000) || typeof d.data !== 'string' || d.data.length > DECAL_DATA_MAX) return null;
  const o = {
    kind: d.kind === 'bild' ? 'bild' : 'text', u: num(d.u, -1, 1, 0), v: num(d.v, 0, 1, 0.5), width: num(d.width, 1, 400, 20), height: num(d.height, 1, 400, 10),
    depth: num(d.depth, -2, 2, 0.8), repeat: Math.round(num(d.repeat, 1, 24, 1)), w, h, data: d.data
  };
  if (o.kind === 'text') o.text = String(d.text || '').slice(0, 40);
  return o;
}
export function cleanAdv(a) {
  if (!a || typeof a !== 'object') return null;
  const o = {};
  if (Number.isFinite(+a.floorLayers) && a.floorLayers != null) o.floorLayers = Math.round(num(a.floorLayers, FLOOR_LAYERS[0], FLOOR_LAYERS[1], FLOOR_LAYERS[2]));
  if (+a.spokes > 0) o.spokes = Math.round(num(a.spokes, 0, SPOKES_MAX, 0));
  if (a.lock === true) o.lock = true;
  if (Array.isArray(a.decals)) { const L = a.decals.map(cleanDecal).filter(Boolean).slice(0, DECAL_MAX); if (L.length) o.decals = L; }
  return Object.keys(o).length ? o : null;
}
export const lockAllowed = (D, nozzle) => !STRAND_MODES.has(modeFor(D.mode, nozzle)) && D.height >= LOCK_MIN_HEIGHT;
function advParams(D, p, nozzle) {
  const A = D.adv;
  if (!A) return;
  if (A.floorLayers && p.floor !== 'none') p.floorLayers = A.floorLayers;
  if (A.spokes > 0 && p.floor === 'lamp') p.spokes = A.spokes;
  if (A.lock && lockAllowed(D, nozzle)) p.lock = true;
  if (A.decals && A.decals.length) p.decals = A.decals.map(d => ({ u: d.u, v: d.v, width: d.width, height: d.height, depth: d.depth, repeat: d.repeat, w: d.w, h: d.h, data: d.data }));
}

export const SPECIALS = [
  ['martini', tk('Martini'), tk('Pin Support Challenge: Teller auf dünnen Stielen'), 'pin-support'],
  ['ueberhang', tk('Überhang'), tk('Wave Dach, das bis 70 Grad nach aussen geht'), 'ueberhang'],
  ['meshvase', tk('Mesh Vase'), tk('Wave eckig als fertige Vase'), 'mesh-vase'],
  ['lacevase', tk('Lace Vase'), tk('Wave rund als fertige Vase'), 'lace-vase'],
  ['fussplatte', tk('Fussplatte'), tk('Platte zum Drehverschluss, unter Boden einschalten'), 'lamp-plate']
];
export function specialJob(key, ring = null) {
  const s = SPECIALS.find(x => x[0] === key);
  if (!s) return null;
  const params = {};
  if (key === 'fussplatte' && ring) Object.assign(params, ring);
  return { model: s[3], params, special: key };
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
  advParams(D, p, nozzle);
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
  D.patternSlant = num(D.patternSlant, -ANGLE_MAX, ANGLE_MAX, 0);
  D.patternOffset = num(D.patternOffset, -360, 360, 0);
  for (const k of ['patternBottom', 'patternTop', 'patternFadeIn', 'patternFadeOut']) D[k] = num(D[k], 0, 1000, k === 'patternFadeIn' ? 3 : 0);
  const A = cleanAdv(D.adv);
  if (A) D.adv = A; else delete D.adv;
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

const COLORS = ['#c9541e', '#e07a1f', '#f26a2e', '#d9a520', '#e3b23c', '#8a8f3c', '#5f6b2d', '#6b4226', '#8c5a3c', '#f0e2c4', '#e9d5a7', '#d2402a', '#b3261e', '#1f6f78', '#2a8c8c', '#7a3b6e', '#f4f1ea', '#e8e6e1', '#b8bcc2', '#8f969e', '#bcd8ea', '#9cc3dd'];
const SLOPE = Math.tan(33 * RAD), LEAN = 1.08, FOOT_SHARE = 0.46, FOOT_MIN = 18, NECK_MIN = 12, NECK_SHARE = 0.24, R_MAX = 62;
const between = (r, a, b) => a + r() * (b - a);
const whole = (r, a, b) => a + Math.floor(r() * (b - a + 1));

const FAMILIES = {
  pearls(r) {
    const n = weighted(r, [[2, 3], [3, 4], [4, 2]]), q = between(r, n === 2 ? 0.6 : 0.75, 1), k0 = n === 2 ? whole(r, 5, 7) : n === 3 ? whole(r, 4, 6) : whole(r, 4, 5);
    const flat = r() < 0.5, open = r() < 0.3, keys = [[0, 1]];
    for (let j = 0; j < n; j++) {
      const k = Math.max(3, Math.round(k0 * q ** j)), h = flat && k >= 5 ? 1 : 0;
      if (h) keys.push([1, 1]);
      if (open && j === n - 1) { keys.push([Math.ceil((k - 2 * h) / 2), 0.1]); break; }
      keys.push([k - 2 * h, -1]);
      if (h) keys.push([1, -1]);
      if (j < n - 1) keys.push([1, 1]);
    }
    return { keys, step: [9, 13], R: [38, 56] };
  },
  discs(r) {
    const n = whole(r, 2, 5), h = n >= 4 ? 1 : whole(r, 1, 2), w = whole(r, 1, 2), a = between(r, 0.8, 1), keys = [[0, a]];
    for (let j = 0; j < n; j++) {
      keys.push([h, a], [w, -a], [h, -a]);
      if (j < n - 1) keys.push([1, a]);
    }
    return { keys, step: [6.5, 10], R: [40, 60] };
  },
  mushroom(r) {
    const keys = [[0, -0.9], [whole(r, 1, 2), 0], [whole(r, 2, 3), between(r, -0.08, 0.05)], [1, 1], [whole(r, 1, 3), 1], [whole(r, 3, 5), -1]];
    if (r() < 0.4) keys.push([1, -1]);
    return { keys, step: [9, 13], R: [50, 62] };
  },
  tulip(r) {
    const keys = [[0, -1], [2, -0.1], [whole(r, 2, 3), 0.05], [2, 0.95], [whole(r, 1, 3), 0.95], [whole(r, 2, 3), pick(r, [0.5, 0.15, -0.35, -0.9])]];
    return { keys, step: [9, 13], R: [44, 62] };
  },
  lava(r) {
    const a = between(r, 0.35, 0.6), b = between(r, 0.8, 1), t = between(r, 0.3, 0.5);
    return { keys: [[0, -a], [whole(r, 2, 4), -a], [1, b], [whole(r, 1, 2), b], [whole(r, 2, 3), -t], [whole(r, 4, 6), -t]], step: [10, 14], R: [36, 52] };
  },
  rocket(r) {
    const keys = [[0, -1], [whole(r, 1, 2), 0.12], [whole(r, 2, 3), 0.1], [whole(r, 2, 4), -0.1], [whole(r, 2, 3), -1], [whole(r, 1, 3), -1]];
    return { keys, step: [11, 15], R: [36, 50], fins: true };
  },
  saucer(r) {
    const keys = [[0, between(r, 0.5, 1)], [1, 1], [whole(r, 1, 3), 1], [whole(r, 2, 3), -1], [whole(r, 1, 3), -1]];
    if (r() < 0.5) keys.push([1, 0], [whole(r, 1, 2), 0], [2, -1]);
    return { keys, step: [7, 10], R: [48, 62] };
  },
  onion(r) {
    if (r() < 0.3) return { keys: [[0, 1], [whole(r, 4, 6), -1], [1, 0.8], [3, -0.8], [2, between(r, 0.2, 0.6)]], step: [10, 14], R: [42, 58] };
    const keys = [[0, between(r, 0.7, 1)]];
    if (r() < 0.5) keys.push([1, 1]);
    const lip = between(r, 0.2, 0.7);
    keys.push([whole(r, 4, 6), -1], [whole(r, 1, 2), -1], [whole(r, 2, 3), lip]);
    if (r() < 0.5) keys.push([whole(r, 1, 2), lip]);
    return { keys, step: [10, 14], R: [42, 60] };
  },
  hourglass(r) {
    if (r() < 0.35) return { keys: [[0, -1], [whole(r, 4, 7), 0], [whole(r, 4, 7), 1]], step: [9, 13], R: [40, 60] };
    const a = between(r, 0.6, 1), b = between(r, 0.6, 1);
    return { keys: [[0, -a], [whole(r, 3, 6), -a], [whole(r, 1, 2), b], [whole(r, 3, 6), b]], step: [9, 13], R: [40, 60] };
  },
  capsule(r) {
    const keys = [[0, 1], [whole(r, 2, 4), 0]], mid = whole(r, 0, 6);
    if (mid) keys.push([mid, 0]);
    keys.push([whole(r, 2, 4), -1]);
    return { keys, step: [10, 14], R: [36, 58] };
  },
  telescope(r) {
    const n = whole(r, 3, 5), dir = r() < 0.65 ? -1 : 1, hold = whole(r, 1, n >= 5 ? 2 : 3), deep = r() < 0.4, keys = [[0, 0]];
    for (let j = 0; j < n; j++) {
      keys.push([hold, 0], [1, dir]);
      if (deep) keys.push([1, dir]);
      keys.push([1, 0]);
    }
    keys.push([hold, 0]);
    return { keys, step: [7, 10], R: [42, 60] };
  },
  louvre(r) {
    const n = whole(r, 3, 5), dir = r() < 0.5 ? 1 : -1, hold = whole(r, 2, 3), out = between(r, 0.25, 0.5) * dir, keys = [[0, out]];
    for (let j = 0; j < n; j++) {
      keys.push([hold, out], [1, -dir]);
      if (j < n - 1) keys.push([1, out]);
    }
    return { keys, step: [7, 10], R: [42, 60] };
  }
};
const FAMILY_WEIGHTS = [['pearls', 12], ['discs', 9], ['mushroom', 10], ['tulip', 8], ['lava', 8], ['rocket', 8], ['saucer', 8], ['onion', 9], ['hourglass', 8], ['capsule', 8], ['telescope', 7], ['louvre', 7]];

function slopeKnots(keys) {
  const s = [];
  for (let i = 1; i < keys.length; i++) {
    const [n, v] = keys[i], v0 = keys[i - 1][1];
    for (let j = 0; j < n; j++) s.push(v0 + (v - v0) * j / n);
  }
  s.push(keys[keys.length - 1][1]);
  return s;
}

function knotProfile(s, H, R) {
  const K = s.length - 1;
  let amp = 1;
  for (let tries = 0; tries < 200; tries++) {
    const dz = H / K;
    const ang = s.map(v => +(Math.atan(v * amp * SLOPE) / RAD).toFixed(1) || 0);
    const d = [0], turn = [];
    for (let i = 1; i <= K; i++) {
      const a = Math.tan(ang[i - 1] * RAD), b = Math.tan(ang[i] * RAD);
      d.push(d[i - 1] + dz * (a + b) / 2);
      if (a * b < 0) turn.push(d[i - 1] + dz * a * a / (a - b) / 2);
    }
    const top = Math.max(...d, ...turn), low = Math.min(...d, ...turn);
    const need = Math.max((top - d[0]) / (1 - FOOT_SHARE), FOOT_MIN + top - d[0], NECK_MIN + top - low, (top - low) / (1 - NECK_SHARE));
    if (need <= R) return d.map((v, i) => { const p = [+(R - top + v).toFixed(2), i === K ? H : +(i * dz).toFixed(2), ang[i]]; if (i === 0 || i === K) p.push(2); return p; });
    if (need <= R_MAX) R = Math.min(R_MAX, Math.ceil(need));
    else if (H > 70) H = Math.max(70, Math.round(H * 0.95));
    else amp *= 0.94;
  }
  return [[R, 0], [R, H]];
}

const OUTLINES = {
  round: () => ({}),
  squircle: r => ({ outline: 'polygon', sides: 4, rounding: +between(r, 0.5, 0.85).toFixed(2) }),
  trigon: r => ({ outline: 'polygon', sides: 3, rounding: +between(r, 0.6, 0.85).toFixed(2) }),
  facets: r => ({ outline: 'polygon', sides: pick(r, [5, 6, 6, 8]), rounding: +between(r, 0.1, 0.35).toFixed(2) }),
  lobes: r => ({ outline: 'flower', petals: whole(r, 3, 5), petalDepth: +between(r, 0.12, 0.26).toFixed(2), petalRound: +between(r, 0.1, 0.42).toFixed(2) }),
  waves: r => ({ outline: 'flower', petals: whole(r, 5, 8), petalDepth: +between(r, 0.06, 0.12).toFixed(2), petalRound: +between(r, 0.55, 0.7).toFixed(2) }),
  star: r => ({ outline: 'star', petals: whole(r, 4, 6), petalDepth: +between(r, 0.12, 0.22).toFixed(2), rounding: +between(r, 0.5, 0.9).toFixed(2) }),
  fins: r => ({ outline: 'star', petals: whole(r, 3, 4), petalDepth: +between(r, 0.2, 0.3).toFixed(2), rounding: +between(r, 0.3, 0.6).toFixed(2), outlineTop: 0 })
};
const OUTLINE_WEIGHTS = [['round', 28], ['squircle', 18], ['lobes', 20], ['trigon', 6], ['facets', 8], ['waves', 8], ['star', 6]];

const RETRO_PATTERNS = {
  sine: r => ({ patternCount: whole(r, 8, 16), patternDepth: between(r, 1.2, 2.5) }),
  pleats: r => ({ patternCount: whole(r, 8, 18), patternDepth: between(r, 1, 2.2) }),
  grooves: r => ({ patternCount: whole(r, 6, 14), patternDepth: between(r, 1, 2), patternWave: between(r, 0.2, 0.6) }),
  ripples: (r, c) => { const P = between(r, 10, 22); return { patternCount: Math.round(c / P), patternDepth: Math.min(between(r, 1.2, 2.4), 0.07 * P) }; },
  hwaves: (r, c) => { const n = whole(r, 4, 8), P = between(r, 12, 20); return { patternCount: n, patternCell: P * n / c, patternDepth: Math.min(between(r, 1.2, 2.2), 0.07 * P), patternWave: between(r, 0.15, 0.4) }; },
  vwaves: (r, c) => { const n = whole(r, 8, 14); return { patternCount: n, patternCell: between(r, 40, 80) * n / c, patternDepth: between(r, 1.2, 2.2), patternWave: between(r, 0.2, 0.45) }; },
  rings: r => ({ patternCount: whole(r, 4, 7), patternDepth: between(r, 1.2, 2) }),
  bubbles: r => ({ patternCount: whole(r, 5, 9), patternDepth: between(r, 1.2, 2.2) }),
  hexagon: r => ({ patternCount: whole(r, 6, 10), patternDepth: between(r, 1, 1.8) }),
  diamonds: r => ({ patternCount: whole(r, 5, 9), patternDepth: between(r, 1, 1.8), patternCell: between(r, 1, 2) }),
  puffy: r => ({ patternCount: whole(r, 4, 8), patternDepth: between(r, 1.2, 2), patternCell: between(r, 1, 1.6) }),
  pyramids: r => ({ patternCount: whole(r, 6, 10), patternDepth: between(r, 1, 1.6) }),
  guilloche: r => ({ patternCount: whole(r, 5, 9), patternDepth: between(r, 1, 1.6) }),
  scales: r => ({ patternCount: whole(r, 6, 10), patternDepth: between(r, 1, 1.5) }),
  triangle: r => ({ patternCount: whole(r, 5, 8), patternDepth: between(r, 1, 1.6) }),
  sunflower: r => ({ patternCount: whole(r, 6, 10), patternDepth: between(r, 1.2, 2) })
};
const PATTERN_WEIGHTS = [['sine', 10], ['pleats', 7], ['grooves', 7], ['ripples', 12], ['hwaves', 8], ['vwaves', 9], ['rings', 9], ['bubbles', 9], ['hexagon', 6], ['diamonds', 6], ['puffy', 6], ['pyramids', 3], ['guilloche', 4], ['scales', 3], ['triangle', 3], ['sunflower', 4]];
const PATTERN_SHARE = { round: 0.62, squircle: 0.45, facets: 0.3, trigon: 0.3, waves: 0.15, lobes: 0.2, star: 0.12, fins: 0.1 };

function outlineSwing(D) {
  const f = outlineFunction(D.outline, { sides: D.sides, rounding: D.rounding, petals: D.petals, petalDepth: D.petalDepth, petalRound: D.petalRound, aspect: D.aspect });
  const M = 720, step = 2 * Math.PI / M;
  let turn = 0, dent = 0, prev = f(0);
  for (let k = 1; k <= M; k++) {
    const v = f(k * step);
    turn = Math.max(turn, Math.abs(v - prev) / step);
    dent = Math.max(dent, 1 - v);
    prev = v;
  }
  return { turn, dent };
}

export function randomDesign(seed = Date.now()) {
  const r = rng(seed);
  const family = weighted(r, FAMILY_WEIGHTS);
  const plan = FAMILIES[family](r);
  const s = slopeKnots(plan.keys);
  const H = Math.round(Math.max(70, Math.min(200, (s.length - 1) * between(r, plan.step[0], plan.step[1]))));
  const pts = knotProfile(s, H, Math.round(between(r, plan.R[0], plan.R[1])));
  const D = { ...freshDesign(), name: tk('Zufall'), height: pts[pts.length - 1][1], profile: pts, color: pick(r, COLORS), seed: 1 + Math.floor(r() * 99), mode: 'smooth' };
  const look = plan.fins && r() < 0.6 ? 'fins' : weighted(r, OUTLINE_WEIGHTS);
  Object.assign(D, OUTLINES[look](r));
  if ((look === 'round' || look === 'squircle') && r() < 0.22) D.aspect = +between(r, 0.62, 0.85).toFixed(2);
  const shaped = D.outline !== 'round' || D.aspect !== 1;
  if (D.outline !== 'round' && look !== 'fins' && r() < 0.25) D[r() < 0.6 ? 'outlineBottom' : 'outlineTop'] = +between(r, 0, 0.3).toFixed(2);
  if (shaped) {
    const R = maxRadius(D), { turn, dent } = outlineSwing(D);
    const steep = Math.max(...pts.map(p => Math.abs(Math.tan((p[2] || 0) * RAD))));
    const room = LEAN - steep - R * dent * Math.abs(D.outlineTop - D.outlineBottom) / D.height;
    const twistMax = Math.min(180, 0.45 * D.height / R / RAD, Math.max(0, room) * D.height / (R * Math.max(turn, 1e-3)) / RAD);
    if (r() < (look === 'fins' ? 0.3 : 0.5)) D.twist = Math.trunc((r() < 0.5 ? -1 : 1) * between(r, 0.55, 1) * twistMax / 5) * 5 || 0;
  }
  if (r() < PATTERN_SHARE[look]) {
    D.pattern = weighted(r, PATTERN_WEIGHTS);
    const set = RETRO_PATTERNS[D.pattern](r, 2 * Math.PI * maxRadius(D));
    D.patternCount = Math.max(3, Math.min(64, Math.round(set.patternCount)));
    if (set.patternCell != null) D.patternCell = +Math.max(0.25, Math.min(4, set.patternCell)).toFixed(2);
    if (set.patternWave != null) D.patternWave = +set.patternWave.toFixed(2);
    D.patternDepth = +Math.min(set.patternDepth, patternDepthMax(D.pattern, 0.4, D)).toFixed(1);
    const band = r();
    if (band < 0.14) { D.patternBottom = Math.round(D.height * between(r, 0.3, 0.55)); D.patternFadeIn = 8; }
    else if (band < 0.28) { D.patternTop = Math.round(D.height * between(r, 0.3, 0.55)); D.patternFadeOut = 8; }
  }
  return D;
}

export const NEW_ID = () => Math.random().toString(36).slice(2, 10);
