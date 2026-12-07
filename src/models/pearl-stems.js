import { PathBuilder, circle } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { STEM_CALIB_DEFAULTS, printStemBases, tearOff } from './stem-calib.js';

export const PEARL_VARIANTS = deepFreeze([
  { name: 'Referenz glatt', shape: 'glatt', neck: 3.5, pearl: 3.5, pitch: 5, mode: 'v', vNeck: 0.1 },
  { name: 'Kugeln, Q fest', shape: 'kugel', neck: 3, pearl: 4.5, pitch: 4, mode: 'q', vNeck: 0.136 },
  { name: 'Kugeln, Tempo fest', shape: 'kugel', neck: 3, pearl: 4.5, pitch: 4, mode: 'v', vNeck: 0.136 },
  { name: 'Kugeln, gemischt', shape: 'kugel', neck: 3, pearl: 4.5, pitch: 4, mode: 'mix', vNeck: 0.136 },
  { name: 'Grosse Kugeln, Q fest', shape: 'kugel', neck: 3, pearl: 5.5, pitch: 5, mode: 'q', vNeck: 0.136 },
  { name: 'Grosse Kugeln, gemischt', shape: 'kugel', neck: 3, pearl: 5.5, pitch: 5, mode: 'mix', vNeck: 0.136 },
  { name: 'Welle, Q fest', shape: 'welle', neck: 3.2, pearl: 4.5, pitch: 3, mode: 'q', vNeck: 0.12 },
  { name: 'Perlenkette, schmaler Hals', shape: 'kugel', neck: 2, pearl: 5, pitch: 5, mode: 'q', vNeck: 0.25 }
]);

export const PEARL_VARIANTS_2 = deepFreeze([
  { name: 'Perle 5.5', shape: 'kugel', neck: 3, pearl: 5.5, pitch: 5, mode: 'v', vNeck: 0.136 },
  { name: 'Perle 6', shape: 'kugel', neck: 3, pearl: 6, pitch: 6, mode: 'v', vNeck: 0.136 },
  { name: 'Perle 7', shape: 'kugel', neck: 3, pearl: 7, pitch: 7, mode: 'v', vNeck: 0.136 },
  { name: 'Perle 8', shape: 'kugel', neck: 3, pearl: 8, pitch: 8, mode: 'v', vNeck: 0.136 },
  { name: 'Perle 6, Z 0.1', shape: 'kugel', neck: 3, pearl: 6, pitch: 6, mode: 'v', vNeck: 0.1 },
  { name: 'Perle 6, Z 0.2', shape: 'kugel', neck: 3, pearl: 6, pitch: 6, mode: 'v', vNeck: 0.2 },
  { name: 'Welle 6', shape: 'welle', neck: 3, pearl: 6, pitch: 6, mode: 'v', vNeck: 0.136 },
  { name: 'Perle 7 dicht', shape: 'kugel', neck: 3, pearl: 7, pitch: 5, mode: 'v', vNeck: 0.136 }
]);

export const PEARL_STEMS_DEFAULTS = deepFreeze({
  ...STEM_CALIB_DEFAULTS,
  variants: PEARL_VARIANTS,
  columns: 4,
  length: 30,
  baseDiameter: 14,
  footVolume: 2,
  stepZ: 0.1,
  floorSpeed: 0.1,
  minPathSpeed: 0.12,
  wobbleRadius: 0.3,
  wobblePoints: 12
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };
const area = d => Math.PI * d * d / 4;

export function pearlDiameter(v, u) {
  if (v.shape === 'glatt') return v.neck;
  const k = v.shape === 'welle'
    ? (1 - Math.cos(2 * Math.PI * u)) / 2
    : Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
  return v.neck + (v.pearl - v.neck) * k;
}

export function pearlRiseSpeed(v, d) {
  const a0 = area(v.neck), a = area(d);
  const lo = v.minRise || 0;
  if (v.mode === 'v') return Math.max(lo, v.vNeck);
  if (v.mode === 'mix') return Math.max(lo, v.vNeck * Math.sqrt(a0 / a));
  return Math.max(lo, v.vNeck * a0 / a);
}

export function resolvePearlParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in PEARL_STEMS_DEFAULTS));
  if (unknown.length) throw new Error(`Perlen Stiele: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...PEARL_STEMS_DEFAULTS, ...Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) };
  if (typeof p.variants === 'string') p.variants = JSON.parse(p.variants);
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  for (const v of p.variants) {
    if (!['glatt', 'kugel', 'welle'].includes(v.shape)) throw new Error(`Perlen Stiele: Form ${v.shape} unbekannt (glatt, kugel, welle)`);
    if (!['q', 'v', 'mix'].includes(v.mode)) throw new Error(`Perlen Stiele: Regel ${v.mode} unbekannt (q, v, mix)`);
    if (!(v.neck > 0 && v.pearl >= v.neck && v.pitch > 0 && v.vNeck > 0)) throw new Error(`Perlen Stiele: ${v.name} braucht neck > 0, pearl >= neck, pitch > 0, vNeck > 0`);
  }
  const tt = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = tt.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = tt.bed ?? null;
  return p;
}

export function buildPearlStems(params = {}, ctx = {}) {
  const p = resolvePearlParams(params, ctx);
  const n = p.variants.length, cols = Math.min(p.columns, n), rows = Math.ceil(n / cols);
  const order = p.variants.map((v, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    return { r, c, v, x: p.centerX + (c - (cols - 1) / 2) * p.spacingX, y: p.centerY + (r - (rows - 1) / 2) * p.spacingY };
  });
  const b = new PathBuilder();
  const zBase = printStemBases(b, p, order);

  const legend = [];
  let layer = p.baseLayers, maxZ = zBase;
  for (const o of order) {
    const v = o.v;
    const pearls = Math.max(1, Math.floor(p.length / v.pitch + 1e-9));
    const len = pearls * v.pitch;
    layer++;
    b.set({ layer, fan: p.stemFan, role: 'Support' });
    b.travelTo(o.x, o.y, zBase, { comment: `Stiel ${legend.length + 1} (Reihe ${o.r + 1} Spalte ${o.c + 1}): ${v.name}, Hals ${v.neck} mm, Perle ${v.pearl} mm, ${pearls} Perlen zu ${v.pitch} mm, Regel ${v.mode}` });
    if (p.footVolume > 0) b.stationary(p.footVolume, { flowRate: p.footFlowRate });
    let z = 0, time = 0, qMax = 0, vMin = Infinity, angle = 0, wobbling = false;
    while (z < len - 1e-9) {
      const dMid0 = pearlDiameter(v, ((z + 0.5 * p.stepZ) % v.pitch) / v.pitch);
      const vz0 = pearlRiseSpeed(v, dMid0);
      if (vz0 >= p.floorSpeed || !(p.minPathSpeed > 0)) {
        const dz = Math.min(p.stepZ, len - z);
        const d = pearlDiameter(v, ((z + dz / 2) % v.pitch) / v.pitch);
        const vz = pearlRiseSpeed(v, d);
        z += dz;
        const from = b._pos;
        const seg = Math.hypot(o.x - from.x, o.y - from.y, zBase + z - from.z);
        b.extrudeTo(o.x, o.y, zBase + z, { section: circle(d), speed: seg * vz / dz, ...(seg > dz + 1e-9 ? { flow: dz / seg } : {}) });
        time += dz / vz; qMax = Math.max(qMax, area(d) * vz); vMin = Math.min(vMin, vz);
        wobbling = false;
      } else {
        const rw = Math.min(p.wobbleRadius, dMid0 / 4);
        const dAng = 2 * Math.PI / p.wobblePoints;
        const arc = 2 * rw * Math.sin(dAng / 2);
        const dt = arc / p.minPathSpeed;
        const dz = Math.min(vz0 * dt, len - z);
        const d = pearlDiameter(v, ((z + dz / 2) % v.pitch) / v.pitch);
        const vz = pearlRiseSpeed(v, d);
        angle += dAng;
        z += dz;
        const x = o.x + rw * Math.cos(angle), y = o.y + rw * Math.sin(angle);
        const from = b._pos;
        const seg = Math.hypot(x - from.x, y - from.y, zBase + z - from.z);
        const t = dz / vz;
        b.extrudeTo(x, y, zBase + z, { section: circle(d), speed: seg / t, flow: dz / seg });
        time += t; qMax = Math.max(qMax, area(d) * vz); vMin = Math.min(vMin, vz);
        wobbling = true;
      }
    }
    if (wobbling) b.travelTo(o.x, o.y, zBase + len, { retract: false, speed: p.minPathSpeed });
    const top = { x: o.x, y: o.y, z: zBase + len };
    tearOff(b, p, top);
    maxZ = Math.max(maxZ, top.z + p.liftAfter);
    legend.push({ nr: legend.length + 1, row: o.r + 1, col: o.c + 1, name: v.name, shape: v.shape, mode: v.mode, neck: v.neck, pearl: v.pearl, pitch: v.pitch, pearls, height: len,
      vNeck: v.vNeck, vMin: +vMin.toFixed(4), qMax: +qMax.toFixed(3), minutes: +(time / 60).toFixed(1), x: +o.x.toFixed(1), y: +o.y.toFixed(1) });
  }

  return {
    name: 'kalib-perlen',
    title: 'Perlen Stiele',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.firstLayerHeight,
    layerTimeTested: 'Perlen Stiele: jeder Stiel ist eine eigene Schicht, kurze Schichten sind gewollt',
    summary: { rows, cols, top: maxZ, legend }
  };
}

export const pearlStems2Model = Object.freeze({
  name: 'kalib-perlen-2',
  title: 'Perlen Stiele Runde 2',
  defaults: deepFreeze({ ...PEARL_STEMS_DEFAULTS, variants: PEARL_VARIANTS_2 }),
  build: (params = {}, ctx = {}) => ({ ...buildPearlStems({ variants: PEARL_VARIANTS_2, ...params }, ctx), name: 'kalib-perlen-2', title: 'Perlen Stiele Runde 2' })
});

export const pearlStemsModel = Object.freeze({
  name: 'kalib-perlen',
  title: 'Perlen Stiele',
  defaults: PEARL_STEMS_DEFAULTS,
  build: buildPearlStems
});
