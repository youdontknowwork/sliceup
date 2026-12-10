import test from 'node:test';
import assert from 'node:assert/strict';
import { spiralSTL } from '../src/stl.js';

function check(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset), n = dv.getUint32(80, true);
  const key = v => v.map(x => Math.round(x * 1e4)).join(',');
  const edges = new Map();
  let vol = 0;
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t + 12, P = [0, 1, 2].map(k => [0, 1, 2].map(c => dv.getFloat32(o + 12 * k + 4 * c, true)));
    vol += (P[0][0] * (P[1][1] * P[2][2] - P[1][2] * P[2][1]) - P[0][1] * (P[1][0] * P[2][2] - P[1][2] * P[2][0]) + P[0][2] * (P[1][0] * P[2][1] - P[1][1] * P[2][0])) / 6;
    for (let k = 0; k < 3; k++) {
      const a = key(P[k]), b = key(P[(k + 1) % 3]);
      if (a === b) continue;
      edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) || 0) + 1);
    }
  }
  let bad = 0;
  for (const [e, c] of edges) { const [a, b] = e.split('|'); if (c !== 1 || edges.get(`${b}|${a}`) !== 1) bad++; }
  return { n, vol, bad };
}

for (const floor of ['solid', 'none', 'lamp']) {
  test(`STL Export geschlossen und nach aussen gerichtet (Boden ${floor})`, () => {
    const r = spiralSTL({ diameter: 80, height: 30, floor, holeDiameter: 42, outline: 'flower', petals: 6 }, { nozzle: 0.4 }, { rowStep: 2 });
    const c = check(r.bytes);
    assert.equal(c.bad, 0, 'offene oder doppelte Kanten');
    assert.ok(c.vol > 0, `Volumen ${c.vol}`);
  });
}

for (const floor of ['solid', 'none', 'lamp']) {
  test(`STL voll ist geschlossen und hat mehr Volumen als die Schale (Boden ${floor})`, () => {
    const args = [{ diameter: 80, height: 30, floor, holeDiameter: 42, outline: 'flower', petals: 6 }, { nozzle: 0.4 }];
    const full = check(spiralSTL(...args, { rowStep: 2, fill: 'solid' }).bytes);
    const shell = check(spiralSTL(...args, { rowStep: 2, fill: 'shell', wall: 2 }).bytes);
    assert.equal(full.bad, 0);
    assert.equal(shell.bad, 0);
    assert.ok(full.vol > shell.vol && shell.vol > 0, `${full.vol} ${shell.vol}`);
  });
}

for (const wall of [0.4, 2, 5, 12]) {
  test(`STL Schale mit Wand ${wall} mm geschlossen, Volumen passt zur Wand`, () => {
    const r = spiralSTL({ diameter: 80, height: 40, floor: 'solid', outline: 'round' }, { nozzle: 0.4 }, { rowStep: 2, fill: 'shell', wall });
    const c = check(r.bytes);
    assert.equal(c.bad, 0);
    const R = 40 + 0.2, Ri = R - wall, tf = Math.min(wall, 20);
    const want = Math.PI * R * R * 40 - Math.PI * Ri * Ri * (40 - tf);
    assert.ok(Math.abs(c.vol - want) / want < 0.02, `${c.vol} statt ${want}`);
  });
}

test('STL Schale an schraeger Wand misst die Wandstaerke senkrecht zur Flaeche', () => {
  const r = spiralSTL({ diameter: 60, height: 40, floor: 'none', profile: [[1, 0], [2, 1]] }, { nozzle: 0.4 }, { rowStep: 1, fill: 'shell', wall: 3 });
  const c = check(r.bytes);
  assert.equal(c.bad, 0);
  const R1 = 30.2, R2 = 60.2, area = Math.PI * (R1 + R2) * Math.hypot(R2 - R1, 40);
  assert.ok(Math.abs(c.vol / area - 3) < 0.15, `Wand ${c.vol / area}`);
});

test('STL Schale mit dicker Wand laesst das Lampenloch frei', () => {
  const r = spiralSTL({ diameter: 70, height: 40, floor: 'lamp', holeDiameter: 42 }, { nozzle: 0.4 }, { rowStep: 2, fill: 'shell', wall: 20 });
  const c = check(r.bytes);
  assert.equal(c.bad, 0);
  assert.ok(c.vol > 0);
});
