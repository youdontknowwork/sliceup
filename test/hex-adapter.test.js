import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveHexParams, hexLayerPoints, buildHexAdapter } from '../src/models/hex-adapter.js';
import { getModel } from '../src/models/index.js';

const ctx = { center: { x: 30, y: 30 }, material: 'PLA', nozzle: 0.4 };

test('Hex Adapter: Punkte der ersten Schicht wie im Original', () => {
  const pts = hexLayerPoints(resolveHexParams({}, ctx));
  assert.equal(pts.length, 31);
  const want = [[21.1356, 30], [23.3517, 33.8384], [23.8533, 30], [26.9266, 24.6768], [30, 22.3232], [25.5678, 22.3232]];
  want.forEach(([x, y], i) => {
    assert.ok(Math.abs(pts[i].x - x) < 2e-4 && Math.abs(pts[i].y - y) < 2e-4, `Punkt ${i}: ${pts[i].x} ${pts[i].y}`);
  });
  assert.deepEqual(pts[30], pts[0]);
});

test('Hex Adapter: 20 Schichten, Z 0.16 bis 3.96, Schichtwechsel extrudiert', () => {
  const m = buildHexAdapter({}, ctx);
  const ext = m.segments.filter(s => s.type === 'extrude');
  assert.equal(m.segments.filter(s => s.type === 'travel').length, 1);
  assert.equal(ext.length, 20 * 30 + 19);
  assert.equal(Math.max(...ext.map(s => s.layer)), 20);
  assert.equal(ext[0].z, 0.16);
  assert.equal(ext[ext.length - 1].z, 3.96);
  assert.equal(getModel('hex').name, 'hex-adapter');
});

test('Hex Adapter: zu duenne Wand wird abgelehnt', () => {
  assert.throws(() => resolveHexParams({ outerSize: 11 }, ctx), /Wand zu duenn/);
  assert.throws(() => resolveHexParams({ foo: 1 }, ctx), /unbekannte Parameter foo/);
});
