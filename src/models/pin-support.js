import { PathBuilder, rect, stadium, circle, spiral } from '../geometry.js';
import { pinRiseSpeed, pinDiameter } from '../extrusion.js';
import { deepFreeze } from '../constants.js';

export const ORIGINAL_PIN_FLOW_RATE = Math.PI * 1.2 * 1.2 / 4 * (10 / 60);

export const PIN_SUPPORT_DEFAULTS = deepFreeze({
  preset: 'original',
  centerX: null,
  centerY: null,
  discZ: 0.2,
  discDiameter: 9.6,
  discPitch: null,
  discStepDeg: 20.845,
  discStartAngle: -90,
  discLineWidth: null,
  discLayerHeight: 0.2,
  discSection: 'rect',
  discSpeed: 500 / 60,
  discExtraLayers: 0,
  discExtraLayerHeight: 0.3,
  discExtraSpeed: 20,
  moundHeight: 0,
  moundRadius: 12,
  moundTopRadius: 3,
  moundLayerHeight: 0.25,
  moundSpeed: 15,
  moundSpiral: false,
  moundMinHeight: 0.3,
  moundMaxFlow: 3,
  moundMaxLine: null,
  moundMinLayerTime: 8,
  baseFan: 30,
  footVolume: 0.5,
  footFlowRate: 10,
  pinHeight: 20,
  pinDiameter: 1.2,
  pinFlowRate: ORIGINAL_PIN_FLOW_RATE,
  pinRiseSpeed: null,
  pinTopVolume: 0,
  pinTopFlowRate: 0.5,
  pinTopLength: 0,
  pinTopDiameter: null,
  pinHelixRadius: 0,
  pinHelixPitch: null,
  pinHelixStrand: null,
  pinHelixSpeed: 3,
  pinHelixTurnTime: 8,
  pinHelixPoints: 24,
  funnelRadius: 10,
  funnelAngle: 45,
  funnelTurns: null,
  funnelOverlap: 0.11,
  funnelPointsPerTurn: 64,
  funnelStartAngle: -90,
  funnelStrandDiameter: null,
  funnelSpeedMin: 40 / 60,
  funnelSpeedMax: 500 / 60,
  funnelRamp: 'per-turn',
  funnelIncludeLast: false,
  funnelCap: false,
  funnelNeckHeight: 0,
  funnelNeckAngle: 15,
  funnelNeckSpeed: null,
  funnelNeckFlow: 1,
  funnelStartDwell: 0,
  funnelStartFlow: 1,
  funnelStartTurns: 0,
  endWipe: 0,
  firstLayerFan: 0,
  pinFan: 100,
  funnelFan: 100,
  roles: { disc: 'Bottom surface', foot: 'Support', pin: 'Support', funnel: 'Outer wall' },
  nozzleTemp: null,
  bedTemp: null
});

export const PIN_SUPPORT_PRESETS = deepFreeze({
  original: {},
  v2: {
    footVolume: 0.2,
    pinTopLength: 0.6,
    pinTopDiameter: 1.7,
    funnelStartFlow: 1.4,
    funnelStartTurns: 3,
    endWipe: 8
  },
  xl: {
    discDiameter: 50,
    discPitch: 0.37,
    discStepDeg: 20,
    footVolume: 3.125,
    pinDiameter: 3,
    pinHeight: 50,
    funnelRadius: 30,
    funnelTurns: 7500 / 64,
    funnelIncludeLast: true,
    funnelRamp: 'per-turn-ends',
    funnelSpeedMin: 40 / 60,
    funnelSpeedMax: (40 + 11.776 * 117) / 60
  },
  martini: {
    discDiameter: 80,
    discZ: 0.8,
    discLayerHeight: 0.8,
    discLineWidth: 2.4,
    discPitch: 2.2,
    discExtraLayers: 1,
    discExtraLayerHeight: 1.0,
    discExtraSpeed: 10,
    moundHeight: 6,
    moundRadius: 25,
    moundTopRadius: 4,
    moundLayerHeight: 1.0,
    moundSpeed: 10,
    discStepDeg: 10,
    discSpeed: 12,
    footVolume: 12,
    footFlowRate: 4,
    pinDiameter: 5,
    pinHeight: 90,
    pinFlowRate: Math.PI * 5 * 5 / 4 * 0.1,
    pinTopLength: 5,
    pinTopDiameter: 6.5,
    funnelRadius: 57.5,
    funnelAngle: 45,
    funnelPointsPerTurn: 128,
    funnelRamp: 'per-turn-ends',
    funnelSpeedMin: 1,
    funnelSpeedMax: 6,
    funnelStartFlow: 1.4,
    funnelStartTurns: 3,
    endWipe: 30,
    funnelCap: false,
    funnelNeckHeight: 6,
    funnelNeckAngle: 25,
    funnelNeckFlow: 1.3,
    funnelStartDwell: 5,
    nozzleTemp: 220,
    bedTemp: 60
  }
});

const MODEL_TEMPS = { PLA: { nozzle: 210, bed: 50 } };

export function resolvePinParams(params = {}, ctx = {}) {
  const unknown = Object.keys(params).filter(k => !(k in PIN_SUPPORT_DEFAULTS));
  if (unknown.length) throw new Error(`Pin Support: unbekannte Parameter ${unknown.join(', ')}`);
  const presetName = params.preset ?? PIN_SUPPORT_DEFAULTS.preset;
  const preset = PIN_SUPPORT_PRESETS[presetName];
  if (!preset) throw new Error(`Pin Support: unbekannte Voreinstellung ${presetName} (vorhanden: ${Object.keys(PIN_SUPPORT_PRESETS).join(', ')})`);
  const p = { ...PIN_SUPPORT_DEFAULTS, ...preset, ...stripUndefined(params) };
  p.roles = { ...PIN_SUPPORT_DEFAULTS.roles, ...(params.roles || {}) };
  const nozzle = ctx.nozzle ?? 0.4;
  if (p.centerX == null) p.centerX = ctx.center ? ctx.center.x : 128;
  if (p.centerY == null) p.centerY = ctx.center ? ctx.center.y : 128;
  if (p.discPitch == null) p.discPitch = +(0.9 * nozzle).toFixed(4);
  if (p.discLineWidth == null) p.discLineWidth = nozzle;
  if (p.moundMaxLine == null) p.moundMaxLine = +(2.5 * nozzle).toFixed(3);
  if (p.funnelStrandDiameter == null) p.funnelStrandDiameter = nozzle;
  if (p.pinHelixStrand == null) p.pinHelixStrand = nozzle;
  if (p.pinHelixPitch == null) p.pinHelixPitch = +(0.6 * p.pinHelixStrand).toFixed(4);
  const topD = p.pinHelixRadius > 0 ? 2 * p.pinHelixRadius + p.pinHelixStrand : (p.pinTopLength > 0 && p.pinTopDiameter ? p.pinTopDiameter : p.pinDiameter);
  p.funnelRimRadius = Math.max(0, topD / 2 - p.funnelStrandDiameter / 2);
  p.funnelCapRadius = p.funnelCap ? p.funnelRimRadius : 0;
  p.funnelConeRadius = p.funnelNeckHeight > 0
    ? p.funnelRimRadius + p.funnelNeckHeight * Math.tan(p.funnelNeckAngle * Math.PI / 180)
    : p.funnelCapRadius;
  if (p.funnelNeckSpeed == null) p.funnelNeckSpeed = p.funnelSpeedMin;
  const slant = (p.funnelRadius - p.funnelConeRadius) / Math.sin(p.funnelAngle * Math.PI / 180);
  if (p.funnelTurns == null) {
    p.funnelTurns = Math.max(1, Math.floor(slant / (p.funnelStrandDiameter * (1 - p.funnelOverlap)) + 1e-9));
  }
  if (p.pinRiseSpeed != null) {
    p.pinSpeed = p.pinRiseSpeed;
    p.pinDiameterFromFlow = pinDiameter(p.pinFlowRate, p.pinRiseSpeed);
  } else {
    p.pinSpeed = pinRiseSpeed(p.pinFlowRate, p.pinDiameter);
  }
  const t = MODEL_TEMPS[ctx.material] || {};
  if (p.nozzleTemp == null) p.nozzleTemp = t.nozzle ?? null;
  if (p.bedTemp == null) p.bedTemp = t.bed ?? null;
  validate(p);
  return p;
}

function stripUndefined(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = v;
  return r;
}

function validate(p) {
  if (p.moundSpiral && p.moundHeight > 0 && !(p.moundMinHeight > 0 && p.moundMaxLine >= 2 * p.moundMinHeight)) {
    throw new Error('Pin Support: Spiralrampe braucht moundMinHeight > 0 und moundMaxLine >= 2 x moundMinHeight');
  }
  if (p.moundHeight > 0 && !(p.moundRadius > p.moundTopRadius && p.moundTopRadius > p.discPitch && p.moundRadius <= p.discDiameter / 2)) {
    throw new Error('Pin Support: Erhoehung braucht discPitch < moundTopRadius < moundRadius <= Scheibenradius');
  }
  if (!(Number.isInteger(p.discExtraLayers) && p.discExtraLayers >= 0)) throw new Error('Pin Support: discExtraLayers muss eine ganze Zahl >= 0 sein');
  const pos = ['discDiameter', 'discStepDeg', 'discLineWidth', 'discLayerHeight', 'discSpeed', 'pinHeight',
    'pinDiameter', 'pinFlowRate', 'funnelRadius', 'funnelPointsPerTurn', 'funnelStrandDiameter',
    'funnelSpeedMin', 'funnelSpeedMax', 'funnelTurns', 'discPitch'];
  for (const k of pos) {
    if (!(Number.isFinite(p[k]) && p[k] > 0)) throw new Error(`Pin Support: ${k} muss eine Zahl > 0 sein (ist ${p[k]})`);
  }
  if (!(p.funnelAngle > 0 && p.funnelAngle < 90)) throw new Error('Pin Support: funnelAngle muss zwischen 0 und 90 Grad liegen');
  if (!(p.funnelNeckHeight >= 0 && p.funnelNeckAngle >= 0 && p.funnelNeckAngle < p.funnelAngle)) throw new Error('Pin Support: Hals braucht funnelNeckHeight >= 0 und 0 <= funnelNeckAngle < funnelAngle');
  if (!(p.funnelNeckSpeed > 0) || !(p.funnelNeckFlow > 0) || !(p.funnelStartDwell >= 0)) throw new Error('Pin Support: funnelNeckSpeed > 0 und funnelStartDwell >= 0');
  if (!(p.footVolume >= 0) || !(p.pinTopVolume >= 0)) throw new Error('Pin Support: Volumen duerfen nicht negativ sein');
  if (!['rect', 'stadium'].includes(p.discSection)) throw new Error('Pin Support: discSection muss rect oder stadium sein');
  if (!['per-turn', 'per-turn-ends', 'continuous'].includes(p.funnelRamp)) throw new Error('Pin Support: funnelRamp muss per-turn, per-turn-ends oder continuous sein');
  if (!Number.isInteger(Math.round(p.funnelTurns * p.funnelPointsPerTurn * 1e6) / 1e6)) {
    throw new Error(`Pin Support: funnelTurns * funnelPointsPerTurn muss eine ganze Zahl sein (ist ${p.funnelTurns * p.funnelPointsPerTurn})`);
  }
  if (p.discPitch * 2 > p.discDiameter) throw new Error('Pin Support: discPitch zu gross fuer den Durchmesser');
}

export function buildPinSupport(params = {}, ctx = {}) {
  const p = resolvePinParams(params, ctx);
  const cx = p.centerX, cy = p.centerY;
  const b = new PathBuilder();
  const discSection = p.discSection === 'rect' ? rect(p.discLineWidth, p.discLayerHeight) : stadium(p.discLineWidth, p.discLayerHeight);

  const rOuter = p.discDiameter / 2;
  const rInner = p.discPitch;
  const baseLayers = [];
  let zb = p.discZ;
  for (let i = 0; i < p.discExtraLayers; i++) {
    zb += p.discExtraLayerHeight;
    baseLayers.push({ z: zb, r: rOuter, h: p.discExtraLayerHeight, speed: p.discExtraSpeed, what: 'Bodenlage' });
  }
  if (p.moundHeight > 0 && p.moundSpiral) {
    const n = Math.max(1, Math.ceil(p.moundHeight / p.moundMaxLine - 1e-9));
    const cap = p.moundHeight / n;
    const rOfT = T => p.moundRadius - (T - p.moundMinHeight) / (p.moundHeight - p.moundMinHeight) * (p.moundRadius - p.moundTopRadius);
    for (let k = 0; k < n; k++) {
      const base = k * cap;
      const r = k === 0 ? p.moundRadius : rOfT(base + p.moundMinHeight);
      baseLayers.push({ ramp: true, pass: k, passes: n, base, cap, z0: zb, z: zb + Math.min(p.moundHeight, base + cap), r, speed: p.moundSpeed, what: 'Rampe' });
    }
    zb += p.moundHeight;
  } else if (p.moundHeight > 0) {
    const nm = Math.max(1, Math.round(p.moundHeight / p.moundLayerHeight));
    const hm = p.moundHeight / nm;
    for (let i = 1; i <= nm; i++) {
      zb += hm;
      const r = nm === 1 ? p.moundTopRadius : p.moundRadius + (p.moundTopRadius - p.moundRadius) * (i - 1) / (nm - 1);
      baseLayers.push({ z: zb, r, h: hm, speed: p.moundSpeed, what: 'Erhoehung' });
    }
  }
  const inwardAt = i => (baseLayers.length - 1 - i) % 2 === 0;

  const discTurns = (rOuter - rInner) / p.discPitch;
  const discSegments = Math.max(1, Math.round(discTurns * 360 / p.discStepDeg));
  const discOut = baseLayers.length > 0 && inwardAt(0);
  const discPts = spiral({
    cx, cy, startAngle: p.discStartAngle, turns: discTurns, segments: discSegments,
    radius: t => discOut ? rInner + (rOuter - rInner) * t : rOuter - (rOuter - rInner) * t, z: p.discZ
  });
  if (discOut) discPts.unshift({ x: cx, y: cy, z: p.discZ }); else discPts.push({ x: cx, y: cy, z: p.discZ });
  b.set({ layer: 1, role: p.roles.disc, fan: p.firstLayerFan, temp: p.nozzleTemp, section: discSection, speed: p.discSpeed });
  b.travelTo(discPts[0].x, discPts[0].y, p.discZ, { comment: 'Pin Support: Fahrt zum Start der Grundscheibe' });
  b.extrudeTo(discPts[1].x, discPts[1].y, p.discZ, { comment: `Grundscheibe: Spirale d ${p.discDiameter} mm, ${discSegments} Segmente, Abstand ${p.discPitch} mm, nach ${discOut ? 'aussen' : 'innen'}` });
  for (let i = 2; i < discPts.length; i++) b.extrudeTo(discPts[i].x, discPts[i].y, p.discZ);
  let endAngle = p.discStartAngle + 360 * discTurns;
  let prev = discPts[discPts.length - 1];

  const rampT = r => {
    const f = Math.min(1, Math.max(0, (p.moundRadius - r) / (p.moundRadius - p.moundTopRadius)));
    return p.moundMinHeight + (p.moundHeight - p.moundMinHeight) * f;
  };
  const rampH = (L, r) => Math.min(L.cap, Math.max(L.pass === 0 ? 0 : p.moundMinHeight, rampT(r) - L.base));
  baseLayers.forEach((L, i) => {
    const inward = inwardAt(i);
    if (L.ramp) {
      const tr = Math.max(1, (L.r - rInner) / p.discPitch);
      const segs = Math.max(8, Math.round(tr * 360 / p.discStepDeg));
      const sp = spiral({ cx, cy, startAngle: endAngle, turns: tr, segments: segs,
        radius: t => inward ? L.r - (L.r - rInner) * t : rInner + (L.r - rInner) * t, z: (t, info) => L.z0 + L.base + rampH(L, info.r) });
      const mid = { x: cx, y: cy, z: L.z0 + L.base + rampH(L, 0), r: 0 };
      if (inward) sp.push(mid); else sp.unshift(mid);
      endAngle += 360 * tr;
      b.set({ layer: 2 + i, role: p.roles.disc, fan: p.baseFan });
      const what = L.passes > 1 ? `Rampe ${L.pass + 1}/${L.passes}` : 'Rampe';
      const comment = `${what}: Spirale von r ${(inward ? L.r : 0).toFixed(1)} nach ${inward ? 'innen' : 'aussen'}, auf ${L.base.toFixed(2)} mm, Linie ${rampH(L, L.r).toFixed(2)} bis ${L.cap.toFixed(2)} mm hoch (Ziel ${p.moundMinHeight} am Rand bis ${p.moundHeight} bei r ${p.moundTopRadius}), Q hoechstens ${p.moundMaxFlow} mm3/s`;
      if (sp[0].z > prev.z + 1e-6) b.travelTo(prev.x, prev.y, sp[0].z, { retract: false, comment });
      b.travelTo(sp[0].x, sp[0].y, sp[0].z, { retract: false, ...(sp[0].z > prev.z + 1e-6 ? {} : { comment }) });
      for (let k = 1; k < sp.length; k++) {
        const h = rampH(L, (sp[k].r + sp[k - 1].r) / 2);
        b.extrudeTo(sp[k].x, sp[k].y, sp[k].z, { section: rect(p.discPitch, h), speed: Math.min(L.speed, p.moundMaxFlow / (p.discPitch * h)) });
      }
      prev = sp[sp.length - 1];
      return;
    }
    const tr = Math.max(1, (L.r - rInner) / p.discPitch);
    const segs = Math.max(8, Math.round(tr * 360 / p.discStepDeg));
    const sp = spiral({ cx, cy, startAngle: endAngle, turns: tr, segments: segs,
      radius: t => inward ? L.r - (L.r - rInner) * t : rInner + (L.r - rInner) * t, z: L.z });
    if (inward) sp.push({ x: cx, y: cy, z: L.z }); else sp.unshift({ x: cx, y: cy, z: L.z });
    endAngle += 360 * tr;
    let len = 0;
    for (let k = 1; k < sp.length; k++) len += Math.hypot(sp[k].x - sp[k - 1].x, sp[k].y - sp[k - 1].y);
    const speed = Math.min(L.speed, len / p.moundMinLayerTime);
    b.set({ layer: 2 + i, role: p.roles.disc, fan: p.baseFan, section: rect(p.discPitch, L.h), speed });
    b.travelTo(prev.x, prev.y, L.z, { retract: false, comment: `${L.what} ${i + 1}: Z ${L.z.toFixed(2)}, r ${L.r.toFixed(1)} mm, nach ${inward ? 'innen' : 'aussen'}, ohne Absetzen` });
    const k0 = Math.hypot(sp[0].x - prev.x, sp[0].y - prev.y) > 1e-6 ? 0 : 1;
    for (let k = k0; k < sp.length; k++) b.extrudeTo(sp[k].x, sp[k].y, L.z);
    prev = sp[sp.length - 1];
  });
  const zBase = zb, lb = baseLayers.length;

  if (p.footVolume > 0) {
    b.stationary(p.footVolume, { flowRate: p.footFlowRate, role: p.roles.foot, comment: `Fuss: ${p.footVolume} mm3 stehend` });
  }

  const zTop = zBase + p.pinHeight;
  let helix = null;
  if (p.pinHelixRadius > 0) {
    const R = p.pinHelixRadius, P = p.pinHelixPoints;
    const turnsH = p.pinHeight / p.pinHelixPitch;
    const nH = Math.max(P, Math.round(turnsH * P));
    const spd = Math.min(p.pinHelixSpeed, 2 * Math.PI * R / p.pinHelixTurnTime);
    const sec = circle(p.pinHelixStrand);
    for (let i = 1; i <= nH; i++) {
      const t = i / nH, u = t * turnsH;
      const r = R * Math.min(1, u, turnsH - u);
      const a = -Math.PI / 2 + 2 * Math.PI * u;
      b.extrudeTo(cx + r * Math.cos(a), cy + r * Math.sin(a), zBase + p.pinHeight * t, {
        layer: 2 + lb, role: p.roles.pin, fan: p.pinFan, section: sec, speed: spd,
        comment: i === 1 ? `Wendelstiel: ${p.pinHeight} mm hoch, aussen d ${(2 * R + p.pinHelixStrand).toFixed(2)} mm, Strang ${p.pinHelixStrand} mm, ${turnsH.toFixed(1)} Umlaeufe mit ${p.pinHelixPitch} mm Steigung, ${spd.toFixed(2)} mm/s` : null
      });
    }
    helix = { turns: turnsH, outer: 2 * R + p.pinHelixStrand, speed: spd, timeSec: turnsH * 2 * Math.PI * R / spd };
  }
  const topLen = Math.min(Math.max(p.pinTopLength || 0, 0), p.pinHeight / 2);
  if (!helix) b.extrudeTo(cx, cy, zTop - topLen, {
    layer: 2 + lb, role: p.roles.pin, fan: p.pinFan, section: circle(p.pinDiameter), speed: p.pinSpeed,
    comment: `Pin: ${p.pinHeight} mm hoch, d ${p.pinDiameter} mm, ${p.pinSpeed.toFixed(5)} mm/s, Q ${(p.pinFlowRate).toFixed(4)} mm3/s`
  });
  if (topLen > 0 && !helix) {
    const dTop = p.pinTopDiameter || p.pinDiameter;
    b.extrudeTo(cx, cy, zTop, {
      layer: 2 + lb, role: p.roles.pin, fan: p.pinFan, section: circle(dTop), speed: p.pinSpeed,
      comment: `Pin oben: ${topLen} mm mit d ${dTop} mm als Uebergang zum Trichter`
    });
  }
  if (p.pinTopVolume > 0) b.stationary(p.pinTopVolume, { flowRate: p.pinTopFlowRate, comment: `Pin oben: ${p.pinTopVolume} mm3 mit ${p.pinTopFlowRate} mm3/s` });

  const turns = p.funnelTurns;
  const n = Math.round(turns * p.funnelPointsPerTurn);
  const lastTurn = Math.max(0, Math.ceil(turns - 1e-9) - 1);
  const r0 = p.funnelConeRadius;
  const height = (p.funnelRadius - r0) / Math.tan(p.funnelAngle * Math.PI / 180);
  const strand = circle(p.funnelStrandDiameter);
  let lc = 0;
  let zCone = zTop;
  if (p.funnelStartDwell > 0) {
    b.set({ fan: p.funnelFan });
    b.travelTo(cx, cy, zTop, { layer: 2 + lb, dwell: p.funnelStartDwell, comment: `Pause ${p.funnelStartDwell} s auf der Stielspitze` });
  }
  const rc = p.funnelCapRadius;
  if (rc > 0) {
    const step = p.funnelStrandDiameter * (1 - p.funnelOverlap);
    const capTurns = Math.max(1, rc / step);
    const capPts = spiral({ cx, cy, startAngle: p.funnelStartAngle - 360 * capTurns, turns: capTurns,
      segments: Math.max(8, Math.round(capTurns * Math.min(p.funnelPointsPerTurn, 36))), from: 1, radius: t => rc * t, z: zTop });
    capPts.forEach((pt, i) => b.extrudeTo(pt.x, pt.y, zTop, {
      layer: 3 + lb, role: p.roles.funnel, fan: p.funnelFan, section: strand, speed: p.funnelSpeedMin,
      flow: p.funnelStartFlow,
      comment: i === 0 ? `Deckel: flache Spirale auf der Stielspitze bis r ${rc.toFixed(2)} mm, dann Kegel ab diesem Radius` : null
    }));
    lc = 1;
  }
  let neck = null;
  if (p.funnelNeckHeight > 0) {
    const step = p.funnelStrandDiameter * (1 - p.funnelOverlap);
    const ra = p.funnelRimRadius;
    const lift = Math.min(step, p.funnelNeckHeight / 2);
    const h = p.funnelNeckHeight - lift;
    const slantN = Math.hypot(h, r0 - ra);
    const nTurns = Math.max(1, Math.round(slantN / step));
    const ppt = Math.min(p.funnelPointsPerTurn, 64);
    const neckPts = spiral({ cx, cy, startAngle: p.funnelStartAngle - 360 * nTurns, turns: nTurns, segments: nTurns * ppt,
      radius: t => ra + (r0 - ra) * t, z: t => zTop + lift + h * t });
    neckPts.forEach((pt, i) => b.extrudeTo(pt.x, pt.y, pt.z, {
      layer: 3 + lb + lc + Math.min(pt.turnIndex, nTurns - 1), role: p.roles.funnel, fan: p.funnelFan, section: strand,
      speed: p.funnelNeckSpeed, flow: p.funnelNeckFlow,
      comment: i === 0 ? `Hals: schraeg auf den Stielrand r ${ra.toFixed(2)}, dann ${nTurns} Umlaeufe steil (${p.funnelNeckAngle} Grad) ${p.funnelNeckHeight} mm hoch bis r ${r0.toFixed(2)}` : null
    }));
    lc += nTurns;
    zCone = zTop + p.funnelNeckHeight;
    neck = { turns: nTurns, rStart: ra, rEnd: r0, height: p.funnelNeckHeight };
  }
  const pts = spiral({
    cx, cy, startAngle: p.funnelStartAngle, turns, segments: n, from: 1, to: p.funnelIncludeLast ? n : n - 1,
    radius: t => r0 + (p.funnelRadius - r0) * t, z: t => zCone + height * t
  });
  const speedAt = pt => {
    const idx = Math.min(pt.turnIndex, lastTurn);
    let f;
    if (p.funnelRamp === 'per-turn') f = (idx + 0.5) / turns;
    else if (p.funnelRamp === 'per-turn-ends') f = lastTurn > 0 ? idx / lastTurn : 0;
    else f = pt.t;
    return p.funnelSpeedMin + (p.funnelSpeedMax - p.funnelSpeedMin) * f;
  };
  b.set({ role: p.roles.funnel, fan: p.funnelFan, section: strand });
  pts.forEach((pt, i) => {
    b.extrudeTo(pt.x, pt.y, pt.z, {
      layer: 3 + lb + lc + Math.min(pt.turnIndex, lastTurn),
      speed: speedAt(pt),
      flow: p.funnelStartTurns > 0 && pt.t * turns < p.funnelStartTurns
        ? p.funnelStartFlow + (1 - p.funnelStartFlow) * (pt.t * turns / p.funnelStartTurns) : 1,
      comment: i === 0 ? `Trichter: ${turns} Umlaeufe, ${p.funnelPointsPerTurn} Punkte pro Umlauf, Kegel ${p.funnelAngle} Grad, r bis ${p.funnelRadius} mm` : null
    });
  });

  if (p.endWipe > 0 && pts.length > 1) {
    const last = pts[pts.length - 1];
    const r = Math.hypot(last.x - cx, last.y - cy);
    const a0 = Math.atan2(last.y - cy, last.x - cx);
    const prev = pts[pts.length - 2];
    const dir = Math.sign((last.x - cx) * (prev.y - cy) - (last.y - cy) * (prev.x - cx)) || 1;
    const da = -dir * p.endWipe / Math.max(r, 1);
    b.travelTo(cx + r * Math.cos(a0 + da), cy + r * Math.sin(a0 + da), last.z + 0.2,
      { layer: 3 + lb + lc + lastTurn, retract: { len: 0.8, speed: 30, hop: 0 }, comment: `Abstreifen: ${p.endWipe} mm auf dem Rand` });
  }

  const segments = b.segments();
  return {
    name: 'pin-support',
    title: 'Pin Support Challenge',
    segments,
    params: p,
    temps: { nozzle: p.nozzleTemp, bed: p.bedTemp },
    layerHeightRef: p.discLayerHeight,
    layerTimeTested: 'Pin Support Challenge, kurze innere Trichterumlaeufe mit 100 % Luefter zweimal erfolgreich gedruckt (Original und XL)',
    summary: {
      center: { x: cx, y: cy },
      discSegments,
      discTurns: +discTurns.toFixed(4),
      pinSpeed: p.pinSpeed,
      pinFeed: p.pinSpeed * 60,
      pinTimeSec: p.pinHeight / p.pinSpeed,
      pinDiameter: p.pinRiseSpeed != null ? p.pinDiameterFromFlow : p.pinDiameter,
      helix,
      funnelTurns: turns,
      funnelPoints: pts.length,
      neck,
      funnelTop: zCone + height * (pts[pts.length - 1].t)
    }
  };
}

export const pinSupportModel = Object.freeze({
  name: 'pin-support',
  title: 'Pin Support Challenge',
  defaults: PIN_SUPPORT_DEFAULTS,
  build: buildPinSupport
});
