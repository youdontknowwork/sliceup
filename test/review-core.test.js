import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSpiralVase } from '../src/models/spiral-vase.js';
import { buildStrandWall } from '../src/models/strand-wall.js';

const C = 100;
const ctx = { nozzle: 0.4, material: 'PLA', center: { x: C, y: C } };
const TAU = Math.PI * 2;
const angOf = q => Math.atan2(q.y - C, q.x - C);
const radOf = q => Math.hypot(q.x - C, q.y - C);

function wallPoints(b) {
  const p = b.params, first = p.floor === 'none' ? 2 : p.floorLayers + 1;
  const pts = [];
  let T = null, prevA = null;
  for (const s of b.segments) {
    if (s.layer < first) continue;
    const a = angOf(s) / TAU;
    if (T == null) T = ((a % 1) + 1) % 1;
    else { let d = a - prevA; d -= Math.round(d); T += d; }
    prevA = a;
    pts.push({ T, x: s.x, y: s.y, z: s.z, h: s.section ? s.section.h : null, type: s.type });
  }
  return pts;
}
function interp(pts) {
  let j = 0;
  return T => {
    if (T < pts[0].T || T > pts[pts.length - 1].T) return null;
    while (j < pts.length - 2 && pts[j + 1].T < T) j++;
    while (j > 0 && pts[j].T > T) j--;
    const a = pts[j], c = pts[j + 1];
    return a.z + (c.z - a.z) * (c.T > a.T ? (T - a.T) / (c.T - a.T) : 0);
  };
}

test('27: Boden folgt dem Muster, Fuellung bleibt im Rand und reicht bis an ihn', () => {
  const r = buildSpiralVase({ diameter: 70, height: 20, pattern: 'sine', patternDepth: 2, floorFollowsPattern: true }, ctx);
  const w = r.params.lineWidth;
  const L1 = r.segments.filter(s => s.layer === 2);
  const ring = L1.filter(s => s.role === 'Outer wall').sort((a, c) => angOf(a) - angOf(c));
  const fill = [];
  for (let i = 1; i < L1.length; i++) {
    if (L1[i].role !== 'Internal solid infill' || L1[i - 1].type !== 'extrude') continue;
    const a = L1[i - 1], c = L1[i], n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) / 0.3));
    for (let t = 1; t <= n; t++) fill.push({ x: a.x + (c.x - a.x) * t / n, y: a.y + (c.y - a.y) * t / n });
  }
  const ra = ring.map(angOf), rr = ring.map(radOf);
  const ringAt = a => { a = Math.atan2(Math.sin(a), Math.cos(a)); let lo = 0, hi = ra.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ra[m] < a) lo = m; else hi = m; } const t = ra[hi] > ra[lo] ? Math.min(1, Math.max(0, (a - ra[lo]) / (ra[hi] - ra[lo]))) : 0; return rr[lo] * (1 - t) + rr[hi] * t; };
  const bins = new Array(180).fill(Infinity);
  let minIn = Infinity;
  for (const q of fill) {
    const a = angOf(q), d = ringAt(a) - radOf(q), bi = Math.floor(((a / TAU % 1) + 1) % 1 * 180) % 180;
    minIn = Math.min(minIn, d); bins[bi] = Math.min(bins[bi], d);
  }
  const maxIn = Math.max(...bins);
  assert.ok(minIn > -0.03, `Fuellung ragt ueber den Rand (Abstand ${minIn.toFixed(2)} mm)`);
  assert.ok(maxIn < 2.5 * w, `Schlitz zwischen Fuellung und Rand (${maxIn.toFixed(2)} mm)`);
});

test('27: Lampenloch zaehlt das Relief nach innen mit, wenn der Boden dem Muster folgt', () => {
  const P = { diameter: 60, height: 20, floor: 'lamp', holeDiameter: 54, pattern: 'sine', patternDepth: 3 };
  assert.doesNotThrow(() => buildSpiralVase(P, ctx));
  assert.throws(() => buildSpiralVase({ ...P, floorFollowsPattern: true }, ctx), /Loch/);
});

test('28: Columns, eine Saeulenzahl und jeder Fuss steht auf dem Kopf darunter', () => {
  const r = buildSpiralVase({ diameter: 80, height: 30, mode: 'columns', profile: [[1, 0], [0.62, 1]] }, ctx);
  const d = r.params.columnFactor * 0.4;
  const rows = new Map();
  for (let i = 1; i < r.segments.length; i++) {
    const s = r.segments[i];
    if (s.type !== 'extrude' || s.role !== 'Support') continue;
    if (!rows.has(s.layer)) rows.set(s.layer, []);
    rows.get(s.layer).push({ foot: r.segments[i - 1], top: s });
  }
  const keys = [...rows.keys()].sort((a, c) => a - c);
  assert.ok(keys.length > 10);
  assert.equal(new Set(keys.map(k => rows.get(k).length)).size, 1, 'Saeulenzahl wechselt');
  for (let j = 1; j < keys.length; j++) {
    for (const c of rows.get(keys[j])) {
      let best = Infinity;
      for (const q of rows.get(keys[j - 1])) best = Math.min(best, Math.hypot(c.foot.x - q.top.x, c.foot.y - q.top.y, c.foot.z - q.top.z));
      assert.ok(best < 0.1 * d, `Fuss ${best.toFixed(2)} mm neben der Saeule darunter`);
    }
  }
});

test('29: Swell, Querschnitt folgt dem wirklichen Abstand zum Umlauf darunter', () => {
  const r = buildSpiralVase({ diameter: 60, height: 30, mode: 'swell', swellAmp: 1.4, swellCount: 6, swellDrift: 3 }, ctx);
  const pts = wallPoints(r), zAt = interp(pts), T0 = pts[0].T, T1 = pts[pts.length - 1].T;
  let worst = 0, n = 0;
  for (const q of pts) {
    if (q.type !== 'extrude' || q.T < T0 + 1.05 || q.T > T1 - 1.05) continue;
    const zb = zAt(q.T - 1);
    if (zb == null) continue;
    worst = Math.max(worst, Math.abs((q.z - zb) - q.h));
    n++;
  }
  assert.ok(n > 1000);
  assert.ok(worst < 0.01, `Querschnitt weicht ${worst.toFixed(3)} mm vom Abstand ab`);
});

test('29: Swell, zu viel Wandern wird begrenzt (mit Warnung), Duese taucht nie in die Lage darunter', () => {
  const r = buildSpiralVase({ diameter: 200, height: 30, mode: 'swell', swellAmp: 4, swellCount: 6, swellDrift: 10 }, ctx);
  const h = r.params.layerHeight, d = r.params.swellDrift;
  assert.ok(d > 0 && d < 10);
  assert.ok(2 * 4 * Math.sin(d * Math.PI / 360) <= 0.6 * h + 1e-9);
  assert.ok(r.warnings.some(x => /Swell: Wandern/.test(x)));
  const pts = wallPoints(r), zAt = interp(pts), T0 = pts[0].T, T1 = pts[pts.length - 1].T;
  let mn = Infinity;
  for (const q of pts) {
    if (q.type !== 'extrude' || q.T < T0 + 1.05 || q.T > T1 - 1.05) continue;
    const zb = zAt(q.T - 1);
    if (zb != null) mn = Math.min(mn, q.z - zb);
  }
  assert.ok(mn > 0.2 * h, `kleinster Abstand ${mn.toFixed(3)} mm`);
  assert.equal(buildSpiralVase({ diameter: 60, height: 10, mode: 'swell', swellAmp: 1.4, swellDrift: 3 }, ctx).params.swellDrift, 3);
});

test('30: Abschlussrunde beginnt, wo die Wendel endet (kein Doppellauf ohne Abstand)', () => {
  for (const height of [40.12, 40, 40.5]) {
    const r = buildSpiralVase({ diameter: 60, height }, ctx);
    const pts = wallPoints(r), zAt = interp(pts), Tend = pts[pts.length - 1].T;
    let zero = 0;
    for (let k = 1; k < pts.length; k++) {
      const q = pts[k], pr = pts[k - 1];
      if (q.type !== 'extrude' || q.T < Tend - 3) continue;
      const zb = zAt(q.T - 1);
      if (zb != null && q.z - zb < 0.005 && q.h > 0.01) zero += Math.hypot(q.x - pr.x, q.y - pr.y);
    }
    assert.ok(zero < 10, `Hoehe ${height}: ${zero.toFixed(0)} mm ohne Abstand zur Lage darunter`);
    assert.ok(Math.abs(Math.max(...pts.map(q => q.z)) - height) < 1e-3);
    assert.ok(Number.isInteger(r.summary.turns));
  }
});

test('31: Lampenboden, Fahrten ueber Loch und Fenster mit Rueckzug nach Profil', () => {
  for (const spokes of [0, 4]) {
    const r = buildSpiralVase({ diameter: 80, height: 10, floor: 'lamp', holeDiameter: 42, spokes }, ctx);
    const bad = r.segments.filter(s => s.type === 'travel' && s.layer <= r.params.floorLayers && s.retract === false);
    assert.equal(bad.length, 0, `${spokes} Speichen: ${bad.length} Fahrten ohne Rueckzug`);
  }
});

test('32: Mindestzeit pro Umlauf aus der wirklichen Laenge (mit Relief nach innen)', () => {
  const r = buildSpiralVase({ diameter: 40, height: 20, pattern: 'ripples', patternDepth: 3, patternCount: 8, minTurnTime: 6 }, ctx);
  const t = new Map();
  for (let i = 1; i < r.segments.length; i++) {
    const s = r.segments[i], f = r.segments[i - 1];
    if (s.type !== 'extrude' || s.role !== 'Outer wall' || s.layer <= r.params.floorLayers + 1) continue;
    t.set(s.layer, (t.get(s.layer) || 0) + Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z) / s.speed);
  }
  const keys = [...t.keys()].sort((a, c) => a - c).slice(0, -1);
  assert.ok(keys.length > 50);
  for (const L of keys) assert.ok(t.get(L) >= 6 - 1e-6, `Lage ${L}: ${t.get(L).toFixed(2)} s`);
});

test('33: Grundring Bahnen entlang der Normalen, auch an Blume und Stern im Abstand der Linienbreite', () => {
  for (const form of [{ outline: 'flower', petals: 10, petalDepth: 0.4, petalRound: 0.5 }, { outline: 'star', petals: 8, petalDepth: 0.45, rounding: 0.2 }]) {
    const r = buildStrandWall({ diameter: 80, height: 20, form }, ctx);
    const lw = r.params.baseLineWidth;
    const pts = r.segments.filter(s => s.layer === 1);
    const loops = [[]];
    let acc = 0, prev = null;
    for (const q of pts) {
      const a = angOf(q);
      if (prev != null) { let d = a - prev; d -= TAU * Math.round(d / TAU); acc += d; }
      prev = a;
      loops[loops.length - 1].push(q);
      if (acc >= TAU - 1e-6) { loops.push([q]); acc = 0; }
    }
    const full = loops.filter(l => l.length > 10), l0 = full[0], l2 = full[full.length - 1];
    const dseg = (q, a, c) => { const dx = c.x - a.x, dy = c.y - a.y, L = dx * dx + dy * dy; const t = Math.max(0, Math.min(1, L ? ((q.x - a.x) * dx + (q.y - a.y) * dy) / L : 0)); return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy); };
    const dpoly = (q, P) => { let m = Infinity; for (let i = 1; i < P.length; i++) m = Math.min(m, dseg(q, P[i - 1], P[i])); return m; };
    const ds = l2.map(q => dpoly(q, l0)).sort((a, c) => a - c);
    const med = ds[ds.length >> 1], want = (r.params.baseLoops - 1) * lw;
    assert.ok(Math.abs(med - want) < 0.05, `${form.outline}: Abstand innen aussen Median ${med.toFixed(3)} statt ${want}`);
  }
  const round = buildStrandWall({ diameter: 60, height: 10 }, ctx).segments.filter(s => s.layer === 1).map(radOf);
  for (const rr of round) assert.ok(rr > 29.56 - 1e-3 && rr < 30.44 + 1e-3);
});

test('totalHeight: hoechster Punkt der Strangwand trifft die Gesamthoehe fuer jede Duese', () => {
  for (const nozzle of [0.4, 0.6, 0.8]) {
    for (const pattern of ['mesh', 'lace']) {
      for (const T of [12.3, 40]) {
        const r = buildStrandWall({ pattern, totalHeight: T }, { ...ctx, nozzle });
        assert.ok(Math.abs(r.summary.top - T) < 0.05, `${pattern} ${nozzle}: oben ${r.summary.top} statt ${T}`);
        let top = -Infinity;
        for (const s of r.segments) if (s.type === 'extrude') top = Math.max(top, s.z);
        assert.ok(Math.abs(top - T) < 0.05);
      }
    }
  }
  assert.throws(() => buildStrandWall({ totalHeight: 1.5 }, ctx), /totalHeight/);
  assert.throws(() => buildStrandWall({ totalHeight: 'x' }, ctx), /totalHeight/);
  const a = buildStrandWall({ height: 30 }, ctx), b = buildStrandWall({ height: 30, totalHeight: null }, ctx);
  assert.deepEqual(a.segments, b.segments);
  assert.equal(a.params.height, 30);
});

test('Sinus: Hub nach Steigung begrenzt (2 x Wellen x Hub / D hoechstens 0.3)', () => {
  const r = buildSpiralVase({ diameter: 80, height: 30, mode: 'swell', swellAmp: 4.5, swellCount: 4 }, ctx);
  assert.equal(r.params.swellAmp, 3);
  assert.ok(r.warnings.some(x => /Sinus: Hub 4.5/.test(x)));
});

test('Sinus Lagendicke: keine Stufe am Rundenanfang (Naht)', () => {
  const r = buildSpiralVase({ diameter: 80, height: 30, mode: 'swell', swellAmp: 0, swellThick: 2, swellCount: 4 }, { ...ctx, nozzle: 0.8 });
  let mx = 0, prev = null;
  for (const s of r.segments) { if (s.type === 'extrude' && prev && prev.z > r.summary.zTop + 0.01) mx = Math.max(mx, Math.abs(s.z - prev.z)); prev = s; }
  assert.ok(mx < 0.25 * r.params.layerHeight, `groesster Z Sprung ${mx.toFixed(3)} mm`);
});
