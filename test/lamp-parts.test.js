import test from 'node:test';
import assert from 'node:assert/strict';
import { lampFit, footSTL, diffusorSTL } from '../src/lamp-parts.js';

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

const PARAMS = { diameter: 110, height: 120, floor: 'lamp', holeDiameter: 42, profile: [[0.77273, 0], [1, 0.5], [0.65455, 1]] };
const FLOWER = { ...PARAMS, outline: 'flower', petals: 7, petalDepth: 0.15, petalRound: 0.35 };

test('Fuss und Diffusor geschlossen und nach aussen gerichtet', () => {
  const fit = lampFit(FLOWER, { nozzle: 0.4 });
  assert.ok(fit.foot && fit.diffusor);
  for (const r of [footSTL(fit, 80), diffusorSTL(fit, 60)]) {
    const c = check(r.bytes);
    assert.equal(c.bad, 0, 'offene oder doppelte Kanten');
    assert.ok(c.vol > 0, `Volumen ${c.vol}`);
  }
});

test('Diffusor passt durch die engste Stelle, Fuss hat die Bodenkontur', () => {
  const fit = lampFit(FLOWER, { nozzle: 0.4 });
  for (let i = 0; i < 360; i++) assert.ok(fit.k * fit.cAt(i / 360) <= fit.narrow[i] - 1.2, `Winkel ${i}`);
  assert.ok(Math.abs(lampFit(PARAMS, { nozzle: 0.4 }).cAt(0.3) - (42.5 + 0.21)) < 0.3);
  assert.equal(diffusorSTL(fit, 999).height, fit.diffMax);
});

test('ohne Lampenloch keine Lampenteile', () => {
  assert.equal(lampFit({ ...PARAMS, floor: 'solid' }, { nozzle: 0.4 }), null);
});
