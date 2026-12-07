import { PathBuilder, circle, rect } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { baseShape } from '../surface.js';
import { roundFeed, round4 as r4 } from '../format.js';
import { fillConcentric } from '../concentric.js';
import { felderProUmlauf, anlauf, reihenFaktor, eingriffAnlauf, eingriffNeigung, fussTiefe, ueberhangFaktor, wellenHoehe, scheitelOrt, scheitelBremse, richtungsFaktor, strangFluss } from './wave-kern.js';

const BY_NOZZLE = {
  mesh: {
    0.4: { spacing: 7, rowHeight: 1.2, strand: 0.45, speed: 5, overlap: 1.1 },
    0.8: { spacing: 9, rowHeight: 2, strand: 0.85, speed: 6, overlap: 0.5 }
  },
  lace: {
    0.4: { spacing: 7, rowHeight: 0.9, strand: 0.45, speed: 4, overlap: 0.3 },
    0.8: { spacing: 10, rowHeight: 1, strand: 0.9, speed: 3, overlap: 0.25 }
  }
};

const FAN_BY_MATERIAL = {
  PLA: { fanSpan: 70, fanJoin: 70 },
  PETG: { fanSpan: 60, fanJoin: 60 },
  ASA: { fanSpan: 80, fanJoin: 80 },
  TPU: { fanSpan: 45, fanJoin: 45 }
};

const TEMP_BY_MATERIAL = { PLA: { nozzle: 205, bed: 55 }, PETG: { nozzle: 235, bed: 70 }, ASA: { nozzle: 260, bed: 100 }, TPU: { nozzle: 225, bed: 35 } };

export const STRAND_DEFAULTS = deepFreeze({
  pattern: 'mesh',
  centerX: null,
  centerY: null,
  diameter: 60,
  topDiameter: null,
  bulge: 0,
  flareAngle: 0,
  flareStartAngle: 0,
  flareFrom: 0,
  height: 40,
  totalHeight: null,
  form: null,
  spacing: null,
  rowHeight: null,
  strand: null,
  flow: 1,
  speed: null,
  upFactor: 0.5,
  downFactor: 2,
  landFactor: 0.5,
  overhangSpeed: 0.4,
  fieldTime: 0,
  dipFlat: 1,
  dipMin: 0,
  topFade: 0,
  topMin: 0.25,
  shapeLimit: 60,
  maxRowShift: 0,
  cross: 0,
  rowScale: 0,
  rowScaleRef: null,
  rowScaleMax: 2,
  rowSlope: 0,
  rowSurface: 0,
  overlap: null,
  startMin: 0.6,
  startZone: 1.5,
  startZoneMax: null,
  firstRowOnRing: false,
  startWedge: false,
  dipFrom: 1,
  dipZone: 1.5,
  topSegments: 3,
  round: 1,
  flatTop: 0,
  minSpeed: null,
  crestSpeed: 0.3,
  overshoot: 0,
  crestSharp: 1,
  crestShift: 0,
  wavePoints: 12,
  fanSpan: null,
  fanJoin: null,
  fanLead: 0.6,
  joinFrac: 0.2,
  footDwell: 0,
  footOnCrest: 0,
  footFlow: 1,
  firstTurnRamp: false,
  ringFlush: false,
  baseSpiral: true,
  footPearl: 0,
  footPearlTurns: 8,
  sectorStep: 0,
  sectorArc: false,
  sectorWidthMax: null,
  sectorWidthFloor: null,
  sectorDrops: null,
  mergeFrom: null,
  denseFlow: false,
  mergeMin: null,
  tipCap: false,
  tipLayer: null,
  tipTime: 5,
  tipSpeed: 8,
  lines: null,
  lineRings: null,
  lineWidth: null,
  lineSpeed: null,
  lineRamp: 3,
  lineLayers: 1,
  rail: false,
  railSpeed: null,
  railStrand: null,
  railDip: null,
  railStep: null,
  railFan: null,
  passes: 1,
  passGap: null,
  turnShift: 0,
  passSpeed: 1,
  auxFan: 0,
  floor: 'none',
  holeDiameter: 42,
  bedZone: null,
  baseLayers: 3,
  floorLayers: null,
  baseLoops: 3,
  footLoops: 0,
  baseLineWidth: null,
  baseLayerHeight: null,
  baseTailMin: 0.3,
  baseSpeed: 15,
  baseFan: 0,
  anchorGap: null,
  anchorFan: 0,
  zoneParam: null,
  zoneValues: null,
  bandParam: null,
  bandValues: null,
  markers: true,
  startAngle: -90,
  nozzleTemp: null,
  bedTemp: null
});

export const ZONE_PARAMS = Object.freeze(['strand', 'flow', 'speed', 'upFactor', 'downFactor', 'landFactor', 'overlap', 'fanSpan', 'fanJoin', 'footDwell', 'crestSpeed', 'crestSharp', 'round', 'fanLead', 'overshoot']);
export const BAND_PARAMS = Object.freeze([...ZONE_PARAMS, 'rowHeight', 'nozzleTemp']);

const lerpNozzle = (pattern, key, n) => {
  const t = BY_NOZZLE[pattern];
  const a = t[0.4][key], b = t[0.8][key];
  return +(a + (b - a) * (Math.min(0.8, Math.max(0.4, n)) - 0.4) / 0.4).toFixed(3);
};

export function parseValues(v) {
  if (v == null || v === '') return null;
  const list = Array.isArray(v) ? v : String(v).split(/[;,\s]+/).filter(Boolean);
  const out = list.map(Number);
  if (!out.length || out.some(x => !Number.isFinite(x))) throw new Error(`Kalibrierwerte ungueltig: ${v}`);
  return out;
}

const STRAND_FLOW = { lace: 3.3, mesh: 5.3 };
const BASE_STEP = 0.5;

export function resolveStrandParams(params = {}, ctx = {}, fixed = {}) {
  const unknown = Object.keys(params).filter(k => !(k in STRAND_DEFAULTS));
  if (unknown.length) throw new Error(`Strangwand: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...STRAND_DEFAULTS, ...fixed };
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p[k] = v;
  for (const k of ['zoneParam', 'bandParam']) if (p[k] === 'none') { p[k] = null; p[k === 'zoneParam' ? 'zoneValues' : 'bandValues'] = null; }
  if (!['none', 'solid', 'lamp'].includes(p.floor)) throw new Error(`Strangwand: floor ${p.floor} unbekannt (none, solid, lamp)`);
  if (p.bedZone == null) p.bedZone = ctx.material === 'PETG' ? 25 : 0;
  if (!['mesh', 'lace'].includes(p.pattern)) throw new Error(`Strangwand: pattern ${p.pattern} unbekannt (mesh, lace)`);
  const n = Number(ctx.nozzle) || 0.4;
  if (p.pattern === 'lace' && (params.downFactor == null || params.downFactor === '')) p.downFactor = 1;
  if (n > 0.8 + 1e-9) {
    const g = n / 0.8;
    if (p.spacing == null) p.spacing = +(lerpNozzle(p.pattern, 'spacing', 0.8) * g).toFixed(2);
    if (p.rowHeight == null) p.rowHeight = +(lerpNozzle(p.pattern, 'rowHeight', 0.8) * g).toFixed(2);
    if (p.strand == null) p.strand = +(0.9 * n).toFixed(2);
    if (p.overlap == null) p.overlap = 0.3;
    if (p.speed == null) p.speed = +(STRAND_FLOW[p.pattern] * n * n / (Math.PI / 4 * p.strand * p.strand)).toFixed(1);
  }
  if (p.minSpeed == null) p.minSpeed = n > 0.8 + 1e-9 ? +(0.4 * p.speed).toFixed(2) : 0;
  if (!(p.flatTop >= 0 && p.flatTop <= 0.9)) throw new Error('Strangwand: flatTop 0 bis 0.9');
  for (const k of ['spacing', 'rowHeight', 'strand', 'speed', 'overlap']) if (p[k] == null) p[k] = lerpNozzle(p.pattern, k, n);
  if (p.pattern === 'lace' && p.rowHeight > 1.0 * n / 0.4 && (params.upFactor == null || params.upFactor === '')) p.upFactor = 0.35;
  const fm = FAN_BY_MATERIAL[ctx.material] || FAN_BY_MATERIAL.PLA;
  if (p.fanSpan == null) p.fanSpan = fm.fanSpan;
  if (p.fanJoin == null) p.fanJoin = fm.fanJoin;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.form != null && (typeof p.form !== 'object' || Array.isArray(p.form))) throw new Error('Strangwand: form muss ein Objekt sein');
  if (!(p.shapeLimit >= 20 && p.shapeLimit <= 90)) throw new Error('Strangwand: shapeLimit 20 bis 90 Grad');
  if (p.form && p.flareAngle > 0) throw new Error('Strangwand: form und flareAngle nicht zusammen');
  if (p.flareAngle > 0) {
    if (p.topDiameter != null && p.topDiameter !== p.diameter) throw new Error('Strangwand: flareAngle und topDiameter nicht zusammen');
    if (p.bulge) throw new Error('Strangwand: flareAngle und bulge nicht zusammen');
    if (!(p.flareAngle < 85 && p.flareStartAngle >= 0 && p.flareStartAngle < 85)) throw new Error('Strangwand: Ueberhang Winkel 0 bis 85 Grad');
    if (!(p.flareFrom >= 0 && p.flareFrom < p.height)) throw new Error('Strangwand: flareFrom muss unter height liegen');
    p.topDiameter = +(p.diameter + 2 * flareRise(p, p.height)).toFixed(2);
  }
  if (p.topDiameter == null) p.topDiameter = p.diameter;
  if (p.baseLineWidth == null) p.baseLineWidth = +(1.1 * n).toFixed(3);
  if (p.baseLayerHeight == null) p.baseLayerHeight = +(0.5 * n).toFixed(3);
  if (p.anchorGap == null) p.anchorGap = +(0.5 * p.baseLayerHeight).toFixed(3);
  const t = TEMP_BY_MATERIAL[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = t.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = t.bed ?? null;
  for (const k of ['diameter', 'topDiameter', 'height', 'spacing', 'rowHeight', 'strand', 'flow', 'speed', 'overhangSpeed', 'baseLineWidth', 'baseLayerHeight', 'baseSpeed']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Strangwand: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  for (const k of ['overlap', 'dipMin', 'dipFlat', 'topFade', 'rowSurface', 'startMin', 'dipFrom', 'dipZone', 'round', 'crestSpeed', 'crestShift', 'joinFrac', 'footDwell', 'anchorGap', 'anchorFan', 'fanLead']) {
    if (!(Number.isFinite(p[k]) && p[k] >= 0)) throw new Error(`Strangwand: ${k} muss eine Zahl ab 0 sein (ist ${p[k]})`);
  }
  for (const k of ['upFactor', 'downFactor', 'landFactor']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Strangwand: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  if (p.totalHeight != null) {
    const minTop = p.baseLayers * p.baseLayerHeight + p.rowHeight;
    if (!(Number.isFinite(p.totalHeight) && p.totalHeight > minTop)) throw new Error(`Strangwand: totalHeight muss ueber Grundring plus einer Reihe liegen (mehr als ${minTop.toFixed(2)} mm, ist ${p.totalHeight})`);
  }
  if (!(Number.isFinite(p.topMin) && p.topMin > 0 && p.topMin <= 1)) throw new Error('Strangwand: topMin ueber 0 bis 1');
  if (!(Number.isInteger(p.passes) && p.passes >= 1 && p.passes <= 3)) throw new Error('Strangwand: passes 1 bis 3');
  if (p.sectorDrops != null && !(Array.isArray(p.sectorDrops) && p.sectorDrops.every(d => Array.isArray(d) && Number.isFinite(d[0]) && Number.isInteger(d[1]) && d[1] >= 3 && d[1] % 2 === 1))) throw new Error('Strangwand: sectorDrops ist eine Liste [Hoehe, ungerader Faktor ab 3]');
  if (!(Number.isFinite(p.turnShift) && p.turnShift >= 0 && p.turnShift <= 3)) throw new Error('Strangwand: turnShift 0 bis 3');
  if (!(Number.isFinite(p.passSpeed) && p.passSpeed >= 0.5 && p.passSpeed <= 3)) throw new Error('Strangwand: passSpeed 0.5 bis 3');
  if (!(Number.isFinite(p.crestSharp) && p.crestSharp >= 1 && p.crestSharp <= 6)) throw new Error('Strangwand: crestSharp 1 bis 6');
  if (p.passGap == null) p.passGap = +(0.78 * p.strand).toFixed(3);
  if (!(Number.isFinite(p.passGap) && p.passGap > 0)) throw new Error('Strangwand: passGap muss eine Zahl > 0 sein');
  if (p.overlap > 1.6) throw new Error('Strangwand: overlap hoechstens 1.6');
  if (p.crestShift > 1) throw new Error('Strangwand: crestShift hoechstens 1');
  for (const k of ['baseLayers', 'baseLoops', 'footLoops', 'topSegments', 'wavePoints']) {
    if (!(Number.isInteger(p[k]) && p[k] >= (k === 'baseLayers' || k === 'baseLoops' || k === 'footLoops' ? 0 : 1))) throw new Error(`Strangwand: ${k} muss eine ganze Zahl sein`);
  }
  let rMin = Math.min(p.diameter, p.topDiameter) / 2 + Math.min(0, p.bulge);
  let dMid = (p.diameter + p.topDiameter) / 2 + p.bulge;
  let sMax = Math.max(p.diameter, p.topDiameter) / 2 + Math.max(0, p.bulge), cMin = 2 * Math.PI * rMin;
  let rFoot = p.diameter / 2;
  if (p.form) {
    const base = baseShape(limitedForm(p), p.diameter / 2).base;
    SHAPES.set(p, base);
    let sum = 0, cnt = 0;
    rMin = Infinity; sMax = 0; cMin = Infinity; rFoot = Infinity;
    for (let j = 0; j <= 24; j++) {
      for (let i = 0; i < 72; i++) {
        const r = base(i / 72, j / 24);
        rMin = Math.min(rMin, r);
        if (j === 0) rFoot = Math.min(rFoot, r);
        if (j >= 6 && j <= 18) { sum += r; cnt++; }
      }
      const c = outlineLength(th => base(th / (2 * Math.PI), j / 24));
      sMax = Math.max(sMax, c / (2 * Math.PI));
      cMin = Math.min(cMin, c);
    }
    dMid = 2 * sum / cnt;
    if (p.sectorArc) {
      let len = 0;
      for (let j = 6; j <= 18; j++) len += outlineLength(th => base(th / (2 * Math.PI), j / 24));
      dMid = len / 13 / Math.PI;
    }
  }
  if (rMin < 5) throw new Error('Strangwand: Radius irgendwo unter 5 mm');
  if (p.floor === 'lamp' && !(p.holeDiameter / 2 + (3 + p.footLoops) * p.baseLineWidth < rFoot)) throw new Error(`Strangwand: Loch ${p.holeDiameter} mm ist zu gross fuer den Fuss (etwa ${(2 * rFoot).toFixed(0)} mm)`);
  if (p.zoneParam === 'strand' && p.zoneValues == null && p.bandParam === 'upFactor') p.zoneValues = [1.0, 1.1, 1.2, 1.3].map(f => +(f * n).toFixed(2));
  if (p.zoneParam === 'strand' && p.zoneValues == null) p.zoneValues = [0.9, 1.0, 1.1, 1.2].map(f => +(f * n).toFixed(2));
  if (p.bandParam === 'speed' && p.bandValues == null) p.bandValues = [5, 7, 9, 12];
  if (p.bandParam === 'nozzleTemp' && p.bandValues == null) {
    const t0 = (TEMP_BY_MATERIAL[ctx.material] || TEMP_BY_MATERIAL.PLA).nozzle;
    p.bandValues = [-10, 0, 10, 20].map(d => t0 + d);
  }
  p.zoneValues = parseValues(p.zoneValues);
  p.bandValues = parseValues(p.bandValues);
  if (p.zoneParam && !ZONE_PARAMS.includes(p.zoneParam)) throw new Error(`Strangwand: ${p.zoneParam} geht nicht als Zone (moeglich: ${ZONE_PARAMS.join(', ')})`);
  if (p.bandParam && !BAND_PARAMS.includes(p.bandParam)) throw new Error(`Strangwand: ${p.bandParam} geht nicht als Band (moeglich: ${BAND_PARAMS.join(', ')})`);
  for (const k of ['lines', 'lineRings']) {
    if (p[k] == null) continue;
    if (!Array.isArray(p[k]) || p[k].some(l => !Array.isArray(l) || l.length < 2 || l.some(v => !Number.isFinite(+v)))) throw new Error(`Strangwand: ${k} als Liste von Zahlenlisten`);
    p[k] = p[k].map(l => l.map(Number));
  }
  if (p.lineWidth == null) p.lineWidth = +(1.1 * n).toFixed(3);
  if (p.lineSpeed == null) p.lineSpeed = p.speed;
  if (!(p.lineWidth > 0 && p.lineSpeed > 0 && p.lineRamp >= 0)) throw new Error('Strangwand: lineWidth, lineSpeed > 0, lineRamp ab 0');
  if (!(Number.isInteger(p.lineLayers) && p.lineLayers >= 1 && p.lineLayers % 2 === 1 && p.lineLayers <= 7)) throw new Error('Strangwand: lineLayers ungerade 1 bis 7');
  if (p.zoneParam && !p.zoneValues) throw new Error('Strangwand: zoneValues fehlen');
  if (p.bandParam && !p.bandValues) throw new Error('Strangwand: bandValues fehlen');
  if (p.rowScaleRef == null) p.rowScaleRef = p.spacing;
  if (p.sectorWidthMax == null) p.sectorWidthMax = +(2.5 * p.spacing).toFixed(2);
  if (!(Number.isFinite(p.sectorWidthMax) && p.sectorWidthMax >= 0)) throw new Error('Strangwand: sectorWidthMax muss eine Zahl ab 0 sein');
  const need = p.sectorWidthMax > 0 ? Math.ceil(2 * Math.PI * sMax / p.sectorWidthMax - 0.5 - 1e-9) : 0;
  if (p.sectorWidthFloor == null) p.sectorWidthFloor = +(0.6 * p.spacing).toFixed(2);
  if (!(Number.isFinite(p.sectorWidthFloor) && p.sectorWidthFloor >= 0)) throw new Error('Strangwand: sectorWidthFloor muss eine Zahl ab 0 sein');
  const cap = p.sectorWidthFloor > 0 && Number.isFinite(cMin) ? Math.max(6, need, Math.floor(cMin / p.sectorWidthFloor - 0.5 + 1e-9)) : Infinity;
  const s0 = Math.max(Math.min(Math.PI * dMid / p.spacing, cap), need);
  p.sectors = Math.min(Math.max(6, need, Math.round(s0)), Math.max(cap, need, 6));
  if (!(Number.isInteger(p.sectorStep) && p.sectorStep >= 0 && p.sectorStep <= 24)) throw new Error('Strangwand: sectorStep 0 bis 24');
  if (p.sectorStep > 1) {
    const ok = [];
    for (let s = Math.max(6, need); s <= Math.ceil(s0) + p.sectorStep; s++) if ((2 * s + 1) % p.sectorStep === 0) ok.push(s);
    const pool = ok.some(s => s <= cap) ? ok.filter(s => s <= cap) : ok;
    if (pool.length) p.sectors = pool.reduce((a, b) => (Math.abs(b - s0) < Math.abs(a - s0) ? b : a));
  }
  p.sectorsPerTurn = felderProUmlauf(p.sectors);
  p.sectorWidthMin = +(cMin / p.sectorsPerTurn).toFixed(2);
  p.sectorWidth = +(Math.PI * (p.sectorArc && p.form ? dMid : p.diameter) / p.sectorsPerTurn).toFixed(2);
  return p;
}

const SHAPES = new WeakMap();

function outlineLength(rOf, n = 360) {
  let len = 0, px = rOf(0), py = 0;
  for (let i = 1; i <= n; i++) {
    const th = 2 * Math.PI * i / n, r = rOf(th), x = r * Math.cos(th), y = r * Math.sin(th);
    len += Math.hypot(x - px, y - py); px = x; py = y;
  }
  return len;
}

function arcMapper(radius, a0, z0, dz = 0.5, n = 720, smooth = 8) {
  const TAU = 2 * Math.PI, tables = [];
  const sample = z => { const rr = new Float64Array(n); for (let k = 0; k < n; k++) rr[k] = radius(z, a0 + TAU * k / n); return rr; };
  const shift = (A, B) => {
    const err = d => { let e = 0; for (let k = 0; k < n; k += 2) { const v = B[(k + d + n) % n] - A[k]; e += v * v; } return e; };
    let best = 0, be = err(0);
    for (let d = 1; d <= 12; d++) for (const s of [d, -d]) { const e = err(s); if (e < be - 1e-9 * (1 + be)) { be = e; best = s; } }
    const em = err(best - 1), ep = err(best + 1), den = em - 2 * be + ep;
    return best + (den > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (em - ep) / den)) : 0);
  };
  const table = i => {
    while (tables.length <= i) {
      const j = tables.length, z = z0 + j * dz, rr = sample(z);
      const rot = j === 0 ? 0 : tables[j - 1].rot + TAU * shift(tables[j - 1].rr, rr) / n;
      const s0 = a0 + rot, c = new Float64Array(n + 1);
      let px = radius(z, s0), py = 0;
      for (let k = 1; k <= n; k++) {
        const th = TAU * k / n, r = radius(z, s0 + th), x = r * Math.cos(th), y = r * Math.sin(th);
        c[k] = c[k - 1] + Math.hypot(x - px, y - py); px = x; py = y;
      }
      tables.push({ c, len: c[n], s0, rot, rr });
    }
    return tables[i];
  };
  const inv = (t, g) => {
    const v = g * t.len, c = t.c;
    let lo = Math.min(n - 1, Math.max(0, Math.floor(g * n))), hi = 0, far = 0;
    while (lo > 0 && !(c[lo] <= v) && far < 8) { lo--; far++; }
    while (lo < n - 1 && c[lo + 1] <= v && far < 8) { lo++; far++; }
    if (far < 8 && (c[lo] <= v || lo === 0)) hi = lo + 1;
    else {
      lo = 0; hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= v) lo = m; else hi = m; }
    }
    const d = c[hi] - c[lo];
    return (lo + (d > 0 ? (v - c[lo]) / d : 0)) / n;
  };
  const level = z => { const s = Math.max(0, (z - z0) / dz), i = Math.floor(s); return [i, s - i]; };
  return {
    theta(z, phi) {
      const f = (phi - a0) / TAU, turns = Math.floor(f), g = f - turns, [i, u] = level(z);
      let sum = 0, wsum = 0;
      for (let j = i - smooth; j <= i + 1 + smooth; j++) {
        if (j < 0) continue;
        const wt = Math.max(0, smooth + 1 - Math.abs(j - i - u));
        if (wt > 0) { sum += wt * inv(table(j), g); wsum += wt; }
      }
      return table(i).s0 * (1 - u) + table(i + 1).s0 * u + TAU * (turns + sum / wsum);
    },
    length(z) { const [i, u] = level(z); return table(i).len * (1 - u) + table(i + 1).len * u; }
  };
}

export function widthWarnings(p) {
  return p.sectorWidthMin < 0.4 * p.spacing ? [`Form weitet sich fuer Wave zu stark: damit die Felder hoechstens ${p.sectorWidthMax} mm breit werden, sind sie an der schmalsten Stelle nur ${p.sectorWidthMin} mm breit und die Straenge liegen dort dicht.`] : [];
}

export const COIL_RATIO = 1.7;
export function coilWarnings(p, n) {
  const list = [p.strand, ...(p.zoneParam === 'strand' ? p.zoneValues : []), ...(p.bandParam === 'strand' ? p.bandValues : [])];
  const bad = [...new Set(list.filter(d => (d / n) ** 2 > COIL_RATIO))];
  const w = bad.length ? [`Strang ${bad.join(', ')} mm ist dicker als etwa 1.3 x Duese (${n} mm): der freie Strang kringelt sich. Dicker geht nur mit groesserer Duese.`] : [];
  return w.concat(contactWarnings(p, n));
}

export function contactWarnings(p, n) {
  const k = n / 0.4, rows = [p.rowHeight, ...(p.bandParam === 'rowHeight' ? p.bandValues : [])];
  const rhMax = Math.max(...rows), w = [];
  const ups = [p.upFactor, ...(p.zoneParam === 'upFactor' ? p.zoneValues : []), ...(p.bandParam === 'upFactor' ? p.bandValues : [])];
  const speeds = [p.speed, ...(p.zoneParam === 'speed' ? p.zoneValues : []), ...(p.bandParam === 'speed' ? p.bandValues : [])];
  if (p.pattern === 'lace') {
    if (rhMax > 1.8 * k) w.push(`Reihe ${rhMax} mm ist hoeher als getestet (bis ${+(1.8 * k).toFixed(2)} mm): die Fuesse koennen den Kontakt zur Reihe darunter verlieren.`);
    else if (rhMax > 1.0 * k && Math.max(...ups) > 0.35) w.push(`Reihe ${rhMax} mm haelt nur mit langsamem Hochfahren (upFactor 0.35), sonst verliert die Wand den Kontakt.`);
    if (n <= 0.5 && Math.max(...speeds) > 5) w.push(`Tempo ${Math.max(...speeds)} mm/s: ab 6 verlor Lace in der Kalibrierung den Kontakt (gut 4 bis 5).`);
  } else if (rhMax > 2.4 * k) w.push(`Reihe ${rhMax} mm ist hoeher als getestet (Mesh bis ${+(2.4 * k).toFixed(2)} mm): die Fuesse koennen den Kontakt verlieren.`);
  return w;
}

export function flareRise(p, h) {
  if (!(p.flareAngle > 0) || h <= p.flareFrom) return 0;
  const L = p.height - p.flareFrom, u = Math.min(h - p.flareFrom, L);
  const a0 = p.flareStartAngle * Math.PI / 180, a1 = p.flareAngle * Math.PI / 180;
  if (Math.abs(a1 - a0) < 1e-9) return Math.tan(a0) * u;
  const k = (a1 - a0) / L;
  return (Math.log(Math.cos(a0)) - Math.log(Math.cos(a0 + k * u))) / k;
}

const limitedForm = p => ({ ...p.form, limitAngle: p.shapeLimit, limitHeight: p.height });

const smooth = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

export function buildStrandWall(params = {}, ctx = {}, fixed = {}) {
  const p = resolveStrandParams(params, ctx, fixed);
  const res = p.totalHeight == null ? buildWall(p, ctx, fixed).res : fitTotalHeight(params, ctx, fixed, p);
  if (p.totalHeight != null) for (const s of res.segments) if (s.z > p.totalHeight && s.z < p.totalHeight + 0.01) s.z = p.totalHeight;
  return p.passes > 1 ? sidePasses(res, p) : res;
}

function sidePasses(res, p) {
  const S = res.segments, out = [];
  const off = (q, d) => {
    const dx = q.x - p.centerX, dy = q.y - p.centerY, r = Math.hypot(dx, dy) || 1, k = (r + d) / r;
    return { x: r4(p.centerX + dx * k), y: r4(p.centerY + dy * k), z: q.z };
  };
  const at = (q, pt, type, flow, speed, fan, retract) => ({
    type, x: pt.x, y: pt.y, z: pt.z, section: q.section, flow, speed, flowRate: q.flowRate, duration: q.duration, fan, temp: q.temp,
    extruder: q.extruder, role: q.role, layer: q.layer, accel: q.accel, dwell: 0, retract, wipe: q.wipe, comment: null, meta: q.meta
  });
  for (let i = 0; i < S.length;) {
    let j = i;
    while (j < S.length && S[j].layer === S[i].layer) j++;
    const g = S.slice(i, j), f = g.findIndex(s => s.type === 'extrude');
    for (const s of g) out.push(s);
    if (i > 0 && g[0].layer > p.baseLayers && f >= 0) {
      const from = k => (k === 0 ? S[i - 1] : g[k - 1]), end = g.at(-1), fan = end.fan;
      for (let n = 1; n < p.passes; n++) {
        const d = n * p.passGap, back = n % 2 === 1;
        out.push(at(end, off(back ? end : from(f), d), 'extrude', 0.5, end.speed, fan, end.retract));
        const idx = [];
        for (let k = f; k < g.length; k++) idx.push(k);
        if (back) idx.reverse();
        for (const k of idx) {
          const q = g[k], pt = off(back ? from(k) : q, d);
          out.push(q.type === 'extrude' ? at(q, pt, q.type, q.flow, p.passSpeed === 1 ? q.speed : roundFeed(q.speed * p.passSpeed * 60) / 60, fan, q.retract) : at(q, pt, 'travel', q.flow, null, q.fan, false));
        }
      }
      if (j < S.length && p.turnShift > 0 && p.passes % 2 === 0) {
        const ang = q => Math.atan2(q.y - p.centerY, q.x - p.centerX), ae = ang(end);
        let best = f, bd = Infinity;
        for (let k = f; k < Math.min(g.length - 1, f + 60); k++) {
          if (g[k].type !== 'extrude') continue;
          const dd = Math.abs(Math.atan2(Math.sin(ang(g[k]) - ae), Math.cos(ang(g[k]) - ae)));
          if (dd < bd) { bd = dd; best = k; }
        }
        out.push(at(end, from(f), 'extrude', 0.15, end.speed, fan, end.retract));
        for (let k = f; k <= best; k++) if (g[k].type === 'extrude') out.push(at(end, g[k], 'extrude', 0.15, end.speed, fan, end.retract));
        out.push(at(end, end, 'extrude', 0.15, end.speed, fan, end.retract));
      } else if (j < S.length) out.push(at(end, end, 'extrude', 0.5, end.speed, fan, end.retract));
    }
    i = j;
  }
  return { ...res, segments: out, summary: { ...res.summary, passes: p.passes, passGap: p.passGap } };
}

function fitTotalHeight(params, ctx, fixed, p0) {
  const T = p0.totalHeight, zs = p0.baseLayers * p0.baseLayerHeight + p0.anchorGap;
  const rh = p0.rowHeight, band = p0.bandParam === 'rowHeight' ? p0.bandValues : null;
  const q5 = v => Math.round(v * 1e5) / 1e5;
  const make = (H, f) => resolveStrandParams({ ...params, height: q5(H), rowHeight: q5(rh * f), ...(band ? { bandValues: band.map(v => q5(v * f)) } : {}) }, ctx, fixed);
  const seen = new Map();
  let last = null;
  const probe = (h, f) => {
    const key = `${q5(h)}:${q5(rh * f)}:${band ? band.map(v => q5(v * f)).join(',') : ''}`;
    let hit = seen.get(key);
    if (!hit) {
      const q = make(h, f), o = buildWall(q, ctx, fixed, true);
      hit = { q, top: o.res.summary.top, lastBase: o.lastBase, lastStep: o.lastStep, arc: o.arc };
      seen.set(key, hit);
    }
    last = hit;
    return hit;
  };
  let H = Math.max(0.5, T - zs - rh), out = probe(H, 1);
  for (let i = 0; i < 12; i++) {
    const d = T - out.top, st = out.lastStep;
    if (Math.abs(d) <= 0.5 * st) break;
    H = Math.max(0.2, out.lastBase - zs + 0.5 * st + (Math.abs(d) <= 1.5 * st ? Math.sign(d) * st : d));
    out = probe(H, 1);
  }
  H = Math.max(0.2, out.lastBase - zs + 0.5 * out.lastStep);
  let f0 = 1, t0 = out.top;
  let f1 = (T - zs) / Math.max(1e-3, t0 - zs);
  for (let i = 0; i < 8 && Math.abs(T - out.top) > 0.002; i++) {
    out = probe(H * f1, f1);
    const t1 = out.top;
    const f2 = Math.abs(t1 - t0) > 1e-6 ? f1 + (T - t1) * (f1 - f0) / (t1 - t0) : f1 * (T - zs) / Math.max(1e-3, t1 - zs);
    f0 = f1; t0 = t1; f1 = f2;
  }
  return buildWall(last.q, ctx, fixed, false, last).res;
}

const DRY_BUILDER = Object.freeze({ position: null, set() { return this; }, travelTo() { return null; }, extrudeTo() { return null; }, extrudeFast() { return null; }, stationary() { return null; }, segments: () => [], take: () => [] });

function buildWall(p, ctx, fixed, dry = false, keep = null) {
  const b = dry ? DRY_BUILDER : new PathBuilder();
  const n = Number(ctx.nozzle) || 0.4;

  const baseTop = p.baseLayers * p.baseLayerHeight;
  const zs = r4(baseTop + p.anchorGap);
  const H = p.height;
  const R0 = p.diameter / 2, R1 = p.topDiameter / 2;
  const formBase = p.form ? SHAPES.get(p) || baseShape(limitedForm(p), R0).base : null;
  if (!dry) SHAPES.delete(p);
  const uOf = th => (((th / (2 * Math.PI)) % 1) + 1) % 1;
  const radius = (z, th = 0) => {
    const t = Math.min(1, Math.max(0, (z - zs) / H));
    if (formBase) return formBase(uOf(th), t);
    if (p.flareAngle > 0) return R0 + flareRise(p, Math.max(0, z - zs));
    return R0 + (R1 - R0) * t + p.bulge * Math.sin(Math.PI * t);
  };
  const steep = (z, th = 0) => {
    const d = 0.25;
    return Math.abs(radius(z + d, th) - radius(z - d, th)) / (2 * d);
  };
  const a0 = p.startAngle * Math.PI / 180;
  const arc = p.sectorArc && formBase ? (keep && keep.arc) || arcMapper(radius, a0, zs) : null;
  const mapT = (z, phi) => (arc ? arc.theta(z, phi) : phi);
  const at = (theta, z, dr = 0) => {
    const r = radius(z, theta) + dr;
    return { x: r4(p.centerX + r * Math.cos(theta)), y: r4(p.centerY + r * Math.sin(theta)), z: r4(z) };
  };
  const atN = (theta, z, zr, dn) => {
    if (!dn) return at(theta, z);
    const r = radius(z, theta), c = Math.cos(theta), s = Math.sin(theta);
    const d = 1e-4, rp = (radius(zr, theta + d) - radius(zr, theta - d)) / (2 * d), L = Math.hypot(radius(zr, theta), rp) || 1, rr = radius(zr, theta);
    return { x: r4(p.centerX + r * c + dn * (rr * c + rp * s) / L), y: r4(p.centerY + r * s + dn * (rr * s - rp * c) / L), z: r4(z) };
  };

  const nZones = p.zoneParam ? p.zoneValues.length : 1;
  const nBands = p.bandParam ? p.bandValues.length : 1;
  const zoneOf = theta => {
    const f = (((theta - a0) / (2 * Math.PI)) % 1 + 1) % 1;
    return Math.min(nZones - 1, Math.floor(f * nZones + 1e-9));
  };
  const bandsFrom = Math.min(zs + p.startZone * p.rowHeight, zs + 0.5 * H);
  const bandSpan = zs + H - bandsFrom;
  const bandOf = z => Math.min(nBands - 1, Math.max(0, Math.floor((z - bandsFrom) / bandSpan * nBands)));
  const get = (key, zone, band) => {
    if (p.bandParam === key) return p.bandValues[band];
    if (p.zoneParam === key) return p.zoneValues[zone];
    return p[key];
  };

  const ringSegs = Math.max(90, Math.round(2 * Math.PI * R0 / 1.5));
  const lw = p.baseLineWidth;
  b.set({ temp: p.nozzleTemp, fan: p.baseFan, role: 'Outer wall', speed: p.baseSpeed });
  const offsets = [];
  const ringOut = p.ringFlush ? p.strand / 2 - 0.2 - lw / 2 : (p.baseLoops - 1) / 2 * lw;
  for (let i = -p.footLoops; i < p.baseLoops; i++) offsets.push(ringOut - (p.baseLoops - 1 - i) * lw);
  const ringPoint = (theta, z, dr) => {
    const r = radius(zs, theta), c = Math.cos(theta), s = Math.sin(theta);
    const d = 1e-4, rp = (radius(zs, theta + d) - radius(zs, theta - d)) / (2 * d);
    const L = Math.hypot(r, rp) || 1;
    return { x: r4(p.centerX + r * c + dr * (r * c + rp * s) / L), y: r4(p.centerY + r * s + dr * (r * s - rp * c) / L), z: r4(z) };
  };
  const angleNear = (q, th) => { const a = Math.atan2(q.y - p.centerY, q.x - p.centerX); return th + (a - th) - 2 * Math.PI * Math.round((a - th) / (2 * Math.PI)); };
  let started = false;
  const zoneStarts = [];
  for (let k = 0; k < nZones; k++) zoneStarts.push(a0 + 2 * Math.PI * k / nZones);
  const spiralBase = p.baseSpiral && p.baseLayers > 0 && !(p.markers && nZones > 1) && (p.floor !== 'none' || offsets.length > 1);
  if (spiralBase && !dry) {
    const holeR = p.floor === 'lamp' ? p.holeDiameter / 2 : 0, rC = holeR + 0.5 * lw, dOut = offsets[offsets.length - 1];
    const M = Math.max(120, Math.round(2 * Math.PI * R0 / BASE_STEP));
    const C = p.floor === 'none' ? th => ringPoint(th, 0, offsets[0]) : th => ({ x: p.centerX + rC * Math.cos(th), y: p.centerY + rC * Math.sin(th) });
    const O = th => ringPoint(th, 0, dOut);
    let gMax = 0;
    for (let i = 0; i < M; i++) { const th = a0 + 2 * Math.PI * i / M, o = O(th), c = C(th); gMax = Math.max(gMax, Math.hypot(o.x - c.x, o.y - c.y)); }
    const N = Math.max(1, Math.round(gMax / (0.95 * lw)));
    const tAt = j => Math.min(1, Math.max(0, (j - M) / (M * N)));
    const pts = [], last = M * (N + 2);
    for (let j = 0; j <= last; j++) {
      const th = a0 + 2 * Math.PI * j / M, t = tAt(j), c = C(th), o = O(th), g = Math.hypot(o.x - c.x, o.y - c.y);
      const q = { x: r4(c.x + (o.x - c.x) * t), y: r4(c.y + (o.y - c.y) * t), w: j < M ? lw : Math.max(p.baseTailMin * lw, g * (t - tAt(j - M))), t };
      const a = pts[pts.length - 1];
      if (a && j < last && Math.hypot(q.x - a.x, q.y - a.y) < BASE_STEP) { a.w = Math.max(a.w, q.w); continue; }
      pts.push(q);
    }
    for (let L = 0; L < p.baseLayers; L++) {
      const z = r4((L + 1) * p.baseLayerHeight), out = (p.baseLayers - 1 - L) % 2 === 0;
      const seq = out ? pts : [...pts].reverse();
      b.set({ layer: L + 1, role: 'Internal solid infill', speed: p.floor === 'none' ? p.baseSpeed : L === 0 ? 20 : 25 });
      if (L === 0) b.travelTo(seq[0].x, seq[0].y, z, { comment: `${p.floor === 'none' ? 'Grundring' : 'Boden und Grundring'} als Spirale ohne Absetzen: ${p.baseLayers} Lagen, ${N} Windungen, ${lw} x ${p.baseLayerHeight} mm` });
      else b.extrudeTo(seq[0].x, seq[0].y, z, { section: rect(0.3 * lw, p.baseLayerHeight) });
      for (let i = 1; i < seq.length; i++) {
        const q = seq[i], w = out ? q.w : seq[i - 1].w;
        b.extrudeTo(q.x, q.y, z, { section: rect(w, p.baseLayerHeight), role: p.floor === 'none' || q.t > 1 - 1.5 * p.baseLoops / N ? 'Outer wall' : 'Internal solid infill' });
      }
    }
    started = true;
    b.set({ role: 'Outer wall', speed: p.baseSpeed });
  }
  for (let L = 0; L < (spiralBase || dry ? 0 : p.baseLayers); L++) {
    const z = (L + 1) * p.baseLayerHeight;
    b.set({ layer: L + 1, section: rect(lw, p.baseLayerHeight) });
    if (p.floor !== 'none' && L < (p.floorLayers ?? p.baseLayers)) {
      let rMin = Infinity;
      for (let i = 0; i < 90; i++) rMin = Math.min(rMin, radius(zs, a0 + 2 * Math.PI * i / 90));
      const holeR = p.floor === 'lamp' ? p.holeDiameter / 2 : 0;
      const fill = { role: 'Internal solid infill', speed: L === 0 ? 20 : 40 };
      const edge = [];
      let aMax = -Infinity;
      for (let i = 0; i <= ringSegs; i++) {
        const th = a0 + 2 * Math.PI * i / ringSegs, q = ringPoint(th, z, offsets[0]), aq = angleNear(q, th);
        if (aq <= aMax && i < ringSegs) continue;
        aMax = Math.max(aMax, aq);
        edge.push(i === ringSegs ? edge[0] : { x: q.x, y: q.y });
      }
      const circ = r => { const M = Math.max(48, Math.ceil(2 * Math.PI * r / 0.8)), o = []; for (let k = 0; k <= M; k++) { const t = a0 + 2 * Math.PI * k / M; o.push({ x: r4(p.centerX + r * Math.cos(t)), y: r4(p.centerY + r * Math.sin(t)) }); } return o; };
      b.set({ role: fill.role, speed: fill.speed });
      if (holeR) {
        for (const rr of [holeR + 0.5 * lw, holeR + 1.45 * lw]) {
          const c = circ(rr);
          b.travelTo(c[0].x, c[0].y, z);
          for (let i = 1; i < c.length; i++) b.extrudeTo(c[i].x, c[i].y, z);
        }
      }
      fillConcentric(b, holeR ? [edge, circ(holeR + 1.45 * lw)] : [edge], z, 0.95 * lw, { reverse: L % 2 === 1 });
      b.set({ role: 'Outer wall', speed: p.baseSpeed });
    }
    const order = offsets;
    for (const [li, dr] of order.entries()) {
      const s = ringPoint(a0, z, dr);
      const cm = L === 0 && li === 0 ? { comment: `Grundring: ${p.baseLayers} Lagen x ${p.baseLoops + p.footLoops} Bahnen, ${lw} x ${p.baseLayerHeight} mm` } : undefined;
      const pos = b.position;
      if (!started || li === 0 && (!pos || Math.hypot(s.x - pos.x, s.y - pos.y) > 2 * lw)) b.travelTo(s.x, s.y, z, cm);
      else b.extrudeTo(s.x, s.y, z, cm);
      started = true;
      let aMax = angleNear(s, a0);
      const outer = li === order.length - 1 && dr === offsets[offsets.length - 1];
      for (let i = 1; i <= ringSegs; i++) {
        const th = a0 + 2 * Math.PI * i / ringSegs;
        if (p.markers && nZones > 1 && L === 0 && outer) {
          const thPrev = a0 + 2 * Math.PI * (i - 1) / ringSegs;
          for (let zi = 0; zi < nZones; zi++) {
            const zsA = zoneStarts[zi] + 2 * Math.PI * (2 / (2 * Math.PI * R0));
            if (zsA > thPrev && zsA <= th) {
              for (let m = 0; m <= zi; m++) {
                const tm = zsA + m * 1.6 / R0;
                const q = ringPoint(tm, z, dr), o = ringPoint(tm, z, dr + 3);
                b.extrudeTo(q.x, q.y, z);
                b.extrudeTo(o.x, o.y, z, { comment: m === 0 ? `Zone ${zi + 1}: ${zi + 1} Strich(e)` : null });
                b.extrudeTo(q.x, q.y, z);
              }
            }
          }
        }
        const q = ringPoint(th, z, dr), aq = angleNear(q, th);
        if (aq <= aMax && i < ringSegs) continue;
        aMax = Math.max(aMax, aq);
        b.extrudeTo(q.x, q.y, z);
      }
    }
  }

  const zone = Math.min(p.startZone * p.rowHeight, p.startZoneMax ?? Infinity);
  const prog = z => anlauf(z - zs, zone);
  const crestRamp = z => anlauf(z - zs, 0.5 * zone);
  const ohSpeed = (z, th) => ueberhangFaktor(p.overhangSpeed, steep(z, th));
  const w = 2 * Math.PI / p.sectorsPerTurn;
  const endZ = zs + H;
  let base = zs, k = 0, maxZ = 0, segs = 0, lastBase = zs, lastStep = 0;
  const tops = [], lag = Math.floor(p.sectorsPerTurn);
  let lastFoot = null;
  let firstLayer = p.baseLayers + 1;
  let lastTemp = p.nozzleTemp;
  const slopeCache = new Map();
  const slopeAt = z => {
    const key = Math.round(z * 4);
    if (!slopeCache.has(key)) {
      let sum = 0;
      for (let i = 0; i < 24; i++) sum += steep(key / 4, a0 + 2 * Math.PI * i / 24);
      slopeCache.set(key, sum / 24);
    }
    return slopeCache.get(key);
  };
  const slopeRef = (() => {
    if (!(p.rowSlope > 0)) return 1;
    const v = [];
    for (let z = zs; z <= zs + H; z += 0.5) v.push(Math.hypot(1, slopeAt(z)));
    v.sort((a, c) => a - c);
    return v[Math.floor(v.length / 2)];
  })();
  let wNow = w, spt = p.sectorsPerTurn, ph = a0, turnAcc = 0, cj = 0, merges = 0;
  const crestHist = [];
  const merging = p.pattern === 'lace' && p.mergeFrom != null && p.mergeMin > 0;
  const drops = p.pattern === 'lace' && p.sectorDrops ? [...p.sectorDrops].sort((x, y) => x[0] - y[0]) : [];
  const widthScale = (z, th) => p.rowScale > 0 ? Math.max(1, ((arc ? arc.length(z) / (2 * Math.PI) : radius(z, th)) * wNow / p.rowScaleRef) ** p.rowScale) : 1;
  const hubAt = (z, band, th) => {
    const rh = get('rowHeight', 0, band);
    const sh = p.maxRowShift > 0 ? steep(z, th) : 0;
    const lim = sh > 1e-9 ? Math.max(0.5 * p.strand, p.maxRowShift / sh) : Infinity;
    const sw = widthScale(z, th);
    const ss = p.rowSlope > 0 ? 1 + (Math.max(1, (slopeRef / Math.hypot(1, slopeAt(z))) ** p.rowSlope) - 1) * smooth((z - zs - 4 * p.rowHeight) / (4 * p.rowHeight)) : 1;
    const sc = Math.min(p.rowScaleMax, Math.max(sw, ss)) / (p.rowSurface > 0 ? Math.hypot(1, slopeAt(z)) ** p.rowSurface : 1);
    const tf = p.topFade > 0 ? 1 - (1 - p.topMin) * smooth((z - endZ + p.topFade * p.rowHeight) / (p.topFade * p.rowHeight)) : 1;
    return Math.min(rh * sc, lim) * tf * reihenFaktor(p.startMin, prog(z));
  };
  if (p.firstTurnRamp) base = zs - hubAt(zs, bandOf(zs), a0);
  const dipProg = z => eingriffAnlauf(z, zs + p.dipFrom * p.rowHeight, p.dipZone * p.rowHeight);
  const dipSlope = (z, th) => eingriffNeigung({ flach: p.dipFlat, bremse: p.overhangSpeed, steilheit: steep(z, th), weitung: widthScale(z, th) });
  const footOf = (z, hub, zoneI, band, th) => Math.max(zs, z - fussTiefe({ anteil: get('overlap', zoneI, band), reihe: hub, anlauf: dipProg(z), neigung: dipSlope(z, th), mindest: p.dipMin }));

  if (p.startWedge && p.pattern !== 'mesh' && !dry) {
    const ks = [0], bs = [zs];
    for (let k = 0, bz = zs; k < Math.ceil(p.sectorsPerTurn); k++) {
      bz += hubAt(bz, bandOf(bz), a0 + (k + 0.5) * w) / p.sectorsPerTurn;
      ks.push(k + 1); bs.push(bz);
    }
    const end = a0 + 2 * Math.PI;
    const wedgeTop = th => {
      const kk = (th - a0) / w, i = Math.min(ks.length - 2, Math.floor(kk));
      const h = bs[i] + (bs[i + 1] - bs[i]) * (kk - i);
      return Math.min(h, zs + (end - th) * R0 - 1.5);
    };
    const lh = p.baseLayerHeight, loops = offsets.filter(dr => Math.abs(dr) <= lw + 1e-9);
    const nW = Math.floor((bs[bs.length - 1] - zs) / lh);
    let pass = 0;
    for (let m = 1; m <= nW; m++) {
      const z = r4(zs + m * lh);
      const ths = [];
      for (let i = 0; i <= ringSegs; i++) { const th = a0 + 2 * Math.PI * i / ringSegs; if (wedgeTop(th) >= z - 1e-9) ths.push(th); }
      if (ths.length < 2) continue;
      b.set({ layer: firstLayer, section: rect(lw, lh), role: 'Outer wall', speed: p.baseSpeed });
      loops.forEach((dr, li) => {
        const seq = pass++ % 2 ? [...ths].reverse() : ths;
        const s = ringPoint(seq[0], z, dr);
        if (li === 0) b.travelTo(s.x, s.y, z, m === 1 ? { comment: `Startkeil: ${nW} Lagen bis ${r4(zs + nW * lh)} mm` } : undefined);
        else b.extrudeTo(s.x, s.y, z);
        for (const th of seq.slice(1)) { const q = ringPoint(th, z, dr); b.extrudeTo(q.x, q.y, z); }
      });
      firstLayer++;
    }
    if (nW > 0) { const q = ringPoint(a0, zs, 0); b.travelTo(q.x, q.y, r4(zs + nW * lh + 1)); b.travelTo(q.x, q.y, zs); }
  }

  const s0 = at(a0, zs);
  b.set({ layer: firstLayer, role: 'Outer wall', fan: p.anchorFan, section: circle(p.strand), speed: p.speed });
  b.extrudeTo(s0.x, s0.y, zs, { comment: `Strangwand ${p.pattern}: ${p.sectors} + 0.5 Sektoren pro Umlauf, Sektor ${p.sectorWidth} mm, Reihe ${p.rowHeight} mm, Strang ${p.strand} mm, ${p.speed} mm/s, Dip ${p.overlap}, Luefter frei ${p.fanSpan} % Fuss ${p.fanJoin} %` });

  if (p.rail && p.pattern === 'lace') {
    const N = p.sectors, wr = 2 * Math.PI / N, P = p.wavePoints, hub = p.rowHeight;
    const rs = p.railStrand ?? p.strand, rv = p.railSpeed ?? 2 * p.speed;
    const rDip = p.railDip ?? 0.3 * p.strand, rStep = p.railStep ?? 0.55 * rs;
    const vm = v => Math.max(p.minSpeed, v), rf = v => roundFeed(vm(v) * 60) / 60;
    const waveOf = (u, r) => wellenHoehe(u, { rund: r, flach: p.flatTop });
    const M = Math.max(90, Math.ceil(2 * Math.PI * R0 / 1.5));
    let F = zs, from = zs, a = a0, turn = 0;
    for (;;) {
      const pg = prog(F), fanMix = v => Math.round(p.anchorFan + (v - p.anchorFan) * pg);
      let peak0 = F + hub;
      for (let s = 0; s < N; s++) {
        const th0 = a + s * wr, thm = th0 + wr / 2, zi = zoneOf(thm);
        const foot = s === 0 ? from : F, peak = F + hub + get('overshoot', zi, 0) * hub;
        if (s === 0) peak0 = peak;
        const strand = get('strand', zi, 0), round = get('round', zi, 0), crest = get('crestSpeed', zi, 0), sharp = get('crestSharp', zi, 0);
        const up = get('upFactor', zi, 0), down = get('downFactor', zi, 0);
        const spd = get('speed', zi, 0) * ohSpeed(F, thm) * (p.bedZone > 0 ? 1 - 0.3 * Math.max(0, 1 - F / p.bedZone) : 1);
        const flow = strangFluss({ fluss: get('flow', zi, 0), reihe: hub, steilheit: steep(F, thm), strang: strand, anlauf: pg });
        const fanSpan = fanMix(get('fanSpan', zi, 0)), fanJoin = fanMix(get('fanJoin', zi, 0)), dwell = get('footDwell', zi, 0);
        const common = { layer: firstLayer + turn, section: circle(strand), flow, meta: { zone: zi + 1, band: 1 } };
        let zPrev = foot;
        for (let i = 1; i <= P; i++) {
          const u = i / P, um = (i - 0.5) / P;
          const z = foot + (F - foot) * u + (peak - foot) * waveOf(u, round);
          const q = at(th0 + wr * u, z);
          const cf = scheitelBremse(um, { scheitel: crest, rund: round, scharf: sharp, flach: p.flatTop, einblenden: crestRamp(F) });
          const dir = richtungsFaktor(z - zPrev, up, down);
          const nearFoot = um < p.joinFrac || um > 1 - p.joinFrac;
          b.extrudeTo(q.x, q.y, q.z, { ...common, speed: rf(spd * cf * dir), fan: um > 1 - p.joinFrac ? fanJoin : fanSpan, role: nearFoot ? 'Outer wall' : 'Bridge', dwell: i === P ? dwell : 0, comment: s === 0 && i === 1 ? `Wave Runde ${turn + 1}: Fuesse ${r4(F)} mm, Scheitel ${r4(peak)} mm` : null });
          zPrev = z;
          maxZ = Math.max(maxZ, z);
        }
        k++;
      }
      turn++;
      const R = r4(F + hub - rDip), fanR = fanMix(p.railFan ?? get('fanSpan', 0, 0));
      const railC = { layer: firstLayer + turn, section: circle(rs), flow: 1, fan: fanR, role: 'Bridge', meta: { zone: 1, band: 1 } };
      const ac = a + 2 * Math.PI, up0 = get('upFactor', zoneOf(ac + wr / 2), 0);
      for (let i = 1; i <= P / 2; i++) {
        const q = at(ac + wr * i / P, Math.min(R, F + (peak0 - F) * waveOf(i / P, get('round', zoneOf(ac + wr / 2), 0))));
        b.extrudeTo(q.x, q.y, q.z, { ...railC, speed: rf(rv * up0), comment: i === 1 ? `Zwischenbahn ${turn}: planar auf ${R} mm, ${rs} mm Strang, ${rv} mm/s` : null });
      }
      const t0 = ac + wr / 2;
      for (let i = 1; i <= M; i++) { const q = at(t0 + 2 * Math.PI * i / M, R); b.extrudeTo(q.x, q.y, q.z, { ...railC, speed: rf(rv) }); }
      maxZ = Math.max(maxZ, R);
      turn++;
      lastBase = F; lastStep = R + rStep - F;
      a = t0 + 2 * Math.PI; from = R; F = r4(R + rStep);
      if (F + hub > endZ + 1e-9) break;
    }
    base = endZ;
  }

  const lineList = p.pattern === 'lace' && p.lines ? p.lines : [];
  const ringList = p.pattern === 'lace' && p.lineRings ? p.lineRings : [];
  const lineE = (th, zb, hub) => {
    let e = 0;
    const zr = Math.max(1e-3, 0.05 * hub);
    for (const [z0, z1] of ringList) e = Math.max(e, smooth((zb - z0) / zr + 0.5) * (1 - smooth((zb - z1) / zr + 0.5)));
    if (e >= 1) return 1;
    for (const [ang, wd, z0 = -Infinity, z1 = Infinity] of lineList) {
      if (zb < z0 || zb > z1) continue;
      const a = ang * Math.PI / 180, dA = Math.abs(Math.atan2(Math.sin(th - a), Math.cos(th - a)));
      const r = radius(zb, th), d = 1e-3, rp = (radius(zb, th + d) - radius(zb, th - d)) / (2 * d);
      const dist = dA * Math.hypot(r, rp) - wd / 2;
      e = Math.max(e, dist <= 0 ? 1 : p.lineRamp > 0 ? 1 - smooth(dist / p.lineRamp) : 0);
    }
    return e;
  };
  while (base < endZ - 1e-9) {
    let dropNote = null;
    while (drops.length && base >= drops[0][0] - 1e-9) {
      const f = drops.shift()[1];
      if ((spt - 0.5) / f < 1) continue;
      dropNote = `Abnahme: ${spt} auf ${spt / f} Sektoren pro Umlauf ab ${r4(base)} mm`;
      spt /= f; wNow *= f;
    }
    let w = wNow;
    const ph0 = ph;
    if (merging && base >= p.mergeFrom - 1e-9 && crestHist.length) {
      while (cj < crestHist.length && crestHist[cj] + 2 * Math.PI <= ph0 + 1e-9) cj++;
      if (cj < crestHist.length) {
        const rr = (arc ? arc.length(base) / (2 * Math.PI) : radius(base, mapT(base, ph0)));
        const w1 = crestHist[cj] + 2 * Math.PI - ph0;
        if (rr * w1 < p.mergeMin && cj + 1 < crestHist.length) { cj++; merges++; if (!dropNote) dropNote = `Abnahme ${merges}: ${r4(rr * w1)} mm Feld zu eng, zwei Maschen zu einer`; }
        w = crestHist[cj] + 2 * Math.PI - ph0;
        spt = 2 * Math.PI / w;
      }
    }
    crestHist.push(ph0 + w / 2);
    const zoneI = zoneOf(ph0 + w / 2);
    const band = bandOf(base);
    const th0 = mapT(base, ph0);
    const hub = hubAt(base, band, mapT(base, ph0 + w / 2));
    const nextBase = base + hub / spt;
    const nextBand = bandOf(nextBase);
    const angAt = (u, z) => mapT(z, ph0 + w * u);
    const th1 = angAt(1, nextBase), thm = angAt(0.5, base);
    const lineZ = (u, h) => base + (nextBase - base) * u + hub * h;
    const onRing = i => p.firstRowOnRing && i < p.sectorsPerTurn - 1e-9;
    const foot = p.footOnCrest && lastFoot != null ? lastFoot : onRing(k) ? zs : footOf(base, hub, zoneI, band, th0);
    let nextFoot = onRing(k + 1) ? zs : footOf(nextBase, hubAt(nextBase, nextBand, mapT(nextBase, ph0 + 1.5 * w)), zoneOf(ph0 + 1.5 * w), nextBand, th1);
    if (p.footOnCrest && tops[k - lag] != null && nextBase < zs + Math.max(3 * p.rowHeight, zone + p.rowHeight)) nextFoot = Math.max(zs, Math.min(nextFoot, tops[k - lag] - Math.max(0.1, p.footOnCrest * (1 - prog(nextBase)))));
    const top = base + hub;
    const turn = Math.floor(turnAcc + 1e-9);
    const strand = get('strand', zoneI, band);
    const pg = prog(base);
    const flow = strangFluss({ fluss: get('flow', zoneI, band), reihe: hub, steilheit: steep(base, thm), strang: strand, anlauf: pg });
    const base0 = get('speed', zoneI, band);
    const narrow = p.fieldTime > 0 ? Math.max(0.5, Math.min(1, (arc ? arc.length(base) / (2 * Math.PI) : radius(base, thm)) * wNow / (p.fieldTime * base0))) : 1;
    const spd = base0 * Math.min(ohSpeed(base, thm), narrow) * (p.bedZone > 0 ? 1 - 0.3 * Math.max(0, 1 - base / p.bedZone) : 1);
    const vm = v => Math.max(p.minSpeed, v);
    const fanMix = v => Math.round(p.anchorFan + (v - p.anchorFan) * pg);
    const fanSpan = fanMix(get('fanSpan', zoneI, band)), fanJoin = fanMix(get('fanJoin', zoneI, band));
    const dwell = get('footDwell', zoneI, band);
    const temp = get('nozzleTemp', zoneI, band);
    const common = { layer: firstLayer + turn, section: circle(strand), flow, meta: { zone: zoneI + 1, band: band + 1 } };
    if (temp !== lastTemp) { b.set({ temp }); lastTemp = temp; }
    if (p.pattern === 'mesh') {
      const up = get('upFactor', zoneI, band), down = get('downFactor', zoneI, band);
      const pa = at(angAt(0, top), top);
      b.extrudeTo(pa.x, pa.y, pa.z, { ...common, speed: vm(spd * up), fan: fanJoin, role: 'Outer wall' });
      const spanLen = arc ? Math.max(1e-3, arc.length(top) * w / (2 * Math.PI)) : radius(top, thm) * w;
      const fs = 1 - Math.min(0.7 * spanLen, p.fanLead * spd) / spanLen;
      const fr = [];
      for (let i = 1; i <= p.topSegments; i++) fr.push(i / p.topSegments);
      if (p.fanLead > 0 && fs < 1 - 1e-6 && !fr.some(f => Math.abs(f - fs) < 1e-6)) fr.push(fs);
      fr.sort((a, c) => a - c);
      for (const f of fr) {
        const q = at(angAt(f, top), top);
        b.extrudeTo(q.x, q.y, q.z, { ...common, speed: vm(spd), fan: f <= fs + 1e-9 ? fanSpan : fanJoin, role: 'Bridge' });
      }
      const land = get('landFactor', zoneI, band);
      const zl = Math.min(top, nextBase + strand);
      if (zl > nextFoot + 1e-6 && zl < top - 1e-6 && Math.abs(land - down) > 1e-9) {
        const pl = at(th1, zl);
        b.extrudeTo(pl.x, pl.y, pl.z, { ...common, speed: vm(spd * down), fan: fanJoin, role: 'Outer wall' });
        segs++;
      }
      const pb = at(th1, nextFoot, radius(nextBase, th1) - radius(nextFoot, th1));
      b.extrudeTo(pb.x, pb.y, pb.z, { ...common, speed: vm(spd * (zl < top - 1e-6 ? land : down)), fan: fanJoin, role: 'Outer wall', dwell });
      segs += p.topSegments + 2;
    } else {
      const round = get('round', zoneI, band);
      const crest = get('crestSpeed', zoneI, band);
      const sharp = get('crestSharp', zoneI, band);
      const shift = p.crestShift * (1 - smooth(steep(base, thm)));
      const pc = scheitelOrt(shift);
      const wave = (u, r) => wellenHoehe(u, { rund: r, flach: p.flatTop });
      const brake = um => scheitelBremse(um, { scheitel: crest, rund: round, scharf: sharp, ort: pc, flach: p.flatTop, einblenden: crestRamp(base) });
      const baseAt = u => base + (nextBase - base) * u;
      const eAt = (th, zb) => lineE(th, zb, hub);
      const hasLines = lineList.length || ringList.length;
      const P = hasLines && [0, 0.25, 0.5, 0.75, 1].some(u => eAt(angAt(u, baseAt(u) + hub), baseAt(u)) > 0) ? Math.max(p.wavePoints, Math.ceil((arc ? arc.length(base) : 2 * Math.PI * radius(base, thm)) / spt / 0.8)) : p.wavePoints;
      const up = get('upFactor', zoneI, band), down = get('downFactor', zoneI, band);
      const peak = top + get('overshoot', zoneI, band) * hub;
      if (p.firstTurnRamp && base < zs) common.flow *= Math.min(1, (peak - Math.min(foot, nextFoot) + p.anchorGap) / strand);
      if (dry && !hasLines) {
        for (let i = 1; i <= P; i++) {
          const u = i / P;
          const zw = foot + (nextFoot - foot) * u + (peak - foot) * wave(u, round);
          const zE = lineZ(u, 1);
          maxZ = Math.max(maxZ, r4(zw + (zE - zw) * 0));
        }
        maxZ = Math.max(maxZ, top);
        tops[k] = top + get('overshoot', zoneI, band) * hub;
        lastFoot = nextFoot;
        lastBase = base; lastStep = nextBase - base;
        base = nextBase;
        ph += w; turnAcc += 1 / (spt + p.turnShift);
        k++;
        continue;
      }
      const crossAmp = p.cross > 0 ? p.cross * Math.min(1, Math.max(0, (base - zs) / (3 * p.rowHeight))) : 0;
      const crossAt = (u, h) => crossAmp * Math.cos(Math.PI * (turnAcc + u / spt + h));
      const wp = [], es = [];
      for (let i = 0; i <= P; i++) {
        const u = i / P;
        const zw = foot + (nextFoot - foot) * u + (peak - foot) * wave(u, round);
        const zlw = lineZ(u, wave(u, round));
        const zE = lineZ(u, 1);
        const e = hasLines ? eAt(angAt(u, zE), baseAt(u)) : 0;
        const z = zw + (zE - zw) * e, zl = zlw + (zE - zlw) * e;
        wp.push(atN(angAt(u, zl), z, zl, crossAt(u, wave(u, round)) * (1 - e)));
        es.push(e);
      }
      if (p.denseFlow) {
        let L = 0;
        for (let i = 1; i <= P; i++) L += Math.hypot(wp[i].x - wp[i - 1].x, wp[i].y - wp[i - 1].y, wp[i].z - wp[i - 1].z);
        const ws = Math.hypot(wp[P].x - wp[0].x, wp[P].y - wp[0].y);
        common.flow *= Math.min(1, ws * hub * strand / (Math.max(1e-6, L) * Math.PI / 4 * strand * strand));
      }
      const lineFlow = p.lineWidth * hub / (Math.PI / 4 * strand * strand);
      const segT = [];
      for (let i = 1; i <= P; i++) {
        const um = (i - 0.5) / P;
        const cf = brake(um);
        const dir = richtungsFaktor(wp[i].z - wp[i - 1].z, up, down);
        const em = 0.5 * (es[i] + es[i - 1]);
        segT.push(Math.hypot(wp[i].x - wp[i - 1].x, wp[i].y - wp[i - 1].y, wp[i].z - wp[i - 1].z) / (vm(spd * cf * dir) * (1 - em) + p.lineSpeed * em));
      }
      const tLeft = segT.map((_, i) => segT.slice(i).reduce((a, c) => a + c, 0));
      const NL = p.lineLayers, full = i => NL > 1 && es[i] >= 0.999 && es[i - 1] >= 0.999;
      const layerC = { ...common, flow: lineFlow / NL, speed: roundFeed(p.lineSpeed * 60) / 60, fan: fanSpan, role: 'Outer wall' };
      const dzOf = l => -(NL - 1 - l) * hub / NL;
      for (let i = 1; i <= P; i++) {
        if (full(i)) {
          const a = i;
          let e = i;
          while (e < P && full(e + 1)) e++;
          const s0 = wp[a - 1];
          b.extrudeTo(s0.x, s0.y, s0.z + dzOf(0), layerC);
          for (let l = 0; l < NL; l++) {
            const seq = [];
            if (l % 2 === 0) for (let j = a; j <= e; j++) seq.push(wp[j]);
            else for (let j = e - 1; j >= a - 1; j--) seq.push(wp[j]);
            if (l > 0) { const q0 = l % 2 === 0 ? wp[a - 1] : wp[e]; b.extrudeTo(q0.x, q0.y, q0.z + dzOf(l), layerC); }
            for (const q of seq) b.extrudeTo(q.x, q.y, q.z + dzOf(l), layerC);
          }
          maxZ = Math.max(maxZ, wp[e].z);
          i = e;
          continue;
        }
        const u = i / P, um = (i - 0.5) / P;
        const z = foot + (nextFoot - foot) * u + (peak - foot) * wave(u, round);
        const q = wp[i];
        const cf = brake(um);
        const nearFoot = um < p.joinFrac || um > 1 - p.joinFrac;
        const falling = um > pc;
        const fanDown = falling && (um > 1 - p.joinFrac || tLeft[i - 1] <= p.fanLead);
        const em = 0.5 * (es[i] + es[i - 1]);
        const fw = nearFoot && p.footFlow !== 1 ? common.flow * (1 + (p.footFlow - 1) * (1 - pg)) : common.flow;
        const vw = vm(spd * cf * richtungsFaktor(wp[i].z - wp[i - 1].z, up, down));
        b.extrudeFast(q.x, q.y, q.z, common.layer, common.section, fw + (lineFlow - fw) * em, roundFeed((vw + (p.lineSpeed - vw) * em) * 60) / 60, fanDown && em < 0.5 ? fanJoin : fanSpan, nearFoot || em >= 0.5 ? 'Outer wall' : 'Bridge', i === P ? dwell : 0, i === 1 ? dropNote : null, common.meta);
        maxZ = Math.max(maxZ, q.z);
      }
      if (p.footPearl > 0 && turn < p.footPearlTurns) {
        const v = +(p.footPearl * (1 - turn / p.footPearlTurns)).toFixed(3);
        if (v > 0.02) b.stationary(v, { ...common, flowRate: 2, fan: fanJoin, role: 'Outer wall', flow: 1 });
      }
      segs += P;
    }
    maxZ = Math.max(maxZ, top);
    tops[k] = top + (p.pattern === 'lace' ? get('overshoot', zoneI, band) * hub : 0);
    lastFoot = nextFoot;
    lastBase = base; lastStep = nextBase - base;
    base = nextBase;
    ph += w; turnAcc += 1 / (spt + p.turnShift);
    k++;
  }

  if (p.tipCap && p.pattern === 'lace' && k > 0) {
    const lh = p.tipLayer ?? p.baseLayerHeight, lw = Math.min(p.baseLineWidth, 1.15 * n);
    const zT = r4(maxZ - 0.3 * p.strand), thE = ph;
    const rE = radius(endZ, thE), slope = Math.max(0.5, steep(endZ - 0.5, thE));
    const turns = Math.max(2, Math.ceil(rE / (slope * lh)));
    const M = 72, spdOf = r => Math.max(1, Math.min(p.tipSpeed, 2 * Math.PI * Math.max(r, 0.5) / p.tipTime));
    const ptAt = (th, r, z) => ({ x: r4(p.centerX + r * Math.cos(th)), y: r4(p.centerY + r * Math.sin(th)), z: r4(z) });
    const layer0 = firstLayer + Math.floor(turnAcc + 1e-9) + 1;
    for (let i = 1; i <= M; i++) {
      const th = thE + 2 * Math.PI * i / M, q = ptAt(th, radius(endZ, th), zT);
      b.extrudeTo(q.x, q.y, q.z, { layer: layer0, section: circle(p.strand), flow: 1, fan: get('fanSpan', 0, 0), role: 'Bridge', speed: roundFeed(p.speed * 60) / 60, comment: i === 1 ? `Spitze: Ring auf ${zT} mm, dann ${turns} Windungen Kegel bis zur Mitte` : null });
    }
    for (let t = 0; t < turns; t++) {
      for (let i = 1; i <= M; i++) {
        const u = (t + i / M) / turns, th = thE + 2 * Math.PI * i / M;
        const r = Math.max(0, radius(endZ, th) * (1 - u) - 0.5 * lw * u), z = zT + lh * (t + i / M);
        if (r < 0.6 * lw) break;
        const q = ptAt(th, r, z);
        b.extrudeTo(q.x, q.y, q.z, { layer: layer0 + 1 + t, section: rect(lw, lh), flow: 1, fan: get('fanSpan', 0, 0), role: 'Outer wall', speed: roundFeed(spdOf(r) * 60) / 60 });
        maxZ = Math.max(maxZ, q.z);
      }
    }
  }

  const legend = {
    zones: p.zoneParam ? p.zoneValues.map((v, i) => ({ zone: i + 1, param: p.zoneParam, value: v, marks: i + 1 })) : [],
    bands: p.bandParam ? p.bandValues.map((v, i) => ({ band: i + 1, param: p.bandParam, value: v, from: +(i === 0 ? zs : bandsFrom + bandSpan * i / nBands).toFixed(1), to: +(bandsFrom + bandSpan * (i + 1) / nBands).toFixed(1) })) : []
  };
  const res = {
    name: fixed.__name || 'strand-wall',
    title: fixed.__title || 'Strangwand',
    segments: b.take(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.baseLayerHeight,
    layerTimeTested: null,
    auxFan: p.auxFan,
    warnings: [...(formBase && formBase.cut > 0.5 ? [`Form zu steil fuer Wave: Wand auf ${p.shapeLimit} Grad Neigung begrenzt (bis ${formBase.cut.toFixed(1)} mm weniger ausgebeult).`] : []), ...widthWarnings(p), ...coilWarnings(p, n)],
    summary: {
      center: { x: p.centerX, y: p.centerY }, pattern: p.pattern, sectors: k, turns: +(k / p.sectorsPerTurn).toFixed(2),
      top: maxZ, sectorWidth: p.sectorWidth, legend, nozzle: n
    }
  };
  return { res, lastBase, lastStep, arc };
}

const meta = (name, title, fixed, defaults) => Object.freeze({
  name, title,
  defaults: deepFreeze({ ...STRAND_DEFAULTS, ...defaults }),
  build: (params = {}, ctx = {}) => buildStrandWall({ ...defaults, ...params }, ctx, { ...fixed, __name: name, __title: title })
});

export const meshVaseModel = meta('mesh-vase', 'Mesh Vase', { pattern: 'mesh' }, { pattern: 'mesh' });
export const laceVaseModel = meta('lace-vase', 'Lace Vase', { pattern: 'lace' }, { pattern: 'lace', diameter: 60, topDiameter: 80, height: 30 });

export const calibStrandModel = meta('kalib-strang', 'Kalibrierung Strang x Tempo', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 60, height: 36,
  zoneParam: 'strand', zoneValues: null, bandParam: 'speed', bandValues: null
});
export const calibJoinModel = meta('kalib-fuss', 'Kalibrierung Luefter x Dip', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 60, height: 36,
  zoneParam: 'fanJoin', zoneValues: '0,25,50,100', bandParam: 'overlap', bandValues: '0,0.3,0.6,1'
});
export const calibLandModel = meta('kalib-naht', 'Kalibrierung Aufsetzen x Dip', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 60, height: 36,
  zoneParam: 'landFactor', zoneValues: '2,1,0.5,0.25', bandParam: 'overlap', bandValues: '0.8,1,1.2,1.4'
});
export const overhangModel = meta('ueberhang', 'Ueberhang Dach', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 40, height: 24, flareFrom: 4, flareStartAngle: 0, flareAngle: 70
});
export const calibUpModel = meta('kalib-auf', 'Kalibrierung Strang x Hochfahrt', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 60, height: 36,
  zoneParam: 'strand', zoneValues: null, bandParam: 'upFactor', bandValues: '0.2,0.35,0.5,0.75'
});

export const calibTempModel = meta('kalib-temp', 'Kalibrierung Fluss x Temperatur', { pattern: 'mesh' }, {
  pattern: 'mesh', diameter: 60, height: 36,
  zoneParam: 'flow', zoneValues: '0.8,1,1.2,1.4', bandParam: 'nozzleTemp', bandValues: null
});
