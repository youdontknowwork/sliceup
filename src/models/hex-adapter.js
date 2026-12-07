import { PathBuilder, rect } from '../geometry.js';
import { deepFreeze } from '../constants.js';

export const HEX_ADAPTER_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  innerSize: 10,
  outerSize: 16,
  height: 4,
  innerOversize: 0.2,
  outerUndersize: 0.2,
  lineWidth: 0.6,
  layerHeight: 0.2,
  firstLayerZ: null,
  inset: null,
  speed: 1000 / 60,
  startAngle: 180,
  firstLayerFan: 0,
  fan: 100,
  role: 'Outer wall',
  nozzleTemp: null,
  bedTemp: null
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };

export function resolveHexParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in HEX_ADAPTER_DEFAULTS));
  if (unknown.length) throw new Error(`Hex Adapter: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...HEX_ADAPTER_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.firstLayerZ == null) p.firstLayerZ = +(0.8 * p.layerHeight).toFixed(4);
  if (p.inset == null) p.inset = +(0.372 * p.lineWidth).toFixed(4);
  const t = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = t.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = t.bed ?? null;
  for (const k of ['innerSize', 'outerSize', 'height', 'lineWidth', 'layerHeight', 'firstLayerZ', 'speed']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Hex Adapter: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  p.innerApothem = (p.innerSize + p.innerOversize) / 2 + p.inset;
  p.outerApothem = (p.outerSize - p.outerUndersize) / 2 - p.inset;
  if (!(p.outerApothem - p.innerApothem >= p.lineWidth)) {
    throw new Error(`Hex Adapter: Wand zu duenn fuer die Linienbreite (innen ${p.innerApothem.toFixed(3)}, aussen ${p.outerApothem.toFixed(3)} mm)`);
  }
  p.layers = Math.max(1, Math.round(p.height / p.layerHeight));
  return p;
}

export function hexLayerPoints(p) {
  const cos30 = Math.cos(Math.PI / 6);
  const ro = p.outerApothem / cos30, ri = p.innerApothem / cos30, rm = p.outerApothem;
  const at = (r, deg) => {
    const a = deg * Math.PI / 180;
    return { x: p.centerX + r * Math.cos(a), y: p.centerY + r * Math.sin(a) };
  };
  const pts = [at(ro, p.startAngle)];
  for (let k = 0; k < 6; k++) {
    const B = p.startAngle + 60 * k;
    pts.push(at(rm, B - 30), at(ri, B), at(ri, B + 60), at(rm, B + 90), at(ro, B + 60));
  }
  return pts.map(q => ({ x: +q.x.toFixed(4), y: +q.y.toFixed(4) }));
}

export function buildHexAdapter(params = {}, ctx = {}) {
  const p = resolveHexParams(params, ctx);
  const pts = hexLayerPoints(p);
  const b = new PathBuilder();
  b.set({ layer: 1, role: p.role, fan: p.firstLayerFan, temp: p.nozzleTemp, section: rect(p.lineWidth, p.layerHeight), speed: p.speed });
  b.travelTo(pts[0].x, pts[0].y, p.firstLayerZ, { comment: 'Hex Adapter: Fahrt zum Start' });
  for (let L = 0; L < p.layers; L++) {
    const z = +(p.firstLayerZ + L * p.layerHeight).toFixed(4);
    if (L > 0) {
      b.set({ layer: L + 1, fan: p.fan });
      b.extrudeTo(pts[0].x, pts[0].y, z, { comment: `Schicht ${L + 1}: Z Fahrt mit Extrusion` });
    }
    for (let i = 1; i < pts.length; i++) {
      b.extrudeTo(pts[i].x, pts[i].y, z, i === 1 && L === 0
        ? { comment: `Hex Adapter: ${p.innerSize} auf ${p.outerSize} mm, ${p.layers} Schichten, Linie ${p.lineWidth} x ${p.layerHeight}` } : {});
    }
  }
  return {
    name: 'hex-adapter',
    title: 'Hex Adapter',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.layerHeight,
    summary: {
      center: { x: p.centerX, y: p.centerY },
      layers: p.layers,
      innerApothem: p.innerApothem,
      outerApothem: p.outerApothem,
      top: p.firstLayerZ + (p.layers - 1) * p.layerHeight
    }
  };
}

export const hexAdapterModel = Object.freeze({
  name: 'hex-adapter',
  title: 'Hex Adapter',
  defaults: HEX_ADAPTER_DEFAULTS,
  build: buildHexAdapter
});
