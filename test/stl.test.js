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
