import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMeshRing, resolveMeshParams } from '../src/models/mesh-ring.js';

const ctx = { center: { x: 128, y: 128 }, material: 'PLA', nozzle: 0.4 };

test('Mesh: 63.5 Sektoren pro Umlauf bei 50 mm und 2.5 mm Abstand', () => {
  const p = resolveMeshParams({}, ctx);
  assert.equal(p.sectors, 63);
  assert.equal(p.sectorsPerTurn, 63.5);
});

test('Mesh: eine Bahn, Grundring, Wendel bis Boden + 10 Reihen, Fuesse nie unter dem Boden', () => {
  const m = buildMeshRing({}, ctx);
  assert.equal(m.segments.filter(s => s.type === 'travel').length, 1);
  const ext = m.segments.filter(s => s.type === 'extrude');
  const mesh = ext.filter(s => s.layer > 1);
  const startZ = 0.4 + 0.2;
  assert.ok(mesh.every(s => s.z >= startZ - 1e-9));
  assert.ok(Math.abs(m.summary.top - (startZ + 10 + 1)) < 0.05, `top ${m.summary.top}`);
  assert.ok(mesh.every(s => s.flow > 0 && s.flow <= 1));
  const late = mesh.slice(-30);
  const ups = late.filter((s, i) => i > 0 && s.z - late[i - 1].z > 0.5);
  assert.ok(ups.length > 0);
});
