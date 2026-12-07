import { deepFreeze } from './constants.js';
import { configBlockEntries } from './profile.js';

export const WIRE_MATERIALS = deepFreeze({
  PLA: { rhoCp: 2.3e6, tSoft: 155, tFirm: 80, beta: 0.031, swell: 1.10, lambdaMax: 4, temp: 205, bed: 65, fan: 100 },
  PETG: { rhoCp: 2.4e6, tSoft: 150, tFirm: 100, beta: 0.033, swell: 1.15, lambdaMax: 3.5, temp: 235, bed: 70, fan: 100 },
  TPU: { rhoCp: 2.2e6, tSoft: 175, tFirm: 90, beta: 0.07, swell: 1.25, lambdaMax: 3, temp: 225, bed: 45, fan: 80 }
});

export const WIRE_HEAT = deepFreeze({ ambient: 30, dRef: 0.7, hByFan: { 0: 25, 40: 140, 70: 220, 100: 300 } });

export const WIRE_HEAD = deepFreeze({ freeHeight: 4.76, tipDiameter: 1.0, coneAngle: 45, headRadius: 28, margin: 0.6 });

export const WIRE_LIMITS = deepFreeze({ stretch: 1.6, minStretch: 1.2, maxSpeed: 10, maxSpeedUnmeasured: 6, minSpeed: 2, maxPause: 2, thetaMargin: 5, defaultTheta: 30, keepDrop: 0.15, dragFactor: 0.75 });

const lerpTable = (table, x) => {
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  if (x <= keys[0]) return table[keys[0]];
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i]) {
      const a = keys[i - 1], b = keys[i], t = (x - a) / (b - a);
      return table[a] + t * (table[b] - table[a]);
    }
  }
  return table[keys[keys.length - 1]];
};

export function materialOf(name) {
  const m = WIRE_MATERIALS[String(name).toUpperCase()];
  if (!m) throw new Error(`Drahtgitter: kein Materialmodell fuer ${name} (vorhanden: ${Object.keys(WIRE_MATERIALS).join(', ')})`);
  return m;
}

export function headOf(profile, nozzle, material) {
  const head = { ...WIRE_HEAD };
  const e = profile ? configBlockEntries(profile, nozzle, material) : null;
  const hit = e && e.find(([k]) => k === 'nozzle_height');
  if (hit && +hit[1] > 0) head.freeHeight = +hit[1];
  head.tipDiameter = Math.max(head.tipDiameter, 2 * nozzle);
  return head;
}

export const logRatio = (tN, tA, tX) => Math.log((tN - tA) / (tX - tA));

export function tauOf(d, fan, mat, fit = null, temp = null) {
  const ambient = fit?.ambient ?? WIRE_HEAT.ambient;
  if (fit && fit.tauRef && fit.dRef) {
    const byFan = fit.tauRef[fan] ?? interpolateFan(fit.tauRef, fan);
    return byFan * (d / fit.dRef) ** 1.5;
  }
  const h = lerpTable(WIRE_HEAT.hByFan, fan) * (d / WIRE_HEAT.dRef) ** -0.5;
  void ambient; void temp;
  return mat.rhoCp * d * 1e-3 / (4 * h);
}

function interpolateFan(table, fan) {
  const t = {};
  for (const [k, v] of Object.entries(table)) if (Number.isFinite(v)) t[k] = v;
  if (!Object.keys(t).length) throw new Error('Drahtgitter: keine gemessene Erstarrungszeit');
  return lerpTable(t, fan);
}

export function wireTimes(d, fan, mat, temp, fit = null) {
  const ambient = fit?.ambient ?? WIRE_HEAT.ambient;
  const tau = tauOf(d, fan, mat, fit, temp);
  return {
    tau,
    tFirm: tau * logRatio(temp, ambient, mat.tFirm),
    tSoft: tau * logRatio(temp, ambient, mat.tSoft)
  };
}

export const strandOf = (nozzle, swell, stretch = WIRE_LIMITS.stretch) => swell * nozzle / Math.sqrt(stretch);
export const flowOf = (d, v) => Math.PI / 4 * d * d * v;
export const coilSpeed = (q, nozzle, swell) => 4 * q / (Math.PI * (swell * nozzle) ** 2);

export function wireSettings({ material = 'PLA', nozzle = 0.4, profile = null, fit = null, overrides = {} } = {}) {
  const mat = { ...materialOf(material), ...(fit?.material || {}) };
  const head = headOf(profile, nozzle, material);
  const temp = overrides.temp ?? fit?.temp ?? mat.temp;
  const fan = overrides.fan ?? fit?.fan ?? mat.fan;
  const swell = fit?.swell ?? mat.swell;
  const stretch = Math.max(WIRE_LIMITS.minStretch, Math.min(WIRE_LIMITS.stretch, (fit?.material?.lambdaMax ?? mat.lambdaMax) / 1.5));
  const flowFactor = fit?.flow ? +Math.min(1.25, Math.max(0.8, 1 / fit.flow)).toFixed(3) : 1;
  const d = overrides.strand ?? +strandOf(nozzle, swell, stretch).toFixed(3);
  const dragAlong = overrides.dragAlong ?? +(fit?.dragAlong ?? WIRE_LIMITS.dragFactor * d).toFixed(2);
  const fallDown = overrides.fallDown ?? +(fit?.fallDown?.[fan] ?? 0.5 * d + 0.1).toFixed(2);
  const h = overrides.layerHeight ?? +Math.min(head.freeHeight - head.margin - fallDown, 2 + 2.5 * nozzle).toFixed(2);
  const defaultTheta = WIRE_LIMITS.defaultTheta - 15 * Math.max(0, nozzle - 0.4);
  const theta = overrides.theta ?? (fit?.thetaMax != null ? fit.thetaMax - WIRE_LIMITS.thetaMargin : +defaultTheta.toFixed(1));
  const sMin = h / Math.tan(theta * Math.PI / 180);
  const spacing = overrides.spacing ?? +Math.max(sMin * 1.15, 4 * nozzle + 3).toFixed(2);
  const times = wireTimes(d, fan, mat, temp, fit);
  const vCap = fit?.vTested ?? (Object.keys(fit?.pauseTop || {}).length ? WIRE_LIMITS.maxSpeed : WIRE_LIMITS.maxSpeedUnmeasured);
  const clampV = v => +Math.min(vCap, Math.max(WIRE_LIMITS.minSpeed, v)).toFixed(2);
  const vUp = overrides.vUp ?? clampV(0.8 * h / times.tSoft);
  const vDown = overrides.vDown ?? clampV(spacing / (2 * times.tSoft));
  const vRing = overrides.vRing ?? vDown;
  const pauseTop = overrides.pauseTop ?? +Math.min(WIRE_LIMITS.maxPause, Object.keys(fit?.tauRef || {}).length ? times.tFirm : fit?.pauseTop?.[fan] ?? times.tFirm).toFixed(2);
  const pauseLow = overrides.pauseLow ?? +Math.min(0.5, 0.25 * pauseTop + 0.1).toFixed(2);
  const pauseRing = overrides.pauseRing ?? +Math.min(0.5, 0.15 * pauseTop + 0.1).toFixed(2);
  const q = flowOf(d, Math.max(vUp, vDown, vRing));
  return {
    material: mat.type || String(material).toUpperCase(), nozzle, temp, bed: overrides.bed ?? mat.bed, fan,
    strand: d, stretch: +stretch.toFixed(2), flowFactor, layerHeight: h, theta, spacingMin: +sMin.toFixed(2), spacing,
    vUp, vDown, vRing, pauseTop, pauseLow, pauseRing, fallDown, dragAlong,
    flowMax: +q.toFixed(3), coilSpeed: +coilSpeed(q, nozzle, swell).toFixed(2),
    tau: +times.tau.toFixed(3), tFirm: +times.tFirm.toFixed(3), tSoft: +times.tSoft.toFixed(3),
    head, source: fit ? 'gemessen' : 'Literatur'
  };
}

const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

export function fitLadder(ladder, nozzle, qNominal) {
  const rows = ladder.map(r => ({ ...r, state: String(r.state || '').toLowerCase()[0] })).sort((a, b) => a.v - b.v);
  const straight = rows.filter(r => r.state === 'g' && r.d > 0);
  if (!straight.length) throw new Error('Strangleiter: kein gerader Strang mit Dicke');
  const qEff = mean(straight.map(r => flowOf(r.d, r.v)));
  const flow = qEff / qNominal;
  const coiling = rows.filter(r => r.state === 'w' || r.state === 'k');
  const firstStraight = straight[0].v;
  const lastCoil = coiling.length ? Math.max(...coiling.filter(r => r.v < firstStraight).map(r => r.v), -Infinity) : -Infinity;
  const vCoil = Number.isFinite(lastCoil) ? Math.sqrt(lastCoil * firstStraight) : firstStraight;
  const swell = Math.sqrt(4 * qEff / (Math.PI * nozzle * nozzle * vCoil));
  const torn = rows.filter(r => r.state === 'r' && r.v > firstStraight);
  const vTear = torn.length ? torn[0].v : rows[rows.length - 1].v;
  const spread = straight.length > 1 ? Math.max(...straight.map(r => flowOf(r.d, r.v))) / Math.min(...straight.map(r => flowOf(r.d, r.v))) : 1;
  return {
    qEff: +qEff.toFixed(3), flow: +flow.toFixed(3), coilSpeed: +vCoil.toFixed(2), coilBound: Number.isFinite(lastCoil) ? 'gemessen' : 'obere Grenze',
    swell: +swell.toFixed(3), lambdaMax: +(vTear / vCoil).toFixed(2), tearBound: torn.length ? 'gemessen' : 'untere Grenze',
    spread: +spread.toFixed(3)
  };
}

export function fitComb(heights, pauses, nominal, keep = WIRE_LIMITS.keepDrop) {
  const drops = heights.map(h => nominal - h);
  const best = Math.min(...drops);
  let tr = null;
  for (let i = 0; i < drops.length; i++) {
    if (drops[i] <= best + keep && drops.slice(i).every(x => x <= best + keep * 2)) {
      if (i === 0) { tr = pauses[0]; break; }
      const a = drops[i - 1], b = drops[i];
      const t = a === b ? 1 : Math.min(1, Math.max(0, (a - (best + keep)) / (a - b)));
      tr = pauses[i - 1] + t * (pauses[i] - pauses[i - 1]);
      break;
    }
  }
  let drop = mean(drops.slice(-2));
  if (tr != null) {
    const i = pauses.findIndex(x => x >= tr - 1e-9);
    drop = i <= 0 ? drops[0] : drops[i - 1] + (drops[i] - drops[i - 1]) * (tr - pauses[i - 1]) / (pauses[i] - pauses[i - 1]);
  }
  return { tFirm: tr == null ? null : +tr.toFixed(2), drop: +drop.toFixed(3), best: +best.toFixed(3), drops: drops.map(v => +v.toFixed(3)) };
}

export function fitAngles(rows) {
  const sorted = [...rows].sort((a, b) => a.deg - b.deg);
  let max = null;
  for (const r of sorted) {
    if (!r.ok) break;
    max = r.deg;
  }
  return max ?? (sorted.length ? sorted[0].deg - 5 : null);
}

export function fitPlate(soll, mess) {
  const mat = materialOf(soll.material);
  const temp = mess.temp ?? soll.temp;
  const ambient = mess.ambient ?? WIRE_HEAT.ambient;
  const ladder = fitLadder(mess.ladder.map((r, i) => ({ v: soll.ladder.speeds[i], d: r.d, state: r.state })), soll.nozzle, soll.ladder.q);
  const pauseTop = {}, fallDown = {}, tauRef = {}, combs = {};
  for (const row of soll.comb.rows) {
    const h = mess.comb[String(row.fan)];
    if (h == null) continue;
    if (!Array.isArray(h) || h.length !== row.pauses.length) throw new Error(`Pfostenkamm Luefter ${row.fan} %: ${row.pauses.length} Hoehen erwartet`);
    const r = fitComb(h, row.pauses, row.nominal);
    combs[row.fan] = r;
    if (r.tFirm != null) {
      pauseTop[row.fan] = r.tFirm;
      tauRef[row.fan] = r.tFirm / logRatio(temp, ambient, mat.tFirm);
    }
    fallDown[row.fan] = Math.max(0, r.drop);
  }
  const thetaMax = Array.isArray(mess.angles) ? fitAngles(mess.angles.map((ok, i) => ({ deg: soll.angles.degrees[i], ok: !!ok }))) : null;
  return {
    material: { swell: ladder.swell, lambdaMax: ladder.lambdaMax },
    temp, ambient, fan: Number(Object.keys(pauseTop).sort((a, b) => b - a)[0] ?? mat.fan),
    swell: ladder.swell, flow: ladder.flow, ladder, combs,
    pauseTop, fallDown, tauRef, dRef: soll.comb.strand, thetaMax, vTested: Math.max(soll.comb.vUp, soll.comb.vDown)
  };
}
