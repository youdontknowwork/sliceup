import { test } from 'node:test';
import assert from 'node:assert/strict';
import { concentricPaths } from '../src/concentric.js';
import { buildSpiralVase } from '../src/models/spiral-vase.js';
import { buildStrandWall } from '../src/models/strand-wall.js';

const ctx = { nozzle: 0.4, material: 'PLA' };
const circle = (r, n = 360) => { const o = []; for (let k = 0; k <= n; k++) { const a = 2 * Math.PI * k / n; o.push({ x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a) }); } o[n] = o[0]; return o; };

test('Boden konzentrisch: Kreis gibt geschlossene Ringe im Abstand pitch', () => {
  const paths = concentricPaths([circle(20)], 0.38);
  const p = paths.pitch;
  assert.ok(Math.abs(p - 0.38) < 0.06, `Abstand ${p}`);
  const rings = paths.filter(c => c.closed);
  assert.ok(rings.length >= 50, `${rings.length} Ringe`);
  for (const c of rings) {
    const rs = c.pts.map(q => Math.hypot(q.x - 100, q.y - 100));
    const want = 20 - (c.level + 1) * p;
    assert.ok(rs.every(r => Math.abs(r - want) < 0.03), `Ring ${c.level} nicht rund`);
  }
});

test('Boden konzentrisch: Kreisring mit Loch, nichts im Loch', () => {
  const paths = concentricPaths([circle(30), circle(12)], 0.38);
  for (const c of paths) for (const q of c.pts) {
    const r = Math.hypot(q.x - 100, q.y - 100);
    assert.ok(r > 12.3 && r < 29.7, `Punkt bei r ${r.toFixed(2)}`);
  }
});

test('Boden konzentrisch in Spiralvase und Wave: lange Bahnen statt Zickzack, wenige Fahrten', () => {
  for (const r of [
    buildSpiralVase({ diameter: 60, height: 10, outline: 'star', petals: 5, petalDepth: 0.4 }, ctx),
    buildStrandWall({ pattern: 'mesh', diameter: 80, height: 8, floor: 'solid' }, ctx),
  ]) {
    const L1 = r.segments.filter(s => s.layer === 1);
    const fill = L1.filter(s => s.type === 'extrude' && (s.role === 'Bottom surface' || s.role === 'Internal solid infill'));
    assert.ok(fill.length > 200);
    assert.ok(L1.filter(s => s.type === 'travel').length < 12, 'zu viele Fahrten');
  }
});

test('Boden ohne Ruecksprung: jede Bahn liegt weiter aussen (oder innen) als die vorige', () => {
  for (const r of [
    buildSpiralVase({ diameter: 60, height: 10 }, ctx),
    buildSpiralVase({ diameter: 80, height: 10, floor: 'lamp', holeDiameter: 30 }, ctx),
    buildStrandWall({ pattern: 'mesh', diameter: 80, height: 8, floor: 'solid' }, ctx),
    buildStrandWall({ pattern: 'mesh', diameter: 80, height: 8, floor: 'none' }, ctx),
  ]) {
    for (const layer of [1, 2]) {
      const ex = r.segments.filter(s => s.layer === layer && s.type === 'extrude');
      const cx = ex.reduce((a, s) => a + s.x, 0) / ex.length, cy = ex.reduce((a, s) => a + s.y, 0) / ex.length;
      const rs = ex.map(s => Math.hypot(s.x - cx, s.y - cy));
      const dir = rs[rs.length - 1] >= rs[0] ? 1 : -1;
      let hi = dir * rs[0];
      for (const v of rs) { assert.ok(dir * v > hi - 1, `Lage ${layer}: Ruecksprung bei ${v.toFixed(1)} mm`); hi = Math.max(hi, dir * v); }
    }
  }
});

test('Boden ohne Absetzen: in Boden und Grundring nur eine Fahrt am Anfang, alle Duesen und Druckarten', () => {
  for (const nozzle of [0.4, 0.6, 0.8]) {
    const c = { nozzle, material: 'PLA' };
    const builds = [
      buildSpiralVase({ diameter: 60, height: 20 }, c),
      buildSpiralVase({ diameter: 80, height: 20, floor: 'lamp', holeDiameter: 30, outline: 'flower', petals: 7, petalDepth: 0.15 }, c),
      buildSpiralVase({ diameter: 80, height: 20, mode: 'vortex', vortexRadius: 1.5, floor: 'lamp', holeDiameter: 30, wallFoot: 4 }, c),
      buildStrandWall({ pattern: 'mesh', diameter: 80, height: 20, floor: 'solid' }, c),
      buildStrandWall({ pattern: 'mesh', diameter: 80, height: 20, floor: 'lamp', holeDiameter: 30, footLoops: 4 }, c),
      buildStrandWall({ pattern: 'mesh', diameter: 80, height: 20, floor: 'none' }, c),
    ];
    for (const r of builds) {
      const top = r.segments.findIndex(s => s.z > 3);
      const tr = r.segments.slice(0, top).filter((s, i, a) => s.type === 'travel' && (i === 0 || Math.hypot(s.x - a[i - 1].x, s.y - a[i - 1].y) > 1));
      assert.equal(tr.length, 1, `Duese ${nozzle}: ${tr.length} Fahrten in den ersten 3 mm`);
    }
  }
});
