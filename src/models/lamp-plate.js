import { PathBuilder, rect } from '../geometry.js';
import { deepFreeze } from '../constants.js';
import { LOCK, lugOut } from './lamp-lock.js';

export const LAMP_PLATE_DEFAULTS = deepFreeze({
  centerX: null,
  centerY: null,
  ringRadius: 45,
  bodyLine: 0.48,
  clearance: LOCK.clear,
  slot: true,
  lineWidth: null,
  layerHeight: null,
  firstLayerHeight: null,
  speed: 100,
  firstLayerSpeed: 20,
  fan: 100,
  nozzleTemp: null,
  bedTemp: null
});

export function resolvePlateParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in LAMP_PLATE_DEFAULTS));
  if (unknown.length) throw new Error(`Fussplatte: unbekannte Parameter ${unknown.join(', ')}`);
  const p = { ...LAMP_PLATE_DEFAULTS };
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') p[k] = v;
  const n = Number(ctx.nozzle) || 0.4;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.lineWidth == null) p.lineWidth = +(1.125 * n).toFixed(3);
  if (p.layerHeight == null) p.layerHeight = +(0.5 * n).toFixed(3);
  if (p.firstLayerHeight == null) p.firstLayerHeight = +Math.min(0.3 * n / 0.4, 0.6 * n).toFixed(3);
  for (const k of ['ringRadius', 'bodyLine', 'lineWidth', 'layerHeight', 'firstLayerHeight', 'speed', 'firstLayerSpeed']) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Fussplatte: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  if (!(p.clearance >= 0 && p.clearance <= 1.5)) throw new Error('Fussplatte: clearance 0 bis 1.5 mm');
  if (p.ringRadius < 25) throw new Error('Fussplatte: Fuss zu schmal fuer den Drehverschluss (Kragen mindestens 50 mm)');
  p.outer = p.ringRadius + p.bodyLine / 2;
  p.ringOuter = p.ringRadius - p.bodyLine / 2 - p.clearance;
  p.ringInner = p.ringOuter - LOCK.ring;
  return p;
}

const TAU = 2 * Math.PI;

export function buildLampPlate(params = {}, ctx = {}) {
  const p = resolvePlateParams(params, ctx);
  const w = p.lineWidth, h = p.layerHeight;
  const b = new PathBuilder();
  const slotA = TAU / LOCK.lugs / 2;
  const at = (r, a, z) => [p.centerX + r * Math.cos(a), p.centerY + r * Math.sin(a), z];
  const arc = (r, a0, a1, z) => {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 1.5));
    for (let i = 1; i <= n; i++) b.extrudeTo(...at(r, a0 + (a1 - a0) * i / n, z));
  };
  const half = r => (p.slot ? Math.min(Math.PI / 2, (LOCK.slot / 2 + w / 2) / r) : 0);
  const sweep = (rs, z) => {
    let dir = 1, end = slotA;
    rs.forEach((r, i) => {
      const hw = half(r);
      const a0 = dir > 0 ? slotA + hw : slotA + TAU - hw, a1 = dir > 0 ? slotA + TAU - hw : slotA + hw;
      if (i === 0) b.travelTo(...at(r, a0, z), { comment: 'Fussplatte: Fahrt zum Bogen' });
      else b.extrudeTo(...at(r, a0, z));
      arc(r, a0, a1, z);
      end = a1;
      dir = -dir;
    });
    return end;
  };
  const rDisc = [];
  for (let r = p.outer - w / 2; r > p.ringInner - LOCK.rim + w / 2; r -= w * 0.98) rDisc.push(r);
  const nRing = Math.max(2, Math.round(LOCK.ring / w));
  const rRing = Array.from({ length: nRing }, (_, k) => p.ringOuter - w / 2 - k * (LOCK.ring - w) / (nRing - 1));
  const discLayers = Math.max(2, Math.round((LOCK.plate - p.firstLayerHeight) / h) + 1);
  const ringLayers = Math.round(LOCK.ringH / h);
  const zOf = L => +(p.firstLayerHeight + L * h).toFixed(4);
  const total = discLayers + ringLayers;
  const zPlate = zOf(discLayers - 1);
  for (let L = 0; L < total; L++) {
    const z = zOf(L);
    b.set({ layer: L + 1, role: L < discLayers ? 'Bottom surface' : 'Outer wall', fan: L === 0 ? 0 : p.fan, temp: p.nozzleTemp,
      section: rect(w, L === 0 ? p.firstLayerHeight : h), speed: L === 0 ? p.firstLayerSpeed : p.speed });
    if (L < discLayers) {
      sweep(rDisc, z);
    } else {
      const y = z - zPlate;
      sweep(rRing, z);
      const out = lugOut(0, y);
      const nl = out >= 0.5 * w ? Math.max(1, Math.round(out / w)) : 0;
      if (nl) {
        for (let k = 0; k < LOCK.lugs; k++) {
          const ac = k * TAU / LOCK.lugs, da = (LOCK.lugW / 2 - w / 2) / p.ringOuter;
          const rs = Array.from({ length: nl }, (_, i) => p.ringOuter + out - w / 2 - i * (nl > 1 ? (out - w / 2) / nl : 0));
          let dir = 1;
          rs.forEach((r, i) => {
            const a0 = ac - dir * da, a1 = ac + dir * da;
            if (i === 0) b.travelTo(...at(r, a0, z), { comment: `Fussplatte: Nocke ${k + 1}` });
            else b.extrudeTo(...at(r, a0, z));
            arc(r, a0, a1, z);
            dir = -dir;
          });
        }
      }
    }
  }
  const top = zOf(total - 1);
  return {
    name: 'lamp-plate',
    title: 'Fussplatte',
    segments: b.segments(),
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: h,
    warnings: [],
    summary: {
      center: { x: p.centerX, y: p.centerY }, layers: total, top, width: +(2 * p.outer).toFixed(1),
      ringOuter: +p.ringOuter.toFixed(3), ringInner: +p.ringInner.toFixed(3), plate: zPlate, hole: +(2 * (p.ringInner - LOCK.rim)).toFixed(1)
    }
  };
}

export const lampPlateModel = Object.freeze({
  name: 'lamp-plate',
  title: 'Fussplatte',
  defaults: LAMP_PLATE_DEFAULTS,
  build: buildLampPlate
});
