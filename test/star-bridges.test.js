import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveStarParams, starCorners, buildStarBridges } from '../src/models/star-bridges.js';

const ctx = { center: { x: 128, y: 128 }, material: 'PLA', nozzle: 0.4 };

test('Stern: 10 Ecken, Spitzen auf r 35, Kanten fluchten', () => {
  const p = resolveStarParams({}, ctx);
  const c = starCorners(p);
  assert.equal(c.length, 10);
  assert.ok(Math.abs(Math.hypot(c[0].x - 128, c[0].y - 128) - 35) < 1e-3);
  assert.ok(Math.abs(Math.hypot(c[1].x - 128, c[1].y - 128) - 35 * 0.381966) < 1e-3);
  const cross = (c[1].x - c[0].x) * (c[3].y - c[0].y) - (c[1].y - c[0].y) * (c[3].x - c[0].x);
  assert.ok(Math.abs(cross) < 1e-2, `cross ${cross}`);
});

test('Stern: Grundlinie, dann Dot, Bruecke, Dot, Bruecke als eine Bahn', () => {
  const m = buildStarBridges({}, ctx);
  const segs = m.segments;
  assert.equal(segs.filter(s => s.type === 'travel').length, 1);
  const ext = segs.filter(s => s.type === 'extrude');
  const base = ext.filter(s => s.layer === 1);
  assert.equal(base.length, 10);
  assert.ok(base.every(s => s.z === 0.4 && s.section.w === 1.2));
  const rest = ext.filter(s => s.layer > 1);
  assert.equal(rest.length, 40 + 39);
  rest.forEach((s, i) => assert.equal(s.role, i % 2 === 0 ? 'Support' : 'Bridge', `Segment ${i}`));
  const tops = new Map();
  const corners = starCorners(resolveStarParams({}, ctx));
  const key = s => corners.findIndex(c => Math.abs(c.x - s.x) < 0.01 && Math.abs(c.y - s.y) < 0.01);
  corners.forEach((c, i) => tops.set(i, 0.4));
  for (const s of rest) {
    if (s.role === 'Support') tops.set(key(s), s.z);
    else assert.ok(Math.abs(s.z - tops.get(key(s))) < 1e-9, `Bruecke endet auf Z${s.z}, Dot dort ${tops.get(key(s))}`);
  }
  assert.equal(Math.max(...ext.map(s => s.z)), 4.4);
});
