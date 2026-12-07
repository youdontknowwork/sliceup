import { PathBuilder, circle, rect } from '../geometry.js';
import { deepFreeze } from '../constants.js';

export const STAR_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  diameter: 70,
  points: 5,
  innerRatio: null,
  startAngle: 90,
  layers: 5,
  baseWidth: 1.2,
  baseHeight: 0.4,
  baseSpeed: 5,
  dotRise: 1.0,
  dotVolume: 3,
  dotFlowRate: 1.5,
  dotDwell: 0.5,
  bridgeDiameter: 0.4,
  bridgeFlow: 0.8,
  bridgeSpeed: 15,
  baseFan: 0,
  fan: 100,
  nozzleTemp: null,
  bedTemp: null
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };

export function resolveStarParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in STAR_DEFAULTS));
  if (unknown.length) throw new Error(`Stern: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...STAR_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.innerRatio == null) {
    const n = p.points;
    p.innerRatio = Math.cos(2 * Math.PI / n) / Math.cos(Math.PI / n);
  }
  const t = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = t.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = t.bed ?? null;
  for (const k of ['diameter', 'baseWidth', 'baseHeight', 'baseSpeed', 'dotRise', 'dotVolume', 'dotFlowRate', 'bridgeDiameter', 'bridgeSpeed', 'bridgeFlow', 'innerRatio']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Stern: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  if (!(Number.isInteger(p.points) && p.points >= 3)) throw new Error('Stern: points muss eine ganze Zahl ab 3 sein');
  if (!(Number.isInteger(p.layers) && p.layers >= 2)) throw new Error('Stern: layers muss eine ganze Zahl ab 2 sein');
  if (!(p.dotDwell >= 0)) throw new Error('Stern: dotDwell darf nicht negativ sein');
  return p;
}

export function starCorners(p) {
  const R = p.diameter / 2, r = R * p.innerRatio;
  const out = [];
  for (let i = 0; i < 2 * p.points; i++) {
    const a = (p.startAngle + i * 180 / p.points) * Math.PI / 180;
    const rr = i % 2 === 0 ? R : r;
    out.push({ x: +(p.centerX + rr * Math.cos(a)).toFixed(4), y: +(p.centerY + rr * Math.sin(a)).toFixed(4), tip: i % 2 === 0 });
  }
  return out;
}

export function buildStarBridges(params = {}, ctx = {}) {
  const p = resolveStarParams(params, ctx);
  const corners = starCorners(p);
  const n = corners.length;
  const step = p.dotRise / n;
  const dotDia = Math.sqrt(4 * p.dotVolume / Math.PI);
  const dotSpeed = p.dotFlowRate / p.dotVolume;
  const edge = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
  const r4 = v => +v.toFixed(4);
  const b = new PathBuilder();

  const z0 = p.baseHeight;
  b.set({ layer: 1, temp: p.nozzleTemp, fan: p.baseFan, role: 'Outer wall', section: rect(p.baseWidth, p.baseHeight), speed: p.baseSpeed });
  b.travelTo(corners[0].x, corners[0].y, z0, { comment: `Schicht 1: Grundlinie ${p.baseWidth} x ${p.baseHeight} mm auf dem Bett` });
  for (let i = 1; i <= n; i++) b.extrudeTo(corners[i % n].x, corners[i % n].y, z0);

  const top = corners.map(() => z0);
  const visits = (p.layers - 1) * n;
  for (let k = 0; k < visits; k++) {
    const c = k % n, next = (k + 1) % n, round = Math.floor(k / n);
    const rise = round === 0 ? (c + 1) * step : p.dotRise;
    const zTop = r4(top[c] + rise);
    b.set({ layer: 2 + round, fan: p.fan });
    b.extrudeTo(corners[c].x, corners[c].y, zTop, {
      role: 'Support', section: circle(dotDia), speed: dotSpeed, dwell: p.dotDwell,
      comment: k === 0 ? `Dot: ${p.dotVolume} mm3 pro mm Hub (d ${dotDia.toFixed(2)} mm), dann Bruecke ${edge.toFixed(1)} mm, Wendel ${p.dotRise} mm pro Runde` : null
    });
    top[c] = zTop;
    if (k === visits - 1) break;
    b.extrudeTo(corners[next].x, corners[next].y, top[next], {
      role: 'Bridge', section: circle(p.bridgeDiameter), flow: p.bridgeFlow, speed: p.bridgeSpeed
    });
  }
  return {
    name: 'star-bridges',
    title: 'Stern aus Bruecken und Dots',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.baseHeight,
    layerTimeTested: null,
    summary: { center: { x: p.centerX, y: p.centerY }, corners: n, edge, dotDiameter: dotDia, dotSpeed, top: Math.max(...top) }
  };
}

export const starBridgesModel = Object.freeze({
  name: 'star-bridges',
  title: 'Stern aus Bruecken und Dots',
  defaults: STAR_DEFAULTS,
  build: buildStarBridges
});
