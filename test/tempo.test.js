import { test } from 'node:test';
import assert from 'node:assert/strict';
import { round4 } from '../src/format.js';
import { PathBuilder, circle, rect } from '../src/geometry.js';
import { resolvePath } from '../src/extrusion.js';
import { getModel } from '../src/index.js';

test('round4 liefert genau dasselbe wie toFixed(4)', () => {
  let s = 4711;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const same = v => assert.ok(Object.is(round4(v), +v.toFixed(4)), `Wert ${v}`);
  for (let i = 0; i < 200000; i++) {
    same((rnd() - 0.5) * 1000);
    same((rnd() - 0.5) * 2);
    same((Math.round(rnd() * 2e6 - 1e6) + 0.5) / 1e4);
    same(Math.round(rnd() * 1e6) / 1e3);
  }
  for (const v of [0, -0, NaN, Infinity, -Infinity, 1e21, -1e21, 1e-7, -1e-7, 0.00005, -0.00005, 0.00015, 1.00005, 1e8, 123456789.12345, 99999.99995, 5e-324]) same(v);
});

test('extrudeFast baut dasselbe Segment wie extrudeTo', () => {
  const a = new PathBuilder(), b = new PathBuilder();
  for (const pb of [a, b]) { pb.set({ temp: 215, fan: 30, role: 'Outer wall', speed: 20, accel: 500 }); pb.travelTo(10, 10, 0.2); }
  const sec = circle(0.45), meta = { zone: 2, band: 1 };
  a.extrudeTo(11, 12, 1.5, { layer: 7, section: sec, flow: 0.8, meta, speed: 4.25, fan: 70, role: 'Bridge', dwell: 0, comment: null });
  b.extrudeFast(11, 12, 1.5, 7, sec, 0.8, 4.25, 70, 'Bridge', 0, null, meta);
  a.extrudeTo(12, 12, 1.2, { layer: 7, section: sec, flow: 0.8, meta, speed: 3, fan: 60, role: 'Outer wall', dwell: 0.4, comment: 'Abnahme' });
  b.extrudeFast(12, 12, 1.2, 7, sec, 0.8, 3, 60, 'Outer wall', 0.4, 'Abnahme', meta);
  assert.deepEqual(b.segments(), a.segments());
  assert.deepEqual(Object.keys(b.segments()[1]), Object.keys(a.segments()[1]));
  assert.deepEqual(b.position, a.position);
  const ra = resolvePath(a.segments(), { maxFlow: 8, nozzle: 0.4 }), rb = resolvePath(b.segments(), { maxFlow: 8, nozzle: 0.4 });
  assert.deepEqual(rb, ra);
});

test('take gibt die Segmente ohne Kopie heraus und leert den Bauer', () => {
  const b = new PathBuilder();
  b.set({ section: rect(0.45, 0.2), speed: 30 });
  b.travelTo(0, 0, 0.2);
  b.extrudeTo(5, 0, 0.2);
  const copy = b.segments(), own = b.take();
  assert.deepEqual(own, copy);
  assert.equal(b.segments().length, 0);
  assert.deepEqual(b.position, { x: 5, y: 0, z: 0.2 });
});

test('Gleicher Querschnitt mehrerer Segmente: aufgeloeste Werte wie mit eigenen Kopien', () => {
  const sec = circle(0.45);
  const mk = share => {
    const b = new PathBuilder();
    b.set({ speed: 5 });
    b.travelTo(0, 0, 1);
    for (let i = 1; i <= 5; i++) b.extrudeFast(i, 0, 1, 1, share ? sec : { ...sec }, 1, 5, 50, 'Bridge', 0, null, null);
    return resolvePath(b.take(), { maxFlow: 8, nozzle: 0.4 });
  };
  assert.deepEqual(mk(true), mk(false));
});

test('Wave mit Zielhoehe: Hoehe wird getroffen und zwei Aufrufe liefern dieselbe Bahn', () => {
  const ctx = { center: { x: 128, y: 128 }, nozzle: 0.4, material: 'PLA' };
  const params = { diameter: 60, height: 39.4, totalHeight: 40, passes: 2, rowScale: 0.66, sectorArc: true, form: { profile: [[0.8, 0], [1, 0.5], [0.85, 1]], outline: 'star', petals: 5, petalDepth: 0.2, rounding: 0.3, twist: 30 } };
  const a = getModel('lace-vase').build(params, ctx), b = getModel('lace-vase').build(JSON.parse(JSON.stringify(params)), ctx);
  assert.ok(Math.abs(a.summary.top - 40) < 0.01, `oben ${a.summary.top}`);
  assert.equal(a.segments.length, b.segments.length);
  assert.deepEqual(a.segments.slice(0, 2000), b.segments.slice(0, 2000));
  assert.deepEqual(a.segments.slice(-2000), b.segments.slice(-2000));
});
