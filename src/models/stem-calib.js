import { PathBuilder, rect, circle, spiral } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { slowRisePoints } from '../slowrise.js';

export const STEM_CALIB_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  diameters: '2,3,4,5',
  tilts: '0',
  speeds: '0.02,0.04,0.07,0.12',
  length: 10,
  tiltDirection: 90,
  spacingX: 62,
  spacingY: 62,
  baseDiameter: 12,
  baseLayers: 3,
  firstLayerHeight: 0.25,
  baseLayerHeight: 0.3,
  baseLineWidth: 0.5,
  basePitch: 0.45,
  baseSpeed: 15,
  firstLayerSpeed: 10,
  footVolume: 1,
  footFlowRate: 1,
  liftAfter: 1,
  liftSpeed: 2,
  tearRetract: 1.5,
  tearDistance: 3,
  tearSpeed: 20,
  wipeLength: 3,
  wipeRetract: 1.2,
  wipeSpeed: 30,
  firstLayerFan: 0,
  baseFan: 30,
  stemFan: 100,
  markLength: 10,
  minPathSpeed: 0.12,
  wobbleRadius: 0.3,
  nozzleTemp: null,
  bedTemp: null
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };
const list = v => (Array.isArray(v) ? v : String(v).split(',')).map(Number);

export function resolveStemCalibParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in STEM_CALIB_DEFAULTS));
  if (unknown.length) throw new Error(`Kalibrierung Stiele: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...STEM_CALIB_DEFAULTS, ...Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) };
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  const d = list(p.diameters), t = list(p.tilts), s = list(p.speeds);
  const rows = Math.max(d.length, t.length);
  if ((d.length > 1 && d.length !== rows) || (t.length > 1 && t.length !== rows)) {
    throw new Error('Kalibrierung Stiele: diameters und tilts brauchen gleich viele Werte (oder einen)');
  }
  p.rowValues = Array.from({ length: rows }, (_, i) => ({ d: d[d.length > 1 ? i : 0], tilt: t[t.length > 1 ? i : 0] }));
  p.speedValues = s;
  for (const r of p.rowValues) {
    if (!(r.d > 0)) throw new Error('Kalibrierung Stiele: Durchmesser muss > 0 sein');
    if (!(r.tilt >= 0 && r.tilt < 80)) throw new Error('Kalibrierung Stiele: Neigung muss zwischen 0 und 80 Grad liegen');
  }
  if (!s.length || s.some(v => !(v > 0))) throw new Error('Kalibrierung Stiele: speeds muessen > 0 sein');
  if (!(p.length > 0)) throw new Error('Kalibrierung Stiele: length muss > 0 sein');
  const tt = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = tt.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = tt.bed ?? null;
  return p;
}


export function printStemBases(b, p, order) {
  const rOuter = p.baseDiameter / 2, rInner = p.basePitch;
  let z = 0;
  for (let L = 0; L < p.baseLayers; L++) {
    const h = L === 0 ? p.firstLayerHeight : p.baseLayerHeight;
    z += h;
    b.set({ layer: L + 1, role: 'Bottom surface', fan: L === 0 ? p.firstLayerFan : p.baseFan, temp: p.nozzleTemp,
      section: rect(L === 0 ? p.baseLineWidth : p.basePitch, h), speed: L === 0 ? p.firstLayerSpeed : p.baseSpeed });
    if (L === 0 && p.markLength > 0) {
      const o = order[0];
      b.travelTo(o.x - rOuter - 2, o.y - rOuter - 2, z, { comment: 'Markierung: Strich vor Reihe 1, Spalte 1' });
      b.extrudeTo(o.x - rOuter - 2 - p.markLength * Math.SQRT1_2, o.y - rOuter - 2 - p.markLength * Math.SQRT1_2, z);
    }
    const inward = L % 2 === 0;
    const turns = (rOuter - rInner) / p.basePitch;
    order.forEach((o, i) => {
      const sp = spiral({ cx: o.x, cy: o.y, startAngle: -90, turns, segments: Math.round(turns * 36),
        radius: t => inward ? rOuter - (rOuter - rInner) * t : rInner + (rOuter - rInner) * t, z });
      if (inward) sp.push({ x: o.x, y: o.y, z }); else sp.unshift({ x: o.x, y: o.y, z });
      b.travelTo(sp[0].x, sp[0].y, z, { comment: i === 0 ? `Scheiben Lage ${L + 1}: Z ${z.toFixed(2)}, d ${p.baseDiameter} mm` : null });
      for (let k = 1; k < sp.length; k++) b.extrudeTo(sp[k].x, sp[k].y, z);
      if (p.wipeLength > 0 && p.wipeRetract > 0) b.wipe(p.wipeLength, { retract: { len: p.wipeRetract, speed: 40 }, speed: p.wipeSpeed, comment: i === 0 ? 'Abstreifen auf der Scheibe' : null });
    });
  }
  return z;
}

export function tearOff(b, p, top) {
  if (p.tearDistance > 0) {
    b.travelTo(top.x + p.tearDistance, top.y, top.z, { speed: p.tearSpeed, comment: 'Abreissen: quer ueber die Stielspitze, dann hoch',
      ...(p.tearRetract > 0 ? { wipe: true, retract: { len: p.tearRetract, speed: 40 } } : {}) });
    if (p.liftAfter > 0) b.travelTo(top.x + p.tearDistance, top.y, top.z + p.liftAfter, { speed: p.tearSpeed, retract: false });
  } else if (p.liftAfter > 0) b.travelTo(top.x, top.y, top.z + p.liftAfter, { speed: p.liftSpeed });
}

export function buildStemCalib(params = {}, ctx = {}) {
  const p = resolveStemCalibParams(params, ctx);
  const rows = p.rowValues.length, cols = p.speedValues.length;
  const pos = (r, c) => ({
    x: p.centerX + (c - (cols - 1) / 2) * p.spacingX,
    y: p.centerY + (r - (rows - 1) / 2) * p.spacingY
  });
  const b = new PathBuilder();
  const order = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) order.push({ r, c, ...pos(r, c) });

  const zBase = printStemBases(b, p, order);

  const dir = p.tiltDirection * Math.PI / 180;
  const legend = [];
  let layer = p.baseLayers;
  let maxZ = zBase;
  for (const o of order) {
    const { d, tilt } = p.rowValues[o.r];
    const v = p.speedValues[o.c];
    const a = tilt * Math.PI / 180;
    const dx = p.length * Math.sin(a) * Math.cos(dir), dy = p.length * Math.sin(a) * Math.sin(dir), dz = p.length * Math.cos(a);
    const q = Math.PI * d * d / 4 * v;
    layer++;
    b.set({ layer, fan: p.stemFan, role: 'Support' });
    b.travelTo(o.x, o.y, zBase, { comment: `Stiel Reihe ${o.r + 1} Spalte ${o.c + 1}: d ${d} mm, Neigung ${tilt} Grad, ${v} mm/s, Q ${q.toFixed(3)} mm3/s, ${(p.length / v / 60).toFixed(1)} min` });
    if (p.footVolume > 0) b.stationary(p.footVolume, { flowRate: p.footFlowRate });
    const wobble = p.minPathSpeed > 0 && v < p.minPathSpeed;
    if (wobble) {
      const pts = slowRisePoints({ x: o.x, y: o.y, z: zBase }, { x: o.x + dx, y: o.y + dy, z: zBase + dz }, v,
        { pathSpeed: p.minPathSpeed, radius: Math.min(p.wobbleRadius, d / 4) });
      for (const q of pts) b.extrudeTo(q.x, q.y, q.z, { section: circle(d), speed: q.speed, flow: q.flow });
    } else {
      const n = Math.max(1, Math.ceil(p.length));
      for (let k = 1; k <= n; k++) {
        b.extrudeTo(o.x + dx * k / n, o.y + dy * k / n, zBase + dz * k / n, { section: circle(d), speed: v });
      }
    }
    const top = { x: o.x + dx, y: o.y + dy, z: zBase + dz };
    tearOff(b, p, top);
    maxZ = Math.max(maxZ, top.z + p.liftAfter);
    legend.push({ row: o.r + 1, col: o.c + 1, d, tilt, speed: v, flowRate: +q.toFixed(4), minutes: +(p.length / v / 60).toFixed(1), x: +o.x.toFixed(1), y: +o.y.toFixed(1) });
  }

  return {
    name: 'kalib-stiel',
    title: 'Kalibrierung Stiele',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.firstLayerHeight,
    layerTimeTested: 'Kalibrierung Stiele: jeder Stiel ist eine eigene Schicht, kurze Schichten sind gewollt',
    summary: { rows, cols, top: maxZ, legend }
  };
}

const meta = (name, title, defaults) => Object.freeze({
  name, title,
  defaults: deepFreeze({ ...STEM_CALIB_DEFAULTS, ...defaults }),
  build: (params = {}, ctx = {}) => ({ ...buildStemCalib({ ...defaults, ...params }, ctx), name, title })
});

export const stemCalibModel = meta('kalib-stiel', 'Kalibrierung Stiele Dicke x Tempo', {});
export const stemTiltCalibModel = meta('kalib-stiel-schraeg', 'Kalibrierung Stiele Neigung x Tempo', {
  diameters: '3', tilts: '0,20,40,60', spacingY: 70
});
