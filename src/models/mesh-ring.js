import { PathBuilder, circle, rect } from '../geometry.js';
import { deepFreeze } from '../constants.js';

export const MESH_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  diameter: 50,
  rows: 10,
  spacing: 2.5,
  height: 1.0,
  strand: 0.4,
  speed: 8,
  overlap: 1.0,
  legFrac: 0.18,
  startMin: 0.12,
  startZone: 1.5,
  topSegments: 2,
  startAngle: -90,
  baseWidth: 1.2,
  baseHeight: 0.4,
  baseSpeed: 5,
  baseFan: 0,
  fan: 100,
  nozzleTemp: null,
  bedTemp: null
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };

export function resolveMeshParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in MESH_DEFAULTS));
  if (unknown.length) throw new Error(`Mesh: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...MESH_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  const t = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = t.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = t.bed ?? null;
  for (const k of ['diameter', 'spacing', 'height', 'strand', 'speed', 'baseWidth', 'baseHeight', 'baseSpeed']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Mesh: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  if (!(Number.isInteger(p.rows) && p.rows >= 1)) throw new Error('Mesh: rows muss eine ganze Zahl ab 1 sein');
  if (!(Number.isInteger(p.topSegments) && p.topSegments >= 1)) throw new Error('Mesh: topSegments muss eine ganze Zahl ab 1 sein');
  if (!(p.overlap >= 0 && p.overlap <= 1.5)) throw new Error('Mesh: overlap muss zwischen 0 und 1.5 liegen');
  p.sectors = Math.max(3, Math.round(Math.PI * p.diameter / p.spacing));
  p.sectorsPerTurn = p.sectors + 0.5;
  return p;
}

export function buildMeshRing(params = {}, ctx = {}) {
  const p = resolveMeshParams(params, ctx);
  const R = p.diameter / 2;
  const r4 = v => +v.toFixed(4);
  const at = deg => {
    const a = deg * Math.PI / 180;
    return { x: r4(p.centerX + R * Math.cos(a)), y: r4(p.centerY + R * Math.sin(a)) };
  };
  const b = new PathBuilder();

  const zb = p.baseHeight;
  const ringSegs = 180;
  const s0 = at(p.startAngle);
  b.set({ layer: 1, temp: p.nozzleTemp, fan: p.baseFan, role: 'Outer wall', section: rect(p.baseWidth, p.baseHeight), speed: p.baseSpeed });
  b.travelTo(s0.x, s0.y, zb, { comment: `Mesh: Grundring d ${p.diameter} mm, ${p.baseWidth} x ${p.baseHeight} mm` });
  for (let i = 1; i <= ringSegs; i++) {
    const q = at(p.startAngle + i * 360 / ringSegs);
    b.extrudeTo(q.x, q.y, zb);
  }

  const startZ = r4(zb + 0.5 * p.strand);
  const endZ = startZ + p.rows * p.height;
  const w = 360 / p.sectorsPerTurn;
  const zone = p.startZone * p.height;
  const progress = z => { const u = Math.min(1, Math.max(0, (z - startZ) / zone)); return u * u; };
  const hubAt = z => p.height * (p.startMin + (1 - p.startMin) * progress(z));
  const footOf = (base, hub) => Math.max(startZ, base - p.overlap * hub * progress(base));
  let base = startZ, k = 0, maxZ = 0;
  b.set({ fan: p.fan, role: 'Bridge', section: circle(p.strand), speed: p.speed });
  b.extrudeTo(s0.x, s0.y, startZ, { layer: 2, comment: `Mesh: ${p.sectors} + 0.5 Sektoren pro Umlauf, Sektor ${(Math.PI * p.diameter / p.sectorsPerTurn).toFixed(2)} mm, Reihe ${p.height} mm, Strang ${p.strand} mm, ${p.speed} mm/s, Dip ${p.overlap} x Reihe` });
  while (base < endZ - 1e-9) {
    const hub = hubAt(base);
    const turn = Math.floor(k / p.sectorsPerTurn);
    const flow = Math.min(1, hub / p.strand);
    const a0 = p.startAngle + k * w, a1 = a0 + w;
    const top = r4(base + hub);
    const nextBase = base + hub / p.sectorsPerTurn;
    const nextFoot = r4(footOf(nextBase, hubAt(nextBase)));
    const opts = { layer: 2 + turn, flow };
    const pa = at(a0);
    b.extrudeTo(pa.x, pa.y, top, opts);
    for (let i = 1; i <= p.topSegments; i++) {
      const q = at(a0 + w * i / p.topSegments);
      b.extrudeTo(q.x, q.y, top, opts);
    }
    const pb = at(a1);
    b.extrudeTo(pb.x, pb.y, nextFoot, opts);
    maxZ = Math.max(maxZ, top);
    base = nextBase;
    k++;
  }
  return {
    name: 'mesh-ring',
    title: 'Mesh Ring',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.baseHeight,
    layerTimeTested: null,
    summary: { center: { x: p.centerX, y: p.centerY }, sectors: k, turns: k / p.sectorsPerTurn, top: maxZ }
  };
}

export const meshRingModel = Object.freeze({
  name: 'mesh-ring',
  title: 'Mesh Ring',
  defaults: MESH_DEFAULTS,
  build: buildMeshRing
});
