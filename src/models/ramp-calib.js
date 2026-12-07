import { PathBuilder, rect, circle, spiral } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { tearOff } from './stem-calib.js';
import { slowRisePoints } from '../slowrise.js';

export const RAMP_CALIB_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  variants: 'A,B,C,D',
  spacing: 62,
  discDiameter: 34,
  firstLayerHeight: 0.25,
  extraLayers: 2,
  layerHeight: 0.3,
  pitch: 0.45,
  firstLayerSpeed: 15,
  layerSpeed: 20,
  moundHeight: 3,
  moundRadius: 12,
  moundTopRadius: 3,
  capRadius: 14,
  capEdge: 0.25,
  capMin: 0.25,
  capPower: 3,
  capSpeed: 8,
  capMaxFlow: 3,
  stemDiameter: 3.5,
  stemSpeed: 0.1,
  stemLength: 12,
  footVolume: 3,
  holeFootVolume: 1,
  holeAngle: 45,
  fillMaxFlow: 3,
  minPathSpeed: 0.12,
  footFlowRate: 2,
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
  nozzleTemp: null,
  bedTemp: null
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };
const TITLES = {
  A: 'Stufen',
  B: 'Stufen plus Deckschicht mit Rundung',
  C: 'Loch, Stiel beginnt unten',
  D: 'Loch plus Deckschicht'
};

export function resolveRampCalibParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in RAMP_CALIB_DEFAULTS));
  if (unknown.length) throw new Error(`Kalibrierung Rampe: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...RAMP_CALIB_DEFAULTS, ...Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) };
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  p.variantList = String(p.variants).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  if (!p.variantList.length || p.variantList.some(v => !TITLES[v])) throw new Error('Kalibrierung Rampe: variants aus A, B, C, D');
  const R = p.discDiameter / 2, hr = p.stemDiameter / 2;
  if (!(p.capRadius < R && p.moundRadius < R && p.moundTopRadius > hr + p.pitch && p.moundRadius > p.moundTopRadius)) {
    throw new Error('Kalibrierung Rampe: braucht Stielradius + Abstand < moundTopRadius < moundRadius < Scheibenradius und capRadius < Scheibenradius');
  }
  if (!(p.capMin > 0 && p.capEdge > 0 && p.capEdge < p.moundHeight && p.capPower >= 1)) throw new Error('Kalibrierung Rampe: capMin, capEdge > 0, capEdge < moundHeight, capPower >= 1');
  const tt = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = tt.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = tt.bed ?? null;
  return p;
}

export function buildRampCalib(params = {}, ctx = {}) {
  const p = resolveRampCalibParams(params, ctx);
  const R = p.discDiameter / 2, hr = p.stemDiameter / 2;
  const n = p.variantList.length;
  const tanH = Math.tan(p.holeAngle * Math.PI / 180);
  const feet = p.variantList.map((v, i) => ({
    v, x: p.centerX + (i - (n - 1) / 2) * p.spacing, y: p.centerY,
    cap: v === 'B' || v === 'D', hole: v === 'C' || v === 'D'
  }));
  const zb = p.firstLayerHeight + p.extraLayers * p.layerHeight;
  const zTop = zb + p.moundHeight;
  const holeR = z => hr + Math.max(0, z - zb) * tanH;
  const rhTop = holeR(zTop);
  const topR = f => f.hole ? Math.max(p.moundTopRadius, rhTop + 3 * p.pitch) : p.moundTopRadius;
  const nl = Math.round(p.moundHeight / p.layerHeight);
  const lh = p.moundHeight / nl;

  const capIn = f => f.hole ? rhTop : hr;
  const S = (f, r) => {
    const t = Math.min(1, Math.max(0, (p.capRadius - r) / (p.capRadius - capIn(f))));
    return zb + p.capEdge + (p.moundHeight - p.capEdge) * Math.pow(t, p.capPower);
  };
  const Sinv = (f, z) => {
    const q = (z - zb - p.capEdge) / (p.moundHeight - p.capEdge);
    if (q <= 0) return p.capRadius;
    if (q >= 1) return capIn(f);
    return p.capRadius - Math.pow(q, 1 / p.capPower) * (p.capRadius - capIn(f));
  };
  const layerR = (foot, i) => {
    const z = zb + i * lh;
    let r;
    if (foot.cap) r = z + p.capMin <= zTop ? Sinv(foot, z + p.capMin) : 0;
    else r = nl === 1 ? topR(foot) : p.moundRadius + (topR(foot) - p.moundRadius) * (i - 1) / (nl - 1);
    const rIn = foot.hole ? holeR(z) : p.pitch;
    return r >= rIn + 1.5 * p.pitch ? r : 0;
  };

  const b = new PathBuilder();
  const ring = (foot, rOut, z, comment) => {
    const rIn = foot.hole ? holeR(z) + p.pitch / 2 : p.pitch;
    const turns = Math.max(1, (rOut - rIn) / p.pitch);
    const sp = spiral({ cx: foot.x, cy: foot.y, startAngle: -90, turns, segments: Math.round(turns * 36),
      radius: t => rOut - (rOut - rIn) * t, z });
    if (!foot.hole) sp.push({ x: foot.x, y: foot.y, z });
    b.travelTo(sp[0].x, sp[0].y, z, { comment });
    for (let k = 1; k < sp.length; k++) b.extrudeTo(sp[k].x, sp[k].y, z);
    if (p.wipeLength > 0 && p.wipeRetract > 0) b.wipe(p.wipeLength, { retract: { len: p.wipeRetract, speed: 40 }, speed: p.wipeSpeed });
  };

  let layer = 0, z = 0;
  const flat = [{ h: p.firstLayerHeight, what: 'Boden', first: true }];
  for (let i = 0; i < p.extraLayers; i++) flat.push({ h: p.layerHeight, what: 'Boden' });
  for (let i = 1; i <= nl; i++) flat.push({ h: lh, what: 'Rampe', i });
  for (const L of flat) {
    z += L.h;
    layer++;
    const list = feet.map(f => ({ f, r: L.i ? layerR(f, L.i) : R })).filter(o => o.r > 0);
    if (!list.length) continue;
    b.set({ layer, role: 'Bottom surface', fan: L.first ? p.firstLayerFan : p.baseFan, temp: p.nozzleTemp,
      section: rect(p.pitch, L.h), speed: L.first ? p.firstLayerSpeed : p.layerSpeed });
    if (L.first && p.markLength > 0) {
      const o = feet[0];
      b.travelTo(o.x - R - 2, o.y - R - 2, z, { comment: 'Markierung: Strich vor Fuss ' + o.v });
      b.extrudeTo(o.x - R - 2 - p.markLength * Math.SQRT1_2, o.y - R - 2 - p.markLength * Math.SQRT1_2, z);
    }
    list.forEach(({ f, r }) => {
      const foot = L.i ? f : { ...f, hole: false };
      ring(foot, r, z, `${L.what} Fuss ${f.v}: Z ${z.toFixed(2)}, r ${r.toFixed(2)}${foot.hole ? ` bis Loch r ${holeR(z).toFixed(2)}` : ''}`);
    });
  }

  const below = (f, r) => {
    let top = zb;
    for (let i = 1; i <= nl; i++) if (layerR(f, i) >= r - 1e-9) top = zb + i * lh;
    return top;
  };
  let capMax = 0;
  for (const f of feet.filter(f => f.cap)) {
    layer++;
    const rIn = f.hole ? rhTop + p.pitch / 2 : p.pitch;
    const turns = Math.max(1, (p.capRadius - rIn) / p.pitch);
    const sp = spiral({ cx: f.x, cy: f.y, startAngle: -90, turns, segments: Math.round(turns * 36),
      radius: t => p.capRadius - (p.capRadius - rIn) * t, z: (t, info) => S(f, info.r) });
    if (!f.hole) sp.push({ x: f.x, y: f.y, z: zTop, r: 0 });
    b.set({ layer, role: 'Top surface', fan: p.baseFan });
    b.travelTo(sp[0].x, sp[0].y, sp[0].z, { comment: `Deckschicht Fuss ${f.v}: nonplanar von r ${p.capRadius} nach innen, Rand ${p.capEdge} mm, Rundung t^${p.capPower} bis Z ${zTop.toFixed(2)}` });
    for (let k = 1; k < sp.length; k++) {
      const rm = (sp[k].r + sp[k - 1].r) / 2;
      const h = Math.max(0.1, S(f, rm) - below(f, rm));
      capMax = Math.max(capMax, h);
      b.extrudeTo(sp[k].x, sp[k].y, sp[k].z, { section: rect(p.pitch, h), speed: Math.min(p.capSpeed, p.capMaxFlow / (p.pitch * h)) });
    }
    if (p.wipeLength > 0 && p.wipeRetract > 0) b.wipe(Math.min(p.wipeLength, 1), { retract: { len: p.wipeRetract, speed: 40 }, speed: p.wipeSpeed });
  }

  const stemTop = zTop + p.stemLength;
  const legend = [];
  for (const f of feet) {
    layer++;
    const z0 = f.hole ? zb : zTop;
    const len = stemTop - z0;
    b.set({ layer, fan: p.stemFan, role: 'Support' });
    b.travelTo(f.x, f.y, z0, { comment: `Stiel Fuss ${f.v} (${TITLES[f.v]}): d ${p.stemDiameter} mm ab Z ${z0.toFixed(2)}, ${p.stemSpeed} mm/s, ${(len / p.stemSpeed / 60).toFixed(1)} min` });
    const fv = f.hole ? p.holeFootVolume : p.footVolume;
    if (fv > 0) b.stationary(fv, { flowRate: p.footFlowRate });
    let zc = z0;
    if (f.hole) {
      const steps = Math.ceil((zTop - zb) / 0.2);
      for (let j = 1; j <= steps; j++) {
        const za = zb + (zTop - zb) * (j - 1) / steps, ze = zb + (zTop - zb) * j / steps;
        const r = holeR((za + ze) / 2) - p.pitch / 4;
        const v = Math.min(p.stemSpeed, p.fillMaxFlow / (Math.PI * r * r));
        const pts = slowRisePoints({ x: f.x, y: f.y, z: za }, { x: f.x, y: f.y, z: ze }, v, { pathSpeed: p.minPathSpeed, radius: Math.min(1, r / 3) });
        for (const q of pts) b.extrudeTo(q.x, q.y, q.z, { section: circle(2 * r), speed: q.speed, flow: q.flow, ...(j === 1 && q === pts[0] ? { comment: `Loch ausgiessen bis Z ${zTop.toFixed(2)}, oben r ${rhTop.toFixed(2)}, Q hoechstens ${p.fillMaxFlow}` } : {}) });
      }
      zc = zTop;
    }
    const k = Math.max(1, Math.ceil(stemTop - zc));
    for (let j = 1; j <= k; j++) b.extrudeTo(f.x, f.y, zc + (stemTop - zc) * j / k, { section: circle(p.stemDiameter), speed: p.stemSpeed });
    tearOff(b, p, { x: f.x, y: f.y, z: stemTop });
    legend.push({ variant: f.v, title: TITLES[f.v], x: +f.x.toFixed(1), y: +f.y.toFixed(1), stemFrom: +z0.toFixed(2), minutes: +(len / p.stemSpeed / 60).toFixed(1) });
  }

  return {
    name: 'kalib-rampe',
    title: 'Kalibrierung Rampe zum Stiel',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.firstLayerHeight,
    layerTimeTested: 'Kalibrierung Rampe: Deckschichten und Stiele sind eigene Schichten, kurze Schichten sind gewollt',
    summary: { top: stemTop + p.liftAfter, rampTop: zTop, capMaxLine: +capMax.toFixed(3), legend }
  };
}

export const rampCalibModel = Object.freeze({
  name: 'kalib-rampe',
  title: 'Kalibrierung Rampe zum Stiel',
  defaults: RAMP_CALIB_DEFAULTS,
  build: (params = {}, ctx = {}) => buildRampCalib(params, ctx)
});
